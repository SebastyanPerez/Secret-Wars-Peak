import { CALENDAR_CHAPTERS, CHAPTER_BY_DOMAIN_ID, DOMAIN_BY_ID } from '../data/domains';
import {
  includeSpoilers,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
} from '../state/appState';

const SECRET_WARS_RELEASE = new Date(2027, 11, 17);

function computeDaysUntilSecretWars(now = new Date()): number {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((SECRET_WARS_RELEASE.getTime() - todayMidnight) / 86_400_000));
}

export function SecretWarsCalendar() {
  const daysLeft = computeDaysUntilSecretWars();
  const activeChapterYm = CHAPTER_BY_DOMAIN_ID.get(selectedDomainId.value)?.ym ?? '';
  const allRevealed = planetLook.value !== 'kintsugi';
  const opened = openedDomainIds.value;

  return (
    <nav
      aria-label="Calendario de capítulos rumbo a Secret Wars"
      data-testid="secret-wars-calendar"
      class="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl border border-[var(--bw-border-subtle)] bg-[var(--bw-bg-elevated)] backdrop-blur-md max-w-full"
    >
      <div class="shrink-0 pr-2.5 border-r border-[var(--bw-border-subtle)] leading-tight hidden sm:block">
        <strong class="font-mono text-sm text-[var(--bw-gold)]">{daysLeft}</strong>
        <span class="block text-[10px] text-[var(--bw-ink-muted)]">días · Secret Wars</span>
      </div>

      <ol class="bw-chip-track flex items-center gap-1.5" role="list">
        {CALENDAR_CHAPTERS.map((ch) => {
          const isCurrent = ch.ym === activeChapterYm;
          const label = includeSpoilers.value ? ch.title : ch.safeTitle;

          return (
            <li key={ch.ym} class="shrink-0">
              <button
                type="button"
                data-testid={`calendar-chapter-${ch.ym}`}
                aria-current={isCurrent ? 'true' : undefined}
                title={`${ch.monthLabel}: ${label}`}
                onClick={() => {
                  const curIdx = ch.domainIds.indexOf(selectedDomainId.value);
                  const nextDomainId = ch.domainIds[(curIdx + 1) % ch.domainIds.length];
                  isSceneCloseup.value = false;
                  selectedDomainId.value = nextDomainId;
                }}
                class={`bw-btn h-9 px-2.5 rounded-xl flex items-center gap-1.5 text-xs border whitespace-nowrap ${
                  isCurrent
                    ? 'border-[var(--bw-gold)] bg-[var(--bw-bg-card)] text-[var(--bw-ink)] font-semibold'
                    : 'border-transparent hover:border-[var(--bw-border-subtle)] text-[var(--bw-ink-muted)]'
                }`}
              >
                <span class="font-mono text-[10px] uppercase text-[var(--bw-gold)]">
                  {ch.monthLabel.slice(0, 3)}
                </span>
                <span class="flex items-center gap-0.5" aria-hidden="true">
                  {ch.domainIds.map((id) => {
                    const dom = DOMAIN_BY_ID.get(id);
                    const pipOpen = allRevealed || opened.has(id);
                    return (
                      <i
                        key={id}
                        class={`w-1.5 h-1.5 rounded-full inline-block ${pipOpen ? '' : 'opacity-30'}`}
                        style={{ backgroundColor: pipOpen ? dom?.ramp[1] ?? '#e2b049' : '#9eb0a6' }}
                      />
                    );
                  })}
                </span>
                <span class="hidden lg:inline text-[11px] max-w-[130px] truncate">{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
