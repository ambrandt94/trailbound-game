/**
 * Procedural camp-chore sound. Everything is built from WebAudio noise and
 * oscillators, so no sample files ship with it.
 *
 * Rules from the minigame boards (Quick camp chores):
 * - Diegetic first: the pot, the fire, the spoon, the bowl. No UI snaps,
 *   whooshes, or stingers.
 * - Short and layered: a quiet bed, one action sound per input, and a light
 *   success or fail that belongs to the scene.
 * - Built for repeat play: 3 to 5 takes of every action, never the same take
 *   twice in a row, with a little pitch and volume wobble.
 * - Fails are soft (a hiss, a dull clack), never a buzzer.
 *
 * Under Node (tests) there is no AudioContext and every call is a no-op.
 */

export type ChoreBed = 'stew' | 'bowl';
export type ChoreCue =
  'stir' | 'stir-miss' | 'stir-win' | 'stir-fail' | 'bite' | 'bite-miss' | 'bite-win' | 'bite-fail';

/** Takes per action. The boards ask for 3 to 5. */
export const CHORE_TAKES: Readonly<Record<ChoreCue, number>> = {
  stir: 4,
  'stir-miss': 3,
  'stir-win': 3,
  'stir-fail': 3,
  bite: 5,
  'bite-miss': 3,
  'bite-win': 3,
  'bite-fail': 3,
};

/** Pitch wobble, as a ratio either side of 1. */
export const PITCH_WOBBLE = 0.06;
/** Volume wobble, as a ratio either side of 1. */
export const GAIN_WOBBLE = 0.15;

/** Pick a take that is not the last one. `rand` is 0..1. */
export function pickTake(count: number, last: number, rand: number): number {
  if (count <= 1) return 0;
  const r = Math.min(0.999999, Math.max(0, rand));
  if (last < 0 || last >= count) return Math.floor(r * count);
  const pick = Math.floor(r * (count - 1));
  return pick >= last ? pick + 1 : pick;
}

/** A pitch or gain multiplier inside `1 ± spread`. */
export function wobble(spread: number, rand: number): number {
  const r = Math.min(1, Math.max(0, rand));
  return 1 + (r * 2 - 1) * spread;
}

type Rand = () => number;

interface Shot {
  ac: AudioContext;
  out: AudioNode;
  t: number;
  pitch: number;
  gain: number;
  take: number;
  /** 0..1, how far the chore has come. The stew thickens, the bowl empties. */
  progress: number;
}

let volumeSource: () => number = () => 0.8;

/** App wiring: master volume, 0..1. */
export function setChoreVolume(source: () => number): void {
  volumeSource = source;
}

export class ChoreSound {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private bedNodes: AudioScheduledSourceNode[] = [];
  private noise: AudioBuffer | null = null;
  private bed: ChoreBed | null = null;
  private nextCrackle = 0;
  private nextBubble = 0;
  private readonly last = new Map<ChoreCue, number>();

  constructor(private readonly rand: Rand = Math.random) {}

  /** Start the quiet bed for this chore. Safe to call when audio is unavailable. */
  startBed(kind: ChoreBed): void {
    const ac = this.context();
    if (!ac || !this.master) return;
    this.stopBed(0.05);
    this.bed = kind;
    const bedGain = ac.createGain();
    bedGain.gain.setValueAtTime(0, ac.currentTime);
    bedGain.gain.linearRampToValueAtTime(kind === 'stew' ? 0.5 : 0.32, ac.currentTime + 0.4);
    bedGain.connect(this.master);
    this.bedGain = bedGain;
    // Low fire breath under everything.
    const rumble = ac.createBufferSource();
    rumble.buffer = this.noiseBuffer(ac);
    rumble.loop = true;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 260;
    const lowGain = ac.createGain();
    lowGain.gain.value = 0.22;
    rumble.connect(low).connect(lowGain).connect(bedGain);
    rumble.start();
    this.bedNodes.push(rumble);
    this.nextCrackle = ac.currentTime + 0.1;
    this.nextBubble = ac.currentTime + 0.3;
  }

  /** Called every frame. Schedules crackles and bubbles a little ahead. */
  tick(progress = 0): void {
    const ac = this.ac;
    if (!ac || !this.bedGain || !this.bed) return;
    const ahead = ac.currentTime + 0.12;
    while (this.nextCrackle < ahead) {
      this.crackle(ac, this.bedGain, this.nextCrackle);
      this.nextCrackle += 0.06 + this.rand() * (this.bed === 'stew' ? 0.35 : 0.55);
    }
    if (this.bed === 'stew') {
      while (this.nextBubble < ahead) {
        this.bubble(ac, this.bedGain, this.nextBubble, 0.6, progress);
        // Thicker stew, slower and deeper bubbles.
        this.nextBubble += 0.22 + this.rand() * 0.4 + progress * 0.15;
      }
    }
  }

  stopBed(fade = 0.8): void {
    const ac = this.ac;
    const gain = this.bedGain;
    const nodes = this.bedNodes;
    this.bed = null;
    this.bedGain = null;
    this.bedNodes = [];
    if (!ac || !gain) return;
    const now = ac.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + fade);
    for (const node of nodes) {
      try {
        node.stop(now + fade + 0.05);
      } catch {
        // Already stopped.
      }
    }
  }

  play(cue: ChoreCue, progress = 0): void {
    const ac = this.context();
    if (!ac || !this.master) return;
    const take = pickTake(CHORE_TAKES[cue], this.last.get(cue) ?? -1, this.rand());
    this.last.set(cue, take);
    const shot: Shot = {
      ac,
      out: this.master,
      t: ac.currentTime + 0.005,
      pitch: wobble(PITCH_WOBBLE, this.rand()),
      gain: wobble(GAIN_WOBBLE, this.rand()),
      take,
      progress: Math.min(1, Math.max(0, progress)),
    };
    switch (cue) {
      case 'stir':
        return this.scrape(shot, 1);
      case 'stir-miss':
        return this.rimKnock(shot);
      case 'stir-win':
        return this.simmer(shot);
      case 'stir-fail':
        return this.hiss(shot);
      case 'bite':
        return shot.take % 2 === 0 ? this.slurp(shot) : this.crunch(shot);
      case 'bite-miss':
        return this.clink(shot);
      case 'bite-win':
        return this.bowlDown(shot);
      case 'bite-fail':
        return this.scrape({ ...shot, gain: shot.gain * 0.45 }, 1.6);
    }
  }

  dispose(): void {
    this.stopBed(0.1);
  }

  // ----- building blocks --------------------------------------------------

  private context(): AudioContext | null {
    if (this.ac) {
      if (this.master) this.master.gain.value = this.level();
      if (this.ac.state === 'suspended') void this.ac.resume().catch(() => undefined);
      return this.ac;
    }
    const Ctor =
      typeof globalThis !== 'undefined'
        ? ((globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
          (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!Ctor) return null;
    try {
      const ac = shared ?? new Ctor();
      shared = ac;
      const master = ac.createGain();
      master.gain.value = this.level();
      // A gentle top end keeps hundreds of plays easy on the ears.
      const soften = ac.createBiquadFilter();
      soften.type = 'lowpass';
      soften.frequency.value = 7000;
      master.connect(soften).connect(ac.destination);
      this.ac = ac;
      this.master = master;
      if (ac.state === 'suspended') void ac.resume().catch(() => undefined);
      return ac;
    } catch {
      return null;
    }
  }

  private level(): number {
    const v = volumeSource();
    return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.8)) * 0.55;
  }

  private noiseBuffer(ac: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const length = Math.floor(ac.sampleRate * 1.5);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  private noiseBurst(
    ac: AudioContext,
    out: AudioNode,
    t: number,
    dur: number,
    filter: BiquadFilterType,
    freq: number,
    q: number,
    peak: number,
    attack = 0.004,
  ): { filter: BiquadFilterNode; gain: GainNode } {
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuffer(ac);
    const f = ac.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, this.rand() * 1.2);
    src.stop(t + dur + 0.02);
    return { filter: f, gain: g };
  }

  private tone(
    ac: AudioContext,
    out: AudioNode,
    t: number,
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    peak: number,
  ): void {
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Fire crackle: a tiny bright tick. */
  private crackle(ac: AudioContext, out: AudioNode, t: number): void {
    const freq = 1800 + this.rand() * 2600;
    const peak = 0.05 + this.rand() * 0.12;
    this.noiseBurst(ac, out, t, 0.012 + this.rand() * 0.03, 'bandpass', freq, 1.4, peak, 0.001);
  }

  /** Pot bubble: a soft rising blip. */
  private bubble(
    ac: AudioContext,
    out: AudioNode,
    t: number,
    level: number,
    progress: number,
  ): void {
    const base = (240 - progress * 70) * (0.8 + this.rand() * 0.5);
    this.tone(ac, out, t, 'sine', base, base * 1.9, 0.06 + this.rand() * 0.04, 0.05 * level);
  }

  /**
   * Wooden spoon dragging on iron. Band-passed noise that sweeps a little,
   * with a faint ring from the pot wall. Heavier as the stew thickens.
   */
  private scrape(s: Shot, brightness: number): void {
    const { ac, out, t, pitch, gain, take, progress } = s;
    const centers = [950, 1150, 820, 1300];
    const center =
      (centers[take % centers.length] ?? 1000) * pitch * brightness * (1 - progress * 0.25);
    const dur = 0.16 + take * 0.02 + progress * 0.06;
    const burst = this.noiseBurst(ac, out, t, dur, 'bandpass', center, 3.2, 0.5 * gain, 0.02);
    burst.filter.frequency.linearRampToValueAtTime(center * 1.25, t + dur);
    // Grain: the spoon chatters a little on the iron.
    const lfo = ac.createOscillator();
    lfo.frequency.value = 26 + take * 5;
    const depth = ac.createGain();
    depth.gain.value = 0.18 * gain;
    lfo.connect(depth).connect(burst.gain.gain);
    lfo.start(t);
    lfo.stop(t + dur);
    // Iron ring, quiet. Lower when the pot is heavy.
    const ring = (1450 + take * 90) * pitch * brightness;
    this.tone(ac, out, t + 0.01, 'sine', ring, ring * 0.995, 0.22, 0.035 * gain);
    // Wood body.
    this.tone(ac, out, t, 'triangle', 190 * pitch, 150 * pitch, 0.07, 0.08 * gain);
  }

  /** A stir off the beat: the spoon knocks the rim. Dull, not a buzzer. */
  private rimKnock(s: Shot): void {
    const { ac, out, t, pitch, gain, take } = s;
    const f = [210, 240, 185][take % 3] ?? 210;
    this.tone(ac, out, t, 'triangle', f * pitch, f * 0.7 * pitch, 0.09, 0.16 * gain);
    this.noiseBurst(ac, out, t, 0.05, 'lowpass', 900, 0.7, 0.08 * gain, 0.002);
  }

  /** Success: the bubbling evens into a rich simmer. */
  private simmer(s: Shot): void {
    const { ac, out, t, gain, take } = s;
    const swell = this.noiseBurst(ac, out, t, 1.1, 'lowpass', 420, 0.8, 0.22 * gain, 0.25);
    swell.filter.frequency.linearRampToValueAtTime(300, t + 1.1);
    const count = 4 + (take % 2);
    for (let i = 0; i < count; i++) {
      const at = t + 0.08 + i * (0.12 + this.rand() * 0.08);
      this.bubble(ac, out, at, 1.2, 0.4);
    }
  }

  /** Fail: a dry hiss and a burnt pop from the bottom of the pot. */
  private hiss(s: Shot): void {
    const { ac, out, t, gain, pitch } = s;
    this.noiseBurst(ac, out, t, 0.7, 'highpass', 3200 * pitch, 0.6, 0.12 * gain, 0.03);
    this.tone(ac, out, t + 0.18, 'sine', 130 * pitch, 70, 0.09, 0.14 * gain);
    this.noiseBurst(ac, out, t + 0.18, 0.04, 'bandpass', 700, 1, 0.1 * gain, 0.001);
  }

  /** A slurp from the spoon: resonant noise sweeping up. */
  private slurp(s: Shot): void {
    const { ac, out, t, pitch, gain, take, progress } = s;
    const from = (420 + take * 40) * pitch;
    const dur = 0.2 + (take % 3) * 0.03;
    const burst = this.noiseBurst(ac, out, t, dur, 'bandpass', from, 7, 0.32 * gain, 0.03);
    burst.filter.frequency.exponentialRampToValueAtTime(from * (2.6 - progress * 0.5), t + dur);
    this.tone(ac, out, t + dur * 0.7, 'sine', 300 * pitch, 520 * pitch, 0.05, 0.05 * gain);
  }

  /** A crunch: a quick cluster of bright grains. */
  private crunch(s: Shot): void {
    const { ac, out, t, pitch, gain, take } = s;
    const grains = 3 + (take % 3);
    for (let i = 0; i < grains; i++) {
      const at = t + i * (0.018 + this.rand() * 0.03);
      const freq = (1400 + this.rand() * 1600) * pitch;
      this.noiseBurst(
        ac,
        out,
        at,
        0.025 + this.rand() * 0.02,
        'bandpass',
        freq,
        1.8,
        0.3 * gain,
        0.001,
      );
    }
    this.tone(ac, out, t, 'triangle', 160 * pitch, 110 * pitch, 0.08, 0.07 * gain);
  }

  /** A missed bite: the empty spoon clinks the rim. */
  private clink(s: Shot): void {
    const { ac, out, t, pitch, gain, take } = s;
    const base = [2300, 2550, 2150][take % 3] ?? 2300;
    this.tone(ac, out, t, 'sine', base * pitch, base * pitch, 0.12, 0.045 * gain);
    this.tone(ac, out, t, 'sine', base * 1.37 * pitch, base * 1.37 * pitch, 0.08, 0.025 * gain);
  }

  /** Success: the bowl set down on the board, a warm settle. */
  private bowlDown(s: Shot): void {
    const { ac, out, t, pitch, gain } = s;
    this.tone(ac, out, t, 'sine', 140 * pitch, 80 * pitch, 0.16, 0.22 * gain);
    this.noiseBurst(ac, out, t, 0.06, 'lowpass', 1200, 0.7, 0.12 * gain, 0.002);
    // Contented hum: soft and low, with a little vibrato.
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165 * pitch, t + 0.15);
    const vib = ac.createOscillator();
    vib.frequency.value = 5;
    const vibDepth = ac.createGain();
    vibDepth.gain.value = 3;
    vib.connect(vibDepth).connect(osc.frequency);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.15);
    g.gain.linearRampToValueAtTime(0.06 * gain, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    osc.connect(lp).connect(g).connect(out);
    osc.start(t + 0.15);
    vib.start(t + 0.15);
    osc.stop(t + 0.65);
    vib.stop(t + 0.65);
  }
}

let shared: AudioContext | null = null;
