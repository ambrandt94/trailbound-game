import type { GameHost } from '../host';
import type { Scene } from '../scene-stack';

/** Demo builds alias the combat room to this empty scene. */
export class DojoScene implements Scene {
  readonly id = 'dojo';

  constructor(_host: GameHost) {}

  enter(): void {}

  update(_dt: number): void {}

  render(_alpha: number): void {}

  exit(): void {}

  async leave(): Promise<void> {}
}
