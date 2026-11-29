import {
  FrontSide,
  NearestFilter,
  type BoxGeometry,
  type Mesh,
  type MeshBasicMaterial,
  type PlaneGeometry,
} from 'three';
import { expect, test } from 'vitest';
import {
  SIGN_FRAME,
  SIGN_INK,
  SIGN_PAPER,
  SIGN_PX_PER_METER,
  createTownSign,
  paintTownSign,
  townSignGlyph,
  townSignGlyphOrigin,
  townSignYaw,
} from '../../src/render/area/town-sign';

const B = ['11110', '10001', '10001', '11110', '10001', '10001', '11110'];
const S = ['01111', '10000', '10000', '01110', '00001', '00001', '11110'];

function expectGlyphInside(
  label: string,
  line: number,
  index: number,
  rows: readonly string[],
): void {
  const painted = paintTownSign(label);
  const origin = townSignGlyphOrigin(painted.layout, line, index);
  const scale = painted.layout.scale;
  for (let row = 0; row < rows.length; row++) {
    const bits = rows[row] ?? '';
    for (let col = 0; col < bits.length; col++) {
      if (bits[col] !== '1') continue;
      const x = origin.x + col * scale;
      const y = origin.y + row * scale;
      expect(x, `${label} glyph ${index} col ${col}`).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + scale).toBeLessThanOrEqual(painted.layout.widthPx);
      expect(y + scale).toBeLessThanOrEqual(painted.layout.heightPx);
      const pixel = (y * painted.layout.widthPx + x) * 4;
      expect(painted.pixels[pixel]).toBe(SIGN_INK[0]);
      expect(painted.pixels[pixel + 1]).toBe(SIGN_INK[1]);
      expect(painted.pixels[pixel + 2]).toBe(SIGN_INK[2]);
    }
  }
}

test('Barracks keeps the B and the S on the board', () => {
  expect(townSignGlyph('B')).toEqual(B);
  expect(townSignGlyph('S')).toEqual(S);
  const painted = paintTownSign('Barracks');
  expect(painted.layout.text).toBe('BARRACKS');
  expect(painted.layout.lines).toEqual(['BARRACKS']);
  expect(painted.layout.widthPx).toBeGreaterThan(64);
  expectGlyphInside('Barracks', 0, 0, B);
  expectGlyphInside('barracks', 0, 7, S);
});

test('longer labels stay whole, wrapping only on spaces', () => {
  for (const label of ['Wagonwright', 'Town hall', "Chief's hall", 'Fighting pit', 'Guard post']) {
    const painted = paintTownSign(label);
    const flat = painted.layout.lines.join(' ');
    expect(flat).toBe(label.toUpperCase());
    painted.layout.lines.forEach((line, lineIndex) => {
      for (let index = 0; index < line.length; index++) {
        const glyph = townSignGlyph(line[index] ?? '');
        if (!glyph) continue;
        expectGlyphInside(label, lineIndex, index, glyph);
      }
    });
  }
  const wrapped = paintTownSign('Guildhall of the northern march');
  expect(wrapped.layout.lines.length).toBeGreaterThan(1);
  expect(wrapped.layout.lines.join(' ')).toBe('GUILDHALL OF THE NORTHERN MARCH');
  expect(wrapped.layout.lines.every((line) => line.length <= 14)).toBe(true);
});

test('the board is high contrast paper with a wood frame', () => {
  const painted = paintTownSign('Inn');
  const frame = 0;
  expect(painted.pixels[frame]).toBe(SIGN_FRAME[0]);
  const inset = painted.layout.scale;
  const paper = (inset * painted.layout.widthPx + inset) * 4;
  expect(painted.pixels[paper]).toBe(SIGN_PAPER[0]);
  expect(painted.pixels[paper + 1]).toBe(SIGN_PAPER[1]);
  expect(SIGN_PAPER[0]! - SIGN_INK[0]!).toBeGreaterThan(180);
});

test('the board sits centred on the post and the pixels are square', () => {
  const sign = createTownSign('Barracks');
  const post = sign.getObjectByName('sign-post') as Mesh;
  const board = sign.getObjectByName('sign-board') as Mesh;
  const front = sign.getObjectByName('sign-face-front') as Mesh;
  const back = sign.getObjectByName('sign-face-back') as Mesh;
  const postGeo = post.geometry as BoxGeometry;
  const boardGeo = board.geometry as BoxGeometry;
  const postHeight = postGeo.parameters.height;
  const boardHeight = boardGeo.parameters.height;
  const boardDepth = boardGeo.parameters.depth;
  expect(post.position.x).toBe(0);
  expect(post.position.z).toBe(0);
  expect(board.position.x).toBe(0);
  expect(board.position.z).toBe(0);
  expect(board.position.y - boardHeight / 2).toBeCloseTo(post.position.y + postHeight / 2, 6);
  expect(sign.rotation.x).toBe(0);
  expect(sign.rotation.z).toBe(0);
  expect(front.rotation.x).toBe(0);
  expect(front.rotation.z).toBe(0);
  expect(back.rotation.x).toBe(0);
  expect(back.rotation.z).toBe(0);
  expect(back.rotation.y).toBeCloseTo(Math.PI, 6);
  expect(front.position.y).toBeCloseTo(board.position.y, 6);
  expect(back.position.y).toBeCloseTo(board.position.y, 6);
  expect(front.position.x).toBe(0);
  expect(back.position.x).toBe(0);
  expect(front.position.z).toBeCloseTo(boardDepth / 2 + 0.01, 6);
  expect(back.position.z).toBeCloseTo(-(boardDepth / 2 + 0.01), 6);

  const frontMat = front.material as MeshBasicMaterial;
  const backMat = back.material as MeshBasicMaterial;
  expect(frontMat.side).toBe(FrontSide);
  expect(backMat.side).toBe(FrontSide);
  expect(backMat.map).toBe(frontMat.map);
  const map = frontMat.map;
  expect(map).toBeTruthy();
  expect(map?.magFilter).toBe(NearestFilter);
  expect(map?.minFilter).toBe(NearestFilter);
  expect(map?.generateMipmaps).toBe(false);
  expect(map?.flipY).toBe(true);
  const image = map?.image as { width: number; height: number };
  const face = front.geometry as PlaneGeometry;
  expect(image.width / image.height).toBeCloseTo(face.parameters.width / face.parameters.height, 5);
  expect(image.width / face.parameters.width).toBeCloseTo(SIGN_PX_PER_METER, 5);
  expect(image.height / face.parameters.height).toBeCloseTo(SIGN_PX_PER_METER, 5);
});

test('sign facing is yaw only', () => {
  expect(townSignYaw(90)).toBeCloseTo(Math.PI / 2, 6);
  expect(townSignYaw(0)).toBe(0);
  expect(townSignYaw(undefined)).toBe(0);
  expect(townSignYaw(Number.NaN)).toBe(0);
  const sign = createTownSign('Market');
  expect(sign.rotation.x).toBe(0);
  expect(sign.rotation.z).toBe(0);
});
