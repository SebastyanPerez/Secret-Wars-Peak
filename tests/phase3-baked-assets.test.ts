import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { DOMAINS } from '../src/data/domains';
import {
  decodeGeoField,
  decodeShardsBuffer,
  decompressGzipBuffer,
  FIELD_H,
  FIELD_W,
  GEO_QUANT_SCALE,
} from '../src/engine/GeoFieldLoader';

const ROOT = path.resolve(__dirname, '..');

describe('Fase 3: Artefactos Pre-Horneados Offline (field.bin, shards.bin, Atlas 4x4 e Islas 2.5D)', () => {
  it('genera field.bin comprimido por debajo de 650 KB y decodifica zero-copy con los 41 dominios superficiales', async () => {
    const fieldPath = path.join(ROOT, 'public', 'geo', 'field.bin');
    expect(fs.existsSync(fieldPath)).toBe(true);

    const gzBuf = fs.readFileSync(fieldPath);
    expect(gzBuf.byteLength).toBeLessThan(650 * 1024);

    const raw = await decompressGzipBuffer(gzBuf);
    const field = decodeGeoField(raw);
    expect(field.width).toBe(FIELD_W);
    expect(field.height).toBe(FIELD_H);

    // Count pixels per domain 0..41 without creating 524k Chai wrappers
    const counts = new Uint32Array(42);
    let invalidDomainPixels = 0;
    for (let i = 0; i < field.ids.length; i++) {
      const id = field.ids[i];
      if (id > 41) invalidDomainPixels++;
      else counts[id]++;
    }
    expect(invalidDomainPixels).toBe(0);

    // Ocean should cover a natural marine proportion (15%..55%)
    const oceanShare = counts[0] / field.ids.length;
    expect(oceanShare).toBeGreaterThan(0.15);
    expect(oceanShare).toBeLessThan(0.55);

    // Every single surface domain 1..41 must have non-zero area
    for (let id = 1; id <= 41; id++) {
      expect(counts[id]).toBeGreaterThan(40);
    }
  });

  it('permite picking O(1) exacto sobre las coordenadas centrales de los dominios principales y El Escudo', async () => {
    const gzBuf = fs.readFileSync(path.join(ROOT, 'public', 'geo', 'field.bin'));
    const field = decodeGeoField(await decompressGzipBuffer(gzBuf));

    for (const checkId of [1, 3, 5, 12, 19, 27, 31, 38, 39, 40]) {
      const dom = DOMAINS.find((d) => d.id === checkId)!;
      expect(field.domainAt(dom.lon, dom.lat)).toBe(checkId);
      expect(field.heightAt(dom.lon, dom.lat)).toBeGreaterThanOrEqual(0.24);
      expect(field.groundBilinearAt(dom.lon, dom.lat)).toBeGreaterThanOrEqual(0.24);
    }

    const t0 = performance.now();
    let acc = 0;
    for (let k = 0; k < 10000; k++) {
      acc += field.domainAt((k % 360) - 180, ((k * 7) % 170) - 85);
    }
    const elapsed = performance.now() - t0;
    expect(acc).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(25);
  });

  it('genera shards.bin cuantizado (< 6 MB VBO total en VRAM) con vértices de los 41 dominios y paredes extruidas', async () => {
    const shardsPath = path.join(ROOT, 'public', 'geo', 'shards.bin');
    expect(fs.existsSync(shardsPath)).toBe(true);

    const gzBuf = fs.readFileSync(shardsPath);
    expect(gzBuf.byteLength).toBeLessThan(1600 * 1024);

    const shards = decodeShardsBuffer(await decompressGzipBuffer(gzBuf));
    expect(shards.rawByteLength).toBeLessThan(6 * 1024 * 1024);
    expect(shards.vertexCount).toBeGreaterThan(40000);
    expect(shards.triangleCount).toBeGreaterThan(70000);

    const seenDomains = new Set<number>();
    let topVerts = 0;
    let wallRimVerts = 0;
    let wallBaseVerts = 0;
    let invalidCoords = 0;

    for (let v = 0; v < shards.vertexCount; v++) {
      const lonRad = shards.aGeo[v * 2] / GEO_QUANT_SCALE;
      const latRad = shards.aGeo[v * 2 + 1] / GEO_QUANT_SCALE;
      if (Math.abs(lonRad) > Math.PI + 0.01 || Math.abs(latRad) > Math.PI / 2 + 0.01) {
        invalidCoords++;
      }

      const side = shards.aMeta[v * 4 + 1];
      const domId = shards.aMeta[v * 4 + 2];
      seenDomains.add(domId);
      if (side === 0) topVerts++;
      else if (side === 1) wallRimVerts++;
      else if (side === 2) wallBaseVerts++;
    }

    expect(invalidCoords).toBe(0);
    expect(topVerts).toBeGreaterThan(30000);
    expect(wallRimVerts).toBeGreaterThan(5000);
    expect(wallRimVerts).toBe(wallBaseVerts);

    for (let id = 1; id <= 41; id++) {
      expect(seenDomains.has(id)).toBe(true);
    }

    let outOfBoundsIndices = 0;
    for (let i = 0; i < shards.indexCount; i++) {
      if (shards.indices[i] >= shards.vertexCount) outOfBoundsIndices++;
    }
    expect(outOfBoundsIndices).toBe(0);
  });

  it('genera el atlas 4x4 de materiales, mapa relief-ao.webp (< 200 KB), night-lights y las 42 mini-islas 2.5D', () => {
    const atlasPath = path.join(ROOT, 'public', 'textures', 'materials-atlas.webp');
    const reliefPath = path.join(ROOT, 'public', 'textures', 'relief-ao.webp');
    const nightPath = path.join(ROOT, 'public', 'textures', 'night-lights.webp');

    expect(fs.existsSync(atlasPath)).toBe(true);
    expect(fs.existsSync(reliefPath)).toBe(true);
    expect(fs.existsSync(nightPath)).toBe(true);

    expect(fs.statSync(atlasPath).size).toBeLessThan(400 * 1024);
    expect(fs.statSync(reliefPath).size).toBeLessThan(200 * 1024);
    expect(fs.statSync(nightPath).size).toBeLessThan(200 * 1024);

    for (let id = 1; id <= 42; id++) {
      const piecePath = path.join(ROOT, 'public', 'pieces', `${id}.webp`);
      expect(fs.existsSync(piecePath)).toBe(true);
      const sz = fs.statSync(piecePath).size;
      expect(sz).toBeGreaterThan(400);
      expect(sz).toBeLessThan(45 * 1024);
    }
  });
});
