/**
 * Character Forge look for each crowd member, from world data only.
 *
 * A member's look depends on the place's crowd block (`population.crowd`:
 * seed, role mix, culture, tier) and the member index. The same person in
 * the same town always gets the same race, body type, role, and recipe seed.
 * No engine calls here: `render/characters/crowd-bodies.ts` turns a look into
 * a recipe through `forge.ts`.
 */
import { CROWD_ROLES, crowdMemberSeed, type CrowdRole } from '../world/crowd-mix';
import type { SettlementTierId } from '../world/settlement-tiers';
import { FORGE_RACES, type ForgeRaceId } from './races';

export interface CrowdLookBlock {
  seed: number;
  mix?: ReadonlyArray<{ role: string; w: number }>;
  culture?: string | null;
  tier?: string | null;
}

export type CrowdAge = 'child' | 'young' | 'adult' | 'elder';
export type CrowdGender = 'm' | 'f' | 'n';
export type CrowdBodyType = 'masc' | 'fem' | 'neutral';

/** Character Forge 2.7.9 crowd roles (`CF.crowd.roles()`). */
export const CF_CROWD_ROLES = [
  'villager',
  'farmer',
  'laborer',
  'merchant',
  'innkeeper',
  'smith',
  'guard',
  'noble',
  'scholar',
  'mage',
  'ranger',
  'traveler',
  'beggar',
  'child',
] as const;
export type CfCrowdRole = (typeof CF_CROWD_ROLES)[number];

export const CROWD_AGES: readonly CrowdAge[] = ['child', 'young', 'adult', 'elder'];

export interface CrowdLook {
  /** Cache and atlas key. `crowdMemberSeed(block.seed, index)`, re-keyed when a dev override applies. */
  seed: number;
  /** Seed for `CF.recipeFromSeed`: the NPC id, `npc:<crowd seed>/<index>`. */
  npcId: string;
  /** Member index in the settlement crowd. */
  index: number;
  /** World crowd role (farmer, guard, …). */
  crowdRole: CrowdRole;
  /** Character Forge crowd role. `child` for every child. */
  role: CfCrowdRole;
  race: ForgeRaceId;
  gender: CrowdGender;
  bodyType: CrowdBodyType;
  age: CrowdAge;
  tier: SettlementTierId;
  /** 0..1. Tier base, a noble bump, and a small per-person spread. Pre-2.7.9 fallback only. */
  richness: number;
}

/** Dev overrides from the Crowd panel. */
export interface CrowdLookOverride {
  /** Force every member to this race. */
  race?: ForgeRaceId | null;
  /** Force every member to this age. */
  age?: CrowdAge | null;
  /** Member `i` gets race `FORGE_RACES[i % 17]`, so every race shows up. */
  allRaces?: boolean;
}

/**
 * Active crowd bodies per settlement tier. The census can be larger: the
 * crowd keeps the nearest `cap` members simulated and drawn and parks the rest.
 */
export const CROWD_CAP_BY_TIER: Readonly<Record<SettlementTierId, number>> = {
  camp: 16,
  hamlet: 24,
  village: 72,
  town: 140,
  city: 180,
  capital: 220,
};

/** Character Forge tier richness (profile `tiers`), plus camp. */
const TIER_RICHNESS: Readonly<Record<SettlementTierId, number>> = {
  camp: 0.1,
  hamlet: 0.15,
  village: 0.3,
  town: 0.5,
  city: 0.7,
  capital: 0.9,
};

/** World crowd role to Character Forge crowd roles. */
const ROLE_STYLES: Readonly<Record<CrowdRole, ReadonlyArray<readonly [CfCrowdRole, number]>>> = {
  farmer: [
    ['farmer', 3],
    ['villager', 2],
  ],
  merchant: [
    ['merchant', 4],
    ['innkeeper', 1],
  ],
  smith: [['smith', 1]],
  guard: [['guard', 1]],
  sailor: [
    ['laborer', 2],
    ['traveler', 1],
  ],
  fisher: [
    ['villager', 2],
    ['laborer', 1],
  ],
  noble: [
    ['noble', 4],
    ['scholar', 1],
    ['mage', 1],
  ],
  pioneer: [
    ['traveler', 2],
    ['ranger', 1],
    ['villager', 1],
  ],
  laborer: [
    ['laborer', 3],
    ['villager', 1],
  ],
  crafter: [
    ['villager', 2],
    ['smith', 1],
    ['merchant', 1],
  ],
};

/**
 * Extra roles a settlement has regardless of its mix: beggars and scholars
 * in towns and up, a mage now and then. Share of the crowd, by tier.
 */
const TIER_EXTRAS: Readonly<
  Record<SettlementTierId, ReadonlyArray<readonly [CfCrowdRole, number]>>
> = {
  camp: [['traveler', 0.1]],
  hamlet: [['traveler', 0.04]],
  village: [
    ['traveler', 0.04],
    ['beggar', 0.01],
  ],
  town: [
    ['traveler', 0.05],
    ['beggar', 0.03],
    ['scholar', 0.02],
    ['mage', 0.01],
  ],
  city: [
    ['traveler', 0.05],
    ['beggar', 0.04],
    ['scholar', 0.03],
    ['mage', 0.02],
  ],
  capital: [
    ['traveler', 0.05],
    ['beggar', 0.04],
    ['scholar', 0.04],
    ['mage', 0.03],
  ],
};

/**
 * Age mix by tier (child, young, adult, elder). Camps are travelers and
 * workers with few children; farming hamlets and villages have the most.
 * Character Forge's own settlement default is 7 / 22 / 57 / 14.
 */
const AGE_WEIGHTS: Readonly<Record<SettlementTierId, readonly [number, number, number, number]>> = {
  camp: [2, 30, 58, 10],
  hamlet: [11, 20, 51, 18],
  village: [10, 21, 52, 17],
  town: [8, 23, 55, 14],
  city: [6, 25, 57, 12],
  capital: [6, 25, 57, 12],
};

/** Gender draw (m, f, n). Matches Character Forge's own split. */
const GENDER_WEIGHTS: ReadonlyArray<readonly [CrowdGender, number]> = [
  ['m', 47],
  ['f', 47],
  ['n', 6],
];

/**
 * Every race shows up somewhere. This weight is added to each of the 17
 * races on top of the culture row, larger in bigger and busier places.
 */
const DIVERSITY_FLOOR: Readonly<Record<SettlementTierId, number>> = {
  camp: 0.05,
  hamlet: 0.04,
  village: 0.06,
  town: 0.1,
  city: 0.14,
  capital: 0.18,
};

/**
 * Race weights by settlement culture. Human towns are mostly human with a
 * spread of the other Forge races; orc and mouse settlements lean to their
 * own people. Unknown or null culture uses the human row.
 */
export const CROWD_RACE_WEIGHTS: Readonly<
  Record<'human' | 'orc' | 'mouse', Readonly<Partial<Record<ForgeRaceId, number>>>>
> = {
  human: {
    human: 6,
    wood_elf: 1.2,
    halfling: 1,
    dwarf: 1,
    gnome: 0.6,
    dark_elf: 0.4,
    tiefling: 0.4,
    orc: 0.4,
    goliath: 0.3,
    firbolg: 0.3,
    goblin: 0.3,
    mousefolk: 0.3,
    dragonborn: 0.3,
    great_elf: 0.2,
    kobold: 0.2,
    imp: 0.1,
    pixie: 0.1,
  },
  orc: {
    orc: 6,
    goblin: 2.5,
    kobold: 0.8,
    human: 0.8,
    goliath: 0.4,
    tiefling: 0.3,
    dragonborn: 0.3,
  },
  mouse: {
    mousefolk: 6,
    halfling: 1.2,
    gnome: 1,
    human: 0.8,
    kobold: 0.3,
    pixie: 0.3,
  },
};

const TIERS = new Set<string>(['camp', 'hamlet', 'village', 'town', 'city', 'capital']);

export function crowdTier(value: unknown): SettlementTierId {
  return typeof value === 'string' && TIERS.has(value) ? (value as SettlementTierId) : 'village';
}

export function crowdCapFor(tier: unknown): number {
  return CROWD_CAP_BY_TIER[crowdTier(tier)];
}

/** Deterministic look for crowd member `index` (0-based). */
export function crowdLookFor(block: CrowdLookBlock, index: number): CrowdLook {
  const blockSeed = block.seed >>> 0;
  const i = index >>> 0;
  const seed = crowdMemberSeed(blockSeed, i);
  const tier = crowdTier(block.tier);
  const crowdRole = pickRole(block.mix, unit(seed, 1));
  let role: CfCrowdRole = pickWeighted(ROLE_STYLES[crowdRole], unit(seed, 2)) ?? 'villager';
  const extraU = unit(seed, 6);
  let acc = 0;
  for (const [extra, share] of TIER_EXTRAS[tier]) {
    acc += share;
    if (extraU < acc) {
      role = extra;
      break;
    }
  }
  const race = pickWeighted(raceRows(block.culture, tier), unit(seed, 3)) ?? 'human';
  const gender = pickWeighted(GENDER_WEIGHTS, unit(seed, 4)) ?? 'm';
  let age = pickAge(tier, unit(seed, 7));
  // Guards, smiths and mages are grown; anyone else drawn as a child is a child.
  if (age === 'child' && (role === 'guard' || role === 'smith' || role === 'mage')) age = 'young';
  if (age === 'child') role = 'child';
  const spread = (unit(seed, 5) - 0.5) * 0.2;
  const bump = crowdRole === 'noble' ? 0.25 : crowdRole === 'merchant' ? 0.08 : 0;
  const richness = clamp01(TIER_RICHNESS[tier] + bump + spread);
  return {
    seed,
    npcId: `npc:${blockSeed}/${i}`,
    index: i,
    crowdRole,
    role,
    race,
    gender,
    bodyType: bodyTypeFor(gender),
    age,
    tier,
    richness: round3(richness),
  };
}

/**
 * A look with the dev overrides applied. Same input, same output, so a forced
 * crowd is as stable as a natural one. The cache key changes with the
 * override so natural and forced bodies never share a slot.
 */
export function applyCrowdOverride(look: CrowdLook, o: CrowdLookOverride | null): CrowdLook {
  if (!o) return look;
  let race = look.race;
  if (o.allRaces) race = FORGE_RACES[look.index % FORGE_RACES.length]!;
  if (o.race) race = o.race;
  let age = look.age;
  let role = look.role;
  if (o.age) {
    age = o.age;
    if (age === 'child') role = 'child';
    else if (role === 'child') role = 'villager';
  }
  if (race === look.race && age === look.age) return look;
  const tag = `${race}|${age}`;
  return { ...look, race, age, role, seed: rekey(look.seed, tag) };
}

/** Body type the gender implies (Character Forge's own rule when no body type is given). */
export function bodyTypeFor(gender: CrowdGender): CrowdBodyType {
  return gender === 'f' ? 'fem' : gender === 'n' ? 'neutral' : 'masc';
}

function raceRows(culture: string | null | undefined, tier: SettlementTierId) {
  const cultureKey = culture === 'orc' || culture === 'mouse' ? culture : 'human';
  const row = CROWD_RACE_WEIGHTS[cultureKey];
  const floor = DIVERSITY_FLOOR[tier];
  return FORGE_RACES.map((r) => [r, (row[r] ?? 0) + floor] as [ForgeRaceId, number]);
}

function pickAge(tier: SettlementTierId, u: number): CrowdAge {
  const w = AGE_WEIGHTS[tier];
  return (
    pickWeighted(
      CROWD_AGES.map((a, k) => [a, w[k]!] as [CrowdAge, number]),
      u,
    ) ?? 'adult'
  );
}

function rekey(seed: number, tag: string): number {
  let h = 0x811c9dc5 ^ seed;
  for (let k = 0; k < tag.length; k++) h = Math.imul(h ^ tag.charCodeAt(k), 0x01000193);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Looks for members `0..count-1`. */
export function crowdLooks(block: CrowdLookBlock, count: number): CrowdLook[] {
  const out: CrowdLook[] = [];
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i++) out.push(crowdLookFor(block, i));
  return out;
}

function pickRole(mix: CrowdLookBlock['mix'], u: number): CrowdRole {
  const rows: Array<[CrowdRole, number]> = [];
  for (const row of mix ?? []) {
    if (!(CROWD_ROLES as readonly string[]).includes(row.role)) continue;
    if (!(row.w > 0)) continue;
    rows.push([row.role as CrowdRole, row.w]);
  }
  if (!rows.length) return 'laborer';
  return pickWeighted(rows, u) ?? 'laborer';
}

function pickWeighted<T>(rows: ReadonlyArray<readonly [T, number]>, u: number): T | null {
  let sum = 0;
  for (const row of rows) sum += row[1] > 0 ? row[1] : 0;
  if (sum <= 0) return rows[0]?.[0] ?? null;
  let left = u * sum;
  for (const row of rows) {
    const w = row[1] > 0 ? row[1] : 0;
    if (left < w) return row[0];
    left -= w;
  }
  return rows[rows.length - 1]?.[0] ?? null;
}

/** 0..1 from a member seed and a stream id. Integer hash, no Math.random. */
function unit(seed: number, stream: number): number {
  let h = Math.imul((seed >>> 0) ^ Math.imul(stream + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
