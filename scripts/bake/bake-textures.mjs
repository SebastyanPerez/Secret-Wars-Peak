import path from 'node:path';
import sharp from 'sharp';
import { clamp, smoothstep, tileFbm2D, tileNoise2D, tileWorley2D } from './noise.mjs';

/**
 * Bakes a single 1024x1024 4x4 Material Atlas (`public/textures/materials-atlas.webp`)
 * replacing TWO 16-layer HalfFloat WebGLArrayRenderTargets (170 MB VRAM -> 4 MB VRAM!).
 *
 * Each 256x256 tile encodes:
 *   R: Tangent normal X (0..255)
 *   G: Tangent normal Y (0..255)
 *   B: Roughness (0..255)
 *   A: Albedo micro-value & cavity detail (0..255, centered at ~160)
 *
 * Tile IDs (0..15):
 *   0: Rock       4: Urban Paving   8: Roof Tiles      12: Foliage
 *   1: Sand Dunes 5: Porcelain      9: Brushed Metal   13: Cloth Weave
 *   2: Gamma Turf 6: Wood Planks   10: Skyscraper Grid 14: Faceted Crystal
 *   3: Lava Crust 7: Stone Masonry 11: Dinosaur Hide   15: Stucco Plaster
 */
function sampleTileHeightRoughVal(layer, u, v) {
  const fine = tileFbm2D(u, v, 16, 3);
  let h = 0.5;
  let rough = 0.78;
  let val = 0.75;

  switch (layer) {
    case 0: {
      // Cracked Rock
      const w = tileWorley2D(u, v, 6);
      const ridge = 1 - Math.abs(tileFbm2D(u, v, 4, 4) * 2 - 1);
      const crack = smoothstep(0.0, 0.08, w.edge);
      h = ridge * 0.55 + fine * 0.25 - (1 - crack) * 0.3;
      rough = 0.85 - ridge * 0.12;
      val = 0.58 + 0.35 * ridge * crack;
      break;
    }
    case 1: {
      // Wind-swept Sand Dunes
      const wave = 0.5 + 0.5 * Math.sin((v * 10 + tileFbm2D(u, v, 3, 3) * 1.8) * Math.PI * 2);
      h = 0.3 + 0.45 * wave + fine * 0.12;
      rough = 0.82;
      val = 0.68 + 0.24 * wave;
      break;
    }
    case 2: {
      // Lush Turf / Gamma Grass
      const blades = tileFbm2D(u, v, 24, 3);
      const clumps = tileFbm2D(u, v, 6, 3);
      h = 0.35 + 0.4 * blades + 0.25 * clumps;
      rough = 0.76;
      val = 0.58 + 0.36 * (0.6 * blades + 0.4 * clumps);
      break;
    }
    case 3: {
      // Volcanic / Scorched Crust
      const w = tileWorley2D(u, v, 8);
      const fissure = smoothstep(0.02, 0.13, w.edge);
      h = fissure * (0.45 + 0.45 * fine);
      rough = 0.9 - (1 - fissure) * 0.4;
      val = 0.35 + 0.55 * fissure;
      break;
    }
    case 4: {
      // Plaza Paving Tiles
      const gx = Math.abs(((u * 8) % 1) - 0.5) * 2;
      const gy = Math.abs(((v * 8) % 1) - 0.5) * 2;
      const mortar = 1 - smoothstep(0.86, 0.96, Math.max(gx, gy));
      h = mortar * (0.65 + 0.15 * fine);
      rough = 0.68 + (1 - mortar) * 0.22;
      val = 0.62 + 0.26 * mortar;
      break;
    }
    case 5: {
      // Kintsugi Celadon Craquelure Porcelain
      const w = tileWorley2D(u, v, 7);
      const crackle = smoothstep(0.0, 0.045, w.edge);
      h = 0.72 * crackle + 0.08 * fine;
      rough = 0.24 + (1 - crackle) * 0.35;
      val = 0.74 + 0.2 * crackle;
      break;
    }
    case 6: {
      // Timber Planks
      const plank = 1 - smoothstep(0.88, 0.98, Math.abs(((v * 6) % 1) - 0.5) * 2);
      const grain = tileNoise2D(u * 0.5, v * 4, 16);
      h = plank * (0.55 + 0.3 * grain);
      rough = 0.74;
      val = 0.55 + 0.35 * plank * (0.7 + 0.3 * grain);
      break;
    }
    case 7: {
      // Castle & Shield Stone Masonry
      const row = Math.floor(v * 8);
      const uShift = (u + (row % 2) * 0.5) % 1;
      const bx = Math.abs(((uShift * 4) % 1) - 0.5) * 2;
      const by = Math.abs(((v * 8) % 1) - 0.5) * 2;
      const brick = 1 - smoothstep(0.82, 0.95, Math.max(bx, by));
      h = brick * (0.6 + 0.28 * fine);
      rough = 0.82;
      val = 0.54 + 0.36 * brick;
      break;
    }
    case 8: {
      // Curved Roof Tiles
      const scallop = Math.abs(Math.sin(u * Math.PI * 12)) * (1 - 0.35 * ((v * 8) % 1));
      h = 0.3 + 0.55 * scallop;
      rough = 0.58;
      val = 0.6 + 0.3 * scallop;
      break;
    }
    case 9: {
      // Stark / Ultron Armor Metal
      const plateX = Math.abs(((u * 4) % 1) - 0.5) * 2;
      const plateY = Math.abs(((v * 4) % 1) - 0.5) * 2;
      const seam = 1 - smoothstep(0.9, 0.98, Math.max(plateX, plateY));
      const brush = tileNoise2D(u, v, 32) * 0.12;
      h = seam * (0.7 + brush);
      rough = 0.32 + brush;
      val = 0.68 + 0.24 * seam;
      break;
    }
    case 10: {
      // Skyscraper Illuminated Window Facade
      const wx = Math.abs(((u * 12) % 1) - 0.5) * 2;
      const wy = Math.abs(((v * 16) % 1) - 0.5) * 2;
      const frame = smoothstep(0.58, 0.72, Math.max(wx, wy));
      h = 0.35 + 0.45 * frame;
      rough = frame > 0.5 ? 0.72 : 0.16;
      val = frame > 0.5 ? 0.72 : 0.42;
      break;
    }
    case 11: {
      // Dinosaur / Hulk Scales Hide
      const w = tileWorley2D(u, v, 14);
      const scale = smoothstep(0.38, 0.04, w.f1);
      h = 0.3 + 0.55 * scale;
      rough = 0.66;
      val = 0.56 + 0.36 * scale;
      break;
    }
    case 12: {
      // Canopy Foliage
      const leaf = tileWorley2D(u, v, 10);
      h = 0.35 + 0.55 * (1 - leaf.f1) * (0.7 + 0.3 * fine);
      rough = 0.7;
      val = 0.55 + 0.38 * (1 - leaf.f1);
      break;
    }
    case 13: {
      // Woven Cape / Cloth
      const weave = 0.5 + 0.25 * Math.sin(u * Math.PI * 32) + 0.25 * Math.sin(v * Math.PI * 32);
      h = 0.4 + 0.3 * weave;
      rough = 0.86;
      val = 0.66 + 0.22 * weave;
      break;
    }
    case 14: {
      // Weirdworld / Bar Sinister Faceted Crystal
      const w = tileWorley2D(u, v, 5);
      h = 0.25 + 0.7 * w.cellHash;
      rough = 0.18;
      val = 0.65 + 0.32 * w.cellHash;
      break;
    }
    default: {
      // Smooth Stucco Plaster (15)
      h = 0.5 + 0.28 * fine;
      rough = 0.75;
      val = 0.7 + 0.2 * fine;
      break;
    }
  }
  return { h, rough, val };
}

export async function bakeMaterialAtlas(rootDir) {
  const TILE = 256;
  const GRID = 4;
  const SIZE = TILE * GRID; // 1024x1024
  const rgba = Buffer.allocUnsafe(SIZE * SIZE * 4);

  // Compute height grid per tile first so central-difference normals tile seamlessly
  const hTile = new Float32Array(TILE * TILE);
  const rTile = new Float32Array(TILE * TILE);
  const vTile = new Float32Array(TILE * TILE);

  for (let layer = 0; layer < 16; layer++) {
    const tileX0 = (layer % GRID) * TILE;
    const tileY0 = Math.floor(layer / GRID) * TILE;

    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const s = sampleTileHeightRoughVal(layer, (x + 0.5) / TILE, (y + 0.5) / TILE);
        const idx = y * TILE + x;
        hTile[idx] = s.h;
        rTile[idx] = s.rough;
        vTile[idx] = s.val;
      }
    }

    const strength = 2.6;
    for (let y = 0; y < TILE; y++) {
      const ym = (y - 1 + TILE) % TILE;
      const yp = (y + 1) % TILE;
      for (let x = 0; x < TILE; x++) {
        const xm = (x - 1 + TILE) % TILE;
        const xp = (x + 1) % TILE;

        const dx = (hTile[y * TILE + xm] - hTile[y * TILE + xp]) * strength;
        const dy = (hTile[ym * TILE + x] - hTile[yp * TILE + x]) * strength;
        const len = Math.hypot(dx, dy, 1);

        const outIdx = ((tileY0 + y) * SIZE + (tileX0 + x)) * 4;
        const tIdx = y * TILE + x;
        rgba[outIdx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
        rgba[outIdx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
        rgba[outIdx + 2] = Math.round(clamp(rTile[tIdx], 0.05, 0.99) * 255);
        rgba[outIdx + 3] = Math.round(clamp(vTile[tIdx], 0.1, 1.0) * 255);
      }
    }
  }

  const outPath = path.join(rootDir, 'public', 'textures', 'materials-atlas.webp');
  const info = await sharp(rgba, { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .webp({ quality: 88, alphaQuality: 90 })
    .toFile(outPath);

  return { width: SIZE, height: SIZE, bytes: info.size };
}
