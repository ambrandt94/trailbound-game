/**
 * A light faction layer. A handful of factions per map, derived from the world
 * seed and the places on it. Nothing is stored: the layer is rebuilt from the
 * generated `WorldData` and cached per world object.
 *
 * Influence is soft. A faction has a seat settlement and a reach, and every
 * settlement and point of interest gets a share of influence from each faction
 * (nearness to the seat, matching culture, biome and nearby POIs). A place can
 * lean hard on one faction, be contested between two, or be unaligned. No
 * faction owns a settlement.
 *
 * Rarer races get fewer and smaller factions. All weights below are tunable
 * placeholders, not canon.
 */
import { rollCulture } from './culture';
import { Biome, type MapNode, type PoiKind, type WorldData } from './models';
import { Rng } from './noise';

export type FactionAlignment = 'aligned' | 'contested' | 'unaligned';

export interface Faction {
  id: string;
  name: string;
  /** Culture of the people it draws from. */
  culture: string;
  seatId: string;
  seatName: string;
  /** Relative size, about 0.1..1. Rarer races are smaller. */
  strength: number;
  /** Reach in map tiles. */
  reachTiles: number;
}

export interface FactionShare {
  id: string;
  name: string;
  /** 0..1 of the influence at this place. */
  share: number;
  /** Raw influence before the shares are normalised. */
  influence: number;
}

export interface FactionStanding {
  alignment: FactionAlignment;
  /** Strongest faction, or null when unaligned. */
  leader: string | null;
  leaderName: string | null;
  /** Total raw influence from every faction. */
  total: number;
  /** Every faction with influence here, strongest first. */
  shares: FactionShare[];
}

/** Land bucket ids beside the faction ids. */
export const CONTESTED_LAND = 'contested';
export const UNCLAIMED_LAND = 'unclaimed';

/** How common a people is before the map is looked at. 1 = the default people. */
export const RACE_BASE: Record<string, number> = { human: 1, orc: 0.45, mouse: 0.3 };
const RACE_BASE_UNKNOWN = 0.25;

/** Weight of a settlement class as a source of influence. */
export const CLASS_WEIGHT: Record<string, number> = {
  hamlet: 0.4,
  village: 0.8,
  town: 1.5,
  city: 3,
  capital: 5,
  metropolis: 7,
};

/** Culture preference for a biome. Missing = 1. */
export const BIOME_AFFINITY: Record<string, Partial<Record<Biome, number>>> = {
  human: { [Biome.Plains]: 1.2, [Biome.Meadow]: 1.2, [Biome.Hills]: 1.05 },
  orc: {
    [Biome.Badlands]: 1.5,
    [Biome.Ashlands]: 1.6,
    [Biome.DarkForest]: 1.4,
    [Biome.Mountain]: 1.2,
    [Biome.Hills]: 1.1,
    [Biome.Plains]: 0.8,
    [Biome.Meadow]: 0.6,
  },
  mouse: {
    [Biome.Forest]: 1.3,
    [Biome.Meadow]: 1.3,
    [Biome.Marsh]: 1.1,
    [Biome.Mountain]: 0.6,
    [Biome.Ashlands]: 0.4,
  },
};

type CultureWeights = Record<'human' | 'orc' | 'mouse', number>;
const W = (human: number, orc: number, mouse: number): CultureWeights => ({ human, orc, mouse });

/** Which peoples draw influence from which kind of POI. Missing culture = 0.5. */
export const POI_FACTION_AFFINITY: Record<PoiKind, CultureWeights> = {
  ruins: W(0.6, 0.6, 0.6),
  mansion: W(1.4, 0.2, 0.6),
  'abandoned-camp': W(0.8, 0.8, 0.5),
  shrine: W(1.2, 0.3, 1),
  cave: W(0.4, 1.1, 0.8),
  graves: W(1, 0.5, 0.5),
  homestead: W(1.5, 0.2, 1),
  hideout: W(0.5, 1, 1),
  treehouse: W(0.5, 0.2, 1.5),
  battlefield: W(0.9, 1.2, 0.3),
  'military-camp': W(1.4, 1, 0.3),
  tower: W(1, 0.6, 0.5),
  'wizard-tower': W(1, 0.2, 0.8),
  'dragon-lair': W(0.2, 0.8, 0.2),
  mine: W(1, 1.2, 0.6),
  temple: W(1.4, 0.2, 0.6),
  monastery: W(1.4, 0.1, 0.6),
  port: W(1.4, 0.3, 0.5),
  'bridge-keep': W(1.3, 0.5, 0.4),
  'fey-circle': W(0.4, 0.1, 1.5),
  'orc-fort': W(0.2, 1.8, 0.1),
  crypt: W(0.8, 0.6, 0.3),
  watchtower: W(1.2, 0.7, 0.4),
  'trading-post': W(1.4, 0.6, 0.8),
  'bandit-camp': W(0.6, 1.2, 0.5),
  'ancient-gate': W(0.7, 0.7, 0.7),
};

/** A culture that does not match the faction still leans a little its way. */
const OFF_CULTURE = 0.3;
/** A place whose total influence is under this is unaligned. */
export const UNALIGNED_BELOW = 0.05;
/** Two leading shares closer than this make a place contested. */
export const CONTESTED_GAP = 0.2;
/** Land with less total influence than this is unclaimed. */
const UNCLAIMED_BELOW = 0.004;

const NAME_ADJ = [
  'Ash',
  'Iron',
  'Amber',
  'Grey',
  'River',
  'Thorn',
  'Salt',
  'Ember',
  'Moss',
  'Stone',
  'Crow',
  'Silver',
];
const NAME_NOUN = [
  'Compact',
  'Covenant',
  'League',
  'Concord',
  'Banner',
  'Hold',
  'Accord',
  'Circle',
  'Pact',
  'Watch',
];

interface Source {
  node: MapNode;
  culture: string;
  weight: number;
}

export interface FactionLayer {
  factions: Faction[];
  /** Standing by settlement id and by POI id. */
  standing: Map<string, FactionStanding>;
  /** Land share by faction id, plus `contested` and `unclaimed`. */
  land: Array<{ id: string; label: string; count: number; share: number }>;
}

const CACHE = new WeakMap<WorldData, FactionLayer>();

function hashSeed(seed: number, tag: string): number {
  let h = (seed >>> 0) ^ 0x811c9dc5;
  for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619);
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

function cultureOfNode(world: WorldData, node: MapNode): string {
  return node.culture ?? rollCulture(world.seed, node, world.settings.cultureOverride);
}

function biomeFactor(culture: string, biome: Biome): number {
  return BIOME_AFFINITY[culture]?.[biome] ?? 1;
}

function poiAffinity(kind: PoiKind, culture: string): number {
  const row = POI_FACTION_AFFINITY[kind] as Record<string, number>;
  return row[culture] ?? 0.5;
}

function sourcesOf(world: WorldData): Source[] {
  const out: Source[] = [];
  for (const node of world.nodes) {
    if (node.poiKind || !node.settlementClass) continue;
    const weight = CLASS_WEIGHT[node.settlementClass];
    if (!weight) continue;
    out.push({ node, culture: cultureOfNode(world, node), weight });
  }
  return out;
}

/** How many factions the map gets: 3, 4 or 5, never more than its places. */
export function factionCountFor(sourceCount: number): number {
  if (sourceCount <= 0) return 0;
  const n = 3 + (sourceCount >= 15 ? 1 : 0) + (sourceCount >= 40 ? 1 : 0);
  return Math.min(n, sourceCount);
}

/** Share out `total` factions across peoples, rarer peoples getting fewer. */
function allocate(total: number, counts: Map<string, number>): Map<string, number> {
  const all = [...counts.values()].reduce((a, b) => a + b, 0);
  const weights = [...counts.entries()]
    .map(([race, n]) => ({
      race,
      n,
      w: (RACE_BASE[race] ?? RACE_BASE_UNKNOWN) * Math.sqrt(n / all),
    }))
    .sort((a, b) => b.w - a.w || a.race.localeCompare(b.race));
  const sum = weights.reduce((a, b) => a + b.w, 0) || 1;
  const out = new Map<string, number>();
  const rem: Array<{ race: string; r: number }> = [];
  let used = 0;
  for (const row of weights) {
    const exact = (row.w / sum) * total;
    const whole = Math.min(row.n, Math.floor(exact));
    out.set(row.race, whole);
    used += whole;
    rem.push({ race: row.race, r: exact - whole });
  }
  // The first people (the commonest) always gets a faction.
  const first = weights[0]!;
  if (!out.get(first.race)) {
    out.set(first.race, 1);
    used += 1;
  }
  rem.sort((a, b) => b.r - a.r || a.race.localeCompare(b.race));
  for (let i = 0; used < total && i < rem.length * 3; i++) {
    const row = rem[i % rem.length]!;
    const have = out.get(row.race) ?? 0;
    if (have >= (counts.get(row.race) ?? 0)) continue;
    out.set(row.race, have + 1);
    used += 1;
  }
  return out;
}

function poiBonus(world: WorldData, culture: string, x: number, y: number, radius: number): number {
  let sum = 0;
  for (const poi of world.pois) {
    const d = Math.hypot(poi.x - x, poi.y - y);
    if (d >= radius) continue;
    sum += poiAffinity(poi.kind, culture) * (1 - d / radius);
  }
  return Math.min(2, 1 + 0.5 * sum);
}

function standingFrom(factions: Faction[], influence: number[]): FactionStanding {
  const total = influence.reduce((a, b) => a + b, 0);
  const shares: FactionShare[] = factions
    .map((f, i) => ({
      id: f.id,
      name: f.name,
      influence: influence[i]!,
      share: total > 0 ? influence[i]! / total : 0,
    }))
    .filter((s) => s.influence > 0)
    .sort((a, b) => b.influence - a.influence || a.id.localeCompare(b.id));
  const top = shares[0];
  const second = shares[1];
  let alignment: FactionAlignment = 'aligned';
  if (!top || total < UNALIGNED_BELOW) alignment = 'unaligned';
  else if (second && top.share - second.share < CONTESTED_GAP) alignment = 'contested';
  return {
    alignment,
    leader: alignment === 'unaligned' ? null : (top?.id ?? null),
    leaderName: alignment === 'unaligned' ? null : (top?.name ?? null),
    total,
    shares,
  };
}

function build(world: WorldData): FactionLayer {
  const sources = sourcesOf(world);
  const counts = new Map<string, number>();
  for (const s of sources) counts.set(s.culture, (counts.get(s.culture) ?? 0) + 1);
  const total = factionCountFor(sources.length);
  const factions: Faction[] = [];
  if (total > 0) {
    const plan = allocate(total, counts);
    const rng = new Rng(hashSeed(world.seed, 'factions'));
    const used = new Set<string>();
    const seats: Source[] = [];
    // Commonest people first so the order is stable.
    const races = [...plan.entries()].sort(
      (a, b) =>
        (RACE_BASE[b[0]] ?? RACE_BASE_UNKNOWN) - (RACE_BASE[a[0]] ?? RACE_BASE_UNKNOWN) ||
        a[0].localeCompare(b[0]),
    );
    for (const [race, n] of races) {
      for (let k = 0; k < n; k++) {
        const pool = sources.filter((s) => s.culture === race && !seats.includes(s));
        if (!pool.length) break;
        const scored = pool.map((s) => {
          let spread = 1;
          for (const seat of seats) {
            const d = Math.hypot(seat.node.cx - s.node.cx, seat.node.cy - s.node.cy);
            spread = Math.min(spread, 0.05 + Math.min(1, d / (world.width * 0.25)));
          }
          const bonus = poiBonus(world, race, s.node.cx, s.node.cy, world.width * 0.06);
          return {
            s,
            w: s.weight * biomeFactor(race, s.node.biome) * bonus * spread,
          };
        });
        const sum = scored.reduce((a, b) => a + b.w, 0);
        let roll = rng.next() * sum;
        let pick = scored[scored.length - 1]!;
        for (const row of scored) {
          roll -= row.w;
          if (roll <= 0) {
            pick = row;
            break;
          }
        }
        seats.push(pick.s);
        let name = '';
        for (let t = 0; t < 24; t++) {
          name = `${rng.pick(NAME_ADJ)} ${rng.pick(NAME_NOUN)}`;
          if (!used.has(name)) break;
        }
        used.add(name);
        const strength =
          Math.round(
            (RACE_BASE[race] ?? RACE_BASE_UNKNOWN) *
              (0.6 + 0.4 * Math.min(1, pick.s.weight / 3)) *
              100,
          ) / 100;
        factions.push({
          id: `faction-${factions.length}`,
          name,
          culture: race,
          seatId: pick.s.node.id,
          seatName: pick.s.node.name,
          strength,
          reachTiles: Math.round(world.width * (0.03 + 0.05 * strength)),
        });
      }
    }
  }

  const standing = new Map<string, FactionStanding>();
  /** Per source, per faction: the influence it carries into the land around it. */
  const carried: number[][] = [];
  const seatOf = new Map(factions.map((f) => [f.seatId, f]));
  const seatNodes = new Map(world.nodes.map((n) => [n.id, n]));
  for (const src of sources) {
    const { node } = src;
    const row = factions.map((f) => {
      const seat = seatNodes.get(f.seatId)!;
      const d = Math.hypot(seat.cx - node.cx, seat.cy - node.cy);
      const near = Math.exp(-d / f.reachTiles);
      const cult = src.culture === f.culture ? 1 : OFF_CULTURE;
      const bio = biomeFactor(f.culture, node.biome);
      const poi = poiBonus(world, f.culture, node.cx, node.cy, f.reachTiles * 0.5);
      const seatBoost = seatOf.get(node.id) === f ? 1.5 : 1;
      return f.strength * near * cult * bio * poi * seatBoost;
    });
    carried.push(row);
    standing.set(node.id, standingFrom(factions, row));
  }
  for (const poi of world.pois) {
    const row = factions.map((f) => {
      const seat = seatNodes.get(f.seatId)!;
      const d = Math.hypot(seat.cx - poi.x, seat.cy - poi.y);
      const near = Math.exp(-d / f.reachTiles);
      return (
        f.strength * near * biomeFactor(f.culture, poi.biome) * poiAffinity(poi.kind, f.culture)
      );
    });
    standing.set(poi.id, standingFrom(factions, row));
  }

  return { factions, standing, land: landShares(world, factions, sources, carried) };
}

/** Land by faction: every land sample takes influence from nearby settlements. */
function landShares(
  world: WorldData,
  factions: Faction[],
  sources: Source[],
  carried: number[][],
): FactionLayer['land'] {
  const step = Math.max(1, Math.floor(world.width / 96));
  const kernel = world.width * 0.05;
  const counts = new Map<string, number>();
  let land = 0;
  if (factions.length) {
    for (let y = Math.floor(step / 2); y < world.height; y += step) {
      for (let x = Math.floor(step / 2); x < world.width; x += step) {
        const biome = world.biomes[y * world.width + x] as Biome;
        if (biome === Biome.Water) continue;
        land += 1;
        const influence = factions.map(() => 0);
        for (let i = 0; i < sources.length; i++) {
          const src = sources[i]!;
          const d = Math.hypot(src.node.cx - x, src.node.cy - y);
          if (d > kernel * 8) continue;
          const k = src.weight * Math.exp(-d / kernel);
          for (let f = 0; f < factions.length; f++) {
            influence[f]! += k * carried[i]![f]!;
          }
        }
        for (let f = 0; f < factions.length; f++) {
          influence[f] = influence[f]! * biomeFactor(factions[f]!.culture, biome);
        }
        const st = standingFrom(factions, influence);
        const bucket =
          st.total < UNCLAIMED_BELOW
            ? UNCLAIMED_LAND
            : st.alignment === 'contested'
              ? CONTESTED_LAND
              : (st.leader ?? UNCLAIMED_LAND);
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
      }
    }
  }
  const label = (id: string): string =>
    id === CONTESTED_LAND
      ? 'Contested'
      : id === UNCLAIMED_LAND
        ? 'Unclaimed'
        : (factions.find((f) => f.id === id)?.name ?? id);
  return [...counts.entries()]
    .map(([id, count]) => ({ id, label: label(id), count, share: land ? count / land : 0 }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

/** The faction layer for a generated world. Cached per world object. */
export function factionLayer(world: WorldData): FactionLayer {
  let layer = CACHE.get(world);
  if (!layer) {
    layer = build(world);
    CACHE.set(world, layer);
  }
  return layer;
}
