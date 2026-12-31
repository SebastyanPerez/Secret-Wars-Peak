import { useEffect, useState } from 'preact/hooks';
import {
  computeTacticalMatchup,
  DOMAIN_BY_ID,
  DOMAINS,
  POWER_ORIGIN_COUNTER,
} from '../../data/domains';
import type { ChampionProfile } from '../../data/types';
import {
  arenaPair,
  isArenaOpen,
  isSceneCloseup,
  selectedDomainId,
} from '../../state/appState';
import { OhotmuRadar } from '../OhotmuRadar';

function getDomainChampions(domainId: number): ChampionProfile[] {
  const dom = DOMAIN_BY_ID.get(domainId);
  if (!dom) return [];
  return [dom.champion, ...(dom.altChampions ?? [])];
}

export default function BattleworldArenaModal() {
  const [idA, idB] = arenaPair.value;
  const [variantIdxA, setVariantIdxA] = useState(0);
  const [variantIdxB, setVariantIdxB] = useState(0);

  useEffect(() => {
    setVariantIdxA(0);
  }, [idA]);

  useEffect(() => {
    setVariantIdxB(0);
  }, [idB]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        isArenaOpen.value = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const domA = DOMAIN_BY_ID.get(idA) ?? DOMAINS[18]; // Doomstadt fallback
  const domB = DOMAIN_BY_ID.get(idB) ?? DOMAINS[0]; // Greenland fallback

  const listA = getDomainChampions(domA.id);
  const listB = getDomainChampions(domB.id);
  const champA = listA[variantIdxA] ?? listA[0];
  const champB = listB[variantIdxB] ?? listB[0];

  const verdict = computeTacticalMatchup(champA, champB);
  const colorA = '#e2b049';
  const colorB = '#2fd685';

  const pickRandomDuel = () => {
    const first = 1 + Math.floor(Math.random() * 42);
    let second = 1 + Math.floor(Math.random() * 41);
    if (second >= first) second += 1;
    arenaPair.value = [first, second];
  };

  const flyToWinner = () => {
    const targetDomainId = verdict.winner === 'B' ? domB.id : domA.id;
    isArenaOpen.value = false;
    isSceneCloseup.value = true;
    selectedDomainId.value = targetDomainId;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arena-modal-title"
      data-testid="battleworld-arena-modal"
      class="fixed inset-0 z-40 grid place-items-center p-3 md:p-6 bg-black/75 backdrop-blur-md pointer-events-auto"
    >
      <div class="bw-scroll w-full max-w-4xl max-h-[92dvh] rounded-3xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] p-4 md:p-6 shadow-[var(--bw-shadow)] space-y-4">
        {/* Header */}
        <header class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--bw-border-subtle)]">
          <div>
            <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bw-gold)]">
              Killiseum de Arcade · Simulador Táctico OHOTMU (1–7)
            </p>
            <h2 id="arena-modal-title" class="font-display text-xl md:text-2xl font-bold text-[var(--bw-ink)]">
              Arena: Choque de Dominios 1v1
            </h2>
          </div>

          <div class="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="arena-btn-swap"
              onClick={() => {
                arenaPair.value = [domB.id, domA.id];
              }}
              class="bw-btn h-9 px-3 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] text-[var(--bw-ink)]"
            >
              ⇄ Invertir
            </button>

            <button
              type="button"
              data-testid="arena-btn-random"
              onClick={pickRandomDuel}
              class="bw-btn h-9 px-3 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] text-[var(--bw-gold)]"
            >
              🎲 Aleatorio
            </button>

            <button
              type="button"
              aria-label="Cerrar Arena 1v1"
              data-testid="arena-btn-close"
              onClick={() => {
                isArenaOpen.value = false;
              }}
              class="bw-btn w-9 h-9 rounded-xl grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
            >
              ✕
            </button>
          </div>
        </header>

        {/* 3-Column Arena Grid: Contender A | Dual SVG Radar | Contender B */}
        <div class="grid gap-4 lg:grid-cols-[1fr_250px_1fr] items-center">
          {/* Fighter A */}
          <div class="rounded-2xl border border-[var(--bw-gold)]/50 bg-[var(--bw-bg-card)] p-3.5 space-y-2.5">
            <div class="flex items-center gap-2.5">
              <img
                src={`/pieces/${domA.id}.webp`}
                alt={domA.name}
                width={48}
                height={48}
                class="w-12 h-12 object-contain shrink-0 rounded-xl bg-black/25 p-1"
              />
              <div class="min-w-0 flex-1">
                <label class="block text-[10px] font-mono uppercase text-[var(--bw-gold)]">
                  Contendiente A (Oro)
                </label>
                <select
                  aria-label="Seleccionar Dominio A"
                  data-testid="arena-select-a"
                  value={domA.id}
                  onChange={(e) => {
                    const nextA = Number((e.currentTarget as HTMLSelectElement).value);
                    arenaPair.value = [nextA, domB.id];
                  }}
                  class="w-full mt-0.5 h-9 px-2 rounded-lg text-xs font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] text-[var(--bw-ink)]"
                >
                  {DOMAINS.map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.id} · {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {listA.length > 1 && (
              <div class="flex flex-wrap gap-1" role="group" aria-label="Variantes del Dominio A">
                {listA.map((v, idx) => (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`arena-variant-a-${idx}`}
                    aria-pressed={variantIdxA === idx}
                    onClick={() => setVariantIdxA(idx)}
                    class={`bw-btn px-2.5 py-1 rounded-lg text-[11px] border ${
                      variantIdxA === idx
                        ? 'bg-[var(--bw-gold)] text-[#090c0a] border-[var(--bw-gold)] font-semibold'
                        : 'bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border-[var(--bw-border-subtle)]'
                    }`}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}

            <div class="pt-1 border-t border-[var(--bw-border-subtle)] space-y-1">
              <div class="flex items-center justify-between gap-2">
                <h3 class="font-bold text-sm text-[var(--bw-ink)]" data-testid="arena-champ-a-name">
                  {champA.name}
                </h3>
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold"
                  style={{
                    backgroundColor: `${POWER_ORIGIN_COUNTER[champA.origin].color}22`,
                    color: POWER_ORIGIN_COUNTER[champA.origin].color,
                  }}
                >
                  {champA.origin}
                </span>
              </div>
              <p class="text-[11px] text-[var(--bw-ink-muted)]">{champA.title} · {champA.earth}</p>
              <p class="text-xs text-[var(--bw-ink)]">
                <strong class="text-[var(--bw-gold)]">Ataque:</strong> {champA.signatureMove}
              </p>
              <p class="font-mono text-xs text-[var(--bw-gold)]">
                Índice táctico: <strong>{verdict.scoreA}</strong>
                {verdict.originEdgeA > 0 ? ` (+${verdict.originEdgeA} ventaja ${champA.origin})` : ''}
              </p>
            </div>
          </div>

          {/* Center Dual Radar */}
          <div class="flex flex-col items-center justify-center py-1">
            <OhotmuRadar
              primaryStats={champA.stats}
              primaryLabel={champA.name}
              primaryColor={colorA}
              secondaryStats={champB.stats}
              secondaryLabel={champB.name}
              secondaryColor={colorB}
              size={224}
            />
          </div>

          {/* Fighter B */}
          <div class="rounded-2xl border border-[var(--bw-emerald)]/50 bg-[var(--bw-bg-card)] p-3.5 space-y-2.5">
            <div class="flex items-center gap-2.5">
              <img
                src={`/pieces/${domB.id}.webp`}
                alt={domB.name}
                width={48}
                height={48}
                class="w-12 h-12 object-contain shrink-0 rounded-xl bg-black/25 p-1"
              />
              <div class="min-w-0 flex-1">
                <label class="block text-[10px] font-mono uppercase text-[var(--bw-emerald)]">
                  Contendiente B (Esmeralda)
                </label>
                <select
                  aria-label="Seleccionar Dominio B"
                  data-testid="arena-select-b"
                  value={domB.id}
                  onChange={(e) => {
                    const nextB = Number((e.currentTarget as HTMLSelectElement).value);
                    arenaPair.value = [domA.id, nextB];
                  }}
                  class="w-full mt-0.5 h-9 px-2 rounded-lg text-xs font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] text-[var(--bw-ink)]"
                >
                  {DOMAINS.map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.id} · {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {listB.length > 1 && (
              <div class="flex flex-wrap gap-1" role="group" aria-label="Variantes del Dominio B">
                {listB.map((v, idx) => (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`arena-variant-b-${idx}`}
                    aria-pressed={variantIdxB === idx}
                    onClick={() => setVariantIdxB(idx)}
                    class={`bw-btn px-2.5 py-1 rounded-lg text-[11px] border ${
                      variantIdxB === idx
                        ? 'bg-[var(--bw-emerald)] text-[#090c0a] border-[var(--bw-emerald)] font-semibold'
                        : 'bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border-[var(--bw-border-subtle)]'
                    }`}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}

            <div class="pt-1 border-t border-[var(--bw-border-subtle)] space-y-1">
              <div class="flex items-center justify-between gap-2">
                <h3 class="font-bold text-sm text-[var(--bw-ink)]" data-testid="arena-champ-b-name">
                  {champB.name}
                </h3>
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold"
                  style={{
                    backgroundColor: `${POWER_ORIGIN_COUNTER[champB.origin].color}22`,
                    color: POWER_ORIGIN_COUNTER[champB.origin].color,
                  }}
                >
                  {champB.origin}
                </span>
              </div>
              <p class="text-[11px] text-[var(--bw-ink-muted)]">{champB.title} · {champB.earth}</p>
              <p class="text-xs text-[var(--bw-ink)]">
                <strong class="text-[var(--bw-emerald)]">Ataque:</strong> {champB.signatureMove}
              </p>
              <p class="font-mono text-xs text-[var(--bw-emerald)]">
                Índice táctico: <strong>{verdict.scoreB}</strong>
                {verdict.originEdgeB > 0 ? ` (+${verdict.originEdgeB} ventaja ${champB.origin})` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Verdict Banner */}
        <footer
          data-testid="arena-verdict"
          class="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-bg-card)] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        >
          <div class="space-y-1">
            <span class="font-mono text-[10px] uppercase tracking-wider text-[var(--bw-gold)]">
              Veredicto del Killiseum · {verdict.scoreA} vs {verdict.scoreB}
            </span>
            <p class="text-xs md:text-sm font-medium text-[var(--bw-ink)] leading-relaxed">
              {verdict.tacticalSummary}
            </p>
          </div>

          <button
            type="button"
            data-testid="arena-btn-fly-winner"
            onClick={flyToWinner}
            class="bw-btn bw-btn-primary shrink-0 min-h-[42px] px-4 rounded-xl text-xs font-semibold bg-[var(--bw-gold)] text-[#090c0a]"
          >
            Volar a la escena del vencedor
          </button>
        </footer>
      </div>
    </div>
  );
}
