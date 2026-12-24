// How a routine comes back, and how that is changed: the days before stay as they were, and so does today when it was already done.
import { newId } from './book.mjs';
import { falls, goesOn } from './calendar.mjs';
import { addDays } from './days.mjs';

/** The repeat of a routine that counts from now on, and how many more there are. */
export function ruleOf(book, routine, today) {
  const live = book.rules.filter((r) => r.routine === routine && goesOn(r, today)).sort((a, b) => a.start.localeCompare(b.start));
  return { rule: live[0] ?? null, more: Math.max(0, live.length - 1) };
}
const same = (a, b) => a.every === b.every && a.time === b.time && a.cue === b.cue && String([...(a.days ?? [])].sort()) === String([...(b.days ?? [])].sort());

/**
 * The changes that give a routine another repeat. rule: the one it has, or null. want: { days } | { every } with { time, cue }, or null for none. start: the first day of a new one.
 * Who only changes the time of "every three days" is due on the same days as before.
 */
export function repeatActs({ book, visits, today, routine, rule, want, start = today }) {
  if (rule ? want && same(rule, want) : !want) return [];
  const done = (r) => { const key = `${r.id}|${today}`; return Boolean(book.marks[key]) || visits.some((v) => v.plan?.key === key); }, tomorrow = addDays(today, 1);
  const make = (id, first) => ({ id, routine, start: first, until: null, time: want.time, cue: want.cue, ...(want.every ? { every: want.every } : { days: [...want.days].sort() }) });
  if (!rule) return [{ do: 'rule', rule: make(newId('p'), start === today && book.rules.some((r) => r.routine === routine && r.until === today && done(r)) ? tomorrow : start) }]; // switched off and on again on a day it was done
  const from = done(rule) ? tomorrow : today;
  if (rule.start >= from) return [want ? { do: 'rule', rule: make(rule.id, rule.start) } : { do: 'rule-out', id: rule.id }];
  let first = from; if (want?.every && want.every === rule.every) while (!falls(rule, first)) first = addDays(first, 1);
  return [{ do: 'rule-from', id: rule.id, date: from, rule: want ? make(newId('p'), first) : null }];
}
