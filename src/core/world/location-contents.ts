/**
 * Location contents: everything the generator knows about one chunk's
 * settlements and points of interest, as plain data for the dev location
 * browser in World Gen. Pure and deterministic: it reads a generated
 * `WorldData` and re-runs nothing but the (cached) settlement planner.
 *
 * This layer keeps the full picture. What a player may see is decided
 * separately by `location-reveal.ts`, so prod can gate fields later without
 * this file changing.
 */
import {
  ROLE_FOR_SPECIALTY,
  ROLE_STYLE,
  type BuildingRole,
  type RoleGroup,
} from './building-roles';
import { resolveBiomeSet, roofMaterialForSet } from './biome-building-sets';
import { SIZE_CLASS, type SettlementClass } from './city-plan';
import { rollCulture } from './culture';
import { factionLayer, type Faction, type FactionStanding } from './factions';
import { settlementPlan, type SettlementPlan } from './layout-v2';
import { resolveLayoutStyle } from './layout-styles';
import { usesLayoutV3 } from './layout-v3';
import {
  Biome,
  BIOME_LABELS,
  poiKindToNodeKind,
  type MapNode,
  type PointOfInterest,
  type Vec2,
  type WorldData,
} from './models';
import {
  dwellingHomes,
  isDwellingType,
  resolveResidentParams,
  residentCensus,
  settlementOccupancy,
} from './residents';
import {
  lootWeightFor,
  poiStructure,
  type LootSlot,
  type PoiStructure,
  type ResourceNode,
} from './poi-structures';
import { satelliteRolesFor } from './settlement-siting';
import { tierForKind, tierPlacement, type SettlementTierId } from './settlement-tiers';
import { residentCountFor } from '../sim/entities';

/** Ground a planet chunk spans, metres, at any map scale. */
export const CHUNK_GROUND_M = 3072 * 8;

export interface ChunkRef {
  face: number;
  cx: number;
  cy: number;
}

export interface Share<T> {
  id: T;
  label: string;
  /** Tiles (or settlements) counted. */
  count: number;
  /** 0..1 of the whole the list is a share of. */
  share: number;
}

/** A known gap in what the generator produces, shown rather than hidden. */
export interface Gap {
  id: string;
  text: string;
}

export type LocationKind = 'settlement' | 'site' | 'poi';

/** One row of the chunk list. */
export interface LocationRow {
  id: string;
  name: string;
  kind: LocationKind;
  /** Node kind (`city`, `hamlet`, `grove`, …) or `poi`. */
  nodeKind: string;
  /** Generation 2+ size class, or the node kind when there is none. */
  settlementClass: string;
  /** Planner tier (camp … capital), when the place gets a plan. */
  tier: SettlementTierId | null;
  poiKind: string | null;
  culture: string;
  /** True when `culture` was not written by siting and is the default (human). */
  cultureDefaulted: boolean;
  biome: Biome;
  biomeLabel: string;
  satelliteOf: string | null;
  satelliteOfName: string | null;
  satelliteRole: string | null;
  /** Map tile position. */
  x: number;
  y: number;
  radiusTiles: number;
  /** Building count from the plan (null when the place has no plan). */
  buildings: number | null;
  population: number | null;
  /** Leading faction by influence, or null when unaligned or not applicable. */
  faction: string | null;
  /** `aligned`, `contested` or `unaligned`; null when the place has no standing. */
  alignment: string | null;
}

export interface BuildingRow {
  role: string;
  roleLabel: string;
  group: RoleGroup;
  label: string;
  /** Legacy catalog type (`house-2`, `inn`, …). */
  type: string;
  kit: string;
  form: string;
  family: string;
  storeys: number;
  footW: number;
  footD: number;
  district: string;
  placeholder: boolean;
  roofMaterial: string | null;
}

export interface CountRow {
  id: string;
  label: string;
  count: number;
}

export interface SettlementContents {
  id: string;
  name: string;
  origin: string;
  nodeKind: string;
  settlementClass: string;
  tier: SettlementTierId | null;
  /** The tier row the planner placed with, when it is a stub of another. */
  tierPlacedAs: SettlementTierId | null;
  tierStubbed: boolean;
  culture: string;
  cultureDefaulted: boolean;
  /** Culture the planner rolled (with the world's override applied). */
  planCulture: string | null;
  cultureOverride: string | null;
  biome: Biome;
  biomeLabel: string;
  /** Biomes under the core and outskirts tiles. */
  footprintBiomes: Array<Share<Biome>>;
  satelliteOf: string | null;
  satelliteOfName: string | null;
  satelliteRole: string | null;
  /** Roles this biome allows a satellite to take. */
  satelliteRolesAllowed: string[];
  satellites: Array<{ id: string; name: string; role: string | null }>;
  position: { x: number; y: number; xM: number; yM: number };
  size: {
    coreTiles: number;
    outskirtsTiles: number;
    tileM: number;
    coreAreaM2: number;
    outskirtsAreaM2: number;
    radiusTiles: number;
    bounds: { x0: number; y0: number; x1: number; y1: number };
  };
  landUse: string | null;
  layout: {
    gen: 1 | 2 | 3;
    v3: boolean;
    style: string | null;
    styleStubbed: boolean;
    biomeSet: string | null;
    biomeSetStubbed: boolean;
    biomeSetStubOf: string | null;
    roofMaterial: string | null;
    curviness: number | null;
    planMs: number | null;
    districts: Array<{ id: string; kind: string }>;
    wards: Array<{ id: number; kind: string; quadrants: number }>;
    roads: CountRow[];
    defences: CountRow[];
    gates: number;
    walled: boolean;
    zones: CountRow[];
    props: CountRow[];
    plaza: { w: number; d: number } | null;
    respawn: string | null;
  } | null;
  buildings: {
    count: number;
    /** SIZE_CLASS building range for the class, when it has one. */
    target: [number, number] | null;
    byRole: CountRow[];
    byGroup: CountRow[];
    byType: CountRow[];
    byForm: CountRow[];
    byKit: CountRow[];
    placeholders: number;
    unassigned: number;
    list: BuildingRow[];
  } | null;
  population: {
    mode: string;
    avg: number;
    /** Dwellings by the census rule (cottages, houses, farms). */
    houses: number;
    /** Home slots by structure area (one per 30 m²). */
    homeSlots: number;
    /** Summed building occupancy before the seeded jitter (`bySize` only). */
    occupancy: number;
    census: number;
    named: number;
    crowd: number;
  } | null;
  /** Soft faction influence here. Null for places that are not settlements. */
  faction: FactionStanding | null;
  dropped: { count: number; notes: string[] };
  warnings: string[];
  notes: string[];
  gaps: Gap[];
}

export interface PoiContents {
  id: string;
  name: string;
  poiKind: string;
  /** Node kind this POI becomes when it is entered as a place. */
  placeKind: string;
  biome: Biome;
  biomeLabel: string;
  position: { x: number; y: number };
  radiusTiles: number;
  seed: number;
  nearest: { id: string; name: string; distanceM: number } | null;
  /** Placeholder structure: a small building cluster, or a cave or lair. */
  structure: PoiStructure;
  /** Relative loot expectation by POI type (1 = average). Nothing is rolled yet. */
  lootWeight: number;
  /** Loot stashes. Always empty until loot exists (TODO). */
  loot: LootSlot[];
  /** Resource nodes by biome. Always empty until resources exist (TODO). */
  resources: ResourceNode[];
  /** Soft faction influence here. */
  faction: FactionStanding | null;
  gaps: Gap[];
}

export interface FactionRow extends Faction {
  /** Settlements where it leads and is aligned. */
  aligned: number;
  /** Settlements where it leads a contested place. */
  contested: number;
  /** Share of land (of all land) where it leads. */
  landShare: number;
}

export interface ChunkContents {
  chunk: ChunkRef | null;
  seed: number;
  settlementGen: number;
  tiles: number;
  tileM: number;
  /** Share of all tiles that are land. */
  land: number;
  /** Every biome on the map, largest first. Shares are of all tiles (water included). */
  biomes: Array<Share<Biome>>;
  /** Biomes of land tiles only. */
  landBiomes: Array<Share<Biome>>;
  /** Settlements by culture (count of places). */
  cultures: Array<Share<string>>;
  /**
   * Land by culture of the nearest primary settlement (a stand-in: the
   * generator has no territory or faction field).
   */
  territory: Array<Share<string>>;
  /** Land by the biome of the nearest primary settlement ("biome ownership"). */
  territoryBiome: Array<Share<Biome>>;
  /** The few factions of this map, with their seats and where they lead. */
  factions: FactionRow[];
  /** Land by faction influence, plus Contested and Unclaimed. */
  factionTerritory: Array<Share<string>>;
  byClass: CountRow[];
  rows: LocationRow[];
  settlements: SettlementContents[];
  pois: PoiContents[];
  gaps: Gap[];
}

const CLASS_ORDER = ['metropolis', 'capital', 'city', 'town', 'village', 'hamlet', 'camp'];

function tally<T extends string | number>(
  items: Iterable<T>,
  label: (id: T) => string,
): Array<{ id: T; label: string; count: number }> {
  const map = new Map<T, number>();
  for (const it of items) map.set(it, (map.get(it) ?? 0) + 1);
  return [...map.entries()]
    .map(([id, count]) => ({ id, label: label(id), count }))
    .sort((a, b) => b.count - a.count || String(a.id).localeCompare(String(b.id)));
}

function shares<T extends string | number>(
  rows: Array<{ id: T; label: string; count: number }>,
  total?: number,
): Array<Share<T>> {
  const sum = total ?? rows.reduce((s, r) => s + r.count, 0);
  return rows.map((r) => ({ ...r, share: sum > 0 ? r.count / sum : 0 }));
}

function countRows(items: Iterable<string>): CountRow[] {
  return tally(items, (id) => id).map((r) => ({ id: r.id, label: r.label, count: r.count }));
}

function biomeLabel(b: Biome): string {
  return BIOME_LABELS[b] ?? `biome ${b}`;
}

function cultureLabel(c: string): string {
  return c.charAt(0).toUpperCase() + c.slice(1);
}

export function tileMetres(world: WorldData): number {
  return CHUNK_GROUND_M / Math.max(1, world.width);
}

function isPlace(node: MapNode): boolean {
  return node.kind !== 'grove' || !!node.settlementClass;
}

function classOf(node: MapNode): string {
  return node.settlementClass ?? node.kind;
}

function cultureOf(world: WorldData, node: MapNode): { culture: string; defaulted: boolean } {
  if (node.culture) return { culture: node.culture, defaulted: false };
  return {
    culture: rollCulture(world.seed, node, world.settings.cultureOverride),
    defaulted: true,
  };
}

function roleOf(b: { role?: string; specialty: string }): BuildingRole {
  const raw = b.role ?? ROLE_FOR_SPECIALTY[b.specialty] ?? 'unassigned';
  return raw in ROLE_STYLE ? (raw as BuildingRole) : 'unassigned';
}

function biomesUnder(world: WorldData, tiles: readonly Vec2[]): Array<Share<Biome>> {
  const list: Biome[] = [];
  for (const t of tiles) {
    if (t.x < 0 || t.y < 0 || t.x >= world.width || t.y >= world.height) continue;
    list.push(world.biomes[t.y * world.width + t.x] as Biome);
  }
  return shares(tally(list, biomeLabel));
}

function nodeName(world: WorldData, id: string | undefined): string | null {
  if (!id) return null;
  return world.nodes.find((n) => n.id === id)?.name ?? null;
}

/** Ordered for the list: biggest class first, then name. */
function rowOrder(a: LocationRow, b: LocationRow): number {
  const kind = { settlement: 0, site: 1, poi: 2 } as const;
  if (a.kind !== b.kind) return kind[a.kind] - kind[b.kind];
  const ca = CLASS_ORDER.indexOf(a.settlementClass);
  const cb = CLASS_ORDER.indexOf(b.settlementClass);
  const ra = ca < 0 ? 99 : ca;
  const rb = cb < 0 ? 99 : cb;
  if (ra !== rb) return ra - rb;
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

function censusFor(
  world: WorldData,
  node: MapNode,
  plan: SettlementPlan,
): NonNullable<SettlementContents['population']> {
  const params = resolveResidentParams(
    {
      residentsMode: world.settings.residentsMode,
      avgPerHouse: world.settings.avgPerHouse,
      avgPerPlace: world.settings.avgPerPlace,
    },
    null,
  );
  const houses = plan.buildings.filter((b) => isDwellingType(b.legacy)).length;
  const homeSlots = dwellingHomes(
    plan.buildings.map((b) => ({
      type: b.legacy,
      structureW: b.structure.w,
      structureD: b.structure.d,
    })),
  ).length;
  const occupancy = settlementOccupancy(
    plan.buildings.map((b) => ({
      role: b.role,
      specialty: b.specialty,
      type: b.legacy,
      structureW: b.structure.w,
      structureD: b.structure.d,
      storeys: b.storeys,
      lotW: b.obb?.w,
      lotD: b.obb?.d,
    })),
  );
  const census = residentCensus({
    seed: world.seed,
    placeId: node.id,
    mode: params.mode,
    avg: params.avg,
    houses,
    occupancy,
  });
  const named = residentCountFor(node);
  return {
    mode: params.mode,
    avg: params.avg,
    houses,
    homeSlots,
    occupancy,
    census,
    named,
    crowd: Math.max(0, census - named),
  };
}

/**
 * Everything known about one settlement (or grove / camp site). Runs the
 * settlement planner, which is cached per node, so this is cheap to repeat.
 */
export function settlementContents(world: WorldData, node: MapNode): SettlementContents {
  const tileM = tileMetres(world);
  const { culture, defaulted } = cultureOf(world, node);
  const tier = tierForKind(node.kind);
  const placed = tier ? tierPlacement(tier) : null;
  const cls = classOf(node);
  const size = node.settlementClass ? SIZE_CLASS[node.settlementClass as SettlementClass] : null;
  const plan = settlementPlan(world, node);
  const v3 = usesLayoutV3(world, node);
  const gaps: Gap[] = [];
  const gen = (world.settings.settlementGen ?? 1) as 1 | 2 | 3;

  const outskirts = node.outskirts ?? [];
  const satellites = world.nodes
    .filter((n) => n.satelliteOf === node.id)
    .map((n) => ({ id: n.id, name: n.name, role: n.satelliteRole ?? null }));

  let layout: SettlementContents['layout'] = null;
  let buildings: SettlementContents['buildings'] = null;
  let population: SettlementContents['population'] = null;
  if (plan) {
    const setId = plan.biomeSet ?? null;
    const setResolved = setId ? resolveBiomeSet(setId) : null;
    const styleResolved = plan.culture ? resolveLayoutStyle(plan.culture) : null;
    const defences = plan.segments.map((s) => s.kind);
    layout = {
      gen,
      v3,
      style: plan.style ?? null,
      styleStubbed: styleResolved?.stubbed ?? false,
      biomeSet: setId,
      biomeSetStubbed: setResolved?.stubbed ?? false,
      biomeSetStubOf: setResolved?.stubbed ? setResolved.set.id : null,
      roofMaterial: setId ? roofMaterialForSet(setId) : null,
      curviness: plan.curviness ?? null,
      planMs: plan.planMs ?? null,
      districts: plan.districts.map((d) => ({ id: d.id, kind: d.kind })),
      wards: (plan.wards ?? []).map((w) => ({
        id: w.id,
        kind: w.kind,
        quadrants: w.quadrants.length,
      })),
      roads: countRows(plan.roads.map((r) => r.kind)),
      defences: countRows(defences),
      gates: plan.gates?.length ?? plan.segments.reduce((s, seg) => s + seg.gates.length, 0),
      walled: !!plan.wallLoop?.length || defences.some((k) => k === 'wall' || k === 'palisade'),
      zones: countRows(plan.zones.map((z) => (z.subtype ? `${z.kind}/${z.subtype}` : z.kind))),
      props: countRows(plan.props.map((p) => p.propClass)),
      plaza: plan.plaza ? { w: plan.plaza.w, d: plan.plaza.d } : null,
      respawn: plan.respawnAnchor?.kind ?? null,
    };
    const list: BuildingRow[] = plan.buildings.map((b) => {
      const role = roleOf(b);
      const style = ROLE_STYLE[role];
      return {
        role,
        roleLabel: b.roleLabel ?? style.label,
        group: style.group,
        label: b.label,
        type: b.legacy,
        kit: b.kit,
        form: b.form ?? '',
        family: b.family,
        storeys: b.storeys,
        footW: b.footW,
        footD: b.footD,
        district: b.district,
        placeholder: !!b.placeholder,
        roofMaterial: b.roofMaterial ?? null,
      };
    });
    const byRole = tally(
      list.map((b) => b.role),
      (id) => ROLE_STYLE[id as BuildingRole]?.label ?? id,
    );
    buildings = {
      count: plan.buildingCount,
      target: size ? [size.buildings[0], size.buildings[1]] : null,
      byRole: byRole.map((r) => ({ id: r.id, label: r.label, count: r.count })),
      byGroup: countRows(list.map((b) => b.group)),
      byType: countRows(list.map((b) => b.type)),
      byForm: countRows(list.map((b) => b.form || '(none)')),
      byKit: countRows(list.map((b) => b.kit)),
      placeholders: list.filter((b) => b.placeholder).length,
      unassigned: list.filter((b) => b.role === 'unassigned').length,
      list,
    };
    if (
      node.kind === 'city' ||
      node.kind === 'town' ||
      node.kind === 'village' ||
      node.kind === 'hamlet'
    ) {
      population = censusFor(world, node, plan);
    }

    if (placed?.stubbed) {
      gaps.push({
        id: 'tier-stub',
        text: `${tier} tier row is a stub; roads, plaza and required buildings come from the ${placed.row.id} row.`,
      });
    }
    if (size && plan.buildingCount < size.buildings[0]) {
      gaps.push({
        id: 'below-target',
        text: `${plan.buildingCount} buildings against the ${cls} range of ${size.buildings[0]}–${size.buildings[1]}.`,
      });
    }
    if (size && plan.buildingCount > size.buildings[1]) {
      gaps.push({
        id: 'above-target',
        text: `${plan.buildingCount} buildings against the ${cls} range of ${size.buildings[0]}–${size.buildings[1]} (the full ${cls} bake is denser than its class range).`,
      });
    }
    if (setResolved?.stubbed) {
      gaps.push({
        id: 'biome-set-stub',
        text: `${setId} building set is a stub drawn with ${setResolved.set.id} forms.`,
      });
    }
    if (styleResolved?.stubbed) {
      gaps.push({
        id: 'style-stub',
        text: `${styleResolved.requested} layout style is a stub of ${styleResolved.style.id}.`,
      });
    }
    if (buildings.placeholders) {
      gaps.push({
        id: 'placeholders',
        text: `${buildings.placeholders} buildings use placeholder forms.`,
      });
    }
    if (buildings.unassigned) {
      gaps.push({ id: 'unassigned', text: `${buildings.unassigned} lots have no role.` });
    }
    if (!v3) {
      gaps.push({
        id: 'layout-v2',
        text: 'Planned with layout generation 2: no roles, forms or culture on buildings.',
      });
    }
  } else {
    gaps.push({
      id: 'no-plan',
      text: `A ${node.kind} gets no settlement plan, so it has no buildings, census or layout.`,
    });
  }
  if (defaulted) {
    gaps.push({
      id: 'culture-default',
      text: 'Siting wrote no culture here; shown is the rolled default.',
    });
  }
  gaps.push({
    id: 'faction-soft',
    text: 'Faction influence is soft: there is no owner field, so a place can lean on one faction, be contested, or be unaligned.',
  });

  return {
    id: node.id,
    name: node.name,
    origin: node.origin,
    nodeKind: node.kind,
    settlementClass: cls,
    tier,
    tierPlacedAs: placed?.stubbed ? placed.row.id : null,
    tierStubbed: !!placed?.stubbed,
    culture,
    cultureDefaulted: defaulted,
    planCulture: plan?.culture ?? null,
    cultureOverride: world.settings.cultureOverride ?? null,
    biome: node.biome,
    biomeLabel: biomeLabel(node.biome),
    footprintBiomes: biomesUnder(world, [...(node.tiles ?? []), ...outskirts]),
    satelliteOf: node.satelliteOf ?? null,
    satelliteOfName: nodeName(world, node.satelliteOf),
    satelliteRole: node.satelliteRole ?? null,
    satelliteRolesAllowed: [...satelliteRolesFor(node.biome)],
    satellites,
    position: { x: node.cx, y: node.cy, xM: node.cx * tileM, yM: node.cy * tileM },
    size: {
      coreTiles: node.tiles?.length ?? 0,
      outskirtsTiles: outskirts.length,
      tileM,
      coreAreaM2: (node.tiles?.length ?? 0) * tileM * tileM,
      outskirtsAreaM2: outskirts.length * tileM * tileM,
      radiusTiles: node.radius,
      bounds: { x0: node.x0, y0: node.y0, x1: node.x1, y1: node.y1 },
    },
    landUse: node.landUse ?? null,
    layout,
    buildings,
    population,
    faction: factionLayer(world).standing.get(node.id) ?? null,
    dropped: { count: plan?.dropped ?? 0, notes: plan?.dropNotes ?? [] },
    warnings: plan?.warnings ?? [],
    notes: plan?.notes ?? [],
    gaps,
  };
}

function poiContents(world: WorldData, poi: PointOfInterest, places: MapNode[]): PoiContents {
  const tileM = tileMetres(world);
  let nearest: PoiContents['nearest'] = null;
  for (const n of places) {
    const d = Math.hypot(n.cx - poi.x, n.cy - poi.y) * tileM;
    if (!nearest || d < nearest.distanceM) nearest = { id: n.id, name: n.name, distanceM: d };
  }
  return {
    id: poi.id,
    name: poi.name,
    poiKind: poi.kind,
    placeKind: poiKindToNodeKind(poi.kind),
    biome: poi.biome,
    biomeLabel: biomeLabel(poi.biome),
    position: { x: poi.x, y: poi.y },
    radiusTiles: poi.radius,
    seed: poi.seed,
    nearest,
    structure: poiStructure(poi.kind, poi.seed),
    lootWeight: lootWeightFor(poi.kind),
    loot: [],
    resources: [],
    faction: factionLayer(world).standing.get(poi.id) ?? null,
    gaps: [
      {
        id: 'poi-placeholder',
        text: 'The structure is a placeholder (a kind and a count, no layout or building list).',
      },
      {
        id: 'poi-no-loot',
        text: 'Loot and resource nodes are empty hooks; nothing is rolled yet.',
      },
    ],
  };
}

/** Land tiles by the nearest primary (non-satellite) settlement, sampled on a grid. */
function territoryOf(
  world: WorldData,
  primaries: Array<{ node: MapNode; culture: string }>,
): { culture: Array<Share<string>>; biome: Array<Share<Biome>> } {
  if (!primaries.length) return { culture: [], biome: [] };
  const step = Math.max(1, Math.floor(world.width / 96));
  const cult: string[] = [];
  const bio: Biome[] = [];
  for (let y = Math.floor(step / 2); y < world.height; y += step) {
    for (let x = Math.floor(step / 2); x < world.width; x += step) {
      if (world.biomes[y * world.width + x] === Biome.Water) continue;
      let best = primaries[0]!;
      let bestD = Infinity;
      for (const p of primaries) {
        const d = (p.node.cx - x) ** 2 + (p.node.cy - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      cult.push(best.culture);
      bio.push(best.node.biome);
    }
  }
  return {
    culture: shares(tally(cult, cultureLabel)),
    biome: shares(tally(bio, biomeLabel)),
  };
}

/**
 * Everything in one generated chunk map: biome shares, every settlement
 * (hamlets, camps and satellites included) with its full contents, every
 * point of interest, and the known gaps.
 */
export function chunkContents(world: WorldData, chunk: ChunkRef | null): ChunkContents {
  const tileM = tileMetres(world);
  const counts = new Uint32Array(256);
  for (let i = 0; i < world.biomes.length; i++) {
    const b = world.biomes[i]!;
    counts[b] = (counts[b] ?? 0) + 1;
  }
  const biomeRows: Array<{ id: Biome; label: string; count: number }> = [];
  for (let b = 0; b < counts.length; b++) {
    if (counts[b])
      biomeRows.push({ id: b as Biome, label: biomeLabel(b as Biome), count: counts[b]! });
  }
  biomeRows.sort((a, b) => b.count - a.count || a.id - b.id);
  const landRows = biomeRows.filter((r) => r.id !== Biome.Water);
  const landCount = landRows.reduce((s, r) => s + r.count, 0);
  const places = world.nodes.filter(isPlace);
  const settlements = world.nodes.map((n) => settlementContents(world, n));
  const byId = new Map(settlements.map((s) => [s.id, s]));
  const pois = world.pois.map((p) => poiContents(world, p, places));

  const rows: LocationRow[] = [];
  for (const node of world.nodes) {
    const s = byId.get(node.id)!;
    rows.push({
      id: node.id,
      name: node.name,
      kind: node.poiKind ? 'poi' : isPlace(node) && s.buildings ? 'settlement' : 'site',
      nodeKind: node.kind,
      settlementClass: s.settlementClass,
      tier: s.tier,
      poiKind: node.poiKind ?? null,
      culture: s.culture,
      cultureDefaulted: s.cultureDefaulted,
      biome: node.biome,
      biomeLabel: s.biomeLabel,
      satelliteOf: s.satelliteOf,
      satelliteOfName: s.satelliteOfName,
      satelliteRole: s.satelliteRole,
      x: node.cx,
      y: node.cy,
      radiusTiles: node.radius,
      buildings: s.buildings?.count ?? null,
      population: s.population?.census ?? null,
      faction: s.faction?.leaderName ?? null,
      alignment: s.faction?.alignment ?? null,
    });
  }
  for (const p of pois) {
    rows.push({
      id: p.id,
      name: p.name,
      kind: 'poi',
      nodeKind: 'poi',
      settlementClass: p.placeKind,
      tier: tierForKind(p.placeKind),
      poiKind: p.poiKind,
      culture: 'none',
      cultureDefaulted: true,
      biome: p.biome,
      biomeLabel: p.biomeLabel,
      satelliteOf: null,
      satelliteOfName: null,
      satelliteRole: null,
      x: p.position.x,
      y: p.position.y,
      radiusTiles: p.radiusTiles,
      buildings: null,
      population: null,
      faction: p.faction?.leaderName ?? null,
      alignment: p.faction?.alignment ?? null,
    });
  }
  rows.sort(rowOrder);

  const settled = rows.filter((r) => r.kind === 'settlement');
  const primaries = world.nodes
    .filter((n) => isPlace(n) && !n.satelliteOf && !n.poiKind && byId.get(n.id)?.buildings)
    .map((n) => ({ node: n, culture: byId.get(n.id)!.culture }));
  const territory = territoryOf(world, primaries);

  const layer = factionLayer(world);
  const factions: FactionRow[] = layer.factions.map((f) => {
    const own = settlements.filter((x) => x.faction?.leader === f.id);
    return {
      ...f,
      aligned: own.filter((x) => x.faction?.alignment === 'aligned').length,
      contested: settlements.filter(
        (x) =>
          x.faction?.alignment === 'contested' &&
          x.faction.shares.slice(0, 2).some((sh) => sh.id === f.id),
      ).length,
      landShare: layer.land.find((l) => l.id === f.id)?.share ?? 0,
    };
  });

  const gaps: Gap[] = [
    {
      id: 'territory-proxy',
      text: 'Territory by culture and by biome is the nearest primary settlement per land tile. Faction territory is soft influence and is shown separately.',
    },
    {
      id: 'faction-light',
      text: 'Factions are a light layer: a seat, a reach and soft influence. No diplomacy, borders, ownership or faction knowledge pools yet.',
    },
    {
      id: 'poi-placeholder',
      text: 'POI structures are placeholders; loot and resource nodes are empty hooks.',
    },
  ];
  if (settlements.some((s) => s.gaps.some((g) => g.id === 'below-target'))) {
    gaps.push({
      id: 'below-target',
      text: 'Some settlements plan fewer buildings than their class range.',
    });
  }
  if ((world.settings.settlementGen ?? 1) < 3) {
    gaps.push({
      id: 'old-gen',
      text: `Settlement generation ${world.settings.settlementGen ?? 1}: no cultures, roles or forms.`,
    });
  }

  return {
    chunk,
    seed: world.seed,
    settlementGen: world.settings.settlementGen ?? 1,
    tiles: world.width,
    tileM,
    land: landCount / Math.max(1, world.biomes.length),
    biomes: shares(biomeRows, world.biomes.length),
    landBiomes: shares(landRows, landCount),
    cultures: shares(
      tally(
        settled.map((r) => r.culture),
        cultureLabel,
      ),
    ),
    territory: territory.culture,
    territoryBiome: territory.biome,
    factions,
    factionTerritory: layer.land,
    byClass: countRows(rows.map((r) => (r.kind === 'poi' ? 'poi' : r.settlementClass))),
    rows,
    settlements,
    pois,
    gaps,
  };
}

/** Find a row's full contents. */
export function contentsFor(
  contents: ChunkContents,
  id: string,
): { settlement: SettlementContents } | { poi: PoiContents } | null {
  const s = contents.settlements.find((x) => x.id === id);
  if (s) return { settlement: s };
  const p = contents.pois.find((x) => x.id === id);
  if (p) return { poi: p };
  return null;
}

/** Nearest row to a map tile point within `maxTiles`, or null. */
export function rowAt(
  contents: ChunkContents,
  x: number,
  y: number,
  maxTiles: number,
): LocationRow | null {
  let best: LocationRow | null = null;
  let bestD = Infinity;
  for (const r of contents.rows) {
    const d = Math.hypot(r.x - x, r.y - y) - Math.max(0, r.radiusTiles * 0.5);
    if (d < bestD && d <= maxTiles) {
      bestD = d;
      best = r;
    }
  }
  return best;
}
