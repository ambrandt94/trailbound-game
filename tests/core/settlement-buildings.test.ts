import { describe, expect, test } from 'vitest';
import { buildAreaExport, decodeB64U8 } from '../../src/core/area/build-area';
import {
  PART_CODE,
  placedMaskAtYaw,
  type BuildingPart,
} from '../../src/core/world/building-templates';
import { type SettlementClass } from '../../src/core/world/city-plan';
import { DEFAULT_WORLD_SEED } from '../../src/core/world/index';
import { buildingEntry } from '../../src/core/world/door-trigger';
import { ensureKitTemplate, kitBuilding } from '../../src/core/world/kit-catalog';
import { buildLayoutV3 } from '../../src/core/world/layout-v3';
import {
  Biome,
  clampSettings,
  DEFAULT_WORLD_SETTINGS,
  type MapNode,
  type WorldData,
  type WorldSettings,
} from '../../src/core/world/models';
import { generateWorld } from '../../src/core/world/world-gen';

const TENT_FORMS = new Set(['tent', 'yurt', 'teepee']);

function settings(patch: Partial<WorldSettings> = {}): WorldSettings {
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
    ...patch,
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
    id: `${cls}-${biome}`,
    name: cls,
    kind: cls === 'hamlet' || cls === 'village' || cls === 'town' || cls === 'city' ? cls : 'city',
    settlementClass: cls,
    culture: 'human',
    biome,
    cx: cx + 0.5,
    cy: cy + 0.5,
    tiles,
    x0: Math.min(...tiles.map((t) => t.x)),
    y0: Math.min(...tiles.map((t) => t.y)),
    x1: Math.max(...tiles.map((t) => t.x)) + 1,
    y1: Math.max(...tiles.map((t) => t.y)) + 1,
  };
}

function angleGap(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return Math.min(d, 360 - d);
}

const CODE_NAME = new Map<number, BuildingPart>(
  (Object.keys(PART_CODE) as BuildingPart[]).map((name) => [PART_CODE[name], name]),
);

function doorYaw(parts: readonly BuildingPart[], w: number, h: number): number | null {
  let dx = 0;
  let dy = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (parts[y * w + x] !== 'door') continue;
      dx += x + 0.5 - w / 2;
      dy += y + 0.5 - h / 2;
      n += 1;
    }
  }
  if (!n) return null;
  return (Math.atan2(dx / n, dy / n) * 180) / Math.PI;
}

describe('settlement building variety', () => {
  test('towns and cities are houses, grassland hamlets and orc camps stay tents', () => {
    const world = generateWorld(9100, settings({ cultureOverride: 'human' }));
    const town = buildLayoutV3(world, disk(world, 'town', 12, Biome.Plains));
    const city = buildLayoutV3(world, disk(world, 'city', 16, Biome.Meadow));
    const hamlet = buildLayoutV3(world, disk(world, 'hamlet', 8, Biome.Plains));
    for (const plan of [town, city]) {
      expect(plan.buildings.length).toBeGreaterThan(8);
      expect(plan.buildings.every((b) => b.form === 'house')).toBe(true);
      expect(plan.buildings.some((b) => TENT_FORMS.has(b.form ?? ''))).toBe(false);
    }
    expect(city.buildings.some((b) => b.role === 'barracks' && b.form === 'house')).toBe(true);
    expect(hamlet.buildings.some((b) => TENT_FORMS.has(b.form ?? ''))).toBe(true);

    const orcWorld = generateWorld(9100, settings({ cultureOverride: 'orc' }));
    const orc = buildLayoutV3(orcWorld, {
      ...disk(orcWorld, 'village', 10, Biome.Badlands),
      culture: 'orc',
    });
    expect(orc.buildings.some((b) => TENT_FORMS.has(b.form ?? ''))).toBe(true);
    expect(orc.buildings.every((b) => b.form === 'house')).toBe(false);
  });

  test('the default demo world gives towns and cities real buildings', () => {
    const world = generateWorld(DEFAULT_WORLD_SEED, DEFAULT_WORLD_SETTINGS);
    const places = world.nodes.filter(
      (node) =>
        node.settlementClass === 'town' ||
        node.settlementClass === 'city' ||
        node.settlementClass === 'capital' ||
        node.settlementClass === 'metropolis',
    );
    expect(places.length).toBeGreaterThan(2);
    for (const node of places) {
      if (node.culture === 'orc') continue;
      const plan = buildLayoutV3(world, node);
      const tents = plan.buildings.filter((b) => TENT_FORMS.has(b.form ?? ''));
      expect(tents, node.name).toEqual([]);
      expect(
        plan.buildings.some((b) => b.form === 'house'),
        node.name,
      ).toBe(true);
    }
  }, 60_000);
});

describe('building doors face the street and open into a room', () => {
  test('a yawed footprint keeps its door on the facing side', () => {
    const spec = kitBuilding('cottage');
    expect(spec).toBeTruthy();
    const id = ensureKitTemplate(spec!, 'temperate');
    for (const yaw of [0, 40, 90, 179, 184, 270, 280]) {
      const mask = placedMaskAtYaw(id, yaw);
      expect(mask, `yaw ${yaw}`).toBeTruthy();
      const facing = doorYaw(mask!.parts, mask!.w, mask!.d);
      expect(facing, `yaw ${yaw}`).not.toBeNull();
      expect(angleGap(facing!, yaw), `yaw ${yaw}`).toBeLessThan(35);
      const entry = buildingEntry(mask!.parts, mask!.w, mask!.d, yaw);
      expect(entry, `yaw ${yaw}`).toBeTruthy();
      expect(mask!.parts[entry!.interiorTy * mask!.w + entry!.interiorTx]).toBe('floor');
      const outsideX = entry!.tx + Math.round(entry!.nx);
      const outsideY = entry!.ty + Math.round(entry!.nz);
      const outside =
        outsideX < 0 ||
        outsideY < 0 ||
        outsideX >= mask!.w ||
        outsideY >= mask!.d ||
        mask!.parts[outsideY * mask!.w + outsideX] === 'void' ||
        mask!.parts[outsideY * mask!.w + outsideX] === 'yard';
      expect(outside, `yaw ${yaw}`).toBe(true);
    }
  });

  test('every enterable building in a demo town has a door that opens onto a floor', () => {
    const world = generateWorld(DEFAULT_WORLD_SEED, DEFAULT_WORLD_SETTINGS);
    const town =
      world.nodes.find((node) => node.settlementClass === 'town' && node.culture !== 'orc') ??
      world.nodes.find((node) => node.settlementClass === 'city');
    expect(town).toBeTruthy();
    const area = buildAreaExport(world, town!);
    expect(area.buildings.length).toBeGreaterThan(8);
    for (const building of area.buildings) {
      const bytes = decodeB64U8(building.tiles.data);
      const parts = [...bytes].map((code) => CODE_NAME.get(code) ?? 'void');
      const entry = buildingEntry(parts, building.tiles.w, building.tiles.h, building.yawDeg ?? 0);
      expect(entry, building.label).toBeTruthy();
      expect(parts[entry!.interiorTy * building.tiles.w + entry!.interiorTx]).toBe('floor');
      const yaw = building.yawDeg ?? 0;
      const face = (Math.atan2(entry!.nx, entry!.nz) * 180) / Math.PI;
      expect(angleGap(face, yaw), `${building.label} yaw ${yaw}`).toBeLessThan(80);
    }
  }, 60_000);
});
