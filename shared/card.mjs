// What stands on a card that somebody shares. Whatever the person has not switched on is absent from the card: the picture is drawn from what `cardOf`
// returns, and that holds nothing else. Pain, how a visit felt, places to take care of, warning signs, notes and health data are never offered.
import { BRAND, cardHandle } from './brand.mjs';
import { dayOf, monthPage } from './calendar.mjs';
import { addDays } from './days.mjs';
import { EXERCISE } from './exercises.mjs';
import { getLang, t } from './i18n.mjs';
import { daysWith, readParts, usualOf } from './insight.mjs';
import { classifyChange } from './stats.mjs';

/** Pixels of a post and of a story. On a story the app of the network covers the top and the bottom. */
export const SIZES = Object.freeze({ feed: [1080, 1350], story: [1080, 1920] });
/** What can be switched, in the order of the screen. Only what says nothing about who, where, when or how the body stands is on at the start. The card of a month always shows the month and its days: without them it would be no card. */
export const PARTS = {
  done: { amount: ['시간과 동작 수', true], date: ['날짜'], routine: ['루틴 이름'], moves: ['동작 이름'], place: ['장소 이름'], nick: ['별명'] },
  measure: { count: ['몇 번째 기록', true], date: ['날짜'], values: ['잰 값'], place: ['장소 이름'], nick: ['별명'] },
  month: { streak: ['이어서 한 날', true], routine: ['루틴 이름'], nick: ['별명'] },
};
const MOST_NAMES = 6;

const locale = () => (getLang() === 'en' ? 'en-US' : 'ko-KR'), said = (date, options) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`));
const longDay = (date) => said(date, { month: 'long', day: 'numeric', weekday: 'long' });
const nameOf = (e) => (EXERCISE[e.exerciseId] ? t(EXERCISE[e.exerciseId].name) : e.name ?? '');
/** Which figure stands for a movement. Nobody can draw what is in a person's own video, so there it is somebody at the place where it is done. */
const figureOf = (id) => (EXERCISE[id]?.own ? `place:${EXERCISE[id].place}` : EXERCISE[id] ? id : null);
const really = (e) => !e.stopped || e.durationMs > 30_000;
const movesOf = (visit) => [...new Map((visit.summary?.exercises ?? []).filter(really).map((e) => [e.exerciseId, e])).values()];

/** A visit that ended with a warning sign or with much pain is nothing to show around. */
const sore = (visit) => visit.summary.flags?.length > 0 || visit.summary.pain >= 7 || visit.summary.scores?.post?.pain >= 7; // told in the middle, or at the end
/** Whether there is a card of what was done in a visit. For how somebody stood, knownOfMeasure says it by returning null. */
export const mayShare = (visit) => movesOf(visit).length > 0 && !sore(visit);

// ---- what is known. All of it is the person's own and stays here; cardOf takes from it what was switched on. ----
/** visit: as the lists have it. place: the name of the place, or ''. */
export function knownOfVisit({ visit, book, today, place = '', nick = '' }) {
  const list = movesOf(visit), routine = book.routines.find((r) => r.id === visit.plan?.routine) ?? null, of = visit.plan?.of ?? new Set((routine?.items ?? []).map((x) => x.id)).size, whole = Boolean(visit.plan) && !visit.summary.ended && list.length >= of;
  const ms = visit.summary.exercises.reduce((n, e) => n + (e.durationMs ?? 0), 0), here = visit.date === today;
  return {
    kind: 'done', title: whole ? (here ? t`오늘 루틴을 마쳤어요` : t`루틴을 마쳤어요`) : here ? t`오늘 운동을 했어요` : t`운동을 했어요`, minutes: Math.max(1, Math.round(ms / 60_000)), color: routine?.color ?? null,
    names: list.map(nameOf).filter(Boolean), figures: [...new Set(list.map((e) => figureOf(e.exerciseId)).filter(Boolean))], count: list.length, date: visit.date, routine: routine?.name ?? '', place, nick,
  };
}

const PLUMB = [['head', '머리', ['pelvis_shift', 'trunk_shift', 'head_shift']], ['shoulders', '어깨', ['pelvis_shift', 'trunk_shift']], ['hips', '골반', ['pelvis_shift']]];
/** How somebody stood in one record. first: what it was at the beginning, only when it is another value than now by more than the error. Null when standing was not measured, or when the visit is nothing to show around. */
export function knownOfMeasure({ sessions, visit, today, place = '', nick = '' }) {
  const all = [...new Set(PLUMB.flatMap(([, , keys]) => keys))], days = daysWith(sessions, all), at = days.findIndex((d) => d.date === visit.date); if (at < 0 || sore(visit) || !readParts(visit, ['pelvis_shift'])) return null;
  const upTo = sessions.filter((s) => s.date <= visit.date), size = (v) => (Math.round(Math.abs(v) * 10) / 10).toFixed(1), cm = (v) => t`${size(v)}cm`;
  const values = PLUMB.map(([part, name, keys]) => {
    const now = readParts(visit, keys); if (!now || now.low) return null;
    const usual = usualOf(upTo, days.slice(0, at + 1), keys), moved = usual?.judged(visit.date) && ['more', 'less'].includes(classifyChange(now.v - usual.base, usual.mdc)) && size(usual.base) !== size(now.v);
    return { part, name: t(name), now: cm(now.v), first: moved ? t`처음 ${cm(usual.base)}` : null };
  }).filter(Boolean);
  return { kind: 'measure', title: visit.date === today ? t`오늘 선 모습을 재 봤어요` : t`선 모습을 재 봤어요`, count: at + 1, values, figures: [], date: visit.date, place, nick };
}

const did = (day) => day.extra.length > 0 || day.plans.some((p) => p.state === 'done' || p.state === 'part');
/**
 * How many times in a row, back from today. With a repeat it counts the days something was planned for, and a day off is no gap: one without a plan, one left out on purpose, one
 * that was moved. Without a repeat it counts days one after the other. Today does not end it, the day is not over. from: the first day the records are complete.
 */
export function inARow({ book, sessions, today, from = null }) {
  // Who changes the time of "every three days" ends one repeat and begins another up to three days later. The days between are days off like any other.
  const changed = (date) => book.rules.some((r) => r.until !== null && r.until < date && book.rules.some((x) => x.routine === r.routine && x.every && x.start > date && x.start <= addDays(r.until, x.every)));
  const repeats = (date) => book.rules.some((r) => r.start <= date && (r.until === null || date <= r.until)) || changed(date), planned = repeats(today); let n = 0;
  for (let i = 0, date = today; i < 1000 && !(from && date < from); i++, date = addDays(today, -i)) {
    const day = dayOf({ book, sessions, date, today }), due = day.plans.some((p) => p.state !== 'skip');
    if (planned && !repeats(date) && !due) break;
    if (planned && !due) continue;
    if (did(day)) n++; else if (date !== today) break;
  }
  return { n, planned };
}
/** A month with the days on which something was done. date: any day of it. A day on which nothing was done says nothing, whether it was planned or not. */
export function knownOfMonth({ book, sessions, date, today, first = 7, from = null, nick = '' }) {
  const month = date.slice(0, 7), page = monthPage(date, first), used = new Set();
  const days = page.filter((d) => d.slice(0, 7) === month).map((d) => {
    const n = Number(d.slice(8)); if (d > today) return { n, done: false }; const day = dayOf({ book, sessions, date: d, today }); if (!did(day)) return { n, done: false };
    const plan = day.plans.find((p) => p.state === 'done' || p.state === 'part'), routine = book.routines.find((r) => r.id === (plan?.routine ?? day.extra[0]?.plan?.routine)) ?? null, visit = plan?.visit ?? day.extra[0], move = figureOf(visit ? movesOf(visit)[0]?.exerciseId : routine?.items[0]?.id);
    if (routine) used.add(routine.name); return { n, done: true, color: routine?.color ?? null, move };
  });
  const streak = month === today.slice(0, 7) ? inARow({ book, sessions, today, from }) : { n: 0, planned: false };
  const name = said(date, month.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { year: 'numeric', month: 'long' }), count = days.filter((d) => d.done).length;
  return { kind: 'month', title: t`${name}에 ${count}일 동안 운동했어요`, days, blanks: page.findIndex((d) => d.slice(0, 7) === month), count, streak, routines: [...used], figures: [], nick };
}

// ---- the card ----
const HAS = { amount: (k) => k.count > 0, date: (k) => k.date, routine: (k) => k.routine || k.routines?.length, moves: (k) => k.names?.length, place: (k) => k.place, nick: (k) => k.nick, count: (k) => k.count > 0, values: (k) => k.values?.length, streak: (k) => k.streak.n > 1 };
/** What can be switched on this card, because there is something to say: [{ id, name, on }]. */
export const partsOf = (known) => Object.entries(PARTS[known.kind]).filter(([id]) => HAS[id](known)).map(([id, [name, on = false]]) => ({ id, name: t(name), on }));

/**
 * The card itself, as web/js/card.js draws it. chosen: the ids that are switched on. figure: which of known.figures stands large.
 * { kind, lang, title, big, facts, list, who, place, move, color, values, note, month, streak, foot }; what is not switched on is null or an empty list.
 */
export function cardOf(known, chosen, { figure = 0 } = {}) {
  const on = new Set(partsOf(known).map((p) => p.id).filter((id) => chosen.includes(id))), { kind } = known;
  const list = on.has('moves') ? (known.names.length > MOST_NAMES ? [...known.names.slice(0, MOST_NAMES - 1), t`외 ${known.names.length - MOST_NAMES + 1}가지`] : known.names) : [];
  const facts = [on.has('amount') && t`동작 ${known.count}가지`, on.has('count') && t`${known.count}번째 기록`, on.has('date') && longDay(known.date), on.has('routine') && kind === 'done' && known.routine, ...(on.has('routine') && kind === 'month' ? known.routines.slice(0, 3) : [])].filter(Boolean);
  return {
    kind, lang: getLang(), title: known.title, big: on.has('amount') ? { value: String(known.minutes), unit: t`${known.minutes}분`.replace(String(known.minutes), '').trim() } : null, facts, list, who: on.has('nick') ? known.nick : null, place: on.has('place') ? known.place : null,
    move: known.figures[figure % Math.max(1, known.figures.length)] ?? null, color: known.color ?? null, values: on.has('values') ? known.values : [], note: on.has('values') ? t`수직선에서 떨어진 거리예요. 의료 진단이 아니에요.` : null,
    month: kind === 'month' ? { days: known.days, blanks: known.blanks } : null,
    streak: on.has('streak') ? { n: known.streak.n, text: known.streak.planned ? t`하기로 한 날을 ${known.streak.n}번 이어서 했어요` : t`${known.streak.n}일 이어서 했어요` } : null,
    foot: { name: getLang() === 'en' ? BRAND.nameEn : BRAND.name, handle: cardHandle() },
  };
}
