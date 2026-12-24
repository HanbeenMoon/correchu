import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyBook } from '../shared/book.mjs';
import { addDays } from '../shared/days.mjs';
import { weekday } from '../shared/calendar.mjs';
import { firstDays, partOf, suggest } from '../shared/habits.mjs';

const today = '2026-03-12'; // a Thursday
const visit = (date, at = 19, more = {}) => ({ id: `s-${date}-${at}`, date, kind: 'daily', startedAt: 0, at, summary: { exercises: [{ exerciseId: 'box_squat', durationMs: 60_000 }] }, ...more });
const back = (n) => addDays(today, -n), days = (day, weeks) => Array.from({ length: 35 }, (_, i) => back(i + 1)).filter((d) => weekday(d) === day).slice(0, weeks);
const ask = (more) => suggest({ book: emptyBook(), sessions: [], today, hour: (s) => s.at, minute: () => 7, ...more });
const rule = { id: 'p_aaaaaa', routine: 'auto', start: back(60), until: null, days: [1, 3, 5], time: '07:00', cue: '' };

test('the test day is what it says', () => { assert.equal(weekday(today), 4); assert.equal(partOf(2), 'evening'); assert.equal(partOf(5), 'morning'); });

test('nothing is suggested on thin ground', () => {
  assert.equal(ask({}), null);
  assert.equal(ask({ sessions: [2, 4, 6].map((n) => visit(back(n))) }), null, 'a busy first week is no habit');
  assert.equal(ask({ sessions: days(2, 2).map((d) => visit(d)) }), null);
});

test('usual weekdays without a plan are offered with the days they were counted from', () => {
  const sessions = [...days(2, 4), ...days(5, 3)].sort().map((d) => visit(d));
  assert.deepEqual(ask({ sessions }), { kind: 'days', key: 'days:25', days: [2, 5], n: 3, of: 5, time: '19:00' });
  assert.equal(ask({ sessions, book: { ...emptyBook(), rules: [{ ...rule, days: [2, 5] }] } }), null, 'they are planned already');
  assert.equal(ask({ sessions, kept: { 'days:25': back(3) } }), null, 'a no holds');
  assert.equal(ask({ sessions, kept: { 'days:25': back(40) } })?.kind, 'days', 'but not for ever');
  const mixed = sessions.map((s, i) => ({ ...s, at: i % 2 ? 8 : 20 })); assert.equal(ask({ sessions: mixed }).time, null, 'no usual time, no time');
});

test('a routine that is always done in the evening is not a morning routine', () => {
  const book = { ...emptyBook(), rules: [rule] }, done = [...days(1, 3), ...days(3, 2)].sort().map((d) => visit(d, 21, { plan: { key: `${rule.id}|${d}`, routine: 'auto' } }));
  const found = ask({ sessions: done, book }); assert.deepEqual([found.kind, found.part, found.n, found.of, found.time], ['time', 'evening', 5, 5, '21:00']);
  assert.notEqual(ask({ sessions: done.map((s, i) => ({ ...s, at: i % 2 ? 21 : 7 })), book })?.kind, 'time', 'now and then is no habit');
});

test('one weekday that seldom works out, while the others do', () => {
  const book = { ...emptyBook(), rules: [{ ...rule, time: null }] }, on = (d) => visit(d, 7, { plan: { key: `${rule.id}|${d}`, routine: 'auto' } });
  const sessions = [...days(1, 5), ...days(3, 4), ...days(5, 1)].sort().map(on), found = ask({ sessions, book });
  assert.deepEqual([found.kind, found.day, found.n], ['less', 5, 1]); assert.ok(found.of >= 4);
  assert.equal(ask({ sessions: [...days(1, 1)].map(on), book }), null, 'when nothing works out, no single day is to blame');
  const away = { ...book, days: Object.fromEntries(days(5, 5).map((d) => [`${rule.id}|${d}`, { skip: true }])) };
  assert.equal(ask({ sessions, book: away }), null, 'days that were left out on purpose do not count');
});

test('movements picked by hand again and again become an offer of a routine', () => {
  const free = days(1, 4).map((d) => visit(d, 9, { kind: 'free', plan: undefined, summary: { exercises: [{ exerciseId: 'box_squat', durationMs: 9 }, { exerciseId: 'one_leg', durationMs: 9 }] } }));
  const book = { ...emptyBook(), rules: [{ ...rule, days: [1], time: null }] }, found = ask({ sessions: free, book });
  assert.deepEqual([found?.kind, found?.items.sort()], ['moves', ['box_squat', 'one_leg']]);
  const known = { ...book, routines: [{ id: 'r_aaaaaa', name: 'x', color: 0, items: [{ id: 'box_squat' }] }] }; assert.notEqual(ask({ sessions: free, book: known })?.kind, 'moves', 'one new movement is no routine');
});

test('the first plan begins with what is usual', () => {
  assert.deepEqual(firstDays({ sessions: [], today }), { days: [1, 3, 5], time: null });
  assert.deepEqual(firstDays({ sessions: [...days(2, 3), ...days(6, 4)].sort().map((d) => visit(d, 8)), today, hour: (s) => s.at, minute: () => 0 }), { days: [2, 6], time: '08:00' });
});
