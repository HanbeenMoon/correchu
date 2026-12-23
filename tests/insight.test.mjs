import test from 'node:test';
import assert from 'node:assert/strict';
import { METRICS, formatNumber } from '../shared/metric-defs.mjs';
import { STEADY_DAYS, baselineSessions, beforeAfter, compareToBaseline, dayValue, placeChange, recordsUpTo, sessionName } from '../shared/insight.mjs';
import { addDays } from '../shared/plan.mjs';

const m = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'object' ? v : { v, q: 'ok' }]));
const day = (date, pre, { kind = 'daily', post = {}, single = {}, repeats = {} } = {}) => ({ id: date, date, kind, startedAt: Date.parse(date), summary: { metrics: { pre: m(pre), post: m(post), single: m(single) }, repeats } });
const D = (n) => addDays('2026-01-01', n);
const base = [2, 2.4, 1.6].map((v, i) => day(D(i), { pelvis_shift: v }, { kind: 'baseline' }));
const later = (...vs) => vs.map((v, i) => day(D(3 + i), { pelvis_shift: v }));
const mdc = METRICS.pelvis_shift.mdc0; // 2.5 cm until the person's own error is known

test('the baseline is the first three baseline days, or the first day when there is none', () => {
  assert.deepEqual(baselineSessions([...base, ...later(1)], 'pelvis_shift').map((s) => s.date), [D(0), D(1), D(2)]);
  const extra = day(D(9), { pelvis_shift: 9 }, { kind: 'baseline' });
  assert.equal(baselineSessions([...base, extra], 'pelvis_shift').length, 3);
  assert.deepEqual(baselineSessions(later(4, 5), 'pelvis_shift').map((s) => s.date), [D(3)]);
  assert.equal(dayValue(day(D(0), {}, { single: { bp_potsi: 20 } }), 'bp_potsi'), 20);
  assert.equal(compareToBaseline(base, 'jaw_dev'), null);
});

test('one day outside the error is not yet a change; three in a row on the same side are', () => {
  const at = (...vs) => compareToBaseline([...base, ...later(...vs)], 'pelvis_shift');
  assert.equal(compareToBaseline(base, 'pelvis_shift').isBase, true);
  assert.deepEqual([at(2.5).change, at(2.5).streak], ['within', 0]);
  const one = at(-1); assert.deepEqual([one.change, one.streak, one.steady], ['less', 1, false]);
  const three = at(2, -1, -0.9, -1.2); assert.deepEqual([three.streak, three.steady], [STEADY_DAYS, true]);
  assert.equal(at(-1, 2, -1).streak, 1, 'a normal day in between starts the count again');
  assert.equal(at(6, -1).streak, 1, 'the other side does not count');
  assert.equal(at(-1, -1, 2).streak, 0);
});

test('two sessions on one day count as one day', () => {
  const s = [...base, day(D(5), { pelvis_shift: -1 }), { ...day(D(5), { pelvis_shift: -1.1 }), id: 'b' }, day(D(6), { pelvis_shift: -1 })];
  assert.equal(compareToBaseline(s, 'pelvis_shift').streak, 2);
});

test('trying one movement after the session does not stand for the day, unless nothing else measured it', () => {
  const trial = { ...day(D(5), { pelvis_shift: 9, jaw_dev: 4 }), id: 'trial', kind: 'free' }, s = [...base, day(D(5), { pelvis_shift: 2 }), trial];
  assert.equal(compareToBaseline(s, 'pelvis_shift').latest, 2); assert.equal(compareToBaseline(s, 'jaw_dev').latest, 4);
  assert.equal(compareToBaseline([...base, trial], 'pelvis_shift').latest, 9);
});

test('before and after pairs carry the error and put trustworthy values first', () => {
  const s = day(D(4), { pelvis_shift: 5, shoulder_tilt: { v: 1, q: 'low' }, twist: 4, only_pre: 1 }, { post: { pelvis_shift: 1, shoulder_tilt: 1.2, twist: 9, head_shift: 2 } });
  const r = beforeAfter(s, [...base, s], METRICS);
  assert.deepEqual(r.map((x) => x.key).slice(0, 1), ['pelvis_shift']);
  assert.equal(r.at(-1).key, 'twist');
  assert.deepEqual([r[0].delta, r[0].mdc, r[0].change, r[0].low], [-4, mdc, 'less', false]);
  assert.equal(r.find((x) => x.key === 'shoulder_tilt').low, true);
  assert.equal(r.some((x) => x.key === 'head_shift'), false, 'needs both sides');
});

test('a lean below half the error reads as neutral, with the number kept', () => {
  assert.equal(formatNumber('shoulder_tilt', -0.04), '0.0');
  for (const [k, d] of Object.entries(METRICS)) if (d.signed) assert.ok(d.zero && d.plus && d.minus, `${k} needs its three readings`);
});

test('a badly tracked day neither counts nor breaks the count, and says so', () => {
  const low = (v) => ({ pelvis_shift: { v, q: 'low' } }), rows = [...base, day(D(3), { pelvis_shift: -1 }), day(D(4), low(9)), day(D(5), { pelvis_shift: -1 }), day(D(6), { pelvis_shift: -1.1 })];
  const c = compareToBaseline(rows, 'pelvis_shift'); assert.deepEqual([c.streak, c.steady], [3, true]);
  const now = compareToBaseline([...rows, day(D(7), low(-1))], 'pelvis_shift'); assert.equal(now.steady, false);
  const mixed = [day(D(0), low(20), { kind: 'baseline' }), day(D(1), { pelvis_shift: 2 }, { kind: 'baseline' }), day(D(2), { pelvis_shift: 2.4 }, { kind: 'baseline' }), day(D(3), { pelvis_shift: 2 })];
  assert.ok(Math.abs(compareToBaseline(mixed, 'pelvis_shift').base - 2.2) < 1e-9, 'the baseline leaves the bad day out');
});

test('another room than that of the baseline is named, because the camera stands elsewhere', () => {
  const at = (s, place) => ({ ...s, env: { place } }), first = base.map((s) => at(s, '거실')), here = later(2, 2.1).map((s) => at(s, '거실')), away = later(2).map((s) => at(s, '작은방'));
  assert.equal(placeChange([...first, ...here]), null);
  assert.deepEqual([placeChange([...first, ...away]).from, placeChange([...first, ...away]).here], ['거실', '작은방']);
  assert.equal(placeChange([...first, ...away, at(later(2, 2)[1], '거실')]), null, 'back in the first room');
  assert.equal(placeChange([...base, ...later(2)]), null, 'older records without a place');
  assert.equal(placeChange([]), null);
});

test('a free record is called after what was done in it', () => {
  const v = { v: 1, q: 'ok' }, free = (metrics, exercises = []) => sessionName({ kind: 'free', summary: { metrics: { pre: {}, post: {}, single: {}, ...metrics }, exercises } });
  assert.deepEqual(['baseline', 'daily', 'weekly'].map((kind) => sessionName({ kind })), ['기준 재기', '매일 재기', '주간 자세히']);
  assert.equal(free({ single: { hr_r_reps: v } }), '힘 재기'); assert.equal(free({ single: { bp_shoulder: v } }), '사진'); assert.equal(free({ single: { fp_jaw: v } }), '사진');
  assert.equal(free({ pre: { pelvis_shift: v } }), '서기만 재기'); assert.equal(free({ pre: { sq_depth: v }, post: { sq_depth: v } }, [{ exerciseId: 'squat_box' }]), '운동 하나만'); assert.equal(free({}, [{ exerciseId: 'squat_box' }]), '운동 하나만');
  assert.equal(free({ pre: { weight: v } }), '짧은 기록'); assert.equal(sessionName({ kind: 'free' }), '짧은 기록');
});

test('a record is held against the days before it, never against another record of its own day', () => {
  const S = [{ id: 'a', date: '2026-12-20', startedAt: 1 }, { id: 'b', date: '2026-12-21', startedAt: 2 }, { id: 'c', date: '2026-12-21', startedAt: 3 }, { id: 'd', date: '2026-12-22', startedAt: 4 }];
  assert.deepEqual(recordsUpTo(S, S[2]).map((s) => s.id), ['a', 'c']); assert.deepEqual(recordsUpTo(S, S[1]).map((s) => s.id), ['a', 'b']); assert.deepEqual(recordsUpTo(S, S[0]).map((s) => s.id), ['a']);
});
