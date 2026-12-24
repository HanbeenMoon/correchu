// A card that somebody shares holds what was switched on and nothing else, and it never counts more than there was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBook, newMove, useMoves } from '../shared/book.mjs';
import { accounts, BRAND, cardHandle } from '../shared/brand.mjs';
import { cardOf, inARow, knownOfMeasure, knownOfMonth, knownOfVisit, mayShare, PARTS, partsOf, SIZES } from '../shared/card.mjs';
import { addDays } from '../shared/days.mjs';
import EN from '../shared/en.mjs';
import { setLang } from '../shared/i18n.mjs';

const today = '2026-12-24', day = (n) => addDays(today, n); // a Thursday
const did = (exerciseId, more = {}) => ({ exerciseId, durationMs: 120_000, stopped: false, side: 'none', cues: 0, ...more });
const visit = (date, { moves = ['bird_dog', 'neck_turn'], plan = null, summary = {}, metrics = {}, kind = 'daily' } = {}) => ({
  id: `v${date}`, kind, date, startedAt: Date.parse(`${date}T08:00:00Z`), endedAt: Date.parse(`${date}T08:15:00Z`), ...(plan ? { plan } : {}), env: { place: 'pl_1' },
  summary: { metrics: { pre: metrics, post: {}, single: {} }, exercises: moves.map((m) => (typeof m === 'string' ? did(m) : m)), flags: [], scores: { pre: { pain: 6 }, post: { pain: 5 } }, durationMin: 15, ...summary },
});
const rule = (more = {}) => ({ id: 'p_1', routine: 'r_1', start: day(-60), until: null, days: [1, 2, 3, 4, 5, 6, 7], time: null, cue: '', ...more });
const book = (more = {}) => ({ ...emptyBook(), routines: [{ id: 'r_1', name: '비밀 루틴', color: 3, items: [{ id: 'bird_dog' }, { id: 'neck_turn' }] }], ...more });
const all = (known) => Object.keys(PARTS[known.kind]);
test.afterEach(() => { setLang('ko'); useMoves([]); });

test('at the start a card says nothing about who, where, when, which movements or how somebody stands', () => {
  const plan = { key: `p_1|${today}`, routine: 'r_1', of: 2 }, known = knownOfVisit({ visit: visit(today, { plan }), book: book(), today, place: '비밀 거실', nick: '비밀 하늘' });
  const first = partsOf(known).filter((p) => p.on).map((p) => p.id); assert.deepEqual(first, ['amount']);
  const card = cardOf(known, first), text = JSON.stringify(card);
  assert.doesNotMatch(text, /비밀|12월|목요일|네발|고개/); assert.deepEqual([card.title, card.big, card.facts, card.list, card.who, card.place], ['오늘 루틴을 마쳤어요', { value: '4', unit: '분' }, ['동작 2가지'], [], null, null]);
  assert.deepEqual(cardOf(known, []).facts, []); assert.equal(cardOf(known, []).big, null); // even that can be switched off
});

test('every part comes alone, and only the ones that were chosen', () => {
  const plan = { key: `p_1|${today}`, routine: 'r_1', of: 2 }, known = knownOfVisit({ visit: visit(today, { plan }), book: book(), today, place: '비밀 거실', nick: '비밀 하늘' });
  const words = { amount: '동작 2가지', date: '12월 24일 목요일', routine: '비밀 루틴', moves: '네발로 팔다리 뻗기', place: '비밀 거실', nick: '비밀 하늘' };
  for (const id of all(known)) {
    const text = JSON.stringify(cardOf(known, [id])); assert.ok(text.includes(words[id]), id);
    for (const [other, word] of Object.entries(words)) if (other !== id) assert.ok(!text.includes(word), `${other} with ${id}`);
  }
});

test('pain, feelings, warning signs and notes never reach a card, whatever is switched on', () => {
  const known = knownOfVisit({ visit: visit(today, { summary: { pain: 5 } }), book: book(), today, place: '거실', nick: '하늘' }), card = cardOf(known, all(known));
  for (const text of [JSON.stringify(known), JSON.stringify(card)]) assert.doesNotMatch(text, /pain|scores|flags|note":"[^"]|통증|불편|아프/);
  assert.equal(mayShare(visit(today)), true); assert.equal(mayShare(visit(today, { summary: { flags: ['redflag:numb'] } })), false); assert.equal(mayShare(visit(today, { summary: { pain: 8 } })), false); assert.equal(mayShare(visit(today, { summary: { scores: { pre: {}, post: { pain: 7 } } } })), false); assert.equal(mayShare(visit(today, { moves: [] })), false);
  assert.equal(mayShare(visit(today, { moves: [did('bird_dog', { stopped: true, durationMs: 4000 })] })), false);
});

test('the title says only what is true', () => {
  const plan = { key: `p_1|${today}`, routine: 'r_1', of: 2 }, title = (v) => knownOfVisit({ visit: v, book: book(), today }).title;
  assert.equal(title(visit(today, { plan })), '오늘 루틴을 마쳤어요'); assert.equal(title(visit(day(-1), { plan })), '루틴을 마쳤어요');
  assert.equal(title(visit(today, { plan: { ...plan, of: 3 } })), '오늘 운동을 했어요'); assert.equal(title(visit(today, { plan, summary: { ended: true } })), '오늘 운동을 했어요'); assert.equal(title(visit(day(-3))), '운동을 했어요');
});

test('a long list of movements ends with how many more there were, and an own movement is drawn as somebody at its place', () => {
  const ids = ['bird_dog', 'neck_turn', 'trunk_turn', 'one_leg', 'box_squat', 'open_book', 'dead_bug', 'glute_bridge']; useMoves([newMove({ id: 'my_1', name: '비밀 영상', place: 'sit', does: 'time', sec: 30 })]);
  const known = knownOfVisit({ visit: visit(today, { moves: [did('my_1', { name: '비밀 영상' }), ...ids] }), book: book(), today }), card = cardOf(known, ['moves']);
  assert.equal(card.list.length, 6); assert.equal(card.list.at(-1), '외 4가지'); assert.equal(card.move, 'place:sit'); assert.equal(cardOf(known, []).move, 'place:sit'); assert.equal(cardOf(known, [], { figure: 1 }).move, 'bird_dog'); assert.doesNotMatch(JSON.stringify(cardOf(known, [])), /비밀/);
  const gone = knownOfVisit({ visit: visit(today, { moves: [did('my_gone', { name: '지운 영상' })] }), book: book(), today }); assert.deepEqual(gone.names, ['지운 영상']); assert.equal(cardOf(gone, []).move, null);
});

test('days in a row: with a repeat they are the days something was planned for, and a day off is no gap', () => {
  const plan = (n) => ({ key: `p_1|${day(n)}`, routine: 'r_1' }), row = (b, sessions, from) => inARow({ book: b, sessions, today, from }), workdays = rule({ days: [1, 3, 5] }); // Monday, Wednesday, Friday; today is a Thursday
  const kept = [-1, -3, -6, -8].map((n) => visit(day(n), { plan: plan(n) }));
  assert.deepEqual(row(book({ rules: [workdays] }), kept), { n: 4, planned: true });
  assert.equal(row(book({ rules: [workdays] }), kept.filter((v) => v.date !== day(-3))).n, 1, 'a planned day without anything ends it');
  assert.equal(row(book({ rules: [workdays], days: { [`p_1|${day(-3)}`]: { skip: true } } }), kept.filter((v) => v.date !== day(-3))).n, 3, 'a day left out on purpose does not');
  assert.equal(row(book({ rules: [workdays], days: { [`p_1|${day(-3)}`]: { to: day(-2) } } }), [visit(day(-2), { plan: plan(-3) }), ...kept.filter((v) => v.date !== day(-3))]).n, 4, 'nor does one that was moved');
  assert.equal(row(book({ rules: [workdays], marks: { [`p_1|${day(-3)}`]: 1 } }), kept.filter((v) => v.date !== day(-3))).n, 4, 'a day ticked off by hand counts');
  assert.equal(row(book({ rules: [workdays] }), [...kept, visit(day(-2)), visit(today)]).n, 4, 'what was done on a day off is no planned day');
  assert.equal(row(book({ rules: [rule()] }), [visit(day(-1), { plan: plan(-1) }), visit(day(-2), { plan: plan(-2) })]).n, 2, 'today is still open'); assert.equal(row(book({ rules: [rule()] }), [visit(today), visit(day(-1)), visit(day(-2))]).n, 3);
  assert.equal(row(book({ rules: [rule({ start: day(-1) })] }), [0, -1, -2, -3].map((n) => visit(day(n)))).n, 2, 'before the repeat began nothing was planned'); assert.equal(row(book({ rules: [workdays] }), kept, day(-4)).n, 2, 'not further back than the records go');
});

test('another time for "every three days" is no gap, and switching a repeat off for a while is one', () => {
  const plan = (id, n) => ({ key: `${id}|${day(n)}`, routine: 'r_1' }), old = rule({ days: undefined, every: 3, start: day(-9), until: day(-3) }), next = rule({ id: 'p_2', days: undefined, every: 3, time: '07:30', start: day(0) });
  const done = [-9, -6, -3].map((n) => visit(day(n), { plan: plan('p_1', n) })), row = (rules, sessions, at = today) => inARow({ book: book({ rules }), sessions, today: at });
  assert.deepEqual(row([old, next], done), { n: 3, planned: true }, 'today is due and still open');
  assert.deepEqual(row([old, next], [...done, visit(today, { plan: plan('p_2', 0) })]), { n: 4, planned: true }); assert.deepEqual(row([old, next], done, day(-1)), { n: 3, planned: true }, 'on a day between the two');
  assert.equal(row([{ ...old, until: day(-6) }, next], [...done.slice(0, 2), visit(today, { plan: plan('p_2', 0) })]).n, 1, 'six days without a repeat are more than its round');
});

test('days in a row without a repeat are days one after the other', () => {
  const row = (list) => inARow({ book: book(), sessions: list.map((n) => visit(day(n))), today });
  assert.deepEqual(row([-1, -2, -3]), { n: 3, planned: false }); assert.equal(row([0, -1, -3]).n, 2); assert.equal(row([-2, -3]).n, 0); assert.equal(row([]).n, 0);
});

test('the month shows what was done and nothing about the other days', () => {
  const plan = { key: `p_1|${day(-1)}`, routine: 'r_1' }, b = book({ rules: [rule({ start: day(-2) })] }), known = knownOfMonth({ book: b, sessions: [visit(day(-1), { plan }), visit(day(-10))], date: today, today, nick: '비밀 하늘' }), card = cardOf(known, ['streak']);
  assert.equal(known.count, 2); assert.equal(card.title, '12월에 2일 동안 운동했어요'); assert.equal(card.month.days.length, 31); assert.equal(card.month.blanks, 2);
  assert.deepEqual(card.month.days[22], { n: 23, done: true, color: 3, move: 'bird_dog' }); assert.deepEqual(card.month.days[13], { n: 14, done: true, color: null, move: 'bird_dog' });
  for (const d of [21, 23, 24, 30]) assert.deepEqual(card.month.days[d], { n: d + 1, done: false }, 'missed, still open and later look the same'); // the 22nd was planned and missed
  assert.equal(card.streak, null, 'one day is no row'); assert.doesNotMatch(JSON.stringify(card), /비밀|missed|open|later/); assert.deepEqual(cardOf(known, ['routine']).facts, ['비밀 루틴']);
  assert.equal(knownOfMonth({ book: b, sessions: [], date: '2026-11-05', today }).streak.n, 0); assert.equal(knownOfMonth({ book: b, sessions: [], date: '2025-11-05', today }).title, '2025년 11월에 0일 동안 운동했어요');
});

test('a measurement shows its values only when asked, and the beginning only when the difference is more than the error', () => {
  const stood = (n, v, q = 'ok') => visit(day(n), { moves: [], metrics: Object.fromEntries(Object.entries({ pelvis_shift: v, trunk_shift: 0, head_shift: 0 }).map(([k, x]) => [k, { v: x, q }])) });
  const known = (list) => knownOfMeasure({ sessions: list, visit: list.at(-1), today, place: '비밀 거실', nick: '비밀 하늘' }), still = known([stood(-4, 2), stood(-3, 2.1), stood(-2, 1.9), stood(-1, 2), stood(0, 2.1)]), far = known([stood(-4, 9), stood(-3, 9.1), stood(-2, 8.9), stood(-1, 2), stood(0, 1)]);
  const first = partsOf(still).filter((p) => p.on).map((p) => p.id), card = cardOf(still, first); assert.deepEqual(first, ['count']); assert.deepEqual([card.facts, card.values, card.note], [['5번째 기록'], [], null]); assert.doesNotMatch(JSON.stringify(card), /cm|비밀|12월/);
  assert.deepEqual(cardOf(still, ['values']).values.map((v) => [v.name, v.now, v.first]), [['머리', '2.1cm', null], ['어깨', '2.1cm', null], ['골반', '2.1cm', null]]); assert.match(cardOf(still, ['values']).note, /의료 진단이 아니에요/);
  assert.deepEqual(cardOf(far, ['values']).values.at(-1), { part: 'hips', name: '골반', now: '1.0cm', first: '처음 9.0cm' }); assert.equal(known([stood(-1, 9), stood(0, 1)]).values[0].first, null, 'two days are too few to say so');
  assert.equal(known([stood(0, 3, 'low')]).values.length, 0); assert.equal(knownOfMeasure({ sessions: [visit(today)], visit: visit(today), today }), null);
  const sore = stood(0, 1); sore.summary.flags = ['redflag:numb']; assert.equal(known([sore]), null);
});

test('a card speaks the language of the app, with no Korean left in the English one', () => {
  setLang('en', EN); const plan = { key: `p_1|${today}`, routine: 'r_1', of: 2 }, b = book({ routines: [{ id: 'r_1', name: 'Morning', color: 3, items: [{ id: 'bird_dog' }] }], rules: [rule()] });
  const stood = visit(today, { metrics: { pelvis_shift: { v: 1, q: 'ok' }, trunk_shift: { v: 0, q: 'ok' }, head_shift: { v: 0, q: 'ok' } } }), sessions = [visit(day(-1), { plan: { key: `p_1|${day(-1)}`, routine: 'r_1' } }), visit(today, { plan })];
  for (const known of [knownOfVisit({ visit: visit(today, { plan }), book: b, today, place: 'Home', nick: 'Sky' }), knownOfMeasure({ sessions: [stood], visit: stood, today }), knownOfMonth({ book: b, sessions, date: today, today })]) {
    assert.doesNotMatch(JSON.stringify([cardOf(known, all(known)), partsOf(known)]), /[가-힣]/);
  }
});

test('the accounts have one place, and an empty one leaves no trace', () => {
  assert.deepEqual(accounts({ instagram: '', threads: '', x: '' }), []); assert.equal(cardHandle({ instagram: '', threads: '', x: '' }), null);
  assert.deepEqual(accounts({ instagram: '', threads: 'some.body', x: 'some_body' }).map((a) => [a.site, a.handle, a.url]), [['Threads', '@some.body', 'https://www.threads.com/@some.body'], ['X', '@some_body', 'https://x.com/some_body']]); assert.equal(cardHandle({ instagram: 'a', threads: 'b', x: 'c' }), '@a');
  for (const name of Object.values(BRAND.social)) assert.match(name, /^[A-Za-z0-9._]{0,30}$/, 'without the @ and without an address'); assert.deepEqual(SIZES, { feed: [1080, 1350], story: [1080, 1920] });
});
