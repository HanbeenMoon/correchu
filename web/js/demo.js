// The demo: the app of an invented person plays itself in ten seconds. main.js loads this file only when the server says that it runs on samples
// (server/sample.mjs). The strip under the app always says so, and says what is happening while autoplay presses the real controls.
import { weekday } from '../../shared/calendar.mjs';
import { t } from '../../shared/i18n.mjs';
import { Stopped, autoplay } from './autoplay.js';
import { icon } from './icons.js';
import { el } from './lib.js';

const MADE = 'correchu:demo', DRAFT = 'correchu:mine';
const SAY = { saved: '저장만 해둔 영상도', routine: '내 몸에 맞는 오늘 루틴이 되고', calendar: '달력에 바로 들어가요' };

export async function mount(ctx) {
  const word = el('strong.demo-word'), say = el('p.demo-say', { role: 'status' }), go = el('button.btn.demo-go', { type: 'button', onclick: () => void play() });
  const paint = () => { word.textContent = t`샘플`; go.replaceChildren(icon('play', 18), t`10초 데모`); }; paint(); new MutationObserver(paint).observe(document.documentElement, { attributeFilter: ['lang'] });
  const caption = (name) => { say.textContent = name ? t(SAY[name]) : ''; };
  const style = el('link', { rel: 'stylesheet', href: '/css/demo.css' }); await new Promise((done) => { style.onload = style.onerror = done; document.head.append(style); });
  document.body.toggleAttribute('data-sample', true); document.body.append(el('footer.demo', {}, word, say, go));
  const film = fetch('/web/media/sample.mp4').then((r) => r.blob()); film.catch(() => {}); // it is there before anybody presses, and so are the pages it goes through
  for (const page of [import('./views/moves.js'), import('./views/mine.js'), import('./views/plan.js')]) page.catch(() => {}); // each says itself why it cannot be opened

  /** What the last time made goes, also after a reload, so that every time begins the same. */
  async function clear() {
    const { moves, routines } = JSON.parse(sessionStorage.getItem(MADE) ?? '{"moves":[],"routines":[]}'), b = ctx.book.now, acts = [...routines.filter((id) => b.routines.some((r) => r.id === id && !r.gone)).map((id) => ({ do: 'routine-out', id, date: ctx.today() })), ...moves.filter((id) => b.moves.some((m) => m.id === id)).map((id) => ({ do: 'move-out', id }))];
    if (acts.length) await ctx.book.change(...acts); sessionStorage.removeItem(MADE); sessionStorage.removeItem(DRAFT);
  }
  /** The film arrives as if somebody had chosen it in the window of the system, which stays shut. */
  async function choose(show) {
    const file = new File([await film], 'IMG_0001.mp4', { type: 'video/mp4' }), shut = (e) => { if (e.target.matches('input[type=file]')) e.preventDefault(); }; addEventListener('click', shut, true);
    try { await show.press('.mine-first .row .btn:first-child', 2000); } finally { removeEventListener('click', shut, true); }
    const input = document.querySelector('.mine-first input[type=file]'), data = new DataTransfer(); data.items.add(file); input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /** The marks of the new routine come one after the other, in the order of the days. */
  async function grow(name) {
    const chips = () => [...document.querySelectorAll('.cal-chip')].filter((c) => c.lastChild.textContent === name); for (let i = 0; i < 120 && !chips().length; i++) await new Promise((next) => { requestAnimationFrame(next); });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) chips().forEach((c, i) => c.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 160 + i * 90, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'backwards' }));
  }
  async function play() {
    const had = new Set(), names = (b) => [...b.moves, ...b.routines].map((x) => x.id); let show = null, heard = () => {};
    go.hidden = true; caption('saved'); ctx.clearToasts(); if (document.body.hasAttribute('data-full')) ctx.navigate('#/');
    try {
      await clear(); for (const id of names(ctx.book.now)) had.add(id);
      heard = ctx.book.onChange((b) => sessionStorage.setItem(MADE, JSON.stringify({ moves: b.moves.map((m) => m.id).filter((id) => !had.has(id)), routines: b.routines.map((r) => r.id).filter((id) => !had.has(id)) })));
      show = autoplay({ taken: () => { caption(null); go.hidden = false; } });
      await show.press('.tabs [data-name=moves]', 700); await show.press('.moves-add', 1400); await choose(show);
      await show.type('.mine-name', t`만세 스트레칭`, 2900); await show.press('.mine-go .btn', 4100);
      caption('routine'); await show.press('.mine-act button', 5000); await show.press('.dialog button.quiet', 5700);
      await show.type('.rout-name', t`아침 몸풀기`, 6400);
      await show.press(() => { const days = [...document.querySelectorAll('.rout-when .days button')], today = weekday(ctx.today()); return days.find((b) => Number(b.dataset.day) === today && b.getAttribute('aria-pressed') === 'false') ?? days.find((b) => b.getAttribute('aria-pressed') === 'false'); }, 7300);
      await show.press('.rout-end .main', 8000); caption('calendar'); show.rest(); await grow(t`아침 몸풀기`); await show.until(9800); show.end(); go.hidden = false;
    } catch (error) { show?.end(); if (!(error instanceof Stopped)) { console.error(error); caption(null); go.hidden = false; } } finally { heard(); }
  }
}
