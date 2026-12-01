/**
 * Dev "Explore here" state: the location browser's hop into a location's 3D
 * area, and the feedback notes taken there. Notes live in localStorage under
 * their own key, never in a save. World Gen (dev only) is the only caller.
 */
import { signal } from '@preact/signals';
import { addNote, parseNotes, removeNote, type ExploreNote } from '../core/world/explore-notes';

export interface ExploreView {
  /** loading: baking in the worker · booting: the 3D area is starting · live: walking. */
  state: 'loading' | 'booting' | 'live' | 'error';
  locationId: string;
  name: string;
  /** Settlement class or POI kind, for the bar and the notes. */
  cls: string;
  message: string;
}

/** The explore session (null while browsing). */
export const exploreView = signal<ExploreView | null>(null);
/** The note box is open over the area. */
export const exploreNoteOpen = signal(false);
/** The note just saved, for a short "Saved" flash. */
export const exploreNoteFlash = signal('');
/** Location browser: the notes list is open. */
export const exploreNotesOpen = signal(false);

export interface ExploreCommands {
  /** Hop into a location of the chunk on show. */
  explore(locationId: string): void;
  /** Leave the area for the browser, selection and filters as they were. */
  back(): void;
  openNote(): void;
  saveNote(text: string): void;
  cancelNote(): void;
}

export const exploreCommands: ExploreCommands = {
  explore() {},
  back() {},
  openNote() {},
  saveNote() {},
  cancelNote() {},
};

export function bindExplore(next: Partial<ExploreCommands>): void {
  Object.assign(exploreCommands, next);
}

export const NOTES_KEY = 'tb-dev-explore-notes';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): ExploreNote[] {
  return parseNotes(storage()?.getItem(NOTES_KEY));
}

export const exploreNotes = signal<ExploreNote[]>(load());

function store(next: ExploreNote[]): void {
  exploreNotes.value = next;
  const s = storage();
  if (!s) return;
  try {
    s.setItem(NOTES_KEY, JSON.stringify(next));
  } catch {
    // Full (thumbnails): keep the text, drop the pictures.
    const lean = next.map(({ thumb: _thumb, ...rest }) => rest);
    exploreNotes.value = lean;
    try {
      s.setItem(NOTES_KEY, JSON.stringify(lean));
    } catch {
      // Still full: the notes stay in memory for this session.
    }
  }
}

export function saveExploreNote(note: ExploreNote): void {
  store(addNote(exploreNotes.value, note));
}

export function deleteExploreNote(id: string): void {
  store(removeNote(exploreNotes.value, id));
}

export function clearExploreNotes(): void {
  store([]);
}

/** Re-read the store (another tab may have written). */
export function reloadExploreNotes(): void {
  exploreNotes.value = load();
}

/** The area's one-line prompt ("F open door · Goldmere"), shown on the explore bar. */
export const explorePrompt = signal('');
