import * as THREE from 'three';
import { DOMAINS } from '../data/domains';

export const STATE_TEX_WIDTH = 64;
export const STATE_TEX_ROWS = 5;

/**
 * Packs and animates per-domain Kintsugi state in a tiny 64x5 RGBA Float32Array (5.1 KB total!):
 *   Row 0 (y=0): [liftOffset, firedProgress (0=porcelain, 1=glaze), activeHighlight, dimOthers]
 *   Row 1 (y=1): low color linear RGB
 *   Row 2 (y=2): mid color linear RGB
 *   Row 3 (y=3): high color linear RGB
 *   Row 4 (y=4): [lowTileId, highTileId, lavaEmission, wetness]
 */
export class DomainStateMachine {
  public readonly data = new Float32Array(STATE_TEX_WIDTH * STATE_TEX_ROWS * 4);
  private readonly fireDelay = new Float32Array(STATE_TEX_WIDTH);
  private openedSet = new Set<number>();
  public scatter = 1;
  public assembled = false;
  public selectedId = 0;
  public hoveredId = 0;

  constructor() {
    const tmpColor = new THREE.Color();
    for (const dom of DOMAINS) {
      dom.ramp.forEach((hex, idx) => {
        tmpColor.set(hex);
        const offset = ((idx + 1) * STATE_TEX_WIDTH + dom.id) * 4;
        this.data[offset] = tmpColor.r;
        this.data[offset + 1] = tmpColor.g;
        this.data[offset + 2] = tmpColor.b;
        this.data[offset + 3] = 1;
      });

      const gOffset = (4 * STATE_TEX_WIDTH + dom.id) * 4;
      this.data[gOffset] = dom.groundProfile[0];
      this.data[gOffset + 1] = dom.groundProfile[1];
      this.data[gOffset + 2] = dom.groundProfile[2];
      this.data[gOffset + 3] = dom.groundProfile[3];
    }
  }

  public setOpenedDomains(nextOpen: ReadonlySet<number>, instant = false): void {
    let staggerOrder = 0;
    const stepDelay = Math.min(0.18, 3.6 / Math.max(1, nextOpen.size));

    for (const id of nextOpen) {
      if (!this.openedSet.has(id)) {
        this.fireDelay[id] = instant ? 0 : staggerOrder++ * stepDelay;
      }
    }

    this.openedSet = new Set(nextOpen);
    if (instant) {
      for (let id = 1; id <= 42; id++) {
        this.data[id * 4 + 1] = this.openedSet.has(id) ? 1 : 0;
        this.fireDelay[id] = 0;
      }
    }
  }

  public getFiredProgress(domainId: number): number {
    return this.data[domainId * 4 + 1] ?? 0;
  }

  public getLiftOffset(domainId: number): number {
    return this.data[domainId * 4] ?? 0;
  }

  public getOpenedSet(): ReadonlySet<number> {
    return this.openedSet;
  }

  /**
   * Steps all 42 domains by `dt` seconds.
   * Returns `{ dirtyTexture, isAnimating }` so On-Demand Render Loop sleeps when converged!
   */
  public update(dt: number, reducedMotion = false): { dirtyTexture: boolean; isAnimating: boolean } {
    const ease = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    let dirty = false;
    let animating = false;

    if (this.assembled && this.scatter > 0) {
      this.scatter = reducedMotion ? 0 : Math.max(0, this.scatter - dt / 2.2);
      dirty = true;
      if (this.scatter > 0) animating = true;
    }

    for (let id = 1; id <= 42; id++) {
      const base = id * 4;
      const isOpen = this.openedSet.has(id);

      // 1. Assembly scatter + hover/selection lift
      const phase = ((id * 37) % 41) / 41 * 0.52;
      const s = Math.min(1, Math.max(0, (this.scatter - phase) / 0.45));
      const scatterLift = s * s * (0.15 + ((id * 53) % 17) / 65);
      const targetLift =
        (this.selectedId === id ? 0.022 : 0) + (this.hoveredId === id ? 0.01 : 0) + scatterLift;

      const curLift = this.data[base];
      if (Math.abs(targetLift - curLift) > 1e-4) {
        this.data[base] = s > 0 ? targetLift : curLift + (targetLift - curLift) * ease;
        dirty = true;
        animating = true;
      } else if (curLift !== targetLift) {
        this.data[base] = targetLift;
        dirty = true;
      }

      // 2. Ceramic porcelain -> fired glaze transition
      if (this.fireDelay[id] > 0) {
        this.fireDelay[id] = Math.max(0, this.fireDelay[id] - dt);
        animating = true;
      } else {
        const targetFired = isOpen ? 1 : 0;
        const curFired = this.data[base + 1];
        if (Math.abs(targetFired - curFired) > 1e-4) {
          if (reducedMotion) {
            this.data[base + 1] = targetFired;
          } else if (isOpen) {
            this.data[base + 1] = Math.min(1, curFired + dt / 1.55);
          } else {
            this.data[base + 1] = Math.max(0, curFired - dt / 0.65);
          }
          dirty = true;
          animating = true;
        } else if (curFired !== targetFired) {
          this.data[base + 1] = targetFired;
          dirty = true;
        }
      }

      // 3. Border highlight pulse weight
      const targetHi = this.hoveredId === id || this.selectedId === id ? 1 : 0;
      const curHi = this.data[base + 2];
      if (Math.abs(targetHi - curHi) > 1e-3) {
        this.data[base + 2] = curHi + (targetHi - curHi) * ease;
        dirty = true;
        animating = true;
      } else if (curHi !== targetHi) {
        this.data[base + 2] = targetHi;
        dirty = true;
      }

      // 4. Focus dim on unselected territories
      const targetDim = this.selectedId > 0 && this.selectedId !== id ? 0.54 : 0;
      const curDim = this.data[base + 3];
      if (Math.abs(targetDim - curDim) > 1e-3) {
        this.data[base + 3] = curDim + (targetDim - curDim) * ease;
        dirty = true;
        animating = true;
      } else if (curDim !== targetDim) {
        this.data[base + 3] = targetDim;
        dirty = true;
      }
    }

    return { dirtyTexture: dirty, isAnimating: animating };
  }
}
