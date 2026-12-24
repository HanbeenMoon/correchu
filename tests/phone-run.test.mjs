import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEmpty, untold } from '../phone/days.mjs';
import { createKeeper } from '../phone/keeper.mjs';
import { createNotebook } from '../phone/notebook.mjs';
import { planFor, repeatActs, ruleOf } from '../phone/plans.mjs';
import { checkRun, createRun, newRun, visitOf } from '../phone/run.mjs';
import { parsePairing, withAddresses } from '../phone/connection.mjs';
import { emptyBook, change, newMove, useMoves } from '../shared/book.mjs';
import { plansOn } from '../shared/calendar.mjs';
import { checkPhoneVisit, phoneVisit } from '../shared/summary.mjs';
import { loadToday, recordsFor } from '../shared/plan.mjs';

const own = newMove({ id: 'my_aaaaaaaaaa', name: '어깨 돌리기', does: 'count', reps: 3, sets: 1 }), day = '2030-01-07';
const open = (items, more = {}) => { useMoves([own]); return createRun(newRun({ date: day, items, before: 2, tz: 'UTC', now: 1.9e12, ...more }), { now: () => 1.9e12 + 600_000 }); };
const wait = (run, sec) => { const heard = []; for (let i = 0; i < sec * 4; i++) { const x = run.tick(.25); if (x) heard.push(x); } return heard; };

test('a visit goes through sets and sides by itself and counts what is tapped', () => {
  const run = open([{ id: 'one_leg', sets: 1 }, { id: own.id }]);
  assert.equal(run.side, 'right'); assert.deepEqual(wait(run, 8), ['go']); assert.deepEqual(wait(run, 20), ['over']); assert.equal(run.now.phase, 'rest'); assert.equal(run.side, 'left');
  run.go(); assert.deepEqual(wait(run, 20), ['over']); assert.equal(run.step.id, own.id); assert.equal(run.now.phase, 'ready');
  run.go(); assert.equal(wait(run, 60).length, 0, 'a count waits for the person'); assert.equal(run.tap(), 'one'); run.tap(); assert.equal(run.tap(), 'end'); assert.equal(run.now.phase, 'after');
  run.felt(1); const visit = visitOf(run.now); assert.ok(checkPhoneVisit(visit), JSON.stringify(visit));
  assert.deepEqual(visit.moves.map((m) => [m.id, m.side, Math.round(m.ms / 1000), m.sets, m.reps, m.stopped]), [['one_leg', 'both', 40, 1, 0, false], [own.id, 'none', 60, 1, 3, false]]); assert.equal(visit.moves[1].name, '어깨 돌리기'); assert.equal(visit.ended, false);
});

test('pain stops the movement, strong pain the visit, and the day after knows', () => {
  const run = open([{ id: 'one_leg' }, { id: 'tall_stand' }, { id: 'box_squat' }]);
  run.go(); wait(run, 5); assert.equal(run.pain(4), 'over'); assert.equal(run.step.id, 'tall_stand'); run.pain(5); assert.equal(run.step.id, 'tall_stand', 'between two movements it belongs to the one before'); assert.equal(run.now.did[0].pain, 5);
  run.go(); wait(run, 5); assert.equal(run.pain(8), 'end'); assert.equal(run.now.phase, 'done'); assert.equal(run.tick(5), null);
  const visit = visitOf(run.now); assert.ok(checkPhoneVisit(visit)); assert.deepEqual(visit.moves.map((m) => [m.stopped, m.pain, m.reason]), [[true, 5, 'pain:4'], [true, 8, 'pain:8']]); assert.equal(visit.after, 8); assert.equal(visit.ended, true);
});

test('a warning sign is told to the records and makes the day a day of rest', () => {
  const run = open([{ id: 'one_leg' }]); run.flag('dizzy'); const visit = visitOf(run.now); assert.ok(checkPhoneVisit(visit));
  const doc = phoneVisit(visit); assert.deepEqual(doc.summary.flags, ['redflag:dizzy']); assert.equal(loadToday(recordsFor([doc], day)).level, 'stop');
});

test('a slip leaves no record, strong pain before the start does', () => {
  const run = open([{ id: 'one_leg' }]); run.go(); wait(run, 1); run.end(); assert.equal(visitOf(run.now), null);
  assert.ok(checkPhoneVisit(visitOf({ ...open([]).now, before: 8, ended: true })));
});

test('a visit kept in the middle goes on where it was, and the longest one fits through the way to the Mac', () => {
  const run = open([{ id: 'tall_stand', sets: 2 }]); run.go(); wait(run, 12); const kept = structuredClone(run.now); assert.ok(checkRun(kept)); const on = createRun(kept); assert.equal(Math.round(on.now.left), 18); assert.deepEqual(wait(on, 18), ['over']);
  assert.equal(checkRun({ ...kept, at: 9 }), false); assert.equal(checkRun(undefined), false);
  const many = open(Array.from({ length: 40 }, () => ({ id: own.id }))); many.now.steps.forEach((s) => { s.name = '가'.repeat(40); }); for (let i = 0; i < 40; i++) { many.go(); many.tap(); many.tap(); many.tap(); } many.felt(null);
  const visit = visitOf(many.now); assert.equal(visit.moves.length, 40); assert.ok(Buffer.byteLength(JSON.stringify(visit)) < 7600); assert.ok(checkPhoneVisit(visit));
});

const memory = (kept) => ({ load: async () => kept, save: async () => {}, drop: async () => {} });
const book = () => [{ do: 'routine', routine: { id: 'r_aaaaaa', name: '아침', color: 0, items: [{ id: 'tall_stand', sets: 3 }] } }, { do: 'rule', rule: { id: 'p_aaaaaa', routine: 'r_aaaaaa', start: '2030-01-01', until: null, days: [1, 3], time: null, cue: '' } }].reduce(change, emptyBook());
const news = (more) => ({ news: { v: 1, book: book(), visits: [], auto: [], ...more }, id: 'x', at: Date.now(), out: [] });

test('pain told now makes a routine lighter or leaves it out, and a doctor comes first', async () => {
  const notebook = createNotebook({ send: () => false, store: memory(news()) }); await notebook.ready;
  assert.equal(planFor(notebook, day, 'r_aaaaaa', 2).items[0].sets, 3); assert.equal(planFor(notebook, day, 'r_aaaaaa', 5).items[0].sets, 2); assert.deepEqual(planFor(notebook, day, 'r_aaaaaa', 7).items, []);
  const asked = createNotebook({ send: () => false, store: memory(news({ auto: [{ date: '2029-12-01', level: 'ask', why: [], items: [] }] })) }); await asked.ready; assert.equal(planFor(asked, day, 'r_aaaaaa').level, 'ask');
});

test('away from the Mac for days the phone still chooses only from what the Mac would', async () => {
  const can = ['tall_stand', 'box_squat', 'neck_turn', 'breath_seated'], notebook = createNotebook({ send: () => false, store: memory(news({ can, length: 10 })) }); await notebook.ready;
  for (const pre of [null, 5]) { const { items } = notebook.auto(day, pre); assert.ok(items.length); assert.ok(items.every((x) => can.includes(x.id)), JSON.stringify(items)); }
});

test('another repeat counts from today, or from tomorrow when today is done', () => {
  const b = book(), args = { book: b, visits: [], routine: 'r_aaaaaa', today: day }, on = (x, date) => plansOn(x, date).length;
  assert.deepEqual(repeatActs({ ...args, want: { days: [3, 1], time: null, cue: '' } }), [], 'the same is no change');
  const changed = repeatActs({ ...args, want: { every: 2, time: '07:30', cue: '' } }).reduce(change, b); assert.equal(on(changed, '2030-01-02'), 1); assert.deepEqual([day, '2030-01-08', '2030-01-09'].map((d) => on(changed, d)), [1, 0, 1]);
  const ticked = change(b, { do: 'mark', key: `p_aaaaaa|${day}`, at: 1 }), after = repeatActs({ ...args, book: ticked, want: null }).reduce(change, ticked); assert.equal(on(after, day), 1); assert.ok(after.marks[`p_aaaaaa|${day}`]); assert.equal(on(after, '2030-01-09'), 0); assert.equal(ruleOf(after, 'r_aaaaaa', '2030-01-08').rule, null);
});

test('a routine whose movements are gone counts as empty, and days the Mac never told about as unknown', () => {
  const b = change(book(), { do: 'routine', routine: { id: 'r_bbbbbb', name: '빈 루틴', color: 1, items: [] } }); assert.equal(isEmpty(b, 'r_bbbbbb'), true); assert.equal(isEmpty(b, 'r_aaaaaa'), false); assert.equal(isEmpty(b, 'auto'), false);
  assert.equal(isEmpty({ ...b, routines: [{ id: 'r_cccccc', items: [{ id: 'my_gonegonego' }] }] }, 'r_cccccc'), true);
  assert.deepEqual(['2030-01-06', day].map((date) => untold({ from: day }, date)), [true, false]); assert.equal(untold({ from: null }, day), false); assert.equal(untold({}, day), false);
});

// ---- the line to the Mac --------------------------------------------------------------------------------------------
const fragment = ['v1', 'abcdEF+/', 'a'.repeat(24), 'A'.repeat(43), '47820', 't.' + 'i'.repeat(16) + '.' + 'k'.repeat(32), '192.168.1.5,home.local'].join('~');
function line() {
  const s = { seen: true, lines: [], timers: [], told: [], at: 0 };
  s.keeper = createKeeper({ hello: () => ({}), ready: (p, again) => s.told.push(again ? 'back' : 'ready'), message: (m) => s.told.push(m.type), moved: (p) => { s.moved = p; }, lost: (x) => s.told.push(x) },
    { connect: (pairing, on) => { const l = { ...on, pairing, probes: 0, close() { l.closed = true; }, send: () => true, probe() { l.probes++; } }; s.lines.push(l); return l; }, seen: () => s.seen, later: (fn, ms) => { s.timers.push(ms); s.run = fn; return s.timers.length; }, never() {}, now: () => s.at });
  s.fail = (reason = 'network') => s.lines.at(-1).ended(reason); return s;
}

test('the line is tried again with growing pauses, only while the page can be seen', () => {
  const s = line(); s.keeper.begin(parsePairing(fragment)); for (let i = 0; i < 7; i++) { s.fail(); s.run(); } assert.deepEqual(s.timers.map((x) => x / 1000), [1, 2, 4, 8, 15, 30, 30]);
  s.seen = false; s.fail(); assert.equal(s.timers.length, 7, 'nobody looks'); s.at = 5000; s.seen = true; const n = s.lines.length; s.keeper.wake(); s.keeper.wake(); assert.equal(s.lines.length, n + 1, 'at once, and once');
});

test('coming back asks whether the Mac still answers, and a dead line is built anew', () => {
  const s = line(); s.keeper.begin(parsePairing(fragment)); s.lines[0].ready(parsePairing(fragment)); s.keeper.wake(); assert.equal(s.lines[0].probes, 1); assert.equal(s.keeper.online, true);
  s.fail(); assert.equal(s.told.at(-1).was, true); assert.equal(s.keeper.online, false); s.run(); s.lines[1].ready(parsePairing(fragment)); assert.equal(s.told.at(-1), 'back');
  s.lines[0].ended('network'); assert.equal(s.keeper.online, true, 'the old line has no say any more');
  for (const reason of ['auth', 'replaced']) { const n = s.timers.length; s.fail(reason); assert.equal(s.timers.length, n, `${reason} is not tried again by itself`); s.keeper.begin(parsePairing(fragment)); }
});

test('new addresses of the Mac are kept, the newest first and eight at most', () => {
  const s = line(); s.keeper.begin(parsePairing(fragment)); s.lines[0].ready(parsePairing(fragment)); s.lines[0].command({ type: 'home', addrs: ['10.0.0.9', 'home.local', 'x y', 7] });
  assert.deepEqual(s.moved.addrs, ['10.0.0.9', 'home.local', '192.168.1.5']); assert.deepEqual(s.keeper.pairing.auth, parsePairing(fragment).auth);
  assert.equal(withAddresses(parsePairing(fragment), Array.from({ length: 12 }, (_, i) => `10.0.0.${i + 1}`)).addrs.length, 8); assert.equal(withAddresses(parsePairing(fragment), ['evil\r\n']), null);
});
