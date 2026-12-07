/**
 * Character Forge bodies for the town crowd (`area/ct/crowd.js`).
 *
 * crowd.js asks `window.TBCharacters` for two things:
 *   planCrowd(area, count) -> { count, cap, members[{ role, tier, seed, look }] }
 *   crowdProvider()        -> body provider (create / flush / reset / attach)
 *
 * Every member gets a seeded recipe from `core/people/crowd-looks.ts`, so the
 * same person always looks the same. Detail follows distance to the player:
 *
 *   full      nearest `fullCount` members inside `fullRadius`: skinned CF
 *             bodies playing Idle / Walk (Hover for winged races).
 *   impostor  everyone else crowd.js still draws: an 8-direction snapshot of
 *             that member's own body, captured once at the camera pitch into
 *             one atlas and drawn as one instanced billboard (one draw call).
 *   peg       crowd.js's instanced capsule, while a body is still building,
 *             when CF is off, or when the mid tier is set to pegs.
 *
 * Built bodies are pooled in an LRU keyed by member seed, so walking back and
 * forth does not rebuild. Builds run one at a time through the sliced CF
 * build (4 ms steps), nearest member first, full bodies before impostors.
 */
import * as THREE from 'three';
import {
  applyCrowdOverride,
  crowdCapFor,
  crowdLookFor,
  crowdTier,
  CROWD_CAP_BY_TIER,
  type CrowdAge,
  type CrowdLook,
  type CrowdLookBlock,
  type CrowdLookOverride,
} from '../../core/people/crowd-looks';
import { isForgeRace, type ForgeRaceId } from '../../core/people/races';
import type { SettlementTierId } from '../../core/world/settlement-tiers';
import {
  buildCrowdAvatar,
  forgePresentation,
  forgeReady,
  generateCrowdRecipe,
  type AvatarBody,
  type ForgeRaceMetrics,
} from './forge';

export type MidMode = 'impostor' | 'peg' | 'hidden';

export interface CrowdBodySettings {
  /** Off draws every crowd member as a peg. */
  enabled: boolean;
  fullCount: number;
  /** Metres. Members further than this never get a full body. */
  fullRadius: number;
  midMode: MidMode;
  /** Full bodies cast shadows. Costs one extra draw per mesh. */
  shadows: boolean;
  /** Full bodies past this rank animate every other frame. */
  fullRateRank: number;
  /** Active crowd bodies per settlement tier. */
  caps: Record<SettlementTierId, number>;
  /** Dev: force every member to this race ('' = settlement mix). */
  forceRace: string;
  /** Dev: force every member to this age ('' = settlement mix). */
  forceAge: string;
  /** Dev: member i gets race i % 17, so every race is on screen. */
  allRaces: boolean;
  /** Metres added to a winged race (imp, pixie) while it hovers in place. */
  flyerLift: number;
}

export const DEFAULT_CROWD_BODY_SETTINGS: CrowdBodySettings = {
  enabled: true,
  fullCount: 32,
  fullRadius: 36,
  midMode: 'impostor',
  shadows: false,
  fullRateRank: 16,
  caps: { ...CROWD_CAP_BY_TIER },
  forceRace: '',
  forceAge: '',
  allRaces: false,
  flyerLift: 0.12,
};

export interface CrowdBodyStats {
  enabled: boolean;
  forge: boolean;
  handles: number;
  full: number;
  impostor: number;
  peg: number;
  hidden: number;
  queued: number;
  building: boolean;
  built: number;
  buildMsAvg: number;
  buildMsMax: number;
  cached: number;
  atlasUsed: number;
  atlasSlots: number;
  capturePitch: number;
  fullCount: number;
  midMode: MidMode;
  cap: number;
  tier: string;
  /** Distinct races among members drawn as full bodies or impostors. */
  racesShown: number;
  children: number;
  elders: number;
  /** Builds that went through `CF.recipeFromSeed`. */
  seeded: number;
}

/* ------------------------------------------------------------------ */
/* Loose shapes from crowd.js (untyped JS).                            */

interface CrowdArch {
  id?: string;
  role?: string;
  tier?: string;
  seed?: number;
  n?: number;
  look?: CrowdLook | null;
}

interface PegHandle {
  apply?(arch: CrowdArch): void;
  setVisible?(v: boolean): void;
  setMoving?(v: boolean): void;
  setLod?(l: number): void;
  place?(x: number, y: number, z: number, yaw: number): void;
  dispose?(): void;
}

interface PegProvider {
  create(arch: CrowdArch): PegHandle | null;
  flush?(): void;
}

interface CrowdCtx {
  scene?: THREE.Scene;
  camera?: THREE.Camera;
  players?: Array<{ x: number; z: number } | null>;
}

interface AreaLike {
  area?: {
    kind?: string;
    placeSeed?: number;
    culture?: string | null;
    settlement?: { tier?: string } | null;
  };
  population?: {
    seed?: number;
    crowd?: CrowdLookBlock | null;
  } | null;
}

/* ------------------------------------------------------------------ */
/* State                                                               */

const settings: CrowdBodySettings = {
  ...DEFAULT_CROWD_BODY_SETTINGS,
  caps: { ...DEFAULT_CROWD_BODY_SETTINGS.caps },
};
let currentTier: SettlementTierId = 'village';
let currentCap = 0;

type Rep = 'none' | 'peg' | 'impostor' | 'full';

interface CacheEntry {
  seed: number;
  look: CrowdLook;
  body: AvatarBody;
  owner: Handle | null;
  used: number;
  /** Race metrics with the crowd age scale (`meta.scale`) folded into `scale`. */
  metrics: ForgeRaceMetrics | null;
  /** Winged race: hovers in place, never ground-snapped. */
  flyer: boolean;
  shadowed: boolean;
}

interface Handle {
  arch: CrowdArch | null;
  /** Settlement look before dev overrides. */
  base: CrowdLook | null;
  look: CrowdLook | null;
  /** Current flyer lift in metres, eased toward the target. */
  lift: number;
  seed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  moving: boolean;
  visible: boolean;
  alive: boolean;
  rep: Rep;
  peg: PegHandle | null;
  pegShown: boolean;
  full: CacheEntry | null;
  d2: number;
  rank: number;
  frame: number;
  /** Seed whose atlas slot this handle shows (own or a template). */
  shownSeed: number;
  api: Record<string, unknown>;
}

const live = new Set<Handle>();
const cache = new Map<number, CacheEntry>();
const looks = new Map<number, CrowdLook>();
const pending = new Map<number, { look: CrowdLook; full: boolean; d2: number }>();
let building = false;
/**
 * Earliest time (performance.now) the next build may start. Builds run long
 * synchronous steps, so each one is followed by a short gap that hands the
 * next frames back to the game. Time-based, not flush-counted: the crowd
 * flush rate drops while builds run.
 */
let nextBuildAt = 0;
let kickTimer: ReturnType<typeof setTimeout> | null = null;
let seededCount = 0;
/** Built bodies waiting for their impostor capture (one per frame). */
const captureQueue: number[] = [];
let override: CrowdLookOverride | null = null;
let builtCount = 0;
let buildMsSum = 0;
let buildMsMax = 0;
let clock = 0;
let lastFlushMs = 0;
let rankAcc = 1;
let ctx: CrowdCtx | null = null;
let fallback: PegProvider | null = null;
let group: THREE.Group | null = null;
let generation = 0;

/* ------------------------------------------------------------------ */
/* Impostor atlas                                                      */

const CELL_W = 32;
const CELL_H = 56;
const DIRS = 8;
const ATLAS_W = 2048;
const ATLAS_H = 2048;
const COLS = Math.floor(ATLAS_W / CELL_W);
const ROWS = Math.floor(ATLAS_H / CELL_H);
const SLOT_PER_ROW = Math.floor(COLS / DIRS);
const SLOTS = SLOT_PER_ROW * ROWS;
/** Frame in metres around the capture target. Fits a goliath at hero scale. */
const FRAME_H = 2.6;
const FRAME_W = (FRAME_H * CELL_W) / CELL_H;
const TARGET_Y = 1.0;

interface SlotRec {
  slot: number;
  used: number;
  seed: number;
  flyer: boolean;
}

interface Atlas {
  rt: THREE.WebGLRenderTarget;
  renderer: THREE.WebGLRenderer;
  slots: Map<number, SlotRec>;
  free: number[];
  pitch: number;
  mesh: THREE.InstancedMesh;
  cellAttr: THREE.InstancedBufferAttribute;
  cap: number;
  scene: THREE.Scene;
  cam: THREE.OrthographicCamera;
}
let atlas: Atlas | null = null;
/**
 * Stand-in impostors while a member's own body is still queued: the first
 * captured member with the same race, body type, and role (then race and body
 * type, then race). The crowd turns into Forge people after a handful of
 * builds and sharpens to each person's own look as the queue drains.
 */
const templates = new Map<string, number>();

function templateKeys(look: CrowdLook): string[] {
  const kid = look.age === 'child' ? 'k' : 'g';
  const keys = [
    `${look.race}|${look.bodyType}|${look.role}`,
    `${look.race}|${kid}|${look.bodyType}`,
    `${look.race}|${kid}`,
  ];
  if (kid === 'k') keys.push('k');
  return keys;
}

function impostorSlot(a: Atlas, h: Handle): SlotRec | null {
  const own = a.slots.get(h.seed);
  if (own) return own;
  if (!h.look) return null;
  for (const key of templateKeys(h.look)) {
    const seed = templates.get(key);
    const rec = seed !== undefined ? a.slots.get(seed) : undefined;
    if (rec) return rec;
  }
  return null;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _fwd = new THREE.Vector3();

function impostorMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        map: { value: null },
        cell: { value: new THREE.Vector2(CELL_W / ATLAS_W, CELL_H / ATLAS_H) },
        size: { value: new THREE.Vector2(FRAME_W, FRAME_H) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec2 aCell;
      uniform vec2 cell;
      uniform vec2 size;
      varying vec2 vUv;
      void main() {
        vUv = (aCell + uv) * cell;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, ${TARGET_Y.toFixed(2)}, 0.0, 1.0);
        mvPosition.xy += position.xy * size;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D map;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.5) discard;
        gl_FragColor = vec4(c.rgb, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  mat.uniforms.map!.value = map;
  mat.userData.tbOwnMat = 1;
  mat.userData.tbKeep = 1;
  return mat;
}

/**
 * Twin for the town's edge-mask pass (`paintMask` in town-session.js): the
 * same billboard and cutout, writing depth, a camera-facing normal, and the
 * fog fade the mask expects.
 */
function impostorMaskMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map },
      cell: { value: new THREE.Vector2(CELL_W / ATLAS_W, CELL_H / ATLAS_H) },
      size: { value: new THREE.Vector2(FRAME_W, FRAME_H) },
      mFogN: { value: 1e5 },
      mFogF: { value: 1e6 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aCell;
      uniform vec2 cell;
      uniform vec2 size;
      varying vec2 vUv;
      varying float vMaskD;
      void main() {
        vUv = (aCell + uv) * cell;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, ${TARGET_Y.toFixed(2)}, 0.0, 1.0);
        mvPosition.xy += position.xy * size;
        vMaskD = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float mFogN, mFogF;
      varying vec2 vUv;
      varying float vMaskD;
      void main() {
        if (texture2D(map, vUv).a < 0.5) discard;
        float fg = smoothstep(mFogN, mFogF, vMaskD);
        gl_FragColor = vec4(gl_FragCoord.z, 0.5, 0.5, 1.0 - 0.49 * fg);
      }
    `,
  });
  mat.toneMapped = false;
  mat.userData.tbKeep = 1;
  return mat;
}

function ensureAtlas(): Atlas | null {
  const renderer = (globalThis as { TBRenderer?: THREE.WebGLRenderer }).TBRenderer ?? null;
  if (!renderer || !group) return null;
  if (atlas && atlas.renderer === renderer && atlas.mesh.parent === group) return atlas;
  if (atlas) disposeAtlas();
  const rt = new THREE.WebGLRenderTarget(ATLAS_W, ATLAS_H, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: true,
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  // uv (0..1) maps into one cell; position spans -0.5..0.5 and is scaled by `size`.
  const cap = Math.max(64, settingsCapCeiling());
  const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
  geo.setAttribute('aCell', cellAttr);
  const mesh = new THREE.InstancedMesh(geo, impostorMaterial(rt.texture), cap);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'tb-crowd-impostors';
  mesh.userData.tbKeep = 1;
  mesh.userData.tbOwnMat = 1;
  mesh.userData.tbMaskMat = impostorMaskMaterial(rt.texture);
  group.add(mesh);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(0.6, 1, 0.8);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(
    -FRAME_W / 2,
    FRAME_W / 2,
    FRAME_H / 2,
    -FRAME_H / 2,
    0.1,
    40,
  );
  const free: number[] = [];
  for (let i = SLOTS - 1; i >= 0; i--) free.push(i);
  atlas = {
    rt,
    renderer,
    slots: new Map(),
    free,
    pitch: currentPitch(),
    mesh,
    cellAttr,
    cap,
    scene,
    cam,
  };
  return atlas;
}

function settingsCapCeiling(): number {
  let max = 0;
  for (const v of Object.values(settings.caps)) max = Math.max(max, v);
  return Math.max(max, currentCap, 256);
}

function disposeAtlas(): void {
  if (!atlas) return;
  atlas.mesh.removeFromParent();
  atlas.mesh.geometry.dispose();
  (atlas.mesh.material as THREE.Material).dispose();
  (atlas.mesh.userData.tbMaskMat as THREE.Material | undefined)?.dispose();
  atlas.rt.dispose();
  atlas = null;
}

function currentPitch(): number {
  const cam = ctx?.camera;
  if (!cam) return 50;
  cam.getWorldDirection(_fwd);
  const deg = (Math.asin(Math.max(-1, Math.min(1, -_fwd.y))) * 180) / Math.PI;
  return Math.round(deg / 5) * 5;
}

function cameraAzimuthTo(x: number, z: number): number {
  const cam = ctx?.camera;
  if (!cam) return 0;
  return Math.atan2(cam.position.x - x, cam.position.z - z);
}

/** Render 8 directions of one built body into its atlas slot. */
function capture(entry: CacheEntry): boolean {
  const a = ensureAtlas();
  if (!a) return false;
  let rec = a.slots.get(entry.seed);
  if (!rec) {
    let slot = a.free.pop();
    if (slot === undefined) slot = evictSlot(a);
    if (slot === undefined) return false;
    rec = { slot, used: clock, seed: entry.seed, flyer: entry.flyer };
    a.slots.set(entry.seed, rec);
  }
  const renderer = a.renderer;
  const obj = entry.body.object3D;
  const prevParent = obj.parent;
  const prevVisible = obj.visible;
  const prevPos = obj.position.clone();
  const prevRot = obj.rotation.y;
  const prevScale = obj.scale.x;
  const prevTarget = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  const prevColor = new THREE.Color();
  renderer.getClearColor(prevColor);
  const prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.autoUpdate;
  a.scene.add(obj);
  obj.visible = true;
  obj.position.set(0, 0, 0);
  obj.rotation.y = 0;
  obj.scale.setScalar(entry.metrics?.scale ?? 1);
  obj.updateMatrixWorld(true);
  renderer.autoClear = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  const pitch = (a.pitch * Math.PI) / 180;
  const col0 = (rec.slot % SLOT_PER_ROW) * DIRS;
  const row = Math.floor(rec.slot / SLOT_PER_ROW);
  try {
    for (let d = 0; d < DIRS; d++) {
      const az = (d / DIRS) * Math.PI * 2;
      a.cam.position.set(
        Math.sin(az) * Math.cos(pitch) * 10,
        TARGET_Y + Math.sin(pitch) * 10,
        Math.cos(az) * Math.cos(pitch) * 10,
      );
      a.cam.lookAt(0, TARGET_Y, 0);
      a.cam.updateMatrixWorld(true);
      const x = (col0 + d) * CELL_W;
      const y = row * CELL_H;
      a.rt.viewport.set(x, y, CELL_W, CELL_H);
      a.rt.scissor.set(x, y, CELL_W, CELL_H);
      a.rt.scissorTest = true;
      renderer.setRenderTarget(a.rt);
      renderer.clear(true, true, false);
      renderer.render(a.scene, a.cam);
    }
  } finally {
    a.rt.scissorTest = false;
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.shadowMap.autoUpdate = prevShadow;
    if (prevParent) prevParent.add(obj);
    else a.scene.remove(obj);
    obj.visible = prevVisible;
    obj.position.copy(prevPos);
    obj.rotation.y = prevRot;
    obj.scale.setScalar(prevScale);
  }
  rec.used = clock;
  for (const key of templateKeys(entry.look))
    if (!templates.has(key)) templates.set(key, entry.seed);
  return true;
}

function evictSlot(a: Atlas): number | undefined {
  const shown = new Set<number>();
  for (const h of live) if (h.rep === 'impostor' && h.shownSeed >= 0) shown.add(h.shownSeed);
  let worst: number | null = null;
  let worstUsed = Infinity;
  for (const [seed, rec] of a.slots) {
    if (shown.has(seed)) continue;
    if (rec.used < worstUsed) {
      worstUsed = rec.used;
      worst = seed;
    }
  }
  if (worst === null) return undefined;
  const rec = a.slots.get(worst)!;
  a.slots.delete(worst);
  for (const [key, seed] of templates) if (seed === worst) templates.delete(key);
  return rec.slot;
}

/* ------------------------------------------------------------------ */
/* Recipes, builds, cache                                              */

function currentOverride(): CrowdLookOverride | null {
  const race = isForgeRace(settings.forceRace) ? (settings.forceRace as ForgeRaceId) : null;
  const age = ['child', 'young', 'adult', 'elder'].includes(settings.forceAge)
    ? (settings.forceAge as CrowdAge)
    : null;
  if (!race && !age && !settings.allRaces) return null;
  return { race, age, allRaces: settings.allRaces };
}

/** Re-apply the dev overrides to every live member. Bodies of the old look go back to the cache. */
function relook(): void {
  const next = currentOverride();
  if (JSON.stringify(next) === JSON.stringify(override)) return;
  override = next;
  pending.clear();
  for (const h of live) {
    if (!h.base) continue;
    h.look = applyCrowdOverride(h.base, override);
    if (h.look.seed !== h.seed) {
      if (h.rep === 'full') setRep(h, 'none');
      h.seed = h.look.seed;
      h.shownSeed = -1;
    }
  }
}

function lookOf(arch: CrowdArch | null): CrowdLook | null {
  if (!arch) return null;
  if (arch.look) return arch.look;
  const seed = (arch.seed ?? 0) >>> 0;
  let look = looks.get(seed);
  if (!look) {
    look = crowdLookFor(
      { seed, mix: [], culture: null, tier: arch.tier ?? 'village' },
      arch.n ?? 0,
    );
    look = { ...look, seed };
    looks.set(seed, look);
  }
  return look;
}

function metricsOf(body: AvatarBody): ForgeRaceMetrics | null {
  const raw = body.object3D.userData.cfMetrics as ForgeRaceMetrics | undefined;
  if (!raw || !(raw.heightM > 0) || !(raw.strideM > 0) || !(raw.walkDuration > 0)) return null;
  return raw;
}

function request(h: Handle, full: boolean): void {
  if (!h.look) return;
  if (captureQueue.includes(h.seed)) return;
  const prev = pending.get(h.seed);
  if (prev) {
    prev.full = prev.full || full;
    prev.d2 = Math.min(prev.d2, h.d2);
    return;
  }
  pending.set(h.seed, { look: h.look, full, d2: h.d2 });
}

function pumpBuilds(): void {
  if (performance.now() < nextBuildAt) {
    kickSoon(nextBuildAt - performance.now());
    return;
  }
  if (building || !pending.size || !settings.enabled || !forgeReady().ok) return;
  let best: number | null = null;
  let bestScore = Infinity;
  for (const [seed, p] of pending) {
    const score = p.d2 + (p.full ? 0 : 1e7);
    if (score < bestScore) {
      bestScore = score;
      best = seed;
    }
  }
  if (best === null) return;
  const job = pending.get(best)!;
  pending.delete(best);
  building = true;
  const gen = generation;
  const started = performance.now();
  let made;
  try {
    made = generateCrowdRecipe(job.look);
  } catch {
    building = false;
    return;
  }
  const { recipe, meta } = made;
  void buildCrowdAvatar(recipe, { texSize: 128, budgetMs: 6 }).then((body) => {
    building = false;
    if (!body) {
      kickSoon(0);
      return;
    }
    const ms = performance.now() - started;
    // CF builds run long synchronous steps (about 45 ms median, worst near
    // 900 ms headless). Give the next frames to the game before the next one.
    const gap = ms > 120 ? 90 : ms > 40 ? 40 : 16;
    nextBuildAt = performance.now() + gap;
    if (meta) seededCount++;
    builtCount++;
    buildMsSum += ms;
    buildMsMax = Math.max(buildMsMax, ms);
    if (gen !== generation || !group) {
      body.dispose();
      return;
    }
    const entry: CacheEntry = {
      seed: job.look.seed,
      look: job.look,
      body,
      owner: null,
      used: clock,
      metrics: scaledMetrics(metricsOf(body), meta?.scale ?? 1),
      flyer: !!metricsOf(body)?.flyer,
      shadowed: false,
    };
    body.object3D.visible = false;
    body.object3D.name = 'CF_crowd';
    body.object3D.userData.tbPerson = 1;
    group.add(body.object3D);
    cache.set(entry.seed, entry);
    // Capture on a later frame so a build and an 8-view bake never share one.
    captureQueue.push(entry.seed);
    trimCache();
    kickSoon(16);
  });
}

/**
 * Run the capture and build pumps on a timer as well as from the crowd
 * flush, so a slow flush rate never stalls the queue. One capture or one
 * build start per tick, never both.
 */
function kickSoon(delayMs: number): void {
  if (kickTimer !== null || !group) return;
  kickTimer = setTimeout(
    () => {
      kickTimer = null;
      if (!group || !settings.enabled) return;
      if (captureQueue.length) {
        pumpCaptures();
        kickSoon(16);
        return;
      }
      pumpBuilds();
    },
    Math.max(0, delayMs),
  );
}

/** Fold the crowd age scale into the race scale, so the presentation and stride use the real size. */
function scaledMetrics(m: ForgeRaceMetrics | null, ageScale: number): ForgeRaceMetrics | null {
  if (!m) return null;
  if (!(ageScale > 0) || ageScale === 1) return m;
  return { ...m, scale: (m.scale && m.scale > 0 ? m.scale : 1) * ageScale };
}

function pumpCaptures(): void {
  while (captureQueue.length) {
    const e = cache.get(captureQueue.shift()!);
    if (e) {
      capture(e);
      return;
    }
  }
}

function cacheLimit(): number {
  return Math.max(8, Math.round(settings.fullCount * 1.5) + 8);
}

function trimCache(): void {
  const limit = cacheLimit();
  if (cache.size <= limit) return;
  const idle = [...cache.values()].filter((e) => !e.owner).sort((a, b) => a.used - b.used);
  for (const e of idle) {
    if (cache.size <= limit) break;
    cache.delete(e.seed);
    e.body.object3D.removeFromParent();
    e.body.dispose();
  }
}

function clearCache(): void {
  for (const e of cache.values()) {
    e.body.object3D.removeFromParent();
    e.body.dispose();
  }
  cache.clear();
  pending.clear();
  looks.clear();
  templates.clear();
  recapQueue.length = 0;
  captureQueue.length = 0;
  if (atlas) {
    atlas.slots.clear();
    atlas.free.length = 0;
    for (let i = SLOTS - 1; i >= 0; i--) atlas.free.push(i);
    atlas.mesh.count = 0;
  }
}

/* ------------------------------------------------------------------ */
/* Handles                                                             */

function showPeg(h: Handle, on: boolean): void {
  if (on) {
    if (!h.peg && fallback && h.arch) h.peg = fallback.create(h.arch);
    else if (h.peg && !h.pegShown && h.arch) h.peg.apply?.(h.arch);
    if (h.peg) {
      h.pegShown = true;
      h.peg.setVisible?.(true);
      h.peg.setMoving?.(h.moving);
      h.peg.place?.(h.x, h.y, h.z, h.yaw);
    }
  } else if (h.peg && h.pegShown) {
    h.peg.setVisible?.(false);
    h.pegShown = false;
  }
}

function releaseFull(h: Handle): void {
  if (!h.full) return;
  const e = h.full;
  e.owner = null;
  e.used = clock;
  e.body.object3D.visible = false;
  h.full = null;
}

function setRep(h: Handle, rep: Rep): void {
  if (h.rep === rep) return;
  if (h.rep === 'full' && rep !== 'full') releaseFull(h);
  if (rep !== 'peg') showPeg(h, false);
  h.rep = rep;
}

function makeHandle(): Handle {
  const h: Handle = {
    arch: null,
    base: null,
    look: null,
    lift: 0,
    seed: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    phase: 0,
    moving: false,
    visible: false,
    alive: true,
    rep: 'none',
    peg: null,
    pegShown: false,
    full: null,
    d2: 1e18,
    rank: 1e9,
    frame: 0,
    shownSeed: -1,
    api: {},
  };
  h.api = {
    object3d: null,
    setMoving(v: boolean) {
      h.moving = !!v;
    },
    setLod() {},
    setVisible(v: boolean) {
      h.visible = !!v;
      if (!h.visible) {
        setRep(h, 'none');
      }
    },
    apply(arch: CrowdArch) {
      setRep(h, 'none');
      h.arch = arch;
      h.base = lookOf(arch);
      h.look = h.base ? applyCrowdOverride(h.base, override) : null;
      h.lift = 0;
      h.seed = h.look ? h.look.seed : (arch?.seed ?? 0) >>> 0;
      h.alive = true;
      live.add(h);
    },
    place(x: number, y: number, z: number, yaw: number, phase?: number, moving?: boolean) {
      h.x = x;
      h.y = y;
      h.z = z;
      h.yaw = yaw;
      if (typeof phase === 'number') h.phase = phase;
      if (typeof moving === 'boolean') h.moving = moving;
      h.visible = true;
    },
    update() {},
    dispose() {
      setRep(h, 'none');
      if (h.peg) h.peg.dispose?.();
      h.peg = null;
      h.pegShown = false;
      h.alive = false;
      live.delete(h);
      h.arch = null;
      h.base = null;
      h.look = null;
      if (!pool.includes(h)) pool.push(h);
    },
  };
  return h;
}

/* ------------------------------------------------------------------ */
/* Per frame                                                           */

function viewer(): { x: number; z: number } {
  const ps = ctx?.players;
  const p = ps && ps[0];
  if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) return { x: p.x, z: p.z };
  return { x: 0, z: 0 };
}

const ranked: Handle[] = [];

function rerank(): void {
  ranked.length = 0;
  for (const h of live) if (h.visible) ranked.push(h);
  ranked.sort((a, b) => a.d2 - b.d2);
  for (let i = 0; i < ranked.length; i++) ranked[i]!.rank = i;
}

function wantFor(h: Handle): Rep {
  if (!h.visible) return 'none';
  const cf = settings.enabled && forgeReady().ok;
  if (!cf) return 'peg';
  const r = settings.fullRadius;
  const keep = h.rep === 'full';
  const rankOk = h.rank < settings.fullCount + (keep ? 4 : 0);
  const distOk = h.d2 < (keep ? (r + 6) * (r + 6) : r * r);
  if (rankOk && distOk) return 'full';
  if (settings.midMode === 'hidden') return 'none';
  if (settings.midMode === 'peg') return 'peg';
  return 'impostor';
}

function flush(): void {
  const now = performance.now();
  const dt = lastFlushMs ? Math.min(0.1, (now - lastFlushMs) / 1000) : 0;
  lastFlushMs = now;
  clock += dt;
  const v = viewer();
  for (const h of live) {
    const dx = h.x - v.x;
    const dz = h.z - v.z;
    h.d2 = dx * dx + dz * dz;
  }
  rankAcc += dt;
  if (rankAcc >= 0.2) {
    rankAcc = 0;
    rerank();
  }
  const a = settings.midMode === 'impostor' && settings.enabled ? ensureAtlas() : atlas;
  if (a && Math.abs(currentPitch() - a.pitch) >= 10) recapture(a);
  let imp = 0;
  for (const h of live) {
    const want = wantFor(h);
    if (want === 'full') {
      if (!h.full) {
        const e = cache.get(h.seed);
        if (e && !e.owner) {
          e.owner = h;
          h.full = e;
          applyShadow(e);
        } else if (!e) request(h, true);
      }
      if (h.full) {
        setRep(h, 'full');
        poseFull(h, dt);
        continue;
      }
      // Still building: impostor if we have one, else a peg.
      const stand = a && settings.midMode === 'impostor' ? impostorSlot(a, h) : null;
      if (a && stand) {
        setRep(h, 'impostor');
        imp = writeImpostor(a, h, stand, imp);
      } else {
        setRep(h, 'peg');
        showPeg(h, true);
      }
      continue;
    }
    if (want === 'impostor' && a) {
      if (!a.slots.has(h.seed)) {
        const e = cache.get(h.seed);
        if (!e) request(h, false);
        else if (!captureQueue.includes(h.seed)) captureQueue.push(h.seed);
      }
      const rec = impostorSlot(a, h);
      if (rec) {
        setRep(h, 'impostor');
        imp = writeImpostor(a, h, rec, imp);
        continue;
      }
      setRep(h, 'peg');
      showPeg(h, true);
      continue;
    }
    if (want === 'peg') {
      setRep(h, 'peg');
      showPeg(h, true);
      continue;
    }
    setRep(h, 'none');
  }
  if (a) {
    a.mesh.count = imp;
    a.mesh.instanceMatrix.needsUpdate = true;
    a.cellAttr.needsUpdate = true;
  }
  fallback?.flush?.();
  pumpCaptures();
  pumpRecapture();
  pumpBuilds();
}

/**
 * The camera pitch moved (a zoom preset). Re-shoot the bodies still in the
 * cache a few per frame; members whose body was already freed keep their
 * old-angle snapshot rather than rebuilding.
 */
const recapQueue: number[] = [];
function recapture(a: Atlas): void {
  a.pitch = currentPitch();
  recapQueue.length = 0;
  for (const seed of cache.keys()) recapQueue.push(seed);
}

function pumpRecapture(): void {
  for (let n = 0; n < 3 && recapQueue.length; n++) {
    const e = cache.get(recapQueue.shift()!);
    if (e) capture(e);
  }
}

function writeImpostor(a: Atlas, h: Handle, rec: SlotRec, i: number): number {
  if (i >= a.cap) return i;
  rec.used = clock;
  h.shownSeed = rec.seed;
  const rel = cameraAzimuthTo(h.x, h.z) - h.yaw;
  let d = Math.round((rel / (Math.PI * 2)) * DIRS) % DIRS;
  if (d < 0) d += DIRS;
  const col = (rec.slot % SLOT_PER_ROW) * DIRS + d;
  const row = Math.floor(rec.slot / SLOT_PER_ROW);
  const bob = h.moving ? Math.abs(Math.sin(h.phase)) * 0.05 : 0;
  const lift = rec.flyer && !h.moving ? settings.flyerLift : 0;
  _v.set(h.x, h.y + bob + lift, h.z);
  _m.compose(_v, _q.identity(), _s);
  a.mesh.setMatrixAt(i, _m);
  a.cellAttr.setXY(i, col, row);
  return i + 1;
}

function applyShadow(e: CacheEntry): void {
  if (e.shadowed === settings.shadows) return;
  e.shadowed = settings.shadows;
  e.body.object3D.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = settings.shadows;
      o.receiveShadow = settings.shadows;
    }
  });
}

function poseFull(h: Handle, dt: number): void {
  const e = h.full!;
  e.used = clock;
  const obj = e.body.object3D;
  obj.visible = true;
  // Winged races hover in place (the Hover clip adds 34-55 mm of its own);
  // never snap them to the ground. Walk and Run stay planted.
  const liftTo = e.flyer && !h.moving ? settings.flyerLift : 0;
  h.lift += (liftTo - h.lift) * Math.min(1, dt * 6);
  obj.position.set(h.x, h.y + h.lift, h.z);
  obj.rotation.y = h.yaw;
  const pose = forgePresentation(e.metrics, h.moving ? 1.35 : 0);
  obj.scale.setScalar(pose.scale);
  if (e.body.clip !== pose.clip || h.moving) {
    e.body.present({ clip: pose.clip, timeScale: pose.timeScale, fade: 0.2 });
  }
  if (h.rank >= settings.fullRateRank) {
    h.frame++;
    if (h.frame % 2) return;
    e.body.update(dt * 2);
  } else e.body.update(dt);
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */

const pool: Handle[] = [];

const provider = {
  kind: 'cf',
  mode: 'cf',
  capacity: 5000,
  created: 0,
  bindFallback(p: PegProvider | null) {
    fallback = p;
  },
  attach(c: CrowdCtx) {
    ctx = c;
    if (!group) {
      group = new THREE.Group();
      group.name = 'tb-crowd-cf';
      group.userData.tbKeep = 1;
    }
    if (c.scene && group.parent !== c.scene) c.scene.add(group);
  },
  create(arch: CrowdArch) {
    if (!group && ctx) provider.attach(ctx);
    const h = pool.pop() ?? makeHandle();
    (h.api.apply as (a: CrowdArch) => void)(arch);
    provider.created++;
    return h.api;
  },
  pump() {
    // crowd.js calls this at the top of its update. Builds start in flush.
  },
  flush,
  reset() {
    for (const h of [...live]) (h.api.dispose as () => void)();
    provider.created = 0;
    generation++;
    clearCache();
    lastFlushMs = 0;
  },
  dispose() {
    provider.reset();
    disposeAtlas();
    group?.removeFromParent();
  },
};

/* ------------------------------------------------------------------ */
/* planCrowd                                                           */

function blockFor(p: AreaLike): CrowdLookBlock {
  const pop = p.population ?? null;
  const tier =
    pop?.crowd?.tier ?? p.area?.settlement?.tier ?? tierFromKind(p.area?.kind) ?? 'village';
  if (pop?.crowd && Number.isFinite(pop.crowd.seed)) return { ...pop.crowd, tier };
  const seed = ((pop?.seed ?? 0) ^ (p.area?.placeSeed ?? 0) ^ 0x9e3779b9) >>> 0 || 1;
  return { seed, mix: [], culture: p.area?.culture ?? null, tier };
}

function tierFromKind(kind: string | undefined): string | null {
  if (!kind) return null;
  if (kind === 'metropolis') return 'capital';
  return ['camp', 'hamlet', 'village', 'town', 'city', 'capital'].includes(kind) ? kind : null;
}

export function planCrowd(
  p: AreaLike,
  count: number,
): {
  count: number;
  cap: number;
  members: Array<{ role: string; tier: string; seed: number; look: CrowdLook }>;
} {
  const block = blockFor(p);
  currentTier = crowdTier(block.tier);
  currentCap = settings.caps[currentTier] ?? crowdCapFor(currentTier);
  const members: Array<{ role: string; tier: string; seed: number; look: CrowdLook }> = [];
  for (let i = 0; i < count; i++) {
    const look = crowdLookFor(block, i);
    members.push({ role: look.crowdRole, tier: look.tier, seed: look.seed, look });
  }
  return { count, cap: currentCap, members };
}

/* ------------------------------------------------------------------ */
/* Public                                                              */

export function crowdBodySettings(): Readonly<CrowdBodySettings> {
  return settings;
}

export function setCrowdBodySettings(patch: Partial<CrowdBodySettings>): void {
  const before = settings.fullCount;
  Object.assign(settings, patch);
  if (patch.caps) settings.caps = { ...settings.caps, ...patch.caps };
  settings.fullCount = Math.max(0, Math.round(settings.fullCount));
  if (settings.fullCount !== before) trimCache();
  if (patch.shadows !== undefined) for (const e of cache.values()) if (e.owner) applyShadow(e);
  relook();
  rankAcc = 1;
  const cap = settings.caps[currentTier];
  if (patch.caps && cap !== currentCap) {
    currentCap = cap;
    const crowd = (globalThis as { TBCrowd?: { setCap?: (n: number) => void } }).TBCrowd;
    crowd?.setCap?.(cap);
  }
}

export function crowdBodyStats(): CrowdBodyStats {
  let full = 0;
  let impostor = 0;
  let peg = 0;
  let hidden = 0;
  let children = 0;
  let elders = 0;
  const races = new Set<string>();
  for (const h of live) {
    if ((h.rep === 'full' || h.rep === 'impostor') && h.look) {
      races.add(h.look.race);
      if (h.look.age === 'child') children++;
      else if (h.look.age === 'elder') elders++;
    }
    if (h.rep === 'full') full++;
    else if (h.rep === 'impostor') impostor++;
    else if (h.rep === 'peg') peg++;
    else hidden++;
  }
  return {
    enabled: settings.enabled,
    forge: forgeReady().ok,
    handles: live.size,
    full,
    impostor,
    peg,
    hidden,
    queued: pending.size,
    building,
    built: builtCount,
    buildMsAvg: builtCount ? Math.round(buildMsSum / builtCount) : 0,
    buildMsMax: Math.round(buildMsMax),
    cached: cache.size,
    atlasUsed: atlas ? atlas.slots.size : 0,
    atlasSlots: SLOTS,
    capturePitch: atlas ? atlas.pitch : 0,
    fullCount: settings.fullCount,
    midMode: settings.midMode,
    cap: currentCap,
    tier: currentTier,
    racesShown: races.size,
    children,
    elders,
    seeded: seededCount,
  };
}

/** Body provider for crowd.js, or null when Character Forge is off or failed. */
export function crowdProvider(): typeof provider | null {
  if (!forgeReady().ok) return null;
  return provider;
}

let installed = false;

/** Register `window.TBCharacters` for crowd.js. Safe to call more than once. */
export function installCrowdCharacters(): void {
  if (installed) return;
  installed = true;
  const g = globalThis as { TBCharacters?: Record<string, unknown> };
  g.TBCharacters = {
    ...(g.TBCharacters ?? {}),
    planCrowd,
    crowdProvider,
    stats: crowdBodyStats,
    settings: crowdBodySettings,
    setSettings: setCrowdBodySettings,
  };
}
