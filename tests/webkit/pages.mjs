// The published pages in WebKit. Every browser on an iPhone is built on it, and the other browser tests run Chrome.
// Playwright brings a WebKit that draws without a graphics card on Linux. It is no part of this project: install it anywhere and say where.
//   npm run build:pages
//   npm i --prefix /tmp/webkit playwright@1.66.1 && npx --prefix /tmp/webkit playwright install --with-deps webkit
//   WEBKIT=/tmp/webkit node tests/webkit/pages.mjs      SHOTS=folder keeps pictures
import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { createLink } from '../../server/phone/link.mjs';

const { webkit, devices } = createRequire(resolve(process.env.WEBKIT ?? '.', 'x.js'))('playwright');
const pages = new URL('../../dist/pages/', import.meta.url);
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4',
};
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  try {
    const contents = await readFile(new URL('.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''), pages));
    response.writeHead(200, { 'Content-Type': mime[extname(pathname) || '.html'] ?? 'application/octet-stream' }).end(contents);
  } catch { response.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const home = `http://localhost:${server.address().port}/`;
const scratch = await mkdtemp(join(tmpdir(), 'webkit-pages-'));
const messages = [];
const link = await createLink({ dir: scratch, port: 0, computer: 'Test Mac', onMessage(message) {
  messages.push(message);
  if (message.type === 'remote' && message.id) link.send({ type: 'ack', id: message.id, ok: true });
} });
await link.on();
const shots = process.env.SHOTS && resolve(process.env.SHOTS);
if (shots) await mkdir(shots, { recursive: true });
const browser = await webkit.launch();

/** One visitor with an empty browser. Fails when the page throws, asks another server for something, is wider than the window or has a button below it; behind an open dialog there are none. */
async function visit(name, options, walk) {
  // At single density and with the figure at rest a machine without a graphics card keeps up.
  const context = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce', ...options });
  const page = await context.newPage(), began = performance.now(), wrong = [];
  let count = 0, last = 'the start';
  page.setDefaultTimeout(30_000);
  page.on('pageerror', error => wrong.push(error.message));
  page.on('request', request => { if (!request.url().startsWith(home) && /^(https?|wss?):/.test(request.url())) wrong.push('asked ' + request.url().split('#')[0]); });
  const look = async (what, buttons = true) => {
    last = what;
    if (shots) await page.screenshot({ path: join(shots, `${name}-${String(++count).padStart(2, '0')}-${what}.png`), timeout: 60_000 });
    const layout = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth > innerWidth,
      below: [...(document.querySelector('dialog:modal') ?? document).querySelectorAll('button')].filter(b => b.offsetHeight && b.getBoundingClientRect().bottom > innerHeight + 1).map(b => b.textContent),
    }));
    assert.deepEqual(layout, { wide: false, below: buttons ? [] : layout.below });
  };
  const screen = (...names) => page.waitForFunction(names => names.includes(document.querySelector('#app')?.dataset.screen), names)
    .catch(async error => { throw new Error(`waiting for the screen ${names.join(' or ')}, still at ${await page.evaluate(() => document.querySelector('#app')?.dataset.screen)}`, { cause: error }); });
  await walk({ page, look, screen }).catch(error => { throw new Error(`${name}, after ${last}: ${error.message}`, { cause: error }); });
  assert.deepEqual(wrong, [], name);
  await context.close();
  console.log('ok', name, Math.round(performance.now() - began) + ' ms');
}

/** The front page, from top to bottom. */
const front = async ({ page, look }) => {
  await page.goto(home);
  await page.waitForSelector('#stage[data-live]');
  await look('top', false);
  const steps = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / innerHeight / .8));
  for (let i = 1; i <= steps; i++) {
    await page.evaluate(i => scrollTo(0, i * innerHeight * .8), i);
    // Words come in as they are reached; none may stay away.
    await page.waitForFunction(() => [...document.querySelectorAll('.rise:not(.in)')].every(x => { const r = x.getBoundingClientRect(); return !r.height || r.top > innerHeight * .8 || r.bottom < innerHeight * .2; }));
    if (shots) await page.waitForTimeout(900);
    await look('part-' + i, false);
  }
};

/** The demo plays itself to its end, and a card is drawn that can be kept. */
const demo = async ({ page, look }) => {
  const at = name => page.waitForFunction(name => document.documentElement.dataset.demo === name, name, { timeout: 90_000 });
  await page.goto(home + 'demo/');
  await at('cover');
  await look('cover');
  await page.locator('.demo-go .main').tap();
  await at('hand');
  assert.ok(await page.locator('.days-marks [data-color="3"]').count() >= 3, 'the new routine is in the calendar');
  await look('end', false);
  await page.locator('.days-card').tap();
  await page.waitForSelector('.card-give:not([aria-disabled]), img.card-preview[src]', { timeout: 60_000 });
  await look('card');
};

/** The two pages behind the front page, in the language that was chosen there. */
const sheets = async ({ page, look }) => {
  await page.goto(home);
  const other = page.locator('.langs [aria-pressed=false]'), lang = await other.getAttribute('data-lang');
  await other.click();
  for (const path of ['changes/', 'press/']) {
    await page.goto(home + path);
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
    assert.ok(await page.locator('h1').innerText());
    await look(path.slice(0, -1), false);
  }
};

/** Everything a phone goes through: no code yet, the first connection, its three jobs, a reload, and a Mac that was away. */
const phone = async ({ page, look, screen }) => {
  const mac = () => page.locator('[data-tab=mac]').tap();
  await page.goto(home + 'phone/');
  await page.waitForSelector('#page h1');
  await look('today'); // without a Mac it is an app of its own
  await mac();
  await screen('scan');
  await look('scan');
  await page.goto('about:blank');
  await page.goto(home + 'phone/' + new URL(link.info().url).hash);
  for (const step of ['install-share', 'install-add', 'install-open']) {
    await screen(step);
    await look(step);
    await page.locator('#dynamic button').first().tap();
  }
  await screen('remote');
  await page.waitForSelector('#figure[data-ready]');
  assert.ok(link.send({ type: 'show', title: '앉아 고개 돌리기', text: '2세트 중 1세트', big: '3', move: 'neck_turn' }));
  await page.waitForFunction(() => document.querySelector('#title').textContent === '앉아 고개 돌리기');
  await look('remote');
  messages.length = 0;
  await page.locator('[data-action=next]').tap();
  await page.locator('[data-action=pain]').tap();
  await screen('pain');
  await page.locator('#pain input').fill('4');
  await look('pain');
  const said = page.waitForFunction(before => document.querySelector('#app').dataset.screen === 'remote' && document.querySelector('#detail').textContent !== before, '2세트 중 1세트');
  await page.locator('#dynamic button').first().tap();
  await said;
  assert.deepEqual(messages.filter(m => m.type === 'remote').map(m => [m.action, m.value]), [['next', null], ['pain', 4]]);
  await page.locator('#menu').tap();
  await screen('modes');
  await look('modes');
  await page.locator('[data-mode=camera]').tap();
  await screen('camera');
  await page.locator('#camera-start').tap(); // this browser has no camera and says no: the page has to say what to do
  await page.waitForFunction(() => document.querySelector('#camera-start').offsetHeight && !document.querySelector('#camera-start').disabled);
  await look('camera');
  await page.locator('#menu').tap();
  await screen('modes');
  await page.locator('[data-mode=sensor]').tap();
  await screen('sensor');
  await look('sensor');
  await page.reload();
  await screen('remote', 'sensor');
  await mac();
  await link.off();
  await screen('trouble');
  await look('trouble');
  await link.on();
  await screen('remote', 'sensor'); // by itself
};

const small = { ...devices['iPhone SE (3rd gen)'], viewport: { width: 375, height: 553 }, locale: 'en-US', colorScheme: 'dark' }; // what Safari's bars leave of the smallest screen
try {
  await visit('front-iphone', { ...devices['iPhone 17'], locale: 'ko-KR' }, front);
  await visit('front-small-dark', small, front);
  await visit('front-mac', { viewport: { width: 1280, height: 800 }, locale: 'ko-KR' }, front);
  await visit('sheets-small-dark', small, sheets);
  await visit('sheets-mac', { viewport: { width: 1280, height: 800 }, locale: 'ko-KR' }, sheets);
  await visit('phone-iphone', { ...devices['iPhone 17'], locale: 'ko-KR' }, phone);
  await visit('phone-small-dark', small, phone);
  await visit('demo-iphone', { ...devices['iPhone 17'], locale: 'ko-KR' }, demo);
  await visit('demo-small-dark', small, demo);
} finally {
  await browser.close();
  await link.close();
  server.close();
  await rm(scratch, { recursive: true, force: true });
}
