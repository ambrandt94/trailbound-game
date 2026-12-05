import { afterEach, expect, test, vi } from 'vitest';
import {
  bindPeopleCommands,
  peopleAvailable,
  peopleCommands,
  peopleFocused,
  peopleOpen,
  peopleRows,
  peopleSelected,
  resetPeople,
  togglePeoplePanel,
} from '../../src/ui/people-state';

afterEach(() => {
  resetPeople();
  peopleOpen.value = false;
});

test('the panel only opens while a 3D area is up', () => {
  togglePeoplePanel();
  expect(peopleOpen.value).toBe(false);
  peopleAvailable.value = true;
  togglePeoplePanel();
  expect(peopleOpen.value).toBe(true);
  togglePeoplePanel();
  expect(peopleOpen.value).toBe(false);
});

test('bound commands reach the area scene; unbinding makes them harmless', () => {
  const select = vi.fn();
  const unfocus = vi.fn();
  const clear = vi.fn();
  bindPeopleCommands({ select, unfocus, clear });
  peopleCommands.select('wanderer-1');
  peopleCommands.unfocus();
  peopleCommands.clear();
  expect(select).toHaveBeenCalledWith('wanderer-1');
  expect(unfocus).toHaveBeenCalledOnce();
  expect(clear).toHaveBeenCalledOnce();
  bindPeopleCommands(null);
  peopleCommands.select('wanderer-1');
  expect(select).toHaveBeenCalledOnce();
});

test('leaving the area clears the list, the mark, and the camera pan', () => {
  peopleAvailable.value = true;
  peopleRows.value = [
    { id: 'a', name: 'Ada Scout', kind: 'traveler', dist: 5, inside: false, x: 1, z: 2 },
  ];
  peopleSelected.value = 'a';
  peopleFocused.value = true;
  resetPeople();
  expect(peopleAvailable.value).toBe(false);
  expect(peopleRows.value).toEqual([]);
  expect(peopleSelected.value).toBeNull();
  expect(peopleFocused.value).toBe(false);
});
