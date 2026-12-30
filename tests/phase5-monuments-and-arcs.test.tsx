import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { DOMAIN_BY_ID } from '../src/data/domains';
import { FactionArcs3D, resolveActiveArcPairs } from '../src/engine/FactionArcs3D';
import { decodeGeoField, decompressGzipBuffer } from '../src/engine/GeoFieldLoader';
import { buildInstancedMonuments, shieldLatAtLon } from '../src/engine/InstancedMonuments';
import { KNOWHERE_ORBIT, KnowhereMoon } from '../src/engine/KnowhereMoon';
import { activeFactionFilter, type FactionFilter } from '../src/state/appState';

function createMockSharedUniforms(): Record<string, THREE.IUniform> {
  return {
    uState: { value: new THREE.DataTexture(new Float32Array(64 * 5 * 4), 64, 5, THREE.RGBAFormat, THREE.FloatType) },
    uFlat: { value: 0 },
    uLook: { value: 0 },
    uTime: { value: 0 },
    uKey: { value: new THREE.Vector3(-0.5, 0.6, 0.6).normalize() },
    uFill: { value: new THREE.Vector3(0.7, -0.3, 0.4).normalize() },
    uSky: { value: new THREE.Vector3(0, 0.8, 0.6).normalize() },
    uEye: { value: new THREE.Vector3(0, 0, 3.2) },
    uFogColor: { value: new THREE.Color('#7f9a88') },
    uFog: { value: new THREE.Vector2(0, 4) },
  };
}

describe('Fase 5 — Monumentos InstancedMesh, Knowhere (#42) y Arcos 3D por Facción', () => {
  afterEach(() => {
    activeFactionFilter.value = 'all';
    cleanup();
  });

  it('construye monumentos 3D para los 41 territorios superficiales + El Escudo en <= 6 draw calls y escala densidad en gama baja', async () => {
    const fieldBytes = readFileSync(resolve(process.cwd(), 'public/geo/field.bin'));
    const uncompressed = await decompressGzipBuffer(fieldBytes);
    const geoField = decodeGeoField(uncompressed);

    const uniforms = createMockSharedUniforms();
    const ultraMonuments = buildInstancedMonuments(geoField, uniforms, 1.0);
    const lowMonuments = buildInstancedMonuments(geoField, uniforms, 0.65);

    expect(ultraMonuments.drawCalls).toBeGreaterThan(0);
    expect(ultraMonuments.drawCalls).toBeLessThanOrEqual(6);
    expect(ultraMonuments.group.children.length).toBe(ultraMonuments.drawCalls);
    expect(ultraMonuments.coveredDomainIds.size).toBe(41);

    for (let id = 1; id <= 41; id++) {
      expect(ultraMonuments.coveredDomainIds.has(id)).toBe(true);
    }

    // Low-end mobile tier reduces instance density to save vertex throughput
    expect(lowMonuments.totalInstances).toBeLessThan(ultraMonuments.totalInstances);
    expect(lowMonuments.drawCalls).toBeLessThanOrEqual(6);

    // Verify El Escudo southern Great Wall latitude curve
    expect(shieldLatAtLon(0)).toBeLessThan(-50);
    expect(shieldLatAtLon(180)).toBeLessThan(shieldLatAtLon(0));

    ultraMonuments.dispose();
    lowMonuments.dispose();
  });

  it('esculpe Knowhere (#42) en 1 solo Mesh orbital, proyecta Globo 3D <-> Mapa Plano y permite dormir el loop On-Demand', () => {
    const uniforms = createMockSharedUniforms();
    const knowhere = new KnowhereMoon(uniforms);

    expect(knowhere.mesh).toBeInstanceOf(THREE.Mesh);
    expect(knowhere.mesh.geometry.getAttribute('position').count).toBeGreaterThan(150);
    expect(knowhere.mesh.geometry.getAttribute('aColorGlow')).toBeDefined();

    const camQuat = new THREE.Quaternion();

    // 1. 3D Globe mode (flatMix = 0)
    const keepLoopGlobe = knowhere.update({
      dt: 0.016,
      elapsed: 1.2,
      flatMix: 0,
      cameraQuat: camQuat,
      firedProgress: 1,
      selected: false,
      hovered: false,
      reducedMotion: true,
    });
    expect(keepLoopGlobe).toBe(false);
    expect(knowhere.mesh.position.length()).toBeCloseTo(KNOWHERE_ORBIT.baseRadius, 3);

    // 2. Flat Map mode (flatMix = 1) + Selected highlight
    const keepLoopFlat = knowhere.update({
      dt: 0.016,
      elapsed: 2.0,
      flatMix: 1,
      cameraQuat: camQuat,
      firedProgress: 0.8,
      selected: true,
      hovered: false,
      reducedMotion: true,
    });
    expect(keepLoopFlat).toBe(false);
    expect(knowhere.mesh.position.z).toBeCloseTo(KNOWHERE_ORBIT.baseRadius - 1, 3);
    expect(knowhere.mesh.scale.x).toBeGreaterThan(0.085);

    knowhere.dispose();
  });

  it('traza arcos Bezier 3D por facción y vecinos sin atravesar nunca el interior de la esfera (radio >= 1.02)', () => {
    const uniforms = createMockSharedUniforms();
    const arcs = new FactionArcs3D(uniforms);

    expect(resolveActiveArcPairs('all', 0)).toHaveLength(0);
    expect(arcs.lineSegments.visible).toBe(false);

    const factions: Exclude<FactionFilter, 'all'>[] = [
      'doom',
      'mutantes',
      'hulk',
      'spider',
      'tech',
      'mistico',
      'horda',
    ];

    for (const faction of factions) {
      arcs.setFilterState(faction, 0, 0);
      expect(arcs.getArcCount()).toBeGreaterThan(0);
      expect(arcs.lineSegments.visible).toBe(true);

      const pos = arcs.lineSegments.geometry.getAttribute('position');
      let clippedVertices = 0;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
        if (r < 1.02) clippedVertices++;
      }
      expect(clippedVertices).toBe(0);
    }

    // Neighbor arcs for Doomstadt (#19) + smooth morph to Flat Map
    const doomstadtNeighbors = DOMAIN_BY_ID.get(19)!.neighbors.length;
    arcs.setFilterState('all', 19, 0);
    expect(arcs.getArcCount()).toBe(doomstadtNeighbors);

    arcs.syncFlatMorph(1);
    const flatPos = arcs.lineSegments.geometry.getAttribute('position');
    let maxZ = 0;
    for (let i = 0; i < flatPos.count; i++) {
      if (flatPos.getZ(i) > maxZ) maxZ = flatPos.getZ(i);
    }
    expect(maxZ).toBeGreaterThan(0.12);

    arcs.setFilterState('all', 0, 1);
    expect(arcs.lineSegments.visible).toBe(false);
    arcs.dispose();
  });

  it('conecta los chips UI de facción con la señal reactiva activeFactionFilter', () => {
    render(<App />);
    const mutantesChip = screen.getByTestId('faction-chip-mutantes');
    expect(mutantesChip.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(mutantesChip);
    expect(activeFactionFilter.value).toBe('mutantes');
    expect(screen.getByTestId('faction-chip-mutantes').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('faction-chip-all'));
    expect(activeFactionFilter.value).toBe('all');
  });
});
