// A made-up person for the talk tests: twelve visits in three weeks, a glance before and after, one value that drifted away.
import { addDays } from '../shared/plan.mjs';

const MOVES = [['breath_seated', 'tall_stand', 'neck_turn', 'chin_nod', 'child_reach'], ['breath_lying', 'tall_stand', 'trunk_turn', 'arm_raise', 'open_book'], ['breath_rock', 'tall_stand', 'box_squat', 'glute_bridge', 'child_reach']];
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export function person({ date = today(), config = {} } = {}) {
  const sessions = [], reactions = [], days = [21, 19, 18, 16, 14, 12, 11, 9, 7, 5, 4, 2];
  days.forEach((back, i) => {
    const day = addDays(date, -back), startedAt = Date.parse(`${day}T08:00:00`), wobble = ((i * 7) % 5 - 2) / 10, drift = i > 8 ? 4 : 0;
    const pre = { shoulder_tilt: 1.3 + wobble, pelvis_shift: .6 + wobble + drift, trunk_shift: -1.1 + wobble, head_shift: .4 - wobble }, post = Object.fromEntries(Object.entries(pre).map(([k, v]) => [k, v + (k === 'pelvis_shift' && i === 11 ? -3 : wobble / 2)]));
    const slim = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { v: Math.round(v * 100) / 100, q: 'ok' }]));
    const captures = ['pre', 'post'].flatMap((phase, p) => ['static_front', 'static_back'].map((stepId, k) => ({ id: `c0${p * 2 + k + 1}`, stepId, phase, view: stepId.slice(7), startedAt: startedAt + p * 9e5, durationMs: 4000, quality: { level: 'ok', reasons: [], validRatio: 1, n: 90 }, metrics: slim(phase === 'pre' ? pre : post), detail: {}, series: false })));
    const exercises = MOVES[i % 3].map((exerciseId, k) => ({ id: `e0${k + 1}`, exerciseId, side: 'both', startedAt: startedAt + 60000 * (k + 1), durationMs: 90000, cues: [], holds: [], pain: null, stopped: i === 11 && k === 3, reason: '', tracked: true, inBandPct: 80 }));
    const scores = { pre: { pain: 3 - i % 2 }, post: { pain: 2 } };
    const events = i === 11 ? [{ t: startedAt + 5e5, type: 'skip', detail: 'hip_hinge' }] : [];
    sessions.push({ schema: 1, id: `demo-${i + 1}`, kind: 'daily', protocol: 'glance', date: day, startedAt, endedAt: startedAt + 1.02e6, tz: 'Asia/Seoul', app: {}, env: { place: '' }, scores, captures, exercises, events, notes: 'LEAK_TEST',
      summary: { metrics: { pre: slim(pre), post: slim(post), single: {} }, repeats: {}, scores, exercises: exercises.map((e) => ({ ...e, cues: 0, holds: 0, cut: 0 })), flags: [], durationMin: 17, protocol: 'glance' } });
    if (i < 11) reactions.push({ schema: 1, date: addDays(day, 1), forSession: `demo-${i + 1}`, at: '', worse: i % 4 === 1 ? 'better' : 'same', numb: false, weak: false });
  });
  return { sessions, reactions, config: { welcomed: true, saveVideo: false, heightCm: 172, length: 15, lang: 'ko', look: 'light', care: ['neck'], gear: ['chair', 'towel', 'cushion'], level: 1, measure: 'glance', goals: ['바닥에서 일어나기'], ...config } };
}
export function storeOf({ sessions, reactions, config }) {
  return { list: async (type) => ({ documents: type === 'sessions' ? sessions : reactions, problems: [] }), config: async () => config };
}
