import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { kintsugiAudio } from '../../audio/KintsugiAudio';
import { normalizeText, searchDomains } from '../../data/domains';
import {
  allSealsBroken,
  audioMuted,
  briefingActIndex,
  cinemaHudHidden,
  includeSpoilers,
  isArenaOpen,
  isBriefingActive,
  isCommandPaletteOpen,
  isCreditsOpen,
  isFlatMap,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
  setPlanetLook,
  setThemeMode,
  themeMode,
  toggleAllSeals,
  toggleAudioMuted,
} from '../../state/appState';

interface PaletteActionItem {
  id: string;
  kind: 'macro' | 'domain';
  title: string;
  subtitle: string;
  shortcut?: string;
  domainId?: number;
  run: () => void;
}

export default function CommandPalette() {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allRevealed = planetLook.value !== 'kintsugi';
  const openedSet = allRevealed
    ? new Set<number>(Array.from({ length: 42 }, (_, i) => i + 1))
    : openedDomainIds.value;

  const items = useMemo<PaletteActionItem[]>(() => {
    const q = normalizeText(query);

    const macros: PaletteActionItem[] = [
      {
        id: 'macro-seals',
        kind: 'macro',
        title: allSealsBroken.value
          ? 'Volver a sellar los dominios Kintsugi'
          : 'Romper los 42 sellos de porcelana Kintsugi',
        subtitle: 'Revela todos los territorios, monumentos 3D y escenas de combate',
        run: () => {
          toggleAllSeals();
          kintsugiAudio.playSealBreak();
        },
      },
      {
        id: 'macro-flat',
        kind: 'macro',
        title: isFlatMap.value ? 'Cambiar a Vista de Globo 3D' : 'Cambiar a Mapa Plano Ovalado',
        subtitle: 'Morphing continuo en GPU entre esfera y planisferio de Ribić',
        shortcut: 'F',
        run: () => {
          isFlatMap.value = !isFlatMap.value;
          kintsugiAudio.playCameraWhoosh();
        },
      },
      {
        id: 'macro-look',
        kind: 'macro',
        title: `Cambiar apariencia visual (actual: ${planetLook.value})`,
        subtitle: 'Alterna entre Kintsugi Imperial, Cine Oscuro y Cel-Shading Cómic',
        shortcut: 'M',
        run: () => {
          const next =
            planetLook.value === 'kintsugi'
              ? 'cine'
              : planetLook.value === 'cine'
                ? 'comic'
                : 'kintsugi';
          setPlanetLook(next);
          kintsugiAudio.playCommandTick();
        },
      },
      {
        id: 'macro-arena',
        kind: 'macro',
        title: 'Abrir Arena: Choque de Dominios 1v1',
        subtitle: 'Simulador táctico con doble radar hexagonal OHOTMU (1–7)',
        run: () => {
          isArenaOpen.value = true;
          kintsugiAudio.playCommandTick();
        },
      },
      {
        id: 'macro-briefing',
        kind: 'macro',
        title: 'Iniciar Recorrido Guiado en 6 Actos',
        subtitle: 'Viaje automático narrado desde las Incursiones hasta Knowhere',
        run: () => {
          briefingActIndex.value = 0;
          isBriefingActive.value = true;
          kintsugiAudio.playCameraWhoosh();
        },
      },
      {
        id: 'macro-theme',
        kind: 'macro',
        title:
          themeMode.value === 'dark'
            ? 'Activar tema Pergamino Claro'
            : 'Activar tema Oscuro Imperial de Doom',
        subtitle: 'Adapta paleta Kintsugi y barra de estado del navegador',
        run: () => {
          setThemeMode(themeMode.value === 'dark' ? 'parchment' : 'dark');
          kintsugiAudio.playCommandTick();
        },
      },
      {
        id: 'macro-cinema-hud',
        kind: 'macro',
        title: cinemaHudHidden.value ? 'Mostrar interfaz HUD' : 'Modo Cine Limpio (ocultar HUD)',
        subtitle: 'Despeja toda la pantalla para contemplar Battleworld a pantalla completa',
        shortcut: 'H',
        run: () => {
          cinemaHudHidden.value = !cinemaHudHidden.value;
          kintsugiAudio.playCommandTick();
        },
      },
      {
        id: 'macro-audio',
        kind: 'macro',
        title: audioMuted.value ? 'Activar sintetizador WebAudio Kintsugi' : 'Silenciar audio Kintsugi',
        subtitle: 'Efectos procedurales 0 KB sin archivos MP3',
        run: () => {
          toggleAudioMuted();
          if (!audioMuted.value) kintsugiAudio.playCommandTick();
        },
      },
      {
        id: 'macro-credits',
        kind: 'macro',
        title: 'Abrir Créditos y Reconocimientos Open-Source',
        subtitle: 'Repositorios inspiradores y homenaje a Hickman & Ribić (2015)',
        run: () => {
          isCreditsOpen.value = true;
          kintsugiAudio.playCommandTick();
        },
      },
    ];

    const filteredMacros = q
      ? macros.filter((m) => normalizeText(`${m.title} ${m.subtitle}`).includes(q))
      : macros;

    const matchedDomains = searchDomains(query, {
      includeSpoilers: includeSpoilers.value,
      openedIds: openedSet,
    });

    const domainItems: PaletteActionItem[] = matchedDomains.map((dom) => {
      const isOpen = openedSet.has(dom.id);
      return {
        id: `dom-${dom.id}`,
        kind: 'domain',
        domainId: dom.id,
        title: `#${dom.id} · ${dom.name}`,
        subtitle: isOpen
          ? `${dom.baron} · ${dom.basedOn}`
          : `${dom.esName ?? dom.name} · Sello Kintsugi intacto`,
        run: () => {
          isSceneCloseup.value = false;
          selectedDomainId.value = dom.id;
          kintsugiAudio.playDomainSelect();
        },
      };
    });

    return [...filteredMacros, ...domainItems];
  }, [
    query,
    allSealsBroken.value,
    isFlatMap.value,
    planetLook.value,
    themeMode.value,
    cinemaHudHidden.value,
    audioMuted.value,
    includeSpoilers.value,
    openedSet,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const closePalette = () => {
    isCommandPaletteOpen.value = false;
  };

  const executeItem = (item: PaletteActionItem | undefined) => {
    if (!item) return;
    closePalette();
    item.run();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta rápida de comandos y territorios"
      data-testid="command-palette-modal"
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePalette();
      }}
      class="fixed inset-0 z-50 flex items-start justify-center pt-[10dvh] px-4 bg-black/70 backdrop-blur-md pointer-events-auto"
    >
      <div class="w-full max-w-xl rounded-3xl border border-[var(--bw-gold)] bg-[var(--bw-bg-panel)] shadow-[var(--bw-shadow)] overflow-hidden flex flex-col max-h-[76dvh]">
        {/* Search Input */}
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--bw-border-subtle)]">
          <span class="font-mono text-sm text-[var(--bw-gold)]" aria-hidden="true">
            ⌘K
          </span>
          <input
            ref={inputRef}
            type="search"
            autoComplete="off"
            spellcheck={false}
            data-testid="command-palette-input"
            value={query}
            placeholder="Escribe una acción, dominio (#1-#42), barón o héroe…"
            onInput={(e) => {
              setQuery((e.currentTarget as HTMLInputElement).value);
            }}
            class="flex-1 bg-transparent text-[var(--bw-ink)] placeholder:text-[var(--bw-ink-muted)] focus:outline-none"
          />
          <button
            type="button"
            data-testid="command-palette-close"
            onClick={closePalette}
            class="bw-btn px-2 py-1 rounded-lg font-mono text-[11px] border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
          >
            Esc
          </button>
        </div>

        {/* Results List */}
        <ul
          role="listbox"
          aria-label="Resultados de comandos"
          data-testid="command-palette-list"
          class="bw-scroll flex-1 p-2 space-y-1"
        >
          {items.length === 0 ? (
            <li class="p-6 text-center text-xs text-[var(--bw-ink-muted)]">
              Sin coincidencias para «{query}».
            </li>
          ) : (
            items.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    data-testid={`cmd-item-${item.id}`}
                    data-active={active ? 'true' : 'false'}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    class={`w-full flex items-center gap-3 px-3 py-2 rounded-2xl text-left transition-colors ${
                      active
                        ? 'bg-[var(--bw-gold)] text-[#090c0a]'
                        : 'text-[var(--bw-ink)] hover:bg-[var(--bw-bg-chip)]'
                    }`}
                  >
                    {item.kind === 'domain' && item.domainId ? (
                      <img
                        src={`/pieces/${item.domainId}.webp`}
                        alt=""
                        width={32}
                        height={32}
                        loading="lazy"
                        class="w-8 h-8 object-contain shrink-0 rounded-lg bg-black/25 p-0.5"
                      />
                    ) : (
                      <span
                        class={`w-8 h-8 rounded-lg grid place-content-center font-mono text-xs shrink-0 ${
                          active
                            ? 'bg-black/20 text-[#090c0a]'
                            : 'bg-[var(--bw-bg-chip)] text-[var(--bw-gold)]'
                        }`}
                      >
                        ⚡
                      </span>
                    )}

                    <div class="min-w-0 flex-1">
                      <p class="text-xs md:text-sm font-semibold truncate">{item.title}</p>
                      <p
                        class={`text-[11px] truncate ${
                          active ? 'text-[#090c0a]/80' : 'text-[var(--bw-ink-muted)]'
                        }`}
                      >
                        {item.subtitle}
                      </p>
                    </div>

                    {item.shortcut && (
                      <kbd
                        class={`shrink-0 px-2 py-0.5 rounded font-mono text-[10px] border ${
                          active
                            ? 'border-black/30 bg-black/15 text-[#090c0a]'
                            : 'border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] text-[var(--bw-gold)]'
                        }`}
                      >
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        {/* Keyboard Shortcuts Footer Cheatsheet */}
        <footer class="px-4 py-2.5 border-t border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--bw-ink-muted)] font-mono">
          <span>↑↓ Navegar · ↵ Ejecutar · Esc Cerrar</span>
          <span>WASD/Flechas Rotar · F Plano · M Estilo · H Cine</span>
        </footer>
      </div>
    </div>
  );
}
