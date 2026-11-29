/**
 * Character Forge 2.7.0 colours persist through serialize/deserialize and a
 * JSON save of the recipe, and the wardrobe groups the live slot list.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, expect, test } from 'vitest';
import * as THREE from 'three';
import { groupWardrobeSlots } from '../../src/app/wardrobe-regions';
import { characterForgeV2Paths } from '../../src/render/characters/cf-pin';
import { rolePresetsForFlavor } from '../../src/ui/role-presets';

const vendor = path.resolve('public', characterForgeV2Paths().base);

interface ColorApi {
  init(options: {
    THREE: typeof THREE;
    baseUrl: string;
    platform: {
      createCanvas: () => unknown;
      document: { createElement: () => unknown };
      fetch: typeof fetch;
    };
  }): Promise<unknown>;
  defaultRecipe(race: string, bodyType?: string): { outfit: Record<string, unknown> };
  randomRecipe(
    seed: number,
    options: { race: string; bodyType: string },
  ): {
    outfit: Record<string, { id?: string } | null>;
  };
  equip(
    recipe: unknown,
    slot: string,
    id: string,
  ): { recipe: { outfit: Record<string, { id?: string } | null> }; warnings?: unknown[] };
  setItemColor(
    recipe: unknown,
    slot: string,
    spec: { preset: string } | { ramp: string } | { rgb: string } | null,
    options?: { split?: boolean },
  ): {
    recipe: unknown;
    slots: string[];
  };
  getItemColor(
    recipe: unknown,
    slot: string,
  ): { spec: { preset?: string; rgb?: string; ramp?: string } | null; linked?: boolean } | null;
  serialize(recipe: unknown): string;
  deserialize(src: string): { recipe: unknown; errors: unknown[] };
  listSlotGroups(): Array<{ id: string; label: string; order: number }>;
  listSlots(options: { race: string; withGarments: boolean }): Array<{
    id: string;
    label: string;
    group: string;
    groupLabel: string;
    order: number;
    paired: boolean;
    pairWith: string | null;
    garments?: Array<{ id: string; label?: string }>;
  }>;
  listOutfitPresets(): Array<{ id: string; label: string; available: boolean }>;
  loadBundledKit(namespace: string): Promise<unknown>;
}

class CanvasShim {
  width = 32;
  height = 32;
  getContext(): unknown {
    return {
      canvas: this,
      fillStyle: '',
      fillRect() {},
      clearRect() {},
      drawImage() {},
      getImageData(_x: number, _y: number, w = 1, h = 1) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
      putImageData() {},
      createImageData(w = 1, h = 1) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
      measureText() {
        return { width: 0 };
      },
      fillText() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      beginPath() {},
      rect() {},
      clip() {},
      setTransform() {},
      resetTransform() {},
      createPattern() {
        return {};
      },
    };
  }
}

let CF: ColorApi;

beforeAll(async () => {
  const runtime = pathToFileURL(path.join(vendor, 'cf-runtime.mjs')).href;
  const loaded = (await import(runtime)) as { default: ColorApi };
  CF = loaded.default;
  const base = 'http://cf-color/';
  await CF.init({
    THREE,
    baseUrl: base,
    platform: {
      createCanvas: () => new CanvasShim(),
      document: { createElement: () => new CanvasShim() },
      fetch: async (input) => {
        const url = String(input);
        const at = url.indexOf('cf-color/');
        if (at < 0) throw new Error(`unexpected fetch ${url}`);
        const rel = decodeURIComponent(url.slice(at + 'cf-color/'.length).split('?')[0] ?? '');
        const file = path.resolve(vendor, rel);
        if (file !== vendor && !file.startsWith(`${vendor}${path.sep}`)) {
          throw new Error(`fetch escaped: ${rel}`);
        }
        return new Response(await readFile(file));
      },
    },
  });
}, 60_000);

function wornRecipe(): unknown {
  const rolled = CF.randomRecipe(11, { race: 'human', bodyType: 'masc' });
  if (rolled.outfit.torso_inner) return rolled;
  return CF.equip(rolled, 'torso_inner', 'tunic').recipe;
}

test('human slots group into the five body regions and skip empty slots', () => {
  const groups = CF.listSlotGroups();
  const slots = CF.listSlots({ race: 'human', withGarments: true }).map((slot) => ({
    id: slot.id,
    label: slot.label,
    group: slot.group,
    groupLabel: slot.groupLabel,
    order: slot.order,
    paired: slot.paired,
    pairWith: slot.pairWith,
    garments: (slot.garments ?? []).flatMap((garment) =>
      garment.id ? [{ id: garment.id, label: garment.label || garment.id }] : [],
    ),
  }));
  const grouped = groupWardrobeSlots(groups, slots);
  expect(grouped.map((group) => group.label)).toEqual([
    'Head',
    'Torso',
    'Arms & Hands',
    'Legs & Feet',
    'Back & Carried',
  ]);
  const ids = grouped.flatMap((group) => group.slots.map((slot) => slot.id));
  expect(ids).toContain('torso_inner');
  expect(ids).toContain('feet');
  expect(ids).not.toContain('chest');
  expect(grouped.every((group) => group.slots.every((slot) => slot.garments.length > 0))).toBe(
    true,
  );
});

test('a preset and an rgb colour round-trip through serialize and a saved recipe', () => {
  const dressed = wornRecipe();
  const madder = CF.setItemColor(dressed, 'torso_inner', { preset: 'Madder' }).recipe;
  const saved = JSON.parse(JSON.stringify(madder)) as unknown;
  expect(CF.getItemColor(saved, 'torso_inner')?.spec).toMatchObject({ preset: 'Madder' });
  const back = CF.deserialize(CF.serialize(madder));
  expect(back.errors).toEqual([]);
  expect(CF.getItemColor(back.recipe, 'torso_inner')?.spec).toMatchObject({ preset: 'Madder' });

  const rgb = CF.setItemColor(back.recipe, 'torso_inner', { rgb: '#b03a2e' }).recipe;
  const rgbBack = CF.deserialize(CF.serialize(rgb)).recipe;
  expect(CF.getItemColor(rgbBack, 'torso_inner')?.spec).toMatchObject({ rgb: '#b03a2e' });

  const cleared = CF.setItemColor(rgbBack, 'torso_inner', null).recipe;
  const clearedBack = CF.deserialize(CF.serialize(cleared)).recipe;
  expect(CF.getItemColor(clearedBack, 'torso_inner')?.spec ?? null).toBeNull();
});

test('split gloves keep each side, and the demo flavor still hides role presets', async () => {
  expect(rolePresetsForFlavor(false, CF.listOutfitPresets())).toEqual([]);
  await CF.loadBundledKit('traveler');
  const base = CF.defaultRecipe('human', 'masc');
  const gloves = CF.equip(base, 'hand_l', 'traveler/work_gloves').recipe;
  const painted = CF.setItemColor(gloves, 'hand_l', { rgb: '#224466' });
  // Work gloves occupy hand_l and cover both hands. The empty pair is not filled.
  expect(painted.slots).toEqual(['hand_l']);
  expect(CF.getItemColor(painted.recipe, 'hand_l')?.spec).toMatchObject({ rgb: '#224466' });
  const split = CF.setItemColor(painted.recipe, 'hand_l', { rgb: '#aa3322' }, { split: true });
  expect(split.slots).toEqual(['hand_l']);
  expect(CF.getItemColor(split.recipe, 'hand_l')?.spec).toMatchObject({ rgb: '#aa3322' });
  expect(CF.getItemColor(split.recipe, 'hand_r')).toBeNull();
  const kept = CF.deserialize(CF.serialize(split.recipe)).recipe;
  expect(CF.getItemColor(kept, 'hand_l')?.spec).toMatchObject({ rgb: '#aa3322' });
  expect(CF.getItemColor(kept, 'hand_r')).toBeNull();

  const roles = rolePresetsForFlavor(true, CF.listOutfitPresets());
  expect(roles.map((preset) => preset.id)).toEqual([
    'wagoneer',
    'handler',
    'scout',
    'driver',
    'cook',
    'guard',
  ]);
  expect(rolePresetsForFlavor(false, CF.listOutfitPresets())).toEqual([]);
});
