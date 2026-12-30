export const FIELD_W = 1024;
export const FIELD_H = 512;
export const DIST_MAX = 0.12;
export const SHARDS_MAGIC = 0x48535742; // "BWSH"
export const GEO_QUANT_SCALE = 10430;

export interface DecodedGeoField {
  width: number;
  height: number;
  /** Raw backing buffer (width * height * 4 = 2.09 MB total, zero extra copies) */
  ids: Uint8Array;
  dist: Uint8Array;
  coast: Uint8Array;
  heightMap: Uint8Array;
  domainAt: (lonDeg: number, latDeg: number) => number;
  heightAt: (lonDeg: number, latDeg: number) => number;
  edgeDistAt: (lonDeg: number, latDeg: number) => number;
  coastSignedAt: (lonDeg: number, latDeg: number) => number;
  groundBilinearAt: (lonDeg: number, latDeg: number) => number;
}

export interface DecodedShardsBuffer {
  vertexCount: number;
  indexCount: number;
  triangleCount: number;
  rawByteLength: number;
  /** Quantized [lonRad * 10430, latRad * 10430] -> 4 bytes/vertex */
  aGeo: Int16Array;
  /** Packed [heightByte, sideType, domainId, aoByte] -> 4 bytes/vertex */
  aMeta: Uint8Array;
  /** Quantized [nx * 127, ny * 127] -> 2 bytes/vertex */
  aWallN: Int8Array;
  /** Triangle indices */
  indices: Uint32Array;
}

/**
 * Decompresses Gzip ArrayBuffer using standard Web Streams DecompressionStream('gzip').
 * If the buffer is already uncompressed (no 0x1f 0x8b magic), returns it directly.
 */
export async function decompressGzipBuffer(input: ArrayBuffer | Uint8Array): Promise<ArrayBuffer> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const isGzip = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) {
    return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? (bytes.buffer as ArrayBuffer)
      : bytes.slice().buffer;
  }

  const ds = new DecompressionStream('gzip');
  const blob = new Blob([bytes as unknown as BlobPart]);
  const stream = blob.stream().pipeThrough(ds);
  return await new Response(stream).arrayBuffer();
}

function indexAt(lonDeg: number, latDeg: number): number {
  const u = ((((lonDeg + 180) / 360) % 1) + 1) % 1;
  const ix = Math.floor(u * FIELD_W);
  const iy = Math.min(FIELD_H - 1, Math.max(0, Math.floor(((90 - latDeg) / 180) * FIELD_H)));
  return iy * FIELD_W + ix;
}

/**
 * Zero-copy decoder for `field.bin` (4 contiguous Uint8 planes: ids, dist, coast, height).
 */
export function decodeGeoField(uncompressedBuffer: ArrayBuffer): DecodedGeoField {
  const planeSize = FIELD_W * FIELD_H;
  const expectedBytes = planeSize * 4;
  if (uncompressedBuffer.byteLength !== expectedBytes) {
    throw new Error(
      `Invalid field.bin size: expected ${expectedBytes} bytes, received ${uncompressedBuffer.byteLength}`
    );
  }

  const all = new Uint8Array(uncompressedBuffer);
  const ids = all.subarray(0, planeSize);
  const dist = all.subarray(planeSize, planeSize * 2);
  const coast = all.subarray(planeSize * 2, planeSize * 3);
  const heightMap = all.subarray(planeSize * 3, planeSize * 4);

  return {
    width: FIELD_W,
    height: FIELD_H,
    ids,
    dist,
    coast,
    heightMap,
    domainAt: (lonDeg, latDeg) => ids[indexAt(lonDeg, latDeg)],
    heightAt: (lonDeg, latDeg) => heightMap[indexAt(lonDeg, latDeg)] / 255,
    edgeDistAt: (lonDeg, latDeg) => (dist[indexAt(lonDeg, latDeg)] / 255) * DIST_MAX,
    coastSignedAt: (lonDeg, latDeg) => ((coast[indexAt(lonDeg, latDeg)] - 127.5) / 127) * DIST_MAX,
    groundBilinearAt: (lonDeg, latDeg) => {
      const u = (((((lonDeg + 180) / 360) % 1) + 1) % 1) * FIELD_W - 0.5;
      const v = Math.min(FIELD_H - 1.001, Math.max(0, ((90 - latDeg) / 180) * FIELD_H - 0.5));
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      const wrapX = (x: number) => ((x % FIELD_W) + FIELD_W) % FIELD_W;
      const h00 = heightMap[y0 * FIELD_W + wrapX(x0)] / 255;
      const h10 = heightMap[y0 * FIELD_W + wrapX(x0 + 1)] / 255;
      const h01 = heightMap[(y0 + 1) * FIELD_W + wrapX(x0)] / 255;
      const h11 = heightMap[(y0 + 1) * FIELD_W + wrapX(x0 + 1)] / 255;
      return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
    },
  };
}

/**
 * Zero-copy decoder for `shards.bin` (quantized Kintsugi ceramic plates + extruded walls).
 */
export function decodeShardsBuffer(uncompressedBuffer: ArrayBuffer): DecodedShardsBuffer {
  if (uncompressedBuffer.byteLength < 16) {
    throw new Error('Invalid shards.bin: buffer shorter than 16-byte header');
  }
  const header = new Uint32Array(uncompressedBuffer, 0, 4);
  if (header[0] !== SHARDS_MAGIC) {
    throw new Error(`Invalid shards.bin magic: 0x${header[0].toString(16)}`);
  }

  const vertexCount = header[1];
  const indexCount = header[2];

  const geoBytes = vertexCount * 4;
  const metaBytes = vertexCount * 4;
  const wallBytesRaw = vertexCount * 2;
  const wallBytesAligned = (wallBytesRaw + 3) & ~3;
  const idxBytes = indexCount * 4;
  const expectedTotal = 16 + geoBytes + metaBytes + wallBytesAligned + idxBytes;

  if (uncompressedBuffer.byteLength !== expectedTotal) {
    throw new Error(
      `Corrupted shards.bin length: expected ${expectedTotal}, got ${uncompressedBuffer.byteLength}`
    );
  }

  let offset = 16;
  const aGeo = new Int16Array(uncompressedBuffer, offset, vertexCount * 2);
  offset += geoBytes;

  const aMeta = new Uint8Array(uncompressedBuffer, offset, vertexCount * 4);
  offset += metaBytes;

  const aWallN = new Int8Array(uncompressedBuffer, offset, vertexCount * 2);
  offset += wallBytesAligned;

  const indices = new Uint32Array(uncompressedBuffer, offset, indexCount);

  return {
    vertexCount,
    indexCount,
    triangleCount: indexCount / 3,
    rawByteLength: uncompressedBuffer.byteLength,
    aGeo,
    aMeta,
    aWallN,
    indices,
  };
}

export async function fetchGeoField(url = '/geo/field.bin'): Promise<DecodedGeoField> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const compressed = await res.arrayBuffer();
  const raw = await decompressGzipBuffer(compressed);
  return decodeGeoField(raw);
}

export async function fetchShardsBuffer(url = '/geo/shards.bin'): Promise<DecodedShardsBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const compressed = await res.arrayBuffer();
  const raw = await decompressGzipBuffer(compressed);
  return decodeShardsBuffer(raw);
}
