import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry } from './fixtures/body.mjs';
import { face, turned } from './fixtures/face.mjs';
import { createRegionTracker, pickCorners, toGray } from '../shared/flow.mjs';
import { breathRate, summarizeBreath, summarizeDeepBreath } from '../shared/breath.mjs';
import { averageFlipped, faceGate, facePhotoMetrics, guessFacePoints, jawFeatures, mmPerPixel, readFace, summarizeJawClosed, summarizeJawOpen } from '../shared/jaw.mjs';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

/** A smooth random texture shifted by a sub-pixel amount, like skin with a few marks. */
function texture(w, h, dx, dy, { seed = 1, noise = 0, blobs = 60 } = {}) {
  const r = mulberry(seed), spots = Array.from({ length: blobs }, () => [r() * w, r() * h, 2 + r() * 4, (r() - 0.5) * 90]);
  const n = mulberry(seed + 1000 + Math.round(dx * 997 + dy * 113)), data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 130;
    for (const [sx, sy, s, a] of spots) { const d = (x - dx - sx) ** 2 + (y - dy - sy) ** 2; if (d < 9 * s * s) v += a * Math.exp(-d / (2 * s * s)); }
    data[y * w + x] = v + noise * (n() - 0.5) * 2;
  }
  return { data, w, h };
}

test('optical flow measures sub-pixel movement and returns to zero', () => {
  const tr = createRegionTracker(texture(160, 160, 0, 0, { noise: 3 }));
  assert.ok(tr.points.length >= 8);
  for (const [dx, dy] of [[0.4, -0.7], [2.3, -3.1], [6.5, 4.2], [0, 0]]) {
    const r = tr.update(texture(160, 160, dx, dy, { noise: 3 }));
    assert.ok(r.ok); near(r.dx, dx, 0.12); near(r.dy, dy, 0.12);
  }
});

test('a change of camera exposure is not read as movement, and a moved camera still is', () => {
  const base = texture(160, 160, 0, 0, { noise: 2 }), tr = createRegionTracker(base);
  const lit = (img, gain, add) => ({ ...img, data: img.data.map((v) => Math.max(0, Math.min(255, v * gain + add))) });
  for (const [gain, add] of [[0.7, 0], [1.25, 8], [0.85, -25], [1, 40]]) {
    const r = tr.update(lit(texture(160, 160, 0, 0, { noise: 2 }), gain, add));
    assert.ok(r.ok, `gain ${gain} offset ${add}`); near(r.dx, 0, 0.15); near(r.dy, 0, 0.15);
    const m = tr.update(lit(texture(160, 160, 3, -2, { noise: 2 }), gain, add));
    assert.ok(m.ok); near(m.dx, 3, 0.2); near(m.dy, -2, 0.2);
  }
});

test('a flat area gives no movement value instead of a wrong one', () => {
  const flat = { data: new Float32Array(100 * 100).fill(120), w: 100, h: 100 };
  assert.equal(pickCorners(flat).length, 0);
  assert.equal(createRegionTracker(flat).update(flat).ok, false);
  const g = toGray(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);
  near(g.data[0], 76.2, 0.1); near(g.data[1], 149.7, 0.1);
});

const breathe = ({ rate = 14, shoulder = 0.5, r = 0.4, l = 0.25, sway = 0, noise = 0.02, seconds = 30, seed = 3 } = {}) => {
  const n = mulberry(seed), g = () => (n() + n() + n() - 1.5) * noise, out = [];
  for (let t = 0; t < seconds; t += 1 / 15) {
    const p = 0.5 - 0.5 * Math.cos(2 * Math.PI * t * rate / 60), s = sway * Math.sin(t * 0.9), d = 0.05 * t;
    out.push({ t: t * 1000, shoulderX: s, shoulderY: 40 - shoulder * p + d + g(),
      chestR: { dx: 0.6 * r * p + s + g(), dy: -0.8 * r * p + d + g(), ok: true }, chestL: { dx: -0.6 * l * p + s + g(), dy: -0.8 * l * p + d + g(), ok: true } });
  }
  return out;
};

test('breathing rate, shoulder rise and the side difference', () => {
  for (const rate of [6, 14, 22]) {
    const { metrics: m, quality } = summarizeBreath(breathe({ rate, seconds: 45 }));
    assert.equal(quality.level, 'ok', `${rate} ${quality.reasons}`);
    near(m.br_rate.v, rate, 0.8, 'rate');
  }
  const { metrics: m } = summarizeBreath(breathe({ seconds: 40 }));
  near(m.br_shoulder.v, 0.5, 0.1); near(m.br_chest.v, 0.26, 0.06);
  near(m.br_lr.v, 100 * (0.4 - 0.25) / 0.325, 12, 'right side moves more');
  assert.ok(summarizeBreath(breathe({ r: 0.2, l: 0.4, seconds: 40 })).metrics.br_lr.v < -40);
});

test('swaying does not fake a side difference', () => {
  const { metrics: m } = summarizeBreath(breathe({ r: 0.35, l: 0.35, sway: 0.4, seconds: 40 }));
  near(m.br_lr.v, 0, 15);
});

test('no rhythm means no number', () => {
  const n = mulberry(9), xs = Array.from({ length: 450 }, (_, i) => ({ t: i * 66, shoulderY: 40 + (n() - 0.5) * 0.05, chestR: { ok: false }, chestL: { ok: false } }));
  const r = summarizeBreath(xs);
  assert.equal(r.quality.level, 'bad'); assert.deepEqual(r.metrics, {});
  assert.equal(breathRate([1, 2, 3]).rate, null);
});

const feat = (o) => { const f = face(o); return jawFeatures(f.lm, f.w, f.h); };

test('chin offset in millimetres is signed by body side and survives head turn and tilt', () => {
  near(feat({ dev: -3 }).jaw_dev, -3, 0.05, 'left');
  near(feat({ dev: 4 }).jaw_dev, 4, 0.05, 'right');
  near(feat({ dev: 4, yaw: 5, roll: 6 }).jaw_dev, 4, 0.25);
  near(feat({ dev: 4 }).jaw_angle, Math.atan(4 / 111) * 180 / Math.PI, 0.1);
  near(feat({ mouthTilt: 3 }).mouth_tilt, 3, 0.2);
  near(feat({ mouthTilt: 3, roll: 6 }).mouth_tilt, 3, 0.3, 'head tilt does not leak in');
  near(feat({ gap: 30 }).gap, 30, 0.2);
});

test('averaging with the flipped picture keeps the person and removes a one-sided model error', () => {
  const a = feat({ dev: 4 }), b = feat({ dev: 4, flip: true });
  near(b.jaw_dev, -4, 0.05);
  const biased = averageFlipped({ ...a, jaw_dev: a.jaw_dev + 1.2 }, { ...b, jaw_dev: b.jaw_dev + 1.2 });
  near(biased.jaw_dev, 4, 0.05);
});

test('what a turned head adds to the chin on real faces is taken out again, in both looks', () => {
  // The model moves the chin by 0.4 mm for each degree of turn: a chin at 4 mm reads as 6 mm with the head turned 5 degrees.
  const read = (yaw, flip = false) => { const f = face({ dev: 4 + 0.4 * yaw, flip }); return readFace({ lm: f.lm, matrix: turned(flip ? -yaw : yaw) }, f.w, f.h); };
  for (const yaw of [-5, 0, 5]) { const a = read(yaw), b = read(yaw, true); near(a.j.jaw_dev, 4, 0.05); near(a.j.jaw_angle, 2.06, 0.2); near(a.angles.yaw, yaw, 0.01); near(b.angles.yaw, -yaw, 0.01); near(averageFlipped(a.j, b.j).jaw_dev, 4, 0.05); }
  const f = face({ dev: 4 }); near(readFace({ lm: f.lm, matrix: null }, f.w, f.h).j.jaw_dev, 4, 0.05, 'no angle, nothing taken out');
});

test('a face beside the middle of the picture does not count as a turned one', () => {
  const f = face({ dev: 4, place: 400 }), r = readFace({ lm: f.lm, matrix: turned(5.4) }, f.w, f.h); // what the model reports for a straight face there
  near(r.angles.yaw, 0, 0.1); near(r.j.jaw_dev, 4, 0.1); assert.equal(faceGate(r.angles, r.j), '');
});

test('a chin placed by hand gives its distance from the middle line of the eyes, whatever the tilt of the head', () => {
  for (const roll of [-6, 0, 6]) {
    const f = face({ dev: 4, roll, mouthTilt: 3 }), p = guessFacePoints(f.lm, f.w, f.h), scale = { mmPerPx: mmPerPixel(jawFeatures(f.lm, f.w, f.h).irisPx) }, { metrics: m, foot } = facePhotoMetrics(p, scale);
    near(m.fp_jaw.v, 4, 0.05, `right, head tilted ${roll}`); near(m.fp_mouth.v, 3, 0.1, 'right corner lower');
    near(Math.hypot(foot.x - p.chin.x, foot.y - p.chin.y) * scale.mmPerPx, 4, 0.05, 'the line ends beside the chin');
    near(facePhotoMetrics({ ...p, chin: { x: foot.x, y: foot.y } }, scale).metrics.fp_jaw.v, 0, 1e-6);
    near(facePhotoMetrics(p, { ...scale, yaw: -2 }).metrics.fp_jaw.v, 5, 0.05, 'a head turned to the left carries the chin along');
  }
  assert.equal(facePhotoMetrics({}, { mmPerPx: 1 }).missing, 'chin');
});

test('face photo points in one place or on the wrong side give no value', () => {
  const f = face({ dev: 4 }), p = guessFacePoints(f.lm, f.w, f.h), scale = { mmPerPx: mmPerPixel(jawFeatures(f.lm, f.w, f.h).irisPx) }, read = (o) => facePhotoMetrics({ ...p, ...o }, scale);
  assert.equal(read({}).misplaced, undefined);
  for (const [o, key] of [[{ eyeL: p.eyeR }, 'eyeL'], [{ eyeL: p.eyeR, eyeR: p.eyeL }, 'eyeL'], [{ mouthL: p.mouthR }, 'mouthL'], [{ chin: p.eyeR }, 'chin']]) {
    const r = read(o); assert.deepEqual([r.metrics, r.misplaced], [{}, key]); assert.ok(Number.isFinite(r.foot.x) && Number.isFinite(r.foot.y), 'the page still draws its line');
  }
});

test('jaw closed and jaw opening summaries', () => {
  const closed = Array.from({ length: 60 }, (_, i) => ({ t: i * 33, ok: true, j: feat({ dev: -3 + 0.1 * Math.sin(i) }) }));
  near(summarizeJawClosed(closed).metrics.jaw_dev.v, -3, 0.1);
  const open = Array.from({ length: 300 }, (_, i) => {
    const t = i / 30, p = Math.max(0, Math.sin((2 * Math.PI * t) / 3.3 - 0.6)) ** 1;
    return { t: t * 1000, ok: true, j: feat({ dev: -3, gap: 2 + 34 * p, openDev: -5 * p }) };
  });
  const { metrics: m, detail, quality } = summarizeJawOpen(open);
  assert.equal(quality.level, 'ok');
  near(m.jaw_open.v, 36, 1.5); near(m.jaw_open_dev.v, -4.8, 0.5); near(m.jaw_open_path.v, -5, 0.4); assert.equal(detail.reps, 3);
  assert.equal(summarizeJawOpen(closed).quality.level, 'bad');
  assert.equal(summarizeJawClosed(closed.map((x, i) => ({ ...x, ok: i % 3 === 0 }))).quality.level, 'bad');
  assert.equal(faceGate({ yaw: 9, roll: 0 }, feat({})), 'head_turned');
  assert.equal(faceGate({ yaw: 1, roll: 0 }, feat({})), '');
  assert.equal(faceGate({ yaw: 0, roll: 0 }, null), 'no_face');
});

// Three guided breaths: 4 s in, 5 s out. The person follows the voice a little late.
const deep = ({ shoulder = 1.8, r = 1.5, l = 1, drift = 0.03, noise = 0.03, late = 400, n = 3, seed = 5 } = {}) => {
  const rand = mulberry(seed), g = () => (rand() + rand() + rand() - 1.5) * noise, out = [], breaths = Array.from({ length: n }, (_, i) => ({ tIn: 1500 + i * 9000, tOut: 5500 + i * 9000, tEnd: 10500 + i * 9000 }));
  for (let t = 0; t < 1500 + n * 9000 + 600; t += 1000 / 15) {
    const b = breaths.findLast((x) => t >= x.tIn + late), u = b ? t - b.tIn - late : 0, p = !b ? 0 : u < 4000 ? 0.5 - 0.5 * Math.cos((Math.PI * u) / 4000) : u < 8600 ? 0.5 + 0.5 * Math.cos((Math.PI * (u - 4000)) / 4600) : 0, d = (drift * t) / 1000;
    out.push({ t, shoulderY: 40 - shoulder * p + d + g(), chestR: { dx: 0, dy: -r * p + d + g(), ok: true }, chestL: { dx: 0, dy: -l * p + d + g(), ok: true } });
  }
  return { samples: out, breaths };
};

test('three guided deep breaths give the rise of the shoulders and of each side of the chest, without the drift of the body', () => {
  const { samples, breaths } = deep(), s = summarizeDeepBreath(samples, breaths);
  assert.equal(s.quality.level, 'ok', s.quality.reasons.join());
  near(s.metrics.bd_shoulder.v, 1.8, 0.12, 'shoulders'); near(s.metrics.bd_chest.v, 1.25, 0.12, 'chest'); near(s.metrics.bd_lr.v, 40, 6, 'right minus left');
  assert.equal(s.metrics.bd_chest.n, 3); assert.equal(s.detail.breaths.length, 3);
  const mirrored = deep({ r: 1, l: 1.5 }); near(summarizeDeepBreath(mirrored.samples, mirrored.breaths).metrics.bd_lr.v, -40, 6, 'the other side');
});

test('a deep breath that cannot be seen gives no number, and a shallow one no left-right difference', () => {
  const flat = deep({ shoulder: 0.05, r: 0.04, l: 0.04 }), none = summarizeDeepBreath(flat.samples, flat.breaths);
  assert.equal(none.quality.level, 'bad'); assert.deepEqual(none.metrics, {});
  const shallow = deep({ shoulder: 1, r: 0.16, l: 0.1 }), s = summarizeDeepBreath(shallow.samples, shallow.breaths);
  assert.equal(s.metrics.bd_lr, undefined, 'the difference of two tiny movements means nothing'); assert.ok(s.metrics.bd_shoulder.v > 0.8);
  const lost = deep(), some = lost.samples.map((x) => ({ ...x, chestR: { ok: false }, chestL: { ok: false } })), only = summarizeDeepBreath(some, lost.breaths);
  assert.deepEqual(Object.keys(only.metrics), ['bd_shoulder']); assert.equal(only.quality.level, 'low');
  assert.equal(summarizeDeepBreath(lost.samples, lost.breaths, { validRatio: 0.4 }).quality.level, 'bad');
  const quick = deep({ n: 1 }); assert.equal(summarizeDeepBreath(quick.samples, quick.breaths).quality.level, 'bad', 'one breath is not enough');
});

test('a chest that seems to sink while the shoulders rise was not followed: no number for it', () => {
  const upside = deep({ r: -0.8, l: -1.2 }), s = summarizeDeepBreath(upside.samples, upside.breaths);
  assert.deepEqual(Object.keys(s.metrics), ['bd_shoulder']); assert.equal(s.quality.level, 'low'); assert.ok(s.quality.reasons.includes('chest_lost'));
  const wave = (r, l) => Array.from({ length: 450 }, (_, i) => { const t = i * 66, p = Math.sin((2 * Math.PI * t) / 4000); return { t, shoulderY: 40 - 0.4 * p, chestR: { dy: -r * p, ok: true }, chestL: { dy: -l * p, ok: true } }; });
  assert.ok(summarizeBreath(wave(0.3, 0.25)).metrics.br_chest); const quiet = summarizeBreath(wave(-0.3, -0.25));
  assert.equal(quiet.metrics.br_chest, undefined); assert.equal(quiet.metrics.br_lr, undefined); assert.ok(quiet.metrics.br_rate && quiet.metrics.br_shoulder); assert.ok(quiet.quality.reasons.includes('chest_lost'));
});

test('breathing seen in one look only is for reference, like every other value', () => {
  const { samples, breaths } = deep(), one = samples.map((x) => ({ ...x, lone: true }));
  for (const s of [summarizeDeepBreath(one, breaths), summarizeBreath(one)]) { assert.equal(s.quality.level, 'low'); assert.ok(s.quality.reasons.includes('one_look')); }
  assert.ok(!summarizeDeepBreath(samples, breaths).quality.reasons.includes('one_look'));
});
