import test from 'node:test';
import assert from 'node:assert/strict';
import { FRONT, SIDE, measure, measuredMove } from '../web/figure/measured.mjs';
import { check, makeMove } from '../tools/figure/checks.mjs';
import { things } from '../web/figure/things.mjs';
import { MOVES } from '../web/figure/moves/index.mjs';

const posed = (values, options) => { const move = makeMove(measuredMove([values], options)); move.apply(0); return measure(move.body); };

test('the figure in a measured posture measures the same, at its real size and three times larger', () => {
  const people = [
    { pelvis_shift: 1.4, pelvis_tilt: 1.2, trunk_shift: -1.8, shoulder_tilt: 2.6, head_shift: .9, head_tilt: -2 },
    { pelvis_shift: -2.2, pelvis_tilt: -2.5, trunk_shift: 2.4, shoulder_tilt: -1.5, head_shift: -1.1, head_tilt: 3 },
    { trunk_shift: 1 },
  ];
  for (const person of people) for (const larger of [1, 3]) {
    const seen = posed(person, { larger });
    for (const key of FRONT) { const want = (person[key] ?? 0) * larger; assert.ok(Math.abs(seen[key] - want) <= .15 * larger + .04 * Math.abs(want), `${key} x${larger}: ${seen[key].toFixed(2)}, not ${want}`); }
  }
});

test('the side view shows real angles, and nothing measured is the figure as it stands', () => {
  for (const person of [{ pelvis_forward: 4, trunk_forward: 6, head_forward: 16 }, { pelvis_forward: -1, trunk_forward: -2, head_forward: 9 }]) {
    const seen = posed(person, { side: true }); for (const key of SIDE) assert.ok(Math.abs(seen[key] - person[key]) < 1.6, `${key}: ${seen[key].toFixed(2)}, not ${person[key]}`);
  }
  const plain = posed({}, {}); for (const key of FRONT) assert.ok(Math.abs(plain[key]) < .01, key);
});

test('second n of the movement is moment n', () => {
  const move = makeMove(measuredMove([{ pelvis_shift: 0 }, { pelvis_shift: 2 }, { pelvis_shift: -2 }]));
  const at = (t) => { move.apply(t); return measure(move.body).pelvis_shift; };
  assert.equal(move.duration, 2); assert.ok(Math.abs(at(1) - 2) < .05); assert.ok(Math.abs(at(.5) - 1) < .1); assert.ok(Math.abs(at(2) + 2) < .05);
});

test('every movement is possible: nothing below the floor, no joint past its end, balanced', () => {
  for (const id of Object.keys(MOVES)) assert.deepEqual(check(makeMove(id), { fps: 4, deep: false }).fail, [], id);
});

test('things that lie to one side go with the body when it is mirrored', () => {
  const at = (mirror) => things(makeMove('open_book', { mirror })).at().solids.filter((s) => s.color === 'wood').map((s) => s.m[12]);
  assert.ok(at(false)[0] > .5); assert.deepEqual(at(true), at(false).map((x) => -x));
});
