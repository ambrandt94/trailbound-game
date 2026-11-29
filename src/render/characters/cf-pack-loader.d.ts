declare module '*cf-pack-loader.mjs' {
  import type { AnimationAction } from 'three';

  /** Subset of the pack loader used by the dev-only character backend. */
  export interface PrivateClipPack {
    has(name: string, opts?: { body?: object }): boolean;
    play(
      body: object,
      name: string,
      opts?: { fade?: number; timeScale?: number },
    ): AnimationAction | null;
  }

  export function loadPrivatePack(opts: {
    THREE: typeof import('three');
    quiet?: boolean;
    url?: string;
  }): Promise<
    | {
        ok: true;
        pack: PrivateClipPack;
        url: string;
        bytes: number;
        fetchMs: number;
        decodeMs: number;
      }
    | { ok: false; reason: string; message: string; url: string | null }
  >;
}
