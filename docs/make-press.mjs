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
  'demo-phone-story': { path: 'phone/#demo=film', lang: 'ko', w: 360, h: 640, scale: 3, top: 56, mobile: true }, 'demo-phone-story-en': { path: 'phone/#demo=film', lang: 'en', w: 360, h: 640, scale: 3, top: 56, mobile: true },
  'demo-phone-post': { path: 'phone/#demo=film', lang: 'ko', w: 432, h: 540, scale: 2.5, mobile: true },
  'demo-mac-wide': { lang: 'ko', w: 1280, h: 720, scale: 1.5 },
};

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

  for (const [name, { path, lang, ...size }] of Object.entries(FILMS)) {
    if (!asked(name)) continue;
    const page = await chrome.newPage(null), out = at(`${name}.mp4`), mac = path ? null : await macApp(lang); await speak(page, lang); await page.media({ 'prefers-color-scheme': 'light' });
    try {
      const { ms, same } = await film({ page, url: mac?.url ?? site.url + path, ...size, seconds: 11, out, async before({ until, run }) {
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

/** The Mac app on the records of an invented person, in a folder that goes with it. */
async function macApp(lang) {
  const { createSample } = await import('../server/sample.mjs'), dataDir = await mkdtemp(join(tmpdir(), 'press-')), app = await createSample({ dataDir, lang }), server = await listen(app, { port: 0 });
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
