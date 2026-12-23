// Turns a recorded capture (frames with time stamps) into metrics. Pure functions, no camera, no DOM.
//
// A frame is { t, f, ok, reason, ...extra } where t is ms from the capture start, f the feature object of features.mjs.
// A metric value is { v, sd, n, q } with q = 'ok' | 'low' (shown, marked) | 'bad' (not used). why: the reason when only this value is weak and its recording is not.
import { LIFTED_HIP } from './features.mjs';
import { mean, median, quantile, robustMean, sd, signedPeak, smooth } from './geometry.mjs';

export const QUALITY = Object.freeze({ minValidRatio: 0.6, lowValidRatio: 0.85, minFrames: 15, maxJitterDeg: 1.5 });

const STATIC_KEYS = ['head_tilt', 'shoulder_tilt', 'pelvis_tilt', 'trunk_lean', 'body_lean', 'trunk_shift', 'head_shift', 'pelvis_shift', 'arm_gap',
  'shoulder_yaw', 'pelvis_yaw', 'twist', 'knee_dev_r', 'knee_dev_l', 'stance_width', 'foot_out_r', 'foot_out_l'];
const SIDE_KEYS = ['head_forward', 'trunk_forward', 'pelvis_forward'];
const nums = (xs) => xs.filter((x) => Number.isFinite(x));
const val = (v, s = 0, n = 1, q = 'ok') => ({ v, sd: s, n, q });

/** Overall quality of a capture. Reasons are codes the UI translates. */
export function captureQuality(frames, { minFrames = QUALITY.minFrames, jitterKey = 'shoulder_tilt', cameraMoved = false } = {}) {
  const ok = frames.filter((x) => x.ok), ratio = frames.length ? ok.length / frames.length : 0;
  const reasons = [];
  let level = 'ok';
  const worse = (l) => { if (l === 'bad' || (l === 'low' && level === 'ok')) level = l; };
  if (ok.length < minFrames) { reasons.push('too_few_frames'); worse('bad'); }
  if (ratio < QUALITY.minValidRatio) { reasons.push('tracking_lost'); worse('bad'); }
  else if (ratio < QUALITY.lowValidRatio) { reasons.push('tracking_patchy'); worse('low'); }
  if (jitterKey && ok.length >= 5) {
    const xs = nums(ok.map((x) => x.f[jitterKey]));
    const jumps = xs.slice(1).map((x, i) => Math.abs(x - xs[i]));
    if (jumps.length && median(jumps) > QUALITY.maxJitterDeg) { reasons.push('jitter'); worse('low'); }
  }
  if (cameraMoved) { reasons.push('camera_moved'); worse('low'); }
  if (ok.some((x) => x.lone)) { reasons.push('one_look'); worse('low'); } // read in another way than on the other days
  const lost = {};
  for (const x of frames) if (!x.ok && x.reason) lost[x.reason] = (lost[x.reason] ?? 0) + 1;
  return { level, reasons, validRatio: ratio, n: ok.length, lost };
}

export const QUALITY_TEXT = Object.freeze({
  too_few_frames: '쓸 수 있는 화면이 너무 적어요',
  tracking_lost: '몸을 자주 놓쳤어요',
  tracking_patchy: '몸을 가끔 놓쳤어요',
  jitter: '점이 많이 떨렸어요',
  camera_moved: '재는 동안 카메라가 움직였어요',
  one_look: '뒤집은 화면에서 같은 사람을 못 찾아 한 번만 봤어요',
  moved: '재는 동안 몸이 움직였어요',
  weak_signal: '숨 움직임이 뚜렷하지 않아요',
  chest_lost: '가슴 움직임을 못 따라가서 어깨만 봤어요',
  few_reps: '반복 횟수를 충분히 찾지 못했어요',
  no_lift: '발을 든 것을 못 봤어요',
  no_raise: '뒤꿈치를 든 횟수가 없어요',
  cut_short: '끝까지 하기 전에 끝냈어요',
  left_picture: '도중에 화면에서 안 보였어요',
  head_turned: '얼굴이 정면이 아니었어요',
  sensor_gap: '폰 신호가 끊겼어요',
  bend_shallow: '덜 숙였어요',
  no_center: '가운데를 보는 자세를 못 잡았어요',
  wrong_way: '안내한 쪽과 반대로 돌았어요',
  no_scale: '키 환산을 못 해 cm 값이 어림값이에요',
  far_turn: '45도를 넘게 돌아 각도가 덜 정확해요',
  no_face: '얼굴이 안 보여 각도를 어림했어요',
  out_of_step: '좌우 가슴이 따로 움직여 차이를 믿기 어려워요',
});

/** A metric needs its own samples: at least 8, and in more than half of the usable frames. Otherwise it stays absent. */
const enough = (xs, frames) => xs.length >= 8 && xs.length > frames.length / 2;

function collect(frames, keys, q) {
  const ok = frames.filter((x) => x.ok), out = {};
  for (const k of keys) {
    const xs = nums(ok.map((x) => x.f[k]));
    if (enough(xs, ok)) out[k] = val(robustMean(xs), sd(xs), xs.length, q);
  }
  return out;
}

/** Quiet standing, front or back. */
export function summarizeStatic(frames, opts = {}) {
  const quality = captureQuality(frames, opts);
  const metrics = collect(frames, STATIC_KEYS, quality.level);
  const sway = metrics.body_lean?.sd ?? 0;
  if (quality.level === 'ok' && sway > 1.2) { quality.level = 'low'; quality.reasons.push('moved'); for (const m of Object.values(metrics)) m.q = 'low'; }
  return { quality, metrics };
}

/** Quiet standing, side view. */
export function summarizeSide(frames, opts = {}) {
  const quality = captureQuality(frames, { ...opts, jitterKey: 'trunk_forward' });
  return { quality, metrics: collect(frames, SIDE_KEYS, quality.level) };
}

/** The same from the second camera, under its own names: it stands elsewhere and has its own tilt, so the two are never averaged. */
const SECOND = { head_forward: 'head_forward_2', trunk_forward: 'trunk_forward_2', pelvis_forward: 'pelvis_forward_2' };
export function summarizeSecondSide(frames, opts) {
  const { quality, metrics } = summarizeSide(frames, opts);
  return { quality, metrics: Object.fromEntries(Object.entries(metrics).map(([k, m]) => [SECOND[k], m])) };
}

/** Metrics whose error from a tilted camera changes sign when the person turns around. */
export const ROLL_KEYS = Object.freeze(['head_tilt', 'shoulder_tilt', 'pelvis_tilt', 'trunk_lean', 'body_lean', 'trunk_shift', 'head_shift', 'pelvis_shift', 'arm_gap',
  'shoulder_yaw', 'pelvis_yaw', 'twist', 'knee_dev_r', 'knee_dev_l', 'stance_width']);
/** From behind the heels hide the toes. */
const FRONT_ONLY = ['foot_out_r', 'foot_out_l'];

/**
 * Average a front and a back capture. The person's own asymmetry has the same sign in both, the camera's tilt has the
 * opposite sign, so the mean keeps the person and the half difference estimates the camera.
 * With only one view, as in a glance, the value stands as it is; when the other one was tried and failed it is marked 'low'.
 */
export function combineFrontBack(front, back) {
  const out = {};
  for (const k of ROLL_KEYS) {
    const a = front?.[k], b = back?.[k];
    if (a && b && a.q !== 'bad' && b.q !== 'bad') out[k] = val((a.v + b.v) / 2, Math.hypot(a.sd, b.sd) / 2, a.n + b.n, a.q === 'ok' && b.q === 'ok' ? 'ok' : 'low');
    else {
      const one = a && a.q !== 'bad' ? a : b && b.q !== 'bad' ? b : null;
      if (one) out[k] = a && b ? { ...one, q: 'low' } : one;
    }
  }
  for (const k of FRONT_ONLY) if (front?.[k] && front[k].q !== 'bad') out[k] = front[k];
  const rolls = ['shoulder_tilt', 'trunk_lean', 'body_lean'].filter((k) => front?.[k] && back?.[k]).map((k) => (back[k].v - front[k].v) / 2);
  if (rolls.length >= 2) out.camera_roll = val(median(rolls), sd(rolls), rolls.length);
  return out;
}

// --- squat ------------------------------------------------------------------------------------------------------------

/** Find squat repetitions in a hip-height series (cm, growing downwards). Returns [{start, bottom, end}] as indices. */
export function findReps(ts, hipY, legLen, { minDepth = 0.12 } = {}) {
  if (ts.length < 10 || !(legLen > 0)) return { reps: [], standing: null, depth: [] };
  const y = smooth(ts, hipY, 160);
  const standing = quantile(y, 0.1);
  const depth = y.map((v) => (v - standing) / legLen);
  const deepest = quantile(depth, 0.97);
  if (deepest < minDepth) return { reps: [], standing, depth };
  const hi = Math.max(minDepth * 0.8, deepest * 0.5), lo = Math.max(0.03, deepest * 0.15);
  const reps = [];
  let i = 0;
  while (i < depth.length) {
    if (depth[i] < hi) { i++; continue; }
    let a = i; while (a > 0 && depth[a] > lo) a--;
    let b = i; while (b < depth.length - 1 && depth[b] > lo) b++;
    let m = a; for (let j = a; j <= b; j++) if (depth[j] > depth[m]) m = j;
    // A repetition cut off by the start or end of the recording does not count.
    if (depth[a] <= lo && depth[b] <= lo && ts[b] - ts[a] > 600) reps.push({ start: a, bottom: m, end: b });
    i = b + 1;
  }
  return { reps, standing, depth };
}

const SQUAT_DEV = { shift: 'pelvis_shift', yaw: 'pelvis_yaw', tilt: 'pelvis_tilt', lean: 'trunk_lean', kneeR: 'knee_dev_r', kneeL: 'knee_dev_l' };

/**
 * Squats seen from the front or from behind. Every value is a change from the person's own standing position just
 * before the repetition, because single-camera angles are trustworthy as change, not as absolute angles.
 * imu: optional [[t, yawRightDeg], ...] from the phone on the sacrum, on the same clock.
 */
export function summarizeSquat(frames, { cameraMoved = false, imu = null, minReps = 3 } = {}) {
  const quality = captureQuality(frames, { cameraMoved, jitterKey: null });
  const ok = frames.filter((x) => x.ok);
  const ts = ok.map((x) => x.t);
  const leg = median(nums(ok.slice(0, Math.max(5, Math.round(ok.length * 0.1))).map((x) => x.f.leg_len)));
  const { reps, depth } = findReps(ts, ok.map((x) => x.f.hip_y), leg);
  const series = {};
  for (const [name, key] of Object.entries(SQUAT_DEV)) {
    const raw = ok.map((x) => x.f[key]), first = raw.find(Number.isFinite); let last = first;
    // Short gaps keep the last seen value; a feature that is mostly missing gives no number at all.
    if (nums(raw).length >= raw.length * 0.8 && raw.length) series[name] = smooth(ts, raw.map((v) => (last = Number.isFinite(v) ? v : last)), 120);
  }
  const perRep = reps.map((r) => {
    const ref = {}, from = ts[r.start] - 500;
    const idx = []; for (let j = r.start; j >= 0 && ts[j] >= from; j--) idx.push(j);
    for (const name in series) ref[name] = median(idx.map((j) => series[name][j]));
    const dev = (name, a, b) => !series[name] ? null : signedPeak(series[name].slice(a, b + 1).map((x) => x - ref[name]), 0.97);
    const o = {
      tStart: ts[r.start], tBottom: ts[r.bottom], tEnd: ts[r.end], depth: depth[r.bottom] * 100, upTime: (ts[r.end] - ts[r.bottom]) / 1000,
      shiftDown: dev('shift', r.start, r.bottom), shiftUp: dev('shift', r.bottom, r.end),
      yawUp: dev('yaw', r.bottom, r.end), tiltUp: dev('tilt', r.bottom, r.end), leanUp: dev('lean', r.bottom, r.end),
      kneeR: dev('kneeR', r.start, r.end), kneeL: dev('kneeL', r.start, r.end),
    };
    if (imu?.length) {
      const before = imu.filter(([t]) => t >= o.tStart - 400 && t <= o.tStart + 50).map((x) => x[1]);
      const up = imu.filter(([t]) => t >= o.tBottom && t <= o.tEnd).map((x) => x[1]);
      if (before.length >= 3 && up.length >= 5) { const z = median(before); o.yawUpImu = signedPeak(up.map((x) => x - z), 0.97); }
    }
    return o;
  });
  if (reps.length < minReps) { quality.reasons.push('few_reps'); quality.level = 'bad'; }
  const q = quality.level, metrics = { sq_reps: val(reps.length, 0, ok.length, q === 'bad' ? 'bad' : 'ok') };
  const put = (key, field) => {
    const xs = nums(perRep.map((r) => r[field]));
    if (xs.length) metrics[key] = val(mean(xs), sd(xs), xs.length, q);
  };
  put('sq_depth', 'depth'); put('sq_up_time', 'upTime'); put('sq_shift_up', 'shiftUp'); put('sq_shift_down', 'shiftDown');
  put('sq_yaw_up', 'yawUp'); put('sq_tilt_up', 'tiltUp'); put('sq_lean_up', 'leanUp'); put('sq_knee_r', 'kneeR'); put('sq_knee_l', 'kneeL');
  put('sq_yaw_up_imu', 'yawUpImu');
  return { quality, metrics, detail: { reps: perRep } };
}

// --- seated turning -----------------------------------------------------------------------------------------------------

/**
 * segments: [{dir:'C'|'R'|'L', t0, t1}] as prompted. Values come from the second part of each hold.
 * Each frame may carry headYaw (degrees, + right), headSource ('face'|'pose') and f.shoulder_x (cm), f.shoulder_yaw.
 */
export function summarizeTurn(frames, segments, { cameraMoved = false, imu = null, kind = 'neck' } = {}) {
  const quality = captureQuality(frames, { cameraMoved, jitterKey: null });
  const ok = frames.filter((x) => x.ok);
  const hold = (s) => ok.filter((x) => x.t >= s.t0 + (s.t1 - s.t0) * 0.45 && x.t <= s.t1);
  const centre = segments.filter((s) => s.dir === 'C').flatMap(hold);
  // Without a steady middle position there is nothing to compare a turn with.
  const zero = (get) => { const xs = nums(centre.map(get)); return xs.length >= 5 ? median(xs) : null; };
  const x0 = zero((x) => x.f.shoulder_x), yaw0 = zero((x) => x.headYaw), sYaw0 = zero((x) => x.f.shoulder_yaw);
  const imuHold = (s) => (imu ?? []).filter(([t]) => t >= s.t0 + (s.t1 - s.t0) * 0.45 && t <= s.t1).map((r) => r[1]);
  const imu0 = imu ? median(segments.filter((s) => s.dir === 'C').flatMap(imuHold)) : null;
  const metrics = {}, detail = { segments: [] };
  const res = { R: {}, L: {} };
  for (const dir of ['R', 'L']) {
    const sign = dir === 'R' ? 1 : -1;
    const turns = [], shifts = [], trunk = [], trunkImu = [];
    let weak = false;
    for (const s of segments.filter((q) => q.dir === dir)) {
      const fr = hold(s);
      const ys = nums(fr.map((x) => (x.headYaw == null || yaw0 === null ? null : sign * (x.headYaw - yaw0))));
      if (ys.length >= 5) turns.push(quantile(ys, 0.8));
      if (fr.filter((x) => x.headSource === 'pose').length > fr.length / 2) weak = true;
      const xs = x0 === null ? [] : nums(fr.map((x) => x.f.shoulder_x - x0));
      if (xs.length >= 5) shifts.push(median(xs));
      const tr = nums(fr.map((x) => (x.f.shoulder_yaw == null || sYaw0 === null ? null : sign * (x.f.shoulder_yaw - sYaw0))));
      if (tr.length >= 5) trunk.push(quantile(tr, 0.8));
      const im = imu0 === null ? [] : imuHold(s).map((y) => sign * (y - imu0));
      if (im.length >= 10) trunkImu.push(quantile(im, 0.8));
      detail.segments.push({ dir, t0: s.t0, t1: s.t1, turn: turns.at(-1) ?? null, shift: shifts.at(-1) ?? null });
    }
    Object.assign(res[dir], { turns, shifts, trunk, trunkImu, weak });
  }
  if (x0 === null) { quality.level = 'bad'; quality.reasons.push('no_center'); }
  // Turned the other way than asked: the angle would be stored under the wrong side. One such hold spoils the average too.
  const against = (xs, limit) => xs.some((v) => v < -limit);
  if (['R', 'L'].some((d) => (kind === 'neck' ? against(res[d].turns, 6) : against(res[d].trunkImu.length ? res[d].trunkImu : res[d].trunk, 10)))) { quality.level = 'bad'; quality.reasons.push('wrong_way'); }
  const q = quality.level;
  for (const [dir, low] of [['R', 'r'], ['L', 'l']]) {
    const r = res[dir];
    if (kind === 'neck' && r.turns.length) {
      const v = mean(r.turns);
      const why = q !== 'ok' ? null : r.weak ? 'no_face' : v > 45 ? 'far_turn' : null;
      metrics[`neck_yaw_${low}`] = { ...val(v, sd(r.turns), r.turns.length, why ? 'low' : q), ...(why && { why }) };
    }
    if (r.shifts.length) metrics[`turn_shift_${low}`] = val(mean(r.shifts), sd(r.shifts), r.shifts.length, q);
    if (r.trunk.length) metrics[`trunk_yaw_${low}`] = val(mean(r.trunk), sd(r.trunk), r.trunk.length, q);
    if (r.trunkImu.length) metrics[`trunk_yaw_${low}_imu`] = val(mean(r.trunkImu), sd(r.trunkImu), r.trunkImu.length, 'ok');
  }
  // With the trunk turning too, the shift and the head angle mean something else, so they stay out of the neck series.
  if (kind === 'trunk') { delete metrics.turn_shift_r; delete metrics.turn_shift_l; }
  const a = metrics.neck_yaw_r, b = metrics.neck_yaw_l;
  if (a && b) metrics.neck_yaw_diff = val(a.v - b.v, Math.hypot(a.sd, b.sd), Math.min(a.n, b.n), a.q === 'ok' && b.q === 'ok' ? 'ok' : 'low');
  return { quality, metrics, detail };
}

// --- single-leg stance ----------------------------------------------------------------------------------------------------

/** stance: 'R' or 'L'. base: features of quiet two-leg standing from the same session (optional). */
export function summarizeSingleLeg(frames, { stance, base = null, cameraMoved = false, targetMs = 20000 } = {}) {
  const quality = captureQuality(frames, { cameraMoved, jitterKey: null });
  const ok = frames.filter((x) => x.ok), ts = ok.map((x) => x.t);
  const R = stance === 'R', side = R ? 'r' : 'l', metrics = {};
  if (ok.length < 15) return { quality, metrics, detail: {} };
  const leg = median(ok.map((x) => x.f.leg_len));
  const lift = smooth(ts, ok.map((x) => (R ? x.f.ankle_r_y - x.f.ankle_l_y : x.f.ankle_l_y - x.f.ankle_r_y) / leg), 200);
  const on = 0.05, first = lift.findIndex((v) => v > on);
  if (first < 0) { quality.level = 'bad'; quality.reasons.push('no_lift'); return { quality, metrics, detail: {} }; }
  let last = first, below = 0;
  for (let i = first; i < lift.length; i++) {
    if (lift[i] > on * 0.6) { last = i; below = 0; } else if (ts[i] - ts[last] > 250) { below = 1; break; }
  }
  const held = Math.min(ts[last] - ts[first], targetMs), q = quality.level;
  const seg = ok.slice(first, last + 1), st = seg.map((x) => x.t);
  const before = ok.slice(0, first).filter((x) => x.t < ts[first] - 300);
  const ref = (k) => { const xs = nums(before.map((x) => x.f[k])); return xs.length >= 5 ? median(xs) : base?.[k] ?? null; };
  metrics[`sl_${side}_time`] = val(held / 1000, 0, 1, q);
  if (seg.length >= 15) {
    const settled = seg.filter((x) => x.t > ts[first] + 700), tt = settled.map((x) => x.t);
    if (settled.length >= 15) {
      const x = smooth(tt, settled.map((v) => v.f.hip_x), 300);
      let path = 0; for (let i = 1; i < x.length; i++) path += Math.abs(x[i] - x[i - 1]);
      metrics[`sl_${side}_sway`] = val(path / ((tt.at(-1) - tt[0]) / 1000), 0, settled.length, q);
      const change = (k) => { const z = ref(k); return z === null ? [] : nums(settled.map((v) => v.f[k] - z)); }, tilt = change('pelvis_tilt'), lean = change('trunk_lean');
      // Pelvis tilt is + when the right side is lower. On the right leg the lifted side is the left one.
      if (enough(tilt, settled)) metrics[`sl_${side}_drop`] = val((R ? -1 : 1) * median(tilt) + LIFTED_HIP, sd(tilt), tilt.length, q);
      if (enough(lean, settled)) metrics[`sl_${side}_lean`] = val((R ? 1 : -1) * median(lean), sd(lean), lean.length, q);
    }
  }
  return { quality, metrics, detail: { liftAt: st[0], downAt: below ? ts[last] : null, heldMs: held } };
}

/** Forward bend seen from the side. */
export function summarizeBendSide(frames, { cameraMoved = false } = {}) {
  const quality = captureQuality(frames, { cameraMoved, jitterKey: null });
  const xs = nums(frames.filter((x) => x.ok).map((x) => x.f.trunk_forward));
  const metrics = {};
  if (xs.length >= 10) metrics.bend_angle = val(quantile(xs, 0.95), 0, xs.length, quality.level);
  return { quality, metrics };
}

// --- back photo -------------------------------------------------------------------------------------------------------------

export const BACK_POINTS = Object.freeze([
  ['c7', '목 아래 가장 튀어나온 뼈'],
  ['shoulderL', '왼쪽 어깨 끝'], ['shoulderR', '오른쪽 어깨 끝'],
  ['axillaL', '왼쪽 겨드랑이 주름 맨 위'], ['axillaR', '오른쪽 겨드랑이 주름 맨 위'],
  ['waistL', '왼쪽 허리 가장 들어간 곳'], ['waistR', '오른쪽 허리 가장 들어간 곳'],
  ['hipL', '왼쪽 골반 가장 튀어나온 바깥쪽'], ['hipR', '오른쪽 골반 가장 튀어나온 바깥쪽'],
  ['cleft', '엉덩이 골이 시작되는 곳'],
]);

/**
 * points: {name: {x, y}} in picture pixels, photo taken from behind (person's right is picture right).
 * POTSI after Stolinski 2017 (10.1186/s13013-017-0146-7): FAI-C7 and the height differences are divided by the
 * C7-to-cleft height, the width differences by the trunk width at that level; six parts, each times 100.
 */
export function backPhotoMetrics(points, { cmPerPx = null, rollDeg = 0 } = {}) {
  const c = Math.cos((rollDeg * Math.PI) / 180), s = Math.sin((rollDeg * Math.PI) / 180);
  const p = {};
  for (const [k] of BACK_POINTS) {
    const q = points[k];
    if (!q) return { metrics: {}, missing: k };
    p[k] = { X: c * q.x + s * q.y, y: -s * q.x + c * q.y };
  }
  // Points in one place or on the wrong side would give a value that looks like a good one.
  const long = p.cleft.y - p.c7.y; if (!(long > 0.5 * (p.shoulderR.X - p.shoulderL.X))) return { metrics: {}, misplaced: 'cleft' };
  for (const k of ['shoulder', 'axilla', 'waist', 'hip']) if (!(p[`${k}R`].X - p[`${k}L`].X > 0.15 * long)) return { metrics: {}, misplaced: `${k}R` };
  const tilt = (l, r) => (Math.atan2(r.y - l.y, Math.abs(r.X - l.X)) * 180) / Math.PI;
  // How sharply the waist cuts in: 180 minus the angle axilla-waist-hip.
  const cut = (a, w, h) => {
    const u = [a.X - w.X, a.y - w.y], v = [h.X - w.X, h.y - w.y];
    return 180 - (Math.atan2(Math.abs(u[0] * v[1] - u[1] * v[0]), u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI;
  };
  const e = Math.abs(p.cleft.y - p.c7.y) || 1, m = p.cleft.X;
  const width = (l, r) => { const a = Math.abs(m - l.X), b = Math.abs(r.X - m); return (100 * Math.abs(a - b)) / (a + b || 1); };
  const height = (l, r) => (100 * Math.abs(l.y - r.y)) / e;
  const parts = {
    faiC7: (100 * Math.abs(p.c7.X - m)) / e, faiA: width(p.axillaL, p.axillaR), faiT: width(p.waistL, p.waistR),
    hdiS: height(p.shoulderL, p.shoulderR), hdiA: height(p.axillaL, p.axillaR), hdiT: height(p.waistL, p.waistR),
  };
  const metrics = {
    bp_shoulder: val(tilt(p.shoulderL, p.shoulderR)), bp_axilla: val(tilt(p.axillaL, p.axillaR)), bp_waist: val(tilt(p.waistL, p.waistR)),
    bp_waist_angle: val(cut(p.axillaR, p.waistR, p.hipR) - cut(p.axillaL, p.waistL, p.hipL)),
    bp_potsi: val(Object.values(parts).reduce((a, b) => a + b, 0)),
  };
  if (cmPerPx) metrics.bp_c7_shift = val((p.c7.X - m) * cmPerPx);
  return { metrics, parts };
}

// --- numbers typed in by hand ---------------------------------------------------------------------------------------------------

/** What is wrong with the typed numbers, in one sentence, or null. A half pair says nothing, so it is asked for. */
export function byHandProblem(v, fields) {
  for (const f of fields) if (v[f.id] !== undefined && !(v[f.id] >= f.min && v[f.id] <= f.max)) return `${f.label} 칸은 ${f.min}에서 ${f.max} 사이의 숫자로 적으세요`;
  if ((v.loadL === undefined) !== (v.loadR === undefined)) return '두 발 무게는 왼발과 오른발을 모두 적어야 계산해요';
  if ((v.chestIn === undefined) !== (v.chestOut === undefined)) return '가슴둘레는 들이쉴 때와 내쉴 때를 모두 적어야 계산해요';
  if (v.chestIn < v.chestOut) return '가슴둘레는 들이쉴 때가 더 커요. 두 칸을 확인하세요';
  if (v.weight !== undefined && v.loadL !== undefined && Math.abs(v.loadL + v.loadR - v.weight) > 0.1 * v.weight) return '두 체중계의 합이 체중과 많이 달라요. 숫자를 확인하세요';
  return null;
}

/** Typed numbers as metrics, so charts and exports treat them like any other value. */
export function byHandMetrics(v) {
  const m = {}, put = (key, x) => { if (Number.isFinite(x)) m[key] = { v: x, n: 1, q: 'ok' }; };
  put('weight', v.weight);
  put('load_diff', 100 * (v.loadR - v.loadL) / (v.loadR + v.loadL));
  put('chest_expand', v.chestIn - v.chestOut);
  put('sleep_h', v.sleep);
  put('steps_prev', v.steps);
  put('gait_asym', v.gait);
  return m;
}

// --- session summary ----------------------------------------------------------------------------------------------------------

const HIDDEN = new Set(['body_lean']);

/** The same step done again: the last one counts, even when it came out badly, because the person rejected the earlier one. */
const captureSlot = (c) => `${c.phase}|${c.stepId}|${c.repeat ?? 1}|${c.source ?? 'main'}`;
export function replacedCaptures(all) {
  const latest = new Map(all.map((c) => [captureSlot(c), c]));
  return new Set(all.filter((c) => latest.get(captureSlot(c)) !== c));
}

/** Build summary.metrics and summary.repeats from the captures of one session. */
export function summarizeSession(all) {
  const metrics = { pre: {}, post: {}, single: {} }, repeats = {}, gone = replacedCaptures(all), captures = all.filter((c) => !gone.has(c));
  for (const phase of ['pre', 'post', 'single']) {
    const caps = captures.filter((c) => c.phase === phase && c.quality?.level !== 'bad');
    const perRepeat = new Map();
    const add = (rep, key, m) => {
      if (HIDDEN.has(key) || !m || m.q === 'bad' || !Number.isFinite(m.v)) return;
      if (!perRepeat.has(key)) perRepeat.set(key, new Map());
      const slot = perRepeat.get(key);
      if (!slot.has(rep)) slot.set(rep, []);
      slot.get(rep).push(m);
    };
    for (const rep of new Set(caps.map((c) => c.repeat ?? 1))) {
      const of = (id) => caps.filter((c) => (c.repeat ?? 1) === rep && c.stepId === id).at(-1);
      const front = of('static_front'), back = of('static_back');
      if (front || back) for (const [k, m] of Object.entries(combineFrontBack(front?.metrics, back?.metrics))) add(rep, k, m);
      for (const c of caps) {
        if ((c.repeat ?? 1) !== rep || c.stepId === 'static_front' || c.stepId === 'static_back') continue;
        for (const [k, m] of Object.entries(c.metrics ?? {})) add(rep, k, m);
      }
    }
    for (const [key, slots] of perRepeat) {
      const each = [...slots.values()].map((ms) => ({ v: mean(ms.map((m) => m.v)), low: ms.some((m) => m.q === 'low') }));
      metrics[phase][key] = { v: mean(each.map((x) => x.v)), q: each.every((x) => x.low) ? 'low' : 'ok' };
      // Repeats feed the personal error. Phases are never mixed: a real change by exercise would look like error.
      const clean = each.filter((x) => !x.low).map((x) => x.v);
      if (clean.length >= 2 && !repeats[key]) repeats[key] = clean;
    }
  }
  // Each leg is a step of its own; how they differ is only known when both are there.
  const { hr_r_reps: r, hr_l_reps: l } = metrics.single; if (r && l) metrics.single.hr_diff = { v: r.v - l.v, q: r.q === 'ok' && l.q === 'ok' ? 'ok' : 'low' };
  return { metrics, repeats };
}
