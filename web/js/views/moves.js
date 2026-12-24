// The movements: a wall of figures to choose from, filtered by pointing at a body, and one movement explained by its figure.
import { EVIDENCE } from '../../../shared/evidence.mjs';
import { AREAS, EXERCISE, EXERCISES, GEAR, PLACES } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { DEFAULT_GEAR, addDays } from '../../../shared/plan.mjs';
import { MOST, routinesOf } from '../../../shared/book.mjs';
import { pageOf } from '../../../shared/source.mjs';
import { VIDEOS } from '../../../shared/videos.mjs';
import { keyTime } from '../../figure/index.mjs';
import { MOVES } from '../../figure/moves/index.mjs';
import { bodyPicker } from '../bodypick.js';
import { ask } from '../dialog.js';
import { catchFilms, filmLine, howLong, placeFigure, showFilm } from '../film.js';
import { icon } from '../icons.js';
import { el, josa } from '../lib.js';
import { showFigureWhenSized, thumb } from '../parts.js';
import { bringFilm } from './mine.js';

const BEHIND = ['upperBack', 'lowerBack', 'hip'], EASE = 'cubic-bezier(.22,.8,.24,1)';
const PROOF = {
  none: '이 동작을 따로 본 연구는 찾지 못했어요.', little: '비슷한 운동을 본 연구가 있어요. 이 동작만 따로 본 것은 아니에요.', some: '이 동작과 가까운 운동을 본 연구가 있어요.',
};
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches, isOff = (config, id) => (config.exercisesOff ?? []).includes(id);
/** Where the list was left, so that coming back from a movement finds it unchanged. */
const left = { hash: '#/moves', top: 0, id: null };

export function mount(root, ctx) {
  const e = EXERCISE[ctx.route.params[0]];
  return e?.own ? mine(root, ctx, e) : e ? one(root, ctx, e) : library(root, ctx);
}

// ---- the library ----------------------------------------------------------------------------------------------------
function library(root, ctx) {
  const { config } = ctx, has = config.gear ?? DEFAULT_GEAR, q = ctx.route.query, back = left.id && left.hash === location.hash ? { ...left } : null; left.id = null;
  let alive = true, area = AREAS[q.area] ? q.area : null, place = PLACES[q.place] ? q.place : null;
  const lacks = (e) => !e.own && e.gear.some((g) => !has.includes(g));
  const own = ctx.book.now.moves.map((m) => EXERCISE[m.id]), told = JSON.stringify(ctx.book.now.moves), items = [...EXERCISES].sort((a, b) => lacks(a) - lacks(b)).map((e) => {
    const gear = e.gear.map((g) => t(GEAR[g])).join(', '), off = isOff(config, e.id), pic = el('span.moves-pic');
    const box = el('a.moves-item', { href: `#/moves/${e.id}`, 'data-quiet': lacks(e) || off }, pic, el('span.moves-name', { text: t(e.name) }), off ? el('span.moves-note', { text: t`뺀 동작` }) : gear && el('span.moves-note', { text: gear }));
    return { e, box, pic, figure: null, on: true, low: e.place === 'mat' && e.id !== 'half_kneel_front' }; // a lying body stands on the same line as the others
  });
  for (const e of own.toReversed()) { // what was put in last is looked for first
    const pic = el('span.moves-pic'), box = el('a.moves-item', { href: `#/moves/${e.id}`, 'data-own': e.id }, pic, el('span.moves-name', { text: e.name, title: e.name }), el('span.moves-note', { text: doseOf(e) })), x = { e, box, pic, figure: null, on: true };
    if (e.source) pic.append(el('i.moves-play', {}, icon('play', 16)));
    if (e.source?.kind === 'file') { const img = el('img', { alt: '', src: `${ctx.api.moveFile(e.id, 'picture')}?${e.source.bytes}-${e.source.start ?? 0}-${e.source.end ?? ''}`, onerror: () => { img.remove(); x.figure = null; if (alive) void draw(); } }); x.figure = { free() {} }; pic.prepend(img); }
    items.push(x);
  }
  /** The tile that adds one. It stands before the person's own movements, or before all while there are none. */
  const add = { box: el('a.moves-item.moves-add', { href: '#/mine/new' }, el('span.moves-pic', {}, icon('plus', 36)), el('span.moves-name', { text: t`내 영상 넣기` }), el('span.moves-note', { text: t`유튜브, 쇼츠, 릴스, 내 영상` })), on: true };
  const host = el('div.moves-body'), title = el('h1', { 'aria-live': 'polite' }), grid = el('div.moves-grid', {}, own.length ? null : add.box, items.filter((x) => !x.e.own).map((x) => x.box)), mineGrid = el('div.moves-own', { hidden: !own.length }, el('h2', { text: t`내가 넣은 동작` }), el('div.moves-grid', {}, own.length ? add.box : null, items.filter((x) => x.e.own).map((x) => x.box))), appHead = el('h2', { text: t`앱에 있는 동작`, hidden: !own.length });
  const chips = [[null, '전체'], ...Object.entries(PLACES)].map(([id, name]) => el('button.chip', { type: 'button', 'data-place': id ?? '', onclick: () => { if (id) place = place === id ? null : id; else area = place = null; change(); } }, t(name)));
  /** The area picked on the body, as a choice that can be taken back. */
  const only = el('button.chip.moves-only', { type: 'button', onclick: () => { area = null; change(); chips[0].focus({ preventScroll: true }); } });
  const none = el('button.btn.moves-none', { type: 'button', hidden: true, onclick: () => { area = place = null; change(); } }, t`모두 보기`);
  root.replaceChildren(el('section.moves', {}, host, el('div.moves-list', {}, title, el('div.chips', { role: 'group', 'aria-label': t`동작 고르기` }, only, chips), none, mineGrid, appHead, grid)));
  const picker = bodyPicker(host, { picked: area ? [area] : [], tap: (a) => { area = area === a ? null : a; change(); }, pad: [.05, .05, .05, .1] });
  if (BEHIND.includes(area)) void picker.ready.then(() => { if (alive) picker.turn(180); });

  const address = () => { const query = new URLSearchParams(Object.entries({ area, place }).filter(([, v]) => v)); return `#/moves${query.size ? `?${query}` : ''}`; };
  function paint() {
    for (const x of items) { x.on = (!area || x.e.areas.includes(area)) && (!place || x.e.place === place); x.box.toggleAttribute('data-out', !x.on); }
    const n = items.filter((x) => x.on).length, mineOn = items.some((x) => x.e.own && x.on); add.on = !area && !place || mineOn; add.box.toggleAttribute('data-out', !add.on);
    if (own.length) { mineGrid.hidden = !add.on; appHead.hidden = !add.on || !items.some((x) => !x.e.own && x.on); }
    const name = area && AREAS[area];
    title.textContent = !n ? t`여기에 맞는 동작이 없어요` : area ? t`${t(name)}${josa(name, '을', '를')} 쓰는 동작 ${n}가지` : place ? t`${t(PLACES[place])} 하는 동작 ${n}가지` : t`동작 ${n}가지`;
    none.hidden = n > 0; only.hidden = !area; if (area) { only.replaceChildren(t(name), icon('wrong', 16)); only.setAttribute('aria-label', t`${t(name)} 고른 것 풀기`); }
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.place ? c.dataset.place === place : !area && !place));
  }
  /** Pictures that stay glide to their new place, new ones appear, and nothing is drawn again. */
  function change() {
    const all = [add, ...items], before = new Map(all.filter((x) => x.on).map((x) => [x, x.box.getBoundingClientRect()]));
    picker.set({ picked: area ? [area] : [] }); paint();
    history.replaceState(null, '', address());
    root.scrollTo(0, 0); if (still()) return;
    for (const x of all) {
      if (!x.on) continue;
      const a = before.get(x), b = x.box.getBoundingClientRect();
      if (!a) x.box.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
      else if (a.left !== b.left || a.top !== b.top) x.box.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], { duration: 480, easing: EASE });
    }
  }
  /** One picture per frame, those in sight first. */
  async function draw() {
    for (;;) {
      const todo = items.filter((x) => !x.figure), x = todo.find((y) => y.on && y.box.getBoundingClientRect().bottom > 0) ?? todo.find((y) => y.on) ?? todo[0];
      if (!x) return;
      x.figure = x.e.own ? thumb(placeFigure(x.e.place), { trace: false, ...(x.e.place === 'mat' && { pad: [.02, .26, .02, .07] }) }) : thumb(x.e.id, { host: x.box, ...(x.low && { pad: [.02, .26, .02, .07] }) }); x.pic.prepend(x.figure.canvas); await x.figure.ready;
      await new Promise((r) => requestAnimationFrame(r)); if (!alive) return;
    }
  }
  paint(); void draw();
  const uncatch = catchFilms({ toast: ctx.toast, take: (what) => { bringFilm(what); ctx.navigate('#/mine/new'); } });
  const unhear = ctx.book.onChange((b) => { if (JSON.stringify(b.moves) !== told) { left.id = 'again'; ctx.navigate(location.hash || '#/moves', true); } }); // undone, or changed on the phone
  if (back) { root.scrollTo(0, back.top); requestAnimationFrame(() => { if (alive) items.find((x) => x.e.id === back.id)?.box.focus({ preventScroll: true }); }); }
  return () => { alive = false; uncatch(); unhear(); left.hash = address(); left.top = root.scrollTop; picker.free(); for (const x of items) x.figure?.free(); };
}

// ---- one movement ---------------------------------------------------------------------------------------------------
const span = howLong, amountOf = (e) => (e.mode === 'turn' ? t`${e.cycles}번` : e.reps ? t`${e.reps}번` : span(e.holdSec)), sidesOf = (e) => (e.sides === 'each' ? t`한쪽씩` : e.mode === 'turn' ? t`양쪽 번갈아` : null);
const doseOf = (e) => [amountOf(e), e.sets > 1 && t`${e.sets}세트`].filter(Boolean).join(', ');
/** The past four weeks as a row of days, once there is one to show. */
async function fourWeeks(ctx, id, past) {
  const { sessions } = await ctx.api.sessions(), days = new Set(sessions.filter((s) => s.summary?.exercises?.some((x) => x.exerciseId === id)).map((s) => s.date)); if (!past.isConnected || !days.size) return;
  const month = Array.from({ length: 28 }, (_, i) => addDays(ctx.today(), i - 27)), n = month.filter((d) => days.has(d)).length;
  past.append(el('span', { text: t`지난 4주` }), el('div.move-days', { role: 'img', 'aria-label': t`지난 4주 동안 ${n}일 했어요` }, month.map((d) => el('i', { 'data-on': days.has(d) })))); past.hidden = false;
}

function one(root, ctx, e) {
  const { api, config } = ctx, data = MOVES[e.id]; left.id = e.id;
  let alive = true, figure = null, lit = -1;
  const canvas = el('canvas.move-stage', { 'aria-hidden': 'true' });

  // the line under the figure: a tick where each part begins, a bob that runs along
  let total = 0; const ends = data.steps.map((s) => (total += s.sec ?? 0)), stops = [0, ...ends.filter((x, i) => x > 0 && x !== ends[i - 1])], at = (time) => `${(time / total) * 100}%`;
  const bob = el('span.bob', { style: { left: '0' } }), range = el('input', { type: 'range', min: 0, max: total, step: .1, value: 0, 'aria-label': t`동작의 순간`, oninput: () => go(Number(range.value)) });
  const line = el('div.dial.move-line', {}, el('span.track'), stops.map((s) => el('span.stop', { style: { left: at(s) } })), range, bob);
  const play = el('button.icon-btn.move-play', { type: 'button', onclick: () => toggle() });
  const flag = (name, word, change) => { const b = el('button.icon-btn', { type: 'button', 'aria-pressed': 'false', onclick: () => set(b.getAttribute('aria-pressed') !== 'true') }, icon(name), word), set = (on) => { b.setAttribute('aria-pressed', String(on)); figure?.set(change(on)); }; return { b, set }; };
  const slow = flag('slow', t`느리게`, (on) => ({ speed: on ? .5 : 1 })), other = data.side ? flag('flip', t`반대쪽`, (on) => ({ mirror: on })) : null, wrong = data.wrong ? flag('wrong', t`틀린 예`, (on) => ({ wrong: on })) : null;

  const lines = e.how.map((text, i) => el('button.move-how', { type: 'button', 'data-text': t(text), onclick: () => { const s = figure?.move.steps.find((x) => x.how === i && x.t1 > x.t0); if (s) go(figure.playing ? s.t0 : s.t1 - .001); } }, el('span', { text: t(text) })));
  const paintPlay = () => { const on = Boolean(figure?.playing), word = on ? t`멈추기` : t`움직이기`; if (play.getAttribute('aria-label') === word) return; play.replaceChildren(icon(on ? 'pause' : 'play', 24)); play.setAttribute('aria-label', word); };
  function paintMoment({ time, state }) {
    bob.style.left = at(time); range.value = time; paintPlay();
    if (state.how === lit) return;
    lit = state.how; lines.forEach((b, i) => { if (i === lit) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); range.setAttribute('aria-valuetext', t(e.how[lit] ?? ''));
  }
  const go = (time) => { figure?.seek(Math.min(time, total - .001)); };
  const hold = (time) => { figure?.pause(); go(time); paintPlay(); };
  // Someone who asked the system for less movement still sees it when they press play.
  const toggle = () => { if (!figure) return; if (figure.playing) figure.pause(); else { figure.set({ always: true }); figure.play(); } paintPlay(); };
  /** To the pose where the part before or after this moment ends. */
  const stepBy = (way) => { if (!figure) return; const now = figure.time, next = way > 0 ? stops.find((s) => s > now + .02) ?? 0 : stops.findLast((s) => s < now - .02) ?? total; hold(next ? next - .001 : 0); };
  const mistake = () => { if (!figure || !wrong) return; wrong.set(true); const spots = [data.wrong.at].flat(), s = figure.move.steps.find((x) => x.t1 > x.t0 && spots.includes(x.to)); hold(s ? s.t1 - .001 : keyTime(figure.move)); };

  let resume = false; const scrub = (ev) => { const b = line.getBoundingClientRect(); go(Math.max(0, Math.min(1, (ev.clientX - b.left) / b.width)) * total); };
  line.addEventListener('pointerdown', (ev) => { if (!figure) return; ev.preventDefault(); line.setPointerCapture(ev.pointerId); resume = figure.playing; figure.pause(); scrub(ev); });
  line.addEventListener('pointermove', (ev) => { if (line.hasPointerCapture(ev.pointerId)) scrub(ev); });
  line.addEventListener('lostpointercapture', () => { if (resume) figure?.play(); paintPlay(); });

  const onKey = (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ctx.navigate(left.hash); } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); stepBy(ev.key === 'ArrowRight' ? 1 : -1); } else if (ev.key === ' ' && !/^(BUTTON|A|SUMMARY)$/.test(ev.target.tagName)) { ev.preventDefault(); if (!ev.repeat) toggle(); }
  };
  document.addEventListener('keydown', onKey);

  const amount = amountOf(e), note = sidesOf(e);
  const past = el('div.move-past', { hidden: true }), more = el('div.move-more');
  const videos = VIDEOS[e.id] ?? [], open = (url) => void api.openLink(url).catch((err) => ctx.toast(err.message, 'warn'));
  const pair = (name, text) => text && [el('dt', { text: name }), el('dd', { text: t(text) })];
  const out = el('button.btn.bare.move-out', { type: 'button', onclick: async () => { const rest = (config.exercisesOff ?? []).filter((x) => x !== e.id); await ctx.setConfig({ exercisesOff: isOff(config, e.id) ? rest : [...rest, e.id] }); paintOut(); } });
  const paintOut = () => { out.textContent = isOff(config, e.id) ? t`다시 넣기` : t`이 동작 빼기`; };
  const why = el('details.move-why', { ontoggle: () => { if (why.open) why.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }); } }, el('summary', {}, t`왜 하나요?`, icon('next', 16)),
    el('p', { text: t(e.why) }), el('p', { text: t(PROOF[e.proof.level]) }),
    e.proof.refs.map((r) => EVIDENCE[r]).map((x) => el('p', {}, el('b', { text: t(x.who) }), ' ', t(x.says), ' ', el('button.move-link', { type: 'button', onclick: () => open(x.url) }, t`${x.year}년 연구 보기`, icon('out', 16)))),
    el('dl.move-pairs', {}, pair(t`카메라가 보는 것`, e.sees), pair(t`못 보는 것`, e.blind)));
  more.append(...[
    videos.length ? el('div', {}, el('h2', { text: t`영상으로 보기` }), el('ul.move-videos', {}, videos.map((v) => el('li', {}, el('button', { type: 'button', title: v.title, onclick: () => open(v.start ? `${v.url}&t=${v.start}s` : v.url) }, el('span', {}, el('b', { text: v.channel }), el('span', { text: `${span(v.seconds)}, ${v.lang === 'ko' ? t`한국어` : t`영어`}${v.note ? `. ${t(v.note)}` : ''}` })), icon('out')))))) : null,
    e.easier || e.harder ? el('dl.move-pairs', {}, pair(t`더 쉽게`, e.easier), pair(t`더 어렵게`, e.harder)) : null,
    past, why, out].filter(Boolean));
  root.replaceChildren(el('section.move', {},
    el('div.move-show', {}, canvas, el('div.move-tools', {}, play, line, el('div.move-flags', {}, slow.b, other?.b, wrong?.b))),
    el('div.move-side', {}, el('a.icon-btn.move-back', { href: left.hash }, icon('back'), t`모든 동작`), el('h1', { text: t(e.name) }), el('ol.move-lines', {}, lines.map((b) => el('li', {}, b))),
      el('p.move-dose', {}, el('strong', { text: amount }), e.sets > 1 && el('strong', { text: t`${e.sets}세트` }), note && el('span', { text: note })),
      el('button.move-dont', { type: 'button', disabled: !wrong, onclick: mistake }, icon('wrong', 22), el('span', { text: t(e.dont) })),
      el('a.btn.big.main.move-go', { href: `#/run?only=${e.id}`, onclick: () => void ctx.audio.unlock() }, t`해보기`), e.stop && el('p.move-stop', { text: t(e.stop) }), more)));
  paintOut(); paintPlay();

  showFigureWhenSized(canvas, { move: e.id, line: e.place === 'stand', lineFrom: 20, friendly: 'page', pad: [.1, .09, .1, .08] }).then((f) => {
    if (!alive || !f) { f?.free(); return; }
    figure = f; f.on('frame', paintMoment); if (still()) f.seek(keyTime(f.move)); else { f.seek(0); f.play(); f.poke(24); } paintPlay();
  }).catch((err) => { if (alive) ctx.toast(err.message, 'warn'); });
  fourWeeks(ctx, e.id, past).catch((err) => { if (alive) ctx.toast(err.message, 'warn'); });
  return () => { alive = false; document.removeEventListener('keydown', onKey); figure?.free(); };
}

// ---- one of the person's own ----------------------------------------------------------------------------------------
function mine(root, ctx, e) {
  const { api, book } = ctx, m = book.now.moves.find((x) => x.id === e.id), { source } = e, told = JSON.stringify(m), page = pageOf(source), film = source?.kind === 'file' || source?.kind === 'youtube'; left.id = e.id;
  let alive = true, figure = null, shown = null, line = null;
  const host = source ? el('div.mine-film') : el('canvas.move-stage', { 'aria-hidden': 'true' }), past = el('div.move-past', { hidden: true });

  /** Into a routine that is there already, or a new one. */
  async function routine(ev) {
    const from = ev.currentTarget, list = routinesOf(book.now), fresh = () => ctx.navigate(`#/plan?routine=new&add=${e.id}`); if (!list.length) return fresh();
    const id = await ask({ title: t`어느 루틴에 넣을까요?`, body: null, actions: [...list.map((r) => ({ value: r.id, label: r.name })), { value: 'new', label: t`새 루틴 만들기`, quiet: true }] }); if (id === 'new') return fresh(); if (alive) from.focus();
    const r = book.now.routines.find((x) => x.id === id); if (!r) return;
    if (r.items.some((x) => x.id === e.id)) return ctx.toast(t`${r.name}에 이미 들어 있어요`);
    if (r.items.length >= MOST.items) return ctx.toast(t`이 루틴은 가득 찼어요. 하나를 먼저 빼 주세요.`, 'warn');
    if (await book.change({ do: 'routine', routine: { ...r, items: [...r.items, { id: e.id }] } })) ctx.toast(t`${r.name}에 넣었어요`, '', 7000, [t`되돌리기`, () => { const now = book.now.routines.find((x) => x.id === id); if (now) void book.change({ do: 'routine', routine: { ...now, items: now.items.filter((x) => x.id !== e.id) } }); }]);
  }
  /** A link comes back with one press, with its place in every routine. A video that was put in is gone for good, so that is asked first. */
  async function out() {
    const file = source?.kind === 'file', routines = book.now.routines.filter((r) => r.items.some((x) => x.id === e.id));
    if (file && !await ask({ title: t`이 동작을 지울까요?`, text: t`앱에 넣은 영상도 지워지고 되돌릴 수 없어요. 지난 기록은 남아요.`, escape: false, actions: [{ label: t`그대로 두기`, value: false }, { label: t`지우기`, value: true, danger: true }] })) return;
    unhear(); const back = left.hash; if (!await book.change({ do: 'move-out', id: e.id })) { if (alive) unhear = book.onChange(hear); return; }
    if (alive) location.replace(back);
    ctx.toast(t`${e.name}${josa(e.name, '을', '를')} 지웠어요`, '', 9000, file ? null : [t`되돌리기`, () => void book.change({ do: 'move', move: m }, ...routines.map((routine) => ({ do: 'routine', routine })))]);
  }
  const forget = () => book.change({ do: 'move', move: { ...m, learned: null } }).then((ok) => { if (ok) ctx.toast(t`다음에 할 때 ‘카메라로 세기’를 누르고 다시 보여 주세요.`, '', 7000, [t`되돌리기`, () => void book.change({ do: 'move', move: m })]); });

  const act = (text, onclick, more = {}) => el('button.btn.bare', { type: 'button', onclick, ...more }, text), note = sidesOf(e);
  const show = el('div.move-show', {}, source ? el('div.mine-frame', {}, host) : host);
  root.replaceChildren(el('section.move.move-mine', {}, show,
    el('div.move-side', {}, el('a.icon-btn.move-back', { href: left.hash }, icon('back'), t`모든 동작`), el('h1', { text: e.name }),
      el('p.move-dose', {}, el('strong', { text: amountOf(e) }), e.sets > 1 && el('strong', { text: t`${e.sets}세트` }), note && el('span', { text: note })),
      e.how.map((text) => el('p.mine-note', { text })),
      el('div.mine-act', {}, el('a.btn.big.main', { href: `#/run?only=${e.id}`, onclick: () => void ctx.audio.unlock() }, t`해보기`), el('button.btn.big', { type: 'button', onclick: routine }, t`루틴에 넣기`)),
      el('div.move-more', {}, past, el('div.mine-more-acts', {}, page && source.kind === 'youtube' ? act(t`원본 보기`, () => ctx.openLink(page)) : null, e.learned ? act(t`세는 법 다시 가르치기`, forget) : null, act(t`고치기`, () => ctx.navigate(`#/mine/${e.id}`)), act(t`지우기`, out))))));
  if (source) shown = showFilm(host, source, { ctx, file: source.kind === 'file' ? api.moveFile(e.id, 'video') : null });
  if (film) { line = filmLine(shown, { part: { start: source.start ?? 0, end: source.end ?? null } }); show.append(line.box); }
  if (!source) void showFigureWhenSized(host, { move: placeFigure(e.place), line: true, lineFrom: 20, friendly: 'page', pad: [.1, .09, .1, .08] }).then((f) => { if (!alive || !f) { f?.free(); return; } figure = f; f.poke(24); });

  const onKey = (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || document.querySelector('dialog[open]')) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ctx.navigate(left.hash); } else if (ev.key === ' ' && !ev.repeat && !ev.target.closest('button,a,[role=slider]')) { ev.preventDefault(); shown?.toggle(); }
    else if (figure && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.target.closest('button,a,input,[role=slider]')) { ev.preventDefault(); figure.turn(ev.key === 'ArrowLeft' ? 20 : -20); }
  };
  document.addEventListener('keydown', onKey);
  const hear = (b) => { const now = b.moves.find((x) => x.id === e.id); if (!now) location.replace('#/moves'); else if (JSON.stringify(now) !== told) ctx.navigate(location.hash, true); };
  let unhear = book.onChange(hear); fourWeeks(ctx, e.id, past).catch((err) => { if (alive) ctx.toast(err.message, 'warn'); });
  return () => { alive = false; unhear(); document.removeEventListener('keydown', onKey); line?.free(); shown?.free(); figure?.free(); };
}
