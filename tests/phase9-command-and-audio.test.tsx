import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { kintsugiAudio } from '../src/audio/KintsugiAudio';
import {
  allSealsBroken,
  audioMuted,
  cinemaHudHidden,
  hasEnteredGate,
  isCommandPaletteOpen,
  isCreditsOpen,
  isFlatMap,
  planetLook,
  selectedDomainId,
  toggleAllSeals,
} from '../src/state/appState';

class MockAudioContext {
  public currentTime = 0;
  public state = 'running';
  public sampleRate = 44100;
  public destination = {} as AudioNode;
  public resume = async () => {};

  public createOscillator() {
    return {
      type: 'sine',
      frequency: {
        setValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
      start: () => {},
      stop: () => {},
    } as unknown as OscillatorNode;
  }

  public createGain() {
    return {
      gain: {
        setValueAtTime: () => {},
        linearRampToValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
    } as unknown as GainNode;
  }

  public createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: {
        setValueAtTime: () => {},
      },
      connect: () => {},
    } as unknown as BiquadFilterNode;
  }

  public createBuffer(_channels: number, length: number) {
    return {
      getChannelData: () => new Float32Array(length),
    } as unknown as AudioBuffer;
  }

  public createBufferSource() {
    return {
      buffer: null,
      connect: () => {},
      start: () => {},
    } as unknown as AudioBufferSourceNode;
  }
}

describe('Fase 9 — Paleta de Comandos (Ctrl+K), Sintetizador WebAudio 0-MP3 y Créditos', () => {
  const originalAudioCtx = (globalThis as unknown as { AudioContext?: unknown }).AudioContext;

  beforeEach(() => {
    localStorage.clear();
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext;
    kintsugiAudio.resetForTests();

    hasEnteredGate.value = true;
    audioMuted.value = false;
    cinemaHudHidden.value = false;
    isCommandPaletteOpen.value = false;
    isCreditsOpen.value = false;
    isFlatMap.value = false;
    planetLook.value = 'kintsugi';
    selectedDomainId.value = 0;
    toggleAllSeals(false);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1366 });
    window.dispatchEvent(new Event('resize'));
  });

  afterEach(() => {
    (globalThis as unknown as { AudioContext?: unknown }).AudioContext = originalAudioCtx;
    cleanup();
  });

  it('abre la Paleta de Comandos con Ctrl+K, filtra territorios con flechas + Enter y ejecuta macros rápidas', async () => {
    render(<App />);
    expect(screen.queryByTestId('command-palette-modal')).toBeNull();

    // Press Ctrl+K globally -> loads lazy CommandPalette chunk
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(isCommandPaletteOpen.value).toBe(true);

    await waitFor(() => {
      expect(screen.getByTestId('command-palette-modal')).toBeDefined();
    });

    // Execute first macro ("Romper los 42 sellos de porcelana Kintsugi") via Enter key!
    const modal = screen.getByTestId('command-palette-modal');
    fireEvent.keyDown(modal, { key: 'Enter' });
    expect(allSealsBroken.value).toBe(true);
    expect(isCommandPaletteOpen.value).toBe(false);

    // Re-open with `?` shortcut, filter for "Knowhere", navigate and press Enter to fly to #42
    fireEvent.keyDown(document.body, { key: '?' });
    await waitFor(() => {
      expect(screen.getByTestId('command-palette-input')).toBeDefined();
    });

    const input = screen.getByTestId('command-palette-input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: 'Knowhere' } });

    await waitFor(() => {
      expect(screen.getByTestId('cmd-item-dom-42')).toBeDefined();
    });

    const modal2 = screen.getByTestId('command-palette-modal');
    if (screen.getByTestId('cmd-item-dom-42').getAttribute('data-active') !== 'true') {
      fireEvent.keyDown(modal2, { key: 'ArrowDown' });
    }
    await waitFor(() => {
      expect(screen.getByTestId('cmd-item-dom-42').getAttribute('data-active')).toBe('true');
    });

    fireEvent.keyDown(modal2, { key: 'Enter' });
    expect(selectedDomainId.value).toBe(42);
    expect(isCommandPaletteOpen.value).toBe(false);
  });

  it('responde a los atajos de teclado de escritorio (F plano, M apariencia, H Modo Cine limpio y Esc)', () => {
    render(<App />);

    // 'F' toggles Globe 3D <-> Flat Oval Map
    expect(isFlatMap.value).toBe(false);
    fireEvent.keyDown(document.body, { key: 'f' });
    expect(isFlatMap.value).toBe(true);

    // 'M' cycles Kintsugi -> Cine -> Cómic
    expect(planetLook.value).toBe('kintsugi');
    fireEvent.keyDown(document.body, { key: 'm' });
    expect(planetLook.value).toBe('cine');
    fireEvent.keyDown(document.body, { key: 'm' });
    expect(planetLook.value).toBe('comic');

    // 'H' hides all HUD chrome for clean Cinema Mode, rendering restore pill
    expect(cinemaHudHidden.value).toBe(false);
    fireEvent.keyDown(document.body, { key: 'h' });
    expect(cinemaHudHidden.value).toBe(true);
    expect(screen.getByTestId('btn-exit-cinema-hud')).toBeDefined();

    // 'Escape' restores HUD from Cinema Mode
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(cinemaHudHidden.value).toBe(false);
  });

  it('sintetiza audio Kintsugi procedural en WebAudio (0 KB MP3) y respeta estrictamente el botón Silenciar', () => {
    expect(kintsugiAudio.playSealBreak()).toBe(true);
    expect(kintsugiAudio.getDiagnostics().lastCue).toBe('seal-break');
    expect(kintsugiAudio.playDomainSelect()).toBe(true);
    expect(kintsugiAudio.getDiagnostics().lastCue).toBe('domain-select');
    expect(kintsugiAudio.playCameraWhoosh()).toBe(true);
    expect(kintsugiAudio.getDiagnostics().playCount).toBe(3);

    render(<App />);

    // Click Mute toggle button -> silences synthesizer completely
    const muteBtn = screen.getByTestId('btn-toggle-audio');
    fireEvent.click(muteBtn);
    expect(audioMuted.value).toBe(true);

    const beforeCount = kintsugiAudio.getDiagnostics().playCount;
    expect(kintsugiAudio.playSealBreak()).toBe(false);
    expect(kintsugiAudio.getDiagnostics().playCount).toBe(beforeCount);
  });

  it('muestra el Modal de Créditos dando reconocimiento explícito a los 4 repositorios de GitHub y al sitio de referencia', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('btn-open-credits'));
    expect(isCreditsOpen.value).toBe(true);

    const modal = screen.getByTestId('credits-modal');
    const html = modal.textContent ?? '';
    expect(html).toContain('battleworld.the-full-stack.com');
    expect(html).toContain('kritgarb/secret-wars');
    expect(html).toContain('Kencredible/battleworld-globe');
    expect(html).toContain('regq/marvel-spatial-atlas');
    expect(html).toContain('enriquekalven/marvel-atlas');
    expect(html).toContain('Jonathan Hickman');

    fireEvent.click(screen.getByTestId('credits-modal-close'));
    expect(isCreditsOpen.value).toBe(false);
  });
});
