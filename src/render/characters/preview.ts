import * as THREE from 'three';
import { backdropById, BACKDROPS, type BackdropId } from '../creator/backdrops';
import { CreatorStage } from '../creator/creator-stage';
import type { PoseSource } from '../creator/poses';
import { PEDESTAL_TOP } from '../creator/stage-sets';

/** Creator framing tunables (dev panel). */
export interface PreviewFraming {
  fov: number;
  /** Fraction of the view height the character is lifted so it clears the backdrop strip. */
  lift: number;
  /** Full-body distance multiplier. */
  distance: number;
}

export const DEFAULT_FRAMING: PreviewFraming = { fov: 30, lift: 0.07, distance: 1 };

/**
 * The creator stage for one avatar: a lit low-poly backdrop (see
 * `render/creator`), the pose toggle, and an orbit camera. Drag or the arrow
 * keys orbit it. The body itself is owned by the caller.
 */
export class AvatarPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target = new THREE.Vector3(0, 1.05, 0);
  private readonly stage: CreatorStage;
  private body: THREE.Object3D | null = null;
  private yaw = 0.32;
  private pitch = 0.05;
  private distance = 3.4;
  framing: PreviewFraming = { ...DEFAULT_FRAMING };
  private readonly thumbTarget = new THREE.WebGLRenderTarget(224, 144);
  private readonly thumbCamera = new THREE.PerspectiveCamera(30, 224 / 144, 0.08, 150);
  private readonly thumbCanvas = document.createElement('canvas');
  private turntable = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private disposed = false;
  private framed = false;
  private readonly markerGeo = new THREE.SphereGeometry(0.042, 12, 8);
  private readonly markerMat = new THREE.MeshBasicMaterial({
    color: 0xd4652f,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    toneMapped: false,
  });
  private markers: THREE.Mesh[] = [];
  private readonly hoverMat = new THREE.MeshBasicMaterial({
    color: 0xf0a05a,
    transparent: true,
    opacity: 0.35,
    depthTest: false,
    toneMapped: false,
  });
  private hoverMarkers: THREE.Mesh[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.stage = new CreatorStage(this.scene);
    this.camera = new THREE.PerspectiveCamera(DEFAULT_FRAMING.fov, 1, 0.08, 150);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x868480);
    this.thumbTarget.texture.colorSpace = THREE.SRGBColorSpace;
    this.placeCamera();

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointerup', this.onUp);
  }

  setBody(next: THREE.Object3D | null, source: PoseSource | null = null): void {
    if (this.body && this.body !== next) this.scene.remove(this.body);
    this.body = next;
    this.stage.setBody(next, source);
    if (!next) return;
    next.position.set(0, PEDESTAL_TOP, 0);
    next.rotation.set(0, 0, 0);
    this.scene.add(next);
    if (!this.framed) {
      this.frameBody();
      this.framed = true;
    }
  }

  /** Take the body out of the preview without disposing it. */
  releaseBody(): void {
    if (!this.body) return;
    this.stage.setBody(null, null);
    this.scene.remove(this.body);
    this.body = null;
  }

  /** Backdrop and lighting mode. Instant swap. */
  setBackdrop(id: BackdropId, studio: boolean): void {
    this.stage.setMode(id, studio);
  }

  /** Pose toggle: the current backdrop's looping pose, blended over 0.4 s. */
  setPose(on: boolean): void {
    this.stage.setPose(on);
  }

  /** 'clip' when Character Forge supplies the pose, else 'placeholder' (or 'off'). */
  poseMode(): string {
    return this.stage.poses.mode();
  }

  /** Dev: finish the pose blend now. */
  snapPose(): void {
    this.stage.poses.snap();
  }

  /** Dev: pose driver state. */
  poseDebug(): Record<string, unknown> {
    const p = this.stage.poses;
    return {
      blend: p.blend(),
      fade: p.fade,
      amount: p.amount,
      current: p.current(),
      mode: p.mode(),
    };
  }

  /** Character Forge clip availability per backdrop, for the dev panel. */
  poseClips(): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    for (const row of BACKDROPS) out[row.pose.clip] = this.stage.poses.hasClip(row.id);
    return out;
  }

  get tuning(): CreatorStage['tuning'] {
    return this.stage.tuning;
  }

  set tuning(next: CreatorStage['tuning']) {
    this.stage.tuning = next;
  }

  /** Zoom by a factor (camera cluster + and -). */
  zoom(factor: number): void {
    this.distance = clamp(this.distance * factor, 1.05, 9);
  }

  /** Live thumbnails (112x72) of each backdrop around the character. */
  thumbnails(): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.disposed) return out;
    const box = this.bodyBox();
    const height = box ? box.max.y - box.min.y : 1.5;
    const mid = box ? box.min.y + height * 0.5 : 1.0;
    const cam = this.thumbCamera;
    const dist = Math.max(2.4, height * 1.9);
    cam.position.set(Math.sin(0.3) * dist, mid + 0.25, Math.cos(0.3) * dist);
    cam.lookAt(0, mid, 0);
    cam.updateMatrixWorld();
    this.stage.follow(cam);
    for (const row of BACKDROPS) {
      out[row.id] = this.stage.thumbnail(
        this.renderer,
        cam,
        row.id,
        this.thumbTarget,
        this.thumbCanvas,
      );
    }
    return out;
  }

  setTurntable(on: boolean): void {
    this.turntable = on;
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    this.yaw += deltaYaw;
    this.pitch = clamp(this.pitch + deltaPitch, 0.05, 1.2);
  }

  frameBody(): void {
    this.frameFocus('full');
  }

  frameFace(): void {
    const top = this.headHeight();
    this.distance = 1.65;
    this.pitch = 0.08;
    this.target.set(0, top - 0.08, 0);
  }

  /** Faint markers when a hovered slot has no garment mesh to rim. */
  showHoverAnchors(bones: readonly THREE.Object3D[]): void {
    this.clearHoverAnchors();
    for (const bone of bones) {
      const marker = new THREE.Mesh(this.markerGeo, this.hoverMat);
      marker.name = 'tb-hover-anchor';
      marker.scale.setScalar(0.72);
      marker.renderOrder = 19;
      marker.frustumCulled = false;
      bone.add(marker);
      this.hoverMarkers.push(marker);
    }
  }

  /** Orange markers on the bones of the selected slot or region. */
  showAnchors(bones: readonly THREE.Object3D[]): void {
    this.clearAnchors();
    for (const bone of bones) {
      const marker = new THREE.Mesh(this.markerGeo, this.markerMat);
      marker.name = 'tb-anchor';
      marker.renderOrder = 20;
      marker.frustumCulled = false;
      bone.add(marker);
      this.markers.push(marker);
    }
  }

  /** Frame the camera on those bones without changing the orbit yaw. */
  frameAnchors(bones: readonly THREE.Object3D[]): void {
    if (bones.length === 0) return;
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (const bone of bones) {
      bone.updateWorldMatrix(true, false);
      bone.getWorldPosition(point);
      if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
        box.expandByPoint(point);
      }
    }
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z, 0.28);
    this.target.copy(center);
    this.distance = clamp(span * 4.4, 0.9, 3.8);
    this.pitch = clamp(0.14 + span * 0.08, 0.08, 0.42);
  }

  /** Full, upper, or lower view from the live mesh bounds. Does not change a recipe. */
  frameFocus(part: 'full' | 'upper' | 'lower'): void {
    const box = this.bodyBox();
    if (!box) {
      this.distance = 2.45;
      this.pitch = 0.26;
      this.target.set(0, 0.95, 0);
      return;
    }
    const span = Math.max(0.4, box.max.y - box.min.y);
    const mid = box.min.y + span * 0.5;
    if (part === 'upper') {
      this.distance = clamp(Math.max(1.15, span * 0.85), 1.05, 4);
      this.pitch = 0.1;
      this.target.set(0, mid + span * 0.22, 0);
      return;
    }
    if (part === 'lower') {
      this.distance = clamp(Math.max(1.2, span * 0.9), 1.05, 4.5);
      this.pitch = 0.32;
      this.target.set(0, box.min.y + span * 0.22, 0);
      return;
    }
    // Compare protocol: FOV 30, about 3.2 m to the chest; taller bodies back off.
    const fovScale =
      Math.tan(THREE.MathUtils.degToRad(15)) /
      Math.tan(THREE.MathUtils.degToRad(this.framing.fov / 2));
    this.distance = clamp(Math.max(3.2, span * 2.3) * fovScale * this.framing.distance, 1.6, 9);
    this.pitch = 0.05;
    this.target.set(0, box.min.y + span * 0.55, 0);
  }

  private bodyBox(): THREE.Box3 | null {
    if (!this.body) return null;
    const box = new THREE.Box3().setFromObject(this.body);
    if (!Number.isFinite(box.max.y) || box.max.y - box.min.y < 0.2) return null;
    return box;
  }

  update(dt: number): void {
    if (this.turntable) this.yaw += dt * 0.4;
    this.stage.update(dt, wrapAngle(this.yaw));
    this.placeCamera();
  }

  render(): void {
    if (this.disposed) return;
    this.fit();
    this.stage.follow(this.camera);
    this.stage.lightBodies();
    this.renderer.render(this.scene, this.camera);
    this.stage.renderGrade(this.renderer, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointerup', this.onUp);
    this.clearAnchors();
    this.clearHoverAnchors();
    this.markerGeo.dispose();
    this.markerMat.dispose();
    this.hoverMat.dispose();
    this.releaseBody();
    this.stage.dispose();
    this.thumbTarget.dispose();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const material = object.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
    });
    this.renderer.dispose();
  }

  private clearAnchors(): void {
    for (const marker of this.markers) marker.removeFromParent();
    this.markers = [];
  }

  private clearHoverAnchors(): void {
    for (const marker of this.hoverMarkers) marker.removeFromParent();
    this.hoverMarkers = [];
  }

  private headHeight(): number {
    if (!this.body) return 1.6;
    const box = new THREE.Box3().setFromObject(this.body);
    if (!Number.isFinite(box.max.y) || box.max.y < 0.4) return 1.6;
    return box.max.y;
  }

  private placeCamera(): void {
    // Pose camera nudge, eased over the same 0.4 s blend as the pose.
    const posed = this.stage.poses.current();
    const nudge = posed ? backdropById(posed)?.pose.nudge : undefined;
    const k = nudge ? this.stage.poses.blend() : 0;
    const yaw = this.yaw + THREE.MathUtils.degToRad((nudge?.yawDeg ?? 0) * k);
    const pitch = this.pitch + THREE.MathUtils.degToRad((nudge?.pitchDeg ?? 0) * k);
    const distance = this.distance * (1 + ((nudge?.zoom ?? 1) - 1) * k);
    const tx = this.target.x + (nudge?.targetX ?? 0) * k;
    const cos = Math.cos(pitch);
    this.camera.position.set(
      tx + Math.sin(yaw) * cos * distance,
      this.target.y + Math.sin(pitch) * distance,
      this.target.z + Math.cos(yaw) * cos * distance,
    );
    this.camera.lookAt(tx, this.target.y, this.target.z);
  }

  private fit(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width < 2 || height < 2) return;
    const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = this.framing.fov;
    // Lift the character so it clears the bottom-centre backdrop strip.
    const lift = Math.round(this.framing.lift * height);
    if (lift !== 0) this.camera.setViewOffset(width, height, 0, lift, width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private readonly onDown = (event: PointerEvent): void => {
    this.dragging = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly onMove = (event: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.orbit(-dx * 0.008, dy * 0.005);
  };

  private readonly onUp = (): void => {
    this.dragging = false;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.distance = clamp(this.distance * (1 + event.deltaY * 0.001), 1.05, 9);
  };
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
