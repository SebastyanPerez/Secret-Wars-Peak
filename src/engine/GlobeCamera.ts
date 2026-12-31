import * as THREE from 'three';
import {
  DEG2RAD,
  FLAT_HALF_H,
  FLAT_HALF_W,
  ovalWidthScale,
  placeOnBattleworld,
  RAD2DEG,
  type SurfaceFrame,
  wrapLonDeg,
} from './GlobeProjection';

export interface CameraViewState {
  lon: number;
  lat: number;
  /** 0 (full planet) .. 1.5 (extreme diorama closeup) */
  zoom: number;
  alt: number;
}

export interface ViewportInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface FlightTween {
  from: CameraViewState;
  to: CameraViewState;
  elapsed: number;
  duration: number;
  hop: number;
}

export class GlobeCamera {
  public readonly camera = new THREE.PerspectiveCamera(32, 1, 0.02, 40);
  public view: CameraViewState = { lon: -12, lat: 14, zoom: 0, alt: 0 };
  public flat = 0;
  public flatTarget = 0;
  public autoSpin = true;
  /** Free 360° perspective azimuth around focus point (radians, 0 = looking North) */
  public orbitYaw = 0;
  public orbitYawTarget = 0;
  /** User pitch offset in radians added to base zoom tilt (allows inspecting monuments from low/high angles) */
  public orbitPitchOffset = 0;
  public orbitPitchTarget = 0;
  /** When true, primary 1-finger / left-click drag orbits perspective 360° instead of panning */
  public orbitDragMode = false;
  public targetInsets: ViewportInsets = { left: 0, right: 0, top: 0, bottom: 0 };
  public currentInsets: ViewportInsets = { left: 0, right: 0, top: 0, bottom: 0 };

  public readonly focusPoint = new THREE.Vector3(0, 0, 1);
  public readonly surfaceUp = new THREE.Vector3(0, 0, 1);
  public readonly surfaceNorth = new THREE.Vector3(0, 1, 0);
  public readonly surfaceEast = new THREE.Vector3(1, 0, 0);
  public distance = 3.2;

  private width = 1;
  private height = 1;
  private velocity = { x: 0, y: 0 };
  private zoomVelocity = 0;
  private flight: FlightTween | null = null;
  private pointers = new Map<number, { x: number; y: number; orbit: boolean }>();
  private pinchPrevDist = 0;
  public pointerMovedPx = 0;

  private readonly reducedMotionFn: () => boolean;
  private readonly onWake: () => void;

  // Pre-allocated scratch objects (zero GC in render/input loop)
  private readonly _frame: SurfaceFrame = {
    position: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    up: new THREE.Vector3(),
  };
  private readonly _orbitForward = new THREE.Vector3();
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _ndc = new THREE.Vector2();
  private readonly _pickSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.012);
  private readonly _hitVec = new THREE.Vector3();

  private detachListeners: (() => void) | null = null;

  constructor(opts: { reducedMotion?: () => boolean; onWake?: () => void } = {}) {
    this.reducedMotionFn = opts.reducedMotion ?? (() => false);
    this.onWake = opts.onWake ?? (() => {});
  }

  public attachDom(el: HTMLElement): void {
    this.detachDom();

    const onPointerDown = (e: PointerEvent) => {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events in tests may not have active pointer IDs
      }
      const isOrbitGesture =
        this.orbitDragMode ||
        e.button === 2 ||
        e.button === 1 ||
        e.shiftKey ||
        e.altKey;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, orbit: isOrbitGesture });
      this.pinchPrevDist = 0;
      if (this.pointers.size === 1) {
        this.pointerMovedPx = 0;
      }
      this.velocity.x = 0;
      this.velocity.y = 0;
      this.flight = null;
      this.autoSpin = false;
      this.onWake();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rec = this.pointers.get(e.pointerId);
      if (!rec) return;
      const dx = e.clientX - rec.x;
      const dy = e.clientY - rec.y;
      rec.x = e.clientX;
      rec.y = e.clientY;
      this.pointerMovedPx += Math.abs(dx) + Math.abs(dy);

      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchPrevDist > 0 && dist > 0) {
          this.zoomBy(Math.log(dist / this.pinchPrevDist) * 0.65);
        }
        this.pinchPrevDist = dist;
        this.pointerMovedPx = 100;
      }

      if (rec.orbit && this.pointers.size === 1) {
        this.orbitByPixels(dx, dy);
        this.velocity.x = 0;
        this.velocity.y = 0;
      } else {
        this.dragByPixels(dx / this.pointers.size, dy / this.pointers.size);
        this.velocity.x = dx;
        this.velocity.y = dy;
      }
      this.onWake();
    };

    const onPointerUp = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinchPrevDist = 0;
      this.onWake();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.flight = null;
      this.autoSpin = false;
      const rawStep =
        e.deltaMode === 1
          ? -e.deltaY * 0.045
          : e.deltaMode === 2
            ? -e.deltaY * 0.25
            : -THREE.MathUtils.clamp(e.deltaY, -180, 180) * 0.00145;
      if (this.reducedMotionFn()) {
        this.zoomBy(rawStep);
      } else {
        this.zoomBy(rawStep * 0.55);
        this.zoomVelocity = THREE.MathUtils.clamp(this.zoomVelocity + rawStep * 2.6, -3.2, 3.2);
      }
      this.onWake();
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);

    this.detachListeners = () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }

  public detachDom(): void {
    this.detachListeners?.();
    this.detachListeners = null;
    this.pointers.clear();
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  public setFlatTarget(flat: boolean): void {
    const next = flat ? 1 : 0;
    if (this.flatTarget === next) return;
    this.flatTarget = next;
    if (flat) this.autoSpin = false;
    this.onWake();
  }

  public zoomBy(delta: number): void {
    this.view.zoom = THREE.MathUtils.clamp(this.view.zoom + delta, 0, 1.5);
    this.onWake();
  }

  public panByDegrees(dLon: number, dLat: number): void {
    this.view.lon = wrapLonDeg(this.view.lon + dLon);
    this.view.lat = THREE.MathUtils.clamp(this.view.lat + dLat, -84, 84);
    if (this.flatTarget > 0.5) {
      this.view.lon = THREE.MathUtils.clamp(this.view.lon, -178, 178);
    }
    this.onWake();
  }

  public dragByPixels(dx: number, dy: number): void {
    const pxWorld = (2 * this.computeDistance() * Math.tan((this.camera.fov * DEG2RAD) / 2)) / this.height;
    const sphereRate = Math.min(0.35, (pxWorld / DEG2RAD) * 0.92);
    const flatLonRate = pxWorld * (180 / (FLAT_HALF_W * ovalWidthScale(this.view.lat)));
    const flatLatRate = (90 / FLAT_HALF_H) * pxWorld;
    const f = this.flat;

    // Rotate screen drag vector by current orbitYaw so dragging always matches the cursor's screen direction!
    const cy = Math.cos(this.orbitYaw);
    const sy = Math.sin(this.orbitYaw);
    const eastDrag = dx * cy - dy * sy;
    const northDrag = dx * sy + dy * cy;

    const dLon =
      -eastDrag *
      ((1 - f) * (sphereRate / Math.max(0.35, Math.cos(this.view.lat * DEG2RAD))) + f * flatLonRate);
    const dLat = northDrag * ((1 - f) * sphereRate + f * flatLatRate);
    this.panByDegrees(dLon, dLat);
  }

  /**
   * Orbits camera 360° around the current focal point and tilts perspective elevation.
   */
  public orbitByPixels(dx: number, dy: number): void {
    this.autoSpin = false;
    this.orbitYawTarget -= dx * 0.0068;
    if (this.orbitYawTarget > Math.PI || this.orbitYawTarget < -Math.PI) {
      const wrapped = ((((this.orbitYawTarget + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      const delta = wrapped - this.orbitYawTarget;
      this.orbitYawTarget = wrapped;
      this.orbitYaw += delta;
    }
    this.orbitPitchTarget = THREE.MathUtils.clamp(
      this.orbitPitchTarget - dy * 0.0052,
      -26 * DEG2RAD,
      54 * DEG2RAD
    );
    this.onWake();
  }

  public resetOrbit(): void {
    this.orbitYawTarget = 0;
    this.orbitPitchTarget = 0;
    this.onWake();
  }

  public computeDistance(): number {
    const tanHalfFov = Math.tan((this.camera.fov * DEG2RAD) / 2);
    const freeW = Math.max(0.3, (this.width - this.currentInsets.left - this.currentInsets.right) / this.width);
    const freeH = Math.max(0.3, (this.height - this.currentInsets.top - this.currentInsets.bottom) / this.height);
    const fitSphere = Math.min(tanHalfFov * freeH, tanHalfFov * this.camera.aspect * freeW);
    const sphereDist = 1.1 / Math.sin(Math.atan(fitSphere)) - 1;

    const flatFit = Math.min(
      Math.max((FLAT_HALF_H * 1.08) / (tanHalfFov * freeH), (FLAT_HALF_W * 1.04) / (tanHalfFov * this.camera.aspect * freeW)),
      (FLAT_HALF_H * 2.4) / (tanHalfFov * freeH)
    );
    const baseDist = sphereDist + (flatFit - sphereDist) * this.flat;
    return baseDist * Math.pow(0.42 / baseDist, this.view.zoom);
  }

  public flyTo(target: Partial<CameraViewState>, durationSec = 1.45): void {
    const from: CameraViewState = { ...this.view };
    const dest: CameraViewState = {
      lon: target.lon ?? from.lon,
      lat: THREE.MathUtils.clamp(target.lat ?? from.lat, -84, 84),
      zoom: THREE.MathUtils.clamp(target.zoom ?? from.zoom, 0, 1.5),
      alt: target.alt ?? 0,
    };

    let dLon = dest.lon - from.lon;
    if (this.flatTarget < 0.5) {
      dLon = wrapLonDeg(dLon);
    }
    dest.lon = from.lon + dLon;

    this.autoSpin = false;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.zoomVelocity = 0;
    this.orbitYawTarget = 0;
    this.orbitPitchTarget = 0;

    if (this.reducedMotionFn() || durationSec <= 0.01) {
      this.view = { ...dest, lon: wrapLonDeg(dest.lon) };
      this.flight = null;
      this.onWake();
      return;
    }

    const angularSpan = Math.hypot(dLon * Math.cos(dest.lat * DEG2RAD), dest.lat - from.lat);
    this.flight = {
      from,
      to: dest,
      elapsed: 0,
      duration: durationSec * (0.6 + Math.min(1, angularSpan / 120) * 0.6),
      hop: Math.min(0.48, angularSpan / 160) * Math.min(from.zoom, dest.zoom),
    };
    this.onWake();
  }

  /**
   * Advances camera kinematics by `dt` seconds.
   * Returns `true` if the camera is still moving/animating (used by On-Demand Render Loop).
   */
  public update(dt: number): boolean {
    const reduced = this.reducedMotionFn();
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
    let moving = false;

    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const diff = this.targetInsets[side] - this.currentInsets[side];
      if (Math.abs(diff) > 0.25) {
        this.currentInsets[side] += diff * ease;
        moving = true;
      } else {
        this.currentInsets[side] = this.targetInsets[side];
      }
    }

    const flatDiff = this.flatTarget - this.flat;
    if (Math.abs(flatDiff) > 0.0005) {
      this.flat += flatDiff * (reduced ? 1 : 1 - Math.exp(-dt * 3.8));
      moving = true;
    } else {
      this.flat = this.flatTarget;
    }

    const yawDiff = this.orbitYawTarget - this.orbitYaw;
    if (Math.abs(yawDiff) > 0.0004) {
      this.orbitYaw += yawDiff * (reduced ? 1 : 1 - Math.exp(-dt * 11));
      moving = true;
    } else {
      this.orbitYaw = this.orbitYawTarget;
    }

    const pitchDiff = this.orbitPitchTarget - this.orbitPitchOffset;
    if (Math.abs(pitchDiff) > 0.0004) {
      this.orbitPitchOffset += pitchDiff * (reduced ? 1 : 1 - Math.exp(-dt * 11));
      moving = true;
    } else {
      this.orbitPitchOffset = this.orbitPitchTarget;
    }

    if (!this.flight && Math.abs(this.zoomVelocity) > 0.002) {
      this.view.zoom = THREE.MathUtils.clamp(this.view.zoom + this.zoomVelocity * dt, 0, 1.5);
      this.zoomVelocity *= Math.exp(-dt * 10.5);
      moving = true;
    } else if (this.zoomVelocity !== 0) {
      this.zoomVelocity = 0;
    }

    if (this.flight) {
      const fl = this.flight;
      fl.elapsed = Math.min(fl.duration, fl.elapsed + dt);
      const t = fl.duration > 0 ? fl.elapsed / fl.duration : 1;
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.view = {
        lon: wrapLonDeg(fl.from.lon + (fl.to.lon - fl.from.lon) * k),
        lat: fl.from.lat + (fl.to.lat - fl.from.lat) * k,
        zoom: Math.max(0, fl.from.zoom + (fl.to.zoom - fl.from.zoom) * k - Math.sin(Math.PI * k) * fl.hop),
        alt: fl.from.alt + (fl.to.alt - fl.from.alt) * k,
      };
      if (t >= 1) {
        this.flight = null;
      } else {
        moving = true;
      }
    } else if (this.pointers.size === 0) {
      if (!reduced && Math.abs(this.velocity.x) + Math.abs(this.velocity.y) > 0.15) {
        this.dragByPixels(this.velocity.x, this.velocity.y);
        const damp = Math.exp(-dt * 4.8);
        this.velocity.x *= damp;
        this.velocity.y *= damp;
        moving = true;
      } else {
        this.velocity.x = 0;
        this.velocity.y = 0;
      }

      if (this.autoSpin && this.flatTarget < 0.5 && !reduced) {
        this.view.lon = wrapLonDeg(this.view.lon + dt * 3.4);
        moving = true;
      }
    }

    const z = this.view.zoom;
    const baseTiltRad = 56 * DEG2RAD * THREE.MathUtils.smoothstep(z, 0.25, 0.96);
    const tiltRad = THREE.MathUtils.clamp(baseTiltRad + this.orbitPitchOffset, 0, 76 * DEG2RAD);
    const flatCenterPull = this.flat * (1 - THREE.MathUtils.smoothstep(z, 0, 0.45));
    const wideFlatPull = this.camera.aspect > 1.2 ? flatCenterPull : 0;

    const effLon = this.view.lon * (1 - wideFlatPull);
    const effLat = this.view.lat * (1 - Math.max(wideFlatPull, flatCenterPull * 0.9));
    const effRadius = 1 + 0.02 * z + this.view.alt;

    placeOnBattleworld(effLon, effLat, effRadius, this.flat, this._frame);
    const dist = this.computeDistance();
    this.distance = dist;

    this.focusPoint.copy(this._frame.position);
    this.surfaceUp.copy(this._frame.up);
    this.surfaceNorth.copy(this._frame.north);
    this.surfaceEast.copy(this._frame.east);

    // 360° perspective forward direction in tangent plane (orbitYaw = 0 -> North)
    this._orbitForward
      .set(0, 0, 0)
      .addScaledVector(this._frame.north, Math.cos(this.orbitYaw))
      .addScaledVector(this._frame.east, Math.sin(this.orbitYaw))
      .normalize();

    this.camera.position
      .copy(this._frame.position)
      .addScaledVector(this._frame.up, dist * Math.cos(tiltRad))
      .addScaledVector(this._orbitForward, -dist * Math.sin(tiltRad));

    // Exact orthogonal camera-up vector (zero gimbal lock from tilt = 0° overhead to 76° hero angle!)
    this.camera.up
      .set(0, 0, 0)
      .addScaledVector(this._orbitForward, Math.cos(tiltRad))
      .addScaledVector(this._frame.up, Math.sin(tiltRad) + 0.001)
      .normalize();
    this.camera.lookAt(this._frame.position);

    const offsetX = (this.currentInsets.right - this.currentInsets.left) * 0.5;
    const offsetY = (this.currentInsets.bottom - this.currentInsets.top) * 0.5;
    if (Math.abs(offsetX) > 0.1 || Math.abs(offsetY) > 0.1) {
      this.camera.setViewOffset(this.width, this.height, offsetX, offsetY, this.width, this.height);
    } else {
      this.camera.clearViewOffset();
    }

    this.camera.updateMatrixWorld();
    return moving;
  }

  /**
   * Analytical O(1) ray-to-(lon, lat) picker supporting BOTH 3D Sphere and Flat Oval Map modes.
   */
  public pickLonLat(localX: number, localY: number): [number, number] | null {
    this._ndc.set((localX / this.width) * 2 - 1, 1 - (localY / this.height) * 2);
    this._raycaster.setFromCamera(this._ndc, this.camera);

    if (this.flat > 0.5) {
      const dirZ = this._raycaster.ray.direction.z;
      if (Math.abs(dirZ) < 1e-6) return null;
      const t = (0.015 - this._raycaster.ray.origin.z) / dirZ;
      if (t < 0) return null;
      this._raycaster.ray.at(t, this._hitVec);

      const latDeg = (this._hitVec.y / FLAT_HALF_H) * 90;
      if (Math.abs(latDeg) > 90) return null;
      const lonDeg = (this._hitVec.x / (FLAT_HALF_W * ovalWidthScale(latDeg))) * 180;
      if (Math.abs(lonDeg) > 180) return null;
      return [lonDeg, latDeg];
    }

    const hit = this._raycaster.ray.intersectSphere(this._pickSphere, this._hitVec);
    if (!hit) return null;
    const lonDeg = Math.atan2(hit.x, hit.z) * RAD2DEG;
    const latDeg = Math.asin(THREE.MathUtils.clamp(hit.y / this._pickSphere.radius, -1, 1)) * RAD2DEG;
    return [lonDeg, latDeg];
  }
}
