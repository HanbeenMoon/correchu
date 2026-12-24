// Adding a movement of one's own and finding it again. Tools: app.browser.mjs.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { weekday } from '../../shared/calendar.mjs';

/** A small film of a square that moves, made in the page itself, so that no video lies in the repository. */
const FILM = `globalThis.__film = async (name = 'arm_circles.webm', { seconds = 4, w = 320, h = 180 } = {}) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), parts = []; r.ondataavailable = (e) => parts.push(e.data); r.start();
  const t0 = performance.now(); await new Promise((done) => { const draw = () => { const s = (performance.now() - t0) / 1000; x.fillStyle = '#7d9aa0'; x.fillRect(0, 0, w, h); x.fillStyle = '#f3efe6'; x.beginPath(); x.arc(w / 2, h * .3, h * .1, 0, 7); x.fill(); x.fillRect(w / 2 - h * .09, h * .42, h * .18, h * .4); x.save(); x.translate(w / 2, h * .46); x.rotate(Math.sin(s * 2) * .9); x.fillRect(-h * .35, -h * .03, h * .7, h * .06); x.restore(); s < seconds ? setTimeout(draw, 40) : done(); }; draw(); });
  await new Promise((done) => { r.onstop = done; r.stop(); }); return new File(parts, name, { type: 'video/webm' }); };
globalThis.__give = (...files) => { const d = new DataTransfer(); for (const f of files) d.items.add(f); const i = document.querySelector('.mine-first input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); };
globalThis.__drop = (what) => { const d = new DataTransfer(); if (typeof what === 'string') d.setData('text/uri-list', what); else d.items.add(what); for (const type of ['dragenter', 'dragover', 'drop']) { document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); if (type === 'dragover') globalThis.__sheet = Boolean(document.querySelector('.film-drop')); } };`;
const YT = 'https://youtu.be/aaaaaaaaaaa?t=5&si=who', SHORT = 'https://www.youtube.com/shorts/bbbbbbbbbbb', REEL = 'https://www.instagram.com/reel/abc/?igsh=who';

export default ({ KNOWN, scene, title, playVideos, assert, press, key, asks, wait, everySize, nothing, body, today, addDays, seed, sees, onward }) => {
const book = (app) => app.get('/api/book'), write = (p, text) => p.eval(`(() => { const x = document.activeElement; x.value = ${JSON.stringify(text)}; x.dispatchEvent(new Event('input', { bubbles: true })); })()`), paste = (p, text) => p.eval(`(() => { const x = document.querySelector('.mine-link input'); x.focus(); x.dispatchEvent(new ClipboardEvent('paste', { bubbles: true })); x.value = ${JSON.stringify(text)}; x.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const plays = (p) => p.waitFor(`document.querySelector('.film-tools[data-ready] .move-play')?.getAttribute('aria-label') === '영상 멈추기'`, { label: 'the video plays' }), toast = (p, text) => p.waitFor(`[...document.querySelectorAll('.toast')].some((x) => x.textContent.includes(${JSON.stringify(text)}))`, { label: `the message "${text}"` });
const made = async (p) => { await p.waitFor(`/^#\\/moves\\/my_/.test(location.hash) && document.querySelector('.move-mine h1')`, { label: 'the page of the new movement' }); return p.eval(`location.hash.split('/').at(-1)`); };
const ACTS = (moves, routines = []) => ({ acts: [...moves.map((move) => ({ do: 'move', move })), ...routines.map((routine) => ({ do: 'routine', routine }))] });
const move = (id, more) => ({ id, name: 'Test', source: null, does: 'time', sec: 30, reps: 10, repSec: 4, sets: 1, restSec: 20, sides: 'none', place: 'stand', areas: [], gear: [], note: '', learned: null, ...more });
const change = (app, acts) => fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(acts) }).then((r) => assert.ok(r.ok, `the book takes it: ${r.status}`));
/** The two sizes of the brief: everySize brings the other two. */
const others = (p) => ({ ...p, size: (w, h) => (w === 1280 ? p.size(1512, 860) : p.size(1024, h)) });
const page = (app, options = {}) => app.page({ sim: false, script: FILM, ...options });

return {
  /** A file goes in, and a movement, its video and a still picture of it are there, also after a reload, until it is deleted. */
  own_file: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/moves'); await title(p, '동작 25가지'); await press(p, '내 영상 넣기'); await title(p, '어떤 영상을 따라 할까요?');
    const bytes = await p.eval(`(async () => { const f = await __film(); globalThis.__give(f); return f.size; })()`); await title(p, '어떤 동작이에요?'); await plays(p);
    assert.equal(await p.eval(`document.querySelector('.mine-name').value`), 'arm circles', 'the name comes from the file'); assert.ok(await p.eval(`document.querySelector('.mine-care')`), 'said once, before the first one'); assert.equal((await book(app)).moves.length, 0, 'nothing is kept yet');
    await p.waitFor(`document.querySelector('.mine-film video').currentTime > 1`); await press(p, '여기부터'); await p.waitFor(`/^0:01부터$/.test(document.querySelector('.mine-span').textContent)`, { label: 'where it starts' });
    await p.waitFor(`document.querySelector('.mine-film video').currentTime > 2.6`); await press(p, '여기까지'); await p.waitFor(`/까지$/.test(document.querySelector('.mine-span').textContent)`); await p.waitFor(`document.querySelector('.mine-film video').currentTime < 2`, { label: 'the part from its beginning' });
    for (let i = 0; i < 15; i++) { const at = await p.eval(`document.querySelector('.mine-film video').currentTime`); assert.ok(at > .8 && at < 3.4, `it stays in its part: ${at}`); await wait(150); }
    await press(p, '횟수로'); await press(p, '운동 횟수 늘리기'); await press(p, '앉아서'); await press(p, '속도 0.75배'); await app.shot(p, 'file-ready'); await press(p, '동작 만들기'); const id = await made(p);
    const m = (await book(app)).moves[0]; assert.deepEqual([m.id, m.name, m.does, m.reps, m.place, m.source.kind, m.source.type, m.source.bytes, m.source.rate], [id, 'arm circles', 'count', 11, 'sit', 'file', 'video/webm', bytes, .75]); assert.ok(m.source.start > .8 && m.source.end > m.source.start + 1 && m.source.end < 3.6, JSON.stringify(m.source));
    const film = await fetch(`${app.base}/api/moves/${id}/video`), still = await fetch(`${app.base}/api/moves/${id}/picture`); assert.equal((await film.arrayBuffer()).byteLength, bytes); assert.equal(still.headers.get('content-type'), 'image/jpeg');
    await p.open(`#/moves/${id}`); await title(p, 'arm circles'); await plays(p); assert.equal(await p.eval(`document.querySelector('.mine-film video').playbackRate`), .75); assert.equal(await p.eval(`document.querySelector('.move-mine a.main').getAttribute('href')`), `#/run?only=${id}`); await app.shot(p, 'file-one');
    await press(p, '모든 동작'); await title(p, '동작 26가지'); await p.waitFor(`document.querySelector('[data-own] img')?.naturalWidth === 320`, { label: 'the still picture on the tile' }); await app.shot(p, 'library-with-own');
    // where it is done finds it; an area nobody chose does not
    await press(p, '매트에서'); await p.waitFor(`document.querySelector('.moves-own').hidden`); await press(p, '앉아서'); await p.waitFor(`document.querySelector('[data-own]').checkVisibility({ visibilityProperty: true })`); await press(p, '전체');
    await press(p, 'arm circles'); await title(p, 'arm circles'); await press(p, '지우기'); await asks(p, '이 동작을 지울까요?'); await press(p, '그대로 두기'); assert.equal((await book(app)).moves.length, 1);
    await press(p, '지우기'); await asks(p, '이 동작을 지울까요?'); await p.eval(`[...document.querySelectorAll('dialog button')].find((b) => b.textContent === '지우기').click()`); await title(p, '동작 25가지'); assert.equal((await book(app)).moves.length, 0); assert.equal((await fetch(`${app.base}/api/moves/${id}/video`)).status, 404, 'the video is gone as well'); app.clean();
  }),

  /** A link to YouTube: asked once whether YouTube may hear of it, then its title is the name, and nothing of it is kept but the address. */
  own_youtube: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await playVideos(p, { duration: 60, title: 'Slow neck turn | Some channel #shorts' }); await p.open('#/mine/new'); await title(p, '어떤 영상을');
    await paste(p, YT); await title(p, '어떤 동작이에요?'); assert.ok(!p.requests.some((q) => q.url.includes('youtube')), 'nothing is asked of YouTube before the answer'); await app.shot(p, 'youtube-question'); await press(p, '불러오기'); await plays(p);
    await p.waitFor(`document.querySelector('.mine-name').value === 'Slow neck turn'`, { label: 'the title as the name' }); assert.equal((await app.get('/api/config')).youtube, true);
    await p.eval(`(() => { const e = document.querySelector('.film-end'); e.focus(); })()`); for (let i = 0; i < 3; i++) await p.key('PageDown', 'PageDown', 34); await p.waitFor(`document.querySelector('.mine-span').textContent === '0:05부터 0:30까지'`); await p.waitFor(`document.querySelector('.mine-amount strong').textContent === '25초'`, { label: 'as long as its part' });
    await press(p, '동작 만들기'); const id = await made(p), m = (await book(app)).moves[0]; assert.deepEqual(m.source, { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 5, end: 30 }); assert.equal(m.sec, 25); await p.open(`#/moves/${id}`); await title(p, 'Slow neck turn'); await plays(p); await app.shot(p, 'youtube-one');
    // deleted with one press, and back with one press, in its routine as well
    await change(app, ACTS([], [{ id: 'r_aaaaaa', name: 'Morning', color: 0, items: [{ id: 'tall_stand' }, { id }] }])); await p.open(`#/moves/${id}`); await title(p, 'Slow neck turn'); await press(p, '지우기'); await title(p, '동작 25가지'); assert.deepEqual((await book(app)).routines[0].items, [{ id: 'tall_stand' }]);
    await press(p, '되돌리기'); await title(p, '동작 26가지'); assert.deepEqual((await book(app)).routines[0].items, [{ id: 'tall_stand' }, { id }]); assert.deepEqual((await book(app)).moves[0], m); app.clean(/youtube-nocookie/);
  }),

  /** A video that may not be played here still makes a movement; the way to the original is offered instead. */
  own_youtube_shut: scene({ config: { ...KNOWN, youtube: true } }, async (app) => {
    const p = await page(app); await playVideos(p, { error: 150, title: '' }); await p.open(`#/mine/new?link=${encodeURIComponent(SHORT)}`); await title(p, '어떤 동작이에요?'); await p.waitFor(`/다른 곳에서 틀 수 없게/.test(document.querySelector('.pl-ask')?.textContent)`); await app.shot(p, 'youtube-shut');
    await press(p, '동작 만들기'); await p.waitFor(`document.querySelector('.mine-side .mine-wrong').textContent === '이름을 적어 주세요.' && document.activeElement.matches('.mine-name')`, { label: 'a name is asked for' }); await write(p, 'Short one'); await press(p, '동작 만들기'); await made(p); assert.deepEqual((await book(app)).moves[0].source, { kind: 'youtube', ref: 'bbbbbbbbbbb', start: 0, tall: true }); app.clean(/youtube-nocookie/);
  }),

  /** A site that lends no player: only the address is kept, without who shared it. With the keyboard alone. */
  own_link: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await write(p, 'just words'); await key(p, 'Enter'); await p.waitFor(`/영상 주소가 아니에요/.test(document.querySelector('.mine-wrong').textContent)`); await app.shot(p, 'not-a-link'); await write(p, REEL); await key(p, 'Enter'); await title(p, '어떤 동작이에요?');
    assert.match(await p.eval(`document.querySelector('.pl-ask strong').textContent`), /인스타그램/); await p.waitFor(`document.activeElement.matches('.mine-name')`); await write(p, 'Reel one'); for (let i = 0; i < 12 && await p.eval(`!document.activeElement.matches('[role=spinbutton]')`); i++) await key(p, 'Tab'); await key(p, 'ArrowRight'); await p.waitFor(`document.activeElement.textContent === '35초'`);
    for (let i = 0; i < 12 && await p.eval(`!document.activeElement.matches('.mine-go .main')`); i++) await key(p, 'Tab'); await key(p, 'Enter'); await made(p); const m = (await book(app)).moves[0]; assert.deepEqual([m.source, m.sec], [{ kind: 'link', url: 'https://www.instagram.com/reel/abc/', site: 'instagram' }, 35]); await app.shot(p, 'link-one'); await key(p, 'Escape'); await title(p, '동작 26가지'); app.clean();
  }),

  /** What was filled in survives a reload; changing a movement starts with what it is. */
  own_edit: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await press(p, '영상 없이 만들기'); await title(p, '어떤 동작이에요?'); await p.waitFor(`document.activeElement.matches('.mine-name')`); await write(p, 'Wall push'); await press(p, '매트에서'); await press(p, '더 정하기'); await press(p, '세트 늘리기'); await press(p, '한쪽씩 하기'); await wait(900); await body(p, '가슴'); await p.waitFor(`document.querySelector('.mine-areas').textContent === '가슴'`); await app.shot(p, 'more-open');
    await p.goto('about:blank'); await p.goto(`${app.base}/#/mine/new`); await title(p, '어떤 동작이에요?'); assert.equal(await p.eval(`document.querySelector('.mine-name').value`), 'Wall push', 'still there after a reload'); await press(p, '동작 만들기'); const id = await made(p); let m = (await book(app)).moves[0]; assert.deepEqual([m.sets, m.sides, m.areas, m.place, m.source], [2, 'each', ['chest'], 'mat', null]);
    await press(p, '고치기'); await title(p, '동작 고치기'); await p.eval(`document.querySelector('.mine-name').focus()`); assert.equal(await p.eval(`document.querySelector('.mine-care')`), null); await write(p, 'Floor push'); await press(p, '저장'); await title(p, 'Floor push'); m = (await book(app)).moves; assert.deepEqual([m.length, m[0].id, m[0].name, m[0].sets], [1, id, 'Floor push', 2]);
    await press(p, '내 몸'); await p.waitFor(`location.hash === '#/body'`); await p.open('#/mine/new'); await title(p, '어떤 영상을'); // a finished one leaves no draft behind
    // the person's own movement is nothing the app can answer about, and nothing breaks when it is asked there
    await p.open(`#/moves/${id}`); await title(p, 'Floor push'); await press(p, '물어보기'); await p.waitFor(`document.querySelectorAll('.ask-idea').length === 3`); assert.match(await p.eval(`document.querySelector('.ask-idea').textContent`), /앉아서/); await press(p, '앉아서'); await p.waitFor(`document.querySelector('.ask-say')`); await key(p, 'Escape');
    await p.open('#/moves/my_gonegone'); await title(p, '동작 26가지'); await p.open('#/mine/my_gonegone'); await title(p, '동작 26가지'); app.clean();
  }),

  /** Dropped on the library: a link and a film are taken, anything else is told. A file that cannot be played keeps nothing. */
  own_drop: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/moves'); await title(p, '동작 '); await p.eval(`__drop(new File(['x'], 'note.txt', { type: 'text/plain' }))`); await toast(p, '영상 파일이 아니에요'); assert.equal(await p.eval('__sheet'), true, 'the page shows that it takes things'); assert.equal(await p.eval(`document.querySelector('.film-drop')`), null);
    await p.eval(`__drop(${JSON.stringify(REEL)})`); await title(p, '어떤 동작이에요?'); assert.match(await p.eval(`document.querySelector('.pl-ask strong').textContent`), /인스타그램/); await p.open('#/moves'); await title(p, '동작 '); await p.eval(`(async () => { const f = await __film('IMG_0001.webm', { seconds: 1.5, w: 180, h: 320 }); __drop(f); })()`); await title(p, '어떤 동작이에요?'); await plays(p); assert.equal(await p.eval(`document.querySelector('.mine-name').value`), '', 'a number is no name');
    assert.ok(await p.eval(`(() => { const b = document.querySelector('.mine-film').getBoundingClientRect(); return b.height > b.width * 1.6; })()`), 'an upright film stands upright'); await app.shot(p, 'file-tall');
    await p.eval(`__drop(new File(['this is no film'], 'broken.mp4', { type: 'video/mp4' }))`); await p.waitFor(`/재생할 수 없어요/.test(document.querySelector('.mine-first .mine-wrong')?.textContent)`, { label: 'the broken file is told' }); await app.shot(p, 'file-broken'); assert.equal((await book(app)).moves.length, 0);
    await p.eval(`__drop(Object.defineProperty(new File(['x'], 'long.mp4', { type: 'video/mp4' }), 'size', { value: 3 * 1024 ** 3 }))`); await wait(200); app.clean();
    // too large is said before anything is read
    await p.eval(`(() => { const i = document.querySelector('.mine-first input[type=file]'), f = Object.defineProperty(new File(['x'], 'long.mp4', { type: 'video/mp4' }), 'size', { value: 3 * 1024 ** 3 }); Object.defineProperty(i, 'files', { value: [f] }); i.dispatchEvent(new Event('change')); })()`); await p.waitFor(`/2GB보다 큰/.test(document.querySelector('.mine-wrong').textContent)`);
  }),

  /** The clipboard is read only when the person presses the button for it, and a refusal has a way out. */
  own_paste: scene({ config: KNOWN }, async (app) => {
    const p = await page(app, { script: `${FILM};globalThis.__asked = 0; Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => { globalThis.__asked++; if (globalThis.__clip === undefined) throw new DOMException('no', 'NotAllowedError'); return globalThis.__clip; } } });` }); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await wait(500); assert.equal(await p.eval('__asked'), 0);
    await press(p, '붙여넣기'); await p.waitFor(`/V로 붙여 넣어 주세요/.test(document.querySelector('.mine-wrong').textContent) && document.activeElement.matches('.mine-link input')`, { label: 'another way' }); await p.eval(`globalThis.__clip = ''`); await press(p, '붙여넣기'); await p.waitFor(`/복사한 링크가 없어요/.test(document.querySelector('.mine-wrong').textContent)`); await p.eval(`globalThis.__clip = 'look at this ${REEL}'`); await press(p, '붙여넣기'); await title(p, '어떤 동작이에요?'); assert.equal(await p.eval('__asked'), 3); app.clean();
  }),

  /** Saving a film takes a while and may fail: the page shows that it goes on, says what went wrong, keeps everything, and the next press does it. Another film in its place is another film after a reload as well. */
  own_saving: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await p.eval(`(async () => { __give(await __film('push.webm', { seconds: 2 })); })()`); await plays(p); await p.eval(`(() => { const real = fetch; globalThis.fetch = async (url, o) => { if (o?.method === 'PUT' && /\\/video$/.test(url)) { await new Promise((r) => { globalThis.__on = r; }); if (globalThis.__fail !== false) return new Response(JSON.stringify({ error: { message: '저장 공간이 부족해요.' } }), { status: 507 }); } return real(url, o); }; })()`);
    await press(p, '동작 만들기'); await p.waitFor(`globalThis.__on && /영상을 넣고 있어요/.test(document.querySelector('.mine-going').textContent)`, { label: 'that it goes on' }); await wait(600); await app.shot(p, 'saving'); assert.equal(await p.eval(`document.querySelector('.mine-go').inert`), true, 'one press is enough'); await p.eval('__on()'); await p.waitFor(`document.querySelector('.mine-side .mine-wrong').textContent === '저장 공간이 부족해요.' && !document.querySelector('.mine-go').inert`, { label: 'what went wrong' }); await app.shot(p, 'saving-failed'); assert.equal((await book(app)).moves.length, 0); assert.equal(await p.eval(`document.querySelector('.mine-name').value`), 'push');
    await p.eval('globalThis.__fail = false; delete globalThis.__on'); await press(p, '동작 만들기'); await p.waitFor('globalThis.__on'); await p.eval('__on()'); const id = await made(p), was = (await book(app)).moves[0].source.bytes;
    // the edge of the part, pulled with the pointer
    await press(p, '고치기'); await title(p, '동작 고치기'); await p.waitFor(`document.querySelector('.film-tools[data-ready]')`); await wait(700); const at = await p.eval(`(() => { const e = document.querySelector('.film-start').getBoundingClientRect(), l = document.querySelector('.film-line').getBoundingClientRect(); return { x: e.right - 4, y: e.top + 22, w: l.width }; })()`), mouse = (type, x) => p.send('Input.dispatchMouseEvent', { type, x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mousePressed', at.x); for (let i = 1; i <= 5; i++) await mouse('mouseMoved', at.x + at.w * .05 * i); await mouse('mouseReleased', at.x + at.w * .25); await p.waitFor(`/^0:00부터$/.test(document.querySelector('.mine-span').textContent)`); await plays(p); await press(p, '저장'); await title(p, 'push'); const cut = (await book(app)).moves[0].source; assert.ok(cut.start > .3 && cut.start < .8, JSON.stringify(cut));
    await press(p, '고치기'); await title(p, '동작 고치기'); await press(p, '다른 영상'); await title(p, '어떤 영상을'); await press(p, '그대로 두기'); await title(p, '동작 고치기'); await press(p, '다른 영상'); await title(p, '어떤 영상을'); await p.eval(`(async () => { __give(await __film('other.webm', { seconds: 3 })); })()`); await title(p, '동작 고치기'); await plays(p); await p.goto('about:blank'); await p.goto(`${app.base}/#/mine/${id}`); await title(p, '어떤 영상을'); assert.match(await p.eval(`document.querySelector('.mine-wrong').textContent`), /다시 골라/); await p.eval(`(async () => { __give(await __film('other.webm', { seconds: 3 })); })()`); await plays(p); await press(p, '저장'); await title(p, 'push');
    const m = (await book(app)).moves, film = await (await fetch(`${app.base}/api/moves/${id}/video`)).arrayBuffer(); assert.equal(m.length, 1); assert.notEqual(m[0].source.bytes, was); assert.equal(film.byteLength, m[0].source.bytes); app.clean();
  }),

  /** A movement goes into a routine that is there, once, or into a new one. */
  own_routine: scene({ config: KNOWN }, async (app) => {
    await change(app, ACTS([move('my_aaaaaa')])); const p = await page(app); await p.open('#/moves/my_aaaaaa'); await title(p, 'Test'); await press(p, '루틴에 넣기'); await p.waitFor(`location.hash === '#/plan?routine=new&add=my_aaaaaa'`);
    await change(app, ACTS([], [{ id: 'r_aaaaaa', name: 'Morning', color: 0, items: [] }, { id: 'r_bbbbbb', name: 'Evening', color: 1, items: [] }])); await p.open('#/moves/my_aaaaaa'); await title(p, 'Test'); await press(p, '루틴에 넣기'); await asks(p, '어느 루틴에 넣을까요?'); await wait(400); await app.shot(p, 'which-routine'); await press(p, 'Evening'); await toast(p, 'Evening에 넣었어요'); assert.deepEqual((await book(app)).routines.map((r) => r.items), [[], [{ id: 'my_aaaaaa' }]]);
    await press(p, '루틴에 넣기'); await asks(p, '어느 루틴에 넣을까요?'); await press(p, 'Evening'); await toast(p, '이미 들어 있어요'); await press(p, '되돌리기'); for (let i = 0; i < 20 && (await book(app)).routines[1].items.length; i++) await wait(100); assert.deepEqual((await book(app)).routines[1].items, []); app.clean();
  }),

  /** The first screen plays the person's own file where the figure stands, silently, and goes on to the next movement; the week and the calendar agree about a day with something else on it. */
  own_today: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await p.eval(`(async () => __give(await __film('arm_circles.webm', { w: 180, h: 320 })))()`); await title(p, '어떤 동작이에요?'); await press(p, '동작 만들기'); const id = await made(p), date = today(), later = (n) => addDays(date, n);
    await change(app, { acts: [{ do: 'routine', routine: { id: 'r_aaaaaa', name: 'Morning', color: 3, items: [{ id }, { id: 'tall_stand' }] } }, { do: 'rule', rule: { id: 'p_aaaaaa', routine: 'r_aaaaaa', start: later(-7), until: null, every: 1, time: null, cue: '' } }] });
    const shown = () => p.eval(`(() => { const v = document.querySelector('.today-film video'), seen = (x) => x.checkVisibility() && x.getBoundingClientRect().width > 0; return { film: seen(v), body: seen(document.querySelector('.today-stage')), on: !v.paused, quiet: v.muted, box: [v.offsetWidth, v.offsetHeight], at: [...document.querySelectorAll('.strip-item')].findIndex((x) => x.hasAttribute('data-on')) }; })()`);
    await p.open('#/'); await title(p, 'Morning'); await p.waitFor(`document.querySelector('.today-film video').currentTime > .4 && document.querySelector('.strip img')?.naturalWidth`, { label: 'the film on the first screen' }); const first = await shown(); assert.deepEqual([first.film, first.body, first.on, first.quiet, first.at], [true, false, true, true, 0]); assert.ok(first.box[1] > 300 && first.box[1] > first.box[0], `it is large: ${first.box}`); await app.shot(p, 'today-film');
    await p.waitFor(`document.querySelectorAll('.strip-item')[1].hasAttribute('data-on')`, { label: 'the next movement by itself' }); const next = await shown(); assert.deepEqual([next.film, next.body, next.on], [false, true, false]);
    await p.eval(`document.querySelector('.strip-show').click()`); await p.waitFor(`document.querySelector('.today-film video').currentTime > .4 && !document.querySelector('.today-film').hidden`); await wait(4500); assert.equal((await shown()).at, 0, 'picked by hand it stays');
    await seed(app, { days: [1] }); await p.open('#/'); await title(p, 'Morning'); await p.waitFor(`document.querySelectorAll('.today-week .mark').length === 7`); const day = weekday(date) % 7; // the week begins on Sunday here
    if (day > 0) { const mark = await p.eval(`(() => { const m = document.querySelectorAll('.today-week .mark')[${day - 1}]; return [m.dataset.state, m.dataset.color]; })()`); await p.open('#/plan'); await p.waitFor(`document.querySelector('.cal-chip')`); const chips = await p.eval(`[...document.querySelectorAll('[data-date="${later(-1)}"] .cal-chip')].map((c) => { const m = c.querySelector('.mark'); return [c.dataset.state, m.dataset.color]; })`);
      assert.equal(mark[0], 'done'); assert.deepEqual(mark, chips.find((c) => c[0] === 'done'), JSON.stringify(chips)); }
    app.clean();
  }),

  /** A computer set to less motion: no video starts by itself, one press plays it, and in a visit it runs because the person pressed start. */
  own_calm: scene({ config: KNOWN }, async (app) => {
    const p = await page(app), playing = `(() => { const v = document.querySelector('video'); return Boolean(v) && !v.paused && v.currentTime > 0; })()`, waits = async (where) => { await p.waitFor(`document.querySelector('video')?.readyState >= 2`, { label: `the video of ${where} is there` }); await wait(700); assert.equal(await p.eval(playing), false, `${where} waits`); };
    await p.media({ 'prefers-reduced-motion': 'reduce' }); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await p.eval(`(async () => __give(await __film('arm_circles.webm')))()`); await title(p, '어떤 동작이에요?'); await waits('a new movement'); await press(p, '영상 틀기'); await plays(p); await press(p, '동작 만들기'); const id = await made(p);
    await p.open(`#/moves/${id}`); await title(p, 'arm circles'); await waits('its own page'); await press(p, '영상 틀기'); await plays(p);
    await change(app, { acts: [{ do: 'routine', routine: { id: 'r_aaaaaa', name: 'Morning', color: 3, items: [{ id }] } }, { do: 'rule', rule: { id: 'p_aaaaaa', routine: 'r_aaaaaa', start: today(), until: null, every: 1, time: null, cue: '' } }] });
    await p.open('#/'); await title(p, 'Morning'); await waits('the first screen'); await app.shot(p, 'calm-today');
    await p.open(`#/run?only=${id}`); await sees(p, 'the movement runs', (s) => s.step === id && s.live && s.num !== '', { step: async (s) => { if (s.next && !s.live) await onward(p); }, timeout: 20000 }); await p.waitFor(playing, { label: 'the video of the visit' }); app.clean();
  }),

  /** Every screen of this part in every size, both themes, both languages. */
  ...Object.fromEntries(['ko', 'en'].map((lang) => [`own_looks_${lang}`, scene({ config: { ...KNOWN, look: null, lang, youtube: true } }, async (app) => {
    const p = await page(app), found = new Set(), en = lang === 'en', all = async (name) => { await wait(900); await everySize(app, p, `${lang} ${name}`, found); await everySize(app, others(p), `${lang} ${name} b`, found); }; await playVideos(p, { duration: 95, title: en ? 'A long name for a stretch of the whole back' : '굳은 등을 천천히 풀어 주는 긴 스트레칭' });
    await p.open('#/mine/new'); await p.waitFor(`document.querySelector('.mine-first h1')`); await all('first'); await p.eval(`(async () => __give(await __film(${en ? "'arm_circles.webm'" : "'팔 돌리기.webm'"})))()`); await p.waitFor(`document.querySelector('.film-tools[data-ready]')`); await p.eval(`document.querySelector('.film-end').focus()`); await p.key('ArrowLeft', 'ArrowLeft', 37); await all('file');
    await p.eval(`document.querySelector('.mine-more summary').click()`); await wait(900); await app.shot(p, `${lang}-more-open`); await p.eval(`document.querySelector('#view').scrollTo(0, 0)`); await all('more'); await p.eval(`document.querySelector('.mine-go .btn').click()`); await made(p); await all('one file');
    await p.open(`#/mine/new?link=${encodeURIComponent(YT)}`); await p.waitFor(`document.querySelector('.film-tools[data-ready]') && document.querySelector('.mine-name').value`); await all('youtube'); await p.eval(`document.querySelector('.mine-go .btn').click()`); await made(p); await all('one youtube');
    await change(app, ACTS([move('my_aaaaaa', { name: en ? 'Reel for the shoulders' : '어깨 릴스', place: 'mat', source: { kind: 'link', url: 'https://www.instagram.com/reel/abc/', site: 'instagram' }, does: 'count' }), move('my_bbbbbb', { name: en ? 'Towel pull' : '수건 당기기', place: 'sit', sides: 'each', sets: 2, note: en ? 'Elbows stay low.' : '팔꿈치는 낮게.' })]));
    await p.open('#/moves/my_aaaaaa'); await p.waitFor(`document.querySelector('.pl-ask')`); await all('one link'); await p.open('#/moves/my_bbbbbb'); await p.waitFor(`document.querySelector('.move-stage')?.width > 300`); await all('one none'); await p.open('#/mine/my_bbbbbb'); await p.waitFor(`document.querySelector('.move-stage')?.width > 300`); await all('edit none'); await p.open('#/moves'); await p.waitFor(`document.querySelectorAll('.moves-item canvas').length === 28`, { timeout: 20000, label: 'every picture' }); await all('library');
    await change(app, { acts: (await book(app)).moves.map((m) => ({ do: 'move-out', id: m.id })) }); await p.open('#/moves'); await p.waitFor(`document.querySelectorAll('.moves-item canvas').length === 25`, { timeout: 20000, label: 'every picture' }); await all('library empty');
    if (en) for (const x of await p.eval(`[...document.querySelectorAll('#view *')].flatMap((x) => [...x.childNodes]).filter((n) => n.nodeType === 3 && /[가-힣]/.test(n.data)).map((n) => n.data)`)) found.add(`Korean: ${x}`); try { app.clean(/youtube-nocookie/); } catch (e) { found.add(e.message); } nothing(found);
  })])),

  /** YouTube's player answers to the same few words as a file. A stand-in plays its part here: the real one shows only a minute to a browser without a window. */
  own_player: scene({ config: KNOWN }, async (app) => {
    const p = await page(app); await playVideos(p, { duration: 40 }); await p.open('#/moves'); await title(p, '동작 ');
    await p.eval(`(async () => {
      const { createPlayer } = await import('/js/player.js'), host = Object.assign(document.createElement('div'), { className: 'pl', style: 'width:480px;height:270px' }); document.querySelector('#view').replaceChildren(host);
      globalThis.__states = []; globalThis.__player = createPlayer(host, { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 10, end: 12, rate: 0.5 }, { onChange: (n) => { if (__states.at(-1) !== n.state) __states.push(n.state); } }); __player.play();
    })()`);
    await p.waitFor(`__player.now.state === 'playing' && __player.now.time > 10.6`, { label: 'the part that was asked for' });
    assert.equal(await p.eval('__player.now.title'), 'A video'); assert.equal(await p.eval('__player.now.duration'), 40);
    await p.waitFor(`__player.now.time > 11.6`); await p.waitFor(`__player.now.time < 10.6 && __player.now.state === 'playing'`, { label: 'the beginning of the part again' });
    await p.eval('__player.pause()'); await p.waitFor(`__player.now.state === 'paused'`);
    await p.eval('__player.free()'); assert.equal(await p.eval(`document.querySelectorAll('iframe').length`), 0);
    // A file that does not say how long it is, asked to play at once, as a visit does: it begins at its part, and what the search for its end sets off is not told as a pause.
    const own = await p.eval(`(async () => {
      const { createPlayer } = await import('/js/player.js'), host = Object.assign(document.createElement('div'), { className: 'pl', style: 'width:480px;height:270px' }), said = [], src = URL.createObjectURL(await __film('late.webm', { seconds: 3 })); document.querySelector('#view').replaceChildren(host);
      let from = null; const x = createPlayer(host, { kind: 'file', type: 'video/webm', bytes: 1, start: 1, end: 2.5 }, { file: src, onChange: (n) => { if (said.at(-1) !== n.state) said.push(n.state); if (n.state === 'playing') from ??= n.time; } }); x.play();
      for (let i = 0; i < 100 && x.now.state !== 'playing'; i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 600)); const r = { said, from, on: !x.video.paused, long: x.now.duration }; x.free(); return r;
    })()`);
    assert.ok(own.said[0] === 'ready' && own.said.includes('playing') && !own.said.some((x) => ['paused', 'ended', 'tap', 'trouble'].includes(x)) && own.on, JSON.stringify(own)); assert.ok(own.from >= .9 && own.from < 1.6 && own.long > 2, JSON.stringify(own));
    app.clean(/youtube-nocookie/);
  }),
  /** Out of sight nothing plays, on the page of a movement as in a visit, and what was playing goes on afterwards. What the person stopped stays stopped. */
  own_covered: scene({ config: { ...KNOWN, youtube: true } }, async (app) => {
    const SHELL = `window.shell = { keepAwake: async () => {}, askCamera: async () => true, updateState: async () => ({}), onCovered: (fn) => { globalThis.__cover = fn; } };`, p = await page(app, { script: `${FILM};${SHELL}` }), video = `document.querySelector('.mine-film video')`;
    const cover = (on) => p.eval(`void globalThis.__cover(${on})`), stands = async (what) => { const at = await p.eval(what); await wait(900); assert.equal(await p.eval(what), at, 'it stands still'); };
    await playVideos(p, { duration: 40 }); await p.open('#/mine/new'); await title(p, '어떤 영상을'); await p.eval(`(async () => __give(await __film()))()`); await title(p, '어떤 동작이에요?'); await plays(p); await press(p, '동작 만들기'); const id = await made(p); await p.open(`#/moves/${id}`); await title(p, 'arm circles'); await plays(p);
    await cover(true); await p.waitFor(`${video}.paused`, { label: 'a covered film stops' }); await stands(`${video}.currentTime`); await cover(false); await p.waitFor(`!${video}.paused`, { label: 'and goes on' });
    await press(p, '영상 멈추기'); await p.waitFor(`${video}.paused`); await cover(true); await wait(200); await cover(false); await wait(700); assert.equal(await p.eval(`${video}.paused`), true, 'what the person stopped stays stopped');
    // opened while nobody sees it: it waits
    await cover(true); await p.eval(`location.hash = '#/moves'`); await title(p, '동작 '); await p.eval(`location.hash = '#/moves/${id}'`); await title(p, 'arm circles'); await wait(1200); assert.equal(await p.eval(`${video}.paused`), true, 'it waits'); await cover(false); await plays(p);
    // YouTube's player, its own buttons as well
    await p.eval(`(async () => { const { createPlayer } = await import('/js/player.js'), host = Object.assign(document.createElement('div'), { className: 'pl', style: 'width:480px;height:270px' }); document.querySelector('#view').replaceChildren(host); globalThis.__player = createPlayer(host, { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 0 }); __player.play(); })()`);
    const state = (s) => p.waitFor(`__player.now.state === '${s}'`, { label: `YouTube is ${s}` }); await state('playing'); await cover(true); await state('paused'); await cover(false); await state('playing');
    // whoever steers it, like a visit, pauses and starts it alone
    await cover(true); await p.eval('__player.pause()'); await state('paused'); await cover(false); await wait(700); assert.equal(await p.eval('__player.now.state'), 'paused'); await p.eval('__player.play()'); await state('playing'); await p.eval(`(() => { __player.pause(); globalThis.__cover(true); globalThis.__cover(false); })()`); await wait(700); assert.equal(await p.eval('__player.now.state'), 'paused', 'stopped in the same moment'); await p.eval('__player.free()');
    // in a visit
    await p.open(`#/run?only=${id}`); await sees(p, 'the movement runs', (s) => s.step === id && s.live && s.num !== '', { step: async (s) => { if (s.next && !s.live) await onward(p); }, timeout: 20000 }); const film = `document.querySelector('.stage video.pl-video')`, on = `(() => { const v = ${film}; return !v.paused && !document.querySelector('.stage.paused'); })()`, off = `(() => { const v = ${film}; return v.paused && Boolean(document.querySelector('.stage.paused')); })()`;
    await p.waitFor(on); await cover(true); await p.waitFor(off, { label: 'the visit and its film stand still' }); await cover(false); await p.waitFor(on, { label: 'both go on' }); await wait(700); await key(p, ' '); await p.waitFor(off, { label: 'the space bar holds both' }); await cover(true); await wait(200); await cover(false); await wait(800); assert.equal(await p.eval(off), true, 'paused by the person'); app.clean(/youtube-nocookie/);
  }),
  /** Routines that cannot be read: said once, and everything else works. */
  own_book_damaged: scene({ config: KNOWN }, async (app) => {
    const file = join(app.dataDir, 'book.json'); await writeFile(file, '{'); const p = await page(app); await p.open('#/'); await toast(p, '저장된 루틴을 읽을 수 없어서'); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim()`); await app.shot(p, 'book-damaged');
    await wait(400); await p.goto('about:blank'); await p.goto(`${app.base}/#/moves`); await title(p, '동작 '); await wait(700); assert.equal(await p.eval(`document.querySelectorAll('.toast').length`), 0, 'it is said once');
    await writeFile(file, '{"schema":2}'); await p.goto('about:blank'); await p.goto(`${app.base}/#/mine/new`); await title(p, '어떤 영상을'); await toast(p, '새로운 버전'); await app.shot(p, 'book-newer');
    await p.eval(`document.querySelector('.toast').remove()`); await press(p, '영상 없이 만들기'); await title(p, '어떤 동작이에요?'); await write(p, 'Wall push'); await press(p, '동작 만들기'); await toast(p, '새로운 버전'); assert.equal(await p.eval(`document.querySelector('.mine-name').value`), 'Wall push'); assert.equal(await readFile(file, 'utf8'), '{"schema":2}'); app.clean(/\/api\/book|status of 500/);
  }),
  own_player_shut: scene({ config: KNOWN }, async (app) => {
    const p = await app.page({ sim: false }); await playVideos(p, { error: 150 }); await p.open('#/moves'); await title(p, '동작 ');
    await p.eval(`(async () => { const { createPlayer } = await import('/js/player.js'), host = document.createElement('div'); document.querySelector('#view').replaceChildren(host); globalThis.__player = createPlayer(host, { kind: 'youtube', ref: 'aaaaaaaaaaa' }); __player.play(); })()`);
    await p.waitFor(`__player.now.trouble === 'shut'`); await p.eval('__player.free()'); app.clean(/youtube-nocookie/);
  }),
};
};
