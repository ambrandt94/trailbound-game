import {
  playableIds,
  type AvatarGender,
  type PlayerAvatar,
  type PlayerProfileEntry,
} from '../../core/people/avatar';
import {
  adoptPlayerBody,
  applyOutfit,
  buildAvatar,
  characterEngine,
  checkRecipeEdit,
  cloneRecipe,
  colorCatalog,
  describeRecipe,
  editRecipe,
  ensureDevKits,
  forgeBuildError,
  forgeCatalog,
  forgeEditCatalog,
  forgeReady,
  generateRecipe,
  initForge,
  optionsFor,
  outfitPresets,
  paintRecipe,
  placeholderAvatar,
  readItemColor,
  recipeForAvatar,
  recipeHashOf,
  wardrobeListing,
  type CharacterRecipe,
  type EditOptions,
  type EditPatch,
  type EditSnapshot,
  type ItemPaint,
} from '../../render/characters/index';
import { AvatarPreview } from '../../render/characters/preview';
import {
  BACKDROPS,
  DEFAULT_BACKDROP,
  backdropById,
  isBackdropId,
  type BackdropId,
} from '../../render/creator/backdrops';
import { mountCreatorStagePanel } from '../../render/creator/stage-panel';
import { bindStage, stageView, unbindStage } from '../../ui/creator-stage-state';
import { eyeColorPatch, paintCreatorSwatch } from '../creator-swatches';
import {
  bindCreator,
  creatorBusy,
  creatorCommands,
  creatorSerial,
  creatorSource,
  creatorView,
  type CreatorCommands,
  type CreatorView,
  type ItemColorView,
  type PartView,
  type SliderView,
} from '../../ui/creator-state';
import { rolePresetsForFlavor } from '../../ui/role-presets';
import type { GameHost } from '../host';
import type { Scene } from '../scene-stack';
import { groupWardrobeSlots, type WardrobeGroupView } from '../wardrobe-regions';
import {
  chooseStatePatch,
  diffOutfit,
  matchOccupation,
  readWardrobeCatalog,
  removedPieces,
  type OccupationRow,
  type WardrobeOutfit,
} from '../wardrobe-edit';

const DEBOUNCE_SECONDS = 0.16;
/** Thumbnails refresh this long after the last rebuild or pose change. */
const THUMB_SECONDS = 0.8;

/**
 * Creator stage choices kept for the session (not saved on the character).
 * A new traveller always starts on the default backdrop; Pose is off by default.
 */
const stageSession: { backdrop: BackdropId; studio: boolean; pose: boolean } = {
  backdrop: DEFAULT_BACKDROP,
  studio: false,
  pose: false,
};
const HISTORY_LIMIT = 12;
const LENGTH_ORDER = ['hairLength', 'bangLength', 'beardLength', 'hairGrey', 'beardGrey'] as const;

export interface CreatorOptions {
  intent: 'new' | 'edit';
  initial: PlayerAvatar;
  onConfirm(avatar: PlayerAvatar): Promise<void> | void;
  onCancel(): Promise<void> | void;
  /** Edit avatar opens the paperdoll. A new traveller starts on the body page. */
  paperdoll?: boolean;
}

interface LookSnap {
  recipe: CharacterRecipe;
  seed: number;
  race: string;
  gender: AvatarGender;
}

export class CharacterCreatorScene implements Scene {
  readonly id = 'CharacterCreator';

  private name: string;
  private seed: number;
  private race: string;
  private gender: AvatarGender;
  private recipe: CharacterRecipe | null = null;
  private options: EditOptions | null = null;
  private snap: EditSnapshot | null = null;
  private past: LookSnap[] = [];
  private future: LookSnap[] = [];
  private slot = 'torso_inner';
  private paperdoll: boolean;
  private group = 'torso';
  private highlight = 'torso';
  private split = false;
  private rampGroup = 'cloth';
  private grouped: WardrobeGroupView[] = [];
  private listingRace = '';
  private rolePresets: CreatorView['rolePresets'] = [];
  private colorGesture: CharacterRecipe | null = null;
  private occupation: Record<string, OccupationRow[]> = {};
  private notice = '';
  private noticeKept = '';
  private facePreset = 'race';
  private warnings: string[] = [];
  private errors: string[] = [];
  private note = '';
  private hash = '';
  private flyerRaces: string[] = ['pixie'];
  private races: string[] = ['human'];
  private preview: AvatarPreview | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private working: Awaited<ReturnType<typeof buildAvatar>> | null = null;
  private handedOff = false;
  private clip: 'Idle' | 'Walk' = 'Idle';
  private turntable = false;
  private dirty = false;
  private wait = 0;
  private generation = 0;
  private building = false;
  private chain: Promise<void> = Promise.resolve();
  private gesture: CharacterRecipe | null = null;
  private nameBase: string | null = null;
  private closed = false;
  private profile: unknown = null;
  private backdrop: BackdropId = DEFAULT_BACKDROP;
  private studio = false;
  private pose = false;
  private thumbWait = -1;
  private thumbs: Record<string, string> = {};
  private stagePanel: ReturnType<typeof mountCreatorStagePanel> = null;

  constructor(
    private readonly host: GameHost,
    private readonly optionsIn: CreatorOptions,
  ) {
    this.name = optionsIn.initial.name;
    this.seed = optionsIn.initial.seed >>> 0;
    this.race = optionsIn.initial.race || 'human';
    this.gender = optionsIn.initial.gender === 'f' ? 'f' : 'm';
    this.paperdoll = optionsIn.paperdoll === true;
  }

  async enter(): Promise<void> {
    this.host.setMode('creator');
    this.host.setCreatorVisible(true);
    this.mountCanvas();
    bindCreator(this.commands());
    this.enterStage();
    creatorBusy.value = true;
    this.publish();
    try {
      this.profile = await this.host.content.load('characters/trailbound');
    } catch {
      this.profile = null;
    }
    const ready = await initForge({ profile: this.profile });
    this.readCatalog();
    const catalog = forgeCatalog();
    if (catalog) {
      this.flyerRaces = catalog.flyerRaces;
      this.races = playableIds([...catalog.races, ...racesInProfile(this.profile)], 0.5);
    }
    if (!ready.ok) {
      this.note =
        ready.reason === 'cf=0'
          ? 'Forge is off (?cf=0). Showing a stand-in.'
          : `Forge did not start (${ready.reason}). Showing a stand-in.`;
    } else {
      this.restoreOrGenerate();
    }
    if (IS_DEV) {
      try {
        await ensureDevKits();
        this.listingRace = '';
        this.rolePresets = rolePresetsForFlavor(true, outfitPresets());
      } catch (error) {
        this.note = error instanceof Error ? error.message : 'Role outfits did not load.';
      }
    }
    this.dirty = true;
    this.wait = DEBOUNCE_SECONDS;
    creatorBusy.value = false;
    this.publish();
  }

  update(dt: number): void {
    this.orbitFromKeys(dt);
    this.working?.update(dt);
    this.preview?.update(dt);
    this.tickThumbs(dt);
    if (!this.dirty || this.building) return;
    this.wait += dt;
    if (this.wait < DEBOUNCE_SECONDS) return;
    this.wait = 0;
    this.dirty = false;
    void this.enqueue(this.generation);
  }

  render(_alpha: number): void {
    this.preview?.render();
  }

  exit(): void {
    this.closed = true;
    bindCreator(silentCommands());
    unbindStage();
    this.stagePanel?.dispose();
    this.stagePanel = null;
    window.removeEventListener('keydown', this.onStageKey);
    this.preview?.releaseBody();
    this.preview?.dispose();
    this.preview = null;
    if (!this.handedOff) this.working?.dispose();
    this.working = null;
    this.canvas?.remove();
    this.canvas = null;
    this.host.setCreatorVisible(false);
    creatorBusy.value = false;
  }

  private commands(): CreatorCommands {
    return {
      setName: (name) => {
        if (this.nameBase === null) this.nameBase = this.name;
        this.name = name;
        this.publish();
      },
      commitName: () => {
        this.nameBase = null;
      },
      setRace: (race) => this.changeOrigin({ race }),
      setGender: (gender) => this.changeOrigin({ gender }),
      randomize: () => {
        this.remember();
        this.seed = Math.floor(Math.random() * 0x1_0000_0000) >>> 0;
        this.facePreset = 'race';
        this.generateLook();
      },
      undo: () => this.step(-1),
      redo: () => this.step(1),
      setSkin: (id) => this.apply({ skin: id }, true),
      setHairColor: (id) => this.apply({ hairColor: id }, true),
      setEye: (id) => this.apply(eyeColorPatch(id), true),
      setSclera: (id) => this.apply({ sclera: id }, true),
      setHairStyle: (id) => this.apply({ hairStyle: id }, true),
      setFacialHair: (id) => this.apply({ facialHair: id || null }, true),
      setStubble: (value) => this.applyOntoGesture({ stubble: value }),
      beginGesture: () => {
        if (this.recipe && !this.gesture) this.gesture = cloneRecipe(this.recipe);
      },
      setLength: (id, value) => this.applyOntoGesture({ [id]: value }),
      setSlider: (id, value) => this.applyOntoGesture({ sliders: { [id]: value } }),
      setFaceParam: (id, value) => this.applyOntoGesture({ face: { params: { [id]: value } } }),
      endGesture: () => this.endGesture(),
      setFacePreset: (id) => {
        this.facePreset = id;
        this.apply({ face: { preset: id } }, true);
      },
      setFacePart: (key, value) => this.apply({ face: { [key]: value } }, true),
      setSlot: (slot) => {
        this.slot = slot;
        const home = this.grouped.find((group) => group.slots.some((item) => item.id === slot));
        if (home) this.group = home.id;
        this.highlight = slot;
        this.syncSplit();
        this.previewFocus(true);
        this.publish();
      },
      hoverSlot: (id) => this.hover(id),
      setGroup: (group) => {
        if (!this.grouped.some((item) => item.id === group)) return;
        this.group = group;
        const listed = this.slotsInGroup(group);
        if (listed.length > 0 && !listed.includes(this.slot)) this.slot = listed[0] ?? this.slot;
        this.highlight = group;
        this.syncSplit();
        this.previewFocus(true);
        this.publish();
      },
      setGarment: (id) => {
        this.noticeKept = id;
        this.apply({ outfit: { [this.slot]: id || null } }, true);
      },
      setDye: () => {
        return;
      },
      setItemColor: (spec) => {
        void this.paint(spec, true);
      },
      previewColor: (spec) => {
        void this.paint(spec, false);
      },
      commitColor: () => this.commitColorGesture(),
      setSplit: (on) => {
        this.split = on;
        const current = this.currentPaint();
        if (current) void this.paint(current, true);
        else this.publish();
      },
      setRampGroup: (id) => {
        this.rampGroup = id;
        this.publish();
      },
      applyRolePreset: (id) => {
        if (!IS_DEV) return;
        void this.applyRole(id);
      },
      openPaperdoll: () => {
        this.paperdoll = true;
        this.ensureSelection();
        this.highlight = this.group || this.slot;
        this.previewFocus(true);
        this.publish();
      },
      closePaperdoll: () => {
        this.paperdoll = false;
        this.working?.clearHighlight();
        this.preview?.showHoverAnchors([]);
        this.preview?.showAnchors([]);
        this.preview?.frameBody();
        this.publish();
      },
      setGarmentState: (name, value) => this.changeState(name, value),
      setClip: (clip) => {
        this.clip = clip;
        this.working?.play(this.shownClip());
        this.publish();
      },
      setTurntable: (on) => {
        this.turntable = on;
        this.preview?.setTurntable(on);
        this.publish();
      },
      frame: (mode) => {
        if (mode === 'face') this.preview?.frameFace();
        else this.preview?.frameBody();
      },
      confirm: () => {
        void this.confirm();
      },
      cancel: () => {
        void this.optionsIn.onCancel();
      },
    };
  }

  private restoreOrGenerate(): void {
    const initial = this.optionsIn.initial;
    if ((initial.recipe || initial.legacyRecipe) && forgeReady().ok) {
      try {
        const playable = recipeForAvatar({
          engine: initial.engine,
          recipe: initial.recipe,
          legacyRecipe: initial.legacyRecipe,
          seed: this.seed,
        });
        if (!playable) throw new Error('stored recipe is missing');
        this.recipe = playable;
        this.snap = describeRecipe(this.recipe);
        this.race = this.snap.race || this.race;
        this.gender = this.snap.gender;
        this.options = optionsFor(this.race, this.gender, 'adult');
        this.hash = recipeHashOf(this.recipe);
        if (!this.options.slots[this.slot]) this.slot = Object.keys(this.options.slots)[0] ?? '';
        return;
      } catch {
        this.note = 'The saved look could not be read. Rolling it again from the seed.';
      }
    }
    this.generateLook();
  }

  private changeOrigin(partial: { race?: string; gender?: AvatarGender }): void {
    this.remember();
    if (partial.race) this.race = partial.race;
    if (partial.gender) this.gender = partial.gender;
    this.facePreset = 'race';
    this.generateLook();
  }

  private generateLook(): void {
    if (!forgeReady().ok) return;
    try {
      this.recipe = generateRecipe({
        seed: this.seed,
        profileEntry: entryFor(this.race, this.gender),
        race: this.race,
        gender: this.gender,
        generatorVersion: 1,
      });
      this.snap = describeRecipe(this.recipe);
      if (this.snap.race) this.race = this.snap.race;
      this.gender = this.snap.gender;
      this.options = optionsFor(this.race, this.gender, 'adult');
      this.errors = [];
      this.warnings = [];
      this.notice = '';
      this.hash = recipeHashOf(this.recipe);
      if (!this.options.slots[this.slot])
        this.slot = Object.keys(this.options.slots)[0] ?? this.slot;
      this.schedule();
    } catch (error) {
      this.errors = [error instanceof Error ? error.message : 'Could not roll this look'];
      this.publish();
    }
  }

  private changeState(name: string, value: string): void {
    const worn = this.snap?.outfit[this.slot];
    if (!this.recipe || !this.snap || !this.options || !worn) return;
    const spec = this.options.slots[this.slot]?.find((item) => item.id === worn.id);
    const states = completeStates(worn.states, spec?.states);
    states[name] = value;
    const choice = chooseStatePatch({
      states,
      slotOrder: Object.keys(this.options.slots),
      occupation: this.occupation[worn.id] ?? null,
      accept: (slot, next) =>
        checkRecipeEdit(this.recipe!, { outfit: { [slot]: { id: worn.id, states: next } } }).ok,
    });
    if (!choice) {
      this.errors = ['Forge has no accepted occupation for that state.'];
      this.publish();
      return;
    }
    this.slot = choice.slot;
    this.noticeKept = worn.id;
    this.apply({ outfit: { [choice.slot]: { id: worn.id, states: choice.states } } }, true);
  }

  private apply(patch: EditPatch, record: boolean): void {
    if (!this.recipe) return;
    this.applyTo(this.recipe, patch, record);
  }

  private applyOntoGesture(patch: EditPatch): void {
    const base = this.gesture ?? this.recipe;
    if (!base) return;
    this.applyTo(base, patch, false);
  }

  private applyTo(base: CharacterRecipe, patch: EditPatch, record: boolean): void {
    const check = checkRecipeEdit(base, patch);
    if (!check.ok || !check.recipe) {
      this.errors = check.errors.map((issue) => issue.msg);
      this.warnings = check.warnings.map((issue) => issue.msg);
      this.publish();
      return;
    }
    let next = check.recipe;
    try {
      next = editRecipe(base, patch);
    } catch (error) {
      this.errors = [error instanceof Error ? error.message : 'Edit was rejected'];
      this.publish();
      return;
    }
    if (record && this.recipe) this.remember();
    this.recipe = next;
    const previous = this.snap?.outfit;
    this.snap = describeRecipe(next);
    if (previous && isOutfitPatch(patch)) {
      this.notice = displacementNote(
        diffOutfit(wardrobeOutfit(previous), wardrobeOutfit(this.snap.outfit)),
        this.noticeKept,
      );
    }
    this.noticeKept = '';
    this.errors = [];
    this.warnings = check.warnings.map((issue) => issue.msg);
    this.hash = recipeHashOf(next);
    this.schedule();
  }

  private endGesture(): void {
    if (!this.gesture || !this.recipe) {
      this.gesture = null;
      return;
    }
    const before = this.gesture;
    this.gesture = null;
    if (recipeHashOf(before) !== recipeHashOf(this.recipe)) this.remember(before);
    this.publish();
  }

  private remember(before?: CharacterRecipe): void {
    const recipe = before ?? this.recipe;
    if (!recipe) return;
    this.past = [
      ...this.past,
      { recipe: cloneRecipe(recipe), seed: this.seed, race: this.race, gender: this.gender },
    ];
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
  }

  private step(direction: -1 | 1): void {
    const from = direction < 0 ? this.past : this.future;
    const to = direction < 0 ? this.future : this.past;
    const snap = from.pop();
    if (!snap || !this.recipe) return;
    to.push({
      recipe: cloneRecipe(this.recipe),
      seed: this.seed,
      race: this.race,
      gender: this.gender,
    });
    this.seed = snap.seed;
    this.race = snap.race;
    this.gender = snap.gender;
    this.recipe = snap.recipe;
    try {
      this.options = optionsFor(this.race, this.gender, 'adult');
      this.snap = describeRecipe(this.recipe);
      this.hash = recipeHashOf(this.recipe);
    } catch (error) {
      this.errors = [error instanceof Error ? error.message : 'Could not restore that look'];
    }
    this.schedule();
  }

  private async confirm(): Promise<void> {
    if (this.closed || !this.recipe) return;
    this.generation += 1;
    this.dirty = false;
    await this.enqueue(this.generation);
    if (this.closed || !this.recipe) return;
    const engine = JSON.parse(JSON.stringify(this.recipe.engine)) as Record<string, unknown>;
    const engineId = characterEngine() === 'cf2' ? 'cf2' : 'cf1';
    const avatar: PlayerAvatar = {
      name: this.name.trim() || 'Traveller',
      seed: this.seed >>> 0,
      profileEntry: entryFor(this.race, this.gender),
      generatorVersion: this.recipe.generatorVersion,
      recipeHash: recipeHashOf(this.recipe),
      race: this.race,
      gender: this.gender,
      engine: engineId,
      recipe: engine,
    };
    const initial = this.optionsIn.initial;
    if (initial.legacyRecipe) {
      avatar.legacyRecipe = JSON.parse(
        JSON.stringify(initial.legacyRecipe),
      ) as PlayerAvatar['legacyRecipe'];
    } else if (engineId === 'cf2' && initial.engine !== 'cf2' && initial.recipe) {
      avatar.legacyRecipe = JSON.parse(
        JSON.stringify(initial.recipe),
      ) as PlayerAvatar['legacyRecipe'];
    }
    if (this.working) {
      adoptPlayerBody(this.working);
      this.handedOff = true;
    }
    await this.optionsIn.onConfirm(avatar);
  }

  private enqueue(generation: number): Promise<void> {
    const run = this.chain.then(() => this.rebuild(generation));
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async rebuild(generation: number): Promise<void> {
    if (generation !== this.generation || this.closed) return;
    this.building = true;
    creatorBusy.value = true;
    this.publish();
    try {
      const body =
        !forgeReady().ok || !this.recipe
          ? placeholderAvatar(this.seed)
          : await buildAvatar(this.recipe);
      if (generation !== this.generation || this.closed) {
        body.dispose();
        return;
      }
      if (body.source === 'placeholder' && forgeBuildError()) {
        this.note = 'This look could not be built. Showing a stand-in.';
      } else if (body.source === 'forge' && forgeReady().ok) {
        this.note = '';
        this.hash = body.recipeHash;
      }
      body.play(this.shownClip());
      const previous = this.working;
      this.working = body;
      creatorSource.value = body.source;
      creatorSerial.value += 1;
      this.preview?.showAnchors([]);
      this.preview?.setBody(body.object3D, body);
      this.thumbWait = THUMB_SECONDS;
      if (this.paperdoll) this.previewFocus(false);
      if (previous && previous !== body) previous.dispose();
    } catch (error) {
      this.note = error instanceof Error ? error.message : 'Could not build this look.';
    } finally {
      this.building = false;
      creatorBusy.value = false;
      if (this.dirty) this.wait = DEBOUNCE_SECONDS;
      this.publish();
    }
  }

  private schedule(): void {
    this.generation += 1;
    this.dirty = true;
    this.wait = 0;
    this.publish();
  }

  private readCatalog(): void {
    const parsed = readWardrobeCatalog(forgeEditCatalog());
    this.occupation = parsed.occupation;
  }

  private refreshListing(): void {
    if (this.listingRace === this.race) return;
    const listing = wardrobeListing(this.race);
    if (!listing) return;
    this.grouped = groupWardrobeSlots(listing.groups, listing.slots);
    this.listingRace = this.race;
    this.ensureSelection();
  }

  private slotsInGroup(group: string): string[] {
    return this.grouped.find((item) => item.id === group)?.slots.map((slot) => slot.id) ?? [];
  }

  private allWearableSlots(): string[] {
    return this.grouped.flatMap((group) => group.slots.map((slot) => slot.id));
  }

  private ensureSelection(): void {
    const wearable = this.allWearableSlots();
    if (wearable.length === 0) return;
    if (!wearable.includes(this.slot)) {
      const inGroup = this.slotsInGroup(this.group);
      this.slot = inGroup[0] ?? wearable[0] ?? this.slot;
    }
    const home = this.grouped.find((group) => group.slots.some((slot) => slot.id === this.slot));
    if (!this.grouped.some((group) => group.id === this.group)) {
      this.group = home?.id ?? this.grouped[0]?.id ?? this.group;
    }
  }

  private selectedSlot() {
    for (const group of this.grouped) {
      const slot = group.slots.find((item) => item.id === this.slot);
      if (slot) return slot;
    }
    return null;
  }

  private syncSplit(): void {
    const slot = this.selectedSlot();
    if (!this.recipe || !slot?.pairWith) {
      this.split = false;
      return;
    }
    const mine = readItemColor(this.recipe, this.slot);
    const other = readItemColor(this.recipe, slot.pairWith);
    if (!mine || !other || mine.kind === 'default' || other.kind === 'default') {
      this.split = false;
      return;
    }
    this.split =
      mine.kind !== other.kind ||
      mine.preset !== other.preset ||
      mine.ramp !== other.ramp ||
      mine.rgb !== other.rgb;
  }

  private currentPaint(): ItemPaint | null {
    if (!this.recipe) return null;
    const color = readItemColor(this.recipe, this.slot);
    if (!color || color.kind === 'default') return null;
    if (color.kind === 'preset') return { preset: color.preset };
    if (color.kind === 'ramp') return { ramp: color.ramp };
    if (color.kind === 'rgb') return { rgb: color.rgb };
    return null;
  }

  private async paint(spec: ItemPaint, record: boolean): Promise<void> {
    if (!this.recipe) return;
    if (this.colorGesture && record) this.commitColorGesture();
    const before = cloneRecipe(this.recipe);
    if (!record && !this.colorGesture) this.colorGesture = before;
    const options = this.split ? { split: true } : undefined;
    try {
      const next = await this.applyPaint(spec, options);
      if (record) this.remember(before);
      this.recipe = next;
      this.snap = describeRecipe(next);
      this.hash = recipeHashOf(next);
      this.errors = [];
      this.warnings = [];
    } catch (error) {
      this.errors = [error instanceof Error ? error.message : 'Could not colour that item'];
    }
    this.publish();
    if (this.paperdoll) this.previewFocus(false);
  }

  private async applyPaint(
    spec: ItemPaint,
    options: { split?: boolean } | undefined,
  ): Promise<CharacterRecipe> {
    const live =
      !this.building && !this.dirty && this.working?.source === 'forge' && !!this.working.paintItem;
    if (live && this.working) {
      const painted = await this.working.paintItem(this.slot, spec, options);
      if (painted) return painted;
    }
    const next = paintRecipe(this.recipe!, this.slot, spec, options);
    this.recipe = next;
    this.schedule();
    return next;
  }

  private commitColorGesture(): void {
    if (!this.colorGesture || !this.recipe) {
      this.colorGesture = null;
      return;
    }
    const before = this.colorGesture;
    this.colorGesture = null;
    if (recipeHashOf(before) !== recipeHashOf(this.recipe)) this.remember(before);
  }

  private async applyRole(id: string): Promise<void> {
    if (!this.recipe) return;
    this.remember();
    try {
      const next = applyOutfit(this.recipe, id);
      this.recipe = next;
      this.snap = describeRecipe(next);
      this.options = optionsFor(this.race, this.gender, 'adult');
      this.hash = recipeHashOf(next);
      this.errors = [];
      this.warnings = [];
      this.listingRace = '';
      this.ensureSelection();
      this.schedule();
    } catch (error) {
      this.errors = [error instanceof Error ? error.message : 'That outfit could not be worn'];
      this.publish();
    }
  }

  private hover(id: string | null): void {
    if (!this.paperdoll || !this.working) return;
    if (!id) {
      this.working.clearHighlight();
      this.preview?.showHoverAnchors([]);
      return;
    }
    const split = this.split && !this.grouped.some((group) => group.id === id);
    const glowing = this.working.highlightSlot(id, true, { split });
    if (glowing) this.preview?.showHoverAnchors([]);
    else this.preview?.showHoverAnchors(this.working.anchor(id));
  }

  private previewFocus(frame: boolean): void {
    const bones = this.working?.anchor(this.highlight) ?? [];
    this.preview?.showAnchors(bones);
    if (!frame) return;
    if (bones.length > 0) this.preview?.frameAnchors(bones);
    else if (this.group === 'head') this.preview?.frameFace();
    else if (this.group === 'legs_feet') this.preview?.frameFocus('lower');
    else if (this.group === 'back_carried') this.preview?.frameFocus('full');
    else this.preview?.frameFocus('upper');
  }

  private colorView(): ItemColorView | null {
    const worn = this.snap?.outfit[this.slot];
    if (!worn || !this.recipe) return null;
    const color = readItemColor(this.recipe, this.slot);
    const slot = this.selectedSlot();
    return {
      canSplit: !!slot?.pairWith,
      split: this.split,
      kind: color?.kind ?? 'default',
      preset: color?.preset ?? '',
      ramp: color?.ramp ?? '',
      rgb: color?.rgb ?? '',
      swatch: color?.swatch ?? '',
    };
  }

  private homesFor(
    worn: { id: string; states?: Record<string, string> } | null,
    option: { states: Record<string, { default: string }> } | undefined,
  ): string[] {
    if (!worn) return [];
    const row = matchOccupation(
      this.occupation[worn.id] ?? [],
      completeStates(worn.states, option?.states),
    );
    if (row) return [...row.slots];
    return Object.keys(this.snap?.outfit ?? {}).filter(
      (slot) => this.snap?.outfit[slot]?.id === worn.id,
    );
  }

  private publish(): void {
    this.refreshListing();
    const options = this.options;
    const snap = this.snap;
    const worn = snap?.outfit[this.slot] ?? null;
    const optionGarments = options?.slots[this.slot] ?? [];
    const forgeGarments = this.selectedSlot()?.garments.map((item) => item.id) ?? [];
    const garmentIds =
      forgeGarments.length > 0 ? forgeGarments : optionGarments.map((item) => item.id);
    const wornOption = optionGarments.find((item) => item.id === worn?.id);
    const colors = colorCatalog();
    const style = options?.styles.find((item) => item.id === snap?.hairStyle);
    const view: CreatorView = {
      intent: this.optionsIn.intent,
      name: this.name,
      race: this.race,
      gender: this.gender,
      races: this.races.includes(this.race) ? this.races : [this.race, ...this.races],
      seed: this.seed,
      skins: (options?.skins ?? []).map(swatchLabel),
      skin: snap?.skin ?? '',
      hairColors: (options?.hairColors ?? [])
        .filter((item) => !snap?.skin || !item.deniedSkins?.includes(snap.skin))
        .map(swatchLabel),
      hairColor: snap?.hairColor ?? '',
      showHairColor: options?.controls.hairColor !== false,
      iris: (options?.iris ?? []).map(swatchLabel),
      eyeColor: snap?.eyeColor ?? '',
      scleras: (options?.sclera ?? []).map(swatchLabel),
      sclera: snap?.sclera ?? '',
      styles: (options?.styles ?? []).map((item) => ({
        id: item.id,
        label: item.name || pretty(item.id),
      })),
      hairStyle: snap?.hairStyle ?? '',
      showHairStyle: options?.controls.hairStyle !== false,
      hatNote: hatNote(style?.headwear ?? {}, worn?.id, snap),
      facialHair: (options?.facialHair ?? []).map((item) => ({
        id: item.id,
        label: item.name || pretty(item.id),
      })),
      facial: snap?.facialHair ?? '',
      showFacial: options?.controls.facialHair === true,
      showStubble: options?.controls.stubble === true,
      stubble: snap?.stubble ?? 0,
      lengths: lengthSliders(options, snap),
      heightSliders: bodySliders(options, snap, 'height'),
      buildSliders: bodySliders(options, snap, 'build'),
      shapeSliders: bodySliders(options, snap, 'shape'),
      facePresets: options?.face.presets ?? [],
      facePreset: this.facePreset,
      faceParts: faceParts(options, snap),
      faceParams: (options?.face.params ?? []).map((spec) => ({
        id: spec.id,
        label: pretty(spec.id.replace(/^face_/, '')),
        min: spec.min,
        max: spec.max,
        step: spec.step,
        value: snap?.face.params[spec.id] ?? spec.default,
      })),
      slots: this.allWearableSlots(),
      slot: this.slot,
      garment: worn?.id ?? '',
      garments: garmentIds,
      worn: Object.fromEntries(
        Object.entries(snap?.outfit ?? {}).map(([slot, piece]) => [slot, piece?.id ?? '']),
      ),
      groups: this.grouped.map((group) => ({
        id: group.id,
        label: group.label,
        slots: group.slots.map((slot) => ({
          id: slot.id,
          label: slot.label,
          paired: slot.paired,
          pairWith: slot.pairWith,
        })),
      })),
      group: this.group,
      dyes: [],
      presets: (colors?.presets ?? []).map((preset) => ({
        id: preset.id,
        label: preset.label,
        swatch: preset.swatch,
      })),
      rampGroups: (colors?.groups ?? []).map((group) => ({ id: group.id, label: group.label })),
      ramps: (colors?.ramps ?? []).map((ramp) => ({
        id: ramp.id,
        label: ramp.label,
        swatch: ramp.swatch,
        group: ramp.group,
      })),
      rampGroup: this.rampGroup,
      itemColor: this.colorView(),
      rolePresets: IS_DEV ? this.rolePresets : [],
      paperdoll: this.paperdoll,
      states: Object.entries(wornOption?.states ?? {}).map(([name, spec]) => ({
        name,
        value: worn?.states?.[name] ?? spec.default,
        options: spec.options,
      })),
      homes: this.homesFor(worn, wornOption),
      notice: this.notice,
      warnings: this.warnings,
      errors: this.errors,
      note: this.note,
      hash: this.hash,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      clip: this.clip,
      turntable: this.turntable,
      pixieNote: this.flyerRaces.includes(this.race)
        ? `${pretty(this.race)} hovers in place. Walk stays on the ground.`
        : '',
    };
    creatorView.value = view;
    // Menu v2: the stage fills the screen; the paperdoll keeps its split view.
    this.canvas?.classList.toggle('v2', !this.paperdoll);
    const root = this.canvas?.parentElement;
    if (!root) return;
    root.dataset.building = creatorBusy.value ? 'true' : 'false';
    root.dataset.avatarSource = creatorSource.value;
    root.dataset.cfInitMs = forgeReady().initMs.toFixed(0);
  }

  /**
   * Standing clip for this race. Winged races use Hover. The Walk toggle stays
   * the ground walk. The dojo does not use this path; it plays Idle.
   */
  private shownClip(): 'Idle' | 'Walk' | 'Hover' {
    if (this.clip === 'Walk') return 'Walk';
    return this.flyerRaces.includes(this.race) ? 'Hover' : 'Idle';
  }

  private mountCanvas(): void {
    const parent = this.host.areaCanvas.parentElement;
    if (!parent) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'creator-view';
    canvas.className = 'creator-view';
    parent.append(canvas);
    this.canvas = canvas;
    try {
      this.preview = new AvatarPreview(canvas);
    } catch (error) {
      this.note = error instanceof Error ? error.message : 'Preview failed';
    }
  }

  private enterStage(): void {
    if (this.optionsIn.intent === 'new') {
      stageSession.backdrop = DEFAULT_BACKDROP;
      stageSession.studio = false;
    }
    this.backdrop = stageSession.backdrop;
    this.studio = stageSession.studio;
    this.pose = stageSession.pose;
    this.preview?.setBackdrop(this.backdrop, this.studio);
    this.preview?.setPose(this.pose);
    if (this.preview) this.stagePanel = mountCreatorStagePanel(this.preview);
    window.addEventListener('keydown', this.onStageKey);
    if (IS_DEV) {
      // Dev hook for captures and the compare protocol.
      (globalThis as { __tbCreatorStage?: unknown }).__tbCreatorStage = {
        set: (id: string, studio = false) =>
          isBackdropId(id) && this.applyStage(id, studio, this.pose),
        pose: (on: boolean) => this.applyStage(this.backdrop, this.studio, on),
        orbit: (yaw: number, pitch: number) => this.preview?.orbit(yaw, pitch),
        mode: () => this.preview?.poseMode(),
        body: () => this.working?.object3D,
        poseDebug: () => this.preview?.poseDebug(),
        snapPose: () => this.preview?.snapPose(),
        bones: () => {
          const out: string[] = [];
          this.working?.object3D.traverse((node) => {
            if ((node as { isBone?: boolean }).isBone) out.push(node.name);
          });
          return out.join(',');
        },
      };
    }
    bindStage({
      setBackdrop: (id) => {
        if (!isBackdropId(id)) return;
        this.applyStage(id, false, this.pose);
      },
      cycleBackdrop: (step) => {
        const index = BACKDROPS.findIndex((row) => row.id === this.backdrop);
        const next = BACKDROPS[(index + step + BACKDROPS.length) % BACKDROPS.length];
        if (next) this.applyStage(next.id, false, this.pose);
      },
      setStudio: (on) => this.applyStage(this.backdrop, on, this.pose),
      setPose: (on) => {
        this.applyStage(this.backdrop, this.studio, on);
        this.thumbWait = 0.45;
      },
      zoom: (factor) => this.preview?.zoom(factor),
      rotate: (radians) => this.preview?.orbit(radians, 0),
    });
    this.publishStage();
  }

  private applyStage(backdrop: BackdropId, studio: boolean, pose: boolean): void {
    this.backdrop = backdrop;
    this.studio = studio;
    this.pose = pose;
    stageSession.backdrop = backdrop;
    stageSession.studio = studio;
    stageSession.pose = pose;
    this.preview?.setBackdrop(backdrop, studio);
    this.preview?.setPose(pose);
    this.publishStage();
  }

  private publishStage(): void {
    const pose = backdropById(this.backdrop)?.pose;
    stageView.value = {
      backdrops: BACKDROPS.map((row) => ({
        id: row.id,
        name: row.name,
        short: row.short,
        colourRead: row.colourRead,
      })),
      backdrop: this.backdrop,
      studio: this.studio,
      pose: this.pose,
      poseMode: !this.pose
        ? 'off'
        : pose && this.preview?.poseClips()[pose.clip]
          ? 'clip'
          : 'placeholder',
      poseLabel: pose?.label ?? '',
      thumbs: this.thumbs,
    };
  }

  /** Live thumbnails after the body settles (the strip shows posed frames when Pose is on). */
  private tickThumbs(dt: number): void {
    if (this.thumbWait < 0 || !this.preview || this.building) return;
    this.thumbWait -= dt;
    if (this.thumbWait > 0) return;
    this.thumbWait = -1;
    try {
      this.thumbs = this.preview.thumbnails();
    } catch {
      this.thumbs = {};
    }
    this.publishStage();
  }

  /** LB / RB style cycling on the keyboard: [ and ] (not while typing). */
  private readonly onStageKey = (event: KeyboardEvent): void => {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      return;
    }
    if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      const index = BACKDROPS.findIndex((row) => row.id === this.backdrop);
      const step = event.code === 'BracketLeft' ? -1 : 1;
      const next = BACKDROPS[(index + step + BACKDROPS.length) % BACKDROPS.length];
      if (next) this.applyStage(next.id, false, this.pose);
    }
  };

  private orbitFromKeys(dt: number): void {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      return;
    }
    const speed = 1.35 * dt;
    const keyboard = this.host.keyboard;
    if (keyboard.isDown('ArrowLeft')) this.preview?.orbit(speed, 0);
    if (keyboard.isDown('ArrowRight')) this.preview?.orbit(-speed, 0);
    if (keyboard.isDown('ArrowUp')) this.preview?.orbit(0, speed);
    if (keyboard.isDown('ArrowDown')) this.preview?.orbit(0, -speed);
  }
}

function entryFor(race: string, gender: AvatarGender): PlayerProfileEntry {
  return { races: { [race]: 1 }, genders: { [gender]: 1 }, ages: { adult: 1 } };
}

function swatchLabel(item: { id: string; rgb: number[]; name?: string }): {
  id: string;
  rgb: number[];
  label: string;
} {
  const painted = paintCreatorSwatch(item);
  const label = painted.name ? `${painted.name}` : pretty(painted.id);
  return { id: painted.id, rgb: painted.rgb, label };
}

function lengthSliders(options: EditOptions | null, snap: EditSnapshot | null): SliderView[] {
  if (!options) return [];
  const values: Record<string, number> = {
    hairLength: snap?.hairLength ?? 0,
    bangLength: snap?.bangLength ?? 0,
    beardLength: snap?.beardLength ?? 0,
    hairGrey: snap?.hairGrey ?? 0,
    beardGrey: snap?.beardGrey ?? 0,
  };
  return LENGTH_ORDER.flatMap((id) => {
    const spec = options.hsld[id];
    if (!spec) return [];
    return [
      {
        id,
        label: pretty(id),
        min: spec.min,
        max: spec.max,
        step: spec.step,
        value: values[id] ?? spec.default,
      },
    ];
  });
}

function bodySliders(
  options: EditOptions | null,
  snap: EditSnapshot | null,
  group: string,
): SliderView[] {
  return (options?.sliders ?? [])
    .filter((spec) => spec.group === group)
    .map((spec) => ({
      id: spec.id,
      label: pretty(spec.id),
      min: spec.min,
      max: spec.max,
      step: spec.step,
      value: snap?.sliders[spec.id] ?? spec.default,
    }));
}

function faceParts(options: EditOptions | null, snap: EditSnapshot | null): PartView[] {
  if (!options || !snap) return [];
  const face = options.face;
  const current = snap.face;
  const rows: PartView[] = [
    { key: 'shape', label: 'Eye shape', value: current.shape ?? '', options: face.shapes },
    { key: 'brow', label: 'Brow', value: current.brow ?? '', options: face.brows },
    { key: 'nose', label: 'Nose', value: current.nose ?? '', options: face.noses },
    { key: 'noseType', label: 'Nose type', value: current.noseType ?? '', options: face.noseTypes },
    { key: 'mouth', label: 'Mouth', value: current.mouth ?? '', options: face.mouths },
  ];
  return rows.filter((row) => row.options.length > 1);
}

function hatNote(
  headwear: Record<string, string>,
  wornId: string | undefined,
  snap: EditSnapshot | null,
): string {
  if (!snap?.hairStyle) return '';
  if (wornId && headwear[wornId]) {
    return `${pretty(wornId)} wears this hair ${headwear[wornId].replaceAll('_', ' ')}.`;
  }
  const preview = Object.entries(headwear)
    .slice(0, 3)
    .map(([garment, state]) => `${pretty(garment)} ${state.replaceAll('_', ' ')}`);
  return preview.length > 0 ? `Hat preview: ${preview.join(', ')}.` : '';
}

function racesInProfile(profile: unknown): string[] {
  if (!profile || typeof profile !== 'object') return [];
  const defaults = (profile as { defaults?: { races?: Record<string, number> } }).defaults;
  return Object.keys(defaults?.races ?? {});
}

function pretty(id: string): string {
  return id.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function completeStates(
  current: Record<string, string> | undefined,
  specs: Record<string, { default: string }> | undefined,
): Record<string, string> {
  const states = { ...(current ?? {}) };
  for (const [key, row] of Object.entries(specs ?? {})) {
    if (!(key in states)) states[key] = row.default;
  }
  return states;
}

function wardrobeOutfit(outfit: EditSnapshot['outfit']): WardrobeOutfit {
  const next: WardrobeOutfit = {};
  for (const [slot, piece] of Object.entries(outfit)) {
    next[slot] = piece ? { id: piece.id, states: { ...(piece.states ?? {}) } } : null;
  }
  return next;
}

function isOutfitPatch(patch: EditPatch): boolean {
  return Object.prototype.hasOwnProperty.call(patch, 'outfit');
}

function displacementNote(changes: ReturnType<typeof diffOutfit>, keptId: string): string {
  return removedPieces(changes, keptId)
    .map((change) => `${pretty(change.from?.id ?? '')} left ${pretty(change.slot)}`)
    .join('. ');
}

function silentCommands(): CreatorCommands {
  const quiet = { ...creatorCommands };
  for (const key of Object.keys(quiet) as (keyof CreatorCommands)[]) {
    quiet[key] = noop as never;
  }
  return quiet;
}

function noop(): void {
  return;
}
