import { expect, test } from 'vitest';
import {
  DEFAULT_AREA_LOOK,
  ORIGINAL_VISUAL_KEYS,
  applyFeelPreset,
  fieldsInGroup,
  normalizeAreaLook,
  visualNumbers,
} from '../../src/core/state/area-look';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/core/state/settings';
import { createMemorySettings } from '../../src/platform/settings';

test('every original visual control is in the settings schema', () => {
  const keys = new Set(fieldsInGroup('Pixelation').map((field) => field.key));
  for (const group of [
    'Outlines',
    'Lighting',
    'Color grading',
    'Atmosphere',
    'Textures',
    'Camera',
    'World',
    'Debug',
  ] as const) {
    for (const field of fieldsInGroup(group)) keys.add(field.key);
  }
  for (const key of ORIGINAL_VISUAL_KEYS) expect(keys.has(key)).toBe(true);
  expect(DEFAULT_AREA_LOOK.px).toBe(1);
  expect(DEFAULT_AREA_LOOK.camDist).toBe(60);
  expect(DEFAULT_AREA_LOOK.fog).toBe(1);
  expect(DEFAULT_AREA_LOOK.outline).toBe(true);
  expect(DEFAULT_AREA_LOOK.seeThrough).toBe(true);
  expect(normalizeAreaLook({}).seeThrough).toBe(true);
  expect(normalizeAreaLook({ seeThrough: false }).seeThrough).toBe(false);
  expect(DEFAULT_AREA_LOOK.walkMps).toBe(1.6);
  expect(DEFAULT_AREA_LOOK.sprintMps).toBe(5.5);
  expect(normalizeAreaLook({ maxSpeed: 9 }).walkMps).toBe(1.6);
});

test('saved looks clamp and old saves without a look keep the shipped defaults', () => {
  expect(normalizeSettings({}).look.camDist).toBe(60);
  expect(normalizeSettings({ look: { camDist: 5000, fog: -2, grass: 'nope' } }).look).toMatchObject(
    {
      camDist: 1500,
      fog: 0,
      grass: '#ffffff',
      px: 1,
    },
  );
  const next = normalizeSettings({
    look: { px: 4, litDither: false, litPat: 1, camYaw: 10.25, fps: 1 },
  });
  expect(next.look.px).toBe(4);
  expect(next.look.litDither).toBe(false);
  expect(next.look.litPat).toBe(1);
  expect(next.look.camYaw).toBe(10.25);
  expect(next.look.fps).toBe(true);
  expect(visualNumbers(next.look).litDither).toBe(0);
  expect(visualNumbers(next.look).fps).toBe(1);
  expect(visualNumbers(next.look).px).toBe(4);
});

test('the settings store round-trips the 3D look', () => {
  const store = createMemorySettings();
  expect(store.load().look).toEqual(DEFAULT_SETTINGS.look);
  const look = normalizeAreaLook({
    ...DEFAULT_AREA_LOOK,
    dither: 0.2,
    camDist: 9,
    camPitch: 42,
    camFov: 36,
    camLag: 0.1,
  });
  store.save({ ...store.load(), look });
  expect(store.load().look.dither).toBeCloseTo(0.2);
  expect(store.load().look.camDist).toBe(9);
  expect(store.load().master).toBe(DEFAULT_SETTINGS.master);
});

test('feel presets restore the controller sidebar values', () => {
  const tuned = normalizeAreaLook({ ...DEFAULT_AREA_LOOK, maxSpeed: 9, camDist: 4 });
  const souls = applyFeelPreset(tuned, 'Souls-like');
  expect(souls.feelPreset).toBe('Souls-like');
  expect(souls.walkMps).toBe(1.3);
  expect(souls.sprintMps).toBe(4.4);
  expect(souls.camDist).toBe(11);
  expect(souls.turn).toBe(7);
  expect(souls.px).toBe(1);
  const back = applyFeelPreset(souls, 'Default');
  expect(back.walkMps).toBe(DEFAULT_AREA_LOOK.walkMps);
  expect(back.sprintMps).toBe(DEFAULT_AREA_LOOK.sprintMps);
  expect(back.camDist).toBe(DEFAULT_AREA_LOOK.camDist);
  expect(back.camYaw).toBe(45);
});

test('dither smoothing defaults to the shipped baseline and keeps every mode', () => {
  expect(DEFAULT_AREA_LOOK.litMode).toBe(0);
  expect(DEFAULT_AREA_LOOK.litSoft).toBeCloseTo(0.12);
  expect(DEFAULT_AREA_LOOK.litAmt).toBeCloseTo(0.6);
  for (const mode of [0, 1, 2, 3, 4])
    expect(normalizeAreaLook({ litMode: mode }).litMode).toBe(mode);
  expect(normalizeAreaLook({ litMode: 9 }).litMode).toBe(5);
  expect(DEFAULT_AREA_LOOK.litBand).toBeCloseTo(0.02);
  expect(normalizeAreaLook({ litMode: 'x' }).litMode).toBe(0);
  expect(normalizeAreaLook({ litPat: 1 }).litPat).toBe(1);
  expect(normalizeAreaLook({ litSoft: 5, litAmt: -1 })).toMatchObject({ litSoft: 0.4, litAmt: 0 });
  expect(visualNumbers(normalizeAreaLook({ litMode: 3 })).litMode).toBe(3);
});

test('body light fields default to the shipped look and clamp', () => {
  expect(DEFAULT_AREA_LOOK.bodyFront).toBe(0);
  expect(DEFAULT_AREA_LOOK.bodyLift).toBe(0);
  expect(DEFAULT_AREA_LOOK.bodyTurn).toBe(0);
  expect(DEFAULT_AREA_LOOK.bodyEdge).toBe(0.06);
  expect(DEFAULT_AREA_LOOK.bodyPat).toBe(4);
  expect(DEFAULT_AREA_LOOK.bodyHue).toBe(20);
  const look = normalizeAreaLook({ bodyFront: 3, bodyEdge: -1, bodyPat: 2, bodyHue: 99 });
  expect(look.bodyFront).toBe(1);
  expect(look.bodyEdge).toBe(0);
  expect(look.bodyPat).toBe(2);
  expect(look.bodyHue).toBe(40);
  expect(normalizeAreaLook({ bodyPat: 3 }).bodyPat).toBe(4);
});
