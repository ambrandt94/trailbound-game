import { describe, expect, test } from 'vitest';
import { DEFAULT_MUSIC_CONTEXT } from '../../src/core/music/context';
import {
  applyForce,
  contextLabel,
  DEFAULT_MUSIC_DEBUG_SETTINGS,
  migrateMusicDebugSettings,
  NO_FORCE,
} from '../../src/core/music/debug-view';
import { busGain, dbToGain, DEFAULT_MIX, duckDb, type MixState } from '../../src/core/music/mix';
import { sceneClass } from '../../src/core/music/select';

const mix = (patch: (m: MixState) => void): MixState => {
  const m = JSON.parse(JSON.stringify(DEFAULT_MIX)) as MixState;
  patch(m);
  return m;
};

describe('mix buses', () => {
  test('music ducks by the tunable amount only while a chore runs', () => {
    expect(busGain(DEFAULT_MIX, 'music', false)).toBe(1);
    expect(busGain(DEFAULT_MIX, 'music', true)).toBeCloseTo(dbToGain(-6));
    expect(busGain(DEFAULT_MIX, 'sfx', true)).toBe(1);
    const deeper = mix((m) => (m.ducking.db = -12));
    expect(duckDb(deeper, true)).toBe(-12);
    const off = mix((m) => (m.ducking.enabled = false));
    expect(busGain(off, 'music', true)).toBe(1);
  });

  test('mute silences a bus; solo silences the others', () => {
    expect(
      busGain(
        mix((m) => (m.buses.music.mute = true)),
        'music',
        false,
      ),
    ).toBe(0);
    const solo = mix((m) => (m.buses.sfx.solo = true));
    expect(busGain(solo, 'music', false)).toBe(0);
    expect(busGain(solo, 'sfx', false)).toBe(1);
  });

  test('level scales', () => {
    expect(
      busGain(
        mix((m) => (m.buses.music.level = 0.5)),
        'music',
        false,
      ),
    ).toBe(0.5);
  });
});

describe('debug settings migration', () => {
  test('garbage gives defaults; good fields survive bad neighbours', () => {
    expect(migrateMusicDebugSettings(null)).toEqual(DEFAULT_MUSIC_DEBUG_SETTINGS);
    const m = migrateMusicDebugSettings({
      sourceMode: 'sketch',
      sourceOrder: ['prototype'],
      trackOverrides: { A: 'suno', B: 'nope', C: 'auto' },
      variants: { 'MUS-TTL-000': 'MUS-TTL-000-A', X: 'auto' },
      crossfadeSec: 99,
      mix: { buses: { music: { level: 0.3, solo: true } }, ducking: { db: -9 } },
    });
    expect(m.sourceMode).toBe('sketch');
    expect(m.sourceOrder).toEqual(['prototype', 'suno', 'sketch']);
    expect(m.trackOverrides).toEqual({ A: 'suno' });
    expect(m.variants).toEqual({ 'MUS-TTL-000': 'MUS-TTL-000-A' });
    expect(m.crossfadeSec).toBe(12);
    expect(m.mix.buses.music).toEqual({ level: 0.3, mute: false, solo: true });
    expect(m.mix.ducking).toEqual({ enabled: true, db: -9 });
  });
});

describe('forces', () => {
  const live = { ...DEFAULT_MUSIC_CONTEXT, scene: 'map' as const, biome: 4 };

  test('no force leaves the context alone', () => {
    expect(applyForce(live, NO_FORCE)).toEqual(live);
  });

  test('each theme lands in its scene class', () => {
    const cls = (theme: (typeof NO_FORCE)['theme']) =>
      sceneClass(applyForce(live, { ...NO_FORCE, theme }));
    expect(cls('title')).toBe('title');
    expect(cls('camp')).toBe('camp');
    expect(cls('town')).toBe('town');
    expect(cls('minigame')).toBe('minigame');
    expect(cls('explore')).toBe('travel');
    expect(applyForce(live, { ...NO_FORCE, theme: 'night' }).night).toBe(true);
  });

  test('biome and context forces lift the title screen into play', () => {
    const title = { ...DEFAULT_MUSIC_CONTEXT, scene: 'title' as const };
    expect(applyForce(title, { ...NO_FORCE, biome: 12 })).toMatchObject({
      scene: 'map',
      biome: 12,
    });
    expect(applyForce(live, { ...NO_FORCE, context: 'wilderness' }).place).toBe(null);
    expect(applyForce(live, { ...NO_FORCE, context: 'cave' }).place).toBe('cave');
  });

  test('context labels', () => {
    expect(contextLabel(null)).toBe('wilderness');
    expect(contextLabel('city')).toBe('town (city)');
    expect(contextLabel('cave')).toBe('POI: cave');
  });
});
