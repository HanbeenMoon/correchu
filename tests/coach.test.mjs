import test from 'node:test';
import assert from 'node:assert/strict';
import { COACH_DEFAULTS, RULES, STOP_RULES, USUAL, createCoach, createRepCounter, liveExtras, personalBands, suggestSensitivity, usualByDay, usualKey, usualOf, usualTrend } from '../shared/coach-rules.mjs';
import { bodyPoints, mulberry, project } from './fixtures/body.mjs';
import { frontalFeatures } from '../shared/features.mjs';

const STEP = 33;
function run(coach, seconds, get, from = 0, phase = 'hold') {
  const cues = [];
  let last;
  for (let t = from; t < from + seconds * 1000; t += STEP) { last = coach.push({ t, phase, ...get(t) }); if (last.cue) cues.push(last.cue); }
  return { cues, last, end: from + seconds * 1000 };
}
const quiet = (key, value = 0, noise = 0.2) => { const r = mulberry(4); return Array.from({ length: 60 }, () => ({ ok: true, f: { [key]: value + (r() - 0.5) * noise } })); };

test('every rule has short words for each direction it watches', () => {
  for (const [id, r] of Object.entries(RULES)) {
    for (const d of r.one ? [r.one] : ['plus', 'minus']) {
      assert.ok(r[d]?.say && r[d].say.length <= 12, `${id} ${d} spoken words stay short`);
      assert.ok(r[d].show.length <= 26, id);
    }
    assert.ok(r.floor > 0 && r.dwell >= 200, id);
  }
});

test('a held drift to the right is cued once, with the opposite direction, after the dwell time', () => {
  const c = createCoach({ rules: ['pelvis_shift'] });
  assert.equal(c.ready(), false);
  c.calibrate(quiet('pelvis_shift', 1.5));
  assert.ok(c.ready());
  const { cues } = run(c, 5, () => ({ f: { pelvis_shift: 5 } }));
  assert.equal(cues.length, 1);
  assert.equal(cues[0].say, '골반을 왼쪽으로');
  assert.ok(cues[0].t >= RULES.pelvis_shift.dwell && cues[0].t < 1600, `at ${cues[0].t}`);
});

test('the reference is the start position, not zero', () => {
  const c = createCoach({ rules: ['pelvis_shift'] });
  c.calibrate(quiet('pelvis_shift', -4));
  assert.equal(run(c, 10, () => ({ f: { pelvis_shift: -4 } })).cues.filter((x) => x.tone === 'fix').length, 0);
});

test('short swings, noise and lost tracking stay silent', () => {
  const fix = (x) => x.cues.filter((q) => q.tone === 'fix').length;
  let c = createCoach({ rules: ['pelvis_shift'] }); c.calibrate(quiet('pelvis_shift'));
  assert.equal(fix(run(c, 20, (t) => ({ f: { pelvis_shift: t % 2000 < 350 ? 5 : 0 } }))), 0, 'short');
  const r = mulberry(8); c = createCoach({ rules: ['pelvis_shift'] }); c.calibrate(quiet('pelvis_shift'));
  assert.equal(fix(run(c, 30, () => ({ f: { pelvis_shift: (r() - 0.5) * 3 } }))), 0, 'noise');
  c = createCoach({ rules: ['pelvis_shift'] }); c.calibrate(quiet('pelvis_shift'));
  const lost = run(c, 5, () => ({ ok: false, f: { pelvis_shift: 9 } }));
  assert.equal(lost.cues.length, 0); assert.equal(lost.last.tracking, 'lost');
});

test('a pause is time spent neither out of place nor well', () => {
  const c = createCoach({ rules: ['pelvis_shift'] }), out = () => ({ f: { pelvis_shift: 5 } }); c.calibrate(quiet('pelvis_shift'));
  const short = RULES.pelvis_shift.dwell / 1000 - 0.2, before = run(c, short, out); assert.equal(before.cues.length, 0);
  const back = run(c, short, out, before.end + 30000); assert.equal(back.cues.length, 0, 'out for a moment on either side of the pause');
  assert.equal(run(c, 1, out, back.end).cues.length, 1);
  const good = createCoach({ rules: ['pelvis_shift'] }), still = () => ({ f: { pelvis_shift: 0 } }); good.calibrate(quiet('pelvis_shift')); assert.equal(run(good, 2, still).cues.length, 0);
  assert.equal(run(good, 2, still, 60000).cues.length, 0, 'no praise for a minute that nobody saw');
});

test('cooldown and the per-minute limit keep the coach from nagging', () => {
  const c = createCoach({ rules: ['pelvis_shift', 'trunk_lean', 'head_tilt'] });
  c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: { pelvis_shift: 0, trunk_lean: 0, head_tilt: 0 } })));
  const { cues } = run(c, 60, () => ({ f: { pelvis_shift: 6, trunk_lean: 8, head_tilt: 9 } }));
  assert.ok(cues.length <= COACH_DEFAULTS.perMinute, `${cues.length}`);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t - cues[i - 1].t >= COACH_DEFAULTS.gap);
  for (const id of new Set(cues.map((x) => x.rule))) {
    const ts = cues.filter((x) => x.rule === id).map((x) => x.t);
    for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= COACH_DEFAULTS.ruleCooldown);
  }
  assert.equal(cues[0].rule, 'pelvis_shift', 'the more important one first');
});

test('sensitivity widens the band and a wobbly person gets a wider one', () => {
  const strict = createCoach({ rules: ['pelvis_shift'], options: { sensitivity: 0.7 } }), loose = createCoach({ rules: ['pelvis_shift'], options: { sensitivity: 1.6 } });
  for (const c of [strict, loose]) c.calibrate(quiet('pelvis_shift'));
  assert.ok(strict.band('pelvis_shift') < loose.band('pelvis_shift'));
  const wobbly = createCoach({ rules: ['pelvis_shift'] }); wobbly.calibrate(quiet('pelvis_shift', 0, 6));
  assert.ok(wobbly.band('pelvis_shift') > 3);
});

test('a phase rule only speaks in its phase, and one-sided rules ignore the harmless side', () => {
  const c = createCoach({ rules: ['pelvis_yaw_up', 'knee_r'] });
  c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: { pelvis_yaw: 2, knee_dev_r: 0 } })));
  assert.equal(run(c, 4, () => ({ f: { pelvis_yaw: 14, knee_dev_r: -20 } }), 0, 'down').cues.length, 0);
  const up = run(c, 4, () => ({ f: { pelvis_yaw: 14, knee_dev_r: 0 } }), 5000, 'up');
  assert.equal(up.cues[0].say, '골반은 앞을 보게'); assert.equal(up.cues[0].dir, 'plus');
});

test('good form is praised now and then, and the summary counts time in the band', () => {
  const c = createCoach({ rules: ['pelvis_shift'] }); c.calibrate(quiet('pelvis_shift'));
  const a = run(c, 30, () => ({ f: { pelvis_shift: 0.2 } }));
  assert.ok(a.cues.length >= 1 && a.cues.length <= 2 && a.cues.every((x) => x.tone === 'good'));
  run(c, 10, () => ({ f: { pelvis_shift: 6 } }), a.end);
  const s = c.summary();
  assert.ok(s.inBandPct > 70 && s.inBandPct < 80, `${s.inBandPct}`);
  assert.equal(s.cues.length, 2);
});

test('fewer spoken cues on request', () => {
  const c = createCoach({ rules: ['pelvis_shift'], options: { speakShare: 0.5 } }); c.calibrate(quiet('pelvis_shift'));
  const { cues } = run(c, 40, () => ({ f: { pelvis_shift: 6 } }));
  assert.ok(cues.length >= 4);
  assert.ok(Math.abs(cues.filter((x) => x.spoken).length - cues.length / 2) <= 0.5);
});

test('squat phases and repetitions, live', () => {
  const rc = createRepCounter({ standY: 100, legLen: 90 }), seen = new Set();
  let out;
  for (let t = 0; t < 20000; t += STEP) {
    const p = (t % 4000) / 4000, d = p < 0.75 ? Math.sin((p / 0.75) * Math.PI) ** 2 * 0.3 : 0;
    out = rc.push(100 + 90 * d, t);
    if (p > 0.1 && p < 0.33) assert.notEqual(out.phase, 'up', `t ${t}`);
    if (p > 0.45 && p < 0.6) assert.equal(out.phase, 'up', `t ${t}`);
    seen.add(out.phase);
  }
  assert.equal(out.reps, 5); assert.deepEqual([...seen].sort(), ['down', 'hold', 'up']);
  const small = createRepCounter({ standY: 100, legLen: 90 });
  for (let t = 0; t < 4000; t += STEP) small.push(100 + 90 * 0.08 * Math.sin(t / 400) ** 2, t);
  assert.equal(small.reps(), 0, 'a small dip is not a repetition');
});

test('standing is where the person really stands, however the start was taken', () => {
  const squats = (rc, stand, from = 0) => { let out, small = 0; for (let t = 0; t < 12000; t += STEP) { const p = (t % 4000) / 4000, d = p < 0.75 ? Math.sin((p / 0.75) * Math.PI) ** 2 * 0.3 : 0; out = rc.push(stand + 90 * d, from + t); small += out.small; } return [out.reps, small]; };
  const low = createRepCounter({ standY: 118, legLen: 90 }); // the start was taken half way down
  assert.deepEqual(squats(low, 100), [3, 0]);
  const near = createRepCounter({ standY: 100, legLen: 90 }); for (let t = 0; t < 3000; t += STEP) near.push(107, t); // a step towards the camera
  assert.deepEqual(squats(near, 107, 3000), [3, 0]);
  const dip = createRepCounter({ standY: 100, legLen: 90, on: 0.06 }); let small = 0; for (let t = 0; t < 8000; t += STEP) small += dip.push(100 + 90 * 0.08 * Math.max(0, Math.sin(t / 600)) ** 2, t).small;
  assert.equal(dip.reps(), 0); assert.ok(small >= 2, 'too small to count, and said so');
});

test('live extras: shoulder rise, height and pelvis drop against the start', () => {
  const s = { sh_up_r: 50, sh_up_l: 50, sh_v_r: 50, sh_v_l: 50, trunk_len: 50, neck_len: 12, pelvis_tilt: 1 };
  const o = liveExtras({ sh_up_r: 52, sh_up_l: 50, sh_v_r: 52, sh_v_l: 50, trunk_len: 49, neck_len: 11, pelvis_tilt: -4 }, s, { stance: 'R' });
  assert.equal(o.rise_r, 2); assert.equal(o.rise_l, 0); assert.equal(o.tall, -2); assert.equal(o.pelvis_drop, 5);
});

test('on one leg a level pelvis and both feet on the ground pass, and a hip that hangs is noticed', () => {
  // What the real pose model read for the app's own figure (tests/browser/actor.browser.mjs): on both feet, on the right leg level, and with the left hip 14 degrees down.
  const both = -.6, level = 3, hangs = -2.9, start = { pelvis_tilt: both };
  for (const sensitivity of [1, .7]) for (const [tilt, said] of [[both, false], [level, false], [hangs, true]]) {
    const c = createCoach({ rules: ['pelvis_drop'], options: { sensitivity } }), at = (v) => liveExtras({ pelvis_tilt: v }, start, { stance: 'R' }); let cues = 0;
    c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: at(both) })));
    for (let t = 0; t < 3000; t += STEP) cues += c.push({ t, f: at(tilt) }).cue?.rule === 'pelvis_drop';
    assert.equal(cues > 0, said, `${tilt} at ${sensitivity}`); assert.equal(c.inside(), !said);
  }
});

test('band suggestions move in small steps and need evidence', () => {
  assert.equal(suggestSensitivity({ history: [] }), null);
  assert.deepEqual(suggestSensitivity({ current: 1, history: [{ inBandPct: 40, cues: 12, minutes: 2 }] }), { to: 1.2, why: 'too_many' });
  const easy = { inBandPct: 99, cues: 0, minutes: 2 };
  assert.equal(suggestSensitivity({ current: 1, history: [easy, easy] }), null);
  assert.deepEqual(suggestSensitivity({ current: 1, history: [easy, easy, easy] }), { to: 0.85, why: 'too_easy' });
});

test('leaning the whole trunk is not read as a raised shoulder, tilting the shoulders is', () => {
  const at = (o) => { const p = project(bodyPoints(o), { view: 'front' }); return frontalFeatures(p.lm, { view: 'front', w: p.w, h: p.h, world: p.world, cmPerPx: 0.2 }); };
  const start = at({}), lean = liveExtras(at({ trunkShift: 0.06 }), start), up = liveExtras(at({ shoulderTilt: -6 }), start);
  assert.ok(lean.rise_r < 0.6 && lean.rise_l < 0.6, `${lean.rise_r} ${lean.rise_l}`);
  assert.ok(up.rise_r > 1.2 && up.rise_l < 0, `${up.rise_r} ${up.rise_l}`);
});

test('no praise while the watched feature is missing', () => {
  const c = createCoach({ rules: ['pelvis_shift'] }); c.calibrate(quiet('pelvis_shift'));
  assert.deepEqual(run(c, 30, () => ({ f: { trunk_lean: 0 } })).cues, []);
  assert.ok(run(c, 30, () => ({ f: { pelvis_shift: 0 } }), 30000).cues.some((q) => q.tone === 'good'));
});

test('a movement that begins half way down is not counted', () => {
  const rc = createRepCounter({ standY: 100, legLen: 90 }); let t = 0; const go = (y) => rc.push(y, (t += 33));
  for (let i = 0; i < 20; i++) go(100 + 16); for (let i = 16; i >= 0; i--) go(100 + i);
  assert.equal(rc.reps(), 0);
  for (let i = 0; i <= 20; i++) go(100 + i); for (let i = 20; i >= 0; i--) go(100 + i);
  assert.equal(rc.reps(), 1);
});

const holds = (coach, seconds, get, from = 0, phase = 'hold') => { const out = []; for (let t = from; t < from + seconds * 1000; t += STEP) { const r = coach.push({ t, phase: typeof phase === 'function' ? phase(t) : phase, f: get(t) }); if (r.hold) out.push({ t, ...r.hold }); } return out; };

test('a compensation that stays after its cue stops the movement, one that is corrected does not', () => {
  const stay = createCoach({ rules: ['pelvis_shift'] }); stay.calibrate(quiet('pelvis_shift'));
  const h = holds(stay, 10, () => ({ pelvis_shift: 5 }));
  assert.equal(h.length, 1, 'once, until it is released'); assert.deepEqual([h[0].rule, h[0].dir, h[0].why], ['pelvis_shift', 'plus', 'stays']);
  const cueAt = stay.summary().cues[0].t; assert.ok(Math.abs(h[0].t - cueAt - COACH_DEFAULTS.holdAfter) < 60, `${h[0].t} after ${cueAt}`);
  const fixed = createCoach({ rules: ['pelvis_shift'] }); fixed.calibrate(quiet('pelvis_shift'));
  assert.equal(holds(fixed, 10, (t) => ({ pelvis_shift: t < 3000 ? 5 : 0 })).length, 0);
});

test('the same compensation for the third time in a set stops it too, another one does not add up', () => {
  const swing = (sign) => (t) => ({ pelvis_shift: t % 9000 < 1800 ? sign(t) * 5 : 0 });
  const same = createCoach({ rules: ['pelvis_shift'] }); same.calibrate(quiet('pelvis_shift'));
  const h = holds(same, 30, swing(() => 1)); assert.equal(h.length, 1); assert.equal(h[0].why, 'again'); assert.ok(h[0].t > 18000 && h[0].t < 20000);
  const mixed = createCoach({ rules: ['pelvis_shift'] }); mixed.calibrate(quiet('pelvis_shift'));
  assert.equal(holds(mixed, 36, swing((t) => (Math.floor(t / 9000) % 2 ? 1 : -1))).length, 0, 'twice to each side');
});

test('reminders about height or the head never stop a movement, nor does an exercise that starts away from its target', () => {
  const c = createCoach({ rules: ['height_drop', 'head_tilt'] }); c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: { tall: 0, head_tilt: 0 } })));
  assert.equal(holds(c, 30, () => ({ tall: -6, head_tilt: 12 })).length, 0);
  const target = createCoach({ rules: [{ id: 'pelvis_shift', ref: 0, hold: false }] }); target.calibrate(quiet('pelvis_shift', 6));
  assert.equal(holds(target, 30, () => ({ pelvis_shift: 6 })).length, 0);
  const off = createCoach({ rules: ['pelvis_shift'], options: STOP_RULES.off.options }); off.calibrate(quiet('pelvis_shift'));
  assert.equal(holds(off, 30, () => ({ pelvis_shift: 6 })).length, 0);
  const strict = createCoach({ rules: ['pelvis_shift'], options: STOP_RULES.first.options }); strict.calibrate(quiet('pelvis_shift'));
  const h = holds(strict, 6, () => ({ pelvis_shift: 6 })); assert.equal(h.length, 1); assert.equal(h[0].why, 'first'); assert.equal(h[0].t, strict.summary().cues[0].t, 'with the first word');
});

test('after a stop the coach knows when the person is back, whatever the phase, and starts counting afresh', () => {
  const c = createCoach({ rules: ['pelvis_yaw_up', 'pelvis_shift_up', 'knee_r'] }); c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: { pelvis_yaw: 2, pelvis_shift: 0, knee_dev_r: 0 } })));
  const up = (t) => (t % 4000 < 1500 ? 'up' : 'rest');
  const h = holds(c, 30, (t) => ({ pelvis_yaw: t % 4000 < 1500 ? 14 : 2, pelvis_shift: 0, knee_dev_r: 0 }), 0, up); assert.equal(h.length, 1); assert.equal(h[0].rule, 'pelvis_yaw_up');
  const rest = (o, from) => run(c, 1, () => ({ f: { pelvis_yaw: 2, pelvis_shift: 0, knee_dev_r: 0, ...o } }), from, 'rest');
  const level = (o, t) => c.push({ t, phase: 'rest', f: { pelvis_yaw: 2, pelvis_shift: 0, knee_dev_r: 0, ...o } }), at = (r) => r.rules.find((q) => q.id === 'pelvis_yaw_up').level;
  rest({ pelvis_yaw: 14 }, 40000); assert.equal(c.inside(), false); assert.equal(at(level({ pelvis_yaw: 14 }, 41050)), 'out', 'the screen shows the way back during a stop');
  rest({ knee_dev_r: -20 }, 42000); assert.equal(c.inside(), true, 'a knee turned outwards is harmless');
  c.push({ t: 43100, f: null, ok: false }); assert.equal(c.inside(), false, 'not seen is not back'); rest({}, 43200); assert.equal(c.inside(), true);
  for (let t = 44300; t < 54000; t += STEP) assert.equal(level({}, t).cue, null, 'no praise for standing still in a stop');
  assert.equal(at(level({}, 54100)), 'in'); c.release(); assert.equal(at(level({}, 54200)), 'idle'); assert.equal(holds(c, 12, (t) => ({ pelvis_yaw: t % 4000 < 1500 ? 14 : 2, pelvis_shift: 0, knee_dev_r: 0 }), 60000, up).length, 0, 'two more are allowed');
});

/** Rising from a squat again and again: 1.6 s down, 1.6 s up, a second of standing. peaks: how far the pelvis turns in each rise. */
function rises(coach, peaks, from = 0) {
  const cues = [], stops = []; let t = from;
  for (const peak of peaks) for (let u = 0; u < 4200; u += STEP, t += STEP) {
    const phase = u < 1600 ? 'down' : u < 3200 ? 'up' : 'rest', r = coach.push({ t, phase, f: { pelvis_yaw: phase === 'up' ? peak * Math.sin(((u - 1600) / 1600) * Math.PI) : 0 } });
    if (r.cue?.tone === 'fix') cues.push(r.cue); if (r.hold) { stops.push(r.hold); coach.release(); }
  }
  return { cues, stops, end: t };
}
const still = Array.from({ length: 30 }, () => ({ ok: true, f: { pelvis_yaw: 0, pelvis_shift: 0 } }));

test('how far the person strays is noted per repetition, and only what lasted counts', () => {
  const c = createCoach({ rules: ['pelvis_yaw_up'], options: { watch: true } }); c.calibrate(still);
  const { cues, stops } = rises(c, [5, 8, 11, 14, 17]); assert.deepEqual([cues.length, stops.length], [0, 0], 'a set that is only watched stays silent');
  const [r] = c.summary().rules; assert.equal(r.bouts.length, 5);
  r.bouts.forEach((v, i) => assert.ok(v > (5 + 3 * i) * 0.85 && v < 5 + 3 * i, `${i}: ${v}`));
  const jerk = createCoach({ rules: ['pelvis_shift'], options: { watch: true } }); jerk.calibrate(still);
  run(jerk, 21, (t) => ({ f: { pelvis_shift: t % 3000 < 300 ? 9 : 0.5 } })); const q = jerk.summary().rules[0];
  assert.equal(q.bouts.length, 3, 'holding still is cut into parts of seven seconds'); assert.ok(Math.max(...q.bouts) < 2, `${q.bouts}`);
  const knee = createCoach({ rules: ['knee_r'], options: { watch: true } }); knee.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: { knee_dev_r: 0 } })));
  run(knee, 3, () => ({ f: { knee_dev_r: -20 } }), 0, 'down'); assert.deepEqual(knee.summary().rules[0].bouts, [0], 'the harmless direction is no deviation');
});

test('time in the start position is measured with a fixed width, so that days compare', () => {
  const at = (bands) => { const c = createCoach({ rules: ['pelvis_shift'], bands }); c.calibrate(still); run(c, 20, (t) => ({ f: { pelvis_shift: t < 10000 ? 0 : 4 } })); return c.summary().rules[0]; };
  assert.ok(Math.abs(at({}).inBandPct - 50) < 4); assert.ok(Math.abs(at({ pelvis_shift: 6 }).inBandPct - 50) < 4, 'a wider personal band does not make it look better'); assert.equal(at({ pelvis_shift: 6 }).cues, 0);
});

test('the personal band: from the first set on, down with the person, never up again, never under the noise', () => {
  const of = (past, bouts, side) => personalBands({ rules: ['pelvis_yaw_up', { id: 'pelvis_shift_up' }], side, past, bouts });
  assert.deepEqual(of({}, {}), { bands: {}, known: false }, 'nothing known: watch first');
  assert.equal(usualOf([10, 12]), null, 'two repetitions say nothing'); assert.equal(usualOf([10, 11, 12, 13, 14]), 13.2);
  assert.deepEqual(of({}, { pelvis_yaw_up: [10, 11, 12, 13, 14] }), { bands: { pelvis_yaw_up: 13.2 }, known: true });
  assert.equal(of({ pelvis_yaw_up: [14, 13, 15, 12, 9, 8] }, { pelvis_yaw_up: [20, 20, 20] }).bands.pelvis_yaw_up, 9, 'the last three days, not a bad set today');
  assert.equal(of({ pelvis_yaw_up: [10, 11, 10, 14, 16, 18] }, {}).bands.pelvis_yaw_up, 10, 'getting worse does not widen it');
  assert.equal(of({ 'pelvis_yaw_up:L': [9] }, {}, 'L').bands.pelvis_yaw_up, 9); assert.equal(of({ 'pelvis_yaw_up:L': [9] }, {}, 'R').known, false, 'each leg has its own');
  const c = createCoach({ rules: ['pelvis_yaw_up'], bands: { pelvis_yaw_up: 1 } }); c.calibrate(still); assert.equal(c.band('pelvis_yaw_up'), RULES.pelvis_yaw_up.floor);
});

test('with a strong habit the fixed band stops every set, the personal one speaks about one repetition in five', () => {
  const r = mulberry(11), habit = () => 14 + (r() + r() + r() - 1.5) * 5, sets = (bands) => { let cues = 0, stops = 0; for (let i = 0; i < 20; i++) { const c = createCoach({ rules: ['pelvis_yaw_up'], bands }); c.calibrate(still); const o = rises(c, Array.from({ length: 6 }, habit)); cues += o.cues.length; stops += o.stops.length; } return { cues: cues / 120, stops }; };
  const first = createCoach({ rules: ['pelvis_yaw_up'], options: { watch: true } }); first.calibrate(still); rises(first, Array.from({ length: 18 }, habit));
  const fixed = sets({}), own = sets(personalBands({ rules: ['pelvis_yaw_up'], bouts: { pelvis_yaw_up: first.summary().rules[0].bouts } }).bands);
  assert.ok(fixed.stops >= 18, `fixed: ${fixed.stops} stops in 20 sets`); assert.ok(own.cues > 0.08 && own.cues < 0.35, `own: ${own.cues} a repetition`); assert.ok(own.stops <= 4, `own: ${own.stops} stops`);
});

test('the usual deviation of earlier days, one value a day', () => {
  const s = (date, startedAt, usual, exerciseId = 'box_squat') => ({ date, startedAt, summary: { exercises: [{ exerciseId, usual }] } });
  const list = [s('2027-01-02', 3, { pelvis_yaw_up: 9 }), s('2027-01-01', 1, { pelvis_yaw_up: 14 }), s('2027-01-02', 4, { pelvis_yaw_up: 8, 'pelvis_drop:L': 5 }), s('2027-01-03', 5, { pelvis_yaw_up: 7 }, 'hip_hinge'), { date: '2027-01-04', startedAt: 6, summary: { exercises: [{ exerciseId: 'box_squat' }] } }];
  assert.deepEqual(usualByDay(list, 'box_squat'), { pelvis_yaw_up: [14, 8], 'pelvis_drop:L': [5] });
  assert.deepEqual([usualKey('pelvis_drop', 'L'), usualKey('knee_r', null), USUAL.min], ['pelvis_drop:L', 'knee_r', 3]);
  const [yaw, ...rest] = usualTrend(list, { id: 'box_squat', sides: 'both', rules: ['knee_r', 'pelvis_yaw_up'] }, 1.4); assert.deepEqual(rest, []);
  assert.deepEqual([yaw.id, yaw.side, yaw.days, yaw.first, yaw.last, yaw.floor, yaw.band.toFixed(1)], ['pelvis_yaw_up', null, 2, 11, 11, 6, '15.4']);
  const legs = usualTrend([s('2027-01-01', 1, { 'pelvis_drop:L': 9, 'pelvis_drop:R': 3, 'trunk_lean:L': 4 }, 'one_leg')], { id: 'one_leg', sides: 'each', rules: ['pelvis_drop', 'trunk_lean'] });
  assert.deepEqual(legs.map((t) => [t.id, t.side, t.band]), [['pelvis_drop', 'L', 9], ['trunk_lean', 'L', 4], ['pelvis_drop', 'R', 4]], 'the largest first, each leg for itself, never under the floor');
});

test('back in the start position has to be seen: a value that is missing is not a value within its band', () => {
  const c = createCoach({ rules: ['pelvis_shift', 'trunk_lean'] }), both = { pelvis_shift: 0, trunk_lean: 0 };
  c.calibrate(Array.from({ length: 30 }, () => ({ ok: true, f: both })));
  c.push({ t: 0, f: both }); assert.equal(c.inside(), true);
  c.push({ t: 33, f: { pelvis_shift: 0 } }); assert.equal(c.inside(), false, 'the trunk was not seen');
  c.push({ t: 66, f: both }); assert.equal(c.inside(), true);
  const d = createCoach({ rules: ['pelvis_shift', 'trunk_lean'] }); d.calibrate(quiet('pelvis_shift')); // the trunk had no reading at the start either: it can neither stop nor hold
  d.push({ t: 0, f: { pelvis_shift: 0 } }); assert.equal(d.inside(), true);
});
