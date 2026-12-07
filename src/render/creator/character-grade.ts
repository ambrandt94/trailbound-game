import * as THREE from 'three';

/**
 * Scene light on a Character Forge body without touching the runtime.
 *
 * Character Forge's `tb` shader already gives 4 stepped bands, a texel-pinned
 * dither and hue-shifted shadows, but it has no light colour. The creator adds
 * two cheap passes over the body only (render layer `GRADE_LAYER`):
 *
 * 1. Grade: multiply by the key tint on the lit side and the fill tint on the
 *    shadow side (near white, so skin and dye stay fair, README +/-12%).
 * 2. Rim: a thin additive edge on the back-right silhouette in the rim colour.
 *
 * Materials are swapped for the two passes and put back before returning, so
 * the shared body is never left changed.
 */

export const GRADE_LAYER = 7;

export interface GradeSettings {
  keyTint: THREE.Color;
  shadowTint: THREE.Color;
  /** Key direction, world space. */
  keyDir: THREE.Vector3;
  rimColor: THREE.Color;
  rimStrength: number;
  rimDir: THREE.Vector3;
  /** Fresnel cut: higher = thinner rim. */
  rimWidth: number;
  enabled: boolean;
}

interface Pair {
  grade: THREE.MeshLambertMaterial;
  rim: THREE.MeshLambertMaterial;
}

const keyView = new THREE.Vector3();
const rimView = new THREE.Vector3();

export class CharacterGrade {
  private readonly pairs = new WeakMap<THREE.Material, Pair>();
  private readonly made: THREE.Material[] = [];
  private readonly uniforms = {
    uKeyTint: { value: new THREE.Color(1, 1, 1) },
    uShadowTint: { value: new THREE.Color(1, 1, 1) },
    uKeyView: { value: new THREE.Vector3(0, 0, 1) },
    uRimCol: { value: new THREE.Color(0, 0, 0) },
    uRimView: { value: new THREE.Vector3(1, 0, 0) },
    uRimCut: { value: 0.72 },
  };
  private tagged: THREE.Object3D | null = null;

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    body: THREE.Object3D | null,
    settings: GradeSettings,
  ): void {
    if (!body || !settings.enabled) return;
    this.tag(body);
    const u = this.uniforms;
    u.uKeyTint.value.copy(settings.keyTint);
    u.uShadowTint.value.copy(settings.shadowTint);
    keyView.copy(settings.keyDir).normalize().transformDirection(camera.matrixWorldInverse);
    u.uKeyView.value.copy(keyView);
    rimView.copy(settings.rimDir).normalize().transformDirection(camera.matrixWorldInverse);
    u.uRimView.value.copy(rimView);
    u.uRimCol.value.copy(settings.rimColor).multiplyScalar(settings.rimStrength);
    u.uRimCut.value = settings.rimWidth;

    const swapped: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
    body.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      swapped.push([mesh, mesh.material]);
    });
    if (swapped.length === 0) return;
    const autoClear = renderer.autoClear;
    const background = scene.background;
    const fog = scene.fog;
    const mask = camera.layers.mask;
    renderer.autoClear = false;
    scene.background = null;
    scene.fog = null;
    camera.layers.set(GRADE_LAYER);
    try {
      for (const pass of ['grade', 'rim'] as const) {
        if (pass === 'rim' && settings.rimStrength <= 0.001) continue;
        for (const [mesh, original] of swapped) {
          mesh.material = Array.isArray(original)
            ? original.map((m) => this.pair(m)[pass])
            : this.pair(original)[pass];
        }
        renderer.render(scene, camera);
      }
    } finally {
      for (const [mesh, original] of swapped) mesh.material = original;
      camera.layers.mask = mask;
      scene.background = background;
      scene.fog = fog;
      renderer.autoClear = autoClear;
    }
  }

  /** Put the body back on its own layers. */
  untag(): void {
    this.tagged?.traverse((node) => node.layers.disable(GRADE_LAYER));
    this.tagged = null;
  }

  dispose(): void {
    this.untag();
    for (const material of this.made) material.dispose();
    this.made.length = 0;
  }

  private tag(body: THREE.Object3D): void {
    // Re-tag every frame: a rebuild can add meshes.
    if (this.tagged && this.tagged !== body) this.untag();
    body.traverse((node) => node.layers.enable(GRADE_LAYER));
    this.tagged = body;
  }

  private pair(original: THREE.Material): Pair {
    const hit = this.pairs.get(original);
    if (hit) return hit;
    const src = original as THREE.Material & {
      map?: THREE.Texture | null;
      alphaTest?: number;
      transparent?: boolean;
      side?: THREE.Side;
    };
    const base = (kind: 'grade' | 'rim'): THREE.MeshLambertMaterial => {
      const material = new THREE.MeshLambertMaterial({
        map: src.map ?? null,
        alphaTest: src.alphaTest && src.alphaTest > 0 ? src.alphaTest : src.map ? 0.5 : 0,
        side: src.side ?? THREE.FrontSide,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        fog: false,
        transparent: true,
        colorWrite: !src.transparent,
      });
      if (kind === 'grade') {
        material.blending = THREE.CustomBlending;
        material.blendEquation = THREE.AddEquation;
        // dst * src + src * dst = 2 * src * dst: the shader writes half the tint, so a tint
        // gain above 1 (up to 2) can lift a scene's character instead of clipping at 1.
        material.blendSrc = THREE.DstColorFactor;
        material.blendDst = THREE.SrcColorFactor;
        material.toneMapped = false;
      } else {
        material.blending = THREE.AdditiveBlending;
      }
      material.polygonOffset = true;
      material.polygonOffsetFactor = -1;
      material.polygonOffsetUnits = -1;
      const uniforms = this.uniforms;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
          .replace(
            'void main() {',
            `uniform vec3 uKeyTint, uShadowTint, uKeyView, uRimCol, uRimView; uniform float uRimCut;
void main() {`,
          )
          .replace(
            '#include <opaque_fragment>',
            kind === 'grade'
              ? `{ vec3 nn = normalize(normal); float w = smoothstep(-0.1, 0.35, dot(nn, uKeyView));
  outgoingLight = mix(uShadowTint, uKeyTint, w); }
#include <opaque_fragment>`
              : `{ vec3 nn = normalize(normal); vec3 vv = normalize(vViewPosition);
  float f = 1.0 - abs(dot(nn, vv)); float side = dot(nn, uRimView);
  float r = step(uRimCut, f) * step(0.2, side);
  if (r < 0.5) discard;
  outgoingLight = uRimCol; }
#include <opaque_fragment>`,
          );
      };
      if (kind === 'grade') {
        const inner = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
          inner.call(material, shader, renderer);
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            '#include <dithering_fragment>\n  gl_FragColor.rgb *= 0.5;',
          );
        };
      }
      material.customProgramCacheKey = () => `tb-grade-${kind}`;
      this.made.push(material);
      return material;
    };
    const pair = { grade: base('grade'), rim: base('rim') };
    this.pairs.set(original, pair);
    return pair;
  }
}
