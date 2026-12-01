import { describe, expect, it } from 'vitest';
import {
  addNote,
  MAX_NOTES,
  notesToJson,
  notesToMarkdown,
  parseNotes,
  removeNote,
  type ExploreNote,
} from '../../src/core/world/explore-notes';

function note(id: string, extra: Partial<ExploreNote> = {}): ExploreNote {
  return {
    id,
    at: '2026-12-01T17:00:00.000Z',
    text: `note ${id}`,
    locationId: 'goldmere',
    locationName: 'Goldmere',
    locationClass: 'capital',
    worldSeed: 1234,
    chunk: '0:3:4',
    pos: { x: 12.5, z: -4, yaw: 1.2 },
    tile: { x: 40.25, y: 61.5 },
    ...extra,
  };
}

describe('explore notes', () => {
  it('round-trips through storage and drops junk', () => {
    const list = [note('a'), note('b', { thumb: 'data:image/jpeg;base64,AAAA' })];
    const raw = JSON.stringify([...list, { id: '' }, 42, null]);
    expect(parseNotes(raw)).toEqual(list);
    expect(parseNotes('not json')).toEqual([]);
    expect(parseNotes(null)).toEqual([]);
    expect(parseNotes('{"a":1}')).toEqual([]);
  });

  it('refuses thumbnails that are not images', () => {
    const [parsed] = parseNotes(JSON.stringify([note('a', { thumb: 'javascript:alert(1)' })]));
    expect(parsed?.thumb).toBeUndefined();
  });

  it('adds newest last, replaces by id, trims the oldest, and deletes', () => {
    let list: ExploreNote[] = [];
    for (let i = 0; i < MAX_NOTES + 5; i++) list = addNote(list, note(String(i)));
    expect(list).toHaveLength(MAX_NOTES);
    expect(list[0]!.id).toBe('5');
    list = addNote(list, note('5', { text: 'edited' }));
    expect(list.at(-1)!.text).toBe('edited');
    expect(list.filter((n) => n.id === '5')).toHaveLength(1);
    expect(removeNote(list, '5').some((n) => n.id === '5')).toBe(false);
  });

  it('exports JSON without thumbnails unless asked', () => {
    const list = [note('a', { thumb: 'data:image/jpeg;base64,AAAA' })];
    const lean = JSON.parse(notesToJson(list));
    expect(lean.type).toBe('trailbound.explore-notes');
    expect(lean.notes[0].thumb).toBeUndefined();
    expect(lean.notes[0].locationId).toBe('goldmere');
    expect(JSON.parse(notesToJson(list, true)).notes[0].thumb).toContain('data:image/');
  });

  it('exports Markdown grouped by place with seed, chunk and position', () => {
    const md = notesToMarkdown([
      note('a'),
      note('b', { locationId: 'ashby', locationName: 'Ashby', locationClass: 'village' }),
      note('c', { text: 'two\nlines' }),
    ]);
    expect(md).toContain('## Goldmere (capital)');
    expect(md).toContain('## Ashby (village)');
    expect(md).toContain('Seed 1234 · chunk 0:3:4');
    expect(md).toContain('tile 40.3, 61.5');
    expect(md.indexOf('note a')).toBeLessThan(md.indexOf('two'));
    expect(md.indexOf('two\n  lines')).toBeGreaterThan(md.indexOf('## Goldmere'));
    expect(notesToMarkdown([])).toContain('No notes yet');
  });
});
