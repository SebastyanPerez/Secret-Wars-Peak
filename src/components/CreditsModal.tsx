import { useEffect } from 'preact/hooks';
import { isCreditsOpen } from '../state/appState';

const CREDITED_WORKS: ReadonlyArray<{
  name: string;
  url: string;
  contribution: string;
}> = [
  {
    name: 'battleworld.the-full-stack.com',
    url: 'https://battleworld.the-full-stack.com/',
    contribution:
      'Dirección estética Kintsugi de placas de porcelana selladas con oro, calendario rumbo a Secret Wars, morphing Globo ↔ Plano y escenas 3D en primer plano.',
  },
  {
    name: 'kritgarb/secret-wars',
    url: 'https://github.com/kritgarb/secret-wars',
    contribution:
      'Estrategia de pre-horneado offline con Node.js y sharp, islas recortadas 2.5D en WebP, uso intensivo de InstancedMesh, picking analítico y apariencias Cine / Cómic.',
  },
  {
    name: 'Kencredible/battleworld-globe',
    url: 'https://github.com/Kencredible/battleworld-globe',
    contribution:
      'Detección de fronteras en shader mediante mapa de IDs, luces nocturnas temáticas por bioma y navegación fluida entre territorios vecinos.',
  },
  {
    name: 'regq/marvel-spatial-atlas',
    url: 'https://github.com/regq/marvel-spatial-atlas',
    contribution:
      'Perfilador automático de GPU, paleta rápida Ctrl + K en escritorio, director de recorrido guiado en 6 actos, síntesis WebAudio sin MP3, arcos 3D y arquitectura PWA.',
  },
  {
    name: 'enriquekalven/marvel-atlas',
    url: 'https://github.com/enriquekalven/marvel-atlas',
    contribution:
      'Perfiles oficiales Marvel Handbook (OHOTMU 1–7) en radares SVG puros, variantes multiversales, Arena táctica 1v1 de Barones y deep-links compartibles.',
  },
];

export function CreditsModal() {
  useEffect(() => {
    if (!isCreditsOpen.value) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        isCreditsOpen.value = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreditsOpen.value]);

  if (!isCreditsOpen.value) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="credits-modal-title"
      data-testid="credits-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) isCreditsOpen.value = false;
      }}
      class="fixed inset-0 z-50 grid place-items-center p-4 bg-black/75 backdrop-blur-md pointer-events-auto"
    >
      <div class="bw-scroll w-full max-w-2xl max-h-[88dvh] rounded-3xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] p-5 md:p-6 shadow-[var(--bw-shadow)] space-y-4">
        <header class="flex items-start justify-between gap-3 pb-3 border-b border-[var(--bw-border-subtle)]">
          <div>
            <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bw-gold)]">
              Reconocimientos Open-Source y Homenaje Editorial
            </p>
            <h2 id="credits-modal-title" class="font-display text-xl md:text-2xl font-bold text-[var(--bw-ink)]">
              Créditos e Inspiración Técnica
            </h2>
          </div>

          <button
            type="button"
            aria-label="Cerrar créditos"
            data-testid="credits-modal-close"
            onClick={() => {
              isCreditsOpen.value = false;
            }}
            class="bw-btn w-9 h-9 rounded-xl grid place-content-center text-sm border border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]"
          >
            ✕
          </button>
        </header>

        <p class="text-xs text-[var(--bw-ink-muted)] leading-relaxed">
          Proyecto interactivo sin fines comerciales en homenaje a{' '}
          <strong class="text-[var(--bw-ink)]">Secret Wars (2015)</strong> de{' '}
          <strong class="text-[var(--bw-gold)]">Jonathan Hickman</strong> y{' '}
          <strong class="text-[var(--bw-gold)]">Esad Ribić</strong>. Todos los personajes y territorios pertenecen a{' '}
          <strong>Marvel Characters, Inc.</strong>
        </p>

        <ul class="space-y-2.5" role="list">
          {CREDITED_WORKS.map((work) => (
            <li
              key={work.name}
              class="p-3 rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] space-y-1"
            >
              <a
                href={work.url}
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--bw-gold-bright)] hover:underline"
              >
                <span>{work.name}</span>
                <span aria-hidden="true">↗</span>
              </a>
              <p class="text-xs text-[var(--bw-ink-muted)] leading-relaxed">{work.contribution}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
