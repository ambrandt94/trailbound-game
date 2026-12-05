/**
 * Free-orbit camera math for the 3D areas. Pure functions: no DOM, no Three.js.
 * The town session feeds these live numbers and applies the result.
 */
import { CAM_DIST, CAM_PITCH, DEFAULT_CAM_MAX_DIST, LEGACY_CAM_DIST_MAX } from './area-camera';

export interface CameraTunables {
  /** Furthest the wheel zooms out outdoors, metres. */
  camMaxDist: number;
  /** Lowest and highest pitch, degrees. */
  camPitchMin: number;
  camPitchMax: number;
  /** The player marker starts to appear at this distance and is fully shown at twice it. */
  markFade: number;
}

export const DEFAULT_CAMERA_TUNABLES: CameraTunables = {
  camMaxDist: DEFAULT_CAM_MAX_DIST,
  camPitchMin: CAM_PITCH.min,
  camPitchMax: CAM_PITCH.max,
  markFade: 60,
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Read tunables off a look record, falling back to the shipped values. */
export function cameraTunables(look: unknown): CameraTunables {
  const rec = (typeof look === 'object' && look ? look : {}) as Record<string, unknown>;
  const num = (key: keyof CameraTunables) => {
    const v = rec[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_CAMERA_TUNABLES[key];
  };
  const lo = clamp(num('camPitchMin'), 0, 80);
  const hi = clamp(num('camPitchMax'), lo + 5, 89);
  return {
    camMaxDist: clamp(num('camMaxDist'), LEGACY_CAM_DIST_MAX, CAM_DIST.max),
    camPitchMin: lo,
    camPitchMax: hi,
    markFade: clamp(num('markFade'), 5, 400),
  };
}

/** Pitch after a drag or key press. Free at every zoom level, only the limits apply. */
export function orbitPitch(pitch: number, delta: number, min: number, max: number): number {
  return clamp(pitch + delta, min, max);
}

/** Height of the look-at point above the feet: head height up close, chest height far out. */
export function cameraHeight(dist: number): number {
  const t = clamp((dist - 6) / 20, 0, 1);
  const s = t * t * (3 - 2 * t);
  return 1.35 + (0.8 - 1.35) * s;
}

export interface FarSettings {
  far: number;
  /** Fog is switched off past the legacy range: haze would swallow the whole view. */
  fogOff: boolean;
  fogNear: number;
  fogFar: number;
  near: number;
}

/** Far clip, fog and near plane for an outdoor camera at `dist` metres. */
export function farSettings(dist: number): FarSettings {
  const far = Math.max(420, dist * 6);
  if (dist <= LEGACY_CAM_DIST_MAX) {
    return { far: 420, fogOff: false, fogNear: dist + 30, fogFar: dist + 180, near: 0.5 };
  }
  // Blend from the old haze to none between 80 and 140 m so there is no pop.
  const t = clamp((dist - LEGACY_CAM_DIST_MAX) / 60, 0, 1);
  return {
    far,
    fogOff: t >= 1,
    fogNear: dist * (1.4 + t * 2),
    fogFar: dist * (3 + t * 4),
    near: clamp(dist * 0.01, 0.5, 6),
  };
}

/** 0 up close, 1 when far enough that the player is hard to find. */
export function markerAlpha(dist: number, fadeStart: number): number {
  const start = Math.max(1, fadeStart);
  return clamp((dist - start) / start, 0, 1);
}

export interface EdgeMarker {
  /** Pixels from the top-left of the view. */
  x: number;
  y: number;
  /** Degrees. 0 points up, clockwise. Only meaningful when `onScreen` is false. */
  angle: number;
  onScreen: boolean;
}

/**
 * Screen position of the player marker. `ndcX/ndcY` is the projected point (−1..1, y up),
 * `behind` is true when it is behind the camera. Off-screen points clamp to the screen edge.
 */
export function edgeMarker(
  ndcX: number,
  ndcY: number,
  behind: boolean,
  width: number,
  height: number,
  margin: number,
): EdgeMarker {
  let nx = ndcX;
  let ny = ndcY;
  if (behind) {
    nx = -nx;
    ny = -ny;
  }
  const mx = Math.max(0, 1 - (2 * margin) / Math.max(1, width));
  const my = Math.max(0, 1 - (2 * margin) / Math.max(1, height));
  const inside = !behind && Math.abs(nx) <= mx && Math.abs(ny) <= my;
  let cx = nx;
  let cy = ny;
  if (!inside) {
    const k = Math.max(Math.abs(nx) / Math.max(1e-6, mx), Math.abs(ny) / Math.max(1e-6, my), 1e-6);
    cx = nx / k;
    cy = ny / k;
    if (behind && Math.abs(nx) < 1e-6 && Math.abs(ny) < 1e-6) cy = -my;
  }
  const angle = ((Math.atan2(nx, ny) * 180) / Math.PI + 360) % 360;
  return {
    x: ((cx + 1) / 2) * width,
    y: ((1 - cy) / 2) * height,
    angle,
    onScreen: inside,
  };
}

export interface InteriorZoom {
  /** Distance a visit starts at. */
  start: number;
  min: number;
  max: number;
}

/**
 * Zoom range for a room, from its floor size and the field of view. Close enough to read the
 * player and furniture, far enough to take in the whole room. Never the outdoor far limit.
 */
export function interiorZoom(roomW: number, roomD: number, fovDeg: number): InteriorZoom {
  const span = Math.max(4, Math.max(roomW, roomD));
  const tan = Math.tan((clamp(fovDeg, 15, 75) * Math.PI) / 360);
  const fit = (span * 1.1) / (2 * tan);
  const max = clamp(fit * 1.25, 8, 70);
  const min = 3;
  return { start: clamp(fit * 0.55, 6, max), min, max };
}

/** Pitch for a visit indoors: steep enough to see the floor, shallow enough to read the walls. */
export const INTERIOR_START_PITCH = 48;

/**
 * Keeps the character's heading while the player orbits the camera.
 * Movement is camera-relative, so turning the camera while a key is held would bend the
 * walk. While orbiting the movement frame stays frozen. After the orbit it stays frozen
 * until the movement input lets go, then it catches up with the camera.
 */
export class MoveFrame {
  private frozen: number | null = null;

  /** `camYaw` is the live camera yaw in degrees. Returns the yaw movement should use. */
  update(camYaw: number, orbiting: boolean, moving: boolean): number {
    if (orbiting && moving && this.frozen === null) this.frozen = camYaw;
    if (!moving && !orbiting) this.frozen = null;
    if (this.frozen !== null && !moving) this.frozen = null;
    return this.frozen ?? camYaw;
  }

  reset(): void {
    this.frozen = null;
  }

  get isFrozen(): boolean {
    return this.frozen !== null;
  }
}
