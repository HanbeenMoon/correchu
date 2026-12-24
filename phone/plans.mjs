// Today and the other days as the phone sees them: the plans of the book under the rules about pain. No screen in here.
import { EXERCISE } from '../shared/exercises.mjs';

/** What would be done now: { level, why, items }. routine: 'auto' or an id. pre: the pain told just now. A light day halves the sets of a routine; a day of rest has nothing in it. */
export function planFor(notebook, date, routine = 'auto', pre = null) {
  const day = notebook.auto(date, pre); if (routine === 'auto') return day;
  const items = notebook.book.routines.find((r) => r.id === routine)?.items ?? [], rests = ['rest', 'stop', 'ask'].includes(day.level);
  return { ...day, items: rests ? [] : lighter(items, day.level) };
}
export const lighter = (items, level) => items.filter((x) => EXERCISE[x.id]).map((x) => { const all = x.sets ?? EXERCISE[x.id].sets; return { id: x.id, sets: level === 'light' ? Math.ceil(all / 2) : all }; });
