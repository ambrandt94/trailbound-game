import { wagonPlayResult, type WagonPlayId } from '../../core/sim/party';
import { ChoreSound, type ChoreBed, type ChoreCue } from '../helpers/chore-sound';
import { BERRY, MOSS, WOOD, drawCenter, drawLabel, paintField, roundRect } from '../helpers/draw';
import type { ChoreLevel, MinigameContext, MinigameDef, MinigameStatus } from '../types';

/**
 * Quick camp chores: the everyday tier from the minigame boards.
 *
 * One motion repeats (the spoon circles the pot, the spoon dips into the bowl).
 * Press in the window. Three clean presses win, two misses fail, and the clock
 * caps the chore at a few seconds. It ends the moment you win or fail.
 * Like Woodchop, each clean press speeds the motion and narrows the window.
 * Camp time and rewards stay on the wagon rules in `party.ts`.
 */
export interface CampChoreSpec {
  id: string;
  name: string;
  activity: WagonPlayId;
  /** One line under the title, in plain words. */
  prompt: string;
  /** Seconds for one full motion at novice level. */
  cycleSec: number;
  /** Window centre and width on the 0..1 motion. */
  winCenter: number;
  winWidth: number;
  need: number;
  misses: number;
  /** Hard cap. Everyday chores sit in 3 to 8 seconds. */
  limitSec: number;
  /** Per clean press, like Woodchop. */
  speedUp: number;
  narrow: number;
  bed: ChoreBed;
  cues: { hit: ChoreCue; miss: ChoreCue; win: ChoreCue; fail: ChoreCue };
  /** Shown on the canvas as the chore ends. The result card keeps the wagon wording. */
  winMessage: string;
  failMessage: string;
  timeoutMessage: string;
  draw(ctx: CanvasRenderingContext2D, view: ChoreView): void;
}

export interface ChoreView {
  width: number;
  height: number;
  /** 0..1 position in the motion. */
  phase: number;
  hot: boolean;
  hits: number;
  need: number;
  misses: number;
  /** Seconds since the last hit or miss, for a little settle animation. */
  sinceHit: number;
  sinceMiss: number;
  progress: number;
  over: 'win' | 'fail' | null;
}

export interface ChoreTuning {
  cycleSec: number;
  winWidth: number;
}

/**
 * Skill and tool quality, both 0..1, widen the window and slow the motion a
 * little. They never lengthen the clock, so the chore stays short.
 */
export function tuneChore(
  spec: Pick<CampChoreSpec, 'cycleSec' | 'winWidth'>,
  level?: ChoreLevel | null,
): ChoreTuning {
  const skill = clamp01(level?.skill ?? 0);
  const tool = clamp01(level?.tool ?? 0);
  return {
    cycleSec: spec.cycleSec * (1 + 0.18 * skill + 0.08 * tool),
    winWidth: Math.min(0.45, spec.winWidth * (1 + 0.4 * skill + 0.3 * tool)),
  };
}

interface ChoreState {
  time: number;
  phase: number;
  cycleSec: number;
  winWidth: number;
  hits: number;
  misses: number;
  /** The window already paid out this pass. */
  spent: boolean;
  sinceHit: number;
  sinceMiss: number;
  over: 'win' | 'fail' | null;
  message: string;
}

export interface CampChoreDef extends MinigameDef {
  readonly spec: CampChoreSpec;
  /** Test hook: the live window and phase. */
  peek(): {
    phase: number;
    hot: boolean;
    hits: number;
    misses: number;
    winWidth: number;
    cycleSec: number;
  };
}

export function createCampChore(spec: CampChoreSpec, sound = new ChoreSound()): CampChoreDef {
  let state = fresh(spec, null);
  const hotNow = () => !state.spent && inWindow(state.phase, spec.winCenter, state.winWidth);
  return {
    id: spec.id,
    name: spec.name,
    type: 'pop2d',
    size: 'part',
    h: 420,
    activity: spec.activity,
    spec,
    start(g) {
      state = fresh(spec, g.chore ?? null);
      sound.startBed(spec.bed);
    },
    update(g, dt) {
      const step = Math.min(0.05, Math.max(0, dt));
      if (state.over) {
        state.sinceHit += step;
        state.sinceMiss += step;
        paint(g, spec, state, false);
        return;
      }
      if (g.quit) {
        state.over = 'fail';
        sound.stopBed(0.3);
        g.done(wagonPlayResult(spec.activity, { ok: false, message: 'You let it go.' }));
        return;
      }
      if (g.act) {
        if (hotNow()) {
          state.hits += 1;
          state.spent = true;
          state.sinceHit = 0;
          state.cycleSec /= spec.speedUp;
          state.winWidth *= spec.narrow;
          sound.play(spec.cues.hit, state.hits / spec.need);
          if (state.hits >= spec.need) {
            state.over = 'win';
            state.message = spec.winMessage;
            sound.play(spec.cues.win);
            sound.stopBed(1.4);
            g.done(wagonPlayResult(spec.activity, { ok: true }));
            paint(g, spec, state, false);
            return;
          }
        } else if (state.spent && inWindow(state.phase, spec.winCenter, state.winWidth)) {
          // A second press in a window that already paid out: ignore it.
        } else {
          state.misses += 1;
          state.sinceMiss = 0;
          sound.play(spec.cues.miss, state.hits / spec.need);
          if (state.misses >= spec.misses) {
            state.over = 'fail';
            state.message = spec.failMessage;
            sound.play(spec.cues.fail);
            sound.stopBed(0.9);
            g.done(wagonPlayResult(spec.activity, { ok: false }));
            paint(g, spec, state, false);
            return;
          }
        }
      }
      state.time += step;
      state.sinceHit += step;
      state.sinceMiss += step;
      const next = state.phase + step / state.cycleSec;
      if (next >= 1) state.spent = false;
      state.phase = next % 1;
      sound.tick(state.hits / spec.need);
      if (state.time >= spec.limitSec) {
        state.over = 'fail';
        state.message = spec.timeoutMessage;
        sound.play(spec.cues.fail);
        sound.stopBed(0.9);
        g.done(wagonPlayResult(spec.activity, { ok: false }));
      }
      paint(g, spec, state, hotNow());
    },
    end() {
      sound.stopBed(0.2);
    },
    status(): MinigameStatus {
      return {
        hot: !state.over && hotNow(),
        hits: state.hits,
        beat: state.misses,
        detail: spec.prompt,
      };
    },
    peek() {
      return {
        phase: state.phase,
        hot: !state.over && hotNow(),
        hits: state.hits,
        misses: state.misses,
        winWidth: state.winWidth,
        cycleSec: state.cycleSec,
      };
    },
  };
}

function fresh(spec: CampChoreSpec, level: ChoreLevel | null): ChoreState {
  const tuned = tuneChore(spec, level);
  return {
    time: 0,
    phase: 0,
    cycleSec: tuned.cycleSec,
    winWidth: tuned.winWidth,
    hits: 0,
    misses: 0,
    spent: false,
    sinceHit: 9,
    sinceMiss: 9,
    over: null,
    message: '',
  };
}

export function inWindow(phase: number, center: number, width: number): boolean {
  const d = Math.abs(((((phase - center) % 1) + 1.5) % 1) - 0.5);
  return d <= width / 2;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function paint(g: MinigameContext, spec: CampChoreSpec, state: ChoreState, hot: boolean): void {
  const canvas = g.canvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = g;
  paintField(ctx, width, height);
  drawLabel(ctx, spec.name, 18, 14, 20);
  drawLabel(ctx, spec.prompt, 18, 42, 13, WOOD);
  // Pips: clean presses. Small marks: misses left.
  for (let i = 0; i < spec.need; i++) {
    ctx.fillStyle = i < state.hits ? MOSS : '#e7d3b0';
    ctx.strokeStyle = WOOD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(width - 30 - (spec.need - 1 - i) * 22, 26, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (let i = 0; i < spec.misses; i++) {
    ctx.fillStyle = i < state.misses ? BERRY : 'rgba(141, 90, 50, 0.25)';
    ctx.fillRect(width - 30 - (spec.misses - 1 - i) * 14 - 4, 42, 8, 4);
  }
  // Time left, quiet: a thin bar along the bottom.
  const left = Math.max(0, 1 - state.time / spec.limitSec);
  ctx.fillStyle = 'rgba(141, 90, 50, 0.22)';
  roundRect(ctx, 24, height - 34, width - 48, 8, 4);
  ctx.fill();
  ctx.fillStyle = left < 0.25 ? BERRY : '#c98a4a';
  roundRect(ctx, 24, height - 34, Math.max(8, (width - 48) * left), 8, 4);
  ctx.fill();
  spec.draw(ctx, {
    width,
    height,
    phase: state.phase,
    hot,
    hits: state.hits,
    need: spec.need,
    misses: state.misses,
    sinceHit: state.sinceHit,
    sinceMiss: state.sinceMiss,
    progress: state.hits / spec.need,
    over: state.over,
  });
  if (state.over) {
    drawCenter(ctx, state.message, width / 2, height - 58, 16, state.over === 'win' ? MOSS : BERRY);
  } else if (hot) {
    drawCenter(ctx, 'Now', width / 2, height - 58, 16, MOSS);
  }
}
