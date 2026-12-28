import { activeTierBudget, effectiveQualityTier, planetLook, themeMode } from './state/appState';

export function App() {
  return (
    <div class="relative w-full h-full flex flex-col justify-between pointer-events-none select-none">
      <header class="safe-top px-4 pt-3 flex items-center justify-between pointer-events-auto">
        <div>
          <h1 class="font-display text-2xl md:text-4xl font-bold tracking-wide text-[var(--bw-ink)]">
            Battleworld
          </h1>
          <p class="text-xs md:text-sm text-[var(--bw-ink-muted)]">
            Un planeta roto, unido con oro por el Dios Emperador Doom.
          </p>
        </div>
        <div
          class="px-3 py-1.5 rounded-full text-xs font-medium border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)]"
          data-testid="hardware-badge"
        >
          {activeTierBudget.value.label} · {effectiveQualityTier.value.toUpperCase()} · {planetLook.value} ·{' '}
          {themeMode.value}
        </div>
      </header>
    </div>
  );
}
