import { describe, expect, test } from 'vitest';
import type { MusicTrack } from '../../src/core/music/catalog';
import { bufferPosition, loopRegion, wantsBuffer } from '../../src/audio/music-player';

const t = (patch: Partial<MusicTrack>): MusicTrack => ({
  id: 'x',
  name: 'x',
  file: 'x.ogg',
  loop: true,
  context: [],
  intensity: 0.4,
  durationSec: 100,
  kind: 'k',
  ...patch,
});

describe('gapless loop helpers', () => {
  test('tracks with an intro, or short whole-file loops, decode to a buffer', () => {
    expect(wantsBuffer(t({ loopStartSec: 7.2, loopEndSec: 100.8 }))).toBe(true);
    expect(wantsBuffer(t({ loopStartSec: 0, loopEndSec: 59 }))).toBe(true);
    expect(wantsBuffer(t({ loopStartSec: 0, loopEndSec: 342.6 }))).toBe(false);
    expect(wantsBuffer(t({}))).toBe(false);
  });

  test('loop region clamps to the buffer and rejects empty regions', () => {
    expect(loopRegion(t({ loopStartSec: 7.2, loopEndSec: 100.8 }), 100.8)).toEqual({
      start: 7.2,
      end: 100.8,
    });
    expect(loopRegion(t({ loopStartSec: 0, loopEndSec: 200 }), 99)).toEqual({ start: 0, end: 99 });
    expect(loopRegion(t({ loopStartSec: 5, loopEndSec: 5 }), 99)).toBe(null);
    expect(loopRegion(t({ loop: false, loopStartSec: 1, loopEndSec: 5 }), 99)).toBe(null);
  });

  test('position wraps inside the loop body, not back to the intro', () => {
    const region = { start: 7, end: 100 };
    expect(bufferPosition(0, 50, region, 100)).toBe(50);
    expect(bufferPosition(0, 100, region, 100)).toBe(7);
    expect(bufferPosition(96, 10, region, 100)).toBeCloseTo(13);
    expect(bufferPosition(0, 250, null, 100)).toBe(50);
  });
});
