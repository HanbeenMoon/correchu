// Today and the other days as the phone sees them: the plans of the book under the rules about pain. No screen in here.
import { EXERCISE } from '../shared/exercises.mjs';
import { addDays } from '../shared/days.mjs';
import { newId } from '../shared/book.mjs';

/** What would be done now: { level, why, items }. routine: 'auto' or an id. pre: the pain told just now. A light day halves the sets of a routine; a day of rest has nothing in it. */
export function planFor(notebook, date, routine = 'auto', pre = null) {
  const day = notebook.auto(date, pre); if (routine === 'auto') return day;
  const items = notebook.book.routines.find((r) => r.id === routine)?.items ?? [], rests = ['rest', 'stop', 'ask'].includes(day.level);
  return { ...day, items: rests ? [] : lighter(items, day.level) };
}
export const lighter = (items, level) => items.filter((x) => EXERCISE[x.id]).map((x) => { const all = x.sets ?? EXERCISE[x.id].sets; return { id: x.id, sets: level === 'light' ? Math.ceil(all / 2) : all }; });

/** The repeat of a routine that counts now or later, and how many more there are. */
export function ruleOf(book, routine, today) {
  const live = book.rules.filter((r) => r.routine === routine && (r.until === null || r.until >= today)).sort((a, b) => (b.until === null) - (a.until === null) || a.start.localeCompare(b.start));
  return { rule: live[0] ?? null, more: Math.max(0, live.length - 1) };
}
const same = (a, b) => a.every === b.every && a.time === b.time && a.cue === b.cue && String([...(a.days ?? [])].sort()) === String([...(b.days ?? [])].sort());
/**
 * The changes that give a routine this repeat from today on. want: { days } | { every } with { time, cue }, or null for none. The days before stay as they were, and so does
 * today when it was already done.
 */
export function repeatActs({ book, visits, routine, today, want }) {
  const { rule } = ruleOf(book, routine, today); if (!rule && !want) return []; if (rule && want && same(rule, want)) return [];
  const key = `${rule?.id}|${today}`, from = rule && (book.marks[key] || visits.some((v) => v.plan?.key === key)) ? addDays(today, 1) : today;
  const make = (id, start) => ({ id, routine, start, until: null, time: want.time, cue: want.cue, ...(want.every ? { every: want.every } : { days: [...want.days].sort() }) });
  if (!rule) return [{ do: 'rule', rule: make(newId('p'), today) }];
  if (rule.start >= from) return [want ? { do: 'rule', rule: make(rule.id, rule.start) } : { do: 'rule-out', id: rule.id }];
  return [{ do: 'rule-from', id: rule.id, date: from, rule: want ? make(newId('p'), from) : null }];
}
