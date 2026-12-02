/**
 * What a player may see of a location. The data layer
 * (`location-contents.ts`) keeps everything; this catalog says which field
 * would need what before prod shows it.
 *
 * Gating is OFF (`REVEAL_GATING`): Alex's call on Dec 2 was to show everything
 * for now. `reveal()` therefore says yes to every field. The gates below, and
 * `revealGated()` that reads them, stay as a first draft for later tuning
 * (knowledge, skills, familiarity with the place, and time spent there). Flip
 * the flag to bring them back.
 */

/** Master switch for field gating. Off: every field is shown to everyone. */
export const REVEAL_GATING = false;

export type FieldGroup = 'identity' | 'people' | 'land' | 'buildings' | 'layout' | 'debug';

export interface FieldGate {
  /** A knowledge flag the player must hold, e.g. `lore:cultures`. */
  knowledge?: string;
  /** A skill and the minimum level. */
  skill?: { id: string; min: number };
  /** Familiarity with the place, 0..1 (visits, talks, maps bought). */
  familiarity?: number;
  /** Days spent in or near the place. */
  days?: number;
  /** Never shown outside dev (generator internals). */
  devOnly?: boolean;
}

export interface FieldSpec {
  id: string;
  label: string;
  group: FieldGroup;
  gate: FieldGate;
  /** Why the gate is what it is. */
  note?: string;
}

/** Every field the location browser can show. Ids are stable. */
export const LOCATION_FIELDS = [
  { id: 'name', label: 'Name', group: 'identity', gate: {} },
  { id: 'class', label: 'Class', group: 'identity', gate: {}, note: 'Seen from the road.' },
  { id: 'tier', label: 'Tier', group: 'identity', gate: { familiarity: 0.1 } },
  { id: 'biome', label: 'Biome', group: 'land', gate: {} },
  { id: 'culture', label: 'Culture', group: 'people', gate: { familiarity: 0.2 } },
  {
    id: 'satellite',
    label: 'Satellite of',
    group: 'identity',
    gate: { knowledge: 'region:map', familiarity: 0.2 },
  },
  { id: 'landUse', label: 'Land use', group: 'land', gate: {} },
  { id: 'size', label: 'Size', group: 'land', gate: { familiarity: 0.1 } },
  {
    id: 'footprintBiomes',
    label: 'Ground',
    group: 'land',
    gate: { skill: { id: 'survey', min: 1 } },
  },
  {
    id: 'population',
    label: 'Population',
    group: 'people',
    gate: { familiarity: 0.4, days: 1 },
    note: 'An estimate once you have stayed a night.',
  },
  {
    id: 'census',
    label: 'Census detail',
    group: 'people',
    gate: { knowledge: 'civic:census', familiarity: 0.7 },
  },
  { id: 'buildingCount', label: 'Buildings', group: 'buildings', gate: { familiarity: 0.3 } },
  {
    id: 'buildingRoles',
    label: 'Buildings by role',
    group: 'buildings',
    gate: { familiarity: 0.5 },
  },
  {
    id: 'buildingTypes',
    label: 'Buildings by type',
    group: 'buildings',
    gate: { skill: { id: 'masonry', min: 1 }, familiarity: 0.5 },
  },
  {
    id: 'buildingList',
    label: 'Building list',
    group: 'buildings',
    gate: { familiarity: 0.8, days: 3 },
  },
  {
    id: 'buildingSet',
    label: 'Building set',
    group: 'layout',
    gate: { knowledge: 'lore:architecture' },
  },
  { id: 'layout', label: 'Layout', group: 'layout', gate: { familiarity: 0.6 } },
  { id: 'defences', label: 'Defences', group: 'layout', gate: { familiarity: 0.3 } },
  { id: 'satellites', label: 'Satellites', group: 'identity', gate: { knowledge: 'region:map' } },
  { id: 'poiKind', label: 'Kind', group: 'identity', gate: {} },
  { id: 'nearest', label: 'Nearest place', group: 'land', gate: { knowledge: 'region:map' } },
  { id: 'chunkBiomes', label: 'Biomes', group: 'land', gate: { skill: { id: 'survey', min: 1 } } },
  { id: 'chunkCultures', label: 'Cultures', group: 'people', gate: { knowledge: 'lore:cultures' } },
  {
    id: 'territory',
    label: 'Territory',
    group: 'people',
    gate: { knowledge: 'lore:cultures', skill: { id: 'survey', min: 2 } },
  },
  {
    id: 'faction',
    label: 'Faction influence',
    group: 'people',
    gate: { knowledge: 'region:map', familiarity: 0.3 },
    note: 'Soft: who a place leans on, not who owns it.',
  },
  {
    id: 'factions',
    label: 'Factions',
    group: 'people',
    gate: { knowledge: 'lore:cultures' },
  },
  { id: 'poiStructure', label: 'Structure', group: 'layout', gate: { familiarity: 0.2 } },
  { id: 'poiLoot', label: 'Loot and resources', group: 'layout', gate: { familiarity: 0.6 } },
  { id: 'dropped', label: 'Dropped lots', group: 'debug', gate: { devOnly: true } },
  { id: 'warnings', label: 'Warnings', group: 'debug', gate: { devOnly: true } },
  { id: 'notes', label: 'Planner notes', group: 'debug', gate: { devOnly: true } },
  { id: 'gaps', label: 'Known gaps', group: 'debug', gate: { devOnly: true } },
  { id: 'ids', label: 'Ids and seeds', group: 'debug', gate: { devOnly: true } },
] as const satisfies readonly FieldSpec[];

export type LocationField = (typeof LOCATION_FIELDS)[number]['id'];

const BY_ID = new Map<string, FieldSpec>(LOCATION_FIELDS.map((f) => [f.id, f]));

export function fieldSpec(id: LocationField): FieldSpec {
  return BY_ID.get(id)!;
}

/** What the player brings. Missing parts count as nothing known. */
export interface PlayerContext {
  /** Dev reveals every field. */
  dev?: boolean;
  knowledge?: readonly string[];
  skills?: Readonly<Record<string, number>>;
  /** Place id → 0..1. */
  familiarity?: Readonly<Record<string, number>>;
  /** Place id → days spent there. */
  days?: Readonly<Record<string, number>>;
}

export const DEV_CONTEXT: PlayerContext = { dev: true };
/** A player who knows nothing yet. */
export const NEW_PLAYER_CONTEXT: PlayerContext = {};

/** Whether `field` of place `placeId` is shown to this player. Always true while gating is off. */
export function reveal(field: LocationField, ctx: PlayerContext, placeId?: string): boolean {
  if (!REVEAL_GATING) return true;
  return revealGated(field, ctx, placeId);
}

/** The draft gate logic itself, whatever the master switch says. */
export function revealGated(field: LocationField, ctx: PlayerContext, placeId?: string): boolean {
  if (ctx.dev) return true;
  const gate = BY_ID.get(field)?.gate;
  if (!gate) return false;
  if (gate.devOnly) return false;
  if (gate.knowledge && !(ctx.knowledge ?? []).includes(gate.knowledge)) return false;
  if (gate.skill && (ctx.skills?.[gate.skill.id] ?? 0) < gate.skill.min) return false;
  const fam = placeId ? (ctx.familiarity?.[placeId] ?? 0) : 0;
  if (gate.familiarity !== undefined && fam < gate.familiarity) return false;
  const days = placeId ? (ctx.days?.[placeId] ?? 0) : 0;
  if (gate.days !== undefined && days < gate.days) return false;
  return true;
}

/** Short reading of a gate for tooltips: "familiarity 40%, 1 day". */
export function describeGate(field: LocationField): string {
  const gate = BY_ID.get(field)?.gate ?? {};
  const parts: string[] = [];
  if (gate.devOnly) return 'dev only';
  if (gate.knowledge) parts.push(`knows ${gate.knowledge}`);
  if (gate.skill) parts.push(`${gate.skill.id} ${gate.skill.min}+`);
  if (gate.familiarity !== undefined)
    parts.push(`familiarity ${Math.round(gate.familiarity * 100)}%`);
  if (gate.days !== undefined) parts.push(`${gate.days} day${gate.days === 1 ? '' : 's'}`);
  return parts.length ? parts.join(', ') : 'always';
}
