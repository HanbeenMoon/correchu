// What followed each exercise, counted from the person's own answers. It suggests keep, do less or take out, and it never decides:
// several movements are done on one day, so a bad next day cannot be blamed on one of them unless there are days without it.
import { REACTION_KEYS } from './metric-defs.mjs';
import { mean } from './stats.mjs';

const HURTS = 5; // the same score that ends a movement while exercising
const forPain = (e) => Boolean(e.stopped) && (/^(pain|redflag)/.test(e.reason ?? '') || (e.pain ?? 0) >= HURTS);
const bad = (r) => r.worse === 'worse' || Boolean(r.numb) || Boolean(r.weak);

/** One entry per exercise ever done, most recent first. */
export function exerciseLedger(sessions, reactions) {
  const answer = new Map(reactions.filter((r) => r?.forSession).map((r) => [r.forSession, r])), days = new Map();
  for (const s of sessions) {
    const list = s.summary?.exercises ?? []; if (!list.length) continue;
    const day = days.get(s.date) ?? { date: s.date, pre: null, done: new Map(), next: null }, next = day.next ? null : answer.get(s.id) ?? null; days.set(s.date, day);
    if (next || !day.pre) { day.next = next; day.pre = s.summary.scores?.pre ?? {}; } // the answer belongs to one session, and so does the feeling it is held against
    for (const e of list) day.done.set(e.exerciseId, [...(day.done.get(e.exerciseId) ?? []), e]);
  }
  const all = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), told = all.filter((d) => d.next);
  return [...new Set(all.flatMap((d) => [...d.done.keys()]))].map((id) => {
    const mine = all.filter((d) => d.done.has(id)), answered = mine.filter((d) => d.next), other = told.filter((d) => !d.done.has(id)), recent = answered.slice(-4);
    const entries = (d) => d.done.get(id), count = (list, fn) => list.filter(fn).length;
    const late = mine.slice(-6); // what hurt long ago does not speak against it for ever
    const painStops = count(late, (d) => entries(d).some(forPain)), hurt = Math.max(0, ...late.flatMap((d) => entries(d).map((e) => e.pain ?? 0))), badRecent = count(recent, (d) => bad(d.next));
    const heldDays = count(mine.slice(-3), (d) => entries(d).some((e) => (e.holds ?? 0) > 0 || (e.cut ?? 0) > 0)), every = answered.length > 1 && other.length < 2;
    const worseWith = count(answered, (d) => bad(d.next)) / (answered.length || 1), worseWithout = count(other, (d) => bad(d.next)) / (other.length || 1);
    let advice = 'watch';
    if (painStops >= 2 || (badRecent >= 2 && !every && worseWith > worseWithout)) advice = 'out'; // it hurt, or the day after was worse more often than without it
    else if (heldDays >= 2 || hurt >= HURTS) advice = 'less';
    else if (badRecent < 2 && answered.length >= 4 && worseWith === 0) advice = 'keep';
    const seen = mine.flatMap(entries), band = seen.map((e) => e.inBandPct).filter(Number.isFinite);
    return {
      id, days: mine.length, last: mine.at(-1).date, answered: answered.length, every, advice, painStops, heldDays,
      worse: count(answered, (d) => bad(d.next)), same: count(answered, (d) => !bad(d.next) && d.next.worse !== 'better'), better: count(answered, (d) => !bad(d.next) && d.next.worse === 'better'),
      change: Object.fromEntries(REACTION_KEYS.map((k) => [k, mean(answered.map((d) => (Number.isFinite(d.next[k]) && Number.isFinite(d.pre[k]) ? d.next[k] - d.pre[k] : null)))])),
      inBandPct: band.length ? Math.round(mean(band)) : null, cues: seen.reduce((n, e) => n + (Array.isArray(e.cues) ? e.cues.length : e.cues ?? 0), 0),
    };
  }).sort((a, b) => b.last.localeCompare(a.last) || a.id.localeCompare(b.id));
}
