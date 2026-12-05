import { parseMusicManifest, type MusicTrack } from '../core/music/catalog';
import { DEFAULT_MUSIC_CONTEXT, type MusicContext } from '../core/music/context';
import {
  applyForce,
  contextLabel,
  DEFAULT_MUSIC_DEBUG_SETTINGS,
  hasForce,
  migrateMusicDebugSettings,
  NO_FORCE,
  THEME_LABELS,
  themeLabel,
  type MusicDebugSettings,
  type MusicDebugView,
  type MusicForce,
  type MusicStateName,
} from '../core/music/debug-view';
import { MusicDirector, type MusicDecision } from '../core/music/director';
import {
  availableSources,
  CODEX_MANIFEST_PATH,
  loopPosition,
  meterInfo,
  parseCodexManifest,
  resolveSource,
  seamJumpSec,
  toDirectorTracks,
  variantGroups,
  type CodexManifest,
  type CodexTrack,
  type ResolvedSource,
  type SourceChoice,
} from '../core/music/manifest';
import { busGain, duckActive, duckDb, MIX_BUSES, type MixBus } from '../core/music/mix';
import { MUSIC_RULES, type MusicRules } from '../core/music/rules';
import { contextKey, pickTrack, sceneClass, scoreTracks } from '../core/music/select';
import { dayBand, tuOfDay } from '../core/sim/time';
import { music as chiptune } from '../audio/music';
import { MusicPlayer } from '../audio/music-player';

export interface MusicOverlays {
  timeOfDay: string | null;
  weather: string | null;
  danger: string | null;
}

export interface MusicSource {
  /** Current context, or null while booting. Called a few times a second. */
  context(): MusicContext | null;
  /** Indoors: low-pass the music. */
  indoors(): boolean;
  /** 0..1 music volume with the master level folded in. */
  volume(): number;
  /** Debug panel only: time of day, weather, danger. Null fields are not simulated yet. */
  overlays?(): MusicOverlays;
  /** Id of the open minigame (a chore), or null. */
  chore?(): string | null;
  /** City district under the party, once cities have them. */
  district?(): string | null;
}

export interface MusicLogEntry {
  at: number;
  event: 'decision' | 'unlock' | 'manifest' | 'source' | 'debug';
  detail: string;
}

/** Overlays the game simulates today: time of day only (weather and danger come later). */
export function musicOverlays(clockHours: number): MusicOverlays {
  return { timeOfDay: dayBand(tuOfDay(clockHours)), weather: null, danger: null };
}

/** How often the context is read. The director's holds are seconds, so 4 Hz is plenty. */
const POLL_SEC = 0.25;
/** Buses with something routed through them today. */
const ROUTED: Record<MixBus, boolean> = { music: true, ambience: false, sfx: true, voice: false };

/**
 * Wires the game to the soundtrack: reads the context, asks the director
 * when to change, and tells the player to crossfade. Owns the `__tbMusic`
 * hook and the music debug panel's controls.
 */
export class MusicConductor {
  private director: MusicDirector | null = null;
  private player: MusicPlayer | null = null;
  private manifest: CodexManifest | null = null;
  private catalog: readonly MusicTrack[] = [];
  private sources = new Map<string, ResolvedSource>();
  private readonly broken = new Set<string>();
  private problems: string[] = [];
  private manifestPath = '';
  private lastPoll = -Infinity;
  private forced: MusicContext | null = null;
  private force: MusicForce = { ...NO_FORCE };
  private settings: MusicDebugSettings = migrateMusicDebugSettings(DEFAULT_MUSIC_DEBUG_SETTINGS);
  private current: MusicContext | null = null;
  private live: MusicContext | null = null;
  private pinnedPlaying: string | null = null;
  private lastReason: string | null = null;
  private fallback = false;
  private clock: () => number = () => performance.now() / 1000;
  private readonly log: MusicLogEntry[] = [];

  constructor(
    private readonly source: MusicSource,
    private readonly baseUrl: string,
    private readonly rules: MusicRules = MUSIC_RULES,
  ) {}

  /**
   * Fetch the Codex manifest (`content/audio/music-manifest.json`). If it is
   * missing or empty, the old music-sync manifest is tried, then the chiptune
   * loop, so there is never silence.
   */
  async load(fetchImpl: typeof fetch = globalThis.fetch): Promise<void> {
    let tracks: readonly MusicTrack[] = [];
    try {
      this.manifestPath = CODEX_MANIFEST_PATH;
      const response = await fetchImpl(`${this.baseUrl}${CODEX_MANIFEST_PATH}`);
      if (!response.ok) throw new Error(`music manifest ${response.status}`);
      const { manifest, problems } = parseCodexManifest(await response.json());
      this.problems = problems;
      this.manifest = manifest;
      tracks = this.rebuildCatalog();
    } catch (error) {
      this.problems = [error instanceof Error ? error.message : String(error)];
      this.manifest = null;
    }
    if (tracks.length === 0) tracks = await this.loadLegacy(fetchImpl);
    this.catalog = tracks;
    this.record('manifest', `${tracks.length} tracks, ${this.problems.length} problems`);
    if (tracks.length === 0) {
      this.fallback = true;
      chiptune.start();
      return;
    }
    this.director = new MusicDirector(tracks, {
      rules: this.rules,
      timing: { crossfadeSec: this.settings.crossfadeSec },
    });
    this.player = new MusicPlayer({
      base: this.manifest ? this.baseUrl : `${this.baseUrl}assets/audio/music/`,
      fadeInSec: this.rules.timing.fadeInSec,
      onEnded: () => this.director?.trackEnded(),
      onError: (track) => this.sourceFailed(track.id),
    });
    this.player.listen();
  }

  private async loadLegacy(fetchImpl: typeof fetch): Promise<readonly MusicTrack[]> {
    this.manifest = null;
    this.manifestPath = 'assets/audio/music/manifest.json';
    try {
      const response = await fetchImpl(`${this.baseUrl}${this.manifestPath}`);
      if (!response.ok) throw new Error(`legacy manifest ${response.status}`);
      const { catalog, problems } = parseMusicManifest(await response.json());
      this.problems.push(...problems);
      return catalog.tracks;
    } catch (error) {
      this.problems.push(error instanceof Error ? error.message : String(error));
      return [];
    }
  }

  private choice(): SourceChoice {
    return {
      mode: this.settings.sourceMode,
      order: this.settings.sourceOrder,
      overrides: this.settings.trackOverrides,
      broken: this.broken,
      variants: this.settings.variants,
    };
  }

  /** Re-resolve every track's file from the source settings. */
  private rebuildCatalog(): MusicTrack[] {
    if (!this.manifest) return [...this.catalog];
    const { tracks, sources } = toDirectorTracks(this.manifest, this.choice());
    this.sources = sources;
    this.catalog = tracks;
    this.director?.setTracks(tracks);
    return tracks;
  }

  /** A file failed: mark that source broken and fall back to the next one. */
  private sourceFailed(id: string): void {
    const kind = this.sources.get(id)?.kind;
    if (!kind) return;
    this.broken.add(`${id}:${kind}`);
    this.problems.push(`${id}: ${kind} file failed to load, falling back`);
    this.record('source', `${id} ${kind} failed`);
    this.refreshPlaying();
  }

  /** After a source or take change, swap the playing file if it changed. */
  private refreshPlaying(): void {
    this.rebuildCatalog();
    const playing = this.director?.playing;
    if (!playing || !this.player) return;
    const next = this.catalog.find((track) => track.id === playing.id);
    if (!next) {
      // Its take was deselected: let the director choose again.
      this.director?.trackEnded();
      this.settleNow();
      return;
    }
    if (next.file !== playing.file) this.player.play(next, this.settings.crossfadeSec);
  }

  /** Call every frame with the real time passing since the last call. */
  tick(): void {
    const now = this.clock();
    if (now - this.lastPoll < POLL_SEC) {
      this.player?.tick();
      return;
    }
    this.lastPoll = now;
    const volume = this.source.volume();
    const live = this.source.context();
    this.live = live;
    const chore = (live?.minigame ?? false) || (this.source.chore?.() ?? null) !== null;
    if (this.fallback) {
      chiptune.setVolume(volume * busGain(this.settings.mix, 'music', chore));
      chiptune.setMuffle(this.source.indoors() ? 1 : 0);
      return;
    }
    const player = this.player;
    const director = this.director;
    if (!player || !director) return;
    player.setVolume(volume);
    player.setBusGain(busGain(this.settings.mix, 'music', chore));
    player.setMuffle(this.source.indoors() ? 1 : 0);
    player.tick();
    const base = this.forced ?? live;
    if (!base) return;
    const ctx = hasForce(this.force) ? applyForce(base, this.force) : base;
    this.current = ctx;
    if (this.force.track) {
      this.playPinned(this.force.track);
      return;
    }
    this.pinnedPlaying = null;
    const decision = director.update(ctx, now);
    if (decision) this.apply(decision, now);
  }

  private playPinned(id: string): void {
    const track = this.catalog.find((t) => t.id === id);
    if (!track || !this.player) return;
    if (this.pinnedPlaying === `${id}|${track.file}`) return;
    this.pinnedPlaying = `${id}|${track.file}`;
    this.player.play(track, this.settings.crossfadeSec);
    this.lastReason = 'pinned';
    this.record('debug', `pinned -> ${id}`);
  }

  /** Context to settle on now: the pinned or live one, with the panel's forces laid over it. */
  private settleContext(): MusicContext | null {
    const base = this.forced ?? this.source.context();
    if (!base) return null;
    return hasForce(this.force) ? applyForce(base, this.force) : base;
  }

  private settleNow(): void {
    const ctx = this.settleContext();
    const now = this.clock();
    const decision = ctx ? this.director?.settle(ctx, now) : null;
    if (decision) this.apply(decision, now);
  }

  private apply(decision: MusicDecision, now: number): void {
    this.player?.play(decision.track, decision.fadeSec, decision.resume ?? false);
    this.lastReason = decision.reason;
    this.record(
      'decision',
      `${decision.reason} -> ${decision.track.id} fade ${decision.fadeSec}s [${decision.key}]`,
      now,
    );
  }

  private record(event: MusicLogEntry['event'], detail: string, at = this.clock()): void {
    this.log.push({ at, event, detail });
    if (this.log.length > 200) this.log.shift();
  }

  /** SFX bus multiplier for the chore sounds (level, mute/solo). */
  sfxGain(): number {
    return busGain(this.settings.mix, 'sfx', false);
  }

  // ----- debug panel ------------------------------------------------------

  configure(next: MusicDebugSettings): void {
    const prev = this.settings;
    this.settings = migrateMusicDebugSettings(next);
    if (prev.crossfadeSec !== this.settings.crossfadeSec)
      this.director?.setTiming({ crossfadeSec: this.settings.crossfadeSec });
    const sourcesChanged =
      JSON.stringify([prev.sourceMode, prev.sourceOrder, prev.trackOverrides, prev.variants]) !==
      JSON.stringify([
        this.settings.sourceMode,
        this.settings.sourceOrder,
        this.settings.trackOverrides,
        this.settings.variants,
      ]);
    if (sourcesChanged && this.manifest) this.refreshPlaying();
  }

  setForce(next: MusicForce): void {
    const was = this.force;
    this.force = { ...next };
    this.lastPoll = -Infinity;
    if (was.track && !next.track) {
      // Hand back to the director at once.
      this.pinnedPlaying = null;
      this.director?.trackEnded();
    }
    this.record('debug', `force ${JSON.stringify(this.force)}`);
  }

  restart(): void {
    this.player?.unlock();
    this.player?.seek(0);
  }

  /** Move on to the next best track now. */
  skip(): void {
    if (this.force.track) return;
    this.director?.trackEnded();
    this.lastPoll = -Infinity;
    this.settleNow();
  }

  /** Jump to `leadSec` before the playing track's loop end, to hear the seam. */
  seam(leadSec = 4): void {
    const track = this.playingCodex();
    if (track) this.player?.seek(seamJumpSec(track, leadSec));
    else {
      const playing = this.playingTrack();
      if (playing) this.player?.seek(Math.max(0, playing.durationSec - leadSec));
    }
  }

  private playingTrack(): MusicTrack | null {
    const id = this.player?.currentId ?? null;
    return this.catalog.find((t) => t.id === id) ?? null;
  }

  private playingCodex(): CodexTrack | null {
    const id = this.player?.currentId ?? null;
    return this.manifest?.tracks.find((t) => t.id === id) ?? null;
  }

  view(): MusicDebugView {
    const ctx = this.current;
    const live = this.live;
    const cls = ctx ? sceneClass(ctx) : null;
    const choreId = this.source.chore?.() ?? null;
    const chore = (live?.minigame ?? false) || choreId !== null;
    const mix = this.settings.mix;
    const player = this.player;
    const codex = this.playingCodex();
    const playing = this.playingTrack();
    const resolved = codex ? this.sources.get(codex.id) : undefined;
    const pos = player?.position() ?? null;
    const crossfade = player?.crossfade() ?? null;
    const pending = this.director?.pending ?? null;
    let state: MusicStateName = 'playing';
    if (this.fallback) state = 'chiptune-fallback';
    else if (!this.director) state = 'loading';
    else if (!player?.unlocked) state = 'locked';
    else if (!playing) state = 'silent';
    else if (this.force.track) state = 'pinned';
    else if (crossfade) state = 'crossfading';
    else if (pending) state = 'holding';
    const now = this.clock();
    const timing = this.director?.timingNow ?? this.rules.timing;
    const pendingClass = pending?.key.split('|')[0] ?? null;
    const needSec =
      pendingClass !== null && pendingClass !== this.director?.playingClass
        ? timing.classHoldSec
        : timing.holdSec;
    const next =
      ctx && pending
        ? (pickTrack(this.catalog, ctx, { rules: this.rules })?.track.id ?? null)
        : null;
    const palettes = this.manifest?.meta.biomePalettes ?? {};
    const biomeId = ctx?.biome ?? null;
    const palette = biomeId !== null ? palettes[String(biomeId)] : undefined;
    const overlays = this.source.overlays?.() ?? { timeOfDay: null, weather: null, danger: null };
    const forced: string[] = [];
    if (this.forced) forced.push('context (console force)');
    if (this.force.theme) forced.push(`theme: ${THEME_LABELS[this.force.theme]}`);
    if (this.force.biome !== null) forced.push(`biome: ${this.force.biome}`);
    if (this.force.context !== null) forced.push(`context: ${this.force.context}`);
    if (this.force.track) forced.push(`track: ${this.force.track}`);
    const buses = {} as MusicDebugView['mix']['buses'];
    for (const bus of MIX_BUSES)
      buses[bus] = { ...mix.buses[bus], gain: busGain(mix, bus, chore), routed: ROUTED[bus] };
    const groups = this.manifest ? variantGroups(this.manifest) : new Map<string, string[]>();
    return {
      manifestPath: this.manifestPath,
      problems: [...this.problems],
      unlocked: player?.unlocked ?? false,
      now: playing
        ? {
            id: playing.id,
            codexTrackId: codex?.codexTrackId ?? playing.id,
            title: codex?.title ?? playing.name,
            theme: codex?.theme ?? playing.kind,
            source: resolved?.kind ?? null,
            wanted: resolved?.wanted ?? 'auto',
            fallback: resolved?.fallback ?? false,
            key: codex?.key ?? '?',
            bpm: codex?.bpm ?? 0,
            beatsPerBar: codex?.beatsPerBar ?? 4,
            meter: codex ? meterInfo(codex).meter : '4/4',
            tempoLabel: codex ? meterInfo(codex).tempoLabel : 'BPM ?',
            loop: codex ? { ...codex.loop } : { startSec: 0, endSec: playing.durationSec },
            positionSec: pos,
            position: codex && pos !== null ? loopPosition(codex, pos) : null,
            gapless: player?.gapless ?? false,
          }
        : null,
      state: {
        name: state,
        lastReason: this.lastReason,
        pending: pending ? { next, heldSec: Math.max(0, now - pending.since), needSec } : null,
        crossfade,
        pinned: this.force.track,
      },
      drivers: {
        theme: ctx && cls ? themeLabel(ctx, cls) : '—',
        sceneClass: cls,
        biome:
          biomeId !== null
            ? {
                id: biomeId,
                name: palette?.name ?? `biome ${biomeId}`,
                instruments: palette?.instruments ?? '',
              }
            : null,
        context: ctx ? contextLabel(ctx.place) : '—',
        district: this.source.district?.() ?? null,
        timeOfDay: overlays.timeOfDay,
        weather: overlays.weather,
        danger: overlays.danger,
        camp: ctx?.camp ?? false,
        chore: chore ? (choreId ?? 'minigame') : null,
        indoors: this.source.indoors(),
        forced,
      },
      mix: {
        buses,
        duck: {
          enabled: mix.ducking.enabled,
          db: mix.ducking.db,
          active: duckActive(mix, chore),
          appliedDb: duckDb(mix, chore),
        },
      },
      tracks: (this.manifest?.tracks ?? []).map((track) => {
        const pick = this.settings.variants[track.codexTrackId];
        const res = resolveSource(track, this.choice(), this.manifest?.meta.sourceDirs);
        return {
          id: track.id,
          codexTrackId: track.codexTrackId,
          title: track.title,
          theme: track.theme,
          sources: availableSources(track, this.broken),
          resolved: res?.kind ?? null,
          fallback: res?.fallback ?? false,
          override: this.settings.trackOverrides[track.id] ?? 'auto',
          excluded: pick !== undefined && pick !== 'auto' && pick !== track.id,
        };
      }),
      variantGroups: [...groups].map(([codexTrackId, ids]) => ({ codexTrackId, ids })),
      candidates: ctx
        ? scoreTracks(this.catalog, ctx, { rules: this.rules })
            .slice(0, 5)
            .map((e) => ({ id: e.track.id, score: Math.round(e.score * 100) / 100 }))
        : [],
      biomePalettes: Object.entries(palettes)
        .filter(([id]) => /^\d+$/.test(id))
        .map(([id, p]) => ({ id: Number(id), name: p.name })),
    };
  }

  /** `__tbMusic`, for tests and tuning. */
  debug() {
    return {
      get: () => ({
        track: this.director?.playing?.id ?? null,
        context: this.current,
        forced: this.forced !== null,
        sceneClass: this.current ? sceneClass(this.current) : null,
        key: this.current ? contextKey(this.current, this.rules) : null,
        candidates: this.director?.candidates ?? [],
        pending: this.director?.pending ?? null,
        unlocked: this.player?.unlocked ?? false,
        fallbackChiptune: this.fallback,
        levels: this.player?.levels() ?? [],
        outputLevel: this.player?.outputLevel ?? 0,
        audioTime: this.player?.audioTime ?? null,
        position: this.player?.position() ?? null,
        gapless: this.player?.gapless ?? false,
        problems: this.problems,
      }),
      /** Pin the context (merged over a default one). `force(null)` hands control back to the game. */
      force: (patch: Partial<MusicContext> | null) => {
        this.forced = patch ? { ...DEFAULT_MUSIC_CONTEXT, ...patch } : null;
        this.lastPoll = -Infinity;
      },
      /** Skip the holds and switch to whatever fits now. */
      settle: () => {
        const ctx = this.settleContext();
        const now = this.clock();
        const decision = ctx ? this.director?.settle(ctx, now) : null;
        if (decision) this.apply(decision, now);
        return decision?.track.id ?? null;
      },
      setTiming: (timing: Partial<MusicRules['timing']>) => this.director?.setTiming(timing),
      log: () => [...this.log],
      /** Replace the clock (seconds) so a test can run the holds without waiting. */
      useClock: (clock: (() => number) | null) => {
        this.clock = clock ?? (() => performance.now() / 1000);
      },
      unlock: () => this.player?.unlock(),
      setOn: (on: boolean) => this.player?.setOn(on),
      view: () => this.view(),
      seek: (sec: number) => this.player?.seek(sec),
      seam: (leadSec?: number) => this.seam(leadSec),
    };
  }
}
