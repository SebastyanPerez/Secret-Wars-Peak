import { CALENDAR_CHAPTERS, DOMAIN_BY_ID, searchDomains } from '../data/domains';
import {
  activeFactionFilter,
  type FactionFilter,
  includeSpoilers,
  isCatalogOpen,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  searchQuery,
  selectedDomainId,
} from '../state/appState';

const CATALOG_FACTIONS: ReadonlyArray<{ id: FactionFilter; label: string }> = [
  { id: 'all', label: 'Todas (42)' },
  { id: 'doom', label: 'Doom' },
  { id: 'mutantes', label: 'Mutantes' },
  { id: 'hulk', label: 'Hulk' },
  { id: 'spider', label: 'Spider' },
  { id: 'tech', label: 'Tecno' },
  { id: 'mistico', label: 'Místico' },
  { id: 'horda', label: 'Horda' },
];

interface CatalogPanelProps {
  isMobile?: boolean;
  onClose: () => void;
}

export function CatalogPanel({ isMobile = false, onClose }: CatalogPanelProps) {
  const allRevealed = planetLook.value !== 'kintsugi';
  const openedSet = allRevealed
    ? new Set<number>(Array.from({ length: 42 }, (_, i) => i + 1))
    : openedDomainIds.value;

  const matched = searchDomains(searchQuery.value, {
    includeSpoilers: includeSpoilers.value,
    openedIds: openedSet,
    faction: activeFactionFilter.value,
  });

  const matchedIds = new Set(matched.map((d) => d.id));

  const selectTerritory = (id: number) => {
    isSceneCloseup.value = false;
    selectedDomainId.value = id;
    if (isMobile) {
      isCatalogOpen.value = false;
    }
  };

  return (
    <div class="flex flex-col h-full" data-testid="catalog-panel">
      <div class="shrink-0 flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-border-subtle)]">
        <div>
          <p class="font-mono text-[10px] uppercase tracking-widest text-[var(--bw-gold)]">
            Atlas Imperial · {openedSet.size}/42 Abiertos
          </p>
          <h2 class="font-display text-lg font-bold text-[var(--bw-ink)]">Catálogo de Islas 2.5D</h2>
        </div>
        <button
          type="button"
          aria-label="Cerrar catálogo de dominios"
          data-testid="btn-close-catalog"
          onClick={onClose}
          class="bw-btn w-9 h-9 rounded-xl grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
        >
          ✕
        </button>
      </div>

      <div class="shrink-0 pt-3 space-y-2.5">
        <label class="block">
          <span class="sr-only">Buscar dominio, barón, personaje o cómic</span>
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellcheck={false}
            data-testid="catalog-search-input"
            value={searchQuery.value}
            placeholder="Buscar dominio, barón, héroe o Tierra…"
            onInput={(e) => {
              searchQuery.value = (e.currentTarget as HTMLInputElement).value;
            }}
            class="w-full h-11 px-3.5 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-bg-card)] text-[var(--bw-ink)] placeholder:text-[var(--bw-ink-muted)] focus:outline-none focus:border-[var(--bw-gold)]"
          />
        </label>

        <div
          class="bw-chip-track flex items-center gap-1.5 pb-1"
          role="group"
          aria-label="Filtrar catálogo por facción"
        >
          {CATALOG_FACTIONS.map((fac) => {
            const active = activeFactionFilter.value === fac.id;
            return (
              <button
                key={fac.id}
                type="button"
                aria-pressed={active}
                data-testid={`catalog-faction-${fac.id}`}
                onClick={() => {
                  activeFactionFilter.value = fac.id;
                }}
                class={`bw-btn h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap border ${
                  active
                    ? 'bg-[var(--bw-gold)] text-[#090c0a] border-[var(--bw-gold)] font-semibold'
                    : 'bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border-[var(--bw-border-subtle)]'
                }`}
              >
                {fac.label}
              </button>
            );
          })}
        </div>
      </div>

      <div class="bw-scroll flex-1 mt-2 pr-1 space-y-4">
        {matched.length === 0 ? (
          <div
            data-testid="catalog-empty-state"
            class="p-5 rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] text-center space-y-1.5"
          >
            <p class="text-sm font-semibold text-[var(--bw-ink)]">Ningún territorio coincide</p>
            <p class="text-xs text-[var(--bw-ink-muted)]">
              Los dominios sellados en porcelana solo se buscan por nombre o número (#1–#42) hasta romper su sello.
            </p>
          </div>
        ) : (
          CALENDAR_CHAPTERS.map((chapter) => {
            const chapterDomains = chapter.domainIds
              .filter((id) => matchedIds.has(id))
              .map((id) => DOMAIN_BY_ID.get(id)!)
              .filter(Boolean);

            if (chapterDomains.length === 0) return null;

            const chapterHeading = includeSpoilers.value ? chapter.title : chapter.safeTitle;

            return (
              <section key={chapter.ym} class="space-y-1.5">
                <header class="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--bw-gold)] px-1">
                  <span>{chapterHeading}</span>
                  <span class="text-[var(--bw-ink-muted)]">{chapter.monthLabel}</span>
                </header>

                <ul class="space-y-1.5" role="list">
                  {chapterDomains.map((dom) => {
                    const isOpen = openedSet.has(dom.id);
                    const isSelected = selectedDomainId.value === dom.id;

                    return (
                      <li key={dom.id}>
                        <button
                          type="button"
                          data-testid={`catalog-item-${dom.id}`}
                          aria-current={isSelected ? 'true' : undefined}
                          onClick={() => selectTerritory(dom.id)}
                          class={`bw-btn w-full flex items-center gap-3 p-2 rounded-2xl text-left border ${
                            isSelected
                              ? 'border-[var(--bw-gold)] bg-[var(--bw-bg-card)] shadow-md'
                              : 'border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)]'
                          }`}
                        >
                          <div class="relative shrink-0 w-12 h-12 rounded-xl bg-black/25 grid place-items-center overflow-hidden border border-[var(--bw-border-subtle)]">
                            <img
                              src={`/pieces/${dom.id}.webp`}
                              alt={`Isla 2.5D de ${dom.name}`}
                              width={44}
                              height={44}
                              loading="lazy"
                              class={`w-11 h-11 object-contain transition-all ${
                                isOpen ? '' : 'grayscale opacity-55 contrast-75'
                              }`}
                            />
                            <span class="absolute bottom-0.5 right-1 font-mono text-[9px] font-bold text-[var(--bw-gold)]">
                              #{dom.id}
                            </span>
                          </div>

                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                              <span class="font-semibold text-sm text-[var(--bw-ink)] truncate">
                                {dom.name}
                              </span>
                              {!isOpen && (
                                <span class="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-black/30 text-[var(--bw-gold)]">
                                  Sellado
                                </span>
                              )}
                            </div>
                            <p class="text-xs text-[var(--bw-ink-muted)] truncate">
                              {isOpen ? `${dom.baron} · ${dom.basedOn}` : `${dom.esName ?? dom.name} · Sello Kintsugi`}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
