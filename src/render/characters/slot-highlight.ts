import * as THREE from 'three';

/**
 * Placeholder for Character Forge 2.7.1 `body.highlightSlot` /
 * `body.clearHighlight` / `CF.setHighlightStyle`. The runtime will own the
 * real helper. Until then this draws a warm fresnel rim on the worn piece
 * without touching its dye material.
 *
 * Swapping to 2.7.1 is the `nativeHighlight` branch in `backends/v2.ts`.
 */

export interface HighlightStyle {
  /** CSS hex, warm accent. */
  color?: string;
  /** 0–1, how strong the rim is. */
  intensity?: number;
  /** Pulse speed. 0 holds still. */
  speed?: number;
}

export interface HighlightQuery {
  /** A slot id, a region group id, or several of either. */
  target: string | readonly string[];
  /** Slot id → garment id. Missing or empty means the slot is bare. */
  worn: Readonly<Record<string, string | null | undefined>>;
  /** Region group id → its slot ids. */
  groups: Readonly<Record<string, readonly string[]>>;
  /** Slot id → the other side, when the slot is a pair. */
  pairs: Readonly<Record<string, string | null>>;
  /** When true, a hovered side does not pull its partner in. */
  split: boolean;
}

export interface HighlightPiece {
  slot: string;
  garmentId: string;
  bones: readonly string[];
}

const BONE_SLOTS = 12;

const DEFAULT_STYLE: Required<HighlightStyle> = {
  color: '#e85d04',
  intensity: 1.45,
  speed: 2.6,
};

let style: Required<HighlightStyle> = { ...DEFAULT_STYLE };

/** Same shape `CF.setHighlightStyle` will take in 2.7.1. */
export function setHighlightStyle(next: HighlightStyle): void {
  style = {
    color: next.color ?? style.color,
    intensity: clamp(next.intensity ?? style.intensity, 0, 1.5),
    speed: next.speed ?? style.speed,
  };
}

export function highlightStyle(): Required<HighlightStyle> {
  return style;
}

/**
 * Which worn slots should glow. An empty hover is an empty list.
 * A paired side is included with its partner unless `split` is set.
 */
export function highlightTargets(query: HighlightQuery): string[] {
  const targets = typeof query.target === 'string' ? [query.target] : query.target;
  const out: string[] = [];
  const push = (slot: string) => {
    if (!query.worn[slot]) return;
    if (!out.includes(slot)) out.push(slot);
  };
  for (const id of targets) {
    const group = query.groups[id];
    if (group) {
      for (const slot of group) push(slot);
      continue;
    }
    if (!query.worn[id]) continue;
    push(id);
    const pair = query.pairs[id];
    if (pair && !query.split) push(pair);
  }
  return out;
}

export interface SlotHighlight {
  show(pieces: readonly HighlightPiece[]): boolean;
  clear(): void;
  tick(dt: number): void;
}

const GLOW_NAME = 'tb-slot-glow';

/** Local rim glow for one body. Does not recolor the garment's own material. */
export function createSlotHighlight(root: THREE.Object3D): SlotHighlight {
  const time = { value: 0 };
  let overlays: THREE.Mesh[] = [];

  function clear(): void {
    for (const overlay of overlays) {
      overlay.removeFromParent();
      const material = overlay.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
    }
    overlays = [];
  }

  return {
    clear,
    tick(dt: number) {
      time.value += dt;
    },
    show(pieces: readonly HighlightPiece[]) {
      clear();
      if (pieces.length === 0) return false;
      const matched = new Set<string>();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || object.name === GLOW_NAME) return;
        if (object.userData.wireOf) return;
        const hit = pieces.filter((piece) => meshOwns(object.name, piece));
        if (hit.length === 0) return;
        addGlow(object, overlays, time, { all: true, bones: [] });
        for (const piece of hit) matched.add(piece.slot);
      });
      const bones = unique(
        pieces.filter((piece) => !matched.has(piece.slot)).flatMap((piece) => [...piece.bones]),
      );
      const body = bodyMesh(root);
      if (body && bones.length > 0) {
        addGlow(body, overlays, time, { all: false, bones: boneIndices(body, bones) });
      }
      return overlays.length > 0;
    },
  };
}

function addGlow(
  source: THREE.Mesh,
  overlays: THREE.Mesh[],
  time: { value: number },
  mask: { all: boolean; bones: number[] },
): void {
  const material = fresnelMaterial(time, mask);
  const glow =
    source instanceof THREE.SkinnedMesh
      ? new THREE.SkinnedMesh(source.geometry, material)
      : new THREE.Mesh(source.geometry, material);
  glow.name = GLOW_NAME;
  glow.frustumCulled = false;
  glow.renderOrder = 3;
  glow.userData.tbKeep = 1;
  if (source instanceof THREE.SkinnedMesh && glow instanceof THREE.SkinnedMesh) {
    glow.bind(source.skeleton, source.bindMatrix);
  }
  source.parent?.add(glow);
  overlays.push(glow);
}

function fresnelMaterial(
  time: { value: number },
  mask: { all: boolean; bones: number[] },
): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    color: style.color,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const bones = new Float32Array(BONE_SLOTS).fill(-1);
  mask.bones.slice(0, BONE_SLOTS).forEach((bone, index) => {
    bones[index] = bone;
  });
  const intensity = style.intensity;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uIntensity = { value: intensity };
    shader.uniforms.uAll = { value: mask.all ? 1 : 0 };
    shader.uniforms.uSpeed = { value: style.speed };
    shader.uniforms.uBones = { value: bones };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uBones[${BONE_SLOTS}];
uniform float uAll;
varying float vKeep;
varying vec3 vGlowWorld;
varying vec3 vGlowNormal;
float tbBoneKeep(float index) {
  float keep = 0.0;
  for (int i = 0; i < ${BONE_SLOTS}; i++) {
    keep = max(keep, step(abs(index - uBones[i]), 0.45));
  }
  return keep;
}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vKeep = uAll;
#ifdef USE_SKINNING
  if (uAll < 0.5) {
    vKeep = tbBoneKeep(skinIndex.x) * skinWeight.x;
    vKeep += tbBoneKeep(skinIndex.y) * skinWeight.y;
    vKeep += tbBoneKeep(skinIndex.z) * skinWeight.z;
    vKeep += tbBoneKeep(skinIndex.w) * skinWeight.w;
  }
#endif
vec4 tbWorld = modelMatrix * vec4(transformed, 1.0);
vGlowWorld = tbWorld.xyz;
#ifdef USE_SKINNING
  vGlowNormal = normalize(mat3(modelMatrix) * objectNormal);
#else
  vGlowNormal = normalize(mat3(modelMatrix) * normal);
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uIntensity;
uniform float uSpeed;
varying float vKeep;
varying vec3 vGlowWorld;
varying vec3 vGlowNormal;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 tbN = normalize(vGlowNormal);
vec3 tbV = normalize(cameraPosition - vGlowWorld);
float tbFacing = clamp(dot(tbN, tbV), 0.0, 1.0);
float tbRim = pow(1.0 - tbFacing, 1.15);
float tbPulse = 0.82 + 0.18 * sin(uTime * uSpeed);
float tbMask = smoothstep(0.18, 0.5, vKeep);
float tbGlow = tbRim * tbPulse * uIntensity * tbMask;
gl_FragColor = vec4(diffuseColor.rgb * tbGlow, tbGlow);`,
      );
  };
  material.customProgramCacheKey = () => 'tb-slot-glow-v1';
  return material;
}

function meshOwns(meshName: string, piece: HighlightPiece): boolean {
  const name = meshName.toLowerCase();
  if (!name || name === GLOW_NAME) return false;
  const garment = piece.garmentId.split('/').pop()?.toLowerCase() ?? '';
  if (garment.length > 2 && name.includes(garment)) return true;
  return piece.slot.length > 2 && name.includes(piece.slot.toLowerCase());
}

function bodyMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let best: THREE.SkinnedMesh | null = null;
  let verts = 0;
  root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    if (object.userData.shell || object.userData.wireOf || object.name === GLOW_NAME) return;
    if (object.name.startsWith('CF_kit')) return;
    const count = object.geometry.attributes.position?.count ?? 0;
    if (count > verts) {
      verts = count;
      best = object;
    }
  });
  return best;
}

function boneIndices(mesh: THREE.SkinnedMesh, names: readonly string[]): number[] {
  const wanted = new Set(names);
  const indices: number[] = [];
  mesh.skeleton.bones.forEach((bone, index) => {
    if (wanted.has(bone.name)) indices.push(index);
  });
  return indices;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
