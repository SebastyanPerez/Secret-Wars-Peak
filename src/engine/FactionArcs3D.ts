import * as THREE from 'three';
import { DOMAIN_BY_ID, DOMAINS } from '../data/domains';
import type { FactionFilter } from '../state/appState';
import { placeOnBattleworld } from './GlobeProjection';

const FACTION_HEX: Record<Exclude<FactionFilter, 'all'>, string> = {
  doom: '#e2b049',
  mutantes: '#f5c443',
  hulk: '#34d399',
  spider: '#fb7185',
  tech: '#38bdf8',
  mistico: '#c084fc',
  horda: '#ef5a4a',
};

const ARCS_VERTEX_SHADER = /* glsl */ `
attribute float aArcProgress;
attribute vec3 aArcColor;
varying float vProg;
varying vec3 vColor;

void main() {
  vProg = aArcProgress;
  vColor = aArcColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARCS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
uniform float uTime;
varying float vProg;
varying vec3 vColor;

void main() {
  // Travelling golden/faction energy pulse along the arc without extra geometry
  float pulse = 0.55 + 0.45 * sin((vProg * 3.0 - uTime * 1.4) * 6.2831853);
  float edgeFade = sin(clamp(vProg, 0.0, 1.0) * 3.14159265);
  float alpha = (0.35 + 0.55 * pulse) * pow(edgeFade, 0.45);
  gl_FragColor = vec4(vColor * (1.1 + 0.7 * pulse), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface ArcLinkPair {
  fromId: number;
  toId: number;
  colorHex: string;
}

/**
 * Computes clean minimal links for either:
 *  - A specific FactionFilter ('doom', 'mutantes', 'hulk', etc. -> hub-star / chain connecting faction domains)
 *  - Or the currently selected domain's neighboring territories.
 */
export function resolveActiveArcPairs(
  faction: FactionFilter,
  selectedDomainId: number
): ArcLinkPair[] {
  const pairs: ArcLinkPair[] = [];
  const seen = new Set<string>();

  const pushPair = (a: number, b: number, colorHex: string) => {
    if (a === b) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push({ fromId: a, toId: b, colorHex });
  };

  if (faction !== 'all') {
    const members = DOMAINS.filter((d) => d.faction === faction);
    const hex = FACTION_HEX[faction];
    if (members.length >= 2) {
      // Connect first hub (e.g. Doomstadt for doom) + nearest neighbor chain so arcs look intentional
      const hub = members.find((m) => m.id === 19) ?? members[0];
      for (const m of members) {
        if (m.id !== hub.id) {
          pushPair(hub.id, m.id, hex);
        }
      }
    }
  }

  if (selectedDomainId > 0) {
    const sel = DOMAIN_BY_ID.get(selectedDomainId);
    if (sel) {
      for (const nId of sel.neighbors) {
        pushPair(sel.id, nId, '#fae094');
      }
    }
  }

  return pairs;
}

/**
 * Single-draw-call 3D Bezier Arc renderer connecting related Battleworld domains above the planet surface.
 */
export class FactionArcs3D {
  public readonly lineSegments: THREE.LineSegments;
  private readonly material: THREE.ShaderMaterial;
  private currentFaction: FactionFilter = 'all';
  private currentSelectedId = 0;
  private lastBuiltFlat = -1;
  private activePairs: ArcLinkPair[] = [];

  constructor(sharedUniforms: Record<string, THREE.IUniform>) {
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: sharedUniforms,
      vertexShader: ARCS_VERTEX_SHADER,
      fragmentShader: ARCS_FRAGMENT_SHADER,
    });

    const emptyGeom = new THREE.BufferGeometry();
    this.lineSegments = new THREE.LineSegments(emptyGeom, this.material);
    this.lineSegments.name = 'faction-arcs-3d';
    this.lineSegments.visible = false;
    this.lineSegments.frustumCulled = false;
  }

  public setFilterState(faction: FactionFilter, selectedDomainId: number, flatMix: number): void {
    if (
      faction === this.currentFaction &&
      selectedDomainId === this.currentSelectedId &&
      Math.abs(flatMix - this.lastBuiltFlat) < 0.005
    ) {
      return;
    }

    this.currentFaction = faction;
    this.currentSelectedId = selectedDomainId;
    this.activePairs = resolveActiveArcPairs(faction, selectedDomainId);
    this.rebuildGeometry(flatMix);
  }

  public syncFlatMorph(flatMix: number): void {
    if (!this.activePairs.length) return;
    if (Math.abs(flatMix - this.lastBuiltFlat) > 0.008) {
      this.rebuildGeometry(flatMix);
    }
  }

  public getArcCount(): number {
    return this.activePairs.length;
  }

  public rebuildGeometry(flatMix: number): void {
    this.lastBuiltFlat = flatMix;
    if (this.activePairs.length === 0) {
      this.lineSegments.visible = false;
      return;
    }

    const SEGMENTS_PER_ARC = 24;
    const totalSegments = this.activePairs.length * SEGMENTS_PER_ARC;
    const positions = new Float32Array(totalSegments * 2 * 3);
    const progress = new Float32Array(totalSegments * 2);
    const colors = new Float32Array(totalSegments * 2 * 3);

    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const upMid = new THREE.Vector3();
    const cur = new THREE.Vector3();
    const prev = new THREE.Vector3();
    const tmpCol = new THREE.Color();

    let vPtr = 0;
    for (const pair of this.activePairs) {
      const domA = DOMAIN_BY_ID.get(pair.fromId);
      const domB = DOMAIN_BY_ID.get(pair.toId);
      if (!domA || !domB) continue;

      const radA = domA.id === 42 ? 1.38 : 1.035;
      const radB = domB.id === 42 ? 1.38 : 1.035;
      const fA = placeOnBattleworld(domA.lon, domA.lat, radA, flatMix);
      const fB = placeOnBattleworld(domB.lon, domB.lat, radB, flatMix);
      pA.copy(fA.position);
      pB.copy(fB.position);

      const chordDist = pA.distanceTo(pB);
      const arcApex = Math.min(0.62, 0.14 + chordDist * 0.36);

      if (flatMix > 0.5) {
        mid.addVectors(pA, pB).multiplyScalar(0.5);
        mid.z += arcApex;
      } else {
        // Lift control point radially outward so the quadratic Bezier NEVER clips inside the sphere!
        upMid.addVectors(pA, pB).multiplyScalar(0.5);
        if (upMid.lengthSq() < 1e-4) {
          upMid.set(0, 1, 0);
        } else {
          upMid.normalize();
        }
        mid.copy(upMid).multiplyScalar(1.06 + arcApex);
      }

      tmpCol.set(pair.colorHex);
      prev.copy(pA);

      for (let s = 1; s <= SEGMENTS_PER_ARC; s++) {
        const t = s / SEGMENTS_PER_ARC;
        const inv = 1 - t;
        // Quadratic Bezier B(t) = (1-t)^2 A + 2(1-t)t M + t^2 B
        cur
          .set(0, 0, 0)
          .addScaledVector(pA, inv * inv)
          .addScaledVector(mid, 2 * inv * t)
          .addScaledVector(pB, t * t);

        // Enforce radial clearance >= 1.022 in 3D sphere mode even on antipodal 180-deg arcs
        if (flatMix < 0.05) {
          const minClear = 1.022 + Math.sin(t * Math.PI) * 0.08;
          if (cur.length() < minClear) {
            cur.setLength(minClear);
          }
        }

        // Start vertex of segment
        positions[vPtr * 3] = prev.x;
        positions[vPtr * 3 + 1] = prev.y;
        positions[vPtr * 3 + 2] = prev.z;
        progress[vPtr] = (s - 1) / SEGMENTS_PER_ARC;
        colors[vPtr * 3] = tmpCol.r;
        colors[vPtr * 3 + 1] = tmpCol.g;
        colors[vPtr * 3 + 2] = tmpCol.b;
        vPtr++;

        // End vertex of segment
        positions[vPtr * 3] = cur.x;
        positions[vPtr * 3 + 1] = cur.y;
        positions[vPtr * 3 + 2] = cur.z;
        progress[vPtr] = t;
        colors[vPtr * 3] = tmpCol.r;
        colors[vPtr * 3 + 1] = tmpCol.g;
        colors[vPtr * 3 + 2] = tmpCol.b;
        vPtr++;

        prev.copy(cur);
      }
    }

    const oldGeom = this.lineSegments.geometry;
    const nextGeom = new THREE.BufferGeometry();
    nextGeom.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, vPtr * 3), 3));
    nextGeom.setAttribute('aArcProgress', new THREE.BufferAttribute(progress.subarray(0, vPtr), 1));
    nextGeom.setAttribute('aArcColor', new THREE.BufferAttribute(colors.subarray(0, vPtr * 3), 3));
    this.lineSegments.geometry = nextGeom;
    oldGeom.dispose();
    this.lineSegments.visible = true;
  }

  public dispose(): void {
    this.lineSegments.geometry.dispose();
    this.material.dispose();
  }
}
