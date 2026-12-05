import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { DEFAULT_MUSIC_CONTEXT } from '../../src/core/music/context';
import {
  CODEX_MANIFEST_PATH,
  inferTags,
  loopPosition,
  meterInfo,
  normalizeOrder,
  normalizeSourcePath,
  parseCodexManifest,
  resolveSource,
  seamJumpSec,
  toDirectorTracks,
  validateCodexManifest,
  variantGroups,
  type CodexTrack,
  type SourceChoice,
} from '../../src/core/music/manifest';
import { pickTrack } from '../../src/core/music/select';

const raw = JSON.parse(readFileSync(CODEX_MANIFEST_PATH, 'utf8')) as Record<string, unknown>;
const { manifest, problems } = parseCodexManifest(raw);
const AUTO: SourceChoice = { mode: 'auto', order: ['suno', 'sketch', 'prototype'] };

const track = (patch: Partial<CodexTrack>): CodexTrack => ({
  id: 'MUS-T-1',
  title: 'T',
  theme: 'Town',
  key: 'C major',
  bpm: 120,
  beatsPerBar: 4,
  loop: { startSec: 2, endSec: 10 },
  sources: { prototype: 'p.ogg' },
  tags: ['town'],
  intensity: 0.4,
  codexTrackId: 'MUS-T-1',
  ...patch,
});

describe('committed music manifest', () => {
  test('is valid and parses with no problems', () => {
    expect(validateCodexManifest(raw)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('seeds every music-sync prototype under a Codex id', () => {
    const legacy = JSON.parse(readFileSync('public/assets/audio/music/manifest.json', 'utf8')) as {
      tracks: { id: string; file: string }[];
    };
    const files = new Set(manifest.tracks.map((t) => t.sources.prototype).filter(Boolean));
    for (const t of legacy.tracks) expect(files.has(t.file)).toBe(true);
  });

  test('every listed file exists, is Ogg or MP3, and is under 10 MB', () => {
    for (const t of manifest.tracks) {
      for (const [kind, file] of Object.entries(t.sources)) {
        const path = `public/${manifest.meta.sourceDirs[kind as 'sketch']}${file}`;
        expect(existsSync(path), path).toBe(true);
        expect(statSync(path).size).toBeLessThan(10 * 1024 * 1024);
        const head = readFileSync(path).subarray(0, 4).toString('latin1');
        expect(['OggS', 'ID3\u0003', 'ID3\u0004'].some((m) => head.startsWith(m.slice(0, 4)))).toBe(
          true,
        );
      }
    }
  });

  test('the title row has takes A, B, C plus the prototype, and a take can be picked', () => {
    const groups = variantGroups(manifest);
    expect(groups.get('MUS-TTL-000')).toEqual([
      'MUS-TTL-000',
      'MUS-TTL-000-A',
      'MUS-TTL-000-B',
      'MUS-TTL-000-C',
      'MUS-TTL-000-D',
      'MUS-TTL-000-E',
      'MUS-TTL-000-F',
    ]);
    const picked = toDirectorTracks(manifest, {
      ...AUTO,
      variants: { 'MUS-TTL-000': 'MUS-TTL-000-B' },
    });
    const title = pickTrack(picked.tracks, { ...DEFAULT_MUSIC_CONTEXT, scene: 'title' });
    expect(title?.track.id).toBe('MUS-TTL-000-B');
    expect(title?.track.loopStartSec).toBeCloseTo(10.909, 3);
  });

  test('take C is tagged for the wagonwright / stable POI; take E is 6/8', () => {
    const byId = new Map(manifest.tracks.map((t) => [t.id, t]));
    expect(byId.get('MUS-TTL-000-C')?.context).toBe('POI: wagonwright / stable');
    const e = byId.get('MUS-TTL-000-E');
    expect(e && meterInfo(e)).toMatchObject({ meter: '6/8', compound: true, pulseBpm: 112 });
  });

  test('sketch credits ship next to the sketches', () => {
    expect(readFileSync('public/audio/music/sketch/CREDITS.md', 'utf8')).toMatch(/CC0/);
  });

  test('every playable track can be reached by the selector with tags', () => {
    for (const t of manifest.tracks) expect(t.tags.length).toBeGreaterThan(0);
  });

  test('biome palettes cover the game biome ids', () => {
    for (let id = 0; id <= 14; id++) expect(manifest.meta.biomePalettes[String(id)]).toBeDefined();
  });
});

describe('validation', () => {
  test('lists every problem, and the lenient parse skips only the bad track', () => {
    const bad = {
      _meta: { version: 1 },
      'MUS-OK': {
        title: 'ok',
        theme: 'Town',
        key: 'C',
        bpm: 90,
        beatsPerBar: 4,
        loop: { startSec: 0, endSec: 8 },
        sources: { sketch: 'ok.ogg' },
      },
      'MUS-BAD': {
        title: 'bad',
        theme: 'Town',
        key: 'C',
        bpm: 90,
        beatsPerBar: 0,
        loop: { startSec: 5, endSec: 4 },
        sources: { sketch: '../escape.ogg', tape: 'x.ogg' },
      },
    };
    const issues = validateCodexManifest(bad);
    expect(issues.join('\n')).toMatch(/beatsPerBar/);
    expect(issues.join('\n')).toMatch(/loop needs/);
    expect(issues.join('\n')).toMatch(/unknown source "tape"/);
    expect(issues.join('\n')).toMatch(/relative \.ogg/);
    const parsed = parseCodexManifest(bad);
    expect(parsed.manifest.tracks.map((t) => t.id)).toEqual(['MUS-OK']);
    expect(parsed.manifest.tracks[0]?.tags).toEqual(['town']);
  });

  test('a missing manifest is a problem, not a crash', () => {
    expect(parseCodexManifest(null).problems.length).toBeGreaterThan(0);
    expect(validateCodexManifest({})).toEqual(['manifest has no tracks']);
  });

  test('repo-root source paths are trimmed to the source folder', () => {
    expect(normalizeSourcePath('sketch', 'public/audio/music/sketch/A.ogg')).toBe('A.ogg');
    expect(normalizeSourcePath('sketch', 'A.ogg')).toBe('A.ogg');
  });

  test('tags are inferred from Codex words when an entry lists none', () => {
    expect(inferTags(['Title screen'])).toEqual(['title']);
    expect(inferTags(['Campfire'])).toEqual(['camp']);
    expect(inferTags(['MUS-NTR-GEN-NGT'])).toEqual(['travel-night']);
    expect(inferTags(['nothing'])).toEqual([]);
  });
});

describe('source resolution', () => {
  const full = track({ sources: { sketch: 's.ogg', suno: 'n.mp3', prototype: 'p.ogg' } });

  test('auto takes the first available source in the order', () => {
    expect(resolveSource(full, AUTO)?.kind).toBe('suno');
    expect(resolveSource(track({}), AUTO)?.kind).toBe('prototype');
    expect(resolveSource(full, { mode: 'auto', order: ['prototype'] })?.kind).toBe('prototype');
  });

  test('a forced missing source falls back and says so', () => {
    const r = resolveSource(track({}), { ...AUTO, mode: 'suno' });
    expect(r).toMatchObject({ kind: 'prototype', fallback: true, wanted: 'suno' });
    expect(r?.path).toBe('assets/audio/music/p.ogg');
  });

  test('per-track override beats the global mode', () => {
    const r = resolveSource(full, {
      ...AUTO,
      mode: 'prototype',
      overrides: { 'MUS-T-1': 'sketch' },
    });
    expect(r).toMatchObject({ kind: 'sketch', fallback: false });
    expect(r?.path).toBe('audio/music/sketch/s.ogg');
  });

  test('a broken source is skipped; no source left means no track', () => {
    const broken = new Set(['MUS-T-1:suno']);
    expect(resolveSource(full, { ...AUTO, broken })?.kind).toBe('sketch');
    expect(resolveSource(track({}), { ...AUTO, broken: new Set(['MUS-T-1:prototype']) })).toBe(
      null,
    );
  });

  test('order normalizes: unknown dropped, missing appended', () => {
    expect(normalizeOrder(['sketch', 'bogus', 'sketch'])).toEqual(['sketch', 'suno', 'prototype']);
  });
});

describe('meter', () => {
  test('compound meters show the dotted-quarter tempo', () => {
    expect(meterInfo({ bpm: 336, beatsPerBar: 6, meter: '6/8' }).tempoLabel).toBe(
      '112 per dotted quarter (336 eighths)',
    );
    // Derived without a meter field: 6, 9 or 12 counted beats are eighths.
    expect(meterInfo({ bpm: 360, beatsPerBar: 12 })).toMatchObject({
      meter: '12/8',
      pulseBpm: 120,
    });
    expect(meterInfo({ bpm: 100, beatsPerBar: 3 })).toMatchObject({
      meter: '3/4',
      compound: false,
      tempoLabel: '100 BPM',
    });
    expect(meterInfo({ bpm: 0, beatsPerBar: 4 }).tempoLabel).toBe('BPM ?');
  });

  test('a malformed meter is a validation problem', () => {
    const issues = validateCodexManifest({
      'MUS-X': {
        title: 'x',
        theme: 't',
        key: 'C',
        bpm: 90,
        beatsPerBar: 6,
        meter: 'six-eight',
        loop: { startSec: 0, endSec: 4 },
        sources: { sketch: 'x.ogg' },
      },
    });
    expect(issues.join('\n')).toMatch(/meter must look like 6\/8/);
  });
});

describe('loop position', () => {
  test('bars and beats count from loop start; intro counts from zero', () => {
    const t = track({ bpm: 120, beatsPerBar: 4, loop: { startSec: 2, endSec: 10 } });
    expect(loopPosition(t, 1)).toMatchObject({ inLoop: false, bar: 1, beat: 3 });
    expect(loopPosition(t, 2)).toMatchObject({ inLoop: true, bar: 1, beat: 1, bars: 4 });
    expect(loopPosition(t, 4.6)).toMatchObject({ bar: 2, beat: 2 });
    expect(loopPosition(t, 9)?.toSeamSec).toBeCloseTo(1);
    expect(loopPosition(track({ bpm: 0 }), 3)).toBe(null);
  });

  test('the seam jump lands 4 s before loop end, never before loop start', () => {
    expect(seamJumpSec(track({}))).toBe(6);
    expect(seamJumpSec(track({ loop: { startSec: 2, endSec: 4 } }))).toBe(2);
  });
});
