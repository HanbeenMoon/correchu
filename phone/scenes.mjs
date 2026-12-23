// The pictures of what the phone is for, shared by the Mac screen and the phone page. They are movements of the figure with a phone in them.
import { t } from '../shared/i18n.mjs';
import { MOVES } from '../web/figure/moves/index.mjs';

const still = (data, more) => ({ ...data, focus: [], wrong: null, ...more });
const beside = [1.42, .93, .05];
const long = { poses: { up: { from: 'stand', neck: { nod: 2 } } }, steps: [{ to: 'up' }, { to: 'up', sec: 4.19 }] };
const bow = {
  poses: { up: { from: 'stand' }, down: { from: 'up', pelvis: { at: [0, -.02, -.09], pitch: 26 }, spine: { bend: 34 }, neck: { bend: 14 }, arm_L: { aim: [.05, -1, .12] }, arm_R: { aim: [-.05, -1, .12] } } },
  steps: [{ to: 'up' }, { to: 'up', sec: 1.6 }, { to: 'down', sec: 2.6 }, { to: 'down', sec: 1.2 }, { to: 'up', sec: 2.4 }],
};

/** The phone stands beside, at the height of the hips. */
export const camera = still(MOVES.hip_hinge, { view: { az: 14, el: 7 }, things: [['phone', { at: beside }]], key: 'hinge' });

/** The phone in one hand. */
export const remote = {
  view: { az: 38, el: 6 }, focus: [], things: [['phone', { on: 'hand_R' }]], key: 'look',
  poses: {
    low: { from: 'stand' },
    look: { from: 'low', neck: { bend: 10, nod: 12 }, arm_R: { upper: [-.16, -1, .22], fore: [.34, .5, 1], palm: [.1, .75, -.72], fingers: [.3, .62, .72] } },
  },
  steps: [{ to: 'look' }, { to: 'look', sec: 3.4 }, { to: 'low', sec: 1.3 }, { to: 'low', sec: .5 }, { to: 'look', sec: 1.3 }],
};

const HELD = {
  back: { ...bow, view: { az: 146, el: 10 } }, low_back: { ...bow, view: { az: 146, el: 10 } },
  sacrum: { ...long, view: { az: 152, el: 8 } }, sternum: { ...long, view: { az: 28, el: 8 } }, head: { ...long, view: { az: 28, el: 8 } },
  pelvis_flat: { ...MOVES.bird_dog, view: { az: 100, el: 24 }, mat: true },
};
/** The phone against the body, where the Mac wants it. */
export const sensor = (placement = 'low_back') => {
  const { mat, ...data } = HELD[placement] ?? HELD.low_back;
  return still(data, { things: [...(mat ? ['mat'] : []), ['phone', { on: placement in HELD ? placement : 'low_back' }]], key: data.steps.find((s) => s.to !== data.steps[0].to)?.to });
};

/** What the phone sees, as a faint wedge from its lens to the head and the feet. For showFigure({ under }). */
export function sight(ctx, cam) {
  const corners = [[beside[0], beside[1] + .05, beside[2]], [0, 1.84, 0], [0, 0, .1]].map((p) => cam.to(p));
  ctx.save(); ctx.globalAlpha = .055; ctx.fillStyle = getComputedStyle(ctx.canvas).color; ctx.beginPath();
  for (const [x, y] of corners) ctx.lineTo(x, y);
  ctx.fill(); ctx.restore();
}
/** The wedge, and how far away the phone stands. */
export function sightAndDistance(ctx, cam) {
  sight(ctx, cam);
  ctx.save(); ctx.fillStyle = getComputedStyle(ctx.canvas).color;
  const [a, b] = [.12, beside[0]].map(x => cam.to([x + .08, 0, .46])), px = ctx.canvas.width / ctx.canvas.clientWidth, tick = 5 * px;
  ctx.globalAlpha = .75; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.5 * px; ctx.lineCap = 'round'; ctx.beginPath();
  for (const [x, y] of [a, b]) { ctx.moveTo(x, y - tick); ctx.lineTo(x, y + tick); }
  ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  ctx.font = `600 ${16 * px}px ${getComputedStyle(ctx.canvas).fontFamily}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(t`2m쯤`, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 12 * px); ctx.restore();
}
