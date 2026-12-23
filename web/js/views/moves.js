// The movements: a wall of figures to choose from, filtered by pointing at a body, and one movement explained by its figure.
import { EVIDENCE } from '../../../shared/evidence.mjs';
import { AREAS, EXERCISE, EXERCISES, GEAR, PLACES } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { DEFAULT_GEAR, addDays } from '../../../shared/plan.mjs';
import { VIDEOS } from '../../../shared/videos.mjs';
import { keyTime } from '../../figure/index.mjs';
import { MOVES } from '../../figure/moves/index.mjs';
import { bodyPicker } from '../bodypick.js';
import { icon } from '../icons.js';
import { el, josa } from '../lib.js';
import { showFigureWhenSized, thumb } from '../parts.js';

const BEHIND = ['upperBack', 'lowerBack', 'hip'], EASE = 'cubic-bezier(.22,.8,.24,1)';
const PROOF = {
  none: '이 동작을 따로 본 연구는 찾지 못했어요.', little: '비슷한 운동을 본 연구가 있어요. 이 동작만 따로 본 것은 아니에요.', some: '이 동작과 가까운 운동을 본 연구가 있어요.',
};
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches, isOff = (config, id) => (config.exercisesOff ?? []).includes(id);
/** Where the list was left, so that coming back from a movement finds it unchanged. */
const left = { hash: '#/moves', top: 0, id: null };

export function mount(root, ctx) {
  const e = EXERCISE[ctx.route.params[0]];
  return e ? one(root, ctx, e) : library(root, ctx);
}

// ---- the library ----------------------------------------------------------------------------------------------------
function library(root, ctx) {
  const { config } = ctx, has = config.gear ?? DEFAULT_GEAR, q = ctx.route.query, back = left.id && left.hash === location.hash ? { ...left } : null; left.id = null;
  let alive = true, area = AREAS[q.area] ? q.area : null, place = PLACES[q.place] ? q.place : null;
  const lacks = (e) => e.gear.some((g) => !has.includes(g));
  const items = [...EXERCISES].sort((a, b) => lacks(a) - lacks(b)).map((e) => {
    const gear = e.gear.map((g) => t(GEAR[g])).join(', '), off = isOff(config, e.id), pic = el('span.moves-pic');
    const box = el('a.moves-item', { href: `#/moves/${e.id}`, 'data-quiet': lacks(e) || off }, pic, el('span.moves-name', { text: t(e.name) }), off ? el('span.moves-note', { text: t`뺀 동작` }) : gear && el('span.moves-note', { text: gear }));
    return { e, box, pic, figure: null, on: true, low: e.place === 'mat' && e.id !== 'half_kneel_front' }; // a lying body stands on the same line as the others
  });
  const host = el('div.moves-body'), title = el('h1', { 'aria-live': 'polite' }), grid = el('div.moves-grid', {}, items.map((x) => x.box));
  const chips = [[null, '전체'], ...Object.entries(PLACES)].map(([id, name]) => el('button.chip', { type: 'button', 'data-place': id ?? '', onclick: () => { if (id) place = place === id ? null : id; else area = place = null; change(); } }, t(name)));
  /** The area picked on the body, as a choice that can be taken back. */
  const only = el('button.chip.moves-only', { type: 'button', onclick: () => { area = null; change(); chips[0].focus({ preventScroll: true }); } });
  const none = el('button.btn.moves-none', { type: 'button', hidden: true, onclick: () => { area = place = null; change(); } }, t`모두 보기`);
  root.replaceChildren(el('section.moves', {}, host, el('div.moves-list', {}, title, el('div.chips', { role: 'group', 'aria-label': t`동작 고르기` }, only, chips), none, grid)));
  const picker = bodyPicker(host, { picked: area ? [area] : [], tap: (a) => { area = area === a ? null : a; change(); }, pad: [.05, .05, .05, .1] });
  if (BEHIND.includes(area)) void picker.ready.then(() => { if (alive) picker.turn(180); });

  const address = () => { const query = new URLSearchParams(Object.entries({ area, place }).filter(([, v]) => v)); return `#/moves${query.size ? `?${query}` : ''}`; };
  function paint() {
    for (const x of items) { x.on = (!area || x.e.areas.includes(area)) && (!place || x.e.place === place); x.box.toggleAttribute('data-out', !x.on); }
    const n = items.filter((x) => x.on).length, name = area && AREAS[area];
    title.textContent = !n ? t`여기에 맞는 동작이 없어요` : area ? t`${t(name)}${josa(name, '을', '를')} 쓰는 동작 ${n}가지` : place ? t`${t(PLACES[place])} 하는 동작 ${n}가지` : t`동작 ${n}가지`;
    none.hidden = n > 0; only.hidden = !area; if (area) { only.replaceChildren(t(name), icon('wrong', 16)); only.setAttribute('aria-label', t`${t(name)} 고른 것 풀기`); }
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.place ? c.dataset.place === place : !area && !place));
  }
  /** Pictures that stay glide to their new place, new ones appear, and nothing is drawn again. */
  function change() {
    const before = new Map(items.filter((x) => x.on).map((x) => [x, x.box.getBoundingClientRect()]));
    picker.set({ picked: area ? [area] : [] }); paint();
    history.replaceState(null, '', address());
    root.scrollTo(0, 0); if (still()) return;
    for (const x of items) {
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
      x.figure = thumb(x.e.id, { host: x.box, ...(x.low && { pad: [.02, .26, .02, .07] }) }); x.pic.append(x.figure.canvas); await x.figure.ready;
      await new Promise((r) => requestAnimationFrame(r)); if (!alive) return;
    }
  }
  paint(); void draw();
  if (back) { root.scrollTo(0, back.top); requestAnimationFrame(() => { if (alive) items.find((x) => x.e.id === back.id)?.box.focus({ preventScroll: true }); }); }
  return () => { alive = false; left.hash = address(); left.top = root.scrollTop; picker.free(); for (const x of items) x.figure?.free(); };
}

// ---- one movement ---------------------------------------------------------------------------------------------------
const span = (s) => (s < 60 ? t`${s}초` : s % 60 ? t`${Math.floor(s / 60)}분 ${s % 60}초` : t`${s / 60}분`);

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

  const amount = e.mode === 'turn' ? t`${e.cycles}번` : e.reps ? t`${e.reps}번` : span(e.holdSec), note = e.sides === 'each' ? t`한쪽씩` : e.mode === 'turn' ? t`양쪽 번갈아` : null;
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

  showFigureWhenSized(canvas, { move: e.id, line: e.place === 'stand', lineFrom: 20, drag: true, pad: [.1, .09, .1, .08] }).then((f) => {
    if (!alive || !f) { f?.free(); return; }
    figure = f; f.on('frame', paintMoment); if (still()) f.seek(keyTime(f.move)); else { f.seek(0); f.play(); f.poke(24); } paintPlay();
  }).catch((err) => { if (alive) ctx.toast(err.message, 'warn'); });
  api.sessions().then(({ sessions }) => {
    const days = new Set(sessions.filter((s) => s.summary?.exercises?.some((x) => x.exerciseId === e.id)).map((s) => s.date)); if (!alive || !days.size) return;
    const month = Array.from({ length: 28 }, (_, i) => addDays(ctx.today(), i - 27)), n = month.filter((d) => days.has(d)).length;
    past.append(el('span', { text: t`지난 4주` }), el('div.move-days', { role: 'img', 'aria-label': t`지난 4주 동안 ${n}일 했어요` }, month.map((d) => el('i', { 'data-on': days.has(d) })))); past.hidden = false;
  }, (err) => { if (alive) ctx.toast(err.message, 'warn'); });
  return () => { alive = false; document.removeEventListener('keydown', onKey); figure?.free(); };
}
