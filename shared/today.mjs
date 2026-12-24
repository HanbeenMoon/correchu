// Everything the day's plan depends on, gathered in one place for the first screen and the run.
import { EXERCISE, exerciseSeconds } from './exercises.mjs';
import { t } from './i18n.mjs';
import { exerciseLedger } from './ledger.mjs';
import { DEFAULT_LENGTH, lastWorkout, loadToday, planToday, recordsFor } from './plan.mjs';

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

/**
 * The same day with a routine of the person's own. It is taken as it is; only the rules about pain hold for it too: a day of warning signs or strong pain
 * is a day of rest, and on a light day every movement is done with half its sets. Returns what planToday returns.
 */
export function routinePlan({ date, sessions, reactions, pre = null, routine }) {
  const load = loadToday({ reaction: reactions.find((r) => r.date === date) ?? null, pre, ...recordsFor(sessions, date) }), rests = load.level === 'stop' || load.level === 'rest', light = load.level === 'light';
  const exercises = rests ? [] : routine.items.filter((x) => EXERCISE[x.id]).map((x) => { const e = EXERCISE[x.id], all = x.sets ?? e.sets, sets = light ? Math.ceil(all / 2) : all; return { id: x.id, sets, seconds: exerciseSeconds(e, { sets }) }; });
  return {
    kind: rests ? 'rest' : 'free', protocol: 'glance', title: rests ? t('오늘은 재기만 하세요') : routine.name, why: load.why.slice(0, 1).map((w) => t(w)), load, exercises, routine: routine.id,
    minutes: Math.max(exercises.length ? 1 : 0, Math.round(exercises.reduce((n, x) => n + x.seconds, 0) / 60)), measure: { pre: 0, post: 0 }, measureMinutes: 0, group: null, focus: null, care: [], checkDue: false, readyFor: null,
  };
}
