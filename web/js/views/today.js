// First screen: what is today, shown by the figure that does it, and one button to start.
import { EXERCISE } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { DEFAULT_LENGTH, FOCUS, LENGTHS, askFirst, mayBeOld } from '../../../shared/plan.mjs';
import { feltToday, todaysPlan } from '../../../shared/today.mjs';
import { icon } from '../icons.js';
import { el, josa } from '../lib.js';
import { choices, dial, failed, showFigureWhenSized, thumb } from '../parts.js';

const PLACE = { stand: '서서', sit: '앉아서', mat: '매트에서' };

export function mount(root, ctx) {
  const { api, config } = ctx; let alive = true, stage = null, thumbs = [], day = null, chosen = 0, held = false, data = null, asking = null; // asking: the movement a question is about
  const canvas = el('canvas.today-stage', { 'aria-hidden': 'true' }), words = el('div.today-words'), strip = el('div.strip', { role: 'group', 'aria-label': t`오늘 할 동작` });
  root.replaceChildren(el('section.today', {}, canvas, words, strip));
  const onKey = (e) => { if (e.key === ' ' && !e.repeat && !/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); words.querySelector('[data-start]')?.click(); } };
  document.addEventListener('keydown', onKey);

  /** The large figure shows one movement; left alone it goes on to the next, like a preview of the whole visit. */
  function show(i, { poke = true } = {}) {
    const list = day.plan.exercises.length ? day.plan.exercises : [{ id: 'breath_lying' }]; chosen = (i + list.length) % list.length;
    for (const [k, b] of [...strip.children].entries()) { b.toggleAttribute('data-on', k === chosen && !asking); b.firstChild.setAttribute('aria-pressed', String(k === chosen && !asking)); b.style.setProperty('--done', '0'); }
    if (!stage) return;
    stage.set({ move: asking ?? list[chosen].id }); stage.seek(0); stage.play(); if (poke) stage.poke(chosen % 2 ? 24 : -24);
  }

  function paintStrip() {
    for (const x of thumbs) x.free();
    let before = null; thumbs = [];
    strip.replaceChildren(...day.plan.exercises.map((x, i) => {
      const e = EXERCISE[x.id], name = t(e.name), pic = thumb(e.id); thumbs.push(pic);
      const cell = el('div.strip-item', {}, el('button.strip-show', { type: 'button', title: name, onclick: () => { held = true; asking = null; show(i); }, ondblclick: () => ctx.navigate(`#/moves/${e.id}`) }, pic.canvas, el('span', { text: name })),
        el('button.strip-out', { type: 'button', 'aria-label': t`${name} 빼기`, title: t`빼기`, onclick: () => void out(e) }, icon('wrong', 16)));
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

  function paintWords() {
    if (askFirst(config)) return doctorFirst();
    const { plan } = day, count = plan.exercises.length, done = data.sessions.some((s) => s.date === day.date && s.summary?.exercises?.length);
    if (day.open && !done) return ask(day.open);
    if (day.asks.length && !done) return drop(day.asks[0]);
    if (plan.readyFor && !done) return harder(plan.readyFor);
    if (plan.kind === 'rest') {
      words.replaceChildren(el('h1', { text: t`오늘은 쉬어요` }), el('p.sub', { text: t(plan.why[0] ?? '') }), el('a.btn.big', { href: '#/moves/breath_lying' }, t`숨만 고르기`));
      return;
    }
    const off = config.exercisesOff ?? [], none = !count && off.length > 0, length = Number(config.length ?? DEFAULT_LENGTH);
    const whole = plan.minutes + plan.measureMinutes, about = Math.abs(whole - length) <= 2 ? t`동작 ${count}가지` : t`${count}가지 동작, ${t`${whole}분`}`; // the slider says the time, unless today really takes another
    words.replaceChildren(...[
      el('h1', { text: done ? t`오늘 운동했어요` : t(FOCUS.find((f) => f.id === plan.focus)?.name ?? plan.title) }),
      el('p.sub', { text: [config.nick ? t`${config.nick}님, 반가워요.` : '', ...(done && plan.load.level !== 'light' ? [t`한 번 더 해도 되고, 쉬어도 돼요.`] : [plan.load.level === 'light' ? plan.why[0] : '', count ? about : t`할 동작을 모두 빼 두어서, 오늘은 재기만 해요.`])].filter(Boolean).join(' ') }),
      el(`button.btn.big${done ? '' : '.main'}`, { type: 'button', 'data-start': true, onclick: () => { void ctx.audio.unlock(); ctx.navigate('#/run'); } }, done ? t`한 번 더` : t`시작`),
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
    const date = ctx.today(), x = todaysPlan({ date, ...data, config, pre: feltToday(data.sessions, date) }); // once more today: with the pain already told today
    day = { ...x, date }; paintWords(); paintStrip(); show(0, { poke: false });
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
    looking = true; try { if (await read()) { held = false; asking = null; plan_(); } } catch { /* the next look tries again */ } finally { looking = false; }
  }
  const clock = setInterval(() => void wake(), 30000); document.addEventListener('visibilitychange', wake); addEventListener('focus', wake);

  async function load() {
    if (!(await read())) return;
    plan_();
    stage = await showFigureWhenSized(canvas, { move: day.plan.exercises[0]?.id ?? 'breath_lying', pad: [.41, .165, .05, .1], line: true, lineFrom: 56 });
    if (!alive) { stage?.free(); return; }
    stage.on('frame', ({ time }) => { strip.children[chosen]?.style.setProperty('--done', String(time / stage.duration)); });
    let loops = 0, last = 0;
    stage.on('step', (s) => { if (s.step < last) { loops++; if (!held && loops >= 1 && day.plan.exercises.length > 1) { loops = 0; last = 0; show(chosen + 1); return; } } last = s.step; });
    show(0); stage.poke(34);
  }
  load().catch((e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; clearInterval(clock); document.removeEventListener('visibilitychange', wake); removeEventListener('focus', wake); document.removeEventListener('keydown', onKey); stage?.free(); for (const x of thumbs) x.free(); };
}
