import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { defaultPlayerAvatar } from '../../src/core/people/avatar';
import {
  FALLBACK_RACE,
  FORGE_RACES,
  LEGACY_RACE_MAP,
  canonicalRaceId,
  canonicalizeAvatar,
  canonicalizeProfileEntry,
  isForgeRace,
  mapRaceWeights,
} from '../../src/core/people/races';

test('the spawn catalog is exactly the Character Forge v2 races', () => {
  const profile = JSON.parse(readFileSync('content/characters/trailbound.json', 'utf8')) as {
    defaults: { races: Record<string, number> };
  };
  expect(new Set(Object.keys(profile.defaults.races))).toEqual(new Set(FORGE_RACES));
  expect(FORGE_RACES).toHaveLength(17);
  expect(profile.defaults.races.wood_elf).toBe(2.5);
  expect(profile.defaults.races).not.toHaveProperty('elf');
  expect(profile.defaults.races).not.toHaveProperty('djinn');
  expect(profile.defaults.races).not.toHaveProperty('elder');
  expect(profile.defaults.races).not.toHaveProperty('thug');
});

test('legacy ids map, kit ids stay, and unknown ids fall back to human', () => {
  expect(LEGACY_RACE_MAP).toEqual({
    elf: 'wood_elf',
    djinn: 'human',
    elder: 'human',
    thug: 'human',
  });
  expect(canonicalRaceId('elf')).toBe('wood_elf');
  expect(canonicalRaceId('djinn')).toBe('human');
  expect(canonicalRaceId('pixie')).toBe('pixie');
  expect(canonicalRaceId('plate/custom')).toBe('plate/custom');
  expect(canonicalRaceId('not_a_race')).toBe(FALLBACK_RACE);
  expect(isForgeRace('wood_elf')).toBe(true);
  expect(isForgeRace('elf')).toBe(false);
});

test('profile weights merge onto canonical ids and avatars keep their recipe', () => {
  const races = { elf: 1.4, wood_elf: 1.1, djinn: 0.5, human: 3 };
  expect(mapRaceWeights(races)).toEqual({ wood_elf: 2.5, human: 3.5 });
  const already = { human: 1, orc: 2 };
  expect(mapRaceWeights(already)).toBe(already);

  const entry = {
    ages: { adult: 1 } as const,
    races: { elf: 1, djinn: 1 },
    excludeRaces: ['thug', 'elf'],
  };
  const next = canonicalizeProfileEntry(entry);
  expect(next.races).toEqual({ wood_elf: 1, human: 1 });
  expect(next.excludeRaces).toEqual(['human', 'wood_elf']);

  const recipe = { format: 'cf.character', v: 2, race: 'djinn' };
  const avatar = canonicalizeAvatar({
    ...defaultPlayerAvatar('Mara'),
    race: 'djinn',
    profileEntry: { ages: { adult: 1 }, races: { djinn: 1 } },
    recipe,
  });
  expect(avatar.race).toBe('human');
  expect(avatar.profileEntry.races).toEqual({ human: 1 });
  expect(avatar.recipe).toBe(recipe);
  expect(avatar.recipe).toEqual({ format: 'cf.character', v: 2, race: 'djinn' });
});
