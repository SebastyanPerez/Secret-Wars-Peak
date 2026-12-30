import { useEffect, useRef } from 'preact/hooks';
import { DOMAIN_BY_ID } from '../data/domains';
import { hoveredDomainId, openedDomainIds, planetLook, selectedDomainId } from '../state/appState';

/**
 * Lightweight desktop cursor tooltip (`>= 820px`, fine pointer only).
 * Tracks pointer coordinates imperatively without causing Preact re-renders on mousemove!
 */
export function GlobeTooltip() {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = tipRef.current;
      if (!el) return;
      const x = Math.min(window.innerWidth - 220, e.clientX + 16);
      const y = Math.min(window.innerHeight - 72, e.clientY + 16);
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  const hId = hoveredDomainId.value;
  if (hId <= 0 || hId === selectedDomainId.value) return null;
  const dom = DOMAIN_BY_ID.get(hId);
  if (!dom) return null;

  const isOpen = planetLook.value !== 'kintsugi' || openedDomainIds.value.has(dom.id);

  return (
    <div
      ref={tipRef}
      role="tooltip"
      data-testid="globe-hover-tooltip"
      class="hidden md:flex fixed top-0 left-0 z-30 pointer-events-none items-center gap-2.5 px-3 py-2 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-bg-panel)] backdrop-blur-md shadow-lg"
    >
      <span
        class="w-2.5 h-2.5 rounded-full shrink-0"
        style={{ backgroundColor: isOpen ? dom.ramp[1] : '#b8b0a0' }}
      />
      <div class="leading-tight">
        <p class="text-xs font-bold text-[var(--bw-ink)]">
          <span class="font-mono text-[10px] text-[var(--bw-gold)] mr-1">#{dom.id}</span>
          {dom.name}
        </p>
        <p class="text-[10.5px] text-[var(--bw-ink-muted)]">
          {isOpen ? dom.baron : 'Sello Kintsugi intacto · Clic para inspeccionar'}
        </p>
      </div>
    </div>
  );
}
