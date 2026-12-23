// Small numeric helpers used by every metric. Angles in degrees.

export const DEG = 180 / Math.PI;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mid = (a, b) => ({ X: (a.X + b.X) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v ?? 1, b.v ?? 1) });
export const dist = (a, b) => Math.hypot(a.X - b.X, a.y - b.y);

/**
 * Tilt of the line between a left and a right point. Positive: the right point is lower.
 * Uses |dX|, so the result never jumps by 180 degrees when the person turns around (the bug of the first prototypes).
 */
export const tiltLR = (left, right) => Math.atan2(right.y - left.y, Math.abs(right.X - left.X)) * DEG;

/** Angle of the segment lower -> upper against the vertical. Positive: the upper point lies towards the person's right. */
export const leanFromVertical = (lower, upper) => Math.atan2(upper.X - lower.X, lower.y - upper.y) * DEG;

/** Inner angle at b. */
export function angleAt(a, b, c) {
  const ux = a.X - b.X, uy = a.y - b.y, vx = c.X - b.X, vy = c.y - b.y;
  return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * DEG;
}

export const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
export function sd(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}
export function quantile(xs, q) {
  if (!xs.length) return null;
  const a = [...xs].sort((p, r) => p - r), k = (a.length - 1) * q, i = Math.floor(k);
  return i + 1 < a.length ? a[i] + (k - i) * (a[i + 1] - a[i]) : a[i];
}
export const median = (xs) => quantile(xs, 0.5);

/** Mean after dropping values further than 3 robust SDs from the median. */
export function robustMean(xs) {
  if (xs.length < 5) return mean(xs);
  const m = median(xs), mad = median(xs.map((x) => Math.abs(x - m))) * 1.4826;
  if (!(mad > 0)) return m;
  const keep = xs.filter((x) => Math.abs(x - m) <= 3 * mad);
  return mean(keep);
}

/** The value with the largest magnitude, taken as a high quantile so one bad frame cannot set it. Keeps the sign. */
export function signedPeak(xs, q = 0.95) {
  if (!xs.length) return null;
  const hi = quantile(xs, q), lo = quantile(xs, 1 - q);
  return Math.abs(hi) >= Math.abs(lo) ? hi : lo;
}

/** Zero-phase moving average over a time window, for irregularly sampled series. */
export function smooth(ts, xs, windowMs) {
  const out = new Array(xs.length), half = windowMs / 2;
  let lo = 0, hi = 0, sum = 0, n = 0;
  for (let i = 0; i < xs.length; i++) {
    while (hi < xs.length && ts[hi] <= ts[i] + half) { sum += xs[hi]; n++; hi++; }
    while (ts[lo] < ts[i] - half) { sum -= xs[lo]; n--; lo++; }
    out[i] = sum / n;
  }
  return out;
}

/** Linear resampling to a fixed step. Returns {ts, xs}. */
export function resample(ts, xs, stepMs) {
  const oT = [], oX = [];
  if (ts.length < 2) return { ts: oT, xs: oX };
  let j = 0;
  for (let t = ts[0]; t <= ts[ts.length - 1]; t += stepMs) {
    while (j < ts.length - 2 && ts[j + 1] < t) j++;
    const span = ts[j + 1] - ts[j] || 1, f = clamp((t - ts[j]) / span, 0, 1);
    oT.push(t);
    oX.push(xs[j] + f * (xs[j + 1] - xs[j]));
  }
  return { ts: oT, xs: oX };
}

/** One-euro filter: steady when still, quick when moving. Used for live coaching values. */
export function oneEuro({ minCutoff = 1.2, beta = 0.03, dCutoff = 1 } = {}) {
  let x = null, dx = 0, t = null;
  const a = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
  return (value, tMs) => {
    if (x === null || t === null || tMs - t > 1000) { x = value; dx = 0; t = tMs; return x; }
    const dt = Math.max((tMs - t) / 1000, 1e-3);
    t = tMs;
    const d = (value - x) / dt;
    dx += a(dCutoff, dt) * (d - dx);
    x += a(minCutoff + beta * Math.abs(dx), dt) * (value - x);
    return x;
  };
}
