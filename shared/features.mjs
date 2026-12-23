// Frame-level body features. One landmark list in, one flat object of numbers out.
// The same functions feed the daily measurements and the live coach, so a cue always means what the record means.
import { LM, NEED, guessView, missingPoints, toAnatomical, viewSign } from './landmarks.mjs';
import { DEG, angleAt, clamp, leanFromVertical, mid, tiltLR } from './geometry.mjs';

/**
 * Ear-to-ankle height as a share of stature. From published segment tables: eye height 0.936 H, lateral ankle 0.039 H;
 * the ear canal lies about 1 cm below the eyes. A person's own ratio may differ by a few percent, which scales every
 * centimetre value by a constant and therefore does not create false change between days.
 */
export const EAR_ANKLE_SHARE = 0.886;

/**
 * With one leg lifted the pose model reads that side of the pelvis too high, by 1.6 to 6 degrees, the more the higher the knee. This many degrees
 * are added back, for a leg lifted a little. Measured on the app's own figure, whose pelvis is known: level reads 3 up, 14 degrees down reads 2.5 down.
 */
export const LIFTED_HIP = 2.5;

/** Approximate centimetres per pixel from a standing person. */
export function standingScale(lm, view, w, h, heightCm) {
  const P = toAnatomical(lm, view, w, h);
  const px = mid(P[LM.ankleL], P[LM.ankleR]).y - mid(P[LM.earL], P[LM.earR]).y;
  return px > 50 ? (EAR_ANKLE_SHARE * heightCm) / px : null;
}

/** Trunk length (hip centre to shoulder centre) in pixels, used to carry the scale over to seated steps. */
export function trunkLengthPx(lm, view, w, h) {
  const P = toAnatomical(lm, view, w, h);
  return Math.hypot(mid(P[11], P[12]).X - mid(P[23], P[24]).X, mid(P[11], P[12]).y - mid(P[23], P[24]).y);
}

/**
 * Rotation of a left-right body line about the vertical, from the model's depth guess. Positive: turned to the right.
 * World z grows away from the camera. Facing the camera, turning right moves the right side away from it.
 */
export function worldYaw(wl, iL, iR, view) {
  const L = wl?.[iL], R = wl?.[iR];
  if (!L || !R) return null;
  return -viewSign(view) * Math.atan2(R.z - L.z, Math.abs(R.x - L.x)) * DEG;
}

/** Head turn from the pose model's nose and ears. Rough, but still works when the face model loses the face. */
export function poseHeadYaw(wl) {
  const n = wl?.[LM.nose], a = wl?.[LM.earL], b = wl?.[LM.earR];
  if (!n || !a || !b) return null;
  return Math.atan2(-(n.x - (a.x + b.x) / 2), -(n.z - (a.z + b.z) / 2)) * DEG;
}

/** Head angles from the face model's 4x4 matrix (column-major, camera space x right, y up, z towards the camera). */
export function faceAngles(m) {
  if (!m || m.length < 16) return null;
  const s = Math.hypot(m[8], m[9], m[10]) || 1;
  const fx = m[8] / s, fy = m[9] / s, fz = m[10] / s;
  return {
    yaw: Math.atan2(-fx, fz) * DEG,             // + turned towards the person's right
    pitch: Math.asin(Math.max(-1, Math.min(1, fy))) * DEG, // + looking up
    roll: Math.atan2(m[1], m[0]) * DEG,         // + person's right ear lower
  };
}

/** Features for a person facing the camera or seen from behind. Lengths come out in pixels unless cmPerPx is given. */
export function frontalFeatures(lm, { view, w, h, world = null, cmPerPx = 1 }) {
  const P = toAnatomical(lm, view, w, h), k = cmPerPx;
  const sh = mid(P[LM.shoulderL], P[LM.shoulderR]), hip = mid(P[LM.hipL], P[LM.hipR]);
  const ank = mid(P[LM.ankleL], P[LM.ankleR]), ear = mid(P[LM.earL], P[LM.earR]);
  const kneeIn = (hp, kn, an, side) => {
    // Knee offset from the hip-ankle line, signed so that plus is towards the body midline.
    const t = (kn.y - hp.y) / ((an.y - hp.y) || 1e-6);
    const lineX = hp.X + t * (an.X - hp.X);
    const bend = 180 - angleAt(hp, kn, an);
    const inward = side === 'R' ? lineX - kn.X : kn.X - lineX;
    return Math.sign(inward) * bend;
  };
  // Which way a foot points: sideways offset of the toes from the ankle. The toes lie about 0.23 leg lengths ahead of it.
  const footOut = (an, toe, out) => (view === 'back' || !(toe.v >= 0.5) ? null : Math.asin(clamp((out * (toe.X - an.X)) / (0.23 * (ank.y - hip.y || 1)), -1, 1)) * DEG);
  const axis = Math.hypot(sh.X - hip.X, sh.y - hip.y) || 1;
  const along = (p) => ((p.X - hip.X) * (sh.X - hip.X) + (p.y - hip.y) * (sh.y - hip.y)) / axis;
  const shoulderYaw = worldYaw(world, LM.shoulderL, LM.shoulderR, view), pelvisYaw = worldYaw(world, LM.hipL, LM.hipR, view);
  return {
    head_tilt: tiltLR(P[LM.earL], P[LM.earR]),
    shoulder_tilt: tiltLR(P[LM.shoulderL], P[LM.shoulderR]),
    pelvis_tilt: tiltLR(P[LM.hipL], P[LM.hipR]),
    trunk_lean: leanFromVertical(hip, sh),
    body_lean: leanFromVertical(ank, sh),
    trunk_shift: (sh.X - hip.X) * k,
    head_shift: (ear.X - sh.X) * k,
    pelvis_shift: (hip.X - ank.X) * k,
    arm_gap: (Math.abs(P[LM.wristR].X - P[LM.hipR].X) - Math.abs(P[LM.wristL].X - P[LM.hipL].X)) * k,
    knee_dev_r: kneeIn(P[LM.hipR], P[LM.kneeR], P[LM.ankleR], 'R'),
    knee_dev_l: kneeIn(P[LM.hipL], P[LM.kneeL], P[LM.ankleL], 'L'),
    stance_width: Math.abs(P[LM.ankleR].X - P[LM.ankleL].X) * k,
    foot_out_r: footOut(P[LM.ankleR], P[LM.toeR], 1),
    foot_out_l: footOut(P[LM.ankleL], P[LM.toeL], -1),
    shoulder_yaw: shoulderYaw,
    pelvis_yaw: pelvisYaw,
    twist: shoulderYaw == null || pelvisYaw == null ? null : shoulderYaw - pelvisYaw,
    // positions and lengths used by the movement tests and the coach
    shoulder_x: sh.X * k, hip_x: hip.X * k, hip_y: hip.y * k, shoulder_y: sh.y * k, ankle_y: ank.y * k, ankle_x: ank.X * k,
    ankle_r_y: P[LM.ankleR].y * k, ankle_l_y: P[LM.ankleL].y * k,
    neck_len: (sh.y - ear.y) * k,
    // height of each shoulder over the pelvis, along the trunk line and straight up; a shrug raises both, leaning only one
    sh_up_r: along(P[LM.shoulderR]) * k, sh_up_l: along(P[LM.shoulderL]) * k,
    sh_v_r: (hip.y - P[LM.shoulderR].y) * k, sh_v_l: (hip.y - P[LM.shoulderL].y) * k,
    trunk_len: Math.hypot(sh.X - hip.X, sh.y - hip.y) * k,
    leg_len: (ank.y - hip.y) * k,
    hands_up: P[LM.wristL].y < P[LM.nose].y && P[LM.wristR].y < P[LM.nose].y ? 1 : 0,
  };
}

/** Features for a side view. `view` names the body side that faces the camera. */
export function sagittalFeatures(lm, { view, w, h, cmPerPx = 1 }) {
  const R = view === 'right';
  const pt = (i) => ({ x: lm[i].x * w, y: lm[i].y * h });
  const ear = pt(R ? 8 : 7), sh = pt(R ? 12 : 11), hip = pt(R ? 24 : 23), knee = pt(R ? 26 : 25), ank = pt(R ? 28 : 27);
  // With the right side towards the camera the person faces image right.
  const f = R ? 1 : -1;
  const lean = (lo, up) => Math.atan2(f * (up.x - lo.x), lo.y - up.y) * DEG;
  const kneeInner = Math.atan2(
    Math.abs((hip.x - knee.x) * (ank.y - knee.y) - (hip.y - knee.y) * (ank.x - knee.x)),
    (hip.x - knee.x) * (ank.x - knee.x) + (hip.y - knee.y) * (ank.y - knee.y)) * DEG;
  return {
    head_forward: lean(sh, ear),
    trunk_forward: lean(hip, sh),
    pelvis_forward: f * (hip.x - ank.x) * cmPerPx,
    knee_flex: 180 - kneeInner,
    hip_y: hip.y * cmPerPx, ankle_y: ank.y * cmPerPx,
  };
}

/**
 * Can this frame be used for the asked step? Returns {ok, missing, reason}.
 * The model often reports high confidence for hidden joints, so orientation and proportions are checked as well.
 * turning: the step asks for a turn or for raised arms, and both draw the shoulder points together. Such a frame is usable but still
 * says 'turned', so that the start of a step can wait for a person who faces the camera.
 */
export function frameGate(lm, { view, need, aspect = 16 / 9, turning = false }) {
  if (!lm) return { ok: false, missing: [], reason: 'no_person' };
  const missing = missingPoints(lm, need ?? NEED.fullbody);
  if (missing.length) return { ok: false, missing, reason: 'out_of_frame' };
  const g = guessView(lm, aspect);
  if ((view === 'front' || view === 'back') && g && g !== view) return { ok: turning && g === 'side', missing: [], reason: g === 'side' ? 'turned' : 'wrong_way' };
  if (view === 'left' || view === 'right') {
    if (g !== 'side') return { ok: false, missing: [], reason: 'not_side' };
    // Which profile it is shows in the nose, but only while the trunk is upright: head down, the nose points anywhere.
    const R = view === 'right', ear = lm[R ? LM.earR : LM.earL], sh = lm[R ? LM.shoulderR : LM.shoulderL], hip = lm[R ? LM.hipR : LM.hipL];
    const up = hip.y - sh.y, upright = up > 0 && Math.abs(sh.x - hip.x) * aspect < up * 0.6, nose = (lm[LM.nose].x - ear.x) * aspect * (R ? 1 : -1);
    if (upright && nose < -0.08 * up) return { ok: false, missing: [], reason: 'wrong_side' };
  }
  return { ok: true, missing: [], reason: '' };
}

export const GATE_TEXT = Object.freeze({
  no_person: '화면에 사람이 안 보여요',
  out_of_frame: '몸 일부가 화면 밖에 있거나 가려졌어요',
  turned: '몸이 옆으로 돌아가 있어요',
  wrong_way: '앞뒤 방향이 반대예요',
  not_side: '옆으로 서야 해요',
  wrong_side: '반대쪽 옆모습이에요',
});
