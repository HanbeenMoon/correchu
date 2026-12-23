// Everything the day's plan depends on, gathered in one place for the first screen and the run.
import { exerciseLedger } from './ledger.mjs';
import { DEFAULT_LENGTH, lastWorkout, planToday } from './plan.mjs';

/** How somebody said they feel today: the last answer of the day. Typed numbers, photos and a look at the posture carry none. */
export const feltToday = (sessions, date) => sessions.filter((s) => s.date === date).map((s) => [s.summary?.scores?.post, s.summary?.scores?.pre].find((x) => Number.isFinite(x?.pain))).findLast(Boolean) ?? null;

/**
 * Returns { plan, reaction, ledger, asks, open }. asks: exercises that the answers speak against and that are still done.
 * open: the last visit when it is worth asking how it felt afterwards. A good answer holds until the next visit; after a bad one the question comes back every day.
 */
export function todaysPlan({ date, sessions, reactions, config, pre = null, focusId = null }) {
  const reaction = reactions.find((r) => r.date === date) ?? null;
  const ledger = exerciseLedger(sessions, reactions), off = config.exercisesOff ?? [], less = ledger.filter((x) => x.advice === 'less').map((x) => x.id);
  const plan = planToday({ date, sessions, reaction, pre, length: config.length ?? DEFAULT_LENGTH, measure: config.measure ?? undefined, care: config.care ?? [], gear: config.gear ?? undefined, level: config.level ?? undefined, focusId, off, less, flags: config.safety?.flags, levelAsked: config.levelAsked });
  const last = lastWorkout(sessions, date), fine = (r) => r.worse !== 'worse' && !r.numb && !r.weak, open = last && !reaction && !reactions.some((r) => r.forSession === last.id && fine(r)) ? last : null;
  return { plan, reaction, ledger, open, asks: ledger.filter((x) => x.advice === 'out' && !off.includes(x.id) && config.adviceKept?.[x.id] !== x.last) };
}
