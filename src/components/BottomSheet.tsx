import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  titleLabel: string;
  children: ComponentChildren;
}

/**
 * Mobile-native 1:1 Gesture Bottom Sheet (< 820px).
 * - TRACK phase: writes `translate3d` directly to DOM ref with `data-swiping="true"` (0 Preact re-renders per move!).
 * - Rubber-bands at 0.22x resistance when dragged above the expanded snap point.
 * - RELEASE phase: dismisses on distance (> 115px) OR flick velocity (> 0.55 px/ms), or snaps cleanly between
 *   `peek` (52% height, keeping the 3D globe visible above) and `expanded` (86% height).
 */
export function BottomSheet({ isOpen, onClose, titleLabel, children }: BottomSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const [snapMode, setSnapMode] = useState<'peek' | 'expanded'>('peek');

  const dragState = useRef({
    active: false,
    pointerId: -1,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    currentOffsetPx: 0,
  });

  useEffect(() => {
    if (!isOpen) {
      setSnapMode('peek');
    }
    const el = sheetRef.current;
    if (el) {
      el.dataset.swiping = 'false';
      el.style.transform = isOpen ? 'translate3d(0, 0px, 0)' : 'translate3d(0, 105%, 0)';
    }
  }, [isOpen, snapMode]);

  const onHandlePointerDown = (e: PointerEvent) => {
    const el = sheetRef.current;
    if (!el) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      currentOffsetPx: 0,
    };
    el.dataset.swiping = 'true';
  };

  const onHandlePointerMove = (e: PointerEvent) => {
    const st = dragState.current;
    const el = sheetRef.current;
    if (!st.active || st.pointerId !== e.pointerId || !el) return;

    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    const dyStep = e.clientY - st.lastY;
    st.velocityY = dyStep / dt; // px per ms
    st.lastY = e.clientY;
    st.lastTime = now;

    const rawDelta = e.clientY - st.startY;
    // Rubber-band resistance when pulling upward beyond current snap
    const offset = rawDelta < 0 ? rawDelta * 0.22 : rawDelta;
    st.currentOffsetPx = rawDelta;
    el.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
  };

  const finishGesture = (e: PointerEvent) => {
    const st = dragState.current;
    const el = sheetRef.current;
    if (!st.active || st.pointerId !== e.pointerId || !el) return;

    st.active = false;
    el.dataset.swiping = 'false';

    const delta = st.currentOffsetPx;
    const vel = st.velocityY;

    // Fast upward pull or > 65px upward drag -> expand to 86dvh
    if ((delta < -65 || vel < -0.5) && snapMode === 'peek') {
      setSnapMode('expanded');
      el.style.transform = 'translate3d(0, 0px, 0)';
      return;
    }

    // Downward pull from expanded -> settle to peek first unless flung hard
    if (snapMode === 'expanded' && delta > 75 && delta < 220 && vel < 0.9) {
      setSnapMode('peek');
      el.style.transform = 'translate3d(0, 0px, 0)';
      return;
    }

    // Distance (> 115px) OR downward flick velocity (> 0.55 px/ms) -> dismiss
    if (delta > 115 || vel > 0.55) {
      el.style.transform = 'translate3d(0, 105%, 0)';
      onClose();
      return;
    }

    // Snap back cleanly
    el.style.transform = 'translate3d(0, 0px, 0)';
  };

  if (!isOpen) return null;

  return (
    <section
      ref={sheetRef}
      role="dialog"
      aria-label={titleLabel}
      data-testid="mobile-bottom-sheet"
      data-snap={snapMode}
      style={{
        height: snapMode === 'expanded' ? '86dvh' : '53dvh',
        transform: 'translate3d(0, 0px, 0)',
      }}
      class="bw-sheet fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-3xl border-t border-[var(--bw-border)] bg-[var(--bw-bg-panel)] backdrop-blur-xl shadow-[var(--bw-shadow)] pointer-events-auto"
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Arrastrar o alternar altura del panel"
        data-testid="bottom-sheet-handle"
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onClick={() => {
          if (Math.abs(dragState.current.currentOffsetPx) < 6) {
            setSnapMode((m) => (m === 'peek' ? 'expanded' : 'peek'));
          }
        }}
        class="bw-sheet-handle bw-drag-handle shrink-0 min-h-[44px] w-full flex flex-col items-center justify-center gap-1 cursor-grab active:cursor-grabbing"
      >
        <span class="w-11 h-1.5 rounded-full bg-[var(--bw-border)]" />
        <span class="text-[10px] font-mono uppercase tracking-widest text-[var(--bw-ink-muted)]">
          {snapMode === 'peek' ? 'Desliza arriba para ampliar' : 'Desliza abajo para reducir'}
        </span>
      </div>

      <div class="bw-scroll flex-1 px-4 pb-3">{children}</div>
    </section>
  );
}
