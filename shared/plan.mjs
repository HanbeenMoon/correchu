// What to do today. Rules are simple on purpose and every choice carries its reason, so the owner can overrule it.
import { EXERCISE, EXERCISES, GEAR, exerciseSeconds, suits } from './exercises.mjs';
import { t } from './i18n.mjs';
import { HAND_KEYS } from './metric-defs.mjs';
import { protocolSeconds } from './protocols.mjs';

const DAY = 86400000;
export const dayNumber = (date) => Math.round(Date.parse(date + 'T00:00:00Z') / DAY);
export const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** What the main part of a day is drawn from. today: the sentence for the person when this group is the day's. */
export const FOCUS = Object.freeze([
  { id: 'neck', name: '목', exercises: ['neck_turn', 'chin_nod', 'shoulder_down', 'jaw_straight'], today: '오늘은 목.' },
  { id: 'back', name: '등과 가슴', exercises: ['trunk_turn', 'arm_raise', 'open_book', 'band_w', 'band_row', 'roller_chest', 'knee_pushup_plus'], today: '오늘은 등과 가슴.' },
  { id: 'hip', name: '엉덩이와 다리', exercises: ['pelvis_center', 'box_squat', 'hip_hinge', 'one_leg', 'half_kneel_front', 'glute_bridge'], today: '오늘은 엉덩이와 다리.' },
  { id: 'core', name: '배와 허리', exercises: ['bird_dog', 'side_plank', 'dead_bug'], today: '오늘은 배와 허리.' },
]);
export const CARE = Object.freeze(['neck', 'back', 'hip', 'core', 'breath']);

/** Minutes of the whole visit, measuring included. maxSets: the sets of a movement unless the time cannot be filled otherwise. */
export const LENGTHS = Object.freeze({
  10: { name: '10분', maxSets: 1 },
  15: { name: '15분', maxSets: 2 },
  20: { name: '20분', maxSets: 2 },
  30: { name: '30분', maxSets: 3 },
});
export const DEFAULT_LENGTH = 20;
export const MEASURES = Object.freeze(['glance', 'short', 'daily']);
export const DEFAULT_GEAR = Object.freeze(['chair', 'towel', 'cushion']);
const OPENERS = ['breath_seated', 'breath_lying', 'breath_rock'];
const CLOSERS = ['child_reach', 'breath_rock', 'breath_lying'];
const GENTLE = ['breath_lying', 'breath_rock', 'breath_seated', 'shoulder_down'];
const PLACE_ORDER = { stand: 0, sit: 1, mat: 2 };
const MIN_MAIN = 3, MAX_MAIN = 9;

const flagged = (s) => s?.summary?.flags?.some((f) => f.startsWith('redflag')) ?? false;
/** The strongest pain told at any point of a visit: before it, during it or after it. */
const mostPain = ({ summary: s } = {}) => Math.max(0, ...[s?.scores?.pre?.pain, s?.scores?.post?.pain, s?.pain, ...(s?.exercises ?? []).map((e) => e.pain)].filter(Number.isFinite));
const veryPainful = (s) => mostPain(s) >= 7;
/** The camera measured something. A record that stopped at the questions does not count as a day of measuring. */
export const measured = (s) => Object.keys(s.summary?.metrics?.pre ?? {}).some((k) => !HAND_KEYS.includes(k));
const trained = (s) => Boolean(s.summary?.exercises?.length);
/** The movements of a visit that were broken off and not finished in a second try. */
export const brokenOff = (exercises = []) => [...new Set(exercises.filter((e) => e.stopped && !exercises.some((x) => x.exerciseId === e.exerciseId && !x.stopped)).map((e) => e.exerciseId))];

/**
 * The workout a next-day answer is about: the last one on the last day with exercise before today.
 */
export function lastWorkout(sessions, date) {
  const all = sessions.filter((s) => s.date < date && trained(s)), day = all.filter((s) => s.date === all.at(-1)?.date);
  return day.at(-1) ?? null;
}
/** What loadToday needs from the records, for the first screen and the run alike. */
export function recordsFor(sessions, date) {
  const lastSession = lastWorkout(sessions, date);
  return { lastSession, since: sessions.filter((s) => s.date < date && s.date >= (lastSession?.date ?? '')), today: sessions.filter((s) => s.date === date) };
}

/** Pain and next-day answers decide how hard the day may be. The numbers are cautious working rules, not proven limits. */
export function loadToday({ reaction = null, pre = null, lastSession = null, since = [], today = [] }) {
  const why = [];
  if (today.some(flagged)) return { level: 'stop', why: ['오늘 몸이 신호를 보냈어요.'] };
  if (reaction?.numb || reaction?.weak) return { level: 'stop', why: ['저리거나 힘이 빠졌다고 했어요.'] };
  if ((pre?.pain ?? 0) >= 7) return { level: 'rest', why: ['지금 많이 아파요.'] };
  if (today.some(veryPainful)) return { level: 'rest', why: ['오늘 많이 아팠어요.'] };
  let level = 'normal';
  if (reaction?.worse === 'worse') { level = 'light'; why.push('지난번 하고 나서 더 불편했어요.'); }
  if ((pre?.pain ?? 0) >= 5) { level = 'light'; why.push('지금 꽤 아파요.'); }
  if ([lastSession, ...since].some(flagged)) { level = 'light'; why.push('지난번에 몸이 신호를 보내 멈췄어요.'); }
  return { level, why };
}

/** Somebody named a reason to see a doctor first and has not answered: looking is fine, exercising waits. asked: true, or 'same' for something that has been there for years. */
export const askFirst = (config) => Boolean(config.safety?.flags?.length && !config.safety.asked);
/** Numbness or short breath can be there for years, and its owner knows it best. A fresh injury or a pregnancy cannot. */
export const mayBeOld = (config) => Boolean(config.safety?.flags?.length) && config.safety.flags.every((id) => id === 'numb' || id === 'chest');

/** A measurement of the whole body: not a glance or a short one, and not one that ended after the first look at how somebody stands. */
const LATER = ['sl_r_time', 'sl_l_time', 'br_rate'], ANY_LATER = /^(?:sl|br|bd|neck|trunk_yaw|jaw|mouth)_/;
const fullCheck = (s) => {
  const keys = Object.keys(s.summary?.metrics?.pre ?? {}), whole = s.kind === 'weekly' || s.kind === 'baseline' || (s.protocol ?? s.summary?.protocol) === 'daily';
  return measured(s) && (LATER.some((k) => keys.includes(k)) || (whole && keys.some((k) => ANY_LATER.test(k)))); // steps can be taken out in the settings
};
const ids = (s) => (s.summary?.exercises ?? []).map((e) => e.exerciseId);

/** Six workouts in a row with no pain over 3 and nothing skipped, all of them since the level was last chosen or asked about. */
function readyFor(level, done, since) {
  const last = done.filter((s) => trained(s) && !(s.date < since)).slice(-6);
  const calm = (s) => !flagged(s) && mostPain(s) <= 3 && !s.summary.skipped && !s.summary.ended && !brokenOff(s.summary.exercises).length;
  return last.length === 6 && last.every(calm) ? level + 1 : null;
}

/**
 * The group of the day: the one that has waited longest, a cared-for one counting double. Records do not say which group a day was,
 * so the days are gone through again: of the groups a day touched, it belongs to the one that was due first. A group that was never
 * done has waited since shortly before the first day: long, but not so long that a cared-for one has to wait for all of them.
 * A group whose movements were all done yesterday waits another day, so that the day named after a group has something of it.
 */
function chooseGroup(groups, done, care, focusId, yesterday) {
  const days = [], waited = (g) => { const i = days.lastIndexOf(g.id); return days.length - (i < 0 ? -2 : i); };
  const weight = (g) => (care.includes(g.id) ? 2 : 1);
  const due = (a, b) => (waited(b) * weight(b) > waited(a) * weight(a)) - (waited(b) * weight(b) < waited(a) * weight(a)) || weight(b) - weight(a) || (waited(b) > waited(a)) - (waited(b) < waited(a));
  for (const s of done.filter(trained)) {
    const top = groups.filter((g) => g.moves.some((m) => ids(s).includes(m))).sort(due)[0];
    if (top) days.push(top.id);
  }
  const rested = (g) => g.moves.some((m) => !yesterday.has(m)), sorted = [...groups].sort(due), order = [...sorted.filter(rested), ...sorted.filter((g) => !rested(g))];
  const chosen = order.find((g) => g.id === focusId), first = chosen ?? order[0];
  return { order: chosen ? [chosen, ...order.filter((g) => g !== chosen)] : order, chosen: Boolean(chosen), start: !days.length, fresh: Boolean(first) && !days.includes(first.id), oldest: Boolean(first) && order.every((g) => waited(first) >= waited(g)) };
}

/**
 * The exercises of a normal day and their sets, filled to `budget` seconds: an opener, standing tall, main movements, and one closer
 * from the mat. Movements of the day before come last, only when the time cannot be filled without them.
 */
function fillDay({ usable, done, date, care, focusId, budget, maxSets, less }) {
  const lastSeen = (id) => done.findLastIndex((s) => ids(s).includes(id));
  const oldest = (list) => list.filter(usable).sort((a, b) => lastSeen(a) - lastSeen(b));
  const yesterday = new Set(done.filter((s) => s.date === addDays(date, -1)).flatMap(ids));
  const groups = FOCUS.map((g) => ({ ...g, moves: g.exercises.filter(usable) })).filter((g) => g.moves.length);
  const pick = chooseGroup(groups, done, care, focusId, yesterday);
  const queue = pick.order.flatMap((g) => oldest(g.moves)), rested = queue.filter((id) => !yesterday.has(id)), again = queue.filter((id) => yesterday.has(id));
  const own = pick.order[0]?.moves ?? [], fresh = own.some((id) => rested.includes(id)) ? rested : [...oldest(own).slice(0, 1), ...rested]; // a group picked by hand is there in any case

  const item = (id, role) => ({ id, role, sets: Math.max(1, Math.min(maxSets, EXERCISE[id].sets) - (less.includes(id) ? 1 : 0)) });
  const seconds = (x) => exerciseSeconds(EXERCISE[x.id], { sets: x.sets }), total = (list) => list.reduce((n, x) => n + seconds(x), 0);
  const opener = oldest(OPENERS)[0];
  // with 'breath' cared for, the day ends on breathing when that can be had
  const closers = oldest(CLOSERS).filter((id) => id !== opener).sort((a, b) => (care.includes('breath') ? (EXERCISE[b].pattern === 'breath' && b !== 'child_reach') - (EXERCISE[a].pattern === 'breath' && a !== 'child_reach') : 0));
  const list = [...(opener ? [item(opener, 'open')] : []), ...(usable('tall_stand') ? [item('tall_stand', 'stand')] : [])];
  const end = closers[0] ? item(closers[0], 'close') : null;
  const mains = () => list.filter((x) => x.role === 'main');
  const size = () => total(list) + (end ? seconds(end) : 0);
  const add = (from, limit) => {
    for (const id of from) {
      const x = item(id, 'main'), count = mains().length;
      if (count >= MAX_MAIN) break;
      if (!list.some((y) => y.id === id) && (count < MIN_MAIN || size() + seconds(x) <= limit)) list.push(x);
    }
  };
  /** One more set at a time, the fewest sets first, as long as it brings the day closer to the wanted time. */
  const stretch = () => {
    for (;;) {
      const x = [...mains(), ...list.filter((y) => y.role !== 'main'), ...(end ? [end] : [])].filter((y) => !less.includes(y.id) && y.sets < Math.min(3, EXERCISE[y.id].sets + 1))
        .sort((a, b) => a.sets - b.sets).find((y) => size() - seconds(y) + exerciseSeconds(EXERCISE[y.id], { sets: y.sets + 1 }) <= budget + 60);
      if (!x || size() >= budget - 30) return;
      x.sets++;
    }
  };
  add(fresh, budget + 45);
  stretch();
  if (size() < budget - 90) { add(again, budget + 60); stretch(); }
  if (end) list.push(end);
  // too long: fewer sets, then without the closer, then fewer main movements down to the least
  while (total(list) > budget + 60) {
    const many = [...list].reverse().filter((x) => x.sets > 1).sort((a, b) => b.sets - a.sets)[0];
    if (many) many.sets--;
    else if (list.at(-1).role === 'close') list.pop();
    else if (mains().length > MIN_MAIN) list.splice(list.indexOf(mains().at(-1)), 1);
    else if (mains().length && list.length > MIN_MAIN) list.splice(list.indexOf(mains().at(-1)), 1); // measuring has taken the time: three movements in all
    else break;
  }
  const rank = (x) => (x.role === 'open' ? -1 : x.role === 'close' ? 3 : PLACE_ORDER[EXERCISE[x.id].place]);
  const today = pick.order[0] ?? null;
  return { list: list.sort((a, b) => rank(a) - rank(b)), today, pick };
}

/**
 * sessions: summaries, oldest first. measure: what is measured, chosen apart from the length. care: CARE ids. gear: GEAR ids the person has.
 * level: the hardest exercises to use. levelAsked: the day it was last chosen or asked about. off: exercises the person took out. less: those to do a set less of. flags: answers to the first questions, each keeps some exercises out. focusId: a group picked by hand.
 * Returns { kind, protocol, title, why, load, minutes, exercises:[{id, sets, seconds}], measure:{pre, post}, measureMinutes, group, focus, care,
 * checkDue, readyFor }. minutes are the exercises alone. checkDue: seven days passed since the last full measurement; the screen offers one.
 * readyFor: the next level, when the last visits were easy; the screen asks.
 */
export function planToday({ date, sessions = [], reaction = null, pre = null, length = DEFAULT_LENGTH, measure = 'glance', care = [], gear = DEFAULT_GEAR, level = 1, focusId = null, off = [], less = [], flags = [], levelAsked = '' }) {
  const done = sessions.filter((s) => s.date < date), load = loadToday({ reaction, pre, ...recordsFor(sessions, date) });
  const last = done.filter((s) => measured(s) || trained(s)).at(-1) ?? null, gap = last ? dayNumber(date) - dayNumber(last.date) : null;
  const full = sessions.filter(fullCheck).at(-1), checkDue = !full || dayNumber(date) - dayNumber(full.date) >= 7;
  const L = LENGTHS[length] ?? LENGTHS[DEFAULT_LENGTH], minutes = LENGTHS[length] ? Number(length) : DEFAULT_LENGTH;
  const cared = care.filter((c) => CARE.includes(c)), has = gear.filter((g) => GEAR[g]);
  const usable = (id) => Boolean(EXERCISE[id]) && !off.includes(id) && suits(EXERCISE[id], flags) && EXERCISE[id].level <= level && EXERCISE[id].gear.every((g) => has.includes(g));
  const next = readyFor(level, done, levelAsked), brings = next && EXERCISES.some((e) => e.level === next && !off.includes(e.id) && suits(e, flags) && e.gear.every((g) => has.includes(g))); // a level without a new movement is no offer
  const common = { load, care: cared, checkDue, readyFor: brings ? next : null };

  if (load.level === 'stop' || load.level === 'rest') {
    return { ...common, kind: 'rest', protocol: 'quick', title: t(load.level === 'stop' ? '오늘은 운동을 쉬세요' : '오늘은 재기만 하세요'), why: load.why.slice(0, 1).map((w) => t(w)), exercises: [], minutes: 0, group: null, focus: null };
  }
  const protocol = MEASURES.includes(measure) ? measure : 'glance';
  const time = (phase) => Math.max(1, Math.round(protocolSeconds(protocol, phase) / 60)), times = { pre: time('pre'), post: time('post') };
  let list, today = null, pick = null;
  if (load.level === 'light') {
    const half = (id) => Math.max(1, Math.ceil(Math.min(L.maxSets, EXERCISE[id].sets) / 2) - (less.includes(id) ? 1 : 0));
    list = GENTLE.filter(usable).map((id) => ({ id, sets: half(id) }));
  } else ({ list, today, pick } = fillDay({ usable, done, date, care: cared, focusId, budget: (minutes - times.pre - times.post) * 60, maxSets: L.maxSets, less }));
  const exercises = list.map(({ id, sets }) => ({ id, sets, seconds: exerciseSeconds(EXERCISE[id], { sets }) }));

  // one sentence, the one that matters most
  let why = null;
  if (load.level === 'light') why = t(load.why[0]);
  else if (list.some((x) => less.includes(x.id) && x.sets < Math.min(L.maxSets, EXERCISE[x.id].sets))) why = t`아팠거나 자세가 자주 무너진 동작은 한 세트 줄였어요.`;
  else if (gap !== null && gap > 3) why = t`${gap}일 만이에요. 밀린 날은 채우지 않고 오늘 것만 해요.`;
  else if (today) why = `${t(today.today)} ${pick.chosen ? t`직접 고른 곳이에요.` : pick.start ? t`여기부터 해요.` : pick.fresh ? t`처음 하는 곳이에요.` : pick.oldest ? t`가장 오래 쉰 곳이에요.` : t`신경 쓰는 곳이에요.`}`;
  return { ...common, kind: 'daily', protocol, title: t(!exercises.length ? '오늘은 재기만' : load.level === 'light' ? '오늘은 가볍게' : '오늘 운동'), why: why ? [why] : [], exercises, group: today?.id ?? null, focus: today?.id ?? null,
    minutes: Math.round(exercises.reduce((n, e) => n + e.seconds, 0) / 60), measure: times, measureMinutes: times.pre + times.post };
}

/** Rules during exercise. before: pain at the start of the session, now: what was just entered. */
export function painDecision({ before = 0, now }) {
  if (now >= 7) return { action: 'stop', after: '많이 아파서 오늘은 일찍 끝냈어요.' };
  return { action: now - before >= 2 || now >= 5 ? 'skip' : 'go' };
}

/** What stops a visit at once, the most urgent first. now: what to do, shown as soon as one is chosen. */
export const RED_FLAGS = Object.freeze([
  { id: 'chest', text: '가슴이 아프거나 조여요', now: '앉아서 쉬세요. 가라앉지 않으면 119에 전화하세요.' },
  { id: 'breath', text: '갑자기 숨이 차요', now: '앉아서 쉬세요. 가라앉지 않으면 119에 전화하세요.' },
  { id: 'sudden', first: true, text: '갑자기 한쪽 힘이 빠지거나 말이 어눌해요', now: '금방 나아졌더라도 지금 119에 전화하세요.' },
  { id: 'saddle', first: true, text: '사타구니가 둔하거나 대소변이 조절되지 않아요', now: '지금 응급실로 가세요.' },
  { id: 'dizzy', text: '어지럽거나 식은땀이 나요', now: '바로 앉거나 누우세요. 정신이 흐려지면 119에 전화하세요.' },
  { id: 'numbness', text: '저리거나 감각이 둔해요', now: '오늘은 여기까지 하세요. 계속되면 병원에 가 보세요.' },
  { id: 'weakness', text: '팔이나 다리에 힘이 빠져요', now: '오늘은 쉬세요. 나아지지 않으면 미루지 말고 병원에 가세요.' },
  { id: 'sharp', text: '찌르는 듯 아파요', now: '그 동작은 멈추세요. 내일도 아프면 그 동작을 빼세요.' },
]);
