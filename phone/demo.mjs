// The demo at demo/: the same app with invented records, playing itself in ten seconds. app.mjs takes everything the app shares with the world outside
// from here instead: what is kept stays in this page, there is no Mac, nothing is asked for and no link leads anywhere.
// It opens with a cover. #play begins at once, #film too and has no buttons at the end.
import { autoplay, Stopped } from '../web/js/autoplay.js';
import { change, emptyBook, routinesOf } from '../shared/book.mjs';
import { weekday } from '../shared/calendar.mjs';
import { addDays } from '../shared/days.mjs';
import { t } from '../shared/i18n.mjs';
import { el, localDate } from '../web/js/lib.js';
import { picture } from './art.mjs';
import { standalone } from './device.mjs';
import { button, toast } from './screen.mjs';

const LINK = 'https://video.invalid/shorts/sample'; // an address that can never exist
const calm = matchMedia('(prefers-reduced-motion: reduce)'), later = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** Five weeks of somebody who does not exist: two routines on days that are not today, nearly always done, and one for whenever it is wanted. */
export function sampleNotebook(today) {
  const on = (...days) => days.map((n) => (weekday(today) - 1 + n) % 7 + 1).sort(), start = addDays(today, -35);
  let book = emptyBook(); const out = [];
  const all = [{ id: 'evening', name: t`저녁 스트레칭`, color: 0, items: ['neck_turn', 'trunk_turn', 'open_book'], days: on(2, 5), time: '21:00' }, { id: 'strong', name: t`하체 튼튼`, color: 1, items: ['box_squat', 'glute_bridge', 'one_leg'], days: on(3, 6), time: '19:30' }];
  for (const { id, name, color, items, days, time } of all) {
    book = change(change(book, { do: 'routine', routine: { id: `r_${id}`, name, color, items: items.map((x) => ({ id: x })) } }), { do: 'rule', rule: { id: `p_${id}`, routine: `r_${id}`, start, until: null, days, time, cue: '' } });
    for (let i = 0, n = 0; i < 35; i++) {
      const date = addDays(start, i); if (!days.includes(weekday(date)) || ++n === (color ? 3 : 5)) continue; // one of each was missed
      const startedAt = new Date(`${date}T${time}`).getTime();
      out.push({ id: `sample-${date}`, at: startedAt, visit: { id: `${date.replaceAll('-', '')}-${time.replace(':', '')}-0000`, date, startedAt, endedAt: startedAt + 600_000, tz: '', plan: { key: `p_${id}|${date}`, routine: `r_${id}`, of: items.length }, before: null, after: null, ended: false, moves: items.map((x) => ({ id: x, side: 'both', ms: 90_000, sets: 2, reps: 0, stopped: false, reason: '', pain: null })) } });
    }
  }
  book = change(book, { do: 'routine', routine: { id: 'r_breathing', name: t`자기 전 숨쉬기`, color: 2, items: [{ id: 'breath_lying' }] } });
  return { news: { v: 1, nick: t`하늘`, book, visits: [], auto: [] }, out };
}

/** The tab of the Mac has nothing to look for here, and says so. */
const noMac = (start) => () => ({
  online: false, known: false, mayInstall: () => false, installedGuide() {}, render() {}, send: () => false, offer() {}, start: () => false,
  look(on) { if (!on) return; const of = (id) => document.getElementById(id); of('picture').replaceChildren(...picture('pair')); of('title').textContent = t`맥과 함께 쓸 수도 있어요`; of('detail').textContent = t`샘플에서는 연결하지 않아요.`; of('dynamic').replaceChildren(el('button', { type: 'button', onclick: start }, t`앱 시작하기`)); },
});

/** Everything the app does otherwise in the demo. The names are the ones of `world` in app.mjs. */
export async function createDemo() {
  const kept = new Map([['notebook', sampleNotebook(localDate())]]), mode = location.hash.slice(1), root = document.documentElement, real = new URL('./', import.meta.url).href, start = () => location.assign(real);
  if (standalone()) { location.replace(real); await new Promise(() => {}); } // an icon that was put on the home screen from here opens the app itself
  const again = () => { history.replaceState(null, '', '#play'); location.reload(); };
  const captions = [t`저장만 해둔 영상도`, t`내 몸에 맞는 오늘 루틴이 되고`, t`달력에 바로 들어가요`];
  const say = el('div.demo-say'), steps = captions.map(() => el('i')), strip = el('header.demo-strip', {}, el('div', {}, say, el('div.demo-steps', {}, ...steps, el('span', { text: t`샘플` }))));
  const style = el('link', { rel: 'stylesheet', href: new URL('./demo.css', import.meta.url).href }); await new Promise((done) => { style.onload = style.onerror = done; document.head.append(style); });
  root.classList.add('demo'); root.dataset.demo = 'ready'; document.body.append(strip);
  for (const [i, meta] of document.querySelectorAll('meta[name=theme-color]').entries()) meta.content = ['#111416', '#24292d'][i];
  const caption = (n) => { say.replaceChildren(el('p', { role: 'status', text: captions[n] })); for (const [i, x] of steps.entries()) x.toggleAttribute('data-on', i <= n); };
  caption(0);
  // As a whole and from memory: nothing waits for the network in the middle of the ten seconds.
  const file = fetch(new URL('../web/media/sample.mp4', import.meta.url)).then((r) => r.arrayBuffer()).then((bytes) => URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))).catch(() => ''); let src = '', color = 0;

  /** The app is in the hands of the person: it was touched, or the film is over. */
  function hand() { root.dataset.demo = 'hand'; say.replaceChildren(el('div.demo-do', {}, button(t`앱 시작하기`, start, 'main'), button(t`다시 보기`, again))); }
  async function play() {
    await later(200); root.dataset.demo = 'playing'; // with it, the last step ends inside ten seconds after the button
    const began = performance.now(), show = autoplay({ taken: hand }), page = document.getElementById('page');
    /** To the end of the screen, so that what comes next can be seen before it is pressed. */
    function glide() { const from = page.scrollTop, since = performance.now(); (function step() { const part = calm.matches ? 1 : Math.min(1, (performance.now() - since) / 380); page.scrollTop = from + (page.scrollHeight - page.clientHeight - from) * (1 - (1 - part) ** 3); if (part < 1 && !show.over) requestAnimationFrame(step); })(); }
    /** The marks of the new routine, one after the other. */
    function appear() { if (calm.matches) return; const marks = [...page.querySelectorAll(`.days-marks [data-color="${color}"]`)], gap = Math.min(90, 600 / marks.length); for (const [i, mark] of marks.entries()) mark.animate([{ transform: 'scale(0)' }, { transform: 'scale(2.4)', offset: .45 }, { transform: 'none' }], { duration: 520, delay: 80 + i * gap, easing: 'ease-out', fill: 'backwards' }); }
    try {
      await show.press('.tile-add', 1000);
      await show.press('.edit-end .main', 1900); show.rest();
      await show.until(2900); glide();
      await show.press('.edit-end .main', 3400); caption(1);
      await show.press('.move-do .btn:last-child', 4200);
      await show.press('dialog[open] .line', 4850);
      await show.type('.edit [data-k="name"]', t`아침 몸풀기`, 5450); glide();
      await show.press('[data-k="days"]', 6450); glide();
      const today = `[data-k="d${weekday(localDate())}"]`; if (page.querySelector(today).getAttribute('aria-pressed') !== 'true') await show.press(today, 6980);
      await show.press('.edit-end .main', 7550); caption(2);
      await show.press('[data-k="more"]', 8150); appear();
      if (page.querySelectorAll(`.days-marks [data-color="${color}"]`).length < 5) { await show.press('.days-move .icon-btn:last-child', 8800); appear(); } // the month is nearly over: the days to come are on the next page
      show.rest(); const behind = performance.now() - began - show.time; await show.until(9700 - Math.min(behind, 700)); show.end(); // a slow phone was late here and there: it rests less at the end
      if (mode === 'film') root.dataset.demo = 'end'; else hand();
    } catch (error) { if (error instanceof Stopped) return; console.warn('demo', error); show.end(); hand(); }
  }

  return {
    load: async (key) => kept.get(key), save: async (key, value) => { kept.set(key, value); return true; }, drop: async (key) => { kept.delete(key); },
    asked: '', createMac: noMac(start), openLink: () => toast(t`샘플이라 열리는 곳이 없어요`), paste: async () => LINK,
    film: (source) => (source?.url === LINK ? { kind: 'file', tall: true, start: 1, file: src, title: t`만세 스트레칭` } : null),
    async opened({ tabs, notebook }) {
      color = routinesOf(notebook.book).length; // the one the app gives to the next routine
      tabs.go('library', { focus: false });
      const drawn = async () => { while ([...document.querySelectorAll('.tile canvas')].slice(0, 5).some((x) => x.dataset.ready === undefined)) await later(50); };
      const ready = Promise.all([file.then((url) => { src = url; }), Promise.race([Promise.all([drawn(), document.fonts.ready]), later(6000)])]); // the pictures of the first screen; without them it goes on too
      if (mode) { await ready; return play(); }
      const video = el('video', { playsinline: true, loop: true }), cover = el('dialog.demo-cover', { 'aria-labelledby': 'demo-title' }, video, el('h1', { id: 'demo-title', tabindex: -1, autofocus: true }, el('span', { text: t`저장만 해둔 운동 영상을` }), ' ', el('span', { text: t`내 몸에 맞는 오늘 루틴으로` })),
        el('div.demo-go', {}, button(t`데모 보기`, async (e) => { e.currentTarget.disabled = true; await ready; cover.close(); cover.remove(); void play(); }, 'big main'), button(t`앱 시작하기`, start, 'big bare')), el('p', { text: t`나오는 기록은 모두 샘플이에요. 내 기록은 그대로예요.` }));
      cover.addEventListener('cancel', (e) => e.preventDefault()); video.muted = true; document.body.append(cover); cover.showModal(); root.dataset.demo = 'cover';
      video.src = await file; void video.play().catch(() => {});
    },
  };
}
