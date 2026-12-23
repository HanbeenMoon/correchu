// Breathing summary from shoulder height and the movement of the chest on each side. Never a volume.
import { mean, median, resample, sd, smooth } from './geometry.mjs';

const STEP = 100; // ms

/** Remove slow drift of the body with a moving average. */
export function detrend(ts, xs, windowMs = 12000) {
  const base = smooth(ts, xs, windowMs);
  return xs.map((x, i) => x - base[i]);
}

/** Breathing period by autocorrelation. Returns { rate, strength }; strength near 1 means a clean rhythm. */
export function breathRate(xs, { stepMs = STEP, minRate = 4, maxRate = 40 } = {}) {
  const n = xs.length, m = mean(xs) ?? 0, a = xs.map((x) => x - m), e = a.reduce((s, x) => s + x * x, 0);
  if (n < 80 || !(e > 0)) return { rate: null, strength: 0 };
  const lo = Math.round(60000 / maxRate / stepMs), hi = Math.min(n - 20, Math.round(60000 / minRate / stepMs));
  const r = [];
  for (let k = 0; k <= hi; k++) {
    let s = 0, e1 = 0, e2 = 0;
    for (let i = 0; i + k < n; i++) { s += a[i] * a[i + k]; e1 += a[i] ** 2; e2 += a[i + k] ** 2; }
    r.push(s / Math.sqrt(e1 * e2 || 1));
  }
  // Skip the shoulder around lag 0: start after the first zero crossing.
  let k0 = r.findIndex((v) => v < 0); if (k0 < 0) return { rate: null, strength: 0 };
  k0 = Math.max(k0, lo);
  let best = -1;
  for (let k = k0; k < hi; k++) if (r[k] >= r[k - 1] && r[k] >= r[k + 1] && (best < 0 || r[k] > r[best])) best = k;
  if (best < 0) return { rate: null, strength: 0 };
  // The shortest period that is nearly as good as the best one, so a double breath is not read as one.
  for (let k = k0; k < best; k++) if (r[k] >= r[k - 1] && r[k] >= r[k + 1] && r[k] > 0.85 * r[best]) { best = k; break; }
  const p = r[best - 1], q = r[best], s = r[best + 1], off = (p - s) / (2 * (p - 2 * q + s) || 1);
  return { rate: 60000 / ((best + off) * stepMs), strength: Math.max(0, q) };
}

/** Half peak-to-trough pairs: alternating extremes at least 0.35 periods apart. Returns amplitudes and times. */
export function breathCycles(xs, periodSteps) {
  const gap = Math.max(4, Math.round(periodSteps * 0.35)), ext = [];
  for (let i = 1; i < xs.length - 1; i++) {
    const a = Math.max(0, i - gap), b = Math.min(xs.length, i + gap + 1), w = xs.slice(a, b);
    if (xs[i] === Math.max(...w)) ext.push([i, xs[i], 1]);
    else if (xs[i] === Math.min(...w)) ext.push([i, xs[i], -1]);
  }
  const out = [];
  for (let i = 1; i < ext.length; i++) if (ext[i][2] === 1 && ext[i - 1][2] === -1) out.push({ from: ext[i - 1][0], to: ext[i][0], amp: ext[i][1] - ext[i - 1][1] });
  return out;
}

const slope = (xs, ref) => {
  let a = 0, b = 0;
  for (let i = 0; i < xs.length; i++) { a += xs[i] * ref[i]; b += ref[i] * ref[i]; }
  return b > 0 ? a / b : 0;
};

/** The upper chest and the shoulders rise together. A chest that seems to go the other way was not followed: its points stuck to something else. */
const UPSIDE = -0.3;

/** samples: [{ t, shoulderY, chestR:{dy,ok}, chestL:{dy,ok}, lone }], cm, y growing downwards. */
export function summarizeBreath(samples, { validRatio = 1, cameraMoved = false } = {}) {
  const quality = { level: 'ok', reasons: [], validRatio, n: samples.length }, metrics = {};
  const low = (r) => { quality.reasons.push(r); if (quality.level === 'ok') quality.level = 'low'; };
  if (validRatio < 0.6 || samples.length < 60) { quality.level = 'bad'; quality.reasons.push('tracking_lost'); return { quality, metrics, series: null }; }
  if (cameraMoved) low('camera_moved');
  if (samples.some((s) => s.lone)) low('one_look');
  const ts = samples.map((s) => s.t);
  const line = (get) => resample(ts, samples.map(get), STEP);
  const sh = line((s) => -s.shoulderY), grid = sh.ts;
  const shoulder = smooth(grid, detrend(grid, sh.xs), 500);
  const hasChest = samples.filter((s) => s.chestR?.ok && s.chestL?.ok).length > samples.length * 0.8;
  let chest = null, R = null, L = null;
  if (hasChest) {
    // Only the up-and-down part is used. Sideways movement of a chest point mixes breathing with sway of the trunk,
    // and one camera cannot tell the two apart.
    const rise = (side) => { let last = 0; return smooth(grid, detrend(grid, line((s) => (s[side]?.ok ? (last = -s[side].dy) : last)).xs), 500); };
    R = rise('chestR'); L = rise('chestL');
    chest = R.map((x, i) => (x + L[i]) / 2);
    if (corr(chest, shoulder) < UPSIDE && sd(shoulder) > sd(chest) / 4) { low('chest_lost'); chest = R = L = null; }
  }
  const options = [chest && { name: 'chest', xs: chest }, { name: 'shoulder', xs: shoulder }].filter(Boolean)
    .map((o) => ({ ...o, ...breathRate(o.xs) })).filter((o) => o.rate);
  const best = options.sort((a, b) => b.strength - a.strength)[0];
  if (!best || best.strength < 0.25) { quality.level = 'bad'; quality.reasons.push('weak_signal'); return { quality, metrics, series: { ts: grid, shoulder, chest, R, L } }; }
  if (best.strength < 0.45) low('weak_signal');
  const q = quality.level, period = 60000 / best.rate / STEP;
  const cycles = breathCycles(best.xs, period), gaps = cycles.slice(1).map((c, i) => 600 / (c.to - cycles[i].to));
  const put = (key, v, s, n, quali = q) => { metrics[key] = { v, sd: s, n, q: quali }; };
  put('br_rate', best.rate, gaps.length > 1 ? sd(gaps) : 0, cycles.length);
  const amp = (xs) => { const c = breathCycles(xs, period).map((x) => x.amp).filter((a) => a > 0); return c.length ? [median(c), sd(c), c.length] : null; };
  const a = amp(shoulder); if (a) put('br_shoulder', ...a);
  if (chest) {
    const c = amp(chest); if (c) put('br_chest', ...c);
    const gR = slope(R, chest), gL = slope(L, chest), agree = Math.min(corr(R, chest), corr(L, chest));
    if (gR > 0 && gL > 0) { put('br_lr', (100 * (gR - gL)) / ((gR + gL) / 2), 0, cycles.length, q === 'ok' && agree > 0.6 ? 'ok' : 'low'); if (q === 'ok' && agree <= 0.6) metrics.br_lr.why = 'out_of_step'; }
  }
  return { quality, metrics, series: { ts: grid, shoulder, chest, R, L }, detail: { source: best.name, strength: best.strength, breaths: cycles.length } };
}

const DEEP_MIN = 0.3; // cm, a breath smaller than this is not told apart from standing still
const SIDE_MIN = 0.4; // cm, both sides together; below it the left-right difference is noise

/**
 * Deep breaths on request. breaths: [{ tIn, tOut, tEnd }], the moments the voice said "in", "out" and the end of the breath out.
 * Height of one breath: its highest point above a straight line between the lowest points before and after it, which takes out a slow
 * drift of the body. Both sides are read at the same moments, so noise cannot make one side look larger. Never a volume.
 */
export function summarizeDeepBreath(samples, breaths, { validRatio = 1, cameraMoved = false } = {}) {
  const quality = { level: 'ok', reasons: [], validRatio, n: samples.length }, metrics = {};
  const low = (r) => { if (!quality.reasons.includes(r)) quality.reasons.push(r); if (quality.level === 'ok') quality.level = 'low'; };
  const bad = (r) => { quality.level = 'bad'; quality.reasons.push(r); };
  if (validRatio < 0.6 || samples.length < 60) { bad('tracking_lost'); return { quality, metrics, series: null }; }
  if (cameraMoved) low('camera_moved');
  if (samples.some((s) => s.lone)) low('one_look');
  const ts = samples.map((s) => s.t);
  const line = (get) => { const r = resample(ts, samples.map(get), STEP); return { ts: r.ts, xs: smooth(r.ts, r.xs, 300) }; };
  const { ts: grid, xs: shoulder } = line((s) => -s.shoulderY), hasChest = samples.filter((s) => s.chestR?.ok && s.chestL?.ok).length > samples.length * 0.8;
  const side = (key) => { let last = 0; return line((s) => (s[key]?.ok ? (last = -s[key].dy) : last)).xs; };
  const R = hasChest ? side('chestR') : null, L = hasChest ? side('chestL') : null, chest = R && R.map((x, i) => (x + L[i]) / 2);
  const inside = (from, to) => grid.flatMap((t, i) => (t >= from && t <= to ? [i] : []));
  const pick = (xs, idx, sign) => idx.reduce((b, i) => (b < 0 || sign * xs[i] > sign * xs[b] ? i : b), -1);
  const marks = (xs, b) => [pick(xs, inside(b.tIn - 1500, b.tIn + 1000), -1), pick(xs, inside(b.tIn + 500, b.tOut + 1500), 1), pick(xs, inside(b.tOut + 1000, b.tEnd + 1000), -1)];
  const at = (xs, i) => mean(xs.slice(Math.max(0, i - 2), i + 3));
  const height = (xs, [a, top, z]) => { const u = (grid[top] - grid[a]) / (grid[z] - grid[a] || 1); return at(xs, top) - (at(xs, a) + u * (at(xs, z) - at(xs, a))); };
  const found = breaths.flatMap((b) => {
    const sm = marks(shoulder, b), cm = chest && marks(chest, b);
    if (sm.includes(-1) || cm?.includes(-1)) return [];
    const x = { shoulder: height(shoulder, sm), ...(cm ? { chest: height(chest, cm), right: height(R, cm), left: height(L, cm), together: height(chest, sm) } : {}) };
    return Math.max(x.shoulder, x.chest ?? 0) >= DEEP_MIN ? [x] : [];
  });
  const series = { ts: grid, shoulder: shoulder.map((v) => v - shoulder[0]), chest, R, L };
  if (found.length < 2) { bad('weak_signal'); return { quality, metrics, series }; }
  if (found.length < breaths.length) low('weak_signal');
  const follows = hasChest && !(median(found.map((x) => x.shoulder)) >= DEEP_MIN && median(found.map((x) => x.together)) <= 0); // it sinks while the shoulders rise
  if (!follows) low('chest_lost');
  const put = (key, get, q = quality.level) => { const xs = found.map(get); metrics[key] = { v: median(xs), sd: sd(xs), n: xs.length, q }; };
  put('bd_shoulder', (x) => x.shoulder);
  if (follows) {
    put('bd_chest', (x) => x.chest);
    const r = median(found.map((x) => x.right)), l = median(found.map((x) => x.left)), both = (r + l) / 2;
    if (r > 0 && l > 0 && both >= SIDE_MIN) metrics.bd_lr = { v: (100 * (r - l)) / both, sd: sd(found.map((x) => (100 * (x.right - x.left)) / both)), n: found.length, q: quality.level };
  }
  return { quality, metrics, series, detail: { breaths: found.map(({ together, ...x }) => x) } };
}

function corr(a, b) {
  const ma = mean(a), mb = mean(b);
  let s = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { s += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; }
  return s / Math.sqrt(x * y || 1);
}
