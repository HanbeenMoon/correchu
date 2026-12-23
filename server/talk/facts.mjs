// What may be said about this person: computed by rules from the stored records. No landmarks, no notes, no file names, no dates.
import { EXERCISE, EXERCISES, GEAR } from '../../shared/exercises.mjs';
import { cleanGoals } from '../../shared/goals.mjs';
import { t } from '../../shared/i18n.mjs';
import { STEADY_DAYS, beforeAfter, compareToBaseline, recordsUpTo } from '../../shared/insight.mjs';
import { METRICS } from '../../shared/metric-defs.mjs';
import { CARE, DEFAULT_GEAR, DEFAULT_LENGTH, FOCUS, LENGTHS, MEASURES, brokenOff, dayNumber } from '../../shared/plan.mjs';
import { feltToday, todaysPlan } from '../../shared/today.mjs';
import { areasIn, josa, movesNamed, plainly, suggests } from './library.mjs';

export const CARE_NAMES = Object.freeze({ neck: '목과 어깨', back: '등과 가슴', core: '배와 허리', hip: '엉덩이와 다리', breath: '숨' });
const LEVELS = ['쉽게', '어렵게'], MEASURE_NAMES = { glance: '4초만', short: '짧게', daily: '자세히' };
const TOLD = Object.entries(METRICS).filter(([, d]) => d.tier !== 'C').map(([key]) => key), VISITS = 4, VALUES = 8;
const levelOf = (config) => Math.min(LEVELS.length, config.level ?? 1), name = (id) => t(EXERCISE[id].name), number = Number.isFinite, ORDER = { A: 0, B: 1 };

const localDate = (at) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;

function visitOf(doc, date, reactions) {
  const all = doc.summary?.exercises ?? [], ids = (list) => [...new Set(list.map((e) => e.exerciseId))].filter((id) => EXERCISE[id]), done = ids(all);
  const skipped = [...new Set((doc.events ?? []).filter((e) => e.type === 'skip').map((e) => e.detail))].filter((id) => EXERCISE[id] && !done.includes(id));
  return {
    id: doc.id, days: dayNumber(date) - dayNumber(doc.date), done, skipped, stopped: brokenOff(all).filter((id) => EXERCISE[id]), minutes: doc.summary?.durationMin ?? null,
    before: doc.summary?.scores?.pre?.pain ?? null, after: doc.summary?.scores?.post?.pain ?? null, flagged: Boolean(doc.summary?.flags?.some((f) => f.startsWith('redflag'))),
    next: reactions.find((r) => r.forSession === doc.id) ?? null,
  };
}

/** Everything the answers need, read once for each question. */
export async function readPerson(store, now = new Date()) {
  const [{ documents: sessions }, { documents: reactions }, config] = await Promise.all([store.list('sessions'), store.list('reactions'), store.config()]), date = localDate(now);
  const { plan } = todaysPlan({ date, sessions, reactions, config, pre: feltToday(sessions, date) });
  const values = TOLD.flatMap((key) => { const c = compareToBaseline(sessions, key); return c ? [{ key, ...c, days: dayNumber(date) - dayNumber(c.date) }] : []; })
    .sort((a, b) => beyond(b) - beyond(a) || ORDER[METRICS[a.key].tier] - ORDER[METRICS[b.key].tier]);
  return { date, sessions, reactions, config, plan, values, visits: sessions.map((s) => visitOf(s, date, reactions)).filter((v) => v.done.length).reverse() };
}
const beyond = (v) => v.q === 'ok' && (v.change === 'more' || v.change === 'less');

// ---- in words -------------------------------------------------------------------------------------------------------
const ago = (days) => (days <= 0 ? t`오늘` : days === 1 ? t`어제` : t`${days}일 전`);
/** Which way a value went, seen from the person. */
function wayOf(key, up) {
  if (!METRICS[key].signed || /^sl_/.test(key)) return up ? t`더 큰 쪽으로` : t`더 작은 쪽으로`;
  if (/forward/.test(key)) return up ? t`앞쪽으로` : t`뒤쪽으로`;
  if (/knee/.test(key)) return up ? t`안쪽으로` : t`바깥쪽으로`;
  return up ? t`오른쪽으로` : t`왼쪽으로`;
}
function standing(v) {
  if (v.isBase) return t`아직 평소를 모으는 중이에요`;
  if (v.q === 'low') return t`또렷이 재지 못해 참고만 해요`;
  if (!beyond(v)) return t`평소 흔들리는 폭 안이에요`;
  return v.steady ? t`평소 폭을 ${wayOf(v.key, v.delta > 0)} 벗어났고, ${STEADY_DAYS}번 넘게 이어졌어요` : t`평소 폭을 ${wayOf(v.key, v.delta > 0)} 벗어났어요`;
}
const valueText = (v) => t`${t(METRICS[v.key].label)}: ${standing(v)}.`;
const names = (ids, most = 4) => ids.slice(0, most).map(name).join(', ') + (ids.length > most ? ' ' + t`외 ${ids.length - most}가지` : '');
const felt = (next) => (!next ? '' : next.numb || next.weak ? t`다음 날 저리거나 힘이 빠졌다고 답했어요.` : next.worse === 'worse' ? t`다음 날 더 불편했다고 답했어요.` : next.worse === 'better' ? t`다음 날 몸이 편해졌다고 답했어요.` : next.worse === 'same' ? t`다음 날 비슷하다고 답했어요.` : '');
const pains = (v) => (number(v.before) && number(v.after) ? t`불편함은 10점 가운데 운동 전 ${v.before}점, 운동 후 ${v.after}점이라고 답했어요.` : number(v.before) ? t`운동 전 불편함은 10점 가운데 ${v.before}점이라고 답했어요.` : '');
const visitText = (v) => [t`${ago(v.days)}: ${names(v.done, 6)}.`, v.skipped.length ? t`건너뛴 동작은 ${names(v.skipped)}.` : '', v.stopped.length ? t`중간에 멈춘 동작은 ${names(v.stopped)}.` : '', pains(v), felt(v.next)].filter(Boolean).join(' ');
const often = (person, days) => new Set(person.visits.filter((v) => v.days < days).map((v) => v.days)).size;
const todayText = ({ plan }) => (plan.exercises.length ? t`${plan.title}: ${names(plan.exercises.map((x) => x.id), 9)}. ${plan.exercises.length}가지 동작, ${plan.minutes}분.` : `${plan.title}.`) + (plan.why[0] ? ' ' + plan.why[0] : '');

/** The lines the model gets. */
export function factLines(person) {
  const { config, plan, visits, values } = person, care = (config.care ?? []).filter((c) => CARE_NAMES[c]).map((c) => t(CARE_NAMES[c])), goals = cleanGoals(config.goals), may = suggests(config), left = EXERCISES.map((e) => e.id).filter((id) => !may(id));
  return [
    `오늘의 계획: ${todayText(person)}`, plan.load.why.length > 1 ? `가볍게 하는 까닭: ${plan.load.why.map((w) => t(w)).join(' ')}` : '',
    visits.length ? `운동한 날: 최근 7일 동안 ${often(person, 7)}일, 최근 28일 동안 ${often(person, 28)}일.` : '아직 운동한 기록이 없음.',
    ...visits.slice(0, VISITS).map((v) => `지난 운동. ${visitText(v)}`),
    ...(values.length ? values.slice(0, VALUES).map((v) => `잰 값. ${valueText(v)}`) : ['아직 카메라로 잰 값이 없음.']),
    `설정: 하루 ${config.length ?? DEFAULT_LENGTH}분, 난이도 ${LEVELS[levelOf(config) - 1]}, 재는 정도 ${MEASURE_NAMES[config.measure ?? 'glance']}, 돌볼 곳 ${care.join(', ') || '없음'}, 가진 것 ${(config.gear ?? DEFAULT_GEAR).map((g) => t(GEAR[g])).join(', ') || '없음'}.`,
    left.length ? `이 사람에게 권하지 않는 동작: ${names(left, left.length)}.` : '',
    goals.length ? `되찾고 싶은 동작(본인이 적은 말): ${goals.join(', ')}.` : '',
  ].filter(Boolean);
}

// ---- changes of the plan --------------------------------------------------------------------------------------------
/** Every change that would really change something, as { key, value }. '+' adds, '-' takes away. */
export function changesFor(config) {
  const several = (key, ids, has) => ids.map((id) => ({ key, value: (has.includes(id) ? '-' : '+') + id }));
  const one = (key, ids, now) => ids.filter((v) => v !== now).map((value) => ({ key, value }));
  return [...several('care', CARE, config.care ?? []), ...several('gear', Object.keys(GEAR), config.gear ?? DEFAULT_GEAR),
    ...one('length', Object.keys(LENGTHS).map(Number), Number(config.length ?? DEFAULT_LENGTH)), ...one('level', [1, 2], levelOf(config)), ...one('measure', MEASURES, config.measure ?? 'glance')];
}

// ---- answers by rule ------------------------------------------------------------------------------------------------
const page = (id) => ({ kind: 'page', id }), move = (id) => ({ kind: 'move', id }), metric = (id) => ({ kind: 'metric', id });
const VALUE_AREAS = { jaw: /^(?:jaw|mouth|fp)_/, neck: /^(?:neck|head)_/, shoulder: /shoulder/, lowerBack: /^(?:trunk|bp_waist)/, upperBack: /^(?:trunk|bp_|atr_)/, chest: /^b[dr]_/, ribs: /^b[dr]_/, hip: /pelvis|sq_shift/, knee: /knee/, foot: /^(?:sl|hr)_/, thigh: /^sq_/ };

/** A question about the person's own days or values, answered from the records; null when it is about something else. */
export function personalAnswer(question, person) {
  const { visits, values, plan } = person, asks = (pattern) => pattern.test(question);
  if (asks(/몇\s*(?:번|일|회).{0,8}했|얼마나 (?:자주 )?했|며칠.{0,6}했|꾸준|how (?:often|many (?:times|days)).{0,16}(?:did|have) i/i)) {
    return { say: visits.length ? t`최근 7일 동안 ${often(person, 7)}일, 최근 4주 동안 ${often(person, 28)}일 운동했어요.` : t`아직 운동한 기록이 없어요.`, show: [page(visits.length ? 'body' : 'today')] };
  }
  if (asks(/(?:내가|나는|제가|자꾸|자주|지난).{0,10}(?:건너뛰|건너뛴|멈춘|빼먹)|\b(?:did|do|have) i .{0,16}(?:skip|stop)/i)) {
    const times = new Map(); for (const v of visits) for (const id of [...v.skipped, ...v.stopped]) times.set(id, (times.get(id) ?? 0) + 1);
    const most = [...times].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { say: most.length ? t`건너뛰거나 중간에 멈춘 동작이에요. ${most.map(([id, n]) => t`${name(id)} ${n}번`).join(', ')}.` : t`건너뛰거나 멈춘 동작이 없어요.`, show: most.map(([id]) => move(id)) };
  }
  if (asks(/지난번|저번|지난 ?운동|마지막|어제|최근에 (?:뭐|무슨|한)|last (?:time|visit|workout)|yesterday/i) && !asks(/어떻게 해요|숫자|값/)) {
    const v = visits[0]; if (!v) return { say: t`아직 운동한 기록이 없어요. 한 번 하고 나면 여기서 물어볼 수 있어요.`, show: [page('today')] };
    return { say: visitText(v), show: [{ kind: 'page', id: 'result', session: v.id }, ...v.done.slice(0, 2).map(move)] };
  }
  if (asks(/(?:값|숫자|기울기|치우|비대칭|기록|수치|자세(?!히|하|한)).{0,14}(?:어때|어떤|변|달라|그대로|몇|좋아|나아|알려|비교)|(?:변했|달라졌|달라진|좋아졌|나아졌)|(?:내|나의|제)\s.{0,10}어때|(?:my|the) .{0,20}(?:value|reading|number|posture)|changed/i) && !asks(/얼마나 하면|언제|왜/)) {
    const areas = areasIn(question), of = areas.length ? values.filter((v) => areas.some((a) => VALUE_AREAS[a]?.test(v.key))) : values, best = of.slice(0, areas.length ? 2 : 3);
    if (!values.length || !best.length) return { say: areas.length ? t`그곳을 잰 값이 아직 없어요. 운동 전과 후에 카메라로 재면 여기서 볼 수 있어요.` : t`아직 잰 값이 없어요. 운동 전과 후에 카메라로 재면 여기서 볼 수 있어요.`, show: [page('body')] };
    const none = !areas.length && !of.some(beyond);
    return { say: none ? t`지금까지 잰 값은 모두 평소 흔들리는 폭 안이거나 아직 모으는 중이에요.` : best.map(valueText).join(' '), show: best.map((v) => metric(v.key)) };
  }
  if (asks(/오늘.{0,12}(?:뭐|뭘|무슨|어떤|운동|할|해|왜)|왜.{0,12}오늘|today/i) && !movesNamed(question).length && !asks(/바꾸|바꿔|정해|정하/)) {
    const why = asks(/왜|why/i), main = FOCUS.find((f) => f.id === plan.focus)?.exercises ?? [], rest = plan.exercises.map((x) => x.id).filter((id) => !/^(?:breath|tall)/.test(id));
    const reason = plan.load.why.length ? plan.load.why.map((w) => t(w)).join(' ') : [plan.why[0], t`오래 쉰 곳이 먼저 나오고, 돌볼 곳으로 고른 곳은 더 자주 나와요.`].filter(Boolean).join(' ');
    return { exact: why, say: why ? reason : todayText(person), show: [...rest.filter((id) => main.includes(id)), ...rest.filter((id) => !main.includes(id))].slice(0, why ? 1 : 2).map(move).concat(page('today')) };
  }
  return null;
}

const MORE = /더|추가|넣어|돌보|돌봐|신경|집중|많이|위주|늘려|\b(?:more|add|focus)\b/i, LESS = /빼|그만|줄여|줄이|덜|안 할|안 하|\b(?:less|remove|drop)\b/i, WISH = /싶|해 ?줘|해주|바꿔|바꾸|하자|할래|할게|주세요|원해|부탁|밖에|분만|늘려|줄여|빼|넣어|추가|래요?[.?!]*$|\b(?:want|only|please|change|make|set|add|remove)\b/i;
const OWNED = /있어|있는데|샀|생겼|장만|구했|\b(?:have|got|bought)\b/i, MISSING = /없어|없는데|없다|버렸|잃어|\b(?:no|don't have|lost)\b/i;
const MINUTES = [[10, /(?<!\d)10\s*분|(?<![이삼])십\s*분|\b10 min/i], [15, /15\s*분|십오\s*분|\b15 min/i], [20, /20\s*분|이십\s*분|\b20 min/i], [30, /30\s*분|삼십\s*분|반 ?시간|\b30 min/i]];
const CARE_OF = { jaw: 'neck', neck: 'neck', shoulder: 'neck', chest: 'back', upperBack: 'back', ribs: 'back', belly: 'core', lowerBack: 'core', hip: 'hip', thigh: 'hip', knee: 'hip', foot: 'hip' };

/** The change a wish asks for, or null; { key, end } when it is as short, long, easy or hard as it gets. gearWords: how the things are called.
 * here: the question is about one movement, so easier means that one. */
export function wishedChange(asked, config, gearWords, here = false) {
  const question = plainly(asked);
  const open = changesFor(config), find = (key, value) => open.find((c) => c.key === key && c.value === value) ?? null, now = Number(config.length ?? DEFAULT_LENGTH), steps = Object.keys(LENGTHS).map(Number), step = (key, value, end) => find(key, value) ?? { key, end };
  const thing = Object.keys(gearWords).find((g) => gearWords[g].test(question));
  if (thing && !/운동|동작|\?$/.test(question)) { const own = MISSING.test(question) ? '-' : OWNED.test(question) ? '+' : null; if (own) return find('gear', own + thing); }
  if (!WISH.test(question)) return /시간이? ?(?:없|부족|모자)|바빠|no time/i.test(question) ? step('length', steps.findLast((m) => m < now), 'low') : null;
  if (/재는|재고|재면|재 ?줘|측정|measur/i.test(question)) { const how = /자세히|꼼꼼|detail/i.test(question) ? 'daily' : /4초|빨리|빠르|금방|quick/i.test(question) ? 'glance' : /짧게|short/i.test(question) ? 'short' : null; if (how) return find('measure', how); }
  const minutes = MINUTES.find(([, p]) => p.test(question))?.[0];
  if (minutes) return find('length', minutes);
  if (/짧게|시간.{0,6}(?:줄|없)|shorter/i.test(question)) return step('length', steps.findLast((m) => m < now), 'low');
  if (/(?:길게|오래)|시간.{0,6}늘|longer/i.test(question)) return step('length', steps.find((m) => m > now), 'high');
  const area = areasIn(question)[0], care = area ? CARE_OF[area] : /숨|호흡|breath/i.test(question) ? 'breath' : null;
  if (care) return LESS.test(question) ? find('care', '-' + care) : MORE.test(question) ? find('care', '+' + care) : null;
  if (here) return null;
  const level = levelOf(config);
  return /쉽게|쉬운|살살|가볍게|easier/i.test(question) ? step('level', level - 1, 'low') : /어렵게|어려운|세게|강하게|힘들게|harder/i.test(question) ? step('level', level + 1, 'high') : null;
}
/** Nothing left to change that way: what there is instead, and where. */
export const endSay = ({ key, end }) => ({
  length: { low: { say: t`10분이 가장 짧아요. 시간이 없으면 운동에서 동작 하나만 해 봐도 돼요.`, at: 'moves' }, high: { say: t`30분이 가장 길어요. 더 하고 싶으면 끝나고 한 번 더 할 수 있어요.`, at: 'today' } },
  level: { low: { say: t`이미 쉬운 동작만 나와요. 힘든 동작이 있으면 오늘 화면에서 빼세요.`, at: 'today' }, high: { say: t`이미 어려운 동작까지 모두 나와요. 동작 화면의 '더 어렵게'도 따라 해 보세요.`, at: 'moves' } },
})[key][end];
/** What is said with the button of a change when nobody else says it. */
export function changeSay({ key, value }) {
  const id = String(value).slice(1), add = String(value)[0] === '+';
  if (key === 'care') { const area = t(CARE_NAMES[id]); return add ? t`${area}${josa(area, '을', '를')} 돌볼 곳에 넣으면 그 동작이 더 자주 나와요.` : t`${area}${josa(area, '을', '를')} 돌볼 곳에서 빼면 그 동작이 덜 자주 나와요.`; }
  if (key === 'gear') { const thing = t(GEAR[id]); return add ? t`${thing}${josa(thing, '을', '를')} 가진 것에 넣으면 그것을 쓰는 동작도 나와요.` : t`${thing}${josa(thing, '을', '를')} 가진 것에서 빼면 그것을 쓰는 동작은 나오지 않아요.`; }
  if (key === 'length') return t`재는 시간까지 ${value}분에 맞춰 오늘 운동을 다시 골라요.`;
  if (key === 'level') return [t`쉬운 동작만 골라 드려요.`, t`어려운 동작까지 모두 골라 드려요.`][value - 1];
  return { glance: t`운동 전과 후에 4초만 재요.`, short: t`짧게 재면 몇 가지 값을 더 볼 수 있어요.`, daily: t`자세히 재면 시간이 더 걸리지만 여러 값을 볼 수 있어요.` }[value];
}

// ---- one visit, before and after ------------------------------------------------------------------------------------
/** Two to four sentences about one visit. */
export function visitAnswer(doc, person) {
  const v = visitOf(doc, person.date, person.reactions), caps = (doc.captures ?? []).filter((c) => /^static_(?:front|back)$/.test(c.stepId) && c.quality?.level === 'ok');
  // One view alone marks its values as weak because the camera may stand crooked; within one visit that falls out of the difference.
  const views = (phase) => [...new Set(caps.filter((c) => c.phase === phase).map((c) => c.stepId))].sort().join(), alike = views('pre') !== '' && views('pre') === views('post') && !(doc.events ?? []).some((e) => e.type === 'camera_moved');
  const rows = beforeAfter(doc, recordsUpTo(person.sessions, doc), METRICS).filter((r) => r.tier === 'A' && (!r.low || (alike && METRICS[r.key].group === '서기'))), moved = rows.filter((r) => r.change === 'more' || r.change === 'less').slice(0, 2);
  const lines = [
    v.done.length ? t`${v.done.length}가지 동작을 했어요.` + (v.stopped.length ? ' ' + t`${names(v.stopped, 2)}${josa(names(v.stopped, 2), '은', '는')} 중간에 멈췄어요.` : '') : t`운동 없이 재기만 했어요.`,
    pains(v),
    moved.length ? moved.map((r) => t`${t(METRICS[r.key].label)}${josa(t(METRICS[r.key].label), '이', '가')} ${wayOf(r.key, r.delta > 0)} 오차보다 크게 움직였어요.`).join(' ')
      : rows.length ? t`카메라로 잰 값의 전후 차이는 잴 때마다 생기는 폭 안이에요.` : t`전과 후를 견줄 만큼 또렷이 잰 값은 없어요.`,
  ].filter(Boolean);
  return { say: lines.join(' '), lines: [`한 동작 ${v.done.length}가지: ${v.done.map(name).join(', ')}.`, `중간에 멈춘 동작: ${v.stopped.map(name).join(', ') || '없음'}.`, ...lines.slice(1)], show: (moved.length ? moved : rows.slice(0, 1)).map((r) => ({ ...metric(r.key), value: r.post })) };
}
