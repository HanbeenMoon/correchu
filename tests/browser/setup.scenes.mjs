// Names, places and what a new person finds. Tools: app.browser.mjs.
const BOOK = { do: 'move', move: { id: 'my_aaaaaaaaaa', name: '내 영상 동작', source: { kind: 'file', type: 'video/mp4', bytes: 5_000_000 }, does: 'time', sec: 30, reps: 10, repSec: 4, sets: 1, restSec: 20, sides: 'none', place: 'stand', areas: [], gear: [], note: '', learned: null } };

export default ({ KNOWN, ROUTES, scene, press, title, asks, dark, plan, words, look, visit, result, seed, today, addDays, assert }) => {
  const type = (p, selector, value, enter = false) => p.eval(`(() => { const x = document.querySelector('${selector}'); x.focus(); x.value = '${value}'; x.dispatchEvent(new Event('${enter ? 'input' : 'change'}', { bubbles: true })); ${enter ? "x.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));" : ''} })()`);
  const flip = (p, label) => p.eval(`document.querySelector('[role=switch][aria-label="${label}"]').click()`);
  const names = (p) => p.eval(`[...document.querySelectorAll('.set-place:not(.set-add) input')].map((x) => x.value)`);
  return {
    /** Nobody is asked for a place; who has several names them, chooses, renames and deletes, and records keep their place. */
    setup_places: scene({ config: { ...KNOWN, frameRef: { '': { x: .5, foot: .9, size: .7 } } } }, async (app) => {
      const p = await app.page({ sim: false }); await p.open('#/settings/device'); await title(p, '설정'); await p.waitFor(`document.querySelector('.set-add input')`); assert.deepEqual(await names(p), []);
      await type(p, '.set-add input', '집', true); await p.waitFor(`document.querySelectorAll('.set-place').length === 2`);
      await type(p, '.set-add input', '사무실', true); await p.waitFor(`document.querySelectorAll('.set-place').length === 3`);
      let c = await app.get('/api/config'); const [home, office] = c.places.map((x) => x.id); assert.equal(c.place, home); assert.deepEqual(Object.keys(c.frameRef), [home], 'the framing made without a name belongs to the first one');
      await p.eval(`document.querySelector('[data-here="${office}"]').click()`); await type(p, '.set-place input', '우리 집'); await p.open('#/settings/device'); await p.waitFor(`document.querySelectorAll('.set-place').length === 3`);
      assert.deepEqual(await names(p), ['우리 집', '사무실']); assert.equal(await p.eval(`document.querySelector('[data-here="${office}"]').getAttribute('aria-pressed')`), 'true');
      await press(p, '우리 집 지우기'); await asks(p, '우리 집을 지울까요?'); await press(p, '지우기'); await p.waitFor(`document.querySelectorAll('.set-place').length === 2`);
      c = await app.get('/api/config'); assert.deepEqual([c.places.map((x) => x.name), c.place, c.frameRef, c.gonePlaces[home]], [['사무실'], office, {}, '우리 집']); app.clean();
    }),
    /** A nickname at the very end of the start, shown as a greeting. */
    setup_nick: scene({ config: { ...KNOWN, welcomed: false } }, async (app) => {
      const p = await app.page({ sim: false }); await p.open('#/start?page=ready'); await title(p, '준비됐어요'); await type(p, '.start-nick', '별이'); await app.shot(p, 'start-ready');
      await press(p, '둘러보기'); await p.waitFor(`/별이님, 동작/.test(document.querySelector('#view').textContent)`); assert.equal((await app.get('/api/config')).nick, '별이'); await app.shot(p, 'today-greeting'); app.clean();
    }),
    /** The switches nobody could reach before, and the person's own videos. */
    setup_privacy: scene({ config: KNOWN }, async (app) => {
      await app.put('/api/config', { youtube: true }); const r = await fetch(`${app.base}/api/moves/${BOOK.move.id}/video`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'video/mp4' }, body: 'x' }); assert.ok(r.ok);
      assert.ok((await fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1' }, body: JSON.stringify({ acts: [BOOK] }) })).ok);
      const p = await app.page({ sim: false }); await p.open('#/settings/privacy'); await title(p, '설정'); await p.waitFor(`/1개, 5MB/.test(document.body.innerText)`); await app.shot(p, 'privacy-with-video');
      await flip(p, '유튜브 영상 틀기'); await flip(p, '몸 좌표 저장'); await press(p, '영상 지우기'); await asks(p, '내가 넣은 영상을 지울까요?'); await press(p, '영상 지우기'); await p.waitFor(`!/5MB/.test(document.body.innerText)`);
      const c = await app.get('/api/config'), book = await app.get('/api/book'); assert.deepEqual([c.youtube, c.saveLandmarks, book.moves[0].source, book.moves[0].name], [false, false, null, '내 영상 동작']);
      assert.equal((await fetch(`${app.base}/api/moves/${BOOK.move.id}/video`)).status, 404);
      await p.open('#/settings/me'); await p.waitFor(`document.querySelector('.set-nick')`); await p.eval(`document.querySelector('.set-more').open = true`); await press(p, '턱'); await p.open('#/settings/me'); await p.waitFor(`document.querySelector('.set-nick')`);
      assert.deepEqual((await app.get('/api/config')).stepsOff, ['jaw_closed', 'jaw_open']); app.clean(/\/api\/moves\/.*video|status of 404/);
    }),
    /** A computer whose graphics cannot draw the body: every page opens without it, and a visit goes to its end. */
    setup_no_figure: scene({ config: { ...KNOWN, stepsOff: ['static_right', 'static_back'] } }, async (app) => {
      await seed(app); const add = await fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts: [{ do: 'move', move: { ...BOOK.move, source: null } }, { do: 'routine', routine: { id: 'r_aaaaaaaaaa', name: '아침', color: 1, items: [{ id: BOOK.move.id }, { id: 'tall_stand' }] } }] }) }); assert.ok(add.ok, String(add.status));
      const script = `for (const C of [HTMLCanvasElement, globalThis.OffscreenCanvas]) { const real = C.prototype.getContext; C.prototype.getContext = function (type, ...a) { return type.startsWith('webgl') ? null : real.call(this, type, ...a); }; }`;
      const p = await app.page({ speed: 6, script }), id = (await app.records()).at(-1).id;
      for (const route of [...ROUTES.filter((r) => r !== '#/run'), '#/plan', `#/plan?day=${addDays(today(), 1)}`, '#/plan?routine=r_aaaaaaaaaa', '#/mine/new', `#/moves/${BOOK.move.id}`, `#/mine/${BOOK.move.id}`, '#/start']) {
        await p.open(route.replace('{id}', id)); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim() || document.querySelector('#view input')?.value`, { label: `a title on ${route}` }); await new Promise((r) => setTimeout(r, 300)); assert.equal(await p.eval(`Boolean(document.querySelector('.trouble'))`), false, `${route}: ${await words(p)}`);
      }
      await p.open('#/'); assert.ok((await plan(p)).length > 2, 'the plan of the day is there'); await app.shot(p, 'no-figure-today');
      await p.open('#/run?only=tall_stand'); let shot = false; await visit(p, { react: async (s) => { if (s.step === 'tall_stand' && s.live && !shot) { shot = true; await app.shot(p, 'no-figure-visit'); } } }); assert.ok(shot, 'the movement ran'); await result(p); assert.equal((await look(p)).trouble, ''); await app.shot(p, 'no-figure-result'); app.clean();
    }),
    /** Pictures of what this part changed, to be looked at. */
    setup_looks: scene({ config: { ...KNOWN, look: null, nick: '별이', safety: KNOWN.safety } }, async (app) => {
      await app.put('/api/config', { places: [{ id: 'pl_aaaaaaaaaa', name: '집' }, { id: 'pl_bbbbbbbbbb', name: '사무실' }], place: 'pl_aaaaaaaaaa', youtube: true });
      const p = await app.page({ sim: false });
      for (const lang of ['ko', 'en']) {
        await app.put('/api/config', { lang });
        for (const [w, h] of [[1024, 700], [1512, 860]]) for (const night of [false, true]) {
          await p.size(w, h); await dark(p, night);
          for (const [route, open] of [['#/settings/me', true], ['#/settings/device', false], ['#/settings/privacy', false], ['#/start?page=ready', false], ['#/', false]]) {
            await p.open(route); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim()`); if (route === '#/') await plan(p); await p.waitFor(`document.fonts.status === 'loaded'`); if (open) await p.eval(`document.querySelectorAll('.set-more').forEach((d) => { d.open = true; })`); await new Promise((r) => setTimeout(r, 900));
            const over = await p.eval(`document.querySelector('#view').scrollWidth - document.querySelector('#view').clientWidth`); assert.ok(over <= 0, `${route} ${w} ${lang} scrolls sideways`);
            await app.shot(p, `${lang}-${w}-${night ? 'dark' : 'light'}-${route.replace(/[^a-z]+/g, '_')}`);
          }
        }
      }
      app.clean();
    }),
  };
};
