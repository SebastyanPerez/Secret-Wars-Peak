import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { placeOnBattleworld, type SurfaceFrame } from './GlobeProjection';

export const KNOWHERE_ORBIT = {
  lon: 47,
  lat: 50,
  baseRadius: 1.38,
};

function colorizeGeometry(
  geom: THREE.BufferGeometry,
  hexColor: string,
  glow = 0
): THREE.BufferGeometry {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  nonIdx.computeVertexNormals();
  const count = nonIdx.attributes.position.count;
  const col = new THREE.Color(hexColor);
  const rgba = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    rgba[i * 4] = col.r;
    rgba[i * 4 + 1] = col.g;
    rgba[i * 4 + 2] = col.b;
    rgba[i * 4 + 3] = glow;
  }
  nonIdx.setAttribute('aColorGlow', new THREE.BufferAttribute(rgba, 4));
  // Remove UVs if mixed so mergeGeometries succeeds uniformly
  nonIdx.deleteAttribute('uv');
  return nonIdx;
}

const KNOWHERE_VERTEX_SHADER = /* glsl */ `
attribute vec4 aColorGlow;
uniform float uFired;
uniform float uLook;
varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  float effFired = uLook > 0.5 ? 1.0 : uFired;
  vec3 porc = vec3(0.55, 0.52, 0.45);
  vColGlow = vec4(mix(porc, aColorGlow.rgb, effFired), aColorGlow.a * effFired);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const KNOWHERE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uEye;
uniform float uHighlight;

varying vec3 vN;
varying vec3 vP;
varying vec4 vColGlow;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vP);
  float nl = max(0.0, dot(N, uKey));
  float fl = max(0.0, dot(N, uFill));
  vec3 H = normalize(uKey + V);
  float spec = pow(max(0.0, dot(N, H)), 36.0) * 0.35;

  vec3 col = vColGlow.rgb * (0.22 + 0.25 * fl + 1.85 * nl) + spec;
  col += (vColGlow.rgb + 0.08) * vColGlow.a * 2.8;
  float rim = pow(1.0 - max(0.0, dot(N, V)), 3.0);
  col += vec3(0.95, 0.72, 0.28) * rim * (0.25 + 0.85 * uHighlight);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Single-draw-call sculpted Celestial severed head (#42 Knowhere) orbiting Battleworld.
 */
export class KnowhereMoon {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private yaw = -0.45;
  private readonly _frame: SurfaceFrame = {
    position: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    up: new THREE.Vector3(),
  };

  constructor(sharedUniforms: Record<string, THREE.IUniform>) {
    const parts: THREE.BufferGeometry[] = [
      // Cranial vault & armored cheekbones
      colorizeGeometry(new THREE.IcosahedronGeometry(0.92, 2).scale(0.88, 1.05, 0.96), '#9e95a0'),
      colorizeGeometry(new THREE.BoxGeometry(1.08, 0.42, 0.55).translate(0, -0.36, 0.45), '#867f8c'),
      colorizeGeometry(new THREE.BoxGeometry(1.36, 0.22, 0.48).translate(0, 0.15, 0.52), '#c2b6ae'),
      // Golden Celestial brow crest & ear guards
      colorizeGeometry(new THREE.BoxGeometry(0.18, 1.15, 0.65).translate(0, 0.32, 0.36), '#c49642'),
      colorizeGeometry(new THREE.CylinderGeometry(0.32, 0.32, 1.75, 10).rotateZ(Math.PI / 2), '#b98f42'),
      // Left dark eye socket & Right glowing amber mining colony eye!
      colorizeGeometry(new THREE.SphereGeometry(0.2, 10, 8).translate(-0.34, 0.08, 0.78), '#221c28'),
      colorizeGeometry(new THREE.SphereGeometry(0.2, 10, 8).translate(0.34, 0.08, 0.78), '#ff9828', 1.0),
      // Severed neck docking ring & mining cables beneath
      colorizeGeometry(new THREE.TorusGeometry(0.72, 0.08, 6, 18).rotateX(Math.PI / 2).translate(0, -0.92, 0), '#c49642'),
      colorizeGeometry(new THREE.CylinderGeometry(0.08, 0.06, 0.65, 6).translate(-0.22, -1.25, 0.1), '#585064'),
      colorizeGeometry(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 6).translate(0.2, -1.28, -0.1), '#7c4c38'),
      colorizeGeometry(new THREE.SphereGeometry(0.09, 8, 6).translate(0, -1.15, 0.25), '#7ee0ff', 0.9),
    ];

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...sharedUniforms,
        uFired: { value: 0 },
        uHighlight: { value: 0 },
      },
      vertexShader: KNOWHERE_VERTEX_SHADER,
      fragmentShader: KNOWHERE_FRAGMENT_SHADER,
    });

    this.mesh = new THREE.Mesh(merged, this.material);
    this.mesh.name = 'knowhere-moon';
    this.mesh.scale.setScalar(0.085);
  }

  public update(opts: {
    dt: number;
    elapsed: number;
    flatMix: number;
    cameraQuat: THREE.Quaternion;
    firedProgress: number;
    selected: boolean;
    hovered: boolean;
    reducedMotion: boolean;
  }): boolean {
    const bob = opts.reducedMotion ? 0 : Math.sin(opts.elapsed * 0.55) * 0.012;
    placeOnBattleworld(
      KNOWHERE_ORBIT.lon,
      KNOWHERE_ORBIT.lat,
      KNOWHERE_ORBIT.baseRadius + bob,
      opts.flatMix,
      this._frame
    );
    this.mesh.position.copy(this._frame.position);

    const targetScale = 0.085 + (opts.selected ? 0.009 : opts.hovered ? 0.004 : 0);
    this.mesh.scale.setScalar(targetScale);

    this.mesh.quaternion.copy(opts.cameraQuat);
    const targetYaw = opts.selected
      ? 0.12 + (opts.reducedMotion ? 0 : Math.sin(opts.elapsed * 0.35) * 0.06)
      : -0.38 + (opts.reducedMotion ? 0 : Math.sin(opts.elapsed * 0.28) * 0.25);
    const ease = opts.reducedMotion ? 1 : 1 - Math.exp(-opts.dt * 6);
    this.yaw += (targetYaw - this.yaw) * ease;
    this.mesh.rotateY(this.yaw);

    this.material.uniforms.uFired.value = opts.firedProgress;
    this.material.uniforms.uHighlight.value = opts.selected || opts.hovered ? 1 : 0;
    this.mesh.updateMatrixWorld();

    // Only force continuous animation frames if user selected Knowhere; otherwise sleep cleanly when globe stops
    return false;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
