import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DIST_MAX } from './domain-seeds.mjs';

// Header magic "BWSH" (0x48535742 little-endian)
export const SHARDS_MAGIC = 0x48535742;
export const GEO_QUANT_SCALE = 10430; // PI * 10430 = 32766.8 < 32767 (Int16 max)
const SEAM_KERF_RAD = 0.0042;

/**
 * Offline Marching-Squares Kintsugi Shard & Extruded Clay/Gold Wall Mesher.
 * Eliminates the 1.20 GB JS Heap spike on mobile by pre-packing quantized Int16/Uint8/Int8 buffers.
 *
 * Binary format (little-endian, 4-byte aligned, Gzip compressed):
 *   Offset 0..15 : Uint32[4] header = [SHARDS_MAGIC, vertexCount, indexCount, flags]
 *   Section 1    : Int16Array(vertexCount * 2)  -> aGeo [lonRad * 10430, latRad * 10430] (4 bytes/v)
 *   Section 2    : Uint8Array(vertexCount * 4)  -> aMeta [heightByte, sideType, domainId, aoByte] (4 bytes/v)
 *   Section 3    : Int8Array(vertexCount * 2)   -> aWallN [nx * 127, ny * 127] (+ padding to 4 bytes)
 *   Section 4    : Uint32Array(indexCount)      -> triangle indices
 */
export function bakeShards(rootDir, geo) {
  const { width: FW, height: FH, ids, dist, heightMap, reliefRgb } = geo;
  const STEP = 2;
  const GW = FW / STEP; // 512
  const GH = FH / STEP; // 256

  // Pre-allocate typed growable staging buffers in Node (fast, offline)
  let capV = 180000;
  let capI = 900000;
  let geoBuf = new Int16Array(capV * 2);
  let metaBuf = new Uint8Array(capV * 4);
  let wallBuf = new Int8Array(capV * 2);
  let idxBuf = new Uint32Array(capI);

  let vCount = 0;
  let iCount = 0;

  const ensureV = (need) => {
    if (vCount + need <= capV) return;
    capV = Math.max(capV * 2, vCount + need);
    const ng = new Int16Array(capV * 2);
    ng.set(geoBuf);
    geoBuf = ng;
    const nm = new Uint8Array(capV * 4);
    nm.set(metaBuf);
    metaBuf = nm;
    const nw = new Int8Array(capV * 2);
    nw.set(wallBuf);
    wallBuf = nw;
  };

  const ensureI = (need) => {
    if (iCount + need <= capI) return;
    capI = Math.max(capI * 2, iCount + need);
    const ni = new Uint32Array(capI);
    ni.set(idxBuf);
    idxBuf = ni;
  };

  const addVertex = (lonRad, latRad, hByte, side, domId, aoByte, nx, ny) => {
    ensureV(1);
    const v = vCount++;
    geoBuf[v * 2] = Math.max(-32767, Math.min(32767, Math.round(lonRad * GEO_QUANT_SCALE)));
    geoBuf[v * 2 + 1] = Math.max(-32767, Math.min(32767, Math.round(latRad * GEO_QUANT_SCALE)));
    metaBuf[v * 4] = hByte;
    metaBuf[v * 4 + 1] = side;
    metaBuf[v * 4 + 2] = domId;
    metaBuf[v * 4 + 3] = aoByte;
    wallBuf[v * 2] = Math.max(-127, Math.min(127, Math.round(nx * 127)));
    wallBuf[v * 2 + 1] = Math.max(-127, Math.min(127, Math.round(ny * 127)));
    return v;
  };

  const pushTri = (a, b, c) => {
    ensureI(3);
    idxBuf[iCount++] = a;
    idxBuf[iCount++] = b;
    idxBuf[iCount++] = c;
  };

  const lonAtGrid = (gx) => ((gx * STEP + 0.5) / FW) * Math.PI * 2 - Math.PI;
  const latAtGrid = (gy) => Math.PI / 2 - ((gy * STEP + 0.5) / FH) * Math.PI;

  const sharedGridVerts = new Int32Array((GW + 1) * GH).fill(-1);
  const dxCorner = [0, 1, 1, 0];
  const dyCorner = [0, 0, 1, 1];
  const cId = [0, 0, 0, 0];
  const cDist = [0, 0, 0, 0];
  const cH = [0, 0, 0, 0];
  const cAo = [0, 0, 0, 0];

  for (let gy = 0; gy < GH - 1; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      for (let c = 0; c < 4; c++) {
        const fx = ((gx + dxCorner[c]) % GW) * STEP;
        const fy = (gy + dyCorner[c]) * STEP;
        const fIdx = fy * FW + fx;
        cId[c] = ids[fIdx];
        cDist[c] = (dist[fIdx] / 255) * DIST_MAX;
        cH[c] = heightMap[fIdx];
        cAo[c] = reliefRgb[fIdx * 3 + 1];
      }

      for (let slot = 0; slot < 4; slot++) {
        const dom = cId[slot];
        if (!dom || cId.indexOf(dom) !== slot) continue;

        const fieldVal = (c) => (cId[c] === dom ? cDist[c] : -cDist[c]) - SEAM_KERF_RAD;
        const polyVerts = [];
        const isCut = [];
        const cutCoords = [];

        for (let e = 0; e < 4; e++) {
          const next = (e + 1) & 3;
          const v0 = fieldVal(e);
          const v1 = fieldVal(next);

          if (v0 > 0) {
            const gKey = (gy + dyCorner[e]) * (GW + 1) + gx + dxCorner[e];
            if (sharedGridVerts[gKey] < 0) {
              sharedGridVerts[gKey] = addVertex(
                lonAtGrid(gx + dxCorner[e]),
                latAtGrid(gy + dyCorner[e]),
                cH[e],
                0,
                dom,
                cAo[e],
                0,
                0
              );
            }
            polyVerts.push(sharedGridVerts[gKey]);
            isCut.push(false);
            cutCoords.push(null);
          }

          if (v0 > 0 !== v1 > 0) {
            const t = v0 / (v0 - v1);
            const cutLon = lonAtGrid(gx + dxCorner[e] + (dxCorner[next] - dxCorner[e]) * t);
            const cutLat = latAtGrid(gy + dyCorner[e] + (dyCorner[next] - dyCorner[e]) * t);
            const cutAo = Math.round(cAo[e] * (1 - t) + cAo[next] * t);
            // Rim edge sits cleanly at base ceramic height 64 (~0.25)
            polyVerts.push(addVertex(cutLon, cutLat, 64, 0, dom, cutAo, 0, 0));
            isCut.push(true);
            cutCoords.push([cutLon, cutLat, cutAo]);
          }
        }

        // Fan triangulate top ceramic polygon
        for (let p = 2; p < polyVerts.length; p++) {
          pushTri(polyVerts[0], polyVerts[p], polyVerts[p - 1]);
        }

        // Extrude Kintsugi side clay/gold wall along every cut segment
        for (let p = 0; p < polyVerts.length; p++) {
          const q = (p + 1) % polyVerts.length;
          if (!isCut[p] || !isCut[q]) continue;
          const [lonA, latA, aoA] = cutCoords[p];
          const [lonB, latB, aoB] = cutCoords[q];
          const dLon = (lonB - lonA) * Math.cos(latA);
          const dLat = latB - latA;
          const len = Math.hypot(dLon, dLat) || 1;
          const nx = -dLat / len;
          const ny = dLon / len;

          // side=1 (upper wall rim), side=2 (deep ceramic base resting in molten gold)
          const topA = addVertex(lonA, latA, 64, 1, dom, aoA, nx, ny);
          const topB = addVertex(lonB, latB, 64, 1, dom, aoB, nx, ny);
          const botA = addVertex(lonA, latA, 64, 2, dom, Math.round(aoA * 0.65), nx, ny);
          const botB = addVertex(lonB, latB, 64, 2, dom, Math.round(aoB * 0.65), nx, ny);
          pushTri(topA, topB, botA);
          pushTri(topB, botB, botA);
        }
      }
    }
  }

  // Pack aligned binary buffer
  const headerBytes = 16;
  const geoBytes = vCount * 2 * 2;
  const metaBytes = vCount * 4;
  const wallBytesRaw = vCount * 2;
  const wallBytesAligned = (wallBytesRaw + 3) & ~3;
  const idxBytes = iCount * 4;
  const totalBytes = headerBytes + geoBytes + metaBytes + wallBytesAligned + idxBytes;

  const outBuf = Buffer.alloc(totalBytes);
  const headerView = new Uint32Array(outBuf.buffer, outBuf.byteOffset, 4);
  headerView[0] = SHARDS_MAGIC;
  headerView[1] = vCount;
  headerView[2] = iCount;
  headerView[3] = 1; // version 1

  let offset = headerBytes;
  Buffer.from(geoBuf.buffer, 0, geoBytes).copy(outBuf, offset);
  offset += geoBytes;

  Buffer.from(metaBuf.buffer, 0, metaBytes).copy(outBuf, offset);
  offset += metaBytes;

  Buffer.from(wallBuf.buffer, 0, wallBytesRaw).copy(outBuf, offset);
  offset += wallBytesAligned;

  Buffer.from(idxBuf.buffer, 0, idxBytes).copy(outBuf, offset);

  const gzShards = zlib.gzipSync(outBuf, { level: 9 });
  const outPath = path.join(rootDir, 'public', 'geo', 'shards.bin');
  fs.writeFileSync(outPath, gzShards);

  return {
    vertexCount: vCount,
    indexCount: iCount,
    triangleCount: iCount / 3,
    rawBytes: totalBytes,
    gzBytes: gzShards.byteLength,
  };
}
