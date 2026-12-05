import { expect, test } from 'vitest';
import { COOK_LIMIT_SEC, COOK_NEED, wagonCook } from '../../src/minigames/games/wagon-cook';
import { EAT_LIMIT_SEC, EAT_NEED, wagonEat } from '../../src/minigames/games/wagon-eat';
import {
  createCampChore,
  inWindow,
  tuneChore,
  type CampChoreDef,
} from '../../src/minigames/games/camp-chore';
import {
  CHORE_TAKES,
  ChoreSound,
  GAIN_WOBBLE,
  PITCH_WOBBLE,
  pickTake,
  wobble,
} from '../../src/minigames/helpers/chore-sound';
import { minigameHelpers } from '../../src/minigames/helpers/meter';
import { createParty, wagonPlayResult } from '../../src/core/sim/party';
import type { ChoreLevel, MinigameContext, MinigameResult } from '../../src/minigames/types';

const STEP = 1 / 60;

interface Run {
  result: MinigameResult | null;
  time: number;
}

/** Plays a chore at 60 fps. `press` decides each frame from the live view. */
function play(
  def: CampChoreDef,
  press: (view: ReturnType<CampChoreDef['peek']>, time: number) => boolean,
  level: ChoreLevel | null = null,
): Run {
  let result: MinigameResult | null = null;
  const ctx = context((r) => {
    result = r;
  });
  ctx.chore = level;
  def.start(ctx);
  let time = 0;
  while (time < 20 && !result) {
    ctx.act = press(def.peek(), time);
    def.update(ctx, STEP);
    time += STEP;
  }
  return { result, time };
}

test('the everyday chores are titled in plain words', () => {
  expect(wagonCook.name).toBe('Stir the stew');
  expect(wagonEat.name).toBe('Take a bite');
  expect(wagonCook.id).toBe('wagon_cook');
  expect(wagonEat.id).toBe('wagon_eat');
});

test.each([
  ['cook', wagonCook],
  ['eat', wagonEat],
] as const)('%s: clean presses win fast, inside the 3–8 s everyday band', (_id, def) => {
  const run = play(def, (view) => view.hot);
  expect(run.result?.ok).toBe(true);
  expect(run.time).toBeGreaterThan(1.5);
  expect(run.time).toBeLessThanOrEqual(5);
});

test('a win ends the moment the last press lands, with today’s rewards', () => {
  const cook = play(wagonCook, (view) => view.hot).result;
  expect(cook).toEqual(wagonPlayResult('cook', { ok: true }));
  const eat = play(wagonEat, (view) => view.hot).result;
  expect(eat).toEqual(wagonPlayResult('eat', { ok: true }));
  expect(eat?.mealsDelta).toBe(-1);
  expect(eat?.clearHungry).toBe(true);
});

test('two misses fail at once, well before the clock', () => {
  let presses = 0;
  const run = play(wagonCook, (view, time) => {
    if (view.hot || time < 0.1) return false;
    if (presses >= 2) return false;
    presses += 1;
    return true;
  });
  expect(run.result?.ok).toBe(false);
  expect(run.time).toBeLessThan(0.5);
  expect(run.result).toEqual(wagonPlayResult('cook', { ok: false }));
});

test('a failed bite keeps the meal and spends no stores, same rule as before', () => {
  const run = play(wagonEat, () => false);
  expect(run.result?.ok).toBe(false);
  expect(run.result?.mealsDelta).toBeUndefined();
  expect(run.result?.activity).toBe('eat');
});

test.each([
  ['cook', wagonCook, COOK_LIMIT_SEC],
  ['eat', wagonEat, EAT_LIMIT_SEC],
] as const)('%s: doing nothing ends at the cap, never longer than 8 s', (_id, def, limit) => {
  const run = play(def, () => false);
  expect(run.result?.ok).toBe(false);
  expect(limit).toBeLessThanOrEqual(8);
  expect(limit).toBeGreaterThanOrEqual(3);
  expect(run.time).toBeLessThanOrEqual(limit + 2 * STEP);
});

test('a second press in a window that already paid out is ignored', () => {
  let last = -1;
  const run = play(wagonCook, (view) => {
    // Press every frame the window is open, even after it paid out.
    if (inWindow(view.phase, 0.5, view.winWidth)) {
      last = view.hits;
      return true;
    }
    return false;
  });
  expect(run.result?.ok).toBe(true);
  expect(last).toBe(COOK_NEED - 1);
  expect(wagonCook.peek().misses).toBe(0);
});

test('each clean press speeds the motion and narrows the window, like Woodchop', () => {
  const def = createCampChore({ ...wagonEat.spec, id: 'eat_probe' }, new ChoreSound(() => 0.5));
  const ctx = context(() => undefined);
  def.start(ctx);
  const first = def.peek();
  let guard = 0;
  while (def.peek().hits < 1 && guard++ < 400) {
    ctx.act = def.peek().hot;
    def.update(ctx, STEP);
  }
  const after = def.peek();
  expect(after.cycleSec).toBeLessThan(first.cycleSec);
  expect(after.winWidth).toBeLessThan(first.winWidth);
  expect(EAT_NEED).toBe(3);
});

test('skill and tool quality widen the window and slow the motion, never the clock', () => {
  const base = tuneChore(wagonCook.spec, null);
  const skilled = tuneChore(wagonCook.spec, { skill: 1, tool: 0 });
  const tooled = tuneChore(wagonCook.spec, { skill: 0, tool: 1 });
  const both = tuneChore(wagonCook.spec, { skill: 1, tool: 1 });
  expect(skilled.winWidth).toBeGreaterThan(base.winWidth);
  expect(tooled.winWidth).toBeGreaterThan(base.winWidth);
  expect(both.winWidth).toBeGreaterThan(skilled.winWidth);
  expect(skilled.cycleSec).toBeGreaterThan(base.cycleSec);
  expect(both.winWidth).toBeLessThanOrEqual(0.45);
  // Garbage in stays sane.
  expect(tuneChore(wagonCook.spec, { skill: Number.NaN, tool: 9 }).winWidth).toBeCloseTo(
    tuneChore(wagonCook.spec, { skill: 0, tool: 1 }).winWidth,
  );
  const run = play(wagonCook, (view) => view.hot, { skill: 1, tool: 1 });
  expect(run.result?.ok).toBe(true);
  expect(run.time).toBeLessThanOrEqual(COOK_LIMIT_SEC);
});

test('sound takes never repeat back to back and wobble stays gentle', () => {
  for (const count of Object.values(CHORE_TAKES)) {
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const take = pickTake(count, last, (i * 0.6180339) % 1);
      expect(take).toBeGreaterThanOrEqual(0);
      expect(take).toBeLessThan(count);
      expect(take).not.toBe(last);
      last = take;
    }
  }
  expect(wobble(PITCH_WOBBLE, 0)).toBeCloseTo(1 - PITCH_WOBBLE);
  expect(wobble(PITCH_WOBBLE, 1)).toBeCloseTo(1 + PITCH_WOBBLE);
  expect(GAIN_WOBBLE).toBeLessThanOrEqual(0.2);
});

test('sound is a quiet no-op where WebAudio is missing', () => {
  const sound = new ChoreSound();
  expect(() => {
    sound.startBed('stew');
    sound.tick(0.5);
    sound.play('stir');
    sound.play('bite-fail');
    sound.stopBed();
  }).not.toThrow();
});

function context(done: (result: MinigameResult) => void): MinigameContext {
  return {
    in: { x: 0, y: 0, hold: false },
    pointer: {
      x: 0.5,
      y: 0.5,
      down: false,
      dx: 0,
      dy: 0,
      tap: false,
      press: false,
      dragX: 0,
      dragY: 0,
      moved: false,
    },
    act: false,
    quit: false,
    canvas: null,
    gfx: null,
    scene: null,
    camera: null,
    worldScene: null,
    pose: null,
    A: null,
    camYaw: 45,
    hud: null,
    side: null,
    width: 520,
    height: 420,
    W: 520,
    H: 420,
    t: 0,
    over: false,
    supplies: createParty(),
    helpers: minigameHelpers,
    done,
  };
}
