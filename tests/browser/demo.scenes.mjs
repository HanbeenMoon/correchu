// The app on samples plays itself. Tools: app.browser.mjs.
import { weekday } from '../../shared/calendar.mjs';

export default ({ assert, scene, press, title, words, wait, today, everySize, nothing, CAMERA }) => {
const LIMIT = process.env.CI ? 25000 : 10500; // the shared computers of GitHub draw without a graphics card
const book = (app) => app.get('/api/book'), kept = async (app) => { const b = await book(app); return [b.moves.length, b.routines.filter((r) => !r.gone).length, b.rules.length]; };
/** Notes what the strip says, and whether the app ever lies under it. */
const WATCH = `(() => { const seen = globalThis.__demo = { began: 0, said: [], under: 0, ended: 0 }; (function look() { if (!seen.began) { if (document.querySelector('.demo-go').hidden) seen.began = performance.now(); requestAnimationFrame(look); return; } const text = document.querySelector('.demo-say').textContent, strip = document.querySelector('.demo').getBoundingClientRect(); if (text && seen.said.at(-1) !== text) seen.said.push(text); if (document.querySelector('#view').getBoundingClientRect().bottom > strip.top + .5 || strip.bottom > innerHeight + .5) seen.under++; if (seen.said.length && !document.querySelector('.demo-go').hidden) { seen.ended = performance.now(); return; } requestAnimationFrame(look); })(); })()`;
async function plays(p, button) { await p.waitFor(`document.querySelector('.demo-go') && document.querySelector('h1')`); await p.eval(WATCH); await press(p, button); await p.waitFor('globalThis.__demo.ended', { timeout: 40000, label: 'the end of the demo' }); return p.eval('({ ...globalThis.__demo, ms: globalThis.__demo.ended - globalThis.__demo.began })'); }

return {
  /** A video comes in, becomes a routine and stands in the calendar, within ten seconds; and once more from the same beginning. */
  demo_plays: scene({ sample: 'ko' }, async (app) => {
    const p = await app.page({ sim: false }); await p.open('#/'); await title(p, ''); assert.equal(await p.eval(`document.querySelector('.demo-word').textContent`), '샘플'); await app.shot(p, 'demo-start'); assert.deepEqual(await kept(app), [0, 2, 3]);
    for (const round of [1, 2]) {
      const seen = await plays(p, '10초 데모'); assert.deepEqual(seen.said, ['저장만 해둔 영상도', '내 몸에 맞는 오늘 루틴이 되고', '달력에 바로 들어가요']); assert.equal(seen.under, 0, 'the strip covers nothing'); assert.ok(seen.ms < LIMIT, `it took ${Math.round(seen.ms)} ms`);
      const b = await book(app), move = b.moves[0], routine = b.routines.find((r) => r.name === '아침 몸풀기' && !r.gone); assert.deepEqual(await kept(app), [1, 3, 4], `round ${round}`); assert.deepEqual([move.name, move.source.kind, move.source.type], ['만세 스트레칭', 'file', 'video/mp4']); assert.deepEqual(routine.items, [{ id: move.id }]);
      assert.ok(b.rules.find((r) => r.routine === routine.id).days.includes(weekday(today())), 'today is one of its days'); assert.equal((await fetch(`${app.base}/api/moves/${move.id}/video`)).status, 200); await p.waitFor(`document.querySelector('[data-date="${today()}"]').getAttribute('aria-label').includes('아침 몸풀기')`, { label: 'it stands in today' });
    }
    await wait(900); await app.shot(p, 'demo-end'); app.clean();
  }),

  /** Whoever touches the screen takes over, and the next time begins from the start. */
  demo_taken: scene({ sample: 'ko' }, async (app) => {
    const p = await app.page({ sim: false }); await p.open('#/'); await p.waitFor(`document.querySelector('.demo-go') && document.querySelector('h1')`); await press(p, '10초 데모'); await p.waitFor(`document.querySelector('.mine-name')?.value`, { label: 'the name is being typed' });
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: 300, y: 300, button: 'left', clickCount: 1 });
    await p.waitFor(`!document.querySelector('.demo-go').hidden`); const at = await p.eval('location.hash'); await wait(2500); assert.equal(await p.eval('location.hash'), at, 'nothing goes on by itself'); assert.equal(await p.eval(`document.querySelector('.demo-say').textContent + document.querySelectorAll('body > [popover]').length`), '0');
    await press(p, '동작 만들기'); await p.waitFor(`/^#\\/moves\\/my_/.test(location.hash)`, { label: 'the app goes on by hand' }); assert.deepEqual(await kept(app), [1, 2, 3]);
    await p.open('#/moves'); await plays(p, '10초 데모'); assert.deepEqual(await kept(app), [2, 3, 4], 'what was made by hand stays'); app.clean();
  }),

  /** What samples cannot do is said in one line: no camera, no phone, no model. Questions are answered by the app. */
  demo_without: scene({ sample: 'en' }, async (app) => {
    const p = await app.page({ sim: false, script: CAMERA }), found = new Set(); await p.open('#/run?only=box_squat'); await title(p, 'The sample keeps the camera off'); assert.deepEqual(await p.eval(`[...document.querySelectorAll('.trouble .btn')].map((b) => b.textContent)`), ['Leave']); await app.shot(p, 'demo-camera'); await everySize(app, p, 'demo camera', found);
    await p.open('#/phone'); await title(p, 'The sample doesn\'t connect to a phone'); await app.shot(p, 'demo-phone'); await p.open('#/settings/models'); await p.waitFor(`/doesn't download models/.test(document.body.innerText)`); await app.shot(p, 'demo-models');
    await p.open('#/'); await title(p, ''); await everySize(app, p, 'demo today', found); await press(p, 'Ask'); await p.waitFor(`document.querySelector('.ask-idea')`); await p.eval(`document.querySelector('.ask-idea').click()`); await p.waitFor(`document.querySelector('.ask-say')?.textContent.length > 20`, { label: 'an answer' }); assert.doesNotMatch(await p.eval(`document.querySelector('.ask-say').textContent`), /can't answer/); await app.shot(p, 'demo-ask');
    nothing(found); assert.deepEqual(await app.records().then((r) => r.length), 15); app.clean(/Permissions policy|api\/models|404/);
  }),

  /** The real app does not get into the demo by an address, and nothing of it is loaded. */
  demo_apart: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await p.goto(`${app.base}/?demo&sample=1#/`); await title(p, ''); await wait(500); assert.equal(await p.eval(`document.querySelectorAll('.demo').length`), 0); assert.ok(!p.requests.some((q) => /demo|sample\.mp4|autoplay/.test(q.url.split('?')[0]))); app.clean();
  }),
};
};
