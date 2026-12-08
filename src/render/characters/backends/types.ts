/**
 * Character engine seam. `forge.ts` talks to this, never to a Forge runtime.
 *
 * `backends/v2.ts` wraps Character Forge 2.7.9. The method map:
 *
 *   CF.init({ THREE, baseUrl })                          -> init
 *   randomRecipe(seed, { race, bodyType, role, tier,
 *     richness, outfit }) and generate                  -> generate
 *   recipeHash                                           -> recipeHash
 *   options / describe / checkEdit / edit                -> the same names
 *   equip / unequip / dye
 *     -> { recipe, displaced, hidden, warnings }         -> equip / unequip / dye
 *   catalog (races keyed by id, with heightM / strideM) -> catalog
 *   migrate                                              -> migrateRecipe
 *   setLighting({ mode, sunDir, strength, hue })         -> aimSun
 *     (v1 aimSun calls pixelSun; v2 uses mode `tb`. `sunColor` throws.)
 *   build(recipe, { budgetMs, texSize, signal })
 *     -> { object3D, mixer, clips, play, setTimeScale,
 *          socket, setRecipe, dispose, info }            -> build
 *
 * Stage contract for every backend: feet at y = 0, +Z forward, metres.
 * Sockets, when `build` exposes them: hand_l, hand_r, back, belt, head.
 * No `?cf=` param selects `backends/v2.ts`. `?cf=2` (also `v2` / `cf2`) does too.
 * The retired `?cf=1` values do too. `?cf=0` skips the runtime.
 */
import type { AnimationClip, AnimationMixer, Camera, Object3D } from 'three';
import type { AvatarEngine, PlayerProfileEntry } from '../../../core/people/avatar';
import type {
  ColorCatalog,
  EditIssue,
  EditPatch,
  ForgeCatalog,
  ItemColorState,
  ItemPaint,
  OutfitPresetRow,
  ProfileReport,
  WardrobeGroupRow,
  WardrobeSlotRow,
} from '../forge';

export type { AvatarEngine };

export interface CharacterBackendInit {
  /** Vendored module URL. Each backend dynamic-imports this. */
  runtimeUrl: string;
  baseUrl: string;
  profile?: unknown;
  /**
   * Headless canvas, image decode, fetch, and document. v2 passes these to
   * `CF.init({ platform })` so a Node test does not shim DOM globals.
   */
  platform?: CharacterPlatform;
}

/** Injected DOM stand-ins for a headless Character Forge 2 build. */
export interface CharacterPlatform {
  createCanvas?: () => unknown;
  createImageBitmap?: (blob: Blob) => Promise<unknown>;
  decodeImage?: (b64png: string) => Promise<unknown>;
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  document?: { createElement(tag: string): unknown };
}

/** v1 `generate` input, plus the fields v2 `randomRecipe` takes. */
export interface CharacterGenerateRequest {
  seed: number;
  profileEntry: PlayerProfileEntry;
  generatorVersion?: number;
  race?: string;
  gender?: 'm' | 'f';
  /** v2 randomRecipe. v1 ignores these. */
  bodyType?: string;
  role?: string;
  tier?: string;
  richness?: number;
  outfit?: unknown;
}

/** Character Forge 2.7.9 `CF.recipeFromSeed` options (spec cf-crowd/1). */
export interface CrowdRecipeRequest {
  race?: string;
  bodyType?: 'neutral' | 'masc' | 'fem';
  gender?: 'm' | 'f' | 'n';
  role?: string;
  age?: 'child' | 'young' | 'adult' | 'elder';
}

/** What the crowd generator picked. `scale` goes on the body root (children 0.70..0.80). */
export interface CrowdRecipeMeta {
  scale: number;
  race: string;
  bodyType: string;
  gender: string;
  age: string;
  role: string;
  pickHash: string;
}

export interface CharacterBuildOptions {
  budgetMs?: number;
  /** v1 atlas edge. The current caller passes 256. */
  atlasSize?: number;
  /** v2 texture edge. v1 does not read this. */
  texSize?: number;
  /** v2 build cancellation. v1 does not read this. */
  signal?: AbortSignal;
}

export type CharacterSocket = 'hand_l' | 'hand_r' | 'back' | 'belt' | 'head';

/**
 * Character Forge 2.7.8 `CF.creatorPoses()` data for one clip. Anchor points are
 * Root-relative in the body's object3D space, already multiplied by the race scale.
 */
export interface CreatorPoseMeta {
  duration: number;
  events: ReadonlyArray<{ t: number; name: string }>;
  /** Contact bone (Hand_R on the meadow lean, Hand_L for the grove firefly). */
  contactBone: string | null;
  /** Offset from the contact bone in its local space (the firefly fingertip socket). */
  handOffset: readonly [number, number, number] | null;
  /** Resting wrist and fingertip (meadow lean). */
  wrist: readonly [number, number, number] | null;
  fingertip: readonly [number, number, number] | null;
}

/** What `build` returns. v1 fills object3D, mixer, clips, play, dispose, and info. */
export interface BuiltCharacter {
  object3D: Object3D;
  mixer: AnimationMixer;
  clips?: Record<string, AnimationClip>;
  play(name: 'Idle' | 'Hover' | 'Walk' | 'Run', phase?: number): void;
  /** v2. v1 playback sets `mixer.timeScale` directly. */
  setTimeScale?(scale: number): void;
  /** v2 attachment point. */
  socket?(name: CharacterSocket): Object3D | null;
  /** 2.7.8 creator pose anchors and event times. Null when the runtime has no data for it. */
  poseMeta?(name: string): CreatorPoseMeta | null;
  /** v2 live recipe swap. */
  setRecipe?(recipe: unknown): void;
  /** v2 live colour. Returns the runtime recipe. */
  paintItem?(slot: string, spec: ItemPaint, options?: { split?: boolean }): Promise<unknown>;
  /** v2 bones for a slot or a slot group. */
  anchor?(id: string): Object3D[];
  /**
   * 2.7.1 `body.highlightSlot`. A slot id, a region group, or a list of either.
   * Returns whether a garment glow was applied. `on: false` clears it.
   */
  highlightSlot?(
    slotOrGroup: string | readonly string[],
    on: boolean,
    opts?: { split?: boolean },
  ): boolean;
  /** 2.7.1 `body.clearHighlight`. */
  clearHighlight?(): void;
  tickHighlight?(dt: number): void;
  dispose(): void;
  info?: {
    ms?: number;
    hash?: string;
    clipMap?: Record<string, string>;
    /** v2 cooperative step budget. Default 6. */
    budgetMs?: number;
    /** v2 catalog height of the built body, in metres. */
    heightM?: number;
  };
}

export interface CharacterEditReport {
  ok: boolean;
  recipe: unknown;
  errors: EditIssue[];
  warnings: EditIssue[];
}

/** v2 equip / unequip / dye. Not used by the v1 game path. */
export interface CharacterEquipResult {
  recipe: unknown;
  displaced?: unknown;
  hidden?: unknown;
  warnings?: unknown;
}

/** v2 `setLighting`. Modes are `current`, `tb`, and `flat` (`pixel` aliases `tb`). */
export interface CharacterLighting {
  /** Dither zone width at each band edge (N·L). 2.7.8 default 0.06. */
  edge?: number;
  /** Bayer pattern: below 3 is 2x2, otherwise 4x4. 2.7.8 default 4. */
  pattern?: number;
  mode?: 'current' | 'tb' | 'flat' | 'pixel';
  sunDir?: readonly [number, number, number];
  strength?: number;
  /** Tint in `tb` mode. There is no light colour. */
  hue?: number;
}

/**
 * Area body light (Lighting panel). `front`, `lift` and `turn` swing the light
 * away from the shipped Trailbound sun; all zero is the shipped direction.
 * `edge`, `pattern` and `hue` are the v2 `setLighting` keys of the same name.
 */
export interface CharacterBodyLight {
  /** 0 to 1: blend toward the camera. Faces you see leave the shadow band. */
  front: number;
  /** 0 to 1: blend toward straight overhead. */
  lift: number;
  /** Degrees around the world up axis. */
  turn: number;
  edge: number;
  pattern: number;
  hue: number;
}

export interface CharacterFeatures {
  describe: boolean;
  options: boolean;
  checkEdit: boolean;
  edit: boolean;
  editCatalog: boolean;
}

export interface CharacterBackend {
  readonly id: AvatarEngine;

  init(options: CharacterBackendInit): Promise<void>;
  dispose(): void;

  features(): CharacterFeatures;
  catalog(): ForgeCatalog | null;
  /** Live edit catalog. Null when the runtime has none. */
  editCatalog(): unknown | null;
  /**
   * Compact edit blob used when `options` is missing.
   * v1 returns `bundle.tags.edit`. v2 returns null.
   */
  offlineEditSource(): unknown | null;
  stats(): Record<string, number> | null;
  validateProfile(profile: unknown): ProfileReport;

  generate(request: CharacterGenerateRequest): unknown;
  /**
   * 2.7.9 deterministic crowd recipe (`CF.crowd.describe`). Missing on a
   * runtime without crowd recipes; callers fall back to `generate`.
   */
  crowdRecipe?(
    seed: string | number,
    request: CrowdRecipeRequest,
  ): { recipe: unknown; meta: CrowdRecipeMeta } | null;
  describe(recipe: unknown): unknown;
  options(race: string, gender: 'm' | 'f', age: 'adult' | 'child'): unknown;
  checkEdit(recipe: unknown, patch: EditPatch): CharacterEditReport;
  edit(recipe: unknown, patch: EditPatch): unknown;

  recipeHash(recipe: unknown): string;
  packsFor(recipes: readonly unknown[]): string[];
  build(recipe: unknown, options: CharacterBuildOptions): Promise<BuiltCharacter>;

  /** Point the character sun. v1 calls `pixelSun(camera)`. */
  /**
   * Point the body light at the Trailbound sun. `light` is the Lighting panel's
   * body light; omitted, the call is unchanged from the shipped look.
   */
  aimSun(camera: Camera, light?: CharacterBodyLight): void;

  /** v2 `setLighting`. Optional so v1 does not pretend to implement it. */
  setLighting?(input: CharacterLighting): void;
  /** v2 `equip` / `unequip` / `dye`. */
  equip?(recipe: unknown, item: unknown): CharacterEquipResult;
  unequip?(recipe: unknown, slot: unknown): CharacterEquipResult;
  dye?(recipe: unknown, colors: unknown): CharacterEquipResult;
  /** v2 `migrate`. Save schema migration is separate and lives in core. */
  migrateRecipe?(recipe: unknown): unknown;
  /** v2 slot groups and the slots that have garments for this race. */
  wardrobeListing(race: string): { groups: WardrobeGroupRow[]; slots: WardrobeSlotRow[] };
  /** v2 dye presets and material ramps. */
  colorCatalog(): ColorCatalog;
  /** v2 colour currently on one worn slot. Null when the slot is empty. */
  itemColor(recipe: unknown, slot: string): ItemColorState | null;
  /** v2 `setItemColor`. Does not build a body. */
  paintItem(
    recipe: unknown,
    slot: string,
    spec: ItemPaint,
    options?: { split?: boolean },
  ): { recipe: unknown; warnings: string[] };
  /** v2 role outfits. `available` is false until the traveler kit is loaded. */
  outfitPresets(): OutfitPresetRow[];
  /** v2 `applyOutfitPreset`. */
  applyOutfitPreset(
    recipe: unknown,
    id: string,
  ): { recipe: unknown; warnings: string[]; errors: string[] };
  /** Dev flavor only. Loads the bundled traveler kit so role outfits can be worn. */
  ensureDevKits(): Promise<void>;
  /**
   * Warm the runtime and the race assets during the loading screen.
   * v1 has no equivalent. v2 calls `CF.preload`.
   */
  preload?(): Promise<void>;
}
