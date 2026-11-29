import { expect, test } from 'vitest';
import {
  SIGN_BOARD,
  SIGN_FRAME,
  SIGN_INK,
  SIGN_PIXELS_PER_METER,
  assembleSign,
  labelReadsLeftToRight,
  paintSign,
  signBoard,
  signGlyphRows,
} from '../../src/render/area/signpost';

function pixel(paint: ReturnType<typeof paintSign>, x: number, y: number): number[] {
  const i = (y * paint.texW + x) * 4;
  return [paint.rgba[i]!, paint.rgba[i + 1]!, paint.rgba[i + 2]!, paint.rgba[i + 3]!];
}

test('barracks keeps every letter inside the board, unmirrored', () => {
  const paint = paintSign('barracks');
  expect(paint.lines).toEqual(['barracks']);
  expect(paint.glyphs.map((glyph) => glyph.ch).join('')).toBe('barracks');
  const scale = paint.glyphs[0]!.w / signGlyphRows('b')[0]!.length;
  expect(scale).toBeGreaterThan(1);
  expect(Number.isInteger(scale)).toBe(true);

  for (const glyph of paint.glyphs) {
    expect(glyph.x).toBeGreaterThanOrEqual(0);
    expect(glyph.y).toBeGreaterThanOrEqual(0);
    expect(glyph.x + glyph.w).toBeLessThanOrEqual(paint.texW);
    expect(glyph.y + glyph.h).toBeLessThanOrEqual(paint.texH);
    const rows = signGlyphRows(glyph.ch);
    for (let row = 0; row < rows.length; row++) {
      const bits = rows[row]!;
      for (let col = 0; col < bits.length; col++) {
        const x = glyph.x + col * scale;
        const y = glyph.y + row * scale;
        const ink = bits[col] === '1';
        expect(pixel(paint, x, y)).toEqual(ink ? [...SIGN_INK] : [...SIGN_BOARD]);
        expect(pixel(paint, x + scale - 1, y + scale - 1)).toEqual(
          ink ? [...SIGN_INK] : [...SIGN_BOARD],
        );
      }
    }
  }

  const stem = signGlyphRows('b');
  const left = stem.reduce((sum, row) => sum + (row[0] === '1' ? 1 : 0), 0);
  const right = stem.reduce((sum, row) => sum + (row[row.length - 1] === '1' ? 1 : 0), 0);
  expect(left).toBeGreaterThan(right);
});

test('the board matches the texture aspect at one pixel density', () => {
  const short = paintSign('Inn');
  const wide = paintSign('barracks');
  for (const paint of [short, wide]) {
    const board = signBoard(paint);
    expect(board.width / paint.texW).toBeCloseTo(1 / SIGN_PIXELS_PER_METER);
    expect(board.height / paint.texH).toBeCloseTo(1 / SIGN_PIXELS_PER_METER);
    expect(board.width / board.height).toBeCloseTo(paint.texW / paint.texH);
    expect(paint.texW % 1).toBe(0);
    expect(paint.texH % 1).toBe(0);
  }
  expect(short.pixelsPerMeter).toBe(wide.pixelsPerMeter);
  expect(wide.texW).toBeGreaterThan(short.texW);
  expect(wide.texH).toBe(short.texH);
});

test('a long label wraps instead of clipping', () => {
  const paint = paintSign('Town hall and the long northern market');
  expect(paint.lines.length).toBeGreaterThan(1);
  expect(paint.glyphs.map((glyph) => glyph.ch).join('')).toBe('Townhallandthelongnorthernmarket');
  for (const glyph of paint.glyphs) {
    expect(glyph.x).toBeGreaterThanOrEqual(0);
    expect(glyph.x + glyph.w).toBeLessThanOrEqual(paint.texW);
    expect(glyph.y + glyph.h).toBeLessThanOrEqual(paint.texH);
  }
  const oneLine = paintSign('Inn');
  expect(paint.texH).toBeGreaterThan(oneLine.texH);
  expect(signBoard(paint).height / paint.texH).toBeCloseTo(signBoard(oneLine).width / oneLine.texW);
});

test('ink is darker than the board and the frame stays on the rim', () => {
  const paint = paintSign('Barracks');
  expect(pixel(paint, 0, 0)).toEqual([...SIGN_FRAME]);
  expect(pixel(paint, paint.texW - 1, paint.texH - 1)).toEqual([...SIGN_FRAME]);
  const ink = SIGN_INK[0]! + SIGN_INK[1]! + SIGN_INK[2]!;
  const board = SIGN_BOARD[0]! + SIGN_BOARD[1]! + SIGN_BOARD[2]!;
  expect(board).toBeGreaterThan(ink * 8);
});

test('the board sits square on the post and both faces read left to right', () => {
  const paint = paintSign('barracks');
  const board = signBoard(paint);
  const yaw = 1.15;
  const sign = assembleSign({ x: 4, y: 1, z: -2 }, yaw, paint);
  expect(sign.board.pitch).toBe(0);
  expect(sign.board.roll).toBe(0);
  expect(sign.board.yaw).toBe(yaw);
  expect(sign.post.yaw).toBe(yaw);
  expect(sign.board.x).toBe(sign.post.x);
  expect(sign.board.z).toBe(sign.post.z);
  expect(sign.board.y - board.height / 2).toBeCloseTo(
    sign.post.y + sign.post.height / 2 - sign.seat,
  );
  expect(sign.post.depth).toBeLessThanOrEqual(board.depth);
  expect(sign.faces.map((face) => face.side)).toEqual(['front', 'back']);
  for (const face of sign.faces) {
    expect(labelReadsLeftToRight(face)).toBe(true);
    expect(Math.abs(face.localX)).toBe(0);
    expect(Math.abs(face.localY)).toBe(0);
    expect(Math.abs(face.localZ)).toBeGreaterThan(board.depth / 2);
  }
  const front = sign.faces[0]!;
  const back = sign.faces[1]!;
  expect(front.localZ).toBeGreaterThan(0);
  expect(back.localZ).toBeLessThan(0);
  expect(back.yaw - front.yaw).toBeCloseTo(Math.PI);
});
