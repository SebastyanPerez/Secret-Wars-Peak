import * as THREE from 'three';
import { DOMAIN_BY_ID } from '../data/domains';
import type { FactionFilter, PlanetLook } from '../state/appState';
import {
  ActorScenePool,
  computeDomainStages,
  type ProjectedActorTag,
} from './ActorScenePool';
import { DomainStateMachine, STATE_TEX_ROWS, STATE_TEX_WIDTH } from './DomainStateMachine';
import { FactionArcs3D } from './FactionArcs3D';
import {
  type DecodedGeoField,
  type DecodedShardsBuffer,
  fetchGeoField,
  fetchShardsBuffer,
} from './GeoFieldLoader';
import { GlobeCamera, type ViewportInsets } from './GlobeCamera';
import { placeOnBattleworld, type SurfaceFrame } from './GlobeProjection';
import {
  AdaptiveFrameMonitor,
  getTierBudget,
  type QualityTier,
  resolveEffectivePixelRatio,
} from './HardwareProfiler';
import { buildInstancedMonuments, type BuiltMonumentsResult } from './InstancedMonuments';
import {
  OCEAN_FRAGMENT_SHADER,
  OCEAN_VERTEX_SHADER,
  SHARDS_FRAGMENT_SHADER,
  SHARDS_VERTEX_SHADER,
  SKY_BACKDROP_FRAGMENT_SHADER,
  SKY_BACKDROP_VERTEX_SHADER,
} from './KintsugiShaders';
import { KNOWHERE_ORBIT, KnowhereMoon } from './KnowhereMoon';

/**
 * Builds a zero-copy BufferGeometry directly from quantized `shards.bin` TypedArray views.
 * Zero dummy `position` Float32Array is allocated, saving ~2 MB of GPU VRAM.
 */
export function buildShardsBufferGeometry(shards: DecodedShardsBuffer): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('aGeo', new THREE.BufferAttribute(shards.aGeo, 2, false));
  geom.setAttribute('aMeta', new THREE.BufferAttribute(shards.aMeta, 4, false));
  geom.setAttribute('aWallN', new THREE.BufferAttribute(shards.aWallN, 2, true));
  geom.setIndex(new THREE.BufferAttribute(shards.indices, 1));
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 3.2);
  return geom;
}

/**
 * Builds a compact ocean spherical/flat grid (`192x96` on Mid/Ultra, `128x64` on Low tier).
 */
export function buildOceanBufferGeometry(segLon = 160, segLat = 80): THREE.BufferGeometry {
  const vCount = (segLon + 1) * (segLat + 1);
  const aGeo = new Float32Array(vCount * 2);
  let ptr = 0;
  for (let y = 0; y <= segLat; y++) {
    const latRad = Math.PI / 2 - (y / segLat) * Math.PI;
    for (let x = 0; x <= segLon; x++) {
      const lonRad = (x / segLon) * Math.PI * 2 - Math.PI;
      aGeo[ptr++] = lonRad;
      aGeo[ptr++] = latRad;
    }
  }

  const indices = new Uint32Array(segLon * segLat * 6);
  let iPtr = 0;
  const rowStride = segLon + 1;
  for (let y = 0; y < segLat; y++) {
    for (let x = 0; x < segLon; x++) {
      const n = y * rowStride + x;
      indices[iPtr++] = n;
      indices[iPtr++] = n + rowStride;
      indices[iPtr++] = n + 1;
      indices[iPtr++] = n + 1;
      indices[iPtr++] = n + rowStride;
      indices[iPtr++] = n + rowStride + 1;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('aGeo', new THREE.BufferAttribute(aGeo, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 3.2);
  return geom;
}

function lookToFloat(look: PlanetLook): number {
  return look === 'cine' ? 1 : look === 'comic' ? 2 : 0;
}

export interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

export interface BattleworldEngineCallbacks {
  onTierDowngrade?: (newTier: QualityTier) => void;
  onFrameUpdate?: () => void;
  onReady?: () => void;
}

export class BattleworldEngine {
  public readonly host: HTMLElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene = new THREE.Scene();
  public readonly globeCam: GlobeCamera;
  public readonly domainState = new DomainStateMachine();
  public readonly frameMonitor: AdaptiveFrameMonitor;

  public geoField: DecodedGeoField | null = null;
  public monuments: BuiltMonumentsResult | null = null;
  public knowhereMoon: KnowhereMoon | null = null;
  public factionArcs: FactionArcs3D | null = null;
  public actorPool: ActorScenePool | null = null;
  public isReady = false;
  public disposed = false;

  private qualityTier: QualityTier;
  private currentFactionFilter: FactionFilter = 'all';
  private sceneCloseup = false;
  private readonly frameListeners = new Set<() => void>();
  private readonly callbacks: BattleworldEngineCallbacks;
  private readonly reducedMotionQuery: MediaQueryList | null;

  private readonly stateTexture: THREE.DataTexture;
  private coastTexture: THREE.DataTexture | null = null;
  private loadedTextures: THREE.Texture[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];

  public readonly sharedUniforms: Record<string, THREE.IUniform>;
  private skyMat: THREE.ShaderMaterial | null = null;

  // On-Demand Render Loop bookkeeping
  private rafId = 0;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private pendingWake = false;
  private resizeObserver: ResizeObserver | null = null;
  private readonly onVisibilityChange: () => void;

  // Reusable math temporaries (zero per-frame allocations)
  private readonly _camRight = new THREE.Vector3();
  private readonly _camUp = new THREE.Vector3();
  private readonly _camBack = new THREE.Vector3();
  private readonly _localSun = new THREE.Vector3();
  private readonly _projVec = new THREE.Vector3();
  private readonly _rayTmp = new THREE.Vector3();
  private readonly _occludeSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 0.995);
  private readonly _occludeRay = new THREE.Ray();
  private readonly _projFrame: SurfaceFrame = {
    position: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    up: new THREE.Vector3(),
  };

  /** Optional per-frame hook for Phase 5/6 sub-systems (Knowhere, Monuments, Actors, Arcs) */
  private readonly subUpdaters = new Set<(dt: number, elapsed: number) => boolean>();

  constructor(
    host: HTMLElement,
    initialTier: QualityTier,
    callbacks: BattleworldEngineCallbacks = {}
  ) {
    this.host = host;
    this.qualityTier = initialTier;
    this.callbacks = callbacks;
    this.frameMonitor = new AdaptiveFrameMonitor(initialTier);
    this.reducedMotionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const budget = getTierBudget(initialTier);
    this.renderer = new THREE.WebGLRenderer({
      antialias: budget.antialias,
      alpha: false,
      powerPreference: initialTier === 'low' ? 'default' : 'high-performance',
      stencil: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    host.appendChild(this.renderer.domElement);

    this.globeCam = new GlobeCamera({
      reducedMotion: () => Boolean(this.reducedMotionQuery?.matches),
      onWake: () => this.wake(),
    });
    this.globeCam.attachDom(host);

    this.stateTexture = new THREE.DataTexture(
      this.domainState.data,
      STATE_TEX_WIDTH,
      STATE_TEX_ROWS,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.stateTexture.minFilter = THREE.NearestFilter;
    this.stateTexture.magFilter = THREE.NearestFilter;
    this.stateTexture.generateMipmaps = false;
    this.stateTexture.needsUpdate = true;

    const blankTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    blankTex.needsUpdate = true;
    this.loadedTextures.push(blankTex);

    this.sharedUniforms = {
      uState: { value: this.stateTexture },
      uFlat: { value: 0 },
      uLook: { value: 0 },
      uTime: { value: 0 },
      uDetail: { value: 0 },
      uMicroEnabled: { value: budget.enableMicroDetail ? 1 : 0 },
      uKey: { value: new THREE.Vector3(-0.5, 0.6, 0.6).normalize() },
      uFill: { value: new THREE.Vector3(0.7, -0.3, 0.4).normalize() },
      uSky: { value: new THREE.Vector3(0, 0.8, 0.6).normalize() },
      uEye: { value: new THREE.Vector3(0, 0, 3.2) },
      uFogColor: { value: new THREE.Color('#7f9a88') },
      uFog: { value: new THREE.Vector2(0, 4) },
      uMatAtlas: { value: blankTex },
      uReliefAo: { value: blankTex },
      uNightLights: { value: blankTex },
      uCoastField: { value: blankTex },
    };

    this._buildSkyAndStars();
    this.resize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
        this.wake();
      });
      this.resizeObserver.observe(host);
    }

    this.onVisibilityChange = () => {
      if (document.hidden) {
        this.stopLoop();
      } else {
        this.wake();
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public registerSubUpdater(fn: (dt: number, elapsed: number) => boolean): () => void {
    this.subUpdaters.add(fn);
    return () => this.subUpdaters.delete(fn);
  }

  public addFrameListener(fn: () => void): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  private _buildSkyAndStars(): void {
    const skyGeom = new THREE.PlaneGeometry(2, 2);
    const skyMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...this.sharedUniforms,
        uInvProjView: { value: new THREE.Matrix4() },
      },
      vertexShader: SKY_BACKDROP_VERTEX_SHADER,
      fragmentShader: SKY_BACKDROP_FRAGMENT_SHADER,
    });
    const skyMesh = new THREE.Mesh(skyGeom, skyMat);
    skyMesh.frustumCulled = false;
    skyMesh.renderOrder = -10;
    this.skyMat = skyMat;
    this.scene.add(skyMesh);
    this.disposableGeometries.push(skyGeom);
    this.disposableMaterials.push(skyMat);

    // Lightweight golden dust stars (220 points = 2.6 KB total!)
    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = i * 2.399963;
      const y = 1 - (2 * (i + 0.5)) / starCount;
      const rad = 2.8 + ((i * 7919) % 100) / 42;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      starPos[i * 3] = Math.cos(a) * r * rad;
      starPos[i * 3 + 1] = y * rad;
      starPos[i * 3 + 2] = Math.sin(a) * r * rad;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#e2b049',
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeom, starMat);
    stars.name = 'stars';
    this.scene.add(stars);
    this.disposableGeometries.push(starGeom);
    this.disposableMaterials.push(starMat);
  }

  public async load(): Promise<void> {
    const texLoader = new THREE.TextureLoader();
    const [geoField, shardsBuf, matAtlas, reliefAo, nightLights] = await Promise.all([
      fetchGeoField('/geo/field.bin'),
      fetchShardsBuffer('/geo/shards.bin'),
      texLoader.loadAsync('/textures/materials-atlas.webp'),
      texLoader.loadAsync('/textures/relief-ao.webp'),
      texLoader.loadAsync('/textures/night-lights.webp'),
    ]);

    if (this.disposed) {
      matAtlas.dispose();
      reliefAo.dispose();
      nightLights.dispose();
      return;
    }

    this.geoField = geoField;

    const maxAniso = Math.min(
      this.qualityTier === 'low' ? 2 : 8,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    matAtlas.wrapS = THREE.ClampToEdgeWrapping;
    matAtlas.wrapT = THREE.ClampToEdgeWrapping;
    matAtlas.minFilter = THREE.LinearFilter;
    matAtlas.magFilter = THREE.LinearFilter;
    matAtlas.generateMipmaps = false;

    reliefAo.wrapS = THREE.RepeatWrapping;
    reliefAo.wrapT = THREE.ClampToEdgeWrapping;
    reliefAo.anisotropy = maxAniso;

    nightLights.wrapS = THREE.RepeatWrapping;
    nightLights.wrapT = THREE.ClampToEdgeWrapping;

    this.loadedTextures.push(matAtlas, reliefAo, nightLights);

    // 1-channel coast DataTexture (512 KB total in VRAM!) for ocean foam & golden depth rings
    this.coastTexture = new THREE.DataTexture(
      geoField.coast,
      geoField.width,
      geoField.height,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    this.coastTexture.wrapS = THREE.RepeatWrapping;
    this.coastTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.coastTexture.minFilter = THREE.LinearFilter;
    this.coastTexture.magFilter = THREE.LinearFilter;
    this.coastTexture.needsUpdate = true;

    this.sharedUniforms.uMatAtlas.value = matAtlas;
    this.sharedUniforms.uReliefAo.value = reliefAo;
    this.sharedUniforms.uNightLights.value = nightLights;
    this.sharedUniforms.uCoastField.value = this.coastTexture;

    // 1. Kintsugi Shards Mesh (Zero-copy from shards.bin)
    const shardsGeom = buildShardsBufferGeometry(shardsBuf);
    const shardsMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.sharedUniforms,
      vertexShader: SHARDS_VERTEX_SHADER,
      fragmentShader: SHARDS_FRAGMENT_SHADER,
    });
    const shardsMesh = new THREE.Mesh(shardsGeom, shardsMat);
    shardsMesh.name = 'kintsugi-shards';
    shardsMesh.frustumCulled = false;

    // 2. Ocean Mesh
    const oceanSegLon = this.qualityTier === 'low' ? 128 : 192;
    const oceanSegLat = this.qualityTier === 'low' ? 64 : 96;
    const oceanGeom = buildOceanBufferGeometry(oceanSegLon, oceanSegLat);
    const oceanMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.sharedUniforms,
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
    });
    const oceanMesh = new THREE.Mesh(oceanGeom, oceanMat);
    oceanMesh.name = 'kintsugi-ocean';
    oceanMesh.frustumCulled = false;

    this.scene.add(oceanMesh, shardsMesh);
    this.disposableGeometries.push(shardsGeom, oceanGeom);
    this.disposableMaterials.push(shardsMat, oceanMat);

    // 3. Shared Collision-Free Battle Stage Plazas + GPU-Driven Instanced Monuments
    const stages = computeDomainStages(geoField);
    const tierBudget = getTierBudget(this.qualityTier);
    this.monuments = buildInstancedMonuments(
      geoField,
      this.sharedUniforms,
      tierBudget.monumentDensity,
      stages
    );

    // 4. Orbital Celestial Skull Moon (#42 Knowhere)
    this.knowhereMoon = new KnowhereMoon(this.sharedUniforms);

    // 5. 3D Faction & Neighbor Bezier Arcs
    this.factionArcs = new FactionArcs3D(this.sharedUniforms);
    this.factionArcs.setFilterState(
      this.currentFactionFilter,
      this.domainState.selectedId,
      this.globeCam.flat
    );

    this.scene.add(this.monuments.group, this.knowhereMoon.mesh, this.factionArcs.lineSegments);

    // 6. Streaming 12-Bone Character Battle Diorama Pool (hydrates ONLY the active zoomed-in domain)
    this.actorPool = new ActorScenePool(geoField, this.sharedUniforms, stages);
    this.scene.add(this.actorPool.group);

    this.domainState.assembled = true;
    this.isReady = true;
    this.callbacks.onReady?.();
    this.wake();
  }

  public setQualityTier(tier: QualityTier): void {
    if (this.qualityTier === tier) return;
    this.qualityTier = tier;
    this.frameMonitor.setTier(tier);
    const budget = getTierBudget(tier);
    this.sharedUniforms.uMicroEnabled.value = budget.enableMicroDetail ? 1 : 0;
    this.resize();
    this.wake();
  }

  public setPlanetLook(look: PlanetLook): void {
    this.sharedUniforms.uLook.value = lookToFloat(look);
    this.wake();
  }

  public setFlatMode(flat: boolean): void {
    this.globeCam.setFlatTarget(flat);
    this.wake();
  }

  public setAutoSpin(enabled: boolean): void {
    this.globeCam.autoSpin = enabled;
    if (enabled) this.wake();
  }

  public setOpenedDomains(opened: ReadonlySet<number>, instant = false): void {
    this.domainState.setOpenedDomains(opened, instant);
    this.wake();
  }

  public setSelectedDomain(domainId: number, fly = true, sceneCloseup = false): void {
    this.domainState.selectedId = domainId;
    this.sceneCloseup = sceneCloseup;
    this.factionArcs?.setFilterState(this.currentFactionFilter, domainId, this.globeCam.flat);
    if (fly && domainId > 0) {
      if (sceneCloseup && this.actorPool) {
        const stageTarget = this.actorPool.getStageCameraTarget(domainId);
        if (stageTarget) {
          this.globeCam.flyTo(stageTarget, 1.35);
          this.wake();
          return;
        }
      }
      const dom = DOMAIN_BY_ID.get(domainId);
      if (dom) {
        const targetZoom = sceneCloseup
          ? Math.min(1.42, Math.max(1.02, 1.28 - dom.outerRadius * 0.45))
          : dom.id === 42
            ? 0.72
            : Math.max(0.46, Math.min(0.88, 0.96 - dom.outerRadius * 0.85));
        this.globeCam.flyTo(
          {
            lon: dom.lon,
            lat: THREE.MathUtils.clamp(dom.lat + (sceneCloseup ? 1.5 : 0), -76, 78),
            zoom: targetZoom,
            alt: dom.id === 42 ? 0.36 : 0,
          },
          sceneCloseup ? 1.35 : 1.5
        );
      }
    } else if (fly && domainId === 0) {
      this.globeCam.flyTo({ zoom: Math.min(this.globeCam.view.zoom, 0.18), alt: 0 }, 1.1);
    }
    this.wake();
  }

  public setFactionFilter(faction: FactionFilter): void {
    if (this.currentFactionFilter === faction) return;
    this.currentFactionFilter = faction;
    this.factionArcs?.setFilterState(faction, this.domainState.selectedId, this.globeCam.flat);
    this.wake();
  }

  public setHoveredDomain(domainId: number): void {
    if (this.domainState.hoveredId === domainId) return;
    this.domainState.hoveredId = domainId;
    this.wake();
  }

  public setInsets(insets: Partial<ViewportInsets>): void {
    Object.assign(this.globeCam.targetInsets, insets);
    this.wake();
  }

  public pickDomainAtClient(clientX: number, clientY: number): number {
    if (!this.geoField) return 0;
    const rect = this.host.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;

    // Check Knowhere (#42) screen hit radius first
    const moonProj = this.projectDomainToScreen(42);
    if (moonProj.visible && Math.hypot(moonProj.x - lx, moonProj.y - ly) < 26 + this.globeCam.view.zoom * 48) {
      return 42;
    }

    const lonLat = this.globeCam.pickLonLat(lx, ly);
    if (!lonLat) return 0;
    return this.geoField.domainAt(lonLat[0], lonLat[1]);
  }

  public projectDomainToScreen(domainId: number): ScreenProjection {
    const dom = DOMAIN_BY_ID.get(domainId);
    if (!dom) return { x: 0, y: 0, visible: false };

    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    if (domainId === 42 && this.knowhereMoon) {
      this._projFrame.position.copy(this.knowhereMoon.mesh.position);
      this._projFrame.up.copy(this.knowhereMoon.mesh.position).normalize();
    } else {
      const rad = domainId === 42 ? KNOWHERE_ORBIT.baseRadius : 1.03 + this.domainState.getLiftOffset(domainId);
      placeOnBattleworld(dom.lon, dom.lat, rad, this.globeCam.flat, this._projFrame);
    }

    const cam = this.globeCam.camera;
    let visible = this.globeCam.flat > 0.55;
    if (!visible) {
      if (domainId === 42) {
        // Occlusion check behind main planet sphere
        this._rayTmp.copy(this._projFrame.position).sub(cam.position);
        const distToMoon = this._rayTmp.length();
        this._occludeRay.set(cam.position, this._rayTmp.normalize());
        const hit = this._occludeRay.intersectSphere(this._occludeSphere, this._projVec);
        visible = !hit || hit.distanceTo(cam.position) >= distToMoon;
      } else {
        this._rayTmp.copy(cam.position).sub(this._projFrame.position).normalize();
        visible = this._projFrame.up.dot(this._rayTmp) > 0.28;
      }
    }

    this._projVec.copy(this._projFrame.position).project(cam);
    return {
      x: ((this._projVec.x + 1) * 0.5) * w,
      y: ((1 - this._projVec.y) * 0.5) * h,
      visible: visible && this._projVec.z < 1,
    };
  }

  public getProjectedActorTags(): ProjectedActorTag[] {
    if (!this.actorPool) return [];
    const activeId = this.actorPool.getDiagnostics().activeDomainId;
    if (activeId <= 0) return [];
    return this.actorPool.projectActiveActorTags({
      camera: this.globeCam.camera,
      viewportWidth: this.host.clientWidth || 1,
      viewportHeight: this.host.clientHeight || 1,
      flatMix: this.globeCam.flat,
      domainLiftOffset: this.domainState.getLiftOffset(activeId),
      moonMatrixWorld: this.knowhereMoon?.mesh.matrixWorld ?? null,
      moonScale: this.knowhereMoon?.mesh.scale.x ?? 0.085,
    });
  }

  public resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    const dpr = resolveEffectivePixelRatio(
      this.qualityTier,
      typeof window !== 'undefined' ? window.devicePixelRatio : 1
    );
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.globeCam.resize(w, h);
  }

  /**
   * Wakes the On-Demand Render Loop if currently sleeping at 0% GPU.
   */
  public wake(): void {
    if (this.disposed) return;
    this.pendingWake = true;
    if (!this.rafId) {
      this.lastTimestamp = performance.now();
      this.rafId = requestAnimationFrame(this._tick);
    }
  }

  public stopLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private readonly _tick = (now: number): void => {
    if (this.disposed) return;
    const rawMs = now - this.lastTimestamp;
    const dt = Math.min(0.05, Math.max(0.001, rawMs / 1000));
    this.lastTimestamp = now;
    const reduced = Boolean(this.reducedMotionQuery?.matches);
    if (!reduced) {
      this.elapsedTime += dt;
    }

    this.pendingWake = false;

    const camMoving = this.globeCam.update(dt);
    const { dirtyTexture, isAnimating: stateAnimating } = this.domainState.update(dt, reduced);
    if (dirtyTexture) {
      this.stateTexture.needsUpdate = true;
    }

    // Update lighting uniforms relative to camera & surface zoom
    const cam = this.globeCam.camera;
    cam.matrixWorld.extractBasis(this._camRight, this._camUp, this._camBack);
    const zoomMix = THREE.MathUtils.smoothstep(this.globeCam.view.zoom, 0.12, 0.62);
    const isCine = this.sharedUniforms.uLook.value === 1;

    const viewKey = this.sharedUniforms.uKey.value as THREE.Vector3;
    viewKey
      .set(0, 0, 0)
      .addScaledVector(this._camRight, isCine ? -0.78 : -0.62)
      .addScaledVector(this._camUp, 0.58)
      .addScaledVector(this._camBack, isCine ? 0.18 : 0.52)
      .normalize()
      .multiplyScalar(1 - zoomMix);

    this._localSun
      .set(0, 0, 0)
      .addScaledVector(this.globeCam.surfaceEast, -0.66)
      .addScaledVector(this.globeCam.surfaceNorth, 0.25)
      .addScaledVector(this.globeCam.surfaceUp, 0.62)
      .normalize();

    viewKey.addScaledVector(this._localSun, zoomMix).normalize();

    (this.sharedUniforms.uFill.value as THREE.Vector3)
      .set(0, 0, 0)
      .addScaledVector(this._camRight, 0.8)
      .addScaledVector(this._camUp, -0.3)
      .addScaledVector(this._camBack, 0.4)
      .normalize();

    (this.sharedUniforms.uSky.value as THREE.Vector3)
      .set(0, 0, 0)
      .addScaledVector(this._camUp, 0.8)
      .addScaledVector(this._camBack, 0.6)
      .normalize()
      .lerp(this.globeCam.surfaceUp, zoomMix)
      .normalize();

    (this.sharedUniforms.uEye.value as THREE.Vector3).copy(cam.position);
    this.sharedUniforms.uFlat.value = this.globeCam.flat;
    this.sharedUniforms.uTime.value = this.elapsedTime;
    this.sharedUniforms.uDetail.value = THREE.MathUtils.smoothstep(this.globeCam.view.zoom, 0.1, 0.72);
    (this.sharedUniforms.uFog.value as THREE.Vector2).set(zoomMix * 1.1, this.globeCam.distance * 1.06);

    if (this.skyMat) {
      (this.skyMat.uniforms.uInvProjView.value as THREE.Matrix4).multiplyMatrices(
        cam.matrixWorld,
        cam.projectionMatrixInverse
      );
    }

    let subAnimating = false;
    if (this.knowhereMoon) {
      if (
        this.knowhereMoon.update({
          dt,
          elapsed: this.elapsedTime,
          flatMix: this.globeCam.flat,
          cameraQuat: cam.quaternion,
          firedProgress: this.domainState.getFiredProgress(42),
          selected: this.domainState.selectedId === 42,
          hovered: this.domainState.hoveredId === 42,
          reducedMotion: reduced,
        })
      ) {
        subAnimating = true;
      }
    }
    this.factionArcs?.syncFlatMorph(this.globeCam.flat);

    if (this.actorPool) {
      const actorsAnimating = this.actorPool.update({
        dt,
        reducedMotion: reduced,
        cameraLon: this.globeCam.view.lon,
        cameraLat: this.globeCam.view.lat,
        cameraZoom: this.globeCam.view.zoom,
        selectedDomainId: this.domainState.selectedId,
        isSceneCloseup: this.sceneCloseup,
        openedDomains: this.domainState.getOpenedSet(),
        planetLookFloat: this.sharedUniforms.uLook.value as number,
        moonMatrixWorld: this.knowhereMoon?.mesh.matrixWorld ?? null,
      });
      if (actorsAnimating) subAnimating = true;
    }

    for (const updater of this.subUpdaters) {
      if (updater(dt, this.elapsedTime)) subAnimating = true;
    }

    this.renderer.render(this.scene, cam);

    // Adaptive FPS downgrade check
    const downgraded = this.frameMonitor.recordFrame(rawMs);
    if (downgraded && downgraded !== this.qualityTier) {
      this.setQualityTier(downgraded);
      this.callbacks.onTierDowngrade?.(downgraded);
    }

    this.callbacks.onFrameUpdate?.();
    for (const listener of this.frameListeners) {
      listener();
    }

    // True On-Demand Sleep: if camera, domain seals, sub-systems and pending wake are all idle, pause rAF!
    const shouldKeepRunning = camMoving || stateAnimating || subAnimating || this.pendingWake;
    if (shouldKeepRunning) {
      this.rafId = requestAnimationFrame(this._tick);
    } else {
      this.rafId = 0;
    }
  };

  public isLoopActive(): boolean {
    return this.rafId !== 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.globeCam.detachDom();

    this.stateTexture.dispose();
    this.coastTexture?.dispose();
    this.monuments?.dispose();
    this.knowhereMoon?.dispose();
    this.factionArcs?.dispose();
    this.actorPool?.dispose();
    this.monuments = null;
    this.knowhereMoon = null;
    this.factionArcs = null;
    this.actorPool = null;
    this.frameListeners.clear();
    for (const t of this.loadedTextures) t.dispose();
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    this.loadedTextures = [];
    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.subUpdaters.clear();

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
