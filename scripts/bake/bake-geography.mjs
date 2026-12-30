import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { DIST_MAX, FIELD_H, FIELD_W, shieldLatAtLon, SURFACE_DOMAINS } from './domain-seeds.mjs';
import { clamp, fbm3, ridge3, smoothstep } from './noise.mjs';

const DEG2RAD = Math.PI / 180;

function lonLatToVec(lonDeg, latDeg) {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [cl * Math.sin(lon), Math.sin(lat), cl * Math.cos(lon)];
}

/**
 * Separable 2D Exact Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
 * on an equirectangular grid with horizontal wrap-around Approximation via 3x padding.
 */
function computeSignedOrUnsignedEDT(W, H, isTargetFn) {
  const INF = 1e9;
  const d2 = new Float32Array(W * H);

  // Pass 1: Columns (Y)
  const f = new Float32Array(H);
  const v = new Int32Array(H);
  const z = new Float32Array(H + 1);

  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      f[y] = isTargetFn(x, y) ? 0 : INF;
    }
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < H; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < H; q++) {
      while (z[k + 1] < q) k++;
      const dy = q - v[k];
      d2[q * W + x] = dy * dy + f[v[k]];
    }
  }

  // Pass 2: Rows (X) with wrap-around (pad W/4 on each side -> W2 = 2 * W)
  const PAD = W >> 2;
  const W2 = W + PAD * 2;
  const fRow = new Float32Array(W2);
  const vRow = new Int32Array(W2);
  const zRow = new Float32Array(W2 + 1);
  const outPx = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const latRad = (0.5 - (y + 0.5) / H) * Math.PI;
    const cosLat = Math.max(0.14, Math.cos(latRad));
    const xScale2 = cosLat * cosLat;

    for (let x = 0; x < W2; x++) {
      const srcX = ((x - PAD) % W + W) % W;
      fRow[x] = d2[y * W + srcX];
    }

    let k = 0;
    vRow[0] = 0;
    zRow[0] = -INF;
    zRow[1] = INF;
    for (let q = 1; q < W2; q++) {
      let s =
        (fRow[q] + q * q * xScale2 - (fRow[vRow[k]] + vRow[k] * vRow[k] * xScale2)) /
        (2 * (q - vRow[k]) * xScale2);
      while (s <= zRow[k]) {
        k--;
        s =
          (fRow[q] + q * q * xScale2 - (fRow[vRow[k]] + vRow[k] * vRow[k] * xScale2)) /
          (2 * (q - vRow[k]) * xScale2);
      }
      k++;
      vRow[k] = q;
      zRow[k] = s;
      zRow[k + 1] = INF;
    }

    k = 0;
    for (let x = 0; x < W; x++) {
      const q = x + PAD;
      while (zRow[k + 1] < q) k++;
      const dx = (q - vRow[k]) * cosLat;
      outPx[y * W + x] = Math.sqrt(dx * dx + fRow[vRow[k]]);
    }
  }

  return outPx;
}

export async function bakeGeography(rootDir) {
  const W = FIELD_W;
  const H = FIELD_H;
  const N = W * H;

  const seeds = SURFACE_DOMAINS.map((d) => {
    const [vx, vy, vz] = lonLatToVec(d.lon, d.lat);
    return {
      ...d,
      vx,
      vy,
      vz,
      scale: Math.pow(d.radius, 0.64),
      maxReach: Math.max(0.11, d.radius * 1.34),
    };
  });

  const northSeeds = seeds.filter((s) => !s.south && !s.shield);
  const southSeeds = seeds.filter((s) => s.south);
  const byId = new Map(seeds.map((s) => [s.id, s]));

  const ids = new Uint8Array(N);
  const rawTerrain = new Float32Array(N);
  const rawRugged = new Float32Array(N);

  for (let j = 0; j < H; j++) {
    const latDeg = 90 - ((j + 0.5) / H) * 180;
    const latRad = latDeg * DEG2RAD;
    const cl = Math.cos(latRad);
    const sl = Math.sin(latRad);

    for (let i = 0; i < W; i++) {
      const lonDeg = ((i + 0.5) / W) * 360 - 180;
      const lonRad = lonDeg * DEG2RAD;
      const px = cl * Math.sin(lonRad);
      const py = sl;
      const pz = cl * Math.cos(lonRad);

      // Organic spherical warp so domain fractures & coastlines look hand-sculpted
      const w1 = fbm3(px * 3.4 + 1.3, py * 3.4 - 0.7, pz * 3.4 + 2.1, 4) - 0.5;
      const w2 = fbm3(px * 7.2 - 3.1, py * 7.2 + 1.9, pz * 7.2 - 0.4, 3) - 0.5;
      const w3 = fbm3(px * 3.4 - 5.2, py * 3.4 + 4.4, pz * 3.4 - 1.8, 4) - 0.5;

      let wx = px + 0.085 * w1 + 0.032 * w2;
      let wy = py + 0.075 * w3 + 0.028 * w2;
      let wz = pz - 0.085 * w3 + 0.032 * w1;
      const wLen = Math.hypot(wx, wy, wz) || 1;
      wx /= wLen;
      wy /= wLen;
      wz /= wLen;

      const idx = j * W + i;
      const shieldCenterLat = shieldLatAtLon(lonDeg) + w2 * 1.4;
      const shieldBandHalf = 1.9;

      let chosenId = 0;
      if (Math.abs(latDeg - shieldCenterLat) <= shieldBandHalf) {
        chosenId = 41; // The Shield Great Wall
      } else if (latDeg < shieldCenterLat - shieldBandHalf) {
        let bestScore = 1e9;
        let bestSeed = southSeeds[0];
        let bestAng = 0;
        for (const s of southSeeds) {
          const dot = clamp(wx * s.vx + wy * s.vy + wz * s.vz, -1, 1);
          const ang = Math.acos(dot);
          const sc = ang / s.scale;
          if (sc < bestScore) {
            bestScore = sc;
            bestSeed = s;
            bestAng = ang;
          }
        }
        const coastMod = 0.86 + 0.34 * fbm3(wx * 5.5, wy * 5.5, wz * 5.5, 3);
        chosenId = bestAng <= bestSeed.maxReach * 1.45 * coastMod ? bestSeed.id : 0;
      } else {
        let bestScore = 1e9;
        let secondScore = 1e9;
        let bestSeed = northSeeds[0];
        let bestAng = 0;
        for (const s of northSeeds) {
          const dot = clamp(wx * s.vx + wy * s.vy + wz * s.vz, -1, 1);
          const ang = Math.acos(dot);
          const sc = ang / s.scale;
          if (sc < bestScore) {
            secondScore = bestScore;
            bestScore = sc;
            bestSeed = s;
            bestAng = ang;
          } else if (sc < secondScore) {
            secondScore = sc;
          }
        }
        const coastNoise = 0.78 + 0.44 * fbm3(wx * 4.8 + 7.1, wy * 4.8, wz * 4.8 - 2.3, 4);
        // Carve natural archipelago channels in wide gaps while always preserving enclave cores
        const coreSafe = bestAng < Math.max(0.048, bestSeed.inner * 0.82);
        const withinCoast = bestAng <= bestSeed.maxReach * coastNoise;
        // Occasional narrow sea fjords where 2 large domains meet far from their cores
        const seamChannel =
          !coreSafe &&
          secondScore - bestScore < 0.032 &&
          fbm3(wx * 6.2 - 2.0, wy * 6.2 + 3.4, wz * 6.2, 3) > 0.66;

        chosenId = coreSafe || (withinCoast && !seamChannel) ? bestSeed.id : 0;
      }

      ids[idx] = chosenId;
      if (chosenId > 0) {
        const dom = byId.get(chosenId);
        const rug = dom?.rugged ?? 0.5;
        const baseFbm = fbm3(px * 6.5 + chosenId * 0.7, py * 6.5, pz * 6.5, 4);
        const mtnRidge = ridge3(px * 11.0 - chosenId * 0.3, py * 11.0, pz * 11.0, 4);
        rawTerrain[idx] = (1 - rug) * baseFbm + rug * (0.35 * baseFbm + 0.65 * mtnRidge);
        rawRugged[idx] = rug;
      }
    }
  }

  // Border pixels: any pixel adjacent (4-neighborhood) to a different domain ID
  const isBorder = (x, y) => {
    const id = ids[y * W + x];
    const xr = (x + 1) % W;
    const xl = (x - 1 + W) % W;
    const yu = Math.max(0, y - 1);
    const yd = Math.min(H - 1, y + 1);
    return (
      ids[y * W + xr] !== id ||
      ids[y * W + xl] !== id ||
      ids[yu * W + x] !== id ||
      ids[yd * W + x] !== id
    );
  };

  const borderPx = computeSignedOrUnsignedEDT(W, H, isBorder);
  const distToSeaPx = computeSignedOrUnsignedEDT(W, H, (x, y) => ids[y * W + x] === 0);
  const distToLandPx = computeSignedOrUnsignedEDT(W, H, (x, y) => ids[y * W + x] !== 0);

  const pxToRad = Math.PI / H;
  const dist = new Uint8Array(N);
  const coast = new Uint8Array(N);
  const height = new Uint8Array(N);

  for (let k = 0; k < N; k++) {
    const radBorder = (borderPx[k] + 0.5) * pxToRad;
    dist[k] = Math.round(clamp(radBorder / DIST_MAX, 0, 1) * 255);

    const isLand = ids[k] !== 0;
    const signedRad = isLand ? distToSeaPx[k] * pxToRad : -distToLandPx[k] * pxToRad;
    const normCoast = clamp(signedRad / DIST_MAX, -1, 1);
    coast[k] = Math.round(127.5 + normCoast * 127);

    if (!isLand) {
      const seaDepth = clamp(distToLandPx[k] * pxToRad / 0.14, 0, 1);
      height[k] = Math.round(clamp(0.22 * (1 - seaDepth), 0, 0.24) * 255);
    } else if (ids[k] === 41) {
      // Elevated Great Wall ridge
      const rim = smoothstep(0.0, 0.018, radBorder);
      height[k] = Math.round(clamp(0.26 + 0.46 * rim, 0.25, 0.85) * 255);
    } else {
      const rimFactor = smoothstep(0.004, 0.042, radBorder);
      const hVal = 0.255 + rimFactor * (0.12 + 0.58 * rawTerrain[k] * (0.65 + 0.35 * rawRugged[k]));
      height[k] = Math.round(clamp(hVal, 0.25, 0.98) * 255);
    }
  }

  // Write Gzip-compressed public/geo/field.bin ([ids, dist, coast, height])
  const geoDir = path.join(rootDir, 'public', 'geo');
  const texDir = path.join(rootDir, 'public', 'textures');
  fs.mkdirSync(geoDir, { recursive: true });
  fs.mkdirSync(texDir, { recursive: true });

  const packedField = Buffer.allocUnsafe(N * 4);
  packedField.set(ids, 0);
  packedField.set(dist, N);
  packedField.set(coast, N * 2);
  packedField.set(height, N * 3);

  const gzField = zlib.gzipSync(packedField, { level: 9 });
  fs.writeFileSync(path.join(geoDir, 'field.bin'), gzField);

  // Bake relief + cavity Ambient Occlusion + night emission into compact textures
  // relief-ao.webp (RGB: R = smooth height, G = baked cavity AO, B = border seam mask)
  const reliefRgb = Buffer.allocUnsafe(N * 3);
  const nightRgb = Buffer.allocUnsafe(N * 3);

  for (let j = 0; j < H; j++) {
    const latDeg = 90 - ((j + 0.5) / H) * 180;
    const lonStep = 360 / W;
    for (let i = 0; i < W; i++) {
      const idx = j * W + i;
      const hCenter = height[idx] / 255;

      // 8-tap neighborhood average for macro cavity Ambient Occlusion (replaces 14-tap SSAO RT!)
      let sumNeighbor = 0;
      const offsets = [
        [-3, 0], [3, 0], [0, -3], [0, 3],
        [-6, -4], [6, -4], [-6, 4], [6, 4],
      ];
      for (const [ox, oy] of offsets) {
        const nx = (i + ox + W) % W;
        const ny = clamp(j + oy, 0, H - 1);
        sumNeighbor += height[ny * W + nx] / 255;
      }
      const avgNeighbor = sumNeighbor / offsets.length;
      const cavity = clamp(1.0 - (avgNeighbor - hCenter) * 3.4, 0.38, 1.0);
      const seamAo = ids[idx] === 0 ? 0.85 : 0.62 + 0.38 * smoothstep(8, 52, dist[idx]);
      const finalAo = clamp(cavity * seamAo, 0.25, 1.0);

      reliefRgb[idx * 3] = height[idx];
      reliefRgb[idx * 3 + 1] = Math.round(finalAo * 255);
      reliefRgb[idx * 3 + 2] = dist[idx];

      // Night lights per domain biome (city grids, lava cracks, Doom emerald fissures)
      const domId = ids[idx];
      if (domId === 0) {
        nightRgb[idx * 3] = 0;
        nightRgb[idx * 3 + 1] = 0;
        nightRgb[idx * 3 + 2] = 0;
      } else {
        const dom = byId.get(domId);
        const [gr, gg, gb] = dom?.glow ?? [0.5, 0.5, 0.3];
        const lonDeg = (i + 0.5) * lonStep - 180;
        const [vx, vy, vz] = lonLatToVec(lonDeg, latDeg);
        const spark = fbm3(vx * 36 + domId, vy * 36, vz * 36, 3);
        const mask = smoothstep(0.58, 0.82, spark) * smoothstep(10, 48, dist[idx]);
        nightRgb[idx * 3] = Math.round(clamp(gr * mask, 0, 1) * 255);
        nightRgb[idx * 3 + 1] = Math.round(clamp(gg * mask, 0, 1) * 255);
        nightRgb[idx * 3 + 2] = Math.round(clamp(gb * mask, 0, 1) * 255);
      }
    }
  }

  await Promise.all([
    sharp(reliefRgb, { raw: { width: W, height: H, channels: 3 } })
      .webp({ quality: 92 })
      .toFile(path.join(texDir, 'relief-ao.webp')),
    sharp(nightRgb, { raw: { width: W, height: H, channels: 3 } })
      .webp({ quality: 82 })
      .toFile(path.join(texDir, 'night-lights.webp')),
  ]);

  // Verify every surface domain 1..41 has > 0 pixels
  const counts = new Uint32Array(42);
  for (let k = 0; k < N; k++) {
    counts[ids[k]]++;
  }
  for (let id = 1; id <= 41; id++) {
    if (counts[id] === 0) {
      throw new Error(`Domain #${id} ended up with 0 pixels during geography bake!`);
    }
  }

  return {
    width: W,
    height: H,
    ids,
    dist,
    coast,
    heightMap: height,
    reliefRgb,
    counts,
    gzFieldBytes: gzField.byteLength,
  };
}
