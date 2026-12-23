// Live coaching: which compensation is watched, when it is said, and how often. Pure state machine, no audio, no DOM.
//
// A cue is given only when a deviation from the person's own reference is larger than both the measurement noise and
// their usual wobble, has lasted a moment, and nothing was said just before. Bad tracking never produces a cue.
// Words come first. When they do not help, because the deviation stays or keeps coming back, the movement is stopped: going on would
// only practise the compensation. That is this app's own cautious rule, not a proven limit.
import { LIFTED_HIP } from './features.mjs';
import { median, oneEuro, quantile, sd } from './geometry.mjs';

/**
 * watch      feature that is followed
 * floor      smallest band half-width that one camera can support (same unit as the feature)
 * ref        the value to aim for, where that is not the start position
 * dwell      ms outside the band before it counts
 * plus/minus what to say when the value is above / below the reference (+ is the person's right, see CONTRACTS.md)
 * one        'plus' | 'minus' when only that direction matters
 * phase      'up' | 'down' | 'moving' | 'hold': only then is it judged
 */
export const RULES = Object.freeze({
  pelvis_shift: { watch: 'pelvis_shift', unit: 'cm', floor: 2, dwell: 700, prio: 3, name: '골반 좌우',
    plus: { say: '골반을 왼쪽으로', show: '골반 왼쪽으로' }, minus: { say: '골반을 오른쪽으로', show: '골반 오른쪽으로' } },
  trunk_shift: { watch: 'trunk_shift', unit: 'cm', floor: 2, dwell: 700, prio: 3, name: '몸통 좌우',
    plus: { say: '가슴을 왼쪽으로', show: '가슴 왼쪽으로' }, minus: { say: '가슴을 오른쪽으로', show: '가슴 오른쪽으로' } },
  seat_shift: { watch: 'hip_x', unit: 'cm', floor: 2.5, dwell: 700, prio: 3, name: '엉덩이 좌우',
    plus: { say: '왼쪽 엉덩이도 눌러요', show: '왼쪽 엉덩이에도' }, minus: { say: '오른쪽 엉덩이도 눌러요', show: '오른쪽 엉덩이에도' } },
  trunk_lean: { watch: 'trunk_lean', unit: '°', floor: 3, dwell: 700, prio: 2, name: '몸통 기울기',
    plus: { say: '몸을 왼쪽으로 세워요', show: '몸통 왼쪽으로' }, minus: { say: '몸을 오른쪽으로 세워요', show: '몸통 오른쪽으로' } },
  shoulder_x: { watch: 'shoulder_x', unit: 'cm', floor: 2.5, dwell: 600, prio: 3, name: '몸 좌우',
    plus: { say: '몸은 가운데 두세요', show: '몸은 가운데' }, minus: { say: '몸은 가운데 두세요', show: '몸은 가운데' } },
  shoulder_stay: { watch: 'shoulder_x', unit: 'cm', floor: 4, dwell: 900, prio: 2, name: '어깨 위치',
    plus: { say: '어깨는 두고 골반만', show: '골반만 옮기기' }, minus: { say: '어깨는 두고 골반만', show: '골반만 옮기기' } },
  pelvis_yaw_up: { watch: 'pelvis_yaw', unit: '°', floor: 6, dwell: 250, prio: 4, phase: 'up', name: '일어날 때 골반 방향',
    plus: { say: '골반은 앞을 보게', show: '골반은 앞으로' }, minus: { say: '골반은 앞을 보게', show: '골반은 앞으로' } },
  pelvis_shift_up: { watch: 'pelvis_shift', unit: 'cm', floor: 2.5, dwell: 250, prio: 3, phase: 'up', name: '일어날 때 골반 좌우',
    plus: { say: '왼발도 같이 밀어요', show: '왼발도 같이' }, minus: { say: '오른발도 같이 밀어요', show: '오른발도 같이' } },
  pelvis_shift_down: { watch: 'pelvis_shift', unit: 'cm', floor: 2.5, dwell: 300, prio: 2, phase: 'down', name: '앉을 때 골반 좌우',
    plus: { say: '왼발에도 실어 주세요', show: '왼발에도' }, minus: { say: '오른발에도 실어 주세요', show: '오른발에도' } },
  knee_r: { watch: 'knee_dev_r', unit: '°', floor: 7, dwell: 300, prio: 2, one: 'plus', phase: 'moving', name: '오른 무릎',
    plus: { say: '오른 무릎을 바깥으로', show: '오른 무릎 바깥으로' } },
  knee_l: { watch: 'knee_dev_l', unit: '°', floor: 7, dwell: 300, prio: 2, one: 'plus', phase: 'moving', name: '왼 무릎',
    plus: { say: '왼 무릎을 바깥으로', show: '왼 무릎 바깥으로' } },
  shoulder_rise_r: { watch: 'rise_r', unit: 'cm', floor: 1.2, dwell: 900, prio: 2, one: 'plus', name: '오른 어깨 높이',
    plus: { say: '오른 어깨를 내려요', show: '오른 어깨 내리기' } },
  shoulder_rise_l: { watch: 'rise_l', unit: 'cm', floor: 1.2, dwell: 900, prio: 2, one: 'plus', name: '왼 어깨 높이',
    plus: { say: '왼 어깨를 내려요', show: '왼 어깨 내리기' } },
  height_drop: { watch: 'tall', unit: 'cm', floor: 1.5, dwell: 1200, prio: 1, one: 'minus', name: '키 높이',
    minus: { say: '정수리를 위로', show: '정수리 위로' } },
  head_tilt: { watch: 'head_tilt', unit: '°', floor: 4, dwell: 900, prio: 1, name: '고개 기울기',
    plus: { say: '고개를 세워요', show: '고개 세우기' }, minus: { say: '고개를 세워요', show: '고개 세우기' } },
  pelvis_drop: { watch: 'pelvis_drop', unit: '°', floor: 4, ref: -LIFTED_HIP, dwell: 600, prio: 3, one: 'plus', name: '골반 높이',
    plus: { say: '올린 발 쪽 골반 위로', show: '올린 발 쪽 골반 위로' } },
  back_level: { watch: 'imu_tilt', unit: '°', floor: 4, dwell: 500, prio: 3, name: '허리 수평',
    plus: { say: '허리를 수평으로', show: '허리 수평' }, minus: { say: '허리를 수평으로', show: '허리 수평' } },
  jaw_side: { watch: 'jaw_dev', unit: 'mm', floor: 2, dwell: 400, prio: 2, name: '턱 좌우',
    plus: { say: '턱은 가운데로', show: '턱은 가운데' }, minus: { say: '턱은 가운데로', show: '턱은 가운데' } },
});

export const COACH_DEFAULTS = Object.freeze({
  sensitivity: 1,       // band width factor: 0.7 strict .. 1.6 loose
  quietFactor: 2,       // band is at least this many SDs of the person's own quiet wobble
  hysteresis: 0.7,      // back inside this share of the band counts as corrected
  ruleCooldown: 7000,   // ms before the same rule may speak again
  gap: 3500,            // ms between any two cues
  perMinute: 6,
  praiseGap: 20000,
  speakShare: 1,        // 1: every cue is spoken; 0.5: every other one, the rest only on screen with a tick
  maxLostMs: 1500,
  hold: true,           // stop the movement when words do not help
  holdAfter: 4000,      // ms still outside after its cue
  holdTimes: 3,         // the same cue, same direction, this many times in one set
  watch: false,         // only look and note how far the person strays
});

/**
 * How far this person usually strays, noted per bout: one repetition for the rules of a phase, `ms` of holding for the others. A deviation counts
 * at the size it kept for the dwell time, just like a cue. The usual size is the one that `share` of the bouts stay within, so that about one
 * bout in five goes beyond it and is spoken about.
 */
export const USUAL = Object.freeze({ share: 0.8, min: 3, ms: 7000, days: 3 });
export const usualOf = (bouts) => (bouts.length >= USUAL.min ? quantile(bouts, USUAL.share) : null);
/** Each leg has its own. */
export const usualKey = (id, side) => (side ? `${id}:${side}` : id);

/** The usual sizes of earlier days for one exercise, oldest first, one a day: the last. sessions: summaries. */
export function usualByDay(sessions, exerciseId) {
  const days = new Map();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt ?? 0) - (b.startedAt ?? 0)))
    for (const e of s.summary?.exercises ?? []) if (e.exerciseId === exerciseId) for (const [k, v] of Object.entries(e.usual ?? {})) if (Number.isFinite(v)) days.set(k, (days.get(k) ?? new Map()).set(s.date, v));
  return Object.fromEntries([...days].map(([k, byDate]) => [k, [...byDate.values()]]));
}

/** What the records say about each deviation of one exercise, largest first (counted in floors): the first days, the last days, and the band of the next set. */
export function usualTrend(sessions, ex, sensitivity = 1) {
  const past = usualByDay(sessions, ex.id), out = [];
  for (const side of ex.sides === 'each' ? ['R', 'L'] : [null]) for (const x of ex.rules) {
    const id = typeof x === 'string' ? x : x.id, r = { ...RULES[id], ...(typeof x === 'string' ? {} : x) }, days = past[usualKey(id, side)]; if (!days) continue;
    out.push({ id, side, name: r.name, unit: r.unit, floor: r.floor, days: days.length, first: median(days.slice(0, USUAL.days)), last: median(days.slice(-USUAL.days)), band: Math.max(r.floor, personalBands({ rules: [id], side, past }).bands[id]) * sensitivity });
  }
  return out.sort((a, b) => Math.max(b.first, b.last) / b.floor - Math.max(a.first, a.last) / a.floor);
}

/**
 * The band of each rule for the next set. A habit of years would otherwise be stopped in every set, and nobody learns from being stopped
 * every time. It follows the person down and not up again: never wider than in the first days, and createCoach never makes it narrower than
 * the noise of one camera. past: from usualByDay. bouts: what today's sets have shown, for the very first day; with too few of them for a usual
 * size, the largest.
 */
export function personalBands({ rules, side = null, past = {}, bouts = {} }) {
  const bands = {};
  for (const r of rules) {
    const id = typeof r === 'string' ? r : r.id, key = usualKey(id, side), days = past[key] ?? [];
    const v = days.length ? Math.min(median(days.slice(0, USUAL.days)), median(days.slice(-USUAL.days))) : usualOf(bouts[key] ?? []) ?? (bouts[key]?.length ? Math.max(...bouts[key]) : null);
    if (v !== null) bands[id] = v;
  }
  return { bands, known: Object.keys(bands).length > 0 };
}

/** When a movement is stopped. perSet: with this many stops the set is over. */
export const STOP_RULES = Object.freeze({
  repeat: { name: '되풀이되면 멈춤', options: {}, perSet: 2 },
  first: { name: '안내가 나오면 바로 멈춤', options: { holdTimes: 1 }, perSet: 4 },
  off: { name: '알려만 주기', options: { hold: false }, perSet: Infinity },
});

/**
 * rules: [{ id, floor?, ref?, hold? }] or ids. ref: 'start' (default, unless the rule has its own) or a number, the value to aim for. hold: false for a rule that never stops the movement.
 * calibrate(frames) sets the reference and the personal wobble from a few quiet seconds at the start.
 */
export function createCoach({ rules, bands = {}, options = {} }) {
  const opt = { ...COACH_DEFAULTS, ...options };
  const list = rules.map((r) => (typeof r === 'string' ? { id: r } : r)).map((r) => ({ ...RULES[r.id], ...r }));
  const st = new Map(list.map((r) => [r.id, { ref: typeof r.ref === 'number' ? r.ref : null, wobble: 0, band: r.floor * opt.sensitivity,
    out: null, active: false, lastCue: -Infinity, cueDir: '', times: { plus: 0, minus: 0 }, filter: oneEuro(), said: 0, inMs: 0, judgedMs: 0, value: null, bout: null, bouts: [] }]));
  const cues = [], stops = list.filter((r) => opt.hold && r.hold !== false && r.prio >= 2); // reminders about height and the head only remind
  const levelOf = (over) => (over < 0.7 ? 'in' : over < 1 ? 'edge' : 'out');
  const overOf = (r, s) => { const dir = s.value > 0 ? 'plus' : 'minus'; return s.value === null || (r.one && r.one !== dir) ? 0 : Math.abs(s.value) / s.band; };
  let held = false;
  let lastAny = -Infinity, lastPraise = -Infinity, lastT = null, lostSince = null, goodSince = null, spokenCount = 0;

  /** The largest deviation of this bout that lasted the dwell time. */
  const note = (r, s, t, dt, size) => {
    const b = (s.bout ??= { ms: 0, best: 0, last: t, near: [] });
    if (t - b.last > 200) b.near = []; // not seen in between
    b.last = t; b.ms += dt; b.near.push([t, size]);
    while (b.near.length > 1 && b.near[1][0] <= t - r.dwell) b.near.shift();
    if (t - b.near[0][0] >= r.dwell) b.best = Math.max(b.best, Math.min(...b.near.map((x) => x[1])));
    if (!r.phase && b.ms >= USUAL.ms) close(r, s);
  };
  const whole = (r, b) => b !== null && b.ms >= (r.phase ? r.dwell : USUAL.ms / 2);
  const close = (r, s) => { if (whole(r, s.bout)) s.bouts.push(s.bout.best); s.bout = null; };
  const setBand = (r, s) => { s.band = Math.max(r.floor, opt.quietFactor * s.wobble, bands[r.id] ?? 0) * opt.sensitivity; };
  return {
    rules: list,
    calibrate(frames) {
      for (const r of list) {
        const s = st.get(r.id), xs = frames.filter((x) => x.ok !== false).map((x) => x.f[r.watch]).filter(Number.isFinite);
        if (xs.length < 5) continue;
        if (typeof r.ref !== 'number') s.ref = median(xs);
        s.wobble = Math.min(sd(xs), r.floor);
        setBand(r, s);
      }
      return this.ready();
    },
    ready: () => list.every((r) => st.get(r.id).ref !== null),
    band: (id) => st.get(id)?.band ?? null,
    ref: (id) => st.get(id)?.ref ?? null,
    /** The rules in the order they matter, for the screen. */
    order: () => [...list].sort((a, b) => b.prio - a.prio).map((r) => r.id),
    /** Back in the start position: everything that can stop the movement was seen in the last frame and is within its band. */
    inside: () => lostSince === null && stops.every((r) => { const s = st.get(r.id); return s.ref === null || (s.value !== null && overOf(r, s) < 1); }),
    /** False while the person, or the signal, is missing. */
    seen: () => lostSince === null,
    /** The movement goes on after a stop. */
    release() { held = false; for (const s of st.values()) { s.times = { plus: 0, minus: 0 }; s.out = null; s.active = false; s.lastCue = -Infinity; } },
    /** One frame. phase is 'hold' | 'down' | 'up' | 'rest'. Returns { rules: [...], cue, hold, tracking }; hold: { rule, dir, value, why } once, when the movement should stop. */
    push({ t, f, ok = true, phase = 'hold' }) {
      const dt = lastT === null ? 0 : Math.min(200, Math.max(0, t - lastT));
      if (lastT !== null && t - lastT > 1000) { goodSince = null; for (const s of st.values()) s.out = null; } // a pause is time spent neither out of place nor well
      lastT = t;
      if (!ok || !f) {
        lostSince ??= t; goodSince = null;
        for (const s of st.values()) s.out = null;
        return { rules: [], cue: null, hold: null, tracking: t - lostSince > opt.maxLostMs ? 'lost' : 'weak' };
      }
      lostSince = null;
      const view = [], due = [];
      for (const r of list) {
        const s = st.get(r.id), raw = f[r.watch];
        if (!Number.isFinite(raw) || s.ref === null) { s.value = null; continue; }
        const v = s.filter(raw, t) - s.ref; s.value = v;
        const judged = phase !== 'rest' && (!r.phase || r.phase === phase || (r.phase === 'moving' && (phase === 'up' || phase === 'down')));
        const dir = v > 0 ? 'plus' : 'minus', over = overOf(r, s);
        const size = r.one && r.one !== dir ? 0 : Math.abs(v);
        if (judged) { s.judgedMs += dt; if (size < r.floor) s.inMs += dt; note(r, s, t, dt, size); } else if (s.bout && t - s.bout.last > 400) close(r, s); // the end of a repetition, not a wrong guess of its phase
        if (opt.watch) continue;
        if (!judged || over < (s.active ? opt.hysteresis : 1)) { s.out = null; if (s.active && judged) s.active = false; }
        else { s.out ??= t; if (t - s.out >= r.dwell) { s.active = true; due.push({ r, s, dir, v, over }); } }
        view.push({ id: r.id, name: r.name, unit: r.unit, one: r.one ?? null, value: v, band: s.band, level: !judged && !held ? 'idle' : levelOf(over), dir }); // stopped: the way back to the start position is what counts
      }
      let cue = null, hold = null;
      const stop = (r, s, dir, why) => { if (!held && stops.includes(r)) { held = true; hold = { rule: r.id, dir, value: s.value, why }; } };
      for (const { r, s, dir } of due) if (s.cueDir === dir && s.out <= s.lastCue && t - s.lastCue >= opt.holdAfter) stop(r, s, dir, 'stays');
      const recent = cues.filter((c) => t - c.t < 60000 && c.tone === 'fix').length;
      due.sort((a, b) => b.r.prio - a.r.prio || b.over - a.over);
      const pick = due.find(({ s }) => t - s.lastCue >= opt.ruleCooldown);
      if (pick && t - lastAny >= opt.gap && recent < opt.perMinute) {
        const { r, s, dir, v } = pick, words = r[dir];
        s.lastCue = lastAny = t; s.said++; s.cueDir = dir; goodSince = null;
        if (++s.times[dir] >= opt.holdTimes) stop(r, s, dir, opt.holdTimes > 1 ? 'again' : 'first');
        spokenCount++;
        const spoken = opt.speakShare >= 1 || (opt.speakShare > 0 && (spokenCount - 1) % Math.max(1, Math.round(1 / opt.speakShare)) === 0);
        cue = { t, rule: r.id, dir, value: v, say: words.say, show: words.show, tone: 'fix', spoken };
        cues.push(cue);
      } else if (!held && !due.length && view.some((q) => q.level !== 'idle')) {
        goodSince ??= t;
        if (t - goodSince > 6000 && t - lastPraise > opt.praiseGap && t - lastAny > 5000 && st.size) {
          lastPraise = t;
          cue = { t, rule: '', dir: '', value: 0, say: '좋아요', show: '좋아요, 그대로', tone: 'good', spoken: true };
          cues.push(cue);
        }
      } else if (held || due.length || !view.length) goodSince = null;
      return { rules: view, cue, hold, tracking: 'ok' };
    },
    /** inBandPct: share of the time closer to the start position than the fixed floor of the rule. Not the personal band, so that days compare. */
    summary() {
      const per = list.map((r) => { const s = st.get(r.id); return { id: r.id, name: r.name, band: opt.watch ? null : s.band, cues: s.said, judgedMs: s.judgedMs, bouts: whole(r, s.bout) ? [...s.bouts, s.bout.best] : [...s.bouts], inBandPct: s.judgedMs > 1000 ? (100 * s.inMs) / s.judgedMs : null }; });
      const seen = per.filter((p) => p.inBandPct !== null);
      return { rules: per, cues: cues.filter((c) => c.tone === 'fix'), inBandPct: seen.length ? Math.min(...seen.map((p) => p.inBandPct)) : null };
    },
  };
}

/** Live features that need a reference taken at the start: shoulder rise per side, trunk height, pelvis drop on one leg. */
export function liveExtras(f, start, { stance = null } = {}) {
  if (!start) return f;
  const o = { ...f };
  for (const side of ['r', 'l']) {
    const a = f[`sh_up_${side}`] - start[`sh_up_${side}`], b = f[`sh_v_${side}`] - start[`sh_v_${side}`];
    if (Number.isFinite(a) && Number.isFinite(b)) o[`rise_${side}`] = Math.min(a, b);
  }
  if (Number.isFinite(f.trunk_len) && Number.isFinite(start.trunk_len)) o.tall = f.trunk_len + (f.neck_len ?? 0) - start.trunk_len - (start.neck_len ?? 0);
  if (stance) o.pelvis_drop = (stance === 'R' ? -1 : 1) * (f.pelvis_tilt - start.pelvis_tilt);
  return o;
}

/** Follows a squat or hip hinge from hip height: phase and repetition count. */
export function createRepCounter({ standY, legLen, on = 0.1, minDepth = 0.12 }) {
  let phase = 'hold', best = 0, reps = 0, prev = 0, dirMs = 0, lastT = null, stood = false, calm = null;
  return {
    push(hipY, t) {
      const dt = lastT === null ? 0 : t - lastT; lastT = t;
      // Standing is where the person really stands: higher than at the start, when that was taken on the way up, or a little lower after a step.
      if (hipY < standY - 0.02 * legLen) standY += (hipY - standY) * Math.min(1, dt / 300);
      if (!calm || Math.abs(hipY - calm.y) > 0.012 * legLen) calm = { y: hipY, t }; else if (t - calm.t > 2500 && hipY - standY < minDepth * legLen) standY = calm.y;
      const d = (hipY - standY) / legLen;
      let counted = false, small = false;
      if (d < on * 0.5) {
        if (best >= minDepth && phase !== 'hold') { reps++; counted = true; } else small = best > 0; // up again too soon to be a repetition
        phase = 'hold'; best = 0; stood = true;
      } else if (d > on && stood) { // a movement that starts half way down is not a repetition
        best = Math.max(best, d);
        const rising = d < prev - 0.002, falling = d > prev + 0.002;
        dirMs = (phase === 'up') === rising || (!rising && !falling) ? 0 : dirMs + dt;
        if (phase === 'hold') phase = 'down';
        else if (phase === 'down' && d < best - 0.02) phase = 'up';
        else if (phase === 'up' && d > prev + 0.004 && dirMs > 200) { phase = 'down'; best = d; }
      }
      prev = d;
      return { phase, reps, depth: Math.max(0, d), counted, small };
    },
    reps: () => reps,
  };
}

/** After a session: should the band for this exercise be looser or tighter next time? Small steps, never automatic. */
export function suggestSensitivity({ current = 1, history }) {
  const last = history.slice(-3).filter((h) => Number.isFinite(h.inBandPct) && h.minutes >= 0.5);
  if (!last.length) return null;
  const rate = last.reduce((s, h) => s + h.cues / h.minutes, 0) / last.length;
  if (rate > 4 && current < 1.6) return { to: Math.min(1.6, +(current * 1.2).toFixed(2)), why: 'too_many' };
  if (last.length === 3 && last.every((h) => h.inBandPct > 95 && h.cues / h.minutes < 0.5) && current > 0.7) return { to: Math.max(0.7, +(current * 0.85).toFixed(2)), why: 'too_easy' };
  return null;
}
