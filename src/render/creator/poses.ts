import * as THREE from 'three';
import type { BackdropId } from './backdrops';

/**
 * Creator poses. The real looping clips come from Character Forge runtime 2.7.8+
 * (P_Creator_CampWarmHands, P_Creator_ShopMirrorCheck,
 * P_Creator_MeadowWaystoneLean, P_Creator_GroveFireflyMoon). When the body
 * has the clip, `PoseSource.poseLoop` plays it. Until then, or when a clip is
 * missing, the PLACEHOLDER poses below bend bones on top of Idle.
 *
 * PLACEHOLDER: static keyframed bone offsets matching poses_overview.png, with
 * a small breathing / shrug loop. Not mocap, no IK. Replace by bumping the
 * runtime; nothing here needs to change when the clips arrive.
 */

/** CF 2.7.8+ `CF.creatorPoses()` data for one clip (anchors in the body's local space). */
export interface PoseMeta {
  duration: number;
  events: ReadonlyArray<{ t: number; name: string }>;
  contactBone: string | null;
  handOffset: readonly [number, number, number] | null;
  wrist: readonly [number, number, number] | null;
  fingertip: readonly [number, number, number] | null;
}

export interface PoseSource {
  clipNames(): readonly string[];
  /** Play `name` at `weight` over the rest clip. False when the body lacks it. */
  poseLoop?(name: string | null, weight: number): boolean;
  /** Loop time of the playing pose clip. */
  poseTime?(): number | null;
  /** Event times and anchors for a pose clip. */
  poseMeta?(name: string): PoseMeta | null;
}

type Axis = 'x' | 'y' | 'z';

interface BoneTurn {
  /** cf-humanoid-29 name first, then Mixamo-style fallbacks. */
  bone: string;
  axis: Axis;
  deg: number;
  /** Loop wobble: amplitude in degrees, period in seconds, phase 0..1. */
  wobble?: readonly [number, number, number];
}

const ALIASES: Record<string, string[]> = {
  Hips: ['Hips', 'mixamorigHips', 'pelvis'],
  Spine: ['Spine', 'Spine1', 'mixamorigSpine'],
  Chest: ['Chest', 'Spine2', 'mixamorigSpine2'],
  Neck: ['Neck', 'mixamorigNeck'],
  Head: ['Head', 'mixamorigHead'],
  UpperArm_L: ['UpperArm_L', 'LeftArm', 'mixamorigLeftArm'],
  LowerArm_L: ['LowerArm_L', 'LeftForeArm', 'mixamorigLeftForeArm'],
  Hand_L: ['Hand_L', 'LeftHand', 'mixamorigLeftHand'],
  UpperArm_R: ['UpperArm_R', 'RightArm', 'mixamorigRightArm'],
  LowerArm_R: ['LowerArm_R', 'RightForeArm', 'mixamorigRightForeArm'],
  Hand_R: ['Hand_R', 'RightHand', 'mixamorigRightHand'],
};

const BREATH: BoneTurn = { bone: 'Chest', axis: 'x', deg: 0, wobble: [1.2, 4, 0] };

/**
 * Body space: the character faces +z, its left is +x. Negative x lifts a
 * hanging arm forward or tips the head up; positive y turns toward the
 * character's left; positive z swings a hanging arm toward +x.
 */
export const PLACEHOLDER_POSES: Record<BackdropId, readonly BoneTurn[]> = {
  // Fire is front left of screen (the character's right): turn the chest to
  // it, both palms out toward it, head back to the camera.
  camp: [
    { bone: 'Spine', axis: 'y', deg: -16 },
    { bone: 'Chest', axis: 'y', deg: -18 },
    BREATH,
    { bone: 'Neck', axis: 'y', deg: 14 },
    { bone: 'Head', axis: 'y', deg: 20 },
    { bone: 'Head', axis: 'x', deg: -4 },
    { bone: 'UpperArm_R', axis: 'x', deg: -82, wobble: [3, 3.2, 0] },
    { bone: 'UpperArm_R', axis: 'z', deg: -22 },
    { bone: 'LowerArm_R', axis: 'x', deg: -12 },
    { bone: 'Hand_R', axis: 'x', deg: -58, wobble: [5, 3.2, 0.3] },
    { bone: 'UpperArm_L', axis: 'x', deg: -78, wobble: [3, 3.2, 0.05] },
    { bone: 'UpperArm_L', axis: 'z', deg: -30 },
    { bone: 'LowerArm_L', axis: 'x', deg: -12 },
    { bone: 'Hand_L', axis: 'x', deg: -58, wobble: [5, 3.2, 0.35] },
  ],
  // Mirror on the character's left (screen right): head to the mirror, one
  // hand tugging the collar, one on the belt.
  shop: [
    { bone: 'Hips', axis: 'z', deg: 0, wobble: [1.5, 4, 0] },
    { bone: 'Chest', axis: 'y', deg: 8 },
    BREATH,
    { bone: 'Neck', axis: 'y', deg: 12 },
    { bone: 'Head', axis: 'y', deg: 32 },
    { bone: 'UpperArm_R', axis: 'x', deg: -38 },
    { bone: 'UpperArm_R', axis: 'z', deg: -14 },
    { bone: 'LowerArm_R', axis: 'x', deg: -92, wobble: [6, 4, 0.3] },
    { bone: 'LowerArm_R', axis: 'z', deg: 62 },
    { bone: 'UpperArm_L', axis: 'z', deg: 20 },
    { bone: 'UpperArm_L', axis: 'x', deg: -16 },
    { bone: 'LowerArm_L', axis: 'x', deg: -68 },
    { bone: 'LowerArm_L', axis: 'z', deg: -52 },
  ],
  // Marker stone on screen left (the character's right): lean on it, other
  // hand on the hip, look out over the hills.
  meadow: [
    { bone: 'Spine', axis: 'z', deg: 9 },
    BREATH,
    { bone: 'Head', axis: 'y', deg: 20, wobble: [4, 4.5, 0.6] },
    { bone: 'Head', axis: 'z', deg: -6 },
    { bone: 'UpperArm_R', axis: 'z', deg: -50 },
    { bone: 'UpperArm_R', axis: 'x', deg: -14 },
    { bone: 'LowerArm_R', axis: 'z', deg: -6 },
    { bone: 'Hand_R', axis: 'z', deg: 40 },
    { bone: 'UpperArm_L', axis: 'z', deg: 32 },
    { bone: 'UpperArm_L', axis: 'x', deg: 10 },
    { bone: 'LowerArm_L', axis: 'z', deg: -95 },
  ],
  // Moon up right of screen (the character's left): palm raised out to the
  // side, a firefly on the fingertip, looking up at it.
  grove: [
    { bone: 'Chest', axis: 'x', deg: -4 },
    BREATH,
    { bone: 'Neck', axis: 'x', deg: -8 },
    { bone: 'Head', axis: 'x', deg: -18 },
    { bone: 'Head', axis: 'y', deg: 24, wobble: [3, 5, 0] },
    { bone: 'UpperArm_L', axis: 'z', deg: 62, wobble: [2, 5, 0.2] },
    { bone: 'UpperArm_L', axis: 'x', deg: -58 },
    { bone: 'LowerArm_L', axis: 'x', deg: -42 },
    { bone: 'Hand_L', axis: 'x', deg: 30 },
    { bone: 'UpperArm_R', axis: 'z', deg: -8 },
  ],
};

const AXES: Record<Axis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

const qRoot = new THREE.Quaternion();
const qRootInv = new THREE.Quaternion();
const qParent = new THREE.Quaternion();
const qParentInv = new THREE.Quaternion();
const qDelta = new THREE.Quaternion();

export function findBone(root: THREE.Object3D, name: string): THREE.Object3D | null {
  for (const alias of ALIASES[name] ?? [name]) {
    const hit = root.getObjectByName(alias);
    if (hit) return hit;
  }
  return null;
}

function depth(node: THREE.Object3D): number {
  let d = 0;
  for (let p = node.parent; p; p = p.parent) d += 1;
  return d;
}

export type PoseMode = 'clip' | 'placeholder' | 'off';

/**
 * Blends one backdrop's pose in and out over `blendSeconds` (ease in-out).
 * Call `apply` every frame after the body's mixer update.
 */
export class PoseDriver {
  private target: BackdropId | null = null;
  private shown: BackdropId | null = null;
  private weight = 0;
  private time = 0;
  private root: THREE.Object3D | null = null;
  private source: PoseSource | null = null;
  private bones = new Map<string, THREE.Object3D | null>();
  private lastClip: string | null = null;
  /** Bones we bent last frame: restore them if the mixer did not write them. */
  private touched = new Map<THREE.Object3D, { pre: THREE.Quaternion; post: THREE.Quaternion }>();
  blendSeconds = 0.4;
  /** Multiplies the final weight (camera past 60 degrees fades to idle). */
  fade = 1;
  /** Dev: force the placeholder even when the clip exists. */
  forcePlaceholder = false;
  /** Dev: scale the placeholder bend. */
  amount = 1;

  constructor(private readonly clips: Record<BackdropId, string>) {}

  setBody(root: THREE.Object3D | null, source: PoseSource | null): void {
    if (root !== this.root) {
      this.restore();
      this.bones.clear();
    }
    if (this.source && this.source !== source) this.source.poseLoop?.(null, 0);
    this.root = root;
    this.source = source;
    this.lastClip = null;
  }

  /** Target pose, or null for idle. Changing scene blends the old one out first. */
  setTarget(id: BackdropId | null): void {
    this.target = id;
  }

  /** Dev captures: finish the blend now (headless renders run slowly). */
  snap(): void {
    this.shown = this.target;
    this.weight = this.target ? 1 : 0;
  }

  /** Eased 0..1 weight of the pose on screen. */
  blend(): number {
    const t = Math.min(1, Math.max(0, this.weight));
    return t * t * (3 - 2 * t);
  }

  current(): BackdropId | null {
    return this.shown;
  }

  mode(): PoseMode {
    if (!this.shown || this.weight <= 0) return 'off';
    return this.hasClip(this.shown) ? 'clip' : 'placeholder';
  }

  /** Runtime pose data for a backdrop's clip (null on the placeholder). */
  meta(id: BackdropId): PoseMeta | null {
    return this.source?.poseMeta?.(this.clips[id]) ?? null;
  }

  /** Loop time of the playing clip, or null on the placeholder. */
  clipTime(): number | null {
    return this.lastClip ? (this.source?.poseTime?.() ?? null) : null;
  }

  hasClip(id: BackdropId): boolean {
    if (this.forcePlaceholder || !this.source?.poseLoop) return false;
    return this.source.clipNames().includes(this.clips[id]);
  }

  update(dt: number): void {
    this.time += dt;
    const step = dt / Math.max(0.01, this.blendSeconds);
    if (this.shown !== this.target) {
      // Blend the old pose out before the new one comes in.
      this.weight -= step;
      if (this.weight <= 0) {
        this.weight = 0;
        this.shown = this.target;
      }
    } else if (this.shown) {
      this.weight = Math.min(1, this.weight + step);
    } else {
      this.weight = 0;
    }
  }

  /** After the mixer update, before render. */
  apply(): void {
    const root = this.root;
    this.restore();
    if (!root) return;
    const w = this.blend() * this.fade;
    const id = this.shown;
    if (id && this.hasClip(id)) {
      const clip = this.clips[id];
      this.source?.poseLoop?.(clip, w);
      this.lastClip = clip;
      return;
    }
    if (this.lastClip) {
      this.source?.poseLoop?.(null, 0);
      this.lastClip = null;
    }
    if (!id || w <= 0.0001) return;
    const turns = PLACEHOLDER_POSES[id];
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(qRoot);
    qRootInv.copy(qRoot).invert();
    const resolved = turns
      .map((turn) => ({ turn, bone: this.bone(root, turn.bone) }))
      .filter((row): row is { turn: BoneTurn; bone: THREE.Object3D } => row.bone !== null)
      .sort((a, b) => depth(a.bone) - depth(b.bone));
    for (const { bone } of resolved) {
      if (!this.touched.has(bone)) {
        this.touched.set(bone, { pre: bone.quaternion.clone(), post: new THREE.Quaternion() });
      } else this.touched.get(bone)!.pre.copy(bone.quaternion);
    }
    for (const { turn, bone } of resolved) {
      let deg = turn.deg * this.amount;
      if (turn.wobble) {
        const [amp, period, phase] = turn.wobble;
        deg += amp * Math.sin(((this.time / period + phase) % 1) * Math.PI * 2);
      }
      const angle = THREE.MathUtils.degToRad(deg) * w;
      if (Math.abs(angle) < 1e-5) continue;
      qDelta.setFromAxisAngle(AXES[turn.axis], angle);
      // Body-space turn -> world -> the bone's parent space.
      qDelta.premultiply(qRoot).multiply(qRootInv);
      if (bone.parent) bone.parent.getWorldQuaternion(qParent);
      else qParent.identity();
      qParentInv.copy(qParent).invert();
      bone.quaternion.premultiply(qParent.clone().premultiply(qDelta).premultiply(qParentInv));
      bone.updateMatrixWorld(true);
    }
    for (const [bone, row] of this.touched) row.post.copy(bone.quaternion);
  }

  /** Undo last frame's bend on bones the mixer left alone (no track in Idle). */
  private restore(): void {
    for (const [bone, row] of this.touched) {
      if (bone.quaternion.equals(row.post)) bone.quaternion.copy(row.pre);
    }
    this.touched.clear();
  }

  bone(root: THREE.Object3D, name: string): THREE.Object3D | null {
    if (!this.bones.has(name)) this.bones.set(name, findBone(root, name));
    return this.bones.get(name) ?? null;
  }

  dispose(): void {
    this.restore();
    this.source?.poseLoop?.(null, 0);
    this.source = null;
    this.root = null;
    this.bones.clear();
  }
}
