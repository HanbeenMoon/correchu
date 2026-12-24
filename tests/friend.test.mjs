import test from 'node:test';
import assert from 'node:assert/strict';
import { Friend } from '../web/figure/friend.mjs';
import { ANSWERS, answerTo } from '../web/figure/answers.mjs';
import { MOVES } from '../web/figure/moves/index.mjs';
import { bodyData, makeMove } from '../tools/figure/checks.mjs';

const PARTS = bodyData().meta.regions.slice(1), SIDES = ['L', 'R'], NAMES = Object.keys(ANSWERS);
const flat = (o, name = '', out = {}) => { for (const [k, v] of Object.entries(o ?? {})) typeof v === 'number' ? out[name + k] = v : flat(v, `${name}${k}.`, out); return out; };
const far = (a, b) => Math.max(0, ...[...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) * (/\.(by|at)\./.test(k) ? 100 : 1)));
const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
/** A friend of a body in one moment of a movement. */
const meet = (id, t) => { const move = makeMove(id), friend = new Friend(); friend.fit(move, move.apply(t)); return { move, friend }; };
const settle = (f, seconds = 6) => { for (let i = 0; i < seconds * 60 && !f.still; i++) f.step(1 / 60); return f.still; };
/** The lowest skin of what may touch the floor; every nineteenth point is near enough. */
const SKIN = ['foot_L', 'foot_R', 'hand_L', 'hand_R', 'headBack', 'seat', 'knee_L', 'knee_R'];
const low = (b) => { let y = Infinity; for (const n of SKIN) for (let i = 0; i < b.sets[n].length; i += 19) y = Math.min(y, b.vertex(b.sets[n][i])[1]); return y; };

test('the same touches give the same numbers, however many pictures a second there are', () => {
  const { move } = meet('tall_stand', 4), state = move.apply(4);
  const film = (steps) => {
    const f = new Friend(), at = {}; let t = 0; f.fit(move, state); f.touch('ribs', 'L'); f.look(move, [1, 1.6, 1.5], 1);
    for (const dt of steps) { f.step(dt); t += dt; at[t.toFixed(2)] = flat(f.pose); } return at;
  };
  const times = (n, s) => Array(Math.round(n * s)).fill(1 / n), base = film(times(120, 1.5));
  for (const steps of [times(60, 1.5), times(30, 1.5), [...times(60, .5), .5, ...times(60, .5)]]) {
    const seen = film(steps); for (const t of ['0.50', '1.00', '1.50']) assert.ok(far(seen[t], base[t]) < 1e-9, `${steps.length} steps, ${t} s`);
  }
});

test('every answer shows early, ends, and leaves nothing behind', () => {
  for (const name of NAMES) for (const side of [null, ...SIDES]) {
    const { friend: f } = meet('tall_stand', 4); assert.ok(ANSWERS[name].long <= 2.6, name); f.do(name, side); assert.equal(f.still, false);
    for (let i = 0; i < 21; i++) f.step(1 / 60); assert.ok(far(flat(f.pose), {}) > 2, `${name} says nothing`);
    assert.ok(settle(f), `${name} never ends`); assert.equal(f.pose, null); assert.ok(f.pace > .99);
  }
});

test('the movement waits for an answer, and goes on', () => {
  const { friend: f } = meet('tall_stand', 4); f.touch('shoulder', 'L'); for (let i = 0; i < 40; i++) f.step(1 / 60);
  assert.ok(f.pace < .3); settle(f); assert.ok(f.pace > .99);
});

test('no answer cut short by another one makes a number jump', () => {
  const { friend: f } = meet('tall_stand', 4); let was = {}, t = 0;
  const go = (n) => { for (let i = 0; i < n; i++) { f.step(1 / 120); t++; const now = flat(f.pose); assert.ok(far(was, now) < 2.4, `jumps by ${far(was, now).toFixed(1)} after ${t} steps`); was = now; } };
  for (const a of NAMES) for (const b of NAMES) { f.do(a, 'L'); go(22); f.do(b, 'R'); go(14); }
});

test('no movement and no moment: nothing goes below the floor, what carries the body stays, the neck keeps to its range', () => {
  for (const id of Object.keys(MOVES)) { const move = makeMove(id), b = move.body; for (const part of [.2, .5]) {
    const f = new Friend(); f.fit(move, move.apply(move.duration * part)); const T = move.duration * part, names = new Map();
    for (const p of PARTS) for (const s of SIDES) { const name = answerTo(p, s, f.is); if (name && (!names.has(name) || s === 'R' && !/^(leg|arm)/.test(name))) names.set(name, s); }
    names.set('enough', 'L'); const limbs = f.is.limbs, floor = Math.min(0, low(b)), feet = SIDES.filter((s) => limbs[`leg_${s}`] === 'plant'), palms = SIDES.filter((s) => limbs[`arm_${s}`] === 'floor' && move.planted.includes(`hand_${s}`));
    const own = { twist: f.is.own.twist, nod: f.is.own.nod }, first = Object.fromEntries([...feet.map((s) => `foot_${s}`), ...palms.map((s) => `hand_${s}`)].map((n) => [n, b.pos(n)]));
    for (const [name, side] of names) {
      const one = new Friend(); one.fit(move, move.apply(T)); one.do(name, side);
      for (const until of part === .2 ? [.25, .7] : [.3]) {
        while (one.clock < until - 1e-6) one.step(1 / 120);
        const state = move.apply(T, { add: one.pose }), says = `${id} ${part} ${name} ${side} at ${until}`; assert.ok(low(b) > floor - .005, `${says}: ${((floor - low(b)) * 100).toFixed(1)} cm under the floor`);
        for (const n of Object.keys(first)) if (n !== `foot_${side}` || !['knee', 'step', 'foot'].includes(name)) assert.ok(dist(b.pos(n), first[n]) < .003, `${says}: ${n} slides ${(dist(b.pos(n), first[n]) * 100).toFixed(1)} cm`);
        const n = move.now.neck; assert.ok(Math.abs(n.twist ?? 0) <= Math.max(74, Math.abs(own.twist)) + .01 && Math.abs((n.nod ?? 0) + (n.bend ?? 0)) <= Math.max(46, Math.abs(own.nod)) + .01, `${says}: neck`);
        one.fit(move, state);
      }
    }
  } }
});

test('a hand that hangs beside a leg makes way when an answer brings the two together', () => {
  let asked = 0;
  for (const [id, times] of [['one_leg', [.7, 2.1, 4.8, 6.2]], ['band_row', [.7, 6.3]], ['tall_stand', [1.5, 4.5]]]) for (const t of times) for (const name of ['flinch', 'nudge', 'step', 'weight', 'belly']) for (const side of SIDES) {
    const { move, friend: f } = meet(id, t), first = { L: move.beside('L').gap, R: move.beside('R').gap }; f.do(name, side); let was = null;
    for (let i = 0; i < 80; i++) {
      f.step(1 / 60); const state = move.apply(t, { add: f.pose }), at = SIDES.map((s) => move.body.pos(`hand_${s}`));
      for (const s of SIDES) { asked++; const gap = move.beside(s).gap, may = Math.min(.004, first[s]) - .012; assert.ok(gap > may, `${id} ${t} ${name} ${side}: hand ${s} is ${(-gap * 100).toFixed(1)} cm in the leg`); }
      if (was) at.forEach((p, k) => assert.ok(dist(p, was[k]) < .03, `${id} ${t} ${name} ${side}: hand ${SIDES[k]} jumps ${(dist(p, was[k]) * 100).toFixed(1)} cm`)); was = at; f.fit(move, state);
    }
  }
  assert.ok(asked > 5000);
});

test('who sits on something already does not sink into it when the knee is touched', () => {
  const { move, friend: f } = meet('box_squat', 3), seat = move.body.lowest('seat'); f.touch('knee', 'L'); let low = seat;
  for (let i = 0; i < 60; i++) { f.step(1 / 60); f.fit(move, move.apply(3, { add: f.pose })); low = Math.min(low, move.body.lowest('seat')); } assert.ok(low > seat - .005, `${((seat - low) * 100).toFixed(1)} cm`);
});

test('the head follows whoever is there, within what a neck can do, and has one more look when they are gone', () => {
  for (const [point, sign] of [[[2, 1.6, .5], 1], [[-2, 1.6, .5], -1], [[.4, 1.6, -2], 1]]) {
    const { move, friend: f } = meet('tall_stand', 4); for (let i = 0; i < 120; i++) { f.look(move, point); f.step(1 / 60); f.fit(move, move.apply(4, { add: f.pose })); }
    assert.ok(move.now.neck.twist * sign > 40 && Math.abs(move.now.neck.twist) <= 74); f.look(move, null); let back = Infinity, again = 0;
    for (let i = 0; i < 180; i++) { f.step(1 / 60); const a = Math.abs(f.pose?.neck?.twist ?? 0); back = Math.min(back, a); if (a > back + 4) again = Math.max(again, a); }
    assert.ok(back < 8 && again > 5 && again < 45, `${back} ${again}`); assert.ok(settle(f)); assert.equal(f.pose, null);
  }
  const { move, friend: f } = meet('neck_turn', 3.4); for (let i = 0; i < 120; i++) { f.look(move, [-2, 1.2, -1]); f.step(1 / 60); f.fit(move, move.apply(3.4, { add: f.pose })); } assert.ok(Math.abs(move.now.neck.twist) <= 74.01);
});

test('four touches in a row are enough, and then it has a moment for itself', () => {
  const { friend: f } = meet('tall_stand', 4), said = ['shoulder', 'ribs', 'knee', 'head', 'foot'].map((p) => { const n = f.touch(p, 'L'); f.step(.3); return n; });
  assert.deepEqual(said.slice(3), ['enough', null]); settle(f); assert.equal(f.touch('head', 'L'), 'tilt');
});

test('turned fast more than once it is dizzy for a moment, a slow turn is nothing, and who lies down is not dizzy', () => {
  const turn = (id, speed, seconds) => { const { friend: f } = meet(id, 3); f.turned(speed); for (let i = 0; i < seconds * 60; i++) f.step(1 / 60); f.turned(0); f.step(1 / 60); const dizzy = f.doing.some((d) => d.name === 'dizzy'); assert.ok(settle(f, 12)); return dizzy; };
  assert.equal(turn('tall_stand', 900, 1), true); assert.equal(turn('tall_stand', -900, 1), true); assert.equal(turn('tall_stand', 200, 3), false); assert.equal(turn('dead_bug', 900, 1), false);
});

test('every part of the body has an answer while it stands; the hips have none with one foot in the air', () => {
  const stand = meet('tall_stand', 4).friend, one = meet('one_leg', 4).friend;
  for (const p of PARTS) assert.ok(ANSWERS[answerTo(p, 'L', stand.is)], p); assert.equal(one.touch('glutes', 'R'), null); assert.equal(stand.touch('nothing', 'L'), null);
});
