import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { BackdropId, PointRig } from './backdrops';
import { SET_TEXTURE_TINT, setTexture, type SetTextureSlot } from './set-textures';
import { glowMaterial, stageMaterial, type StageUniforms } from './stage-material';

/**
 * Low-poly creator sets, built from primitives at runtime (no art files).
 * Each set is about 1.5k to 3k triangles. The pedestal top is at y = 0.22,
 * where the preview stands the body. Camera sits on +z looking at the chest.
 */

export const PEDESTAL_TOP = 0.22;

export interface Animated {
  tick(time: number, dt: number): void;
}

export interface BuiltSet {
  id: BackdropId | 'studio';
  group: THREE.Group;
  /** Extra point lights that live in the set (lantern, fireflies). Resolved each frame. */
  points: PointRig[];
  animated: Animated[];
  /** B's mirror: a live planar reflection plus the flat card used when it is off. */
  mirror?: { reflector: Reflector; card: THREE.Object3D };
  /** C's marker stone, refit by the stage to the lean clip's resting hand. */
  marker?: MarkerFit;
  dispose(): void;
}

export interface MarkerFit {
  mesh: THREE.Mesh;
  /** Authored centre (used when there is no clip anchor). */
  home: THREE.Vector3;
  /** World y of the stone's foot and its authored height. */
  base: number;
  height: number;
  /** Stone top sits this far under the resting hand; centre this far toward screen left. */
  palmGap: number;
  palmInset: number;
}

/** Mirror render target size (README: optional mirror, a second camera render texture). */
export const MIRROR_TEXELS = { width: 128, height: 256 } as const;

/* ---------- prop kit ---------- */

type V3 = readonly [number, number, number];

class Kit {
  readonly group = new THREE.Group();
  readonly animated: Animated[] = [];
  readonly points: PointRig[] = [];
  mirror: BuiltSet['mirror'];
  marker: BuiltSet['marker'];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly extra: Array<() => void> = [];

  constructor(readonly u: StageUniforms) {}

  mat(color: string, side?: THREE.Side): THREE.Material {
    return stageMaterial(this.u, color, side === undefined ? {} : { side });
  }

  /**
   * Material for a texture slot. With the Artist's texture the albedo is `tint` (white by
   * default) times the texture; with an empty slot it falls back to the flat colour.
   */
  tex(
    color: string,
    slot: SetTextureSlot,
    options: { side?: THREE.Side; swap?: boolean; tint?: string; decal?: boolean } = {},
  ): THREE.Material {
    const map = setTexture(slot);
    const side = options.side ?? THREE.FrontSide;
    if (!map) return stageMaterial(this.u, color, { side });
    return stageMaterial(this.u, options.tint ?? SET_TEXTURE_TINT[slot] ?? '#FFFFFF', {
      map,
      side,
      swap: options.swap === true,
      decal: options.decal === true,
    });
  }

  /** Lit, alpha-tested decal plane (lies in local XY), or null when the slot is empty. */
  decal(
    slot: SetTextureSlot,
    size: readonly [number, number],
    pos: V3,
    rot: V3 = [0, 0, 0],
    parent?: THREE.Object3D,
    tint = SET_TEXTURE_TINT[slot] ?? '#FFFFFF',
  ): THREE.Mesh | null {
    const map = setTexture(slot);
    if (!map) return null;
    const material = stageMaterial(this.u, tint, { map, decal: true, side: THREE.DoubleSide });
    return this.add(this.geo(new THREE.PlaneGeometry(...size)), material, pos, rot, 1, parent);
  }

  onDispose(fn: () => void): void {
    this.extra.push(fn);
  }

  geo<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geos.push(geometry);
    return geometry;
  }

  glow(color: string, options?: Parameters<typeof glowMaterial>[1]): THREE.MeshBasicMaterial {
    const material = glowMaterial(color, options);
    this.mats.push(material);
    return material;
  }

  add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    pos: V3,
    rot: V3 = [0, 0, 0],
    scale: V3 | number = 1,
    parent: THREE.Object3D = this.group,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    if (typeof scale === 'number') mesh.scale.setScalar(scale);
    else mesh.scale.set(...scale);
    mesh.matrixAutoUpdate = true;
    parent.add(mesh);
    return mesh;
  }

  box(
    color: string,
    size: V3,
    pos: V3,
    rot?: V3,
    parent?: THREE.Object3D,
    slot?: SetTextureSlot,
  ): THREE.Mesh {
    const material = slot ? this.tex(color, slot) : this.mat(color);
    return this.add(this.geo(new THREE.BoxGeometry(...size)), material, pos, rot, 1, parent);
  }

  cyl(
    color: string,
    rTop: number,
    rBottom: number,
    h: number,
    seg: number,
    pos: V3,
    rot?: V3,
    parent?: THREE.Object3D,
    slot?: SetTextureSlot,
  ): THREE.Mesh {
    return this.add(
      this.geo(new THREE.CylinderGeometry(rTop, rBottom, h, seg)),
      slot ? this.tex(color, slot) : this.mat(color),
      pos,
      rot,
      1,
      parent,
    );
  }

  cone(color: string, r: number, h: number, seg: number, pos: V3, rot?: V3): THREE.Mesh {
    return this.add(this.geo(new THREE.ConeGeometry(r, h, seg)), this.mat(color), pos, rot);
  }

  rock(
    color: string,
    r: number,
    pos: V3,
    scale: V3 = [1, 0.7, 1],
    seed = 1,
    slot?: SetTextureSlot,
  ): THREE.Mesh {
    const geometry = this.geo(new THREE.IcosahedronGeometry(r, 0));
    jitter(geometry, r * 0.18, seed);
    const material = slot ? this.tex(color, slot) : this.mat(color);
    return this.add(geometry, material, pos, [0, seed * 1.7, 0], scale);
  }

  blob(color: string, r: number, pos: V3, scale: V3 = [1, 1, 1], seed = 1, detail = 1): THREE.Mesh {
    const geometry = this.geo(new THREE.IcosahedronGeometry(r, detail));
    jitter(geometry, r * 0.12, seed);
    return this.add(geometry, this.mat(color), pos, [0, seed, 0], scale);
  }

  /** Stacked-cone pine. */
  pine(pos: V3, h: number, seed: number, colors = ['#22604A', '#2B4F3C', '#1F4A3E']): void {
    this.cyl('#4A2E22', 0.08 * h, 0.1 * h, h * 0.25, 5, [pos[0], pos[1] + h * 0.12, pos[2]]);
    for (let i = 0; i < 3; i += 1) {
      const r = h * (0.36 - i * 0.09);
      const y = pos[1] + h * (0.35 + i * 0.2);
      this.cone(
        colors[(i + seed) % colors.length]!,
        r,
        h * 0.38,
        6,
        [pos[0], y, pos[2]],
        [0, seed + i, 0],
      );
    }
  }

  /** Round-canopy tree. */
  roundTree(pos: V3, h: number, seed: number, canopy = '#5E8C3A', trunk = '#6B4A30'): void {
    this.cyl(trunk, 0.07 * h, 0.1 * h, h * 0.5, 5, [pos[0], pos[1] + h * 0.25, pos[2]]);
    this.blob(canopy, h * 0.32, [pos[0], pos[1] + h * 0.68, pos[2]], [1, 0.85, 1], seed, 0);
    this.blob(
      canopy,
      h * 0.22,
      [pos[0] + h * 0.18, pos[1] + h * 0.6, pos[2] + 0.1],
      [1, 0.8, 1],
      seed + 3,
      0,
    );
  }

  light(rig: PointRig): PointRig {
    this.points.push(rig);
    return rig;
  }

  tick(fn: (time: number, dt: number) => void): void {
    this.animated.push({ tick: fn });
  }

  done(id: BackdropId | 'studio'): BuiltSet {
    const { group, geos, mats, extra } = this;
    group.name = `creator-set-${id}`;
    const built: BuiltSet = {
      id,
      group,
      points: this.points,
      animated: this.animated,
      dispose() {
        group.removeFromParent();
        for (const geometry of geos) geometry.dispose();
        for (const material of mats) material.dispose();
        for (const fn of extra) fn();
      },
    };
    if (this.mirror) built.mirror = this.mirror;
    if (this.marker) built.marker = this.marker;
    return built;
  }
}

function jitter(geometry: THREE.BufferGeometry, amount: number, seed: number): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const seen = new Map<string, [number, number, number]>();
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280 - 0.5;
  };
  for (let i = 0; i < pos.count; i += 1) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(k);
    if (!d) {
      d = [rand() * amount, rand() * amount, rand() * amount];
      seen.set(k, d);
    }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  pos.needsUpdate = true;
}

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ground(kit: Kit, color: string, radius = 40, slot?: SetTextureSlot, tint?: string): void {
  const geometry = kit.geo(new THREE.CircleGeometry(radius, 28));
  const material = slot ? kit.tex(color, slot, tint ? { tint } : {}) : kit.mat(color);
  kit.add(geometry, material, [0, 0, 0], [-Math.PI / 2, 0, 0]);
}

/** Ground dressing as a few readable clusters instead of scattered noise. */
interface ClumpSpec {
  grass: string[];
  flowers?: string[];
  /** Blades per clump (flowers add about a third on top). */
  blades?: number;
  /** Blade height in m. */
  height?: number;
}

function clumps(
  kit: Kit,
  spots: ReadonlyArray<readonly [number, number, number]>,
  spec: ClumpSpec,
  seed: number,
): void {
  const rnd = rand01(seed);
  const blade = kit.geo(new THREE.ConeGeometry(0.024, 1, 3));
  blade.translate(0, 0.5, 0);
  const stem = kit.geo(new THREE.BoxGeometry(0.012, 1, 0.012));
  stem.translate(0, 0.5, 0);
  const head = kit.geo(new THREE.BoxGeometry(0.045, 0.03, 0.045));
  const h = spec.height ?? 0.22;
  for (const [cx, cz, size] of spots) {
    const blades = Math.round((spec.blades ?? 7) * size);
    for (let i = 0; i < blades; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * 0.12 * size;
      const tall = h * (0.6 + rnd() * 0.6) * size;
      kit.add(
        blade,
        kit.mat(spec.grass[i % spec.grass.length]!),
        [cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r],
        [Math.cos(a) * 0.35 * (r / 0.12 + 0.3), rnd() * 3, -Math.sin(a) * 0.35 * (r / 0.12 + 0.3)],
        [1, tall, 1],
      );
    }
    if (!spec.flowers?.length) continue;
    const count = Math.max(1, Math.round(blades / 3));
    const color = spec.flowers[Math.floor(rnd() * spec.flowers.length)]!;
    for (let i = 0; i < count; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = 0.04 + rnd() * 0.1 * size;
      const tall = h * (0.75 + rnd() * 0.35) * size;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      kit.add(stem, kit.mat('#5E8C3A'), [x, 0, z], [0, 0, 0], [1, tall, 1]);
      kit.add(head, kit.mat(color), [x, tall, z], [0, a, 0]);
    }
  }
}

/** A blocky low-poly cloud: 3 to 5 stacked boxes with a darker underside slab. */
function cloud(
  kit: Kit,
  top: THREE.Material,
  under: THREE.Material,
  pos: V3,
  scale: number,
  seed: number,
): THREE.Group {
  const rnd = rand01(seed);
  const group = new THREE.Group();
  group.position.set(...pos);
  group.scale.setScalar(scale);
  kit.group.add(group);
  const box = kit.geo(new THREE.BoxGeometry(1, 1, 1));
  const parts = 3 + Math.floor(rnd() * 3);
  let x = 0;
  const lefts: number[] = [];
  for (let i = 0; i < parts; i += 1) {
    const w = 1.6 + rnd() * 1.4;
    const mid = 1 - Math.abs(i / (parts - 1) - 0.5) * 1.4;
    const hh = 1.0 + rnd() * 0.5 + mid * 1.2;
    kit.add(box, top, [x + w / 2, hh / 2, 0], [0, 0, 0], [w, hh, 1.6], group);
    lefts.push(x + w / 2);
    x += w * 0.7;
  }
  // A smaller top tier over the middle blocks.
  const c = lefts[Math.floor(parts / 2)]!;
  kit.add(box, top, [c, 2.6, 0.1], [0, 0, 0], [1.8 + rnd(), 1.0, 1.4], group);
  kit.add(box, under, [x / 2 + 0.3, 0.12, 0.05], [0, 0, 0], [x + 0.6, 0.3, 1.65], group);
  group.position.x -= (x / 2) * scale;
  return group;
}

/** Distant silhouette: a ridge strip whose crest is jagged (mountains) or rolling (hills). */
function ridge(
  kit: Kit,
  z: number,
  width: number,
  height: number,
  color: string,
  seed: number,
  jag = 0,
): void {
  const segs = 36;
  const geometry = kit.geo(new THREE.PlaneGeometry(width, 1, segs, 1));
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const rnd = rand01(seed);
  const phase = rnd() * 6;
  const spikes = Array.from({ length: segs + 1 }, () => rnd());
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    if (pos.getY(i) > 0) {
      const k = Math.round((x / width + 0.5) * segs);
      const roll = 0.55 + 0.3 * Math.sin(x * 0.07 + phase) + 0.15 * Math.sin(x * 0.19 + phase * 2);
      pos.setY(i, height * (roll * (1 - jag) + jag * (0.35 + 0.65 * spikes[k]!)));
    } else {
      pos.setY(i, -2);
    }
  }
  pos.needsUpdate = true;
  kit.add(geometry, kit.mat(color, THREE.DoubleSide), [0, 0, z]);
}

/** A row of single-cone silhouette pines (or round canopies) along an arc. */
function treeRow(
  kit: Kit,
  radius: number,
  count: number,
  h: number,
  color: string,
  seed: number,
  round = false,
): void {
  const rnd = rand01(seed);
  const coneGeo = kit.geo(new THREE.ConeGeometry(0.32, 1, 5));
  const blobGeo = kit.geo(new THREE.IcosahedronGeometry(0.5, 0));
  const trunkGeo = kit.geo(new THREE.BoxGeometry(0.12, 1, 0.12));
  const material = kit.mat(color);
  for (let i = 0; i < count; i += 1) {
    const a = Math.PI * (0.1 + (0.8 * (i + rnd() * 0.6)) / count);
    const r = radius * (0.9 + rnd() * 0.2);
    const x = -Math.cos(a) * r * 1.5;
    const z = -Math.sin(a) * r;
    const t = h * (0.7 + rnd() * 0.6);
    if (round) {
      kit.add(trunkGeo, material, [x, t * 0.25, z], [0, 0, 0], [t * 0.5, t * 0.5, t * 0.5]);
      kit.add(blobGeo, material, [x, t * 0.7, z], [0, rnd() * 3, 0], [t, t * 0.8, t]);
    } else {
      kit.add(coneGeo, material, [x, t / 2, z], [0, rnd() * 3, 0], [t * 0.9, t, t * 0.9]);
    }
  }
}

/* ---------- A: trailhead camp at dusk ---------- */

function buildCamp(kit: Kit): void {
  ground(kit, '#3E4A34');
  // Iron-banded barrel-wood pedestal.
  kit.cyl('#845437', 0.58, 0.62, PEDESTAL_TOP - 0.02, 14, [0, (PEDESTAL_TOP - 0.02) / 2, 0]);
  kit.cyl('#5E3322', 0.6, 0.6, 0.02, 14, [0, PEDESTAL_TOP - 0.01, 0]);
  kit.cyl('#4E4A52', 0.625, 0.625, 0.03, 14, [0, 0.05, 0]);
  kit.cyl('#4E4A52', 0.605, 0.605, 0.03, 14, [0, 0.16, 0]);

  // Campfire, front left (the key). Six logs, three flame cards, embers.
  const fire = new THREE.Group();
  fire.position.set(-1.1, 0, 0.8);
  kit.group.add(fire);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    kit.cyl(
      '#5E3322',
      0.05,
      0.05,
      0.6,
      5,
      [Math.cos(a) * 0.16, 0.12, Math.sin(a) * 0.16],
      [0.9, a, 0],
      fire,
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    kit.rock(
      '#62567E',
      0.09,
      [fire.position.x + Math.cos(a) * 0.42, 0.05, fire.position.z + Math.sin(a) * 0.42],
      [1, 0.6, 1],
      i + 2,
    );
  }
  const flameGeo = kit.geo(new THREE.ConeGeometry(0.16, 0.5, 4, 1, true));
  const flames = [
    kit.add(
      flameGeo,
      kit.glow('#FBA526', { additive: true, opacity: 0.85 }),
      [0, 0.3, 0],
      [0, 0, 0],
      1,
      fire,
    ),
    kit.add(
      flameGeo,
      kit.glow('#F5DE8A', { additive: true, opacity: 0.8 }),
      [0.04, 0.26, 0.03],
      [0, 0.8, 0],
      0.65,
      fire,
    ),
    kit.add(
      flameGeo,
      kit.glow('#E06A3A', { additive: true, opacity: 0.7 }),
      [-0.05, 0.28, -0.02],
      [0, 1.6, 0],
      0.85,
      fire,
    ),
  ];
  const emberGeo = kit.geo(new THREE.BoxGeometry(0.025, 0.025, 0.025));
  const emberMat = kit.glow('#FBA526', { additive: true });
  const embers = Array.from({ length: 12 }, () =>
    kit.add(emberGeo, emberMat, [0, 0.3, 0], [0, 0, 0], 1, fire),
  ).map((mesh, i) => ({ mesh, phase: i / 12, drift: (i % 3) - 1 }));
  kit.tick((time) => {
    flames.forEach((flame, i) => {
      const f = 1 + Math.sin(time * (7 + i * 2.3) + i) * 0.12;
      flame.scale.set(f, 1 + Math.sin(time * 9 + i * 1.7) * 0.18, f);
    });
    for (const ember of embers) {
      const t = (time * 0.35 + ember.phase) % 1;
      ember.mesh.position.set(
        Math.sin(t * 6 + ember.phase * 9) * 0.12 + ember.drift * t * 0.2,
        0.3 + t * 1.6,
        Math.cos(t * 5 + ember.phase * 7) * 0.1,
      );
      ember.mesh.visible = t < 0.92;
    }
  });

  // Covered wagon, back right.
  const wagon = new THREE.Group();
  wagon.position.set(2.7, 0, -3.6);
  wagon.rotation.y = -0.5;
  kit.group.add(wagon);
  kit.box('#845437', [2.2, 0.5, 1.1], [0, 0.75, 0], undefined, wagon, 'camp_wagon_boards');
  kit.add(
    kit.geo(new THREE.CylinderGeometry(0.62, 0.62, 2.1, 7, 1, false, 0, Math.PI)),
    kit.tex('#F1D7AE', 'camp_wagon_canvas', { side: THREE.DoubleSide }),
    [0, 1.0, 0],
    [0, 0, Math.PI / 2],
    1,
    wagon,
  );
  for (const [x, z] of [
    [-0.7, 0.6],
    [0.7, 0.6],
    [-0.7, -0.6],
    [0.7, -0.6],
  ] as const) {
    // Cylinder groups: 0 side (rim), 1 and 2 caps (the Artist's spoked wheel face).
    const face = setTexture('camp_wheel')
      ? kit.tex('#5E3322', 'camp_wheel', { decal: true })
      : null;
    const rim = kit.mat('#5E3322');
    kit.add(
      kit.geo(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 12)),
      face ? [rim, face, face] : rim,
      [x, 0.36, z],
      [Math.PI / 2, 0, 0],
      1,
      wagon,
    );
  }
  kit.box('#5E3322', [0.9, 0.06, 0.08], [1.5, 0.55, 0], [0, 0, -0.2], wagon, 'camp_wagon_boards');

  // Canvas A-frame tent, back centre left.
  const tentYaw = new THREE.Group();
  tentYaw.position.set(-1.2, 0.475, -5.2);
  tentYaw.rotation.y = 0.35;
  kit.group.add(tentYaw);
  kit.add(
    kit.geo(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 3)),
    kit.tex('#D6CEC2', 'camp_tent'),
    [0, 0, 0],
    [-Math.PI / 2, 0, 0],
    1,
    tentYaw,
  );
  kit.box('#5E3322', [0.04, 1.2, 0.04], [-1.2, 0.6, -4.3]);

  // Lantern post with a small warm light.
  kit.box('#4A2E22', [0.08, 1.7, 0.08], [1.55, 0.85, -1.6]);
  kit.box('#4A2E22', [0.4, 0.06, 0.06], [1.42, 1.66, -1.6]);
  kit.add(kit.geo(new THREE.BoxGeometry(0.14, 0.18, 0.14)), kit.glow('#F5DE8A'), [1.28, 1.5, -1.6]);
  kit.light({ color: '#FBA526', intensity: 0.5, pos: [1.28, 1.5, -1.6], range: 3.2, decay: 2 });

  // Pines, boulders, barrel and crate, grass.
  // Pines frame the sides and stand back in the middle so the dusk sky, clouds and the
  // silhouette rows read over them (depth pass, 2026-12-05).
  const pines: Array<[number, number, number]> = [
    [-5.2, -7.5, 4.4],
    [-3.4, -11, 3.2],
    [-1.2, -16, 2.6],
    [2.0, -15, 2.4],
    [4.6, -10.5, 3.4],
    [-7.2, -4.0, 4.8],
    [7.0, -5.2, 4.6],
    [-6.6, -13, 5.2],
    [6.8, -14, 5.0],
    [0.4, -21, 3.0],
  ];
  pines.forEach(([x, z, h], i) => kit.pine([x, 0, z], h, i));
  kit.rock('#62567E', 0.45, [-2.6, 0.2, -1.6], [1.2, 0.7, 1], 3);
  kit.rock('#4E4A52', 0.6, [3.6, 0.25, -1.4], [1.3, 0.6, 1.1], 7);
  kit.cyl('#845437', 0.24, 0.24, 0.6, 8, [1.4, 0.3, -2.9]);
  kit.box('#6B4A30', [0.5, 0.45, 0.5], [1.95, 0.23, -2.7], [0, 0.4, 0]);
  // Grass in a few clumps: around the pedestal foot, by the fire and the rocks.
  clumps(
    kit,
    [
      [0.75, 0.55, 1.2],
      [-0.7, -0.5, 1],
      [0.9, -0.6, 0.8],
      [-1.75, 0.35, 0.9],
      [-2.3, -1.25, 1.2],
      [3.1, -1.0, 1.3],
      [1.7, 1.3, 1],
      [-0.4, 1.5, 0.8],
      [2.4, -3.0, 1],
    ],
    { grass: ['#22604A', '#3F6B3A', '#2B4F3C'], blades: 8, height: 0.26 },
    11,
  );

  // Depth: two rows of pine silhouettes and a far ridge, fading into the dusk fog.
  treeRow(kit, 19, 18, 4.2, '#2B3153', 61);
  treeRow(kit, 28, 22, 5.5, '#3E3A5E', 62);
  ridge(kit, -44, 160, 7, '#4E4672', 63, 0.45);

  // Stars on the dome and two dark cloud cards.
  const starGeo = kit.geo(new THREE.BoxGeometry(0.12, 0.12, 0.12));
  const starMat = kit.glow('#F2E6C8', { fog: false });
  const rnd = rand01(42);
  for (let i = 0; i < 70; i += 1) {
    const a = rnd() * Math.PI - Math.PI;
    const e = 0.25 + rnd() * 1.0;
    const r = 45;
    kit.add(
      starGeo,
      starMat,
      [Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r],
      [0, 0, 0],
      0.6 + rnd() * 0.9,
    );
  }
  // Blocky dusk clouds: lit rose tops, violet undersides.
  const cloudTop = kit.glow('#9F5770', { fog: false });
  const cloudUnder = kit.glow('#62567E', { fog: false });
  cloud(kit, cloudTop, cloudUnder, [-13, 8.5, -40], 1.4, 71);
  cloud(kit, cloudTop, cloudUnder, [6, 10.5, -42], 1.8, 72);
  cloud(kit, cloudTop, cloudUnder, [17, 7.5, -38], 1.1, 73);
  cloud(kit, cloudTop, cloudUnder, [-3, 12.5, -46], 1.2, 74);
}

/* ---------- B: Gate City outfitter's shop ---------- */

function buildShop(kit: Kit): void {
  // Plank floor: one plane carrying the Artist's 0.5 m planks (falls back to 0.42 m boxes).
  if (setTexture('shop_planks')) {
    kit.box('#6B4A30', [9, 0.04, 9], [0, -0.02, -0.5], undefined, undefined, 'shop_planks');
  } else {
    for (let i = -8; i <= 8; i += 1) {
      kit.box(i % 2 === 0 ? '#6B4A30' : '#5E3A31', [0.42, 0.04, 9], [i * 0.42, -0.02, -0.5]);
    }
  }
  // Round rug: a single 4 m decal plane (falls back to three flat discs).
  const rug = kit.decal('shop_rug', [4, 4], [0, 0.012, 0.1], [-Math.PI / 2, 0, 0]);
  if (!rug) {
    kit.cyl('#6B321F', 1.5, 1.5, 0.012, 16, [0, 0.006, 0.1]);
    kit.cyl('#A87545', 1.3, 1.3, 0.014, 16, [0, 0.008, 0.1]);
    kit.cyl('#4E2E34', 1.15, 1.15, 0.016, 16, [0, 0.01, 0.1]);
  }
  // Fitting platform plus one step.
  kit.cyl('#6B4A30', 0.95, 0.98, 0.1, 16, [0, 0.05, 0]);
  kit.cyl('#6B4A30', 0.72, 0.75, PEDESTAL_TOP - 0.1, 16, [0, 0.1 + (PEDESTAL_TOP - 0.1) / 2, 0]);

  // Stone-and-timber walls: back, left, right.
  // Lower stone courses, upper plaster; timber posts (vertical grain) and beams (swapped).
  const beam = kit.tex('#4A2E22', 'shop_timber', { swap: true });
  const beamBox = (size: V3, pos: V3): void => {
    kit.add(kit.geo(new THREE.BoxGeometry(...size)), beam, pos);
  };
  kit.box('#5E4A4E', [9, 1.2, 0.3], [0, 0.6, -3.6], undefined, undefined, 'shop_stone');
  kit.box('#8C6A52', [9, 2.4, 0.25], [0, 2.4, -3.62], undefined, undefined, 'shop_plaster');
  for (const x of [-3.8, -1.4, 1.4, 3.8]) {
    kit.box('#4A2E22', [0.2, 3.6, 0.32], [x, 1.8, -3.5], undefined, undefined, 'shop_timber');
  }
  beamBox([9, 0.2, 0.34], [0, 1.25, -3.48]);
  beamBox([9, 0.24, 0.34], [0, 3.55, -3.48]);
  kit.box('#5E4A4E', [0.3, 3.6, 8], [-4.4, 1.8, 0.2], undefined, undefined, 'shop_stone');
  kit.box('#5E4A4E', [0.3, 3.6, 8], [4.4, 1.8, 0.2], undefined, undefined, 'shop_stone');
  kit.box('#3E2120', [9, 0.2, 8], [0, 3.7, 0.2]);
  for (const z of [-2.4, -0.6, 1.2]) kit.box('#4A2E22', [9, 0.18, 0.2], [0, 3.55, z]);

  // Arched window, back right, night blue.
  kit.box('#4A2E22', [1.3, 1.9, 0.12], [2.6, 2.15, -3.44]);
  kit.add(kit.geo(new THREE.PlaneGeometry(1.05, 1.5)), kit.glow('#3A5EA8'), [2.6, 2.0, -3.37]);
  kit.add(
    kit.geo(new THREE.CircleGeometry(0.52, 8, 0, Math.PI)),
    kit.glow('#4A6ED0'),
    [2.6, 2.75, -3.37],
  );
  kit.box('#4A2E22', [0.06, 1.9, 0.06], [2.6, 2.1, -3.33]);
  kit.box('#4A2E22', [1.05, 0.06, 0.06], [2.6, 2.1, -3.33]);

  // Two wardrobe racks with hanging garment cards.
  const garments = ['#8D2A24', '#2C3E72', '#3F6B3A', '#845437', '#5E3A6E', '#D6B48E', '#4A6E8C'];
  for (const [x, z, rot] of [
    [-2.7, -2.7, 0.25],
    [2.4, -2.9, -0.2],
  ] as const) {
    const rack = new THREE.Group();
    rack.position.set(x, 0, z);
    rack.rotation.y = rot;
    kit.group.add(rack);
    kit.box('#4A2E22', [0.08, 2.0, 0.08], [-0.85, 1.0, 0], undefined, rack);
    kit.box('#4A2E22', [0.08, 2.0, 0.08], [0.85, 1.0, 0], undefined, rack);
    kit.box('#6B4A30', [1.8, 0.06, 0.06], [0, 1.9, 0], undefined, rack);
    kit.box('#6B4A30', [1.8, 0.08, 0.5], [0, 0.35, 0], undefined, rack);
    for (let i = 0; i < 7; i += 1) {
      kit.box(
        garments[(i + (x > 0 ? 3 : 0)) % garments.length]!,
        [0.2, 0.95 - (i % 3) * 0.1, 0.36],
        [-0.66 + i * 0.22, 1.35, 0],
        [0, 0, 0.04 * ((i % 2) * 2 - 1)],
        rack,
      );
    }
    // Folded cloth stack on the bottom shelf.
    for (let i = 0; i < 4; i += 1)
      kit.box(
        garments[(i * 2) % garments.length]!,
        [0.5, 0.08, 0.36],
        [0.3, 0.43 + i * 0.085, 0],
        undefined,
        rack,
      );
  }
  // Hat stands.
  for (const [x, z] of [
    [-1.7, -1.6],
    [3.3, -1.0],
  ] as const) {
    kit.cyl('#4A2E22', 0.03, 0.03, 1.6, 5, [x, 0.8, z]);
    kit.cyl('#4A2E22', 0.22, 0.25, 0.05, 6, [x, 0.03, z]);
    kit.cyl('#3F6B3A', 0.14, 0.18, 0.14, 7, [x, 1.66, z]);
    kit.cyl('#3F6B3A', 0.28, 0.28, 0.02, 9, [x, 1.6, z]);
  }
  // Tailor mannequin, back left.
  kit.cyl('#4A2E22', 0.025, 0.025, 0.9, 5, [-1.5, 0.45, -2.3]);
  kit.cyl('#D6B48E', 0.2, 0.15, 0.55, 7, [-1.5, 1.15, -2.3]);
  kit.cyl('#D6B48E', 0.08, 0.2, 0.12, 7, [-1.5, 1.48, -2.3]);
  kit.cyl('#4A2E22', 0.2, 0.22, 0.04, 6, [-1.5, 0.02, -2.3]);

  // Standing mirror to the character's left (screen right), turned toward the pedestal.
  // A live planar reflection (Trailbound Artist call, 2026-12-05): a mirrored camera into a
  // small point-filtered target, a slight warm tint, in a #4E2E34 frame. The flat card under
  // it shows when the reflection is switched off in the dev panel.
  const mirror = new THREE.Group();
  // Turned to bisect the camera and the pedestal, so the front view sees him in it.
  mirror.position.set(1.12, 0, -0.95);
  mirror.rotation.y = -0.56;
  kit.group.add(mirror);
  kit.box('#4E2E34', [0.85, 1.9, 0.08], [0, 1.05, 0], undefined, mirror);
  const card = new THREE.Group();
  mirror.add(card);
  kit.add(
    kit.geo(new THREE.PlaneGeometry(0.68, 1.7)),
    kit.glow('#9AB8CC', { opacity: 0.92 }),
    [0, 1.05, 0.045],
    [0, 0, 0],
    1,
    card,
  );
  kit.add(
    kit.geo(new THREE.PlaneGeometry(0.2, 1.5)),
    kit.glow('#DCE8EE', { opacity: 0.5 }),
    [-0.15, 1.1, 0.05],
    [0, 0, 0.12],
    1,
    card,
  );
  const reflector = new Reflector(kit.geo(new THREE.PlaneGeometry(0.68, 1.7)), {
    textureWidth: MIRROR_TEXELS.width,
    textureHeight: MIRROR_TEXELS.height,
    // Overlay blend: 0x80 grey is neutral, so this is a slight warm tint.
    color: 0x8c8070,
    clipBias: 0.003,
  });
  const target = reflector.getRenderTarget();
  target.texture.magFilter = THREE.NearestFilter;
  target.texture.minFilter = THREE.NearestFilter;
  target.texture.generateMipmaps = false;
  reflector.position.set(0, 1.05, 0.046);
  reflector.name = 'creator-shop-mirror';
  mirror.add(reflector);
  card.visible = false;
  kit.mirror = { reflector, card };
  kit.onDispose(() => reflector.dispose());
  kit.box('#4E2E34', [0.08, 0.3, 0.4], [-0.35, 0.15, -0.1], undefined, mirror);
  kit.box('#4E2E34', [0.08, 0.3, 0.4], [0.35, 0.15, -0.1], undefined, mirror);

  // Chandelier (the key wash) and two wall lanterns.
  const chandelier = new THREE.Group();
  chandelier.position.set(-0.6, 3.0, 0.4);
  kit.group.add(chandelier);
  kit.add(
    kit.geo(new THREE.TorusGeometry(0.42, 0.03, 4, 10)),
    kit.mat('#4E4A52'),
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
    1,
    chandelier,
  );
  kit.box('#4E4A52', [0.03, 0.7, 0.03], [0, 0.35, 0], undefined, chandelier);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    kit.add(
      kit.geo(new THREE.BoxGeometry(0.04, 0.1, 0.04)),
      kit.glow('#F5DE8A'),
      [Math.cos(a) * 0.42, 0.07, Math.sin(a) * 0.42],
      [0, 0, 0],
      1,
      chandelier,
    );
  }
  for (const [x, z] of [
    [-4.2, -1.6],
    [4.2, -2.2],
  ] as const) {
    kit.box('#4A2E22', [0.12, 0.3, 0.2], [x, 2.1, z]);
    kit.add(kit.geo(new THREE.BoxGeometry(0.16, 0.2, 0.16)), kit.glow('#FBA526'), [
      x * 0.96,
      2.05,
      z,
    ]);
    kit.light({
      color: '#F59A62',
      intensity: 0.55,
      pos: [x * 0.92, 2.05, z],
      range: 3.4,
      decay: 2,
    });
  }
  // Barrel and a crate of bolts by the window.
  kit.cyl('#845437', 0.26, 0.26, 0.7, 8, [3.4, 0.35, -2.6]);
  kit.box('#6B4A30', [0.6, 0.4, 0.5], [-3.4, 0.2, -1.2], [0, 0.3, 0]);
  kit.box('#2C3E72', [0.5, 0.12, 0.3], [-3.4, 0.46, -1.2], [0, 0.5, 0]);

  // Floor dressing in two clusters (the shop's equivalent of grass tufts): leaning cloth
  // bolts by the left rack, and a sewing basket with spools by the platform step.
  for (const [x, z, color, lean] of [
    [-2.05, -1.95, '#8D2A24', 0.22],
    [-2.3, -1.9, '#3F6B3A', 0.12],
    [-2.5, -2.05, '#D6B48E', 0.3],
    [-1.85, -2.15, '#2C3E72', 0.05],
  ] as const) {
    kit.cyl(color, 0.09, 0.09, 1.1, 6, [x, 0.53, z], [0, 0, lean]);
  }
  kit.cyl('#845437', 0.22, 0.18, 0.2, 8, [1.05, 0.1, 0.95]);
  kit.cyl('#6B4A30', 0.23, 0.23, 0.03, 8, [1.05, 0.2, 0.95]);
  for (const [dx, dz, color] of [
    [-0.08, 0.02, '#8D2A24'],
    [0.07, -0.05, '#F1D7AE'],
    [0.02, 0.09, '#4A6E8C'],
  ] as const) {
    kit.cyl(color, 0.04, 0.04, 0.07, 6, [1.05 + dx, 0.25, 0.95 + dz]);
  }
  kit.cyl('#5E3A6E', 0.04, 0.04, 0.07, 6, [1.38, 0.035, 1.15], [Math.PI / 2, 0.6, 0]);
}

/* ---------- C: meadow waystone at golden hour ---------- */

/** Where the marker stone's top sits (the lean pose's hand target). */
export const MEADOW_MARKER = { x: -0.43, z: 0.04, top: PEDESTAL_TOP + 0.58 } as const;

function hill(
  kit: Kit,
  z: number,
  width: number,
  height: number,
  color: string,
  seed: number,
  y = 0,
): void {
  const segs = 24;
  const geometry = kit.geo(new THREE.PlaneGeometry(width, height * 2.2, segs, 2));
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const rnd = rand01(seed);
  const phase = rnd() * 6;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const yy = pos.getY(i);
    if (yy > 0) {
      const crest =
        height * (0.55 + 0.3 * Math.sin(x * 0.11 + phase) + 0.15 * Math.sin(x * 0.27 + phase * 2));
      pos.setY(i, crest);
    } else {
      pos.setY(i, yy < -height ? -height * 1.5 : 0);
    }
  }
  pos.needsUpdate = true;
  kit.add(geometry, kit.mat(color, THREE.DoubleSide), [0, y, z]);
}

function buildMeadow(kit: Kit): void {
  // Painted-flower grass near the plinth, plain grass beyond (fog hides the far repeat).
  ground(kit, '#A8B068', 40, 'meadow_grass');
  if (setTexture('meadow_grass_flowers')) {
    kit.add(
      kit.geo(new THREE.CircleGeometry(4.5, 20)),
      kit.tex('#A8B068', 'meadow_grass_flowers'),
      [0, 0.004, 0.6],
      [-Math.PI / 2, 0, 0],
    );
  }
  // Two-tier mossy waystone plinth.
  kit.cyl('#8C8478', 0.9, 0.98, 0.12, 8, [0, 0.06, 0], undefined, undefined, 'meadow_stone');
  kit.cyl(
    '#9A9282',
    0.78,
    0.84,
    PEDESTAL_TOP - 0.12,
    8,
    [0, 0.12 + (PEDESTAL_TOP - 0.12) / 2, 0],
    undefined,
    undefined,
    'meadow_stone',
  );
  // Moss in three low cushions on the plinth edge (not scattered squares).
  for (const [a, r] of [
    [2.3, 0.62],
    [3.9, 0.7],
    [5.6, 0.66],
  ] as const) {
    kit.blob(
      '#6B8A3E',
      0.13,
      [Math.cos(a) * r, PEDESTAL_TOP - 0.01, Math.sin(a) * r],
      [1.5, 0.35, 1.1],
      Math.round(a * 10),
      0,
    );
  }
  // Marker stone, screen left on the plinth (the lean pose's hand rest).
  const markerH = MEADOW_MARKER.top - PEDESTAL_TOP;
  const marker = kit.add(
    kit.geo(new THREE.BoxGeometry(0.3, markerH, 0.16, 1, 3, 1)),
    kit.tex('#8C8478', 'meadow_stone'),
    [MEADOW_MARKER.x, PEDESTAL_TOP + markerH / 2, MEADOW_MARKER.z],
    [0, 0.35, 0.03],
  );
  {
    const pos = marker.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      if (pos.getY(i) > markerH * 0.49) pos.setX(i, pos.getX(i) * 0.7);
    }
    pos.needsUpdate = true;
  }
  kit.marker = {
    mesh: marker,
    home: marker.position.clone(),
    base: PEDESTAL_TOP,
    height: markerH,
    palmGap: 0.005,
    palmInset: 0.01,
  };
  // Waymarker: the Artist's carved rune as an alpha decal on the marker's front face
  // (falls back to the placeholder chevron). The stone stays screen left and the lean pose
  // rests the RIGHT hand on it (the creator README's old left-hand note was wrong).
  const rune = kit.decal('meadow_waystone_rune', [0.3, markerH], [0, 0, 0.081], [0, 0, 0], marker);
  if (!rune) {
    const icon = new THREE.Group();
    icon.position.set(MEADOW_MARKER.x, PEDESTAL_TOP + markerH * 0.55, MEADOW_MARKER.z);
    icon.rotation.set(0, 0.35, 0.03);
    kit.group.add(icon);
    kit.box('#5E5A52', [0.035, 0.13, 0.02], [-0.035, 0.02, 0.085], [0, 0, -0.6], icon);
    kit.box('#5E5A52', [0.035, 0.13, 0.02], [0.035, 0.02, 0.085], [0, 0, 0.6], icon);
    kit.box('#5E5A52', [0.03, 0.12, 0.02], [0, -0.07, 0.085], undefined, icon);
  }
  // Small cairn, screen right.
  [0.16, 0.13, 0.1, 0.07].forEach((r, i) =>
    kit.rock(
      '#9A9282',
      r,
      [0.62, PEDESTAL_TOP + 0.05 + i * 0.11, 0.12],
      [1.2, 0.55, 1],
      i + 4,
      'meadow_stone',
    ),
  );

  // Depth: four rolling hill layers, near to far, lighter and warmer with distance
  // (the fog does the rest), with small trees on the middle ridges.
  hill(kit, -9, 70, 0.55, '#9AAA5E', 3);
  hill(kit, -17, 110, 1.6, '#A3AE66', 8);
  hill(kit, -30, 170, 3.4, '#B2B478', 13);
  ridge(kit, -58, 260, 7.5, '#C9BE92', 14);
  treeRow(kit, 19, 12, 1.6, '#6B8A3E', 15, true);
  treeRow(kit, 31, 16, 2.2, '#8C9A5A', 16, true);

  // Near round-canopy trees, kept to the sides so the sky and hills read behind him.
  const trees: Array<[number, number, number]> = [
    [-5.8, -8.5, 3.0],
    [-8.4, -11, 3.4],
    [6.4, -9.5, 3.2],
    [9.6, -13, 3.6],
  ];
  trees.forEach(([x, z, h], i) => kit.roundTree([x, 0, z], h, i, i % 2 ? '#6B8A3E' : '#5E8C3A'));

  // Winding dirt trail: one ribbon, not a row of tiles.
  {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i += 1) {
      const z = -1.4 - i * 0.9;
      pts.push(new THREE.Vector3(Math.sin(i * 0.45) * 1.3 + 1.4, 0.006, z));
    }
    const verts: number[] = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const w0 = 0.45 * (1 - i / pts.length) + 0.12;
      const w1 = 0.45 * (1 - (i + 1) / pts.length) + 0.12;
      const d = b.clone().sub(a).normalize();
      const n = new THREE.Vector3(-d.z, 0, d.x);
      const a0 = a.clone().addScaledVector(n, -w0);
      const a1 = a.clone().addScaledVector(n, w0);
      const b0 = b.clone().addScaledVector(n, -w1);
      const b1 = b.clone().addScaledVector(n, w1);
      verts.push(...a0.toArray(), ...b0.toArray(), ...a1.toArray());
      verts.push(...a1.toArray(), ...b0.toArray(), ...b1.toArray());
    }
    const geometry = kit.geo(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    kit.add(geometry, kit.mat('#C4A574', THREE.DoubleSide), [0, 0, 0]);
  }

  // Grass and flowers in a few clumps (white, yellow, lilac), framing the plinth.
  clumps(
    kit,
    [
      [-1.05, 0.55, 1.3],
      [-1.2, -0.3, 1],
      [1.0, 0.7, 1.2],
      [1.2, -0.25, 0.9],
      [-2.2, 1.3, 1.1],
      [2.3, 1.2, 1.2],
      [-2.9, -1.6, 1],
      [3.2, -2.2, 1],
      [0.3, -2.1, 0.8],
    ],
    {
      grass: ['#6B8A3E', '#5E8C3A', '#7E9A4E'],
      flowers: ['#F2E6C8', '#F5DE8A', '#B48ED8'],
      blades: 8,
    },
    19,
  );

  // Blocky clouds drifting about 0.2 m/s, two billboard birds.
  const cloudTop = kit.glow('#F2E6C8', { fog: false });
  const cloudUnder = kit.glow('#E6C89C', { fog: false });
  const clouds = [
    cloud(kit, cloudTop, cloudUnder, [-15, 6.5, -46], 1.6, 81),
    cloud(kit, cloudTop, cloudUnder, [3, 9, -52], 2.0, 82),
    cloud(kit, cloudTop, cloudUnder, [18, 7, -48], 1.3, 83),
    cloud(kit, cloudTop, cloudUnder, [-4, 5.5, -40], 1.0, 84),
    cloud(kit, cloudTop, cloudUnder, [26, 10.5, -56], 1.5, 85),
  ];
  const birdMat = kit.glow('#6B4A30');
  const wing = kit.geo(new THREE.BoxGeometry(0.35, 0.04, 0.04));
  const birds = [0, 1].map((i) => {
    const bird = new THREE.Group();
    bird.position.set(2.8 + i * 1.3, 3.6 + i * 0.5, -6 - i * 2);
    const l = kit.add(wing, birdMat, [-0.15, 0, 0], [0, 0, 0.4], 1, bird);
    const r = kit.add(wing, birdMat, [0.15, 0, 0], [0, 0, -0.4], 1, bird);
    kit.group.add(bird);
    return { bird, l, r, i };
  });
  kit.tick((time, dt) => {
    clouds.forEach((c, i) => {
      c.position.x = ((c.position.x + 40 + dt * 0.2 * (1 + i * 0.3)) % 80) - 40;
    });
    for (const b of birds) {
      const flap = Math.sin(time * 6 + b.i) * 0.5;
      b.l.rotation.z = 0.2 + flap;
      b.r.rotation.z = -0.2 - flap;
      b.bird.position.x = 2.8 + b.i * 1.3 + Math.sin(time * 0.15 + b.i) * 1.5;
    }
  });
}

/* ---------- D: moonlit grove ---------- */

function buildGrove(kit: Kit): void {
  ground(kit, '#22383A');
  // Three-step stone dais: the Artist's slate on the sides, the plan map on the tier caps
  // (texel = world xz * 32 + 64, so the 128 px plan is centred on the dais).
  const plan = setTexture('grove_dais_plan');
  const stone = setTexture('grove_dais_stone');
  const dais =
    stone || plan
      ? stageMaterial(kit.u, stone ? '#FFFFFF' : '#4A566A', {
          map: stone,
          top: plan ? { map: plan, offset: [64, 64] } : null,
        })
      : null;
  const tier = (color: string, rt: number, rb: number, h: number, y: number): void => {
    const geometry = kit.geo(new THREE.CylinderGeometry(rt, rb, h, 16));
    kit.add(geometry, dais ?? kit.mat(color), [0, y, 0]);
  };
  tier('#3E4A5E', 1.55, 1.6, 0.08, 0.04);
  tier('#4A566A', 1.2, 1.25, 0.07, 0.115);
  tier('#566276', 0.88, 0.92, PEDESTAL_TOP - 0.15, 0.15 + (PEDESTAL_TOP - 0.15) / 2);
  // Teal rune rings: the Artist's stepped-alpha glow decals, 0.19 m bands that carry glyphs
  // (fall back to the old thin rings).
  const ringOuter = setTexture('grove_ring_outer');
  const ringInner = setTexture('grove_ring_inner');
  if (ringOuter && ringInner) {
    for (const [map, size, y] of [
      [ringOuter, 4, 0.081],
      [ringInner, 2, PEDESTAL_TOP + 0.003],
    ] as const) {
      const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
      kit.onDispose(() => material.dispose());
      kit.add(
        kit.geo(new THREE.PlaneGeometry(size, size)),
        material,
        [0, y, 0],
        [-Math.PI / 2, 0, 0],
      );
    }
  } else {
    const inlay = kit.glow('#52B4A0');
    kit.add(
      kit.geo(new THREE.RingGeometry(0.66, 0.72, 24)),
      inlay,
      [0, PEDESTAL_TOP + 0.003, 0],
      [-Math.PI / 2, 0, 0],
    );
    kit.add(
      kit.geo(new THREE.RingGeometry(1.32, 1.38, 28)),
      inlay,
      [0, 0.081, 0],
      [-Math.PI / 2, 0, 0],
    );
  }

  // Three huge twisted trees.
  const trunk = '#3E3A4A';
  for (const [x, z, s] of [
    [-3.4, -3.2, 1.2],
    [3.8, -4.4, 1.35],
    [-4.8, -9.5, 1.6],
  ] as const) {
    for (let i = 0; i < 5; i += 1) {
      const t = i / 5;
      kit.cyl(
        trunk,
        0.32 * s * (1 - t * 0.5),
        0.42 * s * (1 - t * 0.4),
        1.2 * s,
        6,
        [x + Math.sin(i * 1.3) * 0.25 * s, 0.6 * s + i * 1.05 * s, z + Math.cos(i * 1.1) * 0.2 * s],
        [Math.sin(i) * 0.15, i * 0.6, Math.cos(i * 1.4) * 0.15],
      );
    }
    kit.blob('#1F4A3E', 2.2 * s, [x, 4.8 * s, z], [1.3, 0.8, 1.1], Math.round(x * 3), 0);
    kit.blob(
      '#22604A',
      1.6 * s,
      [x + 1.2 * s, 4.2 * s, z + 0.5],
      [1.2, 0.8, 1],
      Math.round(z * 5),
      0,
    );
    // Moss cards on the roots.
    kit.box('#3F7A4A', [0.9 * s, 0.05, 0.6 * s], [x, 0.03, z + 0.4], [0, x, 0]);
  }
  // A dark ring of foliage behind the set keeps the bright horizon to gaps.
  const rnd = rand01(5);
  for (let i = 0; i < 16; i += 1) {
    const a = Math.PI * (0.05 + (i / 15) * 0.9);
    // Leave a gap behind him: the teal horizon, the moon and the silhouette rows show there.
    if (Math.abs(a - Math.PI / 2) < Math.PI * 0.16) continue;
    const r = 11 + rnd() * 5;
    const x = -Math.cos(a) * r * 1.4;
    const z = -Math.sin(a) * r;
    kit.cyl(trunk, 0.3, 0.45, 3.6, 5, [x, 1.8, z]);
    kit.blob(
      i % 2 ? '#1F4A3E' : '#22383A',
      2.2 + rnd() * 1.0,
      [x, 3.0 + rnd() * 1.6, z],
      [1.3, 1, 1.1],
      i + 30,
      0,
    );
  }
  // Broken arch and three pillar stumps.
  kit.box('#4A566A', [0.5, 3.2, 0.5], [-2.2, 1.6, -5.5]);
  kit.box('#4A566A', [0.5, 2.0, 0.5], [0.2, 1.0, -5.8]);
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI - (i / 6) * Math.PI;
    kit.box(
      '#566276',
      [0.5, 0.42, 0.5],
      [-1.0 + Math.cos(a) * 1.25, 3.2 + Math.sin(a) * 0.9, -5.6],
      [0, 0, a - Math.PI / 2],
    );
  }
  for (const [x, z, h] of [
    [2.2, -2.4, 0.7],
    [-2.4, -1.4, 0.45],
    [3.0, -0.8, 0.35],
  ] as const) {
    kit.cyl('#4A566A', 0.24, 0.27, h, 7, [x, h / 2, z]);
  }
  // Blue glow mushrooms, front right and left.
  const cap = kit.glow('#6A9AE0');
  const capGeo = kit.geo(new THREE.SphereGeometry(0.22, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2));
  for (const [x, z, s] of [
    [2.3, 0.9, 1.3],
    [2.8, 0.4, 0.8],
    [1.9, 1.5, 0.6],
    [-2.4, 0.6, 0.9],
    [-2.0, 1.2, 0.55],
  ] as const) {
    kit.cyl('#B4BCD0', 0.04 * s, 0.06 * s, 0.35 * s, 5, [x, 0.17 * s, z]);
    kit.add(capGeo, cap, [x, 0.33 * s, z], [0, 0, 0], s);
  }
  kit.light({ color: '#6A9AE0', intensity: 0.35, pos: [2.3, 0.6, 0.9], range: 2.4, decay: 2 });
  // Ferns in clumps at the dais foot and the tree roots, with the glow mushrooms.
  clumps(
    kit,
    [
      [-1.75, 0.55, 1.3],
      [1.85, 0.3, 1.1],
      [-1.5, -1.0, 1],
      [1.4, -1.2, 1.1],
      [-3.0, -2.4, 1.4],
      [3.3, -3.4, 1.4],
      [2.5, 1.5, 0.9],
      [-2.6, 1.6, 0.9],
    ],
    { grass: ['#22604A', '#2B6B54', '#1F4A3E'], blades: 9, height: 0.34 },
    23,
  );

  // Depth: silhouette tree rows and a far ridge in the teal fog.
  treeRow(kit, 20, 18, 7, '#1E3A48', 24);
  treeRow(kit, 30, 22, 9, '#21506A', 25);
  ridge(kit, -46, 170, 6, '#285E80', 26, 0.3);
  // Thin moonlit cloud banks near the moon.
  const cloudTop = kit.glow('#4A6ED0', { fog: false, opacity: 0.85 });
  const cloudUnder = kit.glow('#293F88', { fog: false, opacity: 0.85 });
  cloud(kit, cloudTop, cloudUnder, [-2, 8.5, -40], 1.3, 91);
  cloud(kit, cloudTop, cloudUnder, [12, 11.5, -42], 1.1, 92);
  cloud(kit, cloudTop, cloudUnder, [-14, 10, -44], 1.5, 93);
  // Two low mist cards.
  const mist = kit.glow('#9AB8CC', { opacity: 0.16 });
  kit.add(kit.geo(new THREE.PlaneGeometry(10, 0.7)), mist, [0, 0.35, -2.6]);
  kit.add(kit.geo(new THREE.PlaneGeometry(14, 1.0)), mist, [1, 0.5, -6.5]);
  // Moon disc and glow, up right.
  kit.add(
    kit.geo(new THREE.CircleGeometry(1.7, 16)),
    kit.glow('#F2F0F6', { fog: false }),
    [2.4, 5.8, -38],
  );
  kit.add(
    kit.geo(new THREE.CircleGeometry(3.4, 16)),
    kit.glow('#A8D0F2', { fog: false, additive: true, opacity: 0.25 }),
    [2.4, 5.8, -38.2],
  );
  // Fireflies: sprites plus 4 drifting point lights.
  const flyGeo = kit.geo(new THREE.BoxGeometry(0.035, 0.035, 0.035));
  const flyMat = kit.glow('#F5DE8A', { additive: true });
  const flies = Array.from({ length: 14 }, (_, i) => {
    const rnd = rand01(100 + i);
    return {
      mesh: kit.add(flyGeo, flyMat, [0, 0, 0]),
      cx: (rnd() - 0.5) * 5,
      cy: 0.5 + rnd() * 1.8,
      cz: -0.8 - rnd() * 3,
      r: 0.3 + rnd() * 0.5,
      w: 0.3 + rnd() * 0.5,
      p: rnd() * 6,
      light:
        i < 4
          ? kit.light({ color: '#F5DE8A', intensity: 0.25, pos: [0, 0, 0], range: 1.5, decay: 2 })
          : null,
    };
  });
  kit.tick((time) => {
    for (const fly of flies) {
      const x = fly.cx + Math.sin(time * fly.w + fly.p) * fly.r;
      const y = fly.cy + Math.sin(time * fly.w * 1.7 + fly.p) * 0.2;
      const z = fly.cz + Math.cos(time * fly.w * 0.8 + fly.p) * fly.r;
      fly.mesh.position.set(x, y, z);
      fly.mesh.visible = Math.sin(time * 2.1 + fly.p * 3) > -0.6;
      if (fly.light) fly.light.pos = [x, y, z];
    }
  });
}

/* ---------- Studio ---------- */

function buildStudio(kit: Kit): void {
  kit.cyl('#9A9894', 3.2, 3.2, 0.02, 32, [0, 0.01, 0]);
  kit.cyl('#A8A6A2', 0.62, 0.66, PEDESTAL_TOP - 0.02, 20, [0, (PEDESTAL_TOP - 0.02) / 2 + 0.02, 0]);
}

export function buildSet(id: BackdropId | 'studio', uniforms: StageUniforms): BuiltSet {
  const kit = new Kit(uniforms);
  if (id === 'camp') buildCamp(kit);
  else if (id === 'shop') buildShop(kit);
  else if (id === 'meadow') buildMeadow(kit);
  else if (id === 'grove') buildGrove(kit);
  else buildStudio(kit);
  return kit.done(id);
}
