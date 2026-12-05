/**
 * Screen-space name plates for overworld map markers.
 *
 * Pins are drawn first; labels are then placed around them so a diamond never
 * covers its own name or a neighbour's. When the zoom is tight, lower-priority
 * labels are hidden. Hovered or selected labels always stay visible.
 */
export type Rect = { x: number; y: number; w: number; h: number };

export type LabelAnchor = 'below' | 'above' | 'right' | 'left';

export const MAP_LABEL_ANCHORS: readonly LabelAnchor[] = ['below', 'above', 'right', 'left'];

/** Preferred gap, in the same units as the label box, between a plate and its marker. */
export const MAP_LABEL_GAP = 4;

export type MapLabelRank =
  'metropolis' | 'capital' | 'city' | 'town' | 'village' | 'hamlet' | 'poi' | 'other';

export interface MapLabelRequest {
  id: string;
  text: string;
  /** Axis-aligned box of the marker the label belongs to. */
  marker: Rect;
  boxW: number;
  boxH: number;
  /** Higher values are placed first. */
  priority: number;
  /** Hovered or selected: always shown, even if every anchor overlaps. */
  forced?: boolean;
}

export interface PlacedMapLabel extends Rect {
  id: string;
  text: string;
  anchor: LabelAnchor;
}

const RANK_SCORE: Record<MapLabelRank, number> = {
  metropolis: 70,
  capital: 65,
  city: 60,
  town: 50,
  village: 40,
  hamlet: 30,
  other: 20,
  poi: 10,
};

export function mapLabelPriority(rank: MapLabelRank, forced = false): number {
  return (forced ? 1000 : 0) + (RANK_SCORE[rank] ?? RANK_SCORE.other);
}

export function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y
  );
}

export function overlapArea(a: Rect, b: Rect, pad = 0): number {
  const x0 = Math.max(a.x, b.x - pad);
  const y0 = Math.max(a.y, b.y - pad);
  const x1 = Math.min(a.x + a.w, b.x + b.w + pad);
  const y1 = Math.min(a.y + a.h, b.y + b.h + pad);
  return Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
}

export function labelBoxForAnchor(
  marker: Rect,
  boxW: number,
  boxH: number,
  anchor: LabelAnchor,
  gap = MAP_LABEL_GAP,
): Rect {
  const midX = marker.x + marker.w / 2;
  const midY = marker.y + marker.h / 2;
  switch (anchor) {
    case 'below':
      return { x: midX - boxW / 2, y: marker.y + marker.h + gap, w: boxW, h: boxH };
    case 'above':
      return { x: midX - boxW / 2, y: marker.y - gap - boxH, w: boxW, h: boxH };
    case 'right':
      return { x: marker.x + marker.w + gap, y: midY - boxH / 2, w: boxW, h: boxH };
    case 'left':
      return { x: marker.x - gap - boxW, y: midY - boxH / 2, w: boxW, h: boxH };
  }
}

function onScreen(box: Rect, view: { w: number; h: number; margin: number }): boolean {
  return (
    box.x >= view.margin &&
    box.y >= view.margin &&
    box.x + box.w <= view.w - view.margin &&
    box.y + box.h <= view.h - view.margin
  );
}

function hitsAny(box: Rect, obstacles: readonly Rect[], pad: number): boolean {
  return obstacles.some((other) => rectsOverlap(box, other, pad));
}

function totalOverlap(box: Rect, obstacles: readonly Rect[], pad: number): number {
  let sum = 0;
  for (const other of obstacles) sum += overlapArea(box, other, pad);
  return sum;
}

function clampBox(box: Rect, view: { w: number; h: number; margin: number }): Rect {
  return {
    x: Math.max(view.margin, Math.min(box.x, view.w - box.w - view.margin)),
    y: Math.max(view.margin, Math.min(box.y, view.h - box.h - view.margin)),
    w: box.w,
    h: box.h,
  };
}

/**
 * Place name plates in priority order. Tries below, then above, right, and
 * left. A label that cannot sit clear of markers, already-placed plates, and
 * the view edge is hidden, unless it is forced.
 */
export function placeMapLabels(
  requests: readonly MapLabelRequest[],
  view: { w: number; h: number; margin?: number },
  opts?: { obstacles?: readonly Rect[]; gap?: number; pad?: number },
): PlacedMapLabel[] {
  const margin = view.margin ?? 2;
  const bounds = { w: view.w, h: view.h, margin };
  const gap = opts?.gap ?? MAP_LABEL_GAP;
  const pad = opts?.pad ?? 1;
  const obstacles: Rect[] = [...(opts?.obstacles ?? [])];
  const ordered = requests
    .filter((req) => req.text.trim().length > 0 && req.boxW > 0 && req.boxH > 0)
    .map((req, index) => ({ req, index }))
    .sort((a, b) => b.req.priority - a.req.priority || a.index - b.index);

  const placed: PlacedMapLabel[] = [];
  for (const { req } of ordered) {
    let chosen: { box: Rect; anchor: LabelAnchor } | null = null;
    for (const anchor of MAP_LABEL_ANCHORS) {
      const box = labelBoxForAnchor(req.marker, req.boxW, req.boxH, anchor, gap);
      if (!onScreen(box, bounds) || hitsAny(box, obstacles, pad)) continue;
      chosen = { box, anchor };
      break;
    }
    if (!chosen && req.forced) {
      let bestScore = Number.POSITIVE_INFINITY;
      for (const anchor of MAP_LABEL_ANCHORS) {
        const raw = labelBoxForAnchor(req.marker, req.boxW, req.boxH, anchor, gap);
        const box = onScreen(raw, bounds) ? raw : clampBox(raw, bounds);
        const off = onScreen(box, bounds) ? 0 : 1_000_000;
        const score = totalOverlap(box, obstacles, pad) + off;
        if (score < bestScore) {
          bestScore = score;
          chosen = { box, anchor };
        }
      }
    }
    if (!chosen) continue;
    const label: PlacedMapLabel = {
      id: req.id,
      text: req.text,
      x: chosen.box.x,
      y: chosen.box.y,
      w: chosen.box.w,
      h: chosen.box.h,
      anchor: chosen.anchor,
    };
    placed.push(label);
    obstacles.push(label);
  }
  return placed;
}
