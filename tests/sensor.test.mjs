import test from 'node:test';
import assert from 'node:assert/strict';
import { quatFromEuler, upInDevice, yawRight, unwrapDeg, sideTilt, bendAngle,
  backTiltFromBend, summarizeBend } from '../shared/sensor.mjs';

const rad = Math.PI / 180;
const near = (actual, want, eps = 1e-7) => {
  assert.ok(Math.abs(actual - want) <= eps, `expected ${want} ± ${eps}, got ${actual}`);
};
const axis = ([x, y, z], deg) => {
  const c = Math.cos(deg * rad / 2), s = Math.sin(deg * rad / 2);
  return [c, x * s, y * s, z * s];
};
const X = deg => axis([1, 0, 0], deg);
const Y = deg => axis([0, 1, 0], deg);
const Z = deg => axis([0, 0, 1], deg);
const mul = ([a, b, c, d], [e, f, g, h]) => [
  a * e - b * f - c * g - d * h,
  a * f + b * e + c * h - d * g,
  a * g - b * h + c * e + d * f,
  a * h + b * g - c * f + d * e,
];
const compose = (...rotations) => rotations.reduce(mul);
const noise = i => .2 * Math.sin(i * 2.327);

test('W3C intrinsic rotations yield device-to-world unit quaternions through beta 90°', () => {
  for (const beta of [89.9, 90, 90.1]) {
    const q = quatFromEuler(57, beta, 41);
    const expected = compose(Z(57), X(beta), Y(41));
    near(Math.hypot(...q), 1);
    q.forEach((v, i) => near(v, expected[i]));
  }
  const up = upInDevice(quatFromEuler(0, -90, 0));
  up.forEach((v, i) => near(v, [0, -1, 0][i]));
});

test('hand-computed signs for a right turn and right end up in a forward bend', () => {
  const s = Math.SQRT1_2;
  near(yawRight([1, 0, 0, 0], [s, 0, 0, -s]), 90);
  near(yawRight([1, 0, 0, 0], [s, 0, 0, s]), -90);
  // Lying face up on the bent back, the port points along device -Y, to the right.
  // A -30° rotation around X raises the -Y end by half its length.
  const rightUp = [Math.cos(Math.PI / 12), -Math.sin(Math.PI / 12), 0, 0];
  near(upInDevice(rightUp)[1], -.5);
  near(sideTilt(rightUp), 30);
  near(bendAngle(rightUp), 60);
  near(bendAngle(Y(-90)), 0);
  near(bendAngle([1, 0, 0, 0]), 90);
});

test('world-vertical twist cancels arbitrary mounting and unwraps past both signs of 180°', () => {
  const mount = compose(Z(29), X(108), Y(-34));
  const initial = compose(Z(-37), Y(21), mount);
  for (const direction of [1, -1]) {
    let turn = 0;
    for (let deg = 0; deg <= 400; deg += 10) {
      const expected = direction * deg;
      const swing = X(26 * Math.sin(deg * rad));
      const current = compose(swing, Z(-expected), initial, Y(noise(deg)));
      const alternatingSign = current.map(v => deg % 20 ? -v : v);
      turn = unwrapDeg(turn, yawRight(initial, alternatingSign));
      near(turn, expected, .26);
    }
  }
});

// Construct poses from ground-truth up-vectors, independent of the production conversion.
// Horizontal twist and in-plane mounting vary without changing the expected back correction.
function backPose(bend, surfaceTilt, offset, heading) {
  const b = bend * rad;
  const uy = -(Math.cos(b) * Math.sin(offset * rad) + Math.sin(b) * Math.sin(surfaceTilt * rad));
  const uz = Math.sin(b);
  const ux = Math.sqrt(1 - uy * uy - uz * uz);
  const cross = [uy, -ux, 0];
  const cosHalf = Math.sqrt((1 + uz) / 2);
  const q = [cosHalf, cross[0] / (2 * cosHalf), cross[1] / (2 * cosHalf), 0];
  return mul(Z(heading), q);
}

test('known bend and corrected lateral angle are recovered with different mount offsets and 0.2° noise', () => {
  for (const [i, offset] of [-16, -7, 4, 15].entries()) {
    const stood = backPose(0, 0, offset, 13 + i * 44);
    near(sideTilt(stood), offset);
    for (const [j, tilt] of [-12, 0, 11].entries()) {
      for (const bend of [46, 61, 73]) {
        const clean = backPose(bend, tilt, offset, 22 + i * 57);
        const q = mul(clean, X(noise(i + j + bend)));
        near(bendAngle(q), bend, .25);
        near(backTiltFromBend({ standTilt: sideTilt(stood), bendTilt: sideTilt(q), bend: bendAngle(q) }), tilt, .32);
      }
    }
  }
  assert.equal(backTiltFromBend({ standTilt: 4, bendTilt: 9, bend: 44.99 }), null);
});

test('the bend summary uses the frames near the deepest bend, with their count and spread', () => {
  const bends = [0, 30, 66, 73, 74, 75, 50].map((value, i) => [i * 100, ...backPose(value, 12, -6, 72)]);
  const bent = summarizeBend(bends);
  near(bent.bend, 75);
  near(bent.tilt, 12);
  near(bent.sd, 0);
  assert.equal(bent.n, 3);
});
