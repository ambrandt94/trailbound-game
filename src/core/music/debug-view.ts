/**
 * Shapes shared by the music conductor (app) and the music debug panel (ui):
 * the persisted panel settings, the session-only forces, and the read-only
 * snapshot the panel draws. Pure data and helpers; no audio, no DOM.
 */
import type { MusicContext, MusicSceneClass } from './context';
import {
  DEFAULT_SOURCE_ORDER,
  MUSIC_SOURCE_KINDS,
  MUSIC_SOURCE_MODES,
  normalizeOrder,
  type LoopPosition,
  type MusicSourceKind,
  type MusicSourceMode,
} from './manifest';
import { DEFAULT_MIX, MIX_BUSES, type MixBus, type MixState } from './mix';
import { MUSIC_RULES } from './rules';

export const MUSIC_DEBUG_SETTINGS_VERSION = 1;

/** Saved across reloads (dev only, localStorage). */
export interface MusicDebugSettings {
  sourceMode: MusicSourceMode;
  sourceOrder: MusicSourceKind[];
  /** Per Codex entry id. */
  trackOverrides: Record<string, MusicSourceMode>;
  /** Take per Codex row (`codexTrackId` -> entry id, or `auto`). */
  variants: Record<string, string>;
  crossfadeSec: number;
  mix: MixState;
}

export const CROSSFADE_MIN = 0;
export const CROSSFADE_MAX = 12;

export const DEFAULT_MUSIC_DEBUG_SETTINGS: MusicDebugSettings = {
  sourceMode: 'auto',
  sourceOrder: [...DEFAULT_SOURCE_ORDER],
  trackOverrides: {},
  variants: {},
  crossfadeSec: MUSIC_RULES.timing.crossfadeSec,
  mix: DEFAULT_MIX,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMode(value: unknown): value is MusicSourceMode {
  return typeof value === 'string' && (MUSIC_SOURCE_MODES as readonly string[]).includes(value);
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

/**
 * Read saved settings of any version. Unknown or bad values fall back to the
 * defaults one by one, so a new field or a renamed source never wipes the rest.
 */
export function migrateMusicDebugSettings(saved: unknown): MusicDebugSettings {
  const d = DEFAULT_MUSIC_DEBUG_SETTINGS;
  if (!isRecord(saved)) return structuredCloneSettings(d);
  const order = Array.isArray(saved.sourceOrder)
    ? normalizeOrder(saved.sourceOrder.filter((k): k is string => typeof k === 'string'))
    : [...d.sourceOrder];
  const overrides: Record<string, MusicSourceMode> = {};
  if (isRecord(saved.trackOverrides))
    for (const [id, mode] of Object.entries(saved.trackOverrides))
      if (isMode(mode) && mode !== 'auto') overrides[id] = mode;
  const variants: Record<string, string> = {};
  if (isRecord(saved.variants))
    for (const [row, pick] of Object.entries(saved.variants))
      if (typeof pick === 'string' && pick !== 'auto') variants[row] = pick;
  const mixIn = isRecord(saved.mix) ? saved.mix : {};
  const busesIn = isRecord(mixIn.buses) ? mixIn.buses : {};
  const buses = {} as MixState['buses'];
  for (const bus of MIX_BUSES) {
    const raw = isRecord(busesIn[bus]) ? busesIn[bus] : {};
    buses[bus] = {
      level: num(raw.level, 1, 0, 1),
      mute: raw.mute === true,
      solo: raw.solo === true,
    };
  }
  const duckIn = isRecord(mixIn.ducking) ? mixIn.ducking : {};
  return {
    sourceMode: isMode(saved.sourceMode) ? saved.sourceMode : d.sourceMode,
    sourceOrder: order,
    trackOverrides: overrides,
    variants,
    crossfadeSec: num(saved.crossfadeSec, d.crossfadeSec, CROSSFADE_MIN, CROSSFADE_MAX),
    mix: {
      buses,
      ducking: {
        enabled: typeof duckIn.enabled === 'boolean' ? duckIn.enabled : d.mix.ducking.enabled,
        db: num(duckIn.db, d.mix.ducking.db, -24, 0),
      },
    },
  };
}

function structuredCloneSettings(s: MusicDebugSettings): MusicDebugSettings {
  return JSON.parse(JSON.stringify(s)) as MusicDebugSettings;
}

/** Core themes the panel can force. */
export const MUSIC_THEMES = [
  'title',
  'worldgen',
  'map',
  'explore',
  'night',
  'camp',
  'town',
  'minigame',
] as const;
export type MusicTheme = (typeof MUSIC_THEMES)[number];

export const THEME_LABELS: Record<MusicTheme, string> = {
  title: 'Title',
  worldgen: 'World-gen screen',
  map: 'Overworld map',
  explore: 'Explore (day)',
  night: 'Night travel',
  camp: 'Campfire',
  town: 'Town',
  minigame: 'Minigame / chore',
};

/** Session-only forces (never saved, so a forced context cannot outlive the test). */
export interface MusicForce {
  theme: MusicTheme | null;
  biome: number | null;
  /** `wilderness` or a place kind (`town`, `city`, `grove`, a POI kind, ...). */
  context: string | null;
  /** Play this Codex entry and hold it. */
  track: string | null;
}

export const NO_FORCE: MusicForce = { theme: null, biome: null, context: null, track: null };

export function hasForce(force: MusicForce): boolean {
  return (
    force.theme !== null || force.biome !== null || force.context !== null || force.track !== null
  );
}

const PLAY_RESET = { camp: false, minigame: false } as const;

/** The live context with the panel's forces laid over it. */
export function applyForce(live: MusicContext, force: MusicForce): MusicContext {
  let ctx = { ...live };
  const inPlay = () => {
    if (ctx.scene === 'title' || ctx.scene === 'worldgen') ctx = { ...ctx, scene: 'map' };
  };
  switch (force.theme) {
    case 'title':
    case 'worldgen':
      ctx = { ...ctx, scene: force.theme, ...PLAY_RESET };
      break;
    case 'map':
      ctx = { ...ctx, scene: 'map', place: null, night: false, ...PLAY_RESET };
      break;
    case 'explore':
      ctx = { ...ctx, scene: 'area', place: null, night: false, ...PLAY_RESET };
      break;
    case 'night':
      ctx = { ...ctx, scene: 'area', place: null, night: true, ...PLAY_RESET };
      break;
    case 'camp':
      inPlay();
      ctx = { ...ctx, camp: true, minigame: false };
      break;
    case 'town':
      inPlay();
      ctx = { ...ctx, place: 'town', ...PLAY_RESET };
      break;
    case 'minigame':
      inPlay();
      ctx = { ...ctx, minigame: true };
      break;
    default:
  }
  if (force.biome !== null) {
    inPlay();
    ctx = { ...ctx, biome: force.biome };
  }
  if (force.context !== null) {
    inPlay();
    ctx = { ...ctx, place: force.context === 'wilderness' ? null : force.context };
  }
  return ctx;
}

const SETTLEMENTS = new Set(['city', 'town', 'village', 'hamlet']);
const NODE_PLACES = new Set(['grove', 'camp', 'shore', 'meadow', 'pass']);

/** Plain-words core theme for a context (what the Codex calls its context column). */
export function themeLabel(ctx: MusicContext, cls: MusicSceneClass): string {
  switch (cls) {
    case 'title':
      return 'Title';
    case 'worldgen':
      return 'World-gen screen';
    case 'minigame':
      return 'Minigame / chore';
    case 'camp':
      return 'Campfire';
    case 'town':
      return 'Town';
    case 'map':
      return ctx.night ? 'Overworld map (night)' : 'Overworld map';
    default:
      return ctx.night ? 'Night travel' : 'Explore / On the road';
  }
}

/** Wilderness, town (kind), named place, or POI type. */
export function contextLabel(place: string | null): string {
  if (place === null) return 'wilderness';
  if (SETTLEMENTS.has(place)) return `town (${place})`;
  if (NODE_PLACES.has(place)) return place;
  return `POI: ${place}`;
}

export type MusicStateName =
  | 'loading'
  | 'silent'
  | 'locked'
  | 'playing'
  | 'holding'
  | 'crossfading'
  | 'pinned'
  | 'chiptune-fallback';

export interface MusicDebugTrackRow {
  id: string;
  codexTrackId: string;
  title: string;
  theme: string;
  sources: MusicSourceKind[];
  resolved: MusicSourceKind | null;
  fallback: boolean;
  override: MusicSourceMode;
  /** Left out because another take of its Codex row is picked. */
  excluded: boolean;
}

export interface MusicDebugView {
  manifestPath: string;
  problems: string[];
  unlocked: boolean;
  now: {
    id: string;
    codexTrackId: string;
    title: string;
    theme: string;
    source: MusicSourceKind | null;
    wanted: MusicSourceMode;
    fallback: boolean;
    key: string;
    bpm: number;
    beatsPerBar: number;
    /** `6/8`, `4/4`, ... */
    meter: string;
    /** `112 per dotted quarter (336 eighths)` or `100 BPM`. */
    tempoLabel: string;
    loop: { startSec: number; endSec: number };
    positionSec: number | null;
    position: LoopPosition | null;
    gapless: boolean;
  } | null;
  state: {
    name: MusicStateName;
    lastReason: string | null;
    pending: { next: string | null; heldSec: number; needSec: number } | null;
    crossfade: { from: string | null; to: string; progress: number; sec: number } | null;
    pinned: string | null;
  };
  drivers: {
    theme: string;
    sceneClass: string | null;
    biome: { id: number; name: string; instruments: string } | null;
    context: string;
    district: string | null;
    timeOfDay: string | null;
    weather: string | null;
    danger: string | null;
    camp: boolean;
    chore: string | null;
    indoors: boolean;
    forced: string[];
  };
  mix: {
    buses: Record<
      MixBus,
      { level: number; mute: boolean; solo: boolean; gain: number; routed: boolean }
    >;
    duck: { enabled: boolean; db: number; active: boolean; appliedDb: number };
  };
  tracks: MusicDebugTrackRow[];
  variantGroups: { codexTrackId: string; ids: string[] }[];
  candidates: { id: string; score: number }[];
  biomePalettes: { id: number; name: string }[];
}

export { MUSIC_SOURCE_KINDS };
