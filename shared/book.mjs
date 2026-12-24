// What a person sets up for themselves: their own movements, their routines, and the days these fall on. One document. The Mac keeps it; a phone
// changes its copy with the same function and hands the changes over when it is near the Mac again.
import { AREAS, EXERCISE, GEAR, PLACES } from './exercises.mjs';
import { falls } from './calendar.mjs';
import { addDays } from './days.mjs';
import { checkSource } from './source.mjs';

/** How much a book holds. Days and ticks of years fit; the limit is there so that nothing can fill the disk. */
export const MOST = Object.freeze({ moves: 300, routines: 60, gone: 300, rules: 1000, once: 4000, days: 4000, marks: 20_000, items: 40, name: 40, note: 500, cue: 40 });
export const COLORS = 6;
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';
export const newId = (kind) => `${kind}_${[...crypto.getRandomValues(new Uint8Array(10))].map((n) => LETTERS[n % 32]).join('')}`;
export const emptyBook = () => ({ schema: 1, rev: 0, moves: [], routines: [], rules: [], once: [], days: {}, marks: {} });

const IDS = Object.fromEntries(['my', 'r', 'p', 'o'].map((kind) => [kind, new RegExp(`^${kind}_[a-z0-9]{6,20}$`)]));
const isId = (kind, v) => typeof v === 'string' && IDS[kind].test(v), object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max, empty = true) => typeof v === 'string' && v.length <= max && (empty || v.trim() !== '') && !/[\x00-\x08\x0b-\x1f\x7f]/.test(v);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max, some = (v, all) => Array.isArray(v) && v.length <= 20 && v.every((x) => Object.hasOwn(all, x));
export const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().slice(0, 10) === v;
const isTime = (v) => v === null || (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)), isRoutine = (v) => v === 'auto' || isId('r', v);
const learned = (v) => v === null || (object(v) && v.v === 1 && JSON.stringify(v).length <= 4000);

/** A movement somebody added. does: 'time' (sec) or 'count' (reps, each about repSec). learned: what the camera found when it was shown, see count.mjs. */
export const checkMove = (m) => object(m) && isId('my', m.id) && text(m.name, MOST.name, false) && checkSource(m.source) && ['time', 'count'].includes(m.does) && int(m.sec, 5, 900) && int(m.reps, 1, 200) &&
  Number.isFinite(m.repSec) && m.repSec >= 0.5 && m.repSec <= 30 && int(m.sets, 1, 10) && int(m.restSec, 0, 600) && ['none', 'each'].includes(m.sides) && Object.hasOwn(PLACES, m.place) && some(m.areas, AREAS) && some(m.gear, GEAR) && text(m.note, MOST.note) && learned(m.learned);
/** What a new movement starts with. Only its name is asked for. */
export const newMove = (more = {}) => ({ id: newId('my'), name: '', source: null, does: 'time', sec: 30, reps: 10, repSec: 4, sets: 1, restSec: 20, sides: 'none', place: 'stand', areas: [], gear: [], note: '', learned: null, ...more });
/** gone: deleted, but it has a past. Its name and colour are still known to the days on which it was done. */
export const checkRoutine = (r) => object(r) && isId('r', r.id) && text(r.name, MOST.name, false) && int(r.color, 0, COLORS - 1) && [undefined, true].includes(r.gone) && Array.isArray(r.items) && r.items.length <= MOST.items &&
  r.items.every((x) => object(x) && (isId('my', x.id) || /^[a-z_0-9]{2,40}$/.test(x.id)) && (x.sets === undefined || int(x.sets, 1, 10)));
/** A routine that comes back: on weekdays (1 Monday … 7 Sunday) or every so many days. routine 'auto': the plan the app makes for the day. cue: "after breakfast". */
export const checkRule = (r) => object(r) && isId('p', r.id) && isRoutine(r.routine) && isDate(r.start) && (r.until === null || (isDate(r.until) && r.until >= addDays(r.start, -1))) && isTime(r.time) && text(r.cue, MOST.cue) &&
  (r.every === undefined ? Array.isArray(r.days) && r.days.length > 0 && new Set(r.days).size === r.days.length && r.days.every((d) => int(d, 1, 7)) : int(r.every, 1, 60) && r.days === undefined);
/** The routines there are to choose from. */
export const routinesOf = (b) => b.routines.filter((r) => !r.gone);
export const checkOnce = (o) => object(o) && isId('o', o.id) && isRoutine(o.routine) && isDate(o.date) && isTime(o.time);
const checkDay = (d) => object(d) && ((d.skip === true && d.to === undefined) || (isDate(d.to) && d.skip === undefined) || (d.skip === undefined && d.to === undefined && d.time !== undefined)) && (d.time === undefined || isTime(d.time));
/** One of the days a plan falls on: "p_…|2026-12-28". */
const isKey = (k) => { const [id, date, more] = String(k).split('|'); return more === undefined && (isId('p', id) || isId('o', id)) && isDate(date); };

export function checkBook(b) {
  const list = (v, check, max) => Array.isArray(v) && v.length <= max && v.every(check) && new Set(v.map((x) => x.id)).size === v.length, map = (v, check, max) => object(v) && Object.keys(v).length <= max && Object.entries(v).every(([k, x]) => isKey(k) && check(x));
  return object(b) && b.schema === 1 && int(b.rev, 0, 1e9) && list(b.moves, checkMove, MOST.moves) && list(b.routines, checkRoutine, MOST.routines + MOST.gone) && routinesOf(b).length <= MOST.routines &&
    list(b.rules, checkRule, MOST.rules) && list(b.once, checkOnce, MOST.once) && map(b.days, checkDay, MOST.days) && map(b.marks, Number.isFinite, MOST.marks);
}

const put = (list, x) => { const at = list.findIndex((y) => y.id === x.id); return at < 0 ? [...list, x] : list.with(at, x); };
const only = (o, test) => Object.fromEntries(Object.entries(o).filter(([k]) => test(k))), dayBefore = (date) => addDays(date, -1);
const has = (b, routine) => routine === 'auto' || b.routines.some((r) => r.id === routine && !r.gone);
/** Asks whether a key names a day on which something is planned. */
function planned(b) {
  const rules = new Map(b.rules.map((r) => [r.id, r])), once = new Map(b.once.map((o) => [o.id, o.date]));
  return (key) => { const [id, on] = key.split('|'); return rules.has(id) ? falls(rules.get(id), on) : once.get(id) === on; };
}

/** Each gives what is different afterwards: null when it makes no sense (any more), {} when it is so already. */
const ACTS = {
  move: (b, { move }) => checkMove(move) && { moves: put(b.moves, move) },
  'move-out': (b, { id }) => ({ moves: b.moves.filter((m) => m.id !== id), routines: b.routines.map((r) => (r.items.some((x) => x.id === id) ? { ...r, items: r.items.filter((x) => x.id !== id) } : r)) }),
  routine: (b, { routine }) => checkRoutine(routine) && !routine.gone && { routines: put(b.routines, { ...routine, items: routine.items.filter((x) => !isId('my', x.id) || b.moves.some((m) => m.id === x.id)) }) },
  /** From this day on it is not planned any more. What was before stays: its name, the days it was planned for, and what was ticked, also on this day. */
  'routine-out': (b, { id, date }) => {
    const old = b.routines.find((r) => r.id === id); if (!isDate(date)) return null; if (!old || old.gone) return {};
    const ticked = (key) => Object.hasOwn(b.marks, key), mine = new Set(b.rules.filter((r) => r.routine === id).map((r) => r.id)), end = (r) => { const last = ticked(`${r.id}|${date}`) ? date : dayBefore(date); return r.until !== null && r.until < last ? r.until : last; };
    const past = b.routines.filter((r) => r.gone).slice(-MOST.gone + 1);
    return {
      routines: [...b.routines.filter((r) => r !== old && (!r.gone || past.includes(r))), { id, name: old.name, color: old.color, items: [], gone: true }],
      rules: b.rules.map((r) => (mine.has(r.id) ? { ...r, until: end(r) } : r)).filter((r) => r.until === null || r.until >= r.start),
      once: b.once.filter((o) => o.routine !== id || o.date < date || ticked(`${o.id}|${o.date}`)),
      days: Object.fromEntries(Object.entries(b.days).map(([k, d]) => [k, mine.has(k.split('|')[0]) && d.to >= date && !ticked(k) ? { skip: true } : d])), // moved from a day that is over to one that will not be
    };
  },
  rule: (b, { rule }) => checkRule(rule) && has(b, rule.routine) && { rules: put(b.rules, rule) },
  'rule-out': (b, { id }) => ({ rules: b.rules.filter((r) => r.id !== id) }),
  /** From this day on it is different, or over (rule null). The days before stay as they were, and a day that was left out or moved stays so when the new repeat has it too. */
  'rule-from': (b, { id, date, rule }) => {
    if (!isDate(date) || !(rule === null || (checkRule(rule) && rule.id !== id && has(b, rule.routine)))) return null;
    const old = b.rules.find((r) => r.id === id); if (!old || (old.until !== null && old.until < date)) return !rule || b.rules.some((r) => r.id === rule.id) ? {} : null; // it had ended before
    const on = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => { const [of, day] = k.split('|'); return [rule && of === id && day >= date ? `${rule.id}|${day}` : k, v]; }));
    return { rules: [...(date > old.start ? b.rules.with(b.rules.indexOf(old), { ...old, until: dayBefore(date) }) : b.rules.filter((r) => r !== old)), ...(rule ? [rule] : [])], days: on(b.days), marks: on(b.marks) };
  },
  /** Only this day: left out, on another day, or at another time. Null: as planned again. */
  day: (b, { key, day }) => {
    if (!isKey(key) || !(day === null || checkDay(day))) return null; if (!key.startsWith('p_') || !planned(b)(key)) return day ? null : {};
    return { days: { ...only(b.days, (k) => k !== key), ...(day ? { [key]: day } : {}) } };
  },
  once: (b, { once }) => checkOnce(once) && has(b, once.routine) && { once: put(b.once, once) },
  'once-out': (b, { id }) => ({ once: b.once.filter((o) => o.id !== id) }),
  /** Done without the camera or without the app. at: when it was ticked, null takes it back. */
  mark: (b, { key, at }) => {
    if (!isKey(key) || !(at === null || Number.isFinite(at))) return null; if (!planned(b)(key)) return at === null ? {} : null;
    return { marks: { ...only(b.marks, (k) => k !== key), ...(at === null ? {} : { [key]: at }) } };
  },
};

/** Applies one change and returns the new book, or null when the change makes no sense. The same change twice is the same as once. */
export function change(book, act) {
  const next = object(act) && Object.hasOwn(ACTS, act.do) ? ACTS[act.do](book, act) : null; if (!next) return null; if (!Object.keys(next).length) return book;
  const done = { ...book, ...next, rev: book.rev + 1 };
  if (next.rules || next.once) { const there = planned(done); Object.assign(done, { days: only(done.days, there), marks: only(done.marks, there) }); } // exceptions and ticks go with the day they were for
  return checkBook(done) ? done : null;
}

/** What a change is about: the ids and days whose earlier state it replaces. */
export const namesOf = (act) => [...new Set([act.id, act.key, act.move?.id, act.routine?.id, act.rule?.id, act.once?.id])].filter((x) => typeof x === 'string');

/** The person's movements beside the app's own, so that every screen finds them by their id. Lists the app chooses from never hold them. */
export function useMoves(moves) {
  for (const id of Object.keys(EXERCISE)) if (EXERCISE[id].own) delete EXERCISE[id];
  for (const m of moves) EXERCISE[m.id] = asExercise(m);
}
export const asExercise = (m) => Object.freeze({
  id: m.id, own: true, name: m.name, pattern: 'own', mode: 'own', does: m.does, sides: m.sides, view: 'front', need: 'fullbody', why: '', how: m.note ? [m.note] : [], say: '',
  ...(m.does === 'count' ? { reps: m.reps, repSec: m.repSec } : { holdSec: m.sec }), sets: m.sets, restSec: m.restSec, rules: [], sees: '', blind: '', place: m.place, areas: m.areas, gear: m.gear, level: 1,
  dont: '', easier: '', harder: null, stop: null, proof: { level: 'none', refs: [] }, source: m.source, learned: m.learned,
});
