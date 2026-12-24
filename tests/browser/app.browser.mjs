// The whole app in a real browser, one scenario per path a person takes, driven by a synthetic person who does what the stage asks. Each
// scenario starts its own server with an empty data folder and presses what is on the screen by its name, with a real pointer or real keys.
// All: node tests/browser/app.browser.mjs    Some: node tests/browser/app.browser.mjs session camera_lost
// APP_SHOTS=folder keeps pictures. APP_TIMES=1 prints when each step began. APP_JOBS=n runs n scenarios side by side. APP_CHROME_ARGS adds flags, for example for a graphics card.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../server/server.mjs';
import english from '../../shared/en.mjs';
import { BRAND } from '../../shared/brand.mjs';
import { EXERCISE } from '../../shared/exercises.mjs';
import { RED_FLAGS, addDays } from '../../shared/plan.mjs';
import { PROTOCOLS } from '../../shared/protocols.mjs';
import { launch } from './cdp.mjs';
import { simulate } from './sim.mjs';
import { playVideos } from './videos.mjs';

const shots = process.env.APP_SHOTS ?? null, HEADERS = { 'X-App': '1', 'Content-Type': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
class Skip extends Error {}

/** A person who has been here before. Few movements, so that a whole visit fits into a minute. */
const KNOWN = { welcomed: true, heightCm: 180, length: 10, level: 1, lang: 'ko', look: 'light', measure: 'glance', care: ['neck'], gear: ['chair', 'towel', 'cushion'], safety: { at: '2026-01-01T00:00:00.000Z', flags: [], asked: false } };
const SHORT_DAY = { exercisesOff: ['breath_seated', 'neck_turn', 'trunk_turn', 'chin_nod', 'shoulder_down', 'jaw_straight', 'arm_raise', 'open_book', 'pelvis_center', 'hip_hinge', 'half_kneel_front', 'glute_bridge', 'bird_dog', 'side_plank', 'dead_bug', 'breath_lying', 'breath_rock', 'child_reach'] };

/** sample: 'ko' or 'en' runs on the app's own invented person instead. */
async function start({ config = KNOWN, chrome: options = {}, sample = null } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'app-test-')), server = await startServer({ port: 0, dataDir, sample });
  const args = [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.APP_CHROME_ARGS?.split(' ') ?? [])];
  const chrome = await launch({ args, width: 1280, height: 820, ...options }), base = server.urls.main.replace(/\/$/, ''), pages = [];
  const call = async (method, path, body) => { const r = await fetch(base + path, { method, headers: HEADERS, ...(body ? { body: JSON.stringify(body) } : {}) }); assert.ok(r.ok, `${method} ${path}: ${r.status}`); return r.json(); };
  const app = {
    base, dataDir, get: (path) => call('GET', path), put: (path, body) => call('PUT', path, body), remove: (path) => call('DELETE', path),
    records: () => call('GET', '/api/sessions').then((r) => r.sessions),
    newest: async () => call('GET', `/api/sessions/${(await app.records()).at(-1).id}`),
    /** daysAhead: the page lives this many days later. sim: false keeps the real pose model. script runs before the page's own. */
    async page({ speed = 1, habit = null, sim = true, daysAhead = 0, w = 1280, h = 820, script = '' } = {}) {
      const p = await chrome.newPage(null, { w, h }); if (sim) await simulate(p, chrome, { speed, habit });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'language', { value: 'ko-KR' })` }); // a computer in Korean, wherever the test runs
      if (daysAhead) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const Real = Date, ms = ${daysAhead * 86400000}; globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ms); } static now() { return Real.now() + ms; } }; })()` });
      if (script) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: script });
      p.open = async (hash) => { await p.goto('about:blank'); await p.goto(`${base}/${hash}`); };
      pages.push(p); return p;
    },
    /** A picture for people, and for every screen: words, no leftovers of the code. */
    async shot(p, name) {
      const odd = await p.eval(`document.body.innerText.match(/.{0,30}(\\bnull\\b|undefined|\\bNaN\\b|\\[object |-0\\.0\\b).{0,30}/)?.[0] ?? ''`); assert.equal(odd, '', name);
      if (shots) { await mkdir(shots, { recursive: true }); await p.screenshot(join(shots, `${name}.png`)); }
    },
    /** Nothing leaves for another host, nothing throws, nothing fails. expected: a pattern for what the scenario breaks on purpose. */
    clean(expected = null) {
      const seen = pages.flatMap((p) => p.requests), fine = (text) => expected?.test(text), local = new RegExp(`^(${base}/|blob:|data:|about:)`); let bad = [];
      bad.push(...seen.filter((q) => !local.test(q.url) && !fine(q.url)).map((q) => `left for another host: ${q.url}`));
      bad.push(...pages.flatMap((p) => p.errors).map((e) => `page error: ${e}`));
      bad.push(...seen.filter((q) => (q.failed || q.status >= 400) && !(q.url === `${base}/api/events` && q.failed)).filter((q) => !fine(q.url)).map((q) => `failed request: ${q.method} ${q.url.replace(base, '')} ${q.status ?? ''} ${q.failed ?? ''}`));
      bad.push(...pages.flatMap((p) => p.logs).filter((l) => l.startsWith('error') && !fine(l)).map((l) => `console ${l}`));
      bad = [...new Set(bad)]; assert.equal(bad.length, 0, bad.join('\n     '));
    },
    async close() { await chrome.close(); await server.close(); await rm(dataDir, { recursive: true, force: true }); },
  };
  if (config && !sample) await app.put('/api/config', config);
  return app;
}
/** Runs one scenario with its own app and always takes the app away again. A failure leaves a picture of every page. */
const scene = (options, run) => async (name) => {
  const app = await start(typeof options === 'function' ? options() : options), made = []; const page = app.page; app.page = async (o) => { const p = await page(o); made.push(p); return p; };
  try { return await run(app); } catch (e) {
    if (shots && !(e instanceof Skip)) { await mkdir(shots, { recursive: true }); for (const [i, p] of made.entries()) await p.screenshot(join(shots, `failed-${name}-${i}.png`)).catch(() => {}); }
    throw e;
  } finally { await app.close(); }
};

// ---- what a person sees and presses ----
const IN_PAGE = `
  const clean = (s) => (s ?? '').replace(/\\s+/g, ' ').trim(), scope = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document; // a question may lie over a sheet
  const shown = (x) => { const b = x.getBoundingClientRect(), s = getComputedStyle(x); return b.width > 1 && b.height > 1 && x.checkVisibility({ visibilityProperty: true }) && !x.closest('[inert],[hidden]') && s.clipPath === 'none' && !x.closest('.pick-keys'); };
  const name = (x) => clean(x.getAttribute('aria-label') || x.innerText || x.textContent || x.title), controls = [...scope.querySelectorAll('button,a[href],summary,[role=switch]')].filter((x) => !x.disabled && shown(x));
  const named = (want) => controls.find((x) => name(x) === want) ?? controls.find((x) => name(x).startsWith(want));`;
const inPage = (p, body) => p.eval(`(() => { ${IN_PAGE} ${body} })()`);
const names = (p) => inPage(p, 'return controls.map(name)');

/** Presses a button or link by the name it has on the screen, where a finger would: in its middle, unless something lies over it. */
async function press(p, want, { timeout = 8000 } = {}) {
  const end = Date.now() + timeout; let at = null, was = null; // was: a moving button is not aimed at until it stands still
  while (Date.now() < end) {
    was = at; at = await inPage(p, `const x = named(${JSON.stringify(want)}); if (!x) return null; const v = x.getBoundingClientRect(); if (v.top < 0 || v.bottom > innerHeight) x.scrollIntoView({ block: 'center' });
      const b = x.getBoundingClientRect(), px = b.left + b.width / 2, py = b.top + b.height / 2, top = document.elementFromPoint(px, py); return { x: px, y: py, over: x.contains(top) || top?.contains(x) && getComputedStyle(x).pointerEvents !== 'none' ? '' : clean(top?.outerHTML.slice(0, 100)) || 'the edge of the window' };`);
    if (at && !at.over && was && Math.hypot(at.x - was.x, at.y - was.y) < 1) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
      return;
    }
    await wait(50);
  }
  throw new Error(at ? `"${want}" cannot be pressed, over it lies: ${at.over}` : `no button "${want}"; there are: ${(await names(p)).join(' | ')}; the page says: ${await words(p)}`);
}
const KEY = { ' ': ['Space', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], ArrowRight: ['ArrowRight', 39], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], PageUp: ['PageUp', 33], PageDown: ['PageDown', 34], Home: ['Home', 36], End: ['End', 35], r: ['KeyR', 82], p: ['KeyP', 80], m: ['KeyM', 77] };
const key = (p, k) => p.key(k, ...KEY[k]);
const words = (p) => p.eval(`([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).innerText.replace(/\\s+/g, ' ').slice(0, 600)`);
const title = (p, text, timeout = 15000) => p.waitFor(`[...document.querySelectorAll('h1')].some((h) => !h.closest('[inert]') && h.textContent.trim().startsWith(${JSON.stringify(text)}))`, { timeout, label: `the title "${text}"` });
const asks = (p, text) => p.waitFor(`document.querySelector('dialog[open] h2')?.textContent === ${JSON.stringify(text)}`, { label: `the question "${text}"` });
const slide = (p, label, value) => p.eval(`(() => { const x = [...document.querySelectorAll('input[type=range]')].findLast((i) => i.getAttribute('aria-label') === ${JSON.stringify(label)} && !i.closest('[inert]')); x.value = ${value}; for (const e of ['input', 'change']) x.dispatchEvent(new Event(e, { bubbles: true })); return x.getAttribute('aria-valuetext'); })()`);
const body = (p, area) => p.eval(`(() => { const b = [...document.querySelectorAll('.pick-keys button')].find((x) => x.textContent === ${JSON.stringify(area)}); b.click(); return true; })()`); // the same buttons a screen reader finds

const LOOK = `(() => { const n = document.querySelector('.stage'), q = (s) => document.querySelector(s)?.textContent.trim() ?? '', d = n?.dataset ?? {}, cue = document.querySelector('.st-cue'), next = n?.querySelector('.btn.main');
  return { hash: location.hash, stage: Boolean(n), step: d.step ?? '', side: d.side ?? '', live: d.live === 'true', mode: d.mode ?? '', resting: Boolean(n?.hasAttribute('data-rest')), paused: Boolean(n?.classList.contains('paused')), big: q('.st-big'), num: document.querySelector('.st-clock')?.hidden ? '' : q('.st-num'), hint: q('.st-hint'), cue: cue && !cue.hidden ? cue.textContent : '', tone: cue?.dataset.tone ?? '', next: next && !next.hidden ? next.textContent : '',
    dialog: q('dialog[open] h2'), title: n ? '' : q('#view h1'), trouble: q('.trouble h1'), at: [...document.querySelectorAll('.st-progress li')].findIndex((x) => x.dataset.state === 'now') }; })()`;
const look = (p) => p.eval(LOOK);
/** Waits until the stage shows what test(state) looks for. */
async function sees(p, label, test, { timeout = 20000, step = async () => {} } = {}) {
  const end = Date.now() + timeout; let s = {};
  while (Date.now() < end) { s = await look(p); if (test(s)) return s; await step(s); await wait(40); }
  throw new Error(`never seen: ${label}; the screen: ${JSON.stringify(s)}`);
}
/** Goes on when the screen offers it, so that nobody has to wait out the time for getting into place and for resting. */
const hurry = (p, by = () => onward(p)) => async (s) => { if (s.next && !s.dialog && s.big !== '멈추기') await by(s.next); };
/** The space bar in the very moment in which the button for going on is there: a key sent from outside may come after it has gone, and would hold the visit. */
const onward = (p) => p.eval(`(() => { const b = document.querySelector('.stage .btn.main'); if (!b || b.hidden || document.querySelector('dialog[open]')) return false; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })); return true; })()`);
/** The same with the pointer. The button may be gone before it is reached: then the time was up. */
const point = (p) => hurry(p, (next) => press(p, next, { timeout: 500 }).catch(() => {}));

/** Goes through a visit until the result, or the question after it. react(state) may do more. Returns the steps in order. */
async function visit(p, { react = async () => {}, after = null, timeout = 50000 } = {}) {
  const seen = [], go = hurry(p), began = Date.now();
  await sees(p, 'the result of the visit', (s) => s.hash.startsWith('#/result/'), { timeout, step: async (s) => {
    if (s.step && seen.at(-1) !== s.step) { seen.push(s.step); if (process.env.APP_TIMES) console.log(`     ${((Date.now() - began) / 1000).toFixed(1)}s ${s.step}`); }
    if (s.trouble) throw new Error(`stopped at: ${s.trouble}`);
    await react(s);
    if (s.title.startsWith('지금은 어때요')) { if (after) await after(); else await press(p, '괜찮아요'); await p.waitFor(`!document.querySelector('.question h1')`, { label: 'the answers are taken' }); } else await go(s);
  } });
  return seen;
}
/** The result page as a person meets it: a title, words, a way on. */
async function result(p) {
  await p.waitFor(`document.querySelector('#view h1')?.textContent.trim()`, { label: 'a title on the result page' });
  assert.equal(await p.eval(`Boolean(document.querySelector('.trouble'))`), false, `the result page opens: ${await words(p)}`);
}

/** Days before today with a movement done, and how far this person usually strays in it, so that coaching speaks from the first set on. */
async function seed(app, { days = [3, 2, 1], usual = {}, exerciseId = 'tall_stand', more = {} } = {}) {
  for (const n of days) {
    const date = addDays(today(), -n), at = Date.parse(`${date}T08:00:00`), id = `seed-${date}`, v = { pelvis_shift: -1.5 + n * .1, trunk_shift: -2.5, head_shift: 1.2, shoulder_tilt: -2.4, pelvis_tilt: 1.9 };
    const metrics = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { v: x, sd: .2, n: 80, q: 'ok' }])), slim = (d) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, { v: x + d, q: 'ok' }]));
    const done = { exerciseId, side: 'none', durationMs: 60000, cues: 0, holds: 0, cut: 0, inBandPct: 90, pain: null, stopped: false, reason: '', tracked: true, usual, ...more }, take = (phase, i) => ({ id: `c0${i}`, stepId: 'static_front', phase, repeat: 1, view: 'front', source: 'main', startedAt: at + i * 1000, durationMs: 4000, quality: { level: 'ok', reasons: [], validRatio: 1, n: 80 }, metrics, series: false });
    await app.put(`/api/sessions/${id}`, { schema: 1, id, kind: 'daily', protocol: 'glance', date, startedAt: at, endedAt: at + 900000, tz: 'Asia/Seoul', app: { version: '1.0.0' }, env: { place: '' }, scores: { pre: { pain: 3, places: ['neck'] }, post: { pain: 2, places: [] } },
      captures: [take('pre', 1), take('post', 2)], exercises: [{ ...done, id: 'e01', startedAt: at, sets: 1, reps: 0, cues: [], holds: [], rules: [], series: false }], events: [], notes: '',
      summary: { metrics: { pre: slim(0), post: slim(.3), single: {} }, repeats: {}, scores: { pre: { pain: 3 }, post: { pain: 2 } }, exercises: [done], flags: [], durationMin: 15 } });
  }
  await app.put(`/api/reactions/${today()}`, { schema: 1, date: today(), forSession: `seed-${addDays(today(), -1)}`, at: new Date().toISOString(), worse: 'same', numb: false, weak: false });
}

// ---- is everything in the window ----
/** What is cut off, runs out of the window, is hidden under something else, or has no name. bleed screens do not scroll at all. */
const FITS = `(() => { const out = [], W = innerWidth, H = innerHeight, view = document.querySelector('#view'), bleed = document.body.hasAttribute('data-bleed'), full = (x) => x.outerHTML.slice(0, 90);
  const seen = (x) => { const b = x.getBoundingClientRect(); return b.width > 1 && b.height > 1 && x.checkVisibility({ visibilityProperty: true }) && !x.closest('[inert],[hidden],.pick-keys,.toasts,.skip,.st-big,.st-progress'); };
  const over = Math.max(document.documentElement.scrollWidth - W, view.scrollWidth - view.clientWidth); if (over > 0) out.push('scrolls sideways by ' + over + 'px');
  if (bleed && view.scrollHeight > view.clientHeight + 1) out.push('taller than the window by ' + (view.scrollHeight - view.clientHeight) + 'px');
  const fold = (x) => { for (let n = x.parentElement; n && n !== view; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX + getComputedStyle(n).overflowY)) return n; return null; };
  for (const x of document.querySelectorAll('#view *, .bar *')) {
    if (!seen(x)) continue; const control = x.matches('button,a[href],input,select,summary,[role=switch]'), text = [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!control && !text) continue;
    if (control && !(x.getAttribute('aria-label') || x.textContent.trim() || x.title || x.labels?.length)) out.push('no name: ' + full(x));
    const b = x.getBoundingClientRect(), s = getComputedStyle(x), box = fold(x); if (Number(s.opacity) === 0 && !x.matches('.dial input')) continue;
    if (!box && !x.matches('.dial input') && (b.left < -1 || b.right > W + 1 || (bleed && (b.top < -1 || b.bottom > H + 1)))) out.push('outside the window (' + [b.left, b.top, b.right, b.bottom].map(Math.round) + '): ' + full(x));
    if (box && x.matches('.strip-item') && b.right > W + 1) out.push('cut off at the right edge (' + Math.round(b.right) + '): ' + full(x));
    if (text && x.scrollWidth > x.clientWidth + 1 && s.overflowX !== 'visible' && !x.matches('input') && !x.closest('[title]')) out.push('words cut off: ' + full(x));
    if (control && !box && !document.querySelector('dialog[open]') && b.top >= 0 && b.bottom <= H && !x.disabled) { const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (top && !x.contains(top) && !top.contains(x) && !top.closest('.dial,.toasts')) out.push('under something else: ' + full(x) + ' < ' + full(top)); }
  }
  const h1 = [...document.querySelectorAll('#view h1')].filter((x) => !x.closest('[inert]')).length; if (h1 !== 1 && !document.querySelector('.stage')) out.push(h1 + ' titles');
  return [...new Set(out)]; })()`;
const dark = (p, on) => p.media({ 'prefers-color-scheme': on ? 'dark' : 'light' });
const brightness = (p) => p.eval(`(() => { const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); x.fillStyle = getComputedStyle(document.documentElement).backgroundColor; x.fillRect(0, 0, 1, 1); return x.getImageData(0, 0, 1, 1).data[1]; })()`);
/** One screen in both themes and at the default and the smallest size. Collects instead of stopping at the first. */
async function everySize(app, p, name, found, more = '[]') {
  for (const [w, h] of [[1280, 820], [1040, 700]]) for (const night of [false, true]) {
    await p.size(w, h); await dark(p, night); await wait(150); const tag = `${name} ${w}x${h} ${night ? 'dark' : 'light'}`;
    for (const x of [...await p.eval(FITS), ...await p.eval(more)]) found.add(`${name} at ${w}x${h}: ${x}`);
    const b = await brightness(p); if (night ? b > 90 : b < 160) found.add(`${tag}: the ground has the brightness ${b}`);
    await app.shot(p, tag.replaceAll(/[ /?=]/g, '-'));
  }
  await p.size(1280, 820); await dark(p, false);
}
const nothing = (found) => assert.equal(found.size, 0, [...found].join('\n     '));
const ROUTES = ['#/', '#/moves', '#/moves?area=neck', '#/moves/box_squat', '#/body', '#/numbers', '#/photo', '#/health', '#/result/{id}', '#/settings/me', '#/settings/device', '#/settings/models', '#/settings/privacy', '#/settings/about', '#/phone', '#/run'];
const looks = (routes, empty = false) => scene({ config: { ...KNOWN, look: null } }, async (app) => {
  if (!empty) await seed(app);
  const p = await app.page({ sim: false }), found = new Set(), id = empty ? 'none' : (await app.records()).at(-1).id;
  for (const route of routes) {
    await p.open(route.replace('{id}', id)); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim()`, { label: `a title on ${route}` }).catch((e) => found.add(e.message));
    for (const end = Date.now() + 1500; Date.now() < end; await wait(60)) for (const x of await p.eval(FITS)) if (x.startsWith('outside')) found.add(`${route} while it opens: ${x.replace(/\(.*?\)/, '')}`); // what glides into place starts inside the window as well
   
    if (await p.eval(`Boolean(document.querySelector('.trouble'))`)) found.add(`${route}: ${await words(p)}`);
    await everySize(app, p, `${empty ? 'empty ' : ''}${route}`, found);
  }
  try { app.clean(empty ? /\/api\/sessions\/none|status of 404/ : null); } catch (e) { found.add(e.message); } nothing(found); // the record that is asked for on purpose is not there
});

const answerNothing = async (p) => { await title(p, '오늘 불편한 곳이'); await press(p, '없어요'); };
/** Between the first page and the camera: the same answers whatever comes after. */
async function introduceMyself(app, p, found) {
  const page = async (text, extra) => { await title(p, text); await wait(1500); await everySize(app, p, `start ${text}`, found); await extra?.(); };
  await page(BRAND.name, () => press(p, '시작하기'));
  await page('카메라 영상은', () => press(p, '다음'));
  await page('요즘 이런 일이', async () => { await press(p, '팔다리가 저리거나'); await press(p, '다음'); });
  await page('먼저 의사에게', () => press(p, '병원에 물어봤어요'));
  await page('어디를 더 돌볼까요', async () => {
    await p.size(1040, 700); await p.waitFor(`document.querySelector('.pick-tag:not([hidden])')?.textContent === '엉덩이와 다리'`, { label: 'the longest name on the body' }); for (const x of await p.eval(FITS)) found?.add(`the longest name on the body: ${x}`); await p.size(1280, 820);
    await body(p, '목과 어깨'); await press(p, '숨'); await press(p, '다음'); });
  await page('무엇이 있나요', async () => { await press(p, '밴드'); await press(p, '다음'); });
  await page('하루에 얼마나', async () => { assert.equal(await slide(p, '하루에 얼마나 할까요?', 1), '15분'); await press(p, '다음'); });
  await page('키가 얼마예요', async () => { await p.eval(`(() => { const f = document.querySelector('[role=spinbutton]'); f.focus(); f.value = '183'; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); })()`); await press(p, '다음'); });
  await page('맥을 이렇게');
}
/** The last pages: a computer that can run a model is asked about one, others go straight on. */
async function lastPage(app, p, found = null) {
  await p.waitFor(`/^(모델을 고르세요|준비됐어요)/.test([...document.querySelectorAll('h1')].at(-1)?.textContent.trim())`, { label: 'the page after the camera' });
  if (await p.eval(`/모델을 고르세요/.test(document.body.innerText)`)) { if (found) { await wait(1200); await everySize(app, p, 'start models', found); } await press(p, '나중에'); }
  await title(p, '준비됐어요');
}
async function told(app) {
  const c = await app.get('/api/config');
  assert.deepEqual({ welcomed: c.welcomed, care: [...c.care].sort(), band: c.gear.includes('band'), length: c.length, heightCm: c.heightCm, flags: c.safety.flags, asked: c.safety.asked }, { welcomed: true, care: ['breath', 'neck'], band: true, length: 15, heightCm: 183, flags: ['numb'], asked: true }, 'every answer of the first start is kept');
}
const plan = async (p) => { await p.waitFor(`document.querySelector('[data-start]') && document.querySelectorAll('.strip-item').length`, { label: 'the plan of the day' }); return p.eval(`[...document.querySelectorAll('.strip-item')].map((x) => x.innerText.trim())`); };

/** Counts every sound the page starts: the app's recorded voice and its beeps do not pass through speechSynthesis. */
const SOUNDS = `(() => { globalThis.__sounds = 0; for (const node of [AudioBufferSourceNode, OscillatorNode]) { const start = node.prototype.start; node.prototype.start = function (...a) { globalThis.__sounds++; return start.apply(this, a); }; } })()`;
const CAMERA = `(() => { if (!navigator.mediaDevices) return; const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), streams = globalThis.__streams = []; navigator.mediaDevices.getUserMedia = async (c) => { if (globalThis.__refuse) throw new DOMException('no', globalThis.__refuse); const s = await real(c); streams.push(s); return s; }; })()`;
const unplug = (p) => p.eval(`(() => { for (const s of globalThis.__streams) for (const t of s.getTracks()) t.stop(); })()`);
const person = (p, habit) => p.eval(`void (globalThis.__habitNow = ${JSON.stringify(habit)})`);
/** The two ways a window goes out of sight: the Mac app's shell says it, a page in a browser sees it itself. */
const SHELL = `window.shell = { keepAwake: async () => {}, askCamera: async () => true, updateState: async () => ({}), onCovered: (fn) => { globalThis.__cover = fn; } };`;
const HIDING = `Object.defineProperty(document, 'hidden', { get: () => Boolean(globalThis.__hidden) }); globalThis.__cover = (v) => { globalThis.__hidden = v; document.dispatchEvent(new Event('visibilitychange')); };`;
const cover = (p, on) => p.eval(`void (globalThis.__cover(${on}), globalThis.__since = performance.now())`);
const cameras = (p) => p.eval(`globalThis.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length`);
/** The camera is let go within a few seconds of the page's own time, and the screen says why it stands still. */
async function letsGo(p, app, name) {
  await p.waitFor(`document.querySelector('.stage.paused') && /가려져서/.test(document.querySelector('.st-hint').textContent)`, { label: `${name}: it holds and says why` });
  await p.waitFor(`globalThis.__streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))`, { timeout: 8000, label: `${name}: the camera is let go` });
  const after = await p.eval('performance.now() - globalThis.__since'); assert.ok(after < 8000, `${name}: let go only after ${Math.round(after / 1000)} s`);
  await app.shot(p, `covered-${name}`);
}
/** The window is back: exactly one camera opens again and the run is no longer held. */
async function comesBack(p) {
  await cover(p, false);
  await p.waitFor(`globalThis.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length === 1 && !document.querySelector('.stage.paused') && !/가려져서/.test(document.querySelector('.st-hint').textContent)`, { timeout: 30000, label: 'the camera is back and the run goes on' });
}
/** Into the counting part of a movement on its own. */
const working = (p, step, options) => sees(p, `${step} is running`, (s) => s.step === step && s.live && !s.resting && s.num !== '' && s.big !== '', { step: hurry(p), ...options });

const inEnglish = (routes) => scene({ config: { ...KNOWN, lang: 'en' } }, async (app) => {
  if (Object.keys(english).length < 50) throw new Skip('shared/en.mjs has no texts yet');
  await seed(app); const p = await app.page({ sim: false, w: 1040, h: 700 }), found = new Set(), id = (await app.records()).at(-1).id;
  for (const route of routes) {
    await p.open(route.replace('{id}', id)); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim()`, { label: `a title on ${route}` }).catch((e) => found.add(e.message)); await wait(900);
    const korean = await p.eval(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (/[가-힣]/.test(n.data) && !n.parentElement.closest('[lang=ko],.move-videos')) out.push(n.data.trim().slice(0, 60)); for (const x of document.querySelectorAll('[aria-label],[title],[placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) if (/[가-힣]/.test(x.getAttribute(a) ?? '') && !x.closest('.move-videos') && !x.querySelector('[lang=ko]')) out.push(x.getAttribute(a).slice(0, 60)); return [...new Set(out)].filter((x) => x !== '한국어'); })()`);
    for (const x of korean) found.add(`Korean on ${route}: ${x}`); for (const x of await p.eval(FITS)) found.add(`English ${route} at 1040x700: ${x}`); await app.shot(p, `en-${route.replaceAll(/[#/?={}]/g, '-')}`);
  }
  assert.equal(await p.eval('document.documentElement.lang'), 'en'); await p.open('#/settings/about'); await press(p, '한국어'); await p.waitFor(`document.documentElement.lang === 'ko' && document.querySelector('#view h1').textContent === '설정'`); try { app.clean(); } catch (e) { found.add(e.message); } nothing(found);
});
/** Measures these steps of the full list, no faster than a busy computer can still see each of them well, and holds the numbers against { step: { key: [value, tolerance] } }. */
const FULL = PROTOCOLS.daily.pre.map((x) => x.id);
const everyStep = (speed, steps, truth) => scene({ config: { ...KNOWN, stepsOff: FULL.filter((id) => !steps.includes(id)) } }, async (app) => {
  const p = await app.page({ speed }); await p.open('#/run?only=measure&kind=daily'); await visit(p, { timeout: 90000 }); const doc = await app.newest();
  assert.deepEqual(doc.captures.map((c) => c.stepId), steps); assert.deepEqual(doc.captures.filter((c) => c.quality.level === 'bad').map((c) => `${c.stepId}: ${c.quality.reasons}`), []);
  for (const [step, keys] of Object.entries(truth)) for (const [k, [v, tol]] of Object.entries(keys)) { const got = doc.captures.find((c) => c.stepId === step).metrics[k]?.v; assert.ok(Math.abs(got - v) <= tol, `${step} ${k} is ${got}, the person has ${v}; measured: ${Object.entries(doc.captures.find((c) => c.stepId === step).metrics).map(([n, m]) => `${n} ${m.v}`).join(', ')}`); }
  await result(p); app.clean();
});

const SCENARIOS = {
  /** The very first start, every page in both themes and sizes, the camera placed, to the first plan. */
  start: scene({ config: null }, async (app) => {
    const p = await app.page({ speed: 3 }), found = new Set(); await p.open('#/'); await introduceMyself(app, p, found);
    await press(p, '카메라 켜기');
    await p.waitFor(`document.querySelector('.start-camera video, .start-camera canvas, .start-camera .stage')`, { timeout: 12000, label: 'the picture of the camera' }); await wait(600); await everySize(app, p, 'start camera', found);
    await title(p, '여기예요', 20000); assert.equal(await p.eval(`document.querySelectorAll('.placing-marks [data-state=done]').length`), 5, 'every check of the place is ticked'); await press(p, '다음'); await lastPage(app, p, found); await wait(1200); await everySize(app, p, 'start ready', found);
    await press(p, '둘러보기'); assert.ok((await plan(p)).length >= 4); await told(app); await app.shot(p, 'first-plan');
    try { app.clean(); } catch (e) { found.add(e.message); } nothing(found);
  }),

  /** The first start without a camera: later is a whole answer. Whoever only wants to look is taken to the movements; the first screen asks again before the first exercise. */
  start_later: scene({ config: null }, async (app) => {
    const p = await app.page({ script: CAMERA }); await p.open('#/moves'); await title(p, BRAND.name); // no way around the first page
    await press(p, '시작하기'); await title(p, '카메라 영상은'); await press(p, '뒤로'); await title(p, BRAND.name); await press(p, '시작하기'); await title(p, '카메라 영상은'); await press(p, '다음');
    await title(p, '요즘 이런 일이'); await press(p, '가슴이 아프거나'); await press(p, '다음'); await title(p, '먼저 의사에게'); assert.match(await words(p), /119/); await press(p, '구경만 할게요');
    await title(p, '동작'); let c = await app.get('/api/config'); assert.deepEqual([c.welcomed, c.safety.flags, c.safety.asked], [true, ['chest'], false]); // looking is always possible, exercising waits
    await p.open('#/'); await title(p, '먼저 의사에게'); await p.open('#/run'); await title(p, '먼저 의사에게'); await p.open('#/'); await title(p, '먼저 의사에게'); await press(p, '병원에 물어봤어요');
    for (const text of ['어디를 더 돌볼까요', '무엇이 있나요', '하루에 얼마나', '키가 얼마예요']) { await title(p, text); await press(p, '다음'); } // the questions left out before
    await title(p, '맥을 이렇게'); await press(p, '나중에'); await lastPage(app, p); await press(p, '둘러보기'); assert.ok((await plan(p)).length >= 3);
    assert.equal(await p.eval(`globalThis.__streams.length`), 0, 'the camera was never opened'); c = await app.get('/api/config'); assert.equal(c.safety.asked, true);
    await p.open('#/'); await plan(p); app.clean(); // and the first start does not come back
  }),

  /** From the first screen through a whole visit to the result, and the question about it the next day. */
  session: scene({ config: { ...KNOWN, ...SHORT_DAY } }, async (app) => {
    const p = await app.page({ speed: 12 }); await p.open('#/'); const list = await plan(p); assert.ok(list.length >= 3 && list.length <= 6, list.join(', ')); await app.shot(p, 'today');
    await press(p, '시작'); await title(p, '오늘 불편한 곳이'); await body(p, '목'); assert.equal(await slide(p, '얼마나 불편해요?', 4), '4'); await app.shot(p, 'before'); await press(p, '시작');
    let pictures = 0;
    const seen = await visit(p, { timeout: 52000, react: async (s) => { if (s.live && s.num && pictures < 3 && seenNew(s.step)) { pictures++; await app.shot(p, `stage-${s.step}`); } },
      after: async () => { assert.equal(await slide(p, '얼마나 불편해요?', 2), '2'); assert.match(await words(p), /편해졌어요/); await app.shot(p, 'after'); await press(p, '다 됐어요'); } });
    await result(p); await wait(500); await app.shot(p, 'result');
    const doc = await app.newest(); assert.deepEqual([doc.scores.pre.pain, doc.scores.pre.places, doc.scores.post.pain], [4, ['neck'], 2]);
    assert.deepEqual(doc.captures.map((c) => `${c.phase} ${c.stepId} ${c.quality.level}`), ['pre static_front ok', 'post static_front ok']); assert.equal(doc.exercises.length, list.length, seen.join(' > ')); assert.ok(doc.exercises.every((e) => !e.stopped && e.durationMs > 3000));
    const m = doc.summary.metrics.pre; for (const [k, v] of [['pelvis_shift', 2], ['trunk_shift', -2.5], ['shoulder_tilt', -2.5]]) assert.ok(Math.abs(m[k].v - v) < .5, `${k} is ${m[k].v}, the person has ${v}`);
    assert.deepEqual((await readdir(app.dataDir, { recursive: true })).filter((f) => /\.(png|jpe?g|webm|mp4)$/i.test(f)), [], 'no picture is kept');
    await p.open('#/'); await title(p, '오늘 운동했어요');
    await app.put('/api/config', { exercisesOff: [] }); const next = await app.page({ daysAhead: 1 }); await next.open('#/'); await title(next, '지난번 하고 나서'); await app.shot(next, 'day-after'); await press(next, '더 불편했어요'); await title(next, '저리거나 힘이'); await press(next, '아니요'); await plan(next);
    const { reactions } = await app.get('/api/reactions'); assert.deepEqual(reactions.map((r) => [r.date, r.forSession, r.worse, r.numb, r.weak]), [[addDays(today(), 1), doc.id, 'worse', false, false]]);
    await next.open('#/'); await plan(next); app.clean(); // asked once
  }),

  /** A movement stopped for pain on two days: the first screen asks whether to take it out, and does nothing by itself. */
  hurt_twice: scene({}, async (app) => {
    await seed(app, { days: [2, 1], exerciseId: 'one_leg', more: { pain: 6, stopped: true, reason: 'pain:6' } }); const p = await app.page(), kept = async () => { const c = await app.get('/api/config'); return [c.exercisesOff ?? [], c.adviceKept ?? {}]; };
    await p.open('#/'); await title(p, '한발로 서기는 빼 둘까요?'); await app.shot(p, 'take-out'); assert.deepEqual(await kept(), [[], {}], 'asking changes nothing'); await press(p, '계속 할게요'); await plan(p); assert.deepEqual(await kept(), [[], { one_leg: addDays(today(), -1) }]);
    await p.open('#/'); await plan(p); await app.put('/api/config', { adviceKept: {} }); await p.open('#/'); await title(p, '한발로 서기는'); await press(p, '빼 둘게요'); await plan(p); assert.deepEqual(await kept(), [['one_leg'], {}]);
    await app.put('/api/config', { exercisesOff: Object.keys(EXERCISE) }); await p.open('#/'); await p.waitFor(`/모두 빼 두어서/.test(document.querySelector('.today')?.innerText)`, { label: 'a day with nothing to do' }); await app.shot(p, 'nothing-left'); app.clean();
  }),

  /** Six easy visits in a row: the next level is offered once, and a no holds until six more. */
  next_level: scene({}, async (app) => {
    await seed(app, { days: [6, 5, 4, 3, 2, 1] }); const p = await app.page(), kept = async () => { const c = await app.get('/api/config'); return [c.level ?? 1, c.levelAsked ?? null]; }, before = await kept();
    await p.open('#/'); await title(p, '조금 더 어려운 동작도'); await app.shot(p, 'next-level'); await press(p, '지금이 좋아요'); await plan(p); assert.deepEqual(await kept(), [before[0], today()]); await p.open('#/'); await plan(p);
    await app.put('/api/config', { levelAsked: null }); await p.open('#/'); await title(p, '조금 더 어려운 동작도'); await press(p, '넣을게요'); await plan(p); assert.deepEqual(await kept(), [before[0] + 1, today()]); await p.open('#/'); await plan(p); app.clean();
  }),

  /** Numb after the last time: the day after is a day of rest, on the first screen and in the run. */
  day_after_numb: scene({ config: { ...KNOWN, look: null } }, async (app) => {
    await seed(app); const p = await app.page({ script: CAMERA }), later = await app.page({ daysAhead: 1 });
    await p.open('#/'); await plan(p); await app.put(`/api/reactions/${today()}`, { schema: 1, date: today(), forSession: `seed-${addDays(today(), -1)}`, at: new Date().toISOString(), worse: 'worse', numb: true, weak: false });
    await p.open('#/'); await title(p, '오늘은 쉬어요'); await app.shot(p, 'rest'); await p.open('#/run'); await answerNothing(p); await title(p, '오늘은 쉬어요'); await app.shot(p, 'rest-run'); assert.equal(await p.eval(`globalThis.__streams.length`), 0, 'no camera on a day of rest'); await press(p, '알겠어요'); await p.waitFor(`location.hash === '#/'`); const rested = await app.newest(); assert.deepEqual([rested.kind, rested.captures, rested.exercises], ['rest', [], []], 'nothing was measured or moved');
    await later.open('#/'); await later.waitFor(`document.querySelector('.today h1')`); assert.notEqual(await later.eval(`document.querySelector('.today h1').textContent`), '오늘은 쉬어요', 'the day after that is a new day'); app.clean();
  }),

  /** Where a movement began and the wrong example stand behind the figure: they show beside it and leave its own skin as it is. */
  second_figure: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await p.open('#/moves/pelvis_center'); await p.waitFor(`document.querySelector('.move-stage')?.width > 300`, { label: 'the figure of the movement' });
    const seen = await p.eval(`(async () => {
      const { showFigure, keyTime } = await import('/figure/index.mjs'), canvas = document.body.appendChild(document.createElement('canvas')), out = {}; canvas.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px';
      for (const move of ['pelvis_center', 'arm_raise', 'jaw_straight']) {
        const f = await showFigure(canvas, { move, floor: false }), paint = (trace, wrong) => { f.set({ trace, wrong }); f.seek(keyTime(f.move)); return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; }, alone = paint(false, false);
        for (const [name, both] of [['start', paint(true, false)], ['mistake', paint(false, true)]]) {
          let on = 0, beside = 0; for (let i = 0; i < alone.length; i += 4) { const off = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(alone[i + k] - both[i + k]))); if (alone[i + 3] === 255) on += off > 3; else beside += off > 40; }
          out[move + ' ' + name] = { on, beside };
        } f.free();
      } canvas.remove(); return out; })()`);
    for (const move of ['pelvis_center', 'arm_raise']) for (const second of ['start', 'mistake']) { const { on, beside } = seen[`${move} ${second}`]; assert.ok(on < 20 && beside > 300, `${move} ${second}: ${on} pixels lie on the figure, ${beside} show beside it`); }
    assert.ok(seen['jaw_straight mistake'].on > 300, `a jaw beside its line makes the mistake itself: ${JSON.stringify(seen)}`); app.clean();
  }),

  /** One movement by itself, from its page, with its before and after. */
  one_move: scene({}, async (app) => {
    const p = await app.page({ speed: 8 }); await p.open('#/moves'); await title(p, '동작'); await press(p, '키 크게 서기'); await title(p, '키 크게 서기'); await press(p, '해보기');
    await sees(p, 'the camera is on', (s) => s.stage, { timeout: 15000 }); const at = [], seen = await visit(p, { react: async (s) => { if (s.at >= 0 && at.at(-1) !== s.at) at.push(s.at); } }); assert.deepEqual([seen, at], [['static_front', 'tall_stand', 'static_front'], [0, 1, 2]], 'the line of steps goes along from the first on');
    const doc = await app.newest(); assert.deepEqual(doc.exercises.map((e) => [e.exerciseId, e.sets, e.stopped]), [['tall_stand', 2, false]]); assert.deepEqual(doc.captures.map((c) => c.phase), ['pre', 'post']); await result(p); app.clean();
  }),

  /** Only looking at how one stands, and then the page about the own body. */
  measure: scene({}, async (app) => {
    const p = await app.page({ speed: 8 }); await p.open('#/run?only=measure'); const seen = await visit(p); assert.deepEqual(seen, ['static_front', 'static_right', 'static_back']);
    const doc = await app.newest(); assert.deepEqual([doc.captures.filter((c) => c.quality.reasons.some((x) => x !== 'camera_moved')).map((c) => `${c.stepId}: ${c.quality.level} ${c.quality.reasons}, ${c.quality.n} pictures`), doc.captures.length, doc.exercises], [[], 3, []]); // the picture of the test camera moves by itself, so that one is no fault
    await result(p); await app.shot(p, 'measured');
    await p.open('#/body'); await p.waitFor(`document.querySelector('#view h1')?.textContent.trim() && document.querySelector('#view canvas')`, { label: 'the own body with its figure' }); assert.equal(await p.eval(`Boolean(document.querySelector('.trouble'))`), false, await words(p));
    await wait(1200); await app.shot(p, 'body'); app.clean();
  }),

  /** The ordinary list of steps in parts: every number has to be the habit the synthetic person was given. */
  measure_standing: everyStep(4, ['static_back', 'static_front', 'static_right', 'squat', 'single_r', 'single_l', 'bend_side'], { static_back: { pelvis_shift: [2, .4] }, static_front: { trunk_shift: [-2.5, .4], shoulder_tilt: [-2.5, .4] }, static_right: { trunk_forward: [3, .6] }, squat: { sq_reps: [5, 0], sq_yaw_up: [10, 2.5] }, single_r: { sl_r_time: [20, .7] }, single_l: { sl_l_time: [20, .7] }, bend_side: { bend_angle: [78, 4] } }),
  measure_turning: everyStep(2.5, ['neck_turn', 'trunk_turn'], { neck_turn: { neck_yaw_r: [47, 2.5], neck_yaw_l: [38, 2.5] }, trunk_turn: { trunk_yaw_r: [35, 3] } }),
  measure_jaw: everyStep(3, ['jaw_closed', 'jaw_open'], { jaw_closed: { jaw_dev: [3, .6] }, jaw_open: { jaw_open: [36, 2] } }),
  measure_breath: everyStep(2.5, ['breath'], { breath: { br_rate: [15, 1.5] } }),
  measure_deep_breath: everyStep(2, ['breath_deep'], { breath_deep: { bd_shoulder: [1.8, .4] } }),

  /** A shift to one side is said, the words go again, and a set that keeps breaking ends by itself. */
  coaching: scene({}, async (app) => {
    await seed(app, { usual: { pelvis_shift: 1, trunk_shift: 1, shoulder_rise_r: .5, shoulder_rise_l: .5, height_drop: .5 } });
    const p = await app.page({ speed: 4 }); await p.open('#/run?only=tall_stand'); await working(p, 'tall_stand', { timeout: 30000 }); await wait(500);
    await person(p, { rise: .035 }); const cue = await sees(p, 'a word about the shoulder', (s) => s.cue && s.tone === 'fix'); assert.match(cue.cue, /어깨/); await app.shot(p, 'cue');
    await person(p, { rise: 0 }); await sees(p, 'the words go again', (s) => !s.cue || s.tone === 'good'); await sees(p, 'nothing left over', (s) => !s.cue);
    // the next set, and now it does not get better
    await sees(p, 'the rest between the sets', (s) => s.resting); await working(p, 'tall_stand'); await wait(500); await person(p, { pelvisShift: .09 }); await sees(p, 'the movement is stopped', (s) => s.big === '멈추기'); await app.shot(p, 'stopped'); const held = await look(p); assert.match(held.cue, /골반/); assert.ok(held.next, 'a way on is offered');
    await person(p, { pelvisShift: .02 }); await sees(p, 'it goes on by itself once the person is back', (s) => s.big !== '멈추기' && s.live && !s.cue);
    await person(p, { pelvisShift: .09 }); await sees(p, 'the set ends by itself', (s) => s.big === '여기까지', { step: async () => {} }); await app.shot(p, 'set-over'); await person(p, { pelvisShift: .02 });
    await visit(p); const e = (await app.newest()).exercises[0]; assert.ok(e.cut >= 1 && e.holds.length >= 2 && e.cues.length >= 2, JSON.stringify({ cut: e.cut, holds: e.holds, cues: e.cues })); assert.equal(e.holds[0].end, 'back'); assert.equal(e.stopped, false); app.clean();
  }),

  /** It hurts a little: the smaller way is shown and it goes on. It hurts more: the next movement. */
  pain: scene({ config: { ...KNOWN, ...SHORT_DAY } }, async (app) => {
    const p = await app.page({ speed: 6 }); await p.open('#/run'); await answerNothing(p); await sees(p, 'the first movement', (s) => s.live && s.num && s.mode !== '' && !s.step.startsWith('static'), { step: point(p), timeout: 25000 });
    const first = (await look(p)).step; await press(p, '아파요'); await asks(p, '얼마나 아파요?'); assert.equal((await look(p)).paused, true, 'it waits meanwhile'); await slide(p, '얼마나 불편해요?', 1); assert.ok((await names(p)).includes('더 작게 이어서 하기')); await app.shot(p, 'pain');
    await press(p, '더 작게 이어서 하기'); const s = await sees(p, 'the smaller way', (x) => !x.dialog && !x.paused); assert.equal(s.step, first); assert.ok(s.hint, 'the smaller way is on the screen');
    await key(p, 'p'); await asks(p, '얼마나 아파요?'); await slide(p, '얼마나 불편해요?', 5); await press(p, '다음 동작으로'); const second = (await sees(p, 'the next movement', (x) => x.step && x.step !== first)).step;
    await working(p, second, { step: point(p) }); await press(p, '아파요'); await asks(p, '얼마나 아파요?'); await slide(p, '얼마나 불편해요?', 8); await press(p, '오늘은 여기까지'); await sees(p, 'the end of the visit', (x) => !x.stage, { timeout: 8000 }); await visit(p); await result(p);
    const doc = await app.newest(); assert.deepEqual(doc.exercises.map((e) => [e.exerciseId, e.stopped, e.pain, e.reason]), [[first, true, 5, 'pain:5'], [second, true, 8, 'pain:8']]); assert.deepEqual(doc.captures.map((c) => c.phase), ['pre'], 'no more movements after strong pain');
    await p.open('#/'); await p.waitFor(`document.querySelector('.today h1')`); await app.shot(p, 'after-strong-pain'); assert.ok(!(await names(p)).some((n) => n === '시작' || n === '한 번 더'), 'no more movements today after an 8'); app.clean();
  }),

  /** Strong pain told before anything was moved, on the first page or while only looking: the rest of the day is a day of rest. */
  pain_early: scene({}, async (app) => {
    const p = await app.page({ speed: 5 }), rests = async () => { await p.open('#/'); await title(p, '오늘은 쉬어요'); assert.ok(!(await names(p)).includes('시작')); };
    await p.open('#/run?only=measure'); await sees(p, 'it measures', (s) => s.step === 'static_front' && s.live, { timeout: 30000 }); await key(p, 'p'); await asks(p, '얼마나 아파요?'); await slide(p, '얼마나 불편해요?', 9); await press(p, '오늘은 여기까지');
    await sees(p, 'the end of the visit', (s) => !s.stage && !s.dialog, { timeout: 10000 }); await wait(500); assert.equal((await app.newest()).summary.pain, 9); await rests();
    for (const { id } of await app.records()) await app.remove(`/api/sessions/${id}`);
    await p.open('#/'); await plan(p); await press(p, '시작'); await title(p, '오늘 불편한 곳이'); await body(p, '목'); await slide(p, '얼마나 불편해요?', 8); await press(p, '시작'); await title(p, '오늘은 쉬어요'); await app.shot(p, 'strong-pain-before'); await press(p, '알겠어요'); await p.waitFor(`location.hash === '#/'`);
    assert.deepEqual((await app.newest()).exercises, []); await rests(); app.clean();
  }),

  /** Skipped in the middle of 3, 2, 1: the number goes with the look it belonged to. */
  skip_countdown: scene({}, async (app) => {
    const p = await app.page(); await p.open('#/run?only=measure'); const first = (await sees(p, 'the count before a look', (s) => s.step && !s.live && /^[321]$/.test(s.num), { timeout: 30000 })).step;
    await key(p, 'ArrowRight'); await sees(p, 'the next look', (s) => s.step && s.step !== first); for (let i = 0; i < 6; i++) { assert.equal((await look(p)).num, '', `left over from ${first}`); await wait(50); }
    await key(p, 'Escape'); await asks(p, '여기서 끝낼까요?'); await press(p, '끝내기'); await p.waitFor(`location.hash === '#/'`); await wait(300); assert.deepEqual(await app.records(), []); app.clean();
  }),

  /** A warning sign stops everything, says what to do now, and the day stays closed. */
  red_flag: scene({}, async (app) => {
    const p = await app.page({ speed: 5 }); await p.open('#/run?only=tall_stand'); await working(p, 'tall_stand', { timeout: 30000 }); await press(p, '아파요'); await asks(p, '얼마나 아파요?'); await press(p, '저리거나 힘이 빠져요');
    await asks(p, '어떤 느낌이에요?'); await press(p, RED_FLAGS.find((f) => f.id === 'sudden').text); assert.match(await words(p), /119/, 'what to do shows at once'); await app.shot(p, 'red-flag'); await press(p, '확인'); await asks(p, '운동을 멈췄어요'); assert.match(await words(p), /119/); await press(p, '확인');
    await sees(p, 'the end of the visit', (s) => !s.stage && !s.dialog, { timeout: 8000 }); await p.waitFor(`location.hash.startsWith('#/result/')`); await result(p); assert.match(await words(p), /119/, 'the advice is still there on the result page'); await app.shot(p, 'red-flag-result');
    assert.ok((await app.newest()).summary.flags.includes('redflag:sudden')); await p.open('#/'); await title(p, '오늘은 쉬어요'); assert.ok(!(await names(p)).includes('시작')); app.clean();
  }),

  /** Out of the picture before and during a movement, and back again. */
  walks_out: scene({}, async (app) => {
    const p = await app.page({ speed: 4 }); await p.open('#/run?only=tall_stand'); await sees(p, 'the first look', (s) => s.step === 'static_front'); await person(p, { gone: true });
    await sees(p, 'where to stand', (s) => /화면 앞에 서/.test(s.hint)); await app.shot(p, 'nobody'); await wait(1200); assert.deepEqual(await app.records(), [], 'nothing is measured without a person');
    await person(p, { gone: false }); await working(p, 'tall_stand', { timeout: 30000 }); await wait(400); await person(p, { gone: true }); await sees(p, 'where to go', (s) => /화면 안으로/.test(s.hint)); await app.shot(p, 'walked-out');
    await person(p, { gone: false }); await sees(p, 'the hint goes', (s) => !/화면 안으로/.test(s.hint) && s.live); await visit(p); const doc = await app.newest(); assert.deepEqual([doc.captures.map((c) => [c.quality.level, ...c.quality.reasons]), doc.exercises.map((e) => [e.tracked, e.stopped])], [[['ok'], ['ok']], [[true, false]]]); app.clean();
  }),

  /** No permission, camera in use, no camera: each says what to do, trying again works, and there is a way out. */
  camera_refused: scene({}, async (app) => {
    const p = await app.page({ speed: 5, script: `${CAMERA};globalThis.__refuse = 'NotAllowedError';` }); await p.open('#/run?only=measure'); const texts = [];
    for (const kind of ['NotAllowedError', 'NotReadableError', 'NotFoundError']) {
      await p.eval(`void (globalThis.__refuse = '${kind}')`); if (texts.length) await press(p, '다시 해 보기');
      await p.waitFor(`document.querySelector('.trouble h1') && !${JSON.stringify(texts)}.includes(document.querySelector('.trouble h1').textContent)`, { label: `a page about ${kind}` });
      texts.push(await p.eval(`document.querySelector('.trouble h1').textContent`)); assert.ok(await p.eval(`document.querySelectorAll('.trouble li').length`) >= 1, 'it says what to do'); await app.shot(p, `camera-${kind}`);
    }
    assert.ok(texts.every((x) => /카메라/.test(x)), texts.join()); await press(p, '나가기'); await p.waitFor(`location.hash === '#/'`); await plan(p);
    await p.eval(`globalThis.__refuse = 'NotAllowedError'; location.hash = '#/run?only=measure'; 0`); await title(p, texts[0]); await p.eval(`void (globalThis.__refuse = '')`); await press(p, '다시 해 보기'); await sees(p, 'the camera is on', (s) => s.stage && !s.trouble); await visit(p); await result(p); app.clean();
  }),

  /** The camera goes away in the middle: the run holds, goes on when it is back, and can be ended without it. */
  camera_lost: scene({}, async (app) => {
    const p = await app.page({ speed: 5, script: CAMERA }); await p.open('#/run?only=tall_stand'); await working(p, 'tall_stand', { timeout: 30000 }); await unplug(p); await asks(p, '카메라가 멈췄어요'); assert.equal((await look(p)).paused, true); await app.shot(p, 'camera-lost');
    await p.eval(`void (globalThis.__refuse = 'NotReadableError')`); await press(p, '다시 켜기'); await p.waitFor(`document.querySelector('dialog[open] h2') && document.querySelector('dialog[open] h2').textContent !== '카메라가 멈췄어요'`, { label: 'why it does not come back' });
    await p.eval(`void (globalThis.__refuse = '')`); await press(p, '다시 켜기'); await sees(p, 'the movement from its beginning', (s) => !s.dialog && s.mode === 'guide'); await working(p, 'tall_stand', { timeout: 20000 }); await unplug(p); await asks(p, '카메라가 멈췄어요'); await press(p, '여기서 끝내기'); await sees(p, 'the end of the visit', (s) => !s.stage && !s.dialog, { timeout: 10000 }); await visit(p); await result(p);
    const doc = await app.newest(); assert.equal(doc.events.filter((e) => e.type === 'camera_lost').length, 2); assert.equal(doc.exercises.at(-1).stopped, true); app.clean();
  }),

  /** Nobody sees the window, in the app or in a browser: the run holds, says why, lets go of the camera, and goes on once the window is back. */
  covered_window: scene({}, async (app) => {
    const p = await app.page({ speed: 3, script: `${CAMERA};${SHELL}` }); await p.open('#/run?only=tall_stand'); await working(p, 'tall_stand', { timeout: 60000 });
    // only a glance away: the camera stays, and the person says when to go on
    await cover(p, true); await sees(p, 'it holds', (s) => s.paused); await cover(p, false); await wait(1500); assert.deepEqual([(await look(p)).paused, await cameras(p)], [true, 1]); await press(p, '계속하기'); await sees(p, 'going on', (s) => !s.paused && !s.hint.includes('가려져서'));
    await working(p, 'tall_stand'); await cover(p, true); await letsGo(p, app, 'session'); const still = (await look(p)).num; await wait(900); assert.equal((await look(p)).num, still, 'the clock stands still');
    await comesBack(p); await working(p, 'tall_stand', { timeout: 30000 });
    // another program has taken the camera meanwhile: it is said and asked, not waited for in silence
    await cover(p, true); await letsGo(p, app, 'taken'); await p.eval(`void (globalThis.__refuse = 'NotReadableError')`); await cover(p, false); await p.waitFor(`/카메라/.test(document.querySelector('dialog[open] h2')?.textContent)`, { label: 'the question about the camera' });
    await p.eval(`void (globalThis.__refuse = '')`); await press(p, '다시 켜기'); await comesBack(p); await working(p, 'tall_stand', { timeout: 30000 });
    // covered while a question is open: the camera comes back with the answer, without anybody calling it broken
    await press(p, '아파요'); await asks(p, '얼마나 아파요?'); await cover(p, true); await p.waitFor(`globalThis.__streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))`, { timeout: 8000, label: 'the camera is let go behind a question' });
    await cover(p, false); await wait(500); await slide(p, '얼마나 불편해요?', 1); await press(p, '더 작게 이어서 하기'); await comesBack(p); await working(p, 'tall_stand', { timeout: 30000 }); await visit(p); await result(p);
    const doc = await app.newest(); assert.deepEqual([doc.exercises.at(-1).stopped, doc.events.filter((e) => e.type === 'camera_lost').length], [false, 1], 'begun again after each return, finished, and taken for a broken camera only the one time');

    // while measuring, in a page of a browser
    const q = await app.page({ speed: 3, script: `${CAMERA};${HIDING}` }); await q.open('#/run?only=measure'); await sees(q, 'it measures', (s) => s.step === 'static_front' && s.live, { timeout: 30000 });
    await cover(q, true); await letsGo(q, app, 'measure'); await wait(1500); assert.equal((await look(q)).step, 'static_front', 'nothing goes on unseen');
    await comesBack(q); await sees(q, 'it measures again', (s) => s.step === 'static_front' && s.live, { timeout: 30000 }); await visit(q); await result(q);
    assert.deepEqual((await app.newest()).captures.map((c) => c.stepId), ['static_front', 'static_right', 'static_back'], 'each look once');

    // while the place for the camera is being found: back to the page before, and no camera until it is asked for again
    const r = await app.page({ speed: 1, script: `${CAMERA};${SHELL}` }), on = (n) => r.waitFor(`globalThis.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length === ${n}`, { timeout: 12000, label: `${n} cameras are on` });
    await r.open('#/start?page=camera'); await press(r, '카메라 켜기'); await on(1); await cover(r, true); await title(r, '맥을 이렇게', 9000); await on(0); await cover(r, false); await wait(700); assert.equal(await cameras(r), 0); await press(r, '카메라 켜기'); await on(1); app.clean();
  }),

  /** Start, pause, again, skip and end without ever touching the pointer. */
  keyboard: scene({ config: { ...KNOWN, ...SHORT_DAY } }, async (app) => {
    const p = await app.page({ speed: 4 }); await p.open('#/'); await plan(p); await key(p, ' '); await title(p, '오늘 불편한 곳이'); await key(p, 'Enter');
    await sees(p, 'the first look', (s) => s.step === 'static_front' && s.stage); const a = (await sees(p, 'a movement runs', (s) => s.live && s.num && !s.step.startsWith('static'), { step: hurry(p), timeout: 25000 })).step;
    await key(p, ' '); await sees(p, 'paused', (s) => s.paused); const still = await look(p); await wait(900); assert.equal((await look(p)).num, still.num, 'the clock stands still'); await app.shot(p, 'paused'); await key(p, ' '); await sees(p, 'going on', (s) => !s.paused);
    for (const on of [true, false]) { await key(p, 'm'); await wait(300); assert.equal((await app.get('/api/config')).muted, on, 'the key for the sound is kept like the switch'); }
    await wait(1200); await key(p, 'r'); await sees(p, 'the movement from its beginning', (s) => s.step === a && s.mode === 'guide' || s.step === a && Boolean(s.next)); await key(p, 'ArrowRight'); const b = (await sees(p, 'the next movement', (s) => s.step && s.step !== a)).step; await working(p, b); await wait(1200); // under three seconds is no try and is not kept
    await key(p, 'Escape'); await asks(p, '여기서 끝낼까요?'); await key(p, 'Escape'); await sees(p, 'going on', (s) => !s.dialog && !s.paused); await key(p, 'Escape'); await asks(p, '여기서 끝낼까요?');
    for (let i = 0; i < 6 && await p.eval(`document.activeElement.textContent !== '끝내기'`); i++) await key(p, 'Tab'); assert.equal(await p.eval(`document.activeElement.textContent`), '끝내기'); assert.notEqual(await p.eval(`getComputedStyle(document.activeElement).outlineStyle`), 'none', 'the focus can be seen'); await key(p, 'Enter');
    await title(p, '지금은 어때요'); await key(p, 'Enter'); await p.waitFor(`location.hash.startsWith('#/result/')`); await result(p);
    const doc = await app.newest(); assert.ok(doc.events.some((e) => e.type === 'skip' && e.detail === a)); assert.equal(doc.exercises.at(-1).exerciseId, b); assert.equal(doc.exercises.at(-1).stopped, true); app.clean();
  }),

  /** After a press with the pointer the keys still mean what they mean: the space bar goes on, it does not press the same button again. */
  pointer_then_keys: scene({ config: { ...KNOWN, ...SHORT_DAY } }, async (app) => {
    const p = await app.page({ speed: 3 }); await p.open('#/run'); await answerNothing(p); await sees(p, 'the first movement', (s) => s.mode === 'guide' && Boolean(s.next), { timeout: 25000 }); const a = (await look(p)).step;
    await press(p, '건너뛰기'); const b = (await sees(p, 'the second movement', (s) => s.step !== a && s.mode === 'guide' && Boolean(s.next))).step; await key(p, ' '); const s = await sees(p, 'it begins', (x) => x.mode !== 'guide' || x.step !== b); assert.equal(s.step, b, `the space bar began ${b}; it skipped it instead`);
    await working(p, b); await press(p, '아파요'); await asks(p, '얼마나 아파요?'); await slide(p, '얼마나 불편해요?', 1); await press(p, '더 작게 이어서 하기'); await sees(p, 'going on', (x) => !x.dialog && !x.paused); await key(p, ' '); await wait(400); const t = await look(p); assert.deepEqual([t.dialog, t.paused], ['', true], 'the space bar pauses'); app.clean();
  }),

  /** Whoever leaves before anything was measured or done leaves no record behind. */
  leaves_nothing: scene({}, async (app) => {
    const p = await app.page({ speed: 3, script: CAMERA }); await p.open('#/run?only=measure'); await sees(p, 'the camera is on', (s) => s.step === 'static_front'); await press(p, '끝내기'); await asks(p, '여기서 끝낼까요?'); await press(p, '끝내기'); await p.waitFor(`location.hash === '#/'`); await plan(p); await wait(300);
    assert.equal(await cameras(p), 0, 'the camera is let go on the way out'); const left = await app.records(); await app.shot(p, 'left-early'); assert.equal(left.length, 0, `${left.length} empty record is kept: ${JSON.stringify(left[0]?.summary)}`); app.clean();
  }),

  /** Without sound everything is on the screen, and nothing is said or played. */
  muted: scene({}, async (app) => {
    const p = await app.page({ speed: 8, script: SOUNDS }); await p.open('#/'); await plan(p); await press(p, '소리 끄기'); await p.waitFor(`document.querySelector('[data-mute]').getAttribute('aria-label') === '소리 켜기'`); await wait(300); await p.open('#/moves/tall_stand'); await press(p, '해보기');
    const seen = await visit(p, { react: async (s) => { if (s.live && s.step === 'tall_stand' && !s.big && !s.num && !s.cue) await sees(p, 'words on the stage', (x) => x.big || x.num || !x.live, { timeout: 20000 }); } }); assert.ok(seen.includes('tall_stand')); await result(p);
    assert.deepEqual(await p.eval('[__spoken, __sounds]'), [[], 0], 'neither a voice nor a sound'); assert.equal((await app.newest()).exercises[0].stopped, false); assert.equal((await app.get('/api/config')).muted, true); app.clean();
  }),

  /** What is chosen in the settings is still chosen after a reload. */
  settings: scene({}, async (app) => {
    const p = await app.page({ sim: false }), on = (group, text) => p.waitFor(`[...document.querySelectorAll('[aria-label="${group}"] button')].find((b) => b.textContent === '${text}')?.getAttribute('aria-pressed') === 'true'`, { label: `${group}: ${text}` });
    const pick = async (group, text) => { await p.waitFor(`document.querySelector('[role=group][aria-label="${group}"]')`); await p.eval(`(() => { const b = [...document.querySelectorAll('[aria-label="${group}"] button')].find((x) => x.textContent === '${text}'); b.scrollIntoView({ block: 'center' }); b.click(); })()`); await on(group, text); };
    await p.open('#/'); await plan(p); await press(p, '설정'); await title(p, '설정'); await pick('난이도', '어렵게'); await pick('먼저 할 쪽', '왼쪽'); await pick('가진 것', '밴드'); await pick('돌볼 곳', '숨'); await slide(p, '하루에 얼마나', 3);
    await p.eval(`(() => { const x = document.querySelector('.set-number'); x.value = '171'; x.dispatchEvent(new Event('change')); })()`); await press(p, '기기'); await press(p, '말로 알려 주기'); await pick('자세가 무너질 때', '알려만 주기'); await press(p, '앱 정보'); await pick('화면', '어둡게'); await wait(400);
    await p.open('#/settings/me'); await on('난이도', '어렵게'); await on('먼저 할 쪽', '왼쪽'); await on('가진 것', '밴드'); await on('돌볼 곳', '숨'); await on('돌볼 곳', '목과 어깨'); assert.deepEqual(await p.eval(`[document.querySelector('.set-number').value, document.querySelector('[aria-label="하루에 얼마나"]').getAttribute('aria-valuetext')]`), ['171', '30분']); assert.ok(await brightness(p) < 90, 'dark after the reload');
    await p.open('#/settings/device'); await on('자세가 무너질 때', '알려만 주기'); assert.equal(await p.eval(`document.querySelector('[role=switch][aria-label="말로 알려 주기"]').getAttribute('aria-checked')`), 'false');
    const c = await app.get('/api/config'); assert.deepEqual([c.level, c.firstSide, c.length, c.heightCm, c.speak, c.stopRule, c.look], [2, 'L', 30, 171, false, 'off', 'dark']); app.clean();
  }),

  /** A record is opened from the list of days, taken away after a question, and stays away. */
  delete_record: scene({}, async (app) => {
    await seed(app); const p = await app.page({ sim: false }), id = `seed-${addDays(today(), -2)}`; await p.open('#/numbers'); await title(p, '모든 숫자'); await press(p, '날짜'); await p.waitFor(`document.querySelectorAll('#view tbody tr').length === 3`, { label: 'three days' }); await p.eval(`document.querySelector('a[href="#/result/${id}"]').click()`); await p.waitFor(`location.hash === '#/result/${id}' && document.querySelector('#view h1')?.textContent !== '모든 숫자'`, { label: 'the page of that day' }); await result(p);
    const gone = async () => !(await app.records()).some((s) => s.id === id);
    await press(p, '메모와 지우기'); await press(p, '이 기록 지우기'); await asks(p, '이 기록을 지울까요?'); assert.equal(await gone(), false, 'it asks first'); await press(p, '지우기'); await p.waitFor(`!location.hash.includes('${id}')`, { label: 'away from the page of the record' }); assert.equal(await gone(), true);
    await p.open('#/numbers'); await title(p, '모든 숫자'); await press(p, '날짜'); await p.waitFor(`document.querySelectorAll('#view tbody tr').length === 2`, { label: 'two days are left' }); app.clean();
  }),

  /** English on every screen, also at the smallest size, and back to Korean. */
  english_main: inEnglish([...ROUTES.slice(0, 7), '#/moves/neck_turn', '#/start']),
  english_rest: inEnglish(ROUTES.slice(7)),

  /** A movement done in English: the stage, the person who follows it, the questions and the result. */
  english_move: scene({ config: { ...KNOWN, lang: 'en' } }, async (app) => {
    if (Object.keys(english).length < 50) throw new Skip('shared/en.mjs has no texts yet');
    const p = await app.page({ speed: 9 }), found = new Set(); await p.open('#/run?only=neck_turn');
    await sees(p, 'the question at the end', (s) => s.hash.startsWith('#/result/') || Boolean(s.title) && !s.trouble, { timeout: 45000, step: async (s) => { for (const x of [s.big, s.hint, s.cue, s.next, s.trouble]) if (/[가-힣]/.test(x)) found.add(`Korean on the stage: ${x}`); if (s.next && !s.dialog) await onward(p); } });
    if (/[가-힣]/.test(await words(p))) found.add(`Korean after the movement: ${await words(p)}`); if (!(await look(p)).hash.startsWith('#/result/')) await key(p, 'Enter'); await p.waitFor(`location.hash.startsWith('#/result/')`); await result(p); await wait(800); await app.shot(p, 'en-result');
    const e = (await app.newest()).exercises[0]; if (!(e.turn?.r > 20 && e.turn?.l > 30)) found.add(`the turns were not followed: ${JSON.stringify(e.turn)}`); try { app.clean(); } catch (x) { found.add(x.message); } nothing(found);
  }),

  /** Words that appear come up a little from where they belong; they do not fly across the screen while somebody aims at them. */
  words_appear: scene({}, async (app) => {
    const watch = `(() => { globalThis.__way = null; const look = () => { const h = document.querySelector('.today-words h1, .question-words h1'); if (h) { const y = h.getBoundingClientRect().top, w = globalThis.__way ??= { from: y, to: y, n: 0 }; w.to = y; w.n++; } requestAnimationFrame(look); }; requestAnimationFrame(look); })()`, found = new Set(), p = await app.page({ sim: false, script: watch });
    for (const route of ['#/', '#/run']) { await p.open(route); await p.waitFor(`globalThis.__way?.n > 3`); await wait(1200); const w = await p.eval('__way'); if (Math.abs(w.to - w.from) > 30) found.add(`${route}: the words move ${Math.round(Math.abs(w.to - w.from))}px while they appear`); }
    nothing(found); app.clean();
  }),

  /** Every screen in both themes, at the default and the smallest size: all in the window, every control named and free. */
  looks_main: looks(ROUTES.slice(0, 6)),
  looks_records: looks(ROUTES.slice(6, 11)),
  looks_rest: looks(ROUTES.slice(11)),
  looks_empty: looks(['#/', '#/body', '#/numbers', '#/photo', '#/result/none'], true),

  /** The stage itself in both themes and sizes, while it runs. */
  looks_stage: scene({ config: { ...KNOWN, look: null } }, async (app) => {
    const p = await app.page({ speed: 1.5 }), found = new Set(), edge = `(() => { const out = [], n = document.querySelector('.st-far'); for (const x of document.querySelectorAll('.st-word,.st-cue,.st-hint,.st-title,.st-sub,.st-clock,.st-keys,.stage .btn.main')) { const b = x.getBoundingClientRect(); if (b.width && !x.hidden && (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.top < -1)) out.push('out of the window: ' + x.className + ' ' + x.textContent); } const c = document.querySelector('.st-clock').getBoundingClientRect(), w = document.querySelector('.st-far').getBoundingClientRect(); if (c.height && w.height && c.bottom > w.bottom) out.push('the ring lies over the words'); return out; })()`;
    await p.open('#/run?only=tall_stand'); await sees(p, 'the first look', (s) => s.step === 'static_front' && s.big); await everySize(app, p, 'stage look', found, edge);
    await sees(p, 'the movement by itself', (s) => s.step === 'tall_stand' && s.next, { timeout: 25000 }); await everySize(app, p, 'stage guide', found, edge); await working(p, 'tall_stand', { timeout: 20000 }); await everySize(app, p, 'stage live', found, edge);
    await press(p, '아파요'); await asks(p, '얼마나 아파요?'); await everySize(app, p, 'stage pain', found, `(() => { const b = document.querySelector('dialog').getBoundingClientRect(); return b.top < 0 || b.bottom > innerHeight || b.right > innerWidth ? ['the question does not fit'] : []; })()`); try { app.clean(); } catch (e) { found.add(e.message); } nothing(found);
  }),

  /** The real pose model, from this computer alone. The test picture shows nobody, and its usage reports go nowhere. */
  model: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await p.open('#/run?only=measure'); await sees(p, 'that nobody stands there', (s) => /화면 앞에 서/.test(s.hint), { timeout: 45000 }); assert.ok(p.requests.some((q) => q.url.includes('/vendor/models/pose_landmarker_full.task') && q.status === 200)); assert.ok(p.requests.filter((q) => !q.url.startsWith(app.base) && /^https?:/.test(q.url)).every((q) => q.failed), 'what the model wants to send is stopped');
    app.clean(/odml|Content Security Policy|ERR_BLOCKED_BY_CSP|play\.googleapis|INFO: Created/);
  }),
};
/** Scenarios of one part each, in files of their own: they get the same tools. */
const tools = { FITS, KNOWN, ROUTES, SHORT_DAY, SHELL, SOUNDS, CAMERA, Skip, assert, wait, today, addDays, scene, press, key, names, words, title, asks, slide, body, look, sees, hurry, onward, point, visit, result, seed, everySize, nothing, dark, answerNothing, plan, working, person, playVideos };
for (const part of ['own', 'calendar', 'follow', 'setup', 'share', 'demo', 'friend', 'site']) Object.assign(SCENARIOS, (await import(`./${part}.scenes.mjs`)).default(tools));
const drawn = new Set(), seenNew = (step) => !drawn.has(step) && Boolean(drawn.add(step));

const wanted = process.argv.slice(2), unknown = wanted.filter((n) => !SCENARIOS[n]); if (unknown.length) { console.log(`no scenario ${unknown.join(', ')}; there are: ${Object.keys(SCENARIOS).join(' ')}`); process.exit(2); }
const [part, parts] = (process.env.APP_PART ?? '1/1').split('/').map(Number); // 2/4: the second quarter, so that several machines can share the work
const list = (wanted.length ? wanted : Object.keys(SCENARIOS)).filter((_, i) => i % parts === part - 1), queue = [...list], failed = [], skipped = [];
await Promise.all(Array.from({ length: Math.min(Number(process.env.APP_JOBS ?? 2), list.length) }, async () => {
  while (queue.length) {
    const name = queue.shift(), began = Date.now(), took = () => `${((Date.now() - began) / 1000).toFixed(0)}s`;
    // GitHub's virtual Macs sometimes stand still for a second, so there a failure gets one more try, and the log says so.
    try { await SCENARIOS[name](name).catch((e) => { if (e instanceof Skip || !process.env.CI) throw e; console.log(`once more ${name} (${took()}): ${e.message}`); return SCENARIOS[name](name); }); console.log(`ok   ${name} (${took()})`); } catch (e) {
      if (e instanceof Skip) { skipped.push(name); console.log(`skip ${name}: ${e.message}`); } else { failed.push(name); console.log(`FAIL ${name} (${took()}): ${e instanceof assert.AssertionError ? e.message : ''}\n     ${e.stack?.split('\n').filter((l) => !(e instanceof assert.AssertionError) || l.includes('app.browser')).slice(0, 5).join('\n     ') ?? e}`); }
    }
  }
}));
console.log(`${list.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped${failed.length ? `: ${failed.join(' ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
