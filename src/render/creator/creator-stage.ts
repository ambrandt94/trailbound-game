import * as THREE from 'three';
import { setForgeStageLight } from '../characters/forge';
import {
  BACKDROPS,
  DEFAULT_BACKDROP,
  creatorPoseClips,
  rigFor,
  type BackdropId,
  type LightRig,
  type PointRig,
} from './backdrops';
import { CharacterGrade } from './character-grade';
import { PoseDriver, findBone, type PoseSource } from './poses';
import { buildSet, type BuiltSet } from './stage-sets';
import {
  applyRig,
  clearStageMaterials,
  createStageUniforms,
  glowMaterial,
  skyMaterial,
  type StagePoint,
} from './stage-material';

/** Dev-panel tunables. Defaults are the README rig. */
export interface StageTuning {
  exposure: number;
  fill: number;
  dither: number;
  /** -1 = the scene's own value. */
  hue: number;
  grain: number;
  grade: boolean;
  gradeAmount: number;
  rim: number;
  rimWidth: number;
  calmFlicker: boolean;
  forgeEdge: number;
  poseAmount: number;
  poseBlend: number;
  forcePlaceholder: boolean;
  /** B's live mirror reflection (one extra small render per frame while B is shown). */
  mirror: boolean;
}

export const DEFAULT_STAGE_TUNING: StageTuning = {
  exposure: 1,
  fill: 1,
  dither: 1,
  hue: -1,
  grain: 0.07,
  grade: true,
  gradeAmount: 1,
  rim: 1,
  rimWidth: 0.74,
  calmFlicker: false,
  forgeEdge: 1,
  poseAmount: 1,
  poseBlend: 0.4,
  forcePlaceholder: false,
  mirror: true,
};

const white = new THREE.Color(1, 1, 1);

/**
 * The creator's lit set: sky dome, one of four low-poly backdrops or Studio,
 * the per-scene rig on the set shader and on Character Forge bodies, the
 * character grade / rim passes, and the pose driver.
 */
export class CreatorStage {
  readonly uniforms = createStageUniforms();
  readonly poses = new PoseDriver(creatorPoseClips());
  readonly grade = new CharacterGrade();
  tuning: StageTuning = { ...DEFAULT_STAGE_TUNING };
  private readonly sets = new Map<string, BuiltSet>();
  private readonly sky: THREE.Mesh;
  private readonly skyMat = skyMaterial();
  private backdrop: BackdropId = DEFAULT_BACKDROP;
  private studio = false;
  private active: BuiltSet | null = null;
  private time = 0;
  private readonly points: StagePoint[] = [];
  private readonly firefly: THREE.Group;
  private body: THREE.Object3D | null = null;
  private readonly gradeSettings = {
    keyTint: new THREE.Color(),
    shadowTint: new THREE.Color(),
    keyDir: new THREE.Vector3(),
    rimColor: new THREE.Color(),
    rimStrength: 0,
    rimDir: new THREE.Vector3(),
    rimWidth: 0.74,
    enabled: true,
  };

  constructor(private readonly scene: THREE.Scene) {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), this.skyMat);
    this.sky.name = 'creator-sky';
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    // Firefly on the palm (D pose): a sprite plus a soft glow.
    this.firefly = new THREE.Group();
    this.firefly.name = 'creator-firefly';
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 0.03),
      glowMaterial('#F5DE8A', { additive: true }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      glowMaterial('#F5DE8A', { additive: true, opacity: 0.35 }),
    );
    this.firefly.add(core, halo);
    this.setMode(DEFAULT_BACKDROP, false);
  }

  setBody(body: THREE.Object3D | null, source: PoseSource | null): void {
    if (this.body !== body) {
      this.firefly.removeFromParent();
      this.grade.untag();
    }
    this.body = body;
    this.poses.setBody(body, source);
  }

  mode(): { backdrop: BackdropId; studio: boolean } {
    return { backdrop: this.backdrop, studio: this.studio };
  }

  /** Instant swap (no transition animation, per Alex 2026-12-04). */
  setMode(backdrop: BackdropId, studio: boolean): void {
    this.backdrop = backdrop;
    this.studio = studio;
    const id = studio ? 'studio' : backdrop;
    let set = this.sets.get(id);
    if (!set) {
      set = buildSet(id, this.uniforms);
      this.sets.set(id, set);
    }
    if (this.active && this.active !== set) this.active.group.removeFromParent();
    this.active = set;
    if (!set.group.parent) this.scene.add(set.group);
    this.applyRig(0);
  }

  rig(): LightRig {
    return rigFor(this.backdrop, this.studio);
  }

  /** Pose target follows the backdrop; Studio keeps the backdrop's pose. */
  setPose(on: boolean): void {
    this.poses.setTarget(on ? this.backdrop : null);
  }

  update(dt: number, cameraYawFromFront: number): void {
    this.time += dt;
    this.active?.animated.forEach((row) => row.tick(this.time, dt));
    const mirror = this.active?.mirror;
    if (mirror) {
      mirror.reflector.visible = this.tuning.mirror;
      mirror.card.visible = !this.tuning.mirror;
    }
    this.applyRig(dt);
    this.poses.blendSeconds = this.tuning.poseBlend;
    this.poses.amount = this.tuning.poseAmount;
    this.poses.forcePlaceholder = this.tuning.forcePlaceholder;
    // Poses are built for front to three-quarter views: fade past 60 degrees.
    const off = Math.abs(cameraYawFromFront);
    this.poses.fade = off <= 1.05 ? 1 : Math.max(0, 1 - (off - 1.05) / 0.35);
    this.poses.update(dt);
    this.poses.apply();
    this.placeFirefly();
    this.fitMarker();
  }

  /** Per frame, before the main render: Character Forge's global light uniforms. */
  lightBodies(): void {
    const rig = this.rig();
    const dir = new THREE.Vector3(...rig.key.dir).normalize();
    setForgeStageLight({
      sunDir: [dir.x, dir.y, dir.z],
      edge: rig.dither * this.tuning.forgeEdge,
      pattern: 2,
      hue: this.tuning.hue >= 0 ? this.tuning.hue : rig.shadowHue,
    });
  }

  renderGrade(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const rig = this.rig();
    const g = this.gradeSettings;
    const amount = this.tuning.gradeAmount;
    g.keyTint.set(rig.gradeKey).lerp(white, 1 - amount);
    g.shadowTint.set(rig.gradeShadow).lerp(white, 1 - amount);
    const [keyGain, shadowGain] = rig.gradeGain ?? [1, 1];
    g.keyTint.multiplyScalar(1 + (keyGain - 1) * amount);
    g.shadowTint.multiplyScalar(1 + (shadowGain - 1) * amount);
    g.keyDir.set(...rig.key.dir);
    if (rig.rim) {
      g.rimColor.set(rig.rim.color);
      g.rimStrength = rig.rim.intensity * this.tuning.rim * 0.7;
      g.rimDir.set(...rig.rim.dir);
    } else {
      g.rimStrength = 0;
    }
    g.rimWidth = this.tuning.rimWidth;
    g.enabled = this.tuning.grade;
    this.grade.render(renderer, this.scene, camera, this.body, g);
  }

  /** Keep the sky centred on the camera. */
  follow(camera: THREE.Camera): void {
    this.sky.position.copy(camera.position);
  }

  private applyRig(dt: number): void {
    void dt;
    const rig = this.rig();
    this.skyMat.uniforms.uTop!.value.set(rig.sky[0]);
    this.skyMat.uniforms.uMid!.value.set(rig.sky[1]);
    this.skyMat.uniforms.uHor!.value.set(rig.sky[2]);
    if (rig.fog) {
      const fog =
        this.scene.fog instanceof THREE.Fog ? this.scene.fog : new THREE.Fog(rig.fog.color);
      fog.color.set(rig.fog.color);
      fog.near = rig.fog.near;
      fog.far = rig.fog.far;
      this.scene.fog = fog;
    } else {
      this.scene.fog = null;
    }
    this.scene.background = new THREE.Color(rig.sky[1]);
    const lights: PointRig[] = [];
    if (rig.keyPoint) lights.push(rig.keyPoint);
    lights.push(...rig.extras);
    if (!this.studio && this.active) lights.push(...this.active.points);
    this.points.length = 0;
    for (const light of lights) {
      let intensity = light.intensity;
      if (light.flicker && !this.tuning.calmFlicker) {
        intensity *= 1 + light.flicker * valueNoise(this.time * (light.flickerHz ?? 7));
      }
      this.points.push({
        color: new THREE.Color(light.color),
        intensity,
        pos: new THREE.Vector3(...light.pos),
        range: light.range,
      });
    }
    // The pose's firefly carries its own 0.25 light.
    if (this.firefly.parent && !this.studio) {
      const pos = new THREE.Vector3();
      this.firefly.getWorldPosition(pos);
      this.points.push({ color: new THREE.Color('#F5DE8A'), intensity: 0.25, pos, range: 1.5 });
    }
    const hue = this.tuning.hue >= 0 ? this.tuning.hue : rig.shadowHue;
    applyRig(this.uniforms, rig, this.points, {
      exposure: rig.exposure * this.tuning.exposure,
      dither: rig.dither * this.tuning.dither,
      hue,
      fill: this.tuning.fill,
      grain: this.tuning.grain,
    });
  }

  private placeFirefly(): void {
    const posed = this.poses.current() === 'grove' && this.poses.blend() > 0.6;
    const meta = posed && this.poses.mode() === 'clip' ? this.poses.meta('grove') : null;
    const boneName = meta?.contactBone ?? 'Hand_L';
    const hand = posed && this.body ? findBone(this.body, boneName) : null;
    if (!hand) {
      this.firefly.removeFromParent();
      return;
    }
    if (this.firefly.parent !== hand) hand.add(this.firefly);
    const parentScale = new THREE.Vector3();
    hand.getWorldScale(parentScale);
    const inv = 1 / Math.max(0.001, parentScale.x);
    this.firefly.scale.setScalar(inv);
    const clipTime = this.poses.clipTime();
    if (meta && clipTime !== null) {
      // CF 2.7.8+ timeline: fireflyLand / fireflyFlicker / fireflyLiftOff on the
      // fingertip socket (contact.handLocalOffset, in the hand's local units).
      const { lift, flicker, shown } = fireflyState(meta, clipTime);
      const [ox, oy, oz] = meta.handOffset ?? [0, 0.105, 0];
      this.firefly.position.set(ox, oy + lift * 0.25 * inv, oz + lift * 0.08 * inv);
      this.firefly.visible = shown && (!flicker || Math.sin(this.time * 24) > -0.3);
      return;
    }
    // Placeholder: lands, flickers, lifts off, another lands (5 s loop).
    const t = (this.time % 5) / 5;
    const lift = t < 0.1 ? 1 - t / 0.1 : t > 0.85 ? (t - 0.85) / 0.15 : 0;
    this.firefly.position.set(0, (0.1 + lift * 0.25) * inv, 0.02 * inv);
    this.firefly.visible = Math.sin(this.time * 9) > -0.5 || lift > 0;
  }

  /**
   * Meadow: fit the marker stone to the lean clip's resting hand (CF 2.7.8+
   * `meta.anchor`, Root-relative, already scaled by the race). The stone stays
   * screen left; its centre goes under the palm and its top just below it, so
   * every race's right hand lands on the stone. Without clip data the stone
   * keeps its authored size.
   */
  private fitMarker(): void {
    const marker = this.active?.marker;
    if (!marker) return;
    const meta = this.body && this.poses.hasClip('meadow') ? this.poses.meta('meadow') : null;
    if (!this.body || !meta?.wrist || !meta.fingertip) {
      marker.mesh.position.copy(marker.home);
      marker.mesh.scale.set(1, 1, 1);
      return;
    }
    this.body.updateMatrixWorld(true);
    const wrist = this.body.localToWorld(new THREE.Vector3(...meta.wrist));
    const tip = this.body.localToWorld(new THREE.Vector3(...meta.fingertip));
    const palm = wrist.clone().lerp(tip, 0.55);
    const top = (wrist.y + tip.y) / 2 - marker.palmGap;
    const height = Math.max(0.2, top - marker.base);
    marker.mesh.scale.set(1, height / marker.height, 1);
    marker.mesh.position.set(palm.x - marker.palmInset, marker.base + height / 2, palm.z - 0.02);
  }

  /** Thumbnail of one backdrop around the character (56x36 at 2x). */
  thumbnail(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    id: BackdropId,
    target: THREE.WebGLRenderTarget,
    canvas: HTMLCanvasElement,
  ): string {
    const keep = { backdrop: this.backdrop, studio: this.studio };
    this.setMode(id, false);
    const fly = this.firefly.visible;
    this.firefly.visible = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    this.lightBodies();
    renderer.render(this.scene, camera);
    this.renderGrade(renderer, camera);
    const w = target.width;
    const h = target.height;
    const pixels = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    renderer.setRenderTarget(null);
    this.firefly.visible = fly;
    this.setMode(keep.backdrop, keep.studio);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      const src = (h - 1 - y) * w * 4;
      image.data.set(pixels.subarray(src, src + w * 4), y * w * 4);
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  dispose(): void {
    this.poses.dispose();
    this.grade.dispose();
    this.firefly.removeFromParent();
    this.firefly.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
    for (const set of this.sets.values()) set.dispose();
    this.sets.clear();
    clearStageMaterials();
    this.sky.removeFromParent();
    this.sky.geometry.dispose();
    this.skyMat.dispose();
    setForgeStageLight(null);
  }
}

/** Smooth value noise in -1..1 (A's fire flicker, 7 Hz). */
function valueNoise(t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const h = (n: number) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

export { BACKDROPS };

/** Firefly state at `t` in the grove clip from its land / flicker / lift-off events. */
export function fireflyState(
  meta: { duration: number; events: ReadonlyArray<{ t: number; name: string }> },
  t: number,
): { lift: number; flicker: boolean; shown: boolean } {
  const fly = 0.45;
  const time = ((t % meta.duration) + meta.duration) % meta.duration;
  const events = [...meta.events].sort((a, b) => a.t - b.t);
  let lift = 1;
  let flicker = false;
  for (let i = 0; i < events.length; i += 1) {
    const land = events[i];
    if (land?.name !== 'fireflyLand') continue;
    const off = events.slice(i + 1).find((e) => e.name === 'fireflyLiftOff');
    if (!off) continue;
    if (time >= land.t && time <= off.t) {
      lift = 0;
      const blink = events.find((e) => e.name === 'fireflyFlicker' && e.t > land.t && e.t < off.t);
      flicker = !!blink && Math.abs(time - blink.t) < 0.3;
    } else if (time > off.t && time < off.t + fly) {
      lift = Math.min(lift, (time - off.t) / fly);
    } else if (time < land.t && time > land.t - fly) {
      lift = Math.min(lift, (land.t - time) / fly);
    }
  }
  return { lift, flicker, shown: lift < 1 };
}
