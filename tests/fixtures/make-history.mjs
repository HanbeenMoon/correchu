import { DAY_MS } from '../../shared/stats.mjs';

export const exercises = [{ id: 'reach', name: '앉아서 팔 뻗기' }, { id: 'turn', name: '앉아서 몸통 돌리기' }, { id: 'breathe', name: '누워서 호흡' }];
export const fixtureToday = '2026-12-22';

/** Seeded, so every run draws the same history. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), a | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeHistory(seed = 20261222) {
  const random = mulberry32(seed);
  const noise = (span) => (random() - 0.5) * span;
  const round = (value) => Math.round(value * 100) / 100;
  const start = Date.parse(fixtureToday) - 29 * DAY_MS;
  const day = (n) => new Date(start + n * DAY_MS).toISOString().slice(0, 10);
  const sessions = [];
  const reactions = [];
  for (let index = 0; index < 30; index += 1) {
    if ([7, 16, 23].includes(index)) continue;
    const date = day(index);
    const id = `fixture-${date}`;
    const baseline = index < 3;
    const stopped = index === 20;
    const low = [10, 24].includes(index);
    const numb = index === 5;
    const startedAt = start + index * DAY_MS + 8 * 3_600_000;
    const minutes = baseline ? 12 : stopped ? 10 : 21;
    const pre = {
      shoulder_tilt: 1.3 + noise(.32), pelvis_shift: .6 + noise(.28), trunk_shift: 1.4 + noise(.3),
      head_shift: -.7 + noise(.4), turn_shift_r: .4 + 3 * index / 29 + noise(.22), twist: 3.2 + noise(1),
    };
    const post = Object.fromEntries(Object.entries(pre).map(([key, value]) =>
      [key, value + noise(.45)]));
    const metrics = { pre: {}, post: {}, single: {} };
    const repeats = {};
    const captures = [];
    for (const [phase, values] of baseline ? [['single', pre]] : stopped ? [['pre', pre]] : [['pre', pre], ['post', post]]) {
      for (const [stepId, keys] of [['static_front', ['shoulder_tilt', 'pelvis_shift', 'trunk_shift', 'head_shift', 'twist']],
        ['turn_seated', ['turn_shift_r']]]) {
        for (let repeat = 1; repeat <= (baseline ? 3 : 1); repeat += 1) {
          const q = low && stepId === 'turn_seated' ? 'low' : 'ok';
          const recorded = Object.fromEntries(keys.map((key) => {
            const v = round(values[key] + (repeat - 2) * (baseline ? .16 : 0));
            if (baseline) (repeats[key] ??= []).push(v);
            return [key, { v, sd: .18, n: q === 'low' ? 44 : 85, q }];
          }));
          captures.push({
            id: `c${String(captures.length + 1).padStart(2, '0')}`, stepId, phase, repeat, view: 'front', source: 'main',
            startedAt: startedAt + captures.length * 4000, durationMs: 3000,
            quality: { level: q, reasons: q === 'low' ? ['얼굴 추적이 중간에 끊겼습니다.'] : [], validRatio: q === 'low' ? .54 : .97, n: q === 'low' ? 44 : 85 },
            metrics: recorded, detail: {}, series: false,
          });
          for (const [key, { v, q }] of Object.entries(recorded)) if (!baseline || repeat === 2) metrics[phase][key] = { v, q };
        }
      }
    }
    const scores = {
      pre: { pain: index % 5, stiff: 4 + index % 3, breath: 2 + index % 2, energy: 5, places: [], note: '' },
      post: baseline || stopped ? {} : { pain: Math.max(0, index % 5 - 1), stiff: 3 + index % 3, breath: 1 + index % 2, energy: 6, places: [], note: '' },
    };
    const work = baseline ? [] : [{
      exerciseId: exercises[index % exercises.length].id,
      side: 'both', startedAt: startedAt + 60000, durationMs: stopped ? 260000 : 1050000,
      sets: 2, reps: 12, tracked: true, inBandPct: 77 + index % 10,
      cues: Array.from({ length: index % 5 }, (_, i) => ({ tRel: i * 8000, rule: 'center', dir: 'right', value: 2, spoken: true })),
      pain: null, stopped, reason: stopped ? '사용자가 중단했습니다.' : '',
    }];
    sessions.push({
      schema: 1, id, kind: baseline ? 'baseline' : 'daily', date, startedAt, endedAt: startedAt + minutes * 60000,
      tz: 'Asia/Seoul', app: { version: '1.0.0', model: 'pose_full', delegate: 'GPU' },
      env: { cameraLabel: '내장 카메라', secondCamera: '', light: { mean: 128, uneven: 0.06 }, clothes: '몸에 붙는 옷', note: '', frame: { w: 1920, h: 1080 }, setupCheck: {} },
      scores, captures, exercises: work, events: stopped ? [{ t: startedAt + 480000, type: 'stop', detail: '사용자 중단' }] : [],
      notes: '', summary: {
        metrics, repeats, scores, exercises: work.map(({ exerciseId, side, durationMs, cues, inBandPct, pain, stopped }) =>
          ({ exerciseId, side, durationMs, cues: cues.length, inBandPct, pain, stopped })),
        flags: stopped ? ['stopped'] : [], durationMin: minutes,
      },
    });
    if (!baseline && index < 29) reactions.push({
      schema: 1, date: day(index + 1), forSession: id, at: startedAt + DAY_MS,
      pain: index % 4, stiff: 3 + index % 3, breath: index % 3, worse: 'same',
      numb, weak: false, soreness: 1 + index % 3, sleep: 6 + index % 2, note: '',
    });
  }
  return { sessions, reactions };
}
