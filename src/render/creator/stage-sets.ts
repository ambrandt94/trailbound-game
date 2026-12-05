import * as THREE from 'three';
import type { BackdropId, PointRig } from './backdrops';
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
  dispose(): void;
}

/* ---------- prop kit ---------- */

type V3 = readonly [number, number, number];

class Kit {
  readonly group = new THREE.Group();
  readonly animated: Animated[] = [];
  readonly points: PointRig[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  constructor(private readonly u: StageUniforms) {}

  mat(color: string, side?: THREE.Side): THREE.Material {
    return stageMaterial(this.u, color, side === undefined ? {} : { side });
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
    material: THREE.Material,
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

  box(color: string, size: V3, pos: V3, rot?: V3, parent?: THREE.Object3D): THREE.Mesh {
    return this.add(this.geo(new THREE.BoxGeometry(...size)), this.mat(color), pos, rot, 1, parent);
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
  ): THREE.Mesh {
    return this.add(
      this.geo(new THREE.CylinderGeometry(rTop, rBottom, h, seg)),
      this.mat(color),
      pos,
      rot,
      1,
      parent,
    );
  }

  cone(color: string, r: number, h: number, seg: number, pos: V3, rot?: V3): THREE.Mesh {
    return this.add(this.geo(new THREE.ConeGeometry(r, h, seg)), this.mat(color), pos, rot);
  }

  rock(color: string, r: number, pos: V3, scale: V3 = [1, 0.7, 1], seed = 1): THREE.Mesh {
    const geometry = this.geo(new THREE.IcosahedronGeometry(r, 0));
    jitter(geometry, r * 0.18, seed);
    return this.add(geometry, this.mat(color), pos, [0, seed * 1.7, 0], scale);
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
    const { group, geos, mats } = this;
    group.name = `creator-set-${id}`;
    return {
      id,
      group,
      points: this.points,
      animated: this.animated,
      dispose() {
        group.removeFromParent();
        for (const geometry of geos) geometry.dispose();
        for (const material of mats) material.dispose();
      },
    };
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

function ground(kit: Kit, color: string, radius = 40): void {
  const geometry = kit.geo(new THREE.CircleGeometry(radius, 28));
  kit.add(geometry, kit.mat(color), [0, 0, 0], [-Math.PI / 2, 0, 0]);
}

function tufts(
  kit: Kit,
  colors: string[],
  count: number,
  seed: number,
  inner = 1.1,
  outer = 7,
): void {
  const rnd = rand01(seed);
  const geometry = kit.geo(new THREE.ConeGeometry(0.06, 0.18, 4));
  for (let i = 0; i < count; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = inner + rnd() * (outer - inner);
    const color = colors[i % colors.length]!;
    kit.add(
      geometry,
      kit.mat(color),
      [Math.cos(a) * r, 0.08, Math.sin(a) * r],
      [0, a, (rnd() - 0.5) * 0.4],
      0.7 + rnd() * 0.8,
    );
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
  kit.box('#845437', [2.2, 0.5, 1.1], [0, 0.75, 0], undefined, wagon);
  kit.add(
    kit.geo(new THREE.CylinderGeometry(0.62, 0.62, 2.1, 7, 1, false, 0, Math.PI)),
    kit.mat('#F1D7AE', THREE.DoubleSide),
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
    kit.cyl('#5E3322', 0.36, 0.36, 0.08, 8, [x, 0.36, z], [Math.PI / 2, 0, 0], wagon);
  }
  kit.box('#5E3322', [0.9, 0.06, 0.08], [1.5, 0.55, 0], [0, 0, -0.2], wagon);

  // Canvas A-frame tent, back centre left.
  const tentYaw = new THREE.Group();
  tentYaw.position.set(-1.2, 0.475, -5.2);
  tentYaw.rotation.y = 0.35;
  kit.group.add(tentYaw);
  kit.add(
    kit.geo(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 3)),
    kit.mat('#D6CEC2'),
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
  const pines: Array<[number, number, number]> = [
    [-4.6, -6.5, 4.2],
    [-2.6, -8.5, 5.0],
    [-0.2, -10, 5.6],
    [2.2, -9, 4.8],
    [4.8, -7.2, 4.6],
    [-6.8, -3.5, 4.4],
    [6.6, -4.2, 4.0],
    [-5.6, -11, 6],
    [5.4, -12, 6.2],
    [0.9, -14, 6.8],
  ];
  pines.forEach(([x, z, h], i) => kit.pine([x, 0, z], h, i));
  kit.rock('#62567E', 0.45, [-2.6, 0.2, -1.6], [1.2, 0.7, 1], 3);
  kit.rock('#4E4A52', 0.6, [3.6, 0.25, -1.4], [1.3, 0.6, 1.1], 7);
  kit.cyl('#845437', 0.24, 0.24, 0.6, 8, [1.4, 0.3, -2.9]);
  kit.box('#6B4A30', [0.5, 0.45, 0.5], [1.95, 0.23, -2.7], [0, 0.4, 0]);
  tufts(kit, ['#22604A', '#3F6B3A', '#2B4F3C'], 46, 11);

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
  const cloudMat = kit.glow('#62567E', { fog: false, opacity: 0.9 });
  const cloudGeo = kit.geo(new THREE.BoxGeometry(6, 0.8, 0.5));
  kit.add(cloudGeo, cloudMat, [-12, 11, -38]);
  kit.add(cloudGeo, cloudMat, [10, 14, -40], [0, 0, 0], [1.4, 1, 1]);
}

/* ---------- B: Gate City outfitter's shop ---------- */

function buildShop(kit: Kit): void {
  // Plank floor, rug.
  for (let i = -8; i <= 8; i += 1) {
    kit.box(i % 2 === 0 ? '#6B4A30' : '#5E3A31', [0.42, 0.04, 9], [i * 0.42, -0.02, -0.5]);
  }
  kit.cyl('#6B321F', 1.5, 1.5, 0.012, 16, [0, 0.006, 0.1]);
  kit.cyl('#A87545', 1.3, 1.3, 0.014, 16, [0, 0.008, 0.1]);
  kit.cyl('#4E2E34', 1.15, 1.15, 0.016, 16, [0, 0.01, 0.1]);
  // Fitting platform plus one step.
  kit.cyl('#6B4A30', 0.95, 0.98, 0.1, 16, [0, 0.05, 0]);
  kit.cyl('#6B4A30', 0.72, 0.75, PEDESTAL_TOP - 0.1, 16, [0, 0.1 + (PEDESTAL_TOP - 0.1) / 2, 0]);

  // Stone-and-timber walls: back, left, right.
  kit.box('#5E4A4E', [9, 1.2, 0.3], [0, 0.6, -3.6]);
  kit.box('#8C6A52', [9, 2.4, 0.25], [0, 2.4, -3.62]);
  for (const x of [-3.8, -1.4, 1.4, 3.8]) kit.box('#4A2E22', [0.2, 3.6, 0.32], [x, 1.8, -3.5]);
  kit.box('#4A2E22', [9, 0.2, 0.34], [0, 1.25, -3.48]);
  kit.box('#4A2E22', [9, 0.24, 0.34], [0, 3.55, -3.48]);
  kit.box('#5E4A4E', [0.3, 3.6, 8], [-4.4, 1.8, 0.2]);
  kit.box('#5E4A4E', [0.3, 3.6, 8], [4.4, 1.8, 0.2]);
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
  const mirror = new THREE.Group();
  mirror.position.set(1.35, 0, -0.75);
  mirror.rotation.y = -0.9;
  kit.group.add(mirror);
  kit.box('#6B4A30', [0.85, 1.9, 0.08], [0, 1.05, 0], undefined, mirror);
  kit.add(
    kit.geo(new THREE.PlaneGeometry(0.68, 1.7)),
    kit.glow('#9AB8CC', { opacity: 0.92 }),
    [0, 1.05, 0.045],
    [0, 0, 0],
    1,
    mirror,
  );
  kit.add(
    kit.geo(new THREE.PlaneGeometry(0.2, 1.5)),
    kit.glow('#DCE8EE', { opacity: 0.5 }),
    [-0.15, 1.1, 0.05],
    [0, 0, 0.12],
    1,
    mirror,
  );
  kit.box('#4A2E22', [0.08, 0.3, 0.4], [-0.35, 0.15, -0.1], undefined, mirror);
  kit.box('#4A2E22', [0.08, 0.3, 0.4], [0.35, 0.15, -0.1], undefined, mirror);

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
  ground(kit, '#A8B068');
  // Two-tier mossy waystone plinth.
  kit.cyl('#8C8478', 0.9, 0.98, 0.12, 8, [0, 0.06, 0]);
  kit.cyl('#9A9282', 0.78, 0.84, PEDESTAL_TOP - 0.12, 8, [0, 0.12 + (PEDESTAL_TOP - 0.12) / 2, 0]);
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.3 + 0.4;
    kit.box(
      '#6B8A3E',
      [0.22, 0.03, 0.14],
      [Math.cos(a) * 0.72, PEDESTAL_TOP + 0.005, Math.sin(a) * 0.72],
      [0, a, 0],
    );
  }
  // Marker stone, screen left on the plinth (the lean pose's hand rest).
  const markerH = MEADOW_MARKER.top - PEDESTAL_TOP;
  const marker = kit.add(
    kit.geo(new THREE.BoxGeometry(0.3, markerH, 0.16, 1, 3, 1)),
    kit.mat('#8C8478'),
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
  // Placeholder waymarker: an up chevron (replace with the Trailbound waymarker icon).
  const icon = new THREE.Group();
  icon.position.set(MEADOW_MARKER.x, PEDESTAL_TOP + markerH * 0.55, MEADOW_MARKER.z);
  icon.rotation.set(0, 0.35, 0.03);
  kit.group.add(icon);
  kit.box('#5E5A52', [0.035, 0.13, 0.02], [-0.035, 0.02, 0.085], [0, 0, -0.6], icon);
  kit.box('#5E5A52', [0.035, 0.13, 0.02], [0.035, 0.02, 0.085], [0, 0, 0.6], icon);
  kit.box('#5E5A52', [0.03, 0.12, 0.02], [0, -0.07, 0.085], undefined, icon);
  // Small cairn, screen right.
  [0.16, 0.13, 0.1, 0.07].forEach((r, i) =>
    kit.rock('#9A9282', r, [0.62, PEDESTAL_TOP + 0.05 + i * 0.11, 0.12], [1.2, 0.55, 1], i + 4),
  );

  // Three hill layers, near to far, fog does the atmospheric fade.
  hill(kit, -13, 80, 0.9, '#9AAA5E', 3);
  hill(kit, -30, 140, 2.6, '#A8AE6E', 8);
  hill(kit, -62, 240, 6, '#BDB688', 13);

  // Round-canopy trees.
  const trees: Array<[number, number, number]> = [
    [-4.6, -6.5, 2.6],
    [-7.2, -9, 3.2],
    [5.4, -7.2, 2.8],
    [8.2, -11, 3.4],
    [-2.6, -16, 3.0],
    [3.4, -19, 3.2],
    [-10, -18, 3.6],
    [12, -17, 3.8],
  ];
  trees.forEach(([x, z, h], i) => kit.roundTree([x, 0, z], h, i, i % 2 ? '#6B8A3E' : '#5E8C3A'));

  // Winding dirt trail.
  for (let i = 0; i < 14; i += 1) {
    const z = -1.6 - i * 1.1;
    const x = Math.sin(i * 0.6) * 1.4 + 1.2;
    kit.box('#C4A574', [0.9 - i * 0.03, 0.01, 1.2], [x, 0.005, z], [0, Math.cos(i * 0.6) * 0.5, 0]);
  }
  // Flower tufts: white, yellow, lilac pixel dots, plus grass.
  const rnd = rand01(7);
  const dot = kit.geo(new THREE.BoxGeometry(0.06, 0.06, 0.06));
  const colors = ['#F2E6C8', '#F5DE8A', '#B48ED8'];
  const glowCache = colors.map((c) => kit.mat(c));
  for (let i = 0; i < 60; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = 1.2 + rnd() * 5;
    kit.add(dot, glowCache[i % 3]!, [Math.cos(a) * r, 0.12 + rnd() * 0.08, Math.sin(a) * r]);
  }
  tufts(kit, ['#6B8A3E', '#5E8C3A', '#7E9A4E'], 50, 19);

  // Blocky clouds drifting about 0.2 m/s, two billboard birds.
  const cloudMat = kit.glow('#F2E6C8', { fog: false });
  const cloudGeo = kit.geo(new THREE.BoxGeometry(5, 1.2, 1));
  const clouds = [
    kit.add(cloudGeo, cloudMat, [-14, 13, -50]),
    kit.add(cloudGeo, cloudMat, [8, 16, -55], [0, 0, 0], [1.5, 1, 1]),
    kit.add(cloudGeo, cloudMat, [20, 11, -48], [0, 0, 0], [0.8, 0.8, 1]),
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
  kit.tick((time) => {
    clouds.forEach((cloud, i) => {
      cloud.position.x = ((cloud.position.x + 40 + 0.0033 * (1 + i * 0.3)) % 80) - 40;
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
  // Three-step stone dais with teal inlay rings.
  kit.cyl('#3E4A5E', 1.55, 1.6, 0.08, 16, [0, 0.04, 0]);
  kit.cyl('#4A566A', 1.2, 1.25, 0.07, 16, [0, 0.115, 0]);
  kit.cyl('#566276', 0.88, 0.92, PEDESTAL_TOP - 0.15, 16, [0, 0.15 + (PEDESTAL_TOP - 0.15) / 2, 0]);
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

  // Three huge twisted trees.
  const trunk = '#3E3A4A';
  for (const [x, z, s] of [
    [-3.4, -3.2, 1.2],
    [3.8, -4.4, 1.35],
    [-0.6, -8.5, 1.6],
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
  // Ferns.
  tufts(kit, ['#22604A', '#2B6B54', '#1F4A3E'], 40, 23, 1.7, 7);
  // Two low mist cards.
  const mist = kit.glow('#9AB8CC', { opacity: 0.16 });
  kit.add(kit.geo(new THREE.PlaneGeometry(10, 0.7)), mist, [0, 0.35, -2.6]);
  kit.add(kit.geo(new THREE.PlaneGeometry(14, 1.0)), mist, [1, 0.5, -6.5]);
  // Moon disc and glow, up right.
  kit.add(
    kit.geo(new THREE.CircleGeometry(2.4, 16)),
    kit.glow('#F2F0F6', { fog: false }),
    [5.5, 10.5, -38],
  );
  kit.add(
    kit.geo(new THREE.CircleGeometry(4.6, 16)),
    kit.glow('#A8D0F2', { fog: false, additive: true, opacity: 0.25 }),
    [5.5, 10.5, -38.2],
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
