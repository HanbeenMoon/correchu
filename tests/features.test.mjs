import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyPoints, project } from './fixtures/body.mjs';
import { BACK, FRONT, HANDS_UP } from './fixtures/real-poses.mjs';
import { faceAngles, frameGate, frontalFeatures, poseHeadYaw, sagittalFeatures, standingScale } from '../shared/features.mjs';
import { NEED, guessView, unflip, unflipWorld } from '../shared/landmarks.mjs';
import { tiltLR } from '../shared/geometry.mjs';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);
const see = (params, view, cam = {}) => {
  const p = project(bodyPoints(params), { view, ...cam });
  const k = standingScale(p.lm, view, p.w, p.h, 180);
  return { p, k, f: frontalFeatures(p.lm, { view, w: p.w, h: p.h, world: p.world, cmPerPx: k }) };
};

test('a level, centred person reads as zero from both sides', () => {
  for (const view of ['front', 'back']) {
    const { f, p } = see({}, view);
    for (const k of ['head_tilt', 'shoulder_tilt', 'pelvis_tilt', 'trunk_lean', 'trunk_shift', 'head_shift', 'pelvis_shift', 'arm_gap', 'pelvis_yaw', 'twist']) near(f[k], 0, 0.05, `${view} ${k}`);
    assert.equal(guessView(p.lm), view);
  }
});

test('signs are the person\'s own sides, identical from the front and from behind', () => {
  const truth = { shoulderTilt: 3, pelvisTilt: -2, headTilt: 4, trunkShift: 0.03, pelvisShift: -0.02, headShift: 0.015, armGapR: 0.04 };
  for (const view of ['front', 'back']) {
    const { f } = see(truth, view);
    near(f.shoulder_tilt, 3, 0.15, view); near(f.pelvis_tilt, -2, 0.15, view); near(f.head_tilt, 4, 0.2, view);
    near(f.trunk_shift, 3, 0.25, view); near(f.pelvis_shift, -2, 0.25, view); near(f.head_shift, 1.5, 0.25, view);
    near(f.arm_gap, 4, 0.5, view);
    assert.ok(f.trunk_lean > 0);
  }
});

test('the 180 degree flip of the old prototype cannot happen', () => {
  // Facing the camera the left shoulder has the larger image x. atan2(dy, dx) without |dx| gives about 178 here.
  const { f } = see({ shoulderTilt: 2 }, 'front');
  near(f.shoulder_tilt, 2, 0.15);
  near(tiltLR({ X: 100, y: 10 }, { X: 0, y: 10 }), 0, 1e-9);
});

test('camera roll enters front and back with opposite signs', () => {
  const a = see({ shoulderTilt: 3 }, 'front', { roll: 2 }).f, b = see({ shoulderTilt: 3 }, 'back', { roll: 2 }).f;
  near(a.shoulder_tilt, 1, 0.2); near(b.shoulder_tilt, 5, 0.2);
  near((a.shoulder_tilt + b.shoulder_tilt) / 2, 3, 0.1);
  near((a.trunk_shift + b.trunk_shift) / 2, 0, 0.1);
});

test('rotation signs: turning right is positive from the front and from behind', () => {
  for (const view of ['front', 'back']) {
    const { f } = see({ pelvisYaw: 12, shoulderYaw: 20 }, view);
    near(f.pelvis_yaw, 12, 0.5, view); near(f.shoulder_yaw, 20, 0.5, view); near(f.twist, 8, 0.7, view);
  }
  near(poseHeadYaw(project(bodyPoints({ headYaw: 40 }), { view: 'front' }).world), 40, 1);
  near(poseHeadYaw(project(bodyPoints({ headYaw: -70 }), { view: 'front' }).world), -70, 1);
});

test('feet: width between the ankles, and toes outwards positive on either side, only from the front', () => {
  const { f } = see({ footOutR: 25, footOutL: -8 }, 'front'), back = see({ footOutR: 25 }, 'back').f;
  near(f.stance_width, 32.4, 1); near(back.stance_width, 32.4, 1);
  near(f.foot_out_r, 25, 5, 'right'); near(f.foot_out_l, -8, 5, 'left');
  assert.equal(back.foot_out_r, null);
});

test('knee deviation is positive when the knee goes inwards on either side', () => {
  const { f } = see({ kneeInR: 0.04, kneeInL: -0.03 }, 'front');
  assert.ok(f.knee_dev_r > 4, `right ${f.knee_dev_r}`);
  assert.ok(f.knee_dev_l < -3, `left ${f.knee_dev_l}`);
});

test('side view: forward is positive whichever side faces the camera', () => {
  for (const view of ['right', 'left']) {
    const p = project(bodyPoints({ trunkForward: 10 }), { view });
    assert.equal(guessView(p.lm), 'side');
    const f = sagittalFeatures(p.lm, { view, w: p.w, h: p.h });
    near(f.trunk_forward, 10, 1, view);
    assert.ok(f.head_forward > 0, view);
  }
});

test('centimetres follow the body height', () => {
  const { k, p } = see({}, 'front');
  const px = Math.hypot((p.lm[11].x - p.lm[12].x) * p.w, (p.lm[11].y - p.lm[12].y) * p.h);
  near(px * k, 0.2 * 180, 1, 'shoulder width');
});

test('undoing a flipped inference gives the original landmarks back', () => {
  const p = project(bodyPoints({ shoulderTilt: 5, trunkShift: 0.04, headYaw: 20 }), { view: 'front' });
  // What a perfect model returns for the mirrored picture: mirrored x, and left/right labels swapped.
  const flipped = unflip(p.lm), flippedWorld = unflipWorld(p.world);
  unflip(flipped).forEach((q, i) => { near(q.x, p.lm[i].x, 1e-12); near(q.y, p.lm[i].y, 1e-12); });
  unflipWorld(flippedWorld).forEach((q, i) => near(q.x, p.world[i].x, 1e-12));
});

test('frame gate names the problem', () => {
  const p = project(bodyPoints(), { view: 'front' });
  assert.equal(frameGate(p.lm, { view: 'front', need: NEED.fullbody }).ok, true);
  assert.equal(frameGate(p.lm, { view: 'back', need: NEED.fullbody }).reason, 'wrong_way');
  assert.equal(frameGate(null, { view: 'back' }).reason, 'no_person');
  const cut = p.lm.map((q, i) => (i === 28 ? { ...q, y: 1.02 } : q));
  assert.deepEqual(frameGate(cut, { view: 'front', need: NEED.fullbody }).missing, [28]);
  const turned = project(bodyPoints({ bodyYaw: 90 }), { view: 'front' });
  assert.equal(frameGate(turned.lm, { view: 'front', need: NEED.fullbody }).reason, 'turned');
});

test('frame gate on what the real model says about photographs', () => {
  assert.equal(frameGate(FRONT, { view: 'front', need: NEED.fullbody }).ok, true); assert.equal(frameGate(BACK, { view: 'back', need: NEED.fullbody }).ok, true);
  assert.equal(frameGate(FRONT, { view: 'back', need: NEED.fullbody }).reason, 'wrong_way'); assert.equal(frameGate(BACK, { view: 'front', need: NEED.fullbody }).reason, 'wrong_way');
});

test('a step that asks for turning or raised hands does not refuse the frame for it', () => {
  // Hands on the head: the model takes the person for turned aside now and then. The start signal must not depend on that.
  assert.equal(frameGate(HANDS_UP, { view: 'front', need: NEED.upper }).ok, false);
  const up = frameGate(HANDS_UP, { view: 'front', need: NEED.upper, turning: true });
  assert.deepEqual([up.ok, up.reason], [true, 'turned']); assert.equal(frontalFeatures(HANDS_UP, { view: 'front', w: 1280, h: 720 }).hands_up, 1);
  // A trunk turned by 60 degrees on the chair is the thing being measured.
  const far = project(bodyPoints({ shoulderYaw: 60, headYaw: 60 }), { view: 'front' });
  assert.equal(frameGate(far.lm, { view: 'front', need: NEED.seated }).ok, false); assert.equal(frameGate(far.lm, { view: 'front', need: NEED.seated, turning: true }).ok, true);
  assert.equal(frameGate(BACK, { view: 'front', need: NEED.seated, turning: true }).reason, 'wrong_way');
});

test('face matrix angles', () => {
  const c = Math.cos(0.3), s = Math.sin(0.3);
  // Face turned towards image left, which is the person's right.
  const yawed = [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, -50, 1];
  near(faceAngles(yawed).yaw, 0.3 * 180 / Math.PI, 1e-6);
  const rolled = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, -50, 1];
  near(faceAngles(rolled).roll, 0.3 * 180 / Math.PI, 1e-6);
  assert.equal(faceAngles(null), null);
});

test('the opposite profile is refused while upright, and a deep bend is still accepted', () => {
  const lm = (yaw, extra = {}) => project(bodyPoints({ bodyYaw: yaw, ...extra }), { view: 'front' }).lm, need = NEED.sideR;
  const views = [90, -90].map((y) => ['right', 'left'].filter((view) => frameGate(lm(y), { view, need: view === 'right' ? NEED.sideR : NEED.sideL }).ok));
  assert.equal(views[0].length, 1); assert.equal(views[1].length, 1); assert.notEqual(views[0][0], views[1][0]);
  const yawRight = views[0][0] === 'right' ? 90 : -90, wrong = frameGate(lm(-yawRight), { view: 'right', need });
  assert.equal(wrong.reason, 'wrong_side');
  assert.ok(frameGate(lm(yawRight, { trunkForward: 80 }), { view: 'right', need }).ok);
});
