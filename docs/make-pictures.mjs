// Makes the pictures of the README and of the landing page out of the real app, with example records and the app's 3D figure in front of the camera:
// node docs/make-pictures.mjs [today session move body plan follow app|plan|follow-[en-]light|dark moves stills]   `session` and the films need a graphics card.
// The screens for posts are made only when they are named, or by docs/make-press.mjs: screen-mac-today|calendar|video|body screen-phone-today|calendar|moves
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sampleConfig, samplePerson } from '../server/sample.mjs';
import { startServer } from '../server/server.mjs';
import { STORY } from '../site/story.js';
import { launch } from '../tests/browser/cdp.mjs';
import { phoneNews } from '../server/phone/sync.mjs';
import { serve, speak } from './film.mjs';

const out = new URL('./images/', import.meta.url).pathname, site = new URL('../site/', import.meta.url).pathname, press = join(site, 'press'), wanted = process.argv.slice(2), args = process.env.APP_CHROME_ARGS?.split(' ') ?? [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), day = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const config = sampleConfig(day);
/** A film of nobody: the app's own figure in a room of another colour, eight seconds long. */
let film = null; const OWN = { type: 'video/webm' };
const makeFilm = (p) => p.eval(`(async () => {
  const { showFigure, keyTime } = await import('/figure/index.mjs'); document.documentElement.dataset.theme = 'dark'; const W = 1280, H = 720, small = document.body.appendChild(document.createElement('canvas')), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = out.getContext('2d');
  small.style.cssText = 'position:fixed;left:0;top:0;width:' + W / devicePixelRatio + 'px;height:' + H / devicePixelRatio + 'px'; const f = await showFigure(small, { move: 'arm_raise', pad: [.1, .06, .1, .05], focus: [] }), wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, '#33525a'); wall.addColorStop(.72, '#2a434a'); wall.addColorStop(.721, '#6e5a47'); wall.addColorStop(1, '#57473a');
  const rec = new MediaRecorder(out.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 4e6 }), parts = [], began = performance.now(); rec.ondataavailable = (e) => parts.push(e.data); let on = true;
  const draw = () => { if (!on) return; g.fillStyle = wall; g.fillRect(0, 0, W, H); f.seek(((performance.now() - began) / 1000) % f.duration); g.drawImage(small, 0, 0, W, H); requestAnimationFrame(draw); }; draw(); rec.start(); await new Promise((r) => setTimeout(r, 8000)); await new Promise((r) => { rec.onstop = r; rec.stop(); }); on = false;
  const code = async (blob) => { const bytes = new Uint8Array(await blob.arrayBuffer()); let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(text); };
  g.fillStyle = wall; g.fillRect(0, 0, W, H); f.seek(keyTime(f.move)); g.drawImage(small, 0, 0, W, H); const still = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }); still.getContext('2d').drawImage(out, 0, 0, 640, 360); f.free();
  return { film: await code(new Blob(parts)), still: await code(await new Promise((r) => still.toBlob(r, 'image/jpeg', .86))) }; })()`, { timeout: 60000 }).then((x) => ({ film: Buffer.from(x.film, 'base64'), still: Buffer.from(x.still, 'base64') }));

const dataDir = await mkdtemp(join(tmpdir(), 'pictures-')), server = await startServer({ port: 0, dataDir }), base = server.urls.main.replace(/\/$/, '');
const chrome = await launch({ args, width: 1280, height: 820 }); let pages = null; // the address of the phone page, once it is needed
try {
  const put = async (path, body) => { const r = await fetch(base + path, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); };
  await put('/api/config', config); await samplePerson({ day, film: OWN }).records(put); await mkdir(out, { recursive: true });
  const post = async (...acts) => { const r = await fetch(`${base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts }) }); if (!r.ok) throw new Error(`book: ${r.status} ${await r.text()}`); };
  const page = async (hash, { actor, scheme } = {}) => { const p = await chrome.newPage(null, { w: 1280, h: 820 }); if (actor) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: await readFile(new URL('../tests/browser/actor.js', import.meta.url), 'utf8') }); if (scheme) await p.media({ 'prefers-color-scheme': scheme }); await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false }); await p.goto(`${base}/${hash}`); return p; };
  const until = async (p, when, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await p.eval(when)) return; throw new Error(`never: ${when}`); };
  /** The figure's shape has arrived and every canvas had time to draw it and to come to rest. */
  const drawn = async (p) => { await until(p, `performance.getEntriesByType('resource').some((r) => /body\\.bin/.test(r.name) && r.responseEnd > 0)`); await wait(6000); };
  const month = async (scheme) => { const p = await page('#/plan', { scheme }); await p.waitFor(`document.querySelector('.cal-chip')`); await drawn(p); return p; };
  /** Some seconds into the person's own film. */
  const along = async (scheme) => { const p = await page('#/run?only=my_example1', { scheme, actor: true }); await until(p, `[...document.querySelectorAll('.stage button.main')].some((b) => b.offsetParent)`); await wait(700); await p.eval(`[...document.querySelectorAll('.stage button.main')].find((b) => b.offsetParent).click()`); await wait(12000); return p; };
  const today = async (scheme) => { const p = await page('#/', { scheme }); await drawn(p); return p; };
  const body = async (scheme) => { const p = await page('#/body', { scheme }); await drawn(p); await wait(2500); return p; };
  /** The phone page of the same person, with what the Mac hands over to it. tab: which one it stands on. */
  const phone = async (tab, ready) => {
    const { url } = pages ??= await serve(), ask = async (what) => (await fetch(`${base}/api/${what}`)).json(), store = { config: () => ask('config'), book: () => ask('book'), list: async (name) => ({ documents: (await ask(name))[name] }) }, news = await phoneNews(store);
    const p = await chrome.newPage(null, { mobile: true }); await speak(p, 'ko'); await p.media({ 'prefers-color-scheme': 'light' }); await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await p.goto(`${url}phone/`); await p.waitFor(`document.querySelector('#page h1')`); await p.eval(`import('/phone/storage.mjs').then((s) => s.save('notebook', ${JSON.stringify({ news, id: 'example', at: Date.now(), out: [] })}))`);
    await p.goto('about:blank'); await p.goto(`${url}phone/`); await p.waitFor(`document.querySelector('#page h1')`); await drawn(p); // the first tab has a figure for sure
    await p.eval(`document.querySelectorAll('nav button')[${tab}].click()`); await p.waitFor(ready); await wait(3000); return p;
  };
  const SHOTS = {
    today: () => today(),
    async session() { // the figure leans on one leg, and the stage has just said so
      const p = await page('#/run?only=box_squat', { actor: true }); await p.waitFor('globalThis.actor'); await p.eval('void (actor.wrong = actor.mirror = true)');
      const go = `(() => { for (const b of document.querySelectorAll('.stage button.main, .question button')) if (b.offsetParent && /^(시작|바로 하기|건너뛰고 시작|0)$/.test(b.textContent.trim())) b.click(); const cue = document.querySelector('.st-cue'); return /^[2-5] \\/ /.test(document.querySelector('.st-big')?.textContent ?? '') && Boolean(cue?.offsetParent && !cue.hidden && cue.dataset.tone !== 'good' && cue.textContent.trim() && document.querySelector('.st-meter[data-level=out]')); })()`;
      for (const end = Date.now() + 240000; !await p.eval(go); await wait(60)) if (Date.now() > end) throw new Error(`the movement never began: ${await p.eval('document.body.innerText.slice(0, 300)')}`);
      await wait(160); return p; // before it has come back
    },
    async move() { const p = await page('#/moves/box_squat'); await drawn(p); return p; },
    body: () => body(), plan: () => month(), follow: () => along(),
    'screen-mac-today': () => today('light'), 'screen-mac-calendar': () => month('light'), 'screen-mac-video': () => along('light'), 'screen-mac-body': () => body('light'),
    'screen-phone-today': () => phone(0, `document.querySelector('.strip')`), 'screen-phone-moves': () => phone(2, `document.querySelector('.tile')`),
    async 'screen-phone-calendar'() { const p = await phone(1, `document.querySelector('.days-more')`); await p.eval(`document.querySelector('.days-more').click()`); await wait(900); return p; },
    'app-light': () => today('light'), 'app-dark': () => today('dark'), 'plan-light': () => month('light'), 'plan-dark': () => month('dark'), 'follow-light': () => along('light'), 'follow-dark': () => along('dark'),
  };
  for (const n of Object.keys(SHOTS).filter((n) => /-(light|dark)$/.test(n))) SHOTS[n.replace('-', '-en-')] = SHOTS[n];
  const asked = (n) => (!wanted.length && !n.startsWith('screen-')) || wanted.includes(n), save = async (n) => {
    const p = await SHOTS[n]();
    if (/-(light|dark)$/.test(n)) { // the landing page: smaller, and as WebP
      await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1.5, mobile: false }); await wait(1200);
      const { data } = await p.send('Page.captureScreenshot', { format: 'webp', quality: 88 }); await writeFile(join(site, `${n}.webp`), Buffer.from(data, 'base64'));
    } else if (n.startsWith('screen-')) {
      if (n.startsWith('screen-mac')) { await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1.5, mobile: false }); await p.send('Emulation.setScrollbarsHidden', { hidden: true }); await wait(1200); }
      await mkdir(press, { recursive: true }); const { data } = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); await writeFile(join(press, `${n}.jpg`), Buffer.from(data, 'base64'));
    } else await p.screenshot(join(out, `${n}.png`));
    console.log(n, p.errors.join(' ')); await p.close();
  };
  // The settings belong to the server, so pictures with other settings come one group after the other.
  if (Object.keys(SHOTS).some((n) => /^(today|app|plan|follow|screen)/.test(n) && asked(n))) {
    const p = await page('#/moves'); await drawn(p); const made = await makeFilm(p); film = made.film; await p.close();
    for (const [kind, type, body] of [['video', 'video/webm', film], ['picture', 'image/jpeg', made.still]]) { const r = await fetch(`${base}/api/moves/my_example1/${kind}`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': type }, body }); if (!r.ok) throw new Error(`${kind}: ${r.status} ${await r.text()}`); }
  }
  for (const [lang, look, names] of [['ko', 'light', ['today', 'session', 'move', 'body', 'plan', 'follow', ...Object.keys(SHOTS).filter((n) => n.startsWith('screen-'))]], ['ko', null, ['app-light', 'app-dark', 'plan-light', 'plan-dark', 'follow-light', 'follow-dark']], ['en', null, ['app-en-light', 'app-en-dark', 'plan-en-light', 'plan-en-dark', 'follow-en-light', 'follow-en-dark']]]) {
    const now = names.filter(asked); if (!now.length) continue;
    await put('/api/config', { ...config, lang, look }); if (film) await samplePerson({ day, film: { ...OWN, bytes: film.length } }).calendar(post); for (const n of now) await save(n); // one at a time: a page that is not in front stands still
  }
  if (asked('moves')) { // the landing page's list: every exercise at its key moment, the start of it faint behind, on a clear ground
    const p = await page('#/'); await drawn(p);
    const made = JSON.parse(await p.eval(`(async () => {
      const { showFigure, keyTime } = await import('/figure/index.mjs'), { EXERCISE } = await import('/shared/exercises.mjs'), made = {}, canvas = document.body.appendChild(document.createElement('canvas'));
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:200px';
      for (const theme of ['light', 'dark']) { document.documentElement.dataset.theme = theme;
        for (const id of Object.keys(EXERCISE)) { const f = await showFigure(canvas, { move: id, trace: true, pad: [.05, .06, .05, .07] }); f.seek(keyTime(f.move)); made['m-' + id + '-' + theme] = canvas.toDataURL('image/webp', .8).split(',')[1]; f.free(); } }
      return JSON.stringify(made); })()`, { timeout: 120000 }));
    for (const [name, data] of Object.entries(made)) await writeFile(join(site, `${name}.webp`), Buffer.from(data, 'base64'));
    console.log('moves', Object.keys(made).length, p.errors.join(' ')); await p.close();
  }
  if (asked('stills')) { // the large pictures of the landing page, for whoever has no WebGL or no script, and the one that goes with a shared link
    const lean = { from: 'stand', pelvis: { at: [0, 0, .015] }, spine: { bend: 4, up: 14 }, neck: { bend: 20, nod: -9 }, girdle_L: { fwd: 8 }, girdle_R: { fwd: 8 } }, side = { az: -62, el: 5, line: true }, pad = [.06, .13, .06, .07];
    const STILLS = {
      story: [450, 670, { move: STORY, line: true, time: 2.2, pad }], before: [320, 550, { ...side, pose: lean, pad }], after: [320, 550, { ...side, pose: { from: 'stand' }, pad }],
      level: [750, 450, { move: 'bird_dog', on: 'low_back', az: 52, el: 24, focus: [], pad: [.03, .06, .03, .06] }],
    };
    const p = await page('#/'); await drawn(p);
    for (const theme of ['light', 'dark']) for (const [name, [w, h, o]] of Object.entries(STILLS)) {
      const data = await p.eval(`(async () => {
        const { showFigure, keyTime } = await import('/figure/index.mjs'), { MOVES } = await import('/figure/moves/index.mjs'), { on, time, ...o } = ${JSON.stringify(o)};
        document.documentElement.dataset.theme = '${theme}'; const canvas = document.body.appendChild(document.createElement('canvas')); canvas.style.cssText = 'position:fixed;left:0;top:0;width:${w}px;height:${h}px';
        if (on) o.move = { ...MOVES[o.move], things: [...MOVES[o.move].things, ['phone', { on }]] };
        const f = await showFigure(canvas, o), crown = (b) => { let top = [0, 0, 0]; for (let v = 0; v < b.data.count; v++) { const q = b.vertex(v); if (q[1] > top[1]) top = q; } return top[2]; };
        if (o.move) f.seek(time ?? keyTime(f.move)); if (o.line) f.set({ lineAt: [0, 0, '${name}' === 'before' ? -.012 : crown(f.body)] }); // the line belongs to the place, not to the head that leans away from it
        const data = canvas.toDataURL('image/webp', .86).split(',')[1]; f.free(); canvas.remove(); return data; })()`, { timeout: 60000 });
      await writeFile(join(site, `${name}-${theme}.webp`), Buffer.from(data, 'base64'));
    }
    const body = (await readFile(join(site, 'story-light.webp'))).toString('base64');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await p.eval(`(async () => { document.documentElement.dataset.theme = 'light'; document.body.replaceChildren();
      const add = (tag, css, more) => { const n = Object.assign(document.createElement(tag), more); n.style.cssText = 'position:absolute;' + css; document.body.append(n); return n; };
      add('div', 'inset:0;background:var(--ground)', {}); await add('img', 'left:64px;top:-8px;height:646px', { src: 'data:image/webp;base64,${body}' }).decode();
      add('div', 'left:556px;top:154px;font-weight:760;font-size:172px;letter-spacing:-.06em;line-height:1', { textContent: '코렉추' });
      add('div', 'left:568px;top:354px;font-weight:640;font-size:41px;letter-spacing:-.03em;line-height:1.42;white-space:pre', { textContent: '보고 따라 하는 집 운동\\nHome exercise you can follow' }); await document.fonts.ready; return 1; })()`);
    await wait(900); await p.screenshot(join(site, 'og.png')); console.log('stills', p.errors.join(' ')); await p.close();
  }
} finally { await chrome.close(); pages?.close(); await server.close(); await rm(dataDir, { recursive: true, force: true }); }
