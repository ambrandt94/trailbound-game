import * as THREE from 'three';
import campTent from './art/camp/camp_tent_canvas_64.png';
import campWagonBoards from './art/camp/camp_wagon_boards_64.png';
import campWagonCanvas from './art/camp/camp_wagon_canvas_64.png';
import campWheel from './art/camp/camp_wheel_face_32.png';
import groveDaisPlan from './art/grove/grove_dais_plan_128.png';
import groveDaisStone from './art/grove/grove_dais_stone_64.png';
import groveRingInner from './art/grove/grove_rune_ring_inner_64.png';
import groveRingOuter from './art/grove/grove_rune_ring_outer_128.png';
import meadowGrass from './art/meadow/meadow_grass_128.png';
import meadowGrassFlowers from './art/meadow/meadow_grass_flowers_128.png';
import meadowStone from './art/meadow/meadow_stone_mossy_64.png';
import meadowWaystoneRune from './art/meadow/meadow_waystone_rune_decal_32x64.png';
import shopPlanks from './art/shop/shop_floor_planks_128.png';
import shopRug from './art/shop/shop_rug_round_128.png';
import shopTimber from './art/shop/shop_timber_64.png';
import shopPlaster from './art/shop/shop_wall_plaster_128.png';
import shopStone from './art/shop/shop_wall_stone_128.png';

/**
 * Creator set textures by Trailbound Artist (TA-9, 2026-12-05; source and tools in
 * controller-assets/concepts/creator_scene/game_assets). Palette v2 only, no dither in
 * the pixels (the set shader adds its own grain), nearest filtering, no mipmaps.
 *
 * Tiles are sampled world-planar at 32 texels/m by the set shader. Decals use the
 * mesh UVs on small planes or cylinder caps.
 */
export type SetTextureSlot =
  | 'shop_planks'
  | 'shop_plaster'
  | 'shop_timber'
  | 'shop_stone'
  | 'shop_rug'
  | 'camp_tent'
  | 'camp_wagon_canvas'
  | 'camp_wagon_boards'
  | 'camp_wheel'
  | 'meadow_stone'
  | 'meadow_grass'
  | 'meadow_grass_flowers'
  | 'meadow_waystone_rune'
  | 'grove_dais_stone'
  | 'grove_dais_plan'
  | 'grove_ring_outer'
  | 'grove_ring_inner';

const DECALS = new Set<SetTextureSlot>([
  'shop_rug',
  'camp_wheel',
  'meadow_waystone_rune',
  'grove_dais_plan',
  'grove_ring_outer',
  'grove_ring_inner',
]);

/** Slot to bundled file. Set a slot to null to fall back to the flat palette colour. */
export const SET_TEXTURES: Record<SetTextureSlot, string | null> = {
  shop_planks: shopPlanks,
  shop_plaster: shopPlaster,
  shop_timber: shopTimber,
  shop_stone: shopStone,
  shop_rug: shopRug,
  camp_tent: campTent,
  camp_wagon_canvas: campWagonCanvas,
  camp_wagon_boards: campWagonBoards,
  camp_wheel: campWheel,
  meadow_stone: meadowStone,
  meadow_grass: meadowGrass,
  meadow_grass_flowers: meadowGrassFlowers,
  meadow_waystone_rune: meadowWaystoneRune,
  grove_dais_stone: groveDaisStone,
  grove_dais_plan: groveDaisPlan,
  grove_ring_outer: groveRingOuter,
  grove_ring_inner: groveRingInner,
};

/**
 * Default albedo tint per slot (white when absent). Derived from the manifest's
 * `mean_hex` against the flat colour each map replaces (linear ratio, clipped to 1), so the
 * scenes keep the value their light rigs were tuned for. Grass and plaster move the most.
 */
export const SET_TEXTURE_TINT: Partial<Record<SetTextureSlot, string>> = {
  shop_planks: '#D2D0D8',
  shop_plaster: '#C4B2A7',
  shop_stone: '#D5AFB2',
  camp_wheel: '#EFBB9A',
  meadow_grass: '#D6C2BE',
  meadow_grass_flowers: '#D6C2BE',
};

const loaded = new Map<SetTextureSlot, THREE.Texture>();

/** The slot's texture (nearest, sRGB; tiles repeat, decals clamp), or null if the slot is empty. */
export function setTexture(slot: SetTextureSlot): THREE.Texture | null {
  const url = SET_TEXTURES[slot];
  if (!url) return null;
  const hit = loaded.get(slot);
  if (hit) return hit;
  const texture = new THREE.TextureLoader().load(url);
  texture.name = `creator:${slot}`;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  const wrap = DECALS.has(slot) ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  loaded.set(slot, texture);
  return texture;
}
