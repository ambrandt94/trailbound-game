import { describe, expect, it } from 'vitest';
import { GROUND, decodeB64U8, type AreaExport } from '../../src/core/area/build-area';
import { exploreAreaFor, exploreTarget } from '../../src/core/area/explore-area';
import {
  makePlanetField,
  PLANET_PRESET_SPECS,
  rankStartChunks,
  startChoices,
} from '../../src/core/planet';
import { chunkContents } from '../../src/core/world/location-contents';
import { clampSettings, DEFAULT_WORLD_SETTINGS } from '../../src/core/world/models';
import { planetFrame, settingsShape } from '../../src/core/world/planet-chunk';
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

/** The ground class and playable flag under the area's own spawn. */
function spawnCell(exp: AreaExport): { ground: number; playable: boolean } {
  const spawn = exp.entries.find((e) => e.kind === 'spawn');
  expect(spawn).toBeTruthy();
  const gx = Math.floor(spawn!.x - exp.grid.originInner.x);
  const gy = Math.floor(spawn!.y - exp.grid.originInner.y);
  expect(gx).toBeGreaterThanOrEqual(0);
  expect(gy).toBeGreaterThanOrEqual(0);
  expect(gx).toBeLessThan(exp.grid.w);
  expect(gy).toBeLessThan(exp.grid.h);
  const i = gx + gy * exp.grid.w;
  return {
    ground: decodeB64U8(exp.layers.ground.data)[i]!,
    playable: decodeB64U8(exp.grid.mask.data)[i] === 1,
  };
}

describe('explore here (dev)', () => {
  it('bakes a settlement whole and spawns on its streets', () => {
    const row = contents.rows.find((r) => r.kind === 'settlement' && (r.buildings ?? 0) > 4);
    expect(row).toBeTruthy();
    const area = exploreAreaFor(world, row!.id);
    expect(area).not.toBeNull();
    expect(area!.placeId).toBe(row!.id);
    expect(area!.placeName).toBe(row!.name);
    expect(area!.areaExport.area.settlement).toBeTruthy();
    const cell = spawnCell(area!.areaExport);
    expect(cell.playable).toBe(true);
    expect([GROUND.road, GROUND.dirt, GROUND.plaza]).toContain(cell.ground);
  });

  it('opens a point of interest as the land window around it', () => {
    const row = contents.rows.find((r) => r.kind === 'poi');
    expect(row).toBeTruthy();
    const target = exploreTarget(world, row!.id);
    expect(target?.settlement).toBe(false);
    const area = exploreAreaFor(world, row!.id);
    if (!area) return; // A POI on open water has nothing to stand on.
    expect(area.placeName).toBe(row!.name);
    const cell = spawnCell(area.areaExport);
    expect(cell.playable).toBe(true);
    expect(cell.ground).not.toBe(GROUND.water);
  });

  it('returns null for an unknown id and is deterministic', () => {
    expect(exploreAreaFor(world, 'no-such-place')).toBeNull();
    const row = contents.rows.find((r) => r.kind === 'settlement')!;
    const a = exploreAreaFor(world, row.id)!;
    const b = exploreAreaFor(world, row.id)!;
    expect(a.areaExport.meta.hash).toBe(b.areaExport.meta.hash);
  });
});
