import { useEffect, useState } from 'preact/hooks';
import {
  activeFactionFilter,
  breakDomainSeal,
  briefingActIndex,
  type FactionFilter,
  includeSpoilers,
  isBriefingActive,
  isCatalogOpen,
  isFlatMap,
  isSceneCloseup,
  selectedDomainId,
} from '../../state/appState';

export interface BriefingAct {
  actNumber: number;
  title: string;
  subtitle: string;
  domainId: number;
  closeup: boolean;
  flat: boolean;
  factionArcs: FactionFilter;
  narration: string;
  cinemaAddendum?: string;
}

export const BRIEFING_ACTS: readonly BriefingAct[] = [
  {
    actNumber: 1,
    title: 'Las Incursiones y el Kintsugi de Doom',
    subtitle: 'El Ojo de Agamotto (#18) · La Balsa de Tierra-616',
    domainId: 18,
    closeup: false,
    flat: false,
    factionArcs: 'doom',
    narration:
      'Cuando los últimos universos chocaron entre sí, Victor von Doom y el Sheriff Strange arrebataron el poder de los Beyonders para soldar cuarenta y un fragmentos sobrevivientes con costuras de oro fundido.',
  },
  {
    actNumber: 2,
    title: 'El Trono de Yggdrasil en Doomstadt',
    subtitle: 'Doomstadt (#19) · Capital Imperial',
    domainId: 19,
    closeup: true,
    flat: false,
    factionArcs: 'doom',
    narration:
      'En el corazón del planeta se alza Castillo Doom coronado por el Árbol del Mundo, con Galactus como centinela mudo y los Thors impartiendo la ley del Dios Emperador.',
    cinemaAddendum:
      'Conexión cinematográfica: los reportes de prensa sitúan aquí el salón blanco del trono y los pozos de gladiadores cercanos al Killiseum.',
  },
  {
    actNumber: 3,
    title: 'Feudos Tecnológicos y Guerras Eternas',
    subtitle: 'Technopolis (#5) y La Zona de Guerra (#22)',
    domainId: 5,
    closeup: true,
    flat: false,
    factionArcs: 'tech',
    narration:
      'Cada dominio conserva su propia tragedia: en Technopolis todos respiran dentro de armaduras Stark, mientras en The Warzone la Guerra Civil entre Iron y Blue jamás terminó.',
  },
  {
    actNumber: 4,
    title: 'Estepas Gamma y Monstruos Jurásicos',
    subtitle: 'Greenland (#1) · Frontera Norte',
    domainId: 1,
    closeup: true,
    flat: false,
    factionArcs: 'hulk',
    narration:
      'Al norte rugen los volcanes irradiados de Greenland: Doom envía al gladiador Steve Rogers junto a Devil Dinosaur para abatir al tiránico Red King entre manadas de Hulks.',
  },
  {
    actNumber: 5,
    title: 'El Escudo: Ben Grimm como Muralla Viva',
    subtitle: 'El Escudo (#41) · Muralla Continental del Sur',
    domainId: 41,
    closeup: true,
    flat: false,
    factionArcs: 'horda',
    narration:
      'Todo el hemisferio sur está cercado por una fortaleza titánica comandada por Abigail Brand. Su piedra viva es el propio Ben Grimm (La Mole), conteniendo el horror exterior.',
  },
  {
    actNumber: 6,
    title: 'Las Tierras Muertas y la Única Luna',
    subtitle: 'Knowhere (#42) · Cráneo Celestial en Órbita',
    domainId: 42,
    closeup: true,
    flat: false,
    factionArcs: 'all',
    narration:
      'Más allá del muro hierven las hordas zombis, los drones de Ultron y la Ola de Aniquilación; arriba, en un cielo sin estrellas reales, gira únicamente la cabeza cortada de Knowhere.',
  },
];

const ACT_DURATION_MS = 8500;

export default function DoomBriefingDirector() {
  const [isPlaying, setIsPlaying] = useState(true);
  const idx = Math.max(0, Math.min(BRIEFING_ACTS.length - 1, briefingActIndex.value));
  const act = BRIEFING_ACTS[idx];

  // Drive 3D camera, seal reveal, and faction arcs whenever the active act changes
  useEffect(() => {
    isCatalogOpen.value = false;
    isFlatMap.value = act.flat;
    activeFactionFilter.value = act.factionArcs;
    breakDomainSeal(act.domainId);
    isSceneCloseup.value = act.closeup;
    selectedDomainId.value = act.domainId;
  }, [idx]);

  // Auto-advance timer when playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setTimeout(() => {
      if (idx < BRIEFING_ACTS.length - 1) {
        briefingActIndex.value = idx + 1;
      } else {
        setIsPlaying(false);
      }
    }, ACT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [idx, isPlaying]);

  const exitBriefing = () => {
    isBriefingActive.value = false;
    activeFactionFilter.value = 'all';
  };

  return (
    <section
      aria-label="Recorrido guiado por la creación de Battleworld"
      data-testid="doom-briefing-director"
      class="fixed inset-x-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 bottom-24 md:bottom-28 md:w-[580px] z-30 rounded-3xl border border-[var(--bw-gold)] bg-[var(--bw-bg-panel)] p-4 md:p-5 backdrop-blur-xl shadow-[var(--bw-shadow)] pointer-events-auto space-y-3"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <span class="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bw-gold)]">
            Crónica Guiada · Acto {act.actNumber} de {BRIEFING_ACTS.length}
          </span>
          <h2 class="font-display text-lg md:text-xl font-bold text-[var(--bw-ink)] leading-snug" data-testid="briefing-act-title">
            {act.title}
          </h2>
          <p class="text-xs font-medium text-[var(--bw-emerald)]">{act.subtitle}</p>
        </div>

        <button
          type="button"
          aria-label="Salir del recorrido guiado"
          data-testid="briefing-exit"
          onClick={exitBriefing}
          class="bw-btn shrink-0 w-9 h-9 rounded-xl grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
        >
          ✕
        </button>
      </div>

      <p class="text-xs md:text-sm text-[var(--bw-ink)] leading-relaxed" data-testid="briefing-narration">
        {act.narration}
      </p>

      {includeSpoilers.value && act.cinemaAddendum && (
        <p
          data-testid="briefing-cinema-note"
          class="text-[11px] text-[var(--bw-gold-bright)] bg-[var(--bw-bg-card)] border border-[var(--bw-border-subtle)] rounded-xl px-3 py-2"
        >
          {act.cinemaAddendum}
        </p>
      )}

      {/* 6-Act Stepper Dots + Transport Controls */}
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--bw-border-subtle)]">
        <div class="flex items-center gap-1" role="tablist" aria-label="Actos del recorrido">
          {BRIEFING_ACTS.map((item, stepIdx) => {
            const current = stepIdx === idx;
            return (
              <button
                key={item.actNumber}
                type="button"
                role="tab"
                aria-selected={current}
                data-testid={`briefing-step-${stepIdx}`}
                onClick={() => {
                  setIsPlaying(false);
                  briefingActIndex.value = stepIdx;
                }}
                class={`bw-btn h-8 px-2.5 rounded-lg font-mono text-xs border ${
                  current
                    ? 'bg-[var(--bw-gold)] text-[#090c0a] border-[var(--bw-gold)] font-bold'
                    : 'bg-[var(--bw-bg-chip)] text-[var(--bw-ink-muted)] border-[var(--bw-border-subtle)]'
                }`}
              >
                {item.actNumber}
              </button>
            );
          })}
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="briefing-prev"
            disabled={idx === 0}
            onClick={() => {
              setIsPlaying(false);
              briefingActIndex.value = Math.max(0, idx - 1);
            }}
            class="bw-btn h-9 px-3 rounded-xl text-xs font-semibold border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] disabled:opacity-40"
          >
            ◀ Ant.
          </button>

          <button
            type="button"
            data-testid="briefing-play-pause"
            aria-pressed={isPlaying}
            onClick={() => setIsPlaying((p) => !p)}
            class="bw-btn bw-btn-primary h-9 px-3.5 rounded-xl text-xs font-semibold bg-[var(--bw-gold)] text-[#090c0a]"
          >
            {isPlaying ? '⏸ Pausar' : '▶ Reproducir'}
          </button>

          <button
            type="button"
            data-testid="briefing-next"
            disabled={idx === BRIEFING_ACTS.length - 1}
            onClick={() => {
              setIsPlaying(false);
              briefingActIndex.value = Math.min(BRIEFING_ACTS.length - 1, idx + 1);
            }}
            class="bw-btn h-9 px-3 rounded-xl text-xs font-semibold border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-chip)] disabled:opacity-40"
          >
            Sig. ▶
          </button>
        </div>
      </div>
    </section>
  );
}
