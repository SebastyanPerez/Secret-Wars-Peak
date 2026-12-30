import * as THREE from 'three';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const FLAT_HALF_W = 2.35;
export const FLAT_HALF_H = FLAT_HALF_W / 1.77;

export const ELEVATION_SCALE = 0.064;
export const WALL_BASE_RADIUS = 0.946;
export const OCEAN_RADIUS = 0.974;

/**
 * Horizontal compression curve of Marvel's oval Battleworld map projection at latitude `latDeg`.
 */
export function ovalWidthScale(latDeg: number): number {
  const norm = Math.min(1, Math.abs(latDeg) / 90);
  return 1 - 0.56 * Math.pow(norm, 2.2);
}

/**
 * Matches the vertex shader height formula bit-for-bit:
 * sealed porcelain shows subtle low relief; unsealed domains rise to full terrain elevation.
 */
export function computeSurfaceRadius(heightNorm: number, firedProgress: number, liftOffset = 0): number {
  const sealedH = 0.25 + (heightNorm - 0.25) * 0.22;
  const h = sealedH + (heightNorm - sealedH) * firedProgress;
  return 1 + (h - 0.25) * ELEVATION_SCALE + liftOffset;
}

export interface SurfaceFrame {
  position: THREE.Vector3;
  east: THREE.Vector3;
  north: THREE.Vector3;
  up: THREE.Vector3;
}

/**
 * Projects `(lonDeg, latDeg, radius)` onto the 3D Battleworld surface, seamlessly blending
 * between the 3D Sphere (`flatMix = 0`) and the Oval Comic Map (`flatMix = 1`).
 * Reuses `target` vectors when provided to guarantee zero GC allocations per frame.
 */
export function placeOnBattleworld(
  lonDeg: number,
  latDeg: number,
  radius: number,
  flatMix: number,
  target?: SurfaceFrame
): SurfaceFrame {
  const frame: SurfaceFrame = target ?? {
    position: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    up: new THREE.Vector3(),
  };

  const lonRad = lonDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;
  const cl = Math.cos(latRad);
  const sl = Math.sin(latRad);
  const co = Math.cos(lonRad);
  const so = Math.sin(lonRad);

  // Spherical unit vectors
  const ux = cl * so;
  const uy = sl;
  const uz = cl * co;

  const ex = co;
  const ey = 0;
  const ez = -so;

  const nx = -sl * so;
  const ny = cl;
  const nz = -sl * co;

  // Oval flat projection coordinates
  const hw = ovalWidthScale(latDeg);
  const fx = (lonDeg / 180) * hw * FLAT_HALF_W;
  const fy = (latDeg / 90) * FLAT_HALF_H;
  const fz = radius - 1;

  const m = flatMix;
  const inv = 1 - m;

  frame.position.set(ux * radius * inv + fx * m, uy * radius * inv + fy * m, uz * radius * inv + fz * m);
  frame.east.set(ex * inv + 1 * m, ey * inv, ez * inv).normalize();
  frame.north.set(nx * inv, ny * inv + 1 * m, nz * inv).normalize();
  frame.up.set(ux * inv, uy * inv, uz * inv + 1 * m).normalize();

  return frame;
}

export function wrapLonDeg(lonDeg: number): number {
  return ((((lonDeg + 180) % 360) + 360) % 360) - 180;
}
