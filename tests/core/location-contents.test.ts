import { describe, expect, it } from 'vitest';
import {
  makePlanetField,
  PLANET_PRESET_SPECS,
  rankStartChunks,
  startChoices,
} from '../../src/core/planet';
import {
  chunkContents,
  contentsFor,
  rowAt,
  settlementContents,
} from '../../src/core/world/location-contents';
import {
  DEV_CONTEXT,
  describeGate,
  LOCATION_FIELDS,
  NEW_PLAYER_CONTEXT,
  REVEAL_GATING,
  reveal,
  revealGated,
} from '../../src/core/world/location-reveal';
import { clampSettings, DEFAULT_WORLD_SETTINGS } from '../../src/core/world/models';
import { planetFrame, settingsShape } from '../../src/core/world/planet-chunk';
import { residentCensus } from '../../src/core/world/residents';
import { generateChunkAt } from '../../src/core/world/world-gen';

const SEED = 7741;
const settings = clampSettings({ ...DEFAULT_WORLD_SETTINGS, worldScale: 8 });
const n = PLANET_PRESET_SPECS[settings.planet].n;
const field = makePlanetField({
  source: settings.worldSource,
  seed: SEED,
  n,
  shape: settingsShape(settings),
});
const addr = startChoices(rankStartChunks(field))[0]!.addr;
const world = generateChunkAt(SEED, settings, addr, planetFrame(SEED, settings));
const contents = chunkContents(world, addr);

describe('location contents', () => {
  it('is deterministic for the same world', () => {
    const again = generateChunkAt(SEED, settings, addr, planetFrame(SEED, settings));
    expect(JSON.stringify(chunkContents(again, addr))).toBe(JSON.stringify(contents));
  });

  it('lists every node and point of interest once, biggest class first', () => {
    const ids = contents.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(world.nodes.length + world.pois.length);
    expect(contents.rows.some((r) => r.settlementClass === 'hamlet')).toBe(true);
    expect(contents.rows.some((r) => r.kind === 'poi')).toBe(true);
    const settled = contents.rows.filter((r) => r.kind === 'settlement');
    expect(settled[0]!.settlementClass).toMatch(/city|capital|metropolis|town/);
    for (const r of contents.rows) {
      if (!r.satelliteOf) continue;
      const parent = world.nodes.find((x) => x.id === r.satelliteOf);
      expect(r.satelliteOfName).toBe(parent?.name);
    }
    expect(contents.rows.some((r) => r.satelliteOf)).toBe(true);
  });

  it('biome shares cover the whole map', () => {
    const sum = contents.biomes.reduce((s, b) => s + b.share, 0);
    expect(sum).toBeCloseTo(1, 6);
    const land = contents.landBiomes.reduce((s, b) => s + b.count, 0);
    expect(land / world.biomes.length).toBeCloseTo(contents.land, 6);
    const terr = contents.territory.reduce((s, b) => s + b.share, 0);
    expect(terr).toBeCloseTo(1, 6);
  });

  it('a planned settlement has counts that add up and a census that matches', () => {
    const s = contents.settlements.find((x) => (x.buildings?.count ?? 0) > 5)!;
    expect(s).toBeTruthy();
    const b = s.buildings!;
    expect(b.list.length).toBe(b.count);
    expect(b.byRole.reduce((t, r) => t + r.count, 0)).toBe(b.count);
    expect(b.byType.reduce((t, r) => t + r.count, 0)).toBe(b.count);
    const node = world.nodes.find((x) => x.id === s.id)!;
    expect(s.population!.census).toBe(
      residentCensus({
        seed: world.seed,
        placeId: node.id,
        mode: s.population!.mode as 'bySize' | 'perHouse' | 'perPlace',
        avg: s.population!.avg,
        houses: s.population!.houses,
        occupancy: s.population!.occupancy,
      }),
    );
    expect(s.layout?.v3).toBe(true);
    expect(s.gaps.some((g) => g.id === 'faction-soft')).toBe(true);
    expect(JSON.stringify(settlementContents(world, node))).toBe(JSON.stringify(s));
  });

  it('shows the city stub and POI gaps instead of hiding them', () => {
    const city = contents.settlements.find((x) => x.settlementClass === 'city');
    if (city) {
      expect(city.tierStubbed).toBe(true);
      expect(city.gaps.some((g) => g.id === 'tier-stub')).toBe(true);
    }
    expect(contents.pois.every((p) => p.gaps.some((g) => g.id === 'poi-placeholder'))).toBe(true);
    expect(contents.gaps.some((g) => g.id === 'territory-proxy')).toBe(true);
  });

  it('finds rows by id and by map point', () => {
    const r = contents.rows[0]!;
    expect(contentsFor(contents, r.id)).not.toBeNull();
    expect(contentsFor(contents, 'nope')).toBeNull();
    expect(rowAt(contents, r.x, r.y, 2)?.id).toBe(r.id);
  });
});

describe('location reveal', () => {
  it('gating is off: every field is visible to everyone, dev-only included', () => {
    expect(REVEAL_GATING).toBe(false);
    for (const f of LOCATION_FIELDS) {
      expect(reveal(f.id, DEV_CONTEXT, 'x')).toBe(true);
      expect(reveal(f.id, NEW_PLAYER_CONTEXT, 'x')).toBe(true);
      expect(reveal(f.id, {}, 'x')).toBe(true);
    }
    expect(reveal('population', NEW_PLAYER_CONTEXT, 'x')).toBe(true);
    expect(reveal('buildingList', NEW_PLAYER_CONTEXT, 'x')).toBe(true);
    expect(reveal('census', NEW_PLAYER_CONTEXT, 'x')).toBe(true);
  });

  it('the gating draft still works behind the flag', () => {
    for (const f of LOCATION_FIELDS) expect(revealGated(f.id, DEV_CONTEXT, 'x')).toBe(true);
    expect(revealGated('name', NEW_PLAYER_CONTEXT, 'x')).toBe(true);
    expect(revealGated('population', NEW_PLAYER_CONTEXT, 'x')).toBe(false);
    expect(revealGated('gaps', { knowledge: ['anything'] }, 'x')).toBe(false);
    expect(describeGate('gaps')).toBe('dev only');
  });

  it('with the flag on, familiarity, time, knowledge and skills unlock fields', () => {
    const ctx = {
      familiarity: { ash: 0.5 },
      days: { ash: 2 },
      knowledge: ['lore:cultures'],
      skills: { survey: 2 },
    };
    expect(revealGated('population', ctx, 'ash')).toBe(true);
    expect(revealGated('population', ctx, 'other')).toBe(false);
    expect(revealGated('territory', ctx)).toBe(true);
    expect(revealGated('buildingList', ctx, 'ash')).toBe(false);
  });
});
