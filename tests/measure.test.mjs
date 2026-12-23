import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyPoints, movie, project, mulberry } from './fixtures/body.mjs';
import { LIFTED_HIP, frameGate, frontalFeatures, sagittalFeatures, standingScale, poseHeadYaw } from '../shared/features.mjs';
import { NEED } from '../shared/landmarks.mjs';
import { backPhotoMetrics, byHandMetrics, byHandProblem, captureQuality, combineFrontBack, findReps, replacedCaptures, summarizeBendSide, summarizeSecondSide, summarizeSession, summarizeSide, summarizeSingleLeg, summarizeSquat, summarizeStatic, summarizeTurn } from '../shared/measure.mjs';
import { BY_HAND } from '../shared/metric-defs.mjs';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

/** Run frames through the same path the app uses. */
function track(frames, view, { need = NEED.fullbody, extra } = {}) {
  const k = standingScale(frames[0].lm, view === 'back' ? 'back' : 'front', frames[0].w, frames[0].h, 180);
  return frames.map((x) => {
    const gate = frameGate(x.lm, { view, need });
    const f = view === 'front' || view === 'back'
      ? frontalFeatures(x.lm, { view, w: x.w, h: x.h, world: x.world, cmPerPx: k })
      : sagittalFeatures(x.lm, { view, w: x.w, h: x.h, cmPerPx: k });
    return { t: x.t, f, ok: gate.ok, reason: gate.reason, ...(extra ? extra(x) : {}) };
  });
}

test('static front and back with a tilted camera recover the true posture', () => {
  const pose = () => ({ shoulderTilt: 2.5, pelvisTilt: -1.5, trunkShift: 0.02, pelvisShift: -0.015 });
  const cap = (view, seed) => summarizeStatic(track(movie(pose, 3, { view, roll: 1.8, noise: 1.5, seed }), view));
  const a = cap('front', 3), b = cap('back', 4);
  assert.equal(a.quality.level, 'ok'); assert.equal(b.quality.level, 'ok');
  assert.ok(Math.abs(a.metrics.shoulder_tilt.v - 2.5) > 1.2, 'one view alone is wrong by the camera tilt');
  const m = combineFrontBack(a.metrics, b.metrics);
  near(m.shoulder_tilt.v, 2.5, 0.25); near(m.pelvis_tilt.v, -1.5, 0.35); near(m.trunk_shift.v, 2, 0.3); near(m.pelvis_shift.v, -1.5, 0.3);
  near(m.camera_roll.v, 1.8, 0.25);
  assert.equal(m.shoulder_tilt.q, 'ok');
  assert.equal(combineFrontBack(a.metrics, null).shoulder_tilt.q, 'ok', 'a glance looks from the front only');
  const lost = Object.fromEntries(Object.entries(b.metrics).map(([k, m]) => [k, { ...m, q: 'bad' }]));
  assert.equal(combineFrontBack(a.metrics, lost).shoulder_tilt.q, 'low', 'the other view was tried and failed');
});

test('capture quality marks lost tracking instead of saving a number as good', () => {
  const fr = track(movie(() => ({}), 3, { view: 'front' }), 'front');
  const lost = fr.map((x, i) => (i % 2 ? x : { ...x, ok: false, reason: 'out_of_frame' }));
  assert.equal(captureQuality(lost).level, 'bad');
  assert.deepEqual(captureQuality(lost).lost, { out_of_frame: 46 });
  const patchy = fr.map((x, i) => (i % 5 ? x : { ...x, ok: false, reason: 'no_person' }));
  assert.equal(captureQuality(patchy).level, 'low');
  assert.equal(captureQuality([]).level, 'bad');
  assert.equal(captureQuality(fr, { cameraMoved: true }).level, 'low');
});

test('a person who sways during a still capture is marked', () => {
  const fr = track(movie((t) => ({ pelvisShift: 0.05 * Math.sin(t * 3), trunkShift: 0.05 * Math.sin(t * 3) }), 3, { view: 'front' }), 'front');
  const r = summarizeStatic(fr);
  assert.equal(r.quality.level, 'low');
  assert.ok(r.quality.reasons.includes('moved'));
});

const squatPose = ({ shiftUp = 0, yawUp = 0, reps = 5, period = 4 }) => (t) => {
  const u = t - 1.2, i = Math.floor(u / period), p = (u - i * period) / period;
  if (u < 0 || i >= reps || p > 0.75) return {};
  const q = p / 0.75, depth = 0.3 * Math.sin(Math.PI * q) ** 2, up = q > 0.5 ? Math.sin(Math.PI * (q - 0.5) * 2) : 0;
  return { squat: depth, pelvisShift: shiftUp * up, trunkShift: 0, pelvisYaw: yawUp * up };
};

test('squat: repetitions, depth, and how the pelvis shifts and turns on the way up', () => {
  for (const view of ['front', 'back']) {
    const fr = track(movie(squatPose({ shiftUp: 0.035, yawUp: 11 }), 22, { view, noise: 1.5, seed: 7 }), view);
    const { metrics: m, quality, detail } = summarizeSquat(fr);
    assert.equal(quality.level, 'ok');
    assert.equal(m.sq_reps.v, 5, view);
    near(m.sq_depth.v, 30, 4, 'depth');
    near(m.sq_shift_up.v, 3.5, 0.8, `${view} shift up`);
    near(m.sq_shift_down.v, 0, 0.8, `${view} shift down`);
    near(m.sq_yaw_up.v, 11, 2, `${view} yaw`);
    assert.ok(detail.reps.every((r) => r.tStart < r.tBottom && r.tBottom < r.tEnd));
  }
});

test('squat with the phone on the sacrum uses the shared clock', () => {
  const pose = squatPose({ yawUp: 12 });
  const fr = track(movie(pose, 22, { view: 'front', noise: 1 }), 'front');
  const imu = []; for (let t = 0; t < 22; t += 1 / 60) imu.push([t * 1000, 100 + (pose(t).pelvisYaw ?? 0)]);
  near(summarizeSquat(fr, { imu }).metrics.sq_yaw_up_imu.v, 12, 1);
});

test('standing still is not a squat, and a cut-off repetition does not count', () => {
  const still = track(movie(() => ({}), 8, { view: 'front', noise: 2 }), 'front');
  const r = summarizeSquat(still);
  assert.equal(r.metrics.sq_reps.v, 0); assert.equal(r.quality.level, 'bad');
  const cut = track(movie(squatPose({ reps: 5 }), 14.5, { view: 'front' }), 'front');
  assert.ok(summarizeSquat(cut).metrics.sq_reps.v < 5);
  assert.deepEqual(findReps([], [], 1).reps, []);
});

test('seated turning: range per side and the body drifting away from the turn', () => {
  const seg = [], order = ['C', 'R', 'C', 'L', 'C', 'R', 'C', 'L', 'C'];
  order.forEach((dir, i) => seg.push({ dir, t0: i * 3000, t1: (i + 1) * 3000 }));
  const pose = (t) => {
    const s = seg[Math.min(seg.length - 1, Math.floor(t / 3))], p = Math.min(1, ((t * 1000 - s.t0) / 3000) * 2.5);
    if (s.dir === 'R') return { headYaw: 44 * p, trunkShift: -0.04 * p };
    if (s.dir === 'L') return { headYaw: -33 * p, trunkShift: -0.005 * p };
    return {};
  };
  const fr = track(movie(pose, 27, { view: 'front', noise: 1.5 }), 'front', {
    need: NEED.seated, extra: (x) => ({ headYaw: poseHeadYaw(x.world), headSource: 'face' }),
  });
  const { metrics: m, quality } = summarizeTurn(fr, seg);
  assert.equal(quality.level, 'ok');
  near(m.neck_yaw_r.v, 44, 2); near(m.neck_yaw_l.v, 33, 2); near(m.neck_yaw_diff.v, 11, 3);
  near(m.turn_shift_r.v, -4, 0.7, 'drifts to the left'); near(m.turn_shift_l.v, -0.5, 0.5);
  assert.equal(m.neck_yaw_r.q, 'ok');
  const weak = summarizeTurn(fr.map((x) => ({ ...x, headSource: 'pose' })), seg);
  assert.equal(weak.metrics.neck_yaw_r.q, 'low');
  // The recording itself was fine, so the value has to say by itself why it is only a hint.
  assert.equal(weak.quality.level, 'ok'); assert.equal(weak.metrics.neck_yaw_r.why, 'no_face'); assert.equal(m.neck_yaw_r.why, undefined);
});

test('single-leg stance: time, pelvis drop and lean for both sides', () => {
  for (const stance of ['R', 'L']) {
    const R = stance === 'R';
    const pose = (t) => {
      const up = t > 1.5 && t < 12.5;
      const lift = up ? 0.12 : 0;
      return { liftL: R ? lift : 0, liftR: R ? 0 : lift, pelvisTilt: up ? (R ? -4 : 4) : 0, trunkShift: up ? (R ? 0.05 : -0.05) : 0 };
    };
    const { metrics: m } = summarizeSingleLeg(track(movie(pose, 15, { view: 'front', noise: 1.5, seed: 5 }), 'front'), { stance });
    const s = R ? 'r' : 'l';
    near(m[`sl_${s}_time`].v, 11, 0.5, stance);
    near(m[`sl_${s}_drop`].v, 4 + LIFTED_HIP, 0.6, `${stance} the lifted side hangs`);
    assert.ok(m[`sl_${s}_lean`].v > 3, `${stance} leans over the standing leg`);
    assert.ok(m[`sl_${s}_sway`].v < 2.5, `${stance} sway ${m[`sl_${s}_sway`].v}`);
  }
});

test('forward bend from the side', () => {
  const pose = (t) => ({ trunkForward: 80 * Math.sin(Math.min(1, t / 3) * Math.PI / 2) });
  const fr = track(movie(pose, 5, { view: 'right' }), 'right', { need: [12, 24, 26, 28] });
  near(summarizeBendSide(fr).metrics.bend_angle.v, 80, 3);
});

test('side standing summary', () => {
  const fr = track(movie(() => ({ trunkForward: 4 }), 3, { view: 'left', noise: 1 }), 'left', { need: NEED.sideL });
  const r = summarizeSide(fr);
  assert.equal(r.quality.level, 'ok');
  near(r.metrics.trunk_forward.v, 4, 0.6);
});

test('back photo: perfect symmetry is zero, a known shape gives the published index', () => {
  const sym = { c7: { x: 500, y: 200 }, shoulderL: { x: 340, y: 240 }, shoulderR: { x: 660, y: 240 }, axillaL: { x: 380, y: 400 }, axillaR: { x: 620, y: 400 },
    waistL: { x: 410, y: 600 }, waistR: { x: 590, y: 600 }, hipL: { x: 390, y: 720 }, hipR: { x: 610, y: 720 }, cleft: { x: 500, y: 800 } };
  const a = backPhotoMetrics(sym, { cmPerPx: 0.1 });
  for (const k of Object.keys(a.metrics)) near(a.metrics[k].v, 0, 1e-9, k);
  // Hand calculation, trunk height 600: C7 30 right -> 5; axilla 120 vs 90 -> 100*30/210; waist 90 vs 110 -> 10;
  // heights: shoulder 12 -> 2, axilla 6 -> 1, waist 18 -> 3.
  const b = backPhotoMetrics({ ...sym, c7: { x: 530, y: 200 }, axillaR: { x: 590, y: 406 }, waistR: { x: 610, y: 618 }, shoulderR: { x: 660, y: 252 } }, { cmPerPx: 0.1 });
  near(b.metrics.bp_potsi.v, 5 + 100 * 30 / 210 + 10 + 2 + 1 + 3, 1e-6);
  near(b.metrics.bp_c7_shift.v, 3, 1e-9);
  assert.ok(b.metrics.bp_shoulder.v > 0 && b.metrics.bp_waist.v > 0, 'right side lower is positive');
  assert.equal(backPhotoMetrics({}).missing, 'c7');
  for (const [o, key] of [[{ shoulderR: sym.shoulderL }, 'shoulderR'], [{ waistR: sym.waistL, waistL: sym.waistR }, 'waistR'], [{ cleft: sym.c7 }, 'cleft']]) { const r = backPhotoMetrics({ ...sym, ...o }, { cmPerPx: 0.1 }); assert.deepEqual([r.metrics, r.misplaced], [{}, key]); }
});

test('session summary averages repeats and keeps them for the personal error', () => {
  const cap = (stepId, repeat, v, q = 'ok') => ({ stepId, repeat, phase: 'pre', quality: { level: q }, metrics: { shoulder_tilt: { v, sd: 0.2, n: 60, q }, trunk_lean: { v: 0, sd: 0, n: 60, q } } });
  const s = summarizeSession([cap('static_front', 1, 1), cap('static_back', 1, 3), cap('static_front', 2, 2), cap('static_back', 2, 4), cap('static_front', 3, 90, 'bad')]);
  near(s.metrics.pre.shoulder_tilt.v, 2.5, 1e-9);
  assert.deepEqual(s.repeats.shoulder_tilt, [2, 3]);
  assert.equal(s.metrics.pre.shoulder_tilt.q, 'ok');
  assert.deepEqual(summarizeSession([]).metrics, { pre: {}, post: {}, single: {} });
});

test('a feature that is mostly missing gives no number instead of a confident one', () => {
  const base = { head_tilt: 0, shoulder_tilt: 1, pelvis_tilt: 0, trunk_lean: 0, body_lean: 0, trunk_shift: 0, head_shift: 0, pelvis_shift: 0, arm_gap: 0, shoulder_yaw: 0, knee_dev_r: 0, knee_dev_l: 0 };
  const still = Array.from({ length: 30 }, (_, i) => ({ t: i * 33, ok: true, f: { ...base, pelvis_yaw: i ? null : 55 } }));
  const s = summarizeStatic(still);
  assert.equal(s.metrics.pelvis_yaw, undefined); assert.equal(s.metrics.shoulder_tilt.v, 1);

  const squat = Array.from({ length: 400 }, (_, i) => { const t = i * 33, c = (t % 3300) / 3300, d = t < 600 || c < 0.2 ? 0 : Math.sin(((c - 0.2) / 0.8) * Math.PI) * 30; return { t, ok: true, f: { leg_len: 90, hip_y: 100 + d, pelvis_shift: 0, pelvis_tilt: 0, trunk_lean: 0, knee_dev_r: 0, knee_dev_l: 0 } }; });
  const q = summarizeSquat(squat);
  assert.ok(q.metrics.sq_reps.v >= 3); assert.equal(q.metrics.sq_yaw_up, undefined); assert.equal(q.metrics.sq_shift_up.v, 0);
});

test('a turn without a steady middle position is refused, not measured from zero', () => {
  const frames = Array.from({ length: 200 }, (_, i) => ({ t: i * 33, ok: i * 33 >= 2500, headYaw: 30, headSource: 'face', f: { shoulder_x: -400, shoulder_yaw: 0 } }));
  const r = summarizeTurn(frames, [{ dir: 'C', t0: 0, t1: 2400 }, { dir: 'R', t0: 2500, t1: 6600 }], {});
  assert.equal(r.quality.level, 'bad'); assert.ok(r.quality.reasons.includes('no_center')); assert.equal(r.metrics.turn_shift_r, undefined); assert.equal(r.metrics.neck_yaw_r, undefined);
});

test('numbers typed in by hand become metrics, and slips are caught before saving', () => {
  const ok = { weight: 80, loadL: 38, loadR: 42, chestIn: 100.5, chestOut: 96, sleep: 7, steps: 6000 }, m = byHandMetrics(ok);
  assert.deepEqual(Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x.v])), { weight: 80, load_diff: 5, chest_expand: 4.5, sleep_h: 7, steps_prev: 6000 });
  assert.equal(byHandProblem(ok, BY_HAND), null); assert.equal(byHandProblem({}, BY_HAND), null); assert.deepEqual(byHandMetrics({}), {});
  assert.deepEqual(Object.keys(byHandMetrics({ loadR: 40, chestIn: 100 })), [], 'half a pair gives nothing');
  for (const [v, text] of [[{ weight: 801 }, /30에서 250/], [{ loadL: 40 }, /모두 적어야/], [{ chestIn: 90, chestOut: 95 }, /들이쉴 때가 더/], [{ weight: 80, loadL: 20, loadR: 30 }, /체중과 많이/], [{ weight: NaN }, /체중/]]) assert.match(byHandProblem(v, BY_HAND), text);
});

test('two good squats are too few, whatever the picture quality was', () => {
  const two = track(movie(squatPose({ reps: 2 }), 12, { view: 'front', noise: 1 }), 'front'), r = summarizeSquat(two);
  assert.equal(r.metrics.sq_reps.v, 2); assert.equal(r.quality.level, 'bad'); assert.ok(r.quality.reasons.includes('few_reps'));
  const patchy = summarizeSquat(two.map((x, i) => (i % 2 ? x : { ...x, ok: false, reason: 'no_person' })));
  assert.equal(patchy.quality.level, 'bad', 'lost tracking stays lost'); assert.ok(patchy.quality.reasons.length >= 1);
});

test('turning against the arrow is refused instead of being read as almost no turn', () => {
  const seg = ['C', 'R', 'C', 'L', 'C', 'R', 'C', 'L', 'C'].map((dir, i) => ({ dir, t0: i * 3000, t1: (i + 1) * 3000 }));
  const run = (sign) => Array.from({ length: 540 }, (_, i) => { const t = i * 50, s = seg[Math.min(8, Math.floor(t / 3000))], p = Math.min(1, (t - s.t0) / 1200); return { t, ok: true, headSource: 'face', headYaw: { C: 0, R: 30, L: -40 }[s.dir] * p * sign, f: { shoulder_x: 0, shoulder_yaw: 0 } }; });
  assert.equal(summarizeTurn(run(1), seg, { kind: 'neck' }).quality.level, 'ok');
  const r = summarizeTurn(run(-1), seg, { kind: 'neck' }); assert.equal(r.quality.level, 'bad'); assert.ok(r.quality.reasons.includes('wrong_way'));
});

test('a step that was done again replaces the first try, even when it came out worse', () => {
  const cap = (v, level = 'ok', more = {}) => ({ stepId: 'squat', repeat: 1, phase: 'pre', source: 'main', quality: { level }, metrics: { sq_depth: { v, q: level } }, ...more });
  const first = cap(30), second = cap(24), film = cap(99, 'ok', { source: 'second', stepId: 'second_squat' });
  assert.equal(summarizeSession([first, film, second]).metrics.pre.sq_depth.v, (24 + 99) / 2); assert.deepEqual([...replacedCaptures([first, film, second])], [first]);
  assert.equal(summarizeSession([first, cap(5, 'bad')]).metrics.pre.sq_depth, undefined);
});

test('the second camera has names of its own', () => {
  const fr = track(movie(() => ({ trunkForward: 4 }), 3, { view: 'right', noise: 1 }), 'right', { need: NEED.sideR }), r = summarizeSecondSide(fr);
  assert.deepEqual(Object.keys(r.metrics).sort(), ['head_forward_2', 'pelvis_forward_2', 'trunk_forward_2']); near(r.metrics.trunk_forward_2.v, 4, 0.6);
});
