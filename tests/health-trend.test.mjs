import test from 'node:test';
import assert from 'node:assert/strict';
import { HEALTH, healthPoints, healthTrend, healthValue } from '../shared/health-trend.mjs';
import { addDays } from '../shared/plan.mjs';

const TO = '2026-12-20';
/** One line a day, back from the last one. make(age in days) gives the values of that day, or null for a day without any. */
const record = (days, make) => {
  const rows = [];
  for (let age = days - 1; age >= 0; age--) { const v = make(age); if (v) rows.push({ date: addDays(TO, -age), ...v }); }
  return { schema: 1, exportedAt: TO, from: rows[0]?.date ?? null, to: rows.at(-1)?.date ?? null, records: rows.length, skipped: 0, days: rows };
};
const block = (age) => Math.floor(age / 28); // 0 is the last four weeks

test('the last four weeks stand against every four weeks of the year before', () => {
  const doc = (now) => record(28 * 14, (age) => ({ steps: block(age) === 0 ? now : 5000 + block(age) * 100 + (age % 3) * 10 })), at = (now) => healthTrend(doc(now), 'steps');
  assert.deepEqual({ ...at(9000), last: 0 }, { recent: 9000, n: 28, range: [5110, 6310], blocks: 13, word: 'more', last: 0 });
  assert.equal(at(6000).word, 'inside'); assert.equal(at(3000).word, 'less');
  assert.equal(at(6310).word, 'inside', 'as much as the most is not more');
 
});

test('nothing is compared before there is half a year to compare with, and older days than a year do not count', () => {
  const short = healthTrend(record(28 * 6, (age) => ({ steps: 5000 + age })), 'steps'); assert.equal(short.blocks, 5); assert.equal(short.range, null); assert.equal(short.word, null);
  const long = healthTrend(record(28 * 30, (age) => ({ steps: block(age) > 13 ? 20000 : 5000 })), 'steps'); assert.deepEqual(long.range, [5000, 5000]); assert.equal(long.word, 'inside');
});

test('a difference that is not seen in the printed number is no difference', () => {
  const t = healthTrend(record(28 * 14, (age) => ({ asym: block(age) ? 3 : 3.04 })), 'asym'); assert.equal(t.word, 'inside'); assert.equal(healthValue('asym', t.recent), '3.0%');
});

test('a few days are no four weeks: five for what the phone counts, one for the scale and for the score that comes once a week', () => {
  const few = record(28 * 14, (age) => (age % 28 < 4 ? { steps: 5000, weight: 90 - block(age), steady: 80 } : null));
  assert.equal(healthTrend(few, 'steps').recent, null); assert.equal(healthTrend(few, 'steady').recent, 80); assert.equal(healthPoints(few, 'steady', 'week').length, 13); assert.equal(healthTrend(few, 'steps').word, null);
  const w = healthTrend(few, 'weight'); assert.equal(w.recent, 90); assert.deepEqual(w.range, [77, 89]); assert.equal(w.word, 'more');
});

test('a value that stopped coming tells when it was last there', () => {
  const t = healthTrend(record(200, (age) => ({ steps: 4000, ...(age >= 100 ? { asym: 12 } : {}) })), 'asym');
  assert.equal(t.recent, null); assert.deepEqual(t.last, { date: addDays(TO, -100), v: 12 });
  assert.equal(healthTrend(record(50, () => ({ steps: 1 })), 'sleepH'), null, 'a kind that never came has no line at all');
});

test('walking speed is told in kilometres an hour, the rest as it was read', () => {
  const doc = record(60, () => ({ speed: 1.25, stepLen: 71.4, sleepH: 6.52, steps: 12345 }));
  assert.equal(healthTrend(doc, 'speed').recent, 4.5); assert.equal(healthValue('speed', 4.5), '4.5km/h'); assert.equal(healthValue('stepLen', 71.4), '71cm'); assert.equal(healthValue('sleepH', 6.52), '6.5시간'); assert.equal(healthValue('steps', 12345), '12,345보');
});

test('points: weeks counted back from the last day, or calendar months, each the middle of enough days', () => {
  const doc = record(400, (age) => (age >= 14 && age < 21 ? null : { steps: 1000 + age, ...(age === 30 ? { weight: 91.2 } : {}) }));
  const week = healthPoints(doc, 'steps', 'week'); assert.equal(week.at(-1).to, TO); assert.equal(week.at(-1).from, addDays(TO, -6)); assert.equal(week.at(-1).v, 1003); assert.equal(week.at(-1).n, 7);
  assert.equal(week.length, 52 - 1, 'a year of weeks without the empty one'); assert.equal(week.at(-1).joined, true); assert.equal(week.at(-2).to, addDays(TO, -7)); assert.equal(week.at(-2).joined, false, 'no line over the hole'); assert.equal(week.at(-3).joined, true); assert.equal(week[0].joined, false);
  const month = healthPoints(doc, 'steps', 'month'); assert.equal(month.at(-1).from, '2026-12-01'); assert.equal(month.at(-1).to, TO); assert.equal(month[0].from.slice(0, 7), addDays(TO, -399).slice(0, 7)); assert.ok(month.every((p, i) => p.joined === (i > 0)));
  assert.deepEqual(healthPoints(doc, 'weight', 'month').map(({ v, n }) => [v, n]), [[91.2, 1]]);
});

test('every kind has a name, a unit and words for how it is made and what it cannot say', () => {
  assert.deepEqual(Object.keys(HEALTH).sort(), ['asym', 'dbl', 'sleepH', 'speed', 'steady', 'stepLen', 'steps', 'weight']);
  for (const [k, d] of Object.entries(HEALTH)) for (const f of ['label', 'unit', 'how']) assert.ok(d[f], `${k}.${f}`);
  assert.match(HEALTH.asym.how, /어느 쪽/); // the phone does not tell the side
});
