import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyChange, linfit, mdc95, mean, median, personalError, pooledSem, prePostEffect, quantile, sd } from '../shared/stats.mjs';
import { makeHistory } from './fixtures/make-history.mjs';
import { mulberry } from './fixtures/body.mjs';

test('descriptive statistics ignore missing measurements and keep zero', () => {
  assert.equal(mean([null, 0, 2, NaN]), 1);
  assert.equal(mean([]), null);
  assert.equal(sd([1, null, 2, 3]), 1);
  assert.equal(sd([1]), null);
  assert.equal(median([10, 2, 6, 8]), 7);
  assert.equal(quantile([1, 3], .25), 1.5);
});

test('pooling weights degrees of freedom and returns no estimate without repeats', () => {
  assert.deepEqual(pooledSem([[0, 2], [100, 101, 102], [9], null]), { sem: Math.sqrt(4 / 3), df: 3 });
  assert.deepEqual(pooledSem([null, [1], [null, 0]]), { sem: null, df: 0 });
});

test('small sample inflation matches tabulated lower 20% chi-square values', () => {
  for (const [df, chi] of [[6, 3.0700885], [10, 6.1790793], [20, 14.578439]]) {
    const sessions = Array.from({ length: df }, () => ({ summary: { repeats: { shoulder_tilt: [0, 2] } } }));
    const result = personalError(sessions, 'shoulder_tilt', { sameDay: true });
    assert.equal(result.df, df);
    assert.equal(result.source, 'personal');
    assert.ok(Math.abs(result.sem / (Math.SQRT2 * Math.sqrt(df / chi)) - 1) < .005);
    assert.equal(result.mdc, mdc95(result.sem));
  }
});

test('provisional error and threshold handles boundary, zero and missing values', () => {
  assert.deepEqual(personalError([{}, null], 'shoulder_tilt'), { sem: null, df: 0, mdc: 2.5, source: 'provisional' });
  assert.equal(classifyChange(-2.5, 2.5), 'less');
  assert.equal(classifyChange(2.5, 2.5), 'more');
  assert.equal(classifyChange(2.499, 2.5), 'within');
  assert.equal(classifyChange(0, 0), 'within');
  assert.equal(classifyChange(null, 3), null);
  assert.equal(mdc95(2, 4), mdc95(1));
});

test('the regression includes a slope interval', () => {
  assert.deepEqual(linfit([[0, 1], [1, 3], [2, 5]]), { slope: 2, intercept: 1, ci: [2, 2], n: 3 });
  const noisy = linfit([[0, 1], [1, 4], [2, 2], [3, 5], [4, 2]]);
  assert.ok(noisy.ci[0] < 0 && noisy.ci[1] > 0);
  assert.equal(linfit([[0, 1], [0, 2], [0, 5]]), null);
});

test('pre/post effects skip incomplete captures and use personal error', () => {
  const row = (pre, post) => ({ summary: { metrics: { pre: { shoulder_tilt: { v: pre } }, post: { shoulder_tilt: { v: post } } } } });
  const result = prePostEffect([row(0, 3), row(1, 2), row(2, null), null], 'shoulder_tilt');
  assert.equal(result.mean, 2);
  assert.equal(result.count, 2);
  assert.equal(result.beyond, 1);
  assert.equal(prePostEffect([], 'shoulder_tilt').mean, null);
});

test('fixture has drift beyond personal error and stable shoulder tilt', () => {
  const { sessions, reactions } = makeHistory();
  assert.equal(sessions.length, 27);
  const drift = (key) => sessions.at(-1).summary.metrics.pre[key].v - sessions[0].summary.metrics.single[key].v;
  assert.ok(Math.abs(drift('turn_shift_r') - 3) < .25);
  assert.ok(Math.abs(drift('shoulder_tilt')) < personalError(sessions, 'shoulder_tilt').mdc);
  assert.equal(reactions.filter(({ numb }) => numb).length, 1);
  assert.deepEqual(makeHistory(), makeHistory());
});

test('identical repeats never claim a zero measurement error, and the threshold has a floor', () => {
  const session = (xs) => ({ summary: { repeats: { shoulder_tilt: xs } } }), same = Array.from({ length: 4 }, () => session([1, 1, 1]));
  const at = (list) => personalError(list, 'shoulder_tilt', { sameDay: true });
  assert.equal(at(same).source, 'provisional'); assert.ok(at(same).mdc > 0);
  const tiny = Array.from({ length: 6 }, () => session([1, 1.01, 0.99]));
  assert.equal(at(tiny).source, 'personal'); assert.ok(at(tiny).mdc >= 2.5 / 3 - 1e-9);
});

const gauss = (seed) => { const r = mulberry(seed); return () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); };
/** Days of measuring: a slow real change, ups and downs between days, and a small error within the day. */
function days(n, { between = 1, within = 0.2, slope = 0, seed = 1, start = '2026-12-01', gap = 1, repeats = 1 } = {}) {
  const g = gauss(seed);
  return Array.from({ length: n }, (_, i) => {
    const day = slope * i + between * g(), xs = Array.from({ length: repeats }, () => day + within * g());
    return { id: `s${i}`, date: new Date(Date.parse(start) + i * gap * 86400000).toISOString().slice(0, 10), startedAt: i, kind: 'daily', summary: { metrics: { pre: { shoulder_tilt: { v: mean(xs), q: 'ok' } } }, ...(repeats > 1 ? { repeats: { shoulder_tilt: xs } } : {}) } };
  });
}

test('comparing days uses the spread between days, which repeats on one day cannot show', () => {
  const list = days(24, { between: 1, within: 0.2, repeats: 3, seed: 7 }), one = personalError(list, 'shoulder_tilt', { sameDay: true }), two = personalError(list, 'shoulder_tilt');
  assert.equal(one.source, 'personal'); assert.equal(two.source, 'personal');
  assert.ok(one.sem < 0.35, `within the day ${one.sem}`); assert.ok(two.sem > 0.7 && two.sem < 1.7, `between days ${two.sem}`); assert.ok(two.mdc > 2 * one.mdc);
});

test('a slow real change is not counted as error', () => {
  const flat = [], moving = [];
  for (let seed = 1; seed <= 40; seed++) { flat.push(personalError(days(20, { seed }), 'shoulder_tilt').sem); moving.push(personalError(days(20, { seed, slope: 0.3 }), 'shoulder_tilt').sem); }
  assert.ok(Math.abs(median(moving) / median(flat) - 1) < 0.08, `${median(flat)} ${median(moving)}`);
});

test('until enough days are there, the careful provisional limit stays, and repeats can only widen it', () => {
  const few = personalError(days(5, { repeats: 3, within: 0.1, between: 0.1 }), 'shoulder_tilt'); assert.equal(few.source, 'provisional'); assert.equal(few.mdc, 2.5);
  const shaky = personalError(days(5, { repeats: 3, within: 3, between: 0.1 }), 'shoulder_tilt'); assert.equal(shaky.source, 'provisional'); assert.ok(shaky.mdc > 2.5, `${shaky.mdc}`);
  assert.equal(personalError(days(9, {}), 'shoulder_tilt').source, 'provisional'); assert.equal(personalError(days(10, {}), 'shoulder_tilt').source, 'personal', 'ten days in a row');
});

test('days far apart, badly tracked values and a second session of the day do not enter the spread between days', () => {
  assert.equal(personalError(days(12, { gap: 5 }), 'shoulder_tilt').source, 'provisional', 'five days apart the body may really have changed');
  const list = days(12, { between: 0.5 }), bad = list.map((s, i) => (i === 4 ? { ...s, summary: { metrics: { pre: { shoulder_tilt: { v: 40, q: 'low' } } } } } : s));
  assert.ok(personalError(bad, 'shoulder_tilt').sem < 2);
  const again = list.flatMap((s) => [s, { ...s, id: `${s.id}b`, startedAt: s.startedAt + 0.5, kind: 'free', summary: { metrics: { pre: { shoulder_tilt: { v: 30, q: 'ok' } } } } }]);
  assert.equal(personalError(again, 'shoulder_tilt').sem, personalError(list, 'shoulder_tilt').sem);
});

test('before and after within a session is held against the smaller error of the same day', () => {
  const list = days(24, { between: 1, within: 0.2, repeats: 3, seed: 7 }), last = list.at(-1);
  last.summary.metrics.post = { shoulder_tilt: { v: last.summary.metrics.pre.shoulder_tilt.v + 1.2, q: 'ok' } };
  assert.equal(prePostEffect([last], 'shoulder_tilt', list).beyond, 1);
  assert.ok(personalError(list, 'shoulder_tilt').mdc > 1.2);
});

test('before and after: badly tracked pairs are shown but never counted as beyond the error', () => {
  const day = (i, post, q) => ({ id: `s${i}`, date: `2026-12-${10 + i}`, startedAt: i, summary: { metrics: { pre: { pelvis_shift: { v: 0, q: 'ok' } }, post: { pelvis_shift: { v: post, q } }, single: {} } } });
  const e = prePostEffect([day(1, 6, 'ok'), day(2, 6, 'low'), day(3, 0.1, 'ok')], 'pelvis_shift');
  assert.deepEqual([e.count, e.beyond, e.weak], [3, 1, 1]);
});
