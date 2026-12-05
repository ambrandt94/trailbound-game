import { describe, expect, test } from 'vitest';
import {
  makePlanetField,
  PLANET_PRESET_SPECS,
  rankStartChunks,
  startChoices,
} from '../../src/core/planet';
import { buildLayoutV3 } from '../../src/core/world/layout-v3';
import type { SettlementPlan } from '../../src/core/world/layout-v2';
import { clampSettings, DEFAULT_WORLD_SETTINGS } from '../../src/core/world/models';
import { planetFrame, settingsShape } from '../../src/core/world/planet-chunk';
import { generateChunkAt } from '../../src/core/world/world-gen';

/**
 * A gatehouse is an opening in a wall. It must have drawn wall on both sides,
 * run with that wall, and leave no wall standing in its opening. A gate the
 * wall does not reach is the lone bracket of stone or timber across a road.
 */
const GATE = 'civ_wall_gatehouse_9x6';
const CLASSES = ['village', 'town', 'city', 'capital', 'metropolis'];

type Pt = readonly [number, number];

interface Found {
  label: string;
  cls: string;
  plan: SettlementPlan;
}

function plansFor(seed: number, chunks: number): Found[] {
  const settings = clampSettings({ ...DEFAULT_WORLD_SETTINGS });
  const n = PLANET_PRESET_SPECS[settings.planet].n;
  const field = makePlanetField({
    source: settings.worldSource,
    seed,
    n,
    shape: settingsShape(settings),
  });
  const found: Found[] = [];
  for (const start of startChoices(rankStartChunks(field)).slice(0, chunks)) {
    const world = generateChunkAt(seed, settings, start.addr, planetFrame(seed, settings));
    for (const node of world.nodes) {
      const cls = node.settlementClass;
      if (!cls || !CLASSES.includes(cls) || node.poiKind || !node.tiles?.length) continue;
      found.push({ label: `seed ${seed} ${node.id}`, cls, plan: buildLayoutV3(world, node) });
    }
  }
  return found;
}

/** The gate's long side in map space: local +X after the renderer's yaw of rot - 90. */
function gateAxis(rot: number): Pt {
  const t = ((rot - 90) * Math.PI) / 180;
  return [Math.cos(t), -Math.sin(t)];
}

function acuteDeg(a: number, b: number): number {
  let d = Math.abs(((a - b) * 180) / Math.PI) % 180;
  if (d > 90) d = 180 - d;
  return d;
}

function wallSamples(plan: SettlementPlan): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (const seg of plan.segments) {
    if (seg.kind === 'hedge') continue;
    for (let i = 1; i < seg.points.length; i++) {
      const a = seg.points[i - 1]!;
      const b = seg.points[i]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
      }
    }
  }
  return out;
}

function chainEnds(plan: SettlementPlan): Pt[] {
  const ends: Pt[] = [];
  for (const seg of plan.segments) {
    if (seg.kind === 'hedge') continue;
    ends.push(seg.points[0]!, seg.points[seg.points.length - 1]!);
  }
  return ends;
}

/** Direction of the nearest rank-1 road at (x, y), when one runs through the gate. */
function roadAngle(plan: SettlementPlan, x: number, y: number): number | null {
  let best = Infinity;
  let heading = 0;
  for (const road of plan.roads) {
    if (road.rank !== 1) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
      const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
      if (d < best) {
        best = d;
        heading = Math.atan2(dy, dx);
      }
    }
  }
  return best < 3 ? heading : null;
}

describe('gatehouses are openings in a drawn wall', () => {
  const found = [...plansFor(1, 3), ...plansFor(3, 2)];

  test('the scan covers every walled class with real gates', () => {
    const withGates = new Set(
      found.filter((f) => f.plan.props.some((p) => p.kit === GATE)).map((f) => f.cls),
    );
    for (const cls of ['village', 'town', 'city', 'capital']) expect(withGates.has(cls)).toBe(true);
  });

  test('every gate has wall on both sides, runs with it, and leaves its opening clear', () => {
    const failures: string[] = [];
    let gates = 0;
    let oblique = 0;
    let crossings = 0;
    for (const { label, plan } of found) {
      const samples = wallSamples(plan);
      const ends = chainEnds(plan);
      for (const gate of plan.props.filter((p) => p.kit === GATE)) {
        gates++;
        const [ax, ay] = gateAxis(gate.rot);
        const flank = ends
          .map((e) => ({
            e,
            d: Math.hypot(e[0] - gate.x, e[1] - gate.y),
            along: (e[0] - gate.x) * ax + (e[1] - gate.y) * ay,
          }))
          .filter((o) => o.d >= 2.5 && o.d <= 7);
        const a = flank.find((o) => o.along < 0);
        const b = flank.find((o) => o.along > 0);
        if (!samples.length) failures.push(`${label}: gate with no wall at all`);
        else if (!a || !b)
          failures.push(`${label}: gate at ${gate.x},${gate.y} lacks a wall end on one side`);
        else {
          const wallHeading = Math.atan2(b.e[1] - a.e[1], b.e[0] - a.e[0]);
          const off = acuteDeg(wallHeading, Math.atan2(ay, ax));
          if (off > 30) failures.push(`${label}: gate is ${off.toFixed(0)} deg off the wall line`);
        }
        const blocked = samples.some((s) => Math.hypot(s.x - gate.x, s.y - gate.y) < 4);
        if (blocked) failures.push(`${label}: wall stands in the gate opening`);
        const road = roadAngle(plan, gate.x, gate.y);
        if (road !== null) {
          crossings++;
          if (acuteDeg(road, Math.atan2(ay, ax)) < 45) oblique++;
        }
      }
    }
    expect(gates).toBeGreaterThan(100);
    expect(failures.slice(0, 8)).toEqual([]);
    // A road clipping a pier is rare, not the rule (the gates the avenues miss sit where the wall is nearest an entry).
    expect(oblique / Math.max(1, crossings)).toBeLessThan(0.1);
  });

  test('no gatehouse is emitted without a wall, and no wall chain is a stub', () => {
    for (const { label, cls, plan } of found) {
      const walled = plan.segments.some((s) => s.kind === 'wall' || s.kind === 'palisade');
      const gates = plan.props.filter((p) => p.kit === GATE);
      if (!walled) expect(gates, `${label} (${cls}) has gates but no wall`).toHaveLength(0);
      for (const seg of plan.segments) {
        if (seg.kind === 'hedge') continue;
        let len = 0;
        for (let i = 1; i < seg.points.length; i++) {
          len += Math.hypot(
            seg.points[i]![0] - seg.points[i - 1]![0],
            seg.points[i]![1] - seg.points[i - 1]![1],
          );
        }
        expect(len, `${label} ${seg.id} is a ${len.toFixed(1)} m stub`).toBeGreaterThanOrEqual(8);
      }
    }
  });
});
