/**
 * Overworld travelers in a 3D area.
 *
 * The map sim keeps wanderers, caravans, and armies as `MapEntity` values in
 * fine world tiles. The 3D area reads people from the export's `npcs`
 * snapshot, in area metres. Nothing filled that snapshot, so the area showed
 * nobody. This module maps entities into it, lists who is in the area for the
 * HUD panel, and writes where they ended up back to the map when 3D closes.
 *
 * Pure: no DOM, no renderer, no RNG.
 */
import type { AreaNpc, AreaNpcSnapshot } from './build-area';
import { tileToLocal, localToTile, type AreaFrame } from '../sim/convoy';
import {
  ENTITY_LABELS,
  facingVec,
  type EntityKind,
  type Facing,
  type MapEntity,
  wrapX,
  worldDeltaX,
} from '../world/models';

/** Fine-tile rectangle of an area. `x1`/`y1` are inclusive, as in `area.worldBounds`. */
export interface AreaTileBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface AreaNpcContext {
  frame: AreaFrame;
  bounds: AreaTileBounds;
  world: { width: number; height: number; wraps?: boolean };
  /** World-clock hours for `asOfHours`. */
  hours: number;
}

/** Followers drawn behind a lead, per kind. The controller caps armies again. */
const MAX_FOLLOWERS: Record<EntityKind, number> = { wanderer: 0, caravan: 4, army: 12 };
/** Metres per second, matching the controller's defaults. */
const DEFAULT_SPEED: Record<EntityKind, number> = { wanderer: 1.4, caravan: 1.15, army: 0.9 };
/** "Next to you" on the map: this many fine tiles or fewer from where the hero enters. */
export const NEXT_TO_TILES = 3;
/** Someone next to you is stood this far (metres) from the hero, along the same bearing, so they are in view. */
export const NEXT_TO_M = 8;
/** Never put a lead closer than this to the window edge, so it can stand on the grid. */
const EDGE_MARGIN_M = 3;

/** True for entities that are people or hosts on the road. Camps, wagon circles, residents are not. */
export function isRoamingEntity(e: MapEntity): boolean {
  if (e.resident) return false;
  if (e.heldBy) return false;
  if (e.token === 'camp' || e.token === 'wagon-circle') return false;
  return !e.afloat;
}

function rounded(n: number): number {
  return Math.round(n * 100) / 100;
}

/** An entity's fine-tile x on the same turn of the world as the window (wrap aware). */
function nearX(ctx: AreaNpcContext, x: number): number {
  const centre = (ctx.bounds.x0 + ctx.bounds.x1 + 1) / 2;
  return centre + worldDeltaX(ctx.world, centre, x);
}

export function entityInArea(ctx: AreaNpcContext, e: Pick<MapEntity, 'x' | 'y'>): boolean {
  const x = nearX(ctx, e.x);
  return (
    x >= ctx.bounds.x0 && x < ctx.bounds.x1 + 1 && e.y >= ctx.bounds.y0 && e.y < ctx.bounds.y1 + 1
  );
}

/** Map fine tiles to area metres. */
export function entityToLocal(ctx: AreaNpcContext, x: number, y: number): { x: number; z: number } {
  return tileToLocal(ctx.frame, nearX(ctx, x), y);
}

function windowMetres(ctx: AreaNpcContext): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const a = tileToLocal(ctx.frame, ctx.bounds.x0, ctx.bounds.y0);
  const b = tileToLocal(ctx.frame, ctx.bounds.x1 + 1, ctx.bounds.y1 + 1);
  return { minX: a.x, maxX: b.x, minZ: a.z, maxZ: b.z };
}

function clampInside(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  p: { x: number; z: number },
): { x: number; z: number } {
  const m = Math.min(EDGE_MARGIN_M, (box.maxX - box.minX) / 4, (box.maxZ - box.minZ) / 4);
  return {
    x: Math.min(box.maxX - m, Math.max(box.minX + m, p.x)),
    z: Math.min(box.maxZ - m, Math.max(box.minZ + m, p.z)),
  };
}

function lookOf(sheet: string, char: number): { sheet: string; char: number } {
  return { sheet, char: Number.isFinite(char) ? Math.trunc(char) : 0 };
}

/**
 * Someone standing next to the hero on the map (within `NEXT_TO_TILES`) would be
 * 8 m per tile away in 3D, off the edge of the first view. Bring them to
 * `NEXT_TO_M` from the hero along the same bearing. Null when no pull is needed.
 */
function pullToHero(
  ctx: AreaNpcContext,
  e: MapEntity,
  hero: { x: number; y: number },
  at: { x: number; z: number },
): { x: number; z: number } | null {
  const tiles = Math.hypot(worldDeltaX(ctx.world, hero.x, e.x), e.y - hero.y);
  if (tiles > NEXT_TO_TILES) return null;
  const h = entityToLocal(ctx, hero.x, hero.y);
  const dx = at.x - h.x;
  const dz = at.z - h.z;
  const d = Math.hypot(dx, dz);
  if (d <= NEXT_TO_M) return null;
  const k = NEXT_TO_M / d;
  return { x: h.x + dx * k, z: h.z + dz * k };
}

/** One entity as an `AreaNpc`, or null when it is not in the area. */
export function areaNpcFor(
  ctx: AreaNpcContext,
  e: MapEntity,
  hero?: { x: number; y: number } | null,
): AreaNpc | null {
  if (!isRoamingEntity(e) || !entityInArea(ctx, e)) return null;
  const box = windowMetres(ctx);
  let at = entityToLocal(ctx, e.x, e.y);
  let to = entityToLocal(ctx, e.destX, e.destY);
  const pulled = hero ? pullToHero(ctx, e, hero, at) : null;
  if (pulled) {
    to = { x: to.x + pulled.x - at.x, z: to.z + pulled.z - at.z };
    at = pulled;
  }
  const pos = clampInside(box, at);
  const dest = clampInside(box, to);
  const followers = e.members.slice(0, MAX_FOLLOWERS[e.kind] ?? 0);
  const npc: AreaNpc = {
    id: e.id,
    name: e.name,
    kind: e.kind,
    look: lookOf(e.sheet, e.char),
    phase: 'in',
    pos: { x: rounded(pos.x), z: rounded(pos.z) },
    // Area yaw looks along (sin, cos) with +z south, the same axes as the map.
    yaw: rounded(facingYaw(e.facing)),
    speed: DEFAULT_SPEED[e.kind] ?? 1.3,
    intent: {
      op: 'walk_to',
      to: { x: rounded(dest.x), z: rounded(dest.z) },
      viaRoad: e.kind !== 'wanderer',
      pace: 'walk',
    },
    iv: 0,
  };
  if (followers.length) {
    npc.members = {
      n: e.members.length,
      show: followers.length,
      looks: followers.map((m) => lookOf(m.sheet, m.char)),
    };
  }
  return npc;
}

/** A map facing as an area yaw in radians. */
function facingYaw(facing: Facing): number {
  const v = facingVec(facing);
  return Math.atan2(v.x, v.y);
}

/**
 * The snapshot of everyone roaming inside the area, nearest `near` first so the
 * controller's own cap keeps the closest. Null when nobody is there.
 */
export function areaNpcSnapshot(
  ctx: AreaNpcContext,
  entities: readonly MapEntity[],
  near?: { x: number; y: number } | null,
  /** Bring people next to `near` into view (see `pullToHero`). Off in a town, where the hero spawns elsewhere. */
  pull = false,
): AreaNpcSnapshot | null {
  const list: { npc: AreaNpc; d: number }[] = [];
  for (const e of entities) {
    const npc = areaNpcFor(ctx, e, pull ? near : null);
    if (!npc) continue;
    const d = near ? Math.hypot(worldDeltaX(ctx.world, near.x, e.x), e.y - near.y) : 0;
    list.push({ npc, d });
  }
  if (!list.length) return null;
  list.sort((a, b) => a.d - b.d || a.npc.id.localeCompare(b.npc.id));
  return {
    frame: 'zone-m',
    asOfHours: Math.round(ctx.hours * 1000) / 1000,
    list: list.map((item) => item.npc),
  };
}

/** Where the 3D side left one traveler, in area metres. */
export interface AreaNpcPose {
  id: string;
  x: number;
  z: number;
  yaw: number;
}

/**
 * Write 3D positions back to the map entities, so a traveler that walked on in
 * the area is where it ended up when the map resumes. Returns how many moved.
 */
export function applyAreaNpcPoses(
  world: { width: number; height: number; wraps?: boolean },
  entities: MapEntity[],
  frame: AreaFrame,
  poses: readonly AreaNpcPose[],
): number {
  const byId = new Map(entities.map((e) => [e.id, e]));
  let moved = 0;
  for (const pose of poses) {
    const e = byId.get(pose.id);
    if (!e || !isRoamingEntity(e)) continue;
    if (!Number.isFinite(pose.x) || !Number.isFinite(pose.z)) continue;
    const tile = localToTile(frame, pose.x, pose.z);
    const dx = tile.x - e.x;
    const dy = tile.y - e.y;
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) continue;
    e.x = world.wraps === false ? tile.x : wrapX(tile.x, world.width);
    e.y = Math.min(world.height - 0.5, Math.max(0.5, tile.y));
    moved += 1;
  }
  return moved;
}

/** What the HUD panel shows for one person in the area. */
export interface AreaPersonRow {
  id: string;
  name: string;
  /** "traveler", "caravan", "host". */
  kind: string;
  /** Straight-line metres from the player. */
  dist: number;
  /** Walked into a building; not on screen right now. */
  inside: boolean;
  x: number;
  z: number;
}

/** A person as the 3D side reports them. */
export interface AreaPersonSource {
  id: string;
  name?: string;
  kind: string;
  x: number;
  z: number;
  hidden?: boolean;
}

/** Sort and label the people for the panel: nearest first, ties by name. */
export function listAreaPeople(
  people: readonly AreaPersonSource[],
  player: { x: number; z: number },
): AreaPersonRow[] {
  return people
    .map((p) => ({
      id: p.id,
      name: p.name?.trim() || p.id,
      kind: ENTITY_LABELS[p.kind as EntityKind] ?? p.kind,
      dist: Math.round(Math.hypot(p.x - player.x, p.z - player.z)),
      inside: p.hidden === true,
      x: p.x,
      z: p.z,
    }))
    .sort((a, b) => a.dist - b.dist || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** "Wren Ranger is 9 m away" for the entry toast, or null with nobody near. */
export function nearbyPersonLine(rows: readonly AreaPersonRow[], withinM = 40): string | null {
  const first = rows.find((r) => !r.inside && r.dist <= withinM);
  return first ? `${first.name} is ${first.dist} m away` : null;
}
