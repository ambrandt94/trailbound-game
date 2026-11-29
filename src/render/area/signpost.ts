/**
 * Town role signposts. The board is painted in whole texels and sized from
 * that image, so the label is never clipped and the mesh does not stretch a
 * texel. Both faces use the same upright image; the back plane is turned
 * around yaw only, which keeps the letters reading left to right.
 */

export const SIGN_PIXELS_PER_METER = 96;
export const SIGN_INK = [26, 14, 8, 255] as const;
export const SIGN_BOARD = [255, 228, 176, 255] as const;
export const SIGN_FRAME = [92, 48, 24, 255] as const;
/** Row 0 of the image is the top of the board. DataTexture needs this flip. */
export const SIGN_FLIP_Y = true;

const SCALE = 4;
const GAP = 1;
const PAD = 2;
const FRAME = 2;
const LINE_GAP = 2;
const MAX_LINE = 14;
const PLANK_M = 0.22;
const POST = { width: 0.36, depth: 0.22, height: 1.36 };
const SEAT_M = 0.02;
const FACE_GAP_M = 0.012;

const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  a: ['00000', '00000', '01110', '00001', '01111', '10001', '01111'],
  b: ['10000', '10000', '11110', '10001', '10001', '10001', '11110'],
  c: ['00000', '00000', '01110', '10000', '10000', '10000', '01110'],
  d: ['00001', '00001', '01111', '10001', '10001', '10001', '01111'],
  e: ['00000', '00000', '01110', '10001', '11111', '10000', '01110'],
  f: ['00110', '01001', '01000', '11100', '01000', '01000', '01000'],
  g: ['00000', '01111', '10001', '10001', '01111', '00001', '01110'],
  h: ['10000', '10000', '11110', '10001', '10001', '10001', '10001'],
  i: ['00100', '00000', '01100', '00100', '00100', '00100', '01110'],
  j: ['00010', '00000', '00110', '00010', '00010', '10010', '01100'],
  k: ['10000', '10000', '10010', '10100', '11000', '10100', '10010'],
  l: ['01100', '00100', '00100', '00100', '00100', '00100', '01110'],
  m: ['00000', '00000', '11010', '10101', '10101', '10001', '10001'],
  n: ['00000', '00000', '11110', '10001', '10001', '10001', '10001'],
  o: ['00000', '00000', '01110', '10001', '10001', '10001', '01110'],
  p: ['00000', '00000', '11110', '10001', '11110', '10000', '10000'],
  q: ['00000', '00000', '01111', '10001', '01111', '00001', '00001'],
  r: ['00000', '00000', '10110', '11001', '10000', '10000', '10000'],
  s: ['00000', '00000', '01111', '10000', '01110', '00001', '11110'],
  t: ['01000', '01000', '11100', '01000', '01000', '01001', '00110'],
  u: ['00000', '00000', '10001', '10001', '10001', '10011', '01101'],
  v: ['00000', '00000', '10001', '10001', '10001', '01010', '00100'],
  w: ['00000', '00000', '10001', '10001', '10101', '10101', '01010'],
  x: ['00000', '00000', '10001', '01010', '00100', '01010', '10001'],
  y: ['00000', '00000', '10001', '10001', '01111', '00001', '01110'],
  z: ['00000', '00000', '11111', '00010', '00100', '01000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
  "'": ['110', '110', '100', '000', '000', '000', '000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
};

const UNKNOWN = ['11111', '10001', '10001', '10001', '10001', '10001', '11111'];

export function signGlyphRows(ch: string): string[] {
  return FONT[ch] ?? UNKNOWN;
}

export interface SignGlyph {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SignPaint {
  text: string;
  lines: string[];
  texW: number;
  texH: number;
  rgba: Uint8ClampedArray;
  glyphs: SignGlyph[];
  pixelsPerMeter: number;
}

export interface SignBoard {
  width: number;
  height: number;
  depth: number;
}

export interface SignFace {
  side: 'front' | 'back';
  localX: number;
  localY: number;
  localZ: number;
  yaw: number;
}

export interface SignAssembly {
  post: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    width: number;
    height: number;
    depth: number;
  };
  board: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    width: number;
    height: number;
    depth: number;
  };
  faces: SignFace[];
  seat: number;
}

function normalizeLabel(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  return trimmed || '?';
}

function wrapLabel(text: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (!line) {
      line = word;
      continue;
    }
    if (line.length + 1 + word.length <= MAX_LINE) line = `${line} ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ['?'];
}

function measureLine(line: string): {
  glyphs: { ch: string; x: number; w: number }[];
  width: number;
} {
  const glyphs: { ch: string; x: number; w: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '?';
    const w = signGlyphRows(ch)[0]?.length ?? 5;
    if (ch !== ' ') glyphs.push({ ch, x: cursor, w });
    cursor += w;
    if (i < line.length - 1) cursor += GAP;
  }
  return { glyphs, width: cursor };
}

function paintBlock(
  rgba: Uint8ClampedArray,
  texW: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: readonly [number, number, number, number],
): void {
  const x1 = Math.max(0, x);
  const y1 = Math.max(0, y);
  const x2 = Math.min(texW, x + w);
  const y2 = Math.min(rgba.length / 4 / texW, y + h);
  for (let yy = y1; yy < y2; yy++) {
    for (let xx = x1; xx < x2; xx++) {
      const i = (yy * texW + xx) * 4;
      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = color[3];
    }
  }
}

export function paintSign(text: string): SignPaint {
  const label = normalizeLabel(text);
  const lines = wrapLabel(label);
  const measured = lines.map(measureLine);
  const contentW = Math.max(...measured.map((line) => line.width), 1);
  const contentH = lines.length * 7 + Math.max(0, lines.length - 1) * LINE_GAP;
  const texW = (contentW + PAD * 2 + FRAME * 2) * SCALE;
  const texH = (contentH + PAD * 2 + FRAME * 2) * SCALE;
  const rgba = new Uint8ClampedArray(texW * texH * 4);
  paintBlock(rgba, texW, 0, 0, texW, texH, SIGN_FRAME);
  paintBlock(
    rgba,
    texW,
    FRAME * SCALE,
    FRAME * SCALE,
    texW - FRAME * 2 * SCALE,
    texH - FRAME * 2 * SCALE,
    SIGN_BOARD,
  );

  const glyphs: SignGlyph[] = [];
  let yFont = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = measured[li] ?? { glyphs: [], width: 0 };
    const xShift = Math.floor((contentW - line.width) / 2);
    for (const glyph of line.glyphs) {
      const rows = signGlyphRows(glyph.ch);
      const gx = (FRAME + PAD + xShift + glyph.x) * SCALE;
      const gy = (FRAME + PAD + yFont) * SCALE;
      glyphs.push({ ch: glyph.ch, x: gx, y: gy, w: glyph.w * SCALE, h: rows.length * SCALE });
      for (let row = 0; row < rows.length; row++) {
        const bits = rows[row] ?? '';
        for (let col = 0; col < bits.length; col++) {
          if (bits[col] !== '1') continue;
          paintBlock(rgba, texW, gx + col * SCALE, gy + row * SCALE, SCALE, SCALE, SIGN_INK);
        }
      }
    }
    yFont += 7 + LINE_GAP;
  }

  return {
    text: label,
    lines,
    texW,
    texH,
    rgba,
    glyphs,
    pixelsPerMeter: SIGN_PIXELS_PER_METER,
  };
}

export function signBoard(paint: SignPaint): SignBoard {
  return {
    width: paint.texW / paint.pixelsPerMeter,
    height: paint.texH / paint.pixelsPerMeter,
    depth: PLANK_M,
  };
}

/** Low U sits on the viewer's left after the face's yaw, so the word is not mirrored. */
export function labelReadsLeftToRight(face: SignFace): boolean {
  const cos = Math.cos(face.yaw);
  const sin = Math.sin(face.yaw);
  const lowUX = -cos;
  const lowUZ = sin;
  const rightX = cos;
  const rightZ = -sin;
  return lowUX * rightX + lowUZ * rightZ < 0;
}

export function assembleSign(
  ground: { x: number; y: number; z: number },
  yaw: number,
  paint: SignPaint,
): SignAssembly {
  const board = signBoard(paint);
  const gap = board.depth / 2 + FACE_GAP_M;
  return {
    seat: SEAT_M,
    post: {
      x: ground.x,
      y: ground.y + POST.height / 2,
      z: ground.z,
      yaw,
      width: POST.width,
      height: POST.height,
      depth: POST.depth,
    },
    board: {
      x: ground.x,
      y: ground.y + POST.height + board.height / 2 - SEAT_M,
      z: ground.z,
      yaw,
      pitch: 0,
      roll: 0,
      width: board.width,
      height: board.height,
      depth: board.depth,
    },
    faces: [
      { side: 'front', localX: 0, localY: 0, localZ: gap, yaw: 0 },
      { side: 'back', localX: 0, localY: 0, localZ: -gap, yaw: Math.PI },
    ],
  };
}
