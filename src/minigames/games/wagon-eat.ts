import { BERRY, CREAM, MOSS, WOOD, drawCenter } from '../helpers/draw';
import { createCampChore, type ChoreView } from './camp-chore';

/**
 * Take a bite. The spoon dips into the bowl and comes back up; take the bite
 * while it is down in the stew. Three good bites finish the bowl. Two empty
 * spoons, or the clock, and you push the bowl away. About 3 to 4 seconds when
 * it goes well, 7 at most.
 */
export const EAT_NEED = 3;
export const EAT_MISSES = 2;
export const EAT_LIMIT_SEC = 7;
export const EAT_CYCLE_SEC = 1.05;
/** Deepest dip is half way through the motion. */
export const EAT_WIN = { center: 0.5, width: 0.26 };

export const wagonEat = createCampChore({
  id: 'wagon_eat',
  name: 'Take a bite',
  activity: 'eat',
  prompt: 'Bite while the spoon is down in the bowl.',
  cycleSec: EAT_CYCLE_SEC,
  winCenter: EAT_WIN.center,
  winWidth: EAT_WIN.width,
  need: EAT_NEED,
  misses: EAT_MISSES,
  limitSec: EAT_LIMIT_SEC,
  speedUp: 1.1,
  narrow: 0.9,
  bed: 'bowl',
  cues: { hit: 'bite', miss: 'bite-miss', win: 'bite-win', fail: 'bite-fail' },
  winMessage: 'Warm and filling.',
  failMessage: 'An empty spoon. You set it down.',
  timeoutMessage: 'It went cold.',
  draw: drawBowl,
});

function drawBowl(ctx: CanvasRenderingContext2D, v: ChoreView): void {
  const cx = v.width / 2 - 20;
  const cy = v.height * 0.6;
  const rx = Math.min(120, v.width * 0.24, v.height * 0.28);
  const ry = rx * 0.32;
  // Table board.
  ctx.fillStyle = 'rgba(141, 90, 50, 0.35)';
  ctx.fillRect(cx - rx * 1.6, cy + rx * 0.46, rx * 3.2, 14);
  // Bowl.
  ctx.fillStyle = '#c99a63';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
  ctx.quadraticCurveTo(cx, cy + rx * 0.9, cx + rx, cy);
  ctx.fill();
  ctx.fillStyle = '#a97a47';
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.quadraticCurveTo(cx, cy + rx * 0.9, cx + rx, cy);
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
  ctx.fill();
  // Stew level drops with each bite.
  const level = 1 - v.progress * 0.75;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.94, ry * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = v.hot ? '#d9803f' : '#c46a32';
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy + (1 - level) * ry * 0.4,
    rx * 0.88 * (0.55 + 0.45 * level),
    ry * 0.7 * (0.55 + 0.45 * level),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.strokeStyle = WOOD;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Spoon: depth follows the motion. 0 up at the mouth, 1 down in the bowl.
  const depth = (1 - Math.cos(v.phase * Math.PI * 2)) / 2;
  const tipX = cx + rx * 0.25;
  const topY = cy - rx * 1.25;
  const tipY = topY + (cy - topY) * depth;
  ctx.strokeStyle = '#8e8a84';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX + rx * 0.8, tipY - rx * 0.6);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#b5b0a8';
  ctx.beginPath();
  ctx.ellipse(tipX, tipY, 14, 8, -0.5, 0, Math.PI * 2);
  ctx.fill();
  if (v.sinceHit < 0.4 && depth < 0.7) {
    ctx.fillStyle = '#c46a32';
    ctx.beginPath();
    ctx.ellipse(tipX, tipY - 2, 9, 5, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Depth gauge on the right, with the bowl window.
  const gx = v.width - 64;
  const gTop = v.height * 0.26;
  const gH = v.height * 0.46;
  ctx.fillStyle = 'rgba(141, 90, 50, 0.22)';
  ctx.fillRect(gx, gTop, 16, gH);
  const half = (EAT_WIN.width * Math.pow(0.9, v.hits)) / 2;
  const minDepth = (1 - Math.cos((0.5 - half) * Math.PI * 2)) / 2;
  ctx.fillStyle = v.hot ? '#8fd18a' : MOSS;
  ctx.fillRect(gx, gTop + gH * minDepth, 16, gH * (1 - minDepth));
  ctx.fillStyle = BERRY;
  ctx.fillRect(gx - 5, gTop + gH * depth - 3, 26, 6);
  if (v.sinceMiss < 0.35) drawCenter(ctx, 'clink', tipX + 30, tipY - 20, 16, BERRY);
}
