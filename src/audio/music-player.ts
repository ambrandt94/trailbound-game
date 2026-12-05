/**
 * Plays the soundtrack and crossfades between tracks.
 *
 * Two kinds of voice, both routed through their own GainNode into one bus:
 * voices -> lowpass (indoor muffle) -> output (volume x bus gain) -> speakers.
 *
 * - **Buffer** voices decode the file and play it with an AudioBufferSourceNode
 *   whose loopStart/loopEnd are the manifest's loop points, so an intro plays
 *   once and the loop body repeats sample-accurately with no gap. Used for any
 *   track with an intro, and for whole-file loops up to `GAPLESS_MAX_SEC`.
 * - **Stream** voices are an HTMLAudioElement (a 340 s track does not become
 *   130 MB of decoded PCM). Used for long whole-file loops.
 *
 * Nothing is created before `unlock()`, which the first user gesture calls, so
 * the browser's autoplay rules are never fought. A track asked for before then
 * is kept and fades in once the context is running.
 */
import type { MusicTrack } from '../core/music/catalog';
import { fadeCurve, fadeDone, fadeGain, type Fade } from './crossfade';

/** Whole-file loops longer than this stream instead of decoding (memory). */
export const GAPLESS_MAX_SEC = 200;
/** Decoded buffers kept around (current, previous, and one spare). */
const BUFFER_CACHE = 3;

interface VoiceBase {
  track: MusicTrack;
  gain: GainNode;
  fade: Fade;
}

interface StreamVoice extends VoiceBase {
  kind: 'stream';
  el: HTMLAudioElement;
  node: MediaElementAudioSourceNode;
}

interface BufferVoice extends VoiceBase {
  kind: 'buffer';
  buffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  /** Audio-clock time the source started, and the file offset it started at. */
  startedAt: number;
  offset: number;
  /** Offset to start from once the buffer has decoded. */
  pendingOffset: number;
}

type Voice = StreamVoice | BufferVoice;

export interface PlayerLevel {
  id: string;
  /** Model gain from the fade curve. */
  gain: number;
  /** What the GainNode itself reports. */
  node: number;
  fading: boolean;
}

export interface MusicPlayerOptions {
  /** URL prefix the track file paths hang off, with a trailing slash. */
  base: string;
  /** A non-looping track reached its end. */
  onEnded?: (track: MusicTrack) => void;
  /** A track's file failed to load or decode. */
  onError?: (track: MusicTrack) => void;
  /** Seconds to fade in from silence, e.g. the first track after unlock. */
  fadeInSec?: number;
}

/** Loop points the buffer voice uses, or null for a plain whole-file loop. */
export function loopRegion(
  track: MusicTrack,
  bufferSec: number,
): { start: number; end: number } | null {
  if (!track.loop) return null;
  const start = Math.max(0, track.loopStartSec ?? 0);
  const end = Math.min(bufferSec, track.loopEndSec ?? bufferSec);
  if (!(end - start > 0.05)) return null;
  return { start, end };
}

/** Should this track decode to a buffer (gapless) rather than stream? */
export function wantsBuffer(track: MusicTrack): boolean {
  if (track.loopStartSec === undefined) return false;
  if (track.loopStartSec > 0.01) return true;
  return (track.loopEndSec ?? track.durationSec) <= GAPLESS_MAX_SEC;
}

/** Position in the file of a looping buffer voice `elapsed` seconds after it started at `offset`. */
export function bufferPosition(
  offset: number,
  elapsed: number,
  region: { start: number; end: number } | null,
  bufferSec: number,
): number {
  const raw = offset + Math.max(0, elapsed);
  if (region && raw >= region.end) {
    const len = region.end - region.start;
    return region.start + ((raw - region.start) % len);
  }
  if (!region && bufferSec > 0) return raw % bufferSec;
  return raw;
}

export class MusicPlayer {
  private ac: AudioContext | null = null;
  private bus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private output: GainNode | null = null;
  private readonly voices: Voice[] = [];
  private wanted: { track: MusicTrack; fadeSec: number; resume?: boolean } | null = null;
  private listening = false;
  private volume = 0.45;
  private busGain = 1;
  private on = true;
  private muffle = 0;
  private lastMuffle = -1;
  private readonly fadeInSec: number;
  /** Where each released track stopped (seconds into the file), to pick it up again. */
  private readonly stoppedAt = new Map<string, number>();
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();

  constructor(private readonly options: MusicPlayerOptions) {
    this.fadeInSec = options.fadeInSec ?? 1.5;
  }

  get unlocked(): boolean {
    return this.ac !== null && this.ac.state === 'running';
  }

  /** Track that is audible or fading in, newest first. */
  get currentId(): string | null {
    const newest = this.voices[this.voices.length - 1];
    return newest?.track.id ?? this.wanted?.track.id ?? null;
  }

  /**
   * Call from a user gesture. Creates the context on first use and resumes it
   * after the browser suspends it. Safe to call on every gesture.
   */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ac) {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return;
      this.init(new Ctx());
    }
    const ac = this.ac;
    if (!ac) return;
    const begin = () => {
      this.startWanted();
      // A voice the browser paused while it was suspended starts again.
      for (const voice of this.voices)
        if (voice.kind === 'stream' && voice.el.paused) void this.playEl(voice);
    };
    if (ac.state === 'running') begin();
    else void ac.resume().then(begin, () => undefined);
  }

  /** Hook the first-gesture unlock to the window. Idempotent. */
  listen(target: Window = window): void {
    if (this.listening) return;
    this.listening = true;
    const kick = () => this.unlock();
    for (const type of ['pointerdown', 'keydown', 'touchend'] as const) {
      target.addEventListener(type, kick, { passive: true });
    }
  }

  /**
   * Crossfade to `track` over `fadeSec` (the first track fades in over the default fade-in).
   * With `resume`, the track starts where it last stopped (or keeps going if it is still fading out).
   */
  play(track: MusicTrack, fadeSec: number, resume = false): void {
    if (
      this.voices.some(
        (voice) =>
          voice.track.id === track.id && voice.track.file === track.file && voice.fade.to === 1,
      )
    )
      return;
    if (resume && this.ac) {
      // Still fading out: turn it back up instead of starting it over.
      const fading = this.voices.find((voice) => voice.track.id === track.id);
      if (fading) {
        for (const voice of this.voices) if (voice !== fading) this.ramp(voice, 0, fadeSec);
        this.ramp(fading, 1, fadeSec);
        this.voices.splice(this.voices.indexOf(fading), 1);
        this.voices.push(fading);
        this.wanted = null;
        return;
      }
    }
    this.wanted = { track, fadeSec, resume };
    if (this.unlocked) this.startWanted();
  }

  /** Fade everything out. */
  stop(fadeSec: number): void {
    this.wanted = null;
    const ac = this.ac;
    if (!ac) return;
    for (const voice of this.voices) this.ramp(voice, 0, fadeSec);
  }

  setOn(value: boolean): void {
    this.on = value;
    this.apply();
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    this.apply();
  }

  /** Music bus multiplier from the mix (level, mute/solo, ducking), 0..1. */
  setBusGain(value: number): void {
    const next = Math.max(0, Math.min(1, value));
    if (Math.abs(next - this.busGain) < 1e-4) return;
    this.busGain = next;
    this.apply();
  }

  /** 0 = open, 1 = indoors (low-passed and quieter), like the old chiptune. */
  setMuffle(value: number): void {
    const next = Math.max(0, Math.min(1, value));
    if (Math.abs(next - this.lastMuffle) <= 0.01) return;
    this.lastMuffle = next;
    this.muffle = next;
    this.apply();
  }

  /** Call every update: frees voices whose fade-out is over. */
  tick(): void {
    const ac = this.ac;
    if (!ac) return;
    const now = ac.currentTime;
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const voice = this.voices[i];
      if (!voice) continue;
      if (voice.fade.to === 0 && fadeDone(voice.fade, now)) this.release(i);
    }
  }

  /** Seconds into the file of the newest voice, or null. */
  position(): number | null {
    const voice = this.newest();
    if (!voice) return null;
    return this.voicePosition(voice);
  }

  /** Is the newest voice playing from a decoded buffer (gapless loop)? */
  get gapless(): boolean {
    return this.newest()?.kind === 'buffer';
  }

  /** Jump the newest voice to `sec` seconds into its file. */
  seek(sec: number): void {
    const voice = this.newest();
    const ac = this.ac;
    if (!voice || !ac) return;
    if (voice.kind === 'stream') {
      seekEl(voice.el, sec);
      return;
    }
    if (!voice.buffer) {
      voice.pendingOffset = sec;
      return;
    }
    this.startSource(voice, Math.max(0, Math.min(voice.buffer.duration - 0.01, sec)));
  }

  /** Crossfade state of the newest voice coming in: 0..1 progress, or null when settled. */
  crossfade(): { from: string | null; to: string; progress: number; sec: number } | null {
    const ac = this.ac;
    const voice = this.newest();
    if (!ac || !voice || voice.fade.to !== 1) return null;
    if (fadeDone(voice.fade, ac.currentTime)) return null;
    const older = this.voices.filter((v) => v !== voice);
    const progress =
      voice.fade.dur > 0 ? Math.min(1, (ac.currentTime - voice.fade.start) / voice.fade.dur) : 1;
    return {
      from: older[older.length - 1]?.track.id ?? null,
      to: voice.track.id,
      progress,
      sec: voice.fade.dur,
    };
  }

  levels(): PlayerLevel[] {
    const ac = this.ac;
    if (!ac) return [];
    return this.voices.map((voice) => ({
      id: voice.track.id,
      gain: fadeGain(voice.fade, ac.currentTime),
      node: voice.gain.gain.value,
      fading: !fadeDone(voice.fade, ac.currentTime),
    }));
  }

  /** Master level the player applies right now (after volume, mute, muffle, bus gain). */
  get outputLevel(): number {
    return this.on ? this.volume * 0.9 * (1 - 0.45 * this.muffle) * this.busGain : 0;
  }

  get audioTime(): number | null {
    return this.ac?.currentTime ?? null;
  }

  private newest(): Voice | null {
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const voice = this.voices[i];
      if (voice && voice.fade.to === 1) return voice;
    }
    return this.voices[this.voices.length - 1] ?? null;
  }

  private voicePosition(voice: Voice): number | null {
    if (voice.kind === 'stream')
      return Number.isFinite(voice.el.currentTime) ? voice.el.currentTime : null;
    const ac = this.ac;
    if (!ac || !voice.buffer || !voice.source) return voice.pendingOffset;
    return bufferPosition(
      voice.offset,
      ac.currentTime - voice.startedAt,
      loopRegion(voice.track, voice.buffer.duration),
      voice.buffer.duration,
    );
  }

  private init(ac: AudioContext): void {
    this.ac = ac;
    const bus = ac.createGain();
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    const output = ac.createGain();
    bus.connect(filter);
    filter.connect(output);
    output.connect(ac.destination);
    this.bus = bus;
    this.filter = filter;
    this.output = output;
    this.apply(true);
  }

  private startWanted(): void {
    const want = this.wanted;
    const ac = this.ac;
    if (!want || !ac || ac.state !== 'running') return;
    this.wanted = null;
    const hasVoice = this.voices.some((voice) => voice.fade.to === 1);
    const fadeSec = hasVoice ? want.fadeSec : Math.max(want.fadeSec, this.fadeInSec);
    for (const voice of this.voices) this.ramp(voice, 0, fadeSec);
    const at = want.resume ? (this.stoppedAt.get(want.track.id) ?? 0) : 0;
    const voice = wantsBuffer(want.track)
      ? this.spawnBuffer(want.track, at)
      : this.spawnStream(want.track, at);
    if (!voice) return;
    voice.fade = { start: ac.currentTime, dur: fadeSec, from: 0, to: 1 };
    this.schedule(voice);
  }

  private spawnStream(track: MusicTrack, at: number): StreamVoice | null {
    const ac = this.ac;
    const bus = this.bus;
    if (!ac || !bus) return null;
    const el = new Audio(`${this.options.base}${track.file}`);
    el.loop = track.loop;
    el.preload = 'auto';
    const node = ac.createMediaElementSource(el);
    const gain = ac.createGain();
    gain.gain.value = 0;
    node.connect(gain);
    gain.connect(bus);
    const voice: StreamVoice = {
      kind: 'stream',
      track,
      el,
      node,
      gain,
      fade: { start: ac.currentTime, dur: 0, from: 0, to: 0 },
    };
    el.addEventListener('ended', () => {
      if (!track.loop) this.options.onEnded?.(track);
    });
    el.addEventListener('error', () => this.options.onError?.(track), { once: true });
    this.voices.push(voice);
    if (at > 0) seekEl(el, at);
    void this.playEl(voice);
    return voice;
  }

  private spawnBuffer(track: MusicTrack, at: number): BufferVoice | null {
    const ac = this.ac;
    const bus = this.bus;
    if (!ac || !bus) return null;
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.connect(bus);
    const voice: BufferVoice = {
      kind: 'buffer',
      track,
      gain,
      fade: { start: ac.currentTime, dur: 0, from: 0, to: 0 },
      buffer: null,
      source: null,
      startedAt: 0,
      offset: 0,
      pendingOffset: at,
    };
    this.voices.push(voice);
    this.decode(track).then(
      (buffer) => {
        if (!this.voices.includes(voice)) return;
        voice.buffer = buffer;
        this.startSource(voice, Math.min(buffer.duration - 0.01, voice.pendingOffset));
      },
      () => {
        if (this.voices.includes(voice)) this.options.onError?.(track);
      },
    );
    return voice;
  }

  private decode(track: MusicTrack): Promise<AudioBuffer> {
    const ac = this.ac;
    const url = `${this.options.base}${track.file}`;
    const cached = this.buffers.get(url);
    if (cached) {
      // Refresh LRU order.
      this.buffers.delete(url);
      this.buffers.set(url, cached);
      return cached;
    }
    if (!ac) return Promise.reject(new Error('no audio context'));
    const job = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => ac.decodeAudioData(data));
    job.catch(() => this.buffers.delete(url));
    this.buffers.set(url, job);
    while (this.buffers.size > BUFFER_CACHE) {
      const oldest = this.buffers.keys().next().value;
      if (oldest === undefined) break;
      this.buffers.delete(oldest);
    }
    return job;
  }

  /** (Re)start a buffer voice's source at `offset` seconds into the file. */
  private startSource(voice: BufferVoice, offset: number): void {
    const ac = this.ac;
    const buffer = voice.buffer;
    if (!ac || !buffer) return;
    if (voice.source) {
      try {
        voice.source.onended = null;
        voice.source.stop();
      } catch {
        // Already stopped.
      }
      voice.source.disconnect();
    }
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const region = loopRegion(voice.track, buffer.duration);
    source.loop = voice.track.loop;
    if (region) {
      source.loopStart = region.start;
      source.loopEnd = region.end;
    }
    source.connect(voice.gain);
    source.onended = () => {
      if (!voice.track.loop && voice.source === source) this.options.onEnded?.(voice.track);
    };
    const when = ac.currentTime;
    source.start(when, Math.max(0, offset));
    voice.source = source;
    voice.startedAt = when;
    voice.offset = Math.max(0, offset);
  }

  private async playEl(voice: StreamVoice): Promise<void> {
    try {
      await voice.el.play();
    } catch {
      // Blocked or interrupted: the next gesture calls unlock() and retries.
    }
  }

  /** Re-aim a voice at `to` from wherever its gain is now. */
  private ramp(voice: Voice, to: number, sec: number): void {
    const ac = this.ac;
    if (!ac) return;
    const now = ac.currentTime;
    voice.fade = { start: now, dur: sec, from: fadeGain(voice.fade, now), to };
    this.schedule(voice);
  }

  private schedule(voice: Voice): void {
    const ac = this.ac;
    if (!ac) return;
    const { fade } = voice;
    const param = voice.gain.gain;
    param.cancelScheduledValues(fade.start);
    param.setValueAtTime(fade.from, fade.start);
    if (fade.dur <= 0) param.setValueAtTime(fade.to, fade.start);
    else param.setValueCurveAtTime(fadeCurve(fade), fade.start, fade.dur);
  }

  private release(index: number): void {
    const [voice] = this.voices.splice(index, 1);
    if (!voice) return;
    const at = this.voicePosition(voice);
    if (at !== null && Number.isFinite(at)) this.stoppedAt.set(voice.track.id, at);
    if (voice.kind === 'stream') {
      voice.el.pause();
      voice.el.removeAttribute('src');
      voice.el.load();
      voice.node.disconnect();
    } else if (voice.source) {
      try {
        voice.source.onended = null;
        voice.source.stop();
      } catch {
        // Already stopped.
      }
      voice.source.disconnect();
    }
    voice.gain.disconnect();
  }

  private apply(now = false): void {
    const ac = this.ac;
    const filter = this.filter;
    const output = this.output;
    if (!ac || !filter || !output) return;
    const t = ac.currentTime;
    const tc = now ? 0.001 : 0.35;
    filter.frequency.setTargetAtTime(18000 * Math.pow(500 / 18000, this.muffle), t, tc);
    filter.Q.setTargetAtTime(0.7 + this.muffle * 2.5, t, tc);
    output.gain.setTargetAtTime(this.outputLevel, t, now ? 0.001 : 0.2);
  }
}

/** Jump to `sec` once the element knows its duration (setting it earlier is ignored by some browsers). */
function seekEl(el: HTMLAudioElement, sec: number): void {
  const go = () => {
    const end = Number.isFinite(el.duration) ? el.duration : Infinity;
    if (sec < end - 0.25) el.currentTime = sec;
  };
  if (el.readyState >= 1) go();
  else el.addEventListener('loadedmetadata', go, { once: true });
}
