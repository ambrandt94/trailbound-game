/**
 * Character creator backdrops (Trailbound Artist concept v1/v2, 2026-12-04).
 * Rig values come from the README's "Light rig" and "Look-dev targets" tables.
 * Positions are relative to the character origin, +y up, camera on +z.
 * Colours are palette v2 hex values. D's fog (#226484) is the proposed new entry.
 */

export type BackdropId = 'camp' | 'shop' | 'meadow' | 'grove';
export type StageMode = BackdropId | 'studio';

export interface PointRig {
  color: string;
  intensity: number;
  pos: readonly [number, number, number];
  range: number;
  decay: number;
  /** 0 = steady. Amplitude of value-noise flicker (A's fire: 0.10 at 7 Hz). */
  flicker?: number;
  flickerHz?: number;
}

export interface LightRig {
  key: { color: string; intensity: number; dir: readonly [number, number, number] };
  /** Point key (A fire, B chandelier) adds to the set on top of `key`. */
  keyPoint?: PointRig;
  fill: { sky: string; ground: string; intensity: number };
  rim: { color: string; intensity: number; dir: readonly [number, number, number] } | null;
  ambient: { color: string; intensity: number };
  extras: PointRig[];
  sky: readonly [string, string, string];
  fog: { color: string; near: number; far: number } | null;
  /** Narrow dither width at each band edge (N·L units). 0 = hard edges. */
  dither: number;
  /** Shadow hue shift toward blue-violet, degrees (look-dev target +8..+20). */
  shadowHue: number;
  /** Character grade: multiply on the lit and the shadow side (near white keeps skin fair). */
  gradeKey: string;
  gradeShadow: string;
  /** Set exposure (the set shader's light sum is scaled by this). */
  exposure: number;
}

export interface PoseSpec {
  /** Character Forge clip name (runtime 2.7.8). Used when the body has it. */
  clip: string;
  label: string;
  loopSeconds: number;
  /** Camera nudge eased over the 0.4 s blend. */
  nudge: { yawDeg: number; pitchDeg: number; targetX: number; zoom: number };
}

export interface Backdrop {
  id: BackdropId;
  name: string;
  short: string;
  colourRead: string;
  rig: LightRig;
  pose: PoseSpec;
}

export const POSE_BLEND_SECONDS = 0.4;

export const BACKDROPS: readonly Backdrop[] = [
  {
    id: 'camp',
    name: 'Trailhead camp',
    short: 'Camp',
    colourRead: 'Warm cast',
    rig: {
      key: { color: '#FBA526', intensity: 1.0, dir: [-2.2, 0.9, 1.8] },
      keyPoint: {
        color: '#FBA526',
        intensity: 1.0,
        // The fire sits at (-1.1, 0, 0.8) so it is in frame; same direction as the table's key.
        pos: [-1.1, 0.55, 0.8],
        range: 9,
        decay: 2,
        flicker: 0.1,
        flickerHz: 7,
      },
      fill: { sky: '#5E3492', ground: '#3E2120', intensity: 0.45 },
      rim: { color: '#5A8ED0', intensity: 0.9, dir: [2.5, 2.0, -3.0] },
      ambient: { color: '#2C3E72', intensity: 0.15 },
      extras: [],
      sky: ['#463362', '#62567E', '#9F5770'],
      fog: { color: '#62567E', near: 18, far: 60 },
      dither: 0.06,
      shadowHue: 16,
      gradeKey: '#FFE3C2',
      gradeShadow: '#C9C2E8',
      exposure: 1.25,
    },
    pose: {
      clip: 'P_Creator_CampWarmHands',
      label: 'Warming hands',
      loopSeconds: 3.2,
      nudge: { yawDeg: 0, pitchDeg: 0, targetX: 0, zoom: 1 },
    },
  },
  {
    id: 'shop',
    name: "Gate City outfitter's",
    short: 'Shop',
    colourRead: 'Good, mild warm',
    rig: {
      key: { color: '#F59A62', intensity: 1.0, dir: [-1.6, 3.0, 1.6] },
      keyPoint: {
        color: '#F59A62',
        intensity: 1.0,
        pos: [-1.6, 3.0, 1.6],
        range: 10,
        decay: 2,
        flicker: 0.04,
        flickerHz: 0.6,
      },
      fill: { sky: '#DDBA92', ground: '#5E3322', intensity: 0.5 },
      rim: { color: '#6A9AE0', intensity: 0.7, dir: [3.0, 2.5, -3.0] },
      ambient: { color: '#3E2120', intensity: 0.18 },
      extras: [],
      sky: ['#2E1A2A', '#3E2120', '#5E3A31'],
      fog: { color: '#3E2120', near: 12, far: 30 },
      dither: 0.06,
      shadowHue: 14,
      gradeKey: '#FFEBD6',
      gradeShadow: '#D2C8E2',
      exposure: 0.64,
    },
    pose: {
      clip: 'P_Creator_ShopMirrorCheck',
      label: 'Mirror check',
      loopSeconds: 4.0,
      nudge: { yawDeg: 5, pitchDeg: 0, targetX: 0, zoom: 1 },
    },
  },
  {
    id: 'meadow',
    name: 'Meadow waystone',
    short: 'Meadow',
    colourRead: 'Best (near neutral)',
    rig: {
      key: { color: '#F5DE8A', intensity: 1.15, dir: [-3.0, 3.5, 2.5] },
      fill: { sky: '#9CC6E8', ground: '#A87545', intensity: 0.55 },
      rim: { color: '#FFF1D2', intensity: 0.6, dir: [3.0, 2.0, -3.0] },
      ambient: { color: '#F1D7AE', intensity: 0.2 },
      extras: [],
      sky: ['#D6D0C6', '#D8D0BE', '#F2D9A6'],
      fog: { color: '#E6C89C', near: 25, far: 90 },
      dither: 0.05,
      shadowHue: 13,
      gradeKey: '#FFF8EA',
      gradeShadow: '#E6E6F2',
      exposure: 1.0,
    },
    pose: {
      clip: 'P_Creator_MeadowWaystoneLean',
      label: 'Waystone lean',
      loopSeconds: 4.5,
      nudge: { yawDeg: 0, pitchDeg: 0, targetX: -0.15, zoom: 1 },
    },
  },
  {
    id: 'grove',
    name: 'Moonlit grove',
    short: 'Grove',
    colourRead: 'Cool cast',
    rig: {
      key: { color: '#A8D0F2', intensity: 0.85, dir: [-3.0, 4.0, 2.0] },
      fill: { sky: '#2C3E72', ground: '#22604A', intensity: 0.55 },
      rim: { color: '#52B4A0', intensity: 0.8, dir: [2.5, 1.5, -3.0] },
      ambient: { color: '#1E2A52', intensity: 0.2 },
      extras: [
        { color: '#8456BE', intensity: 0.45, pos: [0.8, 0.4, -1.2], range: 3, decay: 2 },
        { color: '#52B4A0', intensity: 0.6, pos: [0, 0.1, 0], range: 3, decay: 2 },
      ],
      sky: ['#262060', '#293F88', '#3EB8D8'],
      fog: { color: '#226484', near: 8, far: 40 },
      dither: 0.07,
      shadowHue: 14,
      gradeKey: '#E2EEFF',
      gradeShadow: '#BCC8EC',
      exposure: 1.35,
    },
    pose: {
      clip: 'P_Creator_GroveFireflyMoon',
      label: 'Firefly moon',
      loopSeconds: 5.0,
      nudge: { yawDeg: 0, pitchDeg: -4, targetX: 0, zoom: 1.03 },
    },
  },
];

export const STUDIO_RIG: LightRig = {
  key: { color: '#FFFCF0', intensity: 1.0, dir: [-3.0, 3.0, 3.0] },
  fill: { sky: '#EEE8DA', ground: '#D6CEC2', intensity: 0.7 },
  rim: null,
  ambient: { color: '#D6CEC2', intensity: 0.25 },
  extras: [],
  sky: ['#868480', '#868480', '#868480'],
  fog: null,
  dither: 0,
  shadowHue: 8,
  gradeKey: '#FFFFFF',
  gradeShadow: '#F2F0F6',
  exposure: 0.85,
};

export const DEFAULT_BACKDROP: BackdropId = 'meadow';

export function backdropById(id: string): Backdrop | undefined {
  return BACKDROPS.find((row) => row.id === id);
}

export function isBackdropId(id: string): id is BackdropId {
  return BACKDROPS.some((row) => row.id === id);
}

/** The rig the stage shows: Studio overrides the backdrop's own. */
export function rigFor(id: BackdropId, studio: boolean): LightRig {
  if (studio) return STUDIO_RIG;
  return backdropById(id)?.rig ?? STUDIO_RIG;
}

/** Character Forge clip names the creator asks for, by backdrop. */
export function creatorPoseClips(): Record<BackdropId, string> {
  const out = {} as Record<BackdropId, string>;
  for (const row of BACKDROPS) out[row.id] = row.pose.clip;
  return out;
}
