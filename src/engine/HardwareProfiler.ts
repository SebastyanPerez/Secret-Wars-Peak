export type QualityTier = 'low' | 'mid' | 'ultra';
export type QualityPreference = 'auto' | QualityTier;

export interface HardwareEnvironment {
  deviceMemoryGB?: number;
  hardwareConcurrency?: number;
  gpuRenderer?: string;
  coarsePointer?: boolean;
  screenShortSidePx?: number;
  devicePixelRatio?: number;
  saveData?: boolean;
}

export interface TierBudget {
  tier: QualityTier;
  label: string;
  maxPixelRatio: number;
  enableShadows: boolean;
  shadowMapSize: number;
  enableOceanMirror: boolean;
  enableMicroDetail: boolean;
  monumentDensity: number;
  antialias: boolean;
  targetMaxHeapMB: number;
}

const TIER_BUDGETS: Record<QualityTier, TierBudget> = {
  low: {
    tier: 'low',
    label: 'Ahorro Móvil (Ultra Fluido)',
    maxPixelRatio: 1.25,
    enableShadows: false,
    shadowMapSize: 0,
    enableOceanMirror: false,
    enableMicroDetail: false,
    monumentDensity: 0.65,
    antialias: false,
    targetMaxHeapMB: 38,
  },
  mid: {
    tier: 'mid',
    label: 'Equilibrado HD',
    maxPixelRatio: 1.5,
    enableShadows: true,
    shadowMapSize: 1024,
    enableOceanMirror: false,
    enableMicroDetail: true,
    monumentDensity: 0.85,
    antialias: false,
    targetMaxHeapMB: 55,
  },
  ultra: {
    tier: 'ultra',
    label: 'Ultra Escritorio',
    maxPixelRatio: 2.0,
    enableShadows: true,
    shadowMapSize: 2048,
    enableOceanMirror: true,
    enableMicroDetail: true,
    monumentDensity: 1.0,
    antialias: true,
    targetMaxHeapMB: 95,
  },
};

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const LOW_END_MOBILE_GPU_RE =
  /mali-g31|mali-g51|mali-g52|mali-g57|mali-t|mali-4|adreno\s*\(tm\)\s*(3|4|5|610|612|618|619|702)|powervr|ge8320|ge8300|IMG\s/i;
const DESKTOP_HIGH_GPU_RE =
  /rtx|gtx|radeon\s+rx|apple\s+m[1-9]|apple\s+gpu.*pro|arc\s+a[357]|iris\s+xe/i;

/**
 * Probes the browser environment safely without allocating persistent WebGL contexts.
 */
export function probeBrowserHardware(existingGl?: WebGLRenderingContext | WebGL2RenderingContext | null): HardwareEnvironment {
  if (typeof window === 'undefined') {
    return {
      deviceMemoryGB: 8,
      hardwareConcurrency: 8,
      gpuRenderer: '',
      coarsePointer: false,
      screenShortSidePx: 1080,
      devicePixelRatio: 1,
      saveData: false,
    };
  }

  const nav = window.navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  let gpuRenderer = '';
  try {
    const gl = existingGl ?? document.createElement('canvas').getContext('webgl2');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      gpuRenderer = String(
        (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || ''
      );
      if (!existingGl) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
  } catch {
    gpuRenderer = '';
  }

  const w = window.screen?.width || window.innerWidth || 1024;
  const h = window.screen?.height || window.innerHeight || 768;

  return {
    deviceMemoryGB: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    gpuRenderer,
    coarsePointer: typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)').matches : false,
    screenShortSidePx: Math.min(w, h),
    devicePixelRatio: window.devicePixelRatio || 1,
    saveData: Boolean(nav.connection?.saveData),
  };
}

/**
 * Pure deterministic classifier for hardware tiers so low-end phones NEVER allocate heavy RTs.
 */
export function classifyHardwareTier(env: HardwareEnvironment): QualityTier {
  const gpu = env.gpuRenderer || '';

  // 1. Software rasterizers or Data-Saver mode always drop straight to 'low'
  if (env.saveData || SOFTWARE_GPU_RE.test(gpu)) {
    return 'low';
  }

  // 2. Explicit low-end mobile GPUs or <= 4 GB RAM devices (or <= 4 CPU cores on touch devices)
  if (LOW_END_MOBILE_GPU_RE.test(gpu)) {
    return 'low';
  }

  if (env.deviceMemoryGB !== undefined && env.deviceMemoryGB <= 4) {
    return 'low';
  }

  if (env.coarsePointer) {
    const cores = env.hardwareConcurrency ?? 4;
    const mem = env.deviceMemoryGB;
    const smallPhone = (env.screenShortSidePx ?? 390) <= 430;
    // On iOS Safari deviceMemory is undefined; keep phones on 'low' or 'mid' safely
    if (cores <= 4 || (mem === undefined && smallPhone && cores <= 6)) {
      return 'low';
    }
    return 'mid';
  }

  // 3. Desktop / Fine pointer
  const cores = env.hardwareConcurrency ?? 8;
  const mem = env.deviceMemoryGB ?? 8;
  if (DESKTOP_HIGH_GPU_RE.test(gpu) || (mem >= 8 && cores >= 8)) {
    return 'ultra';
  }

  return 'mid';
}

export function getTierBudget(tier: QualityTier): TierBudget {
  return TIER_BUDGETS[tier];
}

export function resolveEffectivePixelRatio(tier: QualityTier, nativeDpr = 1): number {
  const cap = TIER_BUDGETS[tier].maxPixelRatio;
  return Math.max(1, Math.min(nativeDpr || 1, cap));
}

/**
 * Rolling frame-time monitor: downgrades tier automatically if average frame exceeds threshold,
 * preventing thermal throttling and freezes on budget phones.
 */
export class AdaptiveFrameMonitor {
  private emaFrameMs = 16.6;
  private sampleCount = 0;
  private currentTier: QualityTier;

  constructor(initialTier: QualityTier) {
    this.currentTier = initialTier;
  }

  getTier(): QualityTier {
    return this.currentTier;
  }

  setTier(tier: QualityTier): void {
    this.currentTier = tier;
    this.emaFrameMs = 16.6;
    this.sampleCount = 0;
  }

  /**
   * Feeds a frame delta in milliseconds. Returns the new downgraded tier if sustained lag is detected, else null.
   */
  recordFrame(frameMs: number): QualityTier | null {
    if (frameMs <= 0 || frameMs > 350) {
      // Ignore tab-switch spikes
      return null;
    }
    this.sampleCount += 1;
    this.emaFrameMs = this.emaFrameMs * 0.92 + frameMs * 0.08;

    if (this.sampleCount >= 45 && this.emaFrameMs > 29 && this.currentTier !== 'low') {
      this.currentTier = this.currentTier === 'ultra' ? 'mid' : 'low';
      this.emaFrameMs = 16.6;
      this.sampleCount = 0;
      return this.currentTier;
    }
    return null;
  }
}
