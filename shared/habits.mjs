// What the person's own days say about their habits: at most one suggestion at a time, always with the days it was counted from, never on thin ground.
// How much is enough is a working rule of this app, not a finding of research. A no holds until there is clearly more to say.
import { EXERCISE } from './exercises.mjs';
import { addDays, dayNumber } from './days.mjs';
import { dayOf, falls, weekday } from './calendar.mjs';

const WEEKS = 5, ENOUGH = 3;
/** Parts of a day in which people say when they do something. from, to: hours. */
export const PARTS = Object.freeze({ morning: { from: 5, to: 11 }, noon: { from: 11, to: 14 }, afternoon: { from: 14, to: 18 }, evening: { from: 18, to: 29 } });
export const partOf = (hour) => Object.keys(PARTS).find((k) => { const h = hour < 5 ? hour + 24 : hour; return h >= PARTS[k].from && h < PARTS[k].to; });
const hourOf = (time) => Number(time.slice(0, 2)), trained = (s) => (s.summary?.exercises ?? []).some((e) => !e.stopped || e.durationMs > 30_000);
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

/**
 * sessions: the list of the server. kept: { [key]: day } suggestions that got a no, and when. hour(session): the hour of the day a visit began, in the person's own time.
 * Returns null or one of
 *  { kind: 'days',  key, days: [1-7], n, of, time }     these weekdays are usual and nothing is planned on them
 *  { kind: 'time',  key, rule, part, n, of, time }      this routine is usually done at another time of the day than planned
 *  { kind: 'less',  key, rule, day, n, of }             on this weekday it seldom works out
 *  { kind: 'moves', key, items: [id], n }               these movements were picked by hand again and again
 */
export function suggest({ book, sessions, today, kept = {}, hour = (s) => new Date(s.startedAt).getHours(), minute = (s) => new Date(s.startedAt).getMinutes() }) {
  const from = addDays(today, -7 * WEEKS), visits = sessions.filter((s) => s.date >= from && s.date < today && trained(s)), fresh = (key) => !kept[key] || dayNumber(today) - dayNumber(kept[key]) >= 7 * WEEKS;
  const old = sessions.some((s) => s.date <= addDays(today, -14) && trained(s)), clock = (list) => { const m = Math.round(middle(list.map((s) => hour(s) * 60 + minute(s))) / 15) * 15; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const found = [];

  // A plan that is done, but at another time of the day.
  for (const rule of book.rules.filter((r) => r.time && (r.until === null || r.until >= today))) {
    const done = visits.filter((s) => s.plan?.key.startsWith(`${rule.id}|`)), planned = partOf(hourOf(rule.time)), other = done.filter((s) => partOf(hour(s)) !== planned), parts = Object.groupBy(other, (s) => partOf(hour(s)));
    const [part, list] = Object.entries(parts).sort((a, b) => b[1].length - a[1].length)[0] ?? []; if (!part || list.length < ENOUGH || list.length * 3 < done.length * 2) continue;
    found.push({ kind: 'time', key: `time:${rule.id}:${part}`, rule: rule.id, part, n: list.length, of: done.length, time: clock(list) });
  }
  // A weekday that seldom works out, in a routine that works on its other days.
  for (const rule of book.rules.filter((r) => r.days?.length > 1 && (r.until === null || r.until >= today))) {
    const count = new Map(rule.days.map((d) => [d, { n: 0, of: 0 }]));
    for (let date = from > rule.start ? from : rule.start; date < today; date = addDays(date, 1)) {
      if (!falls(rule, date) || book.days[`${rule.id}|${date}`]) continue;
      const plan = dayOf({ book, sessions, date, today }).plans.find((p) => p.key === `${rule.id}|${date}`), c = count.get(weekday(date)); if (!plan) continue; c.of++; if (plan.state === 'done' || plan.state === 'part') c.n++;
    }
    const all = [...count].filter(([, c]) => c.of >= 4), bad = all.filter(([, c]) => c.n <= 1 && c.n * 3 < c.of), good = all.filter(([, c]) => c.n * 2 >= c.of);
    if (bad.length === 1 && good.length) { const [day, { n, of }] = bad[0]; found.push({ kind: 'less', key: `less:${rule.id}:${day}`, rule: rule.id, day, n, of }); }
  }
  // Days that are usual already, and nothing says so.
  if (old) {
    const days = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ d, dates: new Set(visits.filter((s) => weekday(s.date) === d && !s.plan).map((s) => s.date)) })).filter(({ d, dates }) => dates.size >= ENOUGH && !book.rules.some((r) => (r.until === null || r.until >= today) && (r.every || r.days.includes(d))));
    if (days.length) {
      const list = visits.filter((s) => days.some(({ dates }) => dates.has(s.date))), part = Object.entries(Object.groupBy(list, (s) => partOf(hour(s)))).sort((a, b) => b[1].length - a[1].length)[0];
      found.push({ kind: 'days', key: `days:${days.map((x) => x.d).join('')}`, days: days.map((x) => x.d), n: Math.min(...days.map((x) => x.dates.size)), of: WEEKS, time: part[1].length * 3 >= list.length * 2 ? clock(part[1]) : null });
    }
  }
  // The same few movements, picked by hand again and again.
  const picked = new Map(); for (const s of visits.filter((x) => x.kind === 'free' && !x.plan)) for (const id of new Set(s.summary.exercises.map((e) => e.exerciseId))) if (EXERCISE[id]) picked.set(id, (picked.get(id) ?? new Set()).add(s.date));
  const often = [...picked].filter(([id, dates]) => dates.size >= ENOUGH && !book.routines.some((r) => r.items.some((x) => x.id === id))).sort((a, b) => b[1].size - a[1].size).slice(0, 8).map(([id]) => id);
  if (often.length >= 2) found.push({ kind: 'moves', key: `moves:${[...often].sort().join()}`, items: often, n: ENOUGH });
  return found.find((x) => fresh(x.key)) ?? null;
}

/** The days and the time somebody most likely wants, for the first plan of all: what is usual, else Monday, Wednesday and Friday without a time. */
export function firstDays({ sessions, today, hour, minute }) {
  const usual = suggest({ book: { rules: [], routines: [], once: [], days: {}, marks: {} }, sessions, today, hour, minute });
  return usual?.kind === 'days' ? { days: usual.days, time: usual.time } : { days: [1, 3, 5], time: null };
}
