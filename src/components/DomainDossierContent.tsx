import { useEffect, useState } from 'preact/hooks';
import { kintsugiAudio } from '../audio/KintsugiAudio';
import {
  CHAPTER_BY_DOMAIN_ID,
  DOMAIN_BY_ID,
  getVisibleDomainPayload,
  POWER_ORIGIN_COUNTER,
} from '../data/domains';
import { DOMAIN_SCENES } from '../data/domainScenes';
import { loadDomainExtendedLore } from '../data/extendedLore';
import type { DomainExtendedLore } from '../data/types';
import {
  arenaPair,
  breakDomainSeal,
  includeSpoilers,
  isArenaOpen,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
} from '../state/appState';
import { OhotmuRadar } from './OhotmuRadar';

const ZONE_LABELS = {
  core: 'Continente Norte',
  shield: 'La Gran Muralla Sur',
  south: 'Tierras Muertas del Sur',
  moon: 'Única Luna Orbital',
} as const;

interface DomainDossierContentProps {
  domainId: number;
  onClose: () => void;
}

export function DomainDossierContent({ domainId, onClose }: DomainDossierContentProps) {
  const rawDomain = DOMAIN_BY_ID.get(domainId);
  const [lore, setLore] = useState<DomainExtendedLore | null>(null);
  const [variantIdx, setVariantIdx] = useState(0);

  const isOpen =
    domainId > 0 && (planetLook.value !== 'kintsugi' || openedDomainIds.value.has(domainId));

  useEffect(() => {
    setVariantIdx(0);
  }, [domainId]);

  useEffect(() => {
    if (!rawDomain || !isOpen) {
      setLore(null);
      return;
    }
    let cancelled = false;
    loadDomainExtendedLore(rawDomain.id).then((data) => {
      if (!cancelled) setLore(data);
    });
    return () => {
      cancelled = true;
    };
  }, [domainId, isOpen]);

  if (!rawDomain) return null;

  const dom = getVisibleDomainPayload(rawDomain, includeSpoilers.value);
  const scene = DOMAIN_SCENES[dom.id];
  const chapter = CHAPTER_BY_DOMAIN_ID.get(dom.id);
  const allVariants = [dom.champion, ...(dom.altChampions ?? [])];
  const activeChamp = allVariants[variantIdx] ?? dom.champion;
  const originColor = POWER_ORIGIN_COUNTER[activeChamp.origin].color;

  return (
    <article class="space-y-4 text-left" data-testid="domain-dossier">
      {/* Header with 2.5D Island Cutout */}
      <header class="flex items-start gap-3 pb-3 border-b border-[var(--bw-border-subtle)]">
        <div class="shrink-0 w-16 h-16 rounded-2xl border border-[var(--bw-border)] bg-black/25 grid place-items-center p-1">
          <img
            src={`/pieces/${dom.id}.webp`}
            alt={`Recorte 2.5D de ${dom.name}`}
            width={56}
            height={56}
            class={`w-14 h-14 object-contain ${isOpen ? '' : 'grayscale opacity-60'}`}
          />
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--bw-gold)]">
              Dominio #{dom.id}
            </span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border border-[var(--bw-border-subtle)]">
              {ZONE_LABELS[dom.zone]}
            </span>
          </div>
          <h2 class="font-display text-xl font-bold text-[var(--bw-ink)] leading-snug">{dom.name}</h2>
          {dom.esName && dom.esName !== dom.name && (
            <p class="text-xs italic text-[var(--bw-ink-muted)]">{dom.esName}</p>
          )}
        </div>

        <button
          type="button"
          aria-label="Cerrar selección de dominio"
          data-testid="close-scene-banner"
          onClick={onClose}
          class="bw-btn shrink-0 w-9 h-9 rounded-xl grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
        >
          ✕
        </button>
      </header>

      {!isOpen ? (
        <div class="space-y-3.5" data-testid="sealed-domain-card">
          <div class="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-bg-card)] p-4 space-y-2.5">
            <p class="text-xs font-mono uppercase tracking-wider text-[var(--bw-gold)]">
              Sello de Porcelana Kintsugi Intacto
            </p>
            <p class="text-xs text-[var(--bw-ink-muted)] leading-relaxed">
              Este territorio aún reposa bajo esmalte blanco sin cocer
              {chapter ? (
                <>
                  {' '}
                  dentro del capítulo{' '}
                  <strong class="text-[var(--bw-ink)]">
                    «{includeSpoilers.value ? chapter.title : chapter.safeTitle}» ({chapter.monthLabel})
                  </strong>
                </>
              ) : null}
              . Rómpelo ahora para fundir el oro, levantar sus monumentos 3D y revelar su conflicto.
            </p>
            <button
              type="button"
              data-testid="btn-break-domain-seal"
              onClick={() => {
                breakDomainSeal(dom.id);
                kintsugiAudio.playSealBreak();
              }}
              class="bw-btn bw-btn-primary w-full min-h-[44px] px-4 rounded-xl text-xs font-semibold bg-[var(--bw-gold)] text-[#090c0a]"
            >
              Romper este sello ahora
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Origin, Earth & Baron */}
          <section class="rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] p-3.5 space-y-2">
            <div class="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span class="block text-[10px] font-mono uppercase text-[var(--bw-ink-muted)]">Origen</span>
                <strong class="text-[var(--bw-ink)]">{dom.basedOn}</strong>
                {dom.earth && <span class="block text-[11px] text-[var(--bw-gold)]">{dom.earth}</span>}
              </div>
              <div>
                <span class="block text-[10px] font-mono uppercase text-[var(--bw-ink-muted)]">Barón / Mando</span>
                <strong class="text-[var(--bw-ink)]">{dom.baron}</strong>
                <span class="block text-[11px] text-[var(--bw-ink-muted)]">{dom.series}</span>
              </div>
            </div>
            <p class="text-xs text-[var(--bw-ink)] leading-relaxed pt-1 border-t border-[var(--bw-border-subtle)]">
              {dom.summary}
            </p>
          </section>

          {/* 3D Live Diorama Scene Card */}
          {scene && (
            <section class="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-bg-card)] p-3.5 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="font-mono text-[10px] uppercase tracking-wider text-[var(--bw-gold)]">
                  Diorama 3D en Vivo ({scene.cast.length} figuras)
                </span>
                <span class="text-[10px] font-mono text-[var(--bw-emerald)] uppercase">{scene.kind}</span>
              </div>
              <p class="text-xs text-[var(--bw-ink)] leading-relaxed" data-testid="scene-caption">
                {scene.text}
              </p>
              <div class="flex flex-wrap gap-1">
                {scene.cast.map((c) => (
                  <span
                    key={c.name}
                    class="px-2 py-0.5 rounded-md text-[10.5px] bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border border-[var(--bw-border-subtle)]"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
              <button
                type="button"
                data-testid="btn-scene-closeup"
                aria-pressed={isSceneCloseup.value}
                onClick={() => {
                  isSceneCloseup.value = !isSceneCloseup.value;
                  kintsugiAudio.playCameraWhoosh();
                }}
                class="bw-btn bw-btn-primary w-full min-h-[42px] px-3.5 rounded-xl text-xs font-semibold bg-[var(--bw-gold)] text-[#090c0a]"
              >
                {isSceneCloseup.value ? 'Alejar de la escena 3D' : 'Acércate a la escena'}
              </button>
            </section>
          )}

          {/* Cinema / Doomsday Note (strictly hidden when includeSpoilers === false) */}
          {dom.cinema && (
            <section
              data-testid="dossier-cinema-section"
              class="rounded-2xl border border-[var(--bw-emerald)]/40 bg-[var(--bw-bg-card)] p-3.5 space-y-1.5"
            >
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-xs font-bold text-[var(--bw-emerald)]">En el cine: {dom.cinema.title}</h3>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-[var(--bw-emerald)]/15 text-[var(--bw-emerald)]">
                  {dom.cinema.certainty}
                </span>
              </div>
              <p class="text-xs text-[var(--bw-ink)] leading-relaxed">{dom.cinema.text}</p>
              {dom.cinema.theory && (
                <p class="text-[11px] text-[var(--bw-ink-muted)] italic">Teoría: {dom.cinema.theory}</p>
              )}
            </section>
          )}

          {/* Champion OHOTMU Hexagonal SVG Radar + Baron Variant Switcher + Arena 1v1 Trigger */}
          <section
            data-testid="dossier-ohotmu-section"
            class="rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] p-3.5 space-y-2.5"
          >
            <div class="flex items-center justify-between gap-2">
              <div>
                <span
                  class="inline-block font-mono text-[10px] uppercase font-semibold"
                  style={{ color: originColor }}
                >
                  Perfil OHOTMU (1–7) · {activeChamp.origin}
                </span>
                <h3 class="text-sm font-bold text-[var(--bw-ink)]" data-testid="dossier-champion-name">
                  {activeChamp.name}
                </h3>
                <p class="text-[11px] text-[var(--bw-ink-muted)]">
                  {activeChamp.title} · {activeChamp.earth}
                </p>
              </div>
              <button
                type="button"
                data-testid="btn-open-arena-from-dossier"
                onClick={() => {
                  const rivalId = dom.id === 19 ? 1 : 19;
                  arenaPair.value = [dom.id, rivalId];
                  isArenaOpen.value = true;
                }}
                class="bw-btn shrink-0 h-9 px-3 rounded-xl text-xs font-semibold border border-[var(--bw-border)] text-[var(--bw-gold)]"
              >
                ⚔ Duelo 1v1
              </button>
            </div>

            {allVariants.length > 1 && (
              <div class="flex flex-wrap gap-1" role="group" aria-label="Variantes del campeón">
                {allVariants.map((variant, idx) => (
                  <button
                    key={variant.id}
                    type="button"
                    data-testid={`dossier-variant-${idx}`}
                    aria-pressed={variantIdx === idx}
                    onClick={() => setVariantIdx(idx)}
                    class={`bw-btn px-2.5 py-1 rounded-lg text-[11px] border ${
                      variantIdx === idx
                        ? 'bg-[var(--bw-gold)] text-[#090c0a] border-[var(--bw-gold)] font-semibold'
                        : 'bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border-[var(--bw-border-subtle)]'
                    }`}
                  >
                    {variant.name}
                  </button>
                ))}
              </div>
            )}

            <OhotmuRadar
              primaryStats={activeChamp.stats}
              primaryLabel={activeChamp.name}
              primaryColor={originColor}
              size={196}
            />

            <p class="text-[11px] text-[var(--bw-ink-muted)] leading-relaxed">
              <strong class="text-[var(--bw-ink)]">Técnica insignia:</strong> {activeChamp.signatureMove}
            </p>
            <p class="text-[11px] text-[var(--bw-ink-muted)] italic">{activeChamp.continuityNote}</p>
          </section>

          {/* Extended 2015 Lore */}
          {lore && (
            <section class="space-y-3" data-testid="dossier-extended-lore">
              {lore.timeline2015.length > 0 && (
                <div class="space-y-1.5">
                  <h3 class="font-mono text-[11px] uppercase tracking-wider text-[var(--bw-gold)]">
                    Qué pasa en Secret Wars (2015)
                  </h3>
                  <ol class="space-y-1.5">
                    {lore.timeline2015.map((item, idx) => (
                      <li
                        key={item.title}
                        class="p-2.5 rounded-xl bg-[var(--bw-bg-chip)] border border-[var(--bw-border-subtle)] text-xs"
                      >
                        <strong class="text-[var(--bw-ink)]">
                          {idx + 1}. {item.title}:
                        </strong>{' '}
                        <span class="text-[var(--bw-ink-muted)]">{item.text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {dom.inhabitants.length > 0 && (
                <div class="space-y-1.5">
                  <h3 class="font-mono text-[11px] uppercase tracking-wider text-[var(--bw-gold)]">
                    Quién vive aquí
                  </h3>
                  <div class="flex flex-wrap gap-1.5">
                    {dom.inhabitants.map((person) => (
                      <span
                        key={person}
                        class="px-2.5 py-1 rounded-lg text-xs bg-[var(--bw-bg-chip)] text-[var(--bw-ink)] border border-[var(--bw-border-subtle)]"
                      >
                        {person}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {lore.recommendedComics.length > 0 && (
                <div class="space-y-1">
                  <h3 class="font-mono text-[11px] uppercase tracking-wider text-[var(--bw-gold)]">
                    Lectura recomendada
                  </h3>
                  <ul class="space-y-1 text-xs text-[var(--bw-ink-muted)]">
                    {lore.recommendedComics.map((c) => (
                      <li key={c.title}>
                        <cite class="font-semibold text-[var(--bw-ink)] not-italic">{c.title}</cite> ({c.issues}) —{' '}
                        {c.creators}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Neighbor Territory Border Navigation (available whether open or sealed!) */}
      {dom.neighbors.length > 0 && (
        <section class="pt-2 border-t border-[var(--bw-border-subtle)] space-y-2">
          <h3 class="font-mono text-[11px] uppercase tracking-wider text-[var(--bw-gold)]">
            Territorios vecinos ({dom.neighbors.length})
          </h3>
          <div class="flex flex-wrap gap-1.5">
            {dom.neighbors.map((nId) => {
              const neighbor = DOMAIN_BY_ID.get(nId);
              if (!neighbor) return null;
              return (
                <button
                  key={nId}
                  type="button"
                  data-testid={`neighbor-chip-${nId}`}
                  onClick={() => {
                    isSceneCloseup.value = false;
                    selectedDomainId.value = nId;
                  }}
                  class="bw-btn min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] text-[var(--bw-ink)] flex items-center gap-1.5"
                >
                  <span
                    class="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: neighbor.ramp[1] }}
                  />
                  <span>#{nId}</span>
                  <span>{neighbor.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
}
