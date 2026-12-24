// What a person sets up for themselves: their own movements, their routines, and the days these fall on. One document. The Mac keeps it; a phone
// changes its copy with the same function and hands the changes over when it is near the Mac again.
import { AREAS, EXERCISE, GEAR, PLACES } from './exercises.mjs';
import { addDays } from './days.mjs';
import { checkSource } from './source.mjs';

export const MOST = Object.freeze({ moves: 300, routines: 60, rules: 120, once: 400, items: 40, name: 40, note: 500, cue: 40 });
export const COLORS = 6;
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';
export const newId = (kind) => `${kind}_${[...crypto.getRandomValues(new Uint8Array(10))].map((n) => LETTERS[n % 32]).join('')}`;
export const emptyBook = () => ({ schema: 1, rev: 0, moves: [], routines: [], rules: [], once: [], days: {}, marks: {} });

const isId = (kind, v) => typeof v === 'string' && new RegExp(`^${kind}_[a-z0-9]{6,20}$`).test(v), object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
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
export const checkRoutine = (r) => object(r) && isId('r', r.id) && text(r.name, MOST.name, false) && int(r.color, 0, COLORS - 1) && Array.isArray(r.items) && r.items.length <= MOST.items &&
  r.items.every((x) => object(x) && (isId('my', x.id) || /^[a-z_0-9]{2,40}$/.test(x.id)) && (x.sets === undefined || int(x.sets, 1, 10)));
/** A routine that comes back: on weekdays (1 Monday … 7 Sunday) or every so many days. routine 'auto': the plan the app makes for the day. cue: "after breakfast". */
export const checkRule = (r) => object(r) && isId('p', r.id) && isRoutine(r.routine) && isDate(r.start) && (r.until === null || (isDate(r.until) && r.until >= addDays(r.start, -1))) && isTime(r.time) && text(r.cue, MOST.cue) &&
  (r.every === undefined ? Array.isArray(r.days) && r.days.length > 0 && new Set(r.days).size === r.days.length && r.days.every((d) => int(d, 1, 7)) : int(r.every, 1, 60) && r.days === undefined);
export const checkOnce = (o) => object(o) && isId('o', o.id) && isRoutine(o.routine) && isDate(o.date) && isTime(o.time);
const checkDay = (d) => object(d) && ((d.skip === true && d.to === undefined) || (isDate(d.to) && d.skip === undefined) || (d.skip === undefined && d.to === undefined && d.time !== undefined)) && (d.time === undefined || isTime(d.time));
/** One of the days a plan falls on: "p_…|2026-12-28". */
const isKey = (k) => { const [id, date, more] = String(k).split('|'); return more === undefined && (isId('p', id) || isId('o', id)) && isDate(date); };

export function checkBook(b) {
  const list = (v, check, max) => Array.isArray(v) && v.length <= max && v.every(check) && new Set(v.map((x) => x.id)).size === v.length;
  return object(b) && b.schema === 1 && int(b.rev, 0, 1e9) && list(b.moves, checkMove, MOST.moves) && list(b.routines, checkRoutine, MOST.routines) && list(b.rules, checkRule, MOST.rules) && list(b.once, checkOnce, MOST.once) &&
    object(b.days) && Object.entries(b.days).every(([k, d]) => isKey(k) && checkDay(d)) && object(b.marks) && Object.entries(b.marks).every(([k, m]) => isKey(k) && Number.isFinite(m));
}

const put = (list, x) => { const at = list.findIndex((y) => y.id === x.id); return at < 0 ? [...list, x] : list.with(at, x); };
const drop = (o, test) => Object.fromEntries(Object.entries(o).filter(([k]) => !test(k)));

const ACTS = {
  move: (b, { move }) => checkMove(move) && { moves: put(b.moves, move) },
  'move-out': (b, { id }) => ({ moves: b.moves.filter((m) => m.id !== id), routines: b.routines.map((r) => (r.items.some((x) => x.id === id) ? { ...r, items: r.items.filter((x) => x.id !== id) } : r)) }),
  routine: (b, { routine }) => checkRoutine(routine) && { routines: put(b.routines, routine) },
  /** Its days go with it; what was done stays in the records. */
  'routine-out': (b, { id }) => { const gone = new Set([...b.rules, ...b.once].filter((x) => x.routine === id).map((x) => x.id)), of = (k) => gone.has(k.split('|')[0]); return { routines: b.routines.filter((r) => r.id !== id), rules: b.rules.filter((r) => !gone.has(r.id)), once: b.once.filter((o) => !gone.has(o.id)), days: drop(b.days, of), marks: drop(b.marks, of) }; },
  rule: (b, { rule }) => checkRule(rule) && { rules: put(b.rules, rule) },
  'rule-out': (b, { id }) => { const of = (k) => k.startsWith(`${id}|`); return { rules: b.rules.filter((r) => r.id !== id), days: drop(b.days, of), marks: drop(b.marks, of) }; },
  /** From this day on it is different, or over (rule null). The days before stay as they were. */
  'rule-from': (b, { id, date, rule }) => {
    const old = b.rules.find((r) => r.id === id); if (!old || !isDate(date) || !(rule === null || (checkRule(rule) && rule.id !== id))) return null;
    const later = (k) => k.startsWith(`${id}|`) && k.split('|')[1] >= date, end = { ...old, until: addDays(date, -1) };
    return { rules: [...(date > old.start ? b.rules.with(b.rules.indexOf(old), end) : b.rules.filter((r) => r !== old)), ...(rule ? [rule] : [])], days: drop(b.days, later), marks: drop(b.marks, later) };
  },
  /** Only this day: left out, on another day, or at another time. Null: as planned again. */
  day: (b, { key, day }) => { if (!isKey(key) || !(day === null || checkDay(day))) return null; const days = drop(b.days, (k) => k === key); if (day) days[key] = day; return { days }; },
  once: (b, { once }) => checkOnce(once) && { once: put(b.once, once) },
  'once-out': (b, { id }) => { const of = (k) => k.startsWith(`${id}|`); return { once: b.once.filter((o) => o.id !== id), marks: drop(b.marks, of) }; },
  /** Done without the camera or without the app. at: when it was ticked, null takes it back. */
  mark: (b, { key, at }) => { if (!isKey(key) || !(at === null || Number.isFinite(at))) return null; const marks = drop(b.marks, (k) => k === key); if (at !== null) marks[key] = at; return { marks }; },
};

/** Applies one change and returns the new book, or null when the change makes no sense. The same change twice is the same as once. */
export function change(book, act) {
  const next = object(act) && Object.hasOwn(ACTS, act.do) ? ACTS[act.do](book, act) : null; if (!next) return null;
  const done = { ...book, ...next, rev: book.rev + 1 }; return checkBook(done) ? done : null;
}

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
