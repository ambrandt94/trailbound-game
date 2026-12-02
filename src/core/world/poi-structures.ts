/**
 * Placeholder structures for points of interest. Every POI is either a small
 * cluster of buildings (camp- and settlement-like kinds) or a cave / lair
 * (underground or den-like kinds). Only a kind of structure and a count are
 * rolled here: no layout, no building list. Counts are deterministic per POI
 * seed. The loot and resource hooks are empty on purpose; they are typed so the
 * later systems have somewhere to land.
 *
 * Every number in this file is a tunable placeholder, not canon.
 */
import { Rng } from './noise';
import type { PoiKind } from './models';

export type PoiStructureKind = 'cluster' | 'cave' | 'lair';

export interface PoiStructure {
  kind: PoiStructureKind;
  /** What it is, in a few words: `fort and barracks`, `tunnel mine`. */
  form: string;
  /** Buildings for a cluster, chambers for a cave or lair. */
  count: number;
  unit: 'buildings' | 'chambers';
  /** Fallen or abandoned: a cluster of ruins rather than lived-in buildings. */
  ruined: boolean;
  /** Always true until real layouts replace this. */
  placeholder: true;
}

/**
 * TODO(loot): one entry per loot stash a POI holds. `table` names a loot table
 * that does not exist yet. Always empty today.
 */
export interface LootSlot {
  table: string;
  /** Relative chance weight inside the POI. */
  weight: number;
}

/**
 * TODO(resources): one entry per gatherable node near a POI, chosen by biome
 * from the materials sheets. Always empty today.
 */
export interface ResourceNode {
  resource: string;
  /** Rough yield. */
  amount: number;
}

interface StructureSpec {
  kind: PoiStructureKind;
  form: string;
  range: readonly [number, number];
  ruined?: boolean;
}

export const POI_STRUCTURE_SPECS: Record<PoiKind, StructureSpec> = {
  ruins: { kind: 'cluster', form: 'broken walls and foundations', range: [3, 7], ruined: true },
  mansion: { kind: 'cluster', form: 'manor house and outbuildings', range: [2, 4] },
  'abandoned-camp': {
    kind: 'cluster',
    form: 'cold tents and a fire ring',
    range: [2, 5],
    ruined: true,
  },
  shrine: { kind: 'cluster', form: 'shrine and keeper hut', range: [1, 2] },
  cave: { kind: 'cave', form: 'cave mouth and chambers', range: [2, 5] },
  graves: { kind: 'cluster', form: 'barrow, chapel and caretaker hut', range: [1, 3] },
  homestead: { kind: 'cluster', form: 'farmhouse, barn and sheds', range: [2, 4] },
  hideout: { kind: 'cluster', form: 'hidden huts', range: [1, 3] },
  treehouse: { kind: 'cluster', form: 'platforms and rope bridges', range: [1, 3] },
  battlefield: {
    kind: 'cluster',
    form: 'wrecked camp and field graves',
    range: [1, 3],
    ruined: true,
  },
  'military-camp': { kind: 'cluster', form: 'tents, mess and palisade', range: [4, 8] },
  tower: { kind: 'cluster', form: 'tower and keeper house', range: [1, 2] },
  'wizard-tower': { kind: 'cluster', form: 'spire, study and garden hut', range: [1, 3] },
  'dragon-lair': { kind: 'lair', form: 'dragon den and hoard hall', range: [1, 3] },
  mine: { kind: 'cave', form: 'tunnel mine and shafts', range: [3, 8] },
  temple: { kind: 'cluster', form: 'temple and priest houses', range: [2, 5] },
  monastery: { kind: 'cluster', form: 'cloister, scriptorium and cells', range: [4, 8] },
  port: { kind: 'cluster', form: 'quay, warehouses and huts', range: [4, 8] },
  'bridge-keep': { kind: 'cluster', form: 'gate keep and toll house', range: [2, 4] },
  'fey-circle': { kind: 'cluster', form: 'standing stones and a hut', range: [1, 2] },
  'orc-fort': { kind: 'cluster', form: 'fort, barracks and pens', range: [6, 12] },
  crypt: { kind: 'cave', form: 'crypt halls and burial vaults', range: [3, 6], ruined: true },
  watchtower: { kind: 'cluster', form: 'watchtower and barracks hut', range: [1, 2] },
  'trading-post': { kind: 'cluster', form: 'store, stables and bunkhouse', range: [3, 6] },
  'bandit-camp': { kind: 'cluster', form: 'huts and lookout', range: [3, 6] },
  'ancient-gate': {
    kind: 'cluster',
    form: 'gate arch and ruined posts',
    range: [1, 2],
    ruined: true,
  },
};

function seedFor(poiSeed: number): number {
  let h = (poiSeed >>> 0) ^ 0x9e3779b1;
  for (const ch of 'poi-structure') h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h ^ (h >>> 15)) >>> 0 || 1;
}

/** The placeholder structure for one POI. Deterministic per POI seed. */
export function poiStructure(kind: PoiKind, poiSeed: number): PoiStructure {
  const spec = POI_STRUCTURE_SPECS[kind];
  const rng = new Rng(seedFor(poiSeed));
  return {
    kind: spec.kind,
    form: spec.form,
    count: rng.int(spec.range[0], spec.range[1]),
    unit: spec.kind === 'cluster' ? 'buildings' : 'chambers',
    ruined: !!spec.ruined,
    placeholder: true,
  };
}

/**
 * How much loot a POI of this kind is expected to hold, relative (1 = average).
 * Loot follows the POI type far more than the biome. Not used to place
 * anything yet; it is the weight the future loot roll will read.
 */
export const POI_LOOT_WEIGHT: Record<PoiKind, number> = {
  ruins: 1.6,
  mansion: 1.4,
  'abandoned-camp': 0.8,
  shrine: 0.7,
  cave: 0.9,
  graves: 1.1,
  homestead: 0.5,
  hideout: 1.3,
  treehouse: 0.6,
  battlefield: 1.2,
  'military-camp': 0.9,
  tower: 0.8,
  'wizard-tower': 2,
  'dragon-lair': 3,
  mine: 0.7,
  temple: 1.3,
  monastery: 1.2,
  port: 0.8,
  'bridge-keep': 0.6,
  'fey-circle': 1.2,
  'orc-fort': 1.5,
  crypt: 1.9,
  watchtower: 0.5,
  'trading-post': 0.9,
  'bandit-camp': 1.4,
  'ancient-gate': 1.8,
};

export function lootWeightFor(kind: PoiKind): number {
  return POI_LOOT_WEIGHT[kind];
}
