import * as THREE from 'three';
import { DOMAINS } from '../data/domains';
import {
  type ActorAppearance,
  type ActorMaterialKind,
  DOMAIN_SCENES,
  type DomainSceneBlueprint,
} from '../data/domainScenes';
import type { DecodedGeoField } from './GeoFieldLoader';
import {
  DEG2RAD,
  ELEVATION_SCALE,
  FLAT_HALF_H,
  FLAT_HALF_W,
  placeOnBattleworld,
  RAD2DEG,
  type SurfaceFrame,
} from './GlobeProjection';
import {
  angularDistanceRad,
  extractHeroLandmarkObstacles,
  shieldLatAtLon,
  type StageClearingZone,
} from './InstancedMonuments';
import { KNOWHERE_ORBIT } from './KnowhereMoon';

export const BONE_COUNT = 12;
export const BONE_TEX_WIDTH = 37; // 12 bones * 3 rows (36) + 1 anchor texel (col 36)
export const MAX_ACTIVE_ACTORS = 8; // Max cast size across all 42 scenes is 6; 8 gives headroom in 4.7 KB!

const B_TORSO = 0;
const B_HEAD = 1;
const B_ARM_L = 2;
const B_ARM_R = 3;
const B_LEG_L = 4;
const B_LEG_R = 5;
const B_CAPE = 6;
const B_FX = 7;
const B_FOREARM_L = 8;
const B_FOREARM_R = 9;
const B_SHIN_L = 10;
const B_SHIN_R = 11;

// Pose channel indices (18 degrees of freedom per character)
const P_LEAN = 0;
const P_TWIST = 1;
const P_NOD = 2;
const P_TURN = 3;
const P_ARM_L_PITCH = 4;
const P_ARM_L_OUT = 5;
const P_ELBOW_L = 6;
const P_ARM_R_PITCH = 7;
const P_ARM_R_OUT = 8;
const P_ELBOW_R = 9;
const P_HIP_L = 10;
const P_HIP_R = 11;
const P_KNEE_L = 12;
const P_KNEE_R = 13;
const P_BOB = 14;
const P_FALL = 15;
const P_CAPE = 16;
const POSE_CHANNELS = 18;

const HALF_PI = Math.PI / 2;

export type PartShapeKind =
  | 'box'
  | 'cyl'
  | 'cone'
  | 'pyr'
  | 'dome'
  | 'blob'
  | 'leaf'
  | 'ring'
  | 'limb'
  | 'torso';

interface ShapeTemplate {
  positions: Float32Array;
  normals: Float32Array;
  vertexCount: number;
}

const MAT_ID: Record<ActorMaterialKind | 'porcelain' | 'planks', number> = {
  rock: 0,
  porcelain: 5,
  planks: 6,
  metal: 9,
  hide: 11,
  cloth: 13,
  crystal: 14,
  plaster: 15,
};

let cachedTemplates: Record<PartShapeKind, ShapeTemplate> | null = null;

function extractTemplate(geom: THREE.BufferGeometry, computeNormals = true): ShapeTemplate {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  if (computeNormals || !nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals();
  }
  const posAttr = nonIdx.getAttribute('position');
  const normAttr = nonIdx.getAttribute('normal');
  const positions = new Float32Array(posAttr.array as ArrayLike<number>);
  const normals = new Float32Array(normAttr.array as ArrayLike<number>);
  nonIdx.dispose();
  if (nonIdx !== geom) geom.dispose();
  return {
    positions,
    normals,
    vertexCount: posAttr.count,
  };
}

function createDeformedBlob(detail: number, amp: number, freq: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k =
      1 +
      amp *
        (Math.sin(v.x * freq + 1.3) * Math.sin(v.y * freq * 1.3 + 0.4) +
          0.6 * Math.sin(v.z * freq * 1.9 + v.x * freq));
    pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  g.translate(0, 0, 0.5);
  return g;
}

function getShapeTemplates(): Record<PartShapeKind, ShapeTemplate> {
  if (cachedTemplates) return cachedTemplates;

  const liftRotX = (g: THREE.BufferGeometry, z = 0) => g.rotateX(HALF_PI).translate(0, 0, z);

  const limbPoints = [
    [0, 0],
    [0.32, 0.03],
    [0.43, 0.12],
    [0.46, 0.35],
    [0.5, 0.66],
    [0.45, 0.88],
    [0.28, 0.98],
    [0, 1],
  ].map(([x, y]) => new THREE.Vector2(x, y));

  const torsoPoints = [
    [0, 0],
    [0.38, 0],
    [0.41, 0.1],
    [0.36, 0.3],
    [0.43, 0.55],
    [0.5, 0.78],
    [0.42, 0.93],
    [0.17, 1],
    [0, 1],
  ].map(([x, y]) => new THREE.Vector2(x, y));

  cachedTemplates = {
    box: extractTemplate(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)),
    cyl: extractTemplate(liftRotX(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), 0.5)),
    cone: extractTemplate(liftRotX(new THREE.ConeGeometry(0.5, 1, 10, 1, true), 0.5)),
    pyr: extractTemplate(
      liftRotX(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), 0.5)
    ),
    dome: extractTemplate(
      liftRotX(new THREE.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, HALF_PI)).scale(1, 1, 2)
    ),
    blob: extractTemplate(new THREE.IcosahedronGeometry(0.5, 1).translate(0, 0, 0.5)),
    leaf: extractTemplate(createDeformedBlob(1, 0.18, 11), false),
    ring: extractTemplate(new THREE.TorusGeometry(0.44, 0.06, 6, 20)),
    limb: extractTemplate(liftRotX(new THREE.LatheGeometry(limbPoints, 8))),
    torso: extractTemplate(liftRotX(new THREE.LatheGeometry(torsoPoints, 12))),
  };
  return cachedTemplates;
}

interface PartOpt {
  rx?: number;
  ry?: number;
  rz?: number;
  glow?: number;
  mat?: number;
}

type PartEmitter = (
  bone: number,
  shape: PartShapeKind,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  hexColor: string,
  opt?: PartOpt
) => void;

interface RigDefinition {
  pivots: readonly (readonly [number, number, number])[];
  emitParts: (emit: PartEmitter) => void;
}

function emitAttackFxGeometry(emit: PartEmitter, look: ActorAppearance): void {
  const fxHex = look.fx ?? '#ffe2a0';
  const atk = look.atk ?? 'punch';
  const glowOpt: PartOpt = { glow: 1, mat: MAT_ID.crystal };

  if (atk === 'beam') {
    emit(B_FX, 'cyl', 0, 0, 0, 0.05, 0.05, 1.0, fxHex, { rx: HALF_PI, ...glowOpt });
    emit(B_FX, 'cyl', 0, 0, 0, 0.022, 0.022, 1.0, '#ffffff', { rx: HALF_PI, ...glowOpt });
  } else if (atk === 'orb') {
    emit(B_FX, 'blob', 0, 0, -0.06, 0.12, 0.12, 0.12, fxHex, glowOpt);
    emit(B_FX, 'cone', 0, 0, 0, 0.1, 0.1, 0.3, fxHex, { rx: -HALF_PI, ...glowOpt });
  } else {
    for (let i = 0; i < 7; i++) {
      emit(B_FX, 'cone', 0, 0, 0, 0.05, 0.05, 0.24, fxHex, {
        ry: (i * Math.PI * 2) / 7,
        rx: 0.3,
        ...glowOpt,
      });
    }
  }
}

function buildHumanoidRig(look: ActorAppearance): RigDefinition {
  const build = look.build ?? 'man';
  const isBulk = build === 'bulk';
  const isKid = build === 'kid';
  const isWoman = build === 'woman';

  const torsoW = isBulk ? 0.46 : isWoman ? 0.27 : isKid ? 0.3 : 0.33;
  const limbW = isBulk ? 0.145 : isWoman ? 0.078 : 0.092;
  const headScale = isKid ? 1.42 : isBulk ? 0.86 : 1.06;
  const neckZ = isKid ? 0.66 : 0.765;
  const hipZ = isKid ? 0.36 : 0.45;
  const kneeZ = hipZ * 0.54;
  const shoulderZ = neckZ - 0.045;
  const elbowZ = shoulderZ - (isBulk ? 0.19 : 0.165) * (isKid ? 0.8 : 1);
  const wristZ = elbowZ - (isBulk ? 0.17 : 0.145) * (isKid ? 0.8 : 1);
  const shoulderX = torsoW / 2 + limbW * 0.22;
  const hipX = isBulk ? 0.105 : 0.066;

  const skin = look.skin ?? '#e2ad88';
  const legs = look.legs ?? look.suit;
  const arms = look.arms ?? look.suit;
  const boots = look.boots ?? legs;
  const gloves = look.gloves ?? skin;

  const suitMat: PartOpt = { mat: MAT_ID[look.mat ?? 'cloth'] };
  const skinMat: PartOpt = {
    mat:
      look.mat === 'rock' || look.mat === 'metal' || look.mat === 'crystal'
        ? suitMat.mat
        : MAT_ID.porcelain,
  };
  const matFor = (col: string): PartOpt => (col === skin ? skinMat : suitMat);

  return {
    pivots: [
      [0, 0, hipZ],
      [0, 0.01, neckZ],
      [shoulderX, 0, shoulderZ],
      [-shoulderX, 0, shoulderZ],
      [hipX, 0, hipZ],
      [-hipX, 0, hipZ],
      [0, torsoW * 0.27, neckZ - 0.03],
      [0, 0, 0],
      [shoulderX, 0, elbowZ],
      [-shoulderX, 0, elbowZ],
      [hipX, 0, kneeZ],
      [-hipX, 0, kneeZ],
    ],
    emitParts: (emit) => {
      const headPart = (
        shape: PartShapeKind,
        x: number,
        y: number,
        z: number,
        w: number,
        d: number,
        h: number,
        col: string,
        opt?: PartOpt
      ) =>
        emit(
          B_HEAD,
          shape,
          x * headScale,
          y * headScale,
          neckZ + (z - 0.765) * headScale,
          w * headScale,
          d * headScale,
          h * headScale,
          col,
          opt
        );

      // Torso, pelvis, belt, neck, chest emblem
      emit(B_TORSO, 'torso', 0, 0, hipZ - 0.01, torsoW, torsoW * 0.62, neckZ - hipZ + 0.03, look.suit, matFor(look.suit));
      emit(B_TORSO, 'blob', 0, 0, hipZ - 0.07, torsoW * (isWoman ? 0.86 : 0.74), torsoW * 0.54, 0.16, legs, matFor(legs));
      emit(B_TORSO, 'cyl', 0, 0, hipZ + 0.035, torsoW * 0.77, torsoW * 0.485, 0.032, look.belt ?? '#4a3a2c', {
        mat: look.belt ? MAT_ID.metal : MAT_ID.hide,
      });
      emit(B_TORSO, 'limb', 0, 0, neckZ - 0.03, 0.09 * headScale, 0.09 * headScale, 0.09, look.mask ?? skin, skinMat);

      if (look.stripe) {
        emit(B_TORSO, 'cyl', 0, 0, hipZ + (neckZ - hipZ) * 0.56, torsoW * 0.955, torsoW * 0.6, 0.05, look.stripe, suitMat);
      }
      if (look.chest) {
        emit(B_TORSO, 'blob', 0, -torsoW * 0.27, hipZ + (neckZ - hipZ) * 0.62, 0.07, 0.04, 0.07, look.chest, {
          glow: 0.9,
        });
      }

      // Arms, forearms, hands, thighs, shins, boots, shoulder pads
      const sides: readonly [number, number, number, number, number][] = [
        [1, B_ARM_L, B_FOREARM_L, B_LEG_L, B_SHIN_L],
        [-1, B_ARM_R, B_FOREARM_R, B_LEG_R, B_SHIN_R],
      ];
      for (const [sgn, bArm, bFore, bLeg, bShin] of sides) {
        emit(bArm, 'blob', sgn * shoulderX, 0, shoulderZ - limbW * 0.72, limbW * 1.38, limbW * 1.38, limbW * 1.3, arms, matFor(arms));
        emit(bArm, 'limb', sgn * shoulderX, 0, elbowZ - 0.015, limbW, limbW, shoulderZ - elbowZ + 0.03, arms, matFor(arms));
        emit(
          bFore,
          'limb',
          sgn * shoulderX,
          0,
          wristZ,
          limbW * 0.96,
          limbW * 0.96,
          elbowZ - wristZ + 0.025,
          look.gloves ? gloves : arms,
          look.gloves ? suitMat : matFor(arms)
        );
        emit(
          bFore,
          'blob',
          sgn * shoulderX,
          -0.008,
          wristZ - limbW * 0.75,
          limbW * 0.95,
          limbW * 1.05,
          limbW * 1.1,
          gloves,
          look.gloves ? suitMat : skinMat
        );

        const legW = limbW * (isBulk ? 1.05 : 1.26);
        emit(bLeg, 'limb', sgn * hipX, 0, kneeZ - 0.02, legW, legW, hipZ - kneeZ + 0.05, legs, matFor(legs));
        emit(bShin, 'limb', sgn * hipX, 0.004, 0.045, legW * 0.88, legW * 0.88, kneeZ - 0.02, legs, matFor(legs));
        emit(bShin, 'limb', sgn * hipX, 0.004, 0.03, legW * 0.96, legW * 0.96, kneeZ * 0.66, boots, suitMat);
        emit(bShin, 'blob', sgn * hipX, -0.034, -0.004, legW * 0.98, legW * 1.85, 0.075, boots, suitMat);

        if (look.pads) {
          emit(B_TORSO, 'dome', sgn * shoulderX, 0, shoulderZ, limbW * 1.9, limbW * 1.9, limbW * 0.75, look.pads, {
            ry: sgn * 0.35,
            mat: MAT_ID.metal,
          });
        }
      }

      if (look.coat) {
        emit(B_TORSO, 'cone', 0, 0.012, hipZ * 0.42, torsoW * 1.32, torsoW * 1.08, hipZ * 1.28, look.coat, {
          mat: MAT_ID.cloth,
        });
      }

      // Head, face, eyes, hair, hood, helmets & crowns
      const faceCol = look.mask ?? skin;
      headPart('blob', 0, 0, 0.758, 0.168, 0.19, 0.222, faceCol, look.mask ? suitMat : skinMat);
      if (look.mask && look.skin) {
        headPart('blob', 0, -0.036, 0.762, 0.128, 0.122, 0.07, skin, skinMat);
      }
      for (const sgn of [-1, 1]) {
        if (look.eyes) {
          headPart('blob', sgn * 0.04, -0.079, 0.853, look.mask ? 0.056 : 0.04, 0.026, look.mask ? 0.04 : 0.026, look.eyes, {
            glow: 0.75,
            ry: sgn * -0.3,
          });
        } else {
          headPart('blob', sgn * 0.037, -0.08, 0.855, 0.034, 0.02, 0.024, '#f4efe6', { mat: MAT_ID.porcelain });
          headPart('blob', sgn * 0.036, -0.088, 0.858, 0.016, 0.014, 0.018, '#1c1613', { mat: MAT_ID.porcelain });
        }
      }

      if (look.snout) {
        headPart('blob', 0, -0.1, 0.782, 0.1, 0.15, 0.085, look.snout, skinMat);
      }
      if (look.beard) {
        headPart('blob', 0, -0.047, 0.738, 0.135, 0.104, 0.095, look.beard, { mat: MAT_ID.hide });
      }

      if (look.hair) {
        const [style, hairCol] = look.hair;
        const hairMat: PartOpt = { mat: MAT_ID.hide };
        if (style === 'mohawk') {
          for (let i = 0; i < 5; i++) {
            headPart('cone', 0, -0.06 + i * 0.04, 0.94, 0.04, 0.05, 0.12, hairCol, { rx: -0.2 - i * 0.12, ...hairMat });
          }
        } else {
          headPart('leaf', 0, 0.018, 0.868, 0.192, 0.2, 0.135, hairCol, hairMat);
          headPart('blob', 0, 0.048, 0.795, 0.184, 0.14, 0.17, hairCol, hairMat);
          if (style === 'bob') {
            for (const sgn of [-1, 1]) headPart('blob', sgn * 0.074, 0.018, 0.768, 0.07, 0.14, 0.18, hairCol, hairMat);
          } else if (style === 'long') {
            headPart('blob', 0, 0.082, 0.6, 0.2, 0.09, 0.34, hairCol, hairMat);
            for (const sgn of [-1, 1]) headPart('blob', sgn * 0.076, 0.03, 0.66, 0.064, 0.1, 0.27, hairCol, hairMat);
          } else if (style === 'bun') {
            headPart('blob', 0, 0.085, 0.93, 0.085, 0.085, 0.085, hairCol, hairMat);
          }
        }
      }

      if (look.hood) {
        headPart('dome', 0, 0.026, 0.862, 0.232, 0.244, 0.142, look.hood, { mat: MAT_ID.cloth });
        headPart('blob', 0, 0.06, 0.752, 0.236, 0.17, 0.235, look.hood, { mat: MAT_ID.cloth });
      }

      if (look.hat) {
        const [hatStyle, hatCol] = look.hat;
        const metalOpt: PartOpt = { mat: MAT_ID.metal };
        const hideOpt: PartOpt = { mat: MAT_ID.hide };
        if (hatStyle === 'cowboy' || hatStyle === 'fedora') {
          const brim = hatStyle === 'cowboy' ? 0.37 : 0.29;
          headPart('cyl', 0, 0, 0.922, brim, brim * 0.94, 0.014, hatCol, hideOpt);
          headPart('torso', 0, 0, 0.925, 0.2, 0.215, 0.115, hatCol, hideOpt);
        } else if (hatStyle === 'cap') {
          headPart('dome', 0, 0.01, 0.9, 0.2, 0.216, 0.105, hatCol, hideOpt);
          headPart('blob', 0, -0.112, 0.9, 0.15, 0.11, 0.018, hatCol, hideOpt);
        } else if (hatStyle === 'crown') {
          headPart('ring', 0, 0, 0.915, 0.215, 0.225, 0.3, hatCol, { glow: 0.18, ...metalOpt });
          for (let i = 0; i < 5; i++) {
            const ang = -HALF_PI + (i - 2) * 0.58;
            headPart('cone', Math.cos(ang) * 0.094, Math.sin(ang) * 0.099, 0.92, 0.034, 0.034, i === 2 ? 0.13 : 0.08, hatCol, metalOpt);
          }
        } else if (hatStyle === 'helm' || hatStyle === 'wings') {
          headPart('dome', 0, 0.006, 0.876, 0.205, 0.224, 0.128, hatCol, metalOpt);
          for (const sgn of [-1, 1]) {
            headPart('box', sgn * 0.088, -0.012, 0.786, 0.018, 0.1, 0.12, hatCol, metalOpt);
            if (hatStyle === 'wings') {
              headPart('blob', sgn * 0.115, 0.04, 0.89, 0.016, 0.06, 0.16, '#f4f2ea', {
                rx: -0.35,
                ry: sgn * 0.16,
                mat: MAT_ID.cloth,
              });
            }
          }
        } else if (hatStyle === 'horns') {
          for (const sgn of [-1, 1]) {
            headPart('cone', sgn * 0.11, -0.03, 0.94, 0.038, 0.038, 0.18, hatCol, {
              ry: sgn * -0.18,
              rx: 0.22,
              ...metalOpt,
            });
          }
        } else if (hatStyle === 'ears') {
          for (const sgn of [-1, 1]) {
            headPart('cone', sgn * 0.062, 0.012, 0.93, 0.066, 0.036, 0.1, hatCol, { ry: sgn * 0.24, ...hideOpt });
          }
        }
      }

      // Cape, tail, wings & flame aura
      if (look.cape) {
        for (let i = 0; i < 3; i++) {
          const r = i - 1;
          emit(B_CAPE, 'limb', r * torsoW * 0.36, torsoW * 0.3, neckZ - 0.02, torsoW * 0.42, 0.038, neckZ - 0.13, look.cape, {
            rx: Math.PI,
            ry: r * -0.1,
            mat: MAT_ID.cloth,
          });
        }
        emit(B_CAPE, 'blob', 0, torsoW * 0.2, neckZ - 0.065, torsoW * 0.96, torsoW * 0.42, 0.075, look.cape, {
          mat: MAT_ID.cloth,
        });
      }

      if (look.tail) {
        emit(B_CAPE, 'limb', 0, torsoW * 0.2, hipZ - 0.03, 0.055, 0.055, 0.32, look.tail, { rx: -2.0, ...skinMat });
      }

      if (look.wings) {
        for (const sgn of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            emit(
              B_TORSO,
              'blob',
              sgn * (torsoW * 0.3 + 0.08 + i * 0.06),
              torsoW * 0.34,
              neckZ - 0.12 - i * 0.04,
              0.07,
              0.02,
              0.42 - i * 0.07,
              look.wings,
              { ry: sgn * (0.55 + i * 0.28), mat: MAT_ID.cloth }
            );
          }
        }
      }

      if (look.flame) {
        for (let i = 0; i < 6; i++) {
          const ang = i * 2.4;
          emit(i < 3 ? B_HEAD : B_TORSO, 'cone', Math.cos(ang) * (i < 3 ? 0.05 : torsoW * 0.42), Math.sin(ang) * 0.06, i < 3 ? neckZ + 0.17 : neckZ - 0.06, 0.07, 0.07, 0.18, look.flame, {
            glow: 0.85,
          });
        }
      }

      // Shield on Left Forearm
      if (look.shield) {
        const sx = shoulderX + limbW * 0.62;
        const sz = (elbowZ + wristZ) * 0.5;
        const shOpt: PartOpt = { ry: HALF_PI, mat: MAT_ID.metal };
        emit(B_FOREARM_L, 'cyl', sx, 0, sz, 0.31, 0.31, 0.024, look.shield, shOpt);
        emit(B_FOREARM_L, 'ring', sx + 0.016, 0, sz, 0.34, 0.34, 0.22, '#d8dcde', shOpt);
      }

      // Held Weapon on Right Forearm
      if (look.hold) {
        const [weapon, wCol] = look.hold;
        const wx = -shoulderX;
        const wz = wristZ - limbW * 0.25;
        const woodOpt: PartOpt = { rx: HALF_PI, mat: MAT_ID.planks };
        const steelOpt: PartOpt = { rx: HALF_PI, mat: MAT_ID.metal };
        const wPart = (
          shape: PartShapeKind,
          dx: number,
          dy: number,
          dz: number,
          w: number,
          d: number,
          h: number,
          col: string,
          opt?: PartOpt
        ) => emit(B_FOREARM_R, shape, wx + dx, dy, wz + dz, w, d, h, col, opt);

        if (weapon === 'hammer') {
          wPart('cyl', 0, 0.06, 0, 0.028, 0.028, 0.36, '#6a4a30', woodOpt);
          wPart('box', 0, -0.33, -0.055, 0.2, 0.115, 0.115, wCol, { mat: MAT_ID.metal });
        } else if (weapon === 'axe') {
          wPart('cyl', 0, 0.08, 0, 0.026, 0.026, 0.42, '#6a4a30', woodOpt);
          wPart('pyr', 0, -0.29, 0.13, 0.03, 0.17, 0.14, wCol, { rx: Math.PI, mat: MAT_ID.metal });
        } else if (weapon === 'sword') {
          wPart('cyl', 0, 0.05, 0, 0.026, 0.026, 0.11, '#4a3426', woodOpt);
          wPart('box', 0, -0.055, -0.012, 0.13, 0.024, 0.024, '#d9a83a', { mat: MAT_ID.metal });
          wPart('box', 0, -0.07, 0, 0.014, 0.046, 0.46, wCol, { ...steelOpt, glow: 0.2 });
        } else if (weapon === 'staff' || weapon === 'spear') {
          wPart('cyl', 0, 0.36, 0, 0.026, 0.026, 0.84, weapon === 'staff' ? wCol : '#7a5434', woodOpt);
          if (weapon === 'spear') {
            wPart('cone', 0, -0.47, 0, 0.055, 0.03, 0.16, wCol, steelOpt);
          } else {
            wPart('blob', 0, -0.5, -0.035, 0.07, 0.07, 0.07, wCol, { glow: 0.45, mat: MAT_ID.metal });
          }
        } else if (weapon === 'gun') {
          wPart('box', 0, -0.06, 0, 0.034, 0.17, 0.05, wCol, { mat: MAT_ID.metal });
          wPart('cyl', 0, -0.13, 0.034, 0.028, 0.028, 0.15, wCol, steelOpt);
        } else if (weapon === 'bow') {
          for (const sgn of [-1, 1]) {
            wPart('limb', 0, -0.05, 0, 0.026, 0.03, 0.27, wCol, {
              rx: sgn > 0 ? -0.34 : Math.PI + 0.34,
              mat: MAT_ID.planks,
            });
          }
        } else if (weapon === 'claws') {
          for (const [bFore, sgn] of [
            [B_FOREARM_R, -1],
            [B_FOREARM_L, 1],
          ] as const) {
            for (let k = -1; k <= 1; k++) {
              emit(bFore, 'cone', sgn * shoulderX + k * 0.022, -0.02, wristZ - limbW * 0.2, 0.014, 0.02, 0.2, wCol, {
                rx: 2.5,
                mat: MAT_ID.metal,
              });
            }
          }
        }
      }

      emitAttackFxGeometry(emit, look);
    },
  };
}

function buildDinoRig(look: ActorAppearance): RigDefinition {
  const skin = look.suit;
  const hide: PartOpt = { mat: MAT_ID.hide };
  return {
    pivots: [
      [0, 0, 0.45],
      [0, -0.2, 0.68],
      [0.12, -0.2, 0.55],
      [-0.12, -0.2, 0.55],
      [0.13, 0.02, 0.42],
      [-0.13, 0.02, 0.42],
      [0, 0.2, 0.45],
      [0, 0, 0],
      [0.12, -0.24, 0.46],
      [-0.12, -0.24, 0.46],
      [0.14, 0.02, 0.22],
      [-0.14, 0.02, 0.22],
    ],
    emitParts: (emit) => {
      emit(B_TORSO, 'blob', 0, 0.04, 0.3, 0.32, 0.56, 0.36, skin, { rx: 0.35, ...hide });
      emit(B_TORSO, 'blob', 0, -0.15, 0.44, 0.24, 0.3, 0.34, skin, { rx: -0.3, ...hide });
      emit(B_HEAD, 'blob', 0, -0.27, 0.68, 0.21, 0.3, 0.2, skin, hide);
      emit(B_HEAD, 'blob', 0, -0.42, 0.72, 0.16, 0.28, 0.12, skin, hide);
      for (const [sgn, bArm, bFore, bLeg, bShin] of [
        [1, B_ARM_L, B_FOREARM_L, B_LEG_L, B_SHIN_L],
        [-1, B_ARM_R, B_FOREARM_R, B_LEG_R, B_SHIN_R],
      ] as const) {
        emit(B_HEAD, 'blob', sgn * 0.085, -0.33, 0.8, 0.036, 0.05, 0.045, look.eyes ?? '#ffe04a', { glow: 0.75 });
        emit(bArm, 'limb', sgn * 0.12, -0.22, 0.45, 0.06, 0.06, 0.12, skin, hide);
        emit(bFore, 'limb', sgn * 0.12, -0.25, 0.37, 0.05, 0.05, 0.1, skin, hide);
        emit(bLeg, 'limb', sgn * 0.14, 0.02, 0.2, 0.17, 0.22, 0.28, skin, hide);
        emit(bShin, 'limb', sgn * 0.14, 0.04, 0.03, 0.09, 0.1, 0.22, skin, hide);
        emit(bShin, 'blob', sgn * 0.14, -0.03, 0, 0.12, 0.2, 0.07, skin, hide);
      }
      for (let i = 0; i < 4; i++) {
        emit(B_CAPE, 'blob', 0, 0.28 + i * 0.13, 0.36 + i * 0.015, 0.22 - i * 0.04, 0.22, 0.2 - i * 0.035, skin, hide);
      }
      emitAttackFxGeometry(emit, look);
    },
  };
}

function buildDogRig(look: ActorAppearance): RigDefinition {
  const fur = look.skin ?? '#c89a60';
  const hide: PartOpt = { mat: MAT_ID.hide };
  return {
    pivots: [
      [0, 0, 0.4],
      [0, -0.3, 0.6],
      [0.1, -0.22, 0.4],
      [-0.1, -0.22, 0.4],
      [0.1, 0.24, 0.4],
      [-0.1, 0.24, 0.4],
      [0, 0.32, 0.5],
      [0, 0, 0],
      [0.1, -0.22, 0.2],
      [-0.1, -0.22, 0.2],
      [0.1, 0.24, 0.2],
      [-0.1, 0.24, 0.2],
    ],
    emitParts: (emit) => {
      emit(B_TORSO, 'blob', 0, 0, 0.32, 0.3, 0.74, 0.32, look.suit, { mat: MAT_ID.cloth });
      emit(B_HEAD, 'blob', 0, -0.42, 0.56, 0.27, 0.3, 0.28, fur, hide);
      emit(B_HEAD, 'blob', 0, -0.58, 0.58, 0.14, 0.2, 0.13, fur, hide);
      emit(B_HEAD, 'dome', 0, -0.4, 0.74, 0.29, 0.3, 0.13, look.hat?.[1] ?? '#c23a2e', { mat: MAT_ID.metal });
      for (const [lx, ly, bUpper, bLower] of [
        [0.1, -0.22, B_ARM_L, B_FOREARM_L],
        [-0.1, -0.22, B_ARM_R, B_FOREARM_R],
        [0.1, 0.24, B_LEG_L, B_SHIN_L],
        [-0.1, 0.24, B_LEG_R, B_SHIN_R],
      ] as const) {
        emit(bUpper, 'limb', lx, ly, 0.18, 0.12, 0.13, 0.26, look.suit, { mat: MAT_ID.cloth });
        emit(bLower, 'limb', lx, ly, 0.02, 0.09, 0.09, 0.2, '#d9b04a', hide);
        emit(bLower, 'blob', lx, ly - 0.03, 0, 0.1, 0.14, 0.07, fur, hide);
      }
      emit(B_CAPE, 'limb', 0, 0.34, 0.48, 0.07, 0.07, 0.34, fur, { rx: -0.8, ...hide });
      emitAttackFxGeometry(emit, look);
    },
  };
}

function buildModokRig(look: ActorAppearance): RigDefinition {
  const skin = look.skin ?? '#e8b48e';
  const metal: PartOpt = { mat: MAT_ID.metal };
  const hide: PartOpt = { mat: MAT_ID.hide };
  return {
    pivots: [
      [0, 0, 0.3],
      [0, 0, 0.3],
      [0.3, 0, 0.42],
      [-0.3, 0, 0.42],
      [0.1, -0.06, 0.2],
      [-0.1, -0.06, 0.2],
      [0, 0.1, 0.4],
      [0, 0, 0],
      [0.32, -0.02, 0.3],
      [-0.32, -0.02, 0.3],
      [0.1, -0.12, 0.12],
      [-0.1, -0.12, 0.12],
    ],
    emitParts: (emit) => {
      emit(B_TORSO, 'dome', 0, 0, 0.3, 0.6, 0.55, 0.2, look.suit, { rx: Math.PI, ...metal });
      emit(B_TORSO, 'ring', 0, 0, 0.29, 0.68, 0.62, 0.7, '#8a9298', metal);
      emit(B_TORSO, 'cone', 0, 0, 0, 0.3, 0.3, 0.14, '#ff9a3a', { glow: 0.85 });
      emit(B_TORSO, 'blob', 0, 0.02, 0.28, 0.56, 0.48, 0.66, skin, hide);
      emit(B_TORSO, 'dome', 0, 0.045, 0.7, 0.58, 0.5, 0.27, look.suit, metal);
      emit(B_TORSO, 'blob', 0, -0.24, 0.735, 0.08, 0.05, 0.07, '#ffd070', { glow: 1.0 });
      for (const [sgn, bArm, bFore, bLeg, bShin] of [
        [1, B_ARM_L, B_FOREARM_L, B_LEG_L, B_SHIN_L],
        [-1, B_ARM_R, B_FOREARM_R, B_LEG_R, B_SHIN_R],
      ] as const) {
        emit(B_TORSO, 'blob', sgn * 0.11, -0.2, 0.61, 0.09, 0.05, 0.05, '#ffffff', { glow: 0.4 });
        emit(bArm, 'limb', sgn * 0.31, 0, 0.29, 0.09, 0.09, 0.15, look.legs ?? skin, hide);
        emit(bFore, 'limb', sgn * 0.32, -0.02, 0.17, 0.08, 0.08, 0.14, skin, hide);
        emit(bLeg, 'limb', sgn * 0.1, -0.1, 0.1, 0.1, 0.1, 0.14, look.legs ?? skin, hide);
        emit(bShin, 'blob', sgn * 0.1, -0.14, 0.03, 0.1, 0.17, 0.09, '#3a3440', hide);
      }
      emitAttackFxGeometry(emit, look);
    },
  };
}

function getRigForActor(look: ActorAppearance): RigDefinition {
  if (look.build === 'dino') return buildDinoRig(look);
  if (look.build === 'dog') return buildDogRig(look);
  if (look.build === 'head') return buildModokRig(look);
  return buildHumanoidRig(look);
}

export type DomainStagePlacement = StageClearingZone;

/**
 * Finds a flat, border-safe, AND monument-collision-free clearing inside each surface domain (1..40),
 * preferring the southern camera-facing side so iconic landmarks rise behind the characters instead of
 * occluding them; places #41 on a tower-free stretch of The Shield's upper walkway, and #42 on Knowhere's
 * open forward orbital landing plaza.
 */
export function computeDomainStages(field: DecodedGeoField): Map<number, DomainStagePlacement> {
  const stages = new Map<number, DomainStagePlacement>();
  const heroObstaclesByDomain = extractHeroLandmarkObstacles();

  for (const dom of DOMAINS) {
    if (dom.id === 42) {
      stages.set(42, {
        domainId: 42,
        lon: KNOWHERE_ORBIT.lon,
        lat: KNOWHERE_ORBIT.lat,
        scale: 0.16,
        upOffset: 0,
      });
      continue;
    }

    if (dom.id === 41) {
      const snappedLon = -178 + 8 * Math.round((dom.lon + 178) / 8);
      stages.set(41, {
        domainId: 41,
        lon: snappedLon,
        lat: shieldLatAtLon(snappedLon),
        scale: 0.019,
        // Walkable parapet top is 0.59 * 0.048 = 0.02832; 0.0292 places boots cleanly on top of the wall!
        upOffset: 0.0292,
      });
      continue;
    }

    const landmarkScale = Math.min(0.115, Math.max(0.036, dom.innerRadius * 0.46));
    const baseScale = Math.min(0.04, landmarkScale * 0.48);
    const domainObstacles = heroObstaclesByDomain.get(dom.id) ?? [];

    let bestScore = -1e12;
    let bestStage: DomainStagePlacement = {
      domainId: dom.id,
      lon: dom.lon,
      lat: Math.max(-84, dom.lat - landmarkScale * 1.65 * RAD2DEG),
      scale: baseScale * 0.5,
      upOffset: 0,
    };

    for (const shrink of [1, 0.82, 0.65, 0.5, 0.36]) {
      const s = baseScale * shrink;
      // Full combat arena radius covering [-2.15, +2.15] * s + character body radius
      const arenaRadiusRad = s * 2.35;

      for (let angDeg = 0; angDeg <= 180; angDeg += 15) {
        for (const side of angDeg === 0 || angDeg === 180 ? [1] : [-1, 1]) {
          for (const distMul of [1.25, 1.55, 1.85, 2.2, 2.55, 2.9]) {
            const radAng = (side * angDeg - 90) * DEG2RAD;
            const lat = dom.lat + Math.sin(radAng) * distMul * landmarkScale * RAD2DEG;
            if (Math.abs(lat) > 85) continue;
            const rawLon =
              dom.lon +
              (Math.cos(radAng) * distMul * landmarkScale * RAD2DEG) /
                Math.max(0.2, Math.cos(lat * DEG2RAD));
            const lon = ((((rawLon + 180) % 360) + 360) % 360) - 180;

            if (field.domainAt(lon, lat) !== dom.id) continue;

            // Check clearance against every fixed hero monument in this domain
            let minHeroClearance = 9;
            for (const obs of domainObstacles) {
              const dist = angularDistanceRad(lon, lat, obs.lonDeg, obs.latDeg);
              const clearance = dist - (obs.radiusRad + arenaRadiusRad);
              if (clearance < minHeroClearance) {
                minHeroClearance = clearance;
              }
            }

            let minEdge = 9;
            let minH = 9;
            let maxH = 0;
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2;
              const sLat = lat + Math.sin(a) * 1.45 * s * RAD2DEG;
              const sLon =
                lon + (Math.cos(a) * 2.15 * s * RAD2DEG) / Math.max(0.2, Math.cos(lat * DEG2RAD));
              const h = field.groundBilinearAt(sLon, sLat);
              const edge = field.domainAt(sLon, sLat) === dom.id ? field.edgeDistAt(sLon, sLat) : -0.04;
              if (edge < minEdge) minEdge = edge;
              if (h < minH) minH = h;
              if (h > maxH) maxH = h;
            }

            const heroPenalty = minHeroClearance < 0 ? -500 + minHeroClearance * 4000 : Math.min(minHeroClearance, 0.025) * 18;
            const borderScore = minEdge < 0 ? minEdge * 180 : Math.min(minEdge, 0.022) * 65;
            // Strongly prefer angDeg near 0 (due South of the monument) so the monument stands BEHIND the fighters!
            const cameraBackdropBonus = -(angDeg / 180) * 2.1;
            const score =
              heroPenalty +
              borderScore +
              cameraBackdropBonus -
              Math.abs(distMul - 1.65) * 0.28 -
              (maxH - minH) * 0.7 -
              (1 - shrink) * 1.15;

            if (score > bestScore) {
              bestScore = score;
              bestStage = {
                domainId: dom.id,
                lon,
                lat,
                scale: s,
                upOffset: 0,
              };
            }
          }
        }
      }
    }

    stages.set(dom.id, bestStage);
  }

  return stages;
}

interface ActiveActorInstance {
  look: ActorAppearance;
  name: string;
  row: number;
  index: number;
  pivots: readonly (readonly [number, number, number])[];
  heightScale: number;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  prevX: number;
  prevY: number;
  yaw: number;
  action: 'idle' | 'go' | 'strike' | 'back' | 'cast' | 'hurt' | 'block' | 'down';
  timer: number;
  cooldown: number;
  strikeApplied: boolean;
  foeIndex: number;
  pose: Float32Array;
  goal: Float32Array;
  phase: number;
  pace: number;
  knockX: number;
  knockY: number;
  fx: { len: number; size: number; at: number; pitch: number } | null;
}

interface HydratedTroupe {
  domainId: number;
  stage: DomainStagePlacement;
  blueprint: DomainSceneBlueprint;
  actors: ActiveActorInstance[];
  vertexCount: number;
  clock: number;
  seed: number;
  ready: boolean;
}

const ACTORS_VERTEX_SHADER = /* glsl */ `
uniform float uFlat;
uniform float uLook;
uniform float uActorDomainId;
uniform sampler2D uState;
uniform sampler2D uBones;
uniform mat4 uMoonM;
const float PI = 3.14159265359;

attribute vec4 aColorGlow;
attribute float aBone;
attribute float aRow;

varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;
flat varying float vDim;

vec4 stateOf(float id, float row) {
  return texelFetch(uState, ivec2(int(id + 0.5), int(row)), 0);
}

vec3 placeBattleworld(vec2 g, float r, out mat3 F) {
  float cl = cos(g.y), sl = sin(g.y), co = cos(g.x), so = sin(g.x);
  vec3 up = vec3(cl * so, sl, cl * co);
  vec3 e = vec3(co, 0.0, -so);
  vec3 n = vec3(-sl * so, cl, -sl * co);
  float hw = 1.0 - 0.56 * pow(min(1.0, abs(g.y) / (PI * 0.5)), 2.2);
  vec3 flatP = vec3((g.x / PI) * hw * ${FLAT_HALF_W.toFixed(4)}, (g.y / (PI * 0.5)) * ${FLAT_HALF_H.toFixed(4)}, r - 1.0);
  F = mat3(
    normalize(mix(e, vec3(1.0, 0.0, 0.0), uFlat)),
    normalize(mix(n, vec3(0.0, 1.0, 0.0), uFlat)),
    normalize(mix(up, vec3(0.0, 0.0, 1.0), uFlat))
  );
  return mix(up * r, flatP, uFlat);
}

void main() {
  int row = int(aRow + 0.5);
  int bCol = int(aBone + 0.5) * 3;
  vec4 s = stateOf(uActorDomainId, 0.0);
  vec4 anchor = texelFetch(uBones, ivec2(36, row), 0);
  vec4 v = vec4(position, 1.0);

  vec4 mA = texelFetch(uBones, ivec2(bCol, row), 0);
  vec4 mB = texelFetch(uBones, ivec2(bCol + 1, row), 0);
  vec4 mC = texelFetch(uBones, ivec2(bCol + 2, row), 0);

  vec3 skinnedP = vec3(dot(mA, v), dot(mB, v), dot(mC, v));
  vec3 skinnedN = vec3(dot(mA.xyz, normal), dot(mB.xyz, normal), dot(mC.xyz, normal));

  float rawFired = uLook > 0.5 ? max(s.y, 1.0) : s.y;
  float t = clamp((rawFired - 0.55) / 0.45, 0.0, 1.0);
  float grow = t * (1.0 + sin(t * PI) * 0.28);

  if (uActorDomainId > 41.5) {
    // Knowhere (#42) orbital docking deck: convert local (+X east, +Y north, +Z up) -> moon (+X right, +Y up, -Z depth)
    vec3 moonLocalP = anchor.xyz + vec3(skinnedP.x, skinnedP.z, -skinnedP.y) * (anchor.w * grow);
    vec3 moonLocalN = vec3(skinnedN.x, skinnedN.z, -skinnedN.y);
    vP = (uMoonM * vec4(moonLocalP, 1.0)).xyz;
    vN = normalize(mat3(uMoonM) * (moonLocalN + vec3(1e-5)));
  } else {
    float effH = mix(0.25 + (anchor.z - 0.25) * 0.22, anchor.z, rawFired);
    float r = 1.0 + (effH - 0.25) * ${ELEVATION_SCALE.toFixed(4)} + s.x;
    mat3 F;
    vec3 groundP = placeBattleworld(anchor.xy, r, F);
    vP = groundP + F * (skinnedP * anchor.w * grow);
    vN = normalize(F * normalize(skinnedN + vec3(1e-5)));
  }

  vColGlow = vec4(pow(aColorGlow.rgb, vec3(2.2)), aColorGlow.a);
  vDim = s.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;

const ACTORS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec3 uFogColor;
uniform vec2 uFog;
uniform float uLook;

varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;
flat varying float vDim;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vP);
  if (dot(N, V) < 0.0) N = -N;

  float nl = max(0.0, dot(N, uKey));
  float fl = max(0.0, dot(N, uFill));
  float sky = dot(N, uSky) * 0.5 + 0.5;

  vec3 col;
  if (uLook > 1.5) {
    float toon = smoothstep(0.18, 0.25, nl) * 0.65 + smoothstep(0.58, 0.65, nl) * 0.35;
    float rim = step(0.72, 1.0 - max(0.0, dot(N, V))) * 0.25;
    col = vColGlow.rgb * (0.38 + 0.95 * toon) + rim;
  } else {
    vec3 amb = mix(vec3(0.12, 0.16, 0.14), vec3(0.48, 0.52, 0.49), sky) + fl * vec3(0.16, 0.24, 0.22);
    vec3 H = normalize(uKey + V);
    float spec = pow(max(0.0, dot(N, H)), 24.0) * 0.26;
    float rim = pow(1.0 - max(0.0, dot(N, V)), 3.2) * 0.18;
    col = vColGlow.rgb * (amb + vec3(2.25, 2.04, 1.72) * nl) + spec + vec3(1.0, 0.84, 0.56) * rim;
  }

  float glow = vColGlow.a;
  col += (vColGlow.rgb + 0.08) * glow * glow * 3.1;
  col *= mix(1.0, 0.42, vDim);

  float d = max(0.0, distance(vP, uEye) - uFog.y) * uFog.x;
  col = mix(col, uFogColor, clamp(1.0 - exp(-d * d), 0.0, 0.72));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface ProjectedActorTag {
  name: string;
  x: number;
  y: number;
  apparentSizePx: number;
  visible: boolean;
}

export interface ActorPoolDiagnostics {
  activeDomainId: number;
  activeActorCount: number;
  activeVertexCount: number;
  activeBufferBytes: number;
  residentMeshCount: number;
  hydrationCount: number;
  boneTextureBytes: number;
}

export interface ActiveActorSpatialFootprint {
  name: string;
  domainId: number;
  lonDeg: number;
  latDeg: number;
  radiusRad: number;
  baseUpWorld: number;
  moonLocal?: [number, number, number];
}

/**
 * Streaming 12-bone character diorama pool.
 * Unlike standard implementations that keep 42 separate actor meshes permanently in memory,
 * `ActorScenePool` streams and recycles ONE single active mesh + ONE 4.7 KB bone texture (`< 0.5 MB` total!).
 */
export class ActorScenePool {
  public readonly group = new THREE.Group();
  private readonly field: DecodedGeoField;
  private readonly stages: Map<number, DomainStagePlacement>;
  private readonly boneData = new Float32Array(BONE_TEX_WIDTH * MAX_ACTIVE_ACTORS * 4);
  private readonly boneTexture: THREE.DataTexture;
  private readonly moonMatrixUniform = { value: new THREE.Matrix4() };
  private readonly actorDomainIdUniform = { value: 0 };
  private readonly material: THREE.ShaderMaterial;

  private activeMesh: THREE.Mesh | null = null;
  private activeTroupe: HydratedTroupe | null = null;
  private hydrationCount = 0;

  // Reusable zero-allocation math scratchpads
  private readonly boneMats = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4());
  private readonly _matA = new THREE.Matrix4();
  private readonly _matB = new THREE.Matrix4();
  private readonly _matScale = new THREE.Matrix4();
  private readonly _rootMat = new THREE.Matrix4();
  private readonly _euler = new THREE.Euler();
  private readonly _quat = new THREE.Quaternion();
  private readonly _vecP = new THREE.Vector3();
  private readonly _vecN = new THREE.Vector3();
  private readonly _vecS = new THREE.Vector3(1, 1, 1);
  private readonly _col = new THREE.Color();
  private readonly _tagFrame: SurfaceFrame = {
    position: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    up: new THREE.Vector3(),
  };
  private readonly _projVec = new THREE.Vector3();

  constructor(
    field: DecodedGeoField,
    sharedUniforms: Record<string, THREE.IUniform>,
    precomputedStages?: Map<number, DomainStagePlacement>
  ) {
    this.field = field;
    this.stages = precomputedStages ?? computeDomainStages(field);
    this.group.name = 'streaming-actor-scene-pool';

    this.boneTexture = new THREE.DataTexture(
      this.boneData,
      BONE_TEX_WIDTH,
      MAX_ACTIVE_ACTORS,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.boneTexture.minFilter = THREE.NearestFilter;
    this.boneTexture.magFilter = THREE.NearestFilter;
    this.boneTexture.generateMipmaps = false;
    this.boneTexture.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        ...sharedUniforms,
        uBones: { value: this.boneTexture },
        uMoonM: this.moonMatrixUniform,
        uActorDomainId: this.actorDomainIdUniform,
      },
      vertexShader: ACTORS_VERTEX_SHADER,
      fragmentShader: ACTORS_FRAGMENT_SHADER,
    });
  }

  public getStage(domainId: number): DomainStagePlacement | undefined {
    return this.stages.get(domainId);
  }

  public getStageCameraTarget(domainId: number): {
    lon: number;
    lat: number;
    zoom: number;
    alt: number;
  } | null {
    if (domainId === 42) {
      return {
        lon: KNOWHERE_ORBIT.lon,
        lat: KNOWHERE_ORBIT.lat - 1.8,
        zoom: 1.05,
        alt: KNOWHERE_ORBIT.baseRadius - 1.12,
      };
    }
    const st = this.stages.get(domainId);
    if (!st) return null;
    return {
      lon: st.lon,
      lat: THREE.MathUtils.clamp(st.lat + st.scale * 8, -76, 78),
      zoom: Math.min(1.45, Math.max(0.95, Math.log(0.36 / st.scale) / 1.966)),
      alt: st.upOffset + st.scale * 0.55,
    };
  }

  public getDiagnostics(): ActorPoolDiagnostics {
    const verts = this.activeTroupe?.vertexCount ?? 0;
    // 12B pos + 3B norm + 4B rgba + 2B bone/row = 21 bytes/vertex (domainId is a uniform!)
    return {
      activeDomainId: this.activeTroupe?.domainId ?? 0,
      activeActorCount: this.activeTroupe?.actors.length ?? 0,
      activeVertexCount: verts,
      activeBufferBytes: verts * 21,
      residentMeshCount: this.activeMesh ? 1 : 0,
      hydrationCount: this.hydrationCount,
      boneTextureBytes: this.boneData.byteLength,
    };
  }

  public stepActiveDomain(dt: number): void {
    if (this.activeTroupe) {
      this.stepTroupe(this.activeTroupe, dt, false);
    }
  }

  public getActiveActorFootprints(): ActiveActorSpatialFootprint[] {
    const troupe = this.activeTroupe;
    if (!troupe) return [];
    const st = troupe.stage;

    return troupe.actors.map((actor) => {
      if (troupe.domainId === 42) {
        return {
          name: actor.name,
          domainId: 42,
          lonDeg: st.lon,
          latDeg: st.lat,
          radiusRad: st.scale * 0.24,
          baseUpWorld: 0,
          moonLocal: [
            actor.x * st.scale,
            -0.91 + this._actorFlightLift(actor, troupe) * st.scale,
            0.62 - actor.y * st.scale * 0.55,
          ],
        };
      }

      const [lonDeg, latDeg] = this._actorGeoLonLat(st, actor);
      return {
        name: actor.name,
        domainId: troupe.domainId,
        lonDeg,
        latDeg,
        radiusRad: st.scale * actor.heightScale * 0.22,
        baseUpWorld: st.upOffset + this._actorFlightLift(actor, troupe) * st.scale,
      };
    });
  }

  /**
   * Streams in `domainId`'s 12-bone cast mesh into the single recyclable pool slot,
   * immediately freeing any previously hydrated domain's VBO.
   */
  public hydrateDomain(domainId: number): boolean {
    if (this.activeTroupe?.domainId === domainId) {
      return true;
    }

    this.unloadActiveDomain();
    if (domainId <= 0) return false;

    const blueprint = DOMAIN_SCENES[domainId];
    const stage = this.stages.get(domainId);
    if (!blueprint || !stage) return false;

    const templates = getShapeTemplates();
    const cast = blueprint.cast.slice(0, MAX_ACTIVE_ACTORS);
    const rigs = cast.map((look) => getRigForActor(look));

    // Pass 1: exact vertex count (zero JS array allocations!)
    let totalVertices = 0;
    for (const rig of rigs) {
      rig.emitParts((_bone, shape) => {
        totalVertices += templates[shape].vertexCount;
      });
    }

    const positions = new Float32Array(totalVertices * 3);
    const normals = new Int8Array(totalVertices * 3);
    const colors = new Uint8Array(totalVertices * 4);
    const bones = new Uint8Array(totalVertices);
    const rows = new Uint8Array(totalVertices);
    this.actorDomainIdUniform.value = domainId;

    // Pass 2: pack directly into exact TypedArrays
    let vPtr = 0;
    const actors: ActiveActorInstance[] = [];

    cast.forEach((look, actorIdx) => {
      const rig = rigs[actorIdx];
      rig.emitParts((bone, shape, x, y, z, w, d, h, hexColor, opt) => {
        const tpl = templates[shape];
        this._col.set(hexColor);
        const rByte = Math.round(Math.min(1, this._col.r) * 255);
        const gByte = Math.round(Math.min(1, this._col.g) * 255);
        const bByte = Math.round(Math.min(1, this._col.b) * 255);
        const glowByte = Math.round(Math.min(1, Math.max(0, opt?.glow ?? 0)) * 255);

        this._euler.set(opt?.rx ?? 0, opt?.ry ?? 0, opt?.rz ?? 0);
        this._quat.setFromEuler(this._euler);
        this._vecP.set(x, y, z);
        this._matA.compose(this._vecP, this._quat, this._vecS);

        const srcP = tpl.positions;
        const srcN = tpl.normals;
        const invW = 1 / Math.max(1e-4, w);
        const invD = 1 / Math.max(1e-4, d);
        const invH = 1 / Math.max(1e-4, h);

        for (let i = 0; i < tpl.vertexCount; i++) {
          const i3 = i * 3;
          this._vecP.set(srcP[i3] * w, srcP[i3 + 1] * d, srcP[i3 + 2] * h).applyMatrix4(this._matA);
          this._vecN
            .set(srcN[i3] * invW, srcN[i3 + 1] * invD, srcN[i3 + 2] * invH)
            .normalize()
            .transformDirection(this._matA);

          const o3 = vPtr * 3;
          positions[o3] = this._vecP.x;
          positions[o3 + 1] = this._vecP.y;
          positions[o3 + 2] = this._vecP.z;

          normals[o3] = Math.max(-127, Math.min(127, Math.round(this._vecN.x * 127)));
          normals[o3 + 1] = Math.max(-127, Math.min(127, Math.round(this._vecN.y * 127)));
          normals[o3 + 2] = Math.max(-127, Math.min(127, Math.round(this._vecN.z * 127)));

          const o4 = vPtr * 4;
          colors[o4] = rByte;
          colors[o4 + 1] = gByte;
          colors[o4 + 2] = bByte;
          colors[o4 + 3] = glowByte;

          bones[vPtr] = bone;
          rows[vPtr] = actorIdx;
          vPtr++;
        }
      });

      const defaultH =
        look.build === 'kid' ? 0.72 : look.build === 'bulk' ? 1.25 : look.build === 'woman' ? 0.97 : 1.0;

      actors.push({
        look,
        name: look.name,
        row: actorIdx,
        index: actorIdx,
        pivots: rig.pivots,
        heightScale: look.h ?? defaultH,
        x: 0,
        y: 0,
        homeX: 0,
        homeY: 0,
        prevX: 0,
        prevY: 0,
        yaw: 0,
        action: 'idle',
        timer: 0,
        cooldown: 0.35 + actorIdx * 0.85,
        strikeApplied: false,
        foeIndex: 0,
        pose: new Float32Array(POSE_CHANNELS),
        goal: new Float32Array(POSE_CHANNELS),
        phase: actorIdx * 1.7,
        pace: 0,
        knockX: 0,
        knockY: 0,
        fx: null,
      });
    });

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
    geom.setAttribute('aColorGlow', new THREE.BufferAttribute(colors, 4, true));
    geom.setAttribute('aBone', new THREE.BufferAttribute(bones, 1));
    geom.setAttribute('aRow', new THREE.BufferAttribute(rows, 1));

    const mesh = new THREE.Mesh(geom, this.material);
    mesh.name = `active-cast-${domainId}`;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.activeMesh = mesh;

    const troupe: HydratedTroupe = {
      domainId,
      stage,
      blueprint,
      actors,
      vertexCount: totalVertices,
      clock: 0,
      seed: domainId * 7919 + 13,
      ready: false,
    };
    this._placeInitialStageBlocking(troupe);
    this.activeTroupe = troupe;
    this.hydrationCount += 1;

    // Upload initial rest pose immediately so frame 0 has valid bone matrices
    this.stepTroupe(troupe, 0.016, false);
    return true;
  }

  public unloadActiveDomain(): void {
    if (this.activeMesh) {
      this.group.remove(this.activeMesh);
      this.activeMesh.geometry.dispose();
      this.activeMesh = null;
    }
    this.activeTroupe = null;
  }

  private _rnd(troupe: HydratedTroupe): number {
    troupe.seed = (troupe.seed * 48271) % 0x7fffffff;
    return troupe.seed / 0x7fffffff;
  }

  private _placeInitialStageBlocking(troupe: HydratedTroupe): void {
    const count = troupe.actors.length;
    const { kind, heroes = 1 } = troupe.blueprint;

    for (const actor of troupe.actors) {
      const i = actor.index;
      let x = 0;
      let y = 0;

      if (kind === 'duel') {
        const pairGroup = i >> 1;
        const baseOffset = count > 2 ? (pairGroup ? 1.35 : -1.35) : 0;
        const isOddLast = count % 2 === 1 && i === count - 1;
        x = isOddLast ? 1.5 : count === 3 ? (i ? 0.65 : -0.95) : baseOffset + (i % 2 ? 0.62 : -0.62);
        y = isOddLast ? 0.7 : pairGroup ? 0.35 : -0.3;
      } else if (kind === 'boss') {
        if (i === 0) {
          y = 0.55;
        } else {
          const spots: readonly [number, number][] = [
            [-1.45, -0.05],
            [1.45, -0.05],
            [-0.8, -0.95],
            [0.95, -0.9],
          ];
          const spot = spots[(i - 1) % spots.length];
          x = spot[0];
          y = spot[1];
        }
      } else if (kind === 'horde') {
        if (i < heroes) {
          x = (i - (heroes - 1) / 2) * 0.85;
          y = 0.2 - i * 0.12;
        } else {
          const hi = i - heroes;
          const hTotal = Math.max(1, count - heroes - 1);
          const ang = Math.PI * (1.12 + (0.76 * hi) / hTotal);
          x = Math.cos(ang) * 2.05;
          y = Math.sin(ang) * 1.1 + 0.3;
        }
      } else if (kind === 'court') {
        if (i === 0) {
          y = 0.8;
        } else {
          const ang = Math.PI * (1.02 + (0.96 * (i - 1)) / Math.max(1, count - 2));
          x = Math.cos(ang) * 1.55;
          y = 0.45 + Math.sin(ang) * 0.95;
        }
      } else if (kind === 'talk') {
        const ang = Math.PI * (0.5 + (i * 2) / count) + 0.35;
        x = Math.cos(ang) * 0.95;
        y = Math.sin(ang) * 0.7;
      } else if (kind === 'patrol' && troupe.domainId !== 41) {
        if (i > 0) {
          x = (i - count / 2) * 0.72;
          y = 0.45;
        } else {
          y = -0.45;
        }
      }

      actor.x = actor.homeX = actor.prevX = x;
      actor.y = actor.homeY = actor.prevY = y;
      actor.yaw = Math.atan2(-x, y + 0.01);
    }
  }

  private _actorFlightLift(actor: ActiveActorInstance, troupe: HydratedTroupe): number {
    return actor.look.fly && actor.action !== 'down'
      ? 0.42 + Math.sin(troupe.clock * 1.6 + actor.phase) * 0.06
      : 0;
  }

  private _faceToward(actor: ActiveActorInstance, tx: number, ty: number, dt: number, speed = 9): void {
    const diff = Math.atan2(tx - actor.x, -(ty - actor.y)) - actor.yaw;
    actor.yaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * speed);
  }

  private _walkToward(actor: ActiveActorInstance, tx: number, ty: number, speed: number, dt: number): boolean {
    const dx = tx - actor.x;
    const dy = ty - actor.y;
    const dist = Math.hypot(dx, dy);
    const step = Math.min(dist, speed * dt);
    if (dist > 1e-4) {
      actor.x += (dx / dist) * step;
      actor.y += (dy / dist) * step;
    }
    return dist - step < 0.03;
  }

  private _pickRival(troupe: HydratedTroupe, actor: ActiveActorInstance): number {
    const count = troupe.actors.length;
    if (count <= 1) return 0;
    const { kind, heroes = 1 } = troupe.blueprint;
    const randRange = (lo: number, hi: number) => lo + Math.floor(this._rnd(troupe) * Math.max(1, hi - lo));

    if (kind === 'duel') {
      const paired = actor.index ^ 1;
      return paired < count ? paired : 0;
    }
    if (kind === 'boss') {
      return actor.index === 0 ? randRange(1, count) : 0;
    }
    if (actor.index < heroes) {
      return randRange(heroes, count);
    }
    const heroIdx = randRange(0, heroes);
    return troupe.actors[heroIdx]?.look.build === 'kid' ? 0 : heroIdx;
  }

  private _applyHitReaction(
    troupe: HydratedTroupe,
    victim: ActiveActorInstance,
    attacker: ActiveActorInstance,
    heavyHit: boolean
  ): void {
    if (victim.action === 'down') return;
    const dist = Math.hypot(victim.x - attacker.x, victim.y - attacker.y) || 1;
    const canBlock =
      victim.action === 'idle' &&
      (victim.look.shield ? this._rnd(troupe) < 0.8 : this._rnd(troupe) < 0.35);

    victim.knockX = (victim.x - attacker.x) / dist;
    victim.knockY = (victim.y - attacker.y) / dist;

    const knockdownChance =
      troupe.blueprint.kind === 'horde' && victim.index >= (troupe.blueprint.heroes ?? 1) ? 0.75 : 0.3;

    if (canBlock) {
      victim.action = 'block';
    } else if (heavyHit && victim.heightScale < 1.3 && this._rnd(troupe) < knockdownChance) {
      victim.action = 'down';
    } else {
      victim.action = 'hurt';
    }
    victim.timer = 0;
    victim.fx = null;
  }

  private _updateCombatAction(troupe: HydratedTroupe, actor: ActiveActorInstance, dt: number): void {
    const g = actor.goal;
    const foe = troupe.actors[actor.foeIndex] ?? troupe.actors[0];
    const atk = actor.look.atk ?? 'punch';
    const isRanged = atk === 'beam' || atk === 'orb';
    const isShambler = Boolean(actor.look.shamble);

    actor.timer += dt;

    // Base combat guard stance
    const sway = Math.sin(troupe.clock * 2.4 + actor.phase);
    g[P_LEAN] = 0.1;
    g[P_ARM_L_PITCH] = 0.75 + sway * 0.06;
    g[P_ELBOW_L] = 1.25;
    g[P_ARM_R_PITCH] = actor.look.hold ? 0.45 : 0.6;
    g[P_ELBOW_R] = actor.look.hold ? 0.7 : 1.35;
    g[P_HIP_L] = 0.28;
    g[P_HIP_R] = -0.24;
    g[P_KNEE_L] = 0.24;
    g[P_KNEE_R] = 0.24;
    g[P_BOB] = -0.012 + sway * 0.006;

    if (isShambler) {
      g[P_ARM_L_PITCH] = 1.25 + sway * 0.12;
      g[P_ARM_R_PITCH] = 1.4 - sway * 0.1;
      g[P_ELBOW_L] = g[P_ELBOW_R] = 0.2;
      g[P_NOD] = 0.2 + sway * 0.15;
    }

    this._faceToward(actor, foe.x, foe.y, dt);

    const reach =
      0.36 +
      (actor.heightScale + foe.heightScale) * 0.13 +
      (actor.look.hold ? 0.12 : 0) +
      (actor.look.build === 'dino' ? 0.3 : 0);

    if (actor.action === 'idle') {
      this._walkToward(
        actor,
        actor.homeX + Math.sin(troupe.clock * 0.5 + actor.phase) * 0.12,
        actor.homeY + Math.cos(troupe.clock * 0.6 + actor.phase) * 0.08,
        0.35,
        dt
      );
      actor.cooldown -= dt;
      if (actor.cooldown <= 0) {
        actor.foeIndex = this._pickRival(troupe, actor);
        if (troupe.actors[actor.foeIndex]?.action === 'down') {
          actor.cooldown = 0.5;
        } else {
          actor.action = isRanged ? 'cast' : 'go';
          actor.timer = 0;
          actor.strikeApplied = false;
        }
      }
    } else if (actor.action === 'go') {
      const dist = Math.hypot(actor.x - foe.x, actor.y - foe.y) || 1;
      const arrived = this._walkToward(
        actor,
        foe.x + ((actor.x - foe.x) / dist) * reach,
        foe.y + ((actor.y - foe.y) / dist) * reach,
        isShambler ? 0.45 : 2.1,
        dt
      );
      if (arrived || actor.timer > 6.5) {
        actor.action = 'strike';
        actor.timer = 0;
      }
    } else if (actor.action === 'strike') {
      const dur = atk === 'smash' ? 0.95 : 0.7;
      const prog = actor.timer / dur;
      if (prog < 0.46) {
        if (atk === 'smash') {
          g[P_ARM_L_PITCH] = g[P_ARM_R_PITCH] = 2.75;
          g[P_ELBOW_L] = g[P_ELBOW_R] = 0.5;
          g[P_LEAN] = -0.2;
        } else if (atk === 'slash') {
          g[P_ARM_R_PITCH] = 1.9;
          g[P_ARM_R_OUT] = 1.1;
          g[P_ELBOW_R] = 1.0;
          g[P_TWIST] = -0.75;
        } else {
          g[P_ARM_R_PITCH] = -0.5;
          g[P_ELBOW_R] = 1.9;
          g[P_TWIST] = -0.55;
          g[P_ARM_L_PITCH] = 1.1;
        }
      } else if (prog < 0.8) {
        if (atk === 'smash') {
          g[P_ARM_L_PITCH] = g[P_ARM_R_PITCH] = 0.75;
          g[P_ELBOW_L] = g[P_ELBOW_R] = 0.1;
          g[P_LEAN] = 0.6;
          g[P_BOB] = -0.05;
        } else if (atk === 'slash') {
          g[P_ARM_R_PITCH] = 0.9;
          g[P_ARM_R_OUT] = -0.7;
          g[P_ELBOW_R] = 0.1;
          g[P_TWIST] = 0.8;
          g[P_LEAN] = 0.25;
        } else {
          g[P_ARM_R_PITCH] = 1.55;
          g[P_ELBOW_R] = 0;
          g[P_TWIST] = 0.6;
          g[P_LEAN] = 0.25;
        }
        g[P_HIP_L] = 0.6;
        g[P_HIP_R] = -0.45;
      }

      if (prog > 0.55 && !actor.strikeApplied) {
        actor.strikeApplied = true;
        this._applyHitReaction(troupe, foe, actor, atk === 'smash' || this._rnd(troupe) < 0.4);
      }
      actor.fx =
        prog > 0.55 && prog < 0.8
          ? {
              len: 1,
              size: Math.sin(((prog - 0.55) / 0.25) * Math.PI) * 1.15,
              at: reach / actor.heightScale,
              pitch: 0,
            }
          : null;

      if (prog >= 1) {
        actor.action = 'back';
        actor.timer = 0;
      }
    } else if (actor.action === 'back') {
      if (this._walkToward(actor, actor.homeX, actor.homeY, isShambler ? 0.42 : 1.25, dt) || actor.timer > 6) {
        actor.action = 'idle';
        actor.cooldown = 0.7 + this._rnd(troupe) * 2.2;
      }
    } else if (actor.action === 'cast') {
      const prog = actor.timer / 1.45;
      const distUnits = Math.max(0.3, Math.hypot(actor.x - foe.x, actor.y - foe.y) / actor.heightScale - 0.3);
      const pitch = Math.atan2(
        (this._actorFlightLift(foe, troupe) +
          0.55 * foe.heightScale -
          this._actorFlightLift(actor, troupe) -
          0.6 * actor.heightScale) /
          actor.heightScale,
        distUnits
      );

      g[P_ARM_R_PITCH] = 1.52 + pitch;
      g[P_ELBOW_R] = prog < 0.3 ? 0.9 : 0;
      g[P_TWIST] = 0.25;
      g[P_ARM_L_PITCH] = atk === 'orb' ? 1.1 : 0.3;

      const travel = (prog - 0.3) / 0.35;
      if (atk === 'beam') {
        actor.fx =
          prog > 0.3 && prog < 0.74
            ? {
                len: distUnits,
                size: Math.min(1, travel * 9) * (0.85 + 0.25 * Math.sin(actor.timer * 55)),
                at: 0.3,
                pitch,
              }
            : null;
        if (prog > 0.42 && !actor.strikeApplied) {
          actor.strikeApplied = true;
          this._applyHitReaction(troupe, foe, actor, false);
        }
      } else {
        actor.fx =
          travel > 0 && travel < 1
            ? { len: 1, size: 1.1, at: 0.3 + distUnits * travel, pitch }
            : prog < 0.3 && prog > 0.1
              ? { len: 1, size: (prog - 0.1) * 4, at: 0.3, pitch }
              : null;
        if (travel >= 1 && !actor.strikeApplied) {
          actor.strikeApplied = true;
          this._applyHitReaction(troupe, foe, actor, this._rnd(troupe) < 0.35);
        }
      }

      if (prog >= 1) {
        actor.action = 'idle';
        actor.fx = null;
        actor.cooldown = 0.9 + this._rnd(troupe) * 2.4;
      }
    } else if (actor.action === 'hurt') {
      const prog = actor.timer / 0.6;
      g[P_LEAN] = -0.5;
      g[P_NOD] = -0.35;
      g[P_ARM_L_OUT] = g[P_ARM_R_OUT] = 0.7;
      g[P_HIP_L] = 0.5;
      if (prog < 0.5) {
        actor.x += actor.knockX * dt * 0.9;
        actor.y += actor.knockY * dt * 0.9;
      }
      if (prog > 1) {
        actor.action = 'back';
        actor.timer = 0;
      }
    } else if (actor.action === 'block') {
      g[P_ARM_L_PITCH] = 1.45;
      g[P_ELBOW_L] = 1.3;
      g[P_ARM_L_OUT] = -0.35;
      g[P_ARM_R_PITCH] = 1.2;
      g[P_ELBOW_R] = 1.7;
      g[P_LEAN] = 0.2;
      g[P_BOB] = -0.04;
      if (actor.timer > 0.6) {
        actor.action = 'idle';
        actor.cooldown = Math.min(actor.cooldown, 0.25);
      }
    } else if (actor.action === 'down') {
      g[P_FALL] = actor.timer < 1.6 ? 1.45 : 0.3;
      g[P_ARM_L_OUT] = g[P_ARM_R_OUT] = 1.0;
      if (actor.timer < 0.35) {
        actor.x += actor.knockX * dt * 1.6;
        actor.y += actor.knockY * dt * 1.6;
      }
      if (actor.timer > 2.2) {
        actor.action = 'back';
        actor.timer = 0;
      }
    }
  }

  private _updateChoreographyGoal(troupe: HydratedTroupe, actor: ActiveActorInstance, dt: number): void {
    const { kind } = troupe.blueprint;
    const count = troupe.actors.length;
    const clock = troupe.clock;
    const g = actor.goal;

    g.fill(0);
    g[P_ARM_L_OUT] = g[P_ARM_R_OUT] = 0.14;
    g[P_ELBOW_L] = g[P_ELBOW_R] = 0.22;
    g[P_BOB] = Math.sin(clock * 1.9 + actor.phase) * 0.004;
    g[P_ARM_L_PITCH] = Math.sin(clock * 1.1 + actor.phase) * 0.05;

    if (kind === 'duel' || kind === 'boss' || kind === 'horde') {
      this._updateCombatAction(troupe, actor, dt);
      return;
    }

    if (kind === 'chase') {
      const ang = clock * 0.95 - actor.index * (actor.index ? 0.62 : 0) - (actor.index ? 0.55 : 0);
      const pulse = 1 + Math.sin(clock * 0.7) * 0.08;
      const dinoScale = actor.look.build === 'dino' ? 1.06 : 1;
      actor.x = Math.cos(ang) * 1.6 * pulse * dinoScale;
      actor.y = Math.sin(ang) * 0.85 * pulse * dinoScale;
      actor.yaw = Math.atan2(-Math.sin(ang) * 1.6, -Math.cos(ang) * 0.85);
      g[P_LEAN] = 0.26;
      if (actor.index > 0) {
        g[P_ARM_R_PITCH] = 1.3 + Math.sin(clock * 3 + actor.index) * 0.3;
        g[P_ELBOW_R] = 0.3;
      } else {
        g[P_TURN] = Math.sin(clock * 1.3) > 0.3 ? 1 : 0;
        g[P_ARM_L_PITCH] = 0.9;
      }
      return;
    }

    if (kind === 'talk') {
      const speakerIdx = Math.floor(clock / 3.4) % count;
      const speaker = troupe.actors[speakerIdx];
      if (actor.index === speakerIdx) {
        this._faceToward(actor, 0, 0, dt, 4);
        g[P_ARM_R_PITCH] = 0.7 + Math.sin(clock * 3.1) * 0.35;
        g[P_ELBOW_R] = 1.1 + Math.sin(clock * 4.3) * 0.4;
        g[P_ARM_R_OUT] = 0.35;
        g[P_ARM_L_PITCH] = 0.35 + Math.sin(clock * 2.3 + 1) * 0.3;
        g[P_ELBOW_L] = 0.9;
        g[P_NOD] = Math.sin(clock * 5) * 0.08;
      } else {
        this._faceToward(actor, speaker.x * 0.7, speaker.y * 0.7, dt, 4);
        g[P_NOD] = Math.max(0, Math.sin(clock * 3 + actor.phase * 3)) * 0.16;
      }
      return;
    }

    if (kind === 'court') {
      const petitionerIdx = count > 1 ? 1 + (Math.floor(clock / 4.5) % (count - 1)) : 0;
      const beat = (clock % 4.5) / 4.5;
      const petitioner = troupe.actors[petitionerIdx];
      if (actor.index === 0) {
        this._faceToward(actor, petitioner.x, petitioner.y, dt, 3);
        if (beat > 0.55) {
          g[P_ARM_R_PITCH] = 1.35;
          g[P_ARM_R_OUT] = 0.4;
          g[P_ELBOW_R] = 0.2;
        }
        return;
      }
      this._faceToward(actor, 0, 0.8, dt, 5);
      if (actor.index === petitionerIdx) {
        this._walkToward(actor, actor.homeX * 0.55, 0.1 + actor.homeY * 0.4, 0.7, dt);
        if (beat > 0.3 && beat < 0.65) {
          // Kneel / bow before God Emperor Doom, Magneto or Sinister
          g[P_LEAN] = 0.75;
          g[P_NOD] = 0.35;
          g[P_ARM_R_PITCH] = 0.9;
          g[P_ELBOW_R] = 1.6;
          g[P_HIP_R] = -0.5;
          g[P_KNEE_R] = 0.9;
          g[P_BOB] = -0.05;
        } else if (beat >= 0.65) {
          g[P_ARM_R_PITCH] = 0.7 + Math.sin(clock * 3.1) * 0.35;
          g[P_ELBOW_R] = 1.1;
        }
      } else {
        this._walkToward(actor, actor.homeX, actor.homeY, 0.7, dt);
      }
      return;
    }

    // Patrol (#41 The Shield battlements or #28 Hala Field inspection)
    if (troupe.domainId === 41) {
      const span = 1.75;
      const raw = (clock * 0.42 - actor.index * 0.62 + 40) % (span * 4);
      const px = raw < span * 2 ? raw - span : span * 3 - raw;
      const dir = raw < span * 2 ? 1 : -1;
      actor.x = px;
      actor.y = dir * 0.2;
      this._faceToward(actor, px + dir, actor.y, dt, 7);
      if (actor.look.hold) {
        g[P_ARM_R_PITCH] = 0.8;
        g[P_ELBOW_R] = 1.1;
      }
      g[P_TURN] = Math.sin(clock * 0.8 + actor.index) * 0.5;
      return;
    }

    if (actor.index === 0) {
      const wave = Math.sin(clock * 0.42);
      const dir = Math.cos(clock * 0.42) > 0 ? 1 : -1;
      actor.x = wave * 1.35;
      this._faceToward(actor, actor.x + dir, actor.y + (Math.abs(wave) < 0.9 ? 0.55 : 0), dt, 5);
      g[P_ARM_L_PITCH] = g[P_ARM_R_PITCH] = -0.35;
      g[P_ELBOW_L] = g[P_ELBOW_R] = 0.8;
    } else {
      const leaderX = troupe.actors[0].x;
      const saluting = Math.abs(leaderX - actor.x) < 0.42;
      this._faceToward(actor, saluting ? leaderX : actor.x, -0.6, dt, 6);
      if (saluting) {
        g[P_ARM_R_PITCH] = 1.15;
        g[P_ARM_R_OUT] = 0.75;
        g[P_ELBOW_R] = 2.1;
      }
    }
  }

  private _setBoneMatrix(
    boneIdx: number,
    parent: THREE.Matrix4,
    pivot: readonly [number, number, number],
    rx: number,
    ry = 0,
    rz = 0
  ): void {
    this._euler.set(rx, ry, rz);
    this._matA.makeRotationFromEuler(this._euler).setPosition(pivot[0], pivot[1], pivot[2]);
    this._matB.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
    this.boneMats[boneIdx].copy(parent).multiply(this._matA).multiply(this._matB);
  }

  private _actorGeoLonLat(stage: DomainStagePlacement, actor: ActiveActorInstance): [number, number] {
    const rawLat = stage.lat + actor.y * stage.scale * RAD2DEG;
    const lon =
      stage.lon + (actor.x * stage.scale * RAD2DEG) / Math.max(0.2, Math.cos(rawLat * DEG2RAD));
    const lat = stage.upOffset > 0 ? shieldLatAtLon(lon) + actor.y * stage.scale * RAD2DEG : rawLat;
    return [lon, lat];
  }

  private _solveAndWriteBones(
    troupe: HydratedTroupe,
    actor: ActiveActorInstance,
    dt: number,
    reducedMotion: boolean
  ): void {
    const g = actor.goal;
    const p = actor.pose;
    const speed =
      dt > 0 ? Math.min(3, Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) / dt) / actor.heightScale : 0;
    actor.prevX = actor.x;
    actor.prevY = actor.y;
    actor.pace += (speed - actor.pace) * Math.min(1, dt * 8);

    const flyLift = this._actorFlightLift(actor, troupe);
    const walkWeight = Math.min(1, actor.pace / 0.9);
    actor.phase += dt * (actor.pace < 0.05 ? 0 : 3.2 + actor.pace * 3.6);

    if (flyLift > 0) {
      g[P_HIP_L] = 0.15;
      g[P_HIP_R] = -0.2;
      g[P_KNEE_L] = 0.7;
      g[P_KNEE_R] = 0.35;
      g[P_LEAN] += 0.12 + actor.pace * 0.16;
    } else if (walkWeight > 0.05 && actor.action !== 'down') {
      const s = Math.sin(actor.phase);
      const c = Math.cos(actor.phase);
      const stride = 0.35 + Math.min(0.5, actor.pace * 0.28);
      g[P_HIP_L] = s * stride * walkWeight + g[P_HIP_L] * (1 - walkWeight);
      g[P_HIP_R] = -s * stride * walkWeight + g[P_HIP_R] * (1 - walkWeight);
      g[P_KNEE_L] = Math.max(0, c) * 1.25 * stride * walkWeight + 0.1;
      g[P_KNEE_R] = Math.max(0, -c) * 1.25 * stride * walkWeight + 0.1;
      g[P_BOB] += Math.abs(c) * 0.018 * walkWeight;
    }

    if (actor.look.build === 'dino') {
      g[P_ARM_L_PITCH] = g[P_ARM_R_PITCH] = 0.3;
      g[P_LEAN] *= 0.3;
      g[P_NOD] = Math.sin(troupe.clock * 5) * 0.12;
      g[P_TWIST] = 0;
    } else if (actor.look.build === 'dog') {
      g[P_ARM_L_PITCH] = flyLift > 0 || walkWeight > 0.05 ? -g[P_HIP_L] : 0;
      g[P_ARM_R_PITCH] = -g[P_ARM_L_PITCH];
      g[P_ELBOW_L] = g[P_ELBOW_R] = 0.1;
      g[P_TWIST] = 0;
    }

    g[P_CAPE] =
      0.1 +
      Math.min(1.1, actor.pace * 0.42) +
      (flyLift > 0 ? 0.25 : 0) +
      Math.sin(troupe.clock * 3.3 + actor.index) * (0.05 + actor.pace * 0.05);

    const blend = reducedMotion || !troupe.ready ? 1 : 1 - Math.exp(-dt * (actor.action === 'strike' ? 26 : 12));
    for (let k = 0; k < POSE_CHANNELS; k++) {
      p[k] += (g[k] - p[k]) * blend;
    }

    const piv = actor.pivots;
    const st = troupe.stage;
    this._rootMat
      .makeRotationZ(actor.yaw)
      .setPosition(
        0,
        0,
        p[P_BOB] +
          (flyLift + st.upOffset / st.scale) / actor.heightScale +
          Math.sin(Math.min(HALF_PI, p[P_FALL])) * 0.1
      )
      .multiply(this._matA.makeRotationX(-p[P_FALL]));

    this._setBoneMatrix(B_TORSO, this._rootMat, piv[0], p[P_LEAN], 0, p[P_TWIST]);
    const torsoM = this.boneMats[B_TORSO];
    this._setBoneMatrix(B_HEAD, torsoM, piv[1], p[P_NOD] - p[P_LEAN] * 0.55, 0, p[P_TURN] - p[P_TWIST] * 0.7);
    this._setBoneMatrix(B_ARM_L, torsoM, piv[2], -p[P_ARM_L_PITCH], -p[P_ARM_L_OUT]);
    this._setBoneMatrix(B_ARM_R, torsoM, piv[3], -p[P_ARM_R_PITCH], p[P_ARM_R_OUT]);
    this._setBoneMatrix(B_FOREARM_L, this.boneMats[B_ARM_L], piv[8], -p[P_ELBOW_L]);
    this._setBoneMatrix(B_FOREARM_R, this.boneMats[B_ARM_R], piv[9], -p[P_ELBOW_R]);
    this._setBoneMatrix(B_LEG_L, this._rootMat, piv[4], -p[P_HIP_L]);
    this._setBoneMatrix(B_LEG_R, this._rootMat, piv[5], -p[P_HIP_R]);
    this._setBoneMatrix(B_SHIN_L, this.boneMats[B_LEG_L], piv[10], p[P_KNEE_L]);
    this._setBoneMatrix(B_SHIN_R, this.boneMats[B_LEG_R], piv[11], p[P_KNEE_R]);
    this._setBoneMatrix(
      B_CAPE,
      torsoM,
      piv[6],
      actor.look.cape ? p[P_CAPE] - p[P_LEAN] * 0.6 : 0,
      0,
      actor.look.cape ? 0 : Math.sin(troupe.clock * 4 + actor.index) * 0.25
    );

    const fx = reducedMotion ? null : actor.fx;
    const fxMat = this.boneMats[B_FX];
    if (fx && fx.size > 0.01) {
      const isBeam = actor.look.atk === 'beam';
      fxMat
        .makeRotationZ(actor.yaw)
        .setPosition(0, 0, 0.6 + flyLift / actor.heightScale)
        .multiply(this._matA.makeRotationX(-fx.pitch))
        .multiply(this._matB.makeTranslation(0, -fx.at, 0))
        .multiply(this._matScale.makeScale(fx.size, isBeam ? fx.len : fx.size, fx.size));
    } else {
      fxMat.makeScale(0, 0, 0);
    }

    // Write 12 bone 3x4 matrices + 1 anchor texel into row `actor.row`
    const rowOffset = actor.row * BONE_TEX_WIDTH * 4;
    for (let b = 0; b < BONE_COUNT; b++) {
      const el = this.boneMats[b].elements;
      for (let r = 0; r < 3; r++) {
        const dst = rowOffset + (b * 3 + r) * 4;
        this.boneData[dst] = el[r];
        this.boneData[dst + 1] = el[4 + r];
        this.boneData[dst + 2] = el[8 + r];
        this.boneData[dst + 3] = el[12 + r];
      }
    }

    const anchorDst = rowOffset + 36 * 4;
    if (troupe.domainId === 42) {
      // Place Guardians on Knowhere's open forward golden orbital plaza (z = 0.62, y = -0.91), completely outside the Celestial skull!
      this.boneData[anchorDst] = actor.x * st.scale;
      this.boneData[anchorDst + 1] = -0.91;
      this.boneData[anchorDst + 2] = 0.62 - actor.y * st.scale * 0.55;
      this.boneData[anchorDst + 3] = st.scale * actor.heightScale;
    } else {
      const [lon, lat] = this._actorGeoLonLat(st, actor);
      this.boneData[anchorDst] = lon * DEG2RAD;
      this.boneData[anchorDst + 1] = lat * DEG2RAD;
      this.boneData[anchorDst + 2] = this.field.groundBilinearAt(lon, lat);
      this.boneData[anchorDst + 3] = st.scale * actor.heightScale;
    }
  }

  public stepTroupe(troupe: HydratedTroupe, dt: number, reducedMotion: boolean): void {
    const stepDt = reducedMotion ? 0 : dt;
    if (reducedMotion && troupe.ready) return;

    troupe.clock += stepDt;
    for (const actor of troupe.actors) {
      this._updateChoreographyGoal(troupe, actor, stepDt);
    }

    // Soft collision separation between non-flying melee actors
    if (troupe.blueprint.kind !== 'chase' && troupe.blueprint.kind !== 'patrol') {
      const list = troupe.actors;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          if (a.look.fly || b.look.fly) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const overlap = (a.heightScale + b.heightScale) * 0.2 - dist;
          if (overlap > 0) {
            const push = overlap * 0.5;
            a.x -= (dx / dist) * push;
            a.y -= (dy / dist) * push;
            b.x += (dx / dist) * push;
            b.y += (dy / dist) * push;
          }
        }
      }
    }

    for (const actor of troupe.actors) {
      this._solveAndWriteBones(troupe, actor, stepDt, reducedMotion);
    }

    troupe.ready = true;
    this.boneTexture.needsUpdate = true;
  }

  /**
   * Resolves which single domain (if any) should currently stream its 3D character cast,
   * updates bone choreography, and returns `true` only when active combat animation requires continuous frames.
   */
  public update(opts: {
    dt: number;
    reducedMotion: boolean;
    cameraLon: number;
    cameraLat: number;
    cameraZoom: number;
    selectedDomainId: number;
    isSceneCloseup: boolean;
    openedDomains: ReadonlySet<number>;
    planetLookFloat: number;
    moonMatrixWorld: THREE.Matrix4 | null;
  }): boolean {
    if (opts.moonMatrixWorld) {
      this.moonMatrixUniform.value.copy(opts.moonMatrixWorld);
    }

    // Determine target domain to stream: either selected domain when zoomed >= 0.22 (or closeup),
    // or the domain directly under camera center when zoomed in closely (>= 0.42).
    let targetDomainId = 0;
    if (opts.selectedDomainId > 0 && (opts.cameraZoom > 0.2 || opts.isSceneCloseup)) {
      targetDomainId = opts.selectedDomainId;
    } else if (opts.cameraZoom > 0.42) {
      targetDomainId = this.field.domainAt(opts.cameraLon, opts.cameraLat);
    }

    const isUnsealed =
      targetDomainId > 0 && (opts.planetLookFloat > 0.5 || opts.openedDomains.has(targetDomainId));

    if (!isUnsealed) {
      if (this.activeMesh) {
        this.activeMesh.visible = false;
      }
      return false;
    }

    if (this.activeTroupe?.domainId !== targetDomainId) {
      this.hydrateDomain(targetDomainId);
    }

    if (!this.activeTroupe || !this.activeMesh) return false;

    this.activeMesh.visible = true;
    this.stepTroupe(this.activeTroupe, opts.dt, opts.reducedMotion);

    // Keep loop alive for live battle choreography only when zoomed in and not prefers-reduced-motion!
    return !opts.reducedMotion;
  }

  /**
   * Projects active 3D characters' overhead nameplates to screen pixels.
   */
  public projectActiveActorTags(opts: {
    camera: THREE.PerspectiveCamera;
    viewportWidth: number;
    viewportHeight: number;
    flatMix: number;
    domainLiftOffset: number;
    moonMatrixWorld: THREE.Matrix4 | null;
    moonScale: number;
  }): ProjectedActorTag[] {
    const troupe = this.activeTroupe;
    if (!troupe || !this.activeMesh || !this.activeMesh.visible) return [];

    const { stage } = troupe;
    const fovFactor = 2 * Math.tan((opts.camera.fov * Math.PI) / 360);
    const out: ProjectedActorTag[] = [];

    for (const actor of troupe.actors) {
      const headHeight =
        (this._actorFlightLift(actor, troupe) + actor.heightScale * 1.18) * stage.scale +
        stage.upOffset;

      if (troupe.domainId === 42 && opts.moonMatrixWorld) {
        this._projVec
          .set(
            actor.x * stage.scale,
            -0.91 + headHeight,
            0.62 - actor.y * stage.scale * 0.55
          )
          .applyMatrix4(opts.moonMatrixWorld);
      } else {
        const [lon, lat] = this._actorGeoLonLat(stage, actor);
        const groundH = this.field.groundBilinearAt(lon, lat);
        const r = 1 + (groundH - 0.25) * ELEVATION_SCALE + opts.domainLiftOffset;
        placeOnBattleworld(lon, lat, r, opts.flatMix, this._tagFrame);
        this._projVec
          .copy(this._tagFrame.position)
          .addScaledVector(this._tagFrame.up, headHeight);
      }

      const distToCam = Math.max(0.01, this._projVec.distanceTo(opts.camera.position));
      const worldUnitSize = troupe.domainId === 42 ? stage.scale * opts.moonScale : stage.scale;
      const apparentSizePx = (worldUnitSize / (distToCam * fovFactor)) * opts.viewportHeight;

      this._projVec.project(opts.camera);
      out.push({
        name: actor.name,
        x: ((this._projVec.x + 1) * 0.5) * opts.viewportWidth,
        y: ((1 - this._projVec.y) * 0.5) * opts.viewportHeight,
        apparentSizePx,
        visible: this._projVec.z < 1 && this._projVec.z > -1,
      });
    }

    return out;
  }

  public dispose(): void {
    this.unloadActiveDomain();
    this.boneTexture.dispose();
    this.material.dispose();
  }
}
