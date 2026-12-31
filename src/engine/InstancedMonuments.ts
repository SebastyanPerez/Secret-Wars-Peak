import * as THREE from 'three';
import { DOMAINS } from '../data/domains';
import type { DecodedGeoField } from './GeoFieldLoader';
import {
  DEG2RAD,
  ELEVATION_SCALE,
  FLAT_HALF_H,
  FLAT_HALF_W,
  RAD2DEG,
  wrapLonDeg,
} from './GlobeProjection';

export type PrimitiveKind = 'box' | 'cyl' | 'cone' | 'pyr' | 'dome' | 'ring';

export interface StageClearingZone {
  domainId: number;
  lon: number;
  lat: number;
  scale: number;
  upOffset: number;
}

export interface MonumentObstacleFootprint {
  domainId: number;
  lonDeg: number;
  latDeg: number;
  radiusRad: number;
  baseUpWorld: number;
  topUpWorld: number;
}

export function angularDistanceRad(lonADeg: number, latADeg: number, lonBDeg: number, latBDeg: number): number {
  const dLat = (latBDeg - latADeg) * DEG2RAD;
  const meanCosLat = Math.max(0.18, Math.cos(((latADeg + latBDeg) * 0.5) * DEG2RAD));
  const dLon = wrapLonDeg(lonBDeg - lonADeg) * DEG2RAD * meanCosLat;
  return Math.hypot(dLon, dLat);
}

interface InstanceRecord {
  lonRad: number;
  latRad: number;
  groundH: number;
  domainId: number;
  lx: number;
  ly: number;
  lz: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  r: number;
  g: number;
  b: number;
  glow: number;
}

export function shieldLatAtLon(lonDeg: number): number {
  return 90 - ((862 + 54 * Math.pow(lonDeg / 180, 2) - 25) / 1015) * 180;
}

function createPrimitiveGeometries(): Record<PrimitiveKind, THREE.BufferGeometry> {
  // Orient all primitives so local +Z is "Up" from the terrain surface (matching placeBattleworld F basis: X=East, Y=North, Z=Up)
  const liftZ = (g: THREE.BufferGeometry) => {
    g.computeVertexNormals();
    return g;
  };

  const box = liftZ(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5));
  const cyl = liftZ(new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const cone = liftZ(new THREE.ConeGeometry(0.5, 1, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5));
  const pyr = liftZ(
    new THREE.ConeGeometry(Math.SQRT1_2, 1, 4)
      .rotateY(Math.PI / 4)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 0.5)
  );
  const dome = liftZ(
    new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(Math.PI / 2)
      .scale(1, 1, 2)
  );
  const ring = liftZ(new THREE.TorusGeometry(0.44, 0.065, 6, 20));

  return { box, cyl, cone, pyr, dome, ring };
}

class MonumentBuilder {
  public readonly buckets: Record<PrimitiveKind, InstanceRecord[]> = {
    box: [],
    cyl: [],
    cone: [],
    pyr: [],
    dome: [],
    ring: [],
  };

  private readonly field: DecodedGeoField | null;
  private readonly stageClearings: ReadonlyMap<number, StageClearingZone> | null;
  private readonly heroOnlyDryRun: boolean;
  public readonly obstacles: MonumentObstacleFootprint[] = [];
  private domainId = 1;
  private anchorLon = 0;
  private anchorLat = 0;
  private unitScale = 0.05;
  private seed = 1;
  private readonly tmpColor = new THREE.Color();

  constructor(
    field: DecodedGeoField | null,
    stageClearings: ReadonlyMap<number, StageClearingZone> | null = null,
    heroOnlyDryRun = false
  ) {
    this.field = field;
    this.stageClearings = stageClearings;
    this.heroOnlyDryRun = heroOnlyDryRun;
  }

  public begin(domainId: number, lonDeg: number, latDeg: number, scale: number, salt = 0): void {
    this.domainId = domainId;
    this.anchorLon = lonDeg;
    this.anchorLat = latDeg;
    this.unitScale = scale;
    let h = Math.imul(domainId * 7919 + salt * 104729 + 1, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    this.seed = ((h ^ (h >>> 13)) >>> 0) % 0x7ffffffe + 1;
  }

  public rnd(): number {
    this.seed = (this.seed * 48271) % 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  public range(lo: number, hi: number): number {
    return lo + this.rnd() * (hi - lo);
  }

  public pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.rnd() * arr.length)];
  }

  public add(
    kind: PrimitiveKind,
    eastUnits: number,
    northUnits: number,
    upUnits: number,
    wUnits: number,
    dUnits: number,
    hUnits: number,
    hexColor: string,
    opts: { rx?: number; ry?: number; rz?: number; glow?: number; force?: boolean } = {}
  ): boolean {
    const s = this.unitScale;
    // If near anchor, lock onto exact terrain lat/lon; if elevated part of same structure, keep anchor ground
    const latDeg = this.anchorLat + northUnits * s * RAD2DEG;
    if (Math.abs(latDeg) > 87.5) return false;
    const cosLat = Math.max(0.2, Math.cos(latDeg * DEG2RAD));
    const lonDeg = ((((this.anchorLon + (eastUnits * s * RAD2DEG) / cosLat + 180) % 360) + 360) % 360) - 180;

    if (this.heroOnlyDryRun && !opts.force) {
      return false;
    }

    if (!opts.force && this.field && this.field.domainAt(lonDeg, latDeg) !== this.domainId) {
      return false;
    }

    const baseUpWorld = upUnits * s;
    const heightWorld = hUnits * s;
    const footprintRadiusRad = Math.max(wUnits, dUnits) * s * 0.54;
    // Floating arches/canopies well above actor heads (baseUpWorld > 0.045) or flat ground decals (hUnits <= 0.12) don't block actors
    const blocksGroundActors = heightWorld > 0.004 && hUnits > 0.12 && baseUpWorld < 0.045;

    // Exclude procedural city buildings, trees & spires from spawning inside the active 3D character battle plaza!
    if (!opts.force && blocksGroundActors && this.stageClearings) {
      const stage = this.stageClearings.get(this.domainId);
      if (stage) {
        const dist = angularDistanceRad(lonDeg, latDeg, stage.lon, stage.lat);
        if (dist < stage.scale * 2.45 + footprintRadiusRad) {
          return false;
        }
      }
    }

    if (blocksGroundActors) {
      this.obstacles.push({
        domainId: this.domainId,
        lonDeg,
        latDeg,
        radiusRad: footprintRadiusRad,
        baseUpWorld,
        topUpWorld: baseUpWorld + heightWorld,
      });
    }

    if (this.heroOnlyDryRun) {
      return true;
    }

    const groundH = this.field ? this.field.groundBilinearAt(lonDeg, latDeg) : 0.25;
    this.tmpColor.set(hexColor);

    this.buckets[kind].push({
      lonRad: lonDeg * DEG2RAD,
      latRad: latDeg * DEG2RAD,
      groundH,
      domainId: this.domainId,
      lx: 0,
      ly: 0,
      lz: upUnits * s - 0.0012,
      sx: wUnits * s,
      sy: dUnits * s,
      sz: hUnits * s,
      rx: opts.rx ?? 0,
      ry: opts.ry ?? 0,
      rz: opts.rz ?? 0,
      r: Math.round(Math.min(1, this.tmpColor.r) * 255),
      g: Math.round(Math.min(1, this.tmpColor.g) * 255),
      b: Math.round(Math.min(1, this.tmpColor.b) * 255),
      glow: Math.round(Math.min(1, Math.max(0, opts.glow ?? 0)) * 255),
    });
    return true;
  }

  public tree(e: number, n: number, sz: number, foliageHex: string): void {
    if (!this.add('cyl', e, n, 0, sz * 0.16, sz * 0.16, sz * 0.45, '#6b4f35')) return;
    this.add('cone', e, n, sz * 0.3, sz * 0.85, sz * 0.85, sz * 0.65, foliageHex);
    this.add('cone', e, n, sz * 0.68, sz * 0.58, sz * 0.58, sz * 0.52, foliageHex);
  }

  public trees(count: number, rMin: number, rMax: number, palette: readonly string[], size = 0.32): void {
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + this.rnd() * 0.45;
      const rad = rMin + (rMax - rMin) * Math.sqrt((i + 0.5) / count);
      this.tree(Math.cos(ang) * rad, Math.sin(ang) * rad, size * this.range(0.75, 1.25), this.pick(palette));
    }
  }

  public city(
    count: number,
    radius: number,
    minH: number,
    maxH: number,
    palette: readonly string[],
    opts: { r0?: number; w?: number; spireHex?: string; glow?: number } = {}
  ): void {
    const r0 = opts.r0 ?? 0;
    const baseW = opts.w ?? 0.18;
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + this.rnd() * 0.4;
      const rad = r0 + (radius - r0) * Math.sqrt((i + 0.5) / count);
      const e = Math.cos(ang) * rad;
      const n = Math.sin(ang) * rad;
      const centerFactor = 1 - i / count;
      const w = baseW * this.range(0.75, 1.2);
      const h = this.range(minH, minH + (maxH - minH) * (0.25 + 0.75 * centerFactor));
      const col = this.pick(palette);
      if (this.add('box', e, n, 0, w, w * this.range(0.8, 1.15), h, col)) {
        if (h > maxH * 0.55) {
          this.add('box', e, n, h, w * 0.58, w * 0.58, h * 0.22, col, { force: true });
          if (opts.spireHex && h > maxH * 0.68) {
            this.add('cone', e, n, h * 1.2, w * 0.3, w * 0.3, h * 0.36, opts.spireHex, {
              glow: opts.glow ?? 0.7,
              force: true,
            });
          }
        }
      }
    }
  }

  public castle(size: number, stoneHex: string, roofHex: string, spireBoost = 1): void {
    this.add('box', 0, 0, 0, 0.9 * size, 0.72 * size, 0.55 * size, stoneHex, { force: true });
    for (const [tx, ty] of [
      [-0.48, -0.38],
      [0.48, -0.38],
      [-0.48, 0.38],
      [0.48, 0.38],
    ]) {
      this.add('cyl', tx * size, ty * size, 0, 0.24 * size, 0.24 * size, 0.82 * size, stoneHex, { force: true });
      this.add('cone', tx * size, ty * size, 0.82 * size, 0.32 * size, 0.32 * size, 0.45 * size, roofHex, {
        force: true,
      });
    }
    this.add('cyl', 0, 0.06 * size, 0, 0.36 * size, 0.36 * size, 1.32 * size * spireBoost, stoneHex, { force: true });
    this.add(
      'cone',
      0,
      0.06 * size,
      1.32 * size * spireBoost,
      0.46 * size,
      0.46 * size,
      0.62 * size * spireBoost,
      roofHex,
      { force: true }
    );
  }

  public volcano(e: number, n: number, width: number, height: number, rockHex: string): void {
    this.add('cone', e, n, 0, width * 1.45, width * 1.45, height, rockHex, { force: true });
    this.add('cyl', e, n, height * 0.82, width * 0.34, width * 0.34, height * 0.14, '#ff6818', {
      glow: 0.95,
      force: true,
    });
    this.add('dome', e + width * 0.08, n, height * 1.08, width * 0.42, width * 0.42, height * 0.25, '#6d625a', {
      force: true,
    });
  }

  public dinoSilhouette(e: number, n: number, sz: number, skinHex: string): void {
    this.add('dome', e, n, sz * 0.32, sz * 0.62, sz * 0.34, sz * 0.38, skinHex, { force: true });
    this.add('box', e + sz * 0.34, n, sz * 0.62, sz * 0.36, sz * 0.24, sz * 0.26, skinHex, { force: true });
    this.add('cyl', e - sz * 0.1, n - sz * 0.1, 0, sz * 0.1, sz * 0.1, sz * 0.36, skinHex, { force: true });
    this.add('cyl', e - sz * 0.1, n + sz * 0.1, 0, sz * 0.1, sz * 0.1, sz * 0.36, skinHex, { force: true });
    this.add('cone', e - sz * 0.42, n, sz * 0.36, sz * 0.18, sz * 0.18, sz * 0.55, skinHex, {
      ry: -1.25,
      force: true,
    });
  }
}

function populateHeroLandmarks(b: MonumentBuilder, id: number, density: number): void {
  const sc = (n: number) => Math.max(4, Math.round(n * density));

  switch (id) {
    case 1: // Greenland: Gamma Volcano + Red T-Rex + Forest
      b.volcano(-0.65, 0.45, 1.35, 1.25, '#48483a');
      b.dinoSilhouette(0.35, -0.15, 0.85, '#c03026');
      b.trees(sc(28), 0.45, 2.2, ['#4f9a3c', '#8cc24a', '#2e6e3a'], 0.4);
      break;
    case 2: // Dystopia: Maestro's Ruined Dome & Broken Towers
      b.add('dome', 0, 0.15, 0, 1.2, 1.1, 0.55, '#6e7562', { force: true });
      b.city(sc(14), 1.65, 0.35, 1.1, ['#6d7466', '#858a74', '#565d54'], { r0: 0.7 });
      break;
    case 3: // Domain of Apocalypse: Stepped Ziggurat + Glowing Pyramidion
      b.add('box', 0, 0, 0, 1.55, 1.55, 0.26, '#54376b', { force: true });
      b.add('box', 0, 0, 0.26, 1.1, 1.1, 0.26, '#6d4a86', { force: true });
      b.add('pyr', 0, 0, 0.52, 0.56, 0.56, 0.68, '#8fd4e8', { glow: 0.65, force: true });
      b.city(sc(16), 2.2, 0.2, 0.55, ['#5b4a63', '#7a6880'], { r0: 1.2 });
      break;
    case 4: // Egyptia: Lunar Pyramids + Khonshu Ring
      for (const [px, py, pw, ph] of [
        [0, 0.15, 1.22, 0.96],
        [0.95, -0.35, 0.72, 0.58],
        [-0.9, -0.4, 0.62, 0.48],
      ]) {
        b.add('pyr', px, py, 0, pw, pw, ph, '#3f3652', { force: true });
        b.add('pyr', px, py, ph * 0.82, pw * 0.22, pw * 0.22, ph * 0.22, '#9effc8', { glow: 0.9, force: true });
      }
      b.add('ring', 0, 0.15, 1.32, 0.48, 0.48, 0.48, '#f8f2dc', { rx: 1.57, glow: 0.75, force: true });
      break;
    case 5: // Technopolis: Stark Copper Towers + Energy Rings
      for (const [tx, ty, th] of [
        [0, 0.08, 1.48],
        [-0.68, 0.36, 1.12],
        [0.72, 0.28, 1.2],
      ]) {
        b.add('cyl', tx, ty, 0, 0.32, 0.32, th, '#9c5a40', { force: true });
        b.add('ring', tx, ty, th * 0.68, 0.46, 0.46, 0.46, '#e2a84b', { glow: 0.5, force: true });
        b.add('dome', tx, ty, th, 0.36, 0.36, 0.22, '#d49448', { force: true });
      }
      b.city(sc(22), 1.65, 0.28, 1.15, ['#8a5a44', '#a8432f', '#b98a5a'], {
        r0: 0.45,
        spireHex: '#ffd26a',
        glow: 0.75,
      });
      break;
    case 6: // Valley of Doom: Timely Main Street + Red Mesas
      for (let i = 0; i < 5; i++) {
        for (const side of [-1, 1]) {
          b.add('box', -0.6 + i * 0.3, side * 0.32, 0, 0.24, 0.22, 0.28, '#b68654', { force: true });
        }
      }
      b.add('cyl', -1.1, 0.8, 0, 0.68, 0.68, 0.85, '#b5623a');
      b.add('cyl', 1.15, 0.85, 0, 0.62, 0.62, 0.78, '#c87648');
      break;
    case 7: // Spider-Island
    case 16: // Arachnia
      b.city(sc(22), 1.35, 0.35, 1.25, ['#4a8e94', '#6d5c88', '#d48858'], {
        spireHex: '#f4efe2',
        glow: 0.55,
      });
      b.add('ring', 0, 0, 0.85, 0.9, 0.9, 0.3, '#f4efe2', { glow: 0.35, force: true });
      break;
    case 8: // The Regency
      b.add('box', 0, 0, 0, 0.44, 0.44, 1.52, '#e4e0dc', { force: true });
      b.add('ring', 0, 0, 1.15, 0.65, 0.65, 0.4, '#ff4545', { glow: 0.8, force: true });
      b.city(sc(18), 1.6, 0.25, 0.8, ['#d29896', '#b65a6b', '#8a3550'], { r0: 0.65 });
      break;
    case 9: // King James' England
    case 15: // Higher Avalon
      b.castle(0.92, '#dfd7c2', id === 15 ? '#3b5f92' : '#6b3e2b', 1.12);
      b.trees(sc(16), 0.9, 1.85, ['#4b7d48', '#6d9a52'], 0.3);
      break;
    case 10: // Weirdworld: Floating Crystal Isle & Wizard Tower
      b.add('cone', 0, 0, 0.55, 1.6, 1.6, 0.85, '#8a4a6a', { rx: Math.PI, force: true });
      b.add('cyl', 0, 0, 0.58, 1.55, 1.55, 0.14, '#58ad56', { force: true });
      b.add('pyr', 0.35, 0.25, 0.72, 0.38, 0.38, 0.95, '#d0527c', { glow: 0.6, force: true });
      b.add('pyr', -0.35, -0.2, 0.72, 0.32, 0.32, 0.75, '#38b2a6', { glow: 0.65, force: true });
      break;
    case 11: // K'un-Lun: 5-Tiered Pagoda
      for (let t = 0; t < 5; t++) {
        const w = 0.68 - t * 0.1;
        b.add('box', 0, 0, t * 0.26, w * 0.75, w * 0.75, 0.2, '#b8372a', { force: true });
        b.add('pyr', 0, 0, 0.18 + t * 0.26, w * 1.25, w * 1.25, 0.15, '#e2ac42', { force: true });
      }
      break;
    case 12: // Utopolis: Golden Capitol Dome & Orbital Rings
      b.add('dome', 0, 0, 0.04, 0.96, 0.96, 0.52, '#dcb658', { force: true });
      b.add('ring', 0, 0, 1.15, 0.92, 0.92, 0.5, '#f4c852', { rx: 1.1, glow: 0.65, force: true });
      b.city(sc(18), 1.75, 0.22, 0.75, ['#ece2d4', '#cbb4c2'], { r0: 0.95 });
      break;
    case 13: // New Mars: War Tripods
      for (const [tx, ty, th] of [
        [0, 0, 1.15],
        [0.85, 0.4, 0.85],
        [-0.8, -0.45, 0.9],
      ]) {
        b.add('dome', tx, ty, th, 0.48, 0.48, 0.24, '#b8c0a4', { force: true });
        b.add('cyl', tx - 0.14, ty, 0, 0.05, 0.05, th, '#d8cca8', { force: true });
        b.add('cyl', tx + 0.14, ty, 0, 0.05, 0.05, th, '#d8cca8', { force: true });
      }
      break;
    case 14: // Doomgard: Floating Asgard Cloud Citadel
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.add('dome', Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.28, 0.58, 0.58, 0.28, '#f4f1ec', { force: true });
      }
      b.castle(0.85, '#c2bdd0', '#d88a9a', 1.25);
      break;
    case 17: // Marville
    case 33: // Westchester
      b.city(sc(16), 1.45, 0.18, 0.42, ['#fbe7a1', '#f4b6ae', '#a6d6e6', '#c6e6a8'], { w: 0.24 });
      b.trees(sc(12), 0.5, 1.6, ['#56ad66', '#8ccf66'], 0.28);
      break;
    case 18: // The Eye of Agamotto
      b.add('cyl', 0, 0, 0, 0.18, 0.18, 0.52, '#cca44a', { force: true });
      b.add('ring', 0, 0, 0.82, 1.05, 1.05, 0.75, '#f2c44c', { rx: 1.57, glow: 0.65, force: true });
      b.add('dome', 0, 0, 0.66, 0.38, 0.38, 0.38, '#4ce89e', { glow: 0.95, force: true });
      break;
    case 19: // Doomstadt: Castle Doom + World Tree Yggdrasil + Galactus Guardian + Killiseum
      b.castle(1.08, '#cfd4c4', '#1d5c40', 1.45);
      // Yggdrasil World Tree trunk & glowing emerald canopy crowning Castle Doom
      b.add('cyl', 0, 0.08, 0.5, 0.32, 0.32, 1.65, '#7a684a', { force: true });
      b.add('dome', 0, 0.08, 2.05, 1.15, 1.15, 0.62, '#4ab868', { force: true });
      b.add('dome', 0, 0.08, 2.15, 0.32, 0.32, 0.32, '#7affb2', { glow: 1.0, force: true });
      // Colossal purple Galactus sentinel standing guard west of Castle Doom
      b.add('box', -1.02, 0.48, 0, 0.46, 0.28, 1.45, '#684898', { force: true });
      b.add('cone', -1.2, 0.48, 1.45, 0.14, 0.14, 0.36, '#684898', { force: true });
      b.add('cone', -0.84, 0.48, 1.45, 0.14, 0.14, 0.36, '#684898', { force: true });
      // Killiseum ring east of Castle Doom
      b.add('ring', 1.18, -0.32, 0.14, 0.76, 0.76, 0.55, '#d6b47c', { force: true });
      break;
    case 20: // Manhattan: Twin Merged Skylines + Floating New Attilan
      b.city(sc(30), 1.05, 0.25, 1.3, ['#dad2c0', '#8f9aa0', '#5e6b78'], { w: 0.14 });
      b.add('cone', 0, 0, 1.68, 0.76, 0.76, 0.38, '#77705f', { rx: Math.PI, force: true });
      b.add('pyr', 0, 0, 1.72, 0.36, 0.36, 0.48, '#82c4d8', { glow: 0.55, force: true });
      break;
    case 21: // The City
    case 23: // New Quack City
      b.city(sc(22), 1.4, 0.28, 1.15, ['#6d5a9a', '#d9c298', '#8d9298'], {
        spireHex: '#b8ff4a',
        glow: 0.6,
      });
      break;
    case 22: // The Warzone: Iron (Red/Gold) vs Blue (Blue/Silver) across glowing fissure
      b.city(sc(12), 1.4, 0.3, 0.95, ['#3f6292', '#7898c0'], { r0: 0.35 });
      b.city(sc(12), 1.4, 0.3, 0.95, ['#a8382c', '#daa440'], { r0: 0.35 });
      b.add('box', 0, 0, 0.02, 0.12, 1.9, 0.05, '#ff7832', { glow: 0.85, force: true });
      break;
    case 24: // The Far East
    case 25: // Valley of Flame
      if (id === 25) {
        b.volcano(0, 0.3, 1.25, 1.32, '#3a3230');
        b.dinoSilhouette(0.72, -0.3, 0.85, '#c4281e');
      }
      b.trees(sc(18), 0.35, 1.75, ['#58782e', '#768c38', '#3e5e2a'], 0.36);
      break;
    case 26: // Hydra Empire: Octopod Citadel
      b.add('cyl', 0, 0, 0, 0.88, 0.88, 0.58, '#3d4c34', { force: true });
      b.add('dome', 0, 0, 0.58, 0.56, 0.56, 0.42, '#d8c664', { force: true });
      b.city(sc(14), 1.4, 0.2, 0.6, ['#4a523f', '#6b6f52'], { r0: 0.75 });
      break;
    case 27: // 2099: Alchemax Neon Megatowers
      b.city(sc(28), 1.45, 0.38, 1.85, ['#36588c', '#5c8eb0', '#2a3e66'], {
        w: 0.16,
        spireHex: '#5ef6ff',
        glow: 0.9,
      });
      break;
    case 28: // Hala Field: Airbase Runway & Control Tower
      b.add('box', 0, 0, 0.01, 1.5, 0.24, 0.03, '#7d7568', { rz: 0.45, force: true });
      b.add('cyl', 0.55, -0.32, 0, 0.16, 0.16, 0.65, '#eae0c6', { force: true });
      b.add('dome', 0.55, -0.32, 0.65, 0.3, 0.3, 0.18, '#9e3236', { force: true });
      break;
    case 29: // Monarchy of M: Palace of House Magnus
      b.add('box', 0, 0, 0, 1.26, 0.68, 0.46, '#e8d0c2', { force: true });
      b.add('dome', 0, 0, 0.46, 0.64, 0.64, 0.44, '#a8324a', { force: true });
      b.add('cyl', -0.62, 0, 0, 0.22, 0.22, 0.92, '#e8d0c2', { force: true });
      b.add('cyl', 0.62, 0, 0, 0.22, 0.22, 0.92, '#e8d0c2', { force: true });
      break;
    case 30: // Sentinel Territories: Colossal Sentinel Robot
      b.add('box', -0.18, 0, 0, 0.22, 0.24, 0.68, '#5a4678', { force: true });
      b.add('box', 0.18, 0, 0, 0.22, 0.24, 0.68, '#5a4678', { force: true });
      b.add('box', 0, 0, 0.66, 0.68, 0.36, 0.64, '#8a6aa8', { force: true });
      b.add('box', 0, 0, 1.3, 0.3, 0.3, 0.32, '#8a6aa8', { force: true });
      b.add('box', 0, -0.16, 1.44, 0.22, 0.04, 0.06, '#ffe478', { glow: 1.0, force: true });
      b.city(sc(14), 1.65, 0.18, 0.45, ['#7a7378', '#524c58'], { r0: 0.75 });
      break;
    case 31: // The Wastelands: Giant Half-Buried Skull & Red Mesas
      b.add('dome', 0, 0, 0, 0.82, 0.74, 0.62, '#c8cdce', { force: true });
      b.add('box', 0.16, -0.36, 0.22, 0.16, 0.06, 0.08, '#ff3a24', { glow: 1.0, force: true });
      b.add('box', -0.16, -0.36, 0.22, 0.16, 0.06, 0.08, '#ff3a24', { glow: 1.0, force: true });
      for (const [mx, my, mr, mh] of [
        [-1.25, 0.75, 0.85, 0.9],
        [1.25, 0.55, 0.7, 1.1],
        [0.45, 1.3, 0.95, 0.65],
      ]) {
        b.add('cyl', mx, my, 0, mr, mr, mh, '#c6743e');
      }
      break;
    case 32: // Mutopia
    case 35: // Arcadia
      b.add('dome', 0, 0, 0, 0.72, 0.72, 0.46, '#4fa58f', { force: true });
      b.add('dome', 0.62, 0.38, 0, 0.48, 0.48, 0.32, '#f2e8d0', { force: true });
      b.trees(sc(14), 0.7, 1.7, ['#4f9a5a', '#8ccf6a'], 0.28);
      break;
    case 34: // Killville: Giant M.O.D.O.K. Hover-Monument
      b.add('cyl', 0, 0, 0.32, 0.82, 0.72, 0.24, '#daa440', { force: true });
      b.add('dome', 0, 0, 0.48, 0.7, 0.6, 0.78, '#e8b48e', { force: true });
      b.add('box', 0, -0.3, 1.0, 0.16, 0.06, 0.12, '#ff5436', { glow: 1.0, force: true });
      b.city(sc(18), 1.65, 0.25, 0.9, ['#5d3f78', '#8a4a7d'], { r0: 0.75 });
      break;
    case 36: // Bar Sinister: Ruby Crystal Spires
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39996;
        const r = 0.15 + Math.sqrt(i / 14) * 1.25;
        b.add('pyr', Math.cos(a) * r, Math.sin(a) * r, 0, 0.28, 0.28, 1.35 - i * 0.06, '#c21e3a', {
          glow: 0.35,
        });
      }
      break;
    case 37: // Limbo: Demon Spire & Hellfire
      b.add('box', 0, 0, 0, 0.58, 0.58, 1.65, '#582622', { force: true });
      b.add('cone', -0.22, 0, 1.65, 0.14, 0.14, 0.48, '#ff481c', { glow: 0.9, force: true });
      b.add('cone', 0.22, 0, 1.65, 0.14, 0.14, 0.48, '#ff481c', { glow: 0.9, force: true });
      b.city(sc(16), 1.85, 0.25, 0.85, ['#5a2420', '#3f1a1c'], { r0: 0.85 });
      break;
    case 38: // The Deadlands: Bone Ring & Zombie Crypt
      b.add('dome', 0, 0, 0, 0.65, 0.62, 0.52, '#d8d0b8', { force: true });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        b.add('cone', Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0, 0.12, 0.12, 0.55, '#e6dfc8', { force: true });
      }
      break;
    case 39: // Perfection: Silver Ultron Monolith & Machine Grid
      b.add('box', 0, 0, 0.4, 0.62, 0.52, 1.15, '#c8cfd2', { force: true });
      b.add('box', -0.15, -0.27, 1.25, 0.16, 0.05, 0.08, '#ff3220', { glow: 1.0, force: true });
      b.add('box', 0.15, -0.27, 1.25, 0.16, 0.05, 0.08, '#ff3220', { glow: 1.0, force: true });
      b.city(sc(22), 1.6, 0.2, 0.85, ['#aab2b6', '#7d868c'], { r0: 0.6, w: 0.24 });
      break;
    case 40: // New Xandar: Tilted Nova Ring + 6 Infinity Gems
      b.add('ring', 0, 0, 0.92, 1.38, 1.38, 0.75, '#f0c14a', { rx: 0.38, glow: 0.35, force: true });
      ['#e84834', '#f29e2e', '#f2e048', '#48c468', '#468ee4', '#a458d4'].forEach((gemHex, idx) => {
        const a = (idx / 6) * Math.PI * 2;
        b.add('dome', Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.95, 0.2, 0.2, 0.2, gemHex, {
          glow: 1.0,
          force: true,
        });
      });
      b.city(sc(16), 1.6, 0.2, 0.8, ['#8a6fae', '#5d4a86'], { r0: 0.7 });
      break;
    default:
      break;
  }
}

const MONUMENTS_VERTEX_SHADER = /* glsl */ `
uniform float uFlat;
uniform float uLook;
uniform sampler2D uState;
const float PI = 3.14159265359;

attribute vec4 iAnchor;    // lonRad, latRad, groundH, domainId
attribute float iUpOffset; // local Z lift
attribute vec3 iScale;     // sx, sy, sz
attribute vec3 iRot;       // rx, ry, rz
attribute vec4 iColorGlow; // r, g, b, glow (0..1)

varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;
flat varying float vDim;

vec4 stateOf(float id, float row) {
  return texelFetch(uState, ivec2(int(id + 0.5), int(row)), 0);
}

vec3 placeBattleworld(vec2 g, float r, out mat3 F) {
  float cl = cos(g.y), sl = sin(g.y), co = cos(g.x), so = sin(g.x);
  vec3 up = vec3(cl * so, sl, cl * co);
  vec3 e = vec3(co, 0.0, -so);
  vec3 n = vec3(-sl * so, cl, -sl * co);
  float hw = 1.0 - 0.56 * pow(min(1.0, abs(g.y) / (PI * 0.5)), 2.2);
  vec3 flatP = vec3((g.x / PI) * hw * ${FLAT_HALF_W.toFixed(4)}, (g.y / (PI * 0.5)) * ${FLAT_HALF_H.toFixed(4)}, r - 1.0);
  F = mat3(
    normalize(mix(e, vec3(1.0, 0.0, 0.0), uFlat)),
    normalize(mix(n, vec3(0.0, 1.0, 0.0), uFlat)),
    normalize(mix(up, vec3(0.0, 0.0, 1.0), uFlat))
  );
  return mix(up * r, flatP, uFlat);
}

mat3 eulerToMat3(vec3 r) {
  float cx = cos(r.x), sx = sin(r.x);
  float cy = cos(r.y), sy = sin(r.y);
  float cz = cos(r.z), sz = sin(r.z);
  mat3 mx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  mat3 my = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  mat3 mz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
  return mz * my * mx;
}

void main() {
  float domId = iAnchor.w;
  vec4 s = stateOf(domId, 0.0);
  float rawFired = uLook > 0.5 ? max(s.y, 1.0) : s.y;

  // Elastic spring pop-up as each domain's porcelain seal breaks
  float t = clamp((rawFired - 0.45) / 0.55, 0.0, 1.0);
  float grow = t * (1.0 + sin(t * PI) * 0.24);

  float groundH = iAnchor.z;
  float effH = mix(0.25 + (groundH - 0.25) * 0.22, groundH, rawFired);
  float r = 1.0 + (effH - 0.25) * ${ELEVATION_SCALE.toFixed(4)} + s.x;

  mat3 F;
  vec3 anchorPos = placeBattleworld(iAnchor.xy, r, F);
  mat3 rotM = eulerToMat3(iRot);
  vec3 localVert = (rotM * (position * iScale) + vec3(0.0, 0.0, iUpOffset)) * grow;
  vec3 localNorm = normalize(rotM * (normal / max(iScale, vec3(1e-5))));

  vP = anchorPos + F * localVert;
  vN = normalize(F * localNorm);
  vColGlow = vec4(pow(iColorGlow.rgb, vec3(2.2)), iColorGlow.a);
  vDim = s.w;

  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;

const MONUMENTS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec3 uFogColor;
uniform vec2 uFog;
uniform float uLook;

varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;
flat varying float vDim;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vP);
  if (dot(N, V) < 0.0) N = -N;

  float nl = max(0.0, dot(N, uKey));
  float fillL = max(0.0, dot(N, uFill));
  float skyL = dot(N, uSky) * 0.5 + 0.5;

  vec3 col;
  if (uLook > 1.5) {
    float toon = smoothstep(0.15, 0.22, nl) * 0.6 + smoothstep(0.55, 0.62, nl) * 0.4;
    col = vColGlow.rgb * (0.36 + 0.92 * toon);
  } else {
    vec3 amb = mix(vec3(0.10, 0.14, 0.12), vec3(0.46, 0.50, 0.47), skyL) + fillL * vec3(0.15, 0.22, 0.20);
    if (uLook > 0.5) amb *= 0.6;
    vec3 H = normalize(uKey + V);
    float spec = pow(max(0.0, dot(N, H)), 28.0) * 0.22;
    col = vColGlow.rgb * (amb + vec3(2.25, 2.05, 1.72) * nl) + spec;
  }

  // Self-illuminated beacons, eyes, lava craters & Infinity Gems (fake HDR glow, 0 Bloom RTs!)
  float glow = vColGlow.a;
  col += (vColGlow.rgb + 0.06) * glow * glow * 2.6;
  col *= mix(1.0, 0.42, vDim);

  float d = max(0.0, distance(vP, uEye) - uFog.y) * uFog.x;
  col = mix(col, uFogColor, clamp(1.0 - exp(-d * d), 0.0, 0.75));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface BuiltMonumentsResult {
  group: THREE.Group;
  drawCalls: number;
  totalInstances: number;
  coveredDomainIds: Set<number>;
  obstacles: ReadonlyArray<MonumentObstacleFootprint>;
  dispose: () => void;
}

/**
 * Extracts exact 2D obstacle footprints of fixed hero landmarks (Castle Doom, Pyramids, Volcanoes,
 * Stark Towers, Sentinel, Ultron, etc.) in < 0.3 ms so `computeDomainStages` places every battle troupe
 * in an open, camera-facing plaza with zero wall/monument clipping!
 */
export function extractHeroLandmarkObstacles(): Map<number, MonumentObstacleFootprint[]> {
  const dryBuilder = new MonumentBuilder(null, null, true);
  for (const dom of DOMAINS) {
    if (dom.id >= 41) continue;
    const scale = Math.min(0.115, Math.max(0.036, dom.innerRadius * 0.46));
    dryBuilder.begin(dom.id, dom.lon, dom.lat, scale);
    populateHeroLandmarks(dryBuilder, dom.id, 1.0);
  }

  const byDomain = new Map<number, MonumentObstacleFootprint[]>();
  for (const obs of dryBuilder.obstacles) {
    const list = byDomain.get(obs.domainId);
    if (list) list.push(obs);
    else byDomain.set(obs.domainId, [obs]);
  }
  return byDomain;
}

/**
 * Generates ALL landmarks, cities, forests, volcanoes, pyramids, Castle Doom + Yggdrasil,
 * and the entire fortified Great Wall of The Shield (#41) in at most 6 GPU-driven InstancedMeshes,
 * carving out clean plazas around `stageClearings` so 3D characters never clip into walls or towers!
 */
export function buildInstancedMonuments(
  field: DecodedGeoField,
  sharedUniforms: Record<string, THREE.IUniform>,
  monumentDensity = 1.0,
  stageClearings: ReadonlyMap<number, StageClearingZone> | null = null
): BuiltMonumentsResult {
  const builder = new MonumentBuilder(field, stageClearings, false);
  const coveredDomainIds = new Set<number>();

  // 1. Populate Domains 1..40
  for (const dom of DOMAINS) {
    if (dom.id >= 41) continue;
    const scale = Math.min(0.115, Math.max(0.036, dom.innerRadius * 0.46));
    builder.begin(dom.id, dom.lon, dom.lat, scale);
    populateHeroLandmarks(builder, dom.id, monumentDensity);
    coveredDomainIds.add(dom.id);
  }

  // 2. Populate Domain #41: The Shield (Continuous Fortified Wall + Battlement Towers & Cannons)
  const shieldStage = stageClearings?.get(41);
  const stepLon = monumentDensity < 0.75 ? 6 : 4;
  for (let lon = -178, idx = 0; lon < 180; lon += stepLon, idx++) {
    const lat = shieldLatAtLon(lon);
    builder.begin(41, lon, lat, 0.048, idx);
    const wallHex = idx % 3 ? '#d9b07a' : '#c99a62';
    // Base wall + walkable upper parapet deck (top = 0.59 * 0.048 = 0.02832 world units)
    builder.add('box', 0, 0, 0, 1.5, 0.46, 0.52, wallHex, { force: true });
    builder.add('box', 0, 0, 0.5, 1.54, 0.54, 0.09, '#e6c48e', { force: true });

    // Skip placing tall battlement towers along Abigail Brand's active patrol stretch on The Shield!
    const nearPatrolStage =
      shieldStage !== undefined && Math.abs(wrapLonDeg(lon - shieldStage.lon)) < 9.5;

    if (idx % 2 === 0 && !nearPatrolStage) {
      builder.add('cyl', 0, 0, 0, 0.72, 0.72, 0.88, '#cfa468', { force: true });
      builder.add('dome', 0, 0, 0.88, 0.46, 0.46, 0.22, '#6a7072', { force: true });
      builder.add('cyl', 0, -0.22, 0.96, 0.09, 0.09, 0.52, '#485056', { rx: 0.95, force: true });
    }
  }
  coveredDomainIds.add(41);

  // 3. Pack each primitive bucket into a single GPU-driven InstancedMesh
  const primGeoms = createPrimitiveGeometries();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: sharedUniforms,
    vertexShader: MONUMENTS_VERTEX_SHADER,
    fragmentShader: MONUMENTS_FRAGMENT_SHADER,
  });

  const group = new THREE.Group();
  group.name = 'instanced-monuments';
  const disposableGeoms: THREE.BufferGeometry[] = [];
  let totalInstances = 0;
  let drawCalls = 0;

  for (const kind of Object.keys(primGeoms) as PrimitiveKind[]) {
    const items = builder.buckets[kind];
    const baseGeom = primGeoms[kind];
    if (items.length === 0) {
      baseGeom.dispose();
      continue;
    }

    const n = items.length;
    totalInstances += n;
    drawCalls += 1;

    const iAnchor = new Float32Array(n * 4);
    const iUpOffset = new Float32Array(n);
    const iScale = new Float32Array(n * 3);
    const iRot = new Float32Array(n * 3);
    const iColorGlow = new Uint8Array(n * 4);

    for (let i = 0; i < n; i++) {
      const it = items[i];
      iAnchor[i * 4] = it.lonRad;
      iAnchor[i * 4 + 1] = it.latRad;
      iAnchor[i * 4 + 2] = it.groundH;
      iAnchor[i * 4 + 3] = it.domainId;

      iUpOffset[i] = it.lz;

      iScale[i * 3] = it.sx;
      iScale[i * 3 + 1] = it.sy;
      iScale[i * 3 + 2] = it.sz;

      iRot[i * 3] = it.rx;
      iRot[i * 3 + 1] = it.ry;
      iRot[i * 3 + 2] = it.rz;

      iColorGlow[i * 4] = it.r;
      iColorGlow[i * 4 + 1] = it.g;
      iColorGlow[i * 4 + 2] = it.b;
      iColorGlow[i * 4 + 3] = it.glow;
    }

    baseGeom.setAttribute('iAnchor', new THREE.InstancedBufferAttribute(iAnchor, 4));
    baseGeom.setAttribute('iUpOffset', new THREE.InstancedBufferAttribute(iUpOffset, 1));
    baseGeom.setAttribute('iScale', new THREE.InstancedBufferAttribute(iScale, 3));
    baseGeom.setAttribute('iRot', new THREE.InstancedBufferAttribute(iRot, 3));
    baseGeom.setAttribute('iColorGlow', new THREE.InstancedBufferAttribute(iColorGlow, 4, true));

    const mesh = new THREE.InstancedMesh(baseGeom, material, n);
    mesh.name = `monuments-${kind}`;
    mesh.frustumCulled = false;
    group.add(mesh);
    disposableGeoms.push(baseGeom);
  }

  return {
    group,
    drawCalls,
    totalInstances,
    coveredDomainIds,
    obstacles: builder.obstacles,
    dispose: () => {
      for (const g of disposableGeoms) g.dispose();
      material.dispose();
    },
  };
}
