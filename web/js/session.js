// The session document: built up step by step and saved after every step, so a crash loses at most one step.
import { api, serverTime } from './api.js';
import { localDate, sessionId } from './lib.js';
import { buildSummary } from '../../shared/summary.mjs';

export { buildSummary };

export function createSession({ kind, protocol = null, plan = null, env = {}, app = {}, onSaveError = () => {}, onDeleted = () => {} }) {
  const at = serverTime(), id = sessionId(at);
  const doc = {
    schema: 1, id, kind, ...(protocol ? { protocol } : {}), ...(plan ? { plan } : {}), date: localDate(at), startedAt: at, endedAt: at, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
