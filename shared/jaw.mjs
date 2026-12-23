// Jaw position from the 478 face landmarks, relative to the person's own upper face, in millimetres.
// Surface only: soft tissue over the chin, not the jaw joint.
import { faceAngles } from './features.mjs';
import { DEG, median, quantile, robustMean, sd, signedPeak, smooth } from './geometry.mjs';

/** Paired points of the upper face, [right, left] of the person. The lower face is left out: it moves with the jaw. */
const PAIRS = [[33, 263], [133, 362], [159, 386], [145, 374], [70, 300], [105, 334], [107, 336], [129, 358]];
const CHIN = [152, 175, 199, 200];
const IRIS = [[469, 471], [474, 476]];
const IRIS_MM = 11.7; // mean visible iris width of adults; differs by about 0.5 mm between people

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const avg = (ps) => ps.reduce((s, p) => [s[0] + p[0] / ps.length, s[1] + p[1] / ps.length, s[2] + p[2] / ps.length], [0, 0, 0]);

/**
 * One frame. lm: normalised landmarks {x,y,z}; w,h picture size. The picture must not be mirrored.
 * Returns millimetres, + towards the person's right.
 */
export function jawFeatures(lm, w, h) {
  const P = (i) => [lm[i].x * w, lm[i].y * h, (lm[i].z ?? 0) * w];
  const irisPx = median(IRIS.map(([a, b]) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h)));
  if (!(irisPx > 0)) return null;
  const mm = IRIS_MM / irisPx;
  // Symmetry plane of the upper face: the mean right-left direction and the mean midpoint.
  const dirs = PAIRS.map(([r, l]) => { const d = sub(P(r), P(l)); return scale(d, 1 / len(d)); });
  let n = avg(dirs); n = scale(n, 1 / len(n));
  const o = avg(PAIRS.map(([r, l]) => scale([P(r)[0] + P(l)[0], P(r)[1] + P(l)[1], P(r)[2] + P(l)[2]], 0.5)));
  const side = (p) => dot(sub(p, o), n) * mm;
  const chin = avg(CHIN.map(P)), nas = P(168);
  // Down direction of the face inside the symmetry plane, from the nose root towards the chin.
  const down = sub(chin, nas), inPlane = sub(down, scale(n, dot(down, n)));
  const mouth = sub(P(61), P(291));
  return {
    jaw_dev: side(chin),
    jaw_angle: Math.atan2(dot(down, n), len(inPlane)) * DEG,
    // + when the person's right corner is lower: compare the corner line with the face's own down direction.
    mouth_tilt: Math.asin(dot(scale(mouth, 1 / len(mouth)), scale(inPlane, 1 / len(inPlane)))) * DEG,
    gap: len(sub(P(13), P(14))) * mm,
    irisPx,
  };
}

/**
 * What a turned head adds to the values, per degree towards the person's right. The model's depth is too flat to take the
 * turn out by itself. Measured on two photographs each of 102 adults: 0.40 mm (95 % interval 0.31 to 0.51), see RESEARCH.md 7.
 */
const LEAK = Object.freeze({ jaw_dev: 0.4, jaw_angle: 0.18 });
/**
 * How far the head is turned as the camera sees it. The model reports the angle from the axis of its own assumed lens
 * (63 degrees high), so the same face reads as turned when it sits beside the middle: 0.22 degree per degree of place.
 */
const seenYaw = (yaw, lm, w, h) => yaw - 0.22 * Math.atan((((lm[468].x + lm[473].x) / 2 - 0.5) * w * 2 * Math.tan(31.5 / DEG)) / h) * DEG;

/** One picture of a face: the jaw values with the turn of the head taken out, and the angles of the head. r: { lm, matrix } */
export function readFace(r, w, h) {
  const a = faceAngles(r.matrix), angles = a ? { ...a, yaw: seenYaw(a.yaw, r.lm, w, h) } : { yaw: 0, roll: 0, pitch: 0 }, j = jawFeatures(r.lm, w, h);
  if (j) for (const [k, per] of Object.entries(LEAK)) j[k] -= per * angles.yaw;
  return { j, angles };
}

/** The same face seen in a horizontally flipped picture: side values change sign, so averaging removes the model's own bias. */
export function averageFlipped(a, b) {
  if (!a || !b) return a ?? null;
  const o = { ...a };
  for (const k of ['jaw_dev', 'jaw_angle', 'mouth_tilt']) o[k] = (a[k] - b[k]) / 2;
  o.gap = (a.gap + b.gap) / 2;
  return o;
}

export const FACE_LIMITS = Object.freeze({ yaw: 6, roll: 8, minIrisPx: 9 });
export function faceGate(angles, jaw) {
  if (!jaw) return 'no_face';
  if (jaw.irisPx < FACE_LIMITS.minIrisPx) return 'too_far';
  if (Math.abs(angles.yaw) > FACE_LIMITS.yaw) return 'head_turned';
  if (Math.abs(angles.roll) > FACE_LIMITS.roll) return 'head_tilted';
  return '';
}
export const FACE_TEXT = Object.freeze({
  no_face: '얼굴이 안 보여요. 화면에 더 가까이 오세요', too_far: '화면에 더 가까이 오세요', head_turned: '얼굴을 정면으로 두세요', head_tilted: '고개를 똑바로 세우세요',
});

const val = (v, s, n, q) => ({ v, sd: s, n, q });
function faceQuality(frames, minFrames) {
  const ok = frames.filter((x) => x.ok), ratio = frames.length ? ok.length / frames.length : 0;
  const quality = { level: 'ok', reasons: [], validRatio: ratio, n: ok.length };
  if (ok.length < minFrames || ratio < 0.4) { quality.level = 'bad'; quality.reasons.push('head_turned'); }
  else if (ratio < 0.75) { quality.level = 'low'; quality.reasons.push('head_turned'); }
  return { ok, quality };
}

/** frames: [{ t, ok, j: jawFeatures }] with the mouth closed. */
export function summarizeJawClosed(frames, { minFrames = 15 } = {}) {
  const { ok, quality } = faceQuality(frames, minFrames), metrics = {};
  if (quality.level !== 'bad') for (const k of ['jaw_dev', 'jaw_angle', 'mouth_tilt']) {
    const xs = ok.map((x) => x.j[k]);
    metrics[k] = val(robustMean(xs), sd(xs), xs.length, quality.level);
  }
  return { quality, metrics };
}

/** Opening and closing several times. The sideways path is measured from the person's own closed position. */
export function summarizeJawOpen(frames, { minFrames = 30 } = {}) {
  const { ok, quality } = faceQuality(frames, minFrames), metrics = {};
  if (quality.level === 'bad') return { quality, metrics };
  const ts = ok.map((x) => x.t), gap = smooth(ts, ok.map((x) => x.j.gap), 120), dev = smooth(ts, ok.map((x) => x.j.jaw_dev), 120);
  const top = quantile(gap, 0.97), base = quantile(gap, 0.08);
  if (top - base < 8) { quality.level = 'bad'; quality.reasons.push('few_reps'); return { quality, metrics }; }
  const level = gap.map((g) => (g - base) / (top - base));
  const closed = dev.filter((_, i) => level[i] < 0.15), open = dev.filter((_, i) => level[i] > 0.85);
  const zero = median(closed.length >= 3 ? closed : dev.slice(0, 5)), moving = dev.map((d) => d - zero);
  let reps = 0, up = false;
  for (const l of level) { if (!up && l > 0.7) { up = true; reps++; } else if (up && l < 0.3) up = false; }
  const q = quality.level;
  metrics.jaw_open = val(top, 0, reps, q);
  metrics.jaw_open_dev = val(median(open) - zero, sd(open), reps, q);
  metrics.jaw_open_path = val(signedPeak(moving, 0.98), 0, reps, q);
  return { quality, metrics, detail: { reps, path: level.map((l, i) => [+l.toFixed(3), +moving[i].toFixed(2)]).filter((_, i) => i % 3 === 0) } };
}

// --- face photo with a hand-placed chin ------------------------------------------------------------------------------------

export const FACE_POINTS = Object.freeze([
  ['chin', '턱 맨 아래 가운데'],
  ['mouthR', '오른쪽 입꼬리'], ['mouthL', '왼쪽 입꼬리'],
  ['eyeR', '오른쪽 눈동자 가운데'], ['eyeL', '왼쪽 눈동자 가운데'],
]);
/** Where the model puts them. It finds the pupils well (0.4 mm) but draws the chin towards the middle, so the chin has to be placed by hand. */
export const guessFacePoints = (lm, w, h) => Object.fromEntries([['chin', 152], ['mouthR', 61], ['mouthL', 291], ['eyeR', 468], ['eyeL', 473]].map(([k, i]) => [k, { x: lm[i].x * w, y: lm[i].y * h }]));
export const mmPerPixel = (irisPx) => IRIS_MM / irisPx;
/** In the picture plane the chin goes 0.5 mm sideways for each degree the head is turned (measured on the same 102 people). */
const TURN_MM = 0.5;
/** points in picture pixels, the picture not mirrored (the person's right is picture left). yaw: turn of the head in the picture. */
export function facePhotoMetrics(points, { mmPerPx, yaw = 0 }) {
  for (const [k] of FACE_POINTS) if (!points[k]) return { metrics: {}, missing: k };
  const { eyeR: r, eyeL: l, chin, mouthR, mouthL } = points, apart = (a, b, k) => (points[b][k] - points[a][k]) * mmPerPx, d = Math.hypot(l.x - r.x, l.y - r.y) || 1, u = { x: (l.x - r.x) / d, y: (l.y - r.y) / d }, m = { x: (r.x + l.x) / 2, y: (r.y + l.y) / 2 };
  const along = (p) => p.x * u.x + p.y * u.y, down = (p) => p.y * u.x - p.x * u.y;
  const foot = { x: m.x - u.y * (down(chin) - down(m)), y: m.y + u.x * (down(chin) - down(m)) }; // where the middle line ends beside the chin
  // Points in one place or on the wrong side would give a value that looks like a good one.
  const misplaced = apart('eyeR', 'eyeL', 'x') < 30 ? 'eyeL' : apart('mouthR', 'mouthL', 'x') < 15 ? 'mouthL' : apart('eyeR', 'chin', 'y') < 30 ? 'chin' : null;
  if (misplaced) return { metrics: {}, misplaced, foot };
  return { metrics: {
    fp_jaw: { v: -(along(chin) - along(m)) * mmPerPx - TURN_MM * yaw },
    fp_mouth: { v: Math.atan2(down(mouthR) - down(mouthL), along(mouthL) - along(mouthR)) * DEG },
  }, foot };
}
