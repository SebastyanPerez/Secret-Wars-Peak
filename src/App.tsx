import { GlobeCanvas } from './components/GlobeCanvas';
import {
  activeFactionFilter,
  activeTierBudget,
  allSealsBroken,
  effectiveQualityTier,
  type FactionFilter,
  isFlatMap,
  planetLook,
  setPlanetLook,
  themeMode,
  toggleAllSeals,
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

export function App() {
  const enableLiveWebGL = typeof navigator === 'undefined' || !/HappyDOM/i.test(navigator.userAgent);

  return (
    <div class="relative w-full h-full flex flex-col justify-between pointer-events-none select-none">
      {enableLiveWebGL && <GlobeCanvas />}

      <header class="safe-top px-4 pt-3 flex items-center justify-between pointer-events-auto z-10">
        <div>
          <h1 class="font-display text-2xl md:text-4xl font-bold tracking-wide text-[var(--bw-ink)] drop-shadow">
            Battleworld
          </h1>
          <p class="text-xs md:text-sm text-[var(--bw-ink-muted)]">
            Un planeta roto, unido con oro por el Dios Emperador Doom.
          </p>
        </div>
        <div
          class="px-3 py-1.5 rounded-full text-xs font-medium border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md"
          data-testid="hardware-badge"
        >
          {activeTierBudget.value.label} · {effectiveQualityTier.value.toUpperCase()} · {planetLook.value} ·{' '}
          {themeMode.value}
        </div>
      </header>

      <footer class="safe-bottom px-4 pb-3 flex flex-wrap items-center gap-2 pointer-events-auto z-10">
        <button
          type="button"
          class="bw-btn h-11 px-4 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md"
          aria-pressed={isFlatMap.value}
          onClick={() => {
            isFlatMap.value = !isFlatMap.value;
          }}
        >
          {isFlatMap.value ? 'Ver Globo 3D' : 'Ver Mapa Plano'}
        </button>

        <button
          type="button"
          class="bw-btn h-11 px-4 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] backdrop-blur-md text-[var(--bw-gold)]"
          aria-pressed={allSealsBroken.value}
          onClick={() => toggleAllSeals()}
        >
          {allSealsBroken.value ? 'Volver a sellar' : 'Romper los sellos'}
        </button>

        <button
          type="button"
          class="bw-btn h-11 px-4 rounded-xl text-xs md:text-sm font-semibold border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md"
          onClick={() => {
            const next =
              planetLook.value === 'kintsugi' ? 'cine' : planetLook.value === 'cine' ? 'comic' : 'kintsugi';
            setPlanetLook(next);
          }}
        >
          Estilo: {planetLook.value === 'kintsugi' ? 'Kintsugi' : planetLook.value === 'cine' ? 'Cine' : 'Cómic'}
        </button>

        <div
          role="group"
          aria-label="Filtro de arcos 3D por facción"
          class="flex items-center gap-1 px-2 py-1 rounded-xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md overflow-x-auto max-w-full"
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
                class={`bw-btn h-9 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap ${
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
      </footer>
    </div>
  );
}
