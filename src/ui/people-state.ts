import { signal } from '@preact/signals';
import type { AreaPersonRow } from '../core/area/area-npcs';

/**
 * The "Who is here" panel in 3D areas: the people the map put in this area.
 * Session only (not saved). The area scene fills the rows and binds the
 * handlers while it owns the renderer; the panel only reads and calls.
 */

/** A 3D area is up, so the panel (and its P key) means something. */
export const peopleAvailable = signal(false);
export const peopleOpen = signal(false);
export const peopleRows = signal<AreaPersonRow[]>([]);
/** The marked person's id, or null. */
export const peopleSelected = signal<string | null>(null);
/** The camera is panned to the marked person. */
export const peopleFocused = signal(false);

export interface PeopleCommands {
  /** Mark a person and pan the camera to them. */
  select(id: string): void;
  /** Camera back on the hero; the person stays marked. */
  unfocus(): void;
  /** Drop the mark and the camera pan. */
  clear(): void;
}

export const peopleCommands: PeopleCommands = {
  select() {
    return;
  },
  unfocus() {
    return;
  },
  clear() {
    return;
  },
};

export function bindPeopleCommands(next: PeopleCommands | null): void {
  peopleCommands.select = next?.select ?? (() => undefined);
  peopleCommands.unfocus = next?.unfocus ?? (() => undefined);
  peopleCommands.clear = next?.clear ?? (() => undefined);
}

/** Back to the closed, empty state when the 3D area goes away. */
export function resetPeople(): void {
  peopleAvailable.value = false;
  peopleRows.value = [];
  peopleSelected.value = null;
  peopleFocused.value = false;
  bindPeopleCommands(null);
}

export function togglePeoplePanel(): void {
  if (!peopleAvailable.value) return;
  peopleOpen.value = !peopleOpen.value;
}
