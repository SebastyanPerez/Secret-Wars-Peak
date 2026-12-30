import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildOceanBufferGeometry, buildShardsBufferGeometry } from '../src/engine/BattleworldEngine';
import { DomainStateMachine } from '../src/engine/DomainStateMachine';
import { decodeShardsBuffer, decompressGzipBuffer } from '../src/engine/GeoFieldLoader';
import { GlobeCamera } from '../src/engine/GlobeCamera';
import {
  computeSurfaceRadius,
  FLAT_HALF_H,
  FLAT_HALF_W,
  placeOnBattleworld,
} from '../src/engine/GlobeProjection';

const ROOT = path.resolve(__dirname, '..');

describe('Fase 4: Motor 3D Core — Proyección Globo/Plano, Cámara Híbrida, Estados Kintsugi y Geometría Zero-Copy', () => {
  it('interpola continuamente entre Esfera 3D (flat=0) y Mapa Plano Ovalado (flat=1) con base ortonormal', () => {
    // En el globo (flat=0), lon=0, lat=0 apunta a +Z con radio 1
    const sphereFrame = placeOnBattleworld(0, 0, 1, 0);
    expect(sphereFrame.position.x).toBeCloseTo(0, 5);
    expect(sphereFrame.position.y).toBeCloseTo(0, 5);
    expect(sphereFrame.position.z).toBeCloseTo(1, 5);
    expect(sphereFrame.east.dot(sphereFrame.north)).toBeCloseTo(0, 5);
    expect(sphereFrame.up.dot(sphereFrame.north)).toBeCloseTo(0, 5);

    // En el mapa plano (flat=1), lon=180 en ecuador llega a FLAT_HALF_W, y en el polo norte se comprime por la curva oval
    const flatEq = placeOnBattleworld(180, 0, 1.05, 1);
    expect(flatEq.position.x).toBeCloseTo(FLAT_HALF_W, 4);
    expect(flatEq.position.y).toBeCloseTo(0, 4);
    expect(flatEq.position.z).toBeCloseTo(0.05, 4);

    const flatPole = placeOnBattleworld(180, 90, 1, 1);
    expect(flatPole.position.x).toBeLessThan(FLAT_HALF_W * 0.5);
    expect(flatPole.position.y).toBeCloseTo(FLAT_HALF_H, 4);

    // El relieve sellado es más bajo que el relieve cocido al abrir un sello
    expect(computeSurfaceRadius(0.85, 0)).toBeLessThan(computeSurfaceRadius(0.85, 1));
  });

  it('resuelve picking analítico O(1) en modo Globo 3D y en modo Mapa Plano Ovalado + encuadre con insets', () => {
    let wakeCalls = 0;
    const cam = new GlobeCamera({
      reducedMotion: () => false,
      onWake: () => {
        wakeCalls++;
      },
    });
    cam.resize(1200, 800);
    cam.autoSpin = false;
    cam.view = { lon: 15, lat: 10, zoom: 0, alt: 0 };
    cam.update(0.016);

    // El centro de la pantalla en modo Globo debe apuntar a (15°, 10°)
    const centerSphereHit = cam.pickLonLat(600, 400);
    expect(centerSphereHit).not.toBeNull();
    expect(centerSphereHit![0]).toBeCloseTo(15, 0);
    expect(centerSphereHit![1]).toBeCloseTo(10, 0);

    // Vuelo suave flyTo hacia Greenland (lon=123.5, lat=78) converge y luego detiene movimiento (camMoving=false)
    cam.flyTo({ lon: 123.5, lat: 72, zoom: 0.75 }, 0.5);
    expect(wakeCalls).toBeGreaterThan(0);
    let stillMoving = true;
    for (let step = 0; step < 80; step++) {
      stillMoving = cam.update(0.03);
    }
    expect(stillMoving).toBe(false);
    expect(cam.view.lon).toBeCloseTo(123.5, 1);
    expect(cam.view.lat).toBeCloseTo(72, 1);

    // Cambio a Mapa Plano Ovalado (flat=1) y picking analítico en el centro del plano
    cam.setFlatTarget(true);
    cam.flyTo({ lon: 0, lat: 0, zoom: 0 }, 0);
    for (let step = 0; step < 120; step++) {
      cam.update(0.05);
    }
    expect(cam.flat).toBeCloseTo(1, 3);
    const centerFlatHit = cam.pickLonLat(600, 400);
    expect(centerFlatHit).not.toBeNull();
    expect(centerFlatHit![0]).toBeCloseTo(0, 1);
    expect(centerFlatHit![1]).toBeCloseTo(0, 1);

    // Insets desplazan el viewOffset óptico cuando se abre un panel lateral o bottom sheet
    cam.targetInsets = { left: 320, right: 0, top: 0, bottom: 0 };
    for (let step = 0; step < 60; step++) {
      cam.update(0.05);
    }
    expect(cam.camera.view).not.toBeNull();
    expect(cam.camera.view!.offsetX).toBeLessThan(0);
  });

  it('anima el ensamblaje Kintsugi y la cocción escalonada de sellos hasta converger a reposo (0% GPU)', () => {
    const sm = new DomainStateMachine();
    sm.assembled = true;
    sm.setOpenedDomains(new Set([1, 19]));
    sm.selectedId = 19;

    // Al principio está animando (scatter > 0 y fired < 1)
    const first = sm.update(0.05, false);
    expect(first.isAnimating).toBe(true);

    // Tras ~4 segundos simulados, todo converge exactamente y isAnimating pasa a false para dormir el loop
    let last = first;
    for (let i = 0; i < 160; i++) {
      last = sm.update(0.05, false);
    }
    expect(sm.scatter).toBe(0);
    expect(sm.getFiredProgress(19)).toBe(1);
    expect(sm.getFiredProgress(1)).toBe(1);
    expect(sm.getFiredProgress(4)).toBe(0); // Egyptia sigue sellado en porcelana
    expect(sm.getLiftOffset(19)).toBeCloseTo(0.022, 4);
    expect(last.isAnimating).toBe(false);
  });

  it('construye BufferGeometry zero-copy desde shards.bin sin atributo position fantasma y libera memoria', async () => {
    const gz = fs.readFileSync(path.join(ROOT, 'public', 'geo', 'shards.bin'));
    const decoded = decodeShardsBuffer(await decompressGzipBuffer(gz));
    const shardsGeom = buildShardsBufferGeometry(decoded);

    // Confirmamos que NO existe atributo dummy 'position' desperdiciando VRAM
    expect(shardsGeom.getAttribute('position')).toBeUndefined();
    expect(shardsGeom.getAttribute('aGeo').count).toBe(decoded.vertexCount);
    expect(shardsGeom.getAttribute('aMeta').count).toBe(decoded.vertexCount);
    expect(shardsGeom.getAttribute('aWallN').count).toBe(decoded.vertexCount);
    expect(shardsGeom.getIndex()!.count).toBe(decoded.indexCount);

    const oceanLow = buildOceanBufferGeometry(128, 64);
    expect(oceanLow.getAttribute('aGeo').count).toBe(129 * 65);

    shardsGeom.dispose();
    oceanLow.dispose();
  });
});
