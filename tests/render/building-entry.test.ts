import { expect, test } from 'vitest';
import { buildAreaExport } from '../../src/core/area/build-area';
import { interiorKind } from '../../src/core/world/door-trigger';
import { DEFAULT_WORLD_SEED } from '../../src/core/world/index';
import { DEFAULT_WORLD_SETTINGS } from '../../src/core/world/models';
import { generateWorld } from '../../src/core/world/world-gen';
import '../../src/render/area/ct/buildings.js';
import '../../src/render/area/ct/interiors.js';

interface DoorRow {
  door: {
    outX: number;
    outZ: number;
    x: number;
    z: number;
    nx: number;
    nz: number;
    cells: unknown[];
  };
  mask: { w: number; h: number; grid: ArrayLike<number> };
  blocks: Array<{ x: number; z: number; w: number; d: number }>;
  cx: number;
  cz: number;
  form?: string;
  type?: string;
  rec?: { recipe?: string };
}

const TB = () =>
  globalThis as unknown as {
    TBBuildings: {
      layout: (
        buildings: unknown[],
        origin: { x: number; y: number },
        meters: number,
        groundY: () => number,
      ) => DoorRow[];
    };
    TBInteriors: {
      plan: (row: DoorRow) => { entry: { tx: number; ty: number }; kind: string };
    };
  };

test('a tent and a townhouse each have a door trigger that opens into a room', () => {
  const world = generateWorld(DEFAULT_WORLD_SEED, DEFAULT_WORLD_SETTINGS);
  const places = world.nodes.filter(
    (node) => node.settlementClass === 'town' && node.culture !== 'orc',
  );
  expect(places.length).toBeGreaterThan(0);
  const tb = TB();
  for (const place of places) {
    const area = buildAreaExport(world, place);
    const rows = tb.TBBuildings.layout(area.buildings, area.area.innerOrigin, 1, () => 0);
    expect(rows.length).toBe(area.buildings.length);
    for (const row of rows) {
      expect(row.door, row.type).toBeTruthy();
      expect(row.mask, row.type).toBeTruthy();
      expect(row.door.cells.length, row.type).toBeGreaterThan(0);
      const blocked = row.blocks.some(
        (block) =>
          Math.abs(row.door.outX - block.x) < block.w / 2 - 0.05 &&
          Math.abs(row.door.outZ - block.z) < block.d / 2 - 0.05,
      );
      expect(blocked, row.type).toBe(false);
      const along =
        (row.door.outX - row.door.x) * row.door.nx + (row.door.outZ - row.door.z) * row.door.nz;
      expect(along, row.type).toBeGreaterThan(0.2);
      const plan = tb.TBInteriors.plan(row);
      const floor = row.mask.grid[plan.entry.ty * row.mask.w + plan.entry.tx];
      expect(floor, row.type).toBe(2);
      expect(plan.kind).toBe(interiorKind(row.type ?? '', row.rec?.recipe ?? '', row.form));
    }
  }
}, 20000);
