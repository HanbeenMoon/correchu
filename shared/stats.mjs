import { METRICS } from './metric-defs.mjs';

export const DAY_MS = 86_400_000;
export const mean = (values = []) => {
  const finite = (values ?? []).filter(Number.isFinite);
  return finite.length ? finite.reduce((sum, value) => sum + value / finite.length, 0) : null;
};

export function sd(values = []) {
  const finite = (values ?? []).filter(Number.isFinite);
  if (finite.length < 2) return null;
  const center = mean(finite);
  return Math.sqrt(finite.reduce((sum, value) => sum + (value - center) ** 2, 0) / (finite.length - 1));
}

export function quantile(values, p) {
  const sorted = (values ?? []).filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length || !(p >= 0 && p <= 1)) return null;
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
}

export const median = (values) => quantile(values, 0.5);

export function pooledSem(groups = []) {
  let df = 0;
  let sumSquares = 0;
  for (const group of groups ?? []) {
    if (!Array.isArray(group)) continue;
    const values = group.filter(Number.isFinite);
    if (values.length < 2) continue;
    const center = mean(values);
    df += values.length - 1;
    sumSquares += values.reduce((sum, value) => sum + (value - center) ** 2, 0);
  }
  return { sem: df ? Math.sqrt(sumSquares / df) : null, df };
}

export const mdc95 = (sem, k = 1) => Number.isFinite(sem) && sem >= 0 && Number.isFinite(k) && k > 0
  ? 1.96 * Math.SQRT2 * sem / Math.sqrt(k) : null;

/** An error from few numbers may be too small by luck, so it is taken at its upper 80% limit. Identical repeats say the numbers are coarse, not that the error is zero. */
function widened({ sem, df }) {
  if (df < 6 || !(sem > 0)) return null;
  // Wilson–Hilferty approximation to the lower 20% chi-square quantile.
  const chi = df * (1 - 2 / (9 * df) - 0.8416212336 * Math.sqrt(2 / (9 * df))) ** 3;
  return sem * Math.sqrt(df / chi);
}

/** The first well tracked value of each day, one single measurement each. */
function firstOfDay(sessions, key) {
  const days = new Map();
  for (const session of [...(sessions ?? [])].filter((item) => item?.date).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0))) {
    if (days.has(session.date)) continue;
    const m = ['pre', 'single'].map((phase) => session.summary?.metrics?.[phase]?.[key]).find((x) => Number.isFinite(x?.v));
    if (m && m.q !== 'bad' && m.q !== 'low') days.set(session.date, session.summary.repeats?.[key]?.[0] ?? m.v);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

const NEAR_DAYS = 3; // further apart the body itself may have changed

/**
 * Spread from one measured day to the next, from the squared steps between neighbouring days (mean square successive
 * difference, von Neumann 1941). A slow real change hardly enters, because a day is compared only with the one before it.
 */
export function dayToDaySem(sessions, key) {
  const days = firstOfDay(sessions, key);
  let steps = 0, chained = 0, sum = 0, before = false;
  for (let i = 1; i < days.length; i += 1) {
    const near = Date.parse(days[i][0]) - Date.parse(days[i - 1][0]) <= NEAR_DAYS * DAY_MS;
    if (near) { steps += 1; sum += (days[i][1] - days[i - 1][1]) ** 2; if (before) chained += 1; }
    before = near;
  }
  // Neighbouring steps share a day, so they count for less than as many separate pairs.
  return { sem: steps ? Math.sqrt(sum / (2 * steps)) : null, df: steps ? (2 * steps ** 2) / (2 * steps + chained) : 0 };
}

/**
 * How much a value moves when nothing has changed. Two different questions, two errors:
 * sameDay   before against after in one session: the spread of repeats on one day. While there are too few repeats, the spread from day to day
 *           stands in for it: it contains the same-day spread and more, so it can only be too careful.
 * otherwise one day against another: camera put back, clothes, time of day and the body's own ups and downs come on top. It needs about
 *           ten days in a row; until then the careful provisional limit stays, and shaky repeats can only widen it.
 */
export function personalError(sessions, key, { sameDay = false } = {}) {
  const mdc0 = METRICS[key]?.mdc0 ?? null, floor = (mdc0 ?? 0) / 3;
  const within = pooledSem((sessions ?? []).map((session) => session?.summary?.repeats?.[key])), between = dayToDaySem(sessions, key);
  const one = widened(within), two = widened(between);
  const personal = (sem, df) => ({ sem, df, mdc: Math.max(mdc95(sem), floor), source: 'personal' });
  if (sameDay && one !== null) return personal(one, within.df);
  if (two !== null) return one !== null && one > two ? personal(one, within.df) : personal(two, between.df);
  return { sem: null, df: sameDay ? within.df : between.df, mdc: one === null || mdc0 === null ? mdc0 : Math.max(mdc0, mdc95(one)), source: 'provisional' };
}

export function classifyChange(delta, mdc) {
  if (!Number.isFinite(delta) || !Number.isFinite(mdc) || mdc < 0) return null;
  if (delta === 0 || Math.abs(delta) < mdc) return 'within';
  return delta > 0 ? 'more' : 'less';
}

export function metricValue(session, phase, key) {
  const metric = session?.summary?.metrics?.[phase]?.[key];
  return Number.isFinite(metric?.v) && metric.q !== 'bad' ? metric.v : null;
}

function points(series) {
  return (series ?? []).flatMap((row) => {
    const [x, y] = Array.isArray(row) ? row : [row?.date ?? row?.x, row?.value ?? row?.y];
    const time = typeof x === 'string' ? Date.parse(x) : x;
    return Number.isFinite(time) && Number.isFinite(y) ? [[time, y]] : [];
  }).sort((a, b) => a[0] - b[0]);
}

export function prePostEffect(sessions, key, errorSessions = sessions) {
  const mdc = personalError(errorSessions, key, { sameDay: true }).mdc;
  const effects = (sessions ?? []).flatMap((session) => {
    const pre = metricValue(session, 'pre', key);
    const post = metricValue(session, 'post', key);
    const low = ['pre', 'post'].some((phase) => session?.summary?.metrics?.[phase]?.[key]?.q === 'low');
    return pre == null || post == null ? [] : [{ id: session.id, date: session.date, pre, post, delta: post - pre, low }];
  });
  // Badly tracked pairs are for reference: they are counted, but they neither prove a change nor move the mean while there are good ones.
  const sound = effects.filter(({ low }) => !low);
  return {
    effects, mean: mean((sound.length ? sound : effects).map(({ delta }) => delta)), count: effects.length, weak: effects.length - sound.length, mdc,
    beyond: mdc == null ? null : sound.filter(({ delta }) => ['more', 'less'].includes(classifyChange(delta, mdc))).length,
  };
}

const T975 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074,
  2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];

export function linfit(series, ys) {
  const data = points(Array.isArray(ys) ? (series ?? []).map((x, i) => [x, ys[i]]) : series);
  const n = data.length;
  if (n < 3) return null;
  const xMean = mean(data.map(([x]) => x));
  const yMean = mean(data.map(([, y]) => y));
  let xx = 0;
  let xy = 0;
  for (const [x, y] of data) {
    xx += (x - xMean) ** 2;
    xy += (x - xMean) * (y - yMean);
  }
  if (!xx) return null;
  const slope = xy / xx;
  const residual = data.reduce((sum, [x, y]) => sum + ((y - yMean) - slope * (x - xMean)) ** 2, 0);
  const df = n - 2;
  const critical = T975[df] ?? (1.959964 + 2.37227 / df + 2.8225 / df ** 2);
  const margin = critical * Math.sqrt(residual / df / xx);
  return { slope, intercept: yMean - slope * xMean, ci: [slope - margin, slope + margin], n };
}
