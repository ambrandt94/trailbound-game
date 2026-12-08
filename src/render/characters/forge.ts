/**
 * Game-facing character API. The vendored runtime is behind `backends/`.
 * This file does not import `cf-runtime` or call `cf.*`.
 * Recipes stay opaque: generate from a seed plus a profile entry, then build.
 */
import * as THREE from 'three';
import type { AvatarEngine, PlayerAvatar, PlayerProfileEntry } from '../../core/people/avatar';
import { clipTimeScale } from '../../core/state/area-pace';
import { WALK_MAX_MPS } from '../area/locomotion';
import { createCharacterBackend } from './backends/select';
import type {
  BuiltCharacter,
  CharacterBackend,
  CharacterBodyLight,
  CharacterPlatform,
  CreatorPoseMeta,
  CrowdRecipeMeta,
} from './backends/types';
import { characterForgeV2Paths } from './cf-pin';

export interface ForgeStatus {
  ok: boolean;
  reason: string;
  initMs: number;
}

export interface ProfileReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface ForgeCatalog {
  races: string[];
  genders: Array<'m' | 'f'>;
  styles: string[];
  styleKinds: Record<string, string>;
  slots: string[];
  garmentsBySlot: Record<string, string[]>;
  regaliaMinRichness: number;
  regaliaStyles: string[];
  regaliaGarments: string[];
  flyerRaces: string[];
  generatorVersion: number;
  version: string;
  /**
   * Metres, keyed by race id. A Character Forge 2 backend fills this from its
   * catalog. The v1 backend leaves it unset.
   */
  raceMetrics?: Readonly<
    Record<string, { heightM: number; strideM: number; walkDuration?: number }>
  >;
}

/**
 * Metres used to time locomotion. `strideM` and `walkDuration` come from the
 * Walk clip (planted-foot travel and the clip length). `scale` is the one town
 * factor, 1.4 / the v2 human height, shared by every race. `runDuration` and
 * `runStrideM` are set when the body has a ground Run clip. `flyer` is set
 * for a winged race, whose standing clip is Hover.
 */
export interface ForgeRaceMetrics {
  heightM: number;
  strideM: number;
  walkDuration: number;
  scale?: number;
  runDuration?: number;
  runStrideM?: number;
  flyer?: boolean;
}

/**
 * Clips a forged body can present.
 * Hover is the standing clip for a winged race. Idle is the ground stand
 * (the dojo, and any non-flyer). Walk and Run stay on the ground.
 */
export type BodyClip = 'Idle' | 'Hover' | 'Walk' | 'Run';

/** Public fields the API documents, plus the untouched engine recipe. */
export interface CharacterRecipe {
  format: string;
  seed: number;
  generatorVersion: number;
  richness: number;
  style: string | null;
  readonly engine: unknown;
}

export interface EditIssue {
  path: string;
  code: string;
  msg: string;
  allowed?: unknown;
  from?: unknown;
  to?: unknown;
}

export interface EditReport {
  ok: boolean;
  recipe: CharacterRecipe | null;
  errors: EditIssue[];
  warnings: EditIssue[];
}

export type EditPatch = Record<string, unknown>;

export interface Swatch {
  id: string;
  rgb: number[];
  name?: string;
  suggested?: boolean;
  deniedSkins?: string[];
}

export interface HairStyleOption {
  id: string;
  name: string;
  /** Garment id → hair state while that hat is worn (under_hat, compressed, hidden). */
  headwear: Record<string, string>;
}

export interface SliderSpec {
  id: string;
  min: number;
  max: number;
  default: number;
  step: number;
  group?: string;
}

export interface GarmentStateSpec {
  options: string[];
  default: string;
}

export interface GarmentOption {
  id: string;
  dyeRegions: string[];
  hairStates: Record<string, string> | null;
  /** State names and legal values from CF.options. Empty when the garment has none. */
  states: Record<string, GarmentStateSpec>;
}

export interface EditOptions {
  race: string;
  gender: 'm' | 'f';
  age: 'adult' | 'child';
  skins: Swatch[];
  skinCustom: boolean;
  hairColors: Swatch[];
  iris: Swatch[];
  sclera: Swatch[];
  styles: HairStyleOption[];
  facialHair: Array<{ id: string; name: string }>;
  stubble: number[];
  hsld: Record<string, SliderSpec>;
  sliders: SliderSpec[];
  face: {
    presets: string[];
    shapes: string[];
    brows: string[];
    noses: string[];
    noseTypes: string[];
    mouths: string[];
    params: SliderSpec[];
  };
  slots: Record<string, GarmentOption[]>;
  palettes: Record<string, number[][]>;
  controls: Record<string, boolean>;
}

export interface WornPiece {
  id: string;
  states?: Record<string, string>;
}

export interface WardrobeGarmentRef {
  id: string;
  label: string;
}

export interface WardrobeSlotRow {
  id: string;
  label: string;
  group: string;
  groupLabel: string;
  order: number;
  paired: boolean;
  pairWith: string | null;
  garments: WardrobeGarmentRef[];
}

export interface WardrobeGroupRow {
  id: string;
  label: string;
  order: number;
}

export interface DyeSwatchRow {
  id: string;
  label: string;
  swatch: string;
}

export interface MaterialGroupRow {
  id: string;
  label: string;
  order: number;
}

export interface MaterialRampRow {
  id: string;
  label: string;
  group: string;
  swatch: string;
}

export interface ColorCatalog {
  presets: DyeSwatchRow[];
  groups: MaterialGroupRow[];
  ramps: MaterialRampRow[];
}

export interface ItemColorState {
  linked: boolean;
  pairWith: string | null;
  kind: 'default' | 'preset' | 'ramp' | 'rgb';
  preset: string;
  ramp: string;
  rgb: string;
  swatch: string;
}

export interface OutfitPresetRow {
  id: string;
  label: string;
  available: boolean;
}

/** A main-channel colour. `null` restores the garment's authored colours. */
export type ItemPaint = { preset: string } | { ramp: string } | { rgb: string } | null;

export interface EditSnapshot {
  race: string;
  gender: 'm' | 'f';
  age: 'adult' | 'child';
  skin: string;
  hairColor: string;
  eyeColor: string | null;
  sclera: string | null;
  hairStyle: string | null;
  facialHair: string | null;
  stubble: number;
  hairGrey: number;
  beardGrey: number;
  hairLength: number;
  bangLength: number;
  beardLength: number;
  sliders: Record<string, number>;
  face: {
    preset?: string;
    shape: string | null;
    brow: string | null;
    nose: string | null;
    noseType: string | null;
    mouth: string | null;
    params: Record<string, number>;
  };
  outfit: Record<string, WornPiece | null>;
  dye: Record<string, Record<string, number[]>>;
}

export interface AvatarPose {
  clip: BodyClip;
  /**
   * Mixer rate. With v2 metrics this is speed × clip duration / (stride × scale),
   * using the clip's own stride. Without metrics, a moving body uses speed / 1.4.
   */
  timeScale: number;
  /** Crossfade in seconds. 0 restarts the clip only when the name changes. */
  fade: number;
  /**
   * Optional Idle/Walk/Run weights. When set, the mixer rate stays 1 and each
   * clip carries `timeScale` on its own action so an overlay is not sped up.
   */
  blend?: { idle: number; walk: number; run: number };
}

/** Additive or phase-locked clip on top of locomotion. Dojo attacks and stances. */
export interface AvatarLayer {
  name: string;
  clip: THREE.AnimationClip;
  /** Seconds into the clip. Ignored unless `paused` pins the pose. */
  time: number;
  weight: number;
  /** Pin `time` instead of letting the mixer advance. */
  paused: boolean;
}

export type AvatarSocket = 'hand_l' | 'hand_r' | 'back' | 'belt' | 'head';

export interface AvatarBody {
  object3D: THREE.Object3D;
  source: 'forge' | 'placeholder';
  recipeHash: string;
  clip: BodyClip;
  play(name: BodyClip): void;
  /** Area locomotion. Blends when the clip changes and sets the mixer rate. */
  present(pose: AvatarPose): void;
  /** Replace the overlay set. Missing names are stopped. */
  layers(stack: readonly AvatarLayer[]): void;
  /** Clip names on this body. A private pack can add Sprint, Start, Stop, or Skid. */
  clipNames(): readonly string[];
  /**
   * Creator pose loop (CF 2.7.9 `P_Creator_*`) over the rest clip at `weight`
   * (0..1). `null` stops it. False when this body has no such clip.
   */
  poseLoop?(name: string | null, weight: number): boolean;
  /** Loop time of the playing creator pose, or null when none plays. */
  poseTime?(): number | null;
  /** CF 2.7.9 creator pose data (event times, contact bone, resting-hand anchor). */
  poseMeta?(name: string): CreatorPoseMeta | null;
  /** Attachment point. Null on the placeholder pawn and on runtimes without sockets. */
  socket(name: AvatarSocket): THREE.Object3D | null;
  /** Bones for a wardrobe slot or region. Empty on the placeholder pawn. */
  anchor(id: string): THREE.Object3D[];
  /**
   * Live colour. About a millisecond, and it does not refit the garment.
   * Null when this body cannot paint (the placeholder, or a colour the runtime refused).
   */
  paintItem(
    slot: string,
    spec: ItemPaint,
    options?: { split?: boolean },
  ): Promise<CharacterRecipe | null>;
  /**
   * 2.7.1 `highlightSlot`. Glows the garment in a slot, a region, or a list.
   * Returns false when nothing is worn there.
   */
  highlightSlot(
    slotOrGroup: string | readonly string[],
    on: boolean,
    opts?: { split?: boolean },
  ): boolean;
  /** 2.7.1 `clearHighlight`. */
  clearHighlight(): void;
  update(dt: number): void;
  dispose(): void;
}

export interface ForgeTimings {
  initMs: number;
  buildMs: number;
}

interface InitOptions {
  baseUrl?: string;
  runtimeUrl?: string;
  /**
   * Pass false to force the placeholder path. `?cf=0` does the same.
   * With no `?cf=` param the Character Forge 2 backend is selected.
   * `?cf=2` (also `v2` / `cf2`) does the same. The retired `?cf=1` values
   * do too: there is no v1 runtime. Init or preload failure leaves the
   * placeholder pawn.
   */
  enabled?: boolean;
  profile?: unknown;
  force?: boolean;
  /** Headless Character Forge 2 hooks. v1 ignores them. */
  platform?: CharacterPlatform;
}

interface EngineRecipe {
  format?: string;
  seed?: number;
  generatorVersion?: number;
  richness?: number;
  style?: string | null;
  preset?: string;
  gender?: string;
}

const BUDGET_MS = 8;

/** Crowd recipes pass race, role, and tier explicitly. This only fills the shape. */
const CROWD_PROFILE_ENTRY: PlayerProfileEntry = {
  races: { human: 1 },
  styles: { villager: 1 },
  richness: 0.45,
};

let backend: CharacterBackend | null = null;
let pending: Promise<ForgeStatus> | null = null;
let status: ForgeStatus = { ok: false, reason: 'not started', initMs: 0 };
let adopted: AvatarBody | null = null;
let buildMs = 0;
let buildError = '';

export function initForge(options: InitOptions = {}): Promise<ForgeStatus> {
  if (pending && !options.force) return pending;
  pending = runInit(options);
  return pending;
}

export function forgeReady(): ForgeStatus {
  return status;
}

/** Active engine after a successful init. Null when the placeholder path is in use. */
export function characterEngine(): AvatarEngine | null {
  if (!status.ok || !backend) return null;
  return backend.id;
}

export function forgeCatalog(): ForgeCatalog | null {
  if (!status.ok || !backend) return null;
  return backend.catalog();
}

/** Live edit catalog, including slot regions and garment occupation when the pin provides them. */
export function forgeEditCatalog(): unknown | null {
  if (!feature('editCatalog') || !backend) return null;
  try {
    return backend.editCatalog();
  } catch {
    return null;
  }
}

export function forgeTimings(): ForgeTimings {
  return { initMs: status.initMs, buildMs };
}

export function forgeBuildError(): string {
  return buildError;
}

export function forgeStats(): Record<string, number> | null {
  if (!backend || !status.ok) return null;
  try {
    return backend.stats();
  } catch {
    return null;
  }
}

export function validateGameProfile(profile: unknown): ProfileReport {
  if (!backend || !status.ok) return { ok: false, errors: ['forge is not ready'], warnings: [] };
  return backend.validateProfile(profile);
}

export function generateRecipe(options: {
  seed: number;
  profileEntry: PlayerProfileEntry;
  generatorVersion?: number;
  race?: string;
  gender?: 'm' | 'f';
}): CharacterRecipe {
  if (!backend || !status.ok) throw new Error(status.reason || 'forge is not ready');
  const generatorVersion = options.generatorVersion ?? backend.catalog()?.generatorVersion ?? 1;
  const engine = backend.generate({
    seed: options.seed >>> 0,
    profileEntry: options.profileEntry,
    generatorVersion,
    race: options.race,
    gender: options.gender,
  });
  return wrapRecipe(engine as EngineRecipe, options.seed, generatorVersion);
}

/**
 * Seeded crowd recipe. Same NPC id and look, same person.
 *
 * On Character Forge 2.7.9 and later this is `CF.recipeFromSeed` (spec
 * cf-crowd/1), seeded with the NPC id, and `meta.scale` is the size to put on
 * the body root (children are 0.70..0.80). An older runtime goes through
 * `randomRecipe` with the look's race, role, tier and richness, and `meta` is null.
 */
export function generateCrowdRecipe(look: {
  seed: number;
  npcId?: string;
  race: string;
  gender?: 'm' | 'f' | 'n';
  bodyType: 'masc' | 'fem' | 'neutral';
  role: string;
  age?: 'child' | 'young' | 'adult' | 'elder';
  tier: string;
  richness: number;
}): { recipe: CharacterRecipe; meta: CrowdRecipeMeta | null } {
  if (!backend || !status.ok) throw new Error(status.reason || 'forge is not ready');
  const generatorVersion = backend.catalog()?.generatorVersion ?? 1;
  const crowd = backend.crowdRecipe?.(look.npcId ?? look.seed >>> 0, {
    race: look.race,
    gender: look.gender,
    role: look.role,
    age: look.age,
  });
  if (crowd) {
    return {
      recipe: wrapRecipe(crowd.recipe as EngineRecipe, look.seed, generatorVersion),
      meta: crowd.meta,
    };
  }
  const bodyType = look.bodyType === 'fem' ? 'fem' : 'masc';
  const engine = backend.generate({
    seed: look.seed >>> 0,
    profileEntry: CROWD_PROFILE_ENTRY,
    generatorVersion,
    race: look.race,
    gender: bodyType === 'fem' ? 'f' : 'm',
    bodyType,
    role: look.role === 'child' ? 'villager' : look.role,
    tier: look.tier,
    richness: look.richness,
  });
  return { recipe: wrapRecipe(engine as EngineRecipe, look.seed, generatorVersion), meta: null };
}

/**
 * Crowd body. Smaller textures than the player (128 by default) and a short
 * build slice so a town full of builds does not hitch the frame.
 */
export async function buildCrowdAvatar(
  recipe: CharacterRecipe,
  options: { texSize?: 128 | 256; budgetMs?: number } = {},
): Promise<AvatarBody | null> {
  if (!backend || !status.ok) return null;
  try {
    const built = await backend.build(recipe.engine, {
      budgetMs: options.budgetMs ?? 4,
      texSize: options.texSize ?? 128,
    });
    return wrapForge(built, backend.recipeHash(recipe.engine));
  } catch {
    return null;
  }
}

/** Wrap a recipe that was stored in a save. The object is not edited here. */
export function recipeFromStored(engine: unknown, seed = 0): CharacterRecipe {
  if (!engine || typeof engine !== 'object') throw new Error('stored recipe is missing');
  return wrapRecipe(engine as EngineRecipe, seed, 1);
}

/**
 * Recipe to build for a saved avatar. A cf1 avatar on the v2 backend is
 * migrated in memory. The save object is not written and its cf1 recipe stays.
 */
export function recipeForAvatar(
  avatar: Pick<PlayerAvatar, 'engine' | 'recipe' | 'legacyRecipe' | 'seed'>,
): CharacterRecipe | null {
  if (!backend || !status.ok) return null;
  if (backend.id === 'cf2' && avatar.engine !== 'cf2') {
    const source = avatar.legacyRecipe ?? avatar.recipe;
    if (!source || !backend.migrateRecipe) return null;
    const migrated = backend.migrateRecipe(source);
    return wrapRecipe(migrated as EngineRecipe, avatar.seed, 1);
  }
  if (avatar.recipe) return recipeFromStored(avatar.recipe, avatar.seed);
  return null;
}

/**
 * Scale, clip, and mixer rate. Without v2 metrics this is the v1 rule:
 * scale 1, and `speed / 1.4` once the body is moving.
 * v2 uses one uniform scale for every race (`metrics.scale`), from the human
 * catalog height, so a dwarf stays shorter than a human. Walk and Run rates
 * follow that clip's duration and planted stride. Run starts once speed reaches
 * the same ceiling the town uses for a walk clip.
 */
export function forgePresentation(
  metrics: ForgeRaceMetrics | null,
  speed: number,
): { scale: number; timeScale: number; clip: BodyClip } {
  const moving = speed > 0.4;
  if (!metrics || !(metrics.heightM > 0) || !(metrics.strideM > 0) || !(metrics.walkDuration > 0)) {
    return {
      scale: 1,
      timeScale: moving ? Math.max(0.6, speed / 1.4) : 1,
      clip: moving ? 'Walk' : 'Idle',
    };
  }
  const scale = metrics.scale && metrics.scale > 0 ? metrics.scale : 1;
  // Winged races stand in Hover. Walk and Run stay planted on the ground.
  if (!moving) return { scale, timeScale: 1, clip: metrics.flyer ? 'Hover' : 'Idle' };
  if (
    metrics.runDuration &&
    metrics.runStrideM &&
    metrics.runDuration > 0 &&
    metrics.runStrideM > 0 &&
    speed >= WALK_MAX_MPS * scale
  ) {
    return {
      scale,
      timeScale: clipTimeScale(speed, metrics.runDuration, metrics.runStrideM, scale),
      clip: 'Run',
    };
  }
  return {
    scale,
    timeScale: clipTimeScale(speed, metrics.walkDuration, metrics.strideM, scale),
    clip: 'Walk',
  };
}

export function describeRecipe(recipe: CharacterRecipe): EditSnapshot {
  if (!feature('describe') || !backend) throw new Error(status.reason || 'forge is not ready');
  return normalizeSnapshot(backend.describe(recipe.engine));
}

export function optionsFor(
  race: string,
  gender: 'm' | 'f',
  age: 'adult' | 'child' = 'adult',
): EditOptions {
  if (feature('options') && backend) return normalizeOptions(backend.options(race, gender, age));
  const offline = offlineOptions(race, gender, age);
  if (offline) return offline;
  throw new Error(status.reason || 'forge is not ready');
}

export function checkRecipeEdit(recipe: CharacterRecipe, patch: EditPatch): EditReport {
  if (!feature('checkEdit') || !backend) {
    return {
      ok: false,
      recipe: null,
      errors: [{ path: '', code: 'unavailable', msg: 'forge is not ready' }],
      warnings: [],
    };
  }
  const report = backend.checkEdit(recipe.engine, patch);
  const next =
    report.ok && report.recipe
      ? wrapRecipe(report.recipe as EngineRecipe, recipe.seed, recipe.generatorVersion)
      : null;
  return {
    ok: report.ok,
    recipe: next,
    errors: report.errors ?? [],
    warnings: report.warnings ?? [],
  };
}

export function editRecipe(recipe: CharacterRecipe, patch: EditPatch): CharacterRecipe {
  if (!feature('edit') || !backend) throw new Error(status.reason || 'forge is not ready');
  return wrapRecipe(
    backend.edit(recipe.engine, patch) as EngineRecipe,
    recipe.seed,
    recipe.generatorVersion,
  );
}

export function wardrobeListing(
  race: string,
): { groups: WardrobeGroupRow[]; slots: WardrobeSlotRow[] } | null {
  if (!backend || !status.ok) return null;
  return backend.wardrobeListing(race);
}

export function colorCatalog(): ColorCatalog | null {
  if (!backend || !status.ok) return null;
  return backend.colorCatalog();
}

export function readItemColor(recipe: CharacterRecipe, slot: string): ItemColorState | null {
  if (!backend || !status.ok) return null;
  return backend.itemColor(recipe.engine, slot);
}

export function paintRecipe(
  recipe: CharacterRecipe,
  slot: string,
  spec: ItemPaint,
  options?: { split?: boolean },
): CharacterRecipe {
  if (!backend || !status.ok) throw new Error('forge is not ready');
  const painted = backend.paintItem(recipe.engine, slot, spec, options);
  return wrapRecipe(painted.recipe as EngineRecipe, recipe.seed, recipe.generatorVersion);
}

export function outfitPresets(): OutfitPresetRow[] {
  if (!backend || !status.ok) return [];
  return backend.outfitPresets();
}

export function applyOutfit(recipe: CharacterRecipe, id: string): CharacterRecipe {
  if (!backend || !status.ok) throw new Error('forge is not ready');
  const applied = backend.applyOutfitPreset(recipe.engine, id);
  if (applied.errors.length > 0) throw new Error(applied.errors.join(' '));
  return wrapRecipe(applied.recipe as EngineRecipe, recipe.seed, recipe.generatorVersion);
}

export async function ensureDevKits(): Promise<void> {
  if (!IS_DEV || !backend || !status.ok) return;
  await backend.ensureDevKits();
}

export function recipeHashOf(recipe: CharacterRecipe): string {
  if (!backend || !status.ok) return `ph:${recipe.seed >>> 0}`;
  return backend.recipeHash(recipe.engine);
}

export function packsForRecipe(recipe: CharacterRecipe): string[] {
  if (!backend || !status.ok) return [];
  try {
    return backend.packsFor([recipe.engine]);
  } catch {
    return [];
  }
}

/** Bake a body. `budgetMs` yields the main thread so the UI does not hitch. */
export async function buildAvatar(
  recipe: CharacterRecipe,
  options: { budgetMs?: number } = {},
): Promise<AvatarBody> {
  if (!backend || !status.ok) return placeholderAvatar(recipe.seed);
  const started = now();
  buildError = '';
  try {
    const built = await backend.build(recipe.engine, {
      budgetMs: options.budgetMs ?? (backend.id === 'cf2' ? 6 : BUDGET_MS),
      atlasSize: 256,
    });
    buildMs = now() - started;
    return wrapForge(built, backend.recipeHash(recipe.engine));
  } catch (error) {
    buildMs = now() - started;
    buildError = error instanceof Error ? error.message : 'build failed';
    return placeholderAvatar(recipe.seed);
  }
}

export function placeholderAvatar(seed: number): AvatarBody {
  const group = new THREE.Group();
  group.name = 'tb-placeholder';
  const tunic = new THREE.MeshLambertMaterial({ color: '#c45c3a' });
  const skin = new THREE.MeshLambertMaterial({ color: '#e0b090' });
  const cloth = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 4, 10), tunic);
  cloth.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skin);
  head.position.y = 1.42;
  const bob = new THREE.Group();
  bob.add(cloth, head);
  group.add(bob);

  const state = {
    clip: 'Idle' as BodyClip,
    time: 0,
    rate: 1,
    disposed: false,
  };
  const body: AvatarBody = {
    object3D: group,
    source: 'placeholder',
    recipeHash: `ph:${seed >>> 0}`,
    clip: 'Idle',
    play(name) {
      state.clip = name;
      state.rate = 1;
      body.clip = name;
    },
    present(pose) {
      state.clip = pose.blend ? dominantClip(pose.blend) : pose.clip;
      state.rate = Number.isFinite(pose.timeScale) ? pose.timeScale : 1;
      body.clip = state.clip;
    },
    layers() {},
    clipNames() {
      return [];
    },
    socket() {
      return null;
    },
    anchor() {
      return [];
    },
    paintItem() {
      return Promise.resolve(null);
    },
    highlightSlot() {
      return false;
    },
    clearHighlight() {
      return;
    },
    update(dt) {
      if (state.disposed) return;
      state.time += dt * state.rate;
      const moving = state.clip !== 'Idle';
      bob.position.y = moving
        ? Math.sin(state.time * 8) * 0.05
        : Math.sin(state.time * 2.4) * 0.012;
    },
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      cloth.geometry.dispose();
      head.geometry.dispose();
      tunic.dispose();
      skin.dispose();
      group.removeFromParent();
      if (adopted === body) adopted = null;
    },
  };
  return body;
}

export function adoptPlayerBody(body: AvatarBody | null): void {
  if (adopted && adopted !== body) adopted.dispose();
  adopted = body;
}

/** Body the area controller should parent. Null until a look has been confirmed. */
export function getPlayerBody(): AvatarBody | null {
  return adopted;
}

export function tickPlayerBody(dt: number): void {
  adopted?.update(dt);
}

/** Lighting panel body light. All defaults is the shipped look (CF 2.7.9 defaults). */
export interface ForgeBodyLight {
  front: number;
  lift: number;
  turn: number;
  edge: number;
  pattern: number;
  hue: number;
}

const SHIPPED_BODY_LIGHT: ForgeBodyLight = {
  front: 0,
  lift: 0,
  turn: 0,
  edge: 0.06,
  pattern: 4,
  hue: 20,
};
let bodyLight: ForgeBodyLight = { ...SHIPPED_BODY_LIGHT };
let ditherMode = { mode: 0, soft: 0.12, amount: 0.6, band: 0.02 };

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Lighting panel: where the area body light points and how its bands look. */
export function setForgeBodyLight(next: ForgeBodyLight): void {
  bodyLight = {
    front: Math.min(1, Math.max(0, finiteOr(next.front, 0))),
    lift: Math.min(1, Math.max(0, finiteOr(next.lift, 0))),
    turn: finiteOr(next.turn, 0),
    edge: Math.min(0.9, Math.max(0, finiteOr(next.edge, SHIPPED_BODY_LIGHT.edge))),
    pattern: finiteOr(next.pattern, SHIPPED_BODY_LIGHT.pattern) < 3 ? 2 : 4,
    hue: finiteOr(next.hue, SHIPPED_BODY_LIGHT.hue),
  };
}

/**
 * Dev-only dither smoothing experiment. The town shader owns modes 0 to 5.
 * Character Forge's body shader (vendored, read-only here) already dithers on
 * the texel grid and has only an N·L zone width (`edge`), so bodies follow the
 * mode through that one knob, starting from the panel's body dither width:
 * - 1 and 4 (fade layer): the zone widens by `soft × amount`, so the Bayer ramp
 *   crosses more levels and the step blends instead of snapping.
 * - 2 (smooth): widens by twice that, the closest a texel-dither shader gets to
 *   smoothing without a runtime change.
 * - 5 (narrow band): the zone shrinks to `band`, about one texel.
 * - 0 and 3: the body dither width as set. Bodies are already texel anchored.
 */
export function setForgeDitherTuning(
  mode: number,
  soft: number,
  amount: number,
  band: number,
): void {
  if (!IS_DEV) return;
  if (![mode, soft, amount, band].every(Number.isFinite)) return;
  ditherMode = { mode: Math.round(mode), soft, amount, band };
}

function areaBodyLight(): CharacterBodyLight {
  let edge = bodyLight.edge;
  if (IS_DEV) {
    const { mode, soft, amount, band } = ditherMode;
    const widen = Math.max(0, soft) * Math.min(1, Math.max(0, amount));
    if (mode === 1 || mode === 4) edge += widen;
    else if (mode === 2) edge += 2 * widen;
    else if (mode === 5) edge = Math.max(0.005, band);
  }
  // Always sent: Character Forge keeps the last value, so the shipped one must be restored.
  return { ...bodyLight, edge: Math.min(0.9, edge) };
}

export function aimForgeSun(camera: THREE.Camera): void {
  if (!status.ok) return;
  backend?.aimSun(camera, areaBodyLight());
}

/** Warm race assets during the loading screen. Failure leaves the placeholder. */
export async function preloadForge(): Promise<void> {
  if (queryDisablesForge()) return;
  const ready = await initForge();
  if (!ready.ok || !backend) return;
  try {
    await backend.preload?.();
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'forge preload failed';
    console.warn(`Character Forge failed to preload (${reason}).`);
    backend.dispose();
    backend = null;
    status = { ok: false, reason, initMs: status.initMs };
    pending = Promise.resolve(status);
  }
}

async function runInit(options: InitOptions): Promise<ForgeStatus> {
  const started = now();
  backend?.dispose();
  backend = null;
  if (options.enabled === false || queryDisablesForge()) {
    status = { ok: false, reason: 'cf=0', initMs: now() - started };
    return status;
  }
  const selected = createCharacterBackend();
  try {
    await bindBackend(selected, options);
    backend = selected;
    status = { ok: true, reason: '', initMs: now() - started };
    return status;
  } catch (error) {
    selected.dispose();
    backend = null;
    status = {
      ok: false,
      reason: error instanceof Error ? error.message : 'forge init failed',
      initMs: now() - started,
    };
    pending = Promise.resolve(status);
    return status;
  }
}

async function bindBackend(selected: CharacterBackend, options: InitOptions): Promise<void> {
  const paths = characterForgeV2Paths();
  await selected.init({
    runtimeUrl: options.runtimeUrl ?? resolvePublic(paths.runtime),
    baseUrl: options.baseUrl ?? resolvePublic(paths.base),
    profile: options.profile,
    platform: options.platform,
  });
}

function feature(name: 'describe' | 'options' | 'checkEdit' | 'edit' | 'editCatalog'): boolean {
  if (!status.ok || !backend) return false;
  return backend.features()[name];
}

function actionFor(built: BuiltCharacter, name: BodyClip): THREE.AnimationAction | null {
  const clip = built.clips?.[name];
  if (!clip) return null;
  return built.mixer.clipAction(clip);
}

function dominantClip(blend: { idle: number; walk: number; run: number }): BodyClip {
  if (blend.run >= blend.walk && blend.run >= blend.idle && blend.run > 0.2) return 'Run';
  if (blend.walk >= blend.idle && blend.walk > 0.2) return 'Walk';
  return 'Idle';
}

function flyerBody(built: BuiltCharacter): boolean {
  const metrics = built.object3D.userData.cfMetrics as { flyer?: boolean } | undefined;
  return metrics?.flyer === true && !!built.clips?.Hover;
}

function wrapForge(built: BuiltCharacter, hash: string): AvatarBody {
  // Winged races start in Hover. Ground bodies stay on Idle. The dojo's blend
  // present asks for Idle even if a body was built hovering.
  const rest: BodyClip = flyerBody(built) ? 'Hover' : 'Idle';
  const state: { clip: BodyClip; disposed: boolean } = { clip: rest, disposed: false };
  const overlays = new Map<string, THREE.AnimationAction>();
  let posed: THREE.AnimationAction | null = null;
  built.object3D.name = 'CF_avatar';
  // The town, the creator, and instance games all borrow this one object.
  // Teardown detaches it. It must not be disposed with a scene.
  built.object3D.userData.sharedAsset = 1;
  built.object3D.userData.tbKeep = 1;
  built.play(rest);
  const body: AvatarBody = {
    object3D: built.object3D,
    source: 'forge',
    recipeHash: hash,
    clip: rest,
    play(name) {
      state.clip = name;
      body.clip = name;
      built.mixer.timeScale = 1;
      built.play(name);
    },
    present(pose) {
      const fade = Math.max(0, pose.fade);
      const rate = Number.isFinite(pose.timeScale) ? pose.timeScale : 1;
      if (pose.blend && built.clips?.Idle && built.clips.Walk) {
        // Ground locomotion. A winged body's Hover must not keep playing under it.
        const hover = actionFor(built, 'Hover');
        if (hover?.isRunning()) {
          hover.setEffectiveWeight(0);
          hover.stop();
        }
        const weights = { Idle: pose.blend.idle, Walk: pose.blend.walk, Run: pose.blend.run };
        for (const name of ['Idle', 'Walk', 'Run'] as const) {
          const action = actionFor(built, name);
          if (!action) continue;
          const weight = weights[name];
          action.enabled = true;
          if (weight > 0.001) {
            if (!action.isRunning()) action.reset().fadeIn(fade).play();
            action.setEffectiveWeight(weight);
            action.setEffectiveTimeScale(name === 'Idle' ? 1 : rate);
          } else if (action.isRunning()) {
            action.setEffectiveWeight(0);
          }
        }
        state.clip = dominantClip(pose.blend);
        body.clip = state.clip;
        built.mixer.timeScale = 1;
        return;
      }
      if (pose.clip !== state.clip) {
        const next = actionFor(built, pose.clip);
        const prev = actionFor(built, state.clip);
        if (next && prev && next !== prev) {
          next.enabled = true;
          next.setEffectiveWeight(1);
          next.reset().fadeIn(fade).play();
          prev.fadeOut(fade);
        } else {
          built.play(pose.clip);
        }
        state.clip = pose.clip;
        body.clip = pose.clip;
      }
      built.mixer.timeScale = rate;
    },
    layers(stack) {
      const keep = new Set(stack.map((layer) => layer.name));
      for (const [name, action] of overlays) {
        if (keep.has(name)) continue;
        action.setEffectiveWeight(0);
        action.stop();
        overlays.delete(name);
      }
      for (const layer of stack) {
        if (!(layer.weight > 0)) {
          const idle = overlays.get(layer.name);
          if (idle) {
            idle.setEffectiveWeight(0);
            idle.stop();
            overlays.delete(layer.name);
          }
          continue;
        }
        let action = overlays.get(layer.name);
        if (!action || action.getClip() !== layer.clip) {
          action = built.mixer.clipAction(layer.clip);
          action.clampWhenFinished = true;
          overlays.set(layer.name, action);
        }
        action.enabled = true;
        action.paused = layer.paused;
        action.setLoop(
          layer.paused ? THREE.LoopOnce : THREE.LoopRepeat,
          layer.paused ? 1 : Infinity,
        );
        action.setEffectiveWeight(layer.weight);
        action.setEffectiveTimeScale(1);
        if (!action.isRunning()) action.play();
        if (layer.paused) {
          const duration = Math.max(0.001, layer.clip.duration);
          action.time = Math.min(duration - 0.0001, Math.max(0, layer.time));
        }
      }
    },
    clipNames() {
      return Object.keys(built.clips ?? {});
    },
    poseLoop(name, weight) {
      const rest = actionFor(built, state.clip);
      if (!name) {
        if (posed) {
          posed.setEffectiveWeight(0);
          posed.stop();
          posed = null;
          rest?.setEffectiveWeight(1);
        }
        return true;
      }
      const clip = built.clips?.[name];
      if (!clip) return false;
      const action = built.mixer.clipAction(clip);
      if (posed && posed !== action) posed.stop();
      posed = action;
      const w = Math.min(1, Math.max(0, weight));
      action.enabled = true;
      action.setLoop(THREE.LoopRepeat, Infinity);
      if (!action.isRunning()) action.play();
      action.setEffectiveTimeScale(1);
      action.setEffectiveWeight(w);
      rest?.setEffectiveWeight(1 - w);
      return true;
    },
    poseTime() {
      return posed ? posed.time : null;
    },
    poseMeta(name) {
      return built.poseMeta?.(name) ?? null;
    },
    socket(name) {
      return built.socket?.(name) ?? null;
    },
    anchor(id) {
      return built.anchor?.(id) ?? [];
    },
    async paintItem(slot, spec, options) {
      if (!built.paintItem) return null;
      try {
        const engine = await built.paintItem(slot, spec, options);
        if (!engine || typeof engine !== 'object') return null;
        return wrapRecipe(engine as EngineRecipe, 0, 1);
      } catch {
        return null;
      }
    },
    highlightSlot(slotOrGroup, on, opts) {
      return built.highlightSlot?.(slotOrGroup, on, opts) ?? false;
    },
    clearHighlight() {
      built.clearHighlight?.();
    },
    update(dt) {
      if (state.disposed) return;
      built.mixer.update(dt);
      built.tickHighlight?.(dt);
    },
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      built.dispose();
      if (adopted === body) adopted = null;
    },
  };
  return body;
}

function wrapRecipe(engine: EngineRecipe, seed: number, generatorVersion: number): CharacterRecipe {
  return {
    format: typeof engine.format === 'string' ? engine.format : 'cf.character',
    seed: typeof engine.seed === 'number' ? engine.seed : seed >>> 0,
    generatorVersion:
      typeof engine.generatorVersion === 'number' ? engine.generatorVersion : generatorVersion,
    richness: typeof engine.richness === 'number' ? engine.richness : 0,
    style: typeof engine.style === 'string' || engine.style === null ? engine.style : null,
    engine,
  };
}

export function cloneRecipe(recipe: CharacterRecipe): CharacterRecipe {
  return wrapRecipe(
    JSON.parse(JSON.stringify(recipe.engine)) as EngineRecipe,
    recipe.seed,
    recipe.generatorVersion,
  );
}

function normalizeSnapshot(value: unknown): EditSnapshot {
  const raw = isRecord(value) ? value : {};
  const face = isRecord(raw.face) ? raw.face : {};
  const params = isRecord(face.params) ? face.params : {};
  const outfit: Record<string, WornPiece | null> = {};
  if (isRecord(raw.outfit)) {
    for (const [slot, piece] of Object.entries(raw.outfit)) {
      if (piece === null) outfit[slot] = null;
      else if (isRecord(piece) && typeof piece.id === 'string') {
        outfit[slot] = {
          id: piece.id,
          states: isRecord(piece.states) ? stringMap(piece.states) : undefined,
        };
      }
    }
  }
  const dye: Record<string, Record<string, number[]>> = {};
  if (isRecord(raw.dye)) {
    for (const [id, regions] of Object.entries(raw.dye)) {
      if (!isRecord(regions)) continue;
      const next: Record<string, number[]> = {};
      for (const [region, rgb] of Object.entries(regions)) {
        if (Array.isArray(rgb)) next[region] = rgb.map((channel) => Number(channel));
      }
      dye[id] = next;
    }
  }
  const skin = raw.skin;
  return {
    race: typeof raw.race === 'string' ? raw.race : 'human',
    gender: raw.gender === 'f' ? 'f' : 'm',
    age: raw.age === 'child' ? 'child' : 'adult',
    skin: typeof skin === 'string' ? skin : 'custom',
    hairColor: typeof raw.hairColor === 'string' ? raw.hairColor : '',
    eyeColor: typeof raw.eyeColor === 'string' ? raw.eyeColor : null,
    sclera: typeof raw.sclera === 'string' ? raw.sclera : null,
    hairStyle: typeof raw.hairStyle === 'string' ? raw.hairStyle : null,
    facialHair: typeof raw.facialHair === 'string' ? raw.facialHair : null,
    stubble: typeof raw.stubble === 'number' ? raw.stubble : 0,
    hairGrey: num(raw.hairGrey),
    beardGrey: num(raw.beardGrey),
    hairLength: num(raw.hairLength),
    bangLength: num(raw.bangLength),
    beardLength: num(raw.beardLength),
    sliders: numberMap(raw.sliders),
    face: {
      shape: typeof face.shape === 'string' ? face.shape : null,
      brow: typeof face.brow === 'string' ? face.brow : null,
      nose: typeof face.nose === 'string' ? face.nose : null,
      noseType: typeof face.noseType === 'string' ? face.noseType : null,
      mouth: typeof face.mouth === 'string' ? face.mouth : null,
      params: numberMap(params),
    },
    outfit,
    dye,
  };
}

function normalizeOptions(value: unknown): EditOptions {
  const raw = isRecord(value) ? value : {};
  const face = isRecord(raw.face) ? raw.face : {};
  const slots: Record<string, GarmentOption[]> = {};
  if (isRecord(raw.slots)) {
    for (const [slot, list] of Object.entries(raw.slots)) {
      if (!Array.isArray(list)) continue;
      slots[slot] = list
        .map((item) => {
          if (typeof item === 'string')
            return { id: item, dyeRegions: [], hairStates: null, states: {} };
          const record = isRecord(item) ? item : {};
          return {
            id: typeof record.id === 'string' ? record.id : '',
            dyeRegions: dyeNames(record.dyeRegions),
            hairStates: isRecord(record.hairStates) ? stringMap(record.hairStates) : null,
            states: stateSpecs(record.states),
          };
        })
        .filter((item) => item.id);
    }
  }
  return {
    race: typeof raw.race === 'string' ? raw.race : '',
    gender: raw.gender === 'f' ? 'f' : 'm',
    age: raw.age === 'child' ? 'child' : 'adult',
    skins: swatches(raw.skins),
    skinCustom: raw.skinCustom !== false,
    hairColors: swatches(raw.hairColors),
    iris: swatches(raw.iris),
    sclera: swatches(raw.sclera),
    styles: styleOptions(raw.styles),
    facialHair: nameList(raw.facialHair),
    stubble: Array.isArray(raw.stubble) ? raw.stubble.map((item) => Number(item)) : [0],
    hsld: sliderRecord(raw.hsld),
    sliders: sliderList(raw.sliders),
    face: {
      presets: strings(face.presets),
      shapes: strings(face.shapes),
      brows: strings(face.brows),
      noses: strings(face.noses),
      noseTypes: strings(face.noseTypes),
      mouths: strings(face.mouths),
      params: sliderList(face.params),
    },
    slots,
    palettes: paletteMap(raw.palettes),
    controls: boolMap(raw.controls),
  };
}

function offlineOptions(
  race: string,
  gender: 'm' | 'f',
  age: 'adult' | 'child',
): EditOptions | null {
  const edit = backend?.offlineEditSource();
  if (!isRecord(edit) || !isRecord(edit.options) || !isRecord(edit.catalog)) return null;
  const byRace = edit.options[race];
  if (!isRecord(byRace)) return null;
  const byGender = byRace[gender];
  if (!isRecord(byGender)) return null;
  const compact = byGender[age];
  if (!isRecord(compact)) return null;
  const catalog = edit.catalog;
  const skins = isRecord(catalog.skins) ? catalog.skins : {};
  const hair = isRecord(catalog.hairColors) ? catalog.hairColors : {};
  const iris = isRecord(catalog.iris) ? catalog.iris : {};
  const sclera = isRecord(catalog.sclera) ? catalog.sclera : {};
  const styles = isRecord(catalog.styles) ? catalog.styles : {};
  const facial = isRecord(catalog.facialHair) ? catalog.facialHair : {};
  const garments = isRecord(catalog.garments) ? catalog.garments : {};
  const slotsByAge = isRecord(catalog.slotsByAge) ? catalog.slotsByAge : {};
  const ageSlots = isRecord(slotsByAge[age]) ? slotsByAge[age] : {};
  const expand = (ids: unknown, table: Record<string, unknown>): Swatch[] =>
    strings(ids).map((id) => {
      const row = isRecord(table[id]) ? table[id] : {};
      return {
        id,
        rgb: Array.isArray(row.rgb) ? row.rgb.map((channel) => Number(channel)) : [],
        name: typeof row.name === 'string' ? row.name : undefined,
        deniedSkins: strings(row.deniedSkins),
      };
    });
  const slots: Record<string, GarmentOption[]> = {};
  for (const [slot, ids] of Object.entries(ageSlots)) {
    slots[slot] = strings(ids).map((id) => {
      const row = isRecord(garments[id]) ? garments[id] : {};
      const regions = Array.isArray(row.dyeRegions) ? row.dyeRegions : [];
      return {
        id,
        dyeRegions: dyeNames(regions),
        hairStates: isRecord(row.hairStates) ? stringMap(row.hairStates) : null,
        states: stateSpecs(row.states),
      };
    });
  }
  const sliderTable = isRecord(compact.sliders) ? compact.sliders : {};
  const groups = isRecord(catalog.sliderGroups) ? catalog.sliderGroups : {};
  const sliders: SliderSpec[] = [];
  for (const [id, range] of Object.entries(sliderTable)) {
    if (!Array.isArray(range)) continue;
    sliders.push({
      id,
      min: Number(range[0] ?? -1),
      max: Number(range[1] ?? 1),
      default: Number(range[2] ?? 0),
      step: typeof catalog.sliderStep === 'number' ? catalog.sliderStep : 0.01,
      group: typeof groups[id] === 'string' ? groups[id] : undefined,
    });
  }
  const face = isRecord(compact.face) ? compact.face : {};
  const catalogFace = isRecord(catalog.face) ? catalog.face : {};
  return {
    race,
    gender,
    age,
    skins: expand(compact.skins, skins),
    skinCustom: compact.skinCustom !== false,
    hairColors: expand(compact.hairColors, hair),
    iris: expand(compact.iris, iris),
    sclera: expand(compact.sclera, sclera),
    styles: strings(compact.styles).map((id) => {
      const row = isRecord(styles[id]) ? styles[id] : {};
      return {
        id,
        name: typeof row.name === 'string' ? row.name : id,
        headwear: isRecord(row.headwear) ? stringMap(row.headwear) : {},
      };
    }),
    facialHair: strings(compact.facialHair).map((id) => {
      const row = isRecord(facial[id]) ? facial[id] : {};
      return { id, name: typeof row.name === 'string' ? row.name : id };
    }),
    stubble: Array.isArray(compact.stubble) ? compact.stubble.map((item) => Number(item)) : [0],
    hsld: {},
    sliders,
    face: {
      presets: strings(face.presets),
      shapes: strings(face.shapes),
      brows: strings(face.brows),
      noses: strings(face.noses),
      noseTypes: strings(face.noseTypes),
      mouths: strings(face.mouths),
      params: sliderList(catalogFace.params),
    },
    slots,
    palettes: paletteMap(catalog.palettes),
    controls: {},
  };
}

function swatches(value: unknown): Swatch[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return { id: item, rgb: [] };
      const record = isRecord(item) ? item : {};
      return {
        id: typeof record.id === 'string' ? record.id : '',
        rgb: Array.isArray(record.rgb) ? record.rgb.map((channel) => Number(channel)) : [],
        name: typeof record.name === 'string' ? record.name : undefined,
        suggested: record.suggested === true,
        deniedSkins: strings(record.deniedSkins),
      };
    })
    .filter((item) => item.id);
}

function styleOptions(value: unknown): HairStyleOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const record = isRecord(item) ? item : {};
      const id = typeof record.id === 'string' ? record.id : typeof item === 'string' ? item : '';
      return {
        id,
        name: typeof record.name === 'string' ? record.name : id,
        headwear: isRecord(record.headwear) ? stringMap(record.headwear) : {},
      };
    })
    .filter((item) => item.id);
}

function nameList(value: unknown): Array<{ id: string; name: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return { id: item, name: item };
      const record = isRecord(item) ? item : {};
      const id = typeof record.id === 'string' ? record.id : '';
      return { id, name: typeof record.name === 'string' ? record.name : id };
    })
    .filter((item) => item.id);
}

function sliderList(value: unknown): SliderSpec[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => sliderSpec(isRecord(item) ? item : {}, '')).filter((item) => item.id);
}

function sliderRecord(value: unknown): Record<string, SliderSpec> {
  if (!isRecord(value)) return {};
  const out: Record<string, SliderSpec> = {};
  for (const [id, spec] of Object.entries(value)) {
    if (!isRecord(spec)) continue;
    out[id] = sliderSpec(spec, id);
  }
  return out;
}

function sliderSpec(record: Record<string, unknown>, fallbackId: string): SliderSpec {
  return {
    id: typeof record.id === 'string' ? record.id : fallbackId,
    min: num(record.min, -1),
    max: num(record.max, 1),
    default: num(record.default, 0),
    step: num(record.step, 0.01),
    group: typeof record.group === 'string' ? record.group : undefined,
  };
}

function paletteMap(value: unknown): Record<string, number[][]> {
  if (!isRecord(value)) return {};
  const out: Record<string, number[][]> = {};
  for (const [name, rows] of Object.entries(value)) {
    if (!Array.isArray(rows)) continue;
    out[name] = rows
      .filter((row) => Array.isArray(row))
      .map((row) => (row as unknown[]).map((channel) => Number(channel)));
  }
  return out;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function dyeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((region) => {
      if (typeof region === 'string') return region;
      return isRecord(region) && typeof region.name === 'string' ? region.name : '';
    })
    .filter((name) => name.length > 0);
}

function stateSpecs(value: unknown): Record<string, GarmentStateSpec> {
  if (!isRecord(value)) return {};
  const specs: Record<string, GarmentStateSpec> = {};
  for (const [name, spec] of Object.entries(value)) {
    if (!isRecord(spec)) continue;
    const options = strings(spec.options);
    if (options.length === 0) continue;
    const fallback = options[0] ?? '';
    const preferred = typeof spec.default === 'string' ? spec.default : fallback;
    specs[name] = { options, default: options.includes(preferred) ? preferred : fallback };
  }
  return specs;
}

function stringMap(value: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') out[key] = item;
  }
  return out;
}

function numberMap(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'number' && Number.isFinite(item)) out[key] = item;
  }
  return out;
}

function boolMap(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'boolean') out[key] = item;
  }
  return out;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function queryDisablesForge(): boolean {
  if (!IS_DEV) return false;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('cf') === '0';
  } catch {
    return false;
  }
}

function resolvePublic(path: string): string {
  const base = import.meta.env.BASE_URL || './';
  const relative = `${base.endsWith('/') ? base : `${base}/`}${path}`;
  if (typeof location !== 'undefined' && location.href)
    return new URL(relative, location.href).href;
  return relative;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Creator stage light for Character Forge bodies: the scene key direction
 * (world space), the narrow dither width at the band edges, the Bayer pattern
 * (2 = 2x2) and the shadow hue shift. Global uniforms, like `aimForgeSun`.
 * `null` restores the runtime defaults so the town look is unchanged.
 */
export interface ForgeStageLight {
  sunDir: readonly [number, number, number];
  edge: number;
  pattern: number;
  hue: number;
}

/** Character Forge 2.7.9 defaults for the keys `aimForgeSun` does not set. */
const FORGE_LIGHT_DEFAULTS = { edge: 0.06, pattern: 4, hue: 20 } as const;

export function setForgeStageLight(light: ForgeStageLight | null): void {
  if (!status.ok || !backend?.setLighting) return;
  if (!light) {
    backend.setLighting({ mode: 'tb', strength: 1, ...FORGE_LIGHT_DEFAULTS });
    return;
  }
  backend.setLighting({
    mode: 'tb',
    sunDir: light.sunDir,
    strength: 1,
    edge: light.edge,
    pattern: light.pattern,
    hue: light.hue,
  });
}
