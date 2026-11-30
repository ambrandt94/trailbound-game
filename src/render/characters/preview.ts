import * as THREE from 'three';
import { aimForgeSun } from './forge';

const SKY = 0xc5d8ea;
const LAWN = 0xc5d4b0;
const STONE = 0xc4a574;

/**
 * Lit pedestal for one avatar. Drag or the arrow keys orbit it.
 * The body itself is owned by the caller.
 */
export class AvatarPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target = new THREE.Vector3(0, 1.05, 0);
  private body: THREE.Object3D | null = null;
  private yaw = 0.6;
  private pitch = 0.34;
  private distance = 3.4;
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
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 9, 24);

    const hemi = new THREE.HemisphereLight(0xfff6ea, 0x6e8f55, 1.45);
    const sun = new THREE.DirectionalLight(0xfff1cf, 2.5);
    sun.position.set(5, 9, 4);
    const fill = new THREE.DirectionalLight(0xd7e4ff, 0.55);
    fill.position.set(-5, 3, -3);
    this.scene.add(hemi, sun, fill);

    const lawn = new THREE.Mesh(
      new THREE.CircleGeometry(16, 48),
      new THREE.MeshLambertMaterial({ color: LAWN }),
    );
    lawn.rotation.x = -Math.PI / 2;

    const stone = new THREE.MeshLambertMaterial({ color: STONE });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.64, 0.2, 28), stone);
    pedestal.position.y = 0.1;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.05, 28), stone);
    cap.position.y = 0.2;
    this.scene.add(lawn, pedestal, cap);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.08, 50);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(SKY);
    this.placeCamera();

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointerup', this.onUp);
  }

  setBody(next: THREE.Object3D | null): void {
    if (this.body && this.body !== next) this.scene.remove(this.body);
    this.body = next;
    if (!next) return;
    next.position.set(0, 0.22, 0);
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
    this.scene.remove(this.body);
    this.body = null;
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
    this.distance = clamp(Math.max(2.1, span * 1.35), 1.6, 6);
    this.pitch = 0.22;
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
    this.placeCamera();
  }

  render(): void {
    if (this.disposed) return;
    this.fit();
    aimForgeSun(this.camera);
    this.renderer.render(this.scene, this.camera);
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
    const cos = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cos * this.distance,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * cos * this.distance,
    );
    this.camera.lookAt(this.target);
  }

  private fit(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width < 2 || height < 2) return;
    const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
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
    this.distance = clamp(this.distance * (1 + event.deltaY * 0.001), 1.05, 7);
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
