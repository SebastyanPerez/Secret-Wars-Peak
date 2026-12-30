import {
  ELEVATION_SCALE,
  FLAT_HALF_H,
  FLAT_HALF_W,
  OCEAN_RADIUS,
  WALL_BASE_RADIUS,
} from './GlobeProjection';
import { GEO_QUANT_SCALE } from './GeoFieldLoader';

const GLSL_PLACE_COMMON = /* glsl */ `
uniform float uFlat;
uniform sampler2D uState;
const float PI = 3.14159265359;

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
`;

const GLSL_NOISE_AND_PBR = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uSky;
uniform vec3 uEye;
uniform vec3 uFogColor;
uniform vec2 uFog;
uniform float uLook; // 0 = Kintsugi, 1 = Cine Doomsday, 2 = Comic 2015

vec3 sampleEnv(vec3 r, float rough) {
  float t = dot(r, uSky) * 0.5 + 0.5;
  float w = mix(0.16, 0.5, rough);
  vec3 baseLow = uLook > 0.5 && uLook < 1.5 ? vec3(0.02, 0.07, 0.06) : vec3(0.045, 0.075, 0.06);
  vec3 baseHigh = uLook > 0.5 && uLook < 1.5 ? vec3(0.45, 0.92, 0.85) : vec3(0.98, 0.92, 0.78);
  vec3 c = mix(baseLow, baseHigh, smoothstep(0.72 - w, 0.72 + w, t));
  c += vec3(0.45, 0.30, 0.14) * exp(-pow((t - 0.5) * 7.0, 2.0)) * 0.45;
  return c + vec3(1.1, 0.98, 0.82) * smoothstep(mix(0.92, 0.3, rough), mix(0.985, 1.3, rough), dot(r, uKey));
}

vec3 shadePbr(vec3 alb, float metal, float rough, vec3 N, vec3 V, float ao) {
  float nl = max(0.0, dot(N, uKey));
  float nv = max(0.02, dot(N, V));
  float fillL = max(0.0, dot(N, uFill));
  float skyL = dot(N, uSky) * 0.5 + 0.5;

  // Comic 2015 mode: cel-stepped Esad Ribic ink shading
  if (uLook > 1.5) {
    float toon = smoothstep(0.12, 0.18, nl) * 0.55 + smoothstep(0.48, 0.56, nl) * 0.45;
    vec3 comicCol = alb * (0.34 + 0.88 * toon) * mix(0.65, 1.0, ao);
    float rim = step(0.74, 1.0 - nv);
    return comicCol + alb * rim * 0.22;
  }

  vec3 sunCol = uLook > 0.5 ? vec3(2.15, 2.45, 2.35) : vec3(2.65, 2.35, 1.88);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 H = normalize(uKey + V);
  float a = max(0.04, rough * rough);
  float a2 = a * a;
  float nh = max(0.0, dot(N, H));
  float denom = nh * nh * (a2 - 1.0) + 1.0;
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float vis = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 Fh = F0 + (1.0 - F0) * pow(1.0 - max(0.0, dot(V, H)), 5.0);
  vec3 Fe = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);

  vec3 amb = mix(vec3(0.09, 0.13, 0.11), vec3(0.48, 0.53, 0.49), skyL) * ao + fillL * vec3(0.14, 0.23, 0.22) * ao;
  if (uLook > 0.5) amb *= 0.55; // Deeper dramatic contrast in Doomsday Cinema look

  vec3 col = alb * (1.0 - metal) * (sunCol * nl + amb);
  col += sunCol * min(vec3(1.1), (a2 / (3.14159 * denom * denom)) * vis * Fh) * nl;
  col += sampleEnv(reflect(-V, N), rough) * Fe * ao;
  col += vec3(1.0, 0.86, 0.62) * pow(1.0 - nv, 3.6) * (0.05 + 0.35 * max(0.0, dot(N, normalize(uSky + uKey)))) * ao;
  return col;
}

vec3 shadeGold(vec3 N, vec3 V, float grain) {
  vec3 g = mix(vec3(0.80, 0.43, 0.08), vec3(1.0, 0.74, 0.28), grain);
  float r = 0.20 + 0.18 * grain;
  float nl = max(0.0, dot(N, uKey));
  float nh = max(0.0, dot(N, normalize(uKey + V)));
  return g * (sampleEnv(reflect(-V, N), r) * 0.95 + 0.14 + 0.45 * nl + pow(nh, 54.0) * 1.25);
}

vec3 applyAerial(vec3 col, vec3 P) {
  float d = max(0.0, distance(P, uEye) - uFog.y) * uFog.x;
  float k = 1.0 - exp(-d * d);
  return mix(col, uFogColor, clamp(k, 0.0, 0.75));
}
`;

/**
 * Samples a single tile `tileId (0..15)` inside our 4x4 `1024x1024` `materials-atlas.webp`
 * with inner half-texel padding so seamless tiling never bleeds across neighboring tiles.
 */
const GLSL_ATLAS_SAMPLER = /* glsl */ `
uniform sampler2D uMatAtlas;

vec4 sampleAtlasTile(float tileId, vec2 uv) {
  float id = floor(clamp(tileId, 0.0, 15.0) + 0.5);
  vec2 cell = vec2(mod(id, 4.0), floor(id * 0.25));
  vec2 local = fract(uv);
  // Inset by 1.5 texels inside each 256x256 tile to avoid seam bleed
  vec2 safeLocal = mix(vec2(1.5 / 256.0), vec2(254.5 / 256.0), local);
  vec2 atlasUv = (cell + safeLocal) * 0.25;
  // Flip Y because WebGL TextureLoader flipY=true puts row 0 at top (v=1)
  return texture2D(uMatAtlas, vec2(atlasUv.x, 1.0 - atlasUv.y));
}
`;

export const SHARDS_VERTEX_SHADER = /* glsl */ `
${GLSL_PLACE_COMMON}
uniform float uLook;

attribute vec2 aGeo;
attribute vec4 aMeta;
attribute vec2 aWallN;

varying vec2 vGeo;
varying vec3 vP;
varying vec3 vWall;
varying float vSide;
varying float vDepth;
varying float vBakedAo;
varying mat3 vF;
flat varying vec4 vState;
flat varying vec3 vRampA;
flat varying vec3 vRampB;
flat varying vec3 vRampC;
flat varying float vId;

void main() {
  vec2 geoRad = aGeo / ${GEO_QUANT_SCALE.toFixed(1)};
  float hNorm = aMeta.x / 255.0;
  float side = aMeta.y;
  float domId = aMeta.z;
  float ao = aMeta.w / 255.0;

  vState = stateOf(domId, 0.0);
  vId = domId;
  vRampA = stateOf(domId, 1.0).rgb;
  vRampB = stateOf(domId, 2.0).rgb;
  vRampC = stateOf(domId, 3.0).rgb;

  // In Cine or Comic mode, show full terrain relief even if sealed in Kintsugi discovery
  float effFired = uLook > 0.5 ? max(vState.y, 1.0) : vState.y;
  float h = mix(0.25 + (hNorm - 0.25) * 0.22, hNorm, effFired);
  float r = side > 1.5 ? ${WALL_BASE_RADIUS.toFixed(4)} : 1.0 + (h - 0.25) * ${ELEVATION_SCALE.toFixed(4)};
  r += vState.x;

  mat3 F;
  vec3 p = placeBattleworld(geoRad, r, F);
  vF = F;
  vGeo = geoRad;
  vP = p;
  vSide = side;
  vDepth = side > 1.5 ? 1.0 : 0.0;
  vBakedAo = ao;
  vWall = F * vec3(aWallN, 0.0);

  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const SHARDS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
${GLSL_PLACE_COMMON}
${GLSL_NOISE_AND_PBR}
${GLSL_ATLAS_SAMPLER}

uniform sampler2D uReliefAo;
uniform sampler2D uNightLights;
uniform float uTime;
uniform float uDetail;
uniform float uMicroEnabled;

varying vec2 vGeo;
varying vec3 vP;
varying vec3 vWall;
varying float vSide;
varying float vDepth;
varying float vBakedAo;
varying mat3 vF;
flat varying vec4 vState;
flat varying vec3 vRampA;
flat varying vec3 vRampB;
flat varying vec3 vRampC;
flat varying float vId;

void main() {
  vec3 V = normalize(uEye - vP);
  float cl = max(0.08, cos(vGeo.y));
  vec3 dir = vec3(cos(vGeo.y) * sin(vGeo.x), sin(vGeo.y), cos(vGeo.y) * cos(vGeo.x));

  // Ceramic firing progression (in Cine/Comic looks, all territories display their biome colors)
  float grain = vnoise3(dir * 9.0 + vId) * 0.7 + vnoise3(dir * 28.0) * 0.3;
  float rawFired = uLook > 0.5 ? max(vState.y, 0.999) : vState.y;
  float f = rawFired * 1.3 - 0.15;
  float fired = smoothstep(grain - 0.06, grain + 0.06, f);
  float fireFront = fired * (1.0 - fired) * 4.0 * step(0.001, rawFired) * step(rawFired, 0.998);

  vec4 ground = stateOf(vId, 4.0);
  vec3 col;

  if (vSide > 0.5) {
    // Extruded Kintsugi clay + gold lip side walls
    vec3 N = normalize(vWall);
    vec2 wallUv = vec2(vGeo.x * 12.0, vDepth * 2.5);
    vec4 rockSample = sampleAtlasTile(0.0, wallUv);
    vec2 nOff = rockSample.xy * 2.0 - 1.0;
    N = normalize(N + vF[0] * nOff.x * 0.35 + vF[2] * nOff.y * 0.35);

    vec3 clay = mix(vec3(0.62, 0.55, 0.44), mix(vRampA, vec3(0.32, 0.19, 0.11), 0.5), fired) * (0.65 + 0.55 * rockSample.a);
    col = shadePbr(clay, 0.0, 0.84, N, V, vBakedAo * mix(1.0, 0.42, vDepth));

    // Molten gold rim along top lip & glowing abyss ember at deep base
    float goldSeam = smoothstep(0.24, 0.06, vDepth);
    col = mix(col, shadeGold(normalize(N * 0.8 + vF[2]), V, grain), goldSeam);
    col += vec3(1.4, 0.52, 0.10) * pow(vDepth, 3.6) * 0.7;
  } else {
    vec2 uv = vec2(vGeo.x / (2.0 * PI) + 0.5, vGeo.y / PI + 0.5);
    vec3 relSample = texture2D(uReliefAo, uv).rgb;
    float h = relSample.r;
    float texAo = relSample.g;
    float seamDist = relSample.b * 0.12;

    // Central-difference terrain normal from baked relief-ao.webp
    vec2 texel = vec2(1.0 / 1024.0, 1.0 / 512.0) * 1.4;
    float hx = texture2D(uReliefAo, uv + vec2(texel.x, 0.0)).r - texture2D(uReliefAo, uv - vec2(texel.x, 0.0)).r;
    float hy = texture2D(uReliefAo, uv + vec2(0.0, texel.y)).r - texture2D(uReliefAo, uv - vec2(0.0, texel.y)).r;
    vec2 slope = (vec2(hx, hy) / vec2(2.0 * texel.x * 2.0 * PI * cl, 2.0 * texel.y * PI)) * mix(0.5, 1.25, fired) * ${ELEVATION_SCALE.toFixed(4)};

    // Seamless spherical tile UVs into our 4x4 Material Atlas
    vec2 tileUv = vec2(vGeo.x * cl, vGeo.y) * 9.5;
    float steep = smoothstep(0.2, 0.72, length(slope));
    float upMix = smoothstep(0.32, 0.68, steep * 0.9 + smoothstep(0.48, 0.78, h));

    vec4 loMat = sampleAtlasTile(ground.x, tileUv);
    vec4 hiMat = sampleAtlasTile(ground.y, tileUv * 0.85 + 0.37);
    vec4 surfMat = mix(loMat, hiMat, upMix);
    vec4 porcMat = sampleAtlasTile(5.0, tileUv * 0.65);

    if (uMicroEnabled > 0.5 && uDetail > 0.15) {
      vec4 micro = sampleAtlasTile(ground.x, tileUv * 3.8);
      surfMat = mix(surfMat, micro, 0.35 * uDetail);
    }

    vec2 surfN = mix(porcMat.xy * 2.0 - 1.0, surfMat.xy * 2.0 - 1.0, fired) * mix(0.35, 0.95, fired);
    vec3 N0 = normalize(vF * vec3(-slope, 1.0));
    vec3 N = normalize(vF * vec3(-slope + surfN * 0.42, 1.0));

    // Celadon Kintsugi porcelain when sealed
    vec3 porcelain = vec3(0.76, 0.72, 0.64) * (0.78 + 0.32 * porcMat.a);
    porcelain = mix(porcelain, vec3(0.55, 0.70, 0.62), smoothstep(0.035, 0.008, seamDist) * 0.55);

    // Rich 3-stop domain glaze ramp when unsealed
    float rampT = clamp((h - 0.26) * 1.55 + (grain - 0.5) * 0.55, 0.0, 1.0);
    vec3 glaze = rampT < 0.48 ? mix(vRampA, vRampB, rampT / 0.48) : mix(vRampB, vRampC, (rampT - 0.48) / 0.52);
    glaze *= 0.72 + 0.52 * surfMat.a;

    float ao = mix(0.85, texAo * vBakedAo, 0.75) * mix(0.65, 1.0, smoothstep(0.008, 0.03, seamDist));
    float wet = ground.w * smoothstep(0.42, 0.25, h) * fired;
    float rough = mix(porcMat.b, clamp(surfMat.b - wet * 0.45, 0.08, 0.98), fired);
    float metal = (abs(ground.x - 9.0) < 0.5 ? 0.65 : 0.06) * fired;

    col = shadePbr(mix(porcelain, glaze, fired), metal, rough, N, V, ao);

    // Lava / arcane ground fissures (Apocalypse, Valley of Flame, Limbo)
    if (ground.z > 0.05 && fired > 0.2) {
      float lavaMask = smoothstep(0.48, 0.22, surfMat.a) * (1.0 - upMix * 0.6);
      col += vec3(2.8, 0.72, 0.10) * ground.z * lavaMask * fired * (0.65 + 0.35 * sin(uTime * 2.2 + vId));
    }

    // Night-side faction lights & Cine Doomsday incursion rim
    float dayFactor = smoothstep(-0.15, 0.38, dot(N0, uKey));
    vec3 nightGlow = texture2D(uNightLights, uv).rgb;
    float nightWeight = (1.0 - dayFactor) * (uLook > 0.5 && uLook < 1.5 ? 2.1 : 0.95) * fired;
    col += nightGlow * nightWeight;

    if (uLook > 0.5 && uLook < 1.5) {
      // Doomsday cyan/emerald backlit planetary limb
      float limb = pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 2.8);
      col += vec3(0.14, 0.78, 0.68) * limb * (0.4 + 0.6 * dayFactor) * 0.85;
    }

    // Comic 2015 ink outlines on borders & steep cliffs
    if (uLook > 1.5) {
      float inkEdge = smoothstep(0.011, 0.007, seamDist) + smoothstep(0.68, 0.88, steep) * 0.65;
      col = mix(col, vec3(0.06, 0.08, 0.07), clamp(inkEdge, 0.0, 0.85));
    } else {
      // Signature Kintsugi golden lip along every fracture seam
      float goldBorder = smoothstep(0.0135, 0.0095, seamDist + (grain - 0.5) * 0.002);
      col = mix(col, shadeGold(normalize(N0 + N * 0.25), V, grain), goldBorder);
    }

    // Active hover / selection golden-emerald pulse
    col += mix(vec3(0.95, 0.68, 0.22), vec3(0.25, 0.92, 0.58), uLook > 0.5 && uLook < 1.5 ? 0.7 : 0.25)
         * vState.z * smoothstep(0.032, 0.006, seamDist) * 0.65;
  }

  // Incandescent ceramic firing front when breaking a porcelain seal
  col += vec3(4.2, 1.45, 0.26) * fireFront;

  // Dim non-selected territories smoothly when inspecting a domain
  col *= mix(1.0, 0.44, vState.w);

  gl_FragColor = vec4(applyAerial(col, vP), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const OCEAN_VERTEX_SHADER = /* glsl */ `
${GLSL_PLACE_COMMON}

attribute vec2 aGeo;
varying vec2 vGeo;
varying vec3 vP;
varying mat3 vF;

void main() {
  mat3 F;
  vP = placeBattleworld(aGeo, ${OCEAN_RADIUS.toFixed(4)}, F);
  vF = F;
  vGeo = aGeo;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
${GLSL_PLACE_COMMON}
${GLSL_NOISE_AND_PBR}

uniform sampler2D uCoastField;
uniform float uTime;
uniform float uDetail;
uniform float uMicroEnabled;

varying vec2 vGeo;
varying vec3 vP;
varying mat3 vF;

void main() {
  vec3 V = normalize(uEye - vP);
  vec3 dir = vec3(cos(vGeo.y) * sin(vGeo.x), sin(vGeo.y), cos(vGeo.y) * cos(vGeo.x));

  vec2 uv = vec2(vGeo.x / (2.0 * PI) + 0.5, 0.5 - vGeo.y / PI);
  float signedCoast = (texture2D(uCoastField, uv).r * 255.0 - 127.5) / 127.0 * 0.12;
  float depth = -signedCoast;
  float shallow = exp(-max(0.0, depth) * 32.0);

  // Fast analytical dual-wave normal (mobile friendly: 2 trig evaluations instead of 21!)
  float w1 = sin(dir.x * 46.0 + dir.z * 38.0 + uTime * 1.1);
  float w2 = cos(dir.y * 52.0 - dir.x * 41.0 + uTime * 0.85);
  vec2 waveSlope = vec2(w1 - w2, w1 + w2) * 0.018;
  if (uMicroEnabled > 0.5 && uDetail > 0.1) {
    float w3 = sin(dir.x * 150.0 - dir.y * 130.0 + uTime * 1.8);
    waveSlope += vec2(w3, -w3) * 0.014 * uDetail;
  }

  vec3 N = normalize(vF * vec3(-waveSlope, 1.0));
  vec3 up = vF[2];
  float nv = max(0.02, dot(N, V));
  float fresnel = 0.03 + 0.92 * pow(1.0 - nv, 4.6);

  vec3 deepBody = uLook > 0.5 && uLook < 1.5 ? vec3(0.004, 0.035, 0.045) : vec3(0.008, 0.055, 0.062);
  vec3 midBody = uLook > 0.5 && uLook < 1.5 ? vec3(0.015, 0.15, 0.16) : vec3(0.024, 0.175, 0.155);
  vec3 body = mix(deepBody, midBody, exp(-max(0.0, depth) * 14.0));
  vec3 shallowBed = vec3(0.16, 0.42, 0.34);

  float sunLit = max(0.0, dot(up, uKey));
  vec3 col = mix(body, shallowBed, shallow * 0.68) * (0.35 + 0.85 * sunLit);

  // Specular sun glint + sky reflection
  vec3 skyRef = min(sampleEnv(reflect(-V, N), 0.25), vec3(0.92));
  col = mix(col, skyRef, clamp(fresnel * 0.78, 0.0, 0.85));
  float nh = max(0.0, dot(N, normalize(uKey + V)));
  col += vec3(2.4, 2.2, 1.8) * pow(nh, 320.0) * 0.55;

  // Coastal surf foam
  float lap = sin(depth * 380.0 + uTime * 1.2 + vnoise3(dir * 28.0) * 7.0) * 0.5 + 0.5;
  float foam = smoothstep(0.024, 0.006, depth) * smoothstep(0.45, 0.82, lap);
  col = mix(col, vec3(0.86, 0.94, 0.90) * (0.35 + 0.75 * sunLit), foam * 0.7);

  // Engraved Kintsugi golden contour ripples & molten gold seam floor between plates
  if (uLook < 1.5) {
    float ring = depth / 0.014;
    float goldLine = smoothstep(0.09, 0.02, abs(fract(ring) - 0.5)) * step(1.4, ring) * smoothstep(5.2, 2.0, ring);
    col = mix(col, shadeGold(N, V, 0.5), goldLine * 0.32);

    float meltMask = smoothstep(-0.009, -0.003, signedCoast);
    vec3 moltenGold = mix(vec3(2.2, 0.85, 0.16), shadeGold(up, V, 0.65), 0.72);
    col = mix(col, moltenGold, meltMask * (uLook < 0.5 ? 0.92 : 0.45));
  }

  gl_FragColor = vec4(applyAerial(col, vP), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SKY_BACKDROP_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

export const SKY_BACKDROP_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform mat4 uInvProjView;
uniform vec3 uEye;
uniform vec3 uKey;
uniform vec3 uFogColor;
uniform float uFlat;
uniform float uLook;

void main() {
  vec4 world = uInvProjView * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 rayDir = normalize(world.xyz / world.w - uEye);
  vec2 centered = (vUv - vec2(0.5, 0.52)) * vec2(1.25, 1.0);

  vec3 innerBg = uLook > 0.5 && uLook < 1.5 ? vec3(0.032, 0.095, 0.085) : vec3(0.048, 0.095, 0.075);
  vec3 outerBg = vec3(0.005, 0.013, 0.010);
  vec3 bg = mix(innerBg, outerBg, smoothstep(0.0, 0.76, length(centered)));

  // Atmospheric planetary halo around the 3D sphere
  float impact = length(cross(uEye, rayDir));
  float limb = exp(-max(0.0, impact - 1.0) * 14.5) * (1.0 - uFlat);
  float sunSide = 0.35 + 0.65 * smoothstep(-0.6, 0.9, dot(normalize(uEye - rayDir * dot(uEye, rayDir)), uKey));

  vec3 haloTint = uLook > 0.5 && uLook < 1.5 ? vec3(0.18, 0.86, 0.68) : uFogColor;
  gl_FragColor = vec4(mix(bg, haloTint, limb * sunSide * 0.78), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
