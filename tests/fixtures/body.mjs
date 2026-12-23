// Synthetic person with known posture, seen by a pinhole camera. Ground truth for the metric tests.
// Body frame in metres: r = towards the person's right, u = up, f = forward. Origin on the floor between the feet.
import { LM } from '../../shared/landmarks.mjs';

const rad = (d) => (d * Math.PI) / 180;

/** Turn (r, f) about the vertical by yaw degrees, positive towards the person's right. */
const yawRF = (r, f, yaw) => { const a = rad(yaw); return [r * Math.cos(a) + f * Math.sin(a), f * Math.cos(a) - r * Math.sin(a)]; };

export function bodyPoints(p = {}) {
  const {
    H = 1.8, pelvisShift = 0, trunkShift = 0, headShift = 0, pelvisTilt = 0, shoulderTilt = 0, headTilt = 0,
    pelvisYaw = 0, shoulderYaw = 0, headYaw = 0, squat = 0, trunkForward = 0, shoulderRise = 0,
    kneeInR = 0, kneeInL = 0, liftL = 0, liftR = 0, armGapR = 0, armGapL = 0, bodyYaw = 0, footOutR = 0, footOutL = 0, heelR = 0, heelL = 0,
  } = p;
  // A heel raise lifts the whole body by as much, a foot in the air included; only the toes of the standing foot stay down.
  const up = Math.max(heelR, heelL), airR = liftR ? liftR + up : 0, airL = liftL ? liftL + up : 0;
  const pts = new Array(33);
  const leg = 0.491 * H, ankleH = 0.039 * H, trunk = 0.29 * H, neck = 0.886 * H + ankleH - (ankleH + leg + trunk);
  const hipW = 0.1 * H, shW = 0.2 * H, stance = 0.09 * H, earW = 0.08 * H;
  const hipU = ankleH + leg * (1 - squat) + up;
  const fTrunk = Math.sin(rad(trunkForward)) * trunk, uTrunk = Math.cos(rad(trunkForward)) * trunk;
  const set = (i, r, u, f) => { pts[i] = { r, u, f }; };
  const pair = (iR, iL, cr, cu, cf, width, tilt, yaw) => {
    // positive tilt: right end lower
    const half = width / 2, dr = Math.cos(rad(tilt)) * half, du = -Math.sin(rad(tilt)) * half;
    const [r1, f1] = yawRF(dr, 0, yaw);
    set(iR, cr + r1, cu + du, cf + f1);
    set(iL, cr - r1, cu - du, cf - f1);
  };
  set(LM.ankleR, stance, ankleH + airR + heelR, 0); set(LM.ankleL, -stance, ankleH + airL + heelL, 0);
  set(LM.heelR, stance, 0.02 + airR + heelR, -0.05); set(LM.heelL, -stance, 0.02 + airL + heelL, -0.05);
  const [tr, tfR] = yawRF(0, 0.11 * H, footOutR), [tl, tfL] = yawRF(0, 0.11 * H, footOutL); // both outwards for plus
  set(LM.toeR, stance + tr, 0.02 + airR, tfR); set(LM.toeL, -stance - tl, 0.02 + airL, tfL);
  pair(LM.hipR, LM.hipL, pelvisShift, hipU, -0.35 * squat, hipW, pelvisTilt, pelvisYaw);
  const kneeU = ankleH + (hipU - ankleH) / 2;
  for (const [hip, knee, ank, sgn, inn] of [[LM.hipR, LM.kneeR, LM.ankleR, 1, kneeInR], [LM.hipL, LM.kneeL, LM.ankleL, -1, kneeInL]]) {
    const onLine = (pts[hip].r + pts[ank].r) / 2;
    set(knee, onLine - sgn * inn, kneeU + (pts[ank].u - ankleH) / 2, 0.35 * squat);
  }
  const sr = pelvisShift + trunkShift, su = hipU + uTrunk + shoulderRise, sf = -0.35 * squat + fTrunk;
  pair(LM.shoulderR, LM.shoulderL, sr, su, sf, shW, shoulderTilt, shoulderYaw);
  const hr = sr + headShift, hu = hipU + uTrunk + neck, hf = sf + Math.sin(rad(trunkForward)) * neck + 0.02;
  pair(LM.earR, LM.earL, hr, hu, hf, earW, headTilt, headYaw);
  const face = (i, r, u, f) => { const [rr, ff] = yawRF(r, f, headYaw); set(i, hr + rr, hu + u, hf + ff); };
  face(LM.nose, 0, -0.02, 0.11);
  face(LM.eyeInR, 0.015, 0.01, 0.09); face(LM.eyeR, 0.03, 0.01, 0.085); face(LM.eyeOutR, 0.045, 0.01, 0.08);
  face(LM.eyeInL, -0.015, 0.01, 0.09); face(LM.eyeL, -0.03, 0.01, 0.085); face(LM.eyeOutL, -0.045, 0.01, 0.08);
  face(LM.mouthR, 0.025, -0.06, 0.09); face(LM.mouthL, -0.025, -0.06, 0.09);
  for (const [sgn, sh, el, wr, extra, gap, hip] of [
    [1, LM.shoulderR, LM.elbowR, LM.wristR, [LM.pinkyR, LM.indexR, LM.thumbR], armGapR, LM.hipR],
    [-1, LM.shoulderL, LM.elbowL, LM.wristL, [LM.pinkyL, LM.indexL, LM.thumbL], armGapL, LM.hipL]]) {
    set(el, pts[sh].r + sgn * 0.03, pts[sh].u - 0.17 * H, pts[sh].f);
    set(wr, pts[hip].r + sgn * (0.1 + gap), pts[hip].u + 0.03, pts[sh].f + 0.02);
    for (const i of extra) set(i, pts[wr].r, pts[wr].u - 0.08, pts[wr].f + 0.02);
  }
  if (bodyYaw) for (const q of pts) [q.r, q.f] = yawRF(q.r, q.f, bodyYaw);
  return pts;
}

/**
 * Project to MediaPipe-style landmarks. view: front | back | left | right (body side facing the camera).
 * roll: how far the picture appears turned clockwise, in degrees.
 */
export function project(pts, { view = 'front', w = 1920, h = 1080, dist = 3.4, camH = 1.0, focal = null, roll = 0, noise = 0, rand = Math.random } = {}) {
  const f = focal ?? h * 1.45;
  // image-right and depth axes of the camera expressed in the body frame
  const ax = { front: [-1, 0], back: [1, 0], right: [0, 1], left: [0, -1] }[view];
  const dz = { front: [0, -1], back: [0, 1], right: [-1, 0], left: [1, 0] }[view];
  const c = Math.cos(rad(roll)), s = Math.sin(rad(roll));
  const hipC = { r: (pts[23].r + pts[24].r) / 2, u: (pts[23].u + pts[24].u) / 2, f: (pts[23].f + pts[24].f) / 2 };
  const n = () => (noise ? noise * (rand() + rand() + rand() - 1.5) * 1.15 : 0);
  const lm = pts.map((p) => {
    const x = p.r * ax[0] + p.f * ax[1], z = dist + p.r * dz[0] + p.f * dz[1], y = camH - p.u;
    const px = (f * x) / z, py = (f * y) / z;
    return { x: (c * px - s * py + n()) / w + 0.5, y: (s * px + c * py + n()) / h + 0.5, z: 0, visibility: 0.98 };
  });
  const world = pts.map((p) => {
    const r = p.r - hipC.r, u = p.u - hipC.u, ff = p.f - hipC.f;
    return { x: r * ax[0] + ff * ax[1], y: -u, z: r * dz[0] + ff * dz[1], visibility: 0.98 };
  });
  return { lm, world, w, h };
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Frames for a movement: pose(tSec) -> body parameters. */
export function movie(pose, seconds, { fps = 30, seed = 1, ...cam } = {}) {
  const rand = mulberry(seed), out = [];
  for (let i = 0; i <= seconds * fps; i++) {
    const t = i / fps, pr = project(bodyPoints(pose(t)), { ...cam, rand });
    out.push({ t: t * 1000, ...pr });
  }
  return out;
}
