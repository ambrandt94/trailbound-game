import { expect, test } from 'vitest';
import { CAM_DIST, CAM_PITCH, zoomDistance } from '../../src/core/state/area-camera';
import { DEFAULT_AREA_LOOK, LOOK_FIELDS, normalizeAreaLook } from '../../src/core/state/area-look';
import {
  DEFAULT_CAMERA_TUNABLES,
  MoveFrame,
  cameraHeight,
  cameraTunables,
  edgeMarker,
  farSettings,
  interiorZoom,
  markerAlpha,
  orbitPitch,
} from '../../src/core/state/free-camera';
import { DEFAULT_SETTINGS, SETTINGS_REV, normalizeSettings } from '../../src/core/state/settings';

test('pitch is free at every zoom level and stops at the limits', () => {
  // The old lock tied pitch to the preset. The math has no zoom input at all.
  expect(orbitPitch(50, 10, 3, 85)).toBe(60);
  expect(orbitPitch(50, -80, 3, 85)).toBe(3);
  expect(orbitPitch(80, 40, 3, 85)).toBe(85);
  expect(CAM_PITCH.min).toBeGreaterThan(0);
  expect(CAM_PITCH.max).toBeLessThan(90);
});

test('wheel zoom is proportional and reaches far past the old 80 m stop', () => {
  let d = 60;
  for (let i = 0; i < 40; i++) d = zoomDistance(d, 100, DEFAULT_CAMERA_TUNABLES.camMaxDist);
  expect(d).toBe(DEFAULT_CAMERA_TUNABLES.camMaxDist);
  expect(DEFAULT_CAMERA_TUNABLES.camMaxDist).toBeGreaterThanOrEqual(5 * 80);
  // Each notch is 10% of the current distance, near or far.
  expect(zoomDistance(10, 100)).toBeCloseTo(11);
  expect(zoomDistance(300, 100)).toBeCloseTo(330);
  expect(zoomDistance(300, 100, 310)).toBe(310);
  expect(zoomDistance(5, -100, 600, 3)).toBeCloseTo(5 / 1.1);
  expect(zoomDistance(3.1, -100, 600, 3)).toBe(3);
  expect(zoomDistance(9999, 0)).toBe(CAM_DIST.max);
});

test('far clip and fog grow with distance and fog is off when far out', () => {
  const near = farSettings(60);
  expect(near.far).toBe(420);
  expect(near.fogOff).toBe(false);
  const far = farSettings(600);
  expect(far.far).toBeGreaterThanOrEqual(600 * 3);
  expect(far.fogOff).toBe(true);
  expect(far.near).toBeGreaterThan(0.5);
  const mid = farSettings(110);
  expect(mid.fogOff).toBe(false);
  expect(mid.fogNear).toBeGreaterThan(110);
  expect(mid.fogFar).toBeGreaterThan(mid.fogNear);
  expect(farSettings(2).near).toBe(0.5);
});

test('look height eases from head height up close to chest height far out', () => {
  expect(cameraHeight(3)).toBeCloseTo(1.35);
  expect(cameraHeight(60)).toBeCloseTo(0.8);
  expect(cameraHeight(16)).toBeLessThan(1.35);
  expect(cameraHeight(16)).toBeGreaterThan(0.8);
});

test('the player marker fades in from the fade distance to twice it', () => {
  expect(markerAlpha(10, 30)).toBe(0);
  expect(markerAlpha(30, 30)).toBe(0);
  expect(markerAlpha(45, 30)).toBeCloseTo(0.5);
  expect(markerAlpha(60, 30)).toBe(1);
  expect(markerAlpha(600, 30)).toBe(1);
});

test('the marker clamps to the screen edge and points at an off-screen player', () => {
  const on = edgeMarker(0, 0, false, 1000, 600, 20);
  expect(on).toMatchObject({ onScreen: true, x: 500, y: 300 });
  const right = edgeMarker(3, 0, false, 1000, 600, 20);
  expect(right.onScreen).toBe(false);
  expect(right.x).toBeCloseTo(980);
  expect(right.y).toBeCloseTo(300);
  expect(right.angle).toBeCloseTo(90);
  const up = edgeMarker(0, 4, false, 1000, 600, 20);
  expect(up.y).toBeCloseTo(20);
  expect(up.angle).toBeCloseTo(0);
  const corner = edgeMarker(5, -5, false, 1000, 600, 20);
  expect(corner.x).toBeLessThanOrEqual(980.001);
  expect(corner.y).toBeLessThanOrEqual(580.001);
  expect(corner.angle).toBeGreaterThan(90);
  // Behind the camera flips to the opposite edge and never reads as on screen.
  const behind = edgeMarker(0.1, 0.1, true, 1000, 600, 20);
  expect(behind.onScreen).toBe(false);
  const dead = edgeMarker(0, 0, true, 1000, 600, 20);
  expect(dead.onScreen).toBe(false);
  expect(Number.isFinite(dead.x) && Number.isFinite(dead.y)).toBe(true);
});

test('a room gets its own close zoom range, never the outdoor far limit', () => {
  const cabin = interiorZoom(16, 16, 24);
  expect(cabin.min).toBe(3);
  expect(cabin.start).toBeGreaterThan(cabin.min);
  expect(cabin.start).toBeLessThan(cabin.max);
  expect(cabin.max).toBeLessThanOrEqual(70);
  const hut = interiorZoom(5, 4, 24);
  expect(hut.max).toBeLessThan(cabin.max);
  expect(hut.start).toBeLessThan(cabin.start);
  const hall = interiorZoom(60, 40, 24);
  expect(hall.max).toBe(70);
});

test('orbiting keeps the walk heading until the movement input lets go', () => {
  const f = new MoveFrame();
  // Walking, camera still: the walk follows the camera.
  expect(f.update(45, false, true)).toBe(45);
  // Start to orbit while walking: the frame freezes where the walk started.
  expect(f.update(60, true, true)).toBe(60);
  expect(f.update(120, true, true)).toBe(60);
  // Let go of the mouse but keep walking: still frozen.
  expect(f.update(120, false, true)).toBe(60);
  expect(f.isFrozen).toBe(true);
  // Stop walking: the frame catches up with the camera.
  expect(f.update(120, false, false)).toBe(120);
  expect(f.isFrozen).toBe(false);
  // Orbiting while standing still changes nothing about the next walk.
  expect(f.update(200, true, false)).toBe(200);
  expect(f.update(200, false, true)).toBe(200);
});

test('camera tunables read from a look and fall back safely', () => {
  expect(cameraTunables(null)).toEqual(DEFAULT_CAMERA_TUNABLES);
  expect(
    cameraTunables({ camMaxDist: 5000, camPitchMin: -9, camPitchMax: 200, markFade: 0 }),
  ).toEqual({
    camMaxDist: CAM_DIST.max,
    camPitchMin: 0,
    camPitchMax: 89,
    markFade: 5,
  });
  const t = cameraTunables({ camPitchMin: 70, camPitchMax: 40 });
  expect(t.camPitchMax).toBeGreaterThan(t.camPitchMin);
});

test('camera tunables are dev-panel fields in the Camera group', () => {
  const keys = LOOK_FIELDS.filter((f) => f.group === 'Camera').map((f) => f.key);
  for (const key of ['camMaxDist', 'camPitchMin', 'camPitchMax', 'markFade']) {
    expect(keys).toContain(key);
  }
  expect(DEFAULT_AREA_LOOK.camMaxDist).toBe(600);
  expect(DEFAULT_AREA_LOOK.markFade).toBe(60);
  expect(normalizeAreaLook({ camDist: 400 }).camDist).toBe(400);
  expect(normalizeAreaLook({ camPitch: 0 }).camPitch).toBe(CAM_PITCH.min);
});

test('pixel scale defaults to 1 (no pixelation) and old default saves follow it once', () => {
  expect(DEFAULT_AREA_LOOK.px).toBe(1);
  expect(DEFAULT_SETTINGS.look.px).toBe(1);
  expect(normalizeSettings({}).look.px).toBe(1);
  // A save from before the revision that still holds the old default of 2 moves to 1.
  expect(normalizeSettings({ look: { px: 2 } }).look.px).toBe(1);
  // A value the player tuned to something else stays.
  expect(normalizeSettings({ look: { px: 3 } }).look.px).toBe(3);
  expect(normalizeSettings({ look: { px: 4 } }).look.px).toBe(4);
  // After the migration a deliberate 2 sticks.
  const migrated = normalizeSettings({ look: { px: 2 } });
  expect(migrated.settingsRev).toBe(SETTINGS_REV);
  expect(normalizeSettings({ ...migrated, look: { ...migrated.look, px: 2 } }).look.px).toBe(2);
});
