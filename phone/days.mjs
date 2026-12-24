// The calendar: a week or a month, what is planned on a day, and the routines it is made of.
import { newId, routinesOf } from '../shared/book.mjs';
import { addMonths, dayOf, monthPage, weekday, weekStart } from '../shared/calendar.mjs';
import { knownOfMonth } from '../shared/card.mjs';
import { addDays } from '../shared/days.mjs';
import { EXERCISE } from '../shared/exercises.mjs';
import { t } from '../shared/i18n.mjs';
import { ruleOf } from '../shared/repeat.mjs';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { markOf, marksOf, signs } from './art.mjs';
import { button, heading, longDay, monthName, repaint, repeatText, round, row, sheet, timeText, weekdayName } from './screen.mjs';

const STATE = { done: '했어요', part: '조금 했어요', open: '오늘 할 것', later: '예정', missed: '못 했어요', skip: '이날은 빼 뒀어요', none: '' };

/** The days of a page as buttons. of(date): { state, marks } of a day, or null. */
function grid({ days, chosen, today, of, pick, month = null }) {
  return el('div.days-grid', {}, days.slice(0, 7).map((d) => el('i.days-head', { 'aria-hidden': 'true', text: weekdayName(weekday(d), 'narrow') })),
    days.map((d) => { const x = of(d), s = x?.state; return el('button', { type: 'button', 'data-k': d, 'data-state': s, 'data-out': month && d.slice(0, 7) !== month, 'aria-current': d === today && 'date', 'aria-pressed': d === chosen ? 'true' : 'false', 'aria-label': [longDay(d), s && t(STATE[s])].filter(Boolean).join(', '), onclick: () => pick(d) }, el('b', { text: Number(d.slice(8)) }), el('span.days-marks', {}, x?.marks)); }));
}
/** Another day, from today on. Resolves with the day or null. */
export function askDay(ctx, title) {
  const today = ctx.today(); let month = `${today.slice(0, 7)}-01`; const body = el('div.pick-day');
  return sheet({ title, body: (done) => { const paint = () => {
    const days = monthPage(month, ctx.first); repaint(body, el('div.days-move', {}, round('back', t`지난달`, () => { month = addMonths(month, -1); paint(); }, { disabled: month <= today }), el('strong', { text: monthName(month, today) }), round('next', t`다음 달`, () => { month = addMonths(month, 1); paint(); })),
      grid({ days, chosen: null, today, month: month.slice(0, 7), of: () => null, pick: done })); for (const b of body.querySelectorAll('.days-grid button')) b.disabled = b.dataset.k < today;
  }; paint(); return body; } });
}
export const nameOf = (book, id) => (id === 'auto' ? t`앱이 짠 운동` : book.routines.find((r) => r.id === id)?.name ?? t`지운 루틴`);
/** A routine without a movement cannot be begun. */
export const isEmpty = (book, id) => id !== 'auto' && !book.routines.find((r) => r.id === id)?.items.some((x) => EXERCISE[x.id]);
/** The Mac tells the phone about the last months only. About a day before them nothing is known here. */
export const untold = (notebook, date) => Boolean(notebook.from) && date < notebook.from;

export function mount(host, ctx, entry) {
  const { notebook, tabs } = ctx, s = entry.state; s.day ??= ctx.today(); s.month ??= false; let shown = '';
  const act = (...acts) => { if (!notebook.act(...acts)) ctx.toast(t`바꾸지 못했어요. 다시 해 보세요.`); };
  const move = (n) => { s.day = s.month ? addMonths(s.day, n) : addDays(s.day, 7 * n); if (s.month && s.day.slice(0, 7) === ctx.today().slice(0, 7)) s.day = ctx.today(); paint(); };

  async function change(p) {
    const { book } = notebook, today = ctx.today(), own = routinesOf(book).some((r) => r.id === p.routine), ticked = Boolean(book.marks[p.key]), once = p.key.startsWith('o_'), empty = own && isEmpty(book, p.routine), isDone = p.state === 'done' || p.state === 'part';
    const x = await sheet({ title: nameOf(book, p.routine), text: [longDay(p.date), p.time && timeText(p.time), p.state === 'open' || p.state === 'later' ? '' : t(STATE[p.state])].filter(Boolean).join(', '), rows: [
      empty && { value: 'edit', name: t`동작 넣기`, before: signs.plus() },
      p.date === today && !p.skip && !isDone && !empty && { value: 'start', name: t`시작`, before: icon('play', 22) },
      !p.visit && !p.skip && p.date <= today && { value: 'mark', name: ticked ? t`안 했어요` : t`했어요`, before: icon(ticked ? 'again' : 'check', 22) },
      !isDone && !p.skip && { value: 'to', name: t`다른 날로 옮기기`, before: icon('next', 22) },
      !isDone && { value: 'skip', name: p.skip ? t`다시 넣기` : t`이날만 빼기`, before: icon(p.skip ? 'again' : 'wrong', 22) },
      (p.from && !p.visit) && { value: 'undo', name: t`원래 날로 되돌리기`, sub: longDay(p.from), before: icon('again', 22) },
      own && !empty && { value: 'edit', name: t`루틴 고치기`, before: icon('gear', 22) }] });
    if (x === 'start') tabs.open('visit', { key: p.key, routine: p.routine }); else if (x === 'mark') tick(p); else if (x === 'edit') tabs.open('routine', { id: p.routine });
    else if (x === 'undo') act({ do: 'day', key: p.key, day: null });
    else if (x === 'skip') { if (once) { const old = book.once.find((o) => p.key.startsWith(o.id)); act({ do: 'once-out', id: old.id }); ctx.toast(t`뺐어요`, [t`되돌리기`, () => act({ do: 'once', once: old })]); } else act({ do: 'day', key: p.key, day: p.skip ? null : { skip: true } }); }
    else if (x === 'to') {
      const to = await askDay(ctx, t`어느 날로 옮길까요?`); if (!to || to === p.date) return; const key = p.key.split('|');
      if (once) act({ do: 'once', once: { ...book.once.find((o) => o.id === key[0]), date: to } }); else act({ do: 'day', key: p.key, day: to === key[1] ? null : { to } });
      s.day = to; paint(); ctx.toast(t`${longDay(to)}로 옮겼어요`);
    }
  }
  const tick = (p) => act({ do: 'mark', key: p.key, at: notebook.book.marks[p.key] ? null : Date.now() });
  async function add() {
    const { book } = notebook, id = await sheet({ title: t`무엇을 넣을까요?`, rows: [...routinesOf(book).map((r) => ({ value: r.id, name: r.name, sub: t`동작 ${r.items.length}가지`, before: markOf(book, r.id) })), { value: 'auto', name: t`앱이 짠 운동`, before: markOf(book, 'auto') }, { value: 'new', name: t`새 루틴 만들기`, before: signs.plus() }] });
    if (id === 'new') tabs.open('routine', { id: 'new' }); else if (id) act({ do: 'once', once: { id: newId('o'), routine: id, date: s.day, time: null } });
  }
  function plan(p) {
    const { book } = notebook, can = !p.visit && !p.skip && p.date <= ctx.today(), done = p.state === 'done';
    return el('div.plan', { 'data-state': p.state }, row({ before: markOf(book, p.routine), name: nameOf(book, p.routine), sub: [p.time && timeText(p.time), p.cue, p.state === 'open' || p.state === 'later' ? '' : t(STATE[p.state])].filter(Boolean).join(', '), 'data-k': p.key }, () => void change(p)),
      can || done ? el('button.tick', { type: 'button', 'data-k': `tick${p.key}`, 'data-color': String(book.routines.find((r) => r.id === p.routine)?.color ?? 'auto'), 'aria-pressed': String(done), 'aria-label': t`${nameOf(book, p.routine)} 했어요`, disabled: !can, onclick: () => tick(p) }, icon('check', 22)) : null);
  }
  function paint() {
    const today = ctx.today(), { book, visits } = notebook, key = JSON.stringify([s.day, s.month, today, book, visits.map((v) => [v.id, v.date]), visits.length, notebook.from]); if (key === shown) return; shown = key;
    const of = (date) => dayOf({ book, sessions: visits, date, today }), days = s.month ? monthPage(s.day, ctx.first) : Array.from({ length: 7 }, (_, i) => addDays(weekStart(s.day, ctx.first), i)), day = of(s.day), old = untold(notebook, s.day), far = s.day.slice(0, 7) !== today.slice(0, 7) || !days.includes(today);
    // A card of the month: only of one that is shown whole, is known from its first day and has something done in it.
    const card = s.month && !untold(notebook, `${s.day.slice(0, 7)}-01`) && knownOfMonth({ book, sessions: visits, date: s.day, today, first: ctx.first }).count > 0;
    repaint(host, el('section.days', {}, el('div.days-move', {}, heading(monthName(s.day, today)), far ? button(t`오늘로`, () => { s.day = ctx.today(); paint(); }, 'small') : null, round('back', s.month ? t`지난달` : t`지난주`, () => move(-1)), round('next', s.month ? t`다음 달` : t`다음 주`, () => move(1))),
      grid({ days, chosen: s.day, today, month: s.month ? s.day.slice(0, 7) : null, of: (d) => { const x = of(d); return x.state === 'none' || untold(notebook, d) ? null : { state: x.state, marks: marksOf(book, x) }; }, pick: (d) => { s.day = d; paint(); } }),
      el('div.days-foot', {}, el('button.days-more', { type: 'button', 'data-k': 'more', 'aria-expanded': String(s.month), 'aria-label': s.month ? t`한 주만 보기` : t`한 달 보기`, onclick: () => { s.month = !s.month; paint(); } }, el('i')),
        card ? button([signs.share(), t`카드 만들기`], () => tabs.open('card', { month: s.day }), 'small bare days-card', { 'data-k': 'card' }) : null),
      el('h2', { text: longDay(s.day) }),
      old ? el('p.sub', { text: t`더 오래된 날은 맥에 있어요.` }) : null, old ? null : day.plans.map(plan), old ? null : day.extra.map((v) => el('div.plan', { 'data-state': 'done' }, el('div.line', {}, markOf(book, v.plan?.routine ?? 'auto'), el('span.line-words', {}, el('strong', { text: t`운동했어요` }), el('small', { text: t`동작 ${new Set(v.summary.exercises.map((e) => e.exerciseId)).size}가지` }))))),
      !old && !day.plans.length && !day.extra.length ? el('p.sub', { text: s.day < today ? t`이날은 기록이 없어요` : t`아직 정한 운동이 없어요` }) : null,
      s.day >= today ? el('button.add', { type: 'button', 'data-k': 'add', onclick: () => void add() }, signs.plus(), t`이날에 넣기`) : null,
      el('h2', { text: t`내 루틴` }), routinesOf(book).map((r) => row({ before: markOf(book, r.id), name: r.name, sub: [t`동작 ${r.items.length}가지`, repeatText(ruleOf(book, r.id, today).rule)].join(', '), after: icon('next', 20), 'data-k': r.id }, () => tabs.open('routine', { id: r.id }))),
      el('button.add', { type: 'button', 'data-k': 'new', onclick: () => tabs.open('routine', { id: 'new' }) }, signs.plus(), t`새 루틴`)));
  }
  /** A stroke to the side turns the page. */
  let from = null; const down = (e) => { from = e.target.closest('.days-grid') ? [e.clientX, e.clientY] : null; }, up = (e) => { if (!from) return; const x = e.clientX - from[0], y = e.clientY - from[1]; from = null; if (Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(y)) move(x > 0 ? -1 : 1); };
  host.addEventListener('pointerdown', down); host.addEventListener('pointerup', up); paint(); const clock = setInterval(paint, 30_000);
  return { paint, free() { clearInterval(clock); host.removeEventListener('pointerdown', down); host.removeEventListener('pointerup', up); } };
}
