// What the Health record says over the years: for each kind the middle day of the last four weeks, against every four weeks of the year before.
// This describes one person's own past. It is no test of significance, and it cannot say why something changed.
import { addDays } from './plan.mjs';
import { median } from './stats.mjs';

/** Walking values: Apple's own check against a pressure mat, "Measuring Walking Quality Through iPhone Mobility Metrics", May 2022.
 *  scale: from what is stored to what is shown. min: days a week, a month and four weeks need before they count.
 *  least: how much a chart shows at least, about twice what one reading sways by itself, so that swaying does not look like a change. */
const DAILY = { week: 2, month: 5, block: 5 }, RARE = { week: 1, month: 1, block: 1 };
export const HEALTH = {
  asym: { label: '좌우가 어긋난 걸음', unit: '%', digits: 1, least: 10, how: '걷는 동안 한쪽 발이 다른 쪽보다 빠르거나 느린 걸음이 잡힌 시간의 비율이에요. 어느 쪽인지, 얼마나 심한지는 나오지 않아요. 애플이 확인할 때 고르지 않은 걸음의 열에 넷은 놓쳤으니, 낮아도 고르게 걷는다는 뜻은 아니에요. 누구에게나 맞는 값인지는 몰라요.' },
  dbl: { label: '두 발이 함께 닿는 시간', unit: '%', digits: 1, least: 6, how: '한 걸음 동안 두 발이 모두 땅에 닿아 있는 비율이에요. 보통 20에서 40% 사이예요. 걷는 값 가운데 가장 덜 정확해서, 한 번 잰 값은 3%쯤 그냥 흔들려요.' },
  speed: { label: '걷는 빠르기', unit: 'km/h', digits: 1, scale: 3.6, least: 1, how: '평평한 길을 꾸준히 걸을 때의 빠르기예요. 건강 앱에 적은 키로 계산하니 키가 맞아야 해요. 한 번 잰 값은 0.5km/h쯤 그냥 흔들려요.' },
  stepLen: { label: '걸음 길이', unit: 'cm', digits: 0, least: 14, how: '키와 걸음 박자로 계산한 값이에요. 한 번 잰 값은 7cm쯤 그냥 흔들려요.' },
  steady: { label: '보행 안정성', unit: '%', digits: 0, least: 20, how: '넘어질 위험을 보려고 애플이 걷는 값들을 모아 매긴 점수예요. 일주일에 한 번쯤 나와요.', min: RARE },
  steps: { label: '걸음 수', unit: '보', digits: 0, fromZero: true, how: '하루 걸음이에요. 아이폰과 시계가 같은 걸음을 세기 때문에, 한 시간마다 더 많이 센 기기의 것만 더해요. 아이폰도 시계도 없이 걸은 것은 빠져요.' },
  sleepH: { label: '잔 시간', unit: '시간', digits: 1, least: 3, how: '저녁 6시부터 다음 날 저녁 6시까지 깬 잠을 그날 것으로 묶어요. 낮잠도 들어가요. 잠든 시간이 없으면 침대에 있던 시간을 써요.' },
  weight: { label: '몸무게', unit: 'kg', digits: 1, least: 4, how: '건강 앱에 적힌 그날의 첫 몸무게예요.', min: RARE },
};

const fixed = (key, v) => Number(v.toFixed(HEALTH[key].digits));
export const healthValue = (key, v) => fixed(key, v).toLocaleString('en-US', { minimumFractionDigits: HEALTH[key].digits }) + HEALTH[key].unit;
const min = (key) => HEALTH[key].min ?? DAILY;
const values = (doc, key) => (doc?.days ?? []).filter((d) => Number.isFinite(d[key])).map((d) => ({ date: d.date, v: d[key] * (HEALTH[key].scale ?? 1) }));
const middle = (points) => median(points.map((p) => p.v));

export const BLOCK = 28, BLOCKS = 13, ENOUGH = 6; // four weeks, a year of them, and how many of them make a comparison
/** The days that are compared, counted back from the last day of the record: [from, to] of the last four weeks and of the year before them. */
export const healthSpan = (doc) => { const recent = addDays(doc.to, 1 - BLOCK), end = addDays(recent, -1); return { recent: [recent, doc.to], year: [addDays(end, 1 - BLOCK * BLOCKS), end] }; };
/** { recent, n, range: [least, most] | null, blocks, word: 'more' | 'less' | 'inside' | null, last } in shown units, or null when this kind never came. */
export function healthTrend(doc, key) {
  const all = values(doc, key); if (!all.length) return null;
  const block = (i) => { const to = addDays(doc.to, -BLOCK * i), from = addDays(to, 1 - BLOCK), inside = all.filter((p) => p.date >= from && p.date <= to); return inside.length >= min(key).block ? { v: fixed(key, middle(inside)), n: inside.length } : null; };
  const now = block(0), past = Array.from({ length: BLOCKS }, (_, i) => block(i + 1)).filter(Boolean).map((b) => b.v), last = all.at(-1);
  const range = past.length >= ENOUGH ? [Math.min(...past), Math.max(...past)] : null, recent = now?.v ?? null;
  return { recent, n: now?.n ?? 0, range, blocks: past.length, word: recent === null || !range ? null : recent > range[1] ? 'more' : recent < range[0] ? 'less' : 'inside', last: { date: last.date, v: fixed(key, last.v) } };
}

/** The middle day of every week of the last year, counted back from the last day, or of every calendar month there is. joined: the one before it is there too. */
export function healthPoints(doc, key, by) {
  const all = values(doc, key), groups = new Map(); if (!all.length) return [];
  const last = Date.parse(doc.to), place = by === 'week' ? (date) => -Math.floor((last - Date.parse(date)) / 6048e5) : (date) => +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1;
  for (const p of all) { const at = place(p.date); if (by !== 'week' || at > -52) groups.set(at, [...(groups.get(at) ?? []), p]); }
  const out = [...groups].filter(([, g]) => g.length >= min(key)[by]).map(([at, g]) => {
    const from = by === 'week' ? addDays(doc.to, at * 7 - 6) : `${String(Math.floor(at / 12)).padStart(4, '0')}-${String(at % 12 + 1).padStart(2, '0')}-01`, end = by === 'week' ? addDays(from, 6) : addDays(addDays(from, 31).slice(0, 8) + '01', -1);
    return { at, from, to: end > doc.to ? doc.to : end, v: fixed(key, middle(g)), n: g.length };
  });
  return out.map(({ at, ...p }, i) => ({ ...p, joined: i > 0 && out[i - 1].at === at - 1 }));
}
