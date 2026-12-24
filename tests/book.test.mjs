import { test } from 'node:test';
import assert from 'node:assert/strict';
import { change, checkBook, checkMove, emptyBook, MOST, newId, newMove, useMoves } from '../shared/book.mjs';
import { addMonths, dayOf, falls, firstDay, monthPage, nextPlanned, nextToday, plansOn, toIcs, weekday, weekOf } from '../shared/calendar.mjs';
import { EXERCISE, EXERCISES } from '../shared/exercises.mjs';
import { checkSource, isPlayer, pageOf, playerOf, readLink, siteName } from '../shared/source.mjs';

const rule = (more = {}) => ({ id: 'p_aaaaaa', routine: 'r_aaaaaa', start: '2030-01-07', until: null, days: [1, 3, 5], time: '07:30', cue: '', ...more });
const routine = (more = {}) => ({ id: 'r_aaaaaa', name: '아침', color: 1, items: [{ id: 'dead_bug' }, { id: 'my_aaaaaa', sets: 2 }], ...more });
const move = (more = {}) => newMove({ id: 'my_aaaaaa', name: '어깨 돌리기', ...more });
const make = (...acts) => acts.reduce((book, act) => { const next = change(book, act); assert.ok(next, JSON.stringify(act)); return next; }, emptyBook());
const visit = (date, ids, more = {}) => ({ id: `s-${date}`, date, kind: 'daily', startedAt: 1, summary: { exercises: ids.map((exerciseId) => ({ exerciseId, durationMs: 60_000 })) }, ...more });

test('an address is found in what somebody pastes, and only the site that lends its player becomes a player', () => {
  const same = { kind: 'youtube', ref: 'aqz-KE-bpKQ', start: 0 };
  for (const text of ['https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'https://youtu.be/aqz-KE-bpKQ?si=abc', 'youtube.com/watch?v=aqz-KE-bpKQ&list=PL1', '이 운동 좋더라 https://m.youtube.com/watch?v=aqz-KE-bpKQ 해 봐', 'http://www.youtube.com/live/aqz-KE-bpKQ']) assert.deepEqual(readLink(text), same, text);
  assert.deepEqual(readLink('https://www.youtube.com/shorts/aqz-KE-bpKQ?feature=share'), { ...same, tall: true });
  assert.equal(readLink('https://youtu.be/aqz-KE-bpKQ?t=1m30s').start, 90); assert.equal(readLink('https://youtu.be/aqz-KE-bpKQ?t=75').start, 75);
  assert.deepEqual(readLink('https://www.instagram.com/reel/AbCdEfGhIjK/?igsh=MTIz&utm_source=qr#x'), { kind: 'link', url: 'https://www.instagram.com/reel/AbCdEfGhIjK/', site: 'instagram' });
  assert.equal(siteName(readLink('https://www.tiktok.com/@a/video/6718335390845095173')), '틱톡'); assert.equal(siteName(readLink('https://example.org/v/1')), ''); assert.equal(siteName(same), '유튜브');
  assert.equal(readLink('https://www.youtube.com/@channel').kind, 'link', 'a channel is no video');
  for (const text of ['', '어깨 돌리기', 'javascript:alert(1)', 'https://user:pass@example.org/', 'https://localhost/x', 'https://example.org:8443/', 'x'.repeat(5000), null]) assert.equal(readLink(text), null, String(text).slice(0, 30));
  for (const text of ['https://youtu.be/aqz-KE-bpKQ', 'https://www.instagram.com/reel/AbCdEfGhIjK/']) assert.ok(checkSource(readLink(text)));
});

test('the player has one address, and nothing that looks like it gets in', () => {
  const s = readLink('https://youtu.be/aqz-KE-bpKQ?t=12');
  assert.equal(playerOf(s), 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?enablejsapi=1&playsinline=1&rel=0&start=12'); assert.match(playerOf(s, { inApp: true }), /&widget_referrer=https%3A%2F%2Fio\.github\./);
  assert.equal(playerOf({ kind: 'link', url: 'https://example.org/' }), null); assert.equal(playerOf({ kind: 'youtube', ref: '../../evil00' }), null);
  assert.ok(isPlayer(playerOf(s, { inApp: true })));
  for (const url of ['https://www.youtube.com/embed/aqz-KE-bpKQ', 'http://www.youtube-nocookie.com/embed/aqz-KE-bpKQ', 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ/x', 'https://www.youtube-nocookie.com/', 'https://www.youtube-nocookie.com.example.org/embed/aqz-KE-bpKQ', 'https://a@www.youtube-nocookie.com/embed/aqz-KE-bpKQ', '']) assert.equal(isPlayer(url), false, url);
  assert.equal(pageOf(s), 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'); assert.equal(pageOf({ ...s, tall: true }), 'https://www.youtube.com/shorts/aqz-KE-bpKQ'); assert.equal(pageOf({ kind: 'file' }), null);
  assert.equal(checkSource({ ...s, end: 10 }), false, 'it ends before it begins'); assert.ok(checkSource({ ...s, end: 20, rate: 0.5 })); assert.equal(checkSource({ kind: 'link', url: 'http://example.org/' }), false); assert.equal(checkSource({ kind: 'file', type: 'text/html', bytes: 5 }), false);
});

test('a movement needs a name and nothing else', () => {
  assert.ok(checkMove(move())); assert.equal(checkMove(newMove()), false); assert.match(newId('my'), /^my_[a-z2-9]{10}$/);
  for (const wrong of [{ name: ' ' }, { name: 'x'.repeat(MOST.name + 1) }, { sec: 4 }, { reps: 0 }, { does: 'fly' }, { areas: ['wing'] }, { place: 'moon' }, { note: 'a\u0000b' }, { id: 'dead_bug' }, { learned: [] }, { source: { kind: 'youtube', ref: 'x' } }]) assert.equal(checkMove(move(wrong)), false, JSON.stringify(wrong));
});

test('own movements stand beside the built-in ones without joining the lists the app chooses from', () => {
  const before = EXERCISES.length;
  try {
    useMoves([move({ does: 'count', reps: 12, sides: 'each' })]);
    const x = EXERCISE.my_aaaaaa; assert.equal(x.own, true); assert.equal(x.reps, 12); assert.equal(x.sides, 'each'); assert.equal(x.holdSec, undefined);
    assert.equal(EXERCISES.length, before); assert.ok(EXERCISE.dead_bug);
    useMoves([]); assert.equal(EXERCISE.my_aaaaaa, undefined); assert.ok(EXERCISE.dead_bug);
  } finally { useMoves([]); }
});

test('a book only takes what makes sense, and the same change twice is one change', () => {
  const b = make({ do: 'move', move: move() }, { do: 'routine', routine: routine() }, { do: 'rule', rule: rule() });
  assert.ok(checkBook(b)); assert.equal(b.rev, 3);
  assert.deepEqual({ ...change(b, { do: 'rule', rule: rule() }), rev: 0 }, { ...b, rev: 0 });
  for (const act of [null, {}, { do: 'constructor' }, { do: 'rule', rule: rule({ days: [] }) }, { do: 'rule', rule: rule({ days: [8] }) }, { do: 'rule', rule: rule({ every: 2 }) }, { do: 'rule', rule: rule({ start: '2030-02-30' }) }, { do: 'rule', rule: rule({ time: '7:30' }) }, { do: 'day', key: 'p_aaaaaa', day: null }, { do: 'day', key: 'p_aaaaaa|2030-01-07', day: {} }, { do: 'mark', key: 'p_aaaaaa|2030-01-07', at: 'now' }, { do: 'routine', routine: routine({ color: 9 }) }]) assert.equal(change(b, act), null, JSON.stringify(act));
  const gone = change(b, { do: 'move-out', id: 'my_aaaaaa' }); assert.deepEqual(gone.routines[0].items, [{ id: 'dead_bug' }]);
  const marked = change(change(b, { do: 'mark', key: 'p_aaaaaa|2030-01-07', at: 5 }), { do: 'day', key: 'p_aaaaaa|2030-01-09', day: { skip: true } });
  assert.deepEqual({ ...change(marked, { do: 'routine-out', id: 'r_aaaaaa' }), rev: 0 }, { ...emptyBook(), moves: b.moves }, 'its days go with a routine');
});

test('a plan falls on its days, and one day can be left out, moved or set to another time', () => {
  assert.equal(weekday('2030-01-07'), 1); assert.ok(falls(rule(), '2030-01-11')); assert.equal(falls(rule(), '2030-01-08'), false); assert.equal(falls(rule(), '2030-01-04'), false, 'not before it begins');
  const third = rule({ days: undefined, every: 3 }); delete third.days; assert.deepEqual(['2030-01-07', '2030-01-08', '2030-01-10'].map((d) => falls(third, d)), [true, false, true]);
  const b = make({ do: 'rule', rule: rule() }, { do: 'day', key: 'p_aaaaaa|2030-01-09', day: { to: '2030-01-10', time: null } }, { do: 'day', key: 'p_aaaaaa|2030-01-11', day: { time: '20:00' } }, { do: 'once', once: { id: 'o_aaaaaa', routine: 'auto', date: '2030-01-10', time: '06:00' } });
  assert.deepEqual(plansOn(b, '2030-01-09'), []); assert.deepEqual(plansOn(b, '2030-01-10').map((p) => [p.key, p.time, p.from]), [['o_aaaaaa|2030-01-10', '06:00', null], ['p_aaaaaa|2030-01-09', null, '2030-01-09']]);
  assert.equal(plansOn(b, '2030-01-11')[0].time, '20:00'); assert.deepEqual(nextPlanned(b, '2030-01-07').date, '2030-01-10'); assert.equal(nextPlanned(emptyBook(), '2030-01-07'), null);
  const later = change(b, { do: 'rule-from', id: 'p_aaaaaa', date: '2030-01-14', rule: rule({ id: 'p_bbbbbb', start: '2030-01-14', days: [2] }) });
  assert.equal(plansOn(later, '2030-01-11').length, 1, 'the days before stay'); assert.deepEqual(plansOn(later, '2030-01-14'), []); assert.equal(plansOn(later, '2030-01-15')[0].key, 'p_bbbbbb|2030-01-15');
  assert.equal(change(b, { do: 'rule-from', id: 'p_aaaaaa', date: '2030-01-07', rule: null }).rules.length, 0, 'from its first day on: it never was');
});

test('a day says what was done, what is open and what was more than planned', () => {
  const b = make({ do: 'routine', routine: routine() }, { do: 'rule', rule: rule() }, { do: 'rule', rule: rule({ id: 'p_cccccc', routine: 'auto', days: [2] }) });
  const at = (date, sessions = [], book = b, today = '2030-01-09') => dayOf({ book, sessions, date, today });
  assert.equal(at('2030-01-07').state, 'missed'); assert.equal(at('2030-01-09').state, 'open'); assert.equal(at('2030-01-11').state, 'later'); assert.equal(at('2030-01-12').state, 'none');
  const key = 'p_aaaaaa|2030-01-07';
  assert.equal(at('2030-01-07', [visit('2030-01-07', ['dead_bug', 'my_aaaaaa'], { plan: { key, routine: 'r_aaaaaa' } })]).state, 'done');
  assert.equal(at('2030-01-07', [visit('2030-01-07', ['bird_dog'], { plan: { key, routine: 'r_aaaaaa' } })]).state, 'part');
  const other = at('2030-01-07', [visit('2030-01-07', ['bird_dog'])]); assert.equal(other.plans[0].state, 'missed', 'a visit of its own does not stand in for a routine'); assert.equal(other.extra.length, 1);
  assert.equal(at('2030-01-08', [visit('2030-01-08', ['bird_dog'])]).plans[0].state, 'done', 'but it is what the plan of the app asked for');
  assert.equal(at('2030-01-07', [], change(b, { do: 'mark', key, at: 1 })).state, 'done'); assert.equal(at('2030-01-07', [], change(b, { do: 'day', key, day: { skip: true } })).state, 'skip');
  assert.equal(nextToday(at('2030-01-09')).key, 'p_aaaaaa|2030-01-09');
  const week = weekOf({ book: change(b, { do: 'day', key, day: { skip: true } }), sessions: [visit('2030-01-08', ['bird_dog']), visit('2030-01-06', ['bird_dog'])], date: '2030-01-09', today: '2030-01-09', first: 7 });
  assert.equal(week.from, '2030-01-06'); assert.deepEqual([week.done, week.planned, week.extra], [1, 3, 1]);
});

test('a page of the calendar holds whole weeks', () => {
  assert.equal(firstDay('ko'), 7); assert.equal(firstDay('de'), 1);
  for (const [month, first, n] of [['2030-02-10', 7, 35], ['2026-02-01', 7, 28], ['2030-03-31', 7, 42], ['2030-03-31', 1, 35]]) { const page = monthPage(month, first); assert.equal(page.length, n, month); assert.equal(weekday(page[0]), first); assert.ok(page.includes(`${month.slice(0, 7)}-01`)); }
  assert.equal(addMonths('2030-12-24', 1), '2031-01-01'); assert.equal(addMonths('2030-01-31', -1), '2029-12-01');
});

test('another calendar gets the same days, with lines it can read', () => {
  const b = make({ do: 'rule', rule: rule({ cue: '아침 먹고 나서, 바로; 천천히' }) }, { do: 'day', key: 'p_aaaaaa|2030-01-09', day: { to: '2030-01-10' } }, { do: 'day', key: 'p_aaaaaa|2030-01-11', day: { skip: true } }, { do: 'once', once: { id: 'o_aaaaaa', routine: 'auto', date: '2030-01-20', time: null } });
  const ics = toIcs({ book: b, from: '2030-01-08', title: (r) => (r === 'auto' ? '오늘의 운동' : '아침'), note: () => '턱 당기기\n어깨 돌리기, 두 번 하고 천천히 숨을 쉬면서 다시 한 번 더 해 보기', minutes: () => 12, at: 0, name: '코렉추' });
  const lines = ics.split('\r\n'); assert.equal(lines.at(-1), ''); for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75, line);
  const whole = ics.replaceAll('\r\n ', '').split('\r\n'), has = (line) => assert.ok(whole.includes(line), `${line}\n${whole.join('\n')}`);
  has('DTSTART:20300109T073000'); has('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR'); has('EXDATE:20300109T073000'); has('EXDATE:20300111T073000'); has('UID:p_aaaaaa-20300109@correchu'); has('DTSTART:20300110T073000'); has('DURATION:PT12M'); has('DTSTART;VALUE=DATE:20300120'); has('TRIGGER:-PT10M');
  assert.equal(whole.filter((l) => l === 'BEGIN:VEVENT').length, 3); assert.ok(whole.some((l) => l.startsWith('DESCRIPTION:아침 먹고 나서\\, 바로\\; 천천히\\n턱 당기기\\n')));
});
