// Character Forge runtime 2.7.1 (api 2). three is a peer dependency (>=0.187 <0.190).
import type * as THREE_NS from 'three';
export type RaceId = 'human' | 'wood_elf' | 'dark_elf' | 'great_elf' | 'mousefolk' | 'tiefling' | 'halfling' | 'gnome' | 'dwarf' | 'goliath' | 'firbolg' | 'orc' | 'goblin' | 'kobold' | 'imp' | 'pixie' | 'dragonborn';
export type BodyType = 'neutral' | 'masc' | 'fem';
export interface OutfitItem { id: string; variant?: string; states?: Record<string, string | boolean>; /** 2.7.2 layer priority override 0..10 (higher covers lower) */ priority?: number }
export interface Recipe {
  /** 2.7.3: voice overrides (absent = derived from race / body; CF.setVoice) */ voice?: VoiceRecipe;
  format: 'cf.character'; v: 2; generatorVersion: number; seed: number | string; style?: string; race: RaceId | `${string}/${string}`; bodyType: BodyType; bodyAmt?: number;
  tone: number; marks?: boolean; hair: string; hairColor: string; fade?: string; beard: string; beardColor?: string;
  ears: string; snout: string; horns: string; hornSize?: number; hornDye?: string; wings: string;
  eyes: string; brows: string; iris: string; browColor?: string; eyeOffset?: [number, number]; expression?: { eye?: string; brow?: string; mouth?: string };
  body: { h: number; b: number; s: number; /** 2.4.0 Frame: Build, race-limited (options(race).frame.mu); absent = 0 */ mu?: number; /** 2.4.0 Frame: Weight, race-limited; absent = 0 */ fat?: number }; outfit: Record<string, OutfitItem>; dye: Record<string, Record<string, string>>; /** 2.7.0: per-slot colours (only when non-empty; 2.6.0 recipes have none) */ colors?: Record<string, ColorSpec>; /** 2.2.0: kits this recipe uses (only when non-empty) */ kits?: KitRef[]; name?: string; [k: string]: unknown;
}
export interface Issue { path: string; msg: string }
/** 2.7.0 colours. One of preset | ramp | rgb (+ optional per-channel overrides for kit garments with material channels) */
export type DyePresetId = 'Default' | 'Natural' | 'Indigo' | 'Madder' | 'Olive' | 'Charcoal';
export type ColorSpec = ({ preset: DyePresetId } | { ramp: string } | { rgb: `#${string}` } | {}) & { channels?: Record<string, { preset: DyePresetId } | { ramp: string } | { rgb: `#${string}` }> };
export interface MaterialRamp { id: string; label: string; group: string; groupLabel: string; swatch: string; steps: string[] }
export interface MaterialGroup { id: string; label: string; order: number; count: number }
export interface DyePreset { id: DyePresetId; label: string; group: 'dye'; order: number; swatch: string | null; swatches: Record<string, string>; ramps: Record<string, string>; note?: string }
export type SlotGroupId = 'head' | 'torso' | 'arms_hands' | 'legs_feet' | 'back_carried';
export interface SlotAnchor { bone: string; bones: string[]; mixamo: string[]; side: 'l' | 'r' | 'back' | null }
export interface SlotInfo { id: string; label: string; group: SlotGroupId; groupLabel: string; groupOrder: number; order: number; layerOrder: number; paired: boolean; pairWith: string | null; side: 'l' | 'r' | 'back' | null;
  band: string; kind: 'painted' | 'mesh' | 'procedural' | string; region: string; kit: string | null; anchor: SlotAnchor; derived: boolean; garments?: { id: string; label: string; kind: string; kit: string | null; [k: string]: unknown }[] }
export interface SlotGroup { id: SlotGroupId; label: string; order: number; anchor: SlotAnchor; slots: string[] }
export interface ColorChannel { id: string; label: string; kind: string; primary: boolean; pools: string[]; default: string; value: string; source: string; steps: string[]; swatch: string }
export interface ItemColor { slot: string; garment: string; spec: ColorSpec | null; pair: string | null; linked: boolean; channels: ColorChannel[] }
export interface OutfitPreset { id: string; label: string; set: string; kits: string[]; available: boolean; slots: string[]; outfit: Record<string, OutfitItem>; dye: Recipe['dye']; colors: Record<string, ColorSpec> }
export interface ColorResult { recipe: Recipe; slots: string[]; warnings: Issue[] }

export interface WardrobeResult { recipe: Recipe; displaced: { slot: string; id: string; variant?: string }[]; hidden: { what: string; by: string; note?: string }[]; warnings: Issue[] }
export interface Policy { animationSet: 'cf' | 'cf+cc0' | 'cf+ki' | 'cf+cc0+ki'; migration: 'regenerate' | 'wipe'; missingRaces: Record<string, RaceId>; tieflingPlayable: boolean; regalia: 'kits' | 'richness'; regaliaMinRichness: number; adoption: string; wingsUnderCloak: 'show' | 'hide'; /** 2.2.1: 'full' (default) = Idle/Walk/Run are full mocap (KI when enabled, else CC0 Quaternius), CF_Idle/CF_Walk keep the CF clips; 'cf' = pre-2.2.1 */ locomotion: 'full' | 'cf'; /** 2.5.1: 'hover' (default) = winged characters start in (and play() defaults to) the procedural Hover; 'idle' = start in Idle */ flyerIdle: 'hover' | 'idle' }
export interface RandomOpts { race?: RaceId | string; races?: Record<string, number>; bodyType?: BodyType; role?: string; style?: string; tier?: 'hamlet' | 'village' | 'town' | 'city' | 'capital'; richness?: number; outfit?: Record<string, OutfitItem | null> }
export interface BuildOpts { /** ms per cooperative step, default 6; 0 | Infinity = one synchronous step */ budgetMs?: number; texSize?: 128 | 256 | 512; signal?: AbortSignal; lod?: boolean; trace?: boolean }
export type StepTrace = [ms: number, from: string | number, to: string | number][];
/** headless / injected platform: no DOM globals needed when given (unknown keys throw) */
export interface Platform { createCanvas?: () => HTMLCanvasElement | OffscreenCanvas | any; createImageBitmap?: (blob: Blob, opts?: object) => Promise<CanvasImageSource | any>; decodeImage?: (b64png: string) => Promise<CanvasImageSource | any>; fetch?: (url: string, init?: RequestInit) => Promise<Response>; document?: { createElement(t: 'canvas'): any } }
export interface LightingOpts { mode?: 'current' | 'tb' | 'flat' | 'pixel'; sunDir?: [number, number, number]; dir?: string; yaw?: number; pattern?: number; space?: 'texel' | 'screen'; edge?: number; strength?: number; hue?: number }
/** edit patch: recipe fields + aliases skin|skinTone -> tone, hairStyle -> hair; any other key is an error */
export type EditPatch = Partial<Omit<Recipe, 'name'>> & { skin?: number; skinTone?: number; hairStyle?: string };
export type AnimPackLoader = (name: string, o: { signal?: AbortSignal }) => Promise<Response | ArrayBuffer | Uint8Array>;
/** 2.2.0 kits (cf-kit/1) */
export interface KitRef { namespace: string; version: string | null }
export type BodyRegion = 'pelvis' | 'torso' | 'neck' | 'thigh_L' | 'thigh_R' | 'shin_L' | 'shin_R' | 'foot_L' | 'foot_R' | 'upperarm_L' | 'upperarm_R' | 'forearm_L' | 'forearm_R' | 'hand_L' | 'hand_R' | 'covered';
export interface KitDye { region: string; kind: 'tint'; default?: string; mask?: string }
export interface KitFit { mode?: 'auto' | 'hug' | 'keep'; hugMm?: number; minGapMm?: number; weights?: 'surface' | 'garment' }
export interface KitGarment { id?: string; kind?: 'mesh'; slot: string; band?: 'under' | 'base' | 'mid' | 'armor' | 'outer'; layer?: number; label?: string; file: string | Record<string, string>; nodes?: string[]; segments?: Record<string, string>;
  texture?: string; mask?: string; material?: 'TeamTint' | string; dye?: KitDye[]; variants?: Record<string, { label?: string; texture?: string; mask?: string }>; defaultVariant?: string;
  /** 'body:<region>' | 'slot:<slotId>' | '<garmentId>' | '<garmentId>:<segment>' | 'horns' | 'wings' */ hides?: string[]; hiddenBy?: string[]; displaces?: string[];
  races?: '*' | string[]; fit?: KitFit; shellOffsetM?: number[]; override?: boolean }
export interface KitSlot { id?: string; band: 'under' | 'base' | 'mid' | 'armor' | 'outer'; region?: string; side?: 'l' | 'r' | null; pairWith?: string; layer?: number }
export interface KitRace { id?: string; base: RaceId; label?: string; tones?: number[]; defaults?: Record<string, unknown>; playable?: boolean; heightScale?: number }
export interface KitClip { id?: string; name?: string; file?: string; duration?: number; tracks?: { name: string; type: string; times: number[]; values: number[] }[]; loop?: boolean; license?: string; override?: boolean }
export interface KitManifest { format: 'cf-kit/1'; namespace: string; version: string; label?: string; license?: string; baseUrl?: string; authoredOn?: { race: 'human'; bodyType: 'neutral' };
  rig?: { id: 'cf-humanoid-29'; joints?: string[]; [k: string]: unknown }; slots?: Record<string, KitSlot>; garments?: Record<string, KitGarment>; races?: Record<string, KitRace>; clips?: Record<string, KitClip>; [k: string]: unknown }
export interface KitLoadResult { namespace: string; version: string; slots: string[]; garments: string[]; races: string[]; clips: string[]; overrides: string[]; warnings: Issue[] }
export interface KitFitReport { id: string; layer: number; verts: number; anchors: number; guardMaxMm: number; minGapMm: number; maxGapMm: number; hiddenSegments: string[]; bodyTrisHidden?: number; fitMs?: number; guardMs?: number; statsMs?: number; coverMs?: number }
export interface BodyInfo { /** 2.2.0: kit garment fit reports (when the recipe uses kit garments) */ kit?: KitFitReport[]; ms: number; slices: [string, number][]; maxSliceMs: number; budgetMs: number; steps: number; maxStepMs: number; maxStepAt: string | number | null; workMs: number; trace: StepTrace | null; tris: number; texBytes: number; race: RaceId; bodyType: BodyType; heightM: number; hash: string; lodLevel: 0; clips: string[]; sockets: string[] }
/** 2.7.2 layer occlusion (CF.setLayerOcclusion). auto = cull + tuck inner mesh pieces under higher-priority layers; off = 2.7.1 behaviour; debug = nothing changed, wire overlays (magenta = would cull, cyan = would tuck) */
export type OcclusionMode = 'auto' | 'off' | 'debug';
export interface OcclusionOptions { mode: OcclusionMode; gapMm: number; floorMm: number; reachMm: number; beyondMm: number; deep: number; falloffMm: number; minCos: number; minShare: number; polygonOffset: number }
export interface ItemPriority { slot: string; id: string; priority: number | null; default: number | null; override: boolean }
/** body.info.kit[i].occlusion (2.7.2) */
export interface OcclusionReport { id: string; priority: number; mode: OcclusionMode; occluderTris?: number; coveredVerts?: number; culledTris: number; tuckedVerts: number; maxTuckMm?: number }
/** 2.7.1 slot highlight style (CF.setHighlightStyle / getHighlightStyle / highlightDefaults) */
export interface HighlightStyle { color: string; rim: number; rimPower: number; steps: number; fill: number; dither: number; edge: number; outline: number; outlineColor: string; outlineAlpha: number; pulse: number; speed: number }
export interface HighlightResult { slots: string[]; meshes: number; body: boolean; overlays: number; ms: number }
export interface Body {
  /** 2.7.3: this character's voice (follows the recipe) */ readonly voice: Voice; speak(text: string, o?: VoiceSpeakOptions): VoiceHandle; bark(kind: VoiceBark, o?: VoiceSpeakOptions): VoiceHandle;
  object3D: THREE_NS.Group; mixer: THREE_NS.AnimationMixer; readonly clips: Record<string, THREE_NS.AnimationClip>; info: BodyInfo;
  play(name?: 'Idle' | 'Walk' | 'Hover' | 'FlyMove' | 'Run' | 'Attack1H' | 'Magic' | 'PickUp' | 'Cheer' | string, opts?: { fade?: number; timeScale?: number }): THREE_NS.AnimationAction;
  setTimeScale(n: number): void;
  socket(name: 'hand_l' | 'hand_r' | 'back' | 'belt' | 'head' | string): THREE_NS.Object3D | null;
  /** stable for the Body's lifetime (layers / rebuild swap the Character under object3D and re-bind this mixer) */
  /** 2.7.0: the body's current recipe (after setRecipe / setItemColor) */ readonly recipe: Recipe;
  /** 2.7.0: CF.setItemColor + setRecipe; colour-only changes take the cheap 'painted' path (no re-fit) */ setItemColor(slot: string, spec: ColorSpec | null, o?: { channel?: string; split?: boolean; signal?: AbortSignal }): Promise<{ path: 'painted' | 'layers' | 'rebuild'; ms: number; recipe: Recipe; slots: string[]; warnings: Issue[] }>;
  applyColorPreset(id: DyePresetId, o?: { slots?: string[] }): Promise<{ path: 'painted' | 'layers' | 'rebuild'; ms: number; recipe: Recipe }>;
  /** 2.7.0: bones of a slot or slot group on this body (for highlighting the region in a creator UI) */ anchor(slotOrGroup: string): { id: string; bone: THREE_NS.Bone | null; bones: THREE_NS.Bone[]; side: string | null } | null;
  /** 2.7.1: stylized hover highlight (rim / fresnel glow + outline, never a recolour) of what a slot, slot group or list of slots dresses. Paired L/R slots light both sides unless split (default: auto when the sides differ). Follows setRecipe. Throws CF_HIGHLIGHT for unknown ids. */
  highlightSlot(slotOrGroup: string | string[], on?: boolean, opts?: { split?: boolean | ((slot: string) => boolean); only?: boolean }): HighlightResult;
  /** 2.7.1: remove every highlight overlay of this body; true if something was highlighted */ clearHighlight(): boolean;
  /** 2.7.1: highlighted slot ids */ readonly highlighted: string[];
  /** 2.7.1: compile the highlight programs ahead of the first hover */ warmHighlight(renderer: THREE_NS.WebGLRenderer, camera: THREE_NS.Camera): { ms: number };
  setRecipe(next: Recipe, opts?: { signal?: AbortSignal; budgetMs?: number; trace?: boolean }): Promise<{ path: 'painted' | 'layers' | 'rebuild'; ms: number; maxStepMs: number; steps: number; trace: StepTrace | null }>;
  dispose(): void;
}
export interface CFRuntime {
  /** 2.7.3 voice engine (DOM-free until speak: lazy AudioContext) */ readonly voice: VoiceEngine; voiceParams(r: Recipe): VoiceParams; voiceFor(r: Recipe): Voice; setVoice(r: Recipe, v: Partial<VoiceParams> | null): Recipe;
  readonly version: '2.1.1'; readonly api: 2; readonly generatorVersion: number; readonly recipeVersion: 2; readonly bundle: object; freeCpuGeometry: false;
  readonly supports: { api: number[]; generatorVersions: number[]; recipeVersions: number[]; three: string };
  init(o: { THREE?: typeof THREE_NS; baseUrl?: string; bundle?: object; fetch?: typeof fetch; createCanvas?: () => HTMLCanvasElement | OffscreenCanvas; canvasFactory?: () => HTMLCanvasElement | OffscreenCanvas; decodeImage?: (b64png: string) => Promise<CanvasImageSource>; document?: { createElement(t: 'canvas'): HTMLCanvasElement }; policy?: Partial<Policy>; assets?: object; /** = registerAnimSet('ki', url); does NOT change policy.animationSet */ privateAnimBaseUrl?: string; /** = setPolicy({animationSet}) */ animationSet?: Policy['animationSet']; platform?: Platform; /** 2.3.0 per-app wardrobe access (default: everything) */ access?: Access | null; /** 2.3.0: URL of a cf-access/1 JSON */ accessUrl?: string }): Promise<{ access: AccessState; version: string; api: number; generatorVersion: number; policy: Policy; three: boolean; animSets: Record<string, { registered: boolean; loaded: boolean; clips: string[] | null }>; notes: string[] }>;
  setPolicy(p: Partial<Policy>): Policy; getPolicy(): Policy;
  /** 2.7.1 slot highlight style, shared by every body (live). dither: 0..1 or boolean. Throws CF_HIGHLIGHT. */
  setHighlightStyle(o: Partial<Omit<HighlightStyle, 'dither'>> & { dither?: number | boolean; reset?: boolean }): HighlightStyle; getHighlightStyle(): HighlightStyle; highlightDefaults(): HighlightStyle;
  /** 2.7.2 layer priority + occlusion (global; applies to bodies built afterwards). Throws CF_OCCLUSION. */
  setLayerOcclusion(o: OcclusionMode | (Partial<OcclusionOptions> & { reset?: boolean })): OcclusionOptions; getLayerOcclusion(): OcclusionOptions; occlusionDefaults(): OcclusionOptions;
  /** 2.7.2 per-item priority (pure; returns a new recipe; null = garment default). Throws CF_SLOT / CF_PRIORITY. */
  setItemPriority(recipe: Recipe, slot: string, priority: number | null): Recipe; getItemPriority(recipe: Recipe, slot: string): ItemPriority | null;
  /** 2.3.0 wardrobe sets (garment tags) + per-app access */
  sets(o?: { race?: string; all?: boolean }): WardrobeSet[]; garmentTags(id: string): GarmentTags | null; garmentAllowed(id: string): boolean; kitAllowed(namespace: string): boolean;
  setAccess(a: Access | null | '*'): AccessState; getAccess(): AccessState; loadAccess(src: string | Access, o?: { signal?: AbortSignal }): Promise<AccessState>;
  /** private licensed clip pack (KI): folder / manifest URL or loader; enable with policy.animationSet 'cf+ki' | 'cf+cc0+ki' */
  /** 2.2.0 kits: throws Error{code:'CF_KIT_INVALID'|'CF_KIT_CONFLICT'|'CF_KIT_FETCH'} */
  /** 2.7.0 colours, slots and outfit presets (pure, DOM-free) */
  listMaterials(o?: { group?: string; includeFixed?: boolean }): MaterialRamp[]; listMaterialGroups(o?: { includeFixed?: boolean }): MaterialGroup[]; listPresets(): DyePreset[]; rampColors(id: string): string[] | null;
  setItemColor(recipe: Recipe, slot: string, spec: ColorSpec | null, o?: { channel?: string; split?: boolean }): ColorResult; getItemColor(recipe: Recipe, slot: string): ItemColor | null;
  applyColorPreset(recipe: Recipe, id: DyePresetId, o?: { slots?: string[] }): Recipe;
  listSlots(o?: { race?: string; group?: SlotGroupId; withGarments?: boolean }): SlotInfo[]; listSlotGroups(): SlotGroup[]; slotInfo(id: string): SlotInfo | null;
  listOutfitPresets(o?: { set?: string }): OutfitPreset[]; applyOutfitPreset(recipe: Recipe, id: string, o?: { keep?: string[] }): { recipe: Recipe; warnings: Issue[]; errors: Issue[]; dropped: string[] };
  serialize(recipe: Recipe): string; deserialize(src: string | object): { recipe: Recipe; migrated: boolean; lossy: boolean; notes: string[]; errors: Issue[]; warnings: Issue[] };
  bundledKits(): { namespace: string; version: string; label: string; manifest: string; garments: number; slots: string[]; license: string }[]; loadBundledKit(ns: 'traveler' | 'plate' | string, o?: { signal?: AbortSignal }): Promise<KitLoadResult>;
  loadKit(src: string | KitManifest, o?: { baseUrl?: string; namespace?: string; signal?: AbortSignal; preload?: boolean }): Promise<KitLoadResult>;
  unloadKit(namespace: string): boolean; validateKit(m: object): { ok: boolean; errors: Issue[]; warnings: Issue[] };
  registry(): { format: 'cf-kit/1'; rig: 'cf-humanoid-29'; kits: Record<string, { version: string; label: string; license: string | null; baseUrl: string; [k: string]: unknown }>; slots: Record<string, object>; garments: Record<string, object>; races: Record<string, object>; clips: Record<string, object> };
  registerSlot(def: KitSlot & { id: string }, o?: { namespace?: string }): KitLoadResult; registerGarment(def: KitGarment & { id: string }, o?: { namespace?: string; baseUrl?: string }): KitLoadResult;
  registerRace(def: KitRace & { id: string }, o?: { namespace?: string }): KitLoadResult; registerClip(def: KitClip, o?: { namespace?: string; baseUrl?: string }): KitLoadResult;
  registerAnimSet(name: 'ki', urlOrLoader: string | AnimPackLoader): { name: string; registered: true };
  animSets(): Record<string, { registered: boolean; loaded: boolean; clips: string[] | null }>;
  /** 2.7.8: the four creator backdrop pose clips (also in every body.clips): names, duration, named event times, scene / contact / anchor meta */ creatorPoses(): { names: string[]; loaded: boolean; error: string | null; clips: Record<string, { duration: number; loop: true; fps: number; events: { t: number; name: string }[]; meta: Record<string, unknown> }> | null };
  catalog(): any; races(): RaceId[]; hideTable(): Record<string, { hides: string[]; hiddenBy: string[] }>;
  options(race: RaceId | string, bodyType?: BodyType): any; describe(recipe: Recipe): any;
  checkEdit(recipe: Recipe, patch: EditPatch): { ok: boolean; recipe: Recipe; errors: Issue[]; warnings: Issue[]; notes?: string[] }; /** throws Error{code:'CF_EDIT_REJECTED', errors} */ edit(recipe: Recipe, patch: EditPatch): Recipe;
  equip(recipe: Recipe, slot: string, garmentId: string, o?: { variant?: string; states?: object; side?: 'both' | 'l' | 'r' }): WardrobeResult;
  unequip(recipe: Recipe, slot: string, o?: { side?: 'both' | 'l' | 'r' }): WardrobeResult;
  dye(recipe: Recipe, garmentId: string, region: string | Record<string, string>, value?: string): WardrobeResult;
  /** 2.7.9 crowds: deterministic seed -> recipe (frozen spec cf-crowd/1, builtin garments only, no Math.random). Throws Error{code:'CF_CROWD'} on bad options */ recipeFromSeed(seed: number | string | bigint, opts?: CrowdOpts | null): Recipe;
  /** 2.7.9 crowd helpers */ readonly crowd: Crowd;
  randomRecipe(seed: number | string, opts?: RandomOpts): Recipe; generate(seed: number | string, profileEntry?: object, o?: object): Recipe;
  defaultRecipe(race: RaceId | string, bodyType?: BodyType): Recipe; blankRecipe(race?: RaceId | string, seed?: number): Recipe; normalize(r: object): Recipe;
  validateRecipe(r: object): { ok: boolean; errors: Issue[]; warnings: Issue[] }; validateProfile(p: object): { ok: boolean; errors: Issue[]; warnings: Issue[] };
  recipeHash(r: Recipe): string; migrate(r: object, o?: { to?: 2 }): { recipe: Recipe; lossy: boolean; notes: string[]; carried?: object };
  assetsFor(recipes: Recipe | Recipe[]): Promise<string[]>; assetBytes(recipes: Recipe | Recipe[]): Promise<number>; preload(what: (Recipe | RaceId | string)[], o?: { signal?: AbortSignal }): Promise<void>;
  build(recipe: Recipe, opts?: BuildOpts): Promise<Body>;
  /** 'pixel' = alias of 'tb' (reported in aliases); sunColor / unknown keys throw Error{code:'CF_LIGHTING'} */ setLighting(o: LightingOpts): { mode: string; aliases?: string[]; pending?: true; [k: string]: any };
  updateLods(...a: any[]): number; stats(): { bodies: number; engineLoaded: boolean; timings: [string, number][] }; dispose(): void;
}
/** 2.7.3 voice (CF-19): procedural gibberish voices. recipe.voice = overrides on top of the voice derived from race / body. */
export type VoiceMood = 'neutral' | 'happy' | 'sad' | 'mad' | 'scared'; export type VoiceVolume = 'neutral' | 'shout' | 'whisper'; export type VoiceDelivery = 'conversational' | 'monologue' | 'play' | 'crier';
export type VoiceBark = 'laugh' | 'chuckle' | 'giggle' | 'grunt' | 'sigh' | 'hm' | 'hmm' | 'gasp' | 'yawn' | 'hic' | 'cheer';
export interface VoiceParams { race: string; seed: number; /** 2.7.7: 'banjo' (default: seed-locked recorded vocal clips on the Classic syllable timing) | 'organic' (1.1.0 grains) | 'synth' (the 2.7.3 sound, bit-identical) */ source: 'banjo' | 'organic' | 'synth'; accent: 'none' | 'rolled' | 'lilt' | 'drawl' | 'clipped' | 'guttural' | 'hiss' | 'sing'; mood: VoiceMood; volume: VoiceVolume; delivery: VoiceDelivery;
  gender: number; age: number; size: number; mass: number; pitch: number; speed: number; expressive: number; rhythm: number; pauses: number; gravel: number; nasal: number; breathy: number;
  rich: number; street: number; confidence: number; lisp: number; stutter: number; clicks: number; drunk: number; tired: number; cold: number; rasp: number; breath: number }
export type VoiceRecipe = { v: 1; seed?: number } & Partial<Omit<VoiceParams, 'rasp' | 'breath'>>;
export interface VoiceSyllable { t: number; dur: number; text: string; open: number; v?: string; stress?: boolean; i?: number; word?: string; bark?: string; filler?: boolean }
export interface VoiceSpeakOptions extends Partial<VoiceParams> { onSyllable?: (e: VoiceSyllable) => void; onEnd?: (r: { stopped: boolean }) => void; liveAt?: { t: number; rasp?: number; breath?: number }[]; sampleRate?: number }
export interface VoiceHandle { id: number; duration: number; syllables: VoiceSyllable[]; params: VoiceParams; playing: boolean; done: Promise<{ stopped: boolean; error?: string }>;
  onSyllable(cb: (e: VoiceSyllable) => void): VoiceHandle; setLive(l: { rasp?: number; breath?: number; volume?: number; pitch?: number }): VoiceHandle; getLive(): { rasp: number; breath: number }; stop(): Promise<{ stopped: boolean }> }
export interface Voice { readonly params: VoiceParams; set(p: Partial<VoiceParams>): Voice; speak(text: string, o?: VoiceSpeakOptions): VoiceHandle; bark(kind: VoiceBark, o?: VoiceSpeakOptions): VoiceHandle;
  render(text: string, o?: VoiceSpeakOptions & { bark?: VoiceBark }): { samples: Float32Array; sampleRate: number; duration: number }; renderWav(text: string, o?: VoiceSpeakOptions & { bark?: VoiceBark }): Uint8Array;
  renderOffline(text: string, o?: VoiceSpeakOptions & { bark?: VoiceBark }): Promise<AudioBuffer>; toRecipe(): VoiceRecipe; signature(): Record<string, unknown> }
export interface VoiceEngine { VERSION: string; /** 2.7.7: banks (cf_voice_bank.bin from baseUrl + cf_voice_clips.bin appended; fetched on the first speak) */ loadBank(bytes: Uint8Array | ArrayBuffer): unknown; appendBank(bytes: Uint8Array | ArrayBuffer): unknown; fetchBank(url: string): Promise<unknown>; getBank(): unknown | null; bankStatus?(): { ready: boolean; appended: boolean; hasClips: boolean; grains: number; clips: number; error: string | null }; PARAMS: { id: string; label: string; group: string; min: number; max: number; step: number; def: number; tip: string }[]; BARKS: VoiceBark[]; DEFAULTS: VoiceParams;
  voice(p: Partial<VoiceParams>): Voice; speak(p: Partial<VoiceParams>, text: string, o?: VoiceSpeakOptions): VoiceHandle; bark(p: Partial<VoiceParams>, kind: VoiceBark, o?: VoiceSpeakOptions): VoiceHandle;
  renderWav(p: Partial<VoiceParams>, text: string, o?: VoiceSpeakOptions & { bark?: VoiceBark }): Uint8Array; renderOffline(p: Partial<VoiceParams>, text: string, o?: VoiceSpeakOptions & { bark?: VoiceBark }): Promise<AudioBuffer>;
  deriveVoice(c: { race?: string; bodyType?: string; bodyAmt?: number; height?: number; build?: number; seed?: number }): VoiceParams; normalize(p: Partial<VoiceParams>): VoiceParams;
  init(): Promise<BaseAudioContext>; setVolume(v: number): void; stopAll(): void; readonly context: BaseAudioContext | null; readonly analyser: AnalyserNode | null }
declare const CF: CFRuntime; export default CF; export { CF };

/** 2.3.0 wardrobe sets + access */
export interface GarmentTags { sets: string[]; slot: string; style: string[] }
export interface WardrobeSet { id: string; label: string; note: string; kit: string | null; count: number; garments: string[]; allowed: boolean }
/** cf-access/1. Patterns: '*', exact set id, or '<ns>/*'. sets null = any; kits null = any loaded kit, [] = none; untagged default true */
export interface Access { format?: 'cf-access/1'; app?: string; note?: string; sets?: string[] | null; kits?: string[] | null; untagged?: boolean }
export interface AccessState { format: 'cf-access/1'; all: boolean; app: string | null; sets: string[] | null; kits: string[] | null; untagged: boolean }

/** 2.7.9 crowds (CF.recipeFromSeed): the same (seed, options, spec) gives the same recipe in every run, engine and runtime version. */
export type CrowdRace = 'human' | 'wood_elf' | 'dark_elf' | 'great_elf' | 'mousefolk' | 'tiefling' | 'halfling' | 'gnome' | 'dwarf' | 'goliath' | 'firbolg' | 'orc' | 'goblin' | 'kobold' | 'imp' | 'pixie' | 'dragonborn';
export type CrowdRole = 'villager' | 'farmer' | 'laborer' | 'merchant' | 'innkeeper' | 'smith' | 'guard' | 'noble' | 'scholar' | 'mage' | 'ranger' | 'traveler' | 'beggar' | 'child';
export type CrowdAge = 'child' | 'young' | 'adult' | 'elder';
export type CrowdGender = 'm' | 'f' | 'n';
export interface CrowdOpts {
  /** race id (kit ids wood / dark / great / mouse / dragon accepted); registered kit races are not part of spec v1 */ race?: CrowdRace | 'wood' | 'dark' | 'great' | 'mouse' | 'dragon';
  /** mesh body type; wins over gender for the mesh */ bodyType?: 'neutral' | 'masc' | 'fem';
  /** role or alias (peasant commoner townsfolk farmhand miner porter worker trader shopkeeper tavernkeeper blacksmith soldier watch watchman lord lady aristocrat sage wizard hunter wanderer adventurer pilgrim vagrant kid); 'child' forces age child */ role?: CrowdRole | string;
  /** m | f | n (aliases male female man woman masc fem neutral nb nonbinary other); sets bodyType when bodyType is not given */ gender?: CrowdGender | 'male' | 'female' | 'man' | 'woman' | 'masc' | 'fem' | 'neutral' | 'nb' | 'nonbinary' | 'other';
  /** 'child' (short, slim, child wardrobe, no beard) | 'young' | 'adult' | 'elder' (grey hair, bald chance, more beards); child always gets role 'child' */ age?: CrowdAge;
  /** crowd spec version (only 1 exists) */ v?: 1 }
export interface CrowdMeta { crowdVersion: 1; prng: 'cf-crowd-prng/1'; runtime: string; /** uniform size to apply to body.object3D.scale: 1, or 0.70..0.80 for a child (the recipe's h slider only moves ~5%) */ scale: number; seed: number | string | bigint; race: CrowdRace; bodyType: 'neutral' | 'masc' | 'fem'; gender: CrowdGender; age: CrowdAge; role: CrowdRole;
  /** wardrobe sets (CF.sets ids) the role's garments come from, theme first */ sets: string[]; /** 16 hex: sha256 of the frozen picks (before CF.normalize); stable across runtime versions */ pickHash: string; warnings: unknown[]; errors: unknown[] }
export interface CrowdRng { u32(): number; /** [0, 1) */ f(): number; int(n: number): number; pick<T>(l: T[]): T; chance(p: number): boolean; /** list of [value, weight]; walked in array order */ weighted<T>(list: [T, number][]): T; /** triangular, snapped to step (default .05) */ tri(lo: number, hi: number, step?: number): number }
export interface Crowd { readonly version: 1; readonly prng: 'cf-crowd-prng/1';
  races(): CrowdRace[]; roles(): CrowdRole[]; ages(): CrowdAge[]; /** wardrobe sets a role draws from (theme first), or null */ roleSets(role: string): string[] | null;
  /** same recipe as CF.recipeFromSeed plus what was chosen (race / body type / gender / age / role) and the pick fingerprint */ describe(seed: number | string | bigint, opts?: CrowdOpts | null): { recipe: Recipe; meta: CrowdMeta };
  /** the documented PRNG: named stream of a seed (cf-crowd-prng/1) */ rng(seed: number | string | bigint, stream?: string): CrowdRng }
