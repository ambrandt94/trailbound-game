/**
 * Dev "Explore here" (World Gen's location browser): the area a location
 * opens as, cut straight from a generated chunk with no travel, caravan or
 * save behind it. A settlement bakes whole, as when the party walks in; any
 * other location (a site, a point of interest) bakes the land window around
 * it. Pure: the caller decides where the chunk came from.
 */
import type { WorldData } from '../world/models';
import { tierForKind } from '../world/settlement-tiers';
import { buildAreaExport, type AreaExport } from './build-area';
import { resolveAreaAt } from './area-window';

export interface ExploreArea {
  areaExport: AreaExport;
  /** The node the area was baked for (the settlement, or the wild window). */
  placeId: string;
  placeName: string;
  /** Map tile the location sits on, in the chunk. */
  at: { x: number; y: number };
}

/** Where a location id sits in the chunk, or null when the id is unknown. */
export function exploreTarget(
  world: WorldData,
  id: string,
): { x: number; y: number; name: string; settlement: boolean } | null {
  const node = world.nodes.find((n) => n.id === id);
  if (node) {
    const settlement = !node.poiKind && tierForKind(node.kind) !== null && !!node.tiles?.length;
    return { x: node.cx, y: node.cy, name: node.name, settlement };
  }
  const poi = world.pois.find((p) => p.id === id);
  if (poi) return { x: poi.x, y: poi.y, name: poi.name, settlement: false };
  return null;
}

/**
 * Bake the area for one location of a chunk. Null for an unknown id or a
 * location on open water (nothing to stand on).
 */
export function exploreAreaFor(
  world: WorldData,
  id: string,
  timeOfDayHours = 10,
): ExploreArea | null {
  const target = exploreTarget(world, id);
  if (!target) return null;
  const node = target.settlement ? world.nodes.find((n) => n.id === id) : undefined;
  const at = { x: target.x, y: target.y };
  if (node) {
    return {
      areaExport: buildAreaExport(world, node, { timeOfDayHours }),
      placeId: node.id,
      placeName: node.name,
      at,
    };
  }
  const resolved = resolveAreaAt(world, Math.floor(target.x), Math.floor(target.y));
  if (!resolved) return null;
  return {
    areaExport: buildAreaExport(world, resolved.node, { timeOfDayHours }),
    placeId: resolved.node.id,
    placeName: target.name,
    at,
  };
}
