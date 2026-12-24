// First screen: what is today, shown by the figure that does it, and one button to start.
import { dayOf, firstDay, nextPlanned, weekOf, weekday } from '../../../shared/calendar.mjs';
import { EXERCISE } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { DEFAULT_LENGTH, FOCUS, LENGTHS, askFirst, mayBeOld } from '../../../shared/plan.mjs';
import { feltToday, routinePlan, todaysPlan } from '../../../shared/today.mjs';
import { icon } from '../icons.js';
import { el, josa } from '../lib.js';
import { choices, dial, failed, figureOf, moveThumb, showFigureWhenSized } from '../parts.js';
import { colourOf, dayName, mark, nextText, routineName, timeText, weekText } from './plan.js';

const PLACE = { stand: '서서', sit: '앉아서', mat: '매트에서' };

export function mount(root, ctx) {
  const { api, config } = ctx; let alive = true, stage = null, thumbs = [], day = null, chosen = 0, held = false, data = null, asking = null, wish = null; // asking: the movement a question is about. wish: the plan picked by hand, 'auto' for the app's own
  const book = ctx.book, line = el('a.today-week', { href: '#/plan' }), canvas = el('canvas.today-stage', { 'aria-hidden': 'true' }), words = el('div.today-words'), strip = el('div.strip', { role: 'group', 'aria-label': t`오늘 할 동작` });
  const film = el('video', { playsinline: true, loop: true, preload: 'auto' }), frame = el('div.today-film', { 'aria-hidden': 'true', hidden: true }, film);
  film.muted = true; root.replaceChildren(el('section.today', {}, canvas, frame, line, words, strip));
  const onKey = (e) => { if (e.key === ' ' && !e.repeat && !/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); words.querySelector('[data-start]')?.click(); } };
  document.addEventListener('keydown', onKey);

  /** The large figure shows one movement; left alone it goes on to the next, like a preview of the whole visit. */
  function show(i, { poke = true } = {}) {
    const list = day.plan.exercises.length ? day.plan.exercises : [{ id: 'breath_lying' }]; chosen = (i + list.length) % list.length;
    for (const [k, b] of [...strip.children].entries()) { b.toggleAttribute('data-on', k === chosen && !asking); b.firstChild.setAttribute('aria-pressed', String(k === chosen && !asking)); b.style.setProperty('--done', '0'); }
    if (!stage) return;
    const e = EXERCISE[asking ?? list[chosen].id]; if (showOwn(e)) { stage.pause(); return; }
    stage.set({ move: figureOf(e) }); stage.seek(0); stage.play(); if (poke) stage.poke(chosen % 2 ? 24 : -24);
  }

  /** A video file of the person's own takes the figure's place, without sound: its part, or the first ten seconds of it. */
  let part = null;
  function showOwn(e) {
    const own = e?.own && e.source?.kind === 'file' && !broken.has(e.id); frame.hidden = !own; canvas.hidden = Boolean(own); part = null;
    if (!own) { film.pause(); return false; }
    const { start = 0, end = null, bytes } = e.source, src = `${api.moveFile(e.id, 'video')}?${bytes}`; part = { id: e.id, start: start ?? 0, end };
    if (film.getAttribute('src') !== src) film.src = src; else film.currentTime = part.start;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) void film.play().catch(() => {}); return true;
  }
  const broken = new Set(); film.addEventListener('loadedmetadata', () => { if (part?.start) film.currentTime = part.start; });
  film.addEventListener('error', () => { if (!part) return; broken.add(part.id); show(chosen); });
  film.addEventListener('timeupdate', () => {
    if (!part || !Number.isFinite(film.duration)) return; const long = Math.min(10, (part.end ?? film.duration) - part.start), now = film.currentTime - part.start; strip.children[chosen]?.style.setProperty('--done', String(Math.max(0, Math.min(1, now / long))));
    if (now < long - .3) return; if (!held && !asking && day.plan.exercises.length > 1) show(chosen + 1); else film.currentTime = part.start;
  });

  function paintStrip() {
    for (const x of thumbs) x.free();
    let before = null; thumbs = [];
    strip.replaceChildren(...day.plan.exercises.map((x, i) => {
      const e = EXERCISE[x.id], name = t(e.name), pic = moveThumb(e); thumbs.push(pic);
      const cell = el('div.strip-item', {}, el('button.strip-show', { type: 'button', title: name, onclick: () => { held = true; asking = null; show(i); }, ondblclick: () => ctx.navigate(`#/moves/${e.id}`) }, pic.node, el('span', { text: name })),
        day.routine ? null : el('button.strip-out', { type: 'button', 'aria-label': t`${name} 빼기`, title: t`빼기`, onclick: () => void out(e) }, icon('wrong', 16)));
      if (e.place && e.place !== before) { cell.dataset.place = e.place; cell.append(el('i.strip-place', { text: t(PLACE[e.place]) })); before = e.place; }
      return cell;
    }));
  }

  /** Takes a movement out for good; one button brings it back. */
  async function out(e) {
    const put = (list) => ctx.setConfig({ exercisesOff: list }), off = config.exercisesOff ?? [], name = t(e.name);
    await put([...off, e.id]); if (!alive) return;
    held = false; asking = null; plan_();
    ctx.toast(t`${name}${josa(name, '을', '를')} 뺐어요`, '', 7000, [t`다시 넣기`, async () => { await put((config.exercisesOff ?? []).filter((x) => x !== e.id)); if (alive) plan_(); }]);
  }

  /** Everything that was taken out comes back at once. */
  async function back(off) {
    const put = async (list) => { await ctx.setConfig({ exercisesOff: list }); if (alive) { held = false; asking = null; plan_(); } };
    await put([]); words.querySelector('[data-start]')?.focus({ preventScroll: true });
    ctx.toast(t`동작을 다시 넣었어요`, '', 7000, [t`되돌리기`, () => put(off)]);
  }

  /** A reason to see a doctor was named: the movements may be looked at, exercising waits for that answer. */
  function doctorFirst() {
    const on = async (asked) => { await ctx.setConfig({ safety: { ...config.safety, asked } }); if (!alive) return; if (asked === 'same') ctx.toast(t`평소보다 심해지면 멈추고 병원에 가세요.`); if (config.heightCm) plan_(); else ctx.navigate('#/start?page=care'); }; // the other questions were left out then
    words.replaceChildren(el('h1', { text: t`먼저 의사에게 물어보세요` }), el('p.sub', { text: t`동작을 구경하는 건 언제든 괜찮아요.` }), choices([[true, t`병원에 물어봤어요`], ...(mayBeOld(config) ? [['same', t`오래전부터 그대로예요`]] : []), ['look', t`운동 보기`]], (v) => { if (v === 'look') ctx.navigate('#/moves'); else void on(v); }));
  }

  /** This week in one line: seven days, each with the shape of how it went. */
  function paintWeek() {
    const first = firstDay(navigator.language), w = weekOf({ book: book.now, sessions: data.sessions, date: day.date, today: day.date, first });
    line.setAttribute('aria-label', [weekText(w), t`달력 보기`].filter(Boolean).join(', '));
    line.replaceChildren(...w.days.map((d) => { const p = d.plans.find((x) => x.state === d.state) ?? (['done', 'part'].includes(d.state) ? d.extra[0]?.plan : d.plans[0]); return el('span', { 'aria-hidden': 'true', 'data-today': d.date === day.date }, dayName(weekday(d.date)), mark(d.state, colourOf(book.now, p?.routine))); }));
  }
  /** The plans still to do today, when there is a choice. The app's own is always one of them. */
  function plansToday() {
    if (!day.plans.some((p) => p.routine !== 'auto')) return null; const auto = day.plans.find((p) => p.routine === 'auto'), list = [...day.plans.filter((p) => p.routine !== 'auto').slice(0, 3), auto ?? { key: 'auto', routine: 'auto' }];
    return el('div.chips.today-plans', { role: 'group', 'aria-label': t`오늘 할 운동` }, list.map((p) => { const on = p === day.picked || (!day.picked && p.key === 'auto'); return el('button.chip', { type: 'button', 'aria-pressed': String(on), onclick: () => { wish = p.key; held = false; plan_(); words.querySelector('.today-plans [aria-pressed=true]')?.focus({ preventScroll: true }); } }, mark('done', colourOf(book.now, p.routine)), routineName(book.now, p.routine)); }));
  }

  function paintWords() {
    if (askFirst(config)) return doctorFirst();
    const { plan, picked, routine, done, trained } = day, count = plan.exercises.length;
    if (day.open && !trained) return ask(day.open);
    if (!routine && !day.off && !trained) { if (day.asks.length) return drop(day.asks[0]); if (plan.readyFor) return harder(plan.readyFor); }
    const run = picked && picked.key !== 'auto' ? `#/run?plan=${encodeURIComponent(picked.key)}` : '#/run', go = (text, main = true) => el(`button.btn.big${main ? '.main' : ''}`, { type: 'button', 'data-start': true, onclick: () => { void ctx.audio.unlock(); ctx.navigate(run); } }, text), hello = config.nick ? t`${config.nick}님, ` : '';
    if (day.off) { words.replaceChildren(el('h1', { text: t`오늘은 쉬는 날` }), el('p.sub', { text: hello + nextText(book.now, day.date) }), el('button.btn.big', { type: 'button', onclick: () => { wish = 'auto'; plan_(); words.querySelector('[data-start]')?.focus({ preventScroll: true }); } }, t`그래도 하기`)); return; }
    if (plan.kind === 'rest') {
      words.replaceChildren(el('h1', { text: t`오늘은 쉬어요` }), el('p.sub', { text: t(plan.why[0] ?? '') }), el('a.btn.big', { href: '#/moves/breath_lying' }, t`숨만 고르기`));
      return;
    }
    const light = plan.load.level === 'light' ? plan.why[0] : '';
    if (routine && !done) {
      words.replaceChildren(...[el('h1', { text: routine.name }), el('p.sub', { text: [light, hello + (count ? [picked.time ? timeText(picked.time) : '', picked.cue, t`동작 ${count}가지`, t`${plan.minutes}분`].filter(Boolean).join(', ') : t`아직 넣은 동작이 없어요`)].filter(Boolean).join(' ') }),
        count ? go(t`시작`) : el('a.btn.big.main', { href: `#/plan?routine=${routine.id}` }, t`동작 넣기`), plansToday()].filter(Boolean)); return;
    }
    const off = config.exercisesOff ?? [], none = !count && off.length > 0, length = Number(config.length ?? DEFAULT_LENGTH);
    const whole = plan.minutes + plan.measureMinutes, about = Math.abs(whole - length) <= 2 ? t`동작 ${count}가지` : t`${count}가지 동작, ${t`${whole}분`}`; // the slider says the time, unless today really takes another
    words.replaceChildren(...[
      el('h1', { text: done ? t`오늘 운동했어요` : t(FOCUS.find((f) => f.id === plan.focus)?.name ?? plan.title) }),
      el('p.sub', { text: done && !light ? hello + (nextText(book.now, day.date) || t`한 번 더 해도 되고, 쉬어도 돼요.`) : [light, count ? hello + about : t`할 동작을 모두 빼 두어서, 오늘은 재기만 해요.`].filter(Boolean).join(' ') }),
      go(done ? t`한 번 더` : t`시작`, !done), done ? null : plansToday(),
      none ? el('button.btn.today-back', { type: 'button', onclick: () => void back(off) }, t`뺀 동작 다시 넣기`) : dial({ label: t`오늘 쓸 시간`, value: length, values: Object.keys(LENGTHS).map((m) => [Number(m), t`${m}분`]), onpick: (v) => { const here = words.contains(document.activeElement); void ctx.setConfig({ length: v }); plan_(); if (here) words.querySelector('.dial input')?.focus({ preventScroll: true }); } }),
    ].filter(Boolean));
  }

  /** A movement the person's own answers speak against. Nothing is taken out without them, and a no holds until it happens again. */
  function drop(x) {
    const e = EXERCISE[x.id], name = t(e.name); held = true; asking = e.id;
    words.replaceChildren(el('h1', { text: t`${name}${josa(name, '은', '는')} 빼 둘까요?` }),
      el('p.sub', { text: x.painStops >= 2 ? t`하다가 아파서 멈춘 날이 ${x.painStops}일이에요.` : t`한 다음 날 더 불편했던 적이 ${x.worse}번이에요.` }),
      choices([['off', t`빼 둘게요`], ['keep', t`계속 할게요`]], async (v) => {
        await ctx.setConfig(v === 'off' ? { exercisesOff: [...(config.exercisesOff ?? []), e.id] } : { adviceKept: { ...config.adviceKept, [e.id]: x.last } });
        if (alive) { held = false; asking = null; plan_(); }
      }));
  }

  /** Six easy visits in a row: the next level is offered once. A no holds for the next six. */
  function harder(level) {
    words.replaceChildren(el('h1', { text: t`조금 더 어려운 동작도 넣을까요?` }), el('p.sub', { text: t`지난 여섯 번을 모두 편하게 마쳤어요.` }),
      choices([['yes', t`넣을게요`], ['no', t`지금이 좋아요`]], async (v) => { await ctx.setConfig({ levelAsked: ctx.today(), ...(v === 'yes' ? { level } : {}) }); if (alive) plan_(); }));
  }

  /** The day after: one tap, two at most, and the plan is there. */
  function ask(prev) {
    const save = async (worse, more = {}) => {
      const doc = { schema: 1, date: ctx.today(), forSession: prev.id, at: new Date().toISOString(), worse, numb: false, weak: false, ...more };
      try { await api.saveReaction(doc); data.reactions = [...data.reactions.filter((r) => r.date !== doc.date), doc]; } catch (e) { ctx.toast(e.message, 'warn'); return; }
      if (alive) plan_();
    };
    const put = (title, list, pick) => words.replaceChildren(el('h1', { text: title }), choices(list, pick));
    put(t`지난번 하고 나서 어땠어요?`, [['better', t`몸이 편해졌어요`], ['same', t`비슷해요`], ['worse', t`더 불편했어요`]], (v) => {
      if (v !== 'worse') { void save(v); return; }
      put(t`저리거나 힘이 빠졌나요?`, [['no', t`아니요`], ['numb', t`저렸어요`], ['weak', t`힘이 빠졌어요`]], (w) => void save('worse', { numb: w === 'numb', weak: w === 'weak' }));
    });
  }

  function plan_() {
    const date = ctx.today(), pre = feltToday(data.sessions, date), x = todaysPlan({ date, ...data, config, pre }), b = book.now; // once more today: with the pain already told today
    const all = dayOf({ book: b, sessions: data.sessions, date, today: date }).plans, plans = all.filter((p) => p.state === 'open'), trained = data.sessions.some((s) => s.date === date && s.summary?.exercises?.length), done = !plans.length && (trained || all.some((p) => p.state === 'done'));
    const picked = wish === 'auto' ? plans.find((p) => p.routine === 'auto') ?? null : plans.find((p) => p.key === wish) ?? plans[0] ?? null, routine = picked && picked.routine !== 'auto' ? b.routines.find((r) => r.id === picked.routine) ?? null : null;
    const off = !plans.length && !done && !wish && Boolean(all.length || nextPlanned(b, date)); // days are chosen, and this is none of them
    day = { ...x, date, plans, picked, routine, trained, done, off, plan: off ? { ...x.plan, exercises: [] } : routine ? routinePlan({ date, ...data, pre, routine }) : x.plan };
    paintWeek(); paintWords(); paintStrip(); show(0, { poke: false });
  }

  async function read() {
    const [{ sessions }, { reactions }] = await Promise.all([api.sessions(), api.reactions()]);
    if (alive) data = { sessions, reactions };
    return alive;
  }
  /** The window may stay open over night: a new day asks how yesterday's exercise went, and has a plan of its own. */
  let looking = false;
  async function wake() {
    if (!alive || !day || looking || document.hidden || day.date === ctx.today()) return;
    looking = true; try { if (await read()) { held = false; asking = wish = null; plan_(); } } catch { /* the next look tries again */ } finally { looking = false; }
  }
  const again = () => void read().then((ok) => { if (ok && day) { held = false; asking = null; plan_(); } }, () => {}), offBook = book.onChange(() => { if (alive && day) plan_(); }); addEventListener('correchu:visit', again);
  const clock = setInterval(() => void wake(), 30000); document.addEventListener('visibilitychange', wake); addEventListener('focus', wake);

  async function load() {
    if (!(await read())) return;
    plan_();
    stage = await showFigureWhenSized(canvas, { move: day.plan.exercises.length ? figureOf(EXERCISE[day.plan.exercises[0].id]) : 'breath_lying', pad: [.41, .165, .05, .1], line: true, lineFrom: 56, friendly: 'home' });
    if (!alive || !stage) { stage?.free(); return; } // a computer that cannot draw the figure still has its plan
    stage.on('frame', ({ time }) => { strip.children[chosen]?.style.setProperty('--done', String(time / stage.duration)); });
    let loops = 0, last = 0;
    stage.on('step', (s) => { if (s.step < last) { loops++; if (!held && !stage.busy && loops >= 1 && day.plan.exercises.length > 1) { loops = 0; last = 0; show(chosen + 1); return; } } last = s.step; });
    show(0); stage.poke(34);
  }
  load().catch((e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; clearInterval(clock); offBook(); removeEventListener('correchu:visit', again); document.removeEventListener('visibilitychange', wake); removeEventListener('focus', wake); document.removeEventListener('keydown', onKey); part = null; film.pause(); film.removeAttribute('src'); film.load(); stage?.free(); for (const x of thumbs) x.free(); };
}
