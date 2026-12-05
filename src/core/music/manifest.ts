/**
 * The Music Codex manifest: `content/audio/music-manifest.json`, keyed by Codex
 * track ID. Trailbound Sound Director owns the data and the audio files; the
 * game only reads it.
 *
 * Each track lists up to three sources (a sketch, a Suno render, or one of the
 * prototype loops). A source path is relative to that source's folder, which
 * `_meta.sourceDirs` sets (defaults below). A missing source is never an error:
 * the resolver falls back down the configured order, and a track with no
 * playable source at all is left out of the selection.
 */
import type { MusicTrack } from './catalog';

export const MUSIC_SOURCE_KINDS = ['sketch', 'suno', 'prototype'] as const;
export type MusicSourceKind = (typeof MUSIC_SOURCE_KINDS)[number];
/** What the global switch (or a per-track override) asks for. */
export type MusicSourceMode = MusicSourceKind | 'auto';
export const MUSIC_SOURCE_MODES: readonly MusicSourceMode[] = [
  'auto',
  'suno',
  'sketch',
  'prototype',
];
/** Auto picks the best available source in this order unless told otherwise. */
export const DEFAULT_SOURCE_ORDER: readonly MusicSourceKind[] = ['suno', 'sketch', 'prototype'];

export const CODEX_MANIFEST_VERSION = 1;
export const CODEX_MANIFEST_PATH = 'content/audio/music-manifest.json';

/** Folder per source, relative to the app base URL, with a trailing slash. */
export const DEFAULT_SOURCE_DIRS: Readonly<Record<MusicSourceKind, string>> = {
  sketch: 'audio/music/sketch/',
  suno: 'audio/music/suno/',
  // The prototypes already ship in the music-sync folder; no second copy.
  prototype: 'assets/audio/music/',
};

export interface CodexLoop {
  startSec: number;
  endSec: number;
}

export interface CodexTrack {
  /** Codex track ID, e.g. `MUS-EXP-WOO-DAY`. */
  id: string;
  title: string;
  /** Codex context column: `Explore / On the road`, `Campfire`, `Town`, ... */
  theme: string;
  /** Biome palette name from the Codex (`Woodland`), when the track is tied to one. */
  biome?: string;
  /** Finer context: POI type, town state, or city district. */
  context?: string;
  /** Time of day from the Codex (`Day`, `Dawn`, `Night`, ...). */
  time?: string;
  key: string;
  /** Tempo of the counted beat (`beatsPerBar` counts the same unit; eighths in 6/8). */
  bpm: number;
  beatsPerBar: number;
  /** Time signature, e.g. `6/8`. Optional: derived from `beatsPerBar` when missing. */
  meter?: string;
  loop: CodexLoop;
  sources: Partial<Record<MusicSourceKind, string>>;
  /** Selector tags (rules.ts vocabulary). Empty means the director never picks it on its own. */
  tags: readonly string[];
  /** 0..1, how busy the track feels. */
  intensity: number;
  /** The old music-sync id, when the track started as a prototype. */
  prototypeId?: string;
  /**
   * The Codex row this entry renders. Several entries (takes A, B, C) can share
   * one row; the panel picks between them. Defaults to the entry's own id.
   */
  codexTrackId: string;
  notes?: string;
}

export interface BiomePalette {
  name: string;
  instruments: string;
}

export interface CodexMeta {
  version: number;
  sourceDirs: Record<MusicSourceKind, string>;
  /** Codex biome palette by id (`0`..`26` match the game's biome ids, `O1`.. are overlays). */
  biomePalettes: Record<string, BiomePalette>;
}

export interface CodexManifest {
  meta: CodexMeta;
  tracks: readonly CodexTrack[];
}

const METER = /^(\d{1,2})\/(1|2|4|8|16)$/;
const ID = /^[A-Z0-9][A-Z0-9-]*$/;
const FILE = /^(?!\/)(?!.*\.\.)[A-Za-z0-9 _./()-]+\.(ogg|mp3)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKind(value: string): value is MusicSourceKind {
  return (MUSIC_SOURCE_KINDS as readonly string[]).includes(value);
}

/** Every problem in one track entry, as plain sentences. Empty means valid. */
function trackProblems(id: string, raw: unknown): string[] {
  const where = `track ${id}`;
  if (!ID.test(id)) return [`${where}: id must be upper-case letters, digits and dashes`];
  if (!isRecord(raw)) return [`${where} is not an object`];
  const out: string[] = [];
  for (const field of ['title', 'theme', 'key'] as const) {
    if (typeof raw[field] !== 'string' || raw[field] === '')
      out.push(`${where}: ${field} is missing`);
  }
  for (const field of [
    'biome',
    'context',
    'time',
    'notes',
    'prototypeId',
    'codexTrackId',
  ] as const) {
    if (raw[field] !== undefined && typeof raw[field] !== 'string')
      out.push(`${where}: ${field} must be text`);
  }
  if (typeof raw.bpm !== 'number' || !(raw.bpm >= 0)) out.push(`${where}: bpm must be a number`);
  if (
    typeof raw.beatsPerBar !== 'number' ||
    !Number.isInteger(raw.beatsPerBar) ||
    raw.beatsPerBar < 1
  )
    out.push(`${where}: beatsPerBar must be a whole number`);
  if (typeof raw.meter === 'string' && !METER.test(raw.meter))
    out.push(`${where}: meter must look like 6/8`);
  const loop = raw.loop;
  if (
    !isRecord(loop) ||
    typeof loop.startSec !== 'number' ||
    typeof loop.endSec !== 'number' ||
    !(loop.startSec >= 0) ||
    !(loop.endSec > loop.startSec)
  )
    out.push(`${where}: loop needs startSec >= 0 and endSec > startSec`);
  if (!isRecord(raw.sources)) {
    out.push(`${where}: sources must be an object`);
  } else {
    for (const [kind, file] of Object.entries(raw.sources)) {
      if (!isKind(kind)) out.push(`${where}: unknown source "${kind}"`);
      else if (typeof file !== 'string' || !FILE.test(normalizeSourcePath(kind, file)))
        out.push(`${where}: ${kind} must be a relative .ogg or .mp3 path`);
    }
  }
  if (
    raw.tags !== undefined &&
    (!Array.isArray(raw.tags) || !raw.tags.every((tag) => typeof tag === 'string'))
  )
    out.push(`${where}: tags must be a list of text`);
  if (
    raw.intensity !== undefined &&
    (typeof raw.intensity !== 'number' || !(raw.intensity >= 0 && raw.intensity <= 1))
  )
    out.push(`${where}: intensity must be 0..1`);
  return out;
}

function metaProblems(raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!isRecord(raw)) return ['_meta is not an object'];
  const out: string[] = [];
  if (raw.version !== CODEX_MANIFEST_VERSION)
    out.push(`_meta.version must be ${CODEX_MANIFEST_VERSION}`);
  if (raw.sourceDirs !== undefined) {
    if (!isRecord(raw.sourceDirs)) out.push('_meta.sourceDirs is not an object');
    else
      for (const [kind, dir] of Object.entries(raw.sourceDirs)) {
        if (!isKind(kind)) out.push(`_meta.sourceDirs: unknown source "${kind}"`);
        else if (typeof dir !== 'string' || !dir.endsWith('/') || dir.includes('..'))
          out.push(`_meta.sourceDirs.${kind} must be a relative folder ending in /`);
      }
  }
  if (raw.biomePalettes !== undefined && !isRecord(raw.biomePalettes))
    out.push('_meta.biomePalettes is not an object');
  return out;
}

/**
 * Source paths are relative to the source folder (`MUS-TTL-000-A.ogg`). A path
 * written from the repo root (`public/audio/music/sketch/MUS-TTL-000-A.ogg`) is
 * accepted and trimmed to the same thing.
 */
export function normalizeSourcePath(
  kind: MusicSourceKind,
  file: string,
  dirs: Readonly<Record<MusicSourceKind, string>> = DEFAULT_SOURCE_DIRS,
): string {
  let out = file.replace(/\\/g, '/');
  if (out.startsWith('public/')) out = out.slice('public/'.length);
  if (out.startsWith(dirs[kind])) out = out.slice(dirs[kind].length);
  return out;
}

/** Codex context words -> selector tags, for entries that do not list `tags`. */
const TAG_HINTS: readonly [RegExp, string][] = [
  [/MUS-TTL|title/i, 'title'],
  [/MUS-WGN|world ?gen/i, 'worldgen'],
  [/MUS-MAP|overworld map/i, 'map'],
  [/MUS-CMP|campfire|\bcamp\b/i, 'camp'],
  [/MUS-TWN|\btown\b|tavern/i, 'town'],
  [/MUS-NTR|night travel/i, 'travel-night'],
  [/MUS-EXP|explore|on the road/i, 'travel-day'],
];

export function inferTags(hints: readonly unknown[]): string[] {
  const text = hints.filter((h): h is string => typeof h === 'string').join(' ');
  for (const [pattern, tag] of TAG_HINTS) if (pattern.test(text)) return [tag];
  return [];
}

/** Strict check for tests and tools: every problem in the file, or an empty list. */
export function validateCodexManifest(value: unknown): string[] {
  if (!isRecord(value)) return ['manifest must be an object keyed by Codex track ID'];
  const out = metaProblems(value._meta);
  let count = 0;
  for (const [id, raw] of Object.entries(value)) {
    if (id === '_meta') continue;
    count += 1;
    out.push(...trackProblems(id, raw));
  }
  if (count === 0) out.push('manifest has no tracks');
  return out;
}

/**
 * Lenient read for the game: a bad track is skipped (and listed in `problems`),
 * so one typo never silences the soundtrack.
 */
export function parseCodexManifest(value: unknown): {
  manifest: CodexManifest;
  problems: string[];
} {
  const meta: CodexMeta = {
    version: CODEX_MANIFEST_VERSION,
    sourceDirs: { ...DEFAULT_SOURCE_DIRS },
    biomePalettes: {},
  };
  const tracks: CodexTrack[] = [];
  if (!isRecord(value)) {
    return { manifest: { meta, tracks }, problems: ['manifest is missing or not an object'] };
  }
  const problems = metaProblems(value._meta);
  const rawMeta = value._meta;
  if (isRecord(rawMeta)) {
    if (isRecord(rawMeta.sourceDirs))
      for (const [kind, dir] of Object.entries(rawMeta.sourceDirs))
        if (isKind(kind) && typeof dir === 'string' && dir.endsWith('/') && !dir.includes('..'))
          meta.sourceDirs[kind] = dir;
    if (isRecord(rawMeta.biomePalettes))
      for (const [id, pal] of Object.entries(rawMeta.biomePalettes))
        if (isRecord(pal) && typeof pal.name === 'string')
          meta.biomePalettes[id] = {
            name: pal.name,
            instruments: typeof pal.instruments === 'string' ? pal.instruments : '',
          };
  }
  for (const [id, raw] of Object.entries(value)) {
    if (id === '_meta') continue;
    const issues = trackProblems(id, raw);
    if (issues.length > 0 || !isRecord(raw)) {
      problems.push(...issues);
      continue;
    }
    const loop = raw.loop as CodexLoop;
    const sources: Partial<Record<MusicSourceKind, string>> = {};
    for (const [kind, file] of Object.entries(raw.sources as Record<string, string>))
      if (isKind(kind)) sources[kind] = normalizeSourcePath(kind, file, meta.sourceDirs);
    const tags = Array.isArray(raw.tags)
      ? [...(raw.tags as string[])]
      : inferTags([raw.context, raw.theme, raw.codexTrackId, id]);
    tracks.push({
      id,
      title: raw.title as string,
      theme: raw.theme as string,
      ...(typeof raw.biome === 'string' ? { biome: raw.biome } : {}),
      ...(typeof raw.context === 'string' ? { context: raw.context } : {}),
      ...(typeof raw.time === 'string' ? { time: raw.time } : {}),
      key: raw.key as string,
      bpm: raw.bpm as number,
      beatsPerBar: raw.beatsPerBar as number,
      ...(typeof raw.meter === 'string' ? { meter: raw.meter } : {}),
      loop: { startSec: loop.startSec, endSec: loop.endSec },
      sources,
      tags,
      intensity: typeof raw.intensity === 'number' ? raw.intensity : 0.4,
      ...(typeof raw.prototypeId === 'string' ? { prototypeId: raw.prototypeId } : {}),
      codexTrackId: typeof raw.codexTrackId === 'string' ? raw.codexTrackId : id,
      ...(typeof raw.notes === 'string' ? { notes: raw.notes } : {}),
    });
  }
  if (tracks.length === 0) problems.push('manifest has no playable tracks');
  return { manifest: { meta, tracks }, problems };
}

export interface SourceChoice {
  /** Global switch value. */
  mode: MusicSourceMode;
  /** Auto order, best first. Kinds left out are tried last, in default order. */
  order: readonly MusicSourceKind[];
  /** Per-track override by Codex ID. `auto` or a missing entry follows the global mode. */
  overrides?: Readonly<Record<string, MusicSourceMode>>;
  /** Sources known to be broken (failed to load), as `id:kind`. */
  broken?: ReadonlySet<string>;
  /**
   * Take picked per Codex row (`codexTrackId` -> entry id). `auto` or missing
   * lets the director rotate between every take of that row.
   */
  variants?: Readonly<Record<string, string>>;
}

export interface ResolvedSource {
  kind: MusicSourceKind;
  /** Path relative to the app base URL. */
  path: string;
  /** True when the asked-for source was missing and another one stands in. */
  fallback: boolean;
  /** What was asked for (after the per-track override). */
  wanted: MusicSourceMode;
}

/** Full fallback order: the configured order, then any kind it left out. */
export function normalizeOrder(order: readonly string[]): MusicSourceKind[] {
  const out: MusicSourceKind[] = [];
  for (const kind of order) if (isKind(kind) && !out.includes(kind)) out.push(kind);
  for (const kind of DEFAULT_SOURCE_ORDER) if (!out.includes(kind)) out.push(kind);
  return out;
}

export function availableSources(
  track: CodexTrack,
  broken?: ReadonlySet<string>,
): MusicSourceKind[] {
  return MUSIC_SOURCE_KINDS.filter(
    (kind) => track.sources[kind] !== undefined && !broken?.has(`${track.id}:${kind}`),
  );
}

/**
 * Which file plays for a track. A forced source that is missing falls back
 * down the auto order (marked `fallback`), so a half-filled manifest still plays.
 */
export function resolveSource(
  track: CodexTrack,
  choice: SourceChoice,
  dirs: Readonly<Record<MusicSourceKind, string>> = DEFAULT_SOURCE_DIRS,
): ResolvedSource | null {
  const override = choice.overrides?.[track.id];
  const wanted: MusicSourceMode = override && override !== 'auto' ? override : choice.mode;
  const have = availableSources(track, choice.broken);
  if (have.length === 0) return null;
  const order = normalizeOrder(choice.order);
  const tryOrder = wanted === 'auto' ? order : [wanted, ...order.filter((k) => k !== wanted)];
  for (const kind of tryOrder) {
    const file = track.sources[kind];
    if (file === undefined || !have.includes(kind)) continue;
    return {
      kind,
      path: `${dirs[kind]}${file}`,
      fallback: wanted !== 'auto' && kind !== wanted,
      wanted,
    };
  }
  return null;
}

/** Director catalog: one `MusicTrack` per Codex track that has a playable source. */
export function toDirectorTracks(
  manifest: CodexManifest,
  choice: SourceChoice,
): { tracks: MusicTrack[]; sources: Map<string, ResolvedSource> } {
  const tracks: MusicTrack[] = [];
  const sources = new Map<string, ResolvedSource>();
  for (const track of manifest.tracks) {
    const pick = choice.variants?.[track.codexTrackId];
    if (pick && pick !== 'auto' && pick !== track.id) continue;
    const source = resolveSource(track, choice, manifest.meta.sourceDirs);
    if (!source) continue;
    sources.set(track.id, source);
    tracks.push({
      id: track.id,
      name: track.title,
      file: source.path,
      loop: true,
      context: track.tags,
      intensity: track.intensity,
      durationSec: track.loop.endSec,
      kind: track.theme,
      loopStartSec: track.loop.startSec,
      loopEndSec: track.loop.endSec,
    });
  }
  return { tracks, sources };
}

/** Codex rows that have more than one take, with their entry ids. */
export function variantGroups(manifest: CodexManifest): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const track of manifest.tracks) {
    const list = groups.get(track.codexTrackId) ?? [];
    list.push(track.id);
    groups.set(track.codexTrackId, list);
  }
  for (const [key, list] of groups) if (list.length < 2) groups.delete(key);
  return groups;
}

export interface MeterInfo {
  /** `6/8`, `3/4`, `4/4`, ... */
  meter: string;
  /** Compound meter (6/8, 9/8, 12/8): felt in dotted quarters. */
  compound: boolean;
  /** Felt pulse per minute: dotted quarters in compound time, else the counted beat. */
  pulseBpm: number;
  /** Plain words for the panel, e.g. `112 per dotted quarter (336 eighths)`. */
  tempoLabel: string;
}

/**
 * Meter and felt tempo. A compound meter (6, 9 or 12 eighths a bar) stores the
 * eighth-note tempo in `bpm` and is shown as dotted quarters (bpm / 3).
 * Without `meter`, 6, 9 or 12 counted beats a bar are read as eighths.
 */
export function meterInfo(track: Pick<CodexTrack, 'bpm' | 'beatsPerBar' | 'meter'>): MeterInfo {
  const parsed = track.meter ? METER.exec(track.meter) : null;
  const bpb = track.beatsPerBar;
  const unit = parsed ? Number(parsed[2]) : bpb % 3 === 0 && bpb > 3 ? 8 : 4;
  const count = parsed ? Number(parsed[1]) : bpb;
  const meter = `${count}/${unit}`;
  const compound = unit === 8 && count % 3 === 0 && count > 3;
  if (!(track.bpm > 0)) return { meter, compound, pulseBpm: 0, tempoLabel: 'BPM ?' };
  const round = (n: number) => Math.round(n * 10) / 10;
  if (compound) {
    const pulse = round(track.bpm / 3);
    return {
      meter,
      compound,
      pulseBpm: pulse,
      tempoLabel: `${pulse} per dotted quarter (${round(track.bpm)} eighths)`,
    };
  }
  return { meter, compound, pulseBpm: round(track.bpm), tempoLabel: `${round(track.bpm)} BPM` };
}

export interface LoopPosition {
  /** 1-based bar inside the loop body (or the intro, before loop start). */
  bar: number;
  /** 1-based beat inside the bar. */
  beat: number;
  /** Bars in the loop body. */
  bars: number;
  /** False while still in the intro, before loop start. */
  inLoop: boolean;
  /** Seconds left before the loop end (the seam). */
  toSeamSec: number;
}

/** Where `sec` (seconds into the file) sits, in bars and beats. Null when the BPM is unknown. */
export function loopPosition(track: CodexTrack, sec: number): LoopPosition | null {
  if (!(track.bpm > 0) || !Number.isFinite(sec)) return null;
  const beatSec = 60 / track.bpm;
  const { startSec, endSec } = track.loop;
  const inLoop = sec >= startSec;
  const from = inLoop ? startSec : 0;
  const beats = Math.max(0, (sec - from) / beatSec);
  const bpb = track.beatsPerBar;
  return {
    bar: Math.floor(beats / bpb) + 1,
    beat: Math.floor(beats % bpb) + 1,
    bars: Math.max(1, Math.round((endSec - startSec) / beatSec / bpb)),
    inLoop,
    toSeamSec: Math.max(0, endSec - sec),
  };
}

/** Where the seam test jumps to: `leadSec` before the loop end, never before loop start. */
export function seamJumpSec(track: CodexTrack, leadSec = 4): number {
  return Math.max(track.loop.startSec, track.loop.endSec - leadSec);
}
