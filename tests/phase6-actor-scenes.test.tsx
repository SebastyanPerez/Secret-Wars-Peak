import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { DOMAIN_SCENES } from '../src/data/domainScenes';
import {
  ActorScenePool,
  BONE_TEX_WIDTH,
  computeDomainStages,
  MAX_ACTIVE_ACTORS,
} from '../src/engine/ActorScenePool';
import { decodeGeoField, decompressGzipBuffer } from '../src/engine/GeoFieldLoader';
import {
  computeFloatingLabelsLayout,
  estimateLabelWidthPx,
  type LabelCandidate,
} from '../src/engine/LabelLayout';
import {
  allSealsBroken,
  isSceneCloseup,
  planetLook,
  selectedDomainId,
  toggleAllSeals,
} from '../src/state/appState';

function createMockSharedUniforms(): Record<string, THREE.IUniform> {
  return {
    uState: {
      value: new THREE.DataTexture(
        new Float32Array(64 * 5 * 4),
        64,
        5,
        THREE.RGBAFormat,
        THREE.FloatType
      ),
    },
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

async function loadTestGeoField() {
  const bytes = readFileSync(resolve(process.cwd(), 'public/geo/field.bin'));
  const raw = await decompressGzipBuffer(bytes);
  return decodeGeoField(raw);
}

describe('Fase 6 — Streaming ActorScenePool (12 Huesos) y Etiquetas 2D sin Solapamiento', () => {
  afterEach(() => {
    selectedDomainId.value = 0;
    isSceneCloseup.value = false;
    planetLook.value = 'kintsugi';
    toggleAllSeals(false);
    cleanup();
  });

  it('define las 42 escenas canónicas (1..42) con elenco completo y esqueletos especiales (dino, dog, M.O.D.O.K., bulk, kid)', () => {
    const ids = Object.keys(DOMAIN_SCENES).map(Number);
    expect(ids).toHaveLength(42);

    const buildsFound = new Set<string>();
    const kindsFound = new Set<string>();

    for (let id = 1; id <= 42; id++) {
      const scene = DOMAIN_SCENES[id];
      expect(scene).toBeDefined();
      expect(scene.domainId).toBe(id);
      expect(scene.text.length).toBeGreaterThan(12);
      expect(scene.cast.length).toBeGreaterThanOrEqual(3);
      expect(scene.cast.length).toBeLessThanOrEqual(MAX_ACTIVE_ACTORS);
      kindsFound.add(scene.kind);
      for (const actor of scene.cast) {
        buildsFound.add(actor.build ?? 'man');
      }
    }

    expect(buildsFound.has('dino')).toBe(true); // Devil Dinosaur (#25)
    expect(buildsFound.has('dog')).toBe(true); // Zigzag (#40)
    expect(buildsFound.has('head')).toBe(true); // M.O.D.O.K. (#34)
    expect(buildsFound.has('bulk')).toBe(true);
    expect(buildsFound.has('kid')).toBe(true);
    expect(kindsFound.size).toBe(7); // boss, duel, horde, court, talk, chase, patrol
  });

  it('recicla memoria constante (< 1.0 MB y <= 1 Mesh residente) tras cambiar 15 veces seguidas de territorio', async () => {
    const field = await loadTestGeoField();
    const stages = computeDomainStages(field);
    expect(stages.size).toBe(42);

    const pool = new ActorScenePool(field, createMockSharedUniforms());
    const expectedBoneBytes = BONE_TEX_WIDTH * MAX_ACTIVE_ACTORS * 4 * 4;
    expect(pool.getDiagnostics().boneTextureBytes).toBe(expectedBoneBytes);
    expect(pool.getDiagnostics().residentMeshCount).toBe(0);

    const switchSequence = [1, 19, 25, 34, 38, 40, 41, 42, 5, 8, 10, 20, 30, 35, 39];
    for (let i = 0; i < switchSequence.length; i++) {
      const domId = switchSequence[i];
      expect(pool.hydrateDomain(domId)).toBe(true);

      const diag = pool.getDiagnostics();
      expect(diag.activeDomainId).toBe(domId);
      expect(diag.residentMeshCount).toBe(1);
      expect(pool.group.children).toHaveLength(1);
      expect(diag.boneTextureBytes).toBe(expectedBoneBytes);
      // Verify active VBO stays strictly under 1.0 MB (half of our < 2 MB constant pool budget!)
      expect(diag.activeBufferBytes).toBeGreaterThan(20_000);
      expect(diag.activeBufferBytes).toBeLessThan(1_048_576);
      expect(diag.hydrationCount).toBe(i + 1);
    }

    pool.unloadActiveDomain();
    expect(pool.getDiagnostics().residentMeshCount).toBe(0);
    expect(pool.getDiagnostics().activeBufferBytes).toBe(0);
    pool.dispose();
  });

  it('anima coreografías de 12 huesos al acercarse y permite dormir el loop (0% GPU) al alejarse o estar sellado', async () => {
    const field = await loadTestGeoField();
    const pool = new ActorScenePool(field, createMockSharedUniforms());
    const opened = new Set<number>([1, 19, 25, 41, 42]);
    const moonMat = new THREE.Matrix4().makeTranslation(0.6, 0.9, 0.7);

    // 1. Zoomed out -> returns false so On-Demand Loop sleeps at 0% GPU
    const activeWhenZoomedOut = pool.update({
      dt: 0.016,
      reducedMotion: false,
      cameraLon: 0,
      cameraLat: 10,
      cameraZoom: 0.05,
      selectedDomainId: 0,
      isSceneCloseup: false,
      openedDomains: opened,
      planetLookFloat: 0,
      moonMatrixWorld: moonMat,
    });
    expect(activeWhenZoomedOut).toBe(false);

    // 2. Sealed domain (#38 Deadlands) in Kintsugi mode -> stays hidden & returns false
    const activeWhenSealed = pool.update({
      dt: 0.016,
      reducedMotion: false,
      cameraLon: 154,
      cameraLat: -77,
      cameraZoom: 0.9,
      selectedDomainId: 38,
      isSceneCloseup: true,
      openedDomains: opened,
      planetLookFloat: 0,
      moonMatrixWorld: moonMat,
    });
    expect(activeWhenSealed).toBe(false);

    // 3. Active unsealed closeup across boss (#1), court (#19), dino chase (#25) and Knowhere (#42)
    const cam = new THREE.PerspectiveCamera(32, 360 / 800, 0.02, 40);
    cam.position.set(0, 0, 2.2);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();

    for (const domId of [1, 19, 25, 42]) {
      let animating = false;
      for (let step = 0; step < 6; step++) {
        animating = pool.update({
          dt: 0.05,
          reducedMotion: false,
          cameraLon: 12,
          cameraLat: 4,
          cameraZoom: 1.15,
          selectedDomainId: domId,
          isSceneCloseup: true,
          openedDomains: opened,
          planetLookFloat: 0,
          moonMatrixWorld: moonMat,
        });
      }
      expect(animating).toBe(true);
      expect(pool.getDiagnostics().activeDomainId).toBe(domId);

      const tags = pool.projectActiveActorTags({
        camera: cam,
        viewportWidth: 360,
        viewportHeight: 800,
        flatMix: 0,
        domainLiftOffset: 0.022,
        moonMatrixWorld: moonMat,
        moonScale: 0.085,
      });
      expect(tags).toHaveLength(DOMAIN_SCENES[domId].cast.length);
      expect(tags.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y))).toBe(true);
    }

    pool.dispose();
  });

  it('resuelve colisiones AABB 2D de etiquetas flotantes con cero solapamiento y controla el HUD de escena en primer plano', () => {
    const candidates: LabelCandidate[] = [
      {
        key: 'actor-0',
        kind: 'actor',
        domainId: 1,
        text: 'Red King',
        x: 180,
        y: 380,
        width: estimateLabelWidthPx('Red King', 'actor'),
        height: 20,
        priority: 100,
      },
      {
        key: 'actor-1',
        kind: 'actor',
        domainId: 1,
        text: 'Steve Rogers',
        x: 184, // Intentionally colliding with Red King
        y: 381,
        width: estimateLabelWidthPx('Steve Rogers', 'actor'),
        height: 20,
        priority: 99,
      },
      {
        key: 'actor-2',
        kind: 'actor',
        domainId: 1,
        text: 'Doc Green',
        x: 180,
        y: 320, // Clear above Red King
        width: estimateLabelWidthPx('Doc Green', 'actor'),
        height: 20,
        priority: 98,
      },
      {
        key: 'dom-1',
        kind: 'domain',
        domainId: 1,
        text: 'Greenland', // Should be suppressed because actor tags for domain 1 are active
        x: 180,
        y: 440,
        width: estimateLabelWidthPx('Greenland', 'domain'),
        height: 22,
        priority: 60,
      },
      {
        key: 'dom-2',
        kind: 'domain',
        domainId: 2,
        text: 'Dystopia',
        x: 180,
        y: 520,
        width: estimateLabelWidthPx('Dystopia', 'domain'),
        height: 22,
        priority: 30,
      },
    ];

    const placed = computeFloatingLabelsLayout(candidates, 360, 800, 4);
    expect(placed.some((p) => p.text === 'Red King')).toBe(true);
    expect(placed.some((p) => p.text === 'Steve Rogers')).toBe(false); // Rejected due to AABB overlap
    expect(placed.some((p) => p.text === 'Doc Green')).toBe(true);
    expect(placed.some((p) => p.key === 'dom-1')).toBe(false); // Suppressed redundant domain pill
    expect(placed.some((p) => p.key === 'dom-2')).toBe(true);

    // Verify 0 pairwise AABB collisions
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i].box;
        const b = placed[j].box;
        const intersects = a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
        expect(intersects).toBe(false);
      }
    }

    // Verify HUD scene banner & seal-breaking flow
    selectedDomainId.value = 38; // Sealed domain (The Deadlands)
    expect(allSealsBroken.value).toBe(false);

    render(<App />);
    const breakBtn = screen.getByTestId('btn-break-domain-seal');
    fireEvent.click(breakBtn);

    // Once unsealed, scene caption & "Acércate a la escena" button appear
    const closeupBtn = screen.getByTestId('btn-scene-closeup');
    expect(screen.getByTestId('scene-caption').textContent).toContain('Elsa Bloodstone');
    fireEvent.click(closeupBtn);
    expect(isSceneCloseup.value).toBe(true);

    fireEvent.click(screen.getByTestId('close-scene-banner'));
    expect(selectedDomainId.value).toBe(0);
    expect(isSceneCloseup.value).toBe(false);
  });
});
