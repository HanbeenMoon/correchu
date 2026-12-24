import test from 'node:test';
import assert from 'node:assert/strict';
import { runExercise } from '../web/js/coach.js';
import { EXERCISE } from '../shared/exercises.mjs';
import { asExercise, newMove } from '../shared/book.mjs';
import { isLearned } from '../shared/count.mjs';
import { openRoom } from './fixtures/room.mjs';
import { bodyPoints, project } from './fixtures/body.mjs';

const BODY = { trunk_lean: 0, pelvis_tilt: 0, pelvis_shift: 0, pelvis_yaw: 0, knee_dev_r: 0, knee_dev_l: 0, shoulder_x: 0, shoulder_yaw: 0, hip_x: 0, hip_y: 100, leg_len: 90, sh_up_r: 0, sh_v_r: 0, sh_up_l: 0, sh_v_l: 0 };
const stopped = (room) => room.screen.big === '멈추기';
const working = (room) => /\d+ \/ \d+$|발$/.test(room.screen.big);
/** One exercise from start to end. known: the person has done it before, so that the first set is coached too. */
async function set(id, { frame, phone, usual, sets = 1, ...options }) {
  const room = openRoom({ frame, phone });
  try { const entry = await room.run(runExercise(EXERCISE[id], { sets, usual, ...options }, room.env)); return { entry, room, rows: room.kept[0].series }; } finally { room.close(); }
}
const near = (a, b, tol, name) => assert.ok(Math.abs(a - b) <= tol, `${name}: expected ${b} ± ${tol}, got ${a}`);
/** How long each part of the set lasted, in seconds, from the recording. */
const seconds = (rows, want) => { const at = (k) => rows.columns.indexOf(k), t = rows.rows.filter((r) => Object.entries(want).every(([k, v]) => r[at(k)] === v)).map((r) => r[0]); return t.length ? (Math.max(...t) - Math.min(...t)) / 1000 : 0; };

test('a stopped movement goes on when the person is back in the start position, and says how it ended', async () => {
  // The trunk leans during the exercise and comes back as soon as the screen says stop.
  const { entry, room } = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: (t, r) => ({ f: { ...BODY, trunk_lean: !working(r) || stopped(r) ? 0 : 9 } }) });
  assert.ok(entry.holds.length >= 2 && entry.holds[0].end === 'back', JSON.stringify(entry.holds)); assert.ok(room.spoken('이어서'));
});

test('who does not come back to the start position within 15 s is not told to go on: the set ends', async () => {
  const { entry, room, rows } = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: (t, r) => ({ f: { ...BODY, trunk_lean: working(r) || stopped(r) ? 9 : 0 } }) });
  assert.deepEqual(entry.holds.map((h) => h.end), ['away', 'away'], 'one stop on each leg'); assert.equal(entry.cut, 2);
  assert.equal(room.spoken('이어서'), false, 'never sent on while still leaning'); assert.ok(room.spoken('이번 세트는 여기까지'));
  near(seconds(rows, { side: 'R', phase: 'stop' }), 15, 1, 'the wait');
});

test('the person can still decide to go on', async () => {
  let pressed = false;
  const { entry } = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: (t, r) => { if (stopped(r) && !pressed) { pressed = true; setTimeout(() => r.control.press('next'), 4000); } return { f: { ...BODY, trunk_lean: working(r) || stopped(r) ? 9 : 0 } }; } });
  assert.equal(entry.holds[0].end, 'next');
});

test('the second leg does what the first leg really did, not more', async () => {
  // The first leg does not come back from its stop; the second one holds without a fault.
  const { entry, rows } = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: (t, r) => ({ f: { ...BODY, trunk_lean: r.screen.side === 'L' ? 0 : working(r) || stopped(r) ? 9 : 0 } }) });
  const first = seconds(rows, { side: 'R' }) - seconds(rows, { side: 'R', phase: 'stop' }), second = seconds(rows, { side: 'L' });
  assert.equal(entry.cut, 1); assert.ok(first < 12, `cut after ${first} s`); near(second, first, 2, 'the same time on both legs, the quiet start included');
  const whole = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: () => ({ f: { ...BODY } }) });
  assert.equal(whole.entry.cut, 0); near(seconds(whole.rows, { side: 'L' }), seconds(whole.rows, { side: 'R' }), 1, 'nothing cut'); assert.ok(seconds(whole.rows, { side: 'L' }) >= 20);
  assert.equal(second < 14, true);
});

test('a squat done during a stop is not counted', async () => {
  // One squat after the other with hardly a pause, and the pelvis turns when rising: also while the screen says stop.
  let began = null;
  const { entry, room } = await set('box_squat', { usual: { pelvis_yaw_up: [6] }, frame: (t, r) => {
    if (!working(r) && !stopped(r)) { began = null; return { f: { ...BODY } }; }
    began ??= t; const u = ((t - began) / 1000) % 3.3, d = u < 0.3 ? 0 : (1 - Math.cos((2 * Math.PI * (u - 0.3)) / 3)) / 2, rising = u > 1.9 && u < 3.2;
    return { f: { ...BODY, hip_y: 100 + 27 * d, pelvis_yaw: rising ? 16 : 0 } };
  } });
  const at = room.shown.find((x) => x.big === '멈추기').t, before = room.shown.filter((x) => x.t < at && /^\d+ \/ 6$/.test(x.big)).map((x) => +x.big.split(' ')[0]);
  assert.equal(entry.holds[0].end, 'away', 'still squatting is not back'); assert.equal(entry.cut, 1);
  assert.ok(entry.reps > 1); assert.equal(entry.reps, Math.max(...before), 'nothing is added after the stop');
});

test('who is already on the way to the other side before being told still gets the whole turn', async () => {
  let word = '', since = 0, from = 0, now = 0;
  const { entry } = await set('neck_turn', { usual: { shoulder_x: [2.5] }, frame: (t, r) => {
    if (r.screen.big !== word) { word = r.screen.big; since = t; from = now; }
    const next = word === '오른쪽' ? 50 : word === '왼쪽' ? -50 : word === '가운데' ? -Math.sign(from) * 50 : 0; // straight through the middle
    now = from + (next - from) * Math.min(1, Math.max(0, t - since - 700) / 1800);
    return { headYaw: now, f: { ...BODY } };
  } });
  near(entry.turn.r, 50, 3, 'to the right'); near(entry.turn.l, 50, 3, 'to the left');
});

test('a turn that was stopped is not counted', async () => {
  // The body goes along with every turn to the left.
  const { entry } = await set('neck_turn', { usual: { shoulder_x: [2.5] }, stopRule: 'first', frame: (t, r) => ({ headYaw: r.screen.big === '왼쪽' ? -35 : r.screen.big === '오른쪽' ? 35 : 0, f: { ...BODY, shoulder_x: r.screen.big === '왼쪽' ? -6 : 0 } }) });
  assert.equal(entry.cut, 1); assert.equal(entry.holds.length, 4); assert.equal(entry.reps, 4, 'four turns to the right, none of the stopped ones');
});

test('on all fours the other side does as many as the first', async () => {
  // The phone on the lower back: the first side tips and stays tipped.
  const { entry, room } = await set('bird_dog', { usual: { 'back_level:R': [4], 'back_level:L': [4] }, frame: () => ({}), phone: (t, r) => (r.screen.side === 'L' ? 0 : / [2-9] \//.test(r.screen.big) || stopped(r) ? 12 : 0) });
  const count = (side) => room.shown.filter((x) => x.big.startsWith(`${side} `)).length;
  assert.equal(entry.cut, 1); assert.equal(entry.holds.at(-1).end, 'away'); assert.equal(entry.reps, 2, 'one finished on each side'); assert.equal(count('왼쪽'), 1, 'the other side stops after one');
});

test('when the signal of the phone ends during a stop, the last sample is not taken for the person being back', async () => {
  // The back tips, the screen says stop, the person comes back for a blink and at that moment the phone falls silent.
  let quiet = null; const room = openRoom({ frame: () => ({}), phone: (t, r) => { if (stopped(r)) quiet ??= t + 1500; if (quiet !== null && t > quiet) return null; return stopped(r) && t > quiet - 200 ? 0 : / [2-9] \//.test(r.screen.big) || stopped(r) ? 12 : 0; } });
  let entry; try { entry = await room.run(runExercise(EXERCISE.bird_dog, { sets: 1, usual: { 'back_level:R': [4], 'back_level:L': [4] } }, room.env)); } finally { room.close(); }
  assert.equal(entry.holds[0].end, 'lost', JSON.stringify(entry.holds)); assert.equal(room.spoken('이어서'), false); assert.ok(room.spoken('폰이 끊겨서')); assert.equal(room.spoken('이번 세트는 여기까지'), false);
});

test('a phone that falls silent in the middle of a set is said, and coaching goes on when it is back', async () => {
  let since = null; const { entry, room } = await set('bird_dog', { usual: { 'back_level:R': [4], 'back_level:L': [4] }, frame: () => ({}), phone: (t, r) => { if (/^오른쪽 2 \//.test(r.screen.big)) since ??= t; const gap = since !== null && t > since && t < since + 6000; if (gap && t > since + 3500) assert.match(r.screen.hint, /폰이 끊겼어요/); if (since !== null && t > since + 7000 && t < since + 9000) assert.doesNotMatch(r.screen.hint, /폰이 끊겼어요/); return gap ? null : 0; } });
  assert.ok(since !== null); assert.equal(entry.holds.length, 0); assert.equal(entry.cut, 0); assert.equal(entry.reps, 2 * EXERCISE.bird_dog.reps);
});

test('who walks away during a stop is told that nobody is seen, not that the position is wrong', async () => {
  const { entry, room } = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, frame: (t, r) => (stopped(r) ? { ok: false, reason: 'no_person', f: null } : { f: { ...BODY, trunk_lean: working(r) ? 9 : 0 } }) });
  assert.equal(entry.holds[0].end, 'lost'); assert.ok(room.spoken('몸이 안 보여')); assert.equal(room.spoken('이번 세트는 여기까지'), false);
});

test('the other leg gets the same dose, not a second or a repetition more, and none when the first one hardly began', async () => {
  // Leaning from the start: the first leg is stopped after a few seconds and does not come back.
  const early = await set('one_leg', { usual: { 'trunk_lean:R': [3], 'trunk_lean:L': [3] }, stopRule: 'first', frame: (t, r) => ({ f: { ...BODY, trunk_lean: r.screen.side === 'L' ? 0 : working(r) || stopped(r) ? 9 : 0 } }) });
  assert.equal(early.entry.cut, 1); assert.equal(seconds(early.rows, { side: 'L' }), 0, 'the other leg is left out too'); assert.ok(early.room.said.some((x) => x.text.endsWith('왼쪽도 건너뛸게요.'))); assert.equal(early.room.said.some((x) => x.text === '왼쪽'), false);
  // On all fours the first leg is stopped before one repetition was finished.
  const none = await set('bird_dog', { usual: { 'back_level:R': [4], 'back_level:L': [4] }, stopRule: 'first', frame: () => ({}), phone: (t, r) => (r.screen.side === 'L' ? 0 : / 1 \//.test(r.screen.big) || stopped(r) ? 12 : 0) });
  assert.equal(none.entry.reps, 0); assert.equal(none.room.shown.filter((x) => x.big.startsWith('왼쪽 ')).length, 0);
  // With another set to come, both legs are asked again.
  let later = false; const two = await set('bird_dog', { sets: 2, usual: { 'back_level:R': [4], 'back_level:L': [4] }, stopRule: 'first', frame: () => ({}), phone: (t, r) => { later ||= r.screen.big === '쉬기'; return !later && (/ 1 \//.test(r.screen.big) || stopped(r)) ? 12 : 0; } });
  assert.ok(later); assert.equal(two.entry.reps, 2 * EXERCISE.bird_dog.reps); assert.equal(two.entry.sets, 2);
});

test('only the first set of a leg is just watched, however little was seen of it', async () => {
  // The first time ever. Out of the picture for most of the first set of each leg, so that one stretch of seven seconds is all there is to go by.
  let from = null, begun = 0; const { entry, room } = await set('one_leg', { sets: 2, frame: (t, r) => {
    if (!working(r)) from = null; else if (from === null) { from = t; begun++; }
    return begun <= 2 && from !== null && t - from > 8000 ? { ok: false, reason: 'no_person', f: null } : { f: { ...BODY, trunk_lean: working(r) ? 5 : 0 } };
  } });
  assert.equal(room.said.filter((x) => x.text.startsWith('평소처럼 하세요')).length, 1, 'said once, although both legs are watched'); near(entry.rules.find((r) => r.id === 'trunk_lean' && r.side === 'R').band, 5, 0.5, 'as wide as the one stretch that was seen');
});

test('folding at the hips is counted by the shoulders: seen from the front the hips hardly go down', async () => {
  let began = null;
  const { entry } = await set('hip_hinge', { frame: (t, r) => {
    if (!working(r)) { began = null; return { f: { ...BODY, shoulder_y: 50 } }; }
    began ??= t; const u = ((t - began) / 1000) % 4, d = u < 0.4 ? 0 : (1 - Math.cos((2 * Math.PI * (u - 0.4)) / 3.6)) / 2;
    return { f: { ...BODY, hip_y: 100 + 2 * d, shoulder_y: 50 + 20 * d } };
  } });
  assert.equal(entry.reps, EXERCISE.hip_hinge.reps);
});

test('the start position is taken once the person stands still, not on the way up', async () => {
  // The words "stay like this" come while the person is still getting up from the chair.
  let began = null; const from = { t: null };
  const { entry } = await set('box_squat', { frame: (t, r) => {
    from.t ??= t; const up = Math.max(0, 1 - (t - from.t) / 2600);
    if (!working(r)) { began = null; return { f: { ...BODY, trunk_len: 50, hip_y: 100 + 30 * up } }; }
    began ??= t; const u = ((t - began) / 1000) % 3.3, d = u < 0.3 ? 0 : (1 - Math.cos((2 * Math.PI * (u - 0.3)) / 3)) / 2;
    return { f: { ...BODY, trunk_len: 50, hip_y: 100 + 27 * d } };
  } });
  assert.equal(entry.reps, EXERCISE.box_squat.reps);
});

test('movements too small to count are explained, not passed over in silence', async () => {
  let began = null;
  const { room } = await set('box_squat', { frame: (t, r) => {
    if (!working(r)) { began = null; return { f: { ...BODY } }; }
    began ??= t; const u = ((t - began) / 1000) % 3.3, d = u < 0.3 ? 0 : (1 - Math.cos((2 * Math.PI * (u - 0.3)) / 3)) / 2;
    return { f: { ...BODY, hip_y: 100 + 10.4 * d } };
  } });
  assert.ok(room.hints.some((x) => /^작은 움직임은 세지 않아요/.test(x)), room.hints.join(' / '));
});

// ---- movements of the person's own ----
/** One of them, from start to end. press(t, room): what a hand does; teach: the camera is to be shown it. without: no camera there at all. */
async function own(move, { deep = null, press = () => null, teach = false, without = false, sets = move.sets ?? 1, film = null } = {}) {
  const ex = asExercise(newMove({ id: 'my_abcdefgh', name: 'Morning stretch', ...move })), kept = []; let began = null, was = '';
  const room = openRoom({ frame: (t, r) => { const lm = deep ? project(bodyPoints({ squat: deep(t, r) }), { w: 1280, h: 720 }).lm : null; return lm ? { lm } : {}; } }); const { env } = room, tracker = env.tracker;
  const timer = setInterval(() => { const what = press(room.now, room); if (what) for (const x of [].concat(what)) room.control.press(x); }, 100);
  Object.assign(env, { tracker: null, teach, camera: async () => (without ? null : tracker), learn: async (e, l) => kept.push(l), film: (e) => ({ key: e.id, source: e.source }) }); if (film) { const real = env.stage; env.stage = new Proxy(real, { get: (o, k) => (k === 'film' ? () => film : o[k]) }); }
  try { const entry = await room.run(runExercise(ex, { sets }, env)); return { entry, room, kept, ex }; } finally { clearInterval(timer); room.close(); }
}
const every = (ms, what = 'next') => { let at = null; return (t, r) => { if (!/^\d+ \/ \d+$/.test(r.screen.big)) { at = null; return null; } at ??= t; if (t - at < ms) return null; at = t; return what; }; };
/** Squats for as long as a count is on the screen. */
const squats = (sec = 3) => { let from = null; return (t, r) => { if (!/^\d+ \/ \d+$/.test(r.screen.big) || r.control.paused) { from = null; return 0; } from ??= t; const u = ((t - from) / 1000 - 2.5) / sec; return u < 0 ? 0 : 0.3 * (1 - Math.cos(2 * Math.PI * u)) / 2; }; };

test('a movement for a time runs without a camera and keeps its name', async () => {
  const { entry, room } = await own({ does: 'time', sec: 20, sets: 2, restSec: 10 });
  assert.equal(entry.name, 'Morning stretch'); assert.equal(entry.tracked, false); assert.equal(entry.sets, 2); near(entry.durationMs / 1000, 50, 2, 'two times twenty seconds and a rest'); assert.equal(room.kept.length, 1); assert.equal(room.kept[0].series, null);
});
test('each press counts one, one can be taken back, and the set can end early', async () => {
  const all = await own({ does: 'count', reps: 6 }, { press: every(1000) }); assert.equal(all.entry.reps, 6); assert.equal(all.entry.tracked, false); assert.ok(all.room.shown.some((x) => x.big === '6 / 6'));
  let n = 0; const less = await own({ does: 'count', reps: 6 }, { press: (t, r) => (/^\d/.test(r.screen.big) ? ['next', 'next', 'less', 'next', 'enough'][n++] : null) }); assert.equal(less.entry.reps, 2); assert.equal(less.entry.stopped, false);
  const both = await own({ does: 'count', reps: 4, sides: 'each' }, { press: every(700) }); assert.equal(both.entry.reps, 8); assert.equal(both.entry.side, 'both');
});
test('a press while everything is held only goes on', async () => {
  let n = 0; const { entry } = await own({ does: 'count', reps: 3 }, { press: (t, r) => (/^\d/.test(r.screen.big) ? ['next', 'pause', 'more', 'next', 'next', 'next'][n++] : null) }); assert.equal(entry.reps, 3); assert.ok(n >= 6);
});
test('three times are shown, kept with the movement, and count for the set', async () => {
  const { entry, room, kept, ex } = await own({ does: 'count', reps: 8 }, { deep: squats(), teach: true }); assert.equal(kept.length, 1); assert.ok(isLearned(kept[0])); assert.equal(entry.reps, 8); assert.equal(entry.tracked, true);
  assert.deepEqual([...new Set(room.shown.map((x) => x.big).filter(Boolean))], ['0 / 3', '1 / 3', '2 / 3', '3 / 3', '3 / 8', '4 / 8', '5 / 8', '6 / 8', '7 / 8', '8 / 8']);
  const next = await own({ does: 'count', reps: 5, learned: kept[0], sets: 2, restSec: 5 }, { deep: squats(2.4) }); assert.equal(next.entry.reps, 10); assert.equal(next.kept.length, 0); assert.ok(next.room.spoken('하나')); assert.equal(ex.learned, null);
});
test('who is not understood is told why and counts by hand; so does who has no camera', async () => {
  const still = await own({ does: 'count', reps: 4 }, { deep: () => 0, teach: true, press: (t, r) => (/ 4$/.test(r.screen.big) ? 'next' : null) }); assert.equal(still.entry.reps, 4); assert.equal(still.kept.length, 0); assert.equal(still.entry.tracked, false); assert.ok(still.room.hints.includes('조금 더 크게 움직여 주세요')); assert.ok(still.room.hints.includes('하나 할 때마다 눌러 주세요'));
  const none = await own({ does: 'count', reps: 4 }, { teach: true, without: true, press: every(500) }); assert.equal(none.entry.reps, 4); assert.ok(none.room.hints.includes('카메라가 안 켜져요. 직접 셀게요'));
});
test('the clock waits for the video, and goes on without it when there is none to be had', async () => {
  const film = (at) => { const f = { from: null, state: 'loading', restart() {}, play() {}, pause() {}, show() {} }; return new Proxy(f, { get: (o, k) => (k === 'state' ? ((o.from ??= performance.now()), performance.now() - o.from > at.ms ? at.to : 'loading') : o[k]) }); }, source = { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 0 };
  const late = await own({ does: 'time', sec: 10, source }, { film: film({ ms: 5000, to: 'playing' }) }); near(late.entry.durationMs / 1000, 15, 1, 'five seconds of waiting'); assert.equal(late.room.spoken('이번 세트는 시간만'), false);
  const gone = await own({ does: 'time', sec: 10, source }, { film: film({ ms: 2000, to: 'trouble' }) }); near(gone.entry.durationMs / 1000, 12, 1, 'not longer than it takes to know'); assert.ok(gone.room.spoken('이번 세트는 시간만'));
  const never = await own({ does: 'time', sec: 10, source }, { film: film({ ms: 1e9, to: '' }) }); near(never.entry.durationMs / 1000, 25, 1, 'fifteen seconds at the most');
});
