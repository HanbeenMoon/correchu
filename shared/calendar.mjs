// The days: what was planned, what was done, and both of them together. Dates are plain days of the person's own calendar ("2026-12-24"), never moments.
import { addDays, dayNumber } from './days.mjs';

/** 1 Monday … 7 Sunday. */
export const weekday = (date) => (((dayNumber(date) + 3) % 7) + 7) % 7 + 1;
export const monthStart = (date) => `${date.slice(0, 7)}-01`;
export const addMonths = (date, n) => { const m = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + n, y = Math.floor(m / 12), k = (m % 12) + 1; return `${String(y).padStart(4, '0')}-${String(k).padStart(2, '0')}-01`; };
/** The day a week begins on: Sunday in Korea and the US, Monday in most of Europe. */
export function firstDay(locale) { try { const l = new Intl.Locale(locale); return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 7; } catch { return 7; } }
export const weekStart = (date, first = 7) => addDays(date, -((weekday(date) - first + 7) % 7));
/** The days a page of a month shows: whole weeks. */
export function monthPage(date, first = 7) { const from = weekStart(monthStart(date), first), end = addDays(addMonths(date, 1), -1), n = Math.ceil((dayNumber(end) - dayNumber(from) + 1) / 7) * 7; return Array.from({ length: n }, (_, i) => addDays(from, i)); }

export const falls = (rule, date) => date >= rule.start && (rule.until === null || date <= rule.until) && (rule.every ? (dayNumber(date) - dayNumber(rule.start)) % rule.every === 0 : rule.days.includes(weekday(date)));
/** Does it come back after today? One that was switched off or changed on a day it was done ends on that day. */
export const goesOn = (rule, today) => rule.until === null || rule.until > today;
const byTime = (a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.key.localeCompare(b.key);

/**
 * What is planned on a day: [{ key, routine, date, time, cue, skip, from }]. key ("p_…|2026-12-28") names this one day of a rule wherever it was moved to;
 * from: the day it was moved here from. A day that was moved away is no longer here.
 */
export function plansOn(book, date) {
  const plan = (r, on, d) => ({ key: `${r.id}|${on}`, routine: r.routine, date, time: d?.time !== undefined ? d.time : r.time, cue: r.cue ?? '', skip: Boolean(d?.skip), from: on === date ? null : on });
  const here = book.rules.filter((r) => falls(r, date)).map((r) => [r, date, book.days[`${r.id}|${date}`]]).filter(([, , d]) => !d?.to || d.to === date);
  const moved = Object.entries(book.days).filter(([k, d]) => d.to === date && k.split('|')[1] !== date).map(([k, d]) => { const [id, on] = k.split('|'); return [book.rules.find((r) => r.id === id), on, d]; }).filter(([r, on]) => r && falls(r, on));
  return [...[...here, ...moved].map(([r, on, d]) => plan(r, on, d)), ...book.once.filter((o) => o.date === date).map((o) => plan(o, date))].sort(byTime);
}

/** Movements that were really done in a visit. */
const moved = (s) => [...new Set((s.summary?.exercises ?? []).filter((e) => !e.stopped || e.durationMs > 30_000).map((e) => e.exerciseId))];
/** Was at least half of it done? plan.of: how many movements it set out with, so that a routine changed later does not change the past. Records without it are measured by the routine as it is now. */
function enough(visit, items = []) {
  const did = moved(visit), ids = new Set(items.map((x) => x.id)); if (visit.plan?.of) return did.length * 2 >= visit.plan.of;
  return ids.size ? did.filter((id) => ids.has(id)).length * 2 >= ids.size : !visit.summary?.ended;
}

/**
 * One day with everything that belongs on it. sessions: the list of the server (id, date, kind, startedAt, endedAt, plan, summary).
 * Each plan gets a state: 'done', 'part' (less than half of the routine), 'skip', 'open' (today, still to do), 'missed', 'later'; and the visit that fulfilled it.
 * extra: visits nothing was planned for. A visit without a plan counts as the app's plan of that day, unless it was one movement that somebody tried out. state of the day: 'done', 'part', 'open', 'later', 'missed', 'skip' or 'none'.
 */
export function dayOf({ book, sessions, date, today }) {
  const visits = sessions.filter((s) => s.date === date && moved(s).length), left = new Set(visits);
  const plans = plansOn(book, date).map((p) => {
    const visit = visits.find((s) => s.plan?.key === p.key) ?? visits.find((s) => left.has(s) && !s.plan && p.routine === 'auto' && moved(s).length > 1) ?? null; if (visit) left.delete(visit);
    return { ...p, visit, state: book.marks[p.key] ? 'done' : visit ? (enough(visit, book.routines.find((r) => r.id === p.routine)?.items) ? 'done' : 'part') : p.skip ? 'skip' : date < today ? 'missed' : date === today ? 'open' : 'later' };
  });
  const extra = visits.filter((s) => left.has(s)), has = (state) => plans.some((p) => p.state === state);
  const state = has('open') ? 'open' : has('later') ? 'later' : has('part') || (has('done') && has('missed')) ? 'part' : has('done') || extra.length ? 'done' : has('missed') ? 'missed' : has('skip') ? 'skip' : 'none';
  return { date, plans, extra, state };
}

/** A week in one line: how many of the planned times were done, and what was done beside them. Days left out on purpose do not count against anybody. */
export function weekOf({ book, sessions, date, today, first = 7 }) {
  const from = weekStart(date, first), days = Array.from({ length: 7 }, (_, i) => dayOf({ book, sessions, date: addDays(from, i), today })), all = days.flatMap((d) => d.plans).filter((p) => p.state !== 'skip');
  return { from, days, planned: all.length, done: all.filter((p) => p.state === 'done').length, extra: days.reduce((n, d) => n + d.extra.length, 0) };
}

/** The plan to begin with today: the first one that is still open. */
export const nextToday = (day) => day.plans.find((p) => p.state === 'open') ?? null;
/** The next day after this one on which something is planned, within a month. */
export function nextPlanned(book, date) { for (let i = 1; i <= 31; i++) { const day = addDays(date, i), p = plansOn(book, day).filter((x) => !x.skip); if (p.length) return { date: day, plans: p }; } return null; }

// ---- for another calendar -------------------------------------------------------------------------------------------
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'], flat = (date) => date.replaceAll('-', ''), stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
const escape = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** No line longer than 75 bytes, and no character cut in two. */
function fold(line) { const out = []; let now = '', size = 0; for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > 74) { out.push(now); now = ' '; size = 1; } now += c; size += n; } return [...out, now].join('\r\n'); }
/**
 * An .ics file of everything from a day on. title(routine), note(routine): the words; minutes(routine): how long it takes. Times have no zone: half past seven is half past seven
 * wherever the person is. A moved day is written as an exception and an entry of its own, which every calendar understands.
 */
export function toIcs({ book, from, title, note = () => '', minutes = () => 20, alarm = 10, at = Date.now(), name = '' }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Correchu//Routines//EN', 'CALSCALE:GREGORIAN', ...(name ? [`X-WR-CALNAME:${escape(name)}`] : [])];
  const when = (key, date, time) => (time ? `${key}:${flat(date)}T${time.replace(':', '')}00` : `${key};VALUE=DATE:${flat(date)}`);
  const event = (uid, { date, time, routine, cue = '' }, more = []) => {
    const words = [cue, note(routine)].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${uid}@correchu`, `DTSTAMP:${stamp(at)}`, when('DTSTART', date, time), ...(time ? [`DURATION:PT${Math.max(5, Math.round(minutes(routine)))}M`] : []), `SUMMARY:${escape(title(routine))}`, ...(words ? [`DESCRIPTION:${escape(words)}`] : []), ...more,
      ...(time && alarm !== null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title(routine))}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM'] : []), 'END:VEVENT');
  };
  for (const r of book.rules) {
    let first = r.start > from ? r.start : from, n = 0; while (!falls(r, first) && n++ < 70 && (r.until === null || first <= r.until)) first = addDays(first, 1);
    if (!falls(r, first)) continue;
    const until = r.until && `;UNTIL=${flat(r.until)}${r.time ? 'T235959' : ''}`, changed = Object.entries(book.days).filter(([k]) => k.startsWith(`${r.id}|`)).map(([k, d]) => [k.split('|')[1], d]).filter(([on]) => on >= first && falls(r, on));
    event(r.id, { ...r, date: first }, [`RRULE:FREQ=${r.every ? `DAILY;INTERVAL=${r.every}` : `WEEKLY;BYDAY=${[...r.days].sort().map((d) => DAYS[d - 1]).join(',')}`}${until || ''}`, ...changed.map(([on]) => when('EXDATE', on, r.time))]);
    for (const [on, d] of changed) if (!d.skip) event(`${r.id}-${flat(on)}`, { ...r, date: d.to ?? on, time: d.time !== undefined ? d.time : r.time });
  }
  for (const o of book.once) if (o.date >= from) event(o.id, o);
  return `${[...lines, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
