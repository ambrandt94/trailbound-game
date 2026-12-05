import { buildAreaExport, type AreaExport, type AreaNpcSnapshot } from '../area/build-area';
import {
  applyAreaNpcPoses,
  areaNpcSnapshot,
  type AreaNpcContext,
  type AreaNpcPose,
} from '../area/area-npcs';
import {
  AREA_WINDOW_TILES,
  convoyWindowRect,
  gridWindowRect,
  landStandAt,
  resolveAreaAt,
  resolveConvoyArea,
  resolveConvoyWindowAt,
  settlementZoneRect,
} from '../area/area-window';
import {
  ZONE_REENTRY_MARGIN_TILES,
  normalizeZones,
  rememberZone,
  zoneContaining,
  zonesSave,
  type ZoneKind,
  type ZoneRecord,
  type ZoneRect,
} from '../area/zone-history';
import { defaultPlayerAvatar, isPlayerAvatar } from '../people/avatar';
import type { PlayerAvatar } from '../people/avatar';
import { canonicalizeAvatar } from '../people/races';
import type { CfPin, PackedWorld, PlayerSave, PartySave } from '../save/types';
import { GAME_HOURS_PER_REAL_SECOND, START_HOUR } from '../sim/clock';
import { mapTimeRuns } from '../sim/map-pace';
import {
  applyOvernight,
  applyWagonAction,
  createParty,
  normalizeParty,
  resolveMinigame,
  sleepHours,
  type MinigameResult,
  type PartyState,
  type ResolvedMinigame,
  type WagonActionId,
} from '../sim/party';
import { HOURS_PER_TU, hoursForTu, tuOfDay } from '../sim/time';
import {
  advanceCaravan,
  advanceCaravanTiles,
  appendRoute,
  canEditRoute,
  caravanSave,
  caravanSpeedMod,
  clearRoute,
  createCaravan,
  hasRoute,
  isRolling,
  loadCaravan,
  setRoute,
  type CaravanEvent,
  type CaravanState,
  type CaravanTarget,
} from '../sim/caravan';
import { planRoute } from '../world/route-plan';
import {
  convoyAheadPoint,
  mapYawToArea,
  tileToLocal,
  type AreaFrame,
  type ConvoyBounds,
  type ConvoyMode,
} from '../sim/convoy';
import { exploredTileKeys, tileExplored } from '../sim/fog';
import { defaultPlayerState } from '../sim/player';
import { Rng } from '../world/noise';
import { spawnEntities, spawnResidents, stepEntities, stepResidentRoutines } from '../sim/entities';
import { generateChunk, neighborMap } from '../world/chunk-gen';
import {
  Biome,
  DEFAULT_WORLD_SETTINGS,
  GAME_HOURS_PER_REAL_SEC,
  TRAVEL_SIM_BUDGET_SEC,
  TRAVEL_SIM_STEP_SEC,
  TILE,
  chunkKey,
  biomeAt,
  clamp,
  clampSettings,
  nodeContaining,
  travelGameHours,
  wrapX,
  worldX,
  type ChunkData,
  type MapEntity,
  type MapNode,
  type PlayerState,
  type WorldData,
  type WorldSettings,
} from '../world/models';
import { tierForKind } from '../world/settlement-tiers';
import { defaultPlayerStart, generateWorld } from '../world/world-gen';
import { DEFAULT_WORLD_SEED } from '../world/index';

export type AreaSide = 'north' | 'east' | 'south' | 'west';

/** Edge-exit payload shared by the map and the 3D view. `pos` runs 0..1 along that edge. */
export interface AreaExit {
  side: AreaSide;
  pos: number;
  yaw: number;
  /** Escape. Put the traveller back on the tile they entered from. */
  cancel?: boolean;
}

export interface TownRef {
  id: string;
  name: string;
  x: number;
  y: number;
}

export interface HeroPose {
  x: number;
  y: number;
  yaw: number;
}

/** Inclusive world-tile span of the settlement the hero last entered. */
export interface PlaceFootprint {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface AreaEntry {
  placeId: string;
  placeName: string;
  tier: string | null;
}

export interface AreaHandoff {
  areaExport: AreaExport;
  entry: AreaEntry;
  /** Set when the area is a convoy window cut around the rolling caravan. */
  convoy?: ConvoyHandoff;
}

/** Where a convoy window sits: local metres ↔ fine world tiles, and its playable box. */
export interface ConvoyHandoff {
  frame: AreaFrame;
  bounds: ConvoyBounds;
  /** The place the window stands for. `adoptConvoyHandoff` makes it the current one. */
  town: { id: string; name: string; x: number; y: number };
  /** The wilderness window in world tiles. Adopting it files it in the zone history. */
  zone?: ZoneRect & { name: string };
}

/** Where a zoom-in would open: the window, and why that one. */
export interface ZoneChoice {
  rect: ZoneRect;
  /**
   * `remembered`: the traveller is inside a zone they have been in, so that exact
   * block again. `lean`: a fresh cut leaning down the road. `grid`: the snapped
   * window (no route). `town`: a settlement, which opens whole; the rect is its
   * footprint plus outskirts.
   */
  source: 'remembered' | 'lean' | 'grid' | 'town';
}

/**
 * How the hero starts in the zone a zoom-in opens. A structural subset of the
 * renderer's area entry: convoy mode and spot, or where the parked wagon stands.
 */
export interface ZoomEntry {
  convoyMode?: ConvoyMode;
  pos?: { x: number; z: number };
  yaw?: number;
  /** No convoy, on foot: park the wagon near here (area metres); null, the caravan is not here. */
  wagon?: { x: number; z: number } | null;
}

/** A spot to cut a convoy window around, and the road point it should lean toward (fine tiles). */
export interface ConvoyCut {
  x: number;
  y: number;
  ahead?: { x: number; y: number } | null;
}

export type WorldEvent =
  | { type: 'clock-tick'; rev: number }
  | { type: 'area-exit'; rev: number; exit: AreaExit }
  | { type: 'avatar-changed'; rev: number }
  | { type: 'loaded'; rev: number };

/** How far outside the town center an area exit places the hero. Farther than the enter radius. */
export const HERO_OUTSIDE_TOWN = 1.9;

export class WorldState {
  clockHours = START_HOUR;
  /** Party supplies. The wagon flag stays true so a later save can keep it. */
  party: PartyState = createParty();
  rev = 0;
  readonly events: WorldEvent[] = [];
  seed = DEFAULT_WORLD_SEED;
  hero: HeroPose = { x: 0, y: 0, yaw: 0 };
  avatar: PlayerAvatar = defaultPlayerAvatar();
  town: TownRef = { id: 'waystead', name: 'Waystead', x: 8, y: 8 };
  data: WorldData | null = null;
  entities: MapEntity[] = [];
  player: PlayerState = defaultPlayerState();
  footprint: PlaceFootprint | null = null;
  readonly chunks = new Map<string, ChunkData>();
  readonly visited = new Set<string>();
  /** The party's wagons on the map. Separate from the hero, who may scout on foot. */
  caravan: CaravanState = createCaravan(0, 0);
  /** Hero rides with the caravan. Any map move key sets this false (scouting). */
  heroAboard = true;
  /**
   * True while a 3D area is open. The clock no longer rolls the caravan; a
   * convoy area moves it by the metres its wagon covers (`rollConvoy`).
   */
  areaHold = false;
  /** Arrivals and stops since the scene last read them. */
  readonly caravanEvents: CaravanEvent[] = [];
  /**
   * The last zones entered, newest first (`ZONE_HISTORY_MAX`). The map outlines
   * them, and a zoom-in from inside one re-enters that exact block. Saved.
   */
  zones: ZoneRecord[] = [];
  /** Where the hero stood when the current area was entered. */
  private entryPose: HeroPose | null = null;
  private readonly areaCache = new Map<string, AreaExport>();
  private simRng = new Rng(DEFAULT_WORLD_SEED);
  private explored = new Set<string>();

  /** Build the seeded continent. Pass `keepHero` when a save already placed the walker. */
  beginGeneratedWorld(
    seed = this.seed,
    options?: { keepHero?: boolean; settings?: WorldSettings },
  ): void {
    this.seed = seed;
    this.entryPose = null;
    this.zones = [];
    this.areaCache.clear();
    // No settings: the classic 16x island on settlement generation 1. The game
    // always passes settings (new games use generation 2); tools and tests
    // rely on this fixed island.
    const settings =
      options?.settings ??
      clampSettings({
        ...DEFAULT_WORLD_SETTINGS,
        worldSource: 'island',
        worldScale: 16,
        settlementGen: 1,
      });
    this.data = generateWorld(seed, settings);
    this.chunks.clear();
    this.entities = [...spawnEntities(this.data, seed), ...spawnResidents(this.data, seed)];
    this.simRng = new Rng((seed ^ 0x91a2) >>> 0 || 1);
    this.visited.clear();
    this.explored = exploredTileKeys(this.data, this.visited);
    if (!options?.keepHero) {
      this.clockHours = START_HOUR;
      this.party = createParty();
      const start = defaultPlayerStart(this.data);
      this.hero = { x: start.x, y: start.y, yaw: 0 };
      this.caravan = createCaravan(start.x, start.y);
      this.caravan.todayDay = Math.floor(this.clockHours / 24);
      this.heroAboard = true;
      this.areaHold = false;
      const home = this.data.nodes.find((node) => node.id === 'ashfen') ?? this.data.nodes[0];
      if (home) this.rememberTown(home, false);
    } else {
      this.hero = {
        x: wrapX(this.hero.x, this.data.width),
        y: clamp(this.hero.y, 0.5, this.data.height - 0.5),
        yaw: this.hero.yaw,
      };
    }
    this.syncPlayer();
  }

  /**
   * Idle frame: the map clock and travellers advance together.
   * `hoursPerRealSec` is the zoomed map clock. Residents stay simulated, not drawn.
   */
  stepIdle(realSeconds: number, hoursPerRealSec = GAME_HOURS_PER_REAL_SECOND): void {
    if (!(realSeconds > 0)) return;
    const rate = hoursPerRealSec > 0 ? hoursPerRealSec : GAME_HOURS_PER_REAL_SECOND;
    this.advanceClock(realSeconds, rate);
    this.stepTravelers(realSeconds * (rate / GAME_HOURS_PER_REAL_SECOND));
  }

  /**
   * Idle map frame under the pace settings. With "time moves only when I
   * move" on this does nothing; off, a rolling caravan runs the clock at the
   * zoomed map rate times the map speed step. Returns whether time ran.
   */
  stepMapIdle(
    realSeconds: number,
    hoursPerRealSec: number,
    speed: number,
    onlyWhenMoving: boolean,
  ) {
    if (!this.mapClockRuns(false, onlyWhenMoving)) return false;
    this.stepIdle(realSeconds, hoursPerRealSec * Math.max(1, speed));
    return true;
  }

  /**
   * Charge a walk on the clock and step travellers by that same game time.
   * Distance is metres; pace is metres per game second. `speed` is the map
   * speed step: a faster walk covers more game time per frame, so the sim
   * budget grows with it instead of cutting the walk short.
   */
  advanceTravel(distanceMeters: number, paceMps: number, speed = 1): number {
    const hours = travelGameHours(distanceMeters, paceMps);
    if (hours <= 0) return 0;
    const budgetHours = TRAVEL_SIM_BUDGET_SEC * Math.max(1, speed) * GAME_HOURS_PER_REAL_SEC;
    const applied = Math.min(hours, budgetHours);
    let simSec = applied / GAME_HOURS_PER_REAL_SEC;
    while (simSec > 1e-8) {
      const step = Math.min(simSec, TRAVEL_SIM_STEP_SEC);
      this.stepTravelers(step);
      this.addHours(step * GAME_HOURS_PER_REAL_SEC);
      simSec -= step;
    }
    return applied;
  }

  /** Walk the hero. Any real step leaves the caravan: the hero is scouting on foot. */
  moveHero(dx: number, dy: number): void {
    if (dx !== 0 || dy !== 0) this.heroAboard = false;
    const world = this.data;
    if (!world) {
      this.hero = { ...this.hero, x: this.hero.x + dx, y: this.hero.y + dy };
      this.syncPlayer();
      return;
    }
    const x = worldX(world, this.hero.x + dx);
    const y = clamp(this.hero.y + dy, 0.5, world.height - 0.5);
    if (dx !== 0 || dy !== 0) this.hero.yaw = Math.atan2(dx, -dy);
    this.hero = { ...this.hero, x, y };
    this.syncPlayer();
  }

  settlementAt(x = this.hero.x, y = this.hero.y): MapNode | null {
    const world = this.data;
    if (!world) return null;
    const node = nodeContaining(world.nodes, x, y);
    if (!node || !tierForKind(node.kind)) return null;
    return node;
  }

  /** Name of the zone block at a map point: a settlement, else the wild biome there. */
  zoneNameAt(x: number, y: number): string {
    const world = this.data;
    if (!world) return 'the next zone';
    return (
      this.settlementAt(x, y)?.name ?? resolveConvoyArea(world, x, y)?.node.name ?? 'the next zone'
    );
  }

  /** Bake the place and remember its edge so the 3D exit lands outside it. */
  buildHandoff(node: MapNode): AreaHandoff {
    const world = this.data;
    if (!world) throw new Error('world is not generated');
    const key = tierForKind(node.kind) ? `settle:${node.id}` : `wild:${node.id}`;
    return this.bakeArea(world, node, key);
  }

  /**
   * Area for this world position. A settlement bakes the whole town.
   * Any other land bakes the snapped window around it. Deep water returns null.
   * Repeat calls for the same area reuse the cached export.
   */
  buildHandoffHere(x = this.hero.x, y = this.hero.y): AreaHandoff | null {
    const world = this.data;
    if (!world) return null;
    const resolved = resolveAreaAt(world, x, y);
    if (!resolved) return null;
    return this.bakeArea(world, resolved.node, resolved.cacheKey);
  }

  /**
   * The road about a zone-width ahead of `from` (the caravan by default): the
   * point a zone cut should lean toward. Null with no route, arrived, or when
   * the road ends right here. Fine tiles. A halted caravan still leans: the
   * leader will roll out, and the wagon needs the road ahead of it.
   */
  convoyAhead(from?: { x: number; y: number }): { x: number; y: number } | null {
    const c = this.caravan;
    if (!hasRoute(c) || c.along >= c.length) return null;
    return convoyAheadPoint(c.route, c.along, c.length, AREA_WINDOW_TILES, from);
  }

  /**
   * Convoy window around a point (the caravan, or a spot ahead of it on the
   * route), with the route painted through it as a track. Not cached:
   * the window moves with the wagons. Null in a settlement or on water.
   * Pass `ahead` (see `convoyAhead`) to lean the window down the road so the
   * point sits near the edge it came from; without it the window is centred.
   * Pass `fixed` to rebuild a remembered zone: that exact block, not a new cut.
   */
  buildConvoyHandoff(
    x = this.caravan.x,
    y = this.caravan.y,
    adopt = true,
    ahead: { x: number; y: number } | null = null,
    fixed: ZoneRect | null = null,
  ): AreaHandoff | null {
    const world = this.data;
    if (!world || !hasRoute(this.caravan)) return null;
    const resolved = fixed
      ? resolveConvoyWindowAt(world, fixed.x0, fixed.y0)
      : resolveConvoyArea(world, x, y, ahead);
    if (!resolved) return null;
    const node = resolved.node;
    const town = { id: node.id, name: node.name, x: node.cx, y: node.cy };
    const areaExport = buildAreaExport(world, node, {
      timeOfDayHours: this.clockHours,
      trail: this.caravan.route,
    });
    const frame: AreaFrame = {
      innerOrigin: { ...areaExport.area.innerOrigin },
      metersPerTile: areaExport.units.metersPerTile,
    };
    const min = tileToLocal(frame, resolved.minX, resolved.minY);
    const max = tileToLocal(frame, resolved.maxX + 1, resolved.maxY + 1);
    const handoff: AreaHandoff = {
      areaExport,
      entry: { placeId: node.id, placeName: node.name, tier: tierForKind(node.kind) },
      convoy: {
        frame,
        bounds: { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z },
        town,
        zone: {
          x0: resolved.minX,
          y0: resolved.minY,
          x1: resolved.maxX + 1,
          y1: resolved.maxY + 1,
          name: node.name,
        },
      },
    };
    if (adopt && handoff.convoy) this.adoptConvoyHandoff(handoff.convoy);
    return handoff;
  }

  /**
   * A settlement baked whole, with the caravan's route driven through it: the
   * same convoy frame and box as a wild window, so the one wagon rolls through
   * town and out of it. Null off a settlement or with no route.
   */
  buildSettlementConvoyHandoff(x = this.caravan.x, y = this.caravan.y): AreaHandoff | null {
    const world = this.data;
    if (!world || !hasRoute(this.caravan)) return null;
    const resolved = resolveAreaAt(world, x, y);
    if (!resolved || !resolved.cacheKey.startsWith('settle:')) return null;
    const handoff = this.bakeArea(world, resolved.node, resolved.cacheKey);
    const areaExport = handoff.areaExport;
    const frame: AreaFrame = {
      innerOrigin: { ...areaExport.area.innerOrigin },
      metersPerTile: areaExport.units.metersPerTile,
    };
    const min = tileToLocal(frame, resolved.minX, resolved.minY);
    const max = tileToLocal(frame, resolved.maxX + 1, resolved.maxY + 1);
    const node = resolved.node;
    return {
      ...handoff,
      convoy: {
        frame,
        bounds: { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z },
        town: { id: node.id, name: node.name, x: node.cx, y: node.cy },
      },
    };
  }

  /**
   * The zone a zoom-in opens, and how the hero starts in it. There is one
   * wagon, and it is the caravan: with a route it is driven along it (a
   * convoy zone, in the wilds or through a town), wherever the zoom lands.
   * Riding, the zone is cut at the wagon and leans down the road. On foot it
   * is cut where the hero stands, and the wagon is in it only if the caravan
   * is. With no route the wagons park; on foot, beside the caravan if it is
   * in this area, else nowhere here.
   */
  zoomInPlan(): { handoff: AreaHandoff | null; entry: ZoomEntry } {
    const aboard = this.heroAboard;
    const at = aboard ? this.caravan : this.hero;
    // Inside a zone already visited, the same block opens again.
    const choice = this.zoneChoice();
    const known = choice?.source === 'remembered' ? choice.rect : null;
    if (hasRoute(this.caravan)) {
      const handoff =
        this.buildConvoyHandoff(at.x, at.y, true, aboard ? this.convoyAhead() : null, known) ??
        this.buildSettlementConvoyHandoff(at.x, at.y);
      if (handoff?.convoy) {
        // A wild convoy zone is filed when adopted; a town is filed here.
        if (choice?.source === 'town') this.noteTownEntered(choice.rect, handoff.entry.placeName);
        if (aboard) return { handoff, entry: { convoyMode: 'walk' } };
        const { frame, bounds } = handoff.convoy;
        const pos = tileToLocal(frame, this.hero.x, this.hero.y);
        const wild = this.settlementAt(at.x, at.y) === null;
        const inside =
          pos.x > bounds.minX + 2 &&
          pos.x < bounds.maxX - 2 &&
          pos.z > bounds.minZ + 2 &&
          pos.z < bounds.maxZ - 2;
        // In the wilds the hero lands where they stood; a town keeps its own spawn.
        return {
          handoff,
          entry:
            wild && inside
              ? { convoyMode: 'free', pos, yaw: mapYawToArea(this.hero.yaw) }
              : { convoyMode: 'free' },
        };
      }
    }
    const handoff = known ? this.buildZoneHandoff(known) : this.buildHandoffHere(at.x, at.y);
    // Convoy zones are filed when adopted; the no-route window is filed here.
    if (handoff && choice && choice.source !== 'lean') {
      if (choice.source === 'town') this.noteTownEntered(choice.rect, handoff.entry.placeName);
      else this.noteZoneEntered({ ...choice.rect, name: handoff.entry.placeName });
    }
    if (!handoff || aboard) return { handoff, entry: {} };
    const frame: AreaFrame = {
      innerOrigin: { ...handoff.areaExport.area.innerOrigin },
      metersPerTile: handoff.areaExport.units.metersPerTile,
    };
    const entry: ZoomEntry = { wagon: tileToLocal(frame, this.caravan.x, this.caravan.y) };
    // In the wilds the hero lands where they stood, as with a routed caravan, so a traveler
    // next to them on the map is next to them in 3D. A town keeps its own spawn.
    const bounds = handoff.areaExport.area.worldBounds;
    const min = tileToLocal(frame, bounds.x0, bounds.y0);
    const max = tileToLocal(frame, bounds.x1 + 1, bounds.y1 + 1);
    const pos = tileToLocal(frame, this.hero.x, this.hero.y);
    const inside = pos.x > min.x + 2 && pos.x < max.x - 2 && pos.z > min.z + 2 && pos.z < max.z - 2;
    if (this.settlementAt(at.x, at.y) === null && inside) {
      entry.pos = pos;
      entry.yaw = mapYawToArea(this.hero.yaw);
    }
    return { handoff, entry };
  }

  /** Map to area frame plus fine-tile window for an export, for the people mapping. */
  private areaPeopleContext(areaExport: AreaHandoff['areaExport']): AreaNpcContext | null {
    const world = this.data;
    if (!world) return null;
    return {
      frame: {
        innerOrigin: { ...areaExport.area.innerOrigin },
        metersPerTile: areaExport.units.metersPerTile,
      },
      bounds: { ...areaExport.area.worldBounds },
      world,
      hours: this.clockHours,
    };
  }

  /**
   * The travelers, caravans, and hosts on the map inside this area, as the
   * export's `npcs` snapshot (area metres). Null with nobody there.
   */
  areaPeople(areaExport: AreaHandoff['areaExport']): AreaNpcSnapshot | null {
    const ctx = this.areaPeopleContext(areaExport);
    if (!ctx) return null;
    const at = this.heroAboard ? this.caravan : this.hero;
    // The hero lands where they stood on the map in the wilds, and beside the wagon with a route.
    // A town spawns them at its own gate, and a parked wagon with no route spawns them at the
    // area's own spawn: neither is "where they stood", so nobody is pulled toward them.
    const lands =
      this.settlementAt(at.x, at.y) === null && (!this.heroAboard || hasRoute(this.caravan));
    return areaNpcSnapshot(ctx, this.entities, at, lands);
  }

  /**
   * The handoff with the map's people in it. `bakeArea` caches its export and
   * `npcs` is not part of the hash, so this hands back a shallow copy and the
   * cached export stays as baked.
   */
  handoffWithPeople(handoff: AreaHandoff): AreaHandoff {
    const npcs = this.areaPeople(handoff.areaExport);
    if (!npcs) return handoff;
    return { ...handoff, areaExport: { ...handoff.areaExport, npcs } };
  }

  /** Write where the 3D people ended up back to the map. Returns how many moved. */
  syncAreaPeople(areaExport: AreaHandoff['areaExport'], poses: readonly AreaNpcPose[]): number {
    const ctx = this.areaPeopleContext(areaExport);
    if (!ctx || !poses.length) return 0;
    return applyAreaNpcPoses(ctx.world, this.entities, ctx.frame, poses);
  }

  /**
   * The zone a zoom-in would open right now, without opening it: the block the
   * map previews. It follows `zoomInPlan`: where the zoom lands (the caravan
   * when riding, the hero on foot), a zone already visited if the traveller is
   * well inside one, else a fresh cut (down the road with a route, snapped
   * without). A settlement previews its whole box (footprint plus outskirts). Null on deep water.
   */
  zoneChoice(): ZoneChoice | null {
    const world = this.data;
    if (!world) return null;
    const aboard = this.heroAboard;
    const at = aboard ? this.caravan : this.hero;
    const town = this.settlementAt(at.x, at.y);
    if (town) return { rect: settlementZoneRect(world, town), source: 'town' };
    const stand = landStandAt(world, at.x, at.y);
    if (!stand) return null;
    const known = zoneContaining(this.zones, at.x, at.y, ZONE_REENTRY_MARGIN_TILES, world.width);
    if (known) {
      return {
        rect: { x0: known.x0, y0: known.y0, x1: known.x1, y1: known.y1 },
        source: 'remembered',
      };
    }
    if (hasRoute(this.caravan)) {
      const ahead = aboard ? this.convoyAhead() : null;
      return { rect: convoyWindowRect(world, at.x, at.y, ahead), source: 'lean' };
    }
    return { rect: gridWindowRect(world, stand.x, stand.y), source: 'grid' };
  }

  /** File a town the party just entered as the newest zone. */
  private noteTownEntered(rect: ZoneRect, name: string): void {
    this.noteZoneEntered({ ...rect, name, kind: 'town' });
  }

  /** File a zone the party just entered as the newest. Repeats move to the front. */
  noteZoneEntered(zone: ZoneRect & { name: string; kind?: ZoneKind }): void {
    this.zones = rememberZone(this.zones, zone, this.clockHours);
  }

  /** A remembered zone baked whole and cached, with no road through it (no route). */
  private buildZoneHandoff(rect: ZoneRect): AreaHandoff | null {
    const world = this.data;
    if (!world) return null;
    const resolved = resolveConvoyWindowAt(world, rect.x0, rect.y0);
    return this.bakeArea(world, resolved.node, resolved.cacheKey);
  }

  /**
   * Make a convoy window the current place. A window cut ahead of time
   * (`adopt` false) must not move the town or exit pose while the old window
   * is still on screen; the swap adopts it.
   */
  adoptConvoyHandoff(convoy: ConvoyHandoff): void {
    if (convoy.zone) this.noteZoneEntered(convoy.zone);
    this.entryPose = { x: this.caravan.x, y: this.caravan.y, yaw: this.caravan.yaw };
    this.footprint = null;
    this.town = { ...convoy.town };
  }

  /** True when the map clock should run this frame. See `mapClockRuns`. */
  mapClockRuns(heroMoving: boolean, onlyWhenMoving = false): boolean {
    return mapTimeRuns(this.caravan, heroMoving, onlyWhenMoving);
  }

  /** Roll the caravan by the metres the 3D convoy wagon covered. */
  rollConvoy(tiles: number): number {
    if (!(tiles > 0) || !isRolling(this.caravan)) return 0;
    return this.applyRoll(advanceCaravanTiles(this.caravan, tiles, this.caravanEnv()));
  }

  /** Put the hero back on the map after a convoy area: aboard, or where they walked to. */
  leaveConvoy(at: { x: number; y: number; yaw: number }, aboard: boolean): void {
    const world = this.data;
    if (aboard) {
      this.heroAboard = true;
      this.hero = { x: this.caravan.x, y: this.caravan.y, yaw: this.caravan.yaw };
    } else {
      this.heroAboard = false;
      const x = world ? wrapX(at.x, world.width) : at.x;
      const y = world ? clamp(at.y, 0.5, world.height - 0.5) : at.y;
      this.hero = { x, y, yaw: at.yaw };
    }
    this.syncPlayer();
  }

  isExplored(x: number, y: number): boolean {
    const world = this.data;
    if (!world) return true;
    return tileExplored(world, x, y, this.explored);
  }

  /** Generate a few street chunks per frame so a zoom-in does not hitch. */
  ensureChunks(x0: number, y0: number, x1: number, y1: number, budget = 8): ChunkData[] {
    const world = this.data;
    const made: ChunkData[] = [];
    if (!world) return made;
    for (let y = y0; y <= y1 && made.length < budget; y++) {
      for (let x = x0; x <= x1 && made.length < budget; x++) {
        const key = chunkKey(x, y);
        if (this.chunks.has(key)) continue;
        const chunk = generateChunk(world, x, y, neighborMap(this.chunks, x, y));
        this.chunks.set(key, chunk);
        made.push(chunk);
      }
    }
    return made;
  }

  advanceClock(realSeconds: number, hoursPerRealSec = GAME_HOURS_PER_REAL_SECOND): void {
    if (!(realSeconds > 0) || !(hoursPerRealSec > 0)) return;
    this.addHours(realSeconds * hoursPerRealSec);
  }

  /** Drop the hero on the map tile that matches how they left the 3D area. */
  placeHeroOutside(exit: AreaExit): void {
    const world = this.data;
    const landed = landAfterAreaExit(
      exit,
      this.footprint,
      this.entryPose,
      this.town,
      world ? { width: world.width, height: world.height } : null,
    );
    this.hero = landed;
    if (!exit.cancel) this.heroAboard = false;
    this.syncPlayer();
    this.record({ type: 'area-exit', rev: this.bump(), exit: { ...exit } });
  }

  /** Spend TU or sleep from the wagon. Play activities open a minigame instead. */
  useWagon(id: WagonActionId): string {
    const result = applyWagonAction(this.party, id, tuOfDay(this.clockHours));
    this.party = result.party;
    if (result.tu > 0) this.addHours(hoursForTu(result.tu));
    if (result.sleep) {
      const day = Math.floor(this.clockHours / 24);
      const target = (day + 1) * 24;
      this.addHours(Math.max(sleepHours(this.clockHours), target - this.clockHours), false);
    }
    return result.message;
  }

  /**
   * One place for a finished minigame: party, purse, and clock.
   * The save writes this same party the next time the game persists.
   */
  applyMinigameResult(result: MinigameResult): ResolvedMinigame {
    const resolved = resolveMinigame(this.party, result);
    this.party = resolved.party;
    if (resolved.tu > 0) this.addHours(hoursForTu(resolved.tu));
    return resolved;
  }

  load(core: PackedWorld): void {
    this.clockHours = core.clockHours;
    this.party = normalizeParty(core.party);
    this.seed = core.worldSeed;
    this.hero = {
      x: core.player.mapX,
      y: core.player.mapY,
      yaw: core.player.yaw,
    };
    this.avatar = copyAvatar(core.player.avatar, core.player.name);
    if (this.data) {
      this.hero = {
        x: wrapX(this.hero.x, this.data.width),
        y: clamp(this.hero.y, 0.5, this.data.height - 0.5),
        yaw: this.hero.yaw,
      };
    }
    this.zones = normalizeZones(
      core.zones,
      this.data ? { width: this.data.width, height: this.data.height } : undefined,
    );
    const loaded = loadCaravan(core.caravan, this.hero);
    this.caravan = loaded.caravan;
    // A hero saved away from the wagons is scouting, whatever the flag says.
    const apart = Math.hypot(this.hero.x - this.caravan.x, this.hero.y - this.caravan.y) > 1;
    this.heroAboard = loaded.heroAboard && !apart;
    this.areaHold = false;
    this.syncPlayer();
    this.record({ type: 'loaded', rev: this.bump() });
  }

  setAvatar(avatar: PlayerAvatar): void {
    this.avatar = copyAvatar(avatar, avatar.name);
    this.record({ type: 'avatar-changed', rev: this.bump() });
  }

  toPacked(meta: { gameVersion: string; cfPin: CfPin; playerName?: string }): PackedWorld {
    const avatar = copyAvatar(this.avatar, this.avatar.name || meta.playerName || 'Traveller');
    const player: PlayerSave = {
      name: avatar.name,
      mapX: this.hero.x,
      mapY: this.hero.y,
      yaw: this.hero.yaw,
      avatar,
    };
    return {
      clockHours: this.clockHours,
      worldSeed: this.seed,
      player,
      party: partySave(this.party),
      caravan: caravanSave(this.caravan, this.heroAboard),
      zones: zonesSave(this.zones),
      ...(this.data ? { worldSettings: copyWorldSettings(this.data.settings) } : {}),
      gameVersion: meta.gameVersion,
      cfPin: { ...meta.cfPin },
    };
  }

  // ---------- caravan ----------

  /** Speed modifier for the caravan at a point: morale, mountains, wagon hook. */
  caravanSpeedAt(x = this.caravan.x, y = this.caravan.y): number {
    const world = this.data;
    const biome = world ? biomeAt(world, wrapX(x, world.width), y) : Biome.Plains;
    return caravanSpeedMod({
      morale: this.party.morale,
      inMountains: biome === Biome.Mountain || biome === Biome.Snow,
    });
  }

  /**
   * Route the caravan to a target. `append` adds a leg from the current
   * route end (Shift+click waypoints). Passengers cannot change the route.
   */
  routeCaravanTo(target: CaravanTarget, append = false): { ok: boolean; message: string } {
    const world = this.data;
    if (!world) return { ok: false, message: 'No map yet.' };
    if (!canEditRoute(this.caravan)) {
      return { ok: false, message: 'You ride as a passenger. The leader sets the route.' };
    }
    const extend = append && hasRoute(this.caravan);
    const lastTarget = this.caravan.targets.at(-1);
    const from = extend && lastTarget ? lastTarget : { x: this.caravan.x, y: this.caravan.y };
    const plan = planRoute(world, from, target);
    const label = target.name ?? 'that spot';
    if (!plan) return { ok: false, message: `No overland route to ${label}.` };
    if (extend) {
      this.caravan = appendRoute(this.caravan, plan.points, target);
      return { ok: true, message: `Waypoint added: ${label}.` };
    }
    // The leader decides when the wagon moves. A caravan that is already
    // rolling keeps rolling on the new route; an idle or halted one waits for
    // Roll out, so setting a route never starts the wagon behind the leader's back.
    const rolling = isRolling(this.caravan);
    this.caravan = setRoute(this.caravan, plan.points, [target], !rolling);
    this.caravan.todayDay = Math.floor(this.clockHours / 24);
    return {
      ok: true,
      message: rolling
        ? `Route set to ${label}. Still rolling.`
        : `Route set to ${label}. Halted: press H to roll out.`,
    };
  }

  clearCaravanRoute(): boolean {
    if (!canEditRoute(this.caravan)) return false;
    this.caravan = clearRoute(this.caravan);
    return true;
  }

  /** Halt or roll out. Passengers cannot. */
  setCaravanHalted(halted: boolean): boolean {
    if (!canEditRoute(this.caravan)) return false;
    this.caravan = { ...this.caravan, halted };
    return true;
  }

  /**
   * The leader's one Halt / Roll out command. The map, the 3D wilds and 3D
   * towns all run this same method (key H, the toolbar button, the caravan
   * card button), so the answer never depends on where the hero stands.
   * `message` is the short toast line.
   */
  toggleCaravanHalt(): { ok: boolean; halted: boolean; message: string } {
    const halted = this.caravan.halted;
    if (!canEditRoute(this.caravan)) {
      return { ok: false, halted, message: 'The leader decides when to stop.' };
    }
    if (!hasRoute(this.caravan)) {
      return {
        ok: false,
        halted,
        message: 'No route yet. Click a town, site, or land to set one.',
      };
    }
    this.setCaravanHalted(!halted);
    return {
      ok: true,
      halted: !halted,
      message: halted ? 'Rolling out.' : 'Halted. Press H to roll out.',
    };
  }

  /** Snap the hero back onto the caravan and ride along. */
  rejoinCaravan(): void {
    this.heroAboard = true;
    this.hero = { ...this.hero, x: this.caravan.x, y: this.caravan.y, yaw: this.caravan.yaw };
    this.syncPlayer();
  }

  /** Step off the wagon to scout on foot. */
  leaveCaravan(): void {
    this.heroAboard = false;
  }

  /** Drain arrivals and stops for the HUD. */
  takeCaravanEvents(): CaravanEvent[] {
    return this.caravanEvents.splice(0, this.caravanEvents.length);
  }

  private rollCaravan(tu: number): void {
    if (this.areaHold || !(tu > 0)) return;
    this.applyRoll(advanceCaravan(this.caravan, tu, this.caravanEnv()));
  }

  private caravanEnv() {
    return {
      day: Math.floor((this.clockHours + 1e-9) / 24),
      speedAt: (x: number, y: number) => this.caravanSpeedAt(x, y),
    };
  }

  private applyRoll(stepped: {
    caravan: CaravanState;
    events: CaravanEvent[];
    units: number;
  }): number {
    const world = this.data;
    const moved = stepped.caravan;
    if (world) moved.x = worldX(world, moved.x);
    this.caravan = moved;
    for (const event of stepped.events) this.caravanEvents.push(event);
    if (this.caravanEvents.length > 8) this.caravanEvents.splice(0, this.caravanEvents.length - 8);
    if (this.heroAboard && stepped.units > 0) {
      this.hero = { ...this.hero, x: moved.x, y: moved.y, yaw: moved.yaw };
      this.syncPlayer();
    }
    return stepped.units;
  }

  /** `travel` false for sleep: the clock jumps but the wagons stay put. */
  private addHours(hours: number, travel = true): void {
    if (!(hours > 0)) return;
    const beforeDay = Math.floor(this.clockHours / 24 + 1e-9);
    const before = Math.floor(this.clockHours * 60);
    this.clockHours += hours;
    if (travel) this.rollCaravan(hours / HOURS_PER_TU);
    const afterDay = Math.floor((this.clockHours + 1e-6) / 24);
    const nights = Math.min(30, Math.max(0, afterDay - beforeDay));
    for (let i = 0; i < nights; i++) this.party = applyOvernight(this.party);
    const after = Math.floor(this.clockHours * 60);
    if (after !== before) this.record({ type: 'clock-tick', rev: this.bump() });
  }

  private stepTravelers(dt: number): void {
    const world = this.data;
    if (!world || !(dt > 0)) return;
    stepResidentRoutines(this.entities, this.clockHours);
    stepEntities(world, this.entities, dt, this.simRng);
  }

  private syncPlayer(): void {
    const facing = facingFromYaw(this.hero.yaw);
    this.player = {
      ...this.player,
      id: this.player.id || defaultPlayerState().id,
      x: this.hero.x,
      y: this.hero.y,
      facing,
    };
  }

  private bakeArea(world: WorldData, node: MapNode, cacheKey: string): AreaHandoff {
    this.entryPose = { x: this.hero.x, y: this.hero.y, yaw: this.hero.yaw };
    this.rememberTown(node, true);
    if (world.nodes.some((item) => item.id === node.id) && tierForKind(node.kind)) {
      this.visited.add(node.id);
      this.explored = exploredTileKeys(world, this.visited);
    }
    let areaExport = this.areaCache.get(cacheKey);
    if (!areaExport) {
      const now = (globalThis as { performance?: { now(): number } }).performance;
      const exportStarted = now ? now.now() : Date.now();
      areaExport = buildAreaExport(world, node, { timeOfDayHours: this.clockHours });
      if (IS_DEV) {
        (globalThis as { __tbExportMs?: number }).__tbExportMs = Math.round(
          (now ? now.now() : Date.now()) - exportStarted,
        );
      }
      this.areaCache.set(cacheKey, areaExport);
    } else {
      areaExport.meta.timeOfDayHours = Math.round(this.clockHours * 1000) / 1000;
    }
    return {
      areaExport,
      entry: {
        placeId: node.id,
        placeName: node.name,
        tier: tierForKind(node.kind),
      },
    };
  }

  private rememberTown(node: MapNode, withFootprint: boolean): void {
    this.town = { id: node.id, name: node.name, x: node.cx, y: node.cy };
    if (!withFootprint) {
      this.footprint = null;
      return;
    }
    const tiles = node.tiles ?? [];
    if (!tiles.length) {
      this.footprint = null;
      return;
    }
    let minX = tiles[0]!.x;
    let maxX = tiles[0]!.x;
    let minY = tiles[0]!.y;
    let maxY = tiles[0]!.y;
    for (const tile of tiles) {
      if (tile.x < minX) minX = tile.x;
      if (tile.x > maxX) maxX = tile.x;
      if (tile.y < minY) minY = tile.y;
      if (tile.y > maxY) maxY = tile.y;
    }
    this.footprint = { minX, minY, maxX, maxY };
  }

  private bump(): number {
    this.rev += 1;
    return this.rev;
  }

  private record(event: WorldEvent): void {
    this.events.push(event);
    if (this.events.length > 32) this.events.shift();
  }
}

export function createWorld(town: TownRef, seed = DEFAULT_WORLD_SEED): WorldState {
  const world = new WorldState();
  world.seed = seed;
  world.town = { ...town };
  world.hero = { x: town.x - 2.5, y: town.y, yaw: 0 };
  world.caravan = createCaravan(world.hero.x, world.hero.y);
  world.clockHours = START_HOUR;
  return world;
}

export interface MapBounds {
  width: number;
  height: number;
}

/**
 * World tile under the drawn traveller. The map draws them at `hero * TILE`
 * and zooms with a uniform scale, so the tile does not change with zoom.
 */
export function heroTileOnScreen(
  heroX: number,
  heroY: number,
  cameraX: number,
  cameraY: number,
  scale: number,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  const safe = Math.max(scale, 1e-6);
  const sx = viewW / 2 + (heroX - cameraX) * TILE * safe;
  const sy = viewH / 2 + (heroY - cameraY) * TILE * safe;
  const wx = cameraX + (sx - viewW / 2) / (safe * TILE);
  const wy = cameraY + (sy - viewH / 2) / (safe * TILE);
  return { x: Math.floor(wx + 1e-8), y: Math.floor(wy + 1e-8) };
}

/**
 * Where a 3D exit stands on the map.
 * Escape returns to the entry tile. Walking off an edge stands in the centre
 * of the tile just outside that edge, lined up with where they crossed.
 */
export function landAfterAreaExit(
  exit: AreaExit,
  foot: PlaceFootprint | null,
  entry: HeroPose | null,
  town: { x: number; y: number },
  bounds: MapBounds | null,
): HeroPose {
  if (exit.cancel && entry) return fitHero(entry.x, entry.y, entry.yaw, bounds);
  if (foot) {
    const pos = clamp01(exit.pos);
    const spanX = Math.max(0, foot.maxX - foot.minX);
    const spanY = Math.max(0, foot.maxY - foot.minY);
    let x = foot.minX + 0.5 + pos * spanX;
    let y = foot.minY + 0.5 + pos * spanY;
    switch (exit.side) {
      case 'north':
        y = foot.minY - 0.5;
        break;
      case 'south':
        y = foot.maxY + 1.5;
        break;
      case 'west':
        x = foot.minX - 0.5;
        break;
      case 'east':
        x = foot.maxX + 1.5;
        break;
      default: {
        const unknown: never = exit.side;
        throw new Error(`unknown exit side ${String(unknown)}`);
      }
    }
    return fitHero(x, y, exit.yaw, bounds);
  }
  const along = (clamp01(exit.pos) - 0.5) * 1.4;
  let x = town.x;
  let y = town.y;
  switch (exit.side) {
    case 'north':
      x = town.x + along;
      y = town.y - HERO_OUTSIDE_TOWN;
      break;
    case 'south':
      x = town.x + along;
      y = town.y + HERO_OUTSIDE_TOWN;
      break;
    case 'west':
      x = town.x - HERO_OUTSIDE_TOWN;
      y = town.y + along;
      break;
    case 'east':
      x = town.x + HERO_OUTSIDE_TOWN;
      y = town.y + along;
      break;
    default: {
      const unknown: never = exit.side;
      throw new Error(`unknown exit side ${String(unknown)}`);
    }
  }
  return fitHero(x, y, exit.yaw, bounds);
}

function fitHero(x: number, y: number, yaw: number, bounds: MapBounds | null): HeroPose {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 0.5;
  const safeYaw = Number.isFinite(yaw) ? yaw : 0;
  if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) {
    return { x: safeX, y: safeY, yaw: safeYaw };
  }
  return {
    x: wrapX(safeX, bounds.width),
    y: clamp(safeY, 0.5, Math.max(0.5, bounds.height - 0.5)),
    yaw: safeYaw,
  };
}

function copyAvatar(avatar: PlayerAvatar | undefined, name: string): PlayerAvatar {
  if (!isPlayerAvatar(avatar)) return defaultPlayerAvatar(name || 'Traveller');
  return canonicalizeAvatar({
    name: avatar.name,
    seed: avatar.seed,
    profileEntry: JSON.parse(JSON.stringify(avatar.profileEntry)) as PlayerAvatar['profileEntry'],
    generatorVersion: avatar.generatorVersion,
    recipeHash: avatar.recipeHash,
    race: avatar.race,
    gender: avatar.gender,
    engine: avatar.engine === 'cf2' ? 'cf2' : 'cf1',
    recipe: avatar.recipe
      ? (JSON.parse(JSON.stringify(avatar.recipe)) as PlayerAvatar['recipe'])
      : undefined,
    legacyRecipe: avatar.legacyRecipe
      ? (JSON.parse(JSON.stringify(avatar.legacyRecipe)) as PlayerAvatar['legacyRecipe'])
      : undefined,
  });
}

function partySave(party: PartyState): PartySave {
  return {
    hasWagon: party.hasWagon,
    rawFood: party.rawFood,
    meals: party.meals,
    morale: party.morale,
    hungry: party.hungry,
    dirtyDishes: party.dirtyDishes,
    coins: party.coins,
  };
}

function facingFromYaw(yaw: number): 0 | 1 | 2 | 3 {
  const dx = Math.sin(yaw);
  const dy = -Math.cos(yaw);
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 2;
  return dy < 0 ? 3 : 0;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function copyWorldSettings(settings: WorldSettings): WorldSettings {
  return {
    ...settings,
    landSketch: settings.landSketch ? [...settings.landSketch] : null,
  };
}
