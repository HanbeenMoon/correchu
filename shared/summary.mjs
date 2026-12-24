// What lists, plans and trends read of a visit, and the record of a visit that was done with the phone alone.
import { usualKey } from './coach-rules.mjs';
import { isDate } from './book.mjs';
import { EXERCISE } from './exercises.mjs';
import { summarizeSession } from './measure.mjs';

const round = (v, d = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

export function buildSummary(doc) {
  const skipped = new Set(doc.events.filter((e) => e.type === 'skip' && EXERCISE[e.detail]).map((e) => e.detail)).size, ended = doc.events.some((e) => e.type === 'stop' && e.detail !== 'after');
  const { metrics, repeats } = summarizeSession(doc.captures), pains = doc.events.filter((e) => e.type === 'pain').map((e) => Number(e.detail)).filter(Number.isFinite);
  const slim = (o) => Object.fromEntries(Object.entries(o).map(([k, m]) => [k, { v: round(m.v), q: m.q }]));
  return {
    metrics: { pre: slim(metrics.pre), post: slim(metrics.post), single: slim(metrics.single) },
    repeats: Object.fromEntries(Object.entries(repeats).map(([k, xs]) => [k, xs.map((x) => round(x))])),
    scores: { pre: doc.scores.pre ?? {}, post: doc.scores.post ?? {} },
    exercises: doc.exercises.map((e) => ({ exerciseId: e.exerciseId, ...(e.name ? { name: e.name } : {}), side: e.side, durationMs: e.durationMs, cues: e.cues.length, holds: (e.holds ?? []).filter((h) => h.why !== 'first').length, cut: e.cut ?? 0, inBandPct: e.inBandPct, pain: e.pain, stopped: e.stopped, reason: e.reason ?? '', tracked: e.tracked,
      usual: Object.fromEntries((e.rules ?? []).filter((r) => Number.isFinite(r.usual)).map((r) => [usualKey(r.id, r.side), r.usual])) })),
    flags: doc.events.filter((e) => e.type === 'redflag').map((e) => `redflag:${e.detail}`),
    ...(skipped ? { skipped } : {}), ...(ended ? { ended } : {}), // movements left out, and a visit ended before it was over
    durationMin: Math.max(0, Math.round((doc.endedAt - doc.startedAt) / 60000)),
    ...(doc.protocol ? { protocol: doc.protocol } : {}),
    ...(pains.length ? { pain: Math.max(...pains) } : {}), // told in the middle, also while no movement was running
  };
}

const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), num = (v, min, max) => Number.isFinite(v) && v >= min && v <= max, pain = (v) => v === null || num(v, 0, 10);
const words = (v, max) => typeof v === 'string' && v.length <= max && !/[\x00-\x1f\x7f]/.test(v);
const checkMoved = (m) => object(m) && /^[a-z_0-9]{2,40}$/.test(m.id ?? '') && (m.name === undefined || words(m.name, 60)) && ['none', 'both', 'left', 'right'].includes(m.side) && num(m.ms, 0, 4 * 3_600_000) && num(m.sets, 0, 20) && num(m.reps, 0, 2000) && typeof m.stopped === 'boolean' && words(m.reason ?? '', 40) && pain(m.pain ?? null);

/** Whether this is a visit as the phone tells it: { id, date, startedAt, endedAt, tz, plan: { key, routine, of } | null, before, after, ended, moves: [{ id, name?, side, ms, sets, reps, stopped, reason, pain }] }. */
export const checkPhoneVisit = (v) => object(v) && /^\d{8}-\d{4}-[0-9a-f]{4}$/.test(v.id ?? '') && isDate(v.date) && num(v.startedAt, 1.5e12, 4e12) && num(v.endedAt, v.startedAt, v.startedAt + 24 * 3_600_000) && words(v.tz ?? '', 60) && pain(v.before ?? null) && pain(v.after ?? null) &&
  (v.plan === null || (object(v.plan) && words(v.plan.key, 40) && words(v.plan.routine, 24) && (v.plan.of === undefined || num(v.plan.of, 1, 60)))) && Array.isArray(v.moves) && v.moves.length <= 60 && v.moves.every(checkMoved);

/** The same as a record like all others. Nothing in it was measured. */
export function phoneVisit(v, version = '') {
  const doc = {
    schema: 1, id: v.id, kind: 'free', date: v.date, startedAt: v.startedAt, endedAt: v.endedAt, tz: v.tz ?? '', ...(v.plan ? { plan: { key: v.plan.key, routine: v.plan.routine, ...(v.plan.of ? { of: v.plan.of } : {}) } } : {}),
    app: { version, on: 'phone' }, env: { place: '' }, scores: { pre: num(v.before, 0, 10) ? { pain: v.before, places: [] } : {}, post: num(v.after, 0, 10) ? { pain: v.after, places: [] } : {} }, captures: [],
    exercises: v.moves.map((m, i) => ({ id: `e${String(i + 1).padStart(2, '0')}`, exerciseId: m.id, ...(m.name ? { name: m.name } : {}), side: m.side, startedAt: v.startedAt, durationMs: m.ms, sets: m.sets, reps: m.reps, tracked: false, inBandPct: null, cues: [], holds: [], cut: 0, rules: [], pain: m.pain ?? null, stopped: m.stopped, reason: m.reason ?? '', series: false })),
    events: [...v.moves.filter((m) => num(m.pain, 0, 10)).map((m) => ({ t: v.endedAt, type: 'pain', detail: m.pain })), ...v.moves.filter((m) => /^redflag:/.test(m.reason ?? '')).flatMap((m) => m.reason.slice(8).split(',')).map((id) => ({ t: v.endedAt, type: 'redflag', detail: id })), ...(v.ended ? [{ t: v.endedAt, type: 'stop', detail: '' }] : [])], notes: '',
  };
  return { ...doc, summary: buildSummary(doc) };
}
