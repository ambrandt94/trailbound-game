import { expect, test } from 'vitest';
import {
  labelBoxForAnchor,
  mapLabelPriority,
  placeMapLabels,
  rectsOverlap,
  type MapLabelRequest,
  type Rect,
} from '../../src/render/map/map-labels';

const view = { w: 800, h: 600, margin: 2 };

function request(
  id: string,
  marker: Rect,
  opts?: Partial<MapLabelRequest> & { w?: number; h?: number },
): MapLabelRequest {
  return {
    id,
    text: opts?.text ?? id,
    marker,
    boxW: opts?.w ?? 80,
    boxH: opts?.h ?? 16,
    priority: opts?.priority ?? 10,
    forced: opts?.forced,
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return rectsOverlap(a, b, 0);
}

test('a lone label sits below its marker with a gap and does not cover the diamond', () => {
  const marker = { x: 200, y: 200, w: 24, h: 24 };
  const placed = placeMapLabels([request('Brookhaven', marker, { priority: 50 })], view);
  expect(placed).toHaveLength(1);
  const label = placed[0]!;
  expect(label.anchor).toBe('below');
  expect(label.text).toBe('Brookhaven');
  expect(label.y).toBeGreaterThanOrEqual(marker.y + marker.h);
  expect(overlaps(label, marker)).toBe(false);
  const expected = labelBoxForAnchor(marker, 80, 16, 'below');
  expect(label.x).toBe(expected.x);
  expect(label.y).toBe(expected.y);
});

test('a blocked below anchor moves to above, then right, then left', () => {
  const marker = { x: 300, y: 300, w: 20, h: 20 };
  const below = labelBoxForAnchor(marker, 80, 16, 'below');
  const above = placeMapLabels([request('North', marker)], view, {
    obstacles: [below],
  });
  expect(above[0]?.anchor).toBe('above');
  expect(overlaps(above[0]!, marker)).toBe(false);

  const aboveBox = labelBoxForAnchor(marker, 80, 16, 'above');
  const right = placeMapLabels([request('East', marker)], view, {
    obstacles: [below, aboveBox],
  });
  expect(right[0]?.anchor).toBe('right');

  const rightBox = labelBoxForAnchor(marker, 80, 16, 'right');
  const left = placeMapLabels([request('West', marker)], view, {
    obstacles: [below, aboveBox, rightBox],
  });
  expect(left[0]?.anchor).toBe('left');
  expect(overlaps(left[0]!, marker)).toBe(false);
});

test('a neighbour diamond and an already-placed plate are both avoided', () => {
  const city = { x: 220, y: 200, w: 28, h: 28 };
  const ruin = { x: 250, y: 248, w: 24, h: 24 };
  const placed = placeMapLabels(
    [
      request('Saltgate', city, { priority: mapLabelPriority('city'), w: 90, h: 16 }),
      request('Old Keep | ruined tower', ruin, {
        priority: mapLabelPriority('poi'),
        w: 140,
        h: 16,
      }),
    ],
    view,
    { obstacles: [city, ruin] },
  );
  expect(placed).toHaveLength(2);
  const a = placed[0]!;
  const b = placed[1]!;
  expect(a.id).toBe('Saltgate');
  expect(overlaps(a, b)).toBe(false);
  expect(overlaps(a, city)).toBe(false);
  expect(overlaps(a, ruin)).toBe(false);
  expect(overlaps(b, city)).toBe(false);
  expect(overlaps(b, ruin)).toBe(false);
});

test('in a tight cluster, bigger settlements win and low-priority labels hide', () => {
  const city = { x: 200, y: 220, w: 24, h: 24 };
  const town = { x: 520, y: 220, w: 24, h: 24 };
  const markers: Rect[] = [city, town];
  const requests: MapLabelRequest[] = [
    request('n-city', city, {
      text: 'Saltgate | city',
      priority: mapLabelPriority('city'),
      w: 100,
      h: 18,
    }),
    request('n-town', town, {
      text: 'Millford | town',
      priority: mapLabelPriority('town'),
      w: 100,
      h: 18,
    }),
  ];
  for (let i = 0; i < 8; i++) {
    const marker = { x: 200 + (i % 4) * 18, y: 220 + Math.floor(i / 4) * 18, w: 16, h: 16 };
    markers.push(marker);
    requests.push(
      request(`n-poi-${i}`, marker, {
        text: `Ruin ${i} | ruined tower`,
        priority: mapLabelPriority('poi'),
        w: 140,
        h: 18,
      }),
    );
  }
  const placed = placeMapLabels(requests, view, { obstacles: markers });
  const ids = placed.map((label) => label.id);
  expect(ids).toContain('n-city');
  expect(ids).toContain('n-town');
  expect(placed.length).toBeLessThan(requests.length);
  for (const label of placed) {
    for (const marker of markers) expect(overlaps(label, marker)).toBe(false);
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      expect(overlaps(placed[i]!, placed[j]!)).toBe(false);
    }
  }
});

test('a hovered low-priority label still shows when nothing else would fit', () => {
  const marker = { x: 400, y: 300, w: 20, h: 20 };
  const walls: Rect[] = [];
  for (const anchor of ['below', 'above', 'right', 'left'] as const) {
    walls.push(labelBoxForAnchor(marker, 80, 16, anchor, 4));
  }
  const hidden = placeMapLabels(
    [request('Quiet Crypt', marker, { priority: mapLabelPriority('poi'), w: 80, h: 16 })],
    view,
    { obstacles: [marker, ...walls] },
  );
  expect(hidden).toEqual([]);

  const shown = placeMapLabels(
    [
      request('Quiet Crypt', marker, {
        priority: mapLabelPriority('poi', true),
        forced: true,
        w: 80,
        h: 16,
      }),
    ],
    view,
    { obstacles: [marker, ...walls] },
  );
  expect(shown).toHaveLength(1);
  expect(shown[0]?.id).toBe('Quiet Crypt');
});

test('forced labels are placed before optional ones of the same cluster', () => {
  const a = { x: 200, y: 200, w: 20, h: 20 };
  const b = { x: 200, y: 200, w: 20, h: 20 };
  const placed = placeMapLabels(
    [
      request('village', a, { priority: mapLabelPriority('village'), w: 80, h: 16 }),
      request('hovered-poi', b, {
        priority: mapLabelPriority('poi', true),
        forced: true,
        w: 80,
        h: 16,
      }),
    ],
    view,
    { obstacles: [a] },
  );
  expect(placed[0]?.id).toBe('hovered-poi');
  expect(placed[0]?.anchor).toBe('below');
});
