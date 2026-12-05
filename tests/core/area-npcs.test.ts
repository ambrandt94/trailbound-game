import { expect, test, vi } from 'vitest';

vi.setConfig({ testTimeout: 120_000 });
import {
  applyAreaNpcPoses,
  areaNpcFor,
  areaNpcSnapshot,
  entityInArea,
  entityToLocal,
  isRoamingEntity,
  NEXT_TO_M,
  NEXT_TO_TILES,
  listAreaPeople,
  nearbyPersonLine,
  type AreaNpcContext,
} from '../../src/core/area/area-npcs';
import { createCaravan, setRoute } from '../../src/core/sim/caravan';
import { tileToLocal } from '../../src/core/sim/convoy';
import { WorldState } from '../../src/core/state/world-state';
import { metersToNormalized } from '../../src/core/world/terrain';
import {
  Biome,
  DEFAULT_WORLD_SETTINGS,
  type Facing,
  type MapEntity,
} from '../../src/core/world/models';

function rounded(p: { x: number; z: number }): { x: number; z: number } {
  return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
}

/** A 24-tile window at fine tiles (100..123, 50..73); metres from an inner origin. */
function ctx(over: Partial<AreaNpcContext> = {}): AreaNpcContext {
  return {
    frame: { innerOrigin: { x: 100 * 8, y: 50 * 8 }, metersPerTile: 1 },
    bounds: { x0: 100, y0: 50, x1: 123, y1: 73 },
    world: { width: 400, height: 400, wraps: true },
    hours: 9.5,
    ...over,
  };
}

function entity(over: Partial<MapEntity> = {}): MapEntity {
  return {
    id: 'wanderer-1',
    name: 'Wren Ranger',
    kind: 'wanderer',
    x: 110,
    y: 60,
    facing: 0 as Facing,
    frame: 1,
    anim: 0,
    speed: 1.5,
    sheet: 'people',
    char: 3,
    destX: 118,
    destY: 66,
    members: [],
    afloat: false,
    ...over,
  };
}

test('an entity inside the window maps to area metres at its tile', () => {
  const c = ctx();
  const npc = areaNpcFor(c, entity())!;
  const expected = tileToLocal(c.frame, 110, 60);
  expect(npc.pos).toEqual({ x: expected.x, z: expected.z });
  expect(npc.id).toBe('wanderer-1');
  expect(npc.name).toBe('Wren Ranger');
  expect(npc.kind).toBe('wanderer');
  expect(npc.look).toEqual({ sheet: 'people', char: 3 });
  expect(npc.phase).toBe('in');
  const dest = tileToLocal(c.frame, 118, 66);
  expect(npc.intent).toMatchObject({ op: 'walk_to', to: { x: dest.x, z: dest.z } });
});

test('entities outside the window are left out; the edge is inclusive of the last tile', () => {
  const c = ctx();
  expect(entityInArea(c, { x: 99.9, y: 60 })).toBe(false);
  expect(entityInArea(c, { x: 110, y: 74.1 })).toBe(false);
  expect(entityInArea(c, { x: 123.9, y: 73.9 })).toBe(true);
  expect(areaNpcFor(c, entity({ x: 300 }))).toBeNull();
});

test('a window across the east-west wrap seam still finds entities on the far side', () => {
  const c = ctx({
    frame: { innerOrigin: { x: 392 * 8, y: 50 * 8 }, metersPerTile: 1 },
    bounds: { x0: 392, y0: 50, x1: 415, y1: 73 },
  });
  // x = 5 on a 400-wide map is x = 405 past the seam.
  expect(entityInArea(c, { x: 5, y: 60 })).toBe(true);
  const here = entityToLocal(c, 5, 60);
  expect(here.x).toBeCloseTo((405 - 392) * 8, 5);
});

test('camps, wagon circles, residents, boats, and held entities are not spawned', () => {
  const c = ctx();
  expect(isRoamingEntity(entity())).toBe(true);
  expect(isRoamingEntity(entity({ token: 'relocating' }))).toBe(true);
  expect(isRoamingEntity(entity({ token: 'camp' }))).toBe(false);
  expect(isRoamingEntity(entity({ token: 'wagon-circle' }))).toBe(false);
  expect(isRoamingEntity(entity({ afloat: true }))).toBe(false);
  expect(isRoamingEntity(entity({ heldBy: 'session' }))).toBe(false);
  expect(
    isRoamingEntity(
      entity({
        resident: { placeId: 'p', homeX: 1, homeY: 1, workX: 1, workY: 1 } as MapEntity['resident'],
      }),
    ),
  ).toBe(false);
  expect(areaNpcSnapshot(c, [entity({ token: 'camp' })])).toBeNull();
});

test('a lead on the window edge is pulled inside so it can stand on the grid', () => {
  const c = ctx();
  const npc = areaNpcFor(c, entity({ x: 100.01, y: 50.01 }))!;
  expect(npc.pos.x).toBeGreaterThan(0);
  expect(npc.pos.z).toBeGreaterThan(0);
});

test('facing maps to the area yaw the controller walks with', () => {
  const c = ctx();
  // Facing 0 faces south (+y), 2 east, 3 north, 1 west. Yaw looks along (sin, cos).
  const yaw = (f: Facing) => areaNpcFor(c, entity({ facing: f }))!.yaw;
  expect(yaw(0)).toBeCloseTo(0, 2);
  expect(Math.sin(yaw(2))).toBeCloseTo(1, 2);
  expect(Math.sin(yaw(1))).toBeCloseTo(-1, 2);
  expect(Math.cos(yaw(3))).toBeCloseTo(-1, 2);
});

test('a caravan keeps its identity and brings escorts, capped', () => {
  const c = ctx();
  const members = Array.from({ length: 30 }, (_, i) => ({
    x: 110,
    y: 60,
    sheet: 'people',
    char: i,
    facing: 0 as Facing,
    frame: 1,
  }));
  const army = areaNpcFor(c, entity({ id: 'army-0', kind: 'army', members }))!;
  expect(army.kind).toBe('army');
  expect(army.members?.n).toBe(30);
  expect(army.members?.show).toBe(12);
  expect(army.members?.looks).toHaveLength(12);
  const lone = areaNpcFor(c, entity())!;
  expect(lone.members).toBeUndefined();
});

test('the snapshot is nearest first, in zone metres, and skips the rest', () => {
  const c = ctx();
  const list = [
    entity({ id: 'far', x: 120, y: 70 }),
    entity({ id: 'near', x: 104, y: 52 }),
    entity({ id: 'away', x: 300, y: 300 }),
  ];
  const snap = areaNpcSnapshot(c, list, { x: 103, y: 51 })!;
  expect(snap.frame).toBe('zone-m');
  expect(snap.asOfHours).toBe(9.5);
  expect(snap.list.map((n) => n.id)).toEqual(['near', 'far']);
  expect(areaNpcSnapshot(c, [list[2]!])).toBeNull();
});

test('write-back moves entities to where they stand in 3D and ignores strangers', () => {
  const c = ctx();
  const list = [entity(), entity({ id: 'wanderer-2', x: 112, y: 62 })];
  const target = tileToLocal(c.frame, 115.5, 64.25);
  const moved = applyAreaNpcPoses(c.world, list, c.frame, [
    { id: 'wanderer-1', x: target.x, z: target.z, yaw: 0 },
    { id: 'nobody', x: 1, z: 1, yaw: 0 },
    { id: 'wanderer-2', x: Number.NaN, z: 0, yaw: 0 },
  ]);
  expect(moved).toBe(1);
  expect(list[0]!.x).toBeCloseTo(115.5, 5);
  expect(list[0]!.y).toBeCloseTo(64.25, 5);
  expect(list[1]).toMatchObject({ x: 112, y: 62 });
});

test('someone next to the hero on the map is brought into view; others stay where they are', () => {
  const c = ctx();
  const hero = { x: 105, y: 55 };
  const h = tileToLocal(c.frame, hero.x, hero.y);
  const gap = (n: { pos: { x: number; z: number } }) => Math.hypot(n.pos.x - h.x, n.pos.z - h.z);
  // 2.5 tiles east: 20 m away, pulled to NEXT_TO_M on the same bearing.
  const next = areaNpcFor(c, entity({ x: 107.5, y: 55, destX: 112, destY: 55 }), hero)!;
  expect(gap(next)).toBeCloseTo(NEXT_TO_M, 1);
  expect(next.pos.z).toBeCloseTo(h.z, 1);
  expect(next.pos.x).toBeGreaterThan(h.x);
  // Their walk shifts with them, so it still runs the same way.
  expect((next.intent as { to: { x: number } }).to.x).toBeGreaterThan(next.pos.x);
  // Just past NEXT_TO_TILES: the true place.
  const far = areaNpcFor(c, entity({ x: 105 + NEXT_TO_TILES + 0.5, y: 55 }), hero)!;
  expect(far.pos).toEqual(rounded(entityToLocal(c, 105 + NEXT_TO_TILES + 0.5, 55)));
  // Already within view: untouched. Off: untouched.
  const close = areaNpcFor(c, entity({ x: 105.5, y: 55 }), hero)!;
  expect(close.pos).toEqual(rounded(entityToLocal(c, 105.5, 55)));
  const off = areaNpcFor(c, entity({ x: 107.5, y: 55 }), null)!;
  expect(off.pos).toEqual(rounded(entityToLocal(c, 107.5, 55)));
  // Through the snapshot, the pull is opt in (a town spawns the hero elsewhere).
  const e = entity({ x: 107.5, y: 55 });
  expect(areaNpcSnapshot(c, [e], hero, true)!.list[0]!.pos).toEqual(next.pos);
  expect(areaNpcSnapshot(c, [e], hero, false)!.list[0]!.pos).toEqual(off.pos);
});

test('the people list is nearest first, labelled by kind, and flags people inside', () => {
  const rows = listAreaPeople(
    [
      { id: 'b', name: 'Bram Peddler', kind: 'caravan', x: 30, z: 40 },
      { id: 'a', name: 'Ada Scout', kind: 'wanderer', x: 3, z: 4 },
      { id: 'c', name: '', kind: 'army', x: 6, z: 8, hidden: true },
    ],
    { x: 0, z: 0 },
  );
  expect(rows.map((r) => r.id)).toEqual(['a', 'c', 'b']);
  expect(rows[0]).toMatchObject({ name: 'Ada Scout', kind: 'traveler', dist: 5, inside: false });
  expect(rows[1]).toMatchObject({ name: 'c', kind: 'host', dist: 10, inside: true });
  expect(rows[2]).toMatchObject({ kind: 'caravan', dist: 50 });
  expect(nearbyPersonLine(rows)).toBe('Ada Scout is 5 m away');
  expect(nearbyPersonLine(rows.slice(2))).toBeNull();
  expect(nearbyPersonLine([])).toBeNull();
});

/** Flat plains world, caravan at (10, 80.5) on an east road, hero aboard. */
function plainsWorld(): WorldState {
  const size = 400;
  const n = size * size;
  const world = new WorldState();
  world.seed = 4411;
  world.data = {
    seed: 4411,
    width: size,
    height: size,
    settings: { ...DEFAULT_WORLD_SETTINGS, worldScale: 1 },
    biomes: new Uint8Array(n).fill(Biome.Plains),
    heightM: new Float32Array(n).fill(40),
    heights: new Float32Array(n).fill(metersToNormalized(40)),
    paths: new Uint8Array(n),
    nodes: [],
    pois: [],
    features: [],
  };
  world.caravan = setRoute(
    createCaravan(10, 80.5),
    [
      { x: 10, y: 80.5 },
      { x: 390, y: 80.5 },
    ],
    [{ x: 390, y: 80.5, name: 'Far', placeId: null }],
  );
  world.rejoinCaravan();
  return world;
}

test('zooming in puts the traveler beside the hero in the area export, and the bake cache stays clean', () => {
  const world = plainsWorld();
  const mate = entity({ id: 'wanderer-9', x: 12, y: 80.5, destX: 14, destY: 80.5 });
  world.entities = [mate, entity({ id: 'wanderer-far', x: 300, y: 300 })];
  const plan = world.zoomInPlan();
  const baked = plan.handoff!;
  expect(baked.areaExport.npcs).toBeUndefined();
  const handoff = world.handoffWithPeople(baked);
  const npcs = handoff.areaExport.npcs!;
  expect(npcs.list.map((n) => n.id)).toEqual(['wanderer-9']);
  // Two tiles (16 m) away on the map: brought to 8 m from the hero on the same bearing, in view.
  const frame = {
    innerOrigin: baked.areaExport.area.innerOrigin,
    metersPerTile: baked.areaExport.units.metersPerTile,
  };
  const hero = tileToLocal(frame, 10, 80.5);
  const got = npcs.list[0]!.pos;
  expect(Math.hypot(got.x - hero.x, got.z - hero.z)).toBeCloseTo(NEXT_TO_M, 1);
  expect(got.x).toBeGreaterThan(hero.x);
  expect(got.z).toBeCloseTo(hero.z, 0);
  // The hash ignores npcs, and the export that was baked has none.
  expect(handoff.areaExport.meta.hash).toBe(baked.areaExport.meta.hash);
  expect(baked.areaExport.npcs).toBeUndefined();
  expect(handoff.areaExport).not.toBe(baked.areaExport);
  // Leaving: where the 3D side left them is where the map has them.
  const to = tileToLocal(frame, 14.5, 81);
  expect(world.syncAreaPeople(handoff.areaExport, [{ id: 'wanderer-9', ...to, yaw: 0 }])).toBe(1);
  expect(mate.x).toBeCloseTo(14.5, 4);
  expect(mate.y).toBeCloseTo(81, 4);
});

test('nobody in the area leaves the handoff as it was', () => {
  const world = plainsWorld();
  world.entities = [entity({ x: 300, y: 300 })];
  const baked = world.zoomInPlan().handoff!;
  expect(world.handoffWithPeople(baked)).toBe(baked);
});

test('on foot in the wilds the hero lands where they stood, with the traveler brought beside them', () => {
  const world = plainsWorld();
  world.caravan = createCaravan(300, 300);
  world.heroAboard = false;
  world.hero = { x: 150, y: 90, yaw: 0 };
  world.entities = [entity({ id: 'wanderer-3', x: 151.5, y: 90.5 })];
  const plan = world.zoomInPlan();
  const frame = {
    innerOrigin: plan.handoff!.areaExport.area.innerOrigin,
    metersPerTile: plan.handoff!.areaExport.units.metersPerTile,
  };
  const stood = tileToLocal(frame, 150, 90);
  expect(plan.entry.pos!.x).toBeCloseTo(stood.x, 5);
  expect(plan.entry.pos!.z).toBeCloseTo(stood.z, 5);
  const npc = world.handoffWithPeople(plan.handoff!).areaExport.npcs!.list[0]!;
  expect(Math.hypot(npc.pos.x - stood.x, npc.pos.z - stood.z)).toBeCloseTo(NEXT_TO_M, 1);
});

test('riding with no route spawns the hero at the area spawn, so nobody is pulled to the map spot', () => {
  const world = plainsWorld();
  world.caravan = createCaravan(150, 90);
  world.rejoinCaravan();
  world.entities = [entity({ id: 'wanderer-4', x: 151.5, y: 90.5 })];
  const plan = world.zoomInPlan();
  expect(plan.entry.pos).toBeUndefined();
  const frame = {
    innerOrigin: plan.handoff!.areaExport.area.innerOrigin,
    metersPerTile: plan.handoff!.areaExport.units.metersPerTile,
  };
  const npc = world.handoffWithPeople(plan.handoff!).areaExport.npcs!.list[0]!;
  const truth = tileToLocal(frame, 151.5, 90.5);
  expect(npc.pos.x).toBeCloseTo(truth.x, 1);
  expect(npc.pos.z).toBeCloseTo(truth.z, 1);
});
