import { signal } from '@preact/signals';

/** One backdrop in the bottom-centre strip. */
export interface BackdropChip {
  id: string;
  name: string;
  short: string;
  colourRead: string;
}

export interface StageView {
  backdrops: BackdropChip[];
  backdrop: string;
  studio: boolean;
  pose: boolean;
  /** 'clip' (Character Forge), 'placeholder', or 'off'. */
  poseMode: string;
  poseLabel: string;
  /** Live thumbnails by backdrop id (data URLs). Empty until the first body. */
  thumbs: Record<string, string>;
}

export interface StageCommands {
  setBackdrop(id: string): void;
  cycleBackdrop(step: number): void;
  setStudio(on: boolean): void;
  setPose(on: boolean): void;
  zoom(factor: number): void;
  rotate(radians: number): void;
}

export const stageView = signal<StageView>({
  backdrops: [],
  backdrop: 'meadow',
  studio: false,
  pose: false,
  poseMode: 'off',
  poseLabel: '',
  thumbs: {},
});

function noop(): void {
  return;
}

export const stageCommands: StageCommands = {
  setBackdrop: noop,
  cycleBackdrop: noop,
  setStudio: noop,
  setPose: noop,
  zoom: noop,
  rotate: noop,
};

export function bindStage(next: StageCommands): void {
  Object.assign(stageCommands, next);
}

export function unbindStage(): void {
  Object.assign(stageCommands, {
    setBackdrop: noop,
    cycleBackdrop: noop,
    setStudio: noop,
    setPose: noop,
    zoom: noop,
    rotate: noop,
  });
}
