// The first screen: what is today, the figure that does it, and one button.
import { dayOf, nextPlanned, nextToday } from '../shared/calendar.mjs';
import { EXERCISE } from '../shared/exercises.mjs';
import { t } from '../shared/i18n.mjs';
import { dayLabel, el } from '../web/js/lib.js';
import { markOf, signs } from './art.mjs';
import { isEmpty, nameOf } from './days.mjs';
import { planFor } from './plans.mjs';
import { minutesOf, visitOf } from './run.mjs';
import { agoText, button, heading, longDay, repaint, row, sheet, timeText } from './screen.mjs';
import { figureOf, pictures, stage } from './stage.mjs';

const RESTS = ['rest', 'stop', 'ask'];

export function mount(host, ctx, entry) {
  const { notebook, tabs } = ctx, canvas = el('canvas.now-figure', { 'aria-hidden': 'true' }), body = el('div.now-words'), bar = el('div.now-bar'), figure = stage(canvas, { line: true, pad: [.06, .13, .06, .09], lineFrom: 0, friendly: 'home' }), pics = pictures(); let shown = '', sign = '';
  host.replaceChildren(el('section.now', {}, bar, canvas, body));

  /** Everything the screen says, as plain data: when nothing of it changed, nothing is drawn. */
  function model() {
    const date = ctx.today(), { book, visits } = notebook, day = dayOf({ book, sessions: visits, date, today: date }), left = ctx.run.kept, open = nextToday(day), auto = notebook.auto(date);
    if (left) return { kind: 'left', name: left.steps[Math.min(left.at, left.steps.length - 1)].name, at: Math.min(left.at + 1, left.steps.length), of: left.steps.length, items: left.steps };
    if (RESTS.includes(auto.level)) return { kind: auto.level === 'ask' ? 'ask' : 'rest', why: auto.why[0] ?? '오늘은 몸을 쉬게 해 주세요.', items: [] };
    const did = day.state === 'done' || day.state === 'part' || day.extra.length > 0, coming = nextPlanned(book, date), off = !open && !did && entry.state.wish !== date && Boolean(day.plans.length || coming), routine = open?.routine ?? 'auto', next = off ? coming : null; // days are chosen, and this is none of them
    return {
      kind: 'plan', key: open?.key ?? null, routine, name: routine === 'auto' ? '' : book.routines.find((r) => r.id === routine)?.name ?? '', light: auto.level === 'light', why: auto.level === 'light' ? auto.why[0] ?? '평소보다 가볍게 해요.' : '', did: did && !open, off, next: next?.date ?? null,
      time: open?.time ?? null, cue: open?.cue ?? '', items: off ? [] : planFor(notebook, date, routine).items, more: day.plans.filter((p) => p.state === 'open' && p !== open).map((p) => ({ key: p.key, routine: p.routine, time: p.time, empty: isEmpty(book, p.routine) })),
    };
  }
  const placeOf = (x) => { const e = EXERCISE[x.id] ?? x; return { id: x.id, own: e.own, place: e.place, name: e.name ?? x.id }; };
  function show(i, m) {
    const x = m.items[i]; entry.state.at = i; figure.show(x ? figureOf(placeOf(x)) : 'breath_seated', x && (EXERCISE[x.id]?.sides === 'each') ? 'right' : null);
    for (const [k, b] of [...body.querySelectorAll('.strip button')].entries()) b.setAttribute('aria-pressed', String(k === i));
  }
  function strip(m) {
    return el('div.strip', { role: 'group', 'aria-label': t`오늘 할 동작`, 'data-scroll': 'strip' }, m.items.map((x, i) => { const e = placeOf(x), name = t(e.name); return el('button', { type: 'button', 'data-k': `${i}${x.id}`, onclick: () => show(i, m) }, pics.of({ ...e, id: e.id }), el('span', { text: name })); }));
  }
  const start = (args, kind = 'main', label = t`시작`) => button(label, () => tabs.open('visit', args), `big ${kind}`.trim(), { 'data-start': true });

  const fill = (id) => { tabs.go('days'); tabs.open('routine', { id }); };

  function words(m) {
    if (m.kind === 'left') return [heading(t`하던 운동이 있어요`), el('p.sub', { text: `${t(m.name)}, ${m.at} / ${m.of}` }), start({ resume: true }, 'main', t`이어서 하기`), button(t`여기서 끝내기`, finish, 'bare')];
    if (m.kind === 'ask') return [heading(t`먼저 의사에게 물어보세요`), el('p.sub', { text: t`맥에서 답하면 여기에도 운동이 나와요.` }), button(t`운동 보기`, () => tabs.go('library'), 'big')];
    if (m.kind === 'rest') return [heading(t`오늘은 쉬어요`), el('p.sub', { text: t(m.why) }), button(t`숨만 고르기`, () => { tabs.go('library'); tabs.open('move', { id: 'breath_lying' }); }, 'big')];
    if (m.off) return [heading(t`오늘은 쉬는 날이에요`), el('p.sub', { text: m.next ? t`다음은 ${longDay(m.next)}이에요.` : '' }), button(t`그래도 하기`, () => { entry.state.wish = ctx.today(); paint(); body.querySelector('[data-start]')?.focus({ preventScroll: true }); }, 'big')];
    const title = m.did ? t`오늘 운동했어요` : m.name || (m.light ? t`오늘은 가볍게` : t`오늘 운동`), about = m.items.length ? t`동작 ${m.items.length}가지, ${t`${minutesOf(m.items)}분`}` : m.routine === 'auto' ? t`맥에서 빼 둔 동작을 다시 넣어 주세요.` : t`아직 넣은 동작이 없어요`;
    const sub = m.did ? t`한 번 더 해도 되고, 쉬어도 돼요.` : [m.time && timeText(m.time), m.cue, m.light ? t(m.why) : about].filter(Boolean).join(m.light ? ' ' : ', ');
    const args = { key: m.key, routine: m.routine };
    return [heading(title), el('p.sub', { text: sub }), m.items.length ? strip(m) : null,
      m.items.length ? start(args, m.did ? '' : 'main', m.did ? t`한 번 더` : t`시작`) : m.routine === 'auto' ? button(t`운동 보기`, () => tabs.go('library'), 'big') : button(t`동작 넣기`, () => fill(m.routine), 'big main'),
      ...m.more.map((p) => row({ before: markOf(notebook.book, p.routine), name: nameOf(notebook.book, p.routine), sub: p.time ? timeText(p.time) : '', after: el('span.go', {}, p.empty ? t`동작 넣기` : t`시작`), 'data-k': p.key }, () => p.empty ? fill(p.routine) : tabs.open('visit', { key: p.key, routine: p.routine })))];
  }
  async function finish() {
    const yes = await sheet({ title: t`여기서 끝낼까요?`, text: visitOf(ctx.run.kept) ? t`지금까지 한 만큼 기록해요.` : t`아직 한 동작이 없어서 기록은 남지 않아요.`, buttons: [[t`끝내기`, true, 'main']] });
    if (yes) { ctx.run.close(); paint(); }
  }
  function paintBar() {
    const mac = ctx.mac(), key = JSON.stringify([mac.known, mac.online, notebook.at && agoText(notebook.at), notebook.nick, ctx.today(), ctx.mayInstall()]); if (key === sign) return; sign = key;
    const text = mac.online ? t`연결됨` : notebook.at ? t`${agoText(notebook.at)} 맞춤` : t`연결 안 됨`;
    repaint(bar, el('span.hello', { text: notebook.nick ? t`${notebook.nick}님, 반가워요` : dayLabel(ctx.today()) }), mac.known ? el('button.mac-sign', { type: 'button', 'data-k': 'mac', 'data-online': mac.online, 'aria-label': mac.online ? t`맥과 연결됐어요` : t`맥과 떨어져 있어요. ${text}`, onclick: () => tabs.go('mac') }, signs.mac(), text)
      : ctx.mayInstall() ? el('button.mac-sign', { type: 'button', 'data-k': 'mac', onclick: ctx.install }, signs.add(), t`홈 화면에 추가`) : null);
  }
  function paint() {
    paintBar(); const m = model(), key = JSON.stringify(m); if (key === shown) return; const fresh = !shown; shown = key;
    repaint(body, ...words(m)); show(Math.min(entry.state.at ?? 0, Math.max(0, m.items.length - 1)), m); if (fresh) host.scrollTop = 0;
  }
  paint(); const clock = setInterval(paint, 20_000);
  return { paint, free() { clearInterval(clock); figure.free(); pics.free(); } };
}
