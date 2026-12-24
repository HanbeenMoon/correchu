// A visit on the phone, without a screen: which movement, which set and side, how much is left. Plain data, so that it can be kept and gone on with after a call.
import { EXERCISE, exerciseSeconds } from '../shared/exercises.mjs';
import { sessionId } from '../web/js/lib.js';

const READY = 8, TO_PLACE = 15, SHORT = 3; // seconds: before a movement, before one on another place, and the least between two sets
/** How much of a movement makes one set on one side: { sec } runs by itself, { count } is tapped. */
export function amountOf(e) {
  if (e.own) return e.does === 'count' ? { count: e.reps } : { sec: e.holdSec };
  if (e.mode === 'reps') return { count: e.reps };
  if (e.mode === 'turn') return { sec: e.cycles * 2 * (e.holdSec + 2.5) };
  return { sec: e.repSec ? e.reps * e.repSec : e.holdSec };
}
export const stepOf = ({ id, sets }) => {
  const e = EXERCISE[id];
  return e && { id, name: e.name, own: Boolean(e.own), ...amountOf(e), reps: e.reps ?? 0, sets: sets ?? e.sets, sides: e.sides, place: e.place, rest: Math.max(SHORT, e.restSec), ...(e.own ? { source: e.source } : {}) };
};
export const minutesOf = (items) => Math.max(1, Math.round(items.filter((x) => EXERCISE[x.id]).reduce((n, x) => n + exerciseSeconds(EXERCISE[x.id], { sets: x.sets ?? EXERCISE[x.id].sets }), 0) / 60));

/** plan.of: how many movements it sets out with, so that a routine changed later does not change what was done of it. */
export function newRun({ date, plan = null, before = null, items, now = Date.now(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' }) {
  const steps = items.map(stepOf).filter(Boolean);
  return { v: 1, id: sessionId(now), date, tz, plan: plan && { ...plan, of: new Set(steps.map((x) => x.id)).size || undefined }, before, after: null, startedAt: now, touched: now, steps, at: 0, set: 0, side: 0, phase: steps.length ? 'ready' : 'done', left: READY, count: 0, did: steps.map(() => null), ended: false, why: '' };
}
export const checkRun = (s) => s?.v === 1 && Array.isArray(s.steps) && s.steps.length > 0 && Array.isArray(s.did) && s.did.length === s.steps.length && Number.isInteger(s.at) && s.at >= 0 && s.at <= s.steps.length && ['ready', 'work', 'rest', 'after', 'done'].includes(s.phase) && Number.isFinite(s.startedAt);

/** phase: 'ready' (the next movement is shown) → 'work' → 'rest' … → 'after' (how does it feel now) → 'done'. Every change answers with what the ear should hear: 'go', 'over', 'end' or null. */
export function createRun(s, { now = Date.now } = {}) {
  const step = () => s.steps[s.at], did = () => s.did[s.at] ??= { ms: 0, sets: 0, reps: 0, stopped: false, reason: '', pain: null };
  const close = () => { s.phase = s.did.some(Boolean) ? 'after' : 'done'; return 'end'; };
  function next() {
    const before = step(); s.at++; s.set = s.side = s.count = 0; if (s.at >= s.steps.length) return close();
    s.phase = 'ready'; s.left = Math.max(before.place === step().place ? READY : TO_PLACE, s.did[s.at - 1]?.sets ? Math.min(before.rest, 30) : 0); return 'over';
  }
  function begin() { s.phase = 'work'; s.count = 0; s.left = step().sec ?? 0; did(); return 'go'; }
  function finish() {
    const x = step(), d = did(); if (x.sec) d.reps += x.reps; s.count = 0;
    if (x.sides === 'each' && !s.side) s.side = 1; else { s.side = 0; s.set++; d.sets++; if (s.set >= x.sets) return next(); }
    s.phase = 'rest'; s.left = x.rest; return 'over';
  }
  const act = (work) => (...args) => { s.touched = now(); return s.phase === 'after' || s.phase === 'done' ? null : work(...args); };
  const stop = (reason) => { const d = did(); d.stopped = true; d.reason = reason; return d; };
  return {
    get now() { return s; }, get step() { return step() ?? null; },
    /** 'right' | 'left' | null: one side at a time, the right one first. */
    get side() { return step()?.sides === 'each' ? (s.side ? 'left' : 'right') : null; },
    tick: act((sec) => { if (s.phase === 'work') { did().ms += sec * 1000; if (!step().sec) return null; } s.left -= sec; return s.left > 0 ? null : s.phase === 'work' ? finish() : begin(); }),
    /** Not waiting for the end of the pause. */
    go: act(() => (s.phase === 'work' ? null : begin())),
    tap: act(() => { if (s.phase !== 'work' || !step().count) return null; s.count++; did().reps++; return s.count >= step().count ? finish() : 'one'; }),
    /** The set is over although fewer were counted. */
    enough: act(() => (s.phase === 'work' ? finish() : null)),
    skip: act(() => { if (s.did[s.at] && s.set < step().sets) stop('skip'); return next(); }),
    /** It hurts: 7 and more ends the visit, everything else ends this movement. Between two movements it is said about the one before. */
    pain: act((v) => {
      const about = s.phase === 'ready' ? s.did[s.at - 1] : stop(`pain:${v}`); if (about) about.pain = Math.max(about.pain ?? 0, v); else s.before = Math.max(s.before ?? 0, v);
      if (v < 7) return s.phase === 'ready' && about ? null : next();
      s.ended = true; s.after = v; s.why = 'pain'; s.phase = 'done'; return 'end';
    }),
    /** A sign to stop at once, see RED_FLAGS. It decides about tomorrow, so it is kept even when nothing was done yet. */
    flag: act((id) => { if (s.phase === 'ready' && s.at && s.did[s.at - 1]) s.at--; stop(`redflag:${id}`); s.ended = true; s.why = id; s.phase = 'done'; return 'end'; }),
    end: act(() => { if (s.phase === 'work' || s.phase === 'rest') stop('user'); s.ended = true; return close(); }),
    /** How it feels at the end, or null. */
    felt(v) { s.after = v; s.phase = 'done'; s.touched = now(); },
  };
}

/** What goes into the records, or null when there is nothing to tell. A slip of the finger is not a try; pain always counts. */
export function visitOf(s) {
  const moves = s.steps.flatMap((x, i) => { const d = s.did[i]; return d && (d.ms > 3000 || d.reps || d.pain !== null || d.reason.startsWith('redflag')) ? [{ id: x.id, ...(x.own ? { name: x.name } : {}), side: x.sides === 'each' ? 'both' : x.sides, ms: Math.round(d.ms), sets: d.sets, reps: d.reps, stopped: d.stopped, reason: d.reason, pain: d.pain }] : []; });
  if (!moves.length && !(s.before >= 7)) return null;
  const doc = { id: s.id, date: s.date, startedAt: s.startedAt, endedAt: Math.max(s.startedAt, Math.min(s.touched, s.startedAt + 86_000_000)), tz: s.tz, plan: s.plan, before: s.before, after: s.after, ended: s.ended, moves };
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 7000) for (const m of doc.moves) { delete m.name; if (!m.reason) delete m.reason; if (m.pain === null) delete m.pain; } // the way to the Mac takes 8 KB at once
  return doc;
}
