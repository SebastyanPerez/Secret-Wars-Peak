import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { ActorScenePool, computeDomainStages } from '../src/engine/ActorScenePool';
import { decodeGeoField, decompressGzipBuffer } from '../src/engine/GeoFieldLoader';
import { GlobeCamera } from '../src/engine/GlobeCamera';
import { angularDistanceRad, buildInstancedMonuments } from '../src/engine/InstancedMonuments';
import { hasEnteredGate, isOrbitDragMode } from '../src/state/appState';

function createMockUniforms(): Record<string, THREE.IUniform> {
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

describe('Usabilidad 3D — Giro con Ratón, Órbita 360°, Rueda de Zoom y Cero Colisiones en los 42 Dominios', () => {
  afterEach(() => {
    isOrbitDragMode.value = false;
    cleanup();
  });

  it('responde al arrastre de ratón (giro lon/lat), clic derecho / modo Orbitar 360° (perspectiva yaw/pitch) y rueda de zoom', () => {
    const stageEl = document.createElement('div');
    const cam = new GlobeCamera({ reducedMotion: () => false });
    cam.resize(1280, 800);
    cam.attachDom(stageEl);

    const startLon = cam.view.lon;
    const startLat = cam.view.lat;

    // 1. Primary Left-Click Mouse Drag rotates planet lon & lat
    stageEl.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: 500, clientY: 400 })
    );
    stageEl.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, button: 0, clientX: 620, clientY: 330 })
    );
    stageEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, button: 0 }));
    cam.update(0.016);

    expect(cam.view.lon).not.toBeCloseTo(startLon, 2);
    expect(cam.view.lat).not.toBeCloseTo(startLat, 2);

    // 2. Right-Click Drag (or Shift+Drag / Orbit Mode) rotates 360° perspective yaw & pitch around focus!
    expect(cam.orbitYaw).toBe(0);
    stageEl.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 2, button: 2, clientX: 600, clientY: 400 })
    );
    stageEl.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 2, button: 2, clientX: 740, clientY: 310 })
    );
    stageEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, button: 2 }));
    cam.update(0.05);

    expect(Math.abs(cam.orbitYaw)).toBeGreaterThan(0.1);
    expect(cam.orbitPitchOffset).toBeGreaterThan(0.05);

    // Reset orbit snaps target back to North
    cam.resetOrbit();
    for (let i = 0; i < 40; i++) cam.update(0.05);
    expect(cam.orbitYaw).toBeCloseTo(0, 3);
    expect(cam.orbitPitchOffset).toBeCloseTo(0, 3);

    // 3. Mouse Wheel Zoom increases and decreases zoom smoothly
    const zoomBefore = cam.view.zoom;
    stageEl.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, deltaMode: 0, cancelable: true }));
    cam.update(0.05);
    expect(cam.view.zoom).toBeGreaterThan(zoomBefore);

    const zoomZoomedIn = cam.view.zoom;
    stageEl.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, deltaMode: 0, cancelable: true }));
    cam.update(0.08);
    expect(cam.view.zoom).toBeLessThan(zoomZoomedIn);

    cam.detachDom();
  });

  it('alterna el botón HUD de Perspectiva 360° y los paneles colapsables de Ajustes y Capítulos', () => {
    hasEnteredGate.value = true;
    render(<App />);

    const orbitBtn = screen.getByTestId('btn-toggle-orbit-mode');
    expect(isOrbitDragMode.value).toBe(false);
    fireEvent.click(orbitBtn);
    expect(isOrbitDragMode.value).toBe(true);

    fireEvent.click(screen.getByTestId('btn-reset-orbit'));
    expect(isOrbitDragMode.value).toBe(false);

    const settingsBtn = screen.getByTestId('btn-toggle-settings');
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(settingsBtn);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');

    const trayBtn = screen.getByTestId('btn-toggle-timeline-tray');
    expect(trayBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trayBtn);
    expect(trayBtn.getAttribute('aria-expanded')).toBe('true');
  });

  it('verifica en los 42 territorios (175+ personajes durante 25 pasos de animación) que NINGÚN personaje traspasa muros, torres ni el cráneo de Knowhere', async () => {
    const fieldBytes = readFileSync(resolve(process.cwd(), 'public/geo/field.bin'));
    const uncompressed = await decompressGzipBuffer(fieldBytes);
    const geoField = decodeGeoField(uncompressed);

    const uniforms = createMockUniforms();
    const stages = computeDomainStages(geoField);
    const monuments = buildInstancedMonuments(geoField, uniforms, 1.0, stages);
    const pool = new ActorScenePool(geoField, uniforms, stages);

    // Group 3D monument obstacles by domain
    const obstaclesByDomain = new Map<number, typeof monuments.obstacles[number][]>();
    for (const obs of monuments.obstacles) {
      const list = obstaclesByDomain.get(obs.domainId);
      if (list) list.push(obs);
      else obstaclesByDomain.set(obs.domainId, [obs]);
    }

    const collisions: string[] = [];

    for (let domainId = 1; domainId <= 42; domainId++) {
      expect(pool.hydrateDomain(domainId)).toBe(true);
      const domainObs = obstaclesByDomain.get(domainId) ?? [];

      // Simulate 25 animation ticks (~3.0 seconds of active combat / chase / patrol / court)
      for (let step = 0; step < 25; step++) {
        pool.stepActiveDomain(0.12);
        const actors = pool.getActiveActorFootprints();

        for (const actor of actors) {
          if (domainId === 42) {
            // Knowhere (#42): cranial vault is centered at (0, 0.10, -0.06) with max scaled radii (0.78, 0.90, 0.81)
            // and jaw box at (0, -0.28, 0.38) with half-extents (0.52, 0.19, 0.25) -> lowest jaw y = -0.47.
            const [mx, my, mz] = actor.moonLocal!;
            const dx = mx / 0.78;
            const dy = (my - 0.1) / 0.9;
            const dz = (mz + 0.06) / 0.81;
            const normSkullDist = Math.hypot(dx, dy, dz);
            if (normSkullDist < 1.02) {
              collisions.push(`#42 Knowhere: ${actor.name} intersecta el cráneo Celestial (d=${normSkullDist.toFixed(2)})`);
            }
            continue;
          }

          for (const obs of domainObs) {
            // On #41 The Shield, actors walk ON TOP of the parapet deck (actor.baseUpWorld >= 0.029 > parapet top 0.02832);
            // only taller structures (like towers with topUpWorld > actor.baseUpWorld + 0.002) can collide horizontally!
            if (actor.baseUpWorld >= obs.topUpWorld - 0.0005) {
              continue;
            }

            const dist = angularDistanceRad(actor.lonDeg, actor.latDeg, obs.lonDeg, obs.latDeg);
            // Strict cylinder intersection check (center of character body must never penetrate structure footprint)
            if (dist < obs.radiusRad + actor.radiusRad * 0.45) {
              collisions.push(
                `Dominio #${domainId}: ${actor.name} traspasa estructura en (${obs.lonDeg.toFixed(1)}, ${obs.latDeg.toFixed(1)}) dist=${dist.toFixed(4)} < ${(obs.radiusRad + actor.radiusRad * 0.45).toFixed(4)}`
              );
              break;
            }
          }
        }
      }
    }

    expect(collisions).toEqual([]);

    pool.dispose();
    monuments.dispose();
  });
});
