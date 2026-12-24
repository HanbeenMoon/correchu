// Comparisons the screens show: latest against the person's own baseline, always next to the measurement error.
import { classifyChange, mean, metricValue, personalError } from './stats.mjs';

/** Sessions that make up the baseline: the first three baseline days, else the first day with a value. */
export function baselineSessions(sessions, key) {
  const has = sessions.filter((s) => dayValue(s, key) !== null), base = has.filter((s) => s.kind === 'baseline'), src = base.length ? base : has.slice(0, 1);
  const days = [...new Set(src.map((s) => s.date))].slice(0, 3);
  return src.filter((s) => days.includes(s.date));
}
const KIND = { baseline: '기준 재기', daily: '매일 재기', weekly: '주간 자세히', look: '서기만 재기' };
/** What a record is called. A free one is called after what was done in it. */
export function sessionName({ kind, summary = {} }) {
  if (KIND[kind]) return KIND[kind];
  const has = (phase, ...starts) => Object.keys(summary.metrics?.[phase] ?? {}).some((k) => !starts.length || starts.some((x) => k.startsWith(x)));
  if (summary.exercises?.length) return '운동 하나만';
  return has('single', 'hr_') ? '힘 재기' : has('single', 'bp_', 'fp_') ? '사진' : has('pre', 'pelvis_') ? '서기만 재기' : '짧은 기록';
}
/** What one record is held against: the days before it, and itself. Another record of its own day must not stand in for it. */
export const recordsUpTo = (sessions, doc) => sessions.filter((s) => s.id === doc.id || (s.date !== doc.date && s.startedAt < doc.startedAt));
export const dayValue = (s, key) => metricValue(s, 'pre', key) ?? metricValue(s, 'single', key);
/** Well tracked, not just "for reference". Older records without a mark count as good. */
const good = (s, key) => (metricValue(s, 'pre', key) !== null ? s.summary.metrics.pre[key] : s.summary?.metrics?.single?.[key])?.q !== 'low';

/** A single day outside the error can be chance when many values are watched. This many days in a row count as a change. */
export const STEADY_DAYS = 3;

/** Of the latest well measured days in a row, how many lie outside the error on the same side of the baseline. Badly tracked values neither count nor break the row. */
function streakOf(has, src, key, base, mdc) {
  const baseDates = new Set(src.map((s) => s.date)), byDay = new Map();
  for (const s of has) if (!baseDates.has(s.date) && good(s, key)) byDay.set(s.date, dayValue(s, key)); // the day's last value
  let n = 0, side = null;
  for (const v of [...byDay.values()].reverse()) {
    const c = classifyChange(v - base, mdc);
    if (!c || c === 'within' || (side && c !== side)) break;
    side = c; n++;
  }
  return n;
}

/** Records with a value. One movement tried on its own is measured on a body already warmed up, so on a day with an ordinary session it does not stand for the day. */
function dayRecords(sessions, key) {
  const has = sessions.filter((s) => dayValue(s, key) !== null), ordinary = new Set(has.filter((s) => s.kind !== 'free').map((s) => s.date));
  return has.filter((s) => s.kind !== 'free' || !ordinary.has(s.date));
}

/** { latest, date, q, base, baseDays, delta, mdc, source, change, streak, steady } or null when never measured. */
export function compareToBaseline(sessions, key) {
  const has = dayRecords(sessions, key), last = has.at(-1);
  if (!last) return null;
  const err = personalError(sessions, key), src = baselineSessions(sessions, key), isBase = src.some((s) => s.date === last.date);
  const sound = src.filter((s) => good(s, key)), base = mean((sound.length ? sound : src).map((s) => dayValue(s, key))), latest = dayValue(last, key), delta = latest - base;
  const q = good(last, key) ? 'ok' : 'low', streak = isBase ? 0 : streakOf(has, src, key, base, err.mdc);
  return { latest, date: last.date, q, base, baseDays: new Set(src.map((s) => s.date)).size, isBase, delta, mdc: err.mdc, source: err.source, change: isBase ? null : classifyChange(delta, err.mdc), streak, steady: q === 'ok' && streak >= STEADY_DAYS };
}

/** Another room is another camera position. The places of the baseline and of the latest value when these differ, else null. */
export function placeChange(sessions, key = 'pelvis_shift', nameOf = (id) => id) {
  const here = sessions.findLast((s) => dayValue(s, key) !== null)?.env?.place, from = [...new Set(baselineSessions(sessions, key).map((s) => s.env?.place).filter(Boolean))];
  return here && from.length && !from.includes(here) ? { from: from.map(nameOf).filter(Boolean).join(', '), here: nameOf(here) } : null;
}

/** Before and after inside one session, most telling first. */
export function beforeAfter(session, sessions, defs) {
  const pre = session.summary?.metrics?.pre ?? {}, post = session.summary?.metrics?.post ?? {}, order = { A: 0, B: 1, C: 2 };
  return Object.keys(post).filter((k) => pre[k] && defs[k] && Number.isFinite(pre[k].v) && Number.isFinite(post[k].v)).map((key) => {
    const { mdc, source } = personalError(sessions, key, { sameDay: true }), delta = post[key].v - pre[key].v;
    return { key, pre: pre[key].v, post: post[key].v, delta, mdc, source, low: pre[key].q === 'low' || post[key].q === 'low', change: classifyChange(delta, mdc), tier: defs[key].tier };
  }).sort((a, b) => order[a.tier] - order[b.tier] || Math.abs(b.delta) / (b.mdc || 1) - Math.abs(a.delta) / (a.mdc || 1));
}

// ---- parts of the body: one number out of several values, such as the head from the plumb line ----
/** One record a day that has one of these values; a movement tried on its own does not stand for a day with an ordinary record. */
export function daysWith(sessions, keys) {
  const by = Map.groupBy(sessions.filter((s) => keys.some((k) => dayValue(s, k) !== null)), (s) => s.date);
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, session: list.findLast((s) => s.kind !== 'free') ?? list.at(-1) }));
}
export const isLow = (s, k) => (s.summary.metrics.pre?.[k] ?? s.summary.metrics.single?.[k])?.q === 'low';
/** { v, low } or null when one of the values is missing. */
export function readParts(session, keys) {
  const all = keys.map((k) => dayValue(session, k));
  return all.includes(null) ? null : { v: all.reduce((a, b) => a + b, 0), low: keys.some((k) => isLow(session, k)) };
}
/** The person's usual value of a part and how far one day may lie from it without meaning anything. days: from daysWith. */
export function usualOf(sessions, days, keys) {
  const each = keys.map((k) => compareToBaseline(sessions, k)), first = new Set(keys.flatMap((k) => baselineSessions(sessions, k).map((s) => s.date))), had = days.filter((d) => readParts(d.session, keys));
  if (each.includes(null)) return null;
  return { base: each.reduce((a, c) => a + c.base, 0), mdc: Math.hypot(...each.map((c) => c.mdc)), known: had.length > 3, judged: (date) => !first.has(date) && had.findIndex((d) => d.date === date) >= 3 };
}
