import { useState } from 'preact/hooks';
import { FloatingLabelsOverlay } from './components/FloatingLabelsOverlay';
import { GlobeCanvas } from './components/GlobeCanvas';
import { DOMAIN_BY_ID } from './data/domains';
import { DOMAIN_SCENES } from './data/domainScenes';
import type { BattleworldEngine } from './engine/BattleworldEngine';
import {
  activeFactionFilter,
  activeTierBudget,
  allSealsBroken,
  breakDomainSeal,
  effectiveQualityTier,
  type FactionFilter,
  isFlatMap,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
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
  const [engineInstance, setEngineInstance] = useState<BattleworldEngine | null>(null);

  const currentId = selectedDomainId.value;
  const currentDomain = currentId > 0 ? DOMAIN_BY_ID.get(currentId) ?? null : null;
  const currentScene = currentId > 0 ? DOMAIN_SCENES[currentId] ?? null : null;
  const isCurrentOpen =
    currentId > 0 && (planetLook.value !== 'kintsugi' || openedDomainIds.value.has(currentId));

  return (
    <div class="relative w-full h-full flex flex-col justify-between pointer-events-none select-none">
      {enableLiveWebGL && <GlobeCanvas onEngineReady={setEngineInstance} />}
      {enableLiveWebGL && <FloatingLabelsOverlay engine={engineInstance} />}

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

      {currentDomain && (
        <aside
          aria-label={`Escena activa en ${currentDomain.name}`}
          data-testid="active-scene-banner"
          class="mx-4 my-auto self-end max-w-sm p-3.5 rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] backdrop-blur-md shadow-xl pointer-events-auto z-10"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <span class="font-mono text-[11px] uppercase tracking-wider text-[var(--bw-gold)]">
                Dominio #{currentDomain.id} · {currentDomain.baron}
              </span>
              <h2 class="font-display text-lg font-bold text-[var(--bw-ink)] leading-tight">
                {currentDomain.name}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Cerrar selección de dominio"
              data-testid="close-scene-banner"
              onClick={() => {
                isSceneCloseup.value = false;
                selectedDomainId.value = 0;
              }}
              class="bw-btn w-8 h-8 rounded-lg grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
            >
              ✕
            </button>
          </div>

          {isCurrentOpen && currentScene ? (
            <div class="mt-2 space-y-2.5">
              <p class="text-xs text-[var(--bw-ink-muted)] leading-relaxed" data-testid="scene-caption">
                {currentScene.text}
              </p>
              <button
                type="button"
                data-testid="btn-scene-closeup"
                aria-pressed={isSceneCloseup.value}
                onClick={() => {
                  isSceneCloseup.value = !isSceneCloseup.value;
                }}
                class="bw-btn w-full h-10 px-3.5 rounded-xl text-xs font-semibold bg-[var(--bw-gold)] text-[#090c0a]"
              >
                {isSceneCloseup.value ? 'Alejar de la escena 3D' : 'Acércate a la escena'}
              </button>
            </div>
          ) : (
            <div class="mt-2 space-y-2.5">
              <p class="text-xs text-[var(--bw-ink-muted)]">
                Este territorio permanece en porcelana Kintsugi sin cocer.
              </p>
              <button
                type="button"
                data-testid="btn-break-domain-seal"
                onClick={() => breakDomainSeal(currentDomain.id)}
                class="bw-btn w-full h-10 px-3.5 rounded-xl text-xs font-semibold border border-[var(--bw-gold)] text-[var(--bw-gold-bright)]"
              >
                Romper este sello ahora
              </button>
            </div>
          )}
        </aside>
      )}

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
