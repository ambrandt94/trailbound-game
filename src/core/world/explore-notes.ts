/**
 * Dev feedback notes taken while exploring a location from World Gen's
 * location browser. Plain data, kept apart from game saves (the UI keeps
 * them in localStorage under their own key). This module only shapes,
 * validates and formats them; it does no I/O.
 */

export interface ExploreNote {
  id: string;
  /** ISO time the note was taken. */
  at: string;
  text: string;
  locationId: string;
  locationName: string;
  /** Settlement class, POI kind, … as the browser listed it. */
  locationClass: string;
  worldSeed: number;
  /** Chunk key (`face:i:j`) the location sits in. */
  chunk: string;
  /** Hero in area metres, and the matching chunk map tile. */
  pos: { x: number; z: number; yaw: number };
  tile: { x: number; y: number } | null;
  /** Small JPEG data URL of the view, when one could be taken. */
  thumb?: string;
}

/** Keep the store small: thumbnails are capped and the list is trimmed. */
export const MAX_NOTES = 200;
export const MAX_THUMB_CHARS = 60_000;

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

/** One stored note, or null when the value is not a note. */
export function parseNote(value: unknown): ExploreNote | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const id = str(v.id);
  const text = str(v.text);
  if (!id || !text) return null;
  const pos = (typeof v.pos === 'object' && v.pos !== null ? v.pos : {}) as Record<string, unknown>;
  const tile =
    typeof v.tile === 'object' && v.tile !== null ? (v.tile as Record<string, unknown>) : null;
  const note: ExploreNote = {
    id,
    at: str(v.at),
    text,
    locationId: str(v.locationId),
    locationName: str(v.locationName),
    locationClass: str(v.locationClass),
    worldSeed: num(v.worldSeed),
    chunk: str(v.chunk),
    pos: { x: num(pos.x), z: num(pos.z), yaw: num(pos.yaw) },
    tile: tile ? { x: num(tile.x), y: num(tile.y) } : null,
  };
  const thumb = str(v.thumb);
  if (thumb.startsWith('data:image/') && thumb.length <= MAX_THUMB_CHARS) note.thumb = thumb;
  return note;
}

/** Every valid note in a stored JSON string (bad input reads as none). */
export function parseNotes(raw: string | null | undefined): ExploreNote[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.map(parseNote).filter((n): n is ExploreNote => n !== null);
  } catch {
    return [];
  }
}

/** Add a note, newest last, trimming the oldest past `MAX_NOTES`. */
export function addNote(notes: readonly ExploreNote[], note: ExploreNote): ExploreNote[] {
  const next = [...notes.filter((n) => n.id !== note.id), note];
  return next.length > MAX_NOTES ? next.slice(next.length - MAX_NOTES) : next;
}

export function removeNote(notes: readonly ExploreNote[], id: string): ExploreNote[] {
  return notes.filter((n) => n.id !== id);
}

/** Export as JSON. Thumbnails stay out unless asked for (they are large). */
export function notesToJson(notes: readonly ExploreNote[], withThumbs = false): string {
  const rows = withThumbs ? notes : notes.map(({ thumb: _thumb, ...rest }) => rest);
  return JSON.stringify({ type: 'trailbound.explore-notes', version: 1, notes: rows }, null, 2);
}

function f1(v: number): string {
  return (Math.round(v * 10) / 10).toFixed(1);
}

/** Export as Markdown, grouped by location in first-note order. */
export function notesToMarkdown(notes: readonly ExploreNote[]): string {
  const lines: string[] = ['# Explore notes', ''];
  if (!notes.length) {
    lines.push('_No notes yet._', '');
    return lines.join('\n');
  }
  const groups = new Map<string, ExploreNote[]>();
  for (const n of notes) {
    const key = `${n.worldSeed}|${n.chunk}|${n.locationId}`;
    const list = groups.get(key);
    if (list) list.push(n);
    else groups.set(key, [n]);
  }
  for (const list of groups.values()) {
    const first = list[0]!;
    const cls = first.locationClass ? ` (${first.locationClass})` : '';
    lines.push(`## ${first.locationName || first.locationId}${cls}`);
    lines.push('');
    lines.push(
      `Seed ${first.worldSeed} · chunk ${first.chunk || '?'} · id \`${first.locationId}\``,
    );
    lines.push('');
    for (const n of list) {
      const area = `area ${f1(n.pos.x)}, ${f1(n.pos.z)} m`;
      const where = n.tile ? `tile ${f1(n.tile.x)}, ${f1(n.tile.y)} · ${area}` : area;
      const text = n.text.trim().replace(/\r?\n/g, '\n  ');
      lines.push(`- **${n.at || 'undated'}** (${where}): ${text}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
