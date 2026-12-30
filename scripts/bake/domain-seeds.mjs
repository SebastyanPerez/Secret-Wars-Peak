// Canonical geographic seeds for the 41 planetary domains (1..41).
// #42 (Knowhere) orbits in space so it is not baked into the surface grid.

export const FIELD_W = 1024;
export const FIELD_H = 512;
export const DIST_MAX = 0.12;

export function shieldLatAtLon(lonDeg) {
  return 90 - ((862 + 54 * (lonDeg / 180) ** 2 - 25) / 1015) * 180;
}

export const SURFACE_DOMAINS = [
  { id: 1, lon: 123.54, lat: 77.98, inner: 0.1955, radius: 0.3933, rugged: 0.65, glow: [0.1, 0.75, 0.2], ramp: ['#1f5a34', '#4f9a3c', '#b9cf6a'] },
  { id: 2, lon: 38.46, lat: 68.7, inner: 0.1373, radius: 0.18, rugged: 0.55, glow: [0.25, 0.35, 0.15], ramp: ['#3b4a45', '#6f7f63', '#b3a77a'] },
  { id: 3, lon: -164.88, lat: 16.8, inner: 0.3059, radius: 0.6419, rugged: 0.85, glow: [0.75, 0.25, 0.15], ramp: ['#33204a', '#6a3f7d', '#b98aa8'] },
  { id: 4, lon: -139.57, lat: 36.77, inner: 0.1528, radius: 0.1954, rugged: 0.22, glow: [0.3, 0.9, 0.55], ramp: ['#5a4478', '#a07a9a', '#e0b896'] },
  { id: 5, lon: -139.29, lat: 3.73, inner: 0.1726, radius: 0.2647, rugged: 0.25, glow: [0.35, 0.85, 1.0], ramp: ['#7c1f22', '#c4402f', '#f0b65a'] },
  { id: 6, lon: -124.38, lat: 23.27, inner: 0.1438, radius: 0.2025, rugged: 0.75, glow: [0.55, 0.35, 0.1], ramp: ['#8a4a2a', '#c67b45', '#ecc48a'] },
  { id: 7, lon: -110.04, lat: 37.48, inner: 0.0561, radius: 0.0757, rugged: 0.3, glow: [0.7, 0.35, 0.9], ramp: ['#3d2a5c', '#7b4d99', '#c9a7d8'] },
  { id: 8, lon: -106.24, lat: 8.23, inner: 0.183, radius: 0.2231, rugged: 0.25, glow: [0.95, 0.3, 0.45], ramp: ['#7d1f4c', '#c2476f', '#efb0a8'] },
  { id: 9, lon: -88.52, lat: 20.74, inner: 0.1594, radius: 0.2083, rugged: 0.35, glow: [0.55, 0.45, 0.15], ramp: ['#5b5a26', '#a08a3a', '#e0c878'] },
  { id: 10, lon: -66.59, lat: -16.95, inner: 0.188, radius: 0.291, rugged: 0.85, glow: [0.85, 0.35, 0.95], ramp: ['#1f6f6b', '#d0527c', '#f7c95e'] },
  { id: 11, lon: -86.41, lat: 3.3, inner: 0.1398, radius: 0.1834, rugged: 0.92, glow: [0.45, 0.7, 0.4], ramp: ['#3f6b58', '#8fae8a', '#eef0e2'] },
  { id: 12, lon: -60.82, lat: 17.65, inner: 0.2806, radius: 0.3617, rugged: 0.2, glow: [0.95, 0.82, 0.45], ramp: ['#5c7fa8', '#c9a6b8', '#f6ead8'] },
  { id: 13, lon: -28.05, lat: -21.16, inner: 0.1566, radius: 0.2119, rugged: 0.7, glow: [0.8, 0.25, 0.1], ramp: ['#7e2f1c', '#c9562f', '#f0a565'] },
  { id: 14, lon: -38.18, lat: 31.29, inner: 0.1222, radius: 0.2161, rugged: 0.88, glow: [0.55, 0.85, 1.0], ramp: ['#33506e', '#7f9db4', '#e8e3cf'] },
  { id: 15, lon: -29.18, lat: -0.49, inner: 0.1806, radius: 0.2196, rugged: 0.6, glow: [0.45, 0.75, 0.45], ramp: ['#2f4f7a', '#6d8f6a', '#d6d2a4'] },
  { id: 16, lon: -47.46, lat: -25.66, inner: 0.1352, radius: 0.1671, rugged: 0.25, glow: [0.95, 0.55, 0.25], ramp: ['#8a3a1e', '#dd7a3a', '#f8d39a'] },
  { id: 17, lon: -57.59, lat: -37.9, inner: 0.0662, radius: 0.0966, rugged: 0.18, glow: [0.6, 0.85, 0.6], ramp: ['#58a88c', '#a9dcb4', '#fbe7a1'] },
  { id: 18, lon: -14.84, lat: 20.18, inner: 0.0254, radius: 0.0655, rugged: 0.65, glow: [0.95, 0.85, 0.35], ramp: ['#3f7a4b', '#d9b13c', '#fff0ae'] },
  { id: 19, lon: 11.88, lat: 4.43, inner: 0.1734, radius: 0.3057, rugged: 0.82, glow: [0.15, 1.0, 0.48], ramp: ['#16382c', '#2f6b4d', '#9fb58a'] },
  { id: 20, lon: -10.76, lat: 9.77, inner: 0.0904, radius: 0.1184, rugged: 0.2, glow: [0.85, 0.75, 0.5], ramp: ['#4e5a66', '#8f9aa0', '#e2ddcc'] },
  { id: 21, lon: -6.68, lat: -6.26, inner: 0.1846, radius: 0.2278, rugged: 0.25, glow: [0.8, 0.7, 0.45], ramp: ['#9a8460', '#d8c49a', '#f6ecd2'] },
  { id: 22, lon: 19.76, lat: -25.24, inner: 0.2163, radius: 0.3433, rugged: 0.55, glow: [0.9, 0.45, 0.2], ramp: ['#3c4a33', '#77805a', '#c4b78a'] },
  { id: 23, lon: -40.57, lat: -37.76, inner: 0.0859, radius: 0.1081, rugged: 0.2, glow: [0.7, 0.95, 0.35], ramp: ['#4a3f6b', '#b85c86', '#f3c6a0'] },
  { id: 24, lon: -25.1, lat: -44.23, inner: 0.117, radius: 0.1625, rugged: 0.65, glow: [0.3, 0.4, 0.15], ramp: ['#4b5a24', '#8d8a3c', '#d9bf7c'] },
  { id: 25, lon: 1.9, lat: -48.3, inner: 0.143, radius: 0.3027, rugged: 0.95, glow: [1.0, 0.38, 0.08], ramp: ['#2e3a3f', '#8a3b2a', '#f0893e'] },
  { id: 26, lon: 36.77, lat: -43.24, inner: 0.1177, radius: 0.1561, rugged: 0.35, glow: [0.35, 0.75, 0.25], ramp: ['#23412c', '#5d6b3d', '#c9b75c'] },
  { id: 27, lon: 76.15, lat: 4.01, inner: 0.286, radius: 0.383, rugged: 0.2, glow: [0.25, 0.95, 1.0], ramp: ['#24335e', '#4f7fa6', '#b7e0dc'] },
  { id: 28, lon: 53.37, lat: -42.96, inner: 0.0868, radius: 0.1137, rugged: 0.22, glow: [0.9, 0.6, 0.3], ramp: ['#8c2f33', '#c98f5a', '#f2dca6'] },
  { id: 29, lon: 49.29, lat: 13.85, inner: 0.1695, radius: 0.238, rugged: 0.35, glow: [0.9, 0.25, 0.45], ramp: ['#5a1530', '#a8324a', '#e6b3a0'] },
  { id: 30, lon: 98.09, lat: 27.63, inner: 0.2102, radius: 0.3057, rugged: 0.45, glow: [0.85, 0.7, 0.3], ramp: ['#4a3f55', '#8b7796', '#d8c7d0'] },
  { id: 31, lon: 137.46, lat: -12.16, inner: 0.4023, radius: 0.5309, rugged: 0.8, glow: [0.75, 0.35, 0.15], ramp: ['#9a5428', '#d58f4c', '#f2d29a'] },
  { id: 32, lon: 122.98, lat: 28.76, inner: 0.1631, radius: 0.2624, rugged: 0.3, glow: [0.35, 0.9, 0.7], ramp: ['#1e5f5a', '#4fa588', '#d6e59a'] },
  { id: 33, lon: 157.57, lat: 26.51, inner: 0.1595, radius: 0.2022, rugged: 0.28, glow: [0.9, 0.8, 0.35], ramp: ['#2d5f3a', '#7fae4a', '#f4d95c'] },
  { id: 34, lon: 61.38, lat: 28.48, inner: 0.1197, radius: 0.1533, rugged: 0.32, glow: [0.85, 0.35, 0.75], ramp: ['#43265e', '#a3487a', '#f0b24f'] },
  { id: 35, lon: 105.54, lat: -54.07, inner: 0.103, radius: 0.1454, rugged: 0.38, glow: [0.45, 0.95, 0.75], ramp: ['#2f8a78', '#8fcf8e', '#fbf0b8'] },
  { id: 36, lon: 95.98, lat: -28.76, inner: 0.1597, radius: 0.2062, rugged: 0.72, glow: [1.0, 0.18, 0.32], ramp: ['#2b1430', '#8c1f3f', '#e8dfe0'] },
  { id: 37, lon: 154.9, lat: -50.98, inner: 0.2197, radius: 0.4091, rugged: 0.92, glow: [1.0, 0.32, 0.1], ramp: ['#2a0d12', '#8e1d1a', '#f0742c'] },
  { id: 38, lon: 154.62, lat: -77.13, inner: 0.1649, radius: 0.2278, rugged: 0.78, glow: [0.45, 0.85, 0.45], ramp: ['#2f3530', '#66705a', '#a9a88c'], south: true },
  { id: 39, lon: -97.8, lat: -73.9, inner: 0.1882, radius: 0.2389, rugged: 0.25, glow: [1.0, 0.16, 0.12], ramp: ['#4b535c', '#97a1a8', '#e6e9e6'], south: true },
  { id: 40, lon: 21.73, lat: -71.51, inner: 0.1952, radius: 0.2761, rugged: 0.85, glow: [0.75, 0.45, 1.0], ramp: ['#3a2a66', '#8a5aa6', '#f0b9d0'], south: true },
  { id: 41, lon: -21.59, lat: -58.57, inner: 0.0247, radius: 0.2266, rugged: 0.5, glow: [0.95, 0.72, 0.3], ramp: ['#8a4a1c', '#cf7f33', '#f0b565'], shield: true },
];
