// A routine: its name and mark, its movements in order, and when it comes back. What was typed stays when the page is closed in the middle.
import { COLORS, MOST, newId, routinesOf } from '../shared/book.mjs';
import { EXERCISE } from '../shared/exercises.mjs';
import { t } from '../shared/i18n.mjs';
import { repeatActs, ruleOf } from '../shared/repeat.mjs';
import { el } from '../web/js/lib.js';
import { signs } from './art.mjs';
import { minutesOf } from './run.mjs';
import { button, heading, repaint, round, sheet, stepper, topBar, weekdayName } from './screen.mjs';
import { pictures } from './stage.mjs';

/** args: { id: 'new' | a routine, add: a movement to begin with }. */
export function mount(host, ctx, entry) {
  const { notebook, tabs } = ctx, { args, state: s } = entry, pics = pictures(), old = routinesOf(notebook.book).find((r) => r.id === args.id) ?? null, today = ctx.today(), { rule, more } = ruleOf(notebook.book, args.id, today); let drag = null;
  if (!old && args.id !== 'new' && !s.draft) queueMicrotask(() => tabs.back({ ask: false })); // it was deleted on the Mac meanwhile
  const first = () => ({ id: old?.id ?? newId('r'), name: old?.name ?? '', color: old?.color ?? routinesOf(notebook.book).length % COLORS, items: (old?.items ?? []).map((x) => ({ ...x })), kind: !rule ? 'none' : rule.every ? 'every' : 'days', days: rule?.days ?? [1, 3, 5], every: rule?.every ?? 2, time: rule?.time ?? '', cue: rule?.cue ?? '' });
  if (!s.draft) { s.draft = first(); s.was = JSON.stringify(s.draft); if (args.add) s.draft.items.push({ id: args.add }); }
  const d = s.draft, touched = () => JSON.stringify(d) !== s.was, keep = () => ctx.draft({ args: { id: args.id }, state: s });

  function save() {
    const name = d.name.trim(); if (!name) { ctx.toast(t`이름을 적어 주세요`); host.querySelector('input')?.focus(); return false; }
    if (!d.items.length) { ctx.toast(t`동작을 하나 이상 넣어 주세요`); return false; }
    const want = d.kind === 'none' || (d.kind === 'days' && !d.days.length) ? null : { ...(d.kind === 'every' ? { every: d.every } : { days: d.days }), time: d.time || null, cue: d.cue.trim() };
    const ok = notebook.act({ do: 'routine', routine: { id: d.id, name, color: d.color, items: d.items } }, ...repeatActs({ book: notebook.book, visits: notebook.visits, routine: d.id, rule: ruleOf(notebook.book, d.id, ctx.today()).rule, today: ctx.today(), want }));
    if (!ok) { ctx.toast(t`저장하지 못했어요`); return false; } ctx.draft(null); return true;
  }
  async function remove() {
    if (!(await sheet({ title: t`이 루틴을 지울까요?`, text: t`앞으로의 달력에서 빠져요. 지난 기록은 남아요.`, buttons: [[t`지우기`, true, 'main']] }))) return;
    notebook.act({ do: 'routine-out', id: d.id, date: ctx.today() }); ctx.draft(null); void tabs.back({ ask: false });
  }
  const pick = () => { keep(); tabs.open('pick', { add: (id) => { if (d.items.length < MOST.items) { d.items.push({ id }); keep(); return true; } ctx.toast(t`${MOST.items}가지까지 넣을 수 있어요`); return false; }, count: () => d.items.length }); };
  const go = (from, to) => { if (to < 0 || to >= d.items.length) return; d.items.splice(to, 0, ...d.items.splice(from, 1)); keep(); paint(); };

  function item(x, i) {
    const e = EXERCISE[x.id]; if (!e) return null; const name = t(e.name), grip = el('button.grip', { type: 'button', 'data-k': `grip${i}`, 'aria-label': t`${name} 옮기기, 위아래 화살표`, onkeydown: (ev) => { const by = { ArrowUp: -1, ArrowDown: 1 }[ev.key]; if (!by) return; ev.preventDefault(); if (i + by < 0 || i + by >= d.items.length) return; go(i, i + by); host.querySelector(`[data-k="grip${i + by}"]`)?.focus(); } }, signs.grip());
    const node = el('div.item', { 'data-i': i }, grip, el('span.item-words', {}, el('strong', { text: name }), stepper({ label: t`세트`, k: `set${i}`, value: () => x.sets ?? e.sets, text: (n) => t`${n}세트`, step: (by) => { x.sets = Math.max(1, Math.min(10, (x.sets ?? e.sets) + by)); keep(); sum(); } })), round('wrong', t`${name} 빼기`, () => { d.items.splice(i, 1); keep(); paint(); }));
    node.prepend(d.items.findIndex((y) => y.id === x.id) === i ? pics.of(e) : el('span.item-again')); // one canvas stands in one place
    grip.addEventListener('pointerdown', (ev) => { ev.preventDefault(); grip.setPointerCapture(ev.pointerId); drag = { node, at: i, y: ev.clientY }; node.toggleAttribute('data-drag', true); });
    grip.addEventListener('pointermove', (ev) => {
      if (!drag) return; const all = [...host.querySelectorAll('.item')], here = all.indexOf(drag.node), box = drag.node.offsetHeight + 8, by = ev.clientY - drag.y; drag.node.style.setProperty('--y', `${by}px`);
      const to = Math.abs(by) > box * .55 ? here + Math.sign(by) : here; if (to === here || !all[to]) return;
      d.items.splice(to, 0, ...d.items.splice(here, 1)); if (to > here) all[to].after(drag.node); else all[to].before(drag.node); drag.y += Math.sign(by) * box; drag.node.style.setProperty('--y', `${ev.clientY - drag.y}px`); try { grip.setPointerCapture(ev.pointerId); } catch { /* the finger is already up */ }
    });
    const drop = () => { if (!drag) return; drag = null; keep(); paint(); }; grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop); return node;
  }
  const total = el('p.sub'), sum = () => { total.textContent = d.items.length ? t`동작 ${d.items.length}가지, ${t`${minutesOf(d.items)}분`}` : t`동작을 골라 넣어요`; };
  const chip = (label, on, press, k, more = {}) => el('button.chip', { type: 'button', 'aria-pressed': String(on), 'data-k': k, onclick: () => { press(); keep(); paint(); }, ...more }, label);
  function paint() {
    if (drag) return; sum();
    const name = el('input.field.name', { type: 'text', maxlength: MOST.name, value: d.name, placeholder: t`이름, 예: 아침 운동`, 'aria-label': t`루틴 이름`, 'data-k': 'name', autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { d.name = e.target.value; keep(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); } });
    const week = Array.from({ length: 7 }, (_, i) => ((i + ctx.first - 1) % 7) + 1);
    repaint(host, el('section.edit', {}, topBar(ctx), heading(old ? t`루틴 고치기` : t`새 루틴`), name,
      el('div.marks', { role: 'group', 'aria-label': t`색` }, Array.from({ length: COLORS }, (_, i) => el('button', { type: 'button', 'data-k': `mark${i}`, 'aria-label': t`색 ${i + 1}`, 'aria-pressed': String(d.color === i), onclick: () => { d.color = i; keep(); paint(); } }, el('i.mark', { 'data-color': i, 'data-state': 'done' })))),
      el('h2', { text: t`동작` }), total, el('div.items', {}, d.items.map(item)), el('button.add', { type: 'button', 'data-k': 'add', onclick: pick }, signs.plus(), t`동작 넣기`),
      el('h2', { text: t`반복` }), el('div.chips', { role: 'group', 'aria-label': t`반복` }, chip(t`안 함`, d.kind === 'none', () => { d.kind = 'none'; }, 'none'), chip(t`요일마다`, d.kind === 'days', () => { d.kind = 'days'; }, 'days'), chip(t`며칠마다`, d.kind === 'every', () => { d.kind = 'every'; }, 'every')),
      d.kind === 'days' ? el('div.week', { role: 'group', 'aria-label': t`요일` }, week.map((n) => chip(weekdayName(n, 'narrow'), d.days.includes(n), () => { d.days = d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n]; }, `d${n}`, { 'aria-label': weekdayName(n, 'long') }))) : null,
      d.kind === 'every' ? stepper({ label: t`며칠마다`, k: 'every', value: () => d.every, text: (n) => (n === 1 ? t`매일` : t`${n}일마다`), step: (by) => { d.every = Math.max(1, Math.min(60, d.every + by)); keep(); } }) : null,
      d.kind !== 'none' ? el('div.when', {}, el('label', {}, el('span', { text: t`시각` }), el('input.field', { type: 'time', value: d.time, 'data-k': 'time', oninput: (e) => { d.time = e.target.value; keep(); } })), el('label', {}, el('span', { text: t`언제` }), el('input.field', { type: 'text', maxlength: MOST.cue, value: d.cue, placeholder: t`예: 아침 먹고`, 'data-k': 'cue', autocomplete: 'off', oninput: (e) => { d.cue = e.target.value; keep(); } }))) : null,
      more ? el('p.sub', { text: t`맥에서 정한 반복이 ${more}가지 더 있어요.` }) : null,
      el('div.edit-end', {}, button(t`저장`, () => { if (save()) void tabs.back({ ask: false }); }, 'big main'), old ? button(t`지우기`, () => void remove(), 'bare') : null)));
  }
  paint();
  return {
    async leave() {
      if (!touched()) { ctx.draft(null); return true; }
      const x = await sheet({ title: t`바꾼 것을 저장할까요?`, buttons: [[t`저장`, 'save', 'main'], [t`버리기`, 'drop', '']] });
      if (x === 'drop') { ctx.draft(null); return true; } return x === 'save' && save();
    },
    free() { pics.free(); },
  };
}
