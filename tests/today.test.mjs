import test from 'node:test';
import assert from 'node:assert/strict';
import { feltToday, todaysPlan } from '../shared/today.mjs';
import { addDays } from '../shared/plan.mjs';

const D = (n) => addDays('2027-01-01', n), metrics = { pre: { shoulder_tilt: { v: 1, q: 'ok' } } };
const session = (n, exercises, kind = 'daily') => ({ id: `s${n}`, date: D(n), startedAt: n, kind, summary: { metrics, scores: { pre: { pain: 3 } }, flags: [], exercises: exercises.map((e) => ({ durationMs: 60000, cues: 0, stopped: false, pain: null, ...(typeof e === 'string' ? { exerciseId: e } : e) })) } });
const base = [0, 1, 2].map((n) => session(n, ['tall_stand'], 'baseline')), day = (o) => todaysPlan({ date: D(8), sessions: base, reactions: [], config: {}, ...o });

test("the answers of the past days shape today: hurt or held means a set less, twice worse asks whether to take it out", () => {
  const held = { exerciseId: 'box_squat', holds: 1 }, soft = day({ sessions: [...base, session(3, [held]), session(6, [held])], focusId: 'hip' });
  const sets = (p, id) => p.plan.exercises.find((e) => e.id === id)?.sets;
  assert.equal(sets(soft, 'box_squat'), 1); assert.ok(sets(soft, 'pelvis_center') >= 2); assert.ok(soft.plan.why.some((w) => w.includes('한 세트 줄')), soft.plan.why.join('|'));
  const pain = { exerciseId: 'one_leg', stopped: true, reason: 'pain:6', pain: 6 }, out = { sessions: [...base, session(3, [pain]), session(6, [pain])] };
  assert.deepEqual(day(out).asks.map((x) => x.id), ['one_leg']);
  assert.deepEqual(day({ ...out, config: { exercisesOff: ['one_leg'] } }).asks, []);
  assert.deepEqual(day({ ...out, config: { adviceKept: { one_leg: D(6) } } }).asks, [], 'kept on purpose: not asked again');
  assert.equal(day({ sessions: [...out.sessions, session(7, [pain])], config: { adviceKept: { one_leg: D(6) } } }).asks.length, 1, 'until it happens again');
});

test('how it felt afterwards: a good answer holds until the next visit, a bad one is asked about again', () => {
  const sessions = [...base, session(6, ['tall_stand'])], told = (n, more) => ({ date: D(n), forSession: 's6', worse: 'same', numb: false, weak: false, ...more });
  assert.equal(day({}).open?.id, 's2', 'the first days count too'); assert.equal(day({ sessions: [] }).open, null);
  assert.equal(day({ sessions }).open.id, 's6'); assert.equal(day({ sessions, reactions: [told(7)] }).open, null);
  assert.equal(day({ sessions, reactions: [told(7, { worse: 'worse' })] }).open.id, 's6'); assert.equal(day({ sessions, reactions: [told(7, { worse: 'worse', numb: true }), told(8, { worse: 'worse' })] }).open, null, 'answered today');
  assert.equal(day({ sessions: [...sessions, session(7, ['tall_stand'])], reactions: [told(7)] }).open.id, 's7');
});

test('how somebody feels today is the last thing they said, not the last record', () => {
  const at = (scores) => ({ date: D(8), summary: { scores } });
  assert.deepEqual(feltToday([at({ pre: { pain: 6 } }), at({}), at({ pre: {} })], D(8)), { pain: 6 }, 'a photo or a typed number says nothing about it');
  assert.deepEqual(feltToday([at({ pre: { pain: 6 }, post: { pain: 2 } })], D(8)), { pain: 2 }); assert.equal(feltToday([at({ pre: { pain: 6 } })], D(9)), null); assert.equal(feltToday([{ date: D(8) }], D(8)), null);
});

test('a setting that holds nothing means the usual one', () => {
  const plain = day({}).plan, none = day({ config: { length: null, measure: null, care: null, gear: null, level: null, exercisesOff: null, safety: null, adviceKept: null, levelAsked: null } }).plan;
  assert.deepEqual(none, plain);
});

test('settings and the answer of today reach the plan', () => {
  assert.equal(day({ reactions: [{ date: D(8), worse: 'worse' }] }).plan.load.level, 'light');
  assert.equal(day({}).plan.protocol, 'glance'); assert.equal(day({ config: { measure: 'daily' } }).plan.protocol, 'daily');
  const r = day({ config: { length: 30, care: ['neck'], gear: [], level: 2, exercisesOff: ['tall_stand'] } }).plan;
  assert.deepEqual(r.care, ['neck']); assert.ok(!r.exercises.some((e) => ['tall_stand', 'breath_seated', 'neck_turn'].includes(e.id)));
});
