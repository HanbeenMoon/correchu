// The figure in the person's own posture with the plumb line, and thin dimension lines that say how far a part is from it.
import { LARGER, marks, measuredMove } from '../figure/measured.mjs';
import { showFigureWhenSized } from './parts.js';

const VIEWS = { front: { mirror: true, az: 0 }, back: { mirror: false, az: 180 }, side: { mirror: false, az: -90 } }; // from the front it works like a mirror: the person's right is on the right
const BELOW = { ear: 'shoulder', shoulder: 'hip' };
const mid = ([a, b]) => a.map((x, i) => (x + b[i]) / 2);

/**
 * moments: [{ pelvis_shift, trunk_shift, … }] in time order, values as recorded; the figure can stand at any of them and between two.
 * Returns { figure, moments(list), go(n, ms), at, view(name), larger(n), mark(list), poke, free }. mark: [{ part: 'ear'|'shoulder'|'hip', text, tilt }]:
 * from the plumb line to the middle of that part, or with tilt the line through both sides against the level. lean: the line up from the part below
 * against the vertical. to: where the line ends on the right, in CSS pixels of the canvas, for a number that stands beside the picture.
 */
export async function ownBody(canvas, { moments = [], at = Math.max(0, moments.length - 1), view = 'front', larger = LARGER, pad = [.1, .08, .1, .08], line = true, ...rest } = {}) {
  let list = moments, now = at, side = view, times = larger, marked = [], run = 0;
  const looks = () => ({ move: measuredMove(list, { side: side === 'side', larger: times }), mirror: VIEWS[side].mirror, az: VIEWS[side].az, lineAt: side === 'side' ? [0, 0, .03] : null }); // from the side the line goes through the ankle
  const figure = await showFigureWhenSized(canvas, { ...looks(), line, pad, over: draw, ...rest }); if (!figure) return null;
  figure.seek(now);

  function draw(ctx, cam, { move }) {
    if (!marked.length) return;
    const r = canvas.width / canvas.clientWidth, points = marks(move.body), foot = mid(points.ankle);
    ctx.save(); ctx.lineWidth = 1.4 * r; ctx.font = `650 ${15 * r}px "Pretendard Variable", sans-serif`; ctx.textBaseline = 'middle'; ctx.fillStyle = ctx.strokeStyle = getComputedStyle(canvas).color;
    for (const { part, text = '', tilt, lean, to } of marked) {
      const both = points[part].map((p) => cam.to(p)), [cx, cy] = cam.to(mid(points[part]));
      const stroke = (...ps) => { ctx.beginPath(); ps.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
      const thread = (x) => { if (!to) return; ctx.lineWidth = r; ctx.globalAlpha = .45; stroke([x, cy], [to * r, cy]); ctx.globalAlpha = 1; ctx.lineWidth = 1.4 * r; };
      if (tilt) { // the line through both sides, drawn out past the body, and the level it is held against
        const [a, b] = both[0][0] < both[1][0] ? both : [both[1], both[0]], k = (b[1] - a[1]) / (b[0] - a[0] || 1), out = 64 * r, x0 = a[0] - out, x1 = b[0] + out;
        stroke([x0, cy + k * (x0 - cx)], [x1, cy + k * (x1 - cx)]); ctx.setLineDash([3 * r, 5 * r]); stroke([x0, cy], [x1, cy]); ctx.setLineDash([]); ctx.fillText(text, x1 + 10 * r, cy + k * (x1 - cx));
      } else if (lean) { // the line through two parts, a little past the upper one, and the vertical it is held against
        const [bx, by] = cam.to(mid(points[BELOW[part]])), out = 1.32, top = by + (cy - by) * out;
        stroke([bx, by], [bx + (cx - bx) * out, top]); ctx.setLineDash([3 * r, 5 * r]); stroke([bx, by], [bx, top]); ctx.setLineDash([]); thread(Math.max(cx, bx));
      } else if (to) { // the same distance, and a thread on to the number
        const [px] = cam.to([foot[0], points[part][0][1], foot[2]]);
        for (const x of [px, cx]) stroke([x, cy - 8 * r], [x, cy + 8 * r]); stroke([px, cy], [cx, cy]); thread(Math.max(px, cx));
      } else { // plumb line -> middle of the part, with the number on the side it lies on
        const [px] = cam.to([foot[0], points[part][0][1], foot[2]]), way = cx >= px ? 1 : -1, hands = part === 'hip' ? ['hand_L', 'hand_R'].map((n) => way * cam.to(move.body.pos(n))[0] - 16 * r) : []; // the hands hang beside the hips
        const end = way * Math.max(...both.map(([x]) => way * x), ...hands) + way * 44 * r;
        for (const x of [px, cx]) stroke([x, cy - 7 * r], [x, cy + 7 * r]); stroke([px, cy], [end, cy]); ctx.textAlign = way > 0 ? 'left' : 'right'; ctx.fillText(text, end + way * 10 * r, cy); ctx.textAlign = 'left';
      }
    }
    ctx.restore();
  }

  const reload = () => { figure.set(looks()); figure.seek(now); };
  return {
    figure, get at() { return now; },
    moments(next, n = next.length - 1) { list = next; now = Math.max(0, n); reload(); },
    /** Glides to moment n, passing the moments between; n may lie between two. */
    go(n, ms = 0) {
      cancelAnimationFrame(run); const from = now, start = performance.now(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
      const step = (time) => { const k = ms ? Math.min(1, (time - start) / ms) : 1; now = from + (n - from) * (k * k * (3 - 2 * k)); figure.seek(now); if (k < 1) run = requestAnimationFrame(step); };
      step(start); if (Math.abs(n - from) > .5) figure.poke(14);
    },
    view(name) { side = name; reload(); }, larger(n) { times = n; reload(); }, mark(next) { marked = next; figure.refresh(); }, poke: (v) => figure.poke(v),
    free() { cancelAnimationFrame(run); figure.free(); },
  };
}
