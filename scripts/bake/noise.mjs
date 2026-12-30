// Deterministic 3D/2D value, ridge and Worley noise helpers for offline baking

const PERM = new Uint8Array(512);
{
  let seed = 6161999;
  const arr = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    seed = (Math.imul(seed, 16807) >>> 0) % 2147483647;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  for (let i = 0; i < 512; i++) PERM[i] = arr[i & 255];
}

export function hash3(ix, iy, iz) {
  return PERM[PERM[PERM[ix & 255] + (iy & 255)] + (iz & 255)] / 255;
}

export function vnoise3(x, y, z) {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  const fx = x - X;
  const fy = y - Y;
  const fz = z - Z;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);

  const a = hash3(X, Y, Z);
  const b = hash3(X + 1, Y, Z);
  const c = hash3(X, Y + 1, Z);
  const d = hash3(X + 1, Y + 1, Z);
  const e = hash3(X, Y, Z + 1);
  const f = hash3(X + 1, Y, Z + 1);
  const g = hash3(X, Y + 1, Z + 1);
  const h = hash3(X + 1, Y + 1, Z + 1);

  const k1 = a + (b - a) * u;
  const k2 = c + (d - c) * u;
  const k3 = e + (f - e) * u;
  const k4 = g + (h - g) * u;
  const m1 = k1 + (k2 - k1) * v;
  const m2 = k3 + (k4 - k3) * v;
  return m1 + (m2 - m1) * w;
}

export function fbm3(x, y, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise3(x, y, z) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = x * 2.03 + 1.7;
    const ny = y * 2.03 - 0.9;
    const nz = z * 2.03 + 3.1;
    x = nx;
    y = ny;
    z = nz;
  }
  return sum / norm;
}

export function ridge3(x, y, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(vnoise3(x, y, z) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    x = x * 2.07 + 5.3;
    y = y * 2.07 + 2.1;
    z = z * 2.07 - 1.9;
  }
  return sum / norm;
}

/**
 * Tileable 2D periodic noise on [0..1) x [0..1) with integer period `per`.
 */
export function tileNoise2D(u, v, per) {
  const px = u * per;
  const py = v * per;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const mod = (n, m) => ((n % m) + m) % m;
  const x0 = mod(ix, per);
  const x1 = mod(ix + 1, per);
  const y0 = mod(iy, per);
  const y1 = mod(iy + 1, per);

  const a = hash3(x0, y0, per * 7);
  const b = hash3(x1, y0, per * 7);
  const c = hash3(x0, y1, per * 7);
  const d = hash3(x1, y1, per * 7);

  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

export function tileFbm2D(u, v, basePer = 4, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let per = basePer;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise2D(u, v, per) * amp;
    norm += amp;
    amp *= 0.5;
    per *= 2;
  }
  return sum / norm;
}

export function tileWorley2D(u, v, cells = 6) {
  const px = u * cells;
  const py = v * cells;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const mod = (n, m) => ((n % m) + m) % m;

  let f1 = 9;
  let f2 = 9;
  let cellHash = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = mod(ix + dx, cells);
      const cy = mod(iy + dy, cells);
      const jx = 0.15 + 0.7 * hash3(cx, cy, 19);
      const jy = 0.15 + 0.7 * hash3(cx, cy, 73);
      const d = Math.hypot(dx + jx - fx, dy + jy - fy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellHash = hash3(cx, cy, 131);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2, edge: f2 - f1, cellHash };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
