import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/preact';
import {
  AdaptiveFrameMonitor,
  classifyHardwareTier,
  getTierBudget,
  resolveEffectivePixelRatio,
} from '../src/engine/HardwareProfiler';
import {
  allSealsBroken,
  breakDomainSeal,
  buildDeepLinkHash,
  enterBattleworld,
  hasEnteredGate,
  includeSpoilers,
  INITIAL_OPEN_DOMAIN_IDS,
  openedDomainIds,
  parseDeepLinkHash,
  qualityPreference,
  effectiveQualityTier,
  detectedHardwareTier,
  setQualityPreference,
  setThemeMode,
  themeMode,
  toggleAllSeals,
  userBrokenSeals,
} from '../src/state/appState';
import { App } from '../src/App';

describe('Fase 1: HardwareProfiler — Clasificación de celulares bajos vs escritorio', () => {
  it('clasifica celulares de gama baja (<= 4 GB RAM o GPU Mali-G52 / Adreno 610) como tier "low"', () => {
    expect(
      classifyHardwareTier({
        deviceMemoryGB: 3,
        hardwareConcurrency: 8,
        gpuRenderer: 'Mali-G52 MC2',
        coarsePointer: true,
        screenShortSidePx: 360,
        devicePixelRatio: 2,
      })
    ).toBe('low');

    expect(
      classifyHardwareTier({
        deviceMemoryGB: 4,
        hardwareConcurrency: 8,
        gpuRenderer: 'Adreno (TM) 610',
        coarsePointer: true,
        screenShortSidePx: 393,
      })
    ).toBe('low');
  });

  it('clasifica rasterizadores por software o modo ahorro de datos directamente en "low"', () => {
    expect(
      classifyHardwareTier({
        deviceMemoryGB: 16,
        hardwareConcurrency: 12,
        gpuRenderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
        coarsePointer: false,
      })
    ).toBe('low');

    expect(
      classifyHardwareTier({
        deviceMemoryGB: 16,
        hardwareConcurrency: 12,
        gpuRenderer: 'NVIDIA GeForce RTX 4070',
        saveData: true,
      })
    ).toBe('low');
  });

  it('clasifica celulares modernos de gama media/alta en "mid" para proteger batería y memoria', () => {
    expect(
      classifyHardwareTier({
        deviceMemoryGB: 8,
        hardwareConcurrency: 8,
        gpuRenderer: 'Adreno (TM) 740',
        coarsePointer: true,
        screenShortSidePx: 412,
      })
    ).toBe('mid');
  });

  it('clasifica PC de escritorio con GPU dedicada o >= 8 núcleos y >= 8 GB RAM como "ultra"', () => {
    expect(
      classifyHardwareTier({
        deviceMemoryGB: 16,
        hardwareConcurrency: 12,
        gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)',
        coarsePointer: false,
      })
    ).toBe('ultra');
  });

  it('aplica presupuesto de 0 sombras, 0 espejo oceánico y DPR <= 1.25 en tier "low"', () => {
    const lowBudget = getTierBudget('low');
    expect(lowBudget.enableShadows).toBe(false);
    expect(lowBudget.enableOceanMirror).toBe(false);
    expect(lowBudget.antialias).toBe(false);
    expect(lowBudget.targetMaxHeapMB).toBeLessThanOrEqual(38);
    expect(resolveEffectivePixelRatio('low', 3.0)).toBe(1.25);
    expect(resolveEffectivePixelRatio('ultra', 2.5)).toBe(2.0);
  });

  it('degrada automáticamente el tier con AdaptiveFrameMonitor si los frames superan ~29 ms sostenidos', () => {
    const monitor = new AdaptiveFrameMonitor('ultra');
    for (let i = 0; i < 60; i++) {
      monitor.recordFrame(38);
    }
    expect(monitor.getTier()).toBe('mid');

    for (let i = 0; i < 60; i++) {
      monitor.recordFrame(42);
    }
    expect(monitor.getTier()).toBe('low');
  });
});

describe('Fase 1: Estado Reactivo con Signals, Sellos Kintsugi y Deep-Links', () => {
  beforeEach(() => {
    localStorage.clear();
    toggleAllSeals(false);
    setThemeMode('dark');
    setQualityPreference('auto');
  });

  it('serializa y parsea deep-links completos (#dominio, plano, escena, estilo, duelo y acto)', () => {
    const hash = buildDeepLinkHash({
      domainSlug: 'greenland',
      flatView: true,
      sceneZoom: true,
      look: 'cine',
      duelPair: [19, 1],
      briefingAct: 3,
    });
    expect(hash).toBe('#dominio=greenland&plano=1&escena=1&estilo=cine&duelo=19-1&acto=3');

    const parsed = parseDeepLinkHash(hash);
    expect(parsed).toEqual({
      domainSlug: 'greenland',
      flatView: true,
      sceneZoom: true,
      look: 'cine',
      duelPair: [19, 1],
      briefingAct: 3,
    });

    expect(parseDeepLinkHash('#/doomstadt').domainSlug).toBe('doomstadt');
  });

  it('gestiona los sellos de porcelana Kintsugi: apertura individual, apertura total y persistencia', () => {
    expect(openedDomainIds.value.size).toBe(INITIAL_OPEN_DOMAIN_IDS.length);
    expect(openedDomainIds.value.has(19)).toBe(true); // Doomstadt
    expect(openedDomainIds.value.has(4)).toBe(false); // Egyptia sellado inicialmente

    breakDomainSeal(4);
    expect(userBrokenSeals.value.has(4)).toBe(true);
    expect(openedDomainIds.value.has(4)).toBe(true);

    toggleAllSeals(true);
    expect(allSealsBroken.value).toBe(true);
    expect(openedDomainIds.value.size).toBe(42);

    toggleAllSeals(false);
    expect(openedDomainIds.value.size).toBe(INITIAL_OPEN_DOMAIN_IDS.length);
  });

  it('sincroniza tema oscuro/pergamino, puerta anti-spoilers y override manual de calidad GPU', () => {
    setThemeMode('parchment');
    expect(themeMode.value).toBe('parchment');
    expect(document.documentElement.getAttribute('data-theme')).toBe('parchment');

    enterBattleworld(false);
    expect(hasEnteredGate.value).toBe(true);
    expect(includeSpoilers.value).toBe(false);

    detectedHardwareTier.value = 'ultra';
    expect(effectiveQualityTier.value).toBe('ultra');
    setQualityPreference('low');
    expect(qualityPreference.value).toBe('low');
    expect(effectiveQualityTier.value).toBe('low');
  });

  it('renderiza el shell inicial de Preact mostrando el perfil de hardware activo', () => {
    detectedHardwareTier.value = 'low';
    setQualityPreference('auto');
    const { getByTestId } = render(<App />);
    expect(getByTestId('hardware-badge').textContent).toContain('LOW');
  });
});
