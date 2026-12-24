import test from 'node:test';
import assert from 'node:assert/strict';
import { createCounter, createTeacher, isLearned, wholeBody } from '../shared/count.mjs';
import { LM, MIRROR } from '../shared/landmarks.mjs';
import { bodyPoints, mulberry, project } from './fixtures/body.mjs';

const rad = (d) => (d * Math.PI) / 180, bow = (x) => (1 - Math.cos(2 * Math.PI * x)) / 2;
/** Lifts an arm sideways by so many degrees from hanging. */
function arm(pts, side, deg) {
  const s = side === 'R' ? 1 : -1, sh = pts[LM[`shoulder${side}`]], at = (len) => ({ r: sh.r + s * Math.sin(rad(deg)) * len, u: sh.u - Math.cos(rad(deg)) * len, f: sh.f });
  pts[LM[`elbow${side}`]] = at(0.3); for (const k of ['wrist', 'pinky', 'index', 'thumb']) pts[LM[`${k}${side}`]] = at(0.56);
}
/** What the invented person can do. d: 0 at the start, 1 all the way; n: which repetition. */
const DO = {
  squat: (d) => bodyPoints({ squat: 0.32 * d }),
  arms: (d) => { const p = bodyPoints(); arm(p, 'R', 12 + 95 * d); arm(p, 'L', 12 + 95 * d); return p; },
  arm: (d, n, side = 'R') => { const p = bodyPoints(); arm(p, 'R', 12 + (side === 'R' ? 95 * d : 0)); arm(p, 'L', 12 + (side === 'L' ? 95 * d : 0)); return p; },
  bend: (d) => bodyPoints({ trunkForward: 4 + 60 * d }),
  /** One leg in front after the other: the body goes down, the front knee bends more. */
  lunge: (d, n) => { const p = bodyPoints({ squat: 0.3 * d }), front = n % 2 ? 'L' : 'R', back = n % 2 ? 'R' : 'L'; p[LM[`ankle${front}`]].f += 0.45 * d; p[LM[`knee${front}`]].f += 0.4 * d; p[LM[`ankle${back}`]].f -= 0.45 * d; p[LM[`knee${back}`]].u -= 0.12 * d; return p; },
  /** On the spot, one knee up after the other, seen from the front. */
  knees: (d, n) => { const p = bodyPoints(), s = n % 2 ? 'L' : 'R'; for (const k of ['knee', 'ankle', 'heel', 'toe']) p[LM[`${k}${s}`]].u += 0.3 * d; p[LM[`knee${s}`]].f += 0.35 * d; return p; },
};
/**
 * A film of somebody. plan: how each repetition goes, { every, deep, top, still } in seconds: the time of one, how far, a pause at the far end, a rest behind it.
 */
function film(what, plan, { lead = 1.2, tail = 1, fps = 25, noise = 1.5, seed = 3, gone = null, swap = 0, flat = false, side = undefined, cam = {} } = {}) {
  const rand = mulberry(seed), poses = [], hold = (sec, d, n) => { for (let i = 0; i < sec * fps; i++) poses.push([d, n]); }; hold(lead, 0, 0);
  plan.forEach(({ every = 3, deep = 1, top = 0, still = 0.3, bounce = 0 }, n) => { const half = every / 2; for (let i = 0; i < half * fps; i++) poses.push([deep * bow(i / fps / every), n]); hold(top, deep, n); if (bounce) for (let i = 0; i < 0.8 * fps; i++) poses.push([deep * (1 - 0.4 * bow(i / fps / 0.8)), n]); for (let i = 0; i < half * fps; i++) poses.push([deep * bow(0.5 + i / fps / every), n]); hold(still, 0, n); });
  hold(tail, 0, plan.length);
  return poses.map(([d, n], i) => {
    const t = 1000 + (i * 1000) / fps, r = project(DO[what](d, n, side), { view: what === 'lunge' || what === 'bend' ? 'right' : 'front', w: 1280, h: 720, noise, rand, roll: flat ? 90 : 0, camH: flat ? 0.9 : 1, ...cam });
    let lm = r.lm; if (swap && rand() < swap) lm = MIRROR.map((j) => lm[j]); if (gone && t >= gone[0] && t < gone[1]) lm = null;
    return { t, lm, w: r.w, h: r.h };
  });
}
const three = (o = {}) => [{ ...o }, { ...o }, { ...o }], many = (n, o = {}) => Array.from({ length: n }, () => ({ ...o }));
/** Shows a film to the teacher. Returns what it learned and how long that took. */
function show(frames) { const teacher = createTeacher(); for (const x of frames) { const s = teacher.push(x); if (s.state !== 'show') return { ...s, at: x.t, teacher }; } return { ...teacher.now, at: null, teacher }; }
function learned(frames, name = '') { const s = show(frames); assert.equal(s.state, 'done', `${name}: learned nothing: ${s.why}, ${s.found} seen`); return s.learned; }
function count(what, frames) { const c = createCounter(what); let small = 0, s = null; for (const x of frames) { s = c.push(x); if (s.small) small++; } return { reps: s.reps, small, last: s.last, pace: c.pace(), counter: c }; }

for (const [what, o] of [['squat', {}], ['arms', {}], ['arm', {}], ['bend', {}], ['lunge', {}], ['knees', {}], ['knees', { still: 0 }]]) test(`three times ${what}${o.still === 0 ? ' without a rest' : ''}, then seven more on another day`, () => {
  const l = learned(film(what, three(o)), what); assert.ok(isLearned(l)); assert.ok(JSON.stringify(l).length < 1000);
  assert.equal(count(l, film(what, many(7, o), { seed: 9 })).reps, 7);
});

test('it is noticed at the third time, and counting goes on without a gap for those who do not stop', () => {
  const frames = film('squat', many(8, { still: 0 })), s = show(frames); assert.equal(s.state, 'done'); assert.ok(s.at < 1000 + 1200 + 9000 + 600, `after ${s.at}`);
  const c = s.teacher.counter(); let r = null; for (const x of frames) if (x.t > s.at) r = c.push(x); assert.equal(r.reps, 8);
});

for (const every of [0.8, 1.5, 5, 8]) test(`a repetition of ${every} s is learned and counted`, () => {
  const l = learned(film('arms', three({ every, still: 0.2 })), `${every}`); assert.equal(count(l, film('arms', many(6, { every, still: 0.2 }), { seed: 4 })).reps, 6);
});
test('shown slowly and done quickly, shown quickly and done slowly', () => {
  const slow = learned(film('squat', three({ every: 4 }))), quick = learned(film('squat', three({ every: 1.2 })));
  const a = count(slow, film('squat', many(6, { every: 1 }))), b = count(quick, film('squat', many(5, { every: 8 }))); assert.equal(a.reps, 6); assert.equal(a.pace, 'fast'); assert.equal(b.reps, 5); assert.equal(b.pace, '');
});
test('a pause at the far end, a bounce there, and three that are not quite alike', () => {
  const l = learned(film('squat', three({ top: 2 }))); assert.equal(count(l, film('squat', many(5, { top: 4 }))).reps, 5); assert.equal(count(l, film('squat', many(5, { bounce: 1 }))).reps, 5);
  learned(film('squat', [{ every: 3.6 }, { every: 2.6, deep: 0.9 }, { every: 3, deep: 0.95, still: 1 }]), 'uneven');
});
test('half repetitions are noticed and not counted', () => {
  const l = learned(film('squat', three())), r = count(l, film('squat', [{}, { deep: 0.5 }, {}, { deep: 0.5 }, {}])); assert.equal(r.reps, 3); assert.equal(r.small, 2);
  const less = count(l, film('squat', many(5, { deep: 0.76 }))); assert.equal(less.reps, 5); assert.equal(less.pace, 'small');
});
test('trembling joints, and left and right mixed up now and then', () => {
  const l = learned(film('arms', three(), { noise: 6 })); assert.equal(count(l, film('arms', many(8), { noise: 6, seed: 8 })).reps, 8); assert.equal(count(l, film('arms', many(8), { swap: 0.1 })).reps, 8);
});
test('out of sight for 0.3 s changes nothing; for 2 s it says so and makes nothing up', () => {
  const l = learned(film('squat', three(), { gone: [4000, 4300] })); assert.equal(count(l, film('squat', many(6), { gone: [6000, 6300] })).reps, 6);
  const c = createCounter(l); let hidden = 0, s; for (const x of film('squat', many(6), { gone: [5400, 7400] })) { s = c.push(x); if (!s.seen) hidden++; } assert.ok(hidden > 30); assert.ok(s.reps === 5 || s.reps === 6, `${s.reps}`);
});
test('what was begun before a break is not finished after it', () => {
  const l = learned(film('squat', three())), c = createCounter(l), frames = film('squat', many(3)), down = 1000 + 1200 + 3300 + 1500; let s; // in the deepest moment of the second one
  for (const x of frames) if (x.t <= down) s = c.push(x); assert.equal(s.reps, 1); assert.ok(s.p > 0.7, `${s.p}`);
  for (const wait of [1500, 60_000]) {
    const again = createCounter(l); for (const x of frames) if (x.t <= down) again.push(x);
    for (const x of film('squat', many(2), { seed: 5, lead: 3 })) { s = again.push({ ...x, t: x.t - 1000 + down + wait }); if (x.t < 3900) assert.equal(s.reps, 1, `standing there after ${wait} ms`); }
    assert.equal(s.reps, 3);
  }
  const short = createCounter(l); for (const x of frames) if (x.t <= down || x.t > down + 800) s = short.push(x); assert.equal(s.reps, 3, 'a picture or two too few change nothing');
});
test('lying on the floor, seen from the side', () => { const l = learned(film('bend', three(), { flat: true })); assert.equal(count(l, film('bend', many(6), { flat: true, seed: 5 })).reps, 6); });
test('taught with one arm, it counts the other arm too', () => { const l = learned(film('arm', three())); assert.equal(count(l, film('arm', many(5), { side: 'L' })).reps, 5); });
test('nearer, farther, and a picture of another shape', () => {
  const l = learned(film('squat', three())); for (const cam of [{ dist: 2.6 }, { dist: 4.6 }, { w: 720, h: 1280, focal: 900 }]) assert.equal(count(l, film('squat', many(5), { cam })).reps, 5, JSON.stringify(cam));
});

test('standing still teaches nothing and counts nothing', () => {
  const still = film('squat', [], { lead: 40 }), s = show(still); assert.equal(s.learned, null); assert.equal(s.why, 'small'); assert.equal(s.found, 0);
  for (const what of ['squat', 'arms', 'bend', 'lunge']) { const r = count(learned(film(what, three())), film(what, [], { lead: 40, noise: 4 })); assert.equal(r.reps, 0); assert.equal(r.small, 0); }
});
test('fidgeting teaches nothing and counts nothing', () => {
  const squat = learned(film('squat', three())), arms = learned(film('arms', three()));
  for (let seed = 1; seed <= 12; seed++) {
    const rand = mulberry(seed); let goal = [0, 0, 0], now = [0, 0, 0]; // small shifts of the weight, a shrug, an arm that swings a little, none of them regular
    const frames = Array.from({ length: 40 * 25 }, (_, i) => { if (rand() < 0.02) goal = [rand(), rand(), rand()]; now = now.map((v, k) => v + (goal[k] - v) * 0.12); const p = bodyPoints({ pelvisShift: 0.05 * now[0], squat: 0.03 * now[1], trunkForward: 5 * now[0] }); arm(p, 'R', 8 + 14 * now[2]); arm(p, 'L', 8 + 12 * now[1]); const r = project(p, { w: 1280, h: 720, noise: 2, rand }); return { t: 1000 + i * 40, lm: r.lm, w: r.w, h: r.h }; });
    assert.equal(show(frames).learned, null, `seed ${seed}`); assert.equal(count(squat, frames).reps, 0); assert.equal(count(arms, frames).reps, 0);
  }
});
test('it says what was missing', () => {
  const small = show(film('squat', three({ deep: 0.2 }), { tail: 8 })); assert.equal(small.learned, null); assert.equal(small.why, 'small');
  const two = show(film('squat', many(2), { tail: 8 })); assert.equal(two.state, 'trouble'); assert.equal(two.why, 'few'); assert.equal(two.found, 2);
  const legs = film('squat', three(), { tail: 8 }).map((x) => ({ ...x, lm: x.lm.map((p, i) => (i > 12 ? { ...p, visibility: 0.1 } : p)) })); assert.equal(show(legs).learned, null); assert.equal(wholeBody(legs[0].lm), false); assert.equal(wholeBody(film('squat', [])[0].lm), true);
  const apart = show(film('squat', [{ every: 1 }, { every: 9, deep: 1 }, { every: 1.4, deep: 0.6 }], { tail: 8 })); assert.equal(apart.learned, null);
});
test('getting ready before the first time is not one of the three', () => {
  const first = film('arms', many(1, { every: 1.6 }), { tail: 1.6 }), then = film('squat', three(), { lead: 0.2, tail: 6 }), shift = first.at(-1).t - then[0].t + 40, s = show([...first, ...then.map((x) => ({ ...x, t: x.t + shift }))]);
  assert.equal(s.state, 'done', s.why); assert.equal(count(s.learned, film('squat', many(5))).reps, 5);
});
test('who sits down for good has not done one more', () => {
  const l = learned(film('squat', three())), r = count(l, film('squat', [{}, {}, { top: 40 }])); assert.equal(r.reps, 2);
});
test('what is kept is checked before it is used', () => { assert.equal(isLearned(null), false); assert.equal(isLearned({ v: 1 }), false); assert.equal(isLearned({ v: 1, parts: [{ k: 'tail', how: 'one', a: 0, b: 1, w: 1 }] }), false); });
