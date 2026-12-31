import { useEffect } from 'preact/hooks';
import { enterBattleworld, hasEnteredGate } from '../state/appState';

export function WelcomeGateModal() {
  useEffect(() => {
    if (hasEnteredGate.value) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        // Safe default on Escape: enter without film spoilers
        enterBattleworld(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (hasEnteredGate.value) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-gate-title"
      data-testid="welcome-gate-modal"
      class="fixed inset-0 z-50 grid place-items-center p-4 bg-black/75 backdrop-blur-md pointer-events-auto"
    >
      <div class="w-full max-w-lg rounded-3xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] p-6 md:p-7 shadow-[var(--bw-shadow)] space-y-5">
        <div class="space-y-2">
          <p class="font-mono text-xs uppercase tracking-[0.2em] text-[var(--bw-gold)]">
            Secret Wars (2015) · Atlas Kintsugi 3D
          </p>
          <h2
            id="welcome-gate-title"
            class="font-display text-2xl md:text-3xl font-bold text-[var(--bw-ink)] leading-tight"
          >
            Bienvenido a Battleworld
          </h2>
          <p class="text-sm text-[var(--bw-ink-muted)] leading-relaxed">
            Cuando el Multiverso colapsó en las Incursiones finales, Victor von Doom arrancó cuarenta y un fragmentos
            de realidades extintas, los soldó con vetas de oro Kintsugi, levantó{' '}
            <strong class="text-[var(--bw-ink)]">El Escudo</strong> al sur y colgó el cráneo de{' '}
            <strong class="text-[var(--bw-ink)]">Knowhere</strong> como única luna.
          </p>
        </div>

        <div class="rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-card)] p-3.5 text-xs text-[var(--bw-ink-muted)] leading-relaxed">
          <strong class="text-[var(--bw-gold)]">Control de spoilers cinematográficos:</strong> Puedes explorar todo el
          canon completo de los cómics de Hickman y Ribić (2015) junto con las conexiones de{' '}
          <em>Avengers: Doomsday / Secret Wars</em>, o blindar la interfaz contra cualquier filtración de cine.
        </div>

        <div class="grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            data-testid="enter-with-spoilers"
            onClick={() => enterBattleworld(true)}
            class="bw-btn bw-btn-primary min-h-[48px] px-4 py-2.5 rounded-2xl text-xs md:text-sm font-semibold bg-[var(--bw-gold)] text-[#090c0a] shadow-md"
          >
            Entrar con todo (Cómics + Cine)
          </button>

          <button
            type="button"
            data-testid="enter-safe"
            onClick={() => enterBattleworld(false)}
            class="bw-btn min-h-[48px] px-4 py-2.5 rounded-2xl text-xs md:text-sm font-semibold border border-[var(--bw-border)] bg-[var(--bw-bg-elevated)] text-[var(--bw-ink)]"
          >
            Modo Seguro (Sin spoilers de cine)
          </button>
        </div>
      </div>
    </div>
  );
}
