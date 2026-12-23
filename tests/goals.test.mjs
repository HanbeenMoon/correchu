import test from 'node:test';
import assert from 'node:assert/strict';
import { GOAL, cleanGoals, goalHistory, goalsDue } from '../shared/goals.mjs';
import { scoreRows } from '../shared/csv.mjs';

const s = (date, goals) => ({ id: date, date, summary: { scores: { pre: { pain: 3, ...(goals ? { goals: Object.entries(goals).map(([text, v]) => ({ text, v })) } : {}) } } } });

test('the list of movements to get back is short, trimmed and without doubles', () => {
  assert.deepEqual(cleanGoals([' 뒤돌아보기 ', '', '뒤돌아보기', null, 7, '계단 오르기']), ['뒤돌아보기', '계단 오르기']);
  assert.equal(cleanGoals(Array.from({ length: 9 }, (_, i) => `동작 ${i}`)).length, GOAL.max);
  assert.ok(cleanGoals(['가'.repeat(90)])[0].length <= 40);
  assert.deepEqual(cleanGoals(undefined), []);
});

test('it is asked once a week, at once for a new movement, and never without a list', () => {
  const day = [s('2026-12-23', { a: 4, b: 2 })];
  assert.equal(goalsDue([], [], '2026-12-23'), false); assert.equal(goalsDue([], ['a'], '2026-12-23'), true);
  assert.equal(goalsDue(day, ['a', 'b'], '2026-12-29'), false); assert.equal(goalsDue(day, ['a', 'b'], '2026-12-30'), true);
  assert.equal(goalsDue(day, ['a', 'c'], '2026-12-24'), true, 'c was never scored');
  assert.equal(goalsDue([s('2026-12-30')], ['a'], '2026-12-30'), true, 'a session without an answer does not count');
});

test('a single movement has to move three points before it counts as a change', () => {
  const h = goalHistory([s('2026-12-23', { a: 4, b: 2 }), s('2026-12-30', { a: 6 }), s('2027-01-06', { a: 7, b: 4 })], ['a', 'b', 'c']);
  assert.deepEqual(h.map((x) => [x.text, x.first?.v ?? null, x.last?.v ?? null, x.change]), [['a', 4, 7, 'more'], ['b', 2, 4, 'within'], ['c', null, null, null]]);
  assert.equal(h[0].points.length, 3);
});

test('the scores leave the app one movement per line', () => {
  const rows = scoreRows([{ id: 'x', date: '2026-12-23', scores: { pre: { pain: 3, goals: [{ text: '뒤돌아보기', v: 4 }] } } }]);
  assert.deepEqual(rows.map((r) => [r.item, r.value]), [['pain', 3], ['goal:뒤돌아보기', 4]]);
});
