import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { movie } from './fixtures/body.mjs';
import { frameGate, frontalFeatures, standingScale } from '../shared/features.mjs';
import { HEEL, countWord, createHeelCounter, summarizeHeel, timesWord } from '../shared/heel.mjs';
import { NEED } from '../shared/landmarks.mjs';
import { summarizeSession } from '../shared/measure.mjs';
import { METRICS } from '../shared/metric-defs.mjs';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

/** The person seen from behind, through the same path the app uses. pose(t) in seconds. */
function seen(pose, seconds, { noise = 0.8, seed = 3 } = {}) {
  const frames = movie(pose, seconds, { view: 'back', noise, seed, fps: 25 }), k = standingScale(frames[0].lm, 'back', frames[0].w, frames[0].h, 180);
  return frames.map((x) => { const gate = frameGate(x.lm, { view: 'back', need: NEED.fullbody }); return { t: x.t, ok: gate.ok, reason: gate.reason, f: frontalFeatures(x.lm, { view: 'back', w: x.w, h: x.h, world: x.world, cmPerPx: k }) }; });
}
/** Raises to a beat of two seconds after the other foot has left the floor at 1.5 s. high(i): height of raise i in metres. */
const raises = ({ stance = 'L', n = 10, high = () => 0.08, both = false, foot = 0.15, from = 2.5, down = null } = {}) => (t) => {
  const i = Math.floor((t - from) / 2), u = ((t - from) / 2) % 1, on = t > from && i < n, rise = on ? high(i) * Math.sin(Math.PI * u) ** 2 : 0, end = down ?? from + 2 * n + 1, lift = !both && t > 1.5 && t < end ? foot : 0;
  return stance === 'L' ? { heelL: rise, heelR: both ? rise : 0, liftR: lift } : { heelR: rise, heelL: both ? rise : 0, liftL: lift };
};

test('ten raises on either leg are ten, with their height, and putting the foot down ends them', () => {
  for (const stance of ['L', 'R']) {
    const { quality, metrics, detail } = summarizeHeel(seen(raises({ stance }), 26), { stance }), s = stance.toLowerCase();
    assert.equal(quality.level, 'ok'); assert.equal(metrics[`hr_${s}_reps`].v, 10); near(metrics[`hr_${s}_height`].v, 8, 0.8, stance); assert.equal(detail.end, 'foot');
    assert.equal(detail.reps.length, 10); assert.ok(detail.reps.every((r, i, all) => !i || r.t > all[i - 1].t));
  }
});

test('real people: three raises on each leg in two published films, at their own pace and at the pace of the test', async () => {
  const { films } = JSON.parse(await readFile(new URL('./fixtures/heel-films.json', import.meta.url), 'utf8'));
  for (const { stance, raises: n, rows } of films) for (const faster of [1, 2.4]) {
    const frames = rows.map(([t, hip_y, ankle_r_y, ankle_l_y, leg_len]) => ({ t: t / faster, ok: true, f: { hip_y, ankle_r_y, ankle_l_y, leg_len } }));
    const { detail } = summarizeHeel(frames, { stance });
    assert.equal(detail.reps.length, n, `${stance} ${faster}`); assert.ok(detail.reps.every((r) => r.height > 4 && r.height < 11), JSON.stringify(detail.reps));
    // The other leg stood in the air: counted as the standing leg it gives nothing.
    assert.equal(summarizeHeel(frames, { stance: stance === 'L' ? 'R' : 'L' }).detail.reps.length, 0);
  }
});

test('both heels together, bending the knee and rocking at the top are not raises on one leg', () => {
  assert.equal(summarizeHeel(seen(raises({ both: true }), 20), { stance: 'L' }).quality.level, 'bad', 'the other foot never left the floor');
  const dips = seen((t) => ({ liftR: t > 1.5 ? 0.15 : 0, squat: t > 2.5 ? 0.07 * Math.sin(Math.PI * ((t - 2.5) / 2)) ** 2 : 0 }), 14);
  assert.equal(summarizeHeel(dips, { stance: 'L' }).detail.reps.length, 0, 'the heel stayed down');
  const rocking = seen((t) => { const u = t - 2.5; return { liftR: t > 1.5 ? 0.15 : 0, heelL: u < 0 || u > 6 ? 0 : u < 1 ? 0.08 * u : u > 5 ? 0.08 * (6 - u) : 0.08 - 0.02 * Math.sin(Math.PI * (u - 1)) ** 2 }; }, 10);
  assert.equal(summarizeHeel(rocking, { stance: 'L' }).detail.reps.length, 1, 'once up and once down');
});

test('it ends when two in a row stay under half of the first ones, after 25, and when nothing comes any more', () => {
  const run = (o, secs) => { const c = createHeelCounter({ stance: 'L' }); let r = null, at = null; for (const x of seen(raises(o), secs)) { r = c.push(x.f, x.t); if (r.done && at === null) at = x.t / 1000; } return { ...r, at }; };
  const tired = run({ n: 14, high: (i) => (i < 8 ? 0.08 : i === 8 ? 0.032 : i === 9 ? 0.06 : 0.032) }, 34);
  assert.equal(tired.done, 'low'); assert.equal(tired.reps, 9, 'one low raise is let pass, two in a row are the end');
  const strong = run({ n: 40 }, 70); assert.equal(strong.done, 'most'); assert.equal(strong.reps, HEEL.most); near(strong.at, 2.5 + 2 * HEEL.most, 1);
  const stopped = run({ n: 4, down: 60 }, 24); assert.equal(stopped.done, 'idle'); assert.equal(stopped.reps, 4); near(stopped.at, 2.5 + 8 + HEEL.idleMs / 1000, 1);
});

test('a try that was cut off from outside is no measure of the leg: no value, only what was seen', () => {
  const whole = seen(raises({ n: 20, down: 60 }), 30), early = summarizeHeel(whole.filter((x) => x.t < 13000), { stance: 'L' });
  assert.equal(early.detail.end, null, 'still going when it was stopped'); assert.equal(early.detail.reps.length, 5); assert.deepEqual(early.metrics, {}); assert.equal(early.quality.level, 'bad'); assert.deepEqual(early.quality.reasons, ['cut_short']);
  // Out of the picture and not back: nobody knows how many more there were.
  const gone = summarizeHeel(whole.map((x) => (x.t > 13000 ? { ...x, ok: false, reason: 'no_person', f: null } : x)), { stance: 'L' });
  assert.equal(gone.detail.end, 'lost'); assert.equal(gone.detail.reps.length, 5); assert.deepEqual(gone.metrics, {}); assert.equal(gone.quality.level, 'bad'); assert.ok(gone.quality.reasons.includes('left_picture'));
  // A bad picture or two at the end of a rest is not "gone".
  const still = seen(raises({ n: 4, down: 60 }), 24), blink = still.map((x) => (x.t > 15300 && x.t < 15700 ? { ...x, ok: false, f: null } : x)); assert.equal(summarizeHeel(blink, { stance: 'L' }).detail.end, 'idle');
});

test('a raise pushed up with both feet is not counted, a touch at the bottom for balance does not cost one', () => {
  // The other foot comes down before the raise and leaves the floor again half a second later, on the way up.
  const pushed = seen((t) => { const base = raises({ n: 6 })(t), i = Math.floor((t - 2.5) / 2), u = (t - 2.5) / 2 - i; return i === 3 && u < 0.27 ? { ...base, liftR: 0, heelR: base.heelL } : base; }, 18);
  const a = summarizeHeel(pushed, { stance: 'L' }); assert.equal(a.detail.end, 'foot'); assert.equal(a.detail.reps.length, 5, 'five on one leg, one with help');
  const touched = seen((t) => { const base = raises({ n: 6 })(t), i = Math.floor((t - 2.5) / 2), u = (t - 2.5) / 2 - i; return i >= 1 && i < 6 && (u < 0.05 || u > 0.9) ? { ...base, liftR: 0 } : base; }, 18);
  assert.equal(summarizeHeel(touched, { stance: 'L' }).detail.reps.length, 6);
});

test('small raises of a weak leg count from three centimetres on', () => {
  assert.equal(summarizeHeel(seen(raises({ n: 6, high: () => 0.042 }), 18), { stance: 'L' }).metrics.hr_l_reps.v, 6);
  assert.equal(summarizeHeel(seen(raises({ n: 6, high: () => 0.02 }), 18), { stance: 'L' }).metrics.hr_l_reps, undefined);
});

test('a person lost for a moment does not add a raise, and lost too often the count is not used', () => {
  const fr = seen(raises(), 26), gap = fr.map((x) => (x.t > 7000 && x.t < 7600 ? { ...x, ok: false, reason: 'out_of_frame', f: null } : x));
  assert.equal(summarizeHeel(gap, { stance: 'L' }).metrics.hr_l_reps.v, 10);
  const bad = summarizeHeel(fr.map((x, i) => (i % 2 ? { ...x, ok: false, reason: 'no_person' } : x)), { stance: 'L' }); assert.equal(bad.quality.level, 'bad');
});

test('right against left comes from the two legs of one session, and only when both were counted', () => {
  const cap = (stance, reps, q = 'ok') => ({ stepId: `heel_${stance}`, phase: 'single', repeat: 1, quality: { level: q }, metrics: { [`hr_${stance}_reps`]: { v: reps, q } } });
  const both = summarizeSession([cap('l', 9), cap('r', 15)]).metrics.single; assert.deepEqual(both.hr_diff, { v: 6, q: 'ok' });
  assert.equal(summarizeSession([cap('l', 9)]).metrics.single.hr_diff, undefined);
  assert.equal(summarizeSession([cap('l', 9, 'low'), cap('r', 15)]).metrics.single.hr_diff.q, 'low');
  for (const k of ['hr_r_reps', 'hr_l_reps', 'hr_r_height', 'hr_l_height', 'hr_diff']) assert.ok(METRICS[k], k);
});

test('a leg that never lifted its heel says so, apart from a picture in which nobody lifted a foot', () => {
  assert.deepEqual(summarizeHeel(seen(raises({ n: 0, down: 14 }), 16), { stance: 'L' }).quality.reasons, ['no_raise'], 'stood on it, never went up');
  assert.deepEqual(summarizeHeel(seen(raises({ both: true }), 20), { stance: 'L' }).quality.reasons, ['few_reps']);
});

test('the counts are said in the words one counts with', () => {
  assert.deepEqual([1, 9, 10, 11, 20, 24, 25].map(countWord), ['하나', '아홉', '열', '열하나', '스물', '스물넷', '스물다섯']);
  assert.deepEqual([1, 9, 10, 11, 20, 24, 25].map(timesWord), ['한', '아홉', '열', '열한', '스무', '스물네', '스물다섯']);
});
