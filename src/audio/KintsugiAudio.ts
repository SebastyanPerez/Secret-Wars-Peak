import { audioMuted } from '../state/appState';

export type KintsugiCueKind = 'seal-break' | 'domain-select' | 'camera-whoosh' | 'command-tick';

interface AudioContextLike {
  currentTime: number;
  state: string;
   sampleRate: number;
  destination: AudioNode;
  resume?: () => Promise<void>;
  createOscillator: () => OscillatorNode;
  createGain: () => GainNode;
  createBiquadFilter: () => BiquadFilterNode;
  createBuffer: (channels: number, length: number, sampleRate: number) => AudioBuffer;
  createBufferSource: () => AudioBufferSourceNode;
}

/**
 * Zero-MP3 Procedural WebAudio Synthesizer (`0 KB` of external audio assets).
 * Synthesizes Kintsugi porcelain cracks, molten gold harmonic chimes, orbital flight sweeps,
 * and subtle tactile UI clicks in real time.
 */
class KintsugiAudioSynth {
  private ctx: AudioContextLike | null = null;
  private playCount = 0;
  private lastCue: KintsugiCueKind | null = null;

  private ensureContext(): AudioContextLike | null {
    if (audioMuted.value) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    if (typeof globalThis === 'undefined') return null;
    const Ctor =
      (globalThis as unknown as { AudioContext?: new () => AudioContextLike }).AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: new () => AudioContextLike })
        .webkitAudioContext;

    if (!Ctor) return null;

    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  public getDiagnostics(): {
    contextCreated: boolean;
    playCount: number;
    lastCue: KintsugiCueKind | null;
  } {
    return {
      contextCreated: this.ctx !== null,
      playCount: this.playCount,
      lastCue: this.lastCue,
    };
  }

  public resetForTests(): void {
    this.ctx = null;
    this.playCount = 0;
    this.lastCue = null;
  }

  /**
   * Ceramic porcelain snap + dual-harmonic Kintsugi gold shimmer (528 Hz + 792 Hz).
   */
  public playSealBreak(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      const now = ctx.currentTime;

      // 1. Short high-pass noise transient (porcelain fracture)
      const noiseLen = Math.max(64, Math.floor((ctx.sampleRate || 44100) * 0.045));
      const buf = ctx.createBuffer(1, noiseLen, ctx.sampleRate || 44100);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        const env = 1 - i / noiseLen;
        ch[i] = (Math.random() * 2 - 1) * env * env;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buf;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1650, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.14, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      noiseSrc.connect(hp);
      hp.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSrc.start(now);

      // 2. Molten gold harmonic resonance (fundamental + fifth)
      for (const [freq, peakGain, dur] of [
        [528, 0.09, 0.42],
        [792, 0.055, 0.36],
      ] as const) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + dur);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }

      this.playCount += 1;
      this.lastCue = 'seal-break';
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Subtle celadon chime when selecting an unsealed Battleworld domain.
   */
  public playDomainSelect(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.16);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);

      this.playCount += 1;
      this.lastCue = 'domain-select';
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Soft orbital air sweep on Globe <-> Flat morph or diorama camera dive.
   */
  public playCameraWhoosh(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.3);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.31);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.33);

      this.playCount += 1;
      this.lastCue = 'camera-whoosh';
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Crisp 18 ms tactile UI micro-tick for Command Palette & look toggles.
   */
  public playCommandTick(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.025);

      this.playCount += 1;
      this.lastCue = 'command-tick';
      return true;
    } catch {
      return false;
    }
  }
}

export const kintsugiAudio = new KintsugiAudioSynth();
