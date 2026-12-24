// Doing a routine or a movement of one's own. Tools: app.browser.mjs.
import { newMove } from '../../shared/book.mjs';

const YT = { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 5, end: 40 }, PLAYER = /youtube-nocookie/;
const VISIBLE = `(() => { const f = document.querySelector('.st-film:not([hidden]) .pl-video'); if (!f) return null; const b = f.getBoundingClientRect(), over = []; for (const [x, y] of [[.5, .5], [.05, .05], [.95, .05], [.05, .95], [.95, .95], [.5, .97]]) { const top = document.elementFromPoint(b.left + b.width * x, b.top + b.height * y); if (top !== f) over.push(top?.outerHTML.slice(0, 80)); } return { w: Math.round(b.width), h: Math.round(b.height), over }; })()`;

export default ({ KNOWN, SHORT_DAY, CAMERA, SHELL, scene, press, key, title, words, look, sees, hurry, visit, result, everySize, nothing, answerNothing, playVideos, person, today, wait, assert, onward }) => {
  const book = async (app, ...acts) => { const r = await fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts }) }); assert.ok(r.ok, `the book: ${r.status}`); };
  const move = (more) => newMove({ name: 'Morning stretch', sec: 8, restSec: 5, ...more }), kept = async (app, id) => (await app.get('/api/book')).moves.find((m) => m.id === id);
  const learned = { v: 1, parts: [{ k: 'hips', how: 'one', a: 0.66, b: 0.46, w: 1 }], every: 3400, takes: 2300 };
  /** The person presses once for each: the large button. */
  const pressing = (p) => async (s) => { if (s.next && !s.dialog) await onward(p); };
  const live = (p, id, more = () => true, o = {}) => sees(p, `${id} is running`, (s) => s.step === id && s.live && !s.resting && more(s), { step: hurry(p), ...o });
  const noCamera = async (p) => assert.equal(await p.eval('globalThis.__streams.length'), 0, 'the camera stays off');

  return {
    /** A routine of own movements alone: no camera, no look before and after, the video runs with the clock, and the day in the calendar is done. */
    follow_routine: scene({ config: { ...KNOWN, youtube: true } }, async (app) => {
      const a = move({ source: YT }), b = move({ name: 'Slow steps', does: 'count', reps: 4, sets: 2 }), r = { id: 'r_abcdefgh', name: 'Evening', color: 1, items: [{ id: a.id }, { id: b.id }] }, o = { id: 'o_abcdefgh', routine: r.id, date: today(), time: null };
      await book(app, { do: 'move', move: a }, { do: 'move', move: b }, { do: 'routine', routine: r }, { do: 'once', once: o });
      const p = await app.page({ speed: 2, script: CAMERA }); await playVideos(p, { duration: 60 }); await p.open(`#/run?plan=${encodeURIComponent(`${o.id}|${o.date}`)}`); await answerNothing(p);
      await live(p, a.id, (s) => s.num !== ''); const at = await p.eval(VISIBLE); assert.ok(at && at.w >= 200 && at.h >= 200, JSON.stringify(at)); assert.deepEqual(at.over, [], 'nothing lies over the player'); await app.shot(p, 'routine-time');
      await visit(p, { react: async (s) => { if (s.step === b.id && s.live && s.num === '2') await app.shot(p, 'routine-press'); } }); await noCamera(p);
      const doc = await app.newest(); assert.deepEqual(doc.plan, { key: `${o.id}|${o.date}`, routine: r.id, of: 2 }); assert.equal(doc.captures.length, 0); assert.deepEqual(doc.exercises.map((e) => [e.exerciseId, e.name, e.sets, e.reps, e.tracked, e.stopped]), [[a.id, 'Morning stretch', 1, 0, false, false], [b.id, 'Slow steps', 2, 8, false, false]]); assert.equal(doc.summary.exercises[0].name, 'Morning stretch');
      app.clean(PLAYER);
    }),

    /** With one of the app's movements in it the visit is as ever: a look before and after, and the camera. */
    follow_mixed: scene({ config: KNOWN }, async (app) => {
      const a = move({ does: 'count', reps: 3 }), r = { id: 'r_abcdefgh', name: 'Mixed', color: 0, items: [{ id: 'tall_stand', sets: 1 }, { id: a.id }] }; await book(app, { do: 'move', move: a }, { do: 'routine', routine: r });
      const p = await app.page({ speed: 8, script: CAMERA }); await p.open(`#/run?routine=${r.id}`); await answerNothing(p); let once = false; await visit(p, { react: async (s) => { if (once || s.step !== a.id || s.big !== '3 / 3') return; once = true; for (let i = 0; i < 6; i++) { await key(p, ' '); await wait(20); } } }); assert.ok(await p.eval('globalThis.__streams.length') > 0); assert.ok(once);
      const doc = await app.newest(); assert.deepEqual(doc.captures.map((c) => c.phase), ['pre', 'post']); assert.deepEqual(doc.exercises.map((e) => [e.exerciseId, e.reps]), [['tall_stand', 0], [a.id, 3]]); assert.equal(doc.plan.routine, r.id); app.clean();
    }),

    /** Shown three times, it counts, also the next time, and can be taught again while it is held. */
    follow_teach: scene({ config: { ...KNOWN, youtube: true } }, async (app) => {
      const m = move({ does: 'count', reps: 6, source: YT }); await book(app, { do: 'move', move: m });
      const p = await app.page({ speed: 3, script: CAMERA }); await playVideos(p); await p.open(`#/run?only=${m.id}`); await sees(p, 'the movement', (s) => s.step === m.id && s.next === '시작'); await noCamera(p); await wait(500); await app.shot(p, 'teach-offer'); await press(p, '카메라로 세기');
      await sees(p, 'the first of three', (s) => s.big === '1 / 3', { timeout: 40000 }); assert.equal((await look(p)).mode, 'you'); await app.shot(p, 'teach-show'); await sees(p, 'counting', (s) => s.big === '4 / 6', { timeout: 40000 }); assert.equal((await look(p)).mode, 'film'); await app.shot(p, 'teach-counts');
      await visit(p); const l = (await kept(app, m.id)).learned; assert.equal(l.v, 1); let doc = await app.newest(); assert.deepEqual([doc.exercises[0].reps, doc.exercises[0].tracked, doc.captures.length], [6, true, 0]);
      const next = await app.page({ speed: 3, script: CAMERA }); await playVideos(next); await next.open(`#/run?only=${m.id}`); await live(next, m.id, (s) => s.big === '2 / 6', { timeout: 40000 }); await press(next, '하나 더하기'); await sees(next, 'three', (s) => /^[34] \/ 6$/.test(s.big), { timeout: 3000 });
      await next.eval(`document.querySelector('.stage').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))`); await press(next, '잠깐 멈춤'); await sees(next, 'held', (s) => s.paused); await wait(300); await app.shot(next, 'teach-again'); await press(next, '다시 가르치기'); await sees(next, 'shown again', (s) => s.big === '1 / 3', { timeout: 40000 }); await visit(next);
      doc = await app.newest(); assert.equal(doc.exercises.at(-1).reps, 6); assert.notEqual(JSON.stringify((await kept(app, m.id)).learned), 'null'); app.clean(PLAYER);
    }),

    /** The camera refuses, or nobody moves: the set goes on by hand and nothing is lost. */
    follow_no_camera: scene({ config: KNOWN }, async (app) => {
      const m = move({ does: 'count', reps: 3 }); await book(app, { do: 'move', move: m }); const p = await app.page({ speed: 4, script: CAMERA }); await p.open(`#/run?only=${m.id}`); await sees(p, 'the movement', (s) => s.step === m.id && s.next === '시작'); await p.eval(`void (globalThis.__refuse = 'NotAllowedError')`); await press(p, '카메라로 세기');
      await sees(p, 'counting by hand', (s) => s.big === '0 / 3' && s.next === '하나'); await visit(p); const doc = await app.newest(); assert.deepEqual([doc.exercises[0].reps, doc.exercises[0].tracked], [3, false]); assert.equal((await kept(app, m.id)).learned, null); app.clean();
    }),

    /** YouTube is asked for once; a video that is gone is said, and the time still runs; a link opens elsewhere and the clock does not stop for it. */
    follow_videos: scene({ config: KNOWN }, async (app) => {
      const m = move({ source: YT }), l = move({ name: 'From a link', source: { kind: 'link', url: 'https://www.instagram.com/reel/abc/', site: 'instagram' } }); await book(app, { do: 'move', move: m }, { do: 'move', move: l });
      const p = await app.page({ speed: 3, script: `${CAMERA};${SHELL}` }); await playVideos(p, { error: 150 }); await p.open(`#/run?only=${m.id}`); await sees(p, 'the question', (s) => s.next === '시작'); await wait(400); assert.equal(await p.eval(`document.querySelectorAll('iframe').length`), 0, 'nothing is asked of YouTube before the yes'); await app.shot(p, 'consent'); await press(p, '불러오기');
      await p.waitFor(`/다른 곳에서 틀 수 없게/.test(document.querySelector('.st-hint').textContent)`, { label: 'why there is no video' }); assert.equal((await app.get('/api/config')).youtube, true); await visit(p); assert.equal((await app.newest()).exercises[0].stopped, false);
      await p.open(`#/run?only=${l.id}`); await sees(p, 'the link', (s) => s.next === '시작'); await wait(400); await app.shot(p, 'link'); await live(p, l.id, (s) => s.num !== ''); await p.eval('void globalThis.__cover(true)'); await wait(400); assert.equal((await look(p)).paused, false, 'the clock goes on beside the other window'); await p.eval('void globalThis.__cover(false)'); await visit(p); await noCamera(p); app.clean(PLAYER);
    }),

    /** A window that is covered holds a video and its clock, and both go on when it can be seen again. The pause of the player itself does the same. */
    follow_held: scene({ config: { ...KNOWN, youtube: true } }, async (app) => {
      const m = move({ source: YT, sec: 30 }); await book(app, { do: 'move', move: m }); const p = await app.page({ speed: 2, script: `${CAMERA};${SHELL}` }); await playVideos(p); await p.open(`#/run?only=${m.id}`); await live(p, m.id, (s) => s.num !== '' && Number(s.num) < 29);
      await p.eval('void globalThis.__cover(true)'); const held = await sees(p, 'held', (s) => s.paused); await wait(2500); assert.equal((await look(p)).num, held.num); await p.eval('void globalThis.__cover(false)'); await sees(p, 'going on', (s) => !s.paused && Number(s.num) < Number(held.num));
      await press(p, '아파요'); await sees(p, 'the question', (s) => s.dialog === '얼마나 아파요?'); await app.shot(p, 'pain'); await press(p, '오늘은 여기까지'); await sees(p, 'the result', (s) => s.hash.startsWith('#/result/')); const e = (await app.newest()).exercises[0]; assert.ok(e.stopped && e.pain >= 3, JSON.stringify(e)); app.clean(PLAYER);
    }),

    /** Strong pain is a day of rest for a routine too; one that was deleted says so. */
    follow_rest: scene({ config: KNOWN }, async (app) => {
      const a = move({}), r = { id: 'r_abcdefgh', name: 'Evening', color: 1, items: [{ id: a.id }] }; await book(app, { do: 'move', move: a }, { do: 'routine', routine: r }); const p = await app.page({ script: CAMERA }); await p.open(`#/run?routine=${r.id}`); await title(p, '오늘 불편한 곳이'); await p.eval(`[...document.querySelectorAll('.pick-keys button')][0].click()`);
      await p.eval(`(() => { const x = document.querySelector('.question-scale input'); x.value = 8; for (const e of ['input', 'change']) x.dispatchEvent(new Event(e, { bubbles: true })); })()`); await press(p, '시작'); await title(p, '오늘은 쉬어요'); await noCamera(p); await press(p, '알겠어요'); await p.waitFor(`location.hash === '#/'`);
      await p.open('#/run?routine=r_zzzzzzzz'); await title(p, '이 루틴은 지워졌어요'); app.clean();
    }),

    /** A file of the person's own plays its part, with its own shape and with sound when asked; the count goes on after the first set. */
    follow_file: scene({ config: KNOWN }, async (app) => {
      const m = move({ sec: 10, sets: 2, sides: 'none', source: null }), s = move({ name: 'On a chair', place: 'sit' }), p = await app.page({ speed: 1, script: CAMERA, w: 1512, h: 860 }); await p.open('#/');
      const size = await p.eval(`(async () => { const c = Object.assign(document.createElement('canvas'), { width: 360, height: 480 }), x = c.getContext('2d'); let blob = null;
        // A busy computer may record nothing at all: then it is recorded again.
        for (let n = 0; n < 6 && !(blob?.size > 2000); n++) { const r = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm' }), parts = []; r.ondataavailable = (e) => parts.push(e.data); r.start(); for (let i = 0; i < 40; i++) { x.fillStyle = 'hsl(' + i * 9 + ' 40% 40%)'; x.fillRect(0, 0, 360, 480); await new Promise((f) => setTimeout(f, 50)); } await new Promise((f) => { r.onstop = f; r.stop(); }); blob = new Blob(parts, { type: 'video/webm' }); }
        const a = await fetch('/api/moves/${m.id}/video', { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'video/webm' }, body: blob }); if (!a.ok) throw new Error('upload ' + a.status); await fetch('/api/moves/${m.id}/picture', { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'image/jpeg' }, body: await new Promise((f) => c.toBlob(f, 'image/jpeg')) }); return blob.size; })()`); assert.ok(size > 2000, `the recorded film has ${size} bytes`);
      m.source = { kind: 'file', type: 'video/webm', bytes: size }; await book(app, { do: 'move', move: m }, { do: 'move', move: s }); await p.open(`#/run?only=${m.id}`); await live(p, m.id, (q) => q.num !== '' && Number(q.num) < 9, { step: async (q) => { if (q.next === '시작') await onward(p); }, timeout: 40000 }); // nobody presses 바로 하기: the clock waits for the film
      const v = `document.querySelector('.st-film video')`; await p.waitFor(`!${v}.paused && ${v}.videoWidth > 0`, { label: 'the film plays' }); const was = await p.eval(`[${v}.paused, ${v}.muted, Math.round(${v}.clientWidth / ${v}.clientHeight * 100)]`); assert.deepEqual(was, [false, true, 75]); await p.eval(`document.querySelector('[data-key=filmsound]').click()`); assert.equal(await p.eval(`${v}.muted`), false); await app.shot(p, 'file-1512');
      await press(p, '잠깐 멈춤'); await p.waitFor(`${v}.paused`); await press(p, '계속하기'); await p.waitFor(`!${v}.paused`); await sees(p, 'the rest', (q) => q.resting); assert.equal(await p.eval(`${v}.paused`), true); await app.shot(p, 'file-rest'); await visit(p); assert.equal((await app.newest()).exercises[0].sets, 2);
      await p.open(`#/run?only=${s.id}`); await live(p, s.id, (q) => q.num !== ''); await wait(500); await app.shot(p, 'chair-1512'); await visit(p); await noCamera(p); app.clean();
    }),

    /** Every stage of it, light and dark, large and small, in both languages. */
    follow_looks: scene({ config: { ...KNOWN, look: null, youtube: true } }, async (app) => {
      const found = new Set(), name = '벽 짚고 종아리 길게 늘이는 아침 스트레칭', a = move({ name, source: { ...YT, tall: true }, sec: 60 }), b = move({ name, does: 'count', reps: 12, source: YT, sides: 'each' }), c = move({ name: 'Quiet mat', does: 'count', reps: 12, place: 'mat' }), d = move({ name: 'Counted', does: 'count', reps: 12, source: YT, learned }); await book(app, ...[a, b, c, d].map((move) => ({ do: 'move', move })));
      for (const lang of ['ko', 'en']) {
        await app.put('/api/config', { lang }); const p = await app.page({ speed: 1, script: CAMERA }), tag = (s) => `look-${lang}-${s}`; await playVideos(p);
        for (const [m, s] of [[a, 'time'], [b, 'press'], [c, 'mat'], [d, 'camera']]) {
          await p.open(`#/run?only=${m.id}`); await sees(p, 'the movement', (q) => q.step === m.id && q.next, { timeout: 25000 }); if (s !== 'camera') await everySize(app, p, tag(`${s}-first`), found); await sees(p, 'running', (q) => q.live && q.big !== '' || (q.live && q.num !== ''), { step: async (q) => { if (q.next && !q.live) await onward(p); }, timeout: 25000 }); await wait(600);
          if (s === 'camera') await sees(p, 'one counted', (q) => q.big === '1 / 12', { timeout: 25000 }); await everySize(app, p, tag(s), found); await key(p, 'Escape'); await wait(400); await p.eval(`document.querySelector('dialog .primary').click()`);
          if (s === 'camera' || s === 'time') { await p.eval(`document.querySelector('[data-key=pause]').click()`); await wait(300); await everySize(app, p, tag(`${s}-held`), found); }
          await p.eval('void (globalThis.visiting = () => false)'); // left in the middle on purpose
          if (lang === 'en') assert.equal(await p.eval(`document.querySelector('.stage').innerText.replaceAll(${JSON.stringify(name)}, '').match(/[가-힣].*/)?.[0] ?? ''`), '');
        }
      }
      try { app.clean(PLAYER); } catch (e) { found.add(e.message); } nothing(found);
    }),
  };
};
