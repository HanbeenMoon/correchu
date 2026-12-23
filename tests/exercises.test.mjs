import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AREAS, EXERCISES, GEAR, PATTERNS, PLACES, STOP_RULE } from '../shared/exercises.mjs';
import { EVIDENCE } from '../shared/evidence.mjs';
import { VIDEOS } from '../shared/videos.mjs';
import ENGLISH from '../shared/en.mjs';
import { FOCUS, LENGTHS, RED_FLAGS, planToday } from '../shared/plan.mjs';
import { PROTOCOLS } from '../shared/protocols.mjs';
import { MOVES } from '../web/figure/moves/index.mjs';
import { runExercise } from '../web/js/coach.js';
import { openRoom } from './fixtures/room.mjs';

const texts = () => [
  STOP_RULE, ...[AREAS, GEAR, PLACES, PATTERNS].flatMap(Object.values),
  ...EXERCISES.flatMap((e) => [e.name, ...e.how, e.say, e.why, e.dont, e.easier, e.harder, e.stop, e.sees, e.blind]),
  ...Object.values(EVIDENCE).flatMap((x) => [x.who, x.says]), ...Object.values(VIDEOS).flatMap((list) => list.flatMap((v) => [v.by, v.note])),
  ...FOCUS.flatMap((f) => [f.name, f.today]), ...Object.values(LENGTHS).map((l) => l.name), ...RED_FLAGS.flatMap((r) => [r.text, r.now]), PROTOCOLS.glance.name,
].filter(Boolean);

test('twenty-five exercises, each with a movement of the figure whose lines exist', () => {
  assert.equal(EXERCISES.length, 25); assert.equal(new Set(EXERCISES.map((e) => e.id)).size, 25);
  for (const e of EXERCISES) {
    assert.ok(MOVES[e.id], e.id);
    for (const step of MOVES[e.id].steps) if (step.how !== undefined) assert.ok(step.how < e.how.length, `${e.id} ${step.how}`);
  }
});

test('every entry has the fields the screens read', () => {
  for (const e of EXERCISES) {
    assert.ok(PLACES[e.place], e.id); assert.ok([1, 2, 3].includes(e.level), e.id);
    assert.ok(e.areas.length >= 1 && e.areas.length <= 4 && e.areas.every((a) => AREAS[a]), e.id);
    assert.ok(e.gear.every((g) => GEAR[g]), e.id);
    assert.ok(e.dont.length <= 30, `${e.id} ${e.dont}`);
    assert.ok(e.why.split(/(?<=\.)\s+/).length <= 2, e.id);
    for (const k of ['easier', 'harder', 'stop']) assert.ok(e[k] === null || e[k], `${e.id} ${k}`);
    assert.ok(['some', 'little', 'none'].includes(e.proof.level), e.id);
    assert.equal(e.proof.level === 'none', e.proof.refs.length === 0, e.id);
    for (const r of e.proof.refs) assert.ok(EVIDENCE[r], `${e.id} ${r}`);
  }
});

test('each mode has what runExercise reads', () => {
  for (const e of EXERCISES) {
    assert.ok(e.say && Number.isFinite(e.sets) && Number.isFinite(e.restSec), e.id);
    if (e.mode === 'live') assert.ok(e.holdSec && e.rules.length, e.id);
    else if (e.mode === 'timer') assert.ok(e.reps ? e.repSec : e.holdSec, e.id);
    else if (e.mode === 'turn') assert.ok(e.cycles && e.holdSec && e.turn, e.id);
    else if (e.mode === 'reps') assert.ok(e.reps, e.id);
    else assert.ok(e.reps && e.repSec, e.id);
  }
  assert.ok(!EXERCISES.find((e) => e.id === 'arm_raise').rules.some((r) => String(r).startsWith('shoulder_rise')), 'raising the arms lifts the shoulders');
});

test('the figure keeps the pace that is counted, and a held movement has a pose to stay in', () => {
  for (const e of EXERCISES) {
    const m = MOVES[e.id], length = m.steps.reduce((n, s) => n + (s.sec ?? 0), 0);
    if (['timer', 'phone'].includes(e.mode) && e.reps) assert.ok(Math.abs(length - e.repSec) < .01, `${e.id}: figure ${length} s, counted ${e.repSec} s`);
    const held = ['timer', 'live'].includes(e.mode) && e.holdSec && !e.breathPace && !e.word;
    assert.equal(Boolean(m.stay), Boolean(held), e.id);
    if (held) assert.ok(m.steps.some((s, i) => i && s.to === m.stay && m.steps[i - 1].to !== m.stay), e.id);
  }
});

test('one side at a time: the words say what the named side does', () => {
  for (const e of EXERCISES.filter((x) => x.sides === 'each')) { assert.match(e.say, /안내하는 쪽/, e.id); assert.ok(e.how.some((s) => s.includes('안내하는 쪽')), e.id); }
});

test('the first answers keep movements out of the day, and enough is left', () => {
  const kinds = ['numb', 'chest', 'injury', 'pregnant'], gear = Object.keys(GEAR);
  assert.deepEqual([...new Set(EXERCISES.flatMap((e) => e.avoid ?? []))].filter((f) => !kinds.includes(f)), []);
  for (const flags of [...kinds.map((f) => [f]), kinds]) for (const focusId of FOCUS.map((f) => f.id)) {
    const day = planToday({ date: '2026-12-23', gear, level: 3, focusId, flags }).exercises.map((x) => x.id);
    assert.ok(day.length >= 4, `${flags} ${focusId}`); for (const id of day) assert.ok(!EXERCISES.find((e) => e.id === id).avoid?.some((f) => flags.includes(f)), `${flags} ${id}`);
  }
});

test('studies and videos are linked plainly', () => {
  const used = new Set(EXERCISES.flatMap((e) => e.proof.refs));
  for (const [k, x] of Object.entries(EVIDENCE)) { assert.ok(used.has(k), k); assert.match(x.url, /^https:\/\/(pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/|doi\.org\/)/); assert.ok(x.who && x.says && x.year > 1990, k); }
  assert.deepEqual(EXERCISES.filter((e) => !VIDEOS[e.id]?.length).map((e) => e.id), [], 'every movement has a video');
  for (const [id, list] of Object.entries(VIDEOS)) {
    assert.ok(EXERCISES.some((e) => e.id === id), id); assert.equal(new Set(list.map((v) => v.lang)).size, list.length, id);
    for (const v of list) { assert.ok(['ko', 'en'].includes(v.lang), id); assert.match(v.url, /^https:\/\/www\.youtube\.com\/watch\?v=/); assert.ok(v.title && v.channel && v.by && v.seconds > v.start && v.start >= 0, id); }
  }
});

test('every text has English', () => {
  assert.deepEqual(texts().filter((s) => /[가-힣]/.test(s) && !ENGLISH[s]), []);
  for (const [ko, en] of Object.entries(ENGLISH)) assert.ok(en && !/[가-힣]/.test(en), ko);
});

test('words the product must not use are absent', { skip: existsSync(new URL('./words.test.mjs', import.meta.url)) }, () => {
  // the titles and channel names of other people's videos are quoted as they are
  for (const s of texts()) assert.doesNotMatch(s, /교정|치료|재활|진단|처방|측만|통증 완화|정상/, s);
  for (const s of Object.values(ENGLISH)) assert.doesNotMatch(s, /\bcorrect|\btreat|therap|rehab|diagnos|prescri|scolio|pain relief|\b(ab)?normal/i, s);
});

test('every sentence the plan can say has English', () => {
  const source = readFileSync(new URL('../shared/plan.mjs', import.meta.url), 'utf8');
  const said = [...source.matchAll(/\bt`([^`]*)`/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, '{0}'))
    .concat([...source.matchAll(/(?:why: \[|why\.push\(|text: |after: |title: t\(|\? |: )'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]));
  assert.ok(said.length > 20);
  assert.deepEqual(said.filter((s) => !ENGLISH[s]), []);
});

test('runExercise runs every entry to the end as written', async () => {
  const BODY = { trunk_lean: 0, trunk_shift: 0, pelvis_tilt: 0, pelvis_shift: 0, pelvis_yaw: 0, knee_dev_r: 0, knee_dev_l: 0, shoulder_x: 0, shoulder_yaw: 0, hip_x: 0, hip_y: 100, leg_len: 90, sh_up_r: 0, sh_v_r: 0, sh_up_l: 0, sh_v_l: 0, jaw_dev: 0 };
  for (const e of EXERCISES) {
    const room = openRoom({ frame: () => ({ f: { ...BODY } }) });
    try {
      const entry = await room.run(runExercise(e, { sets: 1 }, room.env));
      assert.equal(entry.sets, 1, e.id); assert.equal(entry.stopped, false, e.id);
      if (e.mode === 'timer') assert.equal(entry.reps, e.reps ? e.reps * (e.sides === 'each' ? 2 : 1) : 0, e.id);
    } finally { room.close(); }
  }
});
