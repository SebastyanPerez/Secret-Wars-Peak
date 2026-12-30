import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import {
  activeFactionFilter,
  effectiveQualityTier,
  hasEnteredGate,
  includeSpoilers,
  isCatalogOpen,
  isFlatMap,
  isSceneCloseup,
  planetLook,
  searchQuery,
  selectedDomainId,
  setQualityPreference,
  setThemeMode,
  themeMode,
  toggleAllSeals,
} from '../src/state/appState';

function setViewportWidth(width: number, height = 800) {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
}

describe('Fase 7 — Interfaz Adaptativa Dual (Cockpit PC + Bottom Sheet Móvil + Catálogo 42 Islas)', () => {
  beforeEach(() => {
    localStorage.clear();
    hasEnteredGate.value = false;
    includeSpoilers.value = true;
    selectedDomainId.value = 0;
    isCatalogOpen.value = false;
    isSceneCloseup.value = false;
    isFlatMap.value = false;
    planetLook.value = 'kintsugi';
    searchQuery.value = '';
    activeFactionFilter.value = 'all';
    setThemeMode('dark');
    setQualityPreference('auto');
    toggleAllSeals(false);
    window.history.replaceState(null, '', '/');
    setViewportWidth(1280, 860);
  });

  afterEach(() => {
    cleanup();
  });

  it('controla la Puerta de Bienvenida Anti-Spoilers y oculta estrictamente notas de cine Doomsday en Modo Seguro', async () => {
    render(<App />);

    // Welcome modal starts open
    expect(screen.getByTestId('welcome-gate-modal')).toBeDefined();

    // Enter in Safe Mode (no film spoilers)
    fireEvent.click(screen.getByTestId('enter-safe'));
    expect(hasEnteredGate.value).toBe(true);
    expect(includeSpoilers.value).toBe(false);
    expect(screen.queryByTestId('welcome-gate-modal')).toBeNull();

    // Select Doomstadt (#19, which has a cinema Doomsday note) -> must NOT render cinema spoiler section!
    selectedDomainId.value = 19;
    await waitFor(() => {
      expect(screen.getByTestId('desktop-dossier-sidebar')).toBeDefined();
    });
    expect(screen.queryByTestId('dossier-cinema-section')).toBeNull();

    // Toggle Spoilers ON via top HUD -> cinema section becomes visible immediately
    fireEvent.click(screen.getByTestId('btn-toggle-spoilers'));
    expect(includeSpoilers.value).toBe(true);
    await waitFor(() => {
      expect(screen.getByTestId('dossier-cinema-section')).toBeDefined();
    });
  });

  it('abre el Catálogo de 42 Islas 2.5D en Cockpit Desktop, filtra sin tildes y navega entre territorios vecinos', async () => {
    hasEnteredGate.value = true;
    render(<App />);

    // Open Desktop Catalog Sidebar
    fireEvent.click(screen.getByTestId('btn-toggle-catalog'));
    expect(isCatalogOpen.value).toBe(true);
    expect(screen.getByTestId('desktop-catalog-sidebar')).toBeDefined();

    // Diacritic-free search: "tecnopolis" matches "Technopolis / Tecnópolis" (#5)
    const searchInput = screen.getByTestId('catalog-search-input') as HTMLInputElement;
    fireEvent.input(searchInput, { target: { value: 'tecnopolis' } });
    expect(searchQuery.value).toBe('tecnopolis');

    const item5 = screen.getByTestId('catalog-item-5');
    expect(item5.textContent).toContain('Technopolis');
    expect(screen.queryByTestId('catalog-item-19')).toBeNull();

    // Click Technopolis (#5) in catalog -> opens Right Docked Dossier & updates URL deep-link hash
    fireEvent.click(item5);
    expect(selectedDomainId.value).toBe(5);
    await waitFor(() => {
      expect(screen.getByTestId('desktop-dossier-sidebar')).toBeDefined();
      expect(screen.getByTestId('dossier-extended-lore')).toBeDefined();
    });
    expect(window.location.hash).toContain('dominio=technopolis');

    // Hop across border to Neighbor Territory #6 (Valley of Doom, initially sealed)
    const neighbor6 = screen.getByTestId('neighbor-chip-6');
    fireEvent.click(neighbor6);
    expect(selectedDomainId.value).toBe(6);

    await waitFor(() => {
      expect(screen.getByTestId('sealed-domain-card')).toBeDefined();
    });

    // Break seal on #6 -> reveals full dossier & live 3D scene card
    fireEvent.click(screen.getByTestId('btn-break-domain-seal'));
    await waitFor(() => {
      expect(screen.getByTestId('btn-scene-closeup')).toBeDefined();
    });
  });

  it('adapta automáticamente a Bottom Sheet táctil en celulares (< 820px) y cierra el catálogo al elegir una isla', async () => {
    hasEnteredGate.value = true;
    setViewportWidth(375, 812); // iPhone / Android compact viewport
    render(<App />);

    // Open Catalog -> renders inside Mobile Bottom Sheet instead of Desktop Sidebar
    fireEvent.click(screen.getByTestId('btn-toggle-catalog'));
    expect(screen.queryByTestId('desktop-catalog-sidebar')).toBeNull();
    const sheet = screen.getByTestId('mobile-bottom-sheet');
    expect(sheet.getAttribute('data-snap')).toBe('peek');

    // Tap handle to expand sheet to 86dvh
    fireEvent.click(screen.getByTestId('bottom-sheet-handle'));
    await waitFor(() => {
      expect(screen.getByTestId('mobile-bottom-sheet').getAttribute('data-snap')).toBe('expanded');
    });

    // Pick Greenland (#1) -> closes catalog view and switches Bottom Sheet directly to Greenland's Dossier!
    fireEvent.click(screen.getByTestId('catalog-item-1'));
    expect(isCatalogOpen.value).toBe(false);
    expect(selectedDomainId.value).toBe(1);

    await waitFor(() => {
      expect(screen.getByTestId('domain-dossier').textContent).toContain('Greenland');
    });
  });

  it('alterna tema Oscuro Imperial <-> Pergamino Claro, selector manual de calidad GPU y capítulos del calendario', () => {
    hasEnteredGate.value = true;
    render(<App />);

    // 1. Theme switch Dark -> Parchment -> Dark
    expect(themeMode.value).toBe('dark');
    fireEvent.click(screen.getByTestId('btn-toggle-theme'));
    expect(themeMode.value).toBe('parchment');
    expect(document.documentElement.getAttribute('data-theme')).toBe('parchment');

    // 2. Quality tier override selector -> Low
    const qualitySelect = screen.getByTestId('select-quality-tier') as HTMLSelectElement;
    fireEvent.change(qualitySelect, { target: { value: 'low' } });
    expect(effectiveQualityTier.value).toBe('low');
    expect(screen.getByTestId('hardware-badge').textContent).toContain('LOW');

    // 3. Calendar 13-chapter navigation cycles through chapter territories
    const chapterBtn = screen.getByTestId('calendar-chapter-2026-12');
    fireEvent.click(chapterBtn);
    expect(selectedDomainId.value).toBe(19); // First domain in 2026-12 chapter ([19, 15, 1, 5])
    fireEvent.click(chapterBtn);
    expect(selectedDomainId.value).toBe(15); // Second domain in 2026-12 chapter
  });
});
