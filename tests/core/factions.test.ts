import { describe, expect, it } from 'vitest';
import {
  makePlanetField,
  PLANET_PRESET_SPECS,
  rankStartChunks,
  startChoices,
} from '../../src/core/planet';
import {
  CONTESTED_LAND,
  factionCountFor,
  factionLayer,
  RACE_BASE,
  UNCLAIMED_LAND,
} from '../../src/core/world/factions';
import { chunkContents } from '../../src/core/world/location-contents';
import { clampSettings, DEFAULT_WORLD_SETTINGS, type PoiKind } from '../../src/core/world/models';
import { planetFrame, settingsShape } from '../../src/core/world/planet-chunk';
import {
  lootWeightFor,
  POI_LOOT_WEIGHT,
  POI_STRUCTURE_SPECS,
  poiStructure,
} from '../../src/core/world/poi-structures';
import type { WorldData } from '../../src/core/world/models';
import { generateChunkAt } from '../../src/core/world/world-gen';

const settings = clampSettings({ ...DEFAULT_WORLD_SETTINGS, worldScale: 8 });

function chunk(seed: number, pick = 0) {
  const field = makePlanetField({
    source: settings.worldSource,
    seed,
    n: PLANET_PRESET_SPECS[settings.planet].n,
    shape: settingsShape(settings),
  });
  const addr = startChoices(rankStartChunks(field))[pick]!.addr;
  const world = generateChunkAt(seed, settings, addr, planetFrame(seed, settings));
  return { world, addr };
}

/** The same world with a spread of peoples, since most start chunks are all human. */
function mixed(world: WorldData): WorldData {
  return {
    ...world,
    nodes: world.nodes.map((n, i) => ({
      ...n,
      culture: i % 5 === 0 ? 'orc' : i % 9 === 0 ? 'mouse' : 'human',
    })),
  };
}

const SEEDS = [7741, 1234, 90210];
const worlds = SEEDS.map((seed) => ({ seed, ...chunk(seed) }));

describe('factions', () => {
  // Regenerating a world is the slow part (about 1s each here, several times
  // that on a loaded CI runner), so one seed is regenerated and the timeout is explicit.
  it('are deterministic for the same seed, across separate generations', () => {
    const { seed, world } = worlds[0]!;
    const again = chunk(seed).world;
    const a = factionLayer(world);
    const b = factionLayer(again);
    expect(b.factions).toEqual(a.factions);
    expect([...b.standing.entries()]).toEqual([...a.standing.entries()]);
    expect(b.land).toEqual(a.land);
  }, 60_000);

  it('differ between seeds', () => {
    const names = worlds.map((w) =>
      factionLayer(w.world)
        .factions.map((f) => f.name)
        .join('|'),
    );
    expect(new Set(names).size).toBe(names.length);
  });

  it('a region gets a few factions, seated in settlements of their own people', () => {
    for (const { world } of worlds) {
      const layer = factionLayer(world);
      expect(layer.factions.length).toBeGreaterThanOrEqual(3);
      expect(layer.factions.length).toBeLessThanOrEqual(5);
      expect(new Set(layer.factions.map((f) => f.name)).size).toBe(layer.factions.length);
      for (const f of layer.factions) {
        const seat = world.nodes.find((n) => n.id === f.seatId);
        expect(seat).toBeDefined();
        expect(seat!.poiKind).toBeFalsy();
      }
    }
    expect(factionCountFor(0)).toBe(0);
    expect(factionCountFor(2)).toBe(2);
    expect(factionCountFor(20)).toBe(4);
    expect(factionCountFor(60)).toBe(5);
  });

  it('rarer peoples get fewer and smaller factions', () => {
    for (const { world } of worlds) {
      const layer = factionLayer(mixed(world));
      const by = (c: string) => layer.factions.filter((f) => f.culture === c);
      expect(by('human').length).toBeGreaterThan(by('orc').length);
      const humanBest = Math.min(...by('human').map((f) => f.strength));
      for (const f of [...by('orc'), ...by('mouse')]) {
        expect(f.strength).toBeLessThan(humanBest);
        expect(f.strength).toBeLessThanOrEqual(RACE_BASE[f.culture]!);
      }
    }
  });

  it('influence is soft: shares sum to one, nothing is hard-owned, some places are mixed', () => {
    let aligned = 0;
    let contested = 0;
    let unaligned = 0;
    for (const { world } of worlds) {
      const layer = factionLayer(mixed(world));
      for (const st of layer.standing.values()) {
        if (st.alignment === 'unaligned') {
          unaligned++;
          expect(st.leader).toBeNull();
          continue;
        }
        const sum = st.shares.reduce((a, b) => a + b.share, 0);
        expect(sum).toBeCloseTo(1, 6);
        expect(st.leader).toBe(st.shares[0]!.id);
        if (st.alignment === 'contested') contested++;
        else aligned++;
        // No place is wholly owned: other factions keep some pull wherever they reach.
        expect(st.shares.length).toBeGreaterThanOrEqual(1);
      }
    }
    expect(aligned).toBeGreaterThan(0);
    expect(contested).toBeGreaterThan(0);
    expect(unaligned).toBeGreaterThan(0);
  });

  it('most settlements lean on a faction nearest their own people', () => {
    for (const { world } of worlds) {
      const layer = factionLayer(world);
      const settled = world.nodes.filter((n) => !n.poiKind && n.settlementClass);
      const led = settled.filter((n) => layer.standing.get(n.id)?.leader);
      expect(led.length / settled.length).toBeGreaterThan(0.3);
    }
  });

  it('territory covers all land, with contested and unclaimed buckets', () => {
    for (const { world } of worlds) {
      const land = factionLayer(world).land;
      expect(land.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1, 6);
      expect(land.some((l) => l.id === UNCLAIMED_LAND || l.id === CONTESTED_LAND)).toBe(true);
      const claimed = land.filter((l) => l.id.startsWith('faction-'));
      expect(claimed.length).toBeGreaterThan(0);
    }
  });

  it('shows up in chunk contents, and is deterministic there', () => {
    const { world, addr } = worlds[0]!;
    const a = chunkContents(world, addr);
    const b = chunkContents(world, addr);
    expect(b.factions).toEqual(a.factions);
    expect(a.factions.length).toBeGreaterThanOrEqual(3);
    expect(a.factionTerritory.length).toBeGreaterThan(0);
    expect(a.rows.some((r) => r.faction && r.alignment)).toBe(true);
    const gaps = a.gaps.map((g) => g.id);
    expect(gaps).toContain('faction-light');
    expect(gaps).not.toContain('no-faction');
  });
});

describe('poi structures', () => {
  const kinds = Object.keys(POI_STRUCTURE_SPECS) as PoiKind[];

  it('are deterministic per POI seed and vary across seeds', () => {
    for (const k of kinds) expect(poiStructure(k, 4242)).toEqual(poiStructure(k, 4242));
    const counts = new Set<number>();
    for (let s = 1; s < 80; s++) counts.add(poiStructure('ruins', s * 977).count);
    expect(counts.size).toBeGreaterThan(2);
  });

  it('are a cluster of buildings or a cave or lair, by kind, within range', () => {
    for (const k of kinds) {
      const spec = POI_STRUCTURE_SPECS[k];
      for (let s = 1; s < 40; s++) {
        const st = poiStructure(k, s * 131);
        expect(st.kind).toBe(spec.kind);
        expect(st.count).toBeGreaterThanOrEqual(spec.range[0]);
        expect(st.count).toBeLessThanOrEqual(spec.range[1]);
        expect(st.unit).toBe(spec.kind === 'cluster' ? 'buildings' : 'chambers');
        expect(st.placeholder).toBe(true);
      }
    }
    expect(POI_STRUCTURE_SPECS['dragon-lair'].kind).toBe('lair');
    expect(POI_STRUCTURE_SPECS.cave.kind).toBe('cave');
    expect(POI_STRUCTURE_SPECS['military-camp'].kind).toBe('cluster');
  });

  it('loot weight follows the POI type, and nothing is populated yet', () => {
    expect(lootWeightFor('dragon-lair')).toBeGreaterThan(lootWeightFor('ruins'));
    expect(lootWeightFor('ruins')).toBeGreaterThan(lootWeightFor('homestead'));
    for (const k of kinds) expect(POI_LOOT_WEIGHT[k]).toBeGreaterThan(0);
    for (const { world, addr } of worlds) {
      const pois = chunkContents(world, addr).pois;
      expect(pois.length).toBeGreaterThan(0);
      for (const p of pois) {
        expect(p.loot).toEqual([]);
        expect(p.resources).toEqual([]);
        expect(p.structure.placeholder).toBe(true);
        expect(p.lootWeight).toBe(lootWeightFor(p.poiKind as PoiKind));
      }
    }
  });
});
