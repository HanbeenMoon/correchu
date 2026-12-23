// The session document: built up step by step and saved after every step, so a crash loses at most one step.
import { api, serverTime } from './api.js';
import { localDate, round, sessionId } from './lib.js';
import { usualKey } from '../../shared/coach-rules.mjs';
import { EXERCISE } from '../../shared/exercises.mjs';
import { summarizeSession } from '../../shared/measure.mjs';

export function buildSummary(doc) {
  const skipped = new Set(doc.events.filter((e) => e.type === 'skip' && EXERCISE[e.detail]).map((e) => e.detail)).size, ended = doc.events.some((e) => e.type === 'stop' && e.detail !== 'after');
  const { metrics, repeats } = summarizeSession(doc.captures), pains = doc.events.filter((e) => e.type === 'pain').map((e) => Number(e.detail)).filter(Number.isFinite);
  const slim = (o) => Object.fromEntries(Object.entries(o).map(([k, m]) => [k, { v: round(m.v), q: m.q }]));
  return {
    metrics: { pre: slim(metrics.pre), post: slim(metrics.post), single: slim(metrics.single) },
    repeats: Object.fromEntries(Object.entries(repeats).map(([k, xs]) => [k, xs.map((x) => round(x))])),
    scores: { pre: doc.scores.pre ?? {}, post: doc.scores.post ?? {} },
    exercises: doc.exercises.map((e) => ({ exerciseId: e.exerciseId, side: e.side, durationMs: e.durationMs, cues: e.cues.length, holds: (e.holds ?? []).filter((h) => h.why !== 'first').length, cut: e.cut ?? 0, inBandPct: e.inBandPct, pain: e.pain, stopped: e.stopped, reason: e.reason ?? '', tracked: e.tracked,
      usual: Object.fromEntries((e.rules ?? []).filter((r) => Number.isFinite(r.usual)).map((r) => [usualKey(r.id, r.side), r.usual])) })),
    flags: doc.events.filter((e) => e.type === 'redflag').map((e) => `redflag:${e.detail}`),
    ...(skipped ? { skipped } : {}), ...(ended ? { ended } : {}), // movements left out, and a visit ended before it was over
    durationMin: Math.max(0, Math.round((doc.endedAt - doc.startedAt) / 60000)),
    ...(doc.protocol ? { protocol: doc.protocol } : {}),
    ...(pains.length ? { pain: Math.max(...pains) } : {}), // told in the middle, also while no movement was running
  };
}

export function createSession({ kind, protocol = null, env = {}, app = {}, onSaveError = () => {}, onDeleted = () => {} }) {
  const at = serverTime(), id = sessionId(at);
  const doc = {
    schema: 1, id, kind, ...(protocol ? { protocol } : {}), date: localDate(at), startedAt: at, endedAt: at, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    app: { ...app }, env, scores: { pre: {}, post: {} }, captures: [], exercises: [], events: [], notes: '',
    summary: {},
  };
  // What could not be saved is kept and tried again before the next save, so a restarted server loses nothing.
  // A record deleted in another window stays deleted: nothing more is sent.
  let chain = Promise.resolve(), gone = false; const lost = new Map();
  const run = async (key, job) => {
    if (gone) return null;
    try { await job(); lost.delete(key); return null; } catch (e) {
      if (e.status === 410) { gone = true; lost.clear(); onDeleted(); return null; }
      lost.set(key, job); return e;
    }
  };
  const queue = (key, job) => (chain = chain.then(async () => {
    const e = await run(key, job); if (e) { onSaveError(e); return; }
    for (const [k, j] of [...lost]) if (await run(k, j)) return;
  }));
  const self = {
    doc,
    get failed() { return lost.size > 0; }, get deleted() { return gone; },
    save() { doc.endedAt = Math.max(doc.endedAt, serverTime()); doc.summary = buildSummary(doc); const copy = JSON.stringify(doc); return queue('doc', () => api.saveSession(JSON.parse(copy))); },
    nextCaptureId: () => `c${String(doc.captures.length + 1).padStart(2, '0')}`,
    addCapture(capture, series) {
      const cid = self.nextCaptureId();
      doc.captures.push({ id: cid, ...capture, series: Boolean(series) });
      void self.save(); // first: the server takes a curve only for a record it knows
      if (series) void queue(`${cid}:series`, () => api.saveSeries(id, cid, { schema: 1, sessionId: id, captureId: cid, ...series }));
      return cid;
    },
    addExercise(entry, series = null) {
      const eid = `e${String(doc.exercises.length + 1).padStart(2, '0')}`;
      doc.exercises.push(Object.assign(entry, { id: eid, series: Boolean(series) }));
      void self.save();
      if (series) void queue(`${eid}:series`, () => api.saveSeries(id, eid, { schema: 1, sessionId: id, captureId: eid, ...series }));
    },
    event(type, detail = '') { doc.events.push({ t: serverTime(), type, detail }); },
    /** Warning signs from the closing page count from the moment they are chosen, even if the page is then closed. */
    setAfterFlags(ids) { doc.events = [...doc.events.filter((e) => !e.after), ...ids.map((detail) => ({ t: serverTime(), type: 'redflag', detail, after: true }))]; void self.save(); },
    setScores(phase, scores) { doc.scores[phase] = scores; void self.save(); },
    video: (cid, blob) => queue(`${cid}:video`, () => api.saveVideo(id, cid, blob)),
    settled: () => chain,
  };
  return self;
}
