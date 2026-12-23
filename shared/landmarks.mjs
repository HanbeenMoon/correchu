// MediaPipe landmark names, view handling and anatomical coordinates.
//
// The camera image is NOT mirrored when it reaches the model. Facing the camera, the person's right side is on the
// image left; seen from behind it is on the image right. Everything else in the app works in anatomical coordinates:
//   X  = horizontal position, growing towards the person's right (pixels)
//   y  = vertical position, growing downwards (pixels)

export const LM = Object.freeze({
  nose: 0, eyeInL: 1, eyeL: 2, eyeOutL: 3, eyeInR: 4, eyeR: 5, eyeOutR: 6, earL: 7, earR: 8, mouthL: 9, mouthR: 10,
  shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20,
  thumbL: 21, thumbR: 22, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
});

/** index -> index of the same point on the other side of the body */
export const MIRROR = Object.freeze([0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21, 24, 23, 26, 25, 28, 27, 30, 29, 32, 31]);

export const BONES = Object.freeze([
  [11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30], [7, 8],
]);

export const NEED = Object.freeze({
  fullbody: [7, 8, 11, 12, 23, 24, 25, 26, 27, 28],
  upper: [7, 8, 11, 12],
  seated: [7, 8, 11, 12, 23, 24],
  sideR: [8, 12, 24, 26, 28],
  sideL: [7, 11, 23, 25, 27],
});

/** Sign that turns image x into anatomical X: -1 when the person faces the camera, +1 when seen from behind. */
export const viewSign = (view) => (view === 'back' ? 1 : -1);

/** Undo a horizontally flipped inference: labels swap sides and x is mirrored back. */
export function unflip(lm) {
  return MIRROR.map((j) => ({ ...lm[j], x: 1 - lm[j].x }));
}

/** World landmarks from a flipped image: labels swap and x changes sign. */
export function unflipWorld(wl) {
  return MIRROR.map((j) => ({ ...wl[j], x: -wl[j].x }));
}

export function averageLandmarks(a, b) {
  return a.map((p, i) => ({
    x: (p.x + b[i].x) / 2, y: (p.y + b[i].y) / 2, z: ((p.z ?? 0) + (b[i].z ?? 0)) / 2,
    visibility: Math.min(p.visibility ?? 1, b[i].visibility ?? 1),
  }));
}

/** Where the body stands in the picture (shares of width and height). Compared from day to day to notice a moved camera. */
export function framing(lm) {
  const x = (lm[LM.ankleL].x + lm[LM.ankleR].x) / 2, foot = (lm[LM.ankleL].y + lm[LM.ankleR].y) / 2;
  return { x, foot, size: foot - lm[LM.nose].y };
}

const inside = (p, m) => p.x >= m && p.x <= 1 - m && p.y >= m && p.y <= 1 - m;

/** Which required points are missing: low confidence or outside the picture. */
export function missingPoints(lm, need, { minVis = 0.6, margin = 0.01 } = {}) {
  const out = [];
  for (const i of need) {
    const p = lm[i];
    if (!p || !(p.visibility >= minVis) || !inside(p, margin)) out.push(i);
  }
  return out;
}

const REGION = [[/^(nose|eye|ear|mouth)/, '머리'], [/^shoulder/, '어깨'], [/^(elbow|wrist|pinky|index|thumb)/, '팔'], [/^hip/, '골반'], [/^knee/, '무릎'], [/^(ankle|heel|toe)/, '발']];
const NAME = Object.fromEntries(Object.entries(LM).map(([k, v]) => [v, k]));
export function regionNames(indices) {
  const set = new Set();
  for (const i of indices) set.add(REGION.find(([re]) => re.test(NAME[i]))?.[1] ?? '몸');
  return [...set];
}

/**
 * Is the person oriented the way the step asks? Uses the order of the paired points, which the model labels by body side.
 * aspect is picture width / height, because landmark coordinates are normalised per axis. The trunk is measured along its
 * own direction so that a deep forward bend still counts as a side view.
 * Returns 'front' | 'back' | 'side' | null.
 */
export function guessView(lm, aspect = 16 / 9) {
  if (!lm) return null;
  const dSh = (lm[11].x - lm[12].x) * aspect, dHip = (lm[23].x - lm[24].x) * aspect;
  const trunk = Math.hypot(((lm[11].x + lm[12].x - lm[23].x - lm[24].x) / 2) * aspect, (lm[11].y + lm[12].y - lm[23].y - lm[24].y) / 2) || 1e-6;
  if (Math.abs(dSh) < 0.45 * trunk && Math.abs(dHip) < 0.38 * trunk) return 'side';
  return dSh + dHip > 0 ? 'front' : 'back';
}

/** Anatomical pixel coordinates for a landmark list. */
export function toAnatomical(lm, view, w, h) {
  const s = viewSign(view);
  return lm.map((p) => ({ X: s * p.x * w, y: p.y * h, v: p.visibility ?? 1 }));
}
