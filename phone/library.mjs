// The movements: the app's own and the ones a person put in, one of them by itself, and choosing some for a routine.
import { MOST, change, newMove, routinesOf } from '../shared/book.mjs';
import { EXERCISE, EXERCISES, GEAR, PLACES } from '../shared/exercises.mjs';
import { t } from '../shared/i18n.mjs';
import { pageOf, readLink } from '../shared/source.mjs';
import { askYoutube, createPlayer, linkCard, TROUBLE } from '../web/js/player.js';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { markOf, signs } from './art.mjs';
import { amountText, button, heading, repaint, round, sheet, siteText, stepper, toast, topBar } from './screen.mjs';
import { figureOf, pictures, stage } from './stage.mjs';

const chips = (s, paint) => el('div.chips', { role: 'group', 'aria-label': t`동작 고르기` }, [[null, '전체'], ...Object.entries(PLACES)].map(([id, name]) => el('button.chip', { type: 'button', 'data-k': `place${id}`, 'aria-pressed': String((s.place ?? null) === id), onclick: () => { s.place = id; paint(); } }, t(name))));
const mine = (ctx) => ctx.notebook.book.moves.map((m) => EXERCISE[m.id]).filter(Boolean);
function tile(pics, e, onclick, more = null) {
  return el('button.tile', { type: 'button', 'data-k': e.id, onclick }, el('span.tile-pic', {}, pics.of(e), e.own && e.source ? el('span.tile-play', {}, icon('play', 18)) : null, more), el('strong', { text: t(e.name) }));
}

export function library(host, ctx, entry) {
  const s = entry.state, pics = pictures(), { tabs } = ctx; let shown = '';
  function paint() {
    const own = mine(ctx).filter((e) => !s.place || e.place === s.place), all = EXERCISES.filter((e) => !s.place || e.place === s.place), key = JSON.stringify([s.place, own.map((e) => [e.id, e.name, e.place])]); if (key === shown) return; shown = key;
    const open = (e) => () => tabs.open('move', { id: e.id });
    repaint(host, el('section.library', {}, heading(t`운동`), chips(s, paint), own.length ? el('h2', { text: t`내가 넣은 동작` }) : null,
      el('div.tiles', {}, el('button.tile.tile-add', { type: 'button', 'data-k': 'add', onclick: () => tabs.open('own', {}) }, el('span.tile-pic', {}, signs.plus()), el('strong', { text: t`내 영상 넣기` }), own.length ? null : el('small', { text: t`유튜브, 쇼츠, 릴스` })), own.map((e) => tile(pics, e, open(e))), own.length ? null : all.map((e) => tile(pics, e, open(e)))),
      own.length ? [el('h2', { text: t`앱에 있는 동작` }), el('div.tiles', {}, all.map((e) => tile(pics, e, open(e))))] : null));
  }
  paint(); return { paint, free() { pics.free(); } };
}

/** args: { add(id) → false when it is full, count() }. Every press puts one in; the screen stays for the next. */
export function pick(host, ctx, entry) {
  const s = entry.state, pics = pictures(), { args } = entry; s.taken ??= {};
  function paint() {
    const list = [...mine(ctx), ...EXERCISES].filter((e) => !s.place || e.place === s.place);
    repaint(host, el('section.library', {}, topBar(ctx), heading(t`동작을 골라 주세요`), chips(s, paint), el('div.tiles', {}, list.map((e) => { const n = s.taken[e.id]; const x = tile(pics, e, () => { if (args.add(e.id)) { s.taken[e.id] = (n ?? 0) + 1; paint(); } }, n ? el('span.tile-count', { text: n }) : null); x.setAttribute('aria-label', n ? t`${t(e.name)}, ${n}번 넣었어요` : t(e.name)); return x; })),
      el('div.stick', {}, button(t`다 골랐어요`, () => void ctx.tabs.back(), 'big main'))));
  }
  paint(); return { paint() {}, free() { pics.free(); } };
}

/** The video of a movement in its frame, or a figure where there is none to show. Returns what ends it. */
function show(host, ctx, e, { title = null } = {}) {
  const film = ctx.film(e.source), source = film ?? e.source, canvas = el('canvas.move-figure', { 'aria-hidden': 'true' }), figure = () => { host.replaceChildren(canvas); const s = stage(canvas, { line: !e.own, friendly: 'page' }); s.show(figureOf(e), e.sides === 'each' ? 'right' : null); return () => s.free(); };
  if (!film) {
    if (source?.kind === 'link') { host.replaceChildren(linkCard(source, { site: siteText(source), open: ctx.openLink })); return () => {}; }
    if (source?.kind !== 'youtube') return figure();
    if (!navigator.onLine) { const end = figure(); host.append(el('p.sub', { text: t(TROUBLE.offline) })); return end; }
  }
  let player = null; const play = () => {
    const pl = el('div.pl', source.tall ? { 'data-tall': true } : {}), note = el('p.sub', { role: 'status' }), sound = button(t`소리 켜기`, () => { quiet = !quiet; player.mute(quiet); sound.textContent = quiet ? t`소리 켜기` : t`소리 끄기`; }, 'bare small'); let quiet = true; host.replaceChildren(pl, el('div.pl-under', {}, note, sound));
    player = createPlayer(pl, source, { file: film?.file, onChange: (n) => { pl.toggleAttribute('data-tall', n.tall); if (film?.title ?? n.title) title?.(film?.title ?? n.title); note.textContent = n.state === 'trouble' ? t(TROUBLE[n.trouble] ?? TROUBLE.offline) : n.state === 'tap' ? t`영상을 한 번 눌러 주세요` : ''; } });
    if (!title || film) player.play();
  };
  if (film || ctx.config.youtube) play(); else host.replaceChildren(askYoutube(source, { yes: () => { ctx.set('youtube', true); play(); }, open: ctx.openLink }));
  return () => player?.free();
}

/** One movement by itself. */
export function move(host, ctx, entry) {
  const { id } = entry.args, { notebook, tabs } = ctx; let end = () => {}, shown = '';
  async function into() {
    const routines = routinesOf(notebook.book), to = await sheet({ title: t`어느 루틴에 넣을까요?`, rows: [...routines.map((r) => ({ value: r.id, name: r.name, sub: t`동작 ${r.items.length}가지`, before: markOf(notebook.book, r.id) })), { value: 'new', name: t`새 루틴 만들기`, before: signs.plus() }] });
    if (to === 'new') { tabs.go('days'); tabs.open('routine', { id: 'new', add: id }); return; } const r = routines.find((x) => x.id === to); if (!r) return;
    toast(r.items.length < MOST.items && notebook.act({ do: 'routine', routine: { ...r, items: [...r.items, { id }] } }) ? t`${r.name}에 넣었어요` : t`${MOST.items}가지까지 넣을 수 있어요`);
  }
  async function remove(e) {
    const used = notebook.book.routines.filter((r) => r.items.some((x) => x.id === id)).length;
    if (!(await sheet({ title: t`이 동작을 지울까요?`, text: [used ? t`루틴 ${used}개에서도 빠져요.` : '', e.source?.kind === 'file' ? t`맥에 넣은 영상도 지워져요.` : ''].filter(Boolean).join(' '), buttons: [[t`지우기`, true, 'main']] }))) return;
    notebook.act({ do: 'move-out', id }); void tabs.back();
  }
  function paint() {
    const e = EXERCISE[id]; if (!e) { if (shown) queueMicrotask(() => void tabs.back()); return; } const key = JSON.stringify(e); if (key === shown) return; shown = key; end();
    const frame = el('div.move-show'), amount = [e.sides === 'each' ? t`한쪽씩 ${amountText(e)}` : amountText(e), e.sets > 1 && t`${e.sets}세트`, e.gear.map((g) => t(GEAR[g])).join(', ')].filter(Boolean).join(', ');
    repaint(host, el('section.move', {}, topBar(ctx), frame, heading(t(e.name)), el('p.sub', { text: amount }), e.source?.kind === 'file' ? el('p.sub', { text: t`이 영상은 맥에 있어요.` }) : null,
      el('div.move-do', {}, button(t`해보기`, () => tabs.open('visit', { only: id }), 'big main'), button(t`루틴에 넣기`, () => void into(), 'big')),
      e.own ? null : el('ul.how', {}, e.how.map((x) => el('li', { text: t(x) })), el('li.dont', {}, icon('wrong', 20), t(e.dont)), e.stop && el('li.dont', {}, icon('stop', 18), t(e.stop))),
      e.own ? el('div.move-more', {}, pageOf(e.source) && button(t`원본 보기`, () => ctx.openLink(pageOf(e.source)), 'bare'), button(t`고치기`, () => tabs.open('own', { id }), 'bare'), button(t`지우기`, () => void remove(e), 'bare')) : null));
    end = show(frame, ctx, e);
  }
  paint(); if (!EXERCISE[id]) queueMicrotask(() => void tabs.back()); return { paint, free() { end(); } };
}

const clean = (title) => title.replace(/#\S+/g, '').replace(/\s*[|｜].*$/, '').replace(/\s+/g, ' ').trim().slice(0, MOST.name).trim();
/** args: { id } to change one, { link } for one that was shared to the app. Only the name and the amount are asked for. */
export function own(host, ctx, entry) {
  const { args, state: s } = entry, { notebook, tabs } = ctx, old = notebook.book.moves.find((m) => m.id === args.id) ?? null; let end = () => {};
  if (!s.move) { s.move = old ? { ...old } : newMove({ source: args.link ? readLink(args.link) : null }); s.was = JSON.stringify(s.move); s.none = Boolean(old); }
  const m = s.move, keep = () => { if (!old) ctx.draft({ page: 'own', args: {}, state: s }); };
  function take(text) { const source = readLink(text); if (!source) { toast(t`주소를 찾지 못했어요. 영상의 공유 버튼에서 링크를 복사해 보세요.`); return; } m.source = source; keep(); paint(); host.querySelector('[data-k="name"]')?.focus({ preventScroll: true }); }
  async function paste() { try { take(await ctx.paste()); } catch { host.querySelector('[data-k="link"]')?.focus(); toast(t`칸을 길게 눌러 붙여넣어 주세요`); } }
  function save() {
    m.name = m.name.trim(); if (!m.name) { toast(t`이름을 적어 주세요`); host.querySelector('[data-k="name"]')?.focus(); return false; }
    if (!change(notebook.book, { do: 'move', move: m }) || !notebook.act({ do: 'move', move: m })) { toast(t`저장하지 못했어요`); return false; } ctx.draft(null); return true;
  }
  function paint() {
    end(); end = () => {}; const back = topBar(ctx);
    if (!m.source && !s.none) {
      repaint(host, el('section.edit', {}, back, heading(t`어떤 영상이에요?`), el('p.sub', { text: t`유튜브, 쇼츠, 릴스, 틱톡 링크면 돼요.` }),
        el('input.field.name', { type: 'url', inputmode: 'url', 'data-k': 'link', placeholder: 'https://', 'aria-label': t`영상 링크`, autocomplete: 'off', oninput: (e) => { if (readLink(e.target.value)) take(e.target.value); } }),
        el('div.edit-end', {}, button([signs.link(), t`붙여넣기`], () => void paste(), 'big main'), button(t`영상 없이 만들기`, () => { s.none = true; paint(); }, 'bare')), el('p.sub', { text: t`폰에 있는 영상 파일은 맥에서 넣어 주세요.` })));
      return;
    }
    const frame = el('div.move-show'), amount = el('div.amount'), name = el('input.field.name', { type: 'text', maxlength: MOST.name, value: m.name, placeholder: t`이름, 예: 어깨 돌리기`, 'aria-label': t`동작 이름`, 'data-k': 'name', autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { m.name = e.target.value; s.typed = true; keep(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); } });
    const does = (id, label) => el('button.chip', { type: 'button', 'data-k': id, 'aria-pressed': String(m.does === id), onclick: () => { m.does = id; keep(); much(); } }, label);
    /** Only this part is built anew: a video that starts again with every press would be in the way. */
    const much = () => repaint(amount, el('div.chips', { role: 'group', 'aria-label': t`양` }, does('time', t`시간으로`), does('count', t`횟수로`)), m.does === 'count' ? stepper({ label: t`횟수`, k: 'reps', value: () => m.reps, text: (n) => t`${n}번`, step: (by) => { m.reps = Math.max(1, Math.min(200, m.reps + by)); keep(); } })
      : stepper({ label: t`운동 시간`, k: 'sec', value: () => m.sec, text: (n) => t`${n}초`, step: (by) => { m.sec = Math.max(5, Math.min(900, m.sec + by * (m.sec + by > 60 ? 15 : 5))); keep(); } }));
    much(); repaint(host, el('section.edit', {}, back, heading(old ? t`동작 고치기` : t`이름과 양을 정해 주세요`), m.source ? frame : null, name, amount,
      old ? null : el('p.sub', { text: t`앱이 확인한 동작이 아니에요. 아프면 멈추세요.` }), el('div.edit-end', {}, button(t`저장`, () => { if (!save()) return; if (old) void tabs.back({ ask: false }); else tabs.swap('move', { id: m.id }); }, 'big main'))));
    if (m.source) end = show(frame, ctx, { ...m, own: true }, { title: (x) => { if (s.typed || m.name) return; m.name = clean(x); name.value = m.name; keep(); } });
  }
  paint();
  return {
    async leave() {
      if (JSON.stringify(m) === s.was || (!old && !m.name.trim() && !m.source)) { ctx.draft(null); return true; }
      const x = await sheet({ title: t`바꾼 것을 저장할까요?`, buttons: [[t`저장`, 'save', 'main'], [t`버리기`, 'drop', '']] }); if (x === 'drop') { ctx.draft(null); return true; } return x === 'save' && save();
    },
    free() { end(); },
  };
}
