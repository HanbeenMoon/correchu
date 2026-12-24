import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createNotebook } from '../phone/notebook.mjs';
import { createApp } from '../server/app.mjs';
import { createSync, phoneNews } from '../server/phone/sync.mjs';
import { newMove } from '../shared/book.mjs';
import { checkPhoneVisit } from '../shared/summary.mjs';

const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const visit = (id, more = {}) => ({ id, date: day(), startedAt: Date.now() - 60_000, endedAt: Date.now(), tz: 'Asia/Seoul', plan: null, before: 2, after: 1, ended: false, moves: [{ id: 'dead_bug', side: 'both', ms: 60_000, sets: 1, reps: 6, stopped: false, reason: '', pain: null }], ...more });
const memory = () => { const kept = new Map(); return { kept, load: async (k) => structuredClone(kept.get(k)), save: async (k, v) => { kept.set(k, structuredClone(v)); }, drop: async (k) => { kept.delete(k); } }; };

/** The Mac's half with real records, the phone's half with a real notebook, and a wire between them that can be cut. */
async function pair(t, seed = async () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'phone-sync-')), wire = { on: true, sizes: [], log: [], drop: 0 };
  let sync, notebook, half;
  const app = await createApp({ dataDir: dir, createServices: async ({ store, changeBook }) => {
    half = { store, changeBook };
    sync = createSync({ store, changeBook, connected: () => wire.on, home: () => ['192.168.0.2', 'some-mac.local'], pause: 5, send: (m) => { if (!wire.on) return false; wire.log.push(m.type); wire.sizes.push(JSON.stringify(m).length); notebook.message(structuredClone(m)); return true; } });
    return { sync };
  } });
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  const call = async (path, method = 'GET', body) => { const r = await app.fetch(new Request('http://localhost/api/' + path, { method, headers: { 'X-App': '1' }, body: body && JSON.stringify(body) })); assert.equal(r.status, 200, `${method} ${path}`); return r.json(); };
  await seed({ call, store: half.store });
  const store = memory(), open = () => { notebook = createNotebook({ store, send: (m) => { if (!wire.on) return false; if (wire.drop && wire.drop-- > 0) return true; void sync.handle(structuredClone(m)); return true; } }); return notebook; };
  const settle = async () => { for (let i = 0; i < 6; i++) { await wait(8); await sync.settled(); } await notebook.settled(); };
  open(); await notebook.ready;
  return { call, wire, store, open, settle, half, dir, close: () => app.close(), get notebook() { return notebook; } };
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

test('what makes no sense to the Mac is dropped, and a visit that was deleted there does not come back', async (t) => {
  const s = await pair(t); s.wire.on = false; s.notebook.act({ do: 'once', once: { id: 'o_aaaaaa', routine: 'auto', date: day(), time: null } }); s.notebook.visit(visit('20300101-0700-abcd')); s.notebook.visit({ ...visit('20300101-0800-abcd'), moves: 'all' === 1 ? [] : [{ id: 'dead_bug', side: 'both', ms: -5, sets: 1, reps: 0, stopped: false }] });
  await s.call('wipe', 'POST', { confirm: '모두 삭제' });
  s.wire.on = true; s.notebook.connected(); await s.settle();
  assert.equal(s.notebook.waiting, 0); assert.deepEqual((await s.call('book')).once, [], 'it was planned before everything was deleted'); assert.deepEqual((await s.call('sessions')).sessions, []); assert.equal(s.notebook.visits.length, 0);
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
  const s = await pair(t, async ({ store }) => { for (let i = 0; i < 90; i++) await store.put('sessions', `s${i}`, { schema: 1, id: `s${i}`, date: day(-i), kind: 'daily', startedAt: Date.now() - i * 864e5, endedAt: Date.now() - i * 864e5 + 1, summary: { exercises: Array.from({ length: 9 }, (_, j) => ({ exerciseId: 'dead_bug', durationMs: Math.round(Math.random() * 1e6) + j })) } }); });
  s.notebook.connected(); await s.settle(); await wait(60); assert.equal(s.notebook.visits.length, 90); assert.ok(s.wire.log.filter((x) => x === 'news').length > 1);
  assert.equal((await phoneNews(s.half.store, day())).visits.length, 90);
  assert.ok(checkPhoneVisit(visit('20300101-0700-abcd'))); for (const wrong of [{ id: '../x' }, { date: '2030-13-01' }, { endedAt: 1 }, { moves: Array(61).fill(visit('x').moves[0]) }, { before: 11 }, { plan: 'today' }, { moves: [{ ...visit('x').moves[0], name: 'a\nb' }] }]) assert.equal(checkPhoneVisit(visit('20300101-0700-abcd', wrong)), false, JSON.stringify(wrong));
});
