/**
 * Character Forge 2.7.9 backend. This is the only file that imports the
 * runtime or calls `CF.*`.
 *
 * Animation policy stays `cf`. Locomotion defaults to `full`, so Idle, Walk,
 * and Run are the CC0 Quaternius clips retargeted to the v2 skeleton.
 * `flyerIdle` stays the runtime default `hover`: a winged race stands in
 * Hover. Callers that want the ground idle (the dojo) play `Idle` themselves.
 *
 * A dev build whose `VITE_CF_PRIVATE_ANIM_URL` is set loads the game clip pack
 * once (`loadPrivatePack`) and plays locomotion through `pack.play` on demand.
 * The demo build constant-folds that path out, so the loader is not in the
 * demo bundle. The pack file is never committed. A failed load keeps the
 * Quaternius clips.
 */
import * as THREE from 'three';
import type { PlayerProfileEntry } from '../../../core/people/avatar';
import { HERO_HEIGHT_M } from '../../../core/state/area-pace';
import { CF2_PIN } from '../cf-pin';
import type {
  ColorCatalog,
  EditPatch,
  ForgeCatalog,
  ItemColorState,
  ItemPaint,
  OutfitPresetRow,
  ProfileReport,
  WardrobeGroupRow,
  WardrobeSlotRow,
} from '../forge';
import {
  createSlotHighlight,
  highlightStyle,
  highlightTargets,
  setHighlightStyle,
  type SlotHighlight,
} from '../slot-highlight';
import { notePlaceholderRaces, v2RaceId, V1_TO_V2_RACE } from './race-map';
import type {
  BuiltCharacter,
  CharacterBackend,
  CharacterBackendInit,
  CharacterBuildOptions,
  CharacterBodyLight,
  CharacterEditReport,
  CharacterEquipResult,
  CharacterFeatures,
  CharacterGenerateRequest,
  CrowdRecipeRequest,
  CharacterLighting,
  CharacterSocket,
  CreatorPoseMeta,
} from './types';

/** Trailbound sun from the v2 lighting table (`dirs.tb_sun`). View space, like v1 `pixelSun`. */
const TRAILBOUND_SUN = new THREE.Vector3(-27, 28, 27).normalize();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const TO_CAMERA = new THREE.Vector3();

/**
 * Lighting panel body light. Character Forge reads `sunDir` in world space and
 * bands N·L at fixed cut points, so moving the light is how the game decides
 * how much of a body sits in shadow. Each step is a lerp then normalize; a
 * near-zero result (light exactly opposite the target) falls back to the target.
 */
function swingBodyLight(dir: THREE.Vector3, camera: THREE.Camera, light: CharacterBodyLight): void {
  const toward = (target: THREE.Vector3, amount: number) => {
    const t = Math.min(1, Math.max(0, amount));
    if (t <= 0) return;
    dir.lerp(target, t);
    if (dir.lengthSq() < 1e-8) dir.copy(target);
    dir.normalize();
  };
  if (light.turn) dir.applyAxisAngle(WORLD_UP, THREE.MathUtils.degToRad(light.turn));
  toward(WORLD_UP, light.lift);
  if (light.front > 0)
    toward(TO_CAMERA.set(0, 0, 1).transformDirection(camera.matrixWorld), light.front);
}

const DEFAULT_BUDGET_MS = 6;

interface CfIssue {
  path?: string;
  code?: string;
  msg?: string;
}

interface CfRecipe {
  format?: string;
  v?: number;
  race?: string;
  preset?: string;
  seed?: number;
  generatorVersion?: number;
  richness?: number;
  style?: string | null;
  bodyType?: string;
  tone?: number;
  hair?: string;
  hairColor?: string;
  beard?: string;
  iris?: string;
  body?: { h?: number; b?: number; s?: number };
  outfit?: Record<string, { id?: string; states?: Record<string, string> } | null>;
}

interface CfBody {
  object3D: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationClip>;
  info: {
    ms?: number;
    hash?: string;
    budgetMs?: number;
    heightM?: number;
    race?: string;
    steps?: number;
  };
  play(name?: string, opts?: { fade?: number; timeScale?: number }): THREE.AnimationAction;
  setTimeScale(scale: number): void;
  socket(name: string): THREE.Object3D | null;
  setRecipe(next: unknown, opts?: { budgetMs?: number; signal?: AbortSignal }): Promise<unknown>;
  setItemColor(
    slot: string,
    spec: unknown,
    options?: { split?: boolean; channel?: string },
  ): Promise<{ recipe: unknown; warnings?: CfIssue[] }>;
  anchor(id: string): { bones?: THREE.Object3D[] } | null;
  readonly recipe: { outfit?: Record<string, { id?: string } | null> };
  highlightSlot?(
    slotOrGroup: string | readonly string[],
    on: boolean,
    opts?: { split?: boolean },
  ): void;
  clearHighlight?(): void;
  dispose(): void;
}

interface Cf2Api {
  api: number;
  version: string;
  generatorVersion: number;
  freeCpuGeometry: boolean;
  init(options: {
    THREE: typeof import('three');
    baseUrl: string;
    /** This backend always passes `cf`. Quaternius stays on Idle, Walk, and Run. */
    animationSet?: 'cf' | 'cf+ki';
    policy?: {
      missingRaces: Record<string, string>;
      /** Default `hover`. `idle` would plant winged races. This backend leaves it unset. */
      flyerIdle?: 'hover' | 'idle';
    };
    platform?: CharacterBackendInit['platform'];
  }): Promise<{ notes?: string[] }>;
  setPolicy(policy: { animationSet?: string; missingRaces?: Record<string, string> }): unknown;
  getPolicy(): { animationSet?: string; regaliaMinRichness?: number };
  preload(what: readonly string[], options?: { signal?: AbortSignal }): Promise<void>;
  races(): string[];
  catalog(): {
    races?: Record<
      string,
      { heightM?: number; strideM?: number; walkDuration?: number; flyer?: boolean }
    >;
    slots?: Record<string, { region?: string }>;
    garments?: Record<string, { slot?: string }>;
  };
  randomRecipe(
    seed: number,
    options?: {
      race?: string;
      races?: Record<string, number>;
      bodyType?: string;
      role?: string;
      style?: string;
      tier?: string;
      richness?: number;
      outfit?: unknown;
    },
  ): CfRecipe;
  /** 2.7.9 crowd recipes. Absent before 2.7.9. */
  crowd?: {
    describe(
      seed: number | string,
      opts?: Record<string, string>,
    ): { recipe: CfRecipe; meta: Record<string, unknown> };
  };
  generate(
    seed: number,
    profileEntry?: PlayerProfileEntry,
    options?: { race?: string; gender?: string },
  ): CfRecipe;
  recipeHash(recipe: unknown): string;
  describe(recipe: unknown): unknown;
  options(race: string, bodyType?: string): unknown;
  checkEdit(
    recipe: unknown,
    patch: unknown,
  ): { ok: boolean; recipe: unknown; errors?: CfIssue[]; warnings?: CfIssue[] };
  edit(recipe: unknown, patch: unknown): CfRecipe;
  equip(
    recipe: unknown,
    slot: string,
    garmentId: string,
    options?: { variant?: string; states?: unknown },
  ): CharacterEquipResult;
  unequip(recipe: unknown, slot: string): CharacterEquipResult;
  dye(
    recipe: unknown,
    garmentId: string,
    region: string | Record<string, string>,
    value?: string,
  ): CharacterEquipResult;
  listSlotGroups(): Array<{ id?: string; label?: string; order?: number; slots?: string[] }>;
  slotInfo(id: string): {
    pairWith?: string | null;
    anchor?: { bones?: string[] };
  } | null;
  /** 2.7.9: creator pose clip data (durations, event times, contact / anchor meta). */
  creatorPoses?(): CreatorPosesReport;
  /** 2.7.1+: unknown keys throw (`CF_HIGHLIGHT`). */
  setHighlightStyle?(style: { color?: string; rim?: number; speed?: number }): void;
  listSlots(options?: { race?: string; withGarments?: boolean }): Array<{
    id?: string;
    label?: string;
    group?: string;
    groupLabel?: string;
    order?: number;
    paired?: boolean;
    pairWith?: string | null;
    garments?: Array<{ id?: string; label?: string }>;
  }>;
  listPresets(): Array<{ id?: string; label?: string; swatch?: string | null; order?: number }>;
  listMaterialGroups(): Array<{ id?: string; label?: string; order?: number }>;
  listMaterials(options?: { group?: string }): Array<{
    id?: string;
    label?: string;
    group?: string;
    swatch?: string;
  }>;
  getItemColor(
    recipe: unknown,
    slot: string,
  ): {
    linked?: boolean;
    pair?: string | null;
    spec?: { preset?: string; ramp?: string; rgb?: string } | null;
    channels?: Array<{ primary?: boolean; swatch?: string }>;
  } | null;
  setItemColor(
    recipe: unknown,
    slot: string,
    spec: unknown,
    options?: { split?: boolean },
  ): { recipe: unknown; warnings?: CfIssue[] };
  listOutfitPresets(): Array<{ id?: string; label?: string; available?: boolean }>;
  applyOutfitPreset(
    recipe: unknown,
    id: string,
  ): { recipe: unknown; warnings?: CfIssue[]; errors?: CfIssue[] };
  loadBundledKit(namespace: string): Promise<unknown>;
  migrate(
    recipe: unknown,
    options?: { to?: 2 },
  ): { recipe: CfRecipe; lossy: boolean; notes: string[] };
  validateProfile(profile: unknown): { ok: boolean; errors?: unknown; warnings?: unknown };
  stats(): { bodies?: number; engineLoaded?: boolean };
  build(
    recipe: unknown,
    options?: { budgetMs?: number; texSize?: number; signal?: AbortSignal },
  ): Promise<CfBody>;
  setLighting(input: {
    mode?: 'current' | 'tb' | 'flat' | 'pixel';
    sunDir?: [number, number, number];
    strength?: number;
    hue?: number;
    edge?: number;
    pattern?: number;
  }): unknown;
  dispose(): void;
}

export function createV2Backend(): CharacterBackend {
  let api: Cf2Api | null = null;
  let catalog: ForgeCatalog | null = null;
  let travelerLoaded = false;

  async function ensureTravelerKit(): Promise<void> {
    if (!IS_DEV || !api || travelerLoaded) return;
    await api.loadBundledKit('traveler');
    travelerLoaded = true;
  }
  let pack: PrivateClipPack | null = null;

  return {
    id: 'cf2',

    async init(options: CharacterBackendInit): Promise<void> {
      const loaded = (await import(/* @vite-ignore */ options.runtimeUrl)) as { default: Cf2Api };
      const next = loaded.default;
      if (!next || typeof next.init !== 'function' || next.api !== 2) {
        throw new Error('character runtime api mismatch');
      }
      // CPU geometry stays. The area renderer is disposed on every return to
      // the map, and a later visit uploads this same body again.
      next.freeCpuGeometry = false;
      const animationSet = 'cf';
      // The dev pack fetch starts once per page. The demo build drops this branch.
      const packPromise = IS_DEV ? devPrivatePack() : Promise.resolve(null);
      await next.init({
        THREE,
        baseUrl: options.baseUrl,
        animationSet,
        // `flyerIdle` is left at the runtime default `hover`. Ground idle is
        // chosen per call site by playing `Idle` (the dojo) instead of `Hover`.
        policy: { missingRaces: { ...V1_TO_V2_RACE } },
        ...(options.platform ? { platform: options.platform } : {}),
      });
      if (
        next.version !== CF2_PIN.version ||
        next.generatorVersion !== Number(CF2_PIN.generatorVersion)
      ) {
        throw new Error(
          `character runtime ${next.version} generator ${String(next.generatorVersion)} does not match pin ${CF2_PIN.version} generator ${CF2_PIN.generatorVersion}`,
        );
      }
      if (next.getPolicy().animationSet !== animationSet) {
        throw new Error('character runtime animation policy mismatch');
      }
      pack = await packPromise;
      api = next;
      catalog = readCatalog(next);
      // 2.7.1+ owns the slot highlight. Its style keys differ from the local
      // stand-in: `rim` is the strength and `speed` is pulses per second (the
      // local shader's speed is radians per second). A refused style keeps the
      // runtime defaults rather than failing init.
      if (typeof next.setHighlightStyle === 'function') {
        const local = highlightStyle();
        try {
          next.setHighlightStyle({
            color: local.color,
            rim: local.intensity,
            speed: local.speed / (2 * Math.PI),
          });
        } catch (error) {
          console.warn('Character Forge highlight style refused', error);
        }
      } else setHighlightStyle(highlightStyle());
      if (options.profile) {
        const report = profileReport(next.validateProfile(options.profile));
        if (!report.ok) console.warn('trailbound character profile', report.errors);
      }
    },

    dispose(): void {
      api?.dispose();
      api = null;
      catalog = null;
    },

    features(): CharacterFeatures {
      return {
        describe: typeof api?.describe === 'function',
        options: typeof api?.options === 'function',
        checkEdit: typeof api?.checkEdit === 'function',
        edit: typeof api?.edit === 'function',
        editCatalog: false,
      };
    },

    catalog(): ForgeCatalog | null {
      return catalog;
    },

    editCatalog(): null {
      return null;
    },

    offlineEditSource(): null {
      return null;
    },

    stats(): Record<string, number> | null {
      if (!api) return null;
      const raw = api.stats();
      return {
        bodies: raw.bodies ?? 0,
        engineLoaded: raw.engineLoaded ? 1 : 0,
      };
    },

    validateProfile(profile: unknown): ProfileReport {
      if (!api) return { ok: false, errors: ['forge is not ready'], warnings: [] };
      return profileReport(api.validateProfile(profile));
    },

    generate(request: CharacterGenerateRequest): unknown {
      if (!api) throw new Error('forge is not ready');
      const entry = mapProfile(request.profileEntry);
      notePlaceholderRaces([
        ...Object.keys(request.profileEntry.races ?? {}),
        ...(request.race ? [request.race] : []),
      ]);
      const race = request.race ? v2RaceId(request.race) : undefined;
      if (
        request.bodyType ||
        request.role ||
        request.tier ||
        request.outfit != null ||
        request.richness != null
      ) {
        return api.randomRecipe(request.seed >>> 0, {
          race,
          races: entry.races,
          bodyType: request.bodyType ?? bodyTypeFor(request.gender),
          role: request.role ?? firstKey(entry.styles),
          style: firstKey(entry.styles),
          tier: request.tier,
          richness: request.richness ?? entry.richness,
          outfit: request.outfit,
        });
      }
      return api.generate(request.seed >>> 0, entry, {
        race,
        gender: request.gender,
      });
    },

    crowdRecipe(seed: string | number, request: CrowdRecipeRequest) {
      if (!api) throw new Error('forge is not ready');
      const crowd = api.crowd;
      if (!crowd || typeof crowd.describe !== 'function') return null;
      const opts: Record<string, string> = {};
      if (request.race) opts.race = v2RaceId(request.race);
      if (request.bodyType) opts.bodyType = request.bodyType;
      if (request.gender) opts.gender = request.gender;
      if (request.role) opts.role = request.role;
      if (request.age) opts.age = request.age;
      const { recipe, meta } = crowd.describe(seed, opts);
      const scale = Number(meta.scale);
      return {
        recipe,
        meta: {
          scale: scale > 0 && scale <= 2 ? scale : 1,
          race: String(meta.race ?? ''),
          bodyType: String(meta.bodyType ?? ''),
          gender: String(meta.gender ?? ''),
          age: String(meta.age ?? ''),
          role: String(meta.role ?? ''),
          pickHash: String(meta.pickHash ?? ''),
        },
      };
    },

    describe(recipe: unknown): unknown {
      if (!api) throw new Error('forge is not ready');
      return describeForCreator(api.describe(recipe));
    },

    options(race: string, gender: 'm' | 'f', age: 'adult' | 'child'): unknown {
      if (!api) throw new Error('forge is not ready');
      notePlaceholderRaces([race]);
      return optionsForCreator(
        api.options(v2RaceId(race), gender === 'f' ? 'fem' : 'masc'),
        gender,
        age,
      );
    },

    checkEdit(recipe: unknown, patch: EditPatch): CharacterEditReport {
      if (!api) throw new Error('forge is not ready');
      const report = api.checkEdit(recipe, toV2Patch(patch));
      return {
        ok: report.ok,
        recipe: report.recipe,
        errors: asIssues(report.errors),
        warnings: asIssues(report.warnings),
      };
    },

    edit(recipe: unknown, patch: EditPatch): unknown {
      if (!api) throw new Error('forge is not ready');
      return api.edit(recipe, toV2Patch(patch));
    },

    recipeHash(recipe: unknown): string {
      if (!api) throw new Error('forge is not ready');
      return api.recipeHash(recipe);
    },

    packsFor(): string[] {
      return [];
    },

    async build(recipe: unknown, options: CharacterBuildOptions): Promise<BuiltCharacter> {
      if (!api) throw new Error('forge is not ready');
      if (recipeNeedsTraveler(recipe)) await ensureTravelerKit();
      const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
      const texSize = options.texSize === 128 || options.texSize === 512 ? options.texSize : 256;
      const body = await api.build(recipe, {
        budgetMs,
        texSize,
        signal: options.signal,
      });
      const raceId = body.info?.race;
      const metrics = raceId ? catalog?.raceMetrics?.[raceId] : undefined;
      const flyer = !!raceId && (catalog?.flyerRaces.includes(raceId) ?? false);
      const clips: Record<string, THREE.AnimationClip> = { ...(body.clips ?? {}) };
      // Three locomotion takes, not the whole pack. The demo build drops this.
      if (IS_DEV && pack) adoptPrivateLocomotion(pack, body, clips);
      const walk = clips.Walk ?? body.clips?.Walk;
      const run = clips.Run ?? body.clips?.Run;
      // Catalog stride matches the old KayKit walk. Quaternius (and a private
      // walk) plant the foot on a different length, so the mixer rate uses
      // the clip's own stride. Flyers keep Walk and do not take the ground Run.
      const walkStride = walk ? plantedStride(body, walk) : null;
      const runStride = !flyer && run ? plantedStride(body, run) : null;
      const nativeHighlight = body.highlightSlot?.bind(body) ?? null;
      const nativeClear = body.clearHighlight?.bind(body) ?? null;
      const glow: SlotHighlight | null = nativeHighlight
        ? null
        : createSlotHighlight(body.object3D);
      if (IS_DEV && pack && !flyer) {
        body.mixer.stopAllAction();
        if (!playPrivate(pack, body, 'Idle', { fade: 0 })) body.play('Idle', { fade: 0 });
        body.mixer.update(0);
      } else {
        restoreIdle(body, flyer);
      }
      const humanM = catalog?.raceMetrics?.human?.heightM;
      body.object3D.userData.cfMetrics = {
        heightM: body.info?.heightM ?? metrics?.heightM ?? 0,
        strideM: walkStride ?? metrics?.strideM ?? 0,
        walkDuration: walk?.duration ?? metrics?.walkDuration ?? 0,
        // One uniform factor for every race, from the human catalog height.
        scale: humanM && humanM > 0 ? HERO_HEIGHT_M / humanM : 1,
        ...(flyer ? { flyer: true } : {}),
        ...(run && runStride ? { runDuration: run.duration, runStrideM: runStride } : {}),
      };
      return {
        object3D: body.object3D,
        mixer: body.mixer,
        clips,
        play(name, phase) {
          const action = (IS_DEV && pack ? playPrivate(pack, body, name) : null) ?? body.play(name);
          if (typeof phase === 'number' && Number.isFinite(phase)) action.time = phase;
        },
        setTimeScale(scale) {
          body.setTimeScale(scale);
        },
        socket(name: CharacterSocket) {
          return body.socket(name);
        },
        poseMeta(name: string) {
          // Anchors are in human rig units: scale by this race's height.
          const raceScale =
            humanM && humanM > 0 && body.info?.heightM ? body.info.heightM / humanM : 1;
          return creatorPoseMeta(api?.creatorPoses?.() ?? null, name, raceScale);
        },
        setRecipe(next) {
          glow?.clear();
          const pending = body.setRecipe(next, { budgetMs, signal: options.signal });
          if (!(IS_DEV && pack)) return pending;
          const loaded = pack;
          return pending.then((result) => {
            // setRecipe replaces body.clips. Keep public clips, then the three pack takes.
            const fresh = body.clips ?? {};
            for (const key of Object.keys(clips)) {
              if (!(key in fresh)) delete clips[key];
            }
            Object.assign(clips, fresh);
            adoptPrivateLocomotion(loaded, body, clips);
            return result;
          });
        },
        async paintItem(slot, spec, paintOptions) {
          const painted = await body.setItemColor(slot, spec, paintOptions);
          return painted.recipe;
        },
        anchor(id) {
          return body.anchor(id)?.bones ?? [];
        },
        highlightSlot(slotOrGroup, on, opts) {
          // 2.7.1: this branch is the whole method.
          if (nativeHighlight) {
            nativeHighlight(slotOrGroup, on, opts);
            return true;
          }
          if (!glow || !api || !on) {
            glow?.clear();
            return false;
          }
          const pieces = piecesFor(api, body.recipe, slotOrGroup, opts?.split === true);
          if (pieces.length === 0) {
            glow.clear();
            return false;
          }
          return glow.show(pieces);
        },
        clearHighlight() {
          if (nativeClear) {
            nativeClear();
            return;
          }
          glow?.clear();
        },
        tickHighlight(dt) {
          if (!nativeHighlight) glow?.tick(dt);
        },
        dispose() {
          glow?.clear();
          body.dispose();
        },
        info: {
          ms: body.info?.ms,
          hash: body.info?.hash,
          budgetMs: body.info?.budgetMs,
          heightM: body.info?.heightM,
          clipMap: Object.fromEntries(Object.keys(clips).map((name) => [name, name])),
        },
      };
    },

    aimSun(camera: THREE.Camera, light?: CharacterBodyLight): void {
      if (!api) return;
      camera.updateMatrixWorld();
      const dir = TRAILBOUND_SUN.clone().transformDirection(camera.matrixWorldInverse);
      if (light) swingBodyLight(dir, camera, light);
      // `tb` is the trailbound sun. `pixel` is only an alias of it. `sunColor` throws.
      api.setLighting({
        mode: 'tb',
        sunDir: [dir.x, dir.y, dir.z],
        strength: 1,
        ...(light ? { edge: light.edge, pattern: light.pattern, hue: light.hue } : {}),
      });
    },

    setLighting(input: CharacterLighting): void {
      if (!api) return;
      // `edge` and `pattern` are documented `CF.setLighting` keys (API.md).
      const extra: { edge?: number; pattern?: number } = {};
      if (typeof input.edge === 'number' && Number.isFinite(input.edge)) extra.edge = input.edge;
      if (typeof input.pattern === 'number' && Number.isFinite(input.pattern))
        extra.pattern = input.pattern;
      const payload: Parameters<Cf2Api['setLighting']>[0] = {
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.sunDir
          ? {
              sunDir: [input.sunDir[0], input.sunDir[1], input.sunDir[2]] as [
                number,
                number,
                number,
              ],
            }
          : {}),
        ...(typeof input.strength === 'number' ? { strength: input.strength } : {}),
        ...(typeof input.hue === 'number' ? { hue: input.hue } : {}),
      };
      api.setLighting(Object.assign(payload, extra));
    },

    equip(recipe: unknown, item: unknown): CharacterEquipResult {
      if (!api) throw new Error('forge is not ready');
      const record = isRecord(item) ? item : {};
      const id = typeof record.id === 'string' ? record.id : typeof item === 'string' ? item : '';
      const slot = typeof record.slot === 'string' ? record.slot : '';
      return api.equip(recipe, slot, id, {
        variant: typeof record.variant === 'string' ? record.variant : undefined,
        states: isRecord(record.states) ? record.states : undefined,
      });
    },

    unequip(recipe: unknown, slot: unknown): CharacterEquipResult {
      if (!api) throw new Error('forge is not ready');
      return api.unequip(recipe, typeof slot === 'string' ? slot : '');
    },

    dye(recipe: unknown, colors: unknown): CharacterEquipResult {
      if (!api) throw new Error('forge is not ready');
      const record = isRecord(colors) ? colors : {};
      const garment = typeof record.garment === 'string' ? record.garment : '';
      if (isRecord(record.regions)) {
        const regions: Record<string, string> = {};
        for (const [name, value] of Object.entries(record.regions)) {
          if (typeof value === 'string') regions[name] = value;
        }
        return api.dye(recipe, garment, regions);
      }
      return api.dye(
        recipe,
        garment,
        typeof record.region === 'string' ? record.region : '',
        typeof record.value === 'string' ? record.value : undefined,
      );
    },

    wardrobeListing(race: string): { groups: WardrobeGroupRow[]; slots: WardrobeSlotRow[] } {
      if (!api) return { groups: [], slots: [] };
      return {
        groups: api.listSlotGroups().flatMap((group) => {
          if (!group.id) return [];
          return [
            {
              id: group.id,
              label: group.label || group.id,
              order: typeof group.order === 'number' ? group.order : 0,
            },
          ];
        }),
        slots: api.listSlots({ race: v2RaceId(race), withGarments: true }).flatMap((slot) => {
          if (!slot.id) return [];
          return [
            {
              id: slot.id,
              label: slot.label || slot.id,
              group: slot.group || '',
              groupLabel: slot.groupLabel || slot.group || '',
              order: typeof slot.order === 'number' ? slot.order : 0,
              paired: slot.paired === true,
              pairWith: typeof slot.pairWith === 'string' ? slot.pairWith : null,
              garments: (slot.garments ?? []).flatMap((garment) => {
                if (!garment.id) return [];
                return [{ id: garment.id, label: garment.label || garment.id }];
              }),
            },
          ];
        }),
      };
    },

    colorCatalog(): ColorCatalog {
      if (!api) return { presets: [], groups: [], ramps: [] };
      return {
        presets: api
          .listPresets()
          .slice()
          .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
          .flatMap((preset) => {
            if (!preset.id) return [];
            return [
              {
                id: preset.id,
                label: preset.label || preset.id,
                swatch: typeof preset.swatch === 'string' ? preset.swatch : '',
              },
            ];
          }),
        groups: api
          .listMaterialGroups()
          .slice()
          .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
          .flatMap((group) => {
            if (!group.id) return [];
            return [
              {
                id: group.id,
                label: group.label || group.id,
                order: typeof group.order === 'number' ? group.order : 0,
              },
            ];
          }),
        ramps: api.listMaterials().flatMap((ramp) => {
          if (!ramp.id || !ramp.swatch) return [];
          return [
            {
              id: ramp.id,
              label: ramp.label || ramp.id,
              group: ramp.group || '',
              swatch: ramp.swatch,
            },
          ];
        }),
      };
    },

    itemColor(recipe: unknown, slot: string): ItemColorState | null {
      if (!api) return null;
      let color: ReturnType<Cf2Api['getItemColor']>;
      try {
        color = api.getItemColor(recipe, slot);
      } catch {
        return null;
      }
      if (!color) return null;
      const spec = color.spec ?? null;
      const preset = spec && typeof spec.preset === 'string' ? spec.preset : '';
      const ramp = spec && typeof spec.ramp === 'string' ? spec.ramp : '';
      const rgb = spec && typeof spec.rgb === 'string' ? spec.rgb : '';
      let kind: ItemColorState['kind'] = 'default';
      if (preset && preset !== 'Default') kind = 'preset';
      else if (ramp) kind = 'ramp';
      else if (rgb) kind = 'rgb';
      const primary = color.channels?.find((channel) => channel.primary) ?? color.channels?.[0];
      return {
        linked: color.linked !== false,
        pairWith: typeof color.pair === 'string' ? color.pair : null,
        kind,
        preset,
        ramp,
        rgb,
        swatch: primary?.swatch || rgb || '',
      };
    },

    paintItem(
      recipe: unknown,
      slot: string,
      spec: ItemPaint,
      options?: { split?: boolean },
    ): { recipe: unknown; warnings: string[] } {
      if (!api) throw new Error('forge is not ready');
      const painted = api.setItemColor(
        recipe,
        slot,
        spec,
        options?.split ? { split: true } : undefined,
      );
      return { recipe: painted.recipe, warnings: issueLines(painted.warnings) };
    },

    outfitPresets(): OutfitPresetRow[] {
      if (!api) return [];
      return api.listOutfitPresets().flatMap((preset) => {
        if (!preset.id) return [];
        return [
          {
            id: preset.id,
            label: preset.label || preset.id,
            available: preset.available === true,
          },
        ];
      });
    },

    applyOutfitPreset(
      recipe: unknown,
      id: string,
    ): { recipe: unknown; warnings: string[]; errors: string[] } {
      if (!api) throw new Error('forge is not ready');
      const applied = api.applyOutfitPreset(recipe, id);
      return {
        recipe: applied.recipe,
        warnings: issueLines(applied.warnings),
        errors: issueLines(applied.errors),
      };
    },

    async ensureDevKits(): Promise<void> {
      await ensureTravelerKit();
    },

    migrateRecipe(recipe: unknown): unknown {
      if (!api) throw new Error('forge is not ready');
      const copy = JSON.parse(JSON.stringify(recipe)) as CfRecipe;
      notePlaceholderRaces(
        [copy.preset, copy.race].filter((race): race is string => typeof race === 'string'),
      );
      return api.migrate(copy, { to: 2 }).recipe;
    },

    async preload(): Promise<void> {
      if (!api) throw new Error('forge is not ready');
      await api.preload(api.races());
    },
  };
}

/**
 * Metres the planted foot travels backward in one cycle, in character space.
 * The lower foot's backward speed, while it is near the ground, times the
 * clip length. Null keeps the catalog stride.
 *
 * The v2 ankle sits about 18 mm higher than the old skeleton. The floor test
 * is relative to that foot's own min and max, so the higher pivot does not
 * change which samples count as planted.
 */
function plantedStride(body: CfBody, clip: THREE.AnimationClip): number | null {
  const mesh = skinnedMesh(body.object3D);
  if (!mesh || !(clip.duration > 0)) return null;
  const left = mesh.skeleton.bones.find((bone) => bone.name === 'Foot_L');
  const right = mesh.skeleton.bones.find((bone) => bone.name === 'Foot_R');
  if (!left || !right) return null;
  const steps = 60;
  const dt = clip.duration / steps;
  const mixer = body.mixer;
  mixer.stopAllAction();
  mixer.clipAction(clip).reset().play();
  mixer.update(0);
  const pos = new THREE.Vector3();
  left.getWorldPosition(pos);
  let prevL = pos.z;
  right.getWorldPosition(pos);
  let prevR = pos.z;
  const samples: Array<{ ly: number; ry: number; dl: number; dr: number }> = [];
  for (let i = 0; i < steps; i += 1) {
    mixer.update(dt);
    left.getWorldPosition(pos);
    const lz = pos.z;
    const ly = pos.y;
    right.getWorldPosition(pos);
    const rz = pos.z;
    const ry = pos.y;
    samples.push({ ly, ry, dl: -(lz - prevL) / dt, dr: -(rz - prevR) / dt });
    prevL = lz;
    prevR = rz;
  }
  const minL = Math.min(...samples.map((sample) => sample.ly));
  const maxL = Math.max(...samples.map((sample) => sample.ly));
  const minR = Math.min(...samples.map((sample) => sample.ry));
  const maxR = Math.max(...samples.map((sample) => sample.ry));
  const speeds: number[] = [];
  for (const sample of samples) {
    const leftPlanted = sample.ly <= sample.ry;
    const speed = leftPlanted ? sample.dl : sample.dr;
    const span = leftPlanted ? maxL - minL : maxR - minR;
    const height = leftPlanted ? sample.ly : sample.ry;
    const floor = leftPlanted ? minL : minR;
    if (speed > 0.05 && height <= floor + Math.max(0.01, span * 0.35)) speeds.push(speed);
  }
  if (speeds.length < 8) return null;
  speeds.sort((a, b) => a - b);
  const mid = speeds[Math.floor(speeds.length / 2)] ?? 0;
  const stride = mid * clip.duration;
  return stride > 0.05 ? stride : null;
}

/**
 * Put the body back on its standing clip after a stride sample.
 * A winged race returns to Hover. Everyone else returns to ground Idle.
 */
function restoreIdle(body: CfBody, flyer: boolean): void {
  body.mixer.stopAllAction();
  body.play(flyer ? 'Hover' : 'Idle', { fade: 0 });
  body.mixer.update(0);
}

function skinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!found && mesh.isSkinnedMesh) found = mesh;
  });
  return found;
}

/**
 * Names the game used to get from the runtime's `cf+ki` policy. The pack
 * keeps Quaternius on `Idle` / `Walk` / `Run` and plays these on demand.
 */
const PRIVATE_LOCO = {
  Idle: 'KI_Idle01',
  Walk: 'KI_Walk01_Forward',
  Run: 'KI_Run01_Forward',
} as const;

type LocoSlot = keyof typeof PRIVATE_LOCO;

interface PrivateClipPack {
  has(name: string, opts?: { body?: CfBody }): boolean;
  play(
    body: CfBody,
    name: string,
    opts?: { fade?: number; timeScale?: number },
  ): THREE.AnimationAction | null;
}

let devPackOnce: Promise<PrivateClipPack | null> | null = null;

/** One fetch for the page. Unset URL skips the loader. A failure returns null. */
function devPrivatePack(): Promise<PrivateClipPack | null> {
  if (!devPackOnce) devPackOnce = fetchDevPrivatePack();
  return devPackOnce;
}

async function fetchDevPrivatePack(): Promise<PrivateClipPack | null> {
  const value = import.meta.env.VITE_CF_PRIVATE_ANIM_URL;
  if (typeof value !== 'string' || !value.trim()) return null;
  const { loadPrivatePack } = await import('../cf-pack-loader.mjs');
  const result = await loadPrivatePack({ THREE, quiet: true });
  if (!result.ok) {
    console.info('private clips off:', result.reason);
    return null;
  }
  return result.pack as PrivateClipPack;
}

function privateLocoName(name: string): string | null {
  if (name === 'Idle' || name === 'Walk' || name === 'Run') return PRIVATE_LOCO[name];
  return null;
}

/** Attach and play one pack clip. Null keeps the body's public clip. */
function playPrivate(
  pack: PrivateClipPack,
  body: CfBody,
  name: string,
  opts?: { fade?: number; timeScale?: number },
): THREE.AnimationAction | null {
  const ki = privateLocoName(name);
  if (!ki || !pack.has(ki, { body })) return null;
  return pack.play(body, ki, opts ?? {});
}

/**
 * Point Idle, Walk, and Run at the pack takes this body will actually play.
 * Other pack clips stay unloaded until a later `pack.play`.
 * Quaternius stays on `body.clips` under those same slot names.
 */
function adoptPrivateLocomotion(
  pack: PrivateClipPack,
  body: CfBody,
  clips: Record<string, THREE.AnimationClip>,
): void {
  for (const slot of Object.keys(PRIVATE_LOCO) as LocoSlot[]) {
    const action = playPrivate(pack, body, slot, { fade: 0 });
    const clip = action?.getClip();
    if (clip) clips[slot] = clip;
  }
  body.mixer.stopAllAction();
}

function mapProfile(entry: PlayerProfileEntry): PlayerProfileEntry {
  if (!entry.races) return entry;
  const races: Record<string, number> = {};
  for (const [id, weight] of Object.entries(entry.races)) {
    const next = v2RaceId(id);
    races[next] = (races[next] ?? 0) + (typeof weight === 'number' ? weight : 0);
  }
  return { ...entry, races };
}

function bodyTypeFor(gender: 'm' | 'f' | undefined): string | undefined {
  if (gender === 'f') return 'fem';
  if (gender === 'm') return 'masc';
  return undefined;
}

function firstKey(table: Record<string, number> | undefined): string | undefined {
  if (!table) return undefined;
  return Object.keys(table).sort()[0];
}

function readCatalog(api: Cf2Api): ForgeCatalog {
  const raw = api.catalog();
  const races = raw.races ?? {};
  const ids = Object.keys(races);
  const garmentsBySlot: Record<string, string[]> = {};
  for (const slot of Object.keys(raw.slots ?? {})) garmentsBySlot[slot] = [];
  for (const [id, info] of Object.entries(raw.garments ?? {})) {
    const slot = info?.slot;
    if (!slot) continue;
    const list = garmentsBySlot[slot] ?? [];
    list.push(id);
    garmentsBySlot[slot] = list;
  }
  for (const list of Object.values(garmentsBySlot)) list.sort();
  const raceMetrics: Record<string, { heightM: number; strideM: number; walkDuration?: number }> =
    {};
  const flyerRaces: string[] = [];
  for (const id of ids) {
    const race = races[id];
    if (!race) continue;
    raceMetrics[id] = {
      heightM: typeof race.heightM === 'number' ? race.heightM : 0,
      strideM: typeof race.strideM === 'number' ? race.strideM : 0,
      walkDuration: typeof race.walkDuration === 'number' ? race.walkDuration : undefined,
    };
    if (race.flyer) flyerRaces.push(id);
  }
  return {
    races: ids,
    genders: ['m', 'f'],
    styles: [],
    styleKinds: {},
    slots: Object.keys(raw.slots ?? {}),
    garmentsBySlot,
    regaliaMinRichness: api.getPolicy().regaliaMinRichness ?? 0.85,
    regaliaStyles: [],
    regaliaGarments: [],
    flyerRaces,
    generatorVersion: api.generatorVersion,
    version: api.version,
    raceMetrics,
  };
}

function describeForCreator(value: unknown): unknown {
  const raw = isRecord(value) ? value : {};
  const values = isRecord(raw.values) ? raw.values : {};
  const resolved = isRecord(raw.resolved) ? raw.resolved : {};
  const tone = isRecord(raw.tone) ? raw.tone : {};
  const body = isRecord(values.body) ? values.body : {};
  const outfit: Record<string, { id: string; states?: Record<string, string> } | null> = {};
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
  const beard = typeof values.beard === 'string' ? values.beard : '';
  return {
    race: typeof raw.race === 'string' ? raw.race : 'human',
    gender: raw.bodyType === 'fem' ? 'f' : 'm',
    age: 'adult',
    skin: typeof tone.index === 'number' ? String(tone.index) : '0',
    hairColor: typeof resolved.hairColor === 'string' ? resolved.hairColor : '',
    eyeColor: typeof resolved.iris === 'string' && resolved.iris !== 'auto' ? resolved.iris : null,
    sclera: null,
    hairStyle: typeof resolved.hair === 'string' ? resolved.hair : null,
    facialHair: beard && beard !== 'none' && beard !== 'auto' ? beard : null,
    stubble: 0,
    hairGrey: 0,
    beardGrey: 0,
    hairLength: 0,
    bangLength: 0,
    beardLength: 0,
    sliders: {
      h: num(body.h),
      b: num(body.b),
      s: num(body.s),
    },
    face: {
      shape: null,
      brow: null,
      nose: null,
      noseType: null,
      mouth: null,
      params: {},
    },
    outfit,
    dye: {},
  };
}

function optionsForCreator(value: unknown, gender: 'm' | 'f', age: 'adult' | 'child'): unknown {
  const raw = isRecord(value) ? value : {};
  const body = isRecord(raw.body) ? raw.body : {};
  const labels = isRecord(raw.hairLabels) ? raw.hairLabels : {};
  const slots: Record<string, unknown[]> = {};
  if (isRecord(raw.slots)) {
    for (const [slot, info] of Object.entries(raw.slots)) {
      const garments = isRecord(info) && Array.isArray(info.garments) ? info.garments : [];
      slots[slot] = garments
        .map((item) => {
          const record = isRecord(item) ? item : {};
          const id = typeof record.id === 'string' ? record.id : '';
          return {
            id,
            dyeRegions: dyeRegionNames(record.dye),
            hairStates: null,
            states: garmentStates(record.states),
          };
        })
        .filter((item) => item.id);
    }
  }
  const slider = (
    id: string,
  ): { id: string; min: number; max: number; default: number; step: number } => {
    const range = Array.isArray(body[id]) ? body[id] : [-1, 1];
    return {
      id,
      min: num(range[0], -1),
      max: num(range[1], 1),
      default: 0,
      step: 0.01,
    };
  };
  return {
    race: typeof raw.race === 'string' ? raw.race : '',
    gender,
    age,
    skins: toneSwatches(raw.tones),
    skinCustom: false,
    hairColors: namedIds(raw.hairColors),
    iris: namedIds(raw.iris),
    sclera: [],
    styles: hairStyles(raw.hair, labels),
    facialHair: namedIds(raw.beard).filter((item) => item.id !== 'none'),
    stubble: [0],
    hsld: {},
    sliders: [slider('h'), slider('b'), slider('s')],
    face: {
      presets: [],
      shapes: [],
      brows: strings(raw.brows).filter((id) => id !== 'auto'),
      noses: [],
      noseTypes: [],
      mouths: [],
      params: [],
    },
    slots,
    palettes: {},
    controls: { hairColor: true },
  };
}

/** Recipe fields plus the aliases CF 2 accepts. Anything else is rejected. */
const V2_EDIT_KEYS = new Set([
  'race',
  'bodyType',
  'bodyAmt',
  'tone',
  'marks',
  'hair',
  'hairColor',
  'fade',
  'beard',
  'beardColor',
  'ears',
  'snout',
  'horns',
  'hornSize',
  'hornDye',
  'wings',
  'eyes',
  'brows',
  'iris',
  'browColor',
  'eyeOffset',
  'style',
  'seed',
  'body',
  'expression',
  'outfit',
  'dye',
  'skin',
  'skinTone',
  'hairStyle',
]);

function toV2Patch(patch: EditPatch): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || !V2_EDIT_KEYS.has(key)) continue;
    next[key] = value;
  }
  // `skin` / `skinTone` stay under those names. CF aliases them to `tone`.
  if (typeof next.skin === 'string' && /^\d+$/.test(next.skin)) next.skin = Number(next.skin);
  if (typeof next.skinTone === 'string' && /^\d+$/.test(next.skinTone)) {
    next.skinTone = Number(next.skinTone);
  }
  if (isRecord(patch.outfit)) {
    const outfit: Record<string, unknown> = {};
    for (const [slot, value] of Object.entries(patch.outfit)) {
      if (value === null) outfit[slot] = null;
      else if (typeof value === 'string') outfit[slot] = { id: value };
      else outfit[slot] = value;
    }
    next.outfit = outfit;
  }
  if (isRecord(patch.sliders)) {
    const body: Record<string, number> = {};
    for (const key of ['h', 'b', 's'] as const) {
      const value = patch.sliders[key];
      if (typeof value === 'number') body[key] = value;
    }
    if (Object.keys(body).length > 0) next.body = body;
  }
  return next;
}

function profileReport(report: {
  ok: boolean;
  errors?: unknown;
  warnings?: unknown;
}): ProfileReport {
  return {
    ok: report.ok,
    errors: issueLines(report.errors),
    warnings: issueLines(report.warnings),
  };
}

function asIssues(value: unknown): CharacterEditReport['errors'] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const record = isRecord(item) ? item : {};
    return {
      path: typeof record.path === 'string' ? record.path : '',
      code: typeof record.code === 'string' ? record.code : 'invalid',
      msg: typeof record.msg === 'string' ? record.msg : 'invalid',
    };
  });
}

function issueLines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === 'string') return item;
    const record = isRecord(item) ? item : {};
    const path = typeof record.path === 'string' && record.path ? `${record.path}: ` : '';
    const msg = typeof record.msg === 'string' ? record.msg : 'invalid';
    return `${path}${msg}`;
  });
}

function toneSwatches(value: unknown): Array<{ id: string; rgb: number[]; name?: string }> {
  if (!Array.isArray(value)) return [];
  const swatches: Array<{ id: string; rgb: number[]; name?: string }> = [];
  for (const item of value) {
    const record = isRecord(item) ? item : {};
    if (typeof record.index !== 'number') continue;
    const swatch: { id: string; rgb: number[]; name?: string } = {
      id: String(record.index),
      rgb: Array.isArray(record.rgb) ? record.rgb.map((channel) => Number(channel)) : [],
    };
    if (typeof record.name === 'string') swatch.name = record.name;
    swatches.push(swatch);
  }
  return swatches;
}

function namedIds(value: unknown): Array<{ id: string; name: string; rgb: number[] }> {
  return strings(value)
    .filter((id) => id !== 'auto')
    .map((id) => ({ id, name: id, rgb: [] }));
}

function hairStyles(
  value: unknown,
  labels: Record<string, unknown>,
): Array<{ id: string; name: string; headwear: Record<string, string> }> {
  return strings(value)
    .filter((id) => id !== 'auto')
    .map((id) => ({
      id,
      name: typeof labels[id] === 'string' ? labels[id] : id,
      headwear: {},
    }));
}

function dyeRegionNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((region) => {
      if (typeof region === 'string') return region;
      return isRecord(region) && typeof region.region === 'string' ? region.region : '';
    })
    .filter((name) => name.length > 0);
}

function garmentStates(value: unknown): Record<string, { options: string[]; default: string }> {
  if (!isRecord(value)) return {};
  const specs: Record<string, { options: string[]; default: string }> = {};
  for (const [name, spec] of Object.entries(value)) {
    if (!isRecord(spec)) continue;
    const options = (Array.isArray(spec.values) ? spec.values : [])
      .map((item) =>
        typeof item === 'string' ? item : typeof item === 'boolean' ? String(item) : '',
      )
      .filter((item) => item.length > 0);
    if (options.length === 0) continue;
    const preferred =
      typeof spec.default === 'string'
        ? spec.default
        : typeof spec.default === 'boolean'
          ? String(spec.default)
          : (options[0] ?? '');
    specs[name] = {
      options,
      default: options.includes(preferred) ? preferred : (options[0] ?? ''),
    };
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

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function piecesFor(
  api: Cf2Api,
  recipe: CfBody['recipe'],
  target: string | readonly string[],
  split: boolean,
): { slot: string; garmentId: string; bones: string[] }[] {
  const worn: Record<string, string> = {};
  for (const [slot, piece] of Object.entries(recipe?.outfit ?? {})) {
    if (piece && typeof piece.id === 'string') worn[slot] = piece.id;
  }
  const groups: Record<string, string[]> = {};
  for (const group of api.listSlotGroups()) {
    if (!group.id) continue;
    groups[group.id] = (group.slots ?? []).filter((slot) => slot.length > 0);
  }
  const pairs: Record<string, string | null> = {};
  const named = typeof target === 'string' ? [target] : target;
  for (const id of named) {
    if (groups[id]) continue;
    const pair = api.slotInfo(id)?.pairWith;
    if (pair) pairs[id] = pair;
  }
  const slots = highlightTargets({ target, worn, groups, pairs, split });
  return slots.flatMap((slot) => {
    const garmentId = worn[slot];
    if (!garmentId) return [];
    const bones = api.slotInfo(slot)?.anchor?.bones ?? [];
    return [{ slot, garmentId, bones: bones.filter((bone) => bone.length > 0) }];
  });
}

function recipeNeedsTraveler(recipe: unknown): boolean {
  if (!isRecord(recipe) || !Array.isArray(recipe.kits)) return false;
  return recipe.kits.some((kit) => isRecord(kit) && kit.namespace === 'traveler');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface CreatorPosesReport {
  names?: string[];
  loaded?: boolean;
  error?: string | null;
  clips?: Record<
    string,
    {
      duration?: number;
      events?: Array<{ t: number; name: string }>;
      meta?: Record<string, unknown>;
    }
  > | null;
}

function vec3(value: unknown, scale = 1): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const [x, y, z] = value as unknown[];
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null;
  return [x * scale, y * scale, z * scale];
}

/** One clip's `CF.creatorPoses()` entry, anchors scaled to this body. */
export function creatorPoseMeta(
  report: CreatorPosesReport | null,
  name: string,
  raceScale: number,
): CreatorPoseMeta | null {
  const clip = report?.clips?.[name];
  if (!clip || typeof clip.duration !== 'number') return null;
  const meta = clip.meta ?? {};
  const contact = isRecord(meta.contact) ? meta.contact : null;
  const anchor = isRecord(meta.anchor) ? meta.anchor : null;
  return {
    duration: clip.duration,
    events: Array.isArray(clip.events) ? clip.events : [],
    contactBone: typeof contact?.bone === 'string' ? contact.bone : null,
    handOffset: vec3(contact?.handLocalOffset),
    wrist: vec3(anchor?.handR_wrist_rest, raceScale),
    fingertip: vec3(anchor?.handR_fingertip_rest, raceScale),
  };
}
