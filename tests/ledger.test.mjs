import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseLedger } from '../shared/ledger.mjs';
import { addDays } from '../shared/plan.mjs';

const D = (n) => addDays('2027-01-01', n);
/** days: [{ ex: [ids or entries], pre, next }], one a day. */
function history(days) {
  const sessions = [], reactions = [];
  days.forEach(({ ex, pre = { pain: 3 }, next }, i) => {
    sessions.push({ id: `s${i}`, date: D(i), startedAt: i, summary: { scores: { pre }, exercises: ex.map((e) => ({ durationMs: 60000, cues: 0, holds: 0, cut: 0, pain: null, stopped: false, ...(typeof e === 'string' ? { exerciseId: e } : e) })) } });
    if (next) reactions.push({ date: D(i + 1), forSession: `s${i}`, pain: 3, worse: 'same', ...next });
  });
  return [sessions, reactions];
}
const of = (days, id) => exerciseLedger(...history(days)).find((x) => x.id === id);

test('a movement is counted by days, with what the person answered the next day', () => {
  const r = of([{ ex: ['box_squat', 'box_squat'], next: { pain: 5, worse: 'worse' } }, { ex: ['neck_turn'], next: {} }, { ex: ['box_squat'], next: { pain: 1, worse: 'better' } }, { ex: ['box_squat'] }], 'box_squat');
  assert.deepEqual([r.days, r.answered, r.worse, r.same, r.better, r.last], [3, 2, 1, 0, 1, D(3)]);
  assert.equal(r.change.pain, 0, 'two up, two down'); assert.equal(r.change.neck, null, 'never answered');
});

test('take it out: it stopped twice for pain, or the next day was worse twice and not so without it', () => {
  const pain = { exerciseId: 'one_leg', stopped: true, reason: 'pain:6', pain: 6 };
  assert.equal(of([{ ex: [pain] }, { ex: [pain] }], 'one_leg').advice, 'out');
  const well = { ex: ['one_leg'], next: {} }; assert.equal(of([{ ex: [pain] }, { ex: [pain] }, well, well, well, well, well, well], 'one_leg').advice, 'keep', 'six good days later it is over');
  const bad = { next: { worse: 'worse' } }, fine = { next: {} };
  const days = [{ ex: ['tall_stand', 'box_squat'], ...bad }, { ex: ['tall_stand', 'neck_turn'], ...fine }, { ex: ['tall_stand', 'box_squat'], ...bad }, { ex: ['tall_stand', 'neck_turn'], ...fine }];
  assert.equal(of(days, 'box_squat').advice, 'out'); assert.notEqual(of(days, 'neck_turn').advice, 'out');
  const always = of(days, 'tall_stand'); assert.notEqual(always.advice, 'out', 'done every day, it cannot be told apart from the rest'); assert.ok(always.every);
});

test('do less: the coach had to stop it on two of the last three days, or it hurt once', () => {
  const held = { exerciseId: 'box_squat', holds: 1 };
  assert.equal(of([{ ex: [held] }, { ex: ['box_squat'] }, { ex: [held] }], 'box_squat').advice, 'less');
  assert.equal(of([{ ex: [held] }, { ex: ['box_squat'] }, { ex: ['box_squat'] }, { ex: ['box_squat'] }], 'box_squat').advice, 'watch', 'long ago');
  assert.equal(of([{ ex: [{ exerciseId: 'box_squat', pain: 5 }] }], 'box_squat').advice, 'less');
});

test('keep it: four answered days without a worse one; fewer days only allow watching', () => {
  const day = { ex: ['neck_turn'], next: {} };
  assert.equal(of([day, day, day], 'neck_turn').advice, 'watch'); assert.equal(of([day, day, day, day], 'neck_turn').advice, 'keep');
  assert.equal(of([day, day, { ex: ['neck_turn'], next: { numb: true } }, day], 'neck_turn').advice, 'watch');
  assert.deepEqual(exerciseLedger([], []), []);
});

test('records from the first version, without a reason or holds, still work', () => {
  const [sessions, reactions] = history([{ ex: ['one_leg'] }, { ex: ['one_leg'] }]);
  for (const s of sessions) s.summary.exercises = [{ exerciseId: 'one_leg', stopped: true, pain: 6, cues: 1 }];
  assert.equal(exerciseLedger(sessions, reactions)[0].advice, 'out');
});

test('the answer of the next day is held against the feeling of the session it belongs to', () => {
  const ex = [{ exerciseId: 'box_squat', durationMs: 60000, cues: 0, holds: 0, cut: 0, pain: null, stopped: false }], at = (id, startedAt, pain) => ({ id, date: D(0), startedAt, summary: { scores: { pre: { pain } }, exercises: ex } });
  const sessions = [at('morning', 1, 2), at('evening', 2, 6)], answer = (forSession) => [{ date: D(1), forSession, pain: 6, worse: 'same' }];
  assert.equal(exerciseLedger(sessions, answer('evening'))[0].change.pain, 0, 'evening 6, next day 6');
  assert.equal(exerciseLedger(sessions, answer('morning'))[0].change.pain, 4);
});
