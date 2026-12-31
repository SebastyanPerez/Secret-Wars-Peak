import { signal, computed } from '@preact/signals';
import {
  classifyHardwareTier,
  getTierBudget,
  probeBrowserHardware,
  type QualityPreference,
  type QualityTier,
} from '../engine/HardwareProfiler';

export type PlanetLook = 'kintsugi' | 'cine' | 'comic';
export type ThemeMode = 'dark' | 'parchment';
export type FactionFilter = 'all' | 'doom' | 'mutantes' | 'hulk' | 'spider' | 'tech' | 'mistico' | 'horda';

const STORAGE_KEYS = {
  theme: 'bw:theme',
  spoilers: 'bw:spoilers',
  entered: 'bw:entered',
  brokenSeals: 'bw:brokenSeals',
  allUnsealed: 'bw:allUnsealed',
  quality: 'bw:quality',
  muted: 'bw:muted',
  look: 'bw:look',
} as const;

/** Domains initially open in Discovery Mode ("Lo que asoma en Doomsday": Doomstadt, Greenland, Technopolis, Higher Avalon) */
export const INITIAL_OPEN_DOMAIN_IDS: readonly number[] = [1, 5, 15, 19];

function safeReadStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Private browsing or blocked storage
  }
  return null;
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore quota/security errors
  }
}

export interface DeepLinkState {
  domainSlug: string | null;
  flatView: boolean;
  sceneZoom: boolean;
  look: PlanetLook | null;
  duelPair: [number, number] | null;
  briefingAct: number | null;
}

/**
 * Parses hash deep-links such as `#dominio=greenland&plano=1&escena=1&estilo=cine&duelo=19-1`
 * as well as shorthand `#/greenland`.
 */
export function parseDeepLinkHash(hash: string): DeepLinkState {
  const raw = (hash || '').replace(/^#/, '').trim();
  const empty: DeepLinkState = {
    domainSlug: null,
    flatView: false,
    sceneZoom: false,
    look: null,
    duelPair: null,
    briefingAct: null,
  };
  if (!raw) return empty;

  if (raw.startsWith('/')) {
    const slug = raw.slice(1).trim().toLowerCase();
    return { ...empty, domainSlug: slug || null };
  }

  const params = new URLSearchParams(raw);
  const slug = params.get('dominio')?.trim().toLowerCase() || null;
  const flatView = params.get('plano') === '1';
  const sceneZoom = params.get('escena') === '1';
  const lookParam = params.get('estilo');
  const look: PlanetLook | null =
    lookParam === 'kintsugi' || lookParam === 'cine' || lookParam === 'comic' ? lookParam : null;

  let duelPair: [number, number] | null = null;
  const duelo = params.get('duelo');
  if (duelo) {
    const [aStr, bStr] = duelo.split('-');
    const a = Number(aStr);
    const b = Number(bStr);
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 42 && b >= 1 && b <= 42) {
      duelPair = [a, b];
    }
  }

  const actoRaw = params.get('acto');
  const actoNum = actoRaw !== null ? Number(actoRaw) : NaN;
  const briefingAct = Number.isInteger(actoNum) && actoNum >= 1 && actoNum <= 6 ? actoNum : null;

  return {
    domainSlug: slug,
    flatView,
    sceneZoom,
    look,
    duelPair,
    briefingAct,
  };
}

export function buildDeepLinkHash(input: {
  domainSlug?: string | null;
  flatView?: boolean;
  sceneZoom?: boolean;
  look?: PlanetLook;
  duelPair?: [number, number] | null;
  briefingAct?: number | null;
}): string {
  const params = new URLSearchParams();
  if (input.domainSlug) params.set('dominio', input.domainSlug);
  if (input.flatView) params.set('plano', '1');
  if (input.sceneZoom) params.set('escena', '1');
  if (input.look && input.look !== 'kintsugi') params.set('estilo', input.look);
  if (input.duelPair) params.set('duelo', `${input.duelPair[0]}-${input.duelPair[1]}`);
  if (input.briefingAct) params.set('acto', String(input.briefingAct));
  const str = params.toString();
  return str ? `#${str}` : '';
}

function loadBrokenSeals(): Set<number> {
  const raw = safeReadStorage(STORAGE_KEYS.brokenSeals);
  if (!raw) return new Set<number>();
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 42)
      );
    }
  } catch {
    // fallback empty
  }
  return new Set<number>();
}

// Detected hardware tier (computed once at startup)
export const detectedHardwareTier = signal<QualityTier>(classifyHardwareTier(probeBrowserHardware()));

export const qualityPreference = signal<QualityPreference>(
  (() => {
    const saved = safeReadStorage(STORAGE_KEYS.quality);
    return saved === 'low' || saved === 'mid' || saved === 'ultra' || saved === 'auto' ? saved : 'auto';
  })()
);

export const effectiveQualityTier = computed<QualityTier>(() => {
  const pref = qualityPreference.value;
  return pref === 'auto' ? detectedHardwareTier.value : pref;
});

export const activeTierBudget = computed(() => getTierBudget(effectiveQualityTier.value));

export const themeMode = signal<ThemeMode>(
  safeReadStorage(STORAGE_KEYS.theme) === 'parchment' ? 'parchment' : 'dark'
);

export const hasEnteredGate = signal<boolean>(safeReadStorage(STORAGE_KEYS.entered) === '1');
export const includeSpoilers = signal<boolean>(safeReadStorage(STORAGE_KEYS.spoilers) !== '0');
export const audioMuted = signal<boolean>(safeReadStorage(STORAGE_KEYS.muted) === '1');

export const planetLook = signal<PlanetLook>(
  (() => {
    const saved = safeReadStorage(STORAGE_KEYS.look);
    return saved === 'cine' || saved === 'comic' ? saved : 'kintsugi';
  })()
);

export const isFlatMap = signal<boolean>(false);
export const isSceneCloseup = signal<boolean>(false);
export const isOrbitDragMode = signal<boolean>(false);
export const isAutoSpin = signal<boolean>(true);
export const cinemaHudHidden = signal<boolean>(false);

export const selectedDomainId = signal<number>(0);
export const hoveredDomainId = signal<number>(0);
export const searchQuery = signal<string>('');
export const activeFactionFilter = signal<FactionFilter>('all');

export const isCatalogOpen = signal<boolean>(false);
export const isArenaOpen = signal<boolean>(false);
export const arenaPair = signal<[number, number]>([19, 1]);
export const isBriefingActive = signal<boolean>(false);
export const briefingActIndex = signal<number>(0);
export const isCommandPaletteOpen = signal<boolean>(false);
export const isCreditsOpen = signal<boolean>(false);

export const allSealsBroken = signal<boolean>(safeReadStorage(STORAGE_KEYS.allUnsealed) === '1');
export const userBrokenSeals = signal<Set<number>>(loadBrokenSeals());

export const openedDomainIds = computed<Set<number>>(() => {
  if (allSealsBroken.value) {
    const all = new Set<number>();
    for (let i = 1; i <= 42; i++) all.add(i);
    return all;
  }
  const open = new Set<number>(INITIAL_OPEN_DOMAIN_IDS);
  for (const id of userBrokenSeals.value) {
    open.add(id);
  }
  return open;
});

export function setThemeMode(mode: ThemeMode): void {
  themeMode.value = mode;
  safeWriteStorage(STORAGE_KEYS.theme, mode);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode);
    const metaColor = mode === 'parchment' ? '#efe6d5' : '#060c0a';
    for (const el of document.querySelectorAll('meta[name="theme-color"]')) {
      el.setAttribute('content', metaColor);
    }
  }
}

export function enterBattleworld(withSpoilers: boolean): void {
  includeSpoilers.value = withSpoilers;
  hasEnteredGate.value = true;
  safeWriteStorage(STORAGE_KEYS.spoilers, withSpoilers ? '1' : '0');
  safeWriteStorage(STORAGE_KEYS.entered, '1');
}

export function breakDomainSeal(domainId: number): void {
  if (domainId < 1 || domainId > 42) return;
  const next = new Set(userBrokenSeals.value);
  next.add(domainId);
  userBrokenSeals.value = next;
  safeWriteStorage(STORAGE_KEYS.brokenSeals, JSON.stringify([...next]));
}

export function toggleAllSeals(forceState?: boolean): void {
  const next = forceState ?? !allSealsBroken.value;
  allSealsBroken.value = next;
  safeWriteStorage(STORAGE_KEYS.allUnsealed, next ? '1' : '0');
  if (!next) {
    userBrokenSeals.value = new Set<number>();
    safeWriteStorage(STORAGE_KEYS.brokenSeals, '[]');
  }
}

export function setQualityPreference(pref: QualityPreference): void {
  qualityPreference.value = pref;
  safeWriteStorage(STORAGE_KEYS.quality, pref);
}

export function setPlanetLook(look: PlanetLook): void {
  planetLook.value = look;
  safeWriteStorage(STORAGE_KEYS.look, look);
}

export function toggleAudioMuted(): void {
  const next = !audioMuted.value;
  audioMuted.value = next;
  safeWriteStorage(STORAGE_KEYS.muted, next ? '1' : '0');
}
