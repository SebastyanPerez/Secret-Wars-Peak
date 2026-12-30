import { useEffect, useRef } from 'preact/hooks';
import { DOMAINS } from '../data/domains';
import { MAX_ACTIVE_ACTORS } from '../engine/ActorScenePool';
import type { BattleworldEngine } from '../engine/BattleworldEngine';
import {
  computeFloatingLabelsLayout,
  estimateLabelWidthPx,
  type LabelCandidate,
} from '../engine/LabelLayout';
import {
  cinemaHudHidden,
  hoveredDomainId,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
} from '../state/appState';

interface FloatingLabelsOverlayProps {
  engine: BattleworldEngine | null;
}

const ACTOR_SLOTS = Array.from({ length: MAX_ACTIVE_ACTORS }, (_, i) => i);

/**
 * High-performance 2D floating nameplates for the 42 Battleworld territories and active 3D combat cast.
 * Updates DOM transforms imperatively inside the WebGL frame callback (0 Preact VDOM re-renders!).
 */
export function FloatingLabelsOverlay({ engine }: FloatingLabelsOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const domainNodeRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const actorNodeRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    if (!engine) return;

    const syncLabels = () => {
      const container = containerRef.current;
      if (!container) return;

      if (cinemaHudHidden.value || !engine.isReady || engine.domainState.scatter > 0.08) {
        container.style.opacity = '0';
        return;
      }
      container.style.opacity = '1';

      const w = engine.host.clientWidth || window.innerWidth;
      const h = engine.host.clientHeight || window.innerHeight;
      const zoom = engine.globeCam.view.zoom;
      const isMobile = w < 820;
      const selectedId = selectedDomainId.value;
      const hoveredId = hoveredDomainId.value;
      const opened = openedDomainIds.value;
      const allRevealed = planetLook.value !== 'kintsugi';

      const candidates: LabelCandidate[] = [];

      // 1. Active 3D Combat Character Nameplates (highest priority when zoomed in)
      const activeDiag = engine.actorPool?.getDiagnostics();
      const activeActorDomain = activeDiag?.activeDomainId ?? 0;
      if (activeActorDomain > 0 && (zoom > 0.36 || isSceneCloseup.value)) {
        const minSizePx = isSceneCloseup.value ? 14 : isMobile ? 30 : 48;
        const tags = engine.getProjectedActorTags();
        tags.forEach((tag, idx) => {
          if (!tag.visible || tag.apparentSizePx < minSizePx) return;
          candidates.push({
            key: `actor-${idx}`,
            kind: 'actor',
            domainId: activeActorDomain,
            text: tag.name,
            x: tag.x,
            y: tag.y,
            width: estimateLabelWidthPx(tag.name, 'actor'),
            height: 20,
            priority: 100 - idx,
          });
        });
      }

      // 2. 42 Territory Nameplates
      for (const dom of DOMAINS) {
        const isOpen = allRevealed || opened.has(dom.id);
        const isSelected = dom.id === selectedId;
        const isHovered = dom.id === hoveredId;
        const minRadiusFactor = dom.outerRadius * (1 + zoom * 5);

        if (!isSelected && !isHovered && !isOpen && minRadiusFactor <= (isMobile ? 0.5 : 0.27)) {
          continue;
        }

        const proj = engine.projectDomainToScreen(dom.id);
        if (!proj.visible) continue;

        const labelText = dom.name;
        const priority =
          (isSelected ? 50 : 0) +
          (isHovered ? 40 : 0) +
          (isOpen ? 10 : 0) +
          dom.outerRadius * 5;

        candidates.push({
          key: `dom-${dom.id}`,
          kind: 'domain',
          domainId: dom.id,
          text: labelText,
          x: proj.x,
          y: proj.y + 10 + zoom * 56,
          width: estimateLabelWidthPx(labelText, 'domain'),
          height: 22,
          priority,
          sealed: !isOpen,
          highlighted: isSelected || isHovered,
        });
      }

      const placed = computeFloatingLabelsLayout(candidates, w, h, 4);

      const placedDomains = new Map<number, (typeof placed)[number]>();
      const placedActors: (typeof placed)[number][] = [];

      for (const item of placed) {
        if (item.kind === 'domain') {
          placedDomains.set(item.domainId, item);
        } else {
          placedActors.push(item);
        }
      }

      // Apply transforms to pre-mounted Domain buttons
      for (const dom of DOMAINS) {
        const btn = domainNodeRefs.current.get(dom.id);
        if (!btn) continue;
        const p = placedDomains.get(dom.id);
        if (!p) {
          btn.style.display = 'none';
          continue;
        }
        btn.style.display = 'inline-flex';
        btn.style.transform = `translate3d(${p.left.toFixed(1)}px, ${p.top.toFixed(1)}px, 0)`;
        btn.dataset.highlighted = p.highlighted ? 'true' : 'false';
        btn.dataset.sealed = p.sealed ? 'true' : 'false';
      }

      // Apply transforms to pre-mounted Character badges
      for (let i = 0; i < MAX_ACTIVE_ACTORS; i++) {
        const el = actorNodeRefs.current[i];
        if (!el) continue;
        const p = placedActors[i];
        if (!p) {
          el.style.display = 'none';
          continue;
        }
        if (el.textContent !== p.text) {
          el.textContent = p.text;
        }
        el.style.display = 'inline-flex';
        el.style.transform = `translate3d(${p.left.toFixed(1)}px, ${p.top.toFixed(1)}px, 0)`;
      }
    };

    const unsubscribe = engine.addFrameListener(syncLabels);
    syncLabels();
    return unsubscribe;
  }, [engine]);

  return (
    <div
      ref={containerRef}
      id="floating-labels"
      data-testid="floating-labels-overlay"
      class="fixed inset-0 overflow-hidden pointer-events-none z-[5] transition-opacity duration-200"
    >
      {DOMAINS.map((dom) => (
        <button
          key={dom.id}
          ref={(el) => {
            if (el) domainNodeRefs.current.set(dom.id, el);
            else domainNodeRefs.current.delete(dom.id);
          }}
          type="button"
          style={{ display: 'none' }}
          onClick={() => {
            isSceneCloseup.value = false;
            selectedDomainId.value = dom.id;
          }}
          onPointerEnter={() => {
            hoveredDomainId.value = dom.id;
          }}
          onPointerLeave={() => {
            if (hoveredDomainId.value === dom.id) hoveredDomainId.value = 0;
          }}
          class="absolute top-0 left-0 pointer-events-auto items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium tracking-wide border backdrop-blur-sm transition-colors cursor-pointer bg-[var(--bw-bg-elevated)] text-[var(--bw-ink)] border-[var(--bw-border-subtle)] data-[highlighted=true]:border-[var(--bw-gold)] data-[highlighted=true]:text-[var(--bw-gold-bright)] data-[sealed=true]:opacity-65"
        >
          <span class="opacity-65 font-mono text-[10px]">#{dom.id}</span>
          <span>{dom.name}</span>
        </button>
      ))}

      {ACTOR_SLOTS.map((slot) => (
        <span
          key={`actor-slot-${slot}`}
          ref={(el) => {
            actorNodeRefs.current[slot] = el;
          }}
          style={{ display: 'none' }}
          class="absolute top-0 left-0 items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold tracking-wide bg-[#07110de8] text-[var(--bw-gold-bright)] border border-[var(--bw-gold)] shadow-sm whitespace-nowrap"
        />
      ))}
    </div>
  );
}
