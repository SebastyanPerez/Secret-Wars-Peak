import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { kintsugiAudio } from './audio/KintsugiAudio';
import { BottomSheet } from './components/BottomSheet';
import { CatalogPanel } from './components/CatalogPanel';
import { CreditsModal } from './components/CreditsModal';
import { DomainDossierContent } from './components/DomainDossierContent';
import { FloatingLabelsOverlay } from './components/FloatingLabelsOverlay';
import { GlobeCanvas } from './components/GlobeCanvas';
import { GlobeTooltip } from './components/GlobeTooltip';
import { SecretWarsCalendar } from './components/SecretWarsCalendar';
import { WelcomeGateModal } from './components/WelcomeGateModal';
import { DOMAIN_BY_ID, getDomainBySlug } from './data/domains';
import type { BattleworldEngine } from './engine/BattleworldEngine';
import type { QualityPreference } from './engine/HardwareProfiler';
import {
  activeFactionFilter,
  activeTierBudget,
  allSealsBroken,
  arenaPair,
  audioMuted,
  briefingActIndex,
  buildDeepLinkHash,
  cinemaHudHidden,
  effectiveQualityTier,
  type FactionFilter,
  hasEnteredGate,
  includeSpoilers,
  isArenaOpen,
  isBriefingActive,
  isCatalogOpen,
  isCommandPaletteOpen,
  isCreditsOpen,
  isFlatMap,
  isSceneCloseup,
  openedDomainIds,
  parseDeepLinkHash,
  planetLook,
  qualityPreference,
  selectedDomainId,
  setPlanetLook,
  setQualityPreference,
  setThemeMode,
  themeMode,
  toggleAllSeals,
  toggleAudioMuted,
} from './state/appState';

const FACTION_CHIPS: ReadonlyArray<{ id: FactionFilter; label: string }> = [
  { id: 'all', label: 'Sin arcos' },
  { id: 'doom', label: 'Doom' },
  { id: 'mutantes', label: 'Mutantes' },
  { id: 'hulk', label: 'Hulk' },
  { id: 'spider', label: 'Spider' },
  { id: 'tech', label: 'Tecno' },
  { id: 'mistico', label: 'Místico' },
  { id: 'horda', label: 'Horda' },
];

function detectIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 820;
}

export function App() {
  const enableLiveWebGL = typeof navigator === 'undefined' || !/HappyDOM/i.test(navigator.userAgent);
  const [engineInstance, setEngineInstance] = useState<BattleworldEngine | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(detectIsMobileViewport);
  const [ArenaModalComp, setArenaModalComp] = useState<ComponentType | null>(null);
  const [BriefingDirectorComp, setBriefingDirectorComp] = useState<ComponentType | null>(null);
  const [CommandPaletteComp, setCommandPaletteComp] = useState<ComponentType | null>(null);

  // On-Demand Lazy Chunks (0 KB on initial mobile boot!)
  useEffect(() => {
    if (isArenaOpen.value && !ArenaModalComp) {
      import('./components/lazy/BattleworldArenaModal').then((mod) => {
        setArenaModalComp(() => mod.default);
      });
    }
  }, [isArenaOpen.value, ArenaModalComp]);

  useEffect(() => {
    if (isBriefingActive.value && !BriefingDirectorComp) {
      import('./components/lazy/DoomBriefingDirector').then((mod) => {
        setBriefingDirectorComp(() => mod.default);
      });
    }
  }, [isBriefingActive.value, BriefingDirectorComp]);

  useEffect(() => {
    if (isCommandPaletteOpen.value && !CommandPaletteComp) {
      import('./components/lazy/CommandPalette').then((mod) => {
        setCommandPaletteComp(() => mod.default);
      });
    }
  }, [isCommandPaletteOpen.value, CommandPaletteComp]);

  // Global Desktop Keyboard Shortcuts (Ctrl+K / Cmd+K / ?, WASD/Arrows, +/-, F, M, H, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        isCommandPaletteOpen.value = !isCommandPaletteOpen.value;
        kintsugiAudio.playCommandTick();
        return;
      }

      if (!hasEnteredGate.value || isCommandPaletteOpen.value) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        isCommandPaletteOpen.value = true;
        kintsugiAudio.playCommandTick();
        return;
      }

      if (e.key === 'Escape') {
        if (cinemaHudHidden.value) {
          cinemaHudHidden.value = false;
        } else if (isCreditsOpen.value) {
          isCreditsOpen.value = false;
        } else if (isArenaOpen.value) {
          isArenaOpen.value = false;
        } else if (isBriefingActive.value) {
          isBriefingActive.value = false;
        } else if (selectedDomainId.value > 0) {
          isSceneCloseup.value = false;
          selectedDomainId.value = 0;
        } else if (isCatalogOpen.value) {
          isCatalogOpen.value = false;
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        isFlatMap.value = !isFlatMap.value;
        kintsugiAudio.playCameraWhoosh();
        return;
      }

      if (lower === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const next =
          planetLook.value === 'kintsugi'
            ? 'cine'
            : planetLook.value === 'cine'
              ? 'comic'
              : 'kintsugi';
        setPlanetLook(next);
        kintsugiAudio.playCommandTick();
        return;
      }

      if (lower === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        cinemaHudHidden.value = !cinemaHudHidden.value;
        kintsugiAudio.playCommandTick();
        return;
      }

      if (!engineInstance) return;
      const stepDeg = 9 * (1 - engineInstance.globeCam.view.zoom * 0.72);

      if (e.key === 'ArrowLeft' || lower === 'a') {
        e.preventDefault();
        engineInstance.globeCam.panByDegrees(-stepDeg, 0);
      } else if (e.key === 'ArrowRight' || lower === 'd') {
        e.preventDefault();
        engineInstance.globeCam.panByDegrees(stepDeg, 0);
      } else if (e.key === 'ArrowUp' || lower === 'w') {
        e.preventDefault();
        engineInstance.globeCam.panByDegrees(0, stepDeg);
      } else if (e.key === 'ArrowDown' || lower === 's') {
        e.preventDefault();
        engineInstance.globeCam.panByDegrees(0, -stepDeg);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        engineInstance.globeCam.zoomBy(0.14);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        engineInstance.globeCam.zoomBy(-0.14);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engineInstance]);

  // Sync initial theme attribute on document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeMode.value);
  }, []);

  // Responsive viewport breakpoint listener (< 820px = Mobile Bottom Sheet; >= 820px = Desktop Cockpit)
  useEffect(() => {
    const onResize = () => {
      setIsMobile(detectIsMobileViewport());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Deep-link hash reader on load & hashchange
  useEffect(() => {
    const applyHash = () => {
      if (!window.location.hash) return;
      const parsed = parseDeepLinkHash(window.location.hash);
      if (parsed.look) setPlanetLook(parsed.look);
      if (parsed.flatView) isFlatMap.value = true;
      if (parsed.domainSlug) {
        const dom = getDomainBySlug(parsed.domainSlug);
        if (dom) {
          selectedDomainId.value = dom.id;
          isSceneCloseup.value = parsed.sceneZoom;
        }
      }
      if (parsed.duelPair) {
        arenaPair.value = parsed.duelPair;
        isArenaOpen.value = true;
      }
      if (parsed.briefingAct !== null) {
        briefingActIndex.value = parsed.briefingAct - 1;
        isBriefingActive.value = true;
      }
    };

    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  const currentId = selectedDomainId.value;
  const currentDomain = currentId > 0 ? DOMAIN_BY_ID.get(currentId) ?? null : null;
  const catalogOpen = isCatalogOpen.value;
  const hudHidden = cinemaHudHidden.value;

  // Keep URL hash & document title synchronized with current navigation state
  useEffect(() => {
    if (typeof window === 'undefined' || typeof history === 'undefined') return;
    const nextHash = buildDeepLinkHash({
      domainSlug: currentDomain?.slug ?? null,
      flatView: isFlatMap.value,
      sceneZoom: currentDomain ? isSceneCloseup.value : false,
      look: planetLook.value,
      duelPair: isArenaOpen.value ? arenaPair.value : null,
      briefingAct: isBriefingActive.value ? briefingActIndex.value + 1 : null,
    });

    document.title = currentDomain
      ? `${currentDomain.name} · Battleworld`
      : 'Battleworld · El Planeta Kintsugi de Doom';

    const currentUrlHash = window.location.hash || '';
    if (nextHash !== currentUrlHash) {
      const base = window.location.pathname + window.location.search;
      history.replaceState(null, '', nextHash ? `${base}${nextHash}` : base);
    }
  }, [
    currentDomain,
    isFlatMap.value,
    isSceneCloseup.value,
    planetLook.value,
    isArenaOpen.value,
    arenaPair.value,
    isBriefingActive.value,
    briefingActIndex.value,
  ]);

  // Optical camera framing (`setViewOffset` via `engine.setInsets`) so panels never occlude the focused territory
  useEffect(() => {
    if (!engineInstance) return;
    if (hudHidden) {
      engineInstance.setInsets({ left: 0, right: 0, top: 0, bottom: 0 });
      return;
    }

    if (isMobile) {
      const mobileSheetOpen = catalogOpen || currentId > 0;
      const vh = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
      engineInstance.setInsets({
        left: 0,
        right: 0,
        top: 68,
        bottom: mobileSheetOpen ? Math.round(vh * 0.48) : 84,
      });
    } else {
      engineInstance.setInsets({
        left: catalogOpen ? 364 : 0,
        right: currentId > 0 ? 404 : 0,
        top: 72,
        bottom: 92,
      });
    }
  }, [engineInstance, isMobile, catalogOpen, currentId, hudHidden]);

  const closeDossier = () => {
    isSceneCloseup.value = false;
    selectedDomainId.value = 0;
  };

  const openCount =
    planetLook.value !== 'kintsugi' ? 42 : openedDomainIds.value.size;

  return (
    <div class="relative w-full h-full flex flex-col justify-between pointer-events-none select-none">
      {enableLiveWebGL && <GlobeCanvas onEngineReady={setEngineInstance} />}
      {enableLiveWebGL && <FloatingLabelsOverlay engine={engineInstance} />}
      {!isMobile && <GlobeTooltip />}

      <WelcomeGateModal />
      <CreditsModal />
      {isArenaOpen.value && ArenaModalComp && <ArenaModalComp />}
      {isBriefingActive.value && BriefingDirectorComp && <BriefingDirectorComp />}
      {isCommandPaletteOpen.value && CommandPaletteComp && <CommandPaletteComp />}

      {hudHidden && (
        <button
          type="button"
          data-testid="btn-exit-cinema-hud"
          onClick={() => {
            cinemaHudHidden.value = false;
          }}
          class="bw-btn fixed top-4 right-4 z-30 h-10 px-3.5 rounded-xl text-xs font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-gold)] pointer-events-auto"
        >
          Mostrar HUD (H)
        </button>
      )}

      {/* Top Adaptive Cockpit Bar (single-row title + horizontal pill strip on narrow 360px phones) */}
      {!hudHidden && (
        <header class="safe-top px-3 md:px-5 pt-2 flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-1.5 pointer-events-auto z-20">
          <div class="flex items-center justify-between md:justify-start gap-2.5">
            <div class="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="btn-toggle-catalog"
                aria-expanded={catalogOpen}
                onClick={() => {
                  isCatalogOpen.value = !catalogOpen;
                }}
                class={`bw-btn min-h-[38px] md:min-h-[42px] px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border backdrop-blur-md flex items-center gap-1.5 ${
                  catalogOpen
                    ? 'bw-btn-primary bg-[var(--bw-gold)] text-[#090c0a] border-[var(--bw-gold)]'
                    : 'bg-[var(--bw-bg-elevated)] text-[var(--bw-ink)] border-[var(--bw-border)]'
                }`}
              >
                <span>☰ Islas</span>
                <span class="font-mono text-[11px] opacity-80">
                  {openCount}/42
                </span>
              </button>

              <div>
                <h1 class="font-display text-lg sm:text-xl md:text-3xl font-bold tracking-wide text-[var(--bw-ink)] drop-shadow leading-none">
                  Battleworld
                </h1>
                <p class="hidden sm:block text-[11px] md:text-xs text-[var(--bw-ink-muted)]">
                  Un planeta roto, unido con oro por el Dios Emperador Doom.
                </p>
              </div>
            </div>

            <div
              class="md:hidden px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md shrink-0"
              aria-hidden="true"
            >
              {effectiveQualityTier.value.toUpperCase()}
            </div>
          </div>

          <div class="bw-chip-track flex items-center gap-1.5 max-w-full">
            <button
              type="button"
              data-testid="btn-open-command-palette"
              title="Abrir paleta de comandos (Ctrl+K)"
              onClick={() => {
                isCommandPaletteOpen.value = true;
                kintsugiAudio.playCommandTick();
              }}
              class="bw-btn hidden sm:inline-flex min-h-[36px] md:min-h-[38px] px-3 rounded-xl text-xs font-mono font-medium border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-gold)] items-center gap-1.5 shrink-0"
            >
              <span>⌘K</span>
              <span class="font-sans">Comandos</span>
            </button>

            <button
              type="button"
              data-testid="btn-toggle-audio"
              aria-pressed={!audioMuted.value}
              aria-label={audioMuted.value ? 'Activar audio Kintsugi' : 'Silenciar audio Kintsugi'}
              onClick={() => {
                toggleAudioMuted();
                if (!audioMuted.value) {
                  kintsugiAudio.playCommandTick();
                }
              }}
              class="bw-btn min-h-[36px] md:min-h-[38px] px-2.5 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-ink)] shrink-0"
            >
              {audioMuted.value ? '🔇' : '🔊'}
            </button>

            <button
              type="button"
              data-testid="btn-open-credits"
              onClick={() => {
                isCreditsOpen.value = true;
                kintsugiAudio.playCommandTick();
              }}
              class="bw-btn min-h-[36px] md:min-h-[38px] px-2.5 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-ink-muted)] whitespace-nowrap shrink-0"
            >
              ★ Créditos
            </button>

            <button
              type="button"
              data-testid="btn-toggle-theme"
              aria-label="Cambiar tema visual"
              onClick={() => {
                setThemeMode(themeMode.value === 'dark' ? 'parchment' : 'dark');
              }}
              class="bw-btn min-h-[36px] md:min-h-[38px] px-2.5 md:px-3 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-ink)] whitespace-nowrap shrink-0"
            >
              {themeMode.value === 'dark' ? '☀ Pergamino' : '☾ Imperial'}
            </button>

            <button
              type="button"
              data-testid="btn-toggle-spoilers"
              aria-pressed={includeSpoilers.value}
              onClick={() => {
                includeSpoilers.value = !includeSpoilers.value;
              }}
              class="bw-btn min-h-[36px] md:min-h-[38px] px-2.5 md:px-3 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-ink-muted)] whitespace-nowrap shrink-0"
            >
              Cine: {includeSpoilers.value ? 'Sí' : 'No'}
            </button>

            <label class="inline-flex items-center shrink-0">
              <span class="sr-only">Nivel de calidad gráfica</span>
              <select
                data-testid="select-quality-tier"
                value={qualityPreference.value}
                onChange={(e) => {
                  setQualityPreference((e.currentTarget as HTMLSelectElement).value as QualityPreference);
                }}
                class="min-h-[36px] md:min-h-[38px] px-2.5 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] text-[var(--bw-ink)] backdrop-blur-md cursor-pointer focus:outline-none focus:border-[var(--bw-gold)]"
              >
                <option value="auto">GPU: Auto</option>
                <option value="low">GPU: Low</option>
                <option value="mid">GPU: Mid</option>
                <option value="ultra">GPU: Ultra</option>
              </select>
            </label>

            <div
              class="hidden md:inline-flex px-3 py-1.5 rounded-full text-[11px] font-medium border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md whitespace-nowrap shrink-0"
              data-testid="hardware-badge"
            >
              {activeTierBudget.value.label} · {effectiveQualityTier.value.toUpperCase()} · {planetLook.value}
            </div>
          </div>
        </header>
      )}

      {/* Desktop Cockpit Docked Sidebars (>= 820px) */}
      {!isMobile && !hudHidden && (
        <>
          {catalogOpen && (
            <aside
              aria-label="Catálogo lateral de territorios"
              data-testid="desktop-catalog-sidebar"
              class="fixed left-4 top-20 bottom-28 w-[340px] z-20 p-4 rounded-3xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] backdrop-blur-xl shadow-[var(--bw-shadow)] pointer-events-auto overflow-hidden"
            >
              <CatalogPanel onClose={() => (isCatalogOpen.value = false)} />
            </aside>
          )}

          {currentDomain && (
            <aside
              aria-label={`Dossier de ${currentDomain.name}`}
              data-testid="desktop-dossier-sidebar"
              class="bw-scroll fixed right-4 top-20 bottom-28 w-[384px] z-20 p-4 rounded-3xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] backdrop-blur-xl shadow-[var(--bw-shadow)] pointer-events-auto"
            >
              <DomainDossierContent domainId={currentDomain.id} onClose={closeDossier} />
            </aside>
          )}
        </>
      )}

      {/* Mobile Bottom Sheet (< 820px) */}
      {isMobile && !hudHidden && (
        <BottomSheet
          isOpen={catalogOpen || Boolean(currentDomain)}
          titleLabel={catalogOpen ? 'Catálogo de Islas de Battleworld' : currentDomain?.name ?? 'Dominio'}
          onClose={() => {
            if (catalogOpen) {
              isCatalogOpen.value = false;
            } else {
              closeDossier();
            }
          }}
        >
          {catalogOpen ? (
            <CatalogPanel isMobile onClose={() => (isCatalogOpen.value = false)} />
          ) : currentDomain ? (
            <DomainDossierContent domainId={currentDomain.id} onClose={closeDossier} />
          ) : null}
        </BottomSheet>
      )}

      {/* Bottom Controls & 13-Chapter Secret Wars Calendar */}
      {!hudHidden && (
        <footer class="safe-bottom px-3 md:px-5 pb-2.5 space-y-2 pointer-events-auto z-20">
          <div class="bw-chip-track flex items-center gap-1.5 max-w-full">
            <button
              type="button"
              data-testid="btn-toggle-flat"
              class="bw-btn h-9 md:h-10 px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md whitespace-nowrap shrink-0"
              aria-pressed={isFlatMap.value}
              onClick={() => {
                isFlatMap.value = !isFlatMap.value;
                kintsugiAudio.playCameraWhoosh();
              }}
            >
              {isFlatMap.value ? 'Ver Globo 3D' : 'Ver Mapa Plano'}
            </button>

            <button
              type="button"
              data-testid="btn-toggle-seals"
              class="bw-btn h-9 md:h-10 px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-gold)] whitespace-nowrap shrink-0"
              aria-pressed={allSealsBroken.value}
              onClick={() => {
                toggleAllSeals();
                kintsugiAudio.playSealBreak();
              }}
            >
              {allSealsBroken.value ? 'Volver a sellar' : 'Romper los sellos'}
            </button>

            <button
              type="button"
              data-testid="btn-cycle-look"
              class="bw-btn h-9 md:h-10 px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md whitespace-nowrap shrink-0"
              onClick={() => {
                const next =
                  planetLook.value === 'kintsugi' ? 'cine' : planetLook.value === 'cine' ? 'comic' : 'kintsugi';
                setPlanetLook(next);
              }}
            >
              Estilo: {planetLook.value === 'kintsugi' ? 'Kintsugi' : planetLook.value === 'cine' ? 'Cine' : 'Cómic'}
            </button>

            <button
              type="button"
              data-testid="btn-open-arena"
              aria-pressed={isArenaOpen.value}
              onClick={() => {
                if (currentId > 0) {
                  arenaPair.value = [currentId, currentId === 19 ? 1 : 19];
                }
                isArenaOpen.value = true;
              }}
              class="bw-btn h-9 md:h-10 px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-gold-bright)] whitespace-nowrap shrink-0"
            >
              ⚔ Arena 1v1
            </button>

            <button
              type="button"
              data-testid="btn-start-briefing"
              aria-pressed={isBriefingActive.value}
              onClick={() => {
                if (!isBriefingActive.value) {
                  briefingActIndex.value = 0;
                  isBriefingActive.value = true;
                } else {
                  isBriefingActive.value = false;
                }
              }}
              class="bw-btn h-9 md:h-10 px-3 md:px-3.5 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-emerald)] whitespace-nowrap shrink-0"
            >
              {isBriefingActive.value ? '⏹ Salir Tour' : '🎬 Recorrido (6 Actos)'}
            </button>

            {!isMobile && engineInstance && (
              <div class="inline-flex items-center rounded-xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md overflow-hidden">
                <button
                  type="button"
                  aria-label="Acercar cámara"
                  onClick={() =>
                    engineInstance.globeCam.flyTo(
                      { zoom: Math.min(1.48, engineInstance.globeCam.view.zoom + 0.22) },
                      0.55
                    )
                  }
                  class="bw-btn w-9 h-10 text-sm font-bold"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Alejar cámara"
                  onClick={() =>
                    engineInstance.globeCam.flyTo(
                      { zoom: Math.max(0, engineInstance.globeCam.view.zoom - 0.22) },
                      0.55
                    )
                  }
                  class="bw-btn w-9 h-10 text-sm font-bold border-l border-[var(--bw-border-subtle)]"
                >
                  −
                </button>
              </div>
            )}

            <div
              role="group"
              aria-label="Filtro de arcos 3D por facción"
              class="bw-chip-track flex items-center gap-1 px-2 py-1 rounded-xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md max-w-full"
              data-testid="faction-arcs-bar"
            >
              {FACTION_CHIPS.map((chip) => {
                const active = activeFactionFilter.value === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`faction-chip-${chip.id}`}
                    onClick={() => {
                      activeFactionFilter.value = chip.id;
                    }}
                    class={`bw-btn h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bw-gold)] text-[#090c0a] font-semibold'
                        : 'text-[var(--bw-ink-muted)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <SecretWarsCalendar />
        </footer>
      )}
    </div>
  );
}
