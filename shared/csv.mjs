import { usualKey } from './coach-rules.mjs';
import { replacedCaptures } from './measure.mjs';
import { METRICS } from './metric-defs.mjs';

export const csvColumns = {
  metrics: 'date,session_id,session_kind,phase,step,capture_id,repeat,view,source,metric,label,value,unit,sd,n,quality,tier'.split(','),
  scores: 'date,session_id,phase,item,value'.split(','),
  exercises: 'date,session_id,exercise_id,side,duration_s,reps,cues,holds,cut,in_band_pct,usual,pain,stopped,reason'.split(','),
  reactions: 'schema,date,forSession,at,pain,neck,stiff,breath,worse,numb,weak,soreness,sleep,note'.split(','),
  health: 'date,steps,asym_pct,double_support_pct,speed_m_s,step_length_cm,steadiness_pct,weight_kg,sleep_h,in_bed_only'.split(','),
};

function cell(value) {
  let str = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  if (/^[\s\uFEFF]*[=+\-@]/.test(str) && !numeric.test(str.trim())) str = "'" + str;
  return /[",\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str;
}

export function toCsv(columns, rows) {
  return '\uFEFF' + [columns.map(cell).join(','), ...rows.map(row =>
    columns.map((column, index) => cell(Array.isArray(row) ? row[index] : row[column])).join(','),
  )].join('\r\n') + '\r\n';
}

export function metricsRows(sessions) {
  return sessions.flatMap(session => {
    const captures = session.captures?.length ? session.captures : Object.entries(session.summary?.metrics ?? {})
      .map(([phase, metrics]) => ({ phase, metrics }));
    const gone = replacedCaptures(session.captures ?? []); // measured again: kept, but not part of the day's values
    return captures.flatMap(capture => Object.entries(capture.metrics ?? {}).map(([metric, value]) => {
      const def = Object.hasOwn(METRICS, metric) ? METRICS[metric] : {};
      return {
        date: session.date, session_id: session.id, session_kind: session.kind,
        phase: capture.phase, step: capture.stepId, capture_id: capture.id, repeat: capture.repeat,
        view: capture.view, source: capture.source, metric, label: def.label ?? metric, value: value?.v,
        unit: def.unit, sd: value?.sd, n: value?.n, quality: gone.has(capture) ? 'replaced' : value?.q ?? capture.quality?.level, tier: def.tier,
      };
    }));
  });
}

export function scoreRows(sessions) {
  return sessions.flatMap(session => Object.entries(session.scores ?? session.summary?.scores ?? {})
    .flatMap(([phase, scores]) => Object.entries(scores ?? {})
      .flatMap(([item, value]) => (item === 'goals' && Array.isArray(value) ? value.map((goal) => [`goal:${goal?.text}`, goal?.v]) : [[item, value]]))
      .map(([item, value]) => ({ date: session.date, session_id: session.id, phase, item, value }))));
}

/** How far the person usually strayed, per rule and leg: pelvis_yaw_up=12.4; knee_r=3 */
const usualText = ({ usual, rules }) => (usual ? Object.entries(usual) : (rules ?? []).filter((r) => Number.isFinite(r.usual)).map((r) => [usualKey(r.id, r.side), r.usual])).map(([k, v]) => `${k}=${v}`).join('; ');

export function exerciseRows(sessions) {
  return sessions.flatMap(session => (session.exercises ?? session.summary?.exercises ?? []).map(exercise => ({
    date: session.date, session_id: session.id, exercise_id: exercise.exerciseId, side: exercise.side,
    duration_s: exercise.durationMs == null ? null : exercise.durationMs / 1000, reps: exercise.reps,
    cues: Array.isArray(exercise.cues) ? exercise.cues.length : exercise.cues,
    holds: Array.isArray(exercise.holds) ? exercise.holds.length : exercise.holds, cut: exercise.cut, in_band_pct: exercise.inBandPct, usual: usualText(exercise),
    pain: exercise.pain, stopped: exercise.stopped, reason: exercise.reason,
  })));
}

/** One line a day from the Health app of the phone, as it was read. */
export const healthRows = (days) => days.map((d) => ({
  date: d.date, steps: d.steps, asym_pct: d.asym, double_support_pct: d.dbl, speed_m_s: d.speed, step_length_cm: d.stepLen, steadiness_pct: d.steady, weight_kg: d.weight, sleep_h: d.sleepH, in_bed_only: d.inBed,
}));

export function reactionRows(reactions) {
  return reactions.map(reaction => ({ ...reaction }));
}
