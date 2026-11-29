/**
 * Role signs beside a town door.
 *
 * The board is a thick plank centred on its post, sized to the label, and
 * painted on both faces with the same upright bitmap. Pitch is left at zero:
 * the caller turns the group on yaw so it faces the door's approach.
 */
import {
  BoxGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';

export const SIGN_PX_PER_METER = 56;
export const SIGN_INK = [36, 22, 12, 255] as const;
export const SIGN_PAPER = [244, 226, 196, 255] as const;
export const SIGN_FRAME = [92, 51, 24, 255] as const;

const SCALE = 3;
const PAD_GLYPHS = 2;
const MAX_LINE = 14;
const POST_HEIGHT = 1.42;
const POST_WIDTH = 0.24;
const BOARD_DEPTH = 0.14;
const FACE_GAP = 0.01;

/** 5×7 glyphs. Bit 0 of each row string is the left pixel. */
const GLYPHS: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10001', '11111'],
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
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export interface TownSignLayout {
  text: string;
  lines: readonly string[];
  widthPx: number;
  heightPx: number;
  scale: number;
  padPx: number;
  glyphPx: number;
  gapPx: number;
  linePx: number;
  lineGapPx: number;
}

export interface PaintedTownSign {
  layout: TownSignLayout;
  pixels: Uint8Array;
}

const textures = new Map<string, DataTexture>();

export function townSignGlyph(char: string): readonly string[] | undefined {
  return GLYPHS[char];
}

export function townSignYaw(yawDeg: number | null | undefined): number {
  if (typeof yawDeg !== 'number' || !Number.isFinite(yawDeg)) return 0;
  return (yawDeg * Math.PI) / 180;
}

function paintChar(char: string): string {
  const upper = char.toUpperCase();
  return GLYPHS[upper] ? upper : '?';
}

function wrapLabel(text: string): string[] {
  const words = text.trim().replace(/\s+/g, ' ').toUpperCase().split(' ').filter(Boolean);
  if (words.length === 0) return ['?'];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const painted = [...word].map((char) => paintChar(char)).join('');
    if (!line) {
      line = painted;
      continue;
    }
    const next = `${line} ${painted}`;
    if (next.length <= MAX_LINE) line = next;
    else {
      lines.push(line);
      line = painted;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function lineWidthPx(line: string, glyphPx: number, gapPx: number): number {
  if (line.length === 0) return 0;
  return line.length * glyphPx + (line.length - 1) * gapPx;
}

export function townSignLayout(text: string): TownSignLayout {
  const lines = wrapLabel(text);
  const glyphPx = 5 * SCALE;
  const gapPx = SCALE;
  const linePx = 7 * SCALE;
  const lineGapPx = 2 * SCALE;
  const padPx = PAD_GLYPHS * SCALE;
  const contentWidth = Math.max(...lines.map((line) => lineWidthPx(line, glyphPx, gapPx)));
  const contentHeight = lines.length * linePx + (lines.length - 1) * lineGapPx;
  return {
    text: lines.join(' '),
    lines,
    widthPx: padPx * 2 + contentWidth,
    heightPx: padPx * 2 + contentHeight,
    scale: SCALE,
    padPx,
    glyphPx,
    gapPx,
    linePx,
    lineGapPx,
  };
}

export function townSignGlyphOrigin(
  layout: TownSignLayout,
  lineIndex: number,
  charIndex: number,
): { x: number; y: number } {
  const line = layout.lines[lineIndex] ?? '';
  const contentWidth = layout.widthPx - layout.padPx * 2;
  const used = lineWidthPx(line, layout.glyphPx, layout.gapPx);
  return {
    x: layout.padPx + (contentWidth - used) / 2 + charIndex * (layout.glyphPx + layout.gapPx),
    y: layout.padPx + lineIndex * (layout.linePx + layout.lineGapPx),
  };
}

function fillRect(
  pixels: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  color: readonly [number, number, number, number],
): void {
  const x1 = x0 + w;
  const y1 = y0 + h;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      pixels[i] = color[0];
      pixels[i + 1] = color[1];
      pixels[i + 2] = color[2];
      pixels[i + 3] = color[3];
    }
  }
}

function stampGlyph(
  pixels: Uint8Array,
  width: number,
  originX: number,
  originY: number,
  rows: readonly string[],
  scale: number,
): void {
  for (let row = 0; row < rows.length; row++) {
    const bits = rows[row] ?? '';
    for (let col = 0; col < bits.length; col++) {
      if (bits[col] !== '1') continue;
      fillRect(pixels, width, originX + col * scale, originY + row * scale, scale, scale, SIGN_INK);
    }
  }
}

export function paintTownSign(text: string): PaintedTownSign {
  const layout = townSignLayout(text);
  const pixels = new Uint8Array(layout.widthPx * layout.heightPx * 4);
  fillRect(pixels, layout.widthPx, 0, 0, layout.widthPx, layout.heightPx, SIGN_PAPER);
  const border = layout.scale;
  fillRect(pixels, layout.widthPx, 0, 0, layout.widthPx, border, SIGN_FRAME);
  fillRect(pixels, layout.widthPx, 0, layout.heightPx - border, layout.widthPx, border, SIGN_FRAME);
  fillRect(pixels, layout.widthPx, 0, 0, border, layout.heightPx, SIGN_FRAME);
  fillRect(pixels, layout.widthPx, layout.widthPx - border, 0, border, layout.heightPx, SIGN_FRAME);
  layout.lines.forEach((line, lineIndex) => {
    for (let index = 0; index < line.length; index++) {
      const glyph = GLYPHS[line[index] ?? ''];
      if (!glyph) continue;
      const origin = townSignGlyphOrigin(layout, lineIndex, index);
      stampGlyph(pixels, layout.widthPx, origin.x, origin.y, glyph, layout.scale);
    }
  });
  return { layout, pixels };
}

function signTexture(painted: PaintedTownSign): DataTexture {
  const cached = textures.get(painted.layout.text);
  if (cached) return cached;
  const tex = new DataTexture(
    painted.pixels,
    painted.layout.widthPx,
    painted.layout.heightPx,
    RGBAFormat,
    UnsignedByteType,
  );
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = true;
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  textures.set(painted.layout.text, tex);
  return tex;
}

/** Chunky plank on a post. Both faces share one unmirrored texture. */
export function createTownSign(label: string): Group {
  const painted = paintTownSign(label);
  const worldW = painted.layout.widthPx / SIGN_PX_PER_METER;
  const worldH = painted.layout.heightPx / SIGN_PX_PER_METER;
  const group = new Group();
  group.name = 'town-sign';
  group.userData.signLabel = painted.layout.text;

  const wood = new MeshLambertMaterial({ color: 0x6b4423 });
  const post = new Mesh(new BoxGeometry(POST_WIDTH, POST_HEIGHT, POST_WIDTH), wood);
  post.name = 'sign-post';
  post.position.set(0, POST_HEIGHT / 2, 0);
  post.castShadow = true;
  post.receiveShadow = true;

  const board = new Mesh(new BoxGeometry(worldW, worldH, BOARD_DEPTH), wood);
  board.name = 'sign-board';
  board.position.set(0, POST_HEIGHT + worldH / 2, 0);
  board.castShadow = true;
  board.receiveShadow = true;

  const faceMat = new MeshBasicMaterial({
    map: signTexture(painted),
    side: FrontSide,
    toneMapped: false,
  });
  const faceGeo = new PlaneGeometry(worldW, worldH);
  const front = new Mesh(faceGeo, faceMat);
  front.name = 'sign-face-front';
  front.position.set(0, board.position.y, BOARD_DEPTH / 2 + FACE_GAP);
  const back = new Mesh(faceGeo, faceMat);
  back.name = 'sign-face-back';
  back.position.set(0, board.position.y, -(BOARD_DEPTH / 2 + FACE_GAP));
  back.rotation.y = Math.PI;

  group.add(post, board, front, back);
  return group;
}
