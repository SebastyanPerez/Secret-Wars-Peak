import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { BRIEFING_ACTS } from '../src/components/lazy/DoomBriefingDirector';
import { computeRadarVertices, OHOTMU_AXES } from '../src/components/OhotmuRadar';
import {
  activeFactionFilter,
  arenaPair,
  briefingActIndex,
  hasEnteredGate,
  includeSpoilers,
  isArenaOpen,
  isBriefingActive,
  isSceneCloseup,
  selectedDomainId,
  toggleAllSeals,
} from '../src/state/appState';

describe('Fase 8 — Radar SVG OHOTMU (1-7), Arena 1v1 Diferida y Recorrido Guiado de 6 Actos', () => {
  beforeEach(() => {
    localStorage.clear();
    hasEnteredGate.value = true;
    includeSpoilers.value = true;
    selectedDomainId.value = 0;
    isSceneCloseup.value = false;
    isArenaOpen.value = false;
    arenaPair.value = [19, 1];
    isBriefingActive.value = false;
    briefingActIndex.value = 0;
    activeFactionFilter.value = 'all';
    toggleAllSeals(false);
    window.history.replaceState(null, '', '/');
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    window.dispatchEvent(new Event('resize'));
  });

  afterEach(() => {
    cleanup();
  });

  it('calcula con precisión geométrica los 6 vértices hexagonales OHOTMU (1..7) y cambia variantes en el Dossier', async () => {
    const maxStats = {
      intelligence: 7,
      strength: 7,
      speed: 7,
      durability: 7,
      energy: 7,
      fighting: 7,
    };
    const minStats = {
      intelligence: 1,
      strength: 1,
      speed: 1,
      durability: 1,
      energy: 1,
      fighting: 1,
    };

    const maxVerts = computeRadarVertices(maxStats, 100, 100, 70);
    const minVerts = computeRadarVertices(minStats, 100, 100, 70);
    expect(maxVerts).toHaveLength(6);
    expect(OHOTMU_AXES).toHaveLength(6);

    // Top vertex (INT = 7) sits directly at (cx=100, cy=100 - 70 = 30); INT = 1 sits at (100, 90)
    expect(maxVerts[0].x).toBeCloseTo(100, 2);
    expect(maxVerts[0].y).toBeCloseTo(30, 2);
    expect(minVerts[0].x).toBeCloseTo(100, 2);
    expect(minVerts[0].y).toBeCloseTo(90, 2);

    // Render App and open Doomstadt (#19, which has God Emperor Doom + Sheriff Strange variant!)
    selectedDomainId.value = 19;
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('dossier-ohotmu-section')).toBeDefined();
    });

    const initialChamp = screen.getByTestId('dossier-champion-name').textContent;
    expect(initialChamp).toContain('Doom');

    // Switch to Variant #1 (Sheriff Stephen Strange)
    const variant1 = screen.getByTestId('dossier-variant-1');
    fireEvent.click(variant1);
    expect(screen.getByTestId('dossier-champion-name').textContent).not.toBe(initialChamp);
  });

  it('carga bajo demanda (lazy import) la Arena 1v1, superpone 2 polígonos SVG, calcula el veredicto y sincroniza #duelo', async () => {
    render(<App />);
    expect(screen.queryByTestId('battleworld-arena-modal')).toBeNull();

    // Click HUD Arena 1v1 button -> triggers dynamic import('./components/lazy/BattleworldArenaModal')
    fireEvent.click(screen.getByTestId('btn-open-arena'));

    await waitFor(() => {
      expect(screen.getByTestId('battleworld-arena-modal')).toBeDefined();
    });

    // Both primary & secondary polygons are rendered in dual-overlay mode
    expect(screen.getByTestId('radar-polygon-primary')).toBeDefined();
    expect(screen.getByTestId('radar-polygon-secondary')).toBeDefined();
    expect(window.location.hash).toContain('duelo=19-1');

    // Change Contender B to #39 Perfection (Ultron)
    const selectB = screen.getByTestId('arena-select-b') as HTMLSelectElement;
    fireEvent.change(selectB, { target: { value: '39' } });
    expect(arenaPair.value).toEqual([19, 39]);

    await waitFor(() => {
      expect(window.location.hash).toContain('duelo=19-39');
    });

    // Swap contenders -> [39, 19]
    fireEvent.click(screen.getByTestId('arena-btn-swap'));
    expect(arenaPair.value).toEqual([39, 19]);

    // Click "Volar a la escena del vencedor" -> closes Arena & focuses winning domain in 3D closeup
    fireEvent.click(screen.getByTestId('arena-btn-fly-winner'));
    expect(isArenaOpen.value).toBe(false);
    expect(isSceneCloseup.value).toBe(true);
    expect([19, 39]).toContain(selectedDomainId.value);
  });

  it('carga bajo demanda el Recorrido Guiado de 6 Actos y controla Play/Pausa, salto entre actos y Modo Seguro', async () => {
    expect(BRIEFING_ACTS).toHaveLength(6);
    includeSpoilers.value = false; // Safe Mode!
    render(<App />);

    fireEvent.click(screen.getByTestId('btn-start-briefing'));

    await waitFor(() => {
      expect(screen.getByTestId('doom-briefing-director')).toBeDefined();
      expect(selectedDomainId.value).toBe(18);
    });

    // Starts at Act 1 (#18 El Ojo de Agamotto)
    expect(screen.getByTestId('briefing-act-title').textContent).toContain('Incursiones');

    // Jump to Act 2 (#19 Doomstadt) via Next button -> verifies cinema spoiler note stays hidden in Safe Mode!
    fireEvent.click(screen.getByTestId('briefing-next'));
    await waitFor(() => {
      expect(briefingActIndex.value).toBe(1);
      expect(selectedDomainId.value).toBe(19);
    });
    expect(screen.queryByTestId('briefing-cinema-note')).toBeNull();

    // Jump directly to Act 6 (#42 Knowhere) via stepper button
    fireEvent.click(screen.getByTestId('briefing-step-5'));
    await waitFor(() => {
      expect(briefingActIndex.value).toBe(5);
      expect(selectedDomainId.value).toBe(42);
    });

    // Toggle Play/Pause & Exit cleanly
    const playPause = screen.getByTestId('briefing-play-pause');
    expect(playPause.getAttribute('aria-pressed')).toBe('false'); // Paused on manual step click
    fireEvent.click(playPause);
    expect(playPause.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('briefing-exit'));
    expect(isBriefingActive.value).toBe(false);
    expect(activeFactionFilter.value).toBe('all');
  });
});
