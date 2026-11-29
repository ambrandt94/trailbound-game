import type { Scene } from '../scene-stack';

/** Demo builds alias the world editor to this empty scene. */
export class WorldGenScene implements Scene {
  readonly id = 'WorldGen';

  constructor(_options?: unknown) {}

  enter(): void {}

  update(_dt: number): void {}

  render(_alpha: number): void {}

  exit(): void {}
}
