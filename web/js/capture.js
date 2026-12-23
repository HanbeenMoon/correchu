// Runs one measurement step: get into place, count down, record, summarise, judge the quality.
import { GATE_TEXT } from '../../shared/features.mjs';
import { regionNames } from '../../shared/landmarks.mjs';
import { median, sd } from '../../shared/geometry.mjs';
import { QUALITY_TEXT, summarizeBendSide, summarizeSide, summarizeSingleLeg, summarizeSquat, summarizeStatic, summarizeTurn } from '../../shared/measure.mjs';
import { summarizeBreath, summarizeDeepBreath } from '../../shared/breath.mjs';
import { countWord, createHeelCounter, summarizeHeel, timesWord } from '../../shared/heel.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { FACE_TEXT, summarizeJawClosed, summarizeJawOpen } from '../../shared/jaw.mjs';
import { createRepCounter } from '../../shared/coach-rules.mjs';
import { summarizeBend } from '../../shared/sensor.mjs';
import { serverTime } from './api.js';
import { stepGuide } from './guide.js';
import { josa, round } from './lib.js';
import { secondSummary } from './second.js';
import { yawSeries } from './phonehub.js';

/** Which face points are kept of every picture. */
const FACE_KEEP = [33, 263, 133, 362, 159, 386, 145, 374, 70, 300, 105, 334, 107, 336, 129, 358, 152, 175, 199, 200, 469, 471, 474, 476, 13, 14, 61, 291, 168];
/** Only those points, under their own numbers. */
export const keptFace = (face) => (face ? Object.fromEntries(FACE_KEEP.map((i) => [i, face[i]])) : null);
export const DIR_TEXT = { R: '오른쪽', L: '왼쪽', C: '가운데' };

/** Short instruction for a frame that cannot be used. */
export function gateHint(frame) {
  if (!frame) return t`카메라를 켜는 중`;
  if (frame.kind === 'face') return t(FACE_TEXT[frame.reason] ?? '');
  if (frame.reason === 'out_of_frame') {
    const parts = regionNames(frame.missing).map((x) => t(x)), list = parts.join(', ');
    return getLang() === 'ko' ? `${list}${josa(parts.at(-1), '이', '가')} 안 보여요` : t`${list}이 안 보여요`;
  }
  return t({ no_person: '화면 앞에 서 주세요', turned: '몸을 똑바로 돌려 주세요', wrong_side: '반대쪽으로 돌아 주세요', wrong_way: frame.view === 'back' ? '뒤로 돌아 주세요' : '앞을 봐 주세요', not_side: '옆으로 돌아 주세요', model_error: '움직임을 읽다가 멈췄어요' }[frame.reason] ?? GATE_TEXT[frame.reason] ?? '');
}
export const qualityText = (q) => (q?.reasons ?? []).map((r) => t(QUALITY_TEXT[r] ?? '')).filter(Boolean).join(', ');

/** Collects frames while fn runs. Frames get t relative to the start. */
export function recorder(tracker) {
  const frames = [], t0 = performance.now(), startedAt = serverTime(t0);
  const off = tracker.onFrame((x) => { if (x.t >= t0) frames.push({ ...x, t: x.t - t0 }); });
  return { frames, t0, startedAt, stop() { off(); return frames; } };
}

/** Frames as a table. Frames of an exercise carry a tag ({ set, side, phase }), which becomes the columns after the time. `looks`: 2 when picture and mirror image were averaged. */
const tagNames = (fr) => Object.keys(fr[0]?.tag ?? {});
export function bodySeries(rec, { landmarks }) {
  const fr = rec.frames, tags = tagNames(fr), keys = [...new Set(fr.flatMap((x) => (x.f ? Object.keys(x.f) : [])))];
  const extra = ['ok', 'headYaw', ...(fr.some((x) => x.chestR) ? ['chestR_dy', 'chestL_dy'] : [])];
  return {
    t0: rec.startedAt, fps: fr.length > 1 ? round((1000 * (fr.length - 1)) / (fr.at(-1).t - fr[0].t), 1) : 0, looks: fr.some((x) => x.averaged) ? 2 : 1,
    columns: ['tRel', ...tags, ...keys, ...extra],
    rows: fr.map((x) => [round(x.t, 0), ...tags.map((k) => x.tag[k]), ...keys.map((k) => (x.f && Number.isFinite(x.f[k]) ? round(x.f[k], 2) : null)), x.ok ? 1 : 0, round(x.headYaw ?? null, 2), ...(extra.length > 2 ? [round(x.chestR?.dy ?? null, 3), round(x.chestL?.dy ?? null, 3)] : [])]),
    ...(landmarks ? { landmarks: { names: 'mp33', scale: 10000, frames: fr.map((x) => (x.lm ? x.lm.flatMap((p) => [Math.round(p.x * 1e4), Math.round(p.y * 1e4), Math.round((p.z ?? 0) * 1e4), Math.round((p.visibility ?? 1) * 1e4)]) : [])) } } : {}),
  };
}
/**
 * The whole face once per step, averaged: with the mouth closed and, where it was opened, at the widest. The middle line of the face is the
 * weakest part of the jaw values. With these points a better one can be worked out later for old records too.
 */
const MESH = 478;
function faceMesh(frames, open) {
  const ok = frames.filter((x) => x.ok && x.face?.length >= MESH && Number.isFinite(x.j?.gap)).sort((a, b) => a.j.gap - b.j.gap), part = open ? Math.ceil(ok.length / 5) : ok.length;
  if (ok.length < 15) return null;
  const mean = (xs) => Array.from({ length: MESH }, (_, i) => ['x', 'y', 'z'].map((k) => Math.round((1e4 * xs.reduce((s, x) => s + (x.face[i][k] ?? 0), 0)) / xs.length))).flat();
  return { names: 'face478', scale: 10000, closed: mean(ok.slice(0, part)), ...(open ? { open: mean(ok.slice(-part)) } : {}) };
}
export function faceSeries(rec, { landmarks }, { open = false } = {}) {
  const keys = ['jaw_dev', 'jaw_angle', 'mouth_tilt', 'gap', 'irisPx'], fr = rec.frames, tags = tagNames(fr), mesh = landmarks ? faceMesh(fr, open) : null;
  return {
    t0: rec.startedAt, fps: fr.length > 1 ? round((1000 * (fr.length - 1)) / (fr.at(-1).t - fr[0].t), 1) : 0,
    columns: ['tRel', ...tags, ...keys, 'yaw', 'pitch', 'roll', 'ok'],
    rows: fr.map((x) => [round(x.t, 0), ...tags.map((k) => x.tag[k]), ...keys.map((k) => round(x.j?.[k] ?? null, 2)), ...['yaw', 'pitch', 'roll'].map((k) => round(x.angles?.[k] ?? null, 2)), x.ok ? 1 : 0]),
    ...(landmarks ? { landmarks: { names: 'face29', index: FACE_KEEP, scale: 10000, frames: fr.map((x) => (x.face ? FACE_KEEP.flatMap((i) => [Math.round(x.face[i].x * 1e4), Math.round(x.face[i].y * 1e4), Math.round((x.face[i].z ?? 0) * 1e4)]) : [])) } } : {}),
    ...(mesh ? { mesh } : {}),
  };
}

export const taskFor = (step, { average = true } = {}) => (step.view === 'sensor' ? null // the phone measures; the camera rests
  : step.view === 'face' ? { kind: 'face', average }
  : { kind: 'body', view: step.view, need: ['breath', 'breath_deep'].includes(step.kind) ? 'upper' : step.need, average, head: step.kind === 'turn' && step.turn === 'neck', turning: step.kind === 'turn' });

/** Nobody moves: neither leaning nor going up or down. A squat has no lean at all, so both are looked at. */
export function quiet(frames, lean = 'trunk_lean') {
  const col = (k) => frames.map((x) => x.f?.[k]).filter(Number.isFinite), tilt = col(lean), high = col('hip_y'), size = median(col('trunk_len'));
  return (tilt.length < 4 || sd(tilt) < 1) && (high.length < 4 || !(size > 0) || sd(high) < size * 0.025);
}

/** Says a text to its end: what a pause has cut off is said once more when the run goes on. stop() when nobody needs it any more. */
export function sayWhole(text, { audio, control }) {
  let off = () => {}, over = false, cut = false, turn = 0;
  const done = new Promise((resolve) => {
    const say = (interrupt) => { const mine = ++turn; void audio.say(text, { interrupt }).then(() => { if (mine === turn) { off(); resolve(); } }); };
    off = control.on((type) => {
      if (type === 'paused') { cut = true; turn++; }
      if (type === 'resumed' && cut) { cut = false; setTimeout(() => { if (!over) say(false); }, 0); } // after skip and stop had their say
    });
    say(true);
  });
  return { done, stop() { over = true; off(); } };
}

/** Waits until the person is in place and quiet. Speaks one hint at a time. */
export async function waitReady(step, env, { timeout = 60000, needStill = true } = {}) {
  const { tracker, control, stage, audio } = env, body = step.view !== 'face';
  let since = null, lastSay = -Infinity, lastHint = '';
  const res = await control.until((ms) => {
    const f = tracker.recent(400), last = f.at(-1), ok = f.length > 0 && f.every((x) => x.ok && !x.reason);
    if (!ok) {
      since = null;
      const hint = gateHint(last ?? null);
      stage.hint(hint, 'warn');
      if (ms > 3500 && (hint !== lastHint ? ms - lastSay > 3500 : ms - lastSay > 9000)) { lastSay = ms; lastHint = hint; void audio.say(hint, { interrupt: true }); }
      return false;
    }
    stage.hint(t`좋아요. 그대로 계세요`, 'good');
    since ??= ms;
    const calm = !needStill || !body || ms - since > 4000 || (f.length > 3 && quiet(tracker.recent(700), step.view === 'left' || step.view === 'right' ? 'trunk_forward' : 'trunk_lean'));
    return ms - since > 700 && calm;
  }, { timeout, accept: ['next'] });
  if (body) tracker.calibrate(step.need === 'fullbody' || step.need === 'sideR' || step.need === 'sideL' ? 'standing' : 'seated');
  return res.type !== 'timeout';
}

async function countdown(env, n = 3) {
  const { control, stage, audio } = env;
  try { for (let i = n; i > 0; i--) { stage.count(i); audio.count(); await control.sleep(900); } } finally { stage.count(null); } // a skipped one must not stay in the ring
  audio.start();
}

/** Follows the skin of the chest while fn runs. Returns the recording. */
async function withChest(env, fn) {
  const points = env.tracker.startChest(); env.stage.boxes(points?.boxes ?? []);
  const rec = recorder(env.tracker);
  try { await fn(rec); } finally { rec.stop(); env.tracker.stopChest(); env.stage.boxes([]); }
  return rec;
}
function chestSamples(rec, env) {
  const ok = rec.frames.filter((x) => x.ok);
  return [ok.map((x) => ({ t: x.t, shoulderY: x.f.shoulder_y, chestR: x.chestR, chestL: x.chestL, lone: x.lone })), { validRatio: rec.frames.length ? ok.length / rec.frames.length : 0, cameraMoved: env.cameraMoved() }];
}
function breathResult(rec, env, summary) {
  const wave = summary.series, thin = (xs) => xs?.filter((_, i) => i % 2 === 0).map((v) => round(v, 2)) ?? null; delete summary.series;
  if (wave) summary.detail = { ...summary.detail, wave: { stepMs: 200, shoulder: thin(wave.shoulder), right: thin(wave.R), left: thin(wave.L) } };
  if (Array.isArray(summary.detail?.breaths)) summary.detail.breaths = summary.detail.breaths.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, round(v, 2)])));
  return { rec, summary, series: bodySeries(rec, env.keep) };
}

/** The recording itself, per kind. Returns { summary, series, rec }. */
const RUN = {
  async static(step, env) {
    const rec = recorder(env.tracker), minFrames = 20;
    try { await env.control.until((ms) => ms >= step.holdMs && (rec.frames.length >= minFrames || ms > step.holdMs * 2.5), { onTick: (ms) => env.stage.timer(Math.max(0, step.holdMs - ms) / 1000, step.holdMs / 1000) }); } finally { rec.stop(); }
    const side = step.kind === 'side';
    return { rec, summary: (side ? summarizeSide : summarizeStatic)(rec.frames, { cameraMoved: env.cameraMoved() }), series: bodySeries(rec, env.keep) };
  },
  async squat(step, env) {
    const base = env.tracker.recent(700).filter((x) => x.ok), from = (xs) => createRepCounter({ standY: median(xs.map((x) => x.f.hip_y)), legLen: median(xs.map((x) => x.f.leg_len)) }); let rc = base.length ? from(base) : null; // nobody to be seen at this moment: the first good picture counts as standing
    const rec = recorder(env.tracker); let reps = 0, doneAt = null;
    const off = env.tracker.onFrame((x) => { if (!x.ok) return; const r = (rc ??= from([x])).push(x.f.hip_y, x.t); if (r.counted) { reps = r.reps; env.audio.tick(); env.stage.big(`${reps} / ${step.reps}`); if (reps <= step.reps) void env.audio.say(t(['', '하나', '둘', '셋', '넷', '다섯'][reps] ?? ''), { interrupt: true }); } });
    env.phone?.startRows();
    env.stage.big(`0 / ${step.reps}`);
    try { await env.control.until((ms) => { if (reps >= step.reps) doneAt ??= ms; return doneAt !== null && ms - doneAt > 800; }, { timeout: step.maxMs }); } finally { off(); rec.stop(); }
    const imu = phoneYaw(env, rec);
    return { rec, imu, summary: summarizeSquat(rec.frames, { cameraMoved: env.cameraMoved(), imu }), series: bodySeries(rec, env.keep) };
  },
  async turn(step, env) {
    const rec = recorder(env.tracker), segments = [];
    env.phone?.startRows();
    try {
      for (const [dir, ms] of step.prompts) {
        const t0 = performance.now() - rec.t0;
        env.stage.big(t(DIR_TEXT[dir])); env.stage.follow(dir); void env.audio.say(t(DIR_TEXT[dir]), { interrupt: true });
        await env.control.sleep(ms);
        segments.push({ dir, t0, t1: performance.now() - rec.t0 });
      }
    } finally { rec.stop(); env.stage.follow(null); }
    const imu = phoneYaw(env, rec);
    return { rec, imu, summary: summarizeTurn(rec.frames, segments, { cameraMoved: env.cameraMoved(), imu, kind: step.turn }), series: { ...bodySeries(rec, env.keep), segments } };
  },
  async single(step, env) {
    const rec = recorder(env.tracker), R = step.stance === 'R'; let up = null, down = null, leg = 1;
    const off = env.tracker.onFrame((x) => {
      if (!x.ok) return;
      leg = x.f.leg_len || leg;
      const lift = (R ? x.f.ankle_r_y - x.f.ankle_l_y : x.f.ankle_l_y - x.f.ankle_r_y) / leg, at = performance.now();
      if (lift > 0.05) { up ??= at; down = null; } else if (up !== null && lift < 0.03) down ??= at;
    });
    env.stage.big(t`발 들기`);
    try {
      await env.control.until((ms) => {
        if (up === null) return ms > 9000;
        const held = performance.now() - up; env.stage.big(''); env.stage.timer(Math.max(0, step.targetMs - held) / 1000, step.targetMs / 1000);
        return held > step.targetMs + 300 || (down !== null && performance.now() - down > 450);
      }, { timeout: step.maxMs });
    } finally { off(); rec.stop(); }
    return { rec, summary: summarizeSingleLeg(rec.frames, { stance: step.stance, base: env.standing, cameraMoved: env.cameraMoved(), targetMs: step.targetMs }), series: bodySeries(rec, env.keep) };
  },
  /** One leg until it can do no more. From the wall nobody sees the screen: the voice gives the beat and the count. */
  async heel(step, env) {
    const rec = recorder(env.tracker), counter = createHeelCounter({ stance: step.stance, most: step.reps }); let s = { ready: false, reps: 0, done: null }, from = null, beat = -1, by = null;
    const off = env.tracker.onFrame((x) => { if (s.done) return; s = counter.push(x.ok ? x.f : null, x.t); if (s.counted) { env.stage.big(t`${s.reps}번`); void env.audio.say(getLang() === 'ko' ? countWord(s.reps) : String(s.reps), { interrupt: true }); } });
    env.stage.big(t`발 들기`); void env.audio.say(t(`${DIR_TEXT[step.stance]} 발로만 서세요`), { interrupt: true });
    try {
      by = await env.control.until((ms) => {
        if (!s.ready) return ms > 12000;
        from ??= ms; const k = Math.floor((ms - from) / step.beatMs);
        if (k !== beat && !s.done) { beat = k; env.audio.beat(k % 2 === 0); if (k < 2) void env.audio.say(k ? t`내리고` : t`올리고`, { interrupt: true }); }
        return s.done !== null;
      }, { timeout: step.maxMs, accept: ['next'], every: 20 });
    } finally { off(); rec.stop(); if (s.reps) env.tired = env.control.time(); }
    if (s.reps) await env.control.race(env.audio.say(getLang() === 'ko' ? `${timesWord(s.reps)} 번` : t`${s.reps}번`, { interrupt: true }));
    return { rec, summary: summarizeHeel(rec.frames, { stance: step.stance, cameraMoved: env.cameraMoved(), enough: by.type === 'next' && !s.done }), series: bodySeries(rec, env.keep) };
  },
  async bend(step, env) {
    const rec = recorder(env.tracker); let said = 0;
    void env.audio.say(t`천천히 숙이세요`, { interrupt: true }); env.stage.big(t`숙이기`);
    try { await env.control.until((ms) => { if (!said && ms > step.holdMs * 0.55) { said = 1; env.stage.big(t`올라오기`); void env.audio.say(t`천천히 올라오세요`, { interrupt: true }); } return ms >= step.holdMs; }); } finally { rec.stop(); }
    return { rec, summary: summarizeBendSide(rec.frames, { cameraMoved: env.cameraMoved() }), series: bodySeries(rec, env.keep) };
  },
  async bend_phone(step, env) {
    const t0 = performance.now(), startedAt = serverTime(t0); let said = 0;
    env.phone.startRows(); env.stage.big(t`그대로 서 있기`);
    await env.control.until((ms) => {
      if (said === 0 && ms > 3000) { said = 1; env.stage.big(t`숙이기`); void env.audio.say(t`천천히 숙이세요. 끝에서 멈추세요.`, { interrupt: true }); }
      if (said === 1 && ms > 10000) { said = 2; env.stage.big(t`올라오기`); void env.audio.say(t`천천히 올라오세요`, { interrupt: true }); }
      return ms >= step.holdMs;
    });
    const rows = env.phone.stopRows(), s = summarizeBend(rows), secs = rows.length ? (rows.at(-1)[0] - rows[0][0]) / 1000 : 0;
    const quality = { level: 'ok', reasons: [], validRatio: Math.min(1, secs / (step.holdMs / 1000)), n: rows.length };
    if (rows.length < 200 || quality.validRatio < 0.8) { quality.level = 'bad'; quality.reasons.push('sensor_gap'); } else if (s.tilt === null) { quality.level = 'bad'; quality.reasons.push('bend_shallow'); }
    return { rec: { t0, startedAt }, source: 'phone', summary: { quality, metrics: quality.level === 'bad' ? {} : { [step.metric]: { v: s.tilt, sd: s.sd, n: s.n, q: 'ok' } }, detail: { bend: round(s.bend, 1) } },
      series: { t0: startedAt, fps: 60, columns: ['tRel', 'qw', 'qx', 'qy', 'qz'], rows: rows.map((r) => [round(r[0] - startedAt, 0), ...r.slice(1).map((v) => round(v, 5))]) } };
  },
  async breath(step, env) {
    const rec = await withChest(env, async () => {
      env.stage.big(t`평소처럼 숨쉬기`);
      await env.control.until((ms) => ms >= step.holdMs, { onTick: (ms) => env.stage.timer(Math.max(0, step.holdMs - ms) / 1000, step.holdMs / 1000) });
    });
    return breathResult(rec, env, summarizeBreath(...chestSamples(rec, env)));
  },
  /** The voice sets the pace: a quiet moment, then in and out. The moments of the calls are kept, because the summary looks for the breath near them. */
  async breath_deep(step, env) {
    const calls = [], cycle = step.inMs + step.outMs, quiet = step.holdMs - step.breaths * cycle, lead = quiet / 2; let said = -1;
    const rec = await withChest(env, async (r) => {
      env.stage.big(t`편하게 숨쉬기`);
      await env.control.until((ms) => ms >= step.holdMs, { onTick: (ms) => {
        env.stage.timer(Math.max(0, step.holdMs - ms) / 1000, step.holdMs / 1000);
        const u = ms - lead, i = Math.floor(u / cycle), out = u - i * cycle >= step.inMs, k = u < 0 ? -1 : i >= step.breaths ? 2 * step.breaths : 2 * i + (out ? 1 : 0);
        if (k === said) return;
        said = k; const now = performance.now() - r.t0;
        if (k === 2 * step.breaths) { env.stage.big(t`편하게 숨쉬기`); return; }
        env.stage.follow(out ? 'out' : 'in'); env.stage.big(`${out ? t`내쉬기` : t`들이쉬기`} ${i + 1} / ${step.breaths}`); env.audio.breath(out ? 'out' : 'in'); void env.audio.say(out ? t`내쉬세요` : t`들이쉬세요`, { interrupt: true });
        const from = out ? now - step.inMs : now, c = (calls[i] ??= { tIn: from }); c.tOut = out ? now : now + step.inMs; c.tEnd = c.tOut + step.outMs;
      } });
    });
    const [samples, opts] = chestSamples(rec, env);
    return breathResult(rec, env, summarizeDeepBreath(samples, calls.filter(Boolean), opts));
  },
  async jaw_closed(step, env) {
    const rec = recorder(env.tracker);
    try { await env.control.until((ms) => ms >= step.holdMs && (rec.frames.filter((x) => x.ok).length >= 15 || ms > step.holdMs * 4), { onTick: (ms) => env.stage.timer(Math.max(0, step.holdMs - ms) / 1000, step.holdMs / 1000) }); } finally { rec.stop(); }
    return { rec, summary: summarizeJawClosed(rec.frames), series: faceSeries(rec, env.keep) };
  },
  async jaw_open(step, env) {
    const rec = recorder(env.tracker);
    try {
      for (let i = 0; i < 3; i++) {
        env.stage.follow('open'); env.stage.big(t`벌리기 ${i + 1} / 3`); void env.audio.say(t`벌리세요`, { interrupt: true }); await env.control.sleep(step.holdMs / 6);
        env.stage.follow('close'); env.stage.big(t`닫기 ${i + 1} / 3`); void env.audio.say(t`닫으세요`, { interrupt: true }); await env.control.sleep(step.holdMs / 6);
      }
    } finally { rec.stop(); }
    return { rec, summary: summarizeJawOpen(rec.frames), series: faceSeries(rec, env.keep, { open: true }) };
  },
};
RUN.side = RUN.static;

function phoneYaw(env, rec) {
  const rows = env.phone?.stopRows() ?? [];
  if (rows.length < 60) return null;
  return yawSeries(rows).map(([ts, y]) => [ts - rec.startedAt, y]);
}

/**
 * One step from "get into place" to a stored capture. Retries once when the result cannot be used.
 * Returns the quality level, or 'skipped'. A pause while counting down or recording asks for the step again from the start.
 */
export async function measureStep(item, step, env) {
  const usesPhone = Boolean(step.phone && env.phone?.state.connected && (step.needsPhone || env.usePhoneSensor)), live = { on: false };
  const off = env.control.on((type) => { if (type === 'resumed' && live.on) setTimeout(() => { if (live.on) env.control.press('redo', { reason: 'paused' }); }, 0); }); // after skip and stop had their say
  try { return await takeStep(item, step, env, usesPhone, live); } finally { off(); live.on = false; live.speech?.stop(); env.stage.overlay.lock(false); if (usesPhone) { env.phone.stopRows(); void env.phone.sensor(false, step.phone); } }
}

/** A leg starts rested: `sec` seconds after the last one has stopped, or when the person is ready. */
async function restLegs(sec, step, env) {
  const { control, stage, audio } = env, left = env.tired === undefined ? 0 : sec - (control.time() - env.tired) / 1000;
  if (left < 5) return;
  const next = t(step.name);
  stage.title(''); stage.big(t`쉬기`); stage.rest(true); stage.sub(t`다음은 ${next}`); stage.hint(''); stage.awaitNext(t`바로 하기`); stage.between(t(DIR_TEXT[step.stance]));
  void audio.say(t`쉬세요. 다음은 ${next}.`, { interrupt: true });
  try { await control.until((ms) => ms >= left * 1000, { accept: ['next'], onTick: (ms) => stage.timer(left - ms / 1000, sec) }); } finally { stage.timer(null); stage.rest(false); stage.awaitNext(null); stage.between(null); }
}

async function takeStep(item, step, env, usesPhone, live) {
  const { tracker, control, stage, audio, session, phase } = env;
  if (item.rest || (step.kind === 'heel' && env.tired !== undefined)) await restLegs(item.rest ?? 60, step, env); // the second leg, or one that begins again after a pause
  await tracker.setTask(taskFor(step, { average: env.average }));
  stage.view(step.view); stage.now({ step: item.id, side: step.stance, live: false }); void stage.guide(stepGuide(item.id));
  stage.title(''); stage.sub(''); stage.hint(''); stage.count(null); stage.big(t(step.far));
  const giveUp = async () => { session.event('skip', `${item.id}:not_ready`); stage.hint(t`이번 것은 넘어갈게요`, 'warn'); await control.race(audio.say(t`이번 것은 넘어갈게요`)); return 'skipped'; };
  if (usesPhone) await env.phone.sensor(true, step.phone);
  if (step.view === 'sensor' && !(await phoneAwake(env))) return giveUp();
  let told = false; live.speech = sayWhole(`${item.reposition ? `${t`매트에서 나갔다가 다시 들어오세요.`} ` : ''}${t(step.say)}`, env); void live.speech.done.then(() => { told = true; });
  if (item.reposition) { stage.sub(t`매트에서 나갔다가 다시 들어오세요.`); await control.sleep(6000, { accept: ['next'] }); }
  await control.until(() => told, { timeout: 6000 });

  for (let attempt = 1; ; attempt++) {
    if (usesPhone && attempt > 1) await env.phone.sensor(true, step.phone); // a broken link has switched it off
    const ready = step.view === 'sensor' ? await waitPhone(env) : await waitReady(step, env);
    if (!ready) return giveUp();
    stage.big(''); if (step.view !== 'face' && step.view !== 'sensor') stage.overlay.lock(true);
    live.on = true; await countdown(env, 3);
    stage.hint(''); if (['static', 'side', 'jaw_closed'].includes(step.kind)) stage.big(t`그대로`);
    const film = env.clip?.() ?? null, eye = step.view === 'front' && ['static', 'squat'].includes(step.kind) ? env.second?.start() : null;
    let out, seen = null, blob = null; stage.now({ live: true });
    try { out = await RUN[step.kind](step, env); } finally { live.on = false; stage.now({ live: false }); stage.timer(null); seen = eye?.() ?? null; blob = await film?.stop(); } // cut short: the clip is dropped with the step
    const { quality, metrics, detail } = out.summary, durationMs = Math.round(performance.now() - out.rec.t0);
    const bad = quality.level === 'bad', spent = step.kind === 'heel' && (detail.reps.length >= 3 || quality.reasons.includes('cut_short')); // a tired leg would count less the second time, and who ended it wants no second
    if (bad && attempt < 2 && !spent) {
      stage.big(''); stage.overlay.lock(false); stage.hint(qualityText(quality), 'warn');
      await control.race(audio.say(`${qualityText(quality)}. ${t`한 번 더 볼게요.`}`, { interrupt: true })); await control.sleep(1200);
      continue;
    }
    const cid = session.addCapture({ stepId: item.id, phase: step.once ? 'single' : phase, repeat: item.repeat ?? 1, view: step.view, source: out.source ?? 'main', startedAt: out.rec.startedAt, durationMs, quality, metrics, ...(detail ? { detail } : {}) }, out.series);
    if (blob) void session.video(cid, blob);
    if (seen?.rec.frames.length) { const s = secondSummary(seen, step.kind); session.addCapture({ ...s, phase, repeat: item.repeat ?? 1, view: seen.view, source: seen.source, startedAt: seen.rec.startedAt, durationMs }, bodySeries(seen.rec, env.keep)); }
    if (step.kind === 'static') env.standing = Object.fromEntries(Object.entries(metrics).map(([k, m]) => [k, m.v]));
    stage.big(''); stage.overlay.lock(false); stage.hint(bad ? qualityText(quality) : t`됐어요`, bad ? 'warn' : 'good');
    audio.done(); await control.sleep(700);
    return quality.level;
  }
}

/** The iPhone lets a page read its sensors only after a tap. That is asked for before it is strapped to the back, not after. */
async function phoneAwake(env) {
  const alive = async (timeout) => (await env.control.until(() => env.phone.alive(), { timeout })).type !== 'timeout';
  if (await alive(1500)) return true;
  env.stage.hint(t`폰에서 센서 켜기를 눌러 주세요`, 'warn'); void env.audio.say(t`폰에서 센서 켜기를 눌러 주세요`, { interrupt: true });
  return alive(60000);
}
async function waitPhone(env) {
  if (!(await phoneAwake(env))) return false;
  env.stage.hint(t`폰이 연결됐어요`, 'good'); env.stage.awaitNext(t`준비됐어요`);
  try { await env.control.sleep(20000, { accept: ['next'] }); } finally { env.stage.awaitNext(null); }
  return true;
}
