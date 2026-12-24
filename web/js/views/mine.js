// A movement of the person's own: a video goes in, a movement comes out. The same page makes one and changes one.
import { AREAS, PLACES } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { MOST, checkMove, newMove } from '../../../shared/book.mjs';
import { readLink } from '../../../shared/source.mjs';
import { MOVES } from '../../figure/moves/index.mjs';
import { bodyPicker } from '../bodypick.js';
import { catchFilms, cleanName, filmLine, howLong, placeFigure, showFilm, stillOf } from '../film.js';
import { icon } from '../icons.js';
import { clock, el } from '../lib.js';
import { showFigureWhenSized, thumb } from '../parts.js';

const DRAFT = 'correchu:mine', BIG = 2048 * 1024 ** 2, RATES = [.5, .75, 1, 1.25];
const TIMES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90, 105, 120, 150, 180, 240, 300, 420, 600, 900], RESTS = [0, 5, 10, 15, 20, 30, 40, 50, 60, 90, 120, 180, 300, 600];
/** A video that was dropped on another page, on its way here. */
let brought = null;
export const bringFilm = (what) => { brought = what; };

const kept = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } };
const keep = (v) => { try { if (v) sessionStorage.setItem(DRAFT, JSON.stringify(v)); else sessionStorage.removeItem(DRAFT); } catch { /* a page without storage forgets on reload */ } };
const same = (a, b) => a?.kind === b?.kind && (a?.ref ?? a?.url ?? null) === (b?.ref ?? b?.url ?? null);

/** A number between a minus and a plus. next(value, way): the value beside it. Holding a button goes on. */
function stepper({ value, min, max, label, word, next = (v, way) => v + way, pick }) {
  const set = (v) => { value = Math.max(min, Math.min(max, v)); paint(); pick(value); };
  const number = el('strong', { role: 'spinbutton', tabindex: 0, 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max, onkeydown: (e) => { const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (way) { e.preventDefault(); set(next(value, way)); } } });
  const button = (way, name, text) => {
    let timer = 0; const stop = () => { clearTimeout(timer); timer = 0; }, go = (ms) => { timer = setTimeout(() => { if (!b.isConnected) return; set(next(value, way)); go(Math.max(60, ms * .8)); }, ms); };
    const b = el('button.icon-btn', { type: 'button', 'aria-label': text, onclick: () => set(next(value, way)), onpointerdown: () => go(450) }, icon(name)); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, stop); return b;
  };
  const less = button(-1, 'minus', t`${label} 줄이기`), more = button(1, 'plus', t`${label} 늘리기`);
  const paint = () => { number.textContent = word(value); number.setAttribute('aria-valuenow', value); number.setAttribute('aria-valuetext', word(value)); less.setAttribute('aria-disabled', String(value <= min)); more.setAttribute('aria-disabled', String(value >= max)); };
  paint(); return el('div.mine-step', { role: 'group', 'aria-label': label }, less, number, more);
}
const along = (list) => (v, way) => (way > 0 ? list.find((x) => x > v) ?? list.at(-1) : list.findLast((x) => x < v) ?? list[0]);

export function mount(root, ctx) {
  const { api, book } = ctx, id = ctx.route.params[0], old = id && id !== 'new' ? book.now.moves.find((m) => m.id === id) : null;
  if (id !== 'new' && !old) { location.replace('#/moves'); return () => {}; }
  const at = old ? old.id : 'new', home = old ? `#/moves/${old.id}` : '#/moves', saved = kept(), asked = readLink(ctx.route.query.link ?? '');
  const draft = saved?.at === at && !brought && (!asked || same(asked, saved.move.source)) ? saved : null;
  let alive = true, off = [], m = structuredClone(draft?.move ?? old ?? newMove()), named = Boolean(draft?.named ?? old), timed = Boolean(draft?.timed ?? old), file = null, url = null, sent = false, busy = false, chosen = Boolean(draft?.chosen ?? old);
  const lost = m.source?.kind === 'file' && !(old?.source?.kind === 'file' && old.source.bytes === m.source.bytes && old.source.type === m.source.type); // a page cannot keep a file over a reload
  const store = () => keep({ at, move: m, named, timed, chosen });
  const leave = () => { for (const fn of off.splice(0)) fn(); };
  const later = (fn) => off.push(fn);
  const forget = () => { if (url) URL.revokeObjectURL(url); url = file = null; };
  const back = () => el('a.icon-btn.move-back', { href: home }, icon('back'), old ? t`돌아가기` : t`모든 동작`);

  /** A source is chosen. The rest of what was set stays as it is. */
  function take({ link = null, file: next = null, none = false }) {
    if (busy) return;
    if (next && next.size > BIG) return first(t`2GB보다 큰 영상은 넣을 수 없어요. 짧게 잘라서 넣어 보세요.`);
    if (next && !next.size) return first(t`이 영상 파일은 재생할 수 없어요.`);
    const source = none ? null : link ?? { kind: 'file', type: /^video\/[\w.+-]{2,40}$/.test(next.type) ? next.type : 'video/mp4', bytes: next.size };
    forget(); sent = false; chosen = true; if (next || !same(source, m.source)) m.learned = null;
    if (next) { file = next.slice(0, next.size, source.type.replace('quicktime', 'mp4')); url = URL.createObjectURL(file); } // Chrome plays what a Mac records, but only under the name of the other wrapper
    m.source = source; if (!named) m.name = next ? cleanName(next.name, { file: true }) : '';
    store(); second();
  }

  // ---- which video ----
  function first(trouble = '') {
    leave(); const before = chosen; chosen = false; let figure = null, on = true;
    const field = el('input', { type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', maxlength: 3999, 'aria-label': t`영상 링크`, placeholder: t`유튜브, 쇼츠, 릴스 링크`, oninput: () => { paint(); const link = readLink(field.value); if (link && performance.now() - pasted < 200) take({ link }); } }); let pasted = -1e9; field.addEventListener('paste', () => { pasted = performance.now(); });
    const go = el('button.btn.main', { type: 'submit' }), wrong = el('p.mine-wrong', { role: 'alert', text: trouble });
    const paint = () => { const word = field.value.trim() ? t`넣기` : t`붙여넣기`; if (go.textContent !== word) go.textContent = word; wrong.textContent = ''; };
    paint(); wrong.textContent = trouble;
    async function send(e) {
      e.preventDefault(); let text = field.value.trim();
      if (!text) { try { text = (await navigator.clipboard.readText()).trim(); } catch { if (alive) { field.focus(); wrong.textContent = /Mac/.test(navigator.platform) ? t`여기를 누르고 ⌘V로 붙여 넣어 주세요.` : t`여기를 누르고 Ctrl+V로 붙여 넣어 주세요.`; } return; } if (!alive || !on) return; field.value = text.slice(0, 400); paint(); }
      const link = readLink(text); if (link) return take({ link });
      field.focus(); wrong.textContent = text ? t`영상 주소가 아니에요. 영상의 공유 버튼에서 링크를 복사해 주세요.` : t`복사한 링크가 없어요. 영상의 공유 버튼에서 링크를 복사해 주세요.`;
    }
    const input = el('input', { type: 'file', accept: 'video/*,.mkv', hidden: true, onchange: () => { if (input.files[0]) take({ file: input.files[0] }); } });
    const canvas = el('canvas', { 'aria-hidden': 'true' }), run = el('i'), cancel = el('button.btn.bare', { type: 'button', onclick: () => { chosen = true; store(); second(); } }, t`그대로 두기`);
    root.replaceChildren(el('section.mine-first', {}, el('div.mine-words', {}, back(), el('h1', { text: t`어떤 영상을 따라 할까요?` }), el('form.mine-link', { onsubmit: send }, field, go), wrong,
      el('div.row', {}, el('button.btn', { type: 'button', onclick: () => input.click() }, t`영상 파일 고르기`), el('button.btn.bare', { type: 'button', onclick: () => take({ none: true }) }, t`영상 없이 만들기`), before ? cancel : null, input)),
    el('div.mine-screen', { 'aria-hidden': 'true' }, canvas, el('span', {}, run))));
    void showFigureWhenSized(canvas, { move: { ...MOVES.arm_raise, view: { az: 22, el: 6 } }, pad: [.12, .1, .12, .14] }).then((f) => { if (!f || !alive || !on) { f?.free(); return; } figure = f; f.on('frame', ({ time }) => { run.style.left = `${(time / f.duration) * 100}%`; }); f.play(); });
    later(() => { on = false; figure?.free(); }); if (!trouble) queueMicrotask(() => field.focus({ preventScroll: true }));
  }

  // ---- the movement ----
  function second() {
    leave(); const { source } = m, film = source?.kind === 'file' || source?.kind === 'youtube'; let shown = null, line = null, person = null;
    const host = el('div.mine-film'), canvas = source ? null : el('canvas.move-stage', { 'aria-hidden': 'true' }), changed = () => store();
    // the name
    const wrong = el('p.mine-wrong', { role: 'alert' }), name = el('input.mine-name', { type: 'text', maxlength: MOST.name, value: m.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': t`동작 이름`, placeholder: t`동작 이름`, oninput: () => { m.name = name.value; named = Boolean(name.value.trim()); wrong.textContent = ''; changed(); } });
    // how much
    const amount = el('div.mine-amount'), does = [['time', t`시간으로`], ['count', t`횟수로`]].map(([v, text]) => el('button.chip', { type: 'button', 'data-does': v, onclick: () => { m.does = v; changed(); paintAmount(); } }, text));
    function paintAmount() {
      for (const b of does) b.setAttribute('aria-pressed', String(b.dataset.does === m.does));
      amount.replaceChildren(m.does === 'time' ? stepper({ value: m.sec, min: 5, max: 900, label: t`운동 시간`, word: howLong, next: along(TIMES), pick: (v) => { m.sec = v; timed = true; changed(); } }) : stepper({ value: m.reps, min: 1, max: 200, label: t`운동 횟수`, word: (v) => t`${v}번`, pick: (v) => { m.reps = v; changed(); } }));
    }
    // where
    const places = Object.entries(PLACES).map(([p, word]) => { const pic = thumb(placeFigure(p), { trace: false, pad: p === 'mat' ? [.04, .2, .04, .1] : [.05, .06, .05, .07] }); later(() => pic.free()); return el('button.mine-place', { type: 'button', 'data-place': p, onclick: () => { m.place = p; changed(); paintPlace(); } }, pic.canvas, el('span', { text: t(word) })); });
    function paintPlace() { for (const b of places) b.setAttribute('aria-pressed', String(b.dataset.place === m.place)); person?.set({ move: placeFigure(m.place) }); }

    // the video
    const part = { start: source?.start ?? 0, end: source?.end ?? null }, span = el('span.mine-span'), whole = el('button.btn.bare', { type: 'button', onclick: () => line.whole() }, t`전체`);
    function paintPart() {
      const cut = part.start > 0 || part.end !== null; whole.hidden = !cut; span.textContent = !cut ? '' : part.end === null ? t`${clock(part.start)}부터` : t`${clock(part.start)}부터 ${clock(part.end)}까지`;
    }
    /** The part that is chosen is also how long the movement takes, until the person says otherwise. */
    const cut = ({ start, end }) => { source.start = start; if (end === null) delete source.end; else source.end = end; if (!timed && end !== null && end - start >= 10) { m.sec = Math.max(5, Math.min(900, Math.round((end - start) / (source.rate ?? 1)))); paintAmount(); } paintPart(); changed(); };
    const rates = RATES.map((r) => el('button.chip', { type: 'button', 'data-rate': r, 'aria-label': t`속도 ${r}배`, onclick: () => { if (r === 1) delete source.rate; else source.rate = r; shown?.player?.rate(r); paintRate(); changed(); } }, `${r}×`)), paintRate = () => { for (const b of rates) b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === (source.rate ?? 1))); };
    const mark = (which) => { if (!line.mark(which)) ctx.toast(which === 'end' ? t`시작한 뒤 1초는 지나야 해요.` : t`영상이 거의 끝난 자리예요.`); };
    const tools = film ? el('div.mine-cut', {}, el('button.btn', { type: 'button', onclick: () => mark('start') }, t`여기부터`), el('button.btn', { type: 'button', onclick: () => mark('end') }, t`여기까지`), span, whole, el('div.mine-rates', { role: 'group', 'aria-label': t`영상 속도` }, rates)) : null;
    const about = !source ? null : source.kind === 'file' ? t`앱이 영상을 한 벌 복사해 둬요. 원래 파일은 그대로예요.` : source.kind === 'youtube' ? t`영상은 유튜브에서 바로 틀고, 복사해 두지 않아요.` : t`링크만 적어 두고, 영상은 복사해 두지 않아요.`;
    const other = el('button.btn.bare', { type: 'button', onclick: () => first() }, source ? t`다른 영상` : t`영상 넣기`);

    // the rest
    const areas = el('p.mine-areas'), body = el('div.mine-body'), rest = el('div.mine-row', {}, el('span', { text: t`세트 사이 쉬기` }), stepper({ value: m.restSec, min: 0, max: 600, label: t`쉬는 시간`, word: (v) => (v ? howLong(v) : t`없이`), next: along(RESTS), pick: (v) => { m.restSec = v; changed(); } }));
    const paintAreas = () => { areas.textContent = m.areas.length ? m.areas.map((a) => t(AREAS[a])).join(', ') : t`쓰는 곳을 눌러 보세요`; areas.toggleAttribute('data-on', m.areas.length > 0); };
    const side = el('button.switch', { type: 'button', role: 'switch', 'aria-label': t`한쪽씩 하기`, onclick: () => { m.sides = m.sides === 'each' ? 'none' : 'each'; side.setAttribute('aria-checked', String(m.sides === 'each')); changed(); } }, el('i')); side.setAttribute('aria-checked', String(m.sides === 'each'));
    let picker = null; const more = el('details.mine-more', { ontoggle: () => { if (!more.open || picker) return; picker = bodyPicker(body, { picked: m.areas, tap: (a) => { m.areas = m.areas.includes(a) ? m.areas.filter((x) => x !== a) : [...m.areas, a]; picker.set({ picked: m.areas }); paintAreas(); changed(); }, pad: [.05, .03, .05, .12] }); later(() => picker.free()); more.scrollIntoView({ block: 'nearest' }); } }, el('summary', {}, t`더 정하기`, icon('next', 16)),
      el('div.mine-row', {}, el('span', { text: t`세트` }), stepper({ value: m.sets, min: 1, max: 10, label: t`세트`, word: (v) => t`${v}세트`, pick: (v) => { m.sets = v; rest.hidden = v < 2; changed(); } })), rest, el('div.mine-row', {}, el('span', { text: t`한쪽씩 하기` }), side),
      el('div.mine-where', {}, body, areas), el('textarea.field', { rows: 2, maxlength: MOST.note, 'aria-label': t`메모`, placeholder: t`기억해 둘 것`, value: m.note, oninput: (e) => { m.note = e.target.value.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''); changed(); } }));
    rest.hidden = m.sets < 2;

    // keeping it
    const go = el('button.btn.big.main', { type: 'submit' }, old ? t`저장` : t`동작 만들기`), going = el('div.mine-going', { role: 'status' }), alone = !old && !book.now.moves.length;
    const lock = (on) => { for (const x of [page.firstChild, ...page.lastChild.children]) if (x !== going) x.inert = on; };
    async function save(e) {
      e.preventDefault(); if (busy) return; const say = (text) => { wrong.textContent = text; wrong.scrollIntoView({ block: 'nearest' }); };
      m.name = name.value.trim(); if (!m.name) { say(t`이름을 적어 주세요.`); name.focus(); return; }
      if (!old && book.now.moves.length >= MOST.moves) { say(t`동작은 ${MOST.moves}개까지 넣을 수 있어요. 안 쓰는 것을 먼저 지워 주세요.`); return; }
      if (source?.kind === 'file' && file && shown?.player?.now.duration == null) { say(t`영상이 열릴 때까지 잠깐만 기다려 주세요.`); return; }
      const move = structuredClone(m); if (!checkMove(move)) { say(t`저장하지 못했어요. 적은 내용을 다시 봐 주세요.`); return; }
      busy = true; shown?.player?.pause(); const stay = (ev) => ev.preventDefault(); addEventListener('beforeunload', stay); lock(true); let done = false;
      try {
        if (move.source?.kind === 'file' && (file || !same(move.source, old?.source) || move.source.start !== old.source.start || move.source.end !== old.source.end)) {
          going.replaceChildren(el('span', {}, el('i')), t`영상을 넣고 있어요. 이 화면을 닫지 말아 주세요.`); going.scrollIntoView({ block: 'nearest' });
          const picture = await stillOf(url ?? api.moveFile(m.id, 'video'), (part.start ?? 0) + Math.min(30, ((part.end ?? shown?.player?.now.duration ?? 2) - (part.start ?? 0)) / 2));
          if (file && !sent) { await api.saveMoveFile(m.id, 'video', file); sent = true; }
          if (picture) await api.saveMoveFile(m.id, 'picture', picture).catch(() => {}); // without it the figure of the place stands there
        }
        done = await book.change({ do: 'move', move }); if (!done && alive) say(t`저장하지 못했어요. 한 번 더 눌러 주세요.`);
      } catch (err) { if (alive) say(err.message); else ctx.toast(err.message, 'warn', 7000); }
      busy = false; removeEventListener('beforeunload', stay); going.replaceChildren(); lock(false); if (!done) { if (alive) go.focus(); return; }
      keep(null); if (alive) location.replace(`#/moves/${move.id}`); else ctx.toast(t`동작을 넣었어요`);
    }

    const page = el('section.mine', {},
      el('div.mine-show', {}, el('div.mine-frame', {}, canvas ?? host), el('div.mine-under', {})),
      el('form.mine-side', { onsubmit: save }, back(), el('h1', { text: old ? t`동작 고치기` : t`어떤 동작이에요?` }), name, wrong,
        el('div.chips.mine-does', { role: 'group', 'aria-label': t`얼마나 해요?` }, does), amount, el('div.mine-places', { role: 'group', 'aria-label': t`어디서 해요?` }, places), more, el('div.mine-go', {}, go), going,
        alone ? el('p.mine-care', { text: t`앱이 확인한 동작이 아니에요. 아프면 멈추고, 걱정되면 전문가에게 먼저 물어보세요.` }) : null));
    root.replaceChildren(page); const under = page.querySelector('.mine-under'); paintAmount(); paintPlace(); paintAreas();
    if (!source) void showFigureWhenSized(canvas, { move: placeFigure(m.place), line: true, lineFrom: 20, friendly: 'page', pad: [.1, .09, .1, .08] }).then((f) => { if (!f || !page.isConnected) { f?.free(); return; } person = f; f.poke(24); later(() => f.free()); if (m.place !== 'stand') paintPlace(); });
    else {
      let heard = false;
      shown = showFilm(host, source, { ctx, file: source.kind === 'file' ? url ?? api.moveFile(m.id, 'video') : null, roam: true, onChange(now) {
        if (now.trouble === 'file' && file) { m.source = structuredClone(old?.source ?? null); m.learned = old?.learned ?? null; chosen = Boolean(old); queueMicrotask(() => { if (alive) { forget(); first(t`이 영상 파일은 재생할 수 없어요. 다른 파일을 골라 주세요.`); } }); return; }
        if (now.tall && source.kind === 'youtube' && !source.tall) source.tall = true;
        if (!heard && now.title && !named && source.kind === 'youtube') { heard = true; m.name = name.value = cleanName(now.title); changed(); }
      } }); later(() => shown.free());
      if (film) { line = filmLine(shown, { part, edit: cut }); later(() => line.free()); under.append(line.box, tools); paintPart(); paintRate(); }
    }
    under.append(el('div.mine-about', {}, about ? el('p', { text: about }) : null, other));
    if (!old || !starting) queueMicrotask(() => (source?.kind === 'youtube' && ctx.config.youtube !== true ? host.querySelector('.btn') : name)?.focus({ preventScroll: true })); // after the page itself has taken the focus
    later(() => { line = null; });
    toggle = () => shown?.toggle();
  }

  let toggle = () => {}, starting = true;
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || busy) return;
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); ctx.navigate(home); } else if (e.key === ' ' && !e.repeat && !e.target.closest('button,a,input,textarea,summary,[role=slider],[role=spinbutton]')) { e.preventDefault(); toggle(); }
  };
  document.addEventListener('keydown', onKey);
  const uncatch = catchFilms({ take, toast: ctx.toast });
  const what = brought; brought = null;
  if (what) take(what); else if (asked && !same(asked, m.source)) take({ link: asked }); else if (lost && !file) { m.source = null; chosen = false; first(t`적은 내용은 그대로 있어요. 영상 파일만 다시 골라 주세요.`); } else if (chosen) second(); else first();
  starting = false;
  return () => { alive = false; document.removeEventListener('keydown', onKey); uncatch(); leave(); if (!busy) forget(); };
}
