import * as THREE from 'three';
import type { LightRig } from './backdrops';

/**
 * Stepped light for the creator sets. Self-contained: no THREE lights, no
 * dependency on the area shaders or the lighting-dither experiment.
 *
 * - 4 bands with edges at N·L 0.18 / 0.42 / 0.68 (README look-dev rules).
 * - A narrow dither only at each band edge (`uDither`, about 0.06), using a
 *   2x2 Bayer pinned to a world-space texel grid (32 texels/m), so it does not
 *   crawl when the camera orbits.
 * - Shadows shift hue toward blue-violet and gain saturation; nothing is grey
 *   and nothing goes below the palette's darkest tone.
 * - Point lights (fire, lanterns, fireflies, dais glow) are banded the same way.
 */

export const MAX_STAGE_POINTS = 8;
export const STAGE_TEXELS_PER_M = 32;

export interface StagePoint {
  color: THREE.Color;
  intensity: number;
  pos: THREE.Vector3;
  range: number;
}

export interface StageUniforms {
  [name: string]: THREE.IUniform;
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uKeyCol: THREE.IUniform<THREE.Color>;
  uFillSky: THREE.IUniform<THREE.Color>;
  uFillGround: THREE.IUniform<THREE.Color>;
  uAmb: THREE.IUniform<THREE.Color>;
  uRimDir: THREE.IUniform<THREE.Vector3>;
  uRimCol: THREE.IUniform<THREE.Color>;
  uPtPos: THREE.IUniform<THREE.Vector3[]>;
  uPtCol: THREE.IUniform<THREE.Color[]>;
  uPtRange: THREE.IUniform<number[]>;
  uExposure: THREE.IUniform<number>;
  uDither: THREE.IUniform<number>;
  uHue: THREE.IUniform<number>;
  uTexel: THREE.IUniform<number>;
  uGrain: THREE.IUniform<number>;
  uFloor: THREE.IUniform<THREE.Color>;
}

/** One shared uniform block. Every set material reads it, so a rig swap is one write. */
export function createStageUniforms(): StageUniforms {
  return {
    uKeyDir: { value: new THREE.Vector3(-1, 1, 1).normalize() },
    uKeyCol: { value: new THREE.Color(1, 1, 1) },
    uFillSky: { value: new THREE.Color(0.3, 0.3, 0.3) },
    uFillGround: { value: new THREE.Color(0.2, 0.2, 0.2) },
    uAmb: { value: new THREE.Color(0.1, 0.1, 0.1) },
    uRimDir: { value: new THREE.Vector3(1, 1, -1).normalize() },
    uRimCol: { value: new THREE.Color(0, 0, 0) },
    uPtPos: { value: Array.from({ length: MAX_STAGE_POINTS }, () => new THREE.Vector3()) },
    uPtCol: { value: Array.from({ length: MAX_STAGE_POINTS }, () => new THREE.Color(0, 0, 0)) },
    uPtRange: { value: Array.from({ length: MAX_STAGE_POINTS }, () => 1) },
    uExposure: { value: 0.6 },
    uDither: { value: 0.06 },
    uHue: { value: 14 },
    uTexel: { value: STAGE_TEXELS_PER_M },
    uGrain: { value: 0.07 },
    // Palette v2's darkest tone (#2A1D2C), linear. Nothing on the set goes below it.
    uFloor: { value: new THREE.Color('#2A1D2C') },
  };
}

export interface RigTuning {
  exposure: number;
  dither: number;
  hue: number;
  fill: number;
  grain: number;
}

/** Write a rig into the shared uniforms. `points` are set extras already resolved to world space. */
export function applyRig(
  u: StageUniforms,
  rig: LightRig,
  points: readonly StagePoint[],
  tune: RigTuning,
): void {
  u.uKeyDir.value.set(...rig.key.dir).normalize();
  u.uKeyCol.value.set(rig.key.color).multiplyScalar(rig.key.intensity);
  u.uFillSky.value.set(rig.fill.sky).multiplyScalar(rig.fill.intensity * tune.fill);
  u.uFillGround.value.set(rig.fill.ground).multiplyScalar(rig.fill.intensity * tune.fill);
  u.uAmb.value.set(rig.ambient.color).multiplyScalar(rig.ambient.intensity);
  if (rig.rim) {
    u.uRimDir.value.set(...rig.rim.dir).normalize();
    u.uRimCol.value.set(rig.rim.color).multiplyScalar(rig.rim.intensity * 0.35);
  } else {
    u.uRimCol.value.setRGB(0, 0, 0);
  }
  for (let i = 0; i < MAX_STAGE_POINTS; i += 1) {
    const point = points[i];
    if (point) {
      u.uPtPos.value[i]!.copy(point.pos);
      u.uPtCol.value[i]!.copy(point.color).multiplyScalar(point.intensity);
      u.uPtRange.value[i] = Math.max(0.01, point.range);
    } else {
      u.uPtCol.value[i]!.setRGB(0, 0, 0);
      u.uPtRange.value[i] = 1;
    }
  }
  u.uExposure.value = tune.exposure;
  u.uDither.value = tune.dither;
  u.uHue.value = tune.hue;
  u.uGrain.value = tune.grain;
}

const VERT = /* glsl */ `
varying vec3 vW;
varying vec3 vCol;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  #ifdef USE_INSTANCING
    world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  #endif
  vW = world.xyz;
  #ifdef USE_COLOR
    vCol = color;
  #else
    vCol = vec3(1.0);
  #endif
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#define MAXP ${MAX_STAGE_POINTS}
uniform vec3 uAlbedo;
uniform vec3 uKeyDir; uniform vec3 uKeyCol;
uniform vec3 uFillSky; uniform vec3 uFillGround; uniform vec3 uAmb;
uniform vec3 uRimDir; uniform vec3 uRimCol;
uniform vec3 uPtPos[MAXP]; uniform vec3 uPtCol[MAXP]; uniform float uPtRange[MAXP];
uniform float uExposure, uDither, uHue, uTexel, uGrain;
uniform vec3 uFloor;
uniform sampler2D uMap; uniform float uUseMap, uSwap; uniform vec2 uMapSize;
uniform sampler2D uTop; uniform float uUseTop; uniform vec2 uTopSize, uTopOffset;
varying vec3 vW;
varying vec3 vCol;
varying vec2 vUv;
#include <common>
#include <fog_pars_fragment>
float sBayer2(vec2 c){ int x = int(mod(c.x, 2.)), y = int(mod(c.y, 2.)); int m[4] = int[4](0,2,3,1); return (float(m[y * 2 + x]) + .5) / 4.; }
float sHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sEdge(float v, float t, float zone, float th){ if (zone <= 1e-5) return step(t, v); return step(th, clamp((v - t) / zone + .5, 0., 1.)); }
float sBand(float v, float th){ return (sEdge(v, .18, uDither, th) + sEdge(v, .42, uDither, th) + sEdge(v, .68, uDither, th)) / 3.; }
vec3 sRgb2hsv(vec3 c){ vec4 K = vec4(0., -1. / 3., 2. / 3., -1.); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y), e = 1.0e-10; return vec3(abs(q.z + (q.w - q.y) / (6. * d + e)), d / (q.x + e), q.x); }
vec3 sHsv2rgb(vec3 c){ vec4 K = vec4(1., 2. / 3., 1. / 3., 3.); vec3 p = abs(fract(c.xxx + K.xyz) * 6. - K.www); return c.z * mix(K.xxx, clamp(p - K.xxx, 0., 1.), c.y); }
float sToward(float h, float target, float amt){ float d = mod(target - h + 540., 360.) - 180.; return mod(h + sign(d) * min(abs(d), amt), 360.); }
vec3 sL2S(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 sS2L(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
void main() {
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  vec3 an = abs(N);
  vec2 g = (an.x >= an.y && an.x >= an.z ? vW.zy : an.y >= an.z ? vW.xz : vW.xy) * uTexel;
  vec2 cell = floor(g);
  float th = sBayer2(cell);
  // Texture slots (Trailbound Artist TA-9). 1 = tile, world-planar at the set texel
  // density (one texture pixel per texel cell); 2 = decal on the mesh UVs, alpha-tested.
  vec3 base = uAlbedo;
  if (uUseMap > 1.5) {
    vec4 d = texture2D(uMap, vUv);
    if (d.a < .5) discard;
    base *= d.rgb;
  } else if (uUseMap > .5) {
    vec2 t = uSwap > .5 ? cell.yx : cell;
    base *= texture2D(uMap, (t + .5) / uMapSize).rgb;
  }
  // Plan map for upward faces (grove dais caps): texel = g + offset, alpha 0 falls back.
  if (uUseTop > .5 && an.y >= an.x && an.y >= an.z) {
    vec4 p = texture2D(uTop, (cell + uTopOffset + .5) / uTopSize);
    if (p.a >= .5) base = uAlbedo * p.rgb;
  }
  vec3 albedo = base * vCol * (1. + (sHash(cell + floor(vW.y * 0.5) * 17.) - .5) * uGrain);
  // Flat-face guard (as Character Forge): a facet has one N·L, so no dither there.
  float kd = dot(N, uKeyDir);
  float key = (sEdge(kd, .18, 0., th) + sEdge(kd, .42, 0., th) + sEdge(kd, .68, 0., th)) / 3.;
  vec3 light = uAmb + mix(uFillGround, uFillSky, N.y * .5 + .5) + uKeyCol * key;
  float lit = key;
  for (int i = 0; i < MAXP; i++) {
    vec3 L = uPtPos[i] - vW; float d = length(L);
    float a = clamp(1. - d / uPtRange[i], 0., 1.); a *= a;
    float b = sBand(a * max(dot(N, L / max(d, 1e-4)), 0.) * 1.6, th);
    light += uPtCol[i] * b;
    lit = max(lit, b * min(1., dot(uPtCol[i], vec3(.33)) * 1.5));
  }
  light += uRimCol * step(.55, dot(N, uRimDir));
  vec3 col = albedo * light * uExposure;
  // Shadow hue shift in sRGB HSV: toward 250 deg, a little more saturated.
  vec3 hsv = sRgb2hsv(sL2S(col));
  float shade = 1. - lit;
  hsv.x = sToward(hsv.x * 360., 250., uHue * shade) / 360.;
  hsv.y = min(hsv.y + .12 * shade, .9);
  col = sS2L(sHsv2rgb(hsv));
  col = max(col, uFloor);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface StageMaterialOptions {
  vertexColors?: boolean;
  side?: THREE.Side;
  /** Texture slot. Tiles sample world-planar; `decal` samples the mesh UVs and alpha-tests. */
  map?: THREE.Texture | null;
  decal?: boolean;
  /** Swap u and v for tiles with a grain direction (horizontal beams). */
  swap?: boolean;
  /** Plan map for upward faces, positioned in texels (`offset` is added to the world texel). */
  top?: { map: THREE.Texture; offset: readonly [number, number] } | null;
}

const cache = new Map<string, THREE.ShaderMaterial>();

function textureSize(texture: THREE.Texture, out: THREE.Vector2): void {
  const image = texture.image as { width?: number; height?: number } | undefined;
  if (image?.width && image.height) out.set(image.width, image.height);
}

/** Shared material per colour for one uniform block. `vertexColors` multiplies the albedo. */
export function stageMaterial(
  uniforms: StageUniforms,
  color: string,
  options: StageMaterialOptions = {},
): THREE.ShaderMaterial {
  const map = options.map ?? null;
  const top = options.top ?? null;
  const key = [
    color,
    options.vertexColors ? 1 : 0,
    options.side ?? THREE.FrontSide,
    map?.uuid ?? '',
    options.decal ? 'd' : '',
    options.swap ? 's' : '',
    top ? `${top.map.uuid}@${top.offset.join(',')}` : '',
  ].join('|');
  const hit = cache.get(key);
  if (hit && hit.uniforms.uKeyDir === uniforms.uKeyDir) return hit;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsLib.fog,
      ...uniforms,
      uAlbedo: { value: new THREE.Color(color) },
      uMap: { value: map },
      uUseMap: { value: map ? (options.decal ? 2 : 1) : 0 },
      uSwap: { value: options.swap ? 1 : 0 },
      uMapSize: { value: new THREE.Vector2(32, 32) },
      uTop: { value: top?.map ?? null },
      uUseTop: { value: top ? 1 : 0 },
      uTopSize: { value: new THREE.Vector2(128, 128) },
      uTopOffset: { value: new THREE.Vector2(...(top?.offset ?? [0, 0])) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
    vertexColors: options.vertexColors === true,
    side: options.side ?? THREE.FrontSide,
  });
  material.name = `tb-stage:${color}${map ? `:${map.name}` : ''}`;
  if (map || top) {
    // Textures load async; pick up their real pixel size once they have one.
    const size = material.uniforms.uMapSize!.value as THREE.Vector2;
    const topSize = material.uniforms.uTopSize!.value as THREE.Vector2;
    material.onBeforeRender = () => {
      if (map) textureSize(map, size);
      if (top) textureSize(top.map, topSize);
    };
  }
  cache.set(key, material);
  return material;
}

/** Drop cached materials (the stage disposes them with its sets). */
export function clearStageMaterials(): void {
  for (const material of cache.values()) material.dispose();
  cache.clear();
}

/** Unlit, fogged: flames, glow caps, moon, window light. */
export function glowMaterial(
  color: string,
  options: { additive?: boolean; opacity?: number; fog?: boolean } = {},
): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color,
    fog: options.fog ?? true,
    transparent: options.additive === true || (options.opacity ?? 1) < 1,
    opacity: options.opacity ?? 1,
    depthWrite: options.additive !== true,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
  material.name = `tb-glow:${color}`;
  return material;
}

/** Sky dome: top / mid / horizon, stepped into bands with a narrow dither. */
export function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHor: { value: new THREE.Color() },
      uSteps: { value: 10 },
      // Elevation (sin) where the gradient reaches the top colour. The creator camera
      // sees about 0 to 0.3 above the horizon, so the full top/mid/horizon ramp shows.
      uSpan: { value: 0.34 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uHor; uniform float uSteps, uSpan;
      varying vec3 vDir;
      float b2(vec2 c){ int x = int(mod(c.x, 2.)), y = int(mod(c.y, 2.)); int m[4] = int[4](0,2,3,1); return (float(m[y * 2 + x]) + .5) / 4.; }
      void main() {
        float t = clamp((vDir.y + .02) / uSpan, 0., 1.);
        float q = t * uSteps;
        float f = fract(q);
        float th = b2(floor(gl_FragCoord.xy / 2.));
        float s = (floor(q) + step(1. - .18 * th, f)) / uSteps;
        vec3 c = s < .45 ? mix(uHor, uMid, s / .45) : mix(uMid, uTop, (s - .45) / .55);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}
