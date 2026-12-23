// What the rebuilt screens added or took away, as far as it runs without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { runExercise } from '../web/js/coach.js';
import { buildSummary } from '../web/js/session.js';
import { EXERCISE, EXERCISES } from '../shared/exercises.mjs';
import { sessionName } from '../shared/insight.mjs';
import { exerciseLedger } from '../shared/ledger.mjs';
import { MEASURES, addDays, painDecision, planToday } from '../shared/plan.mjs';
import { PROTOCOLS, STEPS, buildSteps, protocolSeconds } from '../shared/protocols.mjs';
import { todaysPlan } from '../shared/today.mjs';
import { fixtureToday, makeHistory } from './fixtures/make-history.mjs';
import { openRoom } from './fixtures/room.mjs';

const at = (path) => new URL(`../${path}`, import.meta.url);

test('pain during a movement: go on below the line, the next one from two more or five, the end from seven', () => {
  const action = (before, now) => painDecision({ before, now }).action;
  assert.deepEqual([action(0, 0), action(0, 1), action(3, 4), action(4, 4)], ['go', 'go', 'go', 'go']);
  assert.deepEqual([action(0, 2), action(4, 5), action(6, 6)], ['skip', 'skip', 'skip']);
  assert.deepEqual([action(0, 7), action(9, 7)], ['stop', 'stop']);
  assert.equal(painDecision({ now: 2 }).action, 'skip', 'nothing said before counts as none');
  assert.ok(painDecision({ now: 8 }).after, 'the record says why the day ended');
  for (const e of EXERCISES) assert.ok(e.easier, `${e.id}: the smaller way has words`);
});

/** A movement that only runs on the clock, with the pain check opened after five seconds: paused while asked, then `answer`. */
async function painAsked(answer) {
  const ex = EXERCISES.find((e) => e.mode === 'timer' && e.sides !== 'each' && !e.reps), room = openRoom();
  let began = null, asked = false;
  const env = { ...room.env, tracker: { ...room.env.tracker, setTask: async () => {} } };
  const timer = env.stage.timer;
  env.stage = new Proxy(env.stage, { get: (o, k) => (k === 'timer' ? (left, total) => {
    began ??= room.now;
    if (!asked && left !== null && room.now - began > 5000) { asked = true; env.control.setPaused(true); answer(env.control); }
    return timer(left, total);
  } : o[k]) });
  try {
    let thrown = null;
    const entry = await room.run(runExercise(ex, { sets: 1 }, env)).catch((e) => { thrown = e; return null; });
    assert.ok(asked, ex.id);
    return { ex, entry, thrown, kept: room.kept.map((k) => k.entry) };
  } finally { room.close(); }
}

test('the smaller way: the movement goes on after the question and is kept as done', async () => {
  const { ex, entry, thrown, kept } = await painAsked((control) => control.setPaused(false));
  assert.equal(thrown, null); assert.equal(entry.stopped, false); assert.equal(entry.sets, 1); assert.equal(kept.length, 1);
  assert.ok(entry.durationMs >= ex.holdSec * 1000, `${entry.durationMs}`);
});

test('the next way: the movement ends, is kept with the pain that ended it, and speaks against itself later', async () => {
  const { ex, thrown, kept } = await painAsked((control) => control.press('skip', { reason: 'pain:6' }));
  assert.equal(thrown?.type, 'skip');
  assert.equal(kept.length, 1); assert.deepEqual([kept[0].stopped, kept[0].reason], [true, 'pain:6']);
  const day = (date) => ({ id: date, date, summary: { exercises: [{ ...kept[0], pain: 6, cues: 0, holds: 0 }] } });
  const [line] = exerciseLedger([day('2027-01-01'), day('2027-01-02')], []);
  assert.deepEqual([line.id, line.advice, line.painStops], [ex.id, 'out', 2]);
});

test("protocol 'look': three still pictures, nothing after, no phone, and no stand-in for the weekly check", () => {
  assert.deepEqual(buildSteps('look', 'pre').steps.map((s) => s.id), ['static_front', 'static_right', 'static_back']);
  assert.deepEqual(buildSteps('look', 'post').steps, []); assert.deepEqual(buildSteps('look', 'pre').left, []);
  for (const s of PROTOCOLS.look.pre) assert.ok(['static', 'side'].includes(STEPS[s.id].kind), s.id);
  assert.ok(protocolSeconds('look', 'pre') < 90, `${protocolSeconds('look', 'pre')}`);
  const looked = { id: 'l', date: '2027-01-01', startedAt: 1, kind: 'free', protocol: 'look', summary: { protocol: 'look', metrics: { pre: { shoulder_tilt: { v: 1, q: 'ok' } } }, exercises: [], flags: [] } };
  assert.equal(planToday({ date: '2027-01-02', sessions: [looked] }).checkDue, true);
});

test('a plan is a day of movement or a day of rest, and a record is called after its kind', () => {
  for (const measure of MEASURES) { const p = planToday({ date: '2027-01-01', measure }); assert.deepEqual([p.kind, p.protocol], ['daily', measure]); assert.ok(p.exercises.length && PROTOCOLS[p.protocol], measure); }
  const rest = planToday({ date: '2027-01-01', pre: { pain: 8 } });
  assert.deepEqual([rest.kind, rest.protocol, rest.exercises, rest.minutes], ['rest', 'quick', [], 0]);
  assert.deepEqual(['baseline', 'daily', 'weekly'].map((kind) => sessionName({ kind })), ['기준 재기', '매일 재기', '주간 자세히']);
  assert.equal(sessionName({ kind: 'free', summary: { metrics: { single: { hr_diff: {} } } } }), '힘 재기');
  assert.equal(sessionName({ kind: 'free', summary: { exercises: [{}], metrics: { pre: {} } } }), '운동 하나만');
});

test('the experiment stays removed: no module, no screen, no route, nothing in a plan', async () => {
  for (const gone of ['shared/experiment.mjs', 'web/js/views/experiment.js']) await assert.rejects(readFile(at(gone)), { code: 'ENOENT' }, gone);
  for (const dir of ['web/js', 'shared', 'server', 'phone', 'app', 'scripts']) {
    for (const file of await readdir(at(dir), { recursive: true })) {
      if (!/\.[cm]?js$/.test(file)) continue;
      const source = await readFile(at(`${dir}/${file}`), 'utf8');
      assert.doesNotMatch(source, /experiment\.(mjs|js)|['"`]#?\/(api\/)?experiments?\b/, `${dir}/${file}`);
    }
  }
  assert.ok(!('experiment' in planToday({ date: '2027-01-01' })));
});

test('a summary says how many movements were left out and whether the visit ended before its end', () => {
  const [visit] = makeHistory().sessions, of = (...events) => buildSummary({ ...visit, events: events.map(([type, detail]) => ({ t: 0, type, detail })) });
  const plain = of(); assert.ok(!('skipped' in plain) && !('ended' in plain));
  assert.equal(of(['skip', 'box_squat'], ['skip', 'box_squat'], ['skip', 'one_leg'], ['skip', 'static_front']).skipped, 2, 'a step of the measuring is no movement');
  assert.equal(of(['stop', 'exercise']).ended, true); assert.ok(!('ended' in of(['stop', 'after'])), 'the movements were over by then');
});

test('records of an older version still load: the plan, the ledger, the names and a new summary', () => {
  const { sessions, reactions } = makeHistory();
  sessions[5].experiment = { id: 'x', condition: 'A' }; sessions[5].summary.experiment = { id: 'x', condition: 'A' };
  const { plan, ledger } = todaysPlan({ date: fixtureToday, sessions, reactions, config: {} });
  assert.equal(plan.kind, 'daily'); assert.ok(plan.exercises.every((e) => EXERCISE[e.id]), 'movements that no longer exist are not planned again');
  assert.ok(ledger.length && ledger.every((x) => Number.isFinite(x.days)));
  for (const s of sessions) {
    assert.ok(sessionName(s), s.id);
    const again = buildSummary(s);
    assert.deepEqual(Object.keys(again.metrics.pre).sort(), Object.keys(s.summary.metrics.pre).sort(), s.id);
    assert.deepEqual(again.exercises.map((e) => [e.holds, e.cut, e.usual]), s.exercises.map(() => [0, 0, {}]), s.id);
  }
  assert.equal(planToday({ date: addDays(fixtureToday, 1), sessions }).kind, 'daily');
});
