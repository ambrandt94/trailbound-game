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
import type { ForgeRaceId } from './races';

export interface CrowdLookBlock {
  seed: number;
  mix?: ReadonlyArray<{ role: string; w: number }>;
  culture?: string | null;
  tier?: string | null;
}

export interface CrowdLook {
  /** Recipe seed. `crowdMemberSeed(block.seed, index)`. */
  seed: number;
  /** World crowd role (farmer, guard, …). */
  crowdRole: CrowdRole;
  /** Character Forge `randomRecipe` role or style alias. */
  role: string;
  race: ForgeRaceId;
  bodyType: 'masc' | 'fem';
  tier: SettlementTierId;
  /** 0..1. Tier base, a noble bump, and a small per-person spread. */
  richness: number;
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

/** World crowd role to a Character Forge role or style alias. */
const ROLE_STYLES: Readonly<Record<CrowdRole, ReadonlyArray<readonly [string, number]>>> = {
  farmer: [
    ['villager', 3],
    ['villager_man', 1],
    ['villager_woman', 1],
  ],
  merchant: [
    ['merchant', 4],
    ['innkeeper', 1],
  ],
  smith: [['smith', 1]],
  guard: [
    ['guard', 3],
    ['soldier', 1],
  ],
  sailor: [
    ['wanderer', 2],
    ['villager', 1],
  ],
  fisher: [
    ['villager', 2],
    ['wanderer', 1],
  ],
  noble: [
    ['merchant', 2],
    ['mage', 1],
    ['scholar', 1],
  ],
  pioneer: [
    ['pioneer', 2],
    ['ranger', 1],
    ['wanderer', 1],
  ],
  laborer: [
    ['miner', 1],
    ['villager', 2],
  ],
  crafter: [
    ['villager', 2],
    ['smith', 1],
    ['merchant', 1],
  ],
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
  const seed = crowdMemberSeed(block.seed >>> 0, index >>> 0);
  const tier = crowdTier(block.tier);
  const crowdRole = pickRole(block.mix, unit(seed, 1));
  const role = pickWeighted(ROLE_STYLES[crowdRole], unit(seed, 2)) ?? 'villager';
  const cultureKey = block.culture === 'orc' || block.culture === 'mouse' ? block.culture : 'human';
  const races = Object.entries(CROWD_RACE_WEIGHTS[cultureKey]) as Array<[ForgeRaceId, number]>;
  const race = pickWeighted(races, unit(seed, 3)) ?? 'human';
  const bodyType = unit(seed, 4) < 0.5 ? 'masc' : 'fem';
  const spread = (unit(seed, 5) - 0.5) * 0.2;
  const bump = crowdRole === 'noble' ? 0.25 : crowdRole === 'merchant' ? 0.08 : 0;
  const richness = clamp01(TIER_RICHNESS[tier] + bump + spread);
  return { seed, crowdRole, role, race, bodyType, tier, richness: round3(richness) };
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
