// Runs one exercise: explain, get into place, take the person's own start position, coach, stop it when words do not help, count, rest.
import { RULES, STOP_RULES, createCoach, createRepCounter, liveExtras, personalBands, usualKey, usualOf } from '../../shared/coach-rules.mjs';
import { TEACH_TEXT, createCounter, createTeacher, isLearned, wholeBody } from '../../shared/count.mjs';
import { median, quantile } from '../../shared/geometry.mjs';
import { countWord } from '../../shared/heel.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { sideTilt } from '../../shared/sensor.mjs';
import { serverTime } from './api.js';
import { DIR_TEXT, bodySeries, faceSeries, gateHint, keptFace, quiet, sayWhole, waitReady } from './capture.js';
import { exerciseGuide, placeGuide } from './guide.js';
import { round } from './lib.js';

/** The name a person gave stays as it is in every language. */
export const nameOf = (ex) => (ex.own ? ex.name : t(ex.name));
/** Whether the camera counts a movement of the person's own. */
export const cameraCounts = (ex) => Boolean(ex.own) && ex.does === 'count' && isLearned(ex.learned);
/** What stands beside the words: the video of a movement of one's own, else a figure. Returns the video. env.film(ex) says how to get at it. */
function picture(ex, side, { stage, film }, { alone = false } = {}) {
  if (ex.own && ex.source) return stage.film(film(ex)) ?? null;
  void stage.guide(ex.own ? placeGuide(ex.place) : exerciseGuide(ex.id, side), { alone }); return null;
}

const SIDE_NAME = { R: '오른쪽', L: '왼쪽' };
/**
 * A stopped movement goes on when the person has been back in the start position for a moment, or decides so with the space bar. Who is not back
 * after `max` is never sent on while still out of place: the set ends, and the next one takes a new start position, in case this one was taken badly.
 */
const HOLD = Object.freeze({ min: 3000, steady: 1500, max: 15000, say: { turn: '멈추세요. 가운데로 돌아오세요.', jaw: '멈추세요. 입을 다물고 턱을 가운데로.', phone: '멈추세요. 네발 자세로 돌아오세요.' } });
/** Why a set ended in a stop: out of place, or nothing to be seen of the person any more. */
const OVER = {
  away: ['다음 세트에서 자세를 새로 잡을게요', '이번 세트는 여기까지 할게요.'],
  unseen: ['화면 안에 서면 다시 볼게요', '몸이 안 보여서 이번 세트는 여기까지 할게요.'],
  silent: ['폰 화면이 켜져 있는지 봐 주세요', '폰이 끊겨서 이번 세트는 여기까지 할게요.'],
  often: ['다음에는 더 작고 편하게 하세요', '이번 세트는 여기까지 할게요. 다음에는 더 작고 편하게 하세요.'],
};
const LOG_MS = 95;
/** The phone sends sixty rows a second. After this long without one, its last value says nothing about now. */
const SILENT_MS = 1000;
/** Both legs get the same dose. When the first one was stopped before this much, getting the other one ready for it is not worth it: it is left out too. */
const LEAST = Object.freeze({ sec: 3, reps: 1 });
const medianFeatures = (frames) => { const o = {}; for (const k of Object.keys(frames[0]?.f ?? {})) { const v = median(frames.map((x) => x.f[k]).filter(Number.isFinite)); if (v !== null) o[k] = v; } return o; };

/** Both hands over the head for 1.2 s means "next". Only listened to while waiting. A bad frame or two is not a lowered arm. */
function handsUp(tracker, control) {
  let since = null, seen = 0;
  return tracker.onFrame((x) => {
    if (control.paused) { since = null; return; } // held, or a question is open
    if (x.f?.hands_up && x.ok) { seen = x.t; since ??= x.t; if (x.t - since > 1200) { since = null; control.press('next'); } } else if (x.t - seen > 300) since = null;
  });
}

/** Time to get into place after the words, when nobody raises a hand or presses anything: getting down on the mat takes longer. */
const SETTLE = Object.freeze({ stand: 7000, sit: 10000, mat: 16000 });

/** A question about the video, or a link that has to be opened first, is given this long. */
const ASKED = 30000;
/** The movement on its own, large, while its name and one sentence are said. It goes on by itself, so nobody has to walk back to the computer. */
export async function introduce(ex, sets, env) {
  const { stage, audio, control, tracker } = env; stage.now({ step: ex.id, side: '', live: false });
  const off = tracker ? handsUp(tracker, control) : () => {}, total = SETTLE[ex.place] ?? SETTLE.stand;
  const film = picture(ex, ex.sides === 'each' ? env.firstSide : null, env, { alone: true }), asks = () => ['ask', 'card'].includes(film?.state); film?.play();
  stage.view(ex.view ?? 'front'); stage.title(''); stage.big(nameOf(ex)); stage.sub(doseText(ex, sets)); stage.timer(null); stage.meters([]); stage.draw({});
  stage.hint(tracker ? t`두 손을 들면 바로 시작` : ''); stage.awaitNext(t`시작`); stage.offer(ex.own && ex.does === 'count' && !isLearned(ex.learned) && env.camera ? t`카메라로 세기` : null);
  let spoken = false; const words = sayWhole(ex.own ? ex.name : `${t(ex.name)}. ${t(ex.say)}`, env); void words.done.then(() => { spoken = true; });
  await tracker?.setTask({ kind: 'body', view: ex.view === 'back' ? 'back' : 'front', need: 'upper', turning: true }); // to see the raised hands
  let from = null;
  try { const how = await control.until((ms) => { if ((!spoken && ms < 20000) || (asks() && ms < ASKED)) { from = null; return false; } from ??= ms; return ms - from >= total; }, { accept: ['next', 'teach'], onTick: (ms) => { if (from === null) stage.timer(null); else stage.timer(Math.max(0, total - (ms - from)) / 1000, total / 1000); } }); if (how.type === 'teach') env.teach = true; } finally { off(); words.stop(); stage.timer(null); stage.awaitNext(null); stage.offer(null); stage.hint(''); stage.sub(''); audio.hush(); }
}
/** "6번 3세트", "30초 2세트, 한쪽씩" */
export function doseText(ex, sets) {
  const one = ex.mode === 'turn' ? t`${ex.cycles * 2}번` : ex.reps ? t`${ex.reps}번` : t`${ex.holdSec}초`, times = sets > 1 ? t`${one} ${sets}세트` : one;
  return ex.sides === 'each' ? t`한쪽씩 ${times}` : times;
}

/** usual: how far this person strayed in this exercise on earlier days (usualByDay). */
export async function runExercise(ex, { sets, sensitivity = 1, speakShare = 1, stopRule = 'repeat', firstSide = 'R', usual = {} }, env) {
  const { stage, audio, control, tracker, session, phone } = env;
  const started = serverTime(), t0 = control.time(), sides = ex.sides !== 'each' ? [null] : firstSide === 'L' ? ['L', 'R'] : ['R', 'L'];
  const entry = { exerciseId: ex.id, ...(ex.own ? { name: ex.name } : {}), side: ex.sides === 'each' ? 'both' : ex.sides, startedAt: started, durationMs: 0, sets: 0, reps: 0, tracked: ['live', 'reps', 'turn', 'jaw'].includes(ex.mode), inBandPct: null, cues: [], holds: [], cut: 0, rules: [], sensitivity, pain: null, stopped: false, reason: '' };
  const usesCamera = entry.tracked, blocks = [], limit = STOP_RULES[stopRule] ?? STOP_RULES.repeat, options = { sensitivity, speakShare, ...limit.options };
  let coach = null, unseen = 0, watching = false, pulse = null; const strayed = {}, watched = new Set(), angles = { R: [], L: [] }; // today's bouts, per rule and leg; the legs whose first set is over; how far each turn went

  // The stop. While it lasts, the clock of the exercise stands still.
  const hold = { on: false, since: 0, ms: 0, count: 0, cut: '', back: null }; let shown = ''; // cut: why the set is over, a key of OVER
  const big = (text) => { shown = text; if (!hold.on) stage.big(text); };
  const heldMs = () => hold.ms + (hold.on ? control.time() - hold.since : 0);
  function stopMovement(h, cue = null) {
    if (hold.on || hold.cut) return;
    if (cue) note(cue); // the stop takes the place of its words
    entry.holds.push({ tRel: Math.round(control.time() - t0), rule: h.rule, dir: h.dir === 'plus' ? 'right' : 'left', value: round(h.value, 1), why: h.why, end: null });
    if (++hold.count >= limit.perSet) { entry.holds.at(-1).end = 'set'; hold.cut = 'often'; entry.cut++; return; } // too often in one set: that set is over
    Object.assign(hold, { on: true, since: control.time(), back: null });
    const text = t(HOLD.say[ex.mode] ?? '멈추세요. 시작 자세로 돌아오세요.');
    stage.big(t`멈추기`); stage.cue({ show: RULES[h.rule][h.dir].show, tone: 'stop', rule: h.rule, dir: h.dir }); stage.hint(t`돌아오면 저절로 이어져요`); stage.timer(null); stage.awaitNext(t`이어서`);
    audio.warn(); void audio.say(text, { interrupt: true });
  }
  /** how: 'back' in the start position, 'next' the person's own decision, 'away' not back in time, 'lost' not to be seen when the time was over. */
  function endHold(how) {
    entry.holds.at(-1).end = how; hold.ms += control.time() - hold.since; hold.on = false;
    stage.awaitNext(null); stage.cue(null); stage.hint('');
  }
  function goOn(how) {
    if (!hold.on) return;
    endHold(how); coach?.release(); stage.big(shown); audio.start(); void audio.say(t`이어서`, { interrupt: true });
  }
  function watchHold() {
    if (!hold.on) return;
    const at = control.time(); hold.back = coach?.inside() && (tag.phase === 'hold' || ex.mode !== 'reps') ? hold.back ?? at : null; // a squat has to stand again
    if (at - hold.since >= HOLD.min && hold.back !== null && at - hold.back >= HOLD.steady) goOn('back');
    else if (at - hold.since >= HOLD.max) { const gone = coach?.seen() === false; endHold(gone ? 'lost' : 'away'); hold.cut = !gone ? 'away' : ex.mode === 'phone' ? 'silent' : 'unseen'; entry.cut++; }
  }
  const offNext = control.on((type) => { if (type === 'next') goOn('next'); });
  /** Waits until fn says so, on the clock of the exercise. A set that was cut short ends at once. */
  async function active(fn, { onTick } = {}) {
    const before = heldMs(), own = (ms) => ms - (heldMs() - before);
    await control.until((ms) => { pulse?.(); watchHold(); return !hold.on && (hold.cut || fn(own(ms))); }, { onTick: (ms) => { if (!hold.on && !hold.cut) onTick?.(own(ms)); } });
  }

  // What was seen while exercising, about ten rows a second, for looking at it again later. Resting is not recorded.
  const log = { t0: performance.now(), startedAt: serverTime(), frames: [], tilt: [] }, tag = { set: 0, side: '', phase: 'hold' };
  let logging = false;
  const offLog = usesCamera ? tracker.onFrame((x) => {
    const at = x.t - log.t0; if (!logging || control.paused || at < (log.frames.at(-1)?.t ?? -LOG_MS) + LOG_MS) return;
    log.frames.push({ t: at, ok: x.ok, averaged: x.averaged, f: x.f, j: x.j, angles: x.angles, headYaw: x.headYaw, lm: x.lm, face: keptFace(x.face), tag: { ...tag, phase: hold.on ? 'stop' : tag.phase } });
  }) : () => {};
  const series = () => (log.frames.length ? (ex.view === 'face' ? faceSeries : bodySeries)(log, env.keep) : log.tilt.length ? { t0: log.startedAt, fps: 20, columns: ['tRel', 'set', 'side', 'phase', 'tilt'], rows: log.tilt } : null);

  const note = (cue) => entry.cues.push({ tRel: Math.round(control.time() - t0), rule: cue.rule, dir: cue.dir === 'plus' ? 'right' : 'left', value: round(cue.value, 1), spoken: cue.spoken });
  const speak = (cue) => {
    if (!cue) return;
    stage.cue(cue);
    if (cue.tone === 'fix') { if (!cue.spoken || !audio.speaks) audio.fix(); if (cue.spoken) void audio.say(t(cue.say), { interrupt: true }); note(cue); } else void audio.say(t(cue.say));
  };
  const finishCoach = () => {
    if (!coach) return;
    const b = coach.summary(), side = ex.sides === 'each' ? tag.side : null; blocks.push({ side, ...b }); coach = null; pulse = null;
    for (const r of b.rules) (strayed[usualKey(r.id, side)] ??= []).push(...r.bouts);
    if (b.rules.some((r) => r.bouts.length)) watched.add(side);
  };
  /** The very first set of a movement is only watched: what this person usually does decides how much is said from the next set on. One set, however little it showed. */
  function coachFor(rules) {
    const side = ex.sides === 'each' ? tag.side : null, { bands, known } = personalBands({ rules, side, past: usual, bouts: strayed });
    watching = !known && !watched.has(side);
    return createCoach({ rules, bands, options: { ...options, watch: watching } });
  }
  const WATCH_TEXT = t`평소처럼 하세요. 이번에는 지켜만 볼게요`; let watchFrom = 0;
  /** Said once in a visit, and gone from the screen before anybody takes it for the whole task. */
  const tellWatch = () => { watchFrom = control.time(); stage.hint(WATCH_TEXT); const first = !env.told; env.told = true; return first ? control.race(audio.say(WATCH_TEXT, { interrupt: true })) : null; };
  const watchHint = () => (watching && control.time() - watchFrom < 6000 ? WATCH_TEXT : '');

  /** A quiet moment at the start: the person's own position is the reference, not a textbook posture. */
  async function reference(rules, stance) {
    stage.hint(t`그대로 계세요`, 'good'); stage.follow('start');
    const fr = [], off = tracker.onFrame((x) => { if (!x.ok || x.reason || control.paused) return; fr.push(x); while (fr[0].t < x.t - 1800) fr.shift(); }), offPause = control.on((type) => { if (type === 'resumed') fr.length = 0; }); // moved while paused: look again
    try { await control.until((ms) => ((ms > 1500 && fr.length >= 12) || (ms > 4000 && fr.length >= 6)) && (ms > 7000 || quiet(fr)), { timeout: 12000 }); } finally { off(); offPause(); }
    const start = medianFeatures(fr);
    if (fr.length < 6) return lost(t`이번 세트는 시간만 잴게요`);
    const list = rules.map((r) => (r.ref === 'toward_center' ? { ...r, ref: (start.pelvis_shift ?? 0) * 0.5, hold: false } : r)); // looking for the middle starts outside it
    coach = coachFor(list);
    coach.calibrate(fr.map((x) => ({ ok: x.ok, f: liveExtras(x.f, start, { stance }) })));
    stage.overlay.lock(true); // from here on a shift of the body is a shift on the screen
    if (watching) await tellWatch();
    return start;
  }
  /** Coaching without a trusted reference would invent faults, so the set goes on as a plain timer. */
  async function lost(text) { stage.hint(text, 'warn'); void audio.say(text, { interrupt: true }); unseen++; await control.sleep(1500); return null; }
  let tip = ''; // what the screen says instead of nothing while a set runs
  const easier = () => (env.advice && control.time() < env.advice.until ? env.advice.text : ''); // how to go on with less pain
  const follow = (start, { stance = null, phase = () => 'hold', seated = false, onFrame } = {}) => { let told = -Infinity; return tracker.onFrame((x) => {
    if (control.paused || !coach) return;
    onFrame?.(x);
    const r = coach.push({ t: x.t, f: x.ok ? liveExtras(x.f, start, { stance }) : null, ok: x.ok, phase: hold.on || hold.cut ? 'rest' : phase(x) });
    if (r.tracking === 'lost') { if (x.t - told > 2000) { told = x.t; stage.hint(x.lm ? gateHint(x) || t`몸이 잘 안 보여요` : t`화면 안으로 들어와 주세요`, 'warn'); } stage.meters([]); return; } // what to do, not only what is wrong; a new reason not in every picture
    told = -Infinity;
    if (!hold.on) stage.hint(tip || easier() || watchHint(), '');
    const rank = coach.order(); if (r.tracking === 'ok') stage.meters([...r.rules].sort((a, b) => rank.indexOf(a.id) - rank.indexOf(b.id))); // one unclear picture leaves them as they are
    const out = r.rules.some((q) => q.level === 'out'), k = tracker.scale, shift = coach.ref('pelvis_shift') ?? coach.ref('pelvis_shift_up');
    const lm = x.lm, ank = lm ? ((lm[27].x + lm[28].x) / 2) * x.w : 0;
    if (x.kind === 'body') stage.draw({ plumb: seated ? 'hip' : 'ankle', tone: out ? 'warn' : 'ok', ...(shift !== null && !seated && !watching ? { refX: ank + ((x.view === 'back' ? 1 : -1) * shift) / k, bandPx: (coach.band('pelvis_shift') ?? coach.band('pelvis_shift_up')) / k } : {}) });
    else stage.draw({ tone: out ? 'warn' : 'ok' });
    if (r.hold) stopMovement(r.hold, r.cue); else if (!hold.on && !hold.cut) speak(r.cue);
  }); };

  async function ready(needStill = true) {
    const step = { view: ex.view, need: ex.need, kind: 'coach' };
    if (await waitReady(step, env, { timeout: 90000, needStill })) return true;
    await lost(t`몸을 못 찾았어요. 시간만 잴게요.`); return false;
  }
  /** Counts down on the clock of the exercise and returns the seconds done. once: a stop ends this part, because going on in the middle of a turn makes no sense. */
  async function counted(sec, { pace = null, once = false } = {}) {
    let last = Math.ceil(sec), beat = -1, done = 0; const stops = hold.count;
    await active((ms) => ms >= sec * 1000 || (once && hold.count > stops), { onTick: (ms) => {
      const left = sec - ms / 1000; done = Math.min(sec, ms / 1000); stage.timer(left, sec);
      if (Math.ceil(left) !== last) { last = Math.ceil(left); if (last <= 3 && last > 0) audio.tick(); }
      if (pace) { const cyc = pace.inSec + pace.outSec, pos = (ms / 1000) % cyc, k = Math.floor(ms / 1000 / cyc) * 2 + (pos < pace.inSec ? 0 : 1); if (k !== beat) { beat = k; stage.follow(k % 2 ? 'out' : 'in'); audio.breath(k % 2 ? 'out' : 'in'); if (k < 4) void audio.say(k % 2 ? t`내쉬고` : t`들이쉬고`, { interrupt: true }); big(k % 2 ? t`내쉬기` : t`들이쉬기`); } }
    } });
    return done;
  }
  const wait = (ms) => active((at) => at >= ms);

  /** dose: { sec, reps } what the first leg really did, when its set was cut short. Each returns what was done. */
  const MODES = {
    async live(side, dose) {
      const ok = await ready();
      const start = ok ? await reference(ex.rules, side) : null, off = start ? follow(start, { stance: side, seated: ex.need === 'seated' }) : () => {};
      audio.start(); stage.follow('stay'); big(side ? t(`${SIDE_NAME[side]} 발`) : t(ex.word ?? '버티기'));
      try { return { sec: await counted(dose?.sec ?? ex.holdSec, { pace: ex.breathPace }) }; } finally { off(); finishCoach(); }
    },
    async reps() {
      const start = (await ready()) ? await reference(ex.rules) : null; stage.follow(null);
      if (!start) { audio.start(); for (let i = 1; i <= ex.reps; i++) { stage.big(`${i} / ${ex.reps}`); audio.tick(); await control.sleep(5000); entry.reps++; } return; }
      const by = ex.depthBy ?? 'hip_y', rc = createRepCounter({ standY: start[by], legLen: start.leg_len, on: Math.min(0.1, (ex.minDepth ?? 0.12) * 0.8), minDepth: ex.minDepth ?? 0.12 });
      let state = { phase: 'hold' }, done = 0, doneAt = null, small = 0; tip = ''; // a squat that was stopped, or done while the screen says stop, does not count
      const off = follow(start, { phase: () => state.phase === 'hold' ? 'rest' : state.phase, onFrame: (x) => { if (!x.ok) return; state = rc.push(x.f[by], x.t); tag.phase = state.phase; if (state.small && ++small >= 2) tip = t`작은 움직임은 세지 않아요. 편한 만큼만 해요`; if (state.counted) { small = 0; tip = ''; } if (state.counted && !hold.on && !hold.cut) { audio.tick(); entry.reps++; big(`${++done} / ${ex.reps}`); if (done >= ex.reps) doneAt = control.time(); } } });
      audio.start(); big(`0 / ${ex.reps}`);
      try { await active((ms) => (doneAt !== null && control.time() - doneAt > 700) || ms >= ex.reps * 12000); } finally { off(); finishCoach(); }
    },
    async turn() {
      const ok = await ready(), start = ok ? await reference(ex.rules) : null;
      let dir = 'C', centre = [], seen = [], from = null, base = null; // a turn is measured from the middle just before it; who is already on the way to the next side is not in the middle
      const read = (x) => (ex.turn === 'neck' ? x.headYaw : x.f?.shoulder_yaw);
      const off = start ? follow(start, { seated: true, onFrame: (x) => { const v = x.ok && !hold.on ? read(x) : null; if (v === null || v === undefined) return; if (dir === 'C') centre.push([x.t, v]); else if (from !== null) seen.push((dir === 'R' ? 1 : -1) * (v - from)); } }) : () => {};
      audio.start();
      try {
        turns: for (let i = 0; i < ex.cycles; i++) for (const d of ['R', 'L']) {
          dir = tag.phase = 'C'; centre = []; stage.timer(null); stage.laps(i * 2 + (d === 'L'), ex.cycles * 2); stage.follow('C'); big(t`가운데`); await wait(i || d === 'L' ? 2500 : 1500);
          if (hold.cut) break turns;
          const still = base === null ? centre : centre.filter(([, v]) => Math.abs(v - base) < 12), mid = still.filter(([at]) => at > still.at(-1)[0] - 700).map(([, v]) => v); from = mid.length ? median(mid) : base; base ??= from;
          dir = tag.phase = d; seen = []; stage.follow(d); big(t(DIR_TEXT[d])); void audio.say(t(DIR_TEXT[d]), { interrupt: true });
          const stops = hold.count; await counted(ex.holdSec, { once: true });
          if (hold.cut) break turns;
          if (hold.count === stops) { entry.reps++; if (seen.length > 9) angles[d].push(quantile(seen, 0.8)); } // a turn that was stopped does not count
        }
      } finally { off(); stage.laps(0); stage.follow(null); finishCoach(); }
      if (ex.turn === 'neck' && angles.R.length && angles.L.length) entry.turn = { r: round(median(angles.R), 0), l: round(median(angles.L), 0) };
    },
    async jaw() {
      const start = (await waitReady({ view: 'face', kind: 'coach' }, env, { timeout: 90000 })) ? await reference(ex.rules) : await lost(t`얼굴을 못 찾았어요. 시간만 잴게요.`), off = start ? follow(start, {}) : () => {};
      const half = (ex.repSec * 1000) / 2;
      audio.start();
      try {
        for (let i = 1; i <= ex.reps && !hold.cut; i++) {
          tag.phase = 'open'; stage.follow('open'); big(t`${i} / ${ex.reps} 벌리기`); void audio.say(t`벌리고`); await wait(half);
          if (hold.cut) break;
          tag.phase = 'close'; stage.follow('close'); big(t`${i} / ${ex.reps} 닫기`); void audio.say(t`닫고`); await wait(half); if (!hold.cut) entry.reps++;
        }
      } finally { off(); finishCoach(); }
    },
    async phone(side, dose) {
      const goal = dose?.reps ?? ex.reps; let reps = 0, ref = null, off = () => {}; const linked = phone?.state.connected && (await phone.sensor(true, ex.phone));
      try {
        if (linked) {
          stage.hint(t`폰을 허리 아래에 가로로 올려 주세요. 충전 구멍은 오른쪽`); void audio.say(t`폰을 허리 아래에 가로로 올리고, 자세를 잡으세요.`, { interrupt: true });
          const alive = await control.until(() => phone.alive(), { timeout: 20000 });
          if (alive.type !== 'timeout') {
            entry.tracked = true; const quiet = []; let lastT = 0, heard = performance.now(), told = false;
            coach = coachFor(ex.rules);
            pulse = () => { // the screen of the phone went dark, or it is out of reach
              if (!ref || !coach || control.paused || performance.now() - heard < SILENT_MS) return;
              if (coach.push({ t: serverTime(), f: null, ok: false }).tracking !== 'lost' || told) return;
              told = true; stage.meters([]); if (!hold.on) stage.hint(t`폰이 끊겼어요`, 'warn');
            };
            off = phone.onRows((rows) => { heard = performance.now(); if (told) { told = false; if (!hold.on) stage.hint(watchHint(), ''); } for (const r of rows) {
              const tilt = sideTilt(r.slice(1)); if (control.paused || r[0] - lastT < 45) continue; lastT = r[0];
              if (ref === null) { quiet.push({ ok: true, f: { imu_tilt: tilt } }); continue; }
              if (!coach) continue;
              const o = coach.push({ t: r[0], f: { imu_tilt: tilt }, phase: hold.on || hold.cut ? 'rest' : 'hold' }); stage.meters(o.rules);
              if (logging) log.tilt.push([round(r[0] - log.startedAt, 0), tag.set, tag.side, hold.on ? 'stop' : 'hold', round(tilt, 2)]);
              if (o.hold) stopMovement(o.hold, o.cue); else if (!hold.on && !hold.cut) speak(o.cue);
            } });
            await control.sleep(6000, { accept: ['next'] }); coach.calibrate(quiet.slice(-30)); ref = true;
          }
        }
        if (!ref) { if (linked) stage.hint(t`폰이 끊겨서 시간만 잴게요`); await control.sleep(4000, { accept: ['next'] }); }
        stage.hint(''); if (coach && watching) await tellWatch(); audio.start();
        for (let i = 1; i <= goal && !hold.cut; i++) { big(`${side ? `${t(SIDE_NAME[side])} ` : ''}${i} / ${goal}`); stage.follow('again'); audio.tick(); await counted(ex.repSec); if (!hold.cut) { entry.reps++; reps++; } }
      } finally { off(); finishCoach(); if (linked) void phone.sensor(false, ex.phone); } // also when it is skipped while the phone is still being placed
      return { reps };
    },
    async timer(side) {
      if (side && side !== sides[0]) await control.sleep(6000, { accept: ['next'] }); audio.start(); // turning over takes a moment
      if (ex.reps) for (let i = 1; i <= ex.reps; i++) { stage.big(`${side ? `${t(SIDE_NAME[side])} ` : ''}${i} / ${ex.reps}`); stage.follow('again'); if (i > 1 && i === ex.reps) void audio.say(t`마지막 한 번`, { interrupt: true }); else audio.tick(); await counted(ex.repSec); entry.reps++; }
      else { stage.follow('stay'); big(side ? t(SIDE_NAME[side]) : ex.breathPace ? t`숨쉬기` : t`천천히`); await counted(ex.holdSec, { pace: ex.breathPace }); }
    },
  };

  // ---- a movement of the person's own ----
  let film = null, cam = null, blind = false, known = ex.own && isLearned(ex.learned) ? ex.learned : null;
  /** The clock starts with the video. Without one it starts all the same, and says so. */
  async function rolling() {
    if (!film) return; film.restart(); if (['ask', 'card'].includes(film.state)) return;
    const runs = () => film.state === 'playing'; if (!runs()) stage.hint(t`영상을 불러오고 있어요`); stage.awaitNext(t`바로 하기`);
    let how; try { how = await control.until(() => runs() || film.state === 'trouble', { timeout: 15000, accept: ['next'] }); } finally { stage.awaitNext(null); }
    if (runs() || how.type === 'next') stage.hint(''); else { if (film.state !== 'trouble') stage.hint(t`영상 없이 할게요`, 'warn'); void audio.say(t`이번 세트는 시간만 잴게요`, { interrupt: true }); }
  }
  /** Three times in front of the camera. Returns { counter } when it can count from here on, else { found }: how many were seen all the same. */
  async function teach() {
    film?.show(false); if (!film) void stage.guide(null); stage.draw({}); stage.timer(null); let found = 0;
    try {
      for (let turn = 0; turn < 2; turn++) {
        const upright = ex.place === 'stand', place = upright ? t(TEACH_TEXT.unseen) : t`온몸이 보이게 해 주세요`; stage.big('0 / 3'); if (!turn) { stage.hint(place); void audio.say(t`머리부터 발까지 보이게요. 세 번 해요.`, { interrupt: true }); }
        let since = null; await control.until((ms) => { const x = cam.recent(300).at(-1), there = x && wholeBody(x.lm); since = there ? since ?? ms : null; return (there && ms - since > 1200) || (ms > 15000 && Boolean(x?.lm)); }, { timeout: 40000 }); // on the mat a hand or a foot may stay hidden
        const teacher = createTeacher(); let now = teacher.now, seenAt = control.time(), told = 0; stage.hint(t`세 번 천천히 해 주세요`);
        const off = cam.onFrame((x) => { if (control.paused || now.state !== 'show') return; now = teacher.push(x); if (x.lm) seenAt = control.time(); if (now.found > told) { told = now.found; stage.big(`${told} / 3`); audio.tick(); } });
        try { await control.until((ms) => now.state !== 'show' || control.time() - seenAt > 8000 || (ms > 45000 && !told), { timeout: 120000 }); } finally { off(); }
        if (now.state === 'done') { stage.big('3 / 3'); audio.done(); known = now.learned; void env.learn?.(ex, known); return { counter: teacher.counter(), found: 3 }; }
        found = now.found; const missing = t(TEACH_TEXT[control.time() - seenAt > 3000 ? 'unseen' : now.why] ?? TEACH_TEXT.small); stage.hint(missing, 'warn'); audio.fix(); void audio.say(missing, { interrupt: true }); await control.sleep(4000, { accept: ['next'] });
      }
      return { found };
    } finally { if (film) { film.show(true); film.restart(); } else void picture(ex, null, env); }
  }
  /** A camera that does not open is no reason not to do the movement. */
  async function eyes() {
    if (cam) return true; stage.big(''); stage.hint(t`카메라를 켜는 중`);
    cam = await control.race(env.camera?.() ?? null).catch((e) => { if (e?.type) throw e; return null; }); stage.hint('');
    if (cam) await cam.setTask({ kind: 'body', view: 'front', need: 'upper', average: false }); // any way they stand, sit or lie is fine here
    blind = !cam; return Boolean(cam); // asked once for all sets
  }
  async function counting(side, dose) {
    const reps = dose?.reps ?? ex.reps, base = entry.reps; let n = 0, full = null, ended = false, counter = null, hinted = 0, last = 0; const show = () => { stage.lift(0); stage.big(`${n} / ${reps}`); };
    const add = (k, aloud = false) => {
      n = Math.max(0, Math.min(500, n + k)); entry.reps = base + n; full = n >= reps ? full ?? control.time() : null; show(); if (k < 0) return;
      if (n === reps - 1 && n > 0) void audio.say(t`마지막 한 번`, { interrupt: true }); else if (aloud && audio.speaks && n <= 25) void audio.say(getLang() === 'ko' ? countWord(n) : String(n), { interrupt: true }); else audio.tick();
    };
    if (env.teach || (known && !blind)) {
      const again = env.teach; env.teach = false;
      if (await eyes()) { if (again || !known) { const got = await teach(); counter = got.counter ?? null; n = Math.min(got.found, 500); entry.reps = base + n; } else counter = createCounter(known); } else stage.hint(t`카메라가 안 켜져요. 직접 셀게요`, 'warn');
    }
    const hand = !counter; stage.tally(true, { hand }); stage.teach(env.camera ? (known ? t`다시 가르치기` : t`카메라로 세기`) : null); if (n >= reps) full = control.time(); show(); if (hand) { stage.hint(t`하나 할 때마다 눌러 주세요`); stage.awaitNext(t`하나`); } else { entry.tracked = true; stage.hint(''); }
    const say = (text, ms = 5000, tone = '') => { hinted = control.time() + ms; stage.hint(text, tone); }, began = control.time(); let lost = false, small = 0;
    const offKeys = control.on((type) => { if (control.paused) return; if (type === 'more' || (type === 'next' && hand && full === null)) add(1); else if (type === 'less') add(-1); else if (type === 'enough') ended = true; });
    const offCam = counter ? cam.onFrame((x) => {
      if (control.paused || ended) return; const s = counter.push(x);
      if (!s.seen) { if (!lost) { lost = true; stage.lift(0); say(t`몸이 잘 안 보여요`, Infinity, 'warn'); } return; } if (lost) { lost = false; hinted = 0; stage.hint(''); }
      stage.lift(s.p); if (s.small && ++small >= 2) { small = 0; say(t`작은 움직임은 세지 않아요. 편한 만큼만 해요`); }
      if (!s.counted) return; small = 0; last = control.time(); add(1, true); const pace = counter.pace(); if (pace && control.time() > hinted + 6000) say(pace === 'fast' ? t`보여 준 것보다 빨라요` : t`처음보다 작아졌어요`);
    }) : () => {};
    try {
      await control.until(() => ended || (full !== null && control.time() - full > 900), { onTick: () => { const at = control.time(); if (hand) return; if (hinted && at > hinted) { hinted = 0; stage.hint(''); } if (!hinted && !last && at - began > 20000) { last = at; say(t`안 세어지면 더하기를 눌러 주세요`, 8000); } } });
    } finally { offKeys(); offCam(); stage.tally(false); stage.teach(null); stage.lift(0); stage.awaitNext(null); }
    return { reps: n };
  }
  MODES.own = async (side, dose) => {
    if (side && side !== sides[0]) await control.sleep(6000, { accept: ['next'] }); // turning over takes a moment
    if (ex.does === 'count') { film?.restart(); audio.start(); return counting(side, dose); }
    await rolling(); audio.start(); big(side ? t(SIDE_NAME[side]) : ''); return { sec: await counted(dose?.sec ?? ex.holdSec) };
  };

  const wrapUp = () => {
    film?.pause(); if (ex.own) { stage.tally(false); stage.teach(null); }
    offLog(); offNext(); logging = false;
    entry.durationMs = Math.round(control.time() - t0);
    const seen = blocks.filter((b) => b.inBandPct !== null);
    if (usesCamera && !seen.length && unseen) entry.tracked = false;
    if (seen.length) entry.inBandPct = Math.round(seen.reduce((s, b) => s + b.inBandPct, 0) / seen.length);
    const per = new Map();
    for (const b of blocks) for (const r of b.rules) { const k = usualKey(r.id, b.side), p = per.get(k) ?? { id: r.id, ...(b.side ? { side: b.side } : {}), cues: 0, pct: [], band: null }; p.cues += r.cues; p.band = r.band ?? p.band; if (r.inBandPct !== null) p.pct.push(r.inBandPct); per.set(k, p); }
    entry.rules = [...per].map(([k, { pct, ...p }]) => ({ ...p, band: round(p.band, 1), usual: round(usualOf(strayed[k] ?? []), 1), inBandPct: pct.length ? Math.round(pct.reduce((a, b) => a + b, 0) / pct.length) : null }));
    stage.timer(null); stage.meters([]); stage.draw({}); stage.follow(null); stage.cue(null); stage.awaitNext(null); stage.rest(false); stage.overlay.lock(false);
  };

  const face = (side) => { film = picture(ex, side, env, { alone: !usesCamera }); };
  await tracker?.setTask(usesCamera ? (ex.view === 'face' ? { kind: 'face', average: false } : { kind: 'body', view: ex.view, need: ex.need, average: env.average !== false, head: ex.turn === 'neck', turning: ex.mode === 'turn' || Boolean(ex.overhead) }) : null);
  stage.view(ex.view ?? 'front'); stage.sub('');
  try {
    for (let s = 1; s <= sets; s++) {
      let dose = null; // both legs do the same: the second one no more than the first really did
      for (const side of sides) {
        stage.big(''); stage.timer(null); stage.hint(''); stage.rest(false); stage.overlay.lock(false); face(side); stage.now({ step: ex.id, side, live: true });
        stage.title(side ? `${nameOf(ex)}, ${t(SIDE_NAME[side])}` : nameOf(ex)); if (side) void audio.say(t(SIDE_NAME[side]), { interrupt: true });
        Object.assign(hold, { on: false, ms: 0, count: 0, cut: '' }); Object.assign(tag, { set: s, side: side ?? '', phase: 'hold' }); logging = true;
        const did = await MODES[ex.mode](side, dose), other = sides[sides.indexOf(side) + 1];
        logging = false; audio.done(); film?.pause(); finishCoach(); stage.cue(null); stage.now({ live: false });
        if (hold.cut && other && did) dose = { sec: Math.round(did.sec ?? 0), reps: did.reps ?? 0 };
        const leave = dose !== null && other && dose.sec < LEAST.sec && dose.reps < LEAST.reps, next = leave ? undefined : other, lastBlock = s === sets && !next;
        if (hold.cut) {
          const [text, words] = OVER[hold.cut].map((x) => t(x)), too = leave ? t`${t(SIDE_NAME[other])}도 건너뛸게요.` : '';
          stage.big(t`여기까지`); stage.timer(null); stage.hint(text);
          await control.race(audio.say(too ? `${words} ${too}` : words, { interrupt: true })); await control.sleep(1500, { accept: ['next'] });
        }
        if (!lastBlock && ex.restSec) {
          stage.big(t`쉬기`); stage.rest(true); if (next) face(next); void audio.say(next ? `${t`쉬세요. 다음은 ${t(SIDE_NAME[next])}.`}${dose ? ` ${t`방금 한 만큼만 해요.`}` : ''}` : t`쉬세요`, { interrupt: !hold.cut }); stage.hint(next ? t`다음은 ${t(SIDE_NAME[next])}` : t`${sets}세트 중 ${s}세트 끝`); stage.awaitNext(t`바로 하기`); stage.meters([]);
          await control.until((ms) => ms >= ex.restSec * 1000, { accept: ['next'], onTick: (ms) => stage.timer(ex.restSec - ms / 1000, ex.restSec) }); stage.awaitNext(null);
        }
        if (leave) break;
      }
      entry.sets = s;
    }
  } catch (e) {
    if (e?.type) { entry.stopped = true; entry.reason = e.value?.reason ?? e.type; }
    wrapUp();
    if (entry.durationMs > 3000 || /^(pain|redflag)/.test(entry.reason)) session.addExercise(entry, series()); // a slip of the key is not a try; pain always counts
    throw e;
  }
  wrapUp(); session.addExercise(entry, series());
  return entry;
}
