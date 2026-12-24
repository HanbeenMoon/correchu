// Counts a movement nobody taught the app beforehand. The person shows it three times; the joints that move most, and most regularly, become one
// line from 0 (where it starts) to 1 (as far as it was shown), and a repetition is one way up that line and back. Pure, no DOM.
//
// It knows the person's own three times and nothing else: it can say how many, faster or smaller than shown, and never whether it is done well.
import { median, quantile } from './geometry.mjs';

/** The sentences for why three times could not be read, and what to do about it. */
export const TEACH_TEXT = Object.freeze({ unseen: '온몸이 보이게 서 주세요', small: '조금 더 크게 움직여 주세요', uneven: '세 번을 비슷하게 해 주세요', few: '세 번까지 해 주세요', many: '세 번만 해 주세요' });
export const COUNT = Object.freeze({
  step: 50,            // ms between two values while learning
  gap: 300,            // ms a joint may be hidden and still be carried on
  seen: 0.5,           // visibility a joint needs
  least: { deg: 20, len: 0.12 }, // smaller than this is not told from fidgeting. Lengths in body spans, see spanOf
  noise: 5,            // and this many times the trembling of the model
  regular: 0.4,        // how much the three have to be like each other
  up: 0.7, down: 0.3,  // two thresholds, so that trembling at one of them never counts twice
  tried: 0.4,          // an attempt that did not get to `up`
  quick: 450,          // ms between two repetitions at the least
  smooth: 90,          // ms
  pause: 1000,         // ms without a picture, after which a repetition that had begun is forgotten
  show: 60_000,        // ms that are looked at for the three times
});
const DEG = 180 / Math.PI, HALF = COUNT.step / 2;

const angle = (a, b, c) => { const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y; return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * DEG; };
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** [name, unit, points of the left side, points of the right side, how to read them] */
const PAIRS = [['elbow', 'deg', [11, 13, 15], [12, 14, 16], angle], ['shoulder', 'deg', [13, 11, 23], [14, 12, 24], angle], ['hip', 'deg', [11, 23, 25], [12, 24, 26], angle], ['knee', 'deg', [23, 25, 27], [24, 26, 28], angle], ['reach', 'len', [15, 11], [16, 12], far],
  ['thigh', 'len', [23, 25], [24, 26], (hip, knee) => knee.y - hip.y], ['hand', 'len', [11, 15], [12, 16], (shoulder, wrist) => wrist.y - shoulder.y]]; // a knee that comes up towards the camera shows in its height alone
/** Both sides together. The depth guess of one camera is left out everywhere: it trembles too much. */
const LONE = [
  ['lean', 'deg', [11, 12, 23, 24], (a, b, c, d) => { const up = middle(a, b), low = middle(c, d); return Math.abs(Math.atan2(up.x - low.x, low.y - up.y)) * DEG; }],
  ['feet', 'len', [27, 28], far], ['hands', 'len', [15, 16], far],
  ['hips', 'len', [23, 24, 27, 28], (a, b, c, d) => middle(c, d).y - middle(a, b).y], ['top', 'len', [11, 12, 27, 28], (a, b, c, d) => middle(c, d).y - middle(a, b).y],
];
/**
 * What is followed: of a pair the smaller value, the larger one, or how far the sides are apart. So a movement taught with one leg is counted
 * with the other as well, one side after the other counts each time, and it does not matter when the model mixes up left and right.
 */
const SIGNALS = [...PAIRS.flatMap(([k, unit]) => ['min', 'max', 'apart'].map((how) => ({ k, how, unit }))), ...LONE.map(([k, unit]) => ({ k, how: 'one', unit }))];
const HOW = { min: Math.min, max: Math.max, apart: (l, r) => Math.abs(l - r) };

/** One size of the body in the picture, so that it does not matter how far away somebody stands. */
function spanOf(p) {
  const hip = middle(p[23], p[24]); return Math.max(2.5 * far(middle(p[11], p[12]), hip), ...p.filter((q) => q.v >= COUNT.seen).map((q) => far(q, hip)));
}
const trunkSeen = (p) => [11, 12, 23, 24].every((i) => p[i].v >= COUNT.seen);
/** Every value of one picture, lengths still in pixels: { span, elbow: [left, right], …, lean, … }; null where a joint is hidden. */
export function readBody({ lm, w, h }) {
  if (!lm) return null;
  const p = lm.map((q) => ({ x: q.x * w, y: q.y * h, v: q.visibility ?? 1 })), read = (ids, fn) => (ids.every((i) => p[i].v >= COUNT.seen) ? fn(...ids.map((i) => p[i])) : null), out = { span: trunkSeen(p) ? spanOf(p) : null };
  for (const [k, , l, r, fn] of PAIRS) out[k] = [read(l, fn), read(r, fn)];
  for (const [k, , ids, fn] of LONE) out[k] = read(ids, fn);
  return out;
}
/** Shoulders, hips and every limb are in the picture. */
export const wholeBody = (lm) => Boolean(lm) && [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].filter((i) => (lm[i].visibility ?? 1) >= COUNT.seen && lm[i].x > 0 && lm[i].x < 1 && lm[i].y > 0 && lm[i].y < 1).length >= 10 && [11, 12, 23, 24].filter((i) => (lm[i].visibility ?? 1) >= COUNT.seen).length === 4;

function valueOf(raw, { k, how, unit }, span) {
  if (!raw) return null;
  const x = raw[k], v = how === 'one' ? x : x[0] === null || x[1] === null ? (how === 'apart' ? null : x[0] ?? x[1]) : HOW[how](...x);
  return v === null ? null : unit === 'deg' ? v : span ? v / span : null;
}
const sizeOf = (list) => { const spans = list.map((x) => x.raw?.span).filter(Number.isFinite); return spans.length ? median(spans) : null; };

/** Values at even steps. Short gaps are carried across, longer ones stay empty. */
function even(rows) {
  const out = []; let j = 0; const t0 = rows[0].t, end = rows.at(-1).t;
  for (let t = t0; t <= end + HALF; t += COUNT.step) {
    while (j < rows.length - 1 && rows[j + 1].t <= t) j++;
    const a = rows[j], b = rows[Math.min(j + 1, rows.length - 1)]; out.push(b.t - a.t > COUNT.gap ? (t - a.t < HALF ? a.v : null) : b.t === a.t ? a.v : a.v + ((b.v - a.v) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))));
  }
  return out;
}
/** Median of three, then a short average. */
function calm(xs) {
  const at = (i) => xs[Math.min(xs.length - 1, Math.max(0, i))], three = xs.map((x, i) => { const a = at(i - 1), b = at(i + 1); return x === null || a === null || b === null ? x : a + b + x - Math.max(a, b, x) - Math.min(a, b, x); });
  return three.map((x, i) => { if (x === null) return null; const near = [three[i - 1], x, three[i + 1]].filter((v) => v !== null && v !== undefined); return near.reduce((s, v) => s + v, 0) / near.length; });
}
/** How alike the signal is to itself one repetition later: the first clear peak of the autocorrelation. */
function rhythm(xs) {
  const n = xs.length, all = xs.filter((x) => x !== null), m = all.reduce((s, x) => s + x, 0) / all.length, most = Math.min(200, Math.floor(n / 2)), r = [];
  for (let lag = 0; lag <= most; lag++) {
    let ab = 0, aa = 0, bb = 0; for (let i = 0; i + lag < n; i++) { const a = xs[i], b = xs[i + lag]; if (a === null || b === null) continue; ab += (a - m) * (b - m); aa += (a - m) ** 2; bb += (b - m) ** 2; }
    r.push(aa && bb ? ab / Math.sqrt(aa * bb) : 0);
  }
  for (let lag = 12; lag < most; lag++) if (r[lag] >= COUNT.regular && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1] && Math.min(...r.slice(1, lag)) < r[lag] - 0.2) return { r: r[lag], lag };
  return { r: 0, lag: 0 };
}
/** The ways up and back on a line from 0 to 1. */
function trips(ps) {
  const out = []; let open = null, ready = false, low = Infinity; const lows = [];
  ps.forEach((p, i) => {
    if (p === null) return;
    if (open) { open.peak = Math.max(open.peak, p); if (p <= COUNT.down) { out.push({ ...open, to: i }); open = null; low = p; } } else {
      low = Math.min(low, p); if (p <= COUNT.down) ready = true; else if (p >= COUNT.up && ready) { lows.push(low); open = { from: i, peak: p }; }
    }
  });
  if (!open && Number.isFinite(low)) lows.push(low);
  return { trips: out, lows };
}
function alike(a, b) {
  let n = 0, ma = 0, mb = 0; const both = a.map((x, i) => [x, b[i]]).filter(([x, y]) => x !== null && y !== null && y !== undefined); for (const [x, y] of both) { n++; ma += x; mb += y; } if (n < 10) return 0;
  ma /= n; mb /= n; let ab = 0, aa = 0, bb = 0; for (const [x, y] of both) { ab += (x - ma) * (y - mb); aa += (x - ma) ** 2; bb += (y - mb) ** 2; } return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** rows: [{ t, raw }]. Returns { ok: true, learned } or { ok: false, why, found }; found: how many were seen so far. */
function learn(rows, reps) {
  const t0 = rows[0]?.t ?? 0, none = (why, found = 0) => ({ ok: false, why, found }), span = sizeOf(rows.filter((x) => x.t - t0 < 1000 && x.raw?.span)); if (!span || rows.length < 20) return none('unseen');
  const lines = [], ends = [{ t: t0 }, { t: rows.at(-1).t }]; let hidden = 0;
  for (const s of SIGNALS) {
    const got = rows.map((x) => ({ t: x.t, v: valueOf(x.raw, s, span) })).filter((x) => x.v !== null), least = COUNT.least[s.unit]; if (got.length < 20) { hidden++; continue; }
    if (got[0].t > ends[0].t + COUNT.gap) got.unshift({ t: t0, v: got[0].v });
    const xs = calm(even(got)), all = xs.filter((x) => x !== null); if (got.length < rows.length * 0.8 || got[0].t - t0 > 1000) { hidden++; continue; }
    const a = quantile(all, 0.05), b = quantile(all, 0.95), size = b - a, shake = median(all.map((x, i) => (i && i < all.length - 1 ? Math.abs(x - (all[i - 1] + all[i + 1]) / 2) : 0)));
    lines.push({ ...s, xs, a, b, size: size / least, still: size < least || size < COUNT.noise * shake });
  }
  const moving = lines.filter((x) => !x.still); if (!moving.length) return none(hidden > SIGNALS.length / 2 ? 'unseen' : 'small');
  for (const x of moving) {
    const start = median(x.xs.slice(0, 10).filter((v) => v !== null)) ?? x.a; let from = x.a, to = x.b; if (Math.abs(start - to) < Math.abs(start - from)) [from, to] = [to, from]; // where it starts is 0
    const first = trips(x.xs.map((v) => (v === null ? null : (v - from) / (to - from)))); if (first.trips.length) { const low = median(first.lows), high = median(first.trips.map((q) => q.peak)); [from, to] = [from + low * (to - from), from + high * (to - from)]; } // the ends as they are most times, not the farthest ones
    Object.assign(x, { from, to, ps: x.xs.map((v) => (v === null ? null : (v - from) / (to - from))) }); x.trips = trips(x.ps).trips;
  }
  const strong = moving.reduce((a, b) => (b.size > a.size ? b : a)), found = strong.trips.length; if (found < reps) return none('few', found);
  for (const x of moving) { const { r, lag } = rhythm(x.xs); x.r = r; x.lag = lag; x.score = r * Math.min(x.size, 3); }
  const order = moving.filter((x) => x.r).sort((a, b) => b.score - a.score); if (!order.length) return none('uneven', found);
  let last = none(found > reps ? 'many' : 'uneven', found);
  for (const best of order.filter((x) => x.score >= order[0].score * 0.7).slice(0, 4)) {
    const parts = [best, ...order.filter((x) => x !== best && x.k !== best.k && alike(best.ps, x.ps) >= 0.8)].slice(0, 3).map(({ k, how, from, to, score }) => ({ k, how, a: from, b: to, w: score })), counter = createCounter({ v: 1, parts, every: 0, takes: 0 }, { span }), done = [];
    for (const x of rows) { const s = counter.push(x); if (s.counted) done.push(s.last); }
    if (done.length !== reps) { last = none(done.length > reps ? 'many' : 'few', done.length); continue; }
    const takes = done.map((x) => x.takes), peaks = done.map((x) => x.peak); if (Math.max(...takes) > 3.5 * Math.min(...takes) || Math.min(...peaks) < 0.6 * Math.max(...peaks)) { last = none('uneven', reps); continue; }
    const r3 = (v) => Math.round(v * 1000) / 1000, sum = parts.reduce((s, x) => s + x.w, 0);
    return { ok: true, learned: { v: 1, parts: parts.map((x) => ({ ...x, a: r3(x.a), b: r3(x.b), w: r3(x.w / sum) })), every: Math.round((done.at(-1).t - done[0].t) / (reps - 1)), takes: Math.round(median(takes)) } };
  }
  return last;
}

/**
 * Watches somebody show a movement. push({ t, lm, w, h }) returns { state: 'show' | 'done' | 'trouble', found, why, learned }: 'done' as soon as three
 * times were seen and the counter, run over them again, finds exactly three; 'trouble' when they stand still after that did not work.
 */
export function createTeacher({ reps = 3, patience = 5000 } = {}) {
  const rows = []; let tried = -Infinity, out = { state: 'show', found: 0, why: '', learned: null }, moved = null, from = 0, mark = null, begun = null;
  /** The last moment some joint had gone somewhere else, however slowly, so that the end is noticed. */
  const stir = (x) => {
    if (!x.raw) return; const now = SIGNALS.map((s) => valueOf(x.raw, s, x.raw.span ?? 1)); mark ??= now;
    if (now.some((v, i) => v !== null && mark[i] !== null && Math.abs(v - mark[i]) > COUNT.least[SIGNALS[i].unit] * 0.6)) { moved = x.t; mark = now; } else mark = mark.map((v, i) => v ?? now[i]);
  };
  return {
    push(frame) {
      if (out.state !== 'show') return out;
      const x = { t: frame.t, raw: readBody(frame) }; begun ??= x.t; if (!rows.length && !x.raw?.span) return out; rows.push(x); stir(x); while (rows[0].t < x.t - COUNT.show) rows.shift();
      if (x.t - tried < 300) return out; tried = x.t;
      const r = learn(rows, reps); if (r.ok) return (out = { state: 'done', found: reps, why: '', learned: r.learned });
      out = { ...out, found: Math.max(out.found, Math.min(reps, r.found)), why: r.why };
      // What came before the last rest was perhaps only getting ready: the same look without it.
      if (moved === null || x.t - moved > 700) { if (!from && moved !== null) from = x.t; } else if (from && x.t - from > 1500) { const late = learn(rows.filter((q) => q.t >= from - 600), reps); if (late.ok) return (out = { state: 'done', found: reps, why: '', learned: late.learned }); }
      if (moved !== null && x.t - moved > patience && x.t - begun > patience) return (out = { ...out, state: 'trouble' });
      return out;
    },
    get now() { return out; },
    /** Goes on counting where the three times ended. */
    counter() { const c = createCounter(out.learned); for (const x of rows) c.push(x); return c; },
  };
}

export const isLearned = (v) => Boolean(v) && v.v === 1 && Array.isArray(v.parts) && v.parts.length > 0 && v.parts.length <= 5 && v.parts.every((x) => SIGNALS.some((s) => s.k === x.k && s.how === x.how) && [x.a, x.b, x.w].every(Number.isFinite) && x.a !== x.b && x.w > 0);

/**
 * Counts with what was learned. push({ t, lm, w, h }) returns { reps, counted, small, seen, p, last }: small: an attempt that stayed too small to
 * count; last: { t, takes, peak } of the last repetition, peak 1 = as far as it was shown. It counts on the way back, so half a repetition never does.
 */
export function createCounter(learned, { span = null } = {}) {
  const parts = learned.parts.map((x) => ({ ...x, unit: SIGNALS.find((s) => s.k === x.k && s.how === x.how).unit, near: [], v: null, at: -Infinity, shift: 0 })), all = parts.reduce((s, x) => s + x.w, 0);
  let phase = null, reps = 0, last = null, since = 0, peak = 0, p = null, lastT = null, lost = null, quiet = null; const begin = [], recent = [];
  /** Where this person starts today: a little higher or lower than on the day it was shown. */
  const settle = (k = 1, most = 0.2) => { for (const x of parts) if (x.v !== null) { const room = Math.abs(x.b - x.a) * most, want = Math.min(room, Math.max(-room, x.v - x.a)); x.shift += (want - x.shift) * k; } };
  return {
    push(frame) {
      const raw = frame.raw === undefined ? readBody(frame) : frame.raw, t = frame.t, dt = lastT === null ? 0 : Math.max(0, t - lastT); lastT = t; let counted = false, small = false;
      if (dt > COUNT.pause) { phase = null; peak = 0; } // held, or no pictures: a way up from before is not finished by standing here now
      if (!span) { if (raw?.span) begin.push({ t, raw }); if (begin.length && t - begin[0].t >= 600) span = sizeOf(begin); }
      let sum = 0, weight = 0;
      for (const x of parts) {
        const v = valueOf(raw, x, span);
        if (v !== null) { x.near.push(v); if (t - x.at > COUNT.gap) { x.near = [v]; x.v = v; } if (x.near.length > 3) x.near.shift(); x.v += (median(x.near) - x.v) * (1 - Math.exp(-dt / COUNT.smooth)); x.at = t; }
        if (x.v !== null && t - x.at <= COUNT.gap) { sum += (x.w * (x.v - x.a - x.shift)) / (x.b - x.a); weight += x.w; }
      }
      const seen = weight >= all / 2; if (!seen) { lost ??= t; p = null; if (t - lost > 5000) { phase = null; } return { reps, counted, small, seen: t - lost < COUNT.gap, p, last }; } // nobody knows what happened meanwhile, so nothing is made up
      lost = null; p = sum / weight;
      // the start of the day, and small steps to the side while waiting
      if (!quiet || Math.abs(p - quiet.p) > 0.06) quiet = { t, p }; else if (phase !== 'up' && p < 0.35 && p > -0.6 && t - quiet.t > 700) settle(Math.min(1, dt / 400));
      if (phase === 'up') {
        peak = Math.max(peak, p);
        if (p <= COUNT.down) { if (t - (last?.t ?? -Infinity) >= COUNT.quick && peak >= COUNT.up) { counted = true; reps++; last = { t, takes: t - since, peak }; recent.push(last); if (recent.length > 2) recent.shift(); } phase = 'down'; peak = 0; }
        else if (t - since > Math.max(15_000, 3 * (learned.every || 0), 6 * (learned.takes || 0))) phase = 'over'; // stayed there: somebody sat down, or holds. Coming back is no repetition
      } else if (phase === 'over' || phase === null) { if (p <= COUNT.down) { phase = 'down'; peak = 0; } } else {
        if (p > COUNT.down && peak <= COUNT.down) since = t; peak = p <= COUNT.down ? (peak >= COUNT.tried ? ((small = true), 0) : 0) : Math.max(peak, p);
        if (p >= COUNT.up) phase = 'up';
      }
      return { reps, counted, small, seen: true, p, last };
    },
    /** What can be said about the last two: 'fast' or 'small' beside the person's own three times, or ''. */
    pace: () => (recent.length < 2 || !learned.takes ? '' : recent.every((x) => x.takes < learned.takes * 0.6) ? 'fast' : recent.every((x) => x.peak < 0.82) ? 'small' : ''),
  };
}
