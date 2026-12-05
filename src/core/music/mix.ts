/**
 * Mix buses: music, ambience, SFX, voice. Pure numbers; the audio layer applies
 * them. A bus's gain is its level, times mute/solo, times ducking. Ducking pulls
 * the music bus down while a chore (a camp minigame) is running so its cues sit
 * on top; the amount is tunable (proposal: -6 dB).
 */

export const MIX_BUSES = ['music', 'ambience', 'sfx', 'voice'] as const;
export type MixBus = (typeof MIX_BUSES)[number];

export interface BusState {
  /** 0..1 trim on top of the player's own volume settings. */
  level: number;
  mute: boolean;
  solo: boolean;
}

export interface MixState {
  buses: Record<MixBus, BusState>;
  ducking: {
    enabled: boolean;
    /** Negative dB applied to the music bus while ducked. */
    db: number;
  };
}

export const DEFAULT_DUCK_DB = -6;
export const DUCK_DB_MIN = -24;

export const DEFAULT_MIX: MixState = {
  buses: {
    music: { level: 1, mute: false, solo: false },
    ambience: { level: 1, mute: false, solo: false },
    sfx: { level: 1, mute: false, solo: false },
    voice: { level: 1, mute: false, solo: false },
  },
  ducking: { enabled: true, db: DEFAULT_DUCK_DB },
};

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain);
}

/** Should the music duck right now? Chores are camp minigames. */
export function duckActive(mix: MixState, choreRunning: boolean): boolean {
  return mix.ducking.enabled && choreRunning && mix.ducking.db < 0;
}

/** dB the music bus is pulled down by now (0 when not ducking). */
export function duckDb(mix: MixState, choreRunning: boolean): number {
  return duckActive(mix, choreRunning) ? Math.max(DUCK_DB_MIN, mix.ducking.db) : 0;
}

/** Final 0..1 multiplier for a bus: level, then mute/solo, then ducking (music only). */
export function busGain(mix: MixState, bus: MixBus, choreRunning: boolean): number {
  const state = mix.buses[bus];
  const anySolo = MIX_BUSES.some((name) => mix.buses[name].solo);
  if (state.mute || (anySolo && !state.solo)) return 0;
  const level = Math.min(1, Math.max(0, state.level));
  const duck = bus === 'music' ? dbToGain(duckDb(mix, choreRunning)) : 1;
  return level * duck;
}
