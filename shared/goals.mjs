// Movements the person wants back, named in their own words and scored 0-10 about once a week. The form is that of the
// Patient-Specific Functional Scale (Horn 2012, 10.2519/jospt.2012.3727). Getting something back is the point; the angles are a means.
import { addDays } from './plan.mjs';

export const GOAL = Object.freeze({ max: 5, letters: 40, everyDays: 7, change: 3, low: '전혀 못 함', high: '예전처럼 됨' });

export const cleanGoals = (list) => [...new Set((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, GOAL.letters).trim()).filter(Boolean))].slice(0, GOAL.max);

const answers = (session) => (session?.summary?.scores?.pre?.goals ?? []).filter((g) => typeof g?.text === 'string' && Number.isFinite(g.v));

/** Each movement with its scores in time order. change: against the first score, 'within' below three points (what one item can tell apart). */
export function goalHistory(sessions, goals) {
  return cleanGoals(goals).map((text) => {
    const points = sessions.flatMap((s) => answers(s).filter((g) => g.text === text).map((g) => ({ date: s.date, v: g.v }))), first = points[0] ?? null, last = points.at(-1) ?? null;
    const delta = first && points.length > 1 ? last.v - first.v : null;
    return { text, points, first, last, delta, change: delta === null ? null : Math.abs(delta) < GOAL.change ? 'within' : delta > 0 ? 'more' : 'less' };
  });
}

export const goalsDue = (sessions, goals, date) => goalHistory(sessions, goals).some((g) => !g.last || addDays(g.last.date, GOAL.everyDays) <= date);
