import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SURFACE_DOMAINS } from './domain-seeds.mjs';
import { clamp } from './noise.mjs';

const DEG2RAD = Math.PI / 180;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function lerpRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function projectAzimuthal(lat0Deg, lon0Deg) {
  const a0 = lat0Deg * DEG2RAD;
  const sinA0 = Math.sin(a0);
  const cosA0 = Math.cos(a0);
  return (latDeg, lonDeg) => {
    const a = latDeg * DEG2RAD;
    const d = (lonDeg - lon0Deg) * DEG2RAD;
    const cosC = clamp(sinA0 * Math.sin(a) + cosA0 * Math.cos(a) * Math.cos(d), -1, 1);
    const c = Math.acos(cosC);
    const k = c < 1e-6 ? 1 : c / Math.sin(c);
    return [
      k * Math.cos(a) * Math.sin(d),
      k * (cosA0 * Math.sin(a) - sinA0 * Math.cos(a) * Math.cos(d)),
    ];
  };
}

function unprojectAzimuthal(lat0Deg, lon0Deg) {
  const a0 = lat0Deg * DEG2RAD;
  const sinA0 = Math.sin(a0);
  const cosA0 = Math.cos(a0);
  return (x, y) => {
    const c = Math.hypot(x, y);
    if (c < 1e-9) return [lat0Deg, lon0Deg];
    const sinC = Math.sin(c);
    const cosC = Math.cos(c);
    const lat = Math.asin(clamp(cosC * sinA0 + (y * sinC * cosA0) / c, -1, 1));
    const lon =
      lon0Deg +
      Math.atan2(x * sinC, c * cosA0 * cosC - y * sinA0 * sinC) / DEG2RAD;
    return [lat / DEG2RAD, lon];
  };
}

/**
 * Bakes 42 lightweight 2.5D floating domain islands (`public/pieces/1.webp` .. `42.webp`)
 * with Kintsugi golden rims and torn rock undersides (~6–16 KB each) for zero-WebGL UI cards.
 */
export async function bakePieces(rootDir, geo) {
  const outDir = path.join(rootDir, 'public', 'pieces');
  fs.mkdirSync(outDir, { recursive: true });

  const { width: FW, height: FH, ids, dist, heightMap, reliefRgb } = geo;
  const sampleAt = (latDeg, lonDeg) => {
    if (latDeg < -90 || latDeg > 90) return -1;
    const u = (((lonDeg + 180) / 360) % 1 + 1) % 1;
    const v = clamp((90 - latDeg) / 180, 0, 0.99999);
    const ix = Math.floor(u * FW);
    const iy = Math.floor(v * FH);
    return iy * FW + ix;
  };

  // Bounding boxes in azimuthal projection per domain 1..40
  const boxes = new Map();
  const projectors = new Map();
  const ramps = new Map();

  for (const d of SURFACE_DOMAINS) {
    projectors.set(d.id, projectAzimuthal(d.lat, d.lon));
    ramps.set(d.id, d.ramp.map(hexToRgb));
  }

  for (let j = 1; j < FH - 1; j += 2) {
    const latDeg = 90 - ((j + 0.5) / FH) * 180;
    for (let i = 0; i < FW; i += 2) {
      const id = ids[j * FW + i];
      if (!id || id === 41) continue;
      const lonDeg = ((i + 0.5) / FW) * 360 - 180;
      const proj = projectors.get(id);
      if (!proj) continue;
      const [x, y] = proj(latDeg, lonDeg);
      let b = boxes.get(id);
      if (!b) {
        b = [x, y, x, y];
        boxes.set(id, b);
      } else {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    }
  }

  const PW = 320;
  const PH = 240;
  const DEPTH = 24;
  const PAD = 14;
  const TILT = 0.8;

  const tasks = [];
  for (const d of SURFACE_DOMAINS) {
    if (d.id === 41) continue;
    const box = boxes.get(d.id) || [-0.15, -0.15, 0.15, 0.15];
    const [x0, y0, x1, y1] = box;
    const spanX = Math.max(0.02, x1 - x0);
    const spanY = Math.max(0.02, y1 - y0);
    const scale = Math.min((PW - 2 * PAD) / spanX, (PH - DEPTH - 2 * PAD) / (spanY * TILT));
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const unproj = unprojectAzimuthal(d.lat, d.lon);
    const [cLow, cMid, cHigh] = ramps.get(d.id);

    const mask = new Uint8Array(PW * PH);
    const out = Buffer.alloc(PW * PH * 4);

    for (let y = 0; y < PH; y++) {
      for (let x = 0; x < PW; x++) {
        const ax = cx + (x - PW * 0.5) / scale;
        const ay = cy - (y - (PH - DEPTH) * 0.5) / (scale * TILT);
        const [lat, lon] = unproj(ax, ay);
        const fIdx = sampleAt(lat, lon);
        if (fIdx < 0 || ids[fIdx] !== d.id) continue;

        mask[y * PW + x] = 1;
        const hNorm = clamp((heightMap[fIdx] / 255 - 0.25) / 0.65, 0, 1);
        const ao = reliefRgb[fIdx * 3 + 1] / 255;
        const seamDist = dist[fIdx];

        // Height-based gradient + directional hillshade from height differences
        const fLeft = sampleAt(lat, lon - 0.45);
        const fUp = sampleAt(Math.min(89.8, lat + 0.45), lon);
        const hL = fLeft >= 0 ? heightMap[fLeft] / 255 : hNorm;
        const hU = fUp >= 0 ? heightMap[fUp] / 255 : hNorm;
        const slopeShade = clamp(0.92 + (hL - heightMap[fIdx] / 255) * 2.6 + (hU - heightMap[fIdx] / 255) * 2.2, 0.55, 1.38);

        let rgb = hNorm < 0.5 ? lerpRgb(cLow, cMid, hNorm * 2) : lerpRgb(cMid, cHigh, (hNorm - 0.5) * 2);
        // Golden Kintsugi rim highlight along border
        if (seamDist < 22) {
          const goldMix = 1 - seamDist / 22;
          rgb = lerpRgb(rgb, [246, 204, 104], goldMix * 0.85);
        }

        const light = slopeShade * (0.45 + 0.62 * ao);
        const q = (y * PW + x) * 4;
        out[q] = clamp(Math.round(rgb[0] * light), 0, 255);
        out[q + 1] = clamp(Math.round(rgb[1] * light), 0, 255);
        out[q + 2] = clamp(Math.round(rgb[2] * light), 0, 255);
        out[q + 3] = 255;
      }
    }

    // Torn Kintsugi clay & gold-veined rock underside
    for (let x = 0; x < PW; x++) {
      const drop =
        DEPTH *
        (0.55 +
          0.2 * Math.sin(x * 0.07 + d.id) +
          0.15 * Math.sin(x * 0.21) +
          0.08 * Math.sin(x * 0.63));
      let lastEdgeY = -1;
      for (let y = 0; y < PH; y++) {
        if (mask[y * PW + x]) {
          lastEdgeY = y;
          continue;
        }
        if (lastEdgeY < 0 || y - lastEdgeY > drop) continue;
        const t = (y - lastEdgeY) / drop;
        const q = (y * PW + x) * 4;
        const strata = 0.86 + 0.14 * Math.sin(x * 0.8 + y * 0.35);
        // Gold lip at top of wall fading to fired dark clay
        const wallRgb = t < 0.22 ? lerpRgb([238, 188, 78], [134, 110, 88], t / 0.22) : lerpRgb([134, 110, 88], [68, 56, 48], (t - 0.22) / 0.78);
        out[q] = Math.round(wallRgb[0] * strata);
        out[q + 1] = Math.round(wallRgb[1] * strata);
        out[q + 2] = Math.round(wallRgb[2] * strata);
        out[q + 3] = 255;
      }
    }

    tasks.push(
      sharp(out, { raw: { width: PW, height: PH, channels: 4 } })
        .webp({ quality: 82, alphaQuality: 88 })
        .toFile(path.join(outDir, `${d.id}.webp`))
    );
  }

  // #41 The Shield (Fortified Great Wall SVG -> WebP)
  const shieldTowers = [0, 1, 2, 3, 4]
    .map((i) => {
      const x = 28 + i * 62;
      const y = 118 - Math.sin((i / 4) * Math.PI) * 28;
      return `<rect x="${x}" y="${y}" width="18" height="72" rx="2" fill="#e5be73"/><rect x="${x + 11}" y="${y}" width="7" height="72" fill="#9c7838"/>`;
    })
    .join('');
  const shieldSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}">
    <path d="M18 148 Q160 86 302 148 L302 194 Q160 132 18 194 Z" fill="#cfa258" stroke="#fae094" stroke-width="2"/>
    <path d="M18 176 Q160 114 302 176 L302 196 Q160 134 18 196 Z" fill="#826330"/>
    ${shieldTowers}
  </svg>`;
  tasks.push(sharp(Buffer.from(shieldSvg)).webp({ quality: 86 }).toFile(path.join(outDir, '41.webp')));

  // #42 Knowhere (Severed Celestial Skull Moon SVG -> WebP)
  const knowhereSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}">
    <ellipse cx="160" cy="112" rx="74" ry="82" fill="#948b98" stroke="#e2b049" stroke-width="3"/>
    <ellipse cx="132" cy="106" rx="18" ry="15" fill="#1e1924"/>
    <ellipse cx="188" cy="106" rx="18" ry="15" fill="#ff9a2e"/>
    <ellipse cx="188" cy="106" rx="8" ry="7" fill="#fff1b8"/>
    <path d="M120 154 L200 154 L190 178 L130 178 Z" fill="#5e5666" stroke="#cfa258" stroke-width="2"/>
    <circle cx="160" cy="56" r="22" fill="#b99248" opacity="0.55"/>
  </svg>`;
  tasks.push(sharp(Buffer.from(knowhereSvg)).webp({ quality: 86 }).toFile(path.join(outDir, '42.webp')));

  await Promise.all(tasks);
  return { count: 42 };
}
