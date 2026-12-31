import { useEffect, useRef, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { BattleworldEngine } from '../engine/BattleworldEngine';
import {
  activeFactionFilter,
  detectedHardwareTier,
  effectiveQualityTier,
  hoveredDomainId,
  isAutoSpin,
  isFlatMap,
  isOrbitDragMode,
  isSceneCloseup,
  openedDomainIds,
  planetLook,
  selectedDomainId,
} from '../state/appState';

interface GlobeCanvasProps {
  onEngineReady?: (engine: BattleworldEngine) => void;
}

export function GlobeCanvas({ onEngineReady }: GlobeCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BattleworldEngine | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let engine: BattleworldEngine;
    try {
      engine = new BattleworldEngine(host, effectiveQualityTier.value, {
        onTierDowngrade: (newTier) => {
          detectedHardwareTier.value = newTier;
        },
        onReady: () => {
          onEngineReady?.(engine);
        },
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 no está disponible en este dispositivo.');
      return;
    }

    engineRef.current = engine;
    engine.load().catch((err) => {
      if (!engine.disposed) {
        setWebglError(err instanceof Error ? err.message : 'Error cargando los binarios de Battleworld.');
      }
    });

    // Reactive bridge from Preact Signals -> Imperative 3D Engine (zero React/Preact re-renders!)
    const disposeEffects = [
      effect(() => {
        engine.setQualityTier(effectiveQualityTier.value);
      }),
      effect(() => {
        engine.setPlanetLook(planetLook.value);
      }),
      effect(() => {
        engine.setFlatMode(isFlatMap.value);
      }),
      effect(() => {
        engine.setAutoSpin(isAutoSpin.value);
      }),
      effect(() => {
        engine.setOpenedDomains(openedDomainIds.value);
      }),
      effect(() => {
        engine.setSelectedDomain(selectedDomainId.value, true, isSceneCloseup.value);
      }),
      effect(() => {
        engine.setHoveredDomain(hoveredDomainId.value);
      }),
      effect(() => {
        engine.setFactionFilter(activeFactionFilter.value);
      }),
      effect(() => {
        engine.globeCam.orbitDragMode = isOrbitDragMode.value;
      }),
    ];

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons !== 0 || !engine.isReady) return;
      const id = engine.pickDomainAtClient(e.clientX, e.clientY);
      hoveredDomainId.value = id;
      host.style.cursor = id > 0 ? 'pointer' : 'grab';
    };

    const onPointerLeave = () => {
      hoveredDomainId.value = 0;
      host.style.cursor = 'grab';
    };

    const onClick = (e: MouseEvent) => {
      if (!engine.isReady || engine.globeCam.pointerMovedPx > 7) return;
      const id = engine.pickDomainAtClient(e.clientX, e.clientY);
      isSceneCloseup.value = false;
      selectedDomainId.value = id;
    };

    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerleave', onPointerLeave);
    host.addEventListener('click', onClick);

    return () => {
      for (const stop of disposeEffects) stop();
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerleave', onPointerLeave);
      host.removeEventListener('click', onClick);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div
      ref={hostRef}
      id="stage"
      tabIndex={0}
      role="application"
      aria-label="Mapa 3D interactivo de Battleworld"
      class="fixed inset-0 w-full h-full touch-none pointer-events-auto cursor-grab active:cursor-grabbing"
      data-testid="globe-stage"
    >
      {webglError && (
        <div class="absolute inset-0 grid place-content-center p-6 text-center bg-[var(--bw-bg)] z-20">
          <p class="font-display text-xl text-[var(--bw-gold)] mb-2">Modo Catálogo 2D Activado</p>
          <p class="text-sm text-[var(--bw-ink-muted)] max-w-md">{webglError}</p>
        </div>
      )}
    </div>
  );
}
