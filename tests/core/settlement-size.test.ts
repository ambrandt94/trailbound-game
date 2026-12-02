import { describe, expect, it } from 'vitest';
import { buildAreaExport } from '../../src/core/area/build-area';
import {
  makePlanetField,
  PLANET_PRESET_SPECS,
  rankStartChunks,
  startChoices,
} from '../../src/core/planet';
import { SIZE_CLASS, type SettlementClass } from '../../src/core/world/city-plan';
import { buildLayoutV3 } from '../../src/core/world/layout-v3';
import { chunkContents } from '../../src/core/world/location-contents';
import {
  Biome,
  clampSettings,
  DEFAULT_WORLD_SETTINGS,
  type MapNode,
  type WorldData,
  type WorldSettings,
} from '../../src/core/world/models';
import { planetFrame, settingsShape } from '../../src/core/world/planet-chunk';
import {
  buildingOccupancy,
  residentCensus,
  resolveResidentParams,
  ROLE_OCCUPANCY,
  settlementOccupancy,
} from '../../src/core/world/residents';
import { generateChunkAt, generateWorld } from '../../src/core/world/world-gen';

function islandSettings(): WorldSettings {
  return clampSettings({
    ...DEFAULT_WORLD_SETTINGS,
    worldSource: 'island',
    worldScale: 1,
    mapStyle: 'continent',
    poiCount: 0,
    wanderers: 0,
    caravans: 0,
    armies: 0,
    settlementGen: 3,
    cultureOverride: 'human',
  });
}

function disk(world: WorldData, cls: SettlementClass, radius: number, biome: Biome): MapNode {
  const base = world.nodes[0]!;
  const cx = Math.floor(world.width / 2);
  const cy = Math.floor(world.height / 2);
  const tiles: Array<{ x: number; y: number }> = [];
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 2 || y < 2 || x >= world.width - 2 || y >= world.height - 2) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) tiles.push({ x, y });
    }
  }
  return {
    ...base,
    id: `${cls}-${biome}-${radius}`,
    name: cls,
    kind: cls === 'hamlet' || cls === 'village' || cls === 'town' || cls === 'city' ? cls : 'city',
    settlementClass: cls,
    culture: 'human',
    biome,
    cx: cx + 0.5,
    cy: cy + 0.5,
    seed: 1000 + radius * 31 + biome,
    tiles,
    x0: Math.min(...tiles.map((t) => t.x)),
    y0: Math.min(...tiles.map((t) => t.y)),
    x1: Math.max(...tiles.map((t) => t.x)) + 1,
    y1: Math.max(...tiles.map((t) => t.y)) + 1,
  };
}

describe('settlement tiers hit their building range', () => {
  const world = generateWorld(9100, islandSettings());
  const cases: Array<[SettlementClass, number]> = [
    ['hamlet', 3],
    ['hamlet', 4],
    ['hamlet', 6],
    ['hamlet', 8],
    ['village', 8],
    ['village', 11],
    ['town', 12],
    ['town', 16],
    ['city', 16],
    ['city', 20],
  ];
  for (const [cls, radius] of cases) {
    for (const biome of [Biome.Plains, Biome.Forest]) {
      it(`${cls} on a ${radius}-tile footprint in ${Biome[biome]}`, () => {
        const plan = buildLayoutV3(world, disk(world, cls, radius, biome));
        const [lo, hi] = SIZE_CLASS[cls].buildings;
        expect(plan.buildingCount).toBeGreaterThanOrEqual(lo);
        expect(plan.buildingCount).toBeLessThanOrEqual(hi);
        expect(plan.buildings.length).toBe(plan.buildingCount);
      });
    }
  }

  it('a hamlet never has fewer than 3 buildings', () => {
    for (let r = 3; r <= 8; r++) {
      const node = { ...disk(world, 'hamlet', r, Biome.Plains) };
      for (let s = 0; s < 6; s++) {
        const plan = buildLayoutV3(world, {
          ...node,
          seed: node.seed + s * 977,
          id: `${node.id}-${s}`,
        });
        expect(plan.buildingCount, `r${r} s${s}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('is deterministic per node', () => {
    const node = disk(world, 'city', 16, Biome.Plains);
    const a = buildLayoutV3(world, node);
    const b = buildLayoutV3(world, node);
    expect(JSON.stringify(a.buildings)).toBe(JSON.stringify(b.buildings));
  });
});

describe('by-size census', () => {
  it('reads a home by floor area and any other building by role', () => {
    const cottage = {
      type: 'cottage-1',
      role: 'home',
      structureW: 3,
      structureD: 3,
      storeys: 1,
      lotW: 7.5,
      lotD: 10,
    };
    expect(buildingOccupancy(cottage)).toBeCloseTo(75 / 18, 5);
    const townhouse = { ...cottage, storeys: 3 };
    expect(buildingOccupancy(townhouse)).toBeCloseTo((75 / 18) * 1.5, 5);
    expect(buildingOccupancy({ ...cottage, lotW: 40, lotD: 40 })).toBe(10);
    expect(buildingOccupancy({ ...cottage, lotW: 1, lotD: 1 })).toBe(2);
    // No lot (older plans): structure area times storeys.
    const bare = { type: 'house-2', structureW: 6, structureD: 6 };
    expect(buildingOccupancy(bare)).toBeCloseTo(36 / 11, 5);
    const inn = { type: 'tavern', role: 'inn', structureW: 8, structureD: 8 };
    expect(buildingOccupancy(inn)).toBe(ROLE_OCCUPANCY.inn);
    expect(buildingOccupancy({ ...inn, role: 'keep' })).toBeGreaterThan(buildingOccupancy(inn));
    expect(buildingOccupancy({ ...inn, role: 'market' })).toBe(0);
    // Older plans carry no role: the catalog specialty (then the sprite) decides.
    expect(
      buildingOccupancy({ type: 'x', specialty: 'smithy', structureW: 6, structureD: 6 }),
    ).toBe(ROLE_OCCUPANCY.smithy);
    expect(settlementOccupancy([cottage, inn])).toBeCloseTo(
      buildingOccupancy(cottage) + buildingOccupancy(inn),
      9,
    );
  });

  it('is seed-deterministic, within ±12% of the occupancy, and ignores the flat averages', () => {
    const args = {
      placeId: 'ashfen',
      mode: 'bySize' as const,
      avg: 999,
      houses: 999,
      occupancy: 400,
    };
    const a = residentCensus({ ...args, seed: 7741 });
    expect(residentCensus({ ...args, seed: 7741 })).toBe(a);
    expect(a).toBeGreaterThanOrEqual(Math.floor(400 * 0.88));
    expect(a).toBeLessThanOrEqual(Math.ceil(400 * 1.12));
    const seeds = new Set([1, 2, 3, 4, 5, 6].map((seed) => residentCensus({ ...args, seed })));
    expect(seeds.size).toBeGreaterThan(1);
    expect(residentCensus({ ...args, seed: 1, occupancy: 0 })).toBe(0);
  });

  it('keeps the flat modes as they were', () => {
    const flat = residentCensus({ seed: 7741, placeId: 'x', mode: 'perPlace', avg: 24, houses: 5 });
    expect(flat).toBeGreaterThanOrEqual(18);
    expect(flat).toBeLessThanOrEqual(30);
    expect(
      residentCensus({ seed: 7741, placeId: 'x', mode: 'perHouse', avg: 2.5, houses: 10 }),
    ).toBeGreaterThanOrEqual(19);
    expect(
      resolveResidentParams({ residentsMode: 'perPlace', avgPerHouse: 2, avgPerPlace: 8 }, null),
    ).toEqual({ mode: 'perPlace', avg: 8 });
  });

  it('is the default for new worlds, and an explicit flat choice in a save survives', () => {
    expect(DEFAULT_WORLD_SETTINGS.residentsMode).toBe('bySize');
    expect(clampSettings({}).residentsMode).toBe('bySize');
    expect(clampSettings({ residentsMode: 'perPlace' }).residentsMode).toBe('perPlace');
    expect(clampSettings({ residentsMode: 'perHouse' }).residentsMode).toBe('perHouse');
    expect(clampSettings({ residentsMode: 'nonsense' as never }).residentsMode).toBe('bySize');
  });
});

describe('a generated chunk', () => {
  const SEED = 7741;
  const settings = clampSettings({ ...DEFAULT_WORLD_SETTINGS, worldScale: 16 });
  const field = makePlanetField({
    source: settings.worldSource,
    seed: SEED,
    n: PLANET_PRESET_SPECS[settings.planet].n,
    shape: settingsShape(settings),
  });
  const addr = startChoices(rankStartChunks(field))[0]!.addr;
  const world = generateChunkAt(SEED, settings, addr, planetFrame(SEED, settings));
  const contents = chunkContents(world, addr);

  it('has every settlement inside its tier range and populations that grow by tier', () => {
    const median = (list: number[]) => list.slice().sort((a, b) => a - b)[list.length >> 1]!;
    const pop = new Map<string, number[]>();
    for (const s of contents.settlements) {
      if (!s.buildings || !s.population) continue;
      const cls = s.settlementClass as SettlementClass;
      if (!(cls in SIZE_CLASS) || cls === 'capital' || cls === 'metropolis') continue;
      const [lo, hi] = SIZE_CLASS[cls].buildings;
      expect(s.buildings.count, `${s.name} (${cls})`).toBeGreaterThanOrEqual(lo);
      expect(s.buildings.count, `${s.name} (${cls})`).toBeLessThanOrEqual(hi);
      expect(s.population.mode).toBe('bySize');
      expect(s.population.census).toBeGreaterThan(0);
      expect(s.population.occupancy).toBeGreaterThan(0);
      const list = pop.get(cls) ?? [];
      list.push(s.population.census);
      pop.set(cls, list);
    }
    expect(pop.has('hamlet')).toBe(true);
    expect(pop.has('town') || pop.has('city')).toBe(true);
    const order = ['hamlet', 'village', 'town', 'city'].filter((c) => pop.has(c));
    for (let i = 1; i < order.length; i++) {
      expect(median(pop.get(order[i]!)!), order[i]).toBeGreaterThan(
        median(pop.get(order[i - 1]!)!),
      );
    }
  }, 60_000);

  it('gives the area export the same census the browser shows', () => {
    const picks = (['hamlet', 'town', 'city'] as const)
      .map((cls) => contents.settlements.find((s) => s.settlementClass === cls && s.population))
      .filter((s): s is NonNullable<typeof s> => !!s);
    expect(picks.length).toBeGreaterThan(1);
    for (const s of picks) {
      const node = world.nodes.find((n) => n.id === s.id)!;
      const area = buildAreaExport(world, node);
      expect(area.population?.count, s.name).toBe(s.population!.census);
      expect(area.population?.mode).toBe('bySize');
    }
  }, 120_000);
});
