import { BERRY, MOSS, WOOD_DARK, drawCenter } from '../helpers/draw';
import { createCampChore, type ChoreView } from './camp-chore';

/**
 * Stir the stew. The spoon circles the pot; stir as it crosses the front.
 * Three clean stirs serve the meal. Two knocks on the rim, or the clock, and
 * the pot scorches. About 3 to 5 seconds when it goes well, 8 at most.
 */
export const COOK_NEED = 3;
export const COOK_MISSES = 2;
export const COOK_LIMIT_SEC = 8;
export const COOK_CYCLE_SEC = 1.2;
/** Front of the pot is half way round. */
export const COOK_WIN = { center: 0.5, width: 0.26 };

export const wagonCook = createCampChore({
  id: 'wagon_cook',
  name: 'Stir the stew',
  activity: 'cook',
  prompt: 'Stir as the spoon sweeps across the front of the pot.',
  cycleSec: COOK_CYCLE_SEC,
  winCenter: COOK_WIN.center,
  winWidth: COOK_WIN.width,
  need: COOK_NEED,
  misses: COOK_MISSES,
  limitSec: COOK_LIMIT_SEC,
  speedUp: 1.12,
  narrow: 0.88,
  bed: 'stew',
  cues: { hit: 'stir', miss: 'stir-miss', win: 'stir-win', fail: 'stir-fail' },
  winMessage: 'The stew settles into a simmer.',
  failMessage: 'A burnt hiss from the bottom.',
  timeoutMessage: 'It caught on the bottom.',
  draw: drawStew,
});

function drawStew(ctx: CanvasRenderingContext2D, v: ChoreView): void {
  const cx = v.width / 2;
  const cy = v.height * 0.52;
  const rx = Math.min(130, v.width * 0.26, v.height * 0.28);
  const ry = rx * 0.34;
  const t = performance.now() / 1000;
  // Fire under the pot.
  for (let i = 0; i < 5; i++) {
    const fx = cx - rx * 0.6 + (i * rx * 1.2) / 4;
    const flick = Math.sin(t * 9 + i * 1.7) * 6;
    ctx.fillStyle = i % 2 ? '#e8892e' : '#f2b441';
    ctx.beginPath();
    ctx.moveTo(fx - 12, cy + rx * 0.92);
    ctx.quadraticCurveTo(fx, cy + rx * 0.52 + flick, fx + 12, cy + rx * 0.92);
    ctx.fill();
  }
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(cx - rx * 0.8, cy + rx * 0.9, rx * 1.6, 10);
  // Pot body.
  ctx.fillStyle = '#3d3a37';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(cx - rx * 0.86, cy + rx * 0.62);
  ctx.quadraticCurveTo(cx, cy + rx * 0.95, cx + rx * 0.86, cy + rx * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.quadraticCurveTo(cx - rx * 1.02, cy + rx * 0.5, cx - rx * 0.86, cy + rx * 0.62);
  ctx.lineTo(cx + rx * 0.86, cy + rx * 0.62);
  ctx.quadraticCurveTo(cx + rx * 1.02, cy + rx * 0.5, cx + rx, cy);
  ctx.fill();
  // Stew surface: thickens and darkens with each clean stir.
  const thick = v.progress;
  const r = Math.round(196 - thick * 40);
  const gch = Math.round(110 - thick * 30);
  ctx.fillStyle = v.over === 'fail' ? '#5a3a24' : `rgb(${r}, ${gch}, 50)`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.92, ry * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  // Bubbles.
  ctx.fillStyle = 'rgba(255, 220, 160, 0.55)';
  for (let i = 0; i < 6; i++) {
    const a = t * (0.7 + i * 0.13) + i * 2.1;
    const bx = cx + Math.cos(a) * rx * 0.6 * ((i % 3) / 3 + 0.3);
    const by = cy + Math.sin(a) * ry * 0.5;
    const br = 2 + ((Math.sin(t * 4 + i) + 1) / 2) * 3;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  // Rim.
  ctx.strokeStyle = '#5b5752';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  // The front window, drawn on the rim. Phase 0 is the back, 0.5 the front.
  const span = Math.PI * 2 * winWidthFrom(v);
  const front = Math.PI / 2;
  ctx.strokeStyle = v.hot ? '#8fd18a' : MOSS;
  ctx.lineWidth = v.hot ? 9 : 7;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, front - span / 2, front + span / 2);
  ctx.stroke();
  // Spoon: handle from the stirring point up and out of the pot.
  const angle = v.phase * Math.PI * 2 - Math.PI / 2;
  const sx = cx + Math.cos(angle) * rx * 0.72;
  const sy = cy + Math.sin(angle) * ry * 0.72;
  const settle = Math.max(0, 1 - v.sinceHit * 4);
  ctx.strokeStyle = '#b07a43';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + (sx - cx) * 0.25, sy - rx * 1.05 - settle * 6);
  ctx.stroke();
  ctx.fillStyle = '#9a6a3a';
  ctx.beginPath();
  ctx.ellipse(sx, sy, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
  // Steam.
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const x0 = cx - rx * 0.4 + i * rx * 0.4;
    const off = (t * 30 + i * 20) % 40;
    ctx.beginPath();
    ctx.moveTo(x0, cy - ry - off);
    ctx.quadraticCurveTo(x0 + 10, cy - ry - 18 - off, x0, cy - ry - 34 - off);
    ctx.stroke();
  }
  if (v.sinceMiss < 0.35) {
    drawCenter(ctx, 'clack', sx, sy - 26, 16, BERRY);
  }
}

/** The engine narrows the window as stirs land; mirror it for the drawing. */
function winWidthFrom(v: ChoreView): number {
  return COOK_WIN.width * Math.pow(0.88, v.hits);
}
