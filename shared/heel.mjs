// Heel raises on one leg, seen from behind: how many, how high, and when they are over. The voice counts with the same code that
// later writes the record, so both always say the same number.
//
// A raise is a hill in the height of the hips and of the ankle of the standing leg together: up, and most of the way down again. The hips
// alone go up when a bent knee is straightened, the ankle alone when the knee gives way. All heights in cm of the calibrated picture.
import { mean, median, sd } from './geometry.mjs';
import { captureQuality } from './measure.mjs';

/**
 * most: 25 is what the literature takes as the mark for a healthy leg, so more is not asked for. notice: a climb worth following. least: a climb
 * that counts. half: under this share of the first ones a raise is a failed one, and `failed` of them in a row are the end. helpMs: with the other foot
 * down this long a climb is pushed by both legs. chance: how much the count of one healthy leg differs a week later (95 % of 32 people,
 * Hébert-Losier 2017), so a day's difference between the legs up to that says nothing.
 */
export const HEEL = Object.freeze({ most: 25, notice: 1.5, least: 3, down: 0.6, half: 0.5, failed: 2, lifted: 0.05, liftMs: 400, helpMs: 200, footMs: 600, firstMs: 9000, idleMs: 5000, goneMs: 1000, chance: 6 });

export function createHeelCounter({ stance, most = HEEL.most }) {
  const own = stance === 'R' ? 'ankle_r_y' : 'ankle_l_y', other = stance === 'R' ? 'ankle_l_y' : 'ankle_r_y', raises = [], last = [];
  let foot = null, ready = false, up = false, low = null, top = null, helped = null, moved = 0, sight = 0, failed = 0, done = null;
  const state = (counted = false) => ({ ready, up, reps: raises.length, counted, height: raises.at(-1)?.height ?? null, done });
  /** Puts the height of the hips and of the ankle at the lowest or highest seen since the last turn. */
  const reach = (p, hip, ankle, t, pick) => (p ? { hip: pick(p.hip, hip), ankle: pick(p.ankle, ankle), t: pick(p.hip, hip) === p.hip ? p.t : t } : { hip, ankle, t });

  /** Nothing comes any more. Who stands there has stopped; who is out of the picture may still be going on. */
  const idle = (t) => (t - moved <= (raises.length ? HEEL.idleMs : HEEL.firstMs) ? null : t - sight > HEEL.goneMs ? 'lost' : 'idle');

  /** f: the features of a picture, or null when the person was not seen well enough. */
  function push(f, t) {
    if (done) return state();
    if (![f?.hip_y, f?.[own], f?.[other]].every(Number.isFinite)) { if (ready) done = idle(t); return state(); }
    sight = t; last.push([-f.hip_y, -f[own]]); if (last.length > 3) last.shift(); // one shaking picture is not a turn
    const hip = mean(last.map((x) => x[0])), ankle = mean(last.map((x) => x[1])), air = (f[own] - f[other]) / f.leg_len > HEEL.lifted;
    if (!ready) {
      if (!air) foot = null; else { foot ??= t; if (t - foot >= HEEL.liftMs) { ready = true; foot = null; moved = t; low = { hip, ankle, t }; } }
      return state();
    }
    let counted = false;
    if (air) foot = null; else foot ??= t;
    if (!up) {
      low = reach(low, hip, ankle, t, Math.min);
      if (hip - low.hip >= HEEL.notice) { up = true; top = { hip, ankle, t }; helped = null; moved = t; }
    } else {
      top = reach(top, hip, ankle, t, Math.max);
      if (foot !== null && t - foot >= HEEL.helpMs) helped ??= hip; // from this height on both legs push
      if (top.hip - hip >= HEEL.down * (top.hip - low.hip)) {
        const height = Math.min(top.hip - low.hip, top.ankle - low.ankle), first = median(raises.slice(0, 3).map((r) => r.height)) ?? 0, alone = helped === null || top.hip - helped < HEEL.notice;
        if (!alone) { /* neither a raise of this leg nor a failed one */ } else if (height >= Math.max(HEEL.least, HEEL.half * first)) { raises.push({ t: top.t, height }); failed = 0; counted = true; } else if (raises.length) failed++;
        up = false; low = { hip, ankle, t }; moved = t;
      }
    }
    done = raises.length >= most ? 'most' : failed >= HEEL.failed ? 'low' : foot !== null && t - foot >= HEEL.footMs ? 'foot' : idle(t);
    return state(counted);
  }
  return { push, raises };
}

/**
 * The recording of one leg. detail.end: 'most' | 'low' | 'foot' | 'idle' are the leg's own ends. 'lost' (out of the picture) and null (ended from
 * outside, or out of time) are not: how many more there would have been is unknown, so there is no value to hold against the other leg.
 * enough: the person ended it with a key.
 */
export function summarizeHeel(frames, { stance, cameraMoved = false, enough = false } = {}) {
  const quality = captureQuality(frames, { cameraMoved, jitterKey: null }), counter = createHeelCounter({ stance }), side = stance === 'R' ? 'r' : 'l'; let end = null, stood = false;
  for (const x of frames) { const s = counter.push(x.ok ? x.f : null, x.t); end = s.done ?? end; stood ||= s.ready; }
  const { raises } = counter, heights = raises.map((r) => r.height), metrics = {}, cut = enough || (stood && (end === null || end === 'lost'));
  if (cut) { quality.reasons.push(end ? 'left_picture' : 'cut_short'); quality.level = 'bad'; } else if (!raises.length) { quality.reasons.push(stood && quality.level !== 'bad' ? 'no_raise' : 'few_reps'); quality.level = 'bad'; } else {
    metrics[`hr_${side}_reps`] = { v: raises.length, sd: 0, n: raises.length, q: quality.level };
    metrics[`hr_${side}_height`] = { v: mean(heights), sd: sd(heights), n: raises.length, q: quality.level };
  }
  return { quality, metrics, detail: { end, reps: raises.map((r) => ({ t: Math.round(r.t), height: Math.round(r.height * 10) / 10 })) } };
}

const TENS = ['', '열', '스물'], ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'], SHORT = { 하나: '한', 둘: '두', 셋: '세', 넷: '네', 스물: '스무' };
/** One to twenty-nine as they are counted aloud. */
export const countWord = (n) => TENS[Math.floor(n / 10)] + ONES[n % 10];
/** The same before a word that counts: "세 번", "스무 번". */
export const timesWord = (n) => countWord(n).replace(/(하나|둘|셋|넷|스물)$/, (word) => SHORT[word]);
