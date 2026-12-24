// The calendar: a month at a glance, one day with everything that belongs on it, and the editor where a routine is put together.
import { COLORS, MOST, isDate, newId, routinesOf } from '../../../shared/book.mjs';
import { addMonths, dayOf, firstDay, goesOn, monthPage, monthStart, nextPlanned, toIcs, weekOf, weekday } from '../../../shared/calendar.mjs';
import { knownOfMonth } from '../../../shared/card.mjs';
import { addDays } from '../../../shared/days.mjs';
import { EXERCISE, EXERCISES, PLACES, exerciseSeconds } from '../../../shared/exercises.mjs';
import { firstDays, suggest } from '../../../shared/habits.mjs';
import { getLang, t } from '../../../shared/i18n.mjs';
import { repeatActs } from '../../../shared/repeat.mjs';
import { feltToday, todaysPlan } from '../../../shared/today.mjs';
import { ask } from '../dialog.js';
import { icon } from '../icons.js';
import { dayLabel, el, josa, shortDay } from '../lib.js';
import { failed, moveThumb, standIn } from '../parts.js';
import { cardButton } from '../sharecard.js';

const EASE = 'cubic-bezier(.22,.8,.24,1)', still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const STATE = { done: '했어요', part: '조금 했어요', open: '남았어요', later: '예정', missed: '못 했어요', skip: '쉬기로 했어요' };
/** The day somebody was looking at, so that coming back from a routine or a result finds it again. */
const left = { day: null };

const locale = () => (getLang() === 'en' ? 'en-US' : 'ko-KR');
/** 1 Monday … 7 Sunday, as people say it. */
export const dayName = (d, width = 'short') => new Intl.DateTimeFormat(locale(), { weekday: width }).format(new Date(2026, 0, 4 + d)); // 4 January 2026 was a Sunday
/** The weekdays in the order this person's calendars have them. */
const week = () => { const first = firstDay(navigator.language); return Array.from({ length: 7 }, (_, i) => ((first - 1 + i) % 7) + 1); };
export const routineName = (book, id) => (id === 'auto' ? t`앱이 짠 운동` : book.routines.find((r) => r.id === id)?.name ?? t`운동`);
export const colourOf = (book, id) => String(book.routines.find((r) => r.id === id)?.color ?? 'auto');
const nameOf = (id) => { const e = EXERCISE[id]; return e ? t(e.name) : t`지운 동작`; };
export const minutesOf = (items) => Math.max(1, Math.round(items.reduce((n, x) => n + (EXERCISE[x.id] ? exerciseSeconds(EXERCISE[x.id], { sets: x.sets ?? EXERCISE[x.id].sets }) : 0), 0) / 60));
export const timeText = (time) => new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(2026, 0, 5, ...time.split(':').map(Number)));
/** "다음은 내일, 등 펴기", or nothing when nothing is planned within a month. */
export function nextText(book, date) {
  const next = nextPlanned(book, date); if (!next) return '';
  const when = next.date === addDays(date, 1) ? t`내일` : next.date < addDays(date, 7) ? dayName(weekday(next.date), 'long') : dayLabel(next.date);
  return t`다음은 ${when}, ${next.plans.map((p) => routineName(book, p.routine)).join(', ')}`;
}
const daysText = (days) => (days.length === 7 ? t`매일` : week().filter((d) => days.includes(d)).map((d) => dayName(d)).join(' '));
/** The same days inside a sentence. */
const daysSaid = (days) => { const list = week().filter((d) => days.includes(d)); return days.length === 7 ? t`매일` : getLang() === 'en' ? new Intl.ListFormat('en').format(list.map((d) => dayName(d, 'long'))) : t`${list.map((d) => dayName(d)).join('·')}요일`; };
/** This week in words: what was done of what was planned. What did not work out is not counted aloud. */
export function weekText(w) {
  if (!w.planned) return w.extra ? t`이번 주 ${w.extra}번 했어요` : ''; if (w.done) return t`이번 주 ${w.planned}번 중 ${w.done}번 했어요`;
  const left = w.days.flatMap((d) => d.plans).filter((p) => p.state === 'open' || p.state === 'later').length; return left ? t`이번 주 ${left}번 남았어요` : '';
}
const whenText = (r) => [r.every ? (r.every === 1 ? t`매일` : t`${r.every}일마다`) : daysText(r.days), r.time ? timeText(r.time) : '', r.cue].filter(Boolean).join(', ');
/** A plan's state as a shape: full, half, a ring, a dash. The colour says which routine it is, the words beside it say both. */
export const mark = (state, routine = 'auto') => el('i.mark', { 'data-state': state, 'data-color': routine, 'aria-hidden': 'true' });

export function mount(root, ctx) { return ctx.route.query.routine ? editor(root, ctx) : calendar(root, ctx); }

// ---- the calendar -----------------------------------------------------------------------------------------------------
function calendar(root, ctx) {
  const { api, config, book } = ctx, first = firstDay(navigator.language), wish = ctx.route.query.day; let alive = true, today = ctx.today(), day = isDate(wish) ? wish : left.day ?? today, month = monthStart(day), sessions = [], reactions = [], moving = null, thumbs = [];
  const title = el('h1', { 'aria-live': 'polite' }), done = el('p.cal-week'), grid = el('div.cal-grid', { role: 'grid', 'aria-label': t`달력` }), panel = el('div.cal-side');
  const store = el('div.cal-store', { 'aria-hidden': 'true' });
  const arrow = (way, name) => el('button.icon-btn', { type: 'button', 'aria-label': name, title: name, onclick: () => turn(way) }, icon(way < 0 ? 'back' : 'next', 24));
  const now = el('button.btn.cal-now', { type: 'button', onclick: () => { month = monthStart(today); pick(today); paint(); } }, t`오늘`);
  const theMonth = () => knownOfMonth({ book: book.now, sessions, date: month, today, first, nick: config.nick ?? '' }), card = cardButton(theMonth);
  root.replaceChildren(el('section.cal', {}, el('div.cal-main', {}, el('header.cal-head', {}, title, el('div.cal-turn', {}, arrow(-1, t`지난달`), arrow(1, t`다음 달`), now), done, card), grid, store), panel));

  /** Days that are only being thought about stand in the month already. */
  let idea = null; const of = (date) => dayOf({ book: idea ? { ...book.now, rules: [...book.now.rules, idea] } : book.now, sessions, date, today }), label = (routine) => routineName(book.now, routine);
  const visitName = (s) => { const list = (s.summary?.exercises ?? []).map((e) => e.exerciseId); return s.plan ? label(s.plan.routine) : new Set(list).size === 1 ? s.summary.exercises[0].name ?? nameOf(list[0]) : t`운동`; };

  // ---- the month ----
  /** Each movement is drawn once, out of sight, and copied into every day it stands in. */
  const stamps = new Map();
  function stamp(id, state) {
    const e = EXERCISE[id]; if (!e || !['done', 'part', 'open', 'later'].includes(state)) return null;
    if (!stamps.has(id)) { const pic = moveThumb(e, { trace: false }); store.append(pic.node); stamps.set(id, pic); }
    const pic = stamps.get(id), copy = el('canvas.cal-pic', { 'data-state': state });
    void pic.ready.then(() => {
      const from = pic.node.matches('canvas') ? pic.node : pic.node.querySelector('canvas,img'), w = from?.naturalWidth ?? from?.width, h = from?.naturalHeight ?? from?.height; if (!w) return;
      const photo = from.matches('img'), side = Math.min(w, h * .875); copy.toggleAttribute('data-photo', photo); copy.width = photo ? 140 : w; copy.height = photo ? 160 : h;
      if (photo) copy.getContext('2d').drawImage(from, (w - side) / 2, (h - side / .875) / 2, side, side / .875, 0, 0, 140, 160); else copy.getContext('2d').drawImage(from, 0, 0);
    });
    return copy;
  }
  const firstOf = (p) => p.visit?.summary.exercises[0]?.exerciseId ?? book.now.routines.find((r) => r.id === p.routine)?.items[0]?.id;
  function chip(p) {
    const own = colourOf(book.now, p.routine), node = el('span.cal-chip', { 'data-state': p.state, title: `${label(p.routine)}, ${t(STATE[p.state])}` }, mark(p.state, own), el('span', { text: label(p.routine) }));
    if (['open', 'later'].includes(p.state) && !idea) { node.draggable = true; node.addEventListener('dragstart', (e) => { moving = p; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', label(p.routine)); setTimeout(() => grid.toggleAttribute('data-moving', true), 0); }); node.addEventListener('dragend', () => { if (moving === p) stopMoving(); }); }
    return node;
  }
  function cell(date) {
    const d = of(date), chips = [...d.plans.map(chip), ...d.extra.map((s) => el('span.cal-chip', { 'data-state': 'done', title: visitName(s) }, mark('done', colourOf(book.now, s.plan?.routine)), el('span', { text: visitName(s) })))];
    const words = [dayLabel(date), date === today && t`오늘`, ...d.plans.filter((p) => !p.key.startsWith('p_idea|')).map((p) => `${label(p.routine)} ${t(STATE[p.state])}`), ...d.extra.map((s) => `${visitName(s)} ${t(STATE.done)}`)].filter(Boolean).join(', ');
    const node = el('div.cal-day', { role: 'gridcell', tabindex: date === day ? '0' : '-1', 'data-date': date, 'data-out': date.slice(0, 7) !== month.slice(0, 7), 'data-past': date < today, 'aria-current': date === today && 'date', 'aria-selected': String(date === day), 'aria-label': words, onclick: () => (moving ? void moveTo(date) : pick(date)) },
      el('span.cal-num', { text: String(Number(date.slice(8))) }), el('div.cal-chips', { 'aria-hidden': 'true' }, chips.slice(0, chips.length > 3 ? 2 : 3), chips.length > 3 && el('span.cal-more', { text: t`${chips.length - 2}개 더` })),
      chips.length > 2 ? null : el('div.cal-pics', { 'aria-hidden': 'true', style: { '--n': String(chips.length) } }, [...d.plans.map((p) => stamp(firstOf(p), p.state)), ...d.extra.map((s) => stamp(s.summary.exercises[0].exerciseId, 'done'))].filter(Boolean).slice(0, 2)));
    node.toggleAttribute('data-idea', Boolean(idea)); node.addEventListener('dragover', (e) => { if (!moving || date < today) return; e.preventDefault(); node.toggleAttribute('data-over', true); }); node.addEventListener('dragleave', () => node.removeAttribute('data-over')); node.addEventListener('drop', (e) => { e.preventDefault(); void moveTo(date); });
    return node;
  }
  function paintMonth() {
    const days = monthPage(month, first), at = new Date(`${month}T00:00:00`), had = grid.contains(document.activeElement);
    title.replaceChildren(new Intl.DateTimeFormat(locale(), { month: 'long' }).format(at), ' ', el('small', { text: month.slice(0, 4) }));
    now.hidden = month === monthStart(today) && day === today;
    grid.style.setProperty('--weeks', String(days.length / 7));
    grid.replaceChildren(el('div.cal-names', { role: 'row' }, week().map((d) => el('span', { role: 'columnheader', 'aria-label': dayName(d, 'long'), text: dayName(d) }))),
      ...Array.from({ length: days.length / 7 }, (_, i) => el('div.cal-row', { role: 'row' }, days.slice(i * 7, i * 7 + 7).map(cell))));
    if (had) focusDay(); if (!days.includes(day)) grid.querySelector('.cal-day:not([data-out])').tabIndex = 0;
    const w = weekOf({ book: book.now, sessions, date: today, today, first }); // no chain that can break: only this week, and only what was meant to be
    done.textContent = weekText(w); card.hidden = !theMonth().count;
  }
  const focusDay = () => grid.querySelector(`[data-date="${day}"]`)?.focus({ preventScroll: true });
  function turn(n) {
    month = addMonths(month, n); day = month === monthStart(today) ? today : month; left.day = day; paint();
    if (!still()) for (const [i, row] of [...grid.querySelectorAll('.cal-row')].entries()) row.animate([{ opacity: 0, transform: `translateX(${n * 18}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 22, easing: EASE, fill: 'backwards' });
  }
  function pick(date) {
    const other = date.slice(0, 7) !== month.slice(0, 7); day = left.day = date; if (other) { month = monthStart(date); paint(); focusDay(); return; }
    for (const c of grid.querySelectorAll('.cal-day')) { const on = c.dataset.date === date; c.setAttribute('aria-selected', String(on)); c.tabIndex = on ? 0 : -1; }
    now.hidden = month === monthStart(today) && day === today; paintDay();
  }
  grid.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !e.target.matches('.cal-day')) return;
    const at = e.target.dataset.date, line = (weekday(at) - first + 7) % 7, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -line, End: 6 - line }[e.key];
    if (step !== undefined) { e.preventDefault(); pick(addDays(at, step)); focusDay(); } else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); const to = addMonths(at, e.key === 'PageUp' ? -1 : 1), end = Number(addDays(addMonths(to, 1), -1).slice(8)); pick(`${to.slice(0, 8)}${String(Math.min(end, Number(at.slice(8)))).padStart(2, '0')}`); focusDay(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (moving) void moveTo(at); else panel.querySelector('button,a')?.focus(); }
  });

  // ---- moving one day of a plan ----
  function startMoving(p) { moving = p; grid.toggleAttribute('data-moving', true); paintDay(); focusDay(); }
  function stopMoving() { moving = null; grid.removeAttribute('data-moving'); for (const c of grid.querySelectorAll('[data-over]')) c.removeAttribute('data-over'); }
  async function moveTo(date) {
    const p = moving; stopMoving(); if (!p || date < today || date === p.date) { paintDay(); return; }
    const [id, on] = p.key.split('|'), once = book.now.once.find((o) => o.id === id), was = book.now.days[p.key] ?? null;
    const act = once ? { do: 'once', once: { ...once, date } } : { do: 'day', key: p.key, day: date === on ? null : { to: date, ...(was?.time !== undefined ? { time: was.time } : {}) } }, back = once ? { do: 'once', once } : { do: 'day', key: p.key, day: was };
    if (await book.change(act)) { if (!alive) return; pick(date); ctx.toast(t`${dayLabel(date)}로 옮겼어요`, '', 7000, [t`되돌리기`, () => void book.change(back)]); }
  }
  const onEscape = (e) => { if (e.key === 'Escape' && moving) { e.preventDefault(); stopMoving(); paintDay(); } }; document.addEventListener('keydown', onEscape);

  // ---- the day ----
  function figures(items, most = 6) {
    const box = el('div.cal-figures', { 'aria-hidden': 'true' }); for (const x of items.slice(0, most)) { const pic = moveThumb(EXERCISE[x.id]); thumbs.push(pic); box.append(pic.node); }
    if (items.length > most) box.append(el('span', { text: `+${items.length - most}` })); return box;
  }
  const say = (text, act, spec = 'button.btn.bare') => el(spec, { type: 'button', onclick: act }, text);
  /** What a plan is made of on that day: { items, minutes } or null when the app only decides on the day itself. */
  function inside(p) {
    if (p.routine !== 'auto') { const items = book.now.routines.find((r) => r.id === p.routine)?.items.filter((x) => EXERCISE[x.id]) ?? []; return { items, minutes: items.length ? minutesOf(items) : 0 }; }
    if (p.date !== today) return null; const { plan } = todaysPlan({ date: today, sessions, reactions, config, pre: feltToday(sessions, today) }); return { items: plan.exercises, minutes: plan.minutes + plan.measureMinutes };
  }
  function planNode(p) {
    const name = label(p.routine), what = p.visit ? { items: [...new Set(p.visit.summary.exercises.map((e) => e.exerciseId))].map((id) => ({ id })), minutes: p.visit.summary.durationMin } : inside(p), ticked = Boolean(book.now.marks[p.key]), over = p.state === 'done' && !ticked;
    const tick = el('button.cal-tick', { type: 'button', 'aria-pressed': String(p.state === 'done'), 'aria-label': t`${name} 했어요`, disabled: over || p.state === 'later', onclick: () => void book.change({ do: 'mark', key: p.key, at: ticked ? null : Date.now() }) }, mark(p.state, colourOf(book.now, p.routine)), p.state === 'done' && icon('check', 18));
    const facts = [p.time ? timeText(p.time) : '', p.cue, p.from ? t`${shortDay(p.from)}에서 옮김` : '', what?.items.length ? t`동작 ${what.items.length}가지` : '', what?.minutes ? t`${what.minutes}분` : ''].filter(Boolean).join(', ');
    const [id] = p.key.split('|'), once = book.now.once.find((o) => o.id === id), change = async (act, text, back) => { if (await book.change(act) && alive && text) ctx.toast(text, '', 7000, [t`되돌리기`, () => void book.change(back)]); }, was = book.now.days[p.key] ?? null;
    const acts = moving?.key === p.key ? [el('span.cal-hint', { text: t`옮길 날을 누르세요` }), say(t`그만두기`, () => { stopMoving(); paintDay(); })]
      : p.visit ? [el('a.btn', { href: `#/result/${p.visit.id}` }, t`결과 보기`)]
        : p.state === 'skip' ? [say(t`다시 넣기`, () => void change({ do: 'day', key: p.key, day: null }, ''), 'button.btn')]
          : ['open', 'later'].includes(p.state) ? [p.state === 'open' && what?.items.length !== 0 && el(`button.btn.cal-go${p.key === of(p.date).plans.find((x) => x.state === 'open')?.key ? '.main' : ''}`, { type: 'button', onclick: () => { void ctx.audio.unlock(); ctx.navigate(`#/run?plan=${encodeURIComponent(p.key)}`); } }, t`시작`), say(t`옮기기`, () => startMoving(p)),
            once ? say(t`빼기`, () => void change({ do: 'once-out', id }, t`${name}${josa(name, '을', '를')} 뺐어요`, { do: 'once', once })) : say(t`쉬기`, () => void change({ do: 'day', key: p.key, day: { skip: true } }, t`이 날은 쉬어요`, { do: 'day', key: p.key, day: was }))] : [];
    const there = p.routine === 'auto' || routinesOf(book.now).some((r) => r.id === p.routine);
    return el('li.cal-plan', { 'data-state': p.state }, tick, el('div', {}, there ? el('a.cal-name', { href: `#/plan?routine=${p.routine}`, title: t`고치기` }, name) : el('strong.cal-name', { text: name }), el('p.cal-facts', {}, ['open', 'later', 'done'].includes(p.state) ? null : el('b', { text: t(STATE[p.state]) }), facts || (what ? '' : t`그날 몸 상태를 보고 앱이 짜요`)),
      what?.items.length ? figures(what.items) : null, acts.some(Boolean) && el('div.row', {}, acts)));
  }
  const visitNode = (s) => { const items = [...new Set(s.summary.exercises.map((e) => e.exerciseId))].map((id) => ({ id })); return el('li.cal-plan', { 'data-state': 'done' }, el('span.cal-tick', {}, mark('done', colourOf(book.now, s.plan?.routine)), icon('check', 18)), el('div', {}, el('strong.cal-name', { text: visitName(s) }), el('p.cal-facts', { text: [new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(s.startedAt), t`동작 ${items.length}가지`].join(', ') }), figures(items), el('div.row', {}, el('a.btn', { href: `#/result/${s.id}` }, t`결과 보기`)))); };

  /** Nothing is planned: which days, and what on them. The days that are usual already are chosen, and the routine somebody has just made. */
  let beginOn = null, beginWith = null;
  function begin() {
    const start = firstDays({ sessions, today }), on = beginOn ??= new Set(start.days), own = routinesOf(book.now), routine = own.some((r) => r.id === beginWith) || beginWith === 'auto' ? beginWith : own.at(-1)?.id ?? 'auto', items = own.find((r) => r.id === routine)?.items.filter((x) => EXERCISE[x.id]) ?? [];
    const think = () => { idea = on.size ? { id: 'p_idea', routine, start: today, until: null, days: [...on], time: start.time, cue: '' } : null; paintMonth(); }; think();
    return el('div.cal-begin', {}, el('h2', { text: t`무슨 요일에 할까요?` }),
      own.length ? el('div.chips', { role: 'group', 'aria-label': t`루틴` }, [...own.map((r) => [r.id, r.name]), ['auto', t`앱이 짠 운동`]].map(([id, name]) => el('button.chip', { type: 'button', 'data-with': id, 'aria-pressed': String(id === routine), onclick: () => { beginWith = id; paintDay(); panel.querySelector(`[data-with="${id}"]`)?.focus({ preventScroll: true }); } }, mark('done', colourOf(book.now, id)), name))) : null,
      el('p', { text: routine === 'auto' ? t`할 운동은 그날 앱이 짜 줘요.` : `${t`동작 ${items.length}가지`}, ${t`${minutesOf(items)}분`}` }), weekdayPicker(on, think),
      el('div.row', {}, el('button.btn.main', { type: 'button', onclick: async () => { if (!on.size) { ctx.toast(t`요일을 하나 이상 골라 주세요`, 'warn'); return; } const rule = { ...idea, id: newId('p'), days: [...on].sort() }; idea = null; if (await book.change({ do: 'rule', rule }) && alive) grow(); } }, t`달력에 넣기`), own.length ? null : el('a.btn.bare', { href: '#/plan?routine=new' }, t`내 루틴 만들기`)));
  }
  /** The new marks appear one after the other, in the order of the days. */
  const grow = () => { if (!still()) [...grid.querySelectorAll('.cal-day:not([data-past]) .cal-chip')].forEach((c, i) => c.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 40, easing: EASE, fill: 'backwards' })); };

  /** One thing the days themselves say, with the count it comes from. */
  function tip() {
    const x = suggest({ book: book.now, sessions, today, kept: config.tipsKept ?? {} }); if (!x) return null;
    const rule = book.now.rules.find((r) => r.id === x.rule), name = rule ? label(rule.routine) : '', next = (more) => repeatActs({ book: book.now, visits: sessions, today, routine: rule.routine, rule, want: { ...rule, ...more } });
    const day_ = x.day && dayName(x.day, 'long'), say_ = {
      days: () => [t`${daysSaid(x.days)}에 자주 했어요. 달력에 넣을까요?`, t`지난 ${x.of}주 동안 ${x.n}번 이상`, () => [{ do: 'rule', rule: { id: newId('p'), routine: 'auto', start: today, until: null, days: x.days, time: x.time, cue: '' } }]],
      time: () => [t`${name}${josa(name, '은', '는')} 주로 ${timeText(x.time)}쯤 했어요. 시간을 바꿀까요?`, t`${x.of}번 중 ${x.n}번`, () => next({ time: x.time })],
      less: () => [t`${name}, ${day_}에는 잘 안 됐어요. ${day_}을 뺄까요?`, t`${x.of}번 중 ${x.n}번 했어요`, () => next({ days: rule.days.filter((d) => d !== x.day) })],
      moves: () => [t`자주 고른 동작 ${x.items.length}가지로 루틴을 만들까요?`, x.items.slice(0, 3).map(nameOf).join(', '), null],
    }[x.kind](), [text, why, act] = say_;
    return el('div.cal-tip', { role: 'note' }, el('strong', { text }), el('span', { text: why }), el('div.row', {}, say(t`그렇게 할게요`, async () => { if (!act) { ctx.navigate(`#/plan?routine=new&add=${x.items.join(',')}`); return; } if (await book.change(...act()) && alive) grow(); }, 'button.btn'), say(t`괜찮아요`, () => { void ctx.setConfig({ tipsKept: { ...config.tipsKept, [x.key]: today } }); paintDay(); })));
  }

  async function putOn(date) {
    const own = routinesOf(book.now), list = [['auto', t`앱이 짠 운동`], ...own.map((r) => [r.id, r.name])], name = dayName(weekday(date), 'long'); let routine = own[0]?.id ?? 'auto', weekly = false;
    const group = (words, items, value, set) => { const g = el('div.chips', { role: 'group', 'aria-label': words }, items.map(([v, text]) => el('button.chip', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => { set(v); for (const c of g.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); } }, ...(words === t`루틴` ? [mark('done', colourOf(book.now, v)), text] : [text])))); return g; };
    const yes = await ask({ title: t`${dayLabel(date)}에 넣기`, escape: false, body: el('div.cal-put', {}, group(t`루틴`, list, routine, (v) => { routine = v; }), group(t`얼마나 자주`, [[false, t`이 날만`], [true, t`매주 ${name}`]], weekly, (v) => { weekly = v; })), actions: [{ label: t`넣기`, primary: true, value: true }, { label: t`새 루틴 만들기`, value: 'new' }, { label: t`그만두기`, value: false }] });
    if (!alive || !yes) return; if (yes === 'new') { ctx.navigate(`#/plan?routine=new&day=${date}`); return; }
    await book.change(weekly ? { do: 'rule', rule: { id: newId('p'), routine, start: date, until: null, days: [weekday(date)], time: null, cue: '' } } : { do: 'once', once: { id: newId('o'), routine, date, time: null } });
  }
  /** For the calendar of the computer or the phone. It opens the file itself. */
  function saveIcs() {
    const file = toIcs({ book: book.now, from: today, name: 'Correchu', title: label, minutes: (id) => (id === 'auto' ? Number(config.length ?? 20) : minutesOf(book.now.routines.find((r) => r.id === id)?.items ?? [])), note: (id) => (book.now.routines.find((r) => r.id === id)?.items ?? []).map((x) => nameOf(x.id)).join('\n') });
    const url = URL.createObjectURL(new Blob([file], { type: 'text/calendar' })), link = el('a', { href: url, download: 'correchu.ics' }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    ctx.toast(t`파일을 열면 쓰던 캘린더에 들어가요`, '', 7000);
  }

  function paintDay() {
    if (!alive) return; for (const x of thumbs) x.free(); thumbs = [];
    const had = panel.contains(document.activeElement), b = book.now, d = of(day), own = routinesOf(b), empty = !b.rules.some((r) => goesOn(r, today)) && !b.once.some((o) => o.date >= today), list = [...d.plans.map(planNode), ...d.extra.map(visitNode)];
    const rest = day < today ? t`한 운동이 없어요` : t`쉬는 날이에요`; if (idea && !empty) { idea = null; paintMonth(); }
    const routines = [...(b.rules.some((r) => r.routine === 'auto' && goesOn(r, today)) ? [{ id: 'auto', name: t`앱이 짠 운동` }] : []), ...own];
    panel.replaceChildren(...[
      el('div.cal-title', {}, el('h2', { text: day === today ? t`오늘, ${dayLabel(day)}` : dayLabel(day) })),
      list.length ? el('ol.cal-plans', {}, list) : empty && day >= today ? null : el('p.cal-rest', { text: rest }),
      empty ? begin() : day >= today ? say([icon('plus'), t`이날에 넣기`], () => void putOn(day), 'button.btn.cal-add') : null,
      empty ? null : tip(),
      empty && !own.length ? null : el('div.cal-routines', {}, el('h3', { text: t`내 루틴` }), el('ul', {}, routines.map((r) => el('li', {}, el('a', { href: `#/plan?routine=${r.id}` }, mark('done', colourOf(b, r.id)), el('strong', { text: r.name }), el('span', { text: b.rules.filter((x) => x.routine === r.id && goesOn(x, today)).map(whenText).join(' · ') || t`요일을 정하지 않았어요` }))))),
        el('div.row', {}, el('a.btn', { href: '#/plan?routine=new' }, icon('plus'), t`루틴 만들기`), empty ? null : say(t`다른 캘린더에 넣기`, saveIcs))),
    ].filter(Boolean));
    if (had && !panel.contains(document.activeElement)) (panel.querySelector('button:not(:disabled),a') ?? grid.querySelector('[tabindex="0"]'))?.focus({ preventScroll: true });
  }
  const paint = () => { if (!alive) return; paintMonth(); paintDay(); };

  async function read() { const [s, r] = await Promise.all([api.sessions(), api.reactions()]); sessions = s.sessions; reactions = r.reactions; }
  const again = () => void read().then(paint, () => {}), wake = () => { if (document.hidden || !alive) return; const now_ = ctx.today(); if (now_ !== today) { if (day === today) { day = left.day = now_; month = monthStart(now_); } today = now_; paint(); } };
  const clock = setInterval(wake, 30000), off = book.onChange(paint); document.addEventListener('visibilitychange', wake); addEventListener('correchu:visit', again);
  read().then(paint).catch((e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; clearInterval(clock); off(); document.removeEventListener('visibilitychange', wake); document.removeEventListener('keydown', onEscape); removeEventListener('correchu:visit', again); for (const x of [...thumbs, ...stamps.values()]) x.free(); };
}

/** Seven days to press, in the order this person knows them. on: a Set of 1-7 that is changed in place. */
function weekdayPicker(on, change = () => {}) {
  return el('div.days', { role: 'group', 'aria-label': t`요일` }, week().map((d) => el('button', { type: 'button', 'aria-pressed': String(on.has(d)), 'data-day': d, 'aria-label': dayName(d, 'long'), text: dayName(d, getLang() === 'en' ? 'short' : 'narrow'), onclick: (e) => { if (!on.delete(d)) on.add(d); e.currentTarget.setAttribute('aria-pressed', String(on.has(d))); change(); } })));
}

// ---- a routine --------------------------------------------------------------------------------------------------------
function editor(root, ctx) {
  const { book, api } = ctx, wish = ctx.route.query, today = ctx.today(), auto = wish.routine === 'auto', old = routinesOf(book.now).find((r) => r.id === wish.routine) ?? null; if (!auto && wish.routine !== 'new' && !old) { ctx.navigate('#/plan'); return () => {}; }
  let alive = true, chosen = -1, place = 'all', pics = [], shelf = [], dirty = false, dragged = null;
  const free = (() => { const all = routinesOf(book.now), used = new Set(all.map((r) => r.color)); return Array.from({ length: COLORS }, (_, i) => i).find((i) => !used.has(i)) ?? all.length % COLORS; })();
  const draft = structuredClone(old ?? { id: newId('r'), name: '', color: free, items: [] }); for (const id of (wish.add ?? '').split(',')) if (EXERCISE[id] && draft.items.length < MOST.items) { draft.items.push({ id }); dirty = true; }
  const mine = book.now.rules.filter((r) => r.routine === (auto ? 'auto' : draft.id) && goesOn(r, today)), blank = () => ({ rule: null, on: new Set(isDate(wish.day) ? [weekday(wish.day)] : old || auto ? [] : [1, 3, 5]), every: null, time: '', cue: '' }); // a new one is meant to be done: some days are chosen
  let whens = mine.map((r) => ({ rule: r, on: new Set(r.days ?? []), every: r.every ?? null, time: r.time ?? '', cue: r.cue })); if (!whens.length) whens = [blank()];
  const touched = () => { dirty = true; };

  const name = el('input.rout-name', { type: 'text', maxlength: MOST.name, value: draft.name, placeholder: t`루틴 이름`, 'aria-label': t`루틴 이름`, autocomplete: 'off', oninput: () => { draft.name = name.value; touched(); } });
  const colours = el('div.rout-colours', { role: 'radiogroup', 'aria-label': t`색` }, Array.from({ length: COLORS }, (_, i) => el('button', { type: 'button', role: 'radio', 'data-color': String(i), 'aria-checked': String(i === draft.color), 'aria-label': t`색 ${i + 1}`, onclick: (e) => { draft.color = i; touched(); for (const c of colours.children) c.setAttribute('aria-checked', String(c === e.currentTarget)); } })));
  const line = el('ol.rout-line'), sum = el('p.rout-sum', { role: 'status' }), when = el('div.rout-when'), shelfBox = el('div.rout-shelf'), filter = el('div.chips', { role: 'group', 'aria-label': t`동작 고르기` });

  // ---- the movements in their order ----
  function put(id) { if (draft.items.length >= MOST.items) { ctx.toast(t`한 루틴에 ${MOST.items}가지까지 넣을 수 있어요`, 'warn'); return; } draft.items.push({ id }); chosen = draft.items.length - 1; touched(); paintLine(); line.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'end', behavior: still() ? 'auto' : 'smooth' }); }
  function shift(from, to) { if (to < 0 || to >= draft.items.length || from === to) return; const [x] = draft.items.splice(from, 1); draft.items.splice(to, 0, x); chosen = to; touched(); paintLine(); }
  function paintLine(focus = null) {
    for (const p of pics) p.free(); pics = [];
    const items = draft.items, small = (word, sign, act, off = false) => el('button.icon-btn', { type: 'button', 'aria-label': word, title: word, disabled: off, onclick: act }, icon(sign, 18));
    line.replaceChildren(...items.map((x, i) => {
      const e = EXERCISE[x.id], title = nameOf(x.id), sets = x.sets ?? e?.sets ?? 1, pic = moveThumb(e); pics.push(pic);
      const step = (n) => { x.sets = Math.max(1, Math.min(10, sets + n)); touched(); paintLine(`[data-at="${i}"] .rout-sets button:${n < 0 ? 'first' : 'last'}-of-type`); };
      const node = el('li.rout-item', { 'data-at': String(i), 'data-on': i === chosen, draggable: 'true' }, el('button.rout-show', { type: 'button', 'aria-label': t`${i + 1}번째, ${title}`, onclick: () => { chosen = chosen === i ? -1 : i; for (const [k, n] of [...line.children].entries()) n.toggleAttribute('data-on', k === chosen); } }, el('span.rout-pic', {}, pic.node), el('span', { text: title })),
        el('div.rout-sets', { role: 'group', 'aria-label': t`세트` }, small(t`세트 줄이기`, 'minus', () => step(-1), sets <= 1), el('b', { text: t`${sets}세트` }), small(t`세트 늘리기`, 'plus', () => step(1), sets >= 10)),
        el('div.rout-tools', {}, small(t`앞으로`, 'back', () => { shift(i, i - 1); line.children[i - 1]?.querySelector('.rout-show')?.focus(); }, i === 0), small(t`${title} 빼기`, 'wrong', () => { items.splice(i, 1); chosen = -1; touched(); paintLine(); (line.children[Math.min(i, items.length - 1)]?.querySelector('.rout-show') ?? shelfBox.querySelector('button'))?.focus(); }), small(t`뒤로`, 'next', () => { shift(i, i + 1); line.children[i + 1]?.querySelector('.rout-show')?.focus(); }, i === items.length - 1)));
      node.addEventListener('dragstart', (ev) => { dragged = i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', title); }); node.addEventListener('dragend', () => { dragged = null; for (const n of line.children) n.removeAttribute('data-over'); });
      node.addEventListener('dragover', (ev) => { if (dragged === null || dragged === i) return; ev.preventDefault(); node.toggleAttribute('data-over', true); }); node.addEventListener('dragleave', () => node.removeAttribute('data-over')); node.addEventListener('drop', (ev) => { ev.preventDefault(); if (dragged !== null) shift(dragged, i); });
      return node;
    }));
    sum.textContent = items.length ? t`동작 ${items.length}가지, 약 ${minutesOf(items)}분` : t`아래에서 동작을 눌러 넣으세요`; if (focus) line.querySelector(focus)?.focus();
  }
  // ---- the shelf they are taken from ----
  function paintFilter() { const own = Object.values(EXERCISE).some((e) => e.own); filter.replaceChildren(...[['all', t`전체`], ...Object.entries(PLACES).map(([k, v]) => [k, t(v)]), ...(own ? [['own', t`내가 넣은 동작`]] : [])].map(([k, word]) => el('button.chip', { type: 'button', 'aria-pressed': String(k === place), onclick: () => { place = k; paintFilter(); show(); } }, word))); }
  const fits = (e) => place === 'all' || (place === 'own' ? e.own : e.place === place);
  function paintShelf() {
    const has = ctx.config.gear; shelf = [...Object.values(EXERCISE).filter((e) => e.own), ...EXERCISES].map((e) => { const pic = el('span.rout-pic'), node = el('button', { type: 'button', 'aria-label': t`${t(e.name)} 넣기`, onclick: () => put(e.id) }, pic, el('span', { text: t(e.name) }), has && e.gear.some((g) => !has.includes(g)) ? el('small', { text: t`도구가 필요해요` }) : null); return { e, pic, node, thumb: null }; });
    shelfBox.replaceChildren(el('a.rout-new', { href: '#/mine/new' }, el('span.rout-pic', {}, icon('plus', 28)), el('span', { text: t`영상으로 만들기` })), ...shelf.map((x) => x.node)); show(); void draw();
  }
  function show() { for (const x of shelf) x.node.hidden = !fits(x.e); shelfBox.scrollTo(0, 0); }
  async function draw() { for (;;) { const x = shelf.find((y) => !y.thumb && !y.node.hidden) ?? shelf.find((y) => !y.thumb); if (!x || !alive) return; x.thumb = moveThumb(x.e, { host: x.node }); x.pic.append(x.thumb.node); await x.thumb.ready; await new Promise((r) => requestAnimationFrame(r)); } }

  // ---- when ----
  function paintWhen() {
    when.replaceChildren(el('h2', { text: t`언제 할까요?` }), ...whens.map((w, i) => {
      const often = el('div.chips', { role: 'group', 'aria-label': t`얼마나 자주` }, [[false, t`요일마다`], [true, t`며칠마다`]].map(([v, word]) => el('button.chip', { type: 'button', 'aria-pressed': String(Boolean(w.every) === v), onclick: () => { w.every = v ? w.every ?? 2 : null; touched(); paintWhen(); } }, word)));
      const count = el('div.rout-every', {}, el('button.icon-btn', { type: 'button', 'aria-label': t`더 자주`, disabled: w.every <= 1, onclick: () => { w.every--; touched(); paintWhen(); } }, icon('minus')), el('b', { text: w.every === 1 ? t`매일` : t`${w.every}일마다` }), el('button.icon-btn', { type: 'button', 'aria-label': t`더 드물게`, disabled: w.every >= 60, onclick: () => { w.every++; touched(); paintWhen(); } }, icon('plus')));
      const time = el('input.field', { type: 'time', value: w.time, 'aria-label': t`시각`, onchange: () => { w.time = time.value; touched(); } }), cue = el('input.field', { type: 'text', maxlength: MOST.cue, value: w.cue, placeholder: t`예: 아침 먹고 나서`, 'aria-label': t`무엇을 하고 나서`, oninput: () => { w.cue = cue.value; touched(); } });
      return el('div.rout-rule', {}, often, w.every ? count : weekdayPicker(w.on, touched), el('div.rout-time', {}, time, cue), whens.length > 1 && el('button.btn.bare', { type: 'button', onclick: () => { whens.splice(i, 1); touched(); paintWhen(); } }, t`이 때는 빼기`));
    }), el('button.btn.bare', { type: 'button', onclick: () => { whens.push({ ...blank(), on: new Set() }); paintWhen(); } }, icon('plus'), t`다른 때도`));
  }

  /** What has to change. The days before stay as they were, and so does today when it is done already. */
  async function acts() {
    const now = ctx.today(), visits = mine.length ? await api.sessions({ from: now, to: now }).then((x) => x.sessions, () => []) : [], at = { book: book.now, visits, today: now, routine: auto ? 'auto' : draft.id, start: isDate(wish.day) && wish.day > now ? wish.day : now };
    const want = (w) => (w.every || w.on.size ? { ...(w.every ? { every: w.every } : { days: [...w.on] }), time: w.time || null, cue: w.cue.trim() } : null);
    return [...(auto ? [] : [{ do: 'routine', routine: { ...draft, name: draft.name.trim() } }]), ...whens.flatMap((w) => repeatActs({ ...at, rule: w.rule, want: want(w) })),
      ...mine.filter((rule) => !whens.some((w) => w.rule === rule)).flatMap((rule) => repeatActs({ ...at, rule, want: null }))];
  }
  async function save() {
    if (!auto && !draft.name.trim()) { ctx.toast(t`이름을 적어 주세요`, 'warn'); name.focus(); return; }
    if (!auto && !draft.items.length) { ctx.toast(t`동작을 하나 이상 넣어 주세요`, 'warn'); shelfBox.querySelector('button')?.focus(); return; }
    const list = await acts(); if (list.length && !(await book.change(...list))) return; dirty = false; if (alive) ctx.navigate('#/plan');
  }
  async function remove() {
    if (!(await ask({ title: t`이 루틴을 지울까요?`, text: t`앞으로의 달력에서 빠져요. 지난 기록은 남아요.`, escape: false, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`지우기`, danger: true, value: true }] }))) return;
    if (await book.change({ do: 'routine-out', id: old.id, date: ctx.today() })) { dirty = false; if (alive) ctx.navigate('#/plan'); }
  }
  const end = el('div.rout-end', {}, el('button.btn.big.main', { type: 'button', onclick: () => void save() }, t`저장`), old && el('button.btn.bare', { type: 'button', onclick: () => void remove() }, t`루틴 지우기`));
  root.replaceChildren(el('section.rout', { 'data-auto': auto }, el('header.rout-head', {}, el('a.icon-btn', { href: '#/plan', onclick: (e) => { if (!dirty) return; e.preventDefault(); void leave(); } }, icon('back'), t`달력`), auto ? el('h1', { text: t`앱이 짠 운동` }) : [el('h1.rout-title', {}, name), colours]),
    auto ? el('p.rout-sum', { text: t`그날 몸 상태를 보고 앱이 동작을 골라요.` }) : el('div.rout-items', {}, sum, line), el('div.rout-side', {}, when, end), auto ? null : el('div.rout-pick', {}, el('div.rout-pick-head', {}, el('h2', { text: t`동작 넣기` }), filter), shelfBox)));
  async function leave() { const r = await ask({ title: t`바꾼 것을 저장할까요?`, escape: null, actions: [{ label: t`저장`, primary: true, value: 'save' }, { label: t`저장하지 않기`, value: 'no' }] }); if (r === 'save') void save(); else if (r === 'no') { dirty = false; ctx.navigate('#/plan'); } }
  const body = auto ? standIn('tall_stand') : null; if (body) root.firstChild.append(body.canvas);
  paintWhen(); if (!auto) { paintLine(); paintFilter(); paintShelf(); if (!old) name.focus({ preventScroll: true }); } void api;
  return () => { alive = false; body?.free(); for (const p of pics) p.free(); for (const x of shelf) x.thumb?.free(); };
}
