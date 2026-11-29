/**
 * Where a player stands to enter a building, and the floor that door opens onto.
 * Mask axes match the area: +x is east, +y is south (three.js +z).
 */
import type { BuildingPart } from './building-templates';

const NAMES: readonly BuildingPart[] = ['void', 'yard', 'floor', 'wall', 'door', 'window', 'tower'];

export interface BuildingEntry {
  tx: number;
  ty: number;
  interiorTx: number;
  interiorTy: number;
  /** Axis-aligned step from the door cell out of the building. */
  nx: number;
  nz: number;
}

function partAt(
  grid: ArrayLike<number | string>,
  w: number,
  h: number,
  x: number,
  y: number,
): BuildingPart {
  if (x < 0 || y < 0 || x >= w || y >= h) return 'void';
  const raw = grid[y * w + x];
  if (typeof raw === 'string') {
    return NAMES.includes(raw as BuildingPart) ? (raw as BuildingPart) : 'void';
  }
  if (typeof raw !== 'number') return 'void';
  return NAMES[raw] ?? 'void';
}

const DIRS = [
  { dx: 0, dy: -1, nx: 0, nz: -1 },
  { dx: 1, dy: 0, nx: 1, nz: 0 },
  { dx: 0, dy: 1, nx: 0, nz: 1 },
  { dx: -1, dy: 0, nx: -1, nz: 0 },
] as const;

function isOutside(part: BuildingPart): boolean {
  return part === 'void' || part === 'yard';
}

/**
 * The door opening and the floor it leads to.
 * A doubled door (the opening smeared across two cells) is walked through
 * until the floor. Doors that do not reach both outside and a floor are skipped.
 */
export function buildingEntry(
  grid: ArrayLike<number | string>,
  w: number,
  h: number,
  yawDeg?: number,
): BuildingEntry | null {
  const hits: BuildingEntry[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (partAt(grid, w, h, x, y) !== 'door') continue;
      for (const dir of DIRS) {
        if (!isOutside(partAt(grid, w, h, x + dir.dx, y + dir.dy))) continue;
        let ix = x - dir.nx;
        let iy = y - dir.nz;
        for (let step = 0; step < 6; step++) {
          const part = partAt(grid, w, h, ix, iy);
          if (part === 'floor') {
            hits.push({ tx: x, ty: y, interiorTx: ix, interiorTy: iy, nx: dir.nx, nz: dir.nz });
            break;
          }
          if (part !== 'door') break;
          ix -= dir.nx;
          iy -= dir.nz;
        }
      }
    }
  }
  if (!hits.length) return null;
  if (yawDeg === undefined) return hits[0]!;
  const yaw = (yawDeg * Math.PI) / 180;
  const fx = Math.sin(yaw);
  const fy = Math.cos(yaw);
  hits.sort((a, b) => b.nx * fx + b.nz * fy - (a.nx * fx + a.nz * fy));
  return hits[0]!;
}

/** How squarely the opening faces `yawDeg`. 1 is head-on, 0 is a side wall. */
export function entryAlignment(entry: BuildingEntry, yawDeg: number): number {
  const yaw = (yawDeg * Math.PI) / 180;
  return entry.nx * Math.sin(yaw) + entry.nz * Math.cos(yaw);
}

/**
 * A yawed stamp can lose its door to the grid. Punch one on the facing side,
 * with a floor cell behind it, when none survives.
 */
export function ensureBuildingEntry(parts: BuildingPart[], w: number, h: number, yawDeg = 0): void {
  const current = buildingEntry(parts, w, h, yawDeg);
  if (current && entryAlignment(current, yawDeg) >= 0.45) return;
  const yaw = (yawDeg * Math.PI) / 180;
  const fx = Math.sin(yaw);
  const fy = Math.cos(yaw);
  let best = -1;
  let bestScore = -Infinity;
  let bestDir: (typeof DIRS)[number] = DIRS[2];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const part = partAt(parts, w, h, x, y);
      if (part !== 'wall' && part !== 'window' && part !== 'door' && part !== 'floor') continue;
      for (const dir of DIRS) {
        if (!isOutside(partAt(parts, w, h, x + dir.dx, y + dir.dy))) continue;
        const inward = partAt(parts, w, h, x - dir.nx, y - dir.nz);
        if (inward !== 'wall' && inward !== 'window' && inward !== 'floor' && inward !== 'door') {
          continue;
        }
        const face = dir.nx * fx + dir.nz * fy;
        if (face < 0.45) continue;
        const score = (x + 0.5 - w / 2) * fx + (y + 0.5 - h / 2) * fy + face;
        if (score > bestScore) {
          bestScore = score;
          best = y * w + x;
          bestDir = dir;
        }
      }
    }
  }
  if (best < 0) return;
  const x = best % w;
  const y = Math.floor(best / w);
  parts[best] = 'door';
  let ix = x - bestDir.nx;
  let iy = y - bestDir.nz;
  for (let step = 0; step < 4; step++) {
    const part = partAt(parts, w, h, ix, iy);
    if (part === 'floor' || part === 'door') return;
    if (part === 'wall' || part === 'window') {
      parts[iy * w + ix] = 'floor';
      return;
    }
    ix -= bestDir.nx;
    iy -= bestDir.nz;
  }
}

/** Closest furnished interior when a form has no room of its own. */
export function interiorKind(type: string, recipe: string, form?: string): string {
  const t = type || '';
  const r = recipe || '';
  if (/inn|tavern/.test(t) || r === 'inn') return 'inn';
  if (/shop|market/.test(t) || r === 'shop') return 'shop';
  if (/church|temple/.test(t) || r === 'church') return 'church';
  if (/blacksmith|smith/.test(t) || r === 'smith') return 'smith';
  if (
    form === 'tent' ||
    form === 'yurt' ||
    form === 'teepee' ||
    form === 'cabin' ||
    form === 'hut' ||
    form === 'longhouse' ||
    form === 'igloo' ||
    form === 'stilt'
  ) {
    return 'house';
  }
  if (/house|cottage|farm|tent/.test(t) || r === 'house' || r === 'farm') return 'house';
  return 'generic';
}
