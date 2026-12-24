import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createNotebook } from '../phone/notebook.mjs';
import { createApp } from '../server/app.mjs';
import { createSync, phoneNews } from '../server/phone/sync.mjs';
import { newMove, routinesOf } from '../shared/book.mjs';
import { addDays } from '../shared/days.mjs';
import { checkPhoneVisit } from '../shared/summary.mjs';

const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const visit = (id, more = {}) => ({ id, date: day(), startedAt: Date.now() - 60_000, endedAt: Date.now(), tz: 'Asia/Seoul', plan: null, before: 2, after: 1, ended: false, moves: [{ id: 'dead_bug', side: 'both', ms: 60_000, sets: 1, reps: 6, stopped: false, reason: '', pain: null }], ...more });
const memory = () => { const kept = new Map(); return { kept, load: async (k) => structuredClone(kept.get(k)), save: async (k, v) => { kept.set(k, structuredClone(v)); }, drop: async (k) => { kept.delete(k); } }; };

/** The Mac's half with real records, the phone's half with a real notebook, and a wire between them that can be cut. */
async function pair(t, seed = async () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'phone-sync-')), wire = { on: true, sizes: [], log: [], drop: 0, count: 0, who: 'phone-a' }, told = { stayed: 0, cleared: [] };
  let sync, notebook, half;
  const app = await createApp({ dataDir: dir, createServices: async ({ store, changeBook }) => {
    half = { store };
    sync = createSync({ store, changeBook, connected: () => wire.on, who: () => wire.who, home: () => ['192.168.0.2', 'some-mac.local'], pause: 5, send: (m) => { if (!wire.on) return false; wire.count++; wire.heard?.(m); wire.log.push(m.type); wire.sizes.push(JSON.stringify(m).length); notebook.message(structuredClone(m)); return true; } });
    half.sync = sync; return { sync };
  } });
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  const call = async (path, method = 'GET', body) => { const r = await app.fetch(new Request('http://localhost/api/' + path, { method, headers: { 'X-App': '1' }, body: body && JSON.stringify(body) })); assert.equal(r.status, 200, `${method} ${path}`); return r.json(); };
  await seed({ call, dir });
  const store = memory(), open = (kept = store) => { notebook = createNotebook({ store: kept, stayed: () => { told.stayed++; }, cleared: (at) => { told.cleared.push(at); }, send: (m) => { if (!wire.on) return false; wire.count++; if (wire.drop && wire.drop-- > 0) return true; void sync.handle(structuredClone(m)); return true; } }); return notebook; };
  /** Until a whole round went by without a message in either direction. */
  const settle = async () => { for (let seen = -1; seen !== wire.count;) { seen = wire.count; await wait(12); await sync.settled(); await notebook.settled(); } };
  const meet = async (who = wire.who) => { wire.who = who; wire.on = true; notebook.connected(); await settle(); }, part = () => { wire.on = false; notebook.gone(); };
  open(); await notebook.ready;
  return { call, wire, store, open, settle, meet, part, told, half, dir, close: () => app.close(), get notebook() { return notebook; } };
}

test('the phone gets what it needs without the Mac, and nothing about the body', async (t) => {
  const s = await pair(t, async ({ call }) => {
    await call('config', 'PUT', { nick: '별이', care: ['neck'], uneven: { hip: 'left' }, places: ['가'] });
    await call('sessions/s1', 'PUT', { schema: 1, id: 's1', date: day(-1), kind: 'daily', startedAt: Date.now() - 864e5, endedAt: Date.now() - 86e6, summary: { metrics: { pre: { shoulder_tilt: { v: 1.5, q: 'ok' } } }, scores: { pre: { pain: 6, places: ['neck'] } }, pain: 6, exercises: [{ exerciseId: 'dead_bug', durationMs: 5000, pain: 6, cues: 3 }] } });
    await call('reactions/' + day(), 'PUT', { schema: 1, date: day(), at: 1, worse: 'worse', numb: false, weak: false });
  });
  s.notebook.connected(); await s.settle();
  const { notebook } = s; assert.equal(notebook.nick, '별이'); assert.equal(notebook.visits[0].id, 's1'); assert.ok(notebook.at); assert.equal(notebook.auto(day()).level, 'light', 'the next-day answer is known to the Mac only'); assert.ok(notebook.auto(day()).items.length);
  assert.doesNotMatch(JSON.stringify(s.store.kept.get('notebook')), /shoulder_tilt|"pain"|uneven|"care"|neck"\]/);
  assert.ok(Math.max(...s.wire.sizes) < 8192); assert.ok(s.wire.log.includes('home'));
  const before = s.wire.log.length; s.notebook.connected(); await s.settle(); assert.deepEqual(s.wire.log.slice(before), ['home', 'fresh'], 'nothing new, nothing sent');
});

test('what is changed without the Mac counts at once and reaches it later, once', async (t) => {
  const s = await pair(t); s.wire.on = false; const move = newMove({ name: '어깨 돌리기' }), routine = { id: 'r_aaaaaa', name: '아침', color: 0, items: [{ id: move.id, sets: 2 }] }, rule = { id: 'p_aaaaaa', routine: routine.id, start: day(-1), until: null, every: 1, time: null, cue: '' }, key = `p_aaaaaa|${day()}`;
  assert.equal(s.notebook.act({ do: 'move', move }), true); assert.equal(s.notebook.act({ do: 'routine', routine }, { do: 'rule', rule }), true); assert.equal(s.notebook.act({ do: 'rule', rule: { ...rule, every: 0 } }), false);
  s.notebook.visit(visit('20300101-0700-abcd', { plan: { key, routine: routine.id }, moves: [{ ...visit('x').moves[0], id: move.id, name: move.name }] }));
  assert.equal(s.notebook.book.moves.length, 1); assert.equal(s.notebook.visits.length, 1); assert.equal(s.notebook.waiting, 3);
  await s.notebook.settled(); s.open(); await s.notebook.ready; assert.equal(s.notebook.waiting, 3, 'the page was closed in between'); assert.equal(s.notebook.book.rules.length, 1);
  s.wire.on = true; s.wire.drop = 2; s.notebook.connected(); await s.settle(); s.notebook.retry(); await s.settle();
  assert.equal(s.notebook.waiting, 0); const book = await s.call('book'); assert.deepEqual(book.moves, [move]); assert.deepEqual(book.rules, [rule]);
  const { sessions } = await s.call('sessions'); assert.equal(sessions.length, 1); assert.deepEqual(sessions[0].plan, { key, routine: routine.id }); assert.equal(sessions[0].summary.exercises[0].name, '어깨 돌리기'); assert.equal(sessions[0].summary.scores.pre.pain, 2);
  assert.deepEqual(s.notebook.book.moves, [move]); assert.equal(s.notebook.visits.length, 1);
  await s.call('book', 'POST', { acts: [{ do: 'mark', key, at: 5 }] }); await s.settle(); assert.equal(s.notebook.book.marks[key], 5, 'a change on the Mac arrives by itself');
});

test('what makes no sense to the Mac is answered and changes nothing', async (t) => {
  const s = await pair(t); await s.meet(); const before = await s.call('book'), answers = [], say = (type, more) => s.half.sync.handle({ type, id: 'x', at: Date.now(), ...more });
  s.wire.heard = (m) => { if (m.type === 'did') answers.push([m.ok, m.left]); };
  for (const acts of [[{ do: 'nonsense' }, null, 'x', { do: 'move', move: 5 }], 'all', undefined, Array(101).fill({ do: 'mark' })]) await say('do', { acts }); await say('do', { at: 'now', acts: [] }); await say('visit', { visit: null });
  assert.deepEqual(answers, [[true, 4], [false, 0], [false, 0], [false, 0], [false, 0], [false, 0]]); assert.deepEqual(await s.call('book'), before); assert.deepEqual((await s.call('sessions')).sessions, []);
});

const routine = (more = {}) => ({ id: 'r_aaaaaa', name: '아침', color: 0, items: [{ id: 'dead_bug' }], ...more }), rule = (more = {}) => ({ id: 'p_aaaaaa', routine: 'r_aaaaaa', start: day(-7), until: null, every: 1, time: null, cue: '', ...more });
const acts = (...list) => ['book', 'POST', { acts: list }], later = () => wait(3); // changes are told apart by the millisecond

test('what was changed later on the Mac is not replaced by an older change from the phone', async (t) => {
  const s = await pair(t, ({ call }) => call(...acts({ do: 'routine', routine: routine() }, { do: 'routine', routine: routine({ id: 'r_bbbbbb', name: '저녁' }) }, { do: 'rule', rule: rule() })));
  await s.meet(); s.part();
  assert.ok(s.notebook.act({ do: 'routine', routine: routine({ color: 3 }) })); assert.ok(s.notebook.act({ do: 'routine', routine: routine({ id: 'r_bbbbbb', name: '밤' }) })); await later();
  await s.call(...acts({ do: 'routine', routine: routine({ name: '새 이름', items: [{ id: 'dead_bug' }, { id: 'bird_dog' }] }) })); await s.meet();
  let book = await s.call('book'); assert.deepEqual(book.routines.map((r) => [r.name, r.color, r.items.length]), [['새 이름', 0, 2], ['밤', 0, 1]], 'only the older one is left out'); assert.deepEqual(s.notebook.book.routines, book.routines); assert.equal(s.notebook.waiting, 0); assert.equal(s.told.stayed, 1);
  // The other way round the phone was later.
  s.part(); await s.call(...acts({ do: 'routine', routine: routine({ name: '맥에서' }) })); await later(); s.notebook.act({ do: 'routine', routine: routine({ name: '폰에서' }) }); await s.meet();
  assert.equal((await s.call('book')).routines[0].name, '폰에서'); assert.equal(s.told.stayed, 1);
  assert.equal((await s.call('book')).changedAt, undefined, 'the times are for the Mac alone'); assert.equal(s.notebook.book.changedAt, undefined);
});

test('what was deleted on the Mac does not come back from the phone', async (t) => {
  const move = newMove({ name: '걷기' }), s = await pair(t, ({ call }) => call(...acts({ do: 'move', move }, { do: 'routine', routine: routine() }, { do: 'rule', rule: rule() })));
  await s.meet(); s.part(); await s.call(...acts({ do: 'routine-out', id: 'r_aaaaaa', date: day() }, { do: 'move-out', id: move.id })); await later();
  s.notebook.act({ do: 'routine', routine: routine({ color: 3 }) }); s.notebook.act({ do: 'move', move: { ...move, sec: 60 } }); s.notebook.act({ do: 'mark', key: `p_aaaaaa|${day(-1)}`, at: 5 }); s.notebook.act({ do: 'once', once: { id: 'o_aaaaaa', routine: 'r_aaaaaa', date: day(1), time: null } }); await s.meet();
  const book = await s.call('book'); assert.deepEqual([routinesOf(book), book.moves, book.once], [[], [], []]); assert.equal(book.marks[`p_aaaaaa|${day(-1)}`], 5, 'a day that was done stays done'); assert.deepEqual(s.notebook.book.routines, book.routines); assert.equal(s.notebook.waiting, 0); assert.ok(s.told.stayed);
  // What the phone itself deletes and takes back does come back.
  const mine = newMove({ name: '숨 쉬기' }); for (const act of [{ do: 'move', move: mine }, { do: 'move-out', id: mine.id }, { do: 'move', move: mine }]) { s.notebook.act(act); await s.settle(); } assert.deepEqual((await s.call('book')).moves, [mine]);
});

test('one change that makes no sense any more does not take the others with it', async (t) => {
  const s = await pair(t, ({ call }) => call(...acts({ do: 'routine', routine: routine() }, { do: 'rule', rule: rule() })));
  await s.meet(); s.part(); await s.call(...acts({ do: 'rule-from', id: 'p_aaaaaa', date: day(), rule: rule({ id: 'p_bbbbbb', start: day(), every: 2 }) })); await later();
  assert.ok(s.notebook.act({ do: 'routine', routine: routine({ name: '폰에서' }) }, { do: 'rule-from', id: 'p_aaaaaa', date: day(), rule: rule({ id: 'p_cccccc', start: day(), every: 3 }) })); await s.meet();
  const book = await s.call('book'); assert.equal(book.routines[0].name, '폰에서'); assert.deepEqual(book.rules.map((r) => r.id), ['p_aaaaaa', 'p_bbbbbb'], 'one repeat, not two'); assert.deepEqual(s.notebook.book.rules, book.rules); assert.equal(s.told.stayed, 1);
});

test('an older change from one phone does not replace a newer one from another', async (t) => {
  const s = await pair(t, ({ call }) => call(...acts({ do: 'routine', routine: routine() }))), first = s.notebook; await s.meet('phone-a'); s.part(); first.act({ do: 'routine', routine: routine({ name: '첫째 폰' }) }); await later();
  const second = s.open(memory()); await second.ready; await s.meet('phone-b'); second.act({ do: 'routine', routine: routine({ name: '둘째 폰' }) }); await s.settle(); s.part();
  s.open(); await s.notebook.ready; assert.equal(s.notebook.book.routines[0].name, '첫째 폰'); await s.meet('phone-a'); assert.equal((await s.call('book')).routines[0].name, '둘째 폰'); assert.equal(s.notebook.book.routines[0].name, '둘째 폰');
});

test('a visit never replaces a record of the Mac, and one that is refused stays on the phone', async (t) => {
  const id = '20300101-0700-abcd', mine = { schema: 1, id, date: day(), kind: 'daily', startedAt: Date.now() - 50_000, endedAt: Date.now(), notes: '내 메모', summary: { exercises: [{ exerciseId: 'bird_dog', durationMs: 9000 }] } };
  const s = await pair(t, ({ call }) => call('sessions/' + id, 'PUT', mine)); await s.meet(); s.notebook.visit(visit(id)); await s.settle();
  assert.equal((await s.call('sessions/' + id)).notes, '내 메모'); assert.equal(s.notebook.waiting, 1); assert.equal(s.notebook.visits[0].summary.exercises[0].exerciseId, 'dead_bug', 'the phone still has it');
  const sent = s.wire.count; s.notebook.retry(); await s.settle(); assert.equal(s.wire.count, sent, 'not again and again'); s.part(); await s.meet(); assert.ok(s.wire.count > sent + 3, 'but the next time they meet'); assert.equal(s.notebook.waiting, 1);
  s.part(); s.notebook.visit(visit('20300101-0800-abcd')); await s.meet(); assert.equal((await s.call('sessions')).sessions.length, 2); await s.call('sessions/20300101-0800-abcd', 'DELETE');
  // The answer to a visit was lost, and meanwhile it was deleted on the Mac.
  s.part(); s.notebook.visit(visit('20300101-0800-abcd')); await s.meet(); assert.equal(s.notebook.visits.some((v) => v.id === '20300101-0800-abcd'), false); assert.equal((await s.call('sessions')).sessions.length, 1);
});

test('a phone that was away when everything was deleted is told, and keeps what it did afterwards', async (t) => {
  const s = await pair(t, async ({ call }) => { await call(...acts({ do: 'move', move: newMove({ name: '걷기' }) })); await call('sessions/s1', 'PUT', { schema: 1, id: 's1', date: day(-1), kind: 'daily', startedAt: Date.now() - 864e5, endedAt: Date.now() - 86e6, summary: { exercises: [{ exerciseId: 'dead_bug', durationMs: 5000 }] } }); });
  await s.meet(); s.part(); s.notebook.visit(visit('20300101-0700-abcd')); s.notebook.act({ do: 'once', once: { id: 'o_aaaaaa', routine: 'auto', date: day(), time: null } }); await later();
  await s.call('wipe', 'POST', { confirm: '모두 삭제' }); await later(); const after = newMove({ name: '그 뒤에 만든 것' }); s.notebook.act({ do: 'move', move: after }); s.notebook.visit(visit('20300101-0900-abcd', { startedAt: Date.now(), endedAt: Date.now() + 5 }));
  await s.meet(); assert.equal(s.told.cleared.length, 1); assert.ok(Math.abs(s.told.cleared[0] - Date.now()) < 60_000);
  assert.deepEqual((await s.call('sessions')).sessions.map((x) => x.id), ['20300101-0900-abcd']); assert.deepEqual([(await s.call('book')).once, (await s.call('book')).moves], [[], [after]]);
  assert.deepEqual([s.notebook.visits.map((v) => v.id), s.notebook.book.moves, s.notebook.book.once, s.notebook.waiting], [['20300101-0900-abcd'], [after], [], 0]); assert.equal(s.told.stayed, 0);
  s.part(); await s.meet(); assert.equal(s.told.cleared.length, 1, 'once');
});

test('a deletion takes what was waiting from before it, and only that', async () => {
  let clock = 1000; const told = [], store = memory(), notebook = createNotebook({ store, send: () => true, cleared: (at) => told.push(at), now: () => clock }); await notebook.ready;
  const make = (name, at) => { clock = at; const move = newMove({ name }); notebook.act({ do: 'move', move }); return move; }; make('먼저', 1000); clock = 3000; notebook.visit(visit('20300101-0700-abcd', { startedAt: 1500, endedAt: 3000 })); const after = make('나중', 4000);
  assert.equal(notebook.message({ type: 'clear', at: 2000 }), true); await notebook.settled(); assert.deepEqual([told, notebook.waiting, notebook.book.moves, notebook.visits], [[2000], 1, [after], []]); assert.equal(store.kept.get('notebook').out.length, 1);
  notebook.message({ type: 'clear' }); await notebook.settled(); assert.equal(notebook.waiting, 0, 'without a time it takes everything');
});

test('what a phone did before it ever met this Mac is not taken for something deleted there', async (t) => {
  const s = await pair(t); s.wire.on = false; s.notebook.visit(visit('20300101-0700-abcd')); s.notebook.act({ do: 'routine', routine: routine() }); await later(); await s.call('wipe', 'POST', { confirm: '모두 삭제' }); await later(); await s.meet();
  assert.equal((await s.call('sessions')).sessions.length, 1); assert.equal((await s.call('book')).routines.length, 1); assert.equal(s.notebook.waiting, 0); assert.deepEqual(s.told.cleared, []);
  // Something that was still under way when everything was deleted does not come back.
  void s.call('wipe', 'POST', { confirm: '모두 삭제' }); s.notebook.act({ do: 'routine', routine: routine({ name: '늦은 것' }) }); await s.settle(); await s.settle(); assert.deepEqual(s.notebook.book.routines, (await s.call('book')).routines);
});

test('the phone hears neither why a day is one of rest nor what the camera has learned, and its changes keep that', async (t) => {
  const move = newMove({ name: '앉았다 일어나기', does: 'count', source: { kind: 'youtube', ref: 'aqz-KE-bpKQ', start: 0 }, learned: { v: 1, parts: [{ k: 'knee', a: 1.234, b: 5.678 }], every: 2000, takes: 900 } });
  const s = await pair(t, async ({ call }) => { await call(...acts({ do: 'move', move })); await call('sessions/s1', 'PUT', { schema: 1, id: 's1', date: day(-1), kind: 'daily', startedAt: Date.now() - 864e5, endedAt: Date.now() - 86e6, summary: { exercises: [{ exerciseId: 'dead_bug', durationMs: 5000 }] } }); await call('reactions/' + day(), 'PUT', { schema: 1, date: day(), at: 1, worse: 'worse', numb: true, weak: true }); });
  await s.meet(); const kept = JSON.stringify(s.store.kept.get('notebook').news); assert.doesNotMatch(kept, /"why"|저리|아팠|힘이|1\.234|"stop"/); assert.deepEqual([s.notebook.auto(day()).level, s.notebook.auto(day()).why, s.notebook.auto(day()).items], ['rest', [], []]);
  s.notebook.act({ do: 'move', move: { ...s.notebook.book.moves[0], reps: 12 } }); await s.settle(); assert.deepEqual((await s.call('book')).moves, [{ ...move, reps: 12 }], 'the Mac still knows how to count it');
  s.notebook.act({ do: 'move', move: { ...s.notebook.book.moves[0], source: { kind: 'youtube', ref: 'dQw4w9WgXcQ', start: 0 } } }); await s.settle(); assert.equal((await s.call('book')).moves[0].learned, null, 'another video, another movement');
});

test('the phone is told from which day on it knows, and the Mac keeps the days before', async (t) => {
  const old = addDays(day(), -200), s = await pair(t, ({ call }) => call(...acts({ do: 'routine', routine: routine() }, { do: 'rule', rule: rule({ start: old }) }, { do: 'mark', key: `p_aaaaaa|${old}`, at: 1 }, { do: 'mark', key: `p_aaaaaa|${day(-1)}`, at: 2 }, { do: 'once', once: { id: 'o_aaaaaa', routine: 'auto', date: old, time: null } }, { do: 'rule', rule: rule({ id: 'p_bbbbbb', start: old }) }, { do: 'rule-from', id: 'p_bbbbbb', date: addDays(old, 5), rule: null })));
  assert.equal(s.notebook.from, null); await s.meet(); assert.equal(s.notebook.from, addDays(day(), -100)); assert.deepEqual([Object.values(s.notebook.book.marks), s.notebook.book.once, s.notebook.book.rules.map((r) => r.id)], [[2], [], ['p_aaaaaa']]);
  s.notebook.act({ do: 'mark', key: `p_aaaaaa|${day()}`, at: 3 }); await s.settle(); const book = await s.call('book'); assert.deepEqual([Object.values(book.marks), book.once.length, book.rules.length], [[1, 2, 3], 1, 2]);
});

test('deleting everything on the Mac empties the phone, and so does taking the phone off', async (t) => {
  const s = await pair(t, ({ call }) => call('book', 'POST', { acts: [{ do: 'move', move: newMove({ name: '걷기' }) }] }));
  s.notebook.connected(); await s.settle(); assert.equal(s.notebook.book.moves.length, 1);
  await s.call('wipe', 'POST', { confirm: '모두 삭제' }); await s.settle(); assert.equal(s.notebook.book.moves.length, 0); assert.ok(s.wire.log.includes('clear'));
  s.notebook.act({ do: 'move', move: newMove({ name: '걷기' }) }); s.notebook.forget(); await s.notebook.settled(); assert.equal(s.notebook.book.moves.length, 0); assert.equal(s.store.kept.get('notebook').news, null);
});

test('closing the app waits for what the phone has just sent', async (t) => {
  const s = await pair(t); s.notebook.connected(); await s.settle();
  s.notebook.act({ do: 'move', move: newMove({ name: '걷기' }) }); await s.close(); assert.equal(JSON.parse(await readFile(join(s.dir, 'book.json'), 'utf8')).moves.length, 1, 'it is on the disk when the lock is let go');
});

test('a phone that has never met a Mac plans by itself', async () => {
  const notebook = createNotebook({ send: () => false, store: memory() }); await notebook.ready;
  const today = notebook.auto(day()); assert.equal(today.level, 'normal'); assert.ok(today.items.length > 2); assert.equal(notebook.at, null);
});

test('many days fit through the narrow way, and a visit is checked before it becomes a record', async (t) => {
  const s = await pair(t, async ({ dir }) => { await Promise.all(Array.from({ length: 90 }, async (_, i) => { const at = join(dir, 'sessions', day(-i)); await mkdir(at, { recursive: true }); await writeFile(join(at, `s${i}.json`), JSON.stringify({ schema: 1, id: `s${i}`, date: day(-i), kind: 'daily', startedAt: Date.now() - i * 864e5, endedAt: Date.now() - i * 864e5 + 1, summary: { exercises: Array.from({ length: 9 }, (_, j) => ({ exerciseId: 'dead_bug', durationMs: Math.round(Math.random() * 1e6) + j })) } })); })); });
  s.notebook.connected(); await s.settle(); await wait(60); assert.equal(s.notebook.visits.length, 90); assert.ok(s.wire.log.filter((x) => x === 'news').length > 1);
  assert.equal((await phoneNews(s.half.store, day())).visits.length, 90);
  assert.ok(checkPhoneVisit(visit('20300101-0700-abcd'))); for (const wrong of [{ id: '../x' }, { date: '2030-13-01' }, { endedAt: 1 }, { moves: Array(61).fill(visit('x').moves[0]) }, { before: 11 }, { plan: 'today' }, { moves: [{ ...visit('x').moves[0], name: 'a\nb' }] }]) assert.equal(checkPhoneVisit(visit('20300101-0700-abcd', wrong)), false, JSON.stringify(wrong));
});
