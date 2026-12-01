/**
 * Dev "Explore here": World Gen's location browser drops a default character
 * on foot into one location's 3D area, baked straight from the generated
 * chunk. No travel, no caravan, no wagon, no clock, no save: the world in play
 * is never touched. Esc (or walking off the edge, or the Back button) returns
 * to the browser as it was; N (or the Note button) writes a feedback note.
 */
import type { AreaExport } from '../../core/area/build-area';
import type { ExploreNote } from '../../core/world/explore-notes';
import { localToTile } from '../../core/sim/convoy';
import type { Keyboard } from '../../input/keyboard';
import type { AreaRenderer } from '../../render/area/area-renderer';
import type { AreaActionSnapshot } from '../../render/area/area-renderer';
import { clearAreaLeaveOverlay } from '../../render/area/leave-overlay';
import {
  bindExplore,
  exploreNoteFlash,
  exploreNoteOpen,
  explorePrompt,
  exploreView,
  saveExploreNote,
} from '../../ui/explore-state';
import type { Scene, SceneStack } from '../scene-stack';

/** What the location browser hands over: the baked area and where it came from. */
export interface ExploreRequest {
  areaExport: AreaExport;
  locationId: string;
  name: string;
  cls: string;
  worldSeed: number;
  chunk: string;
}

export interface ExploreHost {
  readonly stack: SceneStack;
  readonly keyboard: Keyboard;
  readonly areaCanvas: HTMLCanvasElement;
  setView(view: 'map' | 'area'): void;
  setLayers(mapMagnify: number, areaOpacity: number): void;
  /** A plain area renderer: these actions, this exit, the game's 3D look, no convoy. */
  makeExploreRenderer(hooks: {
    getActions(): AreaActionSnapshot;
    onExit(): void;
    onBlocked(what: string): void;
  }): AreaRenderer;
}

const THUMB_W = 192;
const THUMB_H = 108;

export class ExploreScene implements Scene {
  readonly id = 'explore';
  private renderer: AreaRenderer | null = null;
  private leaving = false;
  private wantThumb = false;
  private thumb: string | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly host: ExploreHost,
    private readonly req: ExploreRequest,
    private readonly onBack: () => void,
  ) {}

  async enter(): Promise<void> {
    this.host.keyboard.clearPresses();
    exploreNoteOpen.value = false;
    bindExplore({
      back: () => this.back(),
      openNote: () => this.openNote(),
      saveNote: (text) => this.saveNote(text),
      cancelNote: () => this.closeNote(),
    });
    this.host.setLayers(1, 1);
    this.host.setView('area');
    const renderer = this.host.makeExploreRenderer({
      getActions: () =>
        exploreNoteOpen.value ? lockedActions() : this.host.keyboard.areaActions(),
      onExit: () => this.back(),
      onBlocked: (what) => this.flash(`${what} is off while exploring (nothing is saved).`),
    });
    this.renderer = renderer;
    try {
      // `wagon: null`: the caravan is not here, so no wagon is parked. The hero
      // starts at the area's own spawn: the road cell nearest the place's middle.
      await renderer.start(this.req.areaExport, { wagon: null });
    } catch (error) {
      exploreView.value = {
        state: 'error',
        locationId: this.req.locationId,
        name: this.req.name,
        cls: this.req.cls,
        message: error instanceof Error ? error.message : 'Could not start the 3D view',
      };
      this.back(false);
      return;
    }
    if (this.leaving) return;
    exploreView.value = {
      state: 'live',
      locationId: this.req.locationId,
      name: this.req.name,
      cls: this.req.cls,
      message: '',
    };
    const root = this.host.areaCanvas.parentElement;
    if (root) root.dataset.explore = this.req.locationId;
  }

  update(dt: number): void {
    if (this.leaving || !this.renderer) return;
    const keys = this.host.keyboard;
    if (exploreNoteOpen.value) {
      // Typing goes to the note box; nothing reaches the hero or the hotkeys.
      keys.clearPresses();
    } else if (keys.consumePress('Escape')) {
      this.back();
      return;
    } else if (keys.consumePress('KeyN')) {
      this.openNote();
    }
    this.renderer.step(dt);
  }

  render(_alpha: number): void {
    const renderer = this.renderer;
    if (!renderer || this.leaving) return;
    renderer.frame();
    // Read back in the same task as the draw, while the WebGL buffer is still readable.
    if (this.wantThumb) {
      this.wantThumb = false;
      this.thumb = snapThumb(this.host.areaCanvas);
    }
    const line = renderer.prompt();
    if (explorePrompt.peek() !== line) explorePrompt.value = line;
  }

  exit(): void {
    this.leaving = true;
    this.renderer?.dispose();
    this.renderer = null;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    exploreNoteOpen.value = false;
    explorePrompt.value = '';
    bindExplore({ back() {}, openNote() {}, saveNote() {}, cancelNote() {} });
    const doc = this.host.areaCanvas.ownerDocument;
    clearAreaLeaveOverlay(doc);
    const root = this.host.areaCanvas.parentElement;
    if (root) delete root.dataset.explore;
    this.host.setView('map');
  }

  /** The hero's spot now: area metres, and the chunk map tile under it. */
  pose(): { pos: ExploreNote['pos']; tile: ExploreNote['tile'] } {
    const p = this.renderer?.worldView()?.pose ?? null;
    if (!p) return { pos: { x: 0, z: 0, yaw: 0 }, tile: null };
    const area = this.req.areaExport;
    const tile = localToTile(
      { innerOrigin: area.area.innerOrigin, metersPerTile: area.units.metersPerTile },
      p.x,
      p.z,
    );
    return {
      pos: { x: round2(p.x), z: round2(p.z), yaw: round2(p.yaw) },
      tile: { x: round2(tile.x), y: round2(tile.y) },
    };
  }

  private openNote(): void {
    if (this.leaving || exploreNoteOpen.value) return;
    this.thumb = undefined;
    this.wantThumb = true;
    exploreNoteOpen.value = true;
  }

  private closeNote(): void {
    exploreNoteOpen.value = false;
    this.host.keyboard.clearPresses();
  }

  private saveNote(text: string): void {
    const body = text.trim();
    if (!body) {
      this.closeNote();
      return;
    }
    const { pos, tile } = this.pose();
    const now = new Date();
    saveExploreNote({
      id: `${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      at: now.toISOString(),
      text: body,
      locationId: this.req.locationId,
      locationName: this.req.name,
      locationClass: this.req.cls,
      worldSeed: this.req.worldSeed,
      chunk: this.req.chunk,
      pos,
      tile,
      ...(this.thumb ? { thumb: this.thumb } : {}),
    });
    this.closeNote();
    this.flash('Note saved');
  }

  private flash(message: string): void {
    exploreNoteFlash.value = message;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      exploreNoteFlash.value = '';
    }, 2200);
  }

  private back(clear = true): void {
    if (this.leaving) return;
    this.leaving = true;
    if (clear) exploreView.value = null;
    if (this.host.stack.current() === this) void this.host.stack.pop();
    else this.exit();
    this.onBack();
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** A small JPEG of the 3D view, or undefined when the canvas cannot be read. */
function snapThumb(canvas: HTMLCanvasElement): string | undefined {
  try {
    const doc = canvas.ownerDocument;
    const out = doc.createElement('canvas');
    out.width = THUMB_W;
    out.height = THUMB_H;
    const ctx = out.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) return undefined;
    const scale = Math.max(THUMB_W / canvas.width, THUMB_H / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    ctx.drawImage(canvas, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
    return out.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

function lockedActions(): AreaActionSnapshot {
  const pad = {
    x: 0,
    z: 0,
    jump: false,
    sprint: false,
    sneak: false,
    roll: false,
    use: false,
    emote: false,
  };
  return {
    p1: { ...pad },
    p2: { ...pad },
    camLeft: false,
    camRight: false,
    camUp: false,
    camDown: false,
    view: false,
    mode: false,
  };
}
