/**
 * Character Forge v2 race ids, plus a map for older saves and catalogs.
 * Nothing here imports the Forge runtime.
 *
 * The list matches the `race` enum in the vendored 2.7.8 recipe schema
 * (`public/vendor/character-forge/2.7.8/recipe.schema.json`).
 */
import type { PlayerAvatar, PlayerProfileEntry } from './avatar';

export const FALLBACK_RACE = 'human';

/** Built-in Character Forge 2.7.8 races, in schema order. */
export const FORGE_RACES = [
  'human',
  'wood_elf',
  'dark_elf',
  'great_elf',
  'mousefolk',
  'tiefling',
  'halfling',
  'gnome',
  'dwarf',
  'goliath',
  'firbolg',
  'orc',
  'goblin',
  'kobold',
  'imp',
  'pixie',
  'dragonborn',
] as const;

export type ForgeRaceId = (typeof FORGE_RACES)[number];

const FORGE_RACE_SET = new Set<string>(FORGE_RACES);

/**
 * v1 catalog ids that are not Character Forge races.
 * `elf` is the same people as Wood Elf. The others have no v2 body, so they
 * fall back to human.
 */
export const LEGACY_RACE_MAP = {
  elf: 'wood_elf',
  djinn: 'human',
  elder: 'human',
  thug: 'human',
} as const;

/** Kit-registered race ids (`namespace/id`) stay as written. */
const KIT_RACE = /^[a-z][a-z0-9_-]{1,31}\/[a-z0-9][a-z0-9_-]{0,47}$/;

export function isForgeRace(race: string): boolean {
  return FORGE_RACE_SET.has(race);
}

/** Map a saved or catalog race id onto a Forge race, or human if it is unknown. */
export function canonicalRaceId(race: string): string {
  if (FORGE_RACE_SET.has(race) || KIT_RACE.test(race)) return race;
  const mapped = LEGACY_RACE_MAP[race as keyof typeof LEGACY_RACE_MAP];
  return mapped ?? FALLBACK_RACE;
}

/** Merge weights onto canonical ids. Returns `races` when nothing changes. */
export function mapRaceWeights(
  races: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!races) return races;
  const next: Record<string, number> = {};
  let changed = false;
  for (const [id, weight] of Object.entries(races)) {
    const race = canonicalRaceId(id);
    if (race !== id) changed = true;
    next[race] = (next[race] ?? 0) + (typeof weight === 'number' ? weight : 0);
  }
  if (!changed) return races;
  return next;
}

export function canonicalizeProfileEntry(entry: PlayerProfileEntry): PlayerProfileEntry {
  const races = mapRaceWeights(entry.races);
  const excludeRaces = mapExcludeRaces(entry.excludeRaces);
  if (races === entry.races && excludeRaces === entry.excludeRaces) return entry;
  const next = { ...entry };
  if (races !== entry.races) next.races = races;
  if (excludeRaces !== entry.excludeRaces) next.excludeRaces = excludeRaces;
  return next;
}

/**
 * Rewrite the game-visible race (and profile weights) on a saved avatar.
 * The stored recipe and `legacyRecipe` stay verbatim; the runtime maps those
 * through the same table when it builds or migrates a look.
 */
export function canonicalizeAvatar(avatar: PlayerAvatar): PlayerAvatar {
  const race = canonicalRaceId(avatar.race);
  const profileEntry = canonicalizeProfileEntry(avatar.profileEntry);
  if (race === avatar.race && profileEntry === avatar.profileEntry) return avatar;
  return { ...avatar, race, profileEntry };
}

function mapExcludeRaces(ids: string[] | undefined): string[] | undefined {
  if (!ids) return ids;
  const seen = new Set<string>();
  const next: string[] = [];
  let changed = false;
  for (const id of ids) {
    const race = canonicalRaceId(id);
    if (race !== id) changed = true;
    if (seen.has(race)) {
      changed = true;
      continue;
    }
    seen.add(race);
    next.push(race);
  }
  return changed ? next : ids;
}
