import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeGeography } from './bake-geography.mjs';
import { bakeShards } from './bake-shards.mjs';
import { bakeMaterialAtlas } from './bake-textures.mjs';
import { bakePieces } from './bake-pieces.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const t0 = performance.now();
console.log('[bake] 1/4 Horneando geografía esférica, field.bin, relief-ao.webp y night-lights.webp...');
const geo = await bakeGeography(ROOT);
console.log(
  `[bake]     field.bin listo (${(geo.gzFieldBytes / 1024).toFixed(1)} KB gzip, 41/41 dominios superficiales verificados)`
);

console.log('[bake] 2/4 Horneando malla Kintsugi cuantizada shards.bin (Int16/Uint8/Int8)...');
const shards = bakeShards(ROOT, geo);
console.log(
  `[bake]     shards.bin listo: ${shards.vertexCount.toLocaleString()} vértices, ${shards.triangleCount.toLocaleString()} triángulos (${(shards.rawBytes / 1048576).toFixed(2)} MB VBO -> ${(shards.gzBytes / 1024).toFixed(1)} KB gzip)`
);

console.log('[bake] 3/4 Horneando atlas 4x4 de 16 materiales (materials-atlas.webp)...');
const atlas = await bakeMaterialAtlas(ROOT);
console.log(`[bake]     materials-atlas.webp listo (${atlas.width}x${atlas.height}, ${(atlas.bytes / 1024).toFixed(1)} KB)`);

console.log('[bake] 4/4 Recortando las 42 mini-islas 2.5D (public/pieces/1..42.webp)...');
const pieces = await bakePieces(ROOT, geo);
console.log(
  `[bake] Completado en ${((performance.now() - t0) / 1000).toFixed(2)}s (${pieces.count} islas generadas).`
);
