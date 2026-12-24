// Makes the films and pictures for posts, out of the real app with invented records, into site/press/, and site/share.png, the picture of a shared link:
// node docs/make-press.mjs [the beginning of a name …]        needs ffmpeg and a graphics card; without a name it makes everything but the sample
// node docs/make-press.mjs card demo-phone      only these      node docs/make-press.mjs sample      web/media/sample.mp4, the video of the demos
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listen } from '../server/http.mjs';
import { emptyBook } from '../shared/book.mjs';
import { BRAND } from '../shared/brand.mjs';
import { cardOf, knownOfMeasure, knownOfMonth, knownOfVisit, partsOf } from '../shared/card.mjs';
import { addDays } from '../shared/days.mjs';
import EN from '../shared/en.mjs';
import { setLang } from '../shared/i18n.mjs';
import { launch } from '../tests/browser/cdp.mjs';
import { FLAGS, film, serve, speak } from './film.mjs';

const press = new URL('../site/press/', import.meta.url), MOST = 12 * 1024 * 1024, wanted = process.argv.slice(2);
const SCREENS = ['mac-today', 'mac-calendar', 'mac-video', 'mac-body', 'phone-today', 'phone-calendar', 'phone-moves'].map((n) => `screen-${n}`);
/** Films of the demos. The phone's is 1080 wide, as tall as a story and as a post; the page is laid out for the height it gets. top: over a story the networks write the name of the account, so the words begin under it. */
const FILMS = {
  'demo-phone-story': { path: 'demo/#film', lang: 'ko', w: 360, h: 640, scale: 3, top: 56, mobile: true }, 'demo-phone-story-en': { path: 'demo/#film', lang: 'en', w: 360, h: 640, scale: 3, top: 56, mobile: true },
  'demo-phone-post': { path: 'demo/#film', lang: 'ko', w: 432, h: 540, scale: 2.5, mobile: true },
  'demo-mac-wide': { lang: 'ko', w: 1280, h: 720, scale: 1.5 },
  // Not a demo: a cursor meets the figure on the page of a movement of the Mac app, see REEL. The tall one shows only the figure, out of a high window.
  'touch-story': { reel: '#/moves/breath_seated', lang: 'ko', w: 1045, h: 1402, clip: [0, 56, 648, 1152], scale: 5 / 3, seconds: 10 },
  'touch-wide': { reel: '#/moves/breath_seated', lang: 'ko', w: 1280, h: 720, scale: 1.5, seconds: 10 },
};
/** What the cursor does: it sets out at the first second and arrives at the next one. The place: a joint, and metres to the right and up of it as one sees them; without a joint, pixels from where the hand is. Then what it does there. */
const REEL = [
  [.3, 1.2, 'head', .42, .06], [1.3, 1.75, 'upperarm_L', -.09, .04, 'press'], [3, 3.45, 'spine03', -.135, .115, 'press'],
  [4.45, 4.8, 'head', .02, .11, 'press'], [4.95, 5.05, 'head', .02, .11, 'press'], [5.2, 5.3, 'head', .02, .11, 'press'], // the fourth touch within three seconds is one too many
  [6.5, 6.85, 'spine03', .27, 0, 'hold'], [6.95, 7.25, null, -470, 4, 'let go'], [7.3, 7.6, null, 470, -4, 'hold'], [7.65, 7.95, null, -470, 4, 'let go'], // round twice makes dizzy
];
/** From this second on a film shows the name: a demo when the app has finished, just before its button comes back. */
const NAME = { reel: 9.3, demo: 9.7 };

// ---- the cards ----
/** A month of somebody who does not exist: three routines, most days. */
const ROUTINES = [{ id: 'r_1', name: ['아침 몸풀기', 'Morning warm-up'], color: 3, items: ['arm_raise', 'neck_turn', 'trunk_turn', 'bird_dog', 'open_book'], days: [1, 4] }, { id: 'r_2', name: ['등 펴기', 'Open the back'], color: 0, items: ['bird_dog', 'open_book', 'glute_bridge', 'breath_lying'], days: [3, 6] }, { id: 'r_3', name: ['다리 깨우기', 'Wake the legs'], color: 2, items: ['box_squat', 'one_leg', 'hip_hinge'], days: [2] }];
const MONTH = [[1, 0], [2, 1], [3, 0], [5, 1], [7, 2], [8, 2], [9, 1], [10, 0], [12, 1], [14, 0], [15, 2], [16, 1], [17, 0], [19, 1], [21, 0], [22, 2], [23, 1], [24, 0]], TODAY = '2026-12-24';
const summary = (pre, exercises) => ({ metrics: { pre, post: {}, single: {} }, exercises, flags: [], scores: {} });
function visitOn(date, k, turn = 0) {
  const { id, items } = ROUTINES[k], n = turn % items.length, startedAt = Date.parse(`${date}T08:00:00Z`);
  return { id: `v${date}`, kind: 'daily', date, startedAt, endedAt: startedAt + 1_080_000, plan: { key: `p_${k}|${date}`, routine: id, of: items.length }, env: {}, summary: summary({}, [...items.slice(n), ...items.slice(0, n)].map((exerciseId) => ({ exerciseId, durationMs: 216_000, stopped: false }))) };
}
function stoodOn(n, pelvis_shift, trunk_shift, head_shift) {
  const date = addDays(TODAY, n), startedAt = Date.parse(`${date}T08:00:00Z`), pre = Object.fromEntries(Object.entries({ pelvis_shift, trunk_shift, head_shift }).map(([k, v]) => [k, { v, q: 'ok' }]));
  return { id: `m${date}`, kind: 'baseline', date, startedAt, endedAt: startedAt, env: {}, summary: summary(pre, []) };
}
function cards(lang) {
  setLang(lang, lang === 'en' ? EN : null); const today = TODAY, stood = [stoodOn(-4, 3, 2, 2), stoodOn(-3, 3.2, 2, 2), stoodOn(-2, 2.9, 2, 2), stoodOn(0, .8, .4, -.6)];
  const book = { ...emptyBook(), routines: ROUTINES.map(({ id, name, color, items }) => ({ id, name: name[lang === 'en' ? 1 : 0], color, items: items.map((x) => ({ id: x })) })), rules: ROUTINES.map(({ id, days }, k) => ({ id: `p_${k}`, routine: id, start: '2026-12-01', until: null, days, time: null, cue: '' })) };
  const known = { done: knownOfVisit({ visit: visitOn(today, 0), book, today }), measure: knownOfMeasure({ sessions: stood, visit: stood.at(-1), today }), month: knownOfMonth({ book, sessions: MONTH.map(([d, k], i) => visitOn(`2026-12-${String(d).padStart(2, '0')}`, k, i)), date: today, today }) };
  return Object.fromEntries(Object.entries(known).map(([kind, k]) => [kind, cardOf(k, partsOf(k).filter((p) => p.on).map((p) => p.id))]));
}
const CARDS = ['done', 'measure', 'month'].flatMap((kind) => ['post', 'story'].flatMap((size) => ['ko', 'en'].map((lang) => ({ name: `card-${kind}-${size}${lang === 'en' ? '-en' : ''}`, kind, size, lang }))));

// ---- the run ----
const asked = (name) => (wanted.length ? wanted.some((w) => name.startsWith(w)) : name !== 'sample'), at = (name) => fileURLToPath(new URL(name, press)), bytes = (text) => Buffer.from(text, 'base64');
const told = async (path, more = '') => console.log(path.split('/').at(-1), `${Math.round((await stat(path)).size / 1024)} KB`, more);
await mkdir(press, { recursive: true });
const site = await serve({ '/blank': '<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="/web/css/tokens.css"><body style="margin:0">' });
const chrome = await launch({ args: [...FLAGS, ...(process.env.APP_CHROME_ARGS?.split(' ') ?? [])], width: 1200, height: 1100 });
try {
  const blank = async (scale = 2) => { const p = await chrome.newPage(null); await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: scale, mobile: false }); await p.goto(`${site.url}blank`); await p.waitFor(`document.readyState === 'complete' && location.pathname === '/blank'`); return p; };
  const close = async (p) => { if (p.errors.length) throw new Error(p.errors.join('\n')); await p.close(); };

  const drawn = CARDS.filter((c) => asked(c.name));
  if (drawn.length) {
    const p = await blank(), of = { ko: cards('ko'), en: cards('en') };
    for (const { name, kind, size, lang } of drawn) {
      await writeFile(at(`${name}.jpg`), bytes(await p.eval(`(async () => { const { drawCard } = await import('/web/js/card.js'), c = document.createElement('canvas'); await drawCard(c, ${JSON.stringify(of[lang][kind])}, { size: '${size === 'post' ? 'feed' : 'story'}' }); return c.toDataURL('image/jpeg', .9).split(',')[1]; })()`)));
      await told(at(`${name}.jpg`));
    }
    await close(p);
  }

  if (asked('icon')) {
    const p = await blank(); await p.media({ 'prefers-color-scheme': 'light' });
    await writeFile(at('icon.png'), bytes(await p.eval(`(async () => { const img = new Image(1024, 1024), c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), g = c.getContext('2d'); img.src = '/site/icon.svg'; await img.decode(); g.fillStyle = '#f5f7f6'; g.fillRect(0, 0, 1024, 1024); g.drawImage(img, 132, 132, 760, 760); return c.toDataURL('image/png').split(',')[1]; })()`)));
    await told(at('icon.png')); await close(p);
  }

  if (asked('share')) { // words large enough for a preview 300 pixels wide, and nothing that matters near the edge
    const p = await blank(1), out = fileURLToPath(new URL('../share.png', press));
    await p.eval(`(async () => {
      const { drawTrace, traceLook } = await import('/web/js/card.js'), { LOOKS } = await import('/web/figure/view.mjs'), { Plumb } = await import('/web/figure/plumb.mjs'), W = 1200, H = 630, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), paper = '#f5f7f6';
      g.fillStyle = '#c62f12'; g.fillRect(0, 0, W, H); await drawTrace(g, 'arm_raise', [724, 24, 376, 582], { over: [0, 0], ghost: traceLook(LOOKS.light, LOOKS.light.bone), full: LOOKS.light });
      const say = async (text, weight, size, x, y, tight) => { g.font = weight + ' ' + size + 'px "Pretendard Variable"'; await document.fonts.load(g.font, text); g.letterSpacing = -tight * size + 'px'; g.fillStyle = paper; g.fillText(text, x, y); };
      await say('저장만 해둔 운동 영상을', 700, 58, 100, 242, .045); await say('내 몸에 맞는 오늘 루틴으로', 700, 58, 100, 318, .045);
      new Plumb().draw(g, { x: 114, floor: 494, unit: 11, color: paper, width: 5, top: 412 }); await say('코렉추', 760, 64, 150, 482, .045);
      c.style.cssText = 'position:fixed;left:0;top:0'; document.body.replaceChildren(c); })()`);
    await p.screenshot(out); await told(out); await close(p);
  }

  if (asked('sample')) await sample(await blank(1), fileURLToPath(new URL('../web/media/sample.mp4', import.meta.url)));

  for (const [name, { path, reel, lang, ...size }] of Object.entries(FILMS)) {
    if (!asked(name)) continue;
    const page = await chrome.newPage(null), out = at(`${name}.mp4`), mac = path ? null : await macApp(lang, !reel); await speak(page, lang); await page.media({ 'prefers-color-scheme': 'light' });
    try {
      const { ms, same } = await film({ page, url: mac ? mac.url + (reel ?? '') : site.url + path, seconds: 11, ...size, out, each: reel ? hand(size.clip ?? [0, 0, size.w, size.h]) : ({ page, t }) => (Math.round(t * 30) === Math.round(NAME.demo * 30) ? signOff(page, [0, 0, size.w, size.h], mac ? '/figure/plumb.mjs' : '/web/figure/plumb.mjs', lang) : null), async before({ until, run }) {
        if (reel) { await until(`document.querySelector('#view canvas') && document.querySelector('h1')`); await run(200); return; }
        if (!mac) { await until(`document.documentElement.dataset.demo === 'playing'`); return; } // it begins by itself
        await until(`document.querySelector('.demo-go')`); await run(2500); await page.eval(`document.querySelector('.demo-go').click()`);
      } });
      await told(out, `${Math.round(ms / 1000)} s, ${same}`);
    } finally { await page.close(); await mac?.close(); }
  }
} finally { await chrome.close(); site.close(); }

const screens = SCREENS.filter(asked); // these need the Mac app's own server
if (screens.length) { const [code] = await once(spawn(process.execPath, [fileURLToPath(new URL('./make-pictures.mjs', import.meta.url)), ...screens], { stdio: 'inherit' }), 'close'); if (code) process.exitCode = 1; }
const all = await Promise.all((await readdir(press)).filter((n) => /\.(jpg|png|mp4)$/.test(n)).map((n) => stat(at(n)))), sum = all.reduce((n, s) => n + s.size, 0); console.log(all.length, 'files', `${(sum / 1024 / 1024).toFixed(1)} MB`);
if (sum > MOST) { console.error('More than 12 MB: too much for the site.'); process.exitCode = 1; }

/** The hand of the reel: takes a cursor through REEL as the seconds pass, with real events of a mouse, and draws it. At the end comes the name. */
function hand([left, top, width, height]) {
  let now = null, from = null, to = null, last = [left + width + 30, top + height * .8], down = false; const done = new Set();
  const send = (page, type) => page.send('Input.dispatchMouseEvent', { type, x: last[0], y: last[1], button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  return async ({ page, t }) => {
    if (t === 0) await page.eval(`document.body.insertAdjacentHTML('beforeend', '<svg id="reel" width="34" height="44" viewBox="0 0 26 34"><path d="M2 2v24.5l6-5.6 4 9.6 4.6-1.9-4-9.4h8.4z" fill="#111517" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>'); document.getElementById('reel').style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none;transform-origin:3px 3px;transform:translate(-99px,0);filter:drop-shadow(0 1px 2px #0005)'`); // the app takes no style out of markup
    const step = REEL.findLast(([a]) => t >= a - 1e-6); if (t >= NAME.reel && !done.has('name')) { done.add('name'); await page.eval(`document.getElementById('reel').remove()`); await signOff(page, [left, top, width, height], '/figure/plumb.mjs', 'ko'); }
    if (!step || t >= NAME.reel) return;
    const [a, b, joint, right, up, then] = step;
    if (step !== now) { now = step; from = to = last; }
    if (t <= b || to === from) { // on its way the hand follows the joint, then it stays where it is
      const [x, y, m] = !joint ? [...from, 1] : await page.eval(`(async () => { const f = [...(await (await import('/figure/index.mjs')).openStudio()).friends].at(-1), box = f.canvas.getBoundingClientRect(), p = f.body.pos('${joint}'), o = f.at(p), u = f.at([p[0], p[1] + .5, p[2]]); return [box.left + o[0], box.top + o[1], Math.hypot(u[0] - o[0], u[1] - o[1]) * 2]; })()`);
      to = [x + right * m, y - up * m];
    }
    const k = Math.min(1, (t - a) / (b - a)), e = then === 'let go' ? k ** 1.5 : k * k * (3 - 2 * k), bow = then === 'let go' ? 0 : Math.sin(k * Math.PI) * Math.hypot(to[0] - from[0], to[1] - from[1]) * .08;
    last = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e - bow]; await send(page, 'mouseMoved');
    const once = (what, when) => when && !done.has(`${a} ${what}`) && Boolean(done.add(`${a} ${what}`));
    if (once('down', k === 1 && /press|hold/.test(then ?? ''))) { down = true; await send(page, 'mousePressed'); }
    if (down && once('up', then === 'press' ? t >= b + .09 : then === 'let go' && k === 1)) { down = false; await send(page, 'mouseReleased'); }
    await page.eval(`document.getElementById('reel').style.transform = 'translate(${(last[0] - 2.6).toFixed(1)}px,${(last[1] - 2.6).toFixed(1)}px) scale(${down ? .84 : 1})'`);
  };
}

/** How every film ends: the name on red over all of the picture. plumb: where the page finds web/figure/plumb.mjs. */
async function signOff(page, [x, y, w, h], plumb, lang) {
  await page.eval(`(async () => {
  const { Plumb } = await import('${plumb}'), name = '${lang === 'en' ? BRAND.nameEn : BRAND.name}', r = devicePixelRatio, c = Object.assign(document.createElement('canvas'), { width: ${w} * r, height: ${h} * r, popover: 'manual' }), g = c.getContext('2d'), size = ${Math.min(w, h) * (lang === 'en' ? .14 : .17)};
  c.style.cssText = 'position:fixed;inset:auto;margin:0;border:0;padding:0;left:${x}px;top:${y}px;width:${w}px;height:${h}px;max-width:none;max-height:none'; g.scale(r, r); g.fillStyle = '#c62f12'; g.fillRect(0, 0, ${w}, ${h}); g.fillStyle = '#f5f7f6'; g.font = '760 ' + size + 'px "Pretendard Variable"'; await document.fonts.load(g.font, name); g.letterSpacing = -.045 * size + 'px';
  const wide = g.measureText(name).width, at = (${w} - wide) / 2 + size * .14, foot = ${h / 2} + size * .36; g.fillText(name, at, foot); new Plumb().draw(g, { x: at - size * .34, floor: foot + size * .1, unit: size * .17, color: '#f5f7f6', width: size * .07, top: 0 }); document.body.append(c); c.showPopover(); return 1; })()`); // a popover lies above everything the app has open
}

/** The Mac app in a folder that goes with it: on the records of an invented person, or of somebody who has only just begun. */
async function macApp(lang, someone = true) {
  const { createSample } = await import('../server/sample.mjs'), dataDir = await mkdtemp(join(tmpdir(), 'press-'));
  if (!someone) {
    const { startServer } = await import('../server/server.mjs'), app = await startServer({ port: 0, dataDir }), url = app.urls.main;
    await fetch(new URL('/api/config', url), { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ welcomed: true, lang, look: 'light', safety: { at: '2026-01-01T00:00:00.000Z', flags: [], asked: false } }) });
    return { url, async close() { await app.close(); await rm(dataDir, { recursive: true, force: true }); } };
  }
  const app = await createSample({ dataDir, lang }), server = await listen(app, { port: 0 });
  return { url: server.urls.main, async close() { await Promise.all([server.close(), app.close()]); await rm(dataDir, { recursive: true, force: true }); } };
}

/** A film of nobody: the app's own figure raises both arms in a room of another colour. */
async function sample(p, out) {
  const fps = 30, long = await p.eval(`(async () => {
    const { showFigure } = await import('/web/figure/index.mjs'), { LOOKS } = await import('/web/figure/view.mjs'), W = 540, H = 960; document.documentElement.dataset.theme = 'light';
    const small = document.body.appendChild(document.createElement('canvas')), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = out.getContext('2d', { willReadFrequently: true }), r = Math.min(2, devicePixelRatio);
    small.style.cssText = 'position:fixed;left:0;top:0;width:' + W / r + 'px;height:' + H / r + 'px';
    const f = await showFigure(small, { move: 'arm_raise', pad: [.1, .12, .1, .1], focus: [], look: { ...LOOKS.light, top: [.62, .2, .05], shorts: [.035, .05, .06] } });
    const wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, '#2f5b63'); wall.addColorStop(.8, '#28505a'); wall.addColorStop(.801, '#8a6f54'); wall.addColorStop(1, '#74593f');
    globalThis.shot = (t) => { g.fillStyle = wall; g.fillRect(0, 0, W, H); f.seek(t); g.drawImage(small, 0, 0, W, H); return out.toDataURL('image/jpeg', .95).split(',')[1]; }; return f.duration; })()`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '27', '-preset', 'slow', '-g', '30', '-movflags', '+faststart', '-map_metadata', '-1', '-an', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0, n = Math.round(long * fps); i < n; i++) ff.stdin.write(bytes(await p.eval(`shot(${i / fps})`)));
  ff.stdin.end(); const [code] = await once(ff, 'close'); if (code) throw new Error(`ffmpeg ended with ${code}`); await told(out); await p.close();
}
