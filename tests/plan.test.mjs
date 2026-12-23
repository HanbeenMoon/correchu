import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXERCISES, EXERCISE, GEAR, PATTERNS, exerciseSeconds } from '../shared/exercises.mjs';
import { RULES } from '../shared/coach-rules.mjs';
import { NEED } from '../shared/landmarks.mjs';
import { METRICS } from '../shared/metric-defs.mjs';
import { CARE, DEFAULT_GEAR, DEFAULT_LENGTH, FOCUS, LENGTHS, MEASURES, RED_FLAGS, addDays, askFirst, lastWorkout, loadToday, mayBeOld, painDecision, planToday, recordsFor } from '../shared/plan.mjs';
import { PROTOCOLS, STEPS, buildSteps, protocolSeconds, stepSeconds } from '../shared/protocols.mjs';

test('exercise library is complete and refers only to things that exist', () => {
  for (const e of EXERCISES) {
    assert.ok(e.why && e.say && e.sees && e.blind && e.how.length >= 3, e.id);
    assert.ok(PATTERNS[e.pattern], e.id);
    for (const r of e.rules) assert.ok(RULES[typeof r === 'string' ? r : r.id], `${e.id} ${JSON.stringify(r)}`);
    if (e.need) assert.ok(NEED[e.need], e.id);
    if (['live', 'reps', 'turn'].includes(e.mode)) assert.ok(e.view && e.need && e.rules.length, e.id);
    assert.ok(exerciseSeconds(e) > 30 && exerciseSeconds(e) < 420, `${e.id} ${exerciseSeconds(e)}`);
    assert.doesNotMatch(JSON.stringify(e), /교정됩니다|치료|낫습니다|Cobb/i, e.id);
  }
  for (const f of FOCUS) for (const id of f.exercises) assert.ok(EXERCISE[id], id);
  for (const id of DEFAULT_GEAR) assert.ok(GEAR[id], id);
});

test('nothing is defined that the app never uses: every rule has an exercise, every metric has a source', () => {
  const used = new Set(EXERCISES.flatMap((e) => e.rules.map((r) => (typeof r === 'string' ? r : r.id))));
  assert.deepEqual(Object.keys(RULES).filter((id) => !used.has(id)), []);
  const src = ['measure', 'heel', 'breath', 'jaw', 'protocols'].map((f) => readFileSync(new URL(`../shared/${f}.mjs`, import.meta.url), 'utf8')).join('\n');
  const made = ['r', 'l'].map((side) => src.replaceAll(/\$\{(low|side)\}/g, side)).join('\n');
  assert.deepEqual(Object.keys(METRICS).filter((k) => !made.includes(k)), []);
});

test('no exercise is loaded on one side only', () => {
  for (const e of EXERCISES) assert.ok(['none', 'both', 'each'].includes(e.sides), e.id);
});

test('protocol steps exist, and repeats after the first ask for standing up again', () => {
  for (const [name, p] of Object.entries(PROTOCOLS)) for (const phase of ['pre', 'post']) for (const s of p[phase]) assert.ok(STEPS[s.id], `${name} ${s.id}`);
  for (const s of Object.values(STEPS)) { assert.ok(s.far.length <= 14, s.far); if (s.need) assert.ok(NEED[s.need]); }
  assert.equal(PROTOCOLS.baseline.pre.filter((s) => s.id === 'static_back').length, 3);
  assert.ok(PROTOCOLS.baseline.pre.filter((s) => s.id === 'static_back' && s.repeat > 1).every((s) => s.reposition));
  assert.deepEqual(buildSteps('weekly', 'pre').left, ['bend_phone', 'bend_phone_low']);
  assert.ok(buildSteps('weekly', 'pre', { phone: true }).steps.some((s) => s.id === 'bend_phone'));
  const m = (n) => (protocolSeconds(n, 'pre') + protocolSeconds(n, 'post')) / 60;
  assert.ok(m('daily') < 10, `daily ${m('daily')}`); assert.ok(m('short') < 5.5, `short ${m('short')}`); assert.ok(m('baseline') < 15, `baseline ${m('baseline')}`); assert.ok(m('weekly') < 17, `weekly ${m('weekly')}`);
});

test('a full day looks at the whole body before and at what a session can change after, in one order', () => {
  const ids = (n, phase) => PROTOCOLS[n][phase].map((x) => x.id), order = ids('weekly', 'pre');
  for (const id of ['static_front', 'static_back', 'static_right', 'bend_side', 'neck_turn', 'trunk_turn', 'jaw_closed', 'breath', 'breath_deep', 'squat', 'single_r', 'single_l']) assert.ok(ids('daily', 'pre').includes(id), id);
  assert.deepEqual(ids('daily', 'post').filter((id) => !ids('daily', 'pre').includes(id)), [], 'nothing is measured only afterwards');
  for (const id of ['neck_turn', 'trunk_turn', 'breath_deep', 'squat']) assert.ok(ids('daily', 'post').includes(id), id);
  for (const n of ['daily', 'short']) assert.deepEqual(order.filter((id) => ids(n, 'pre').includes(id)), ids(n, 'pre'), `${n} keeps the order of the weekly check, so days can be compared`);
  assert.deepEqual(ids('short', 'post').filter((id) => !ids('short', 'pre').includes(id)), []);
  assert.ok(ids('baseline', 'pre').includes('bend_side') && ids('baseline', 'pre').includes('breath_deep'), 'what is measured daily has a baseline');
  assert.equal(stepSeconds('trunk_turn', { after: 'neck_turn' }), stepSeconds('trunk_turn', { after: 'static_back' }) - 7, 'already seated');
});

test('the strength of each leg is measured on its own, the weaker leg first and with a rest between', () => {
  const ids = (list) => list.map((x) => x.id);
  assert.deepEqual(ids(PROTOCOLS.strength.pre), ['heel_r', 'heel_l']); assert.deepEqual(PROTOCOLS.strength.post, []);
  for (const name of Object.keys(PROTOCOLS).filter((n) => n !== 'strength')) assert.ok(![...PROTOCOLS[name].pre, ...PROTOCOLS[name].post].some((x) => STEPS[x.id].kind === 'heel'), name);
  const L = buildSteps('strength', 'pre', { first: 'L' }).steps, R = buildSteps('strength', 'pre').steps; assert.deepEqual([ids(R), ids(L)], [['heel_r', 'heel_l'], ['heel_l', 'heel_r']]);
  for (const list of [L, R]) assert.deepEqual(list.map((x) => x.rest ?? 0), [0, 60], 'the second leg starts rested, whichever it is');
  assert.deepEqual(ids(buildSteps('strength', 'pre', { off: ['heel_r'], first: 'L' }).steps), ['heel_l'], 'the leg that was taken out stays out');
  assert.ok(STEPS.heel_l.once && STEPS.heel_r.once, 'a value of the day, not one of before and after');
});

const day = (date, plan) => ({ date, kind: plan.kind, summary: { metrics: { pre: { shoulder_tilt: { v: 1, q: 'ok' } } }, exercises: plan.exercises.map((e) => ({ exerciseId: e.id })), scores: { pre: { pain: 1 } }, flags: [] } });
function simulate(n, { skip = [], ...options } = {}) {
  const s = [], out = [];
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue;
    const date = addDays('2026-12-23', i), p = planToday({ date, sessions: s, ...options });
    out.push(p); s.push(day(date, p));
  }
  return out;
}
const mains = new Set(FOCUS.flatMap((f) => f.exercises)), gearIds = Object.keys(GEAR);
const GEAR_SETS = Array.from({ length: 2 ** gearIds.length }, (_, m) => gearIds.filter((_, i) => (m >> i) & 1));
const CARE_SETS = [[], ...CARE.map((c) => [c]), ['neck', 'back'], [...CARE]];
const lengths = Object.keys(LENGTHS).map(Number);

test('the plan fits the time within two minutes for every length, care and gear set, and needs no gear that is missing', () => {
  for (const measure of MEASURES) for (const length of lengths) for (const gear of GEAR_SETS) for (const care of CARE_SETS) for (const level of [1, 3]) {
    for (const p of simulate(6, { measure, length, gear, care, level })) {
      const at = `${measure} ${length} L${level} [${gear}] [${care}]: ${p.exercises.map((e) => `${e.id}:${e.sets}`).join(' ')}`;
      for (const e of p.exercises) { assert.ok(EXERCISE[e.id].gear.every((g) => gear.includes(g)), at); assert.ok(EXERCISE[e.id].level <= level, at); }
      assert.ok(p.exercises.length >= 3, at);
      assert.ok(p.exercises.filter((e) => mains.has(e.id)).length <= 9, at);
      assert.equal(p.measureMinutes, p.measure.pre + p.measure.post);
      // the whole measurement alone is about nine of ten minutes: three movements are still given
      if (!(measure === 'daily' && length === 10)) assert.ok(Math.abs(p.minutes + p.measureMinutes - length) <= 2, `${p.minutes}+${p.measureMinutes} ${at}`);
    }
  }
});

test('a day has a breathing opener, standing tall, main movements and a closer from the mat, in the order of places', () => {
  const rank = { stand: 0, sit: 1, mat: 2 };
  for (const length of lengths) for (const p of simulate(20, { length })) {
    const ids = p.exercises.map((e) => e.id), middle = ids.slice(1, -1).map((id) => rank[EXERCISE[id].place]);
    assert.equal(EXERCISE[ids[0]].pattern, 'breath', ids.join()); assert.ok(ids.includes('tall_stand'), ids.join());
    assert.equal(EXERCISE[ids.at(-1)].place, 'mat', ids.join()); assert.deepEqual(middle, [...middle].sort(), ids.join());
    assert.ok(ids.filter((id) => mains.has(id)).length >= 3, ids.join());
  }
  const openers = simulate(8).map((p) => p.exercises[0].id); assert.ok(openers.every((id, i) => !i || id !== openers[i - 1]), openers.join());
});

test('sixty days spread the groups, a cared-for group comes about twice as often, no main movement two days in a row', () => {
  const count = (o) => { const c = {}; for (const p of simulate(60, o)) c[p.group] = (c[p.group] ?? 0) + 1; return c; };
  for (const o of [{}, { length: 10 }, { length: 30 }, { gear: [] }, { level: 3, gear: gearIds }]) {
    const c = Object.values(count(o)); assert.ok(Math.min(...c) >= 10 && Math.max(...c) - Math.min(...c) <= 4, `${JSON.stringify(o)} ${JSON.stringify(count(o))}`);
  }
  const neck = count({ care: ['neck'] });
  for (const other of ['back', 'hip', 'core']) assert.ok(neck.neck >= 1.5 * neck[other] && neck.neck <= 2.5 * neck[other], JSON.stringify(neck));
  const p = simulate(60);
  for (let i = 1; i < p.length; i++) { const before = new Set(p[i - 1].exercises.map((e) => e.id)); assert.deepEqual(p[i].exercises.filter((e) => mains.has(e.id) && before.has(e.id)), [], `day ${i}`); }
});

test('the area a day is named after has a movement of its own in it, and no area is forgotten', () => {
  for (const length of lengths) for (const care of [...CARE_SETS, ['neck', 'core'], ['hip', 'core', 'breath']]) for (const gear of [[], ['chair', 'towel', 'cushion'], gearIds]) for (const level of [1, 2, 3]) {
    const days = simulate(30, { length, care, gear, level }), at = `${length} [${care}] [${gear}] L${level}`;
    for (const [i, p] of days.entries()) assert.ok(p.exercises.some((e) => FOCUS.find((g) => g.id === p.group).exercises.includes(e.id)), `day ${i} ${p.group} ${at}`);
    for (const g of FOCUS) {
      if (!g.exercises.some((id) => EXERCISE[id].level <= level && EXERCISE[id].gear.every((x) => gear.includes(x)))) continue;
      const n = days.filter((p) => p.exercises.some((e) => g.exercises.includes(e.id))).length; assert.ok(n >= (care.includes(g.id) ? 7 : 3), `${g.id} on ${n} days ${at}`);
    }
  }
  // picked by hand: also when everything of it was done yesterday
  const first = planToday({ date: '2026-12-23', length: 30, focusId: 'core' }), next = planToday({ date: '2026-12-24', length: 30, focusId: 'core', sessions: [day('2026-12-23', first)] });
  assert.equal(next.group, 'core'); assert.ok(next.exercises.some((e) => FOCUS.find((g) => g.id === 'core').exercises.includes(e.id)));
});

test('one short sentence says why, and a group can be picked by hand', () => {
  for (const x of simulate(12)) assert.equal(x.why.length, 1, x.why.join('|'));
  const first = simulate(1)[0]; assert.match(first.why[0], /^오늘은 .+ 여기부터 해요\.$/); assert.equal(first.focus, first.group);
  const picked = planToday({ date: '2026-12-23', focusId: 'hip' }); assert.equal(picked.group, 'hip'); assert.match(picked.why[0], /직접 고른/);
  assert.ok(simulate(12).some((x) => x.why[0].includes('가장 오래 쉰')));
});

test('measuring is chosen apart from the length, and a full check is offered when seven days passed', () => {
  assert.equal(planToday({ date: '2026-12-23' }).protocol, 'glance');
  assert.deepEqual(PROTOCOLS.glance.pre.map((x) => x.id), ['static_front']); assert.deepEqual(PROTOCOLS.glance.pre, PROTOCOLS.glance.post);
  for (const measure of MEASURES) assert.equal(planToday({ date: '2026-12-23', length: 10, measure }).protocol, measure);
  assert.deepEqual(PROTOCOLS.weekly.post, [], 'without exercise there is no after');
  const begun = { ...day('2026-12-23', planToday({ date: '2026-12-23' })), kind: 'weekly' }, full = structuredClone(begun); full.summary.metrics.pre.sl_r_time = { v: 20, q: 'ok' };
  const due = (date, list) => planToday({ date, sessions: list }).checkDue;
  assert.equal(due('2026-12-23', []), true); assert.equal(due('2026-12-29', [full]), false); assert.equal(due('2026-12-30', [full]), true);
  assert.equal(due('2026-12-24', [{ ...begun, kind: 'daily' }]), true, 'a glance is not a full check');
  assert.equal(due('2026-12-24', [begun]), true, 'one that ended after the first look at how somebody stands is none either');
  const noLegs = structuredClone(begun); noLegs.summary.metrics.pre.neck_yaw_r = { v: 60, q: 'ok' }; assert.equal(due('2026-12-24', [noLegs]), false, 'steps can be taken out in the settings');
  assert.ok(simulate(12).every((x) => x.kind === 'daily'), 'no day is forced to be a baseline or a weekly check');
});

test('the next level is offered after six calm workouts', () => {
  const s = [1, 2, 3, 4, 5, 6].map((i) => day(addDays('2026-12-23', i), { kind: 'daily', exercises: [{ id: 'tall_stand' }] })), at = (list, level = 1) => planToday({ date: '2027-01-05', sessions: list, level }).readyFor;
  assert.equal(at(s), 2); assert.equal(at(s, 2), null, 'nothing is harder than the second'); assert.equal(at(s.slice(1)), null);
  const but = (change) => { const list = structuredClone(s); change(list[2].summary, list[2]); return at(list); };
  assert.equal(but((x) => { x.exercises[0].pain = 4; }), null, 'sore');
  assert.equal(but((x) => { x.exercises[0].stopped = true; }), null, 'broken off'); assert.equal(but((x) => { x.exercises[0].stopped = true; x.exercises.push({ exerciseId: 'tall_stand' }); }), 2, 'finished in a second try');
  assert.equal(but((x) => { x.skipped = 1; }), null, 'one was left out'); assert.equal(but((x) => { x.ended = true; }), null, 'stopped before the end');
  const asked = (levelAsked, more) => planToday({ date: '2027-01-05', sessions: s, level: 1, levelAsked, ...more }).readyFor;
  assert.equal(asked(s[0].date), 2); assert.equal(asked(s[1].date), null, 'after an answer the count starts again');
  const harder = EXERCISES.filter((e) => e.level === 2); assert.ok(harder.length && EXERCISES.every((e) => e.level <= 2));
  assert.equal(asked(undefined, { off: harder.map((e) => e.id) }), null, 'a level that brings no new movement is no offer'); assert.equal(asked(undefined, { flags: ['chest'] }), null);
});

test('a movement taken out does not come back', () => {
  const off = ['tall_stand', 'box_squat', 'neck_turn'];
  for (const p of simulate(12, { off })) assert.ok(!p.exercises.some((e) => off.includes(e.id)));
  assert.ok(planToday({ date: '2026-12-23', off: [...mains] }).exercises.length > 0, 'the opening is left');
});

test('the time of a turning exercise counts both sides', () => {
  assert.ok(exerciseSeconds(EXERCISE.neck_turn, { sets: 1 }) >= 4 * 2 * (4 + 2.4), 'four times to each side, with the way back');
});

test('missed days do not pile up', () => {
  const p = simulate(16, { skip: [5, 6, 7, 8, 9] });
  assert.ok(p[5].why.some((w) => w.includes('만이에요')), p[5].why.join('|'));
  assert.ok(p[5].exercises.length >= 3);
});

test('pain and next-day answers lower the load, warning signs stop it', () => {
  assert.equal(loadToday({}).level, 'normal');
  assert.equal(loadToday({ reaction: { worse: 'worse' } }).level, 'light');
  assert.equal(loadToday({ pre: { pain: 5 } }).level, 'light');
  assert.equal(loadToday({ pre: { pain: 7 } }).level, 'rest');
  assert.equal(loadToday({ reaction: { numb: true } }).level, 'stop');
  const s = [1, 2, 3, 4].map((i) => day(addDays('2026-12-20', i), { kind: i < 4 ? 'baseline' : 'daily', exercises: [] }));
  const light = planToday({ date: '2026-12-25', sessions: s, reaction: { worse: 'worse' } }), rest = planToday({ date: '2026-12-25', sessions: s, reaction: { weak: true } });
  assert.ok(light.exercises.length && light.exercises.every((e) => ['breath_lying', 'breath_rock', 'breath_seated', 'shoulder_down'].includes(e.id)));
  assert.deepEqual(planToday({ date: '2026-12-25', sessions: s, reaction: { worse: 'worse' }, gear: [] }).exercises.map((e) => e.id), ['breath_rock']);
  assert.deepEqual(rest.exercises, []); assert.equal(rest.kind, 'rest');
});

test('pain rule during exercise', () => {
  assert.equal(painDecision({ before: 3, now: 3 }).action, 'go');
  assert.equal(painDecision({ before: 3, now: 5 }).action, 'skip');
  assert.equal(painDecision({ before: 1, now: 3 }).action, 'skip');
  assert.equal(painDecision({ before: 3, now: 7 }).action, 'stop');
  assert.ok(RED_FLAGS.every((r) => r.text && r.now));
});

test('sudden one-sided weakness asks for 119 even when it has passed', () => {
  assert.ok(RED_FLAGS.find((f) => f.id === 'sudden').now.includes('119'));
});

const record = (date, { id = date, kind = 'daily', metrics = { shoulder_tilt: { v: 1, q: 'ok' } }, exercises = [], ...rest } = {}) => ({ id, date, kind, summary: { metrics: { pre: metrics }, exercises: exercises.map((x) => (typeof x === 'string' ? { exerciseId: x } : x)), scores: { pre: { pain: 3 } }, flags: [], ...rest } });

test('a record that stopped at the questions is neither a full check nor a workout', () => {
  const typed = record('2026-12-23', { kind: 'baseline', metrics: { weight: { v: 80, q: 'ok' } } });
  assert.equal(planToday({ date: '2026-12-24', sessions: [typed] }).checkDue, true); assert.equal(lastWorkout([typed], '2026-12-24'), null);
});

test('the next-day answer belongs to the last day with exercise, not to the last time something was measured', () => {
  const morning = record('2026-12-23', { id: 'a', exercises: ['box_squat'] }), evening = record('2026-12-23', { id: 'b' }), later = record('2026-12-24', { id: 'c' });
  assert.equal(lastWorkout([morning, evening, later], '2026-12-25').id, 'a');
  const trial = record('2026-12-23', { id: 't', exercises: ['box_squat'], experiment: { id: 'x', condition: 'B' } }), again = record('2026-12-23', { id: 'u', exercises: ['neck_turn'] });
  assert.equal(lastWorkout([trial, again], '2026-12-24').id, 'u', 'a field an older version wrote changes nothing');
  assert.deepEqual(recordsFor([morning, evening, later], '2026-12-24'), { lastSession: morning, since: [morning, evening], today: [later] });
});

test('warning signs and strong pain hold for the rest of the same day, and are remembered the next day', () => {
  const bad = record('2026-12-23', { exercises: ['box_squat'], flags: ['redflag:numbness'] }), sore = record('2026-12-23', { exercises: [{ exerciseId: 'box_squat', pain: 8 }] });
  assert.equal(planToday({ date: '2026-12-23', sessions: [bad] }).load.level, 'stop'); assert.deepEqual(planToday({ date: '2026-12-23', sessions: [bad] }).exercises, []);
  assert.equal(planToday({ date: '2026-12-23', sessions: [sore] }).load.level, 'rest');
  assert.equal(planToday({ date: '2026-12-24', sessions: [bad] }).load.level, 'light');
  const calm = record('2026-12-22', { exercises: ['neck_turn'] }), measuredOnly = record('2026-12-23', { flags: ['redflag:dizzy'] });
  assert.equal(planToday({ date: '2026-12-24', sessions: [calm, measuredOnly] }).load.level, 'light', 'a sign on a day of measuring only counts too');
});

test('a reason to see a doctor holds exercising back until it is answered; only what can be old may be called old', () => {
  const said = (flags, asked = false) => ({ safety: { flags, asked } });
  assert.equal(askFirst({}), false); assert.equal(askFirst(said([])), false); assert.equal(askFirst(said(['numb'])), true); assert.equal(askFirst(said(['numb'], true)), false); assert.equal(askFirst(said(['chest'], 'same')), false);
  assert.deepEqual([said(['numb']), said(['chest', 'numb']), said(['injury']), said(['numb', 'pregnant']), said([]), {}].map(mayBeOld), [true, true, false, false, false, false]);
});
