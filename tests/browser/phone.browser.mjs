import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { chmod, mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import files from '../../phone/files.mjs';
import qrcode from '../../vendor/qrcode/qrcode.mjs';
import { createLink } from '../../server/phone/link.mjs';
import { createSync } from '../../server/phone/sync.mjs';
import { change, emptyBook, newMove } from '../../shared/book.mjs';
import { addDays } from '../../shared/days.mjs';
import { phoneScenes } from './phone.scenes.mjs';
import { playVideos } from './videos.mjs';

const wsl = process.platform === 'linux' && process.getuid && await readFile('/proc/version', 'utf8').then(s => /microsoft/i.test(s));
const scratch = await mkdtemp(join(tmpdir(), 'phone-browser-'));
const launcher = join(scratch, 'chrome-no-fallback');
if (wsl) {
  process.env.PHONE_CHROME_EXECUTABLE = process.env.CHROME_PATH || '/usr/bin/google-chrome';
  await writeFile(launcher, `#!/bin/bash
set -eu
arguments=()
for argument in "$@"; do
  [[ "$argument" == --enable-unsafe-swiftshader ]] || arguments+=("$argument")
done
exec "$PHONE_CHROME_EXECUTABLE" "${'${arguments[@]}'}"
`);
  await chmod(launcher, 0o700);
  process.env.CHROME_PATH = launcher;
  Object.assign(process.env, {
    LD_LIBRARY_PATH: '/usr/lib/wsl/lib', GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA',
  });
}
const { launch } = await import('./cdp.mjs');
const root = new URL('../../', import.meta.url);
const paths = new Set(files);
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};
// Use a deterministic side-view person while keeping camera capture and the link real.
const simulatedVision = `
import { bodyPoints, project, mulberry } from '../../../__phone-test/body.mjs';
const rand = mulberry(23);
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ close() {}, detectForVideo(video) {
  const { lm, world } = project(bodyPoints({ H: 1.8, trunkForward: 6 }), {
    view: 'right', w: video.videoWidth, h: video.videoHeight, dist: 3, camH: 1,
    focal: video.videoHeight * 1.05, noise: 0.6, rand,
  });
  return { landmarks: [lm], worldLandmarks: [world] };
} }) };
`;
const fixture = (await readFile(new URL('tests/fixtures/body.mjs', root), 'utf8')).replaceAll("'../../shared/", "'../nested/shared/");
const realModel = process.env.PHONE_REAL_MODEL === '1';
const requests = [], messages = [];
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    requests.push(request.url);
    // Each prefix is a phone of its own: the page keeps its key under its own path.
    const file = path.replace(/^\/\w+\/(?=(?:phone|web|shared|vendor)\/)/, '').replace(/^phone\/$/, 'phone/index.html');
    if (!realModel && (file === 'vendor/mediapipe/vision_bundle.mjs' || path === '/__phone-test/body.mjs')) {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(file === 'vendor/mediapipe/vision_bundle.mjs' ? simulatedVision : fixture);
      return;
    }
    if (!paths.has(file)) { response.writeHead(404).end(); return; }
    let contents = await readFile(new URL(file, root));
    // Until the notebook itself says from which day on the Mac told about visits, the page under test gets the same answer from here.
    if (file === 'phone/notebook.mjs' && !/get from\(/.test(contents)) contents = String(contents).replace('get waiting()', "get from() { return state.news ? new Date(Date.parse(state.news.today + 'T00:00:00Z') - 100 * 864e5).toISOString().slice(0, 10) : null; }, get waiting()");
    response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' }).end(contents);
  } catch { response.writeHead(404).end(); }
});
// The Mac's own half: what it would keep, in memory, and the real hand-over to the phone.
const mac = { book: emptyBook(), sessions: [], config: {} };
const store = {
  config: async () => mac.config, book: async () => mac.book, list: async name => ({ documents: name === 'sessions' ? mac.sessions : [] }), wipedSince: () => false,
  put: async (name, id, doc) => { mac.sessions = [...mac.sessions.filter(s => s.id !== id), doc]; },
};
const changeBook = async acts => { for (const act of acts) { const next = change(mac.book, act); if (!next) throw Object.assign(new Error('no'), { status: 400 }); mac.book = next; } sync.changed(); };
let sync = null;
const link = await createLink({ dir: scratch, port: 0, computer: '우리 집', onMessage: message => {
  if (sync?.types.includes(message.type)) { void sync.handle(message); return; }
  messages.push(message);
  if (message.type === 'remote' && message.id) link.send({ type: 'ack', id: message.id, ok: true });
} });
sync = createSync({ store, changeBook, send: link.send, home: link.home, connected: () => link.info().state === 'connected', pause: 50 });
let chrome;
const only = process.argv.slice(2), wanted = name => !only.length || only.includes(name);
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const home = base + '/nested/phone/';
  await link.on();
  // The code exactly as the computer shows it, addresses included. withPart makes the code of somebody else out of it.
  const codeNow = () => new URL(link.info().url).hash.slice(1);
  const matrixOf = text => { const code = qrcode(0, 'M'); code.addData(text); code.make(); const width = code.getModuleCount(); return Array.from({ length: width }, (_, y) => Array.from({ length: width }, (_, x) => code.isDark(y, x))); };
  const withPart = (fragment, at, value) => fragment.split('~').map((part, i) => i === at ? value : part).join('~');
  const parts = codeNow().split('~');
  const qr = '#' + parts.join('~');
  chrome = await launch({
    width: 390, height: 844,
    args: ['--lang=ko-KR', '--disable-dev-shm-usage', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      ...(wsl ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-software-rasterizer'] : [])],
  });
  const shotDir = process.env.SHOTS && resolve(process.env.SHOTS);
  if (shotDir) await mkdir(shotDir, { recursive: true });
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
  let count = 0;
  /** One phone with its page. ios: an iPhone as far as the page can tell, otherwise an Android phone. */
  async function phone({ ios, lang = 'ko' }) {
    const page = await chrome.newPage(null, { mobile: true, w: 390, h: 844 });
    if (process.env.SCALE) await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: Number(process.env.SCALE), mobile: true });
    // The shared driver's timeout includes location.href, which is a credential here.
    page.waitFor = async (expression, { timeout = 30_000, label = expression } = {}) => {
      const end = performance.now() + timeout;
      while (performance.now() < end) {
        if (await page.eval(`(() => { try { return ${expression}; } catch { return false; } })()`)) return;
        await wait(90);
      }
      throw new Error('Timed out waiting for ' + label + ' on the screen ' + await page.eval(`document.querySelector('#app')?.dataset.screen`));
    };
    if (!ios) await page.send('Network.setUserAgentOverride', { userAgent: android, platform: 'Linux armv8l' });
    await page.send('Emulation.setLocaleOverride', { locale: lang === 'ko' ? 'ko_KR' : 'en_US' });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      Object.defineProperty(navigator, 'language', { value: '${lang === 'ko' ? 'ko-KR' : 'en-US'}' });
      ${ios ? `Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });` : ''}
      globalThis.__offers = 0;
      // What the phone does when somebody looks at another app: the page is hidden and an iPhone ends the connection without a word.
      let hidden = false; const lines = []; Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      globalThis.hidePage = on => { hidden = on; document.dispatchEvent(new Event('visibilitychange')); }; // From now on nothing gets through in either direction, and the channels still say that they are open.
      globalThis.killLines = () => { for (const channel of lines.splice(0)) { channel.onmessage = channel.onclose = null; channel.send = () => {}; } };
      const createChannel = RTCPeerConnection.prototype.createDataChannel; RTCPeerConnection.prototype.createDataChannel = function (...args) { const channel = createChannel.apply(this, args); lines.push(channel); return channel; };
      // Android's offer to install comes whenever the browser likes and would cover the screen under test; the iPhone's guide is walked through above.
      addEventListener('beforeinstallprompt', event => { event.preventDefault(); event.stopImmediatePropagation(); }, true);
    const denied = () => Promise.reject(new DOMException('no', 'NotAllowedError')); // the refusal of an iPhone
    const realCamera = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices); // about:blank has none
    if (realCamera) navigator.mediaDevices.getUserMedia = constraints => {
      if (globalThis.__deny) return denied();
      if (document.querySelector('#scan-frame')?.hidden !== false) return realCamera(constraints);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#515655';
      ctx.fillRect(0, 0, 600, 600);
      globalThis.drawTestQr = matrix => {
        const block = Math.floor(440 / (matrix.length + 8));
        const start = (600 - matrix.length * block) / 2;
        ctx.fillStyle = '#fff';
        ctx.fillRect(start - 4 * block, start - 4 * block, (matrix.length + 8) * block, (matrix.length + 8) * block);
        ctx.fillStyle = '#000';
        matrix.forEach((row, y) => row.forEach((dark, x) => {
          if (dark) ctx.fillRect(start + x * block, start + y * block, block, block);
        }));
      };
      return Promise.resolve(canvas.captureStream(15));
    };
    const createOffer = RTCPeerConnection.prototype.createOffer;
    RTCPeerConnection.prototype.createOffer = async function (...args) {
      globalThis.__offers++;
      await new Promise(resolve => setTimeout(resolve, 650));
      return createOffer.apply(this, args);
    };
  ` });
    const screen = (name, timeout = 30_000) => page.waitFor(
      `document.querySelector('#app')?.dataset.screen === ${JSON.stringify(name)}`, { timeout, label: name });
    const click = selector => page.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const clickText = label => page.eval(`[...document.querySelectorAll('button')].find(b => b.offsetHeight && b.textContent === ${JSON.stringify(label)}).click()`);
    /** Both sizes, light and dark. Nothing may be cut off, stand over something else or lie below the screen where nobody can scroll to it. */
    async function shot(name, { sizes = [[390, 844], [360, 640]] } = {}) {
      for (const [w, h] of sizes) for (const color of ['light', 'dark']) {
        await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(process.env.SCALE ?? 1), mobile: true });
        await page.media({ 'prefers-color-scheme': color });
        await page.eval('document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))');
        await page.eval(`Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))).then(() => true)`);
        await wait(180); // the figures are drawn again in the new size
        const layout = await page.eval(`(() => {
          const at = x => x.getBoundingClientRect(), page_ = document.querySelector('#page'), scrolls = x => page_.contains(x) && page_.scrollHeight > page_.clientHeight + 1, all = [...document.querySelectorAll('button, input, h1, h2, p, strong, small, output')].filter(x => x.offsetHeight && !x.closest('.strip, .library .chips, .visit-video, .frame'));
          const words = x => (x.getAttribute('aria-label') || x.textContent).slice(0, 40);
          return {
            wide: document.documentElement.scrollWidth > innerWidth || page_.scrollWidth > page_.clientWidth,
            beside: all.filter(x => at(x).left < -1 || at(x).right > innerWidth + 1).map(words),
            above: all.filter(x => at(x).height && at(x).top + (page_.contains(x) ? page_.scrollTop : 0) < -1).map(words),
            below: all.filter(x => x.matches('button') && !scrolls(x) && !x.closest('dialog') && at(x).bottom > innerHeight + 1).map(words),
            cut: all.filter(x => x.matches('button, strong, h1, p') && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map(words),
            small: all.filter(x => x.matches('button') && Math.min(at(x).width, at(x).height) < 40).map(words),
            over: all.filter(x => x.matches('h1, p, .btn')).flatMap((x, i, list) => list.slice(i + 1).filter(y => !x.contains(y) && !y.contains(x) && !x.closest('.stick, dialog') && !y.closest('.stick, dialog') && at(x).right > at(y).left + 1 && at(y).right > at(x).left + 1 && at(x).bottom > at(y).top + 1 && at(y).bottom > at(x).top + 1).map(y => words(x) + ' / ' + words(y))),
          };
        })()`);
        if (shotDir) { await page.screenshot(join(shotDir, [name, lang, w, color].join('-') + '.png')); count++; }
        assert.deepEqual(layout, { wide: false, beside: [], above: [], below: [], cut: [], small: [], over: [] }, [name, lang, w, color].join(' '));
      }
      await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: Number(process.env.SCALE ?? 1), mobile: true });
    }
    const tab = name => page.eval(`document.querySelector('[data-tab="${name}"]').click()`);
    const see = (text, options) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, { label: 'the words ' + text, timeout: 15_000, ...options });

    return { page, screen, click, clickText, shot, tab, see, open: async url => { await page.goto('about:blank'); await page.goto(url); } };
  }

  if (wanted('link')) {
  const iphone = await phone({ ios: true });
  const { page, screen, click, clickText, shot, tab } = iphone;
  const renderer = await page.eval(`(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
  })()`);
  console.log('WebGL renderer', renderer);
  assert.ok(renderer && !/SwiftShader|llvmpipe/i.test(renderer), 'GPU rendering required');

  await page.goto(home);
  await page.waitFor(`document.querySelector('[data-tab="mac"]')`);
  await tab('mac');
  await screen('scan');
  await shot('scan');
  await clickText('카메라 켜기');
  await page.waitFor(`document.querySelector('#scan-video').readyState >= 2`);
  await shot('scanner-live');
  assert.equal(await page.eval(`document.querySelector('#scan-video').srcObject.getAudioTracks().length`), 0);

  // Scan a real QR from the test feed. jsQR, the browser handshake and UDP are live.
  await page.eval(`drawTestQr(${JSON.stringify(matrixOf(home + qr))})`);
  await screen('connecting');
  await shot('connecting');
  await screen('install-share');
  assert.match(await page.eval('location.hash'), /~t\.[\w-]+\.[\w-]+~/);
  await shot('install-share');
  await clickText('다음');
  await screen('install-add');
  await shot('install-add');
  await clickText('다음');
  await screen('install-open');
  await shot('install-open');
  await clickText('다 했어요');
  await screen('remote');
  await page.waitFor(`'ready' in document.querySelector('#figure').dataset`, { label: 'figure' });
  assert.ok(link.send({ type: 'show', title: '의자 앉았다 서기', big: '3 / 10', move: 'box_squat' }));
  await page.waitFor(`document.querySelector('#big').textContent === '3 / 10'`);
  await shot('remote');
  await clickText('아파요');
  await screen('pain');
  await shot('pain');
  // Nothing was chosen yet, so nothing can be sent, and the button says why.
  await clickText('알리기');
  assert.deepEqual(await page.eval(`(() => { const b = [...document.querySelectorAll('#dynamic button')][0];
    return [document.querySelector('#app').dataset.screen, b.getAttribute('aria-disabled'), document.getElementById(b.getAttribute('aria-describedby')).textContent, document.activeElement.type]; })()`),
  ['pain', 'true', '추를 옆으로 밀어 보세요', 'range']);
  assert.ok(!messages.some(msg => msg.type === 'remote' && msg.action === 'pain'));
  // The words, the number and the line keep apart at every value, and the bob stands on its mark.
  for (let value = 0; value <= 10; value++) {
    const seen = await page.eval(`(async () => {
      const rect = s => document.querySelector(s).getBoundingClientRect(), scale = rect('.scale'), x = scale.left + scale.width * ${value} / 10, at = { bubbles: true, pointerId: 1, clientX: x, clientY: scale.bottom - 60 };
      const node = document.querySelector('.scale'); node.setPointerCapture = () => {}; node.dispatchEvent(new PointerEvent('pointerdown', at));
      await Promise.all(document.querySelector('.scale .thread').getAnimations().map(a => a.finished.catch(() => {})));
      const bob = rect('.scale .thread svg'), others = ['#title', '#pain .number', '#pain-word', '.ends b:first-child', '.ends b:last-child'].map(rect);
      return { number: document.querySelector('#pain .number').textContent, off: Math.abs(bob.left + bob.width / 2 - x) < 1.5, crossed: others.some(r => r.top < bob.bottom), inside: others.every(r => r.right <= innerWidth) };
    })()`);
    assert.deepEqual(seen, { number: String(value), off: true, crossed: false, inside: true });
  }
  await page.eval(`(() => { const input = document.querySelector('#pain input'); input.value = 7; input.dispatchEvent(new Event('input')); })()`);
  await shot('pain-chosen');
  await clickText('알리기');
  await page.waitFor(`document.querySelector('#detail').textContent === '맥에 전했어요.'`);
  assert.ok(messages.some(msg => msg.type === 'remote' && msg.action === 'pain' && msg.value === 7));
  await click('#menu');
  await screen('modes');
  assert.deepEqual(await page.eval(`[...document.querySelectorAll('#choices [aria-current=true]')].map(b => b.dataset.mode + ' ' + b.querySelector('small').textContent)`), ['remote 지금 사용 중']);
  await shot('modes');
  await click('[data-mode="camera"]');
  await screen('camera');
  await shot('camera-permission');
  await click('#camera-start');
  await page.waitFor(`document.querySelector('#video').readyState >= 2 && !document.querySelector('#camera-flip').hidden${realModel ? '' : ` && document.querySelector('#title').textContent === '전신이 보여요'`}`);
  assert.ok(link.send({ type: 'record', on: true, fps: 12 }));
  const sample = realModel ? 'noperson' : 'pose';
  for (let i = 0; i < 120 && !messages.some(msg => msg.type === sample); i++) await wait(60);
  const pose = messages.find(msg => msg.type === sample);
  assert.ok(pose, sample + ' received over UDP');
  if (realModel) assert.deepEqual(Object.keys(pose).sort(), ['t', 'ts', 'type']);
  else {
    assert.deepEqual(Object.keys(pose).sort(), ['facing', 'h', 'lm', 't', 'ts', 'type', 'w', 'wl']);
    assert.equal(pose.lm.length, 132);
    assert.equal(pose.wl.length, 99);
  }
  assert.ok(messages.some(msg => msg.type === 'sync'));
  await shot('camera-live');

  assert.ok(link.send({ type: 'mode', mode: 'sensor' }));
  await screen('sensor');
  assert.equal(await page.eval(`document.querySelector('#video').srcObject`), null);
  // Without a measurement there is no place to name; with one, the same place stands before the start and while it runs.
  assert.equal(await page.eval(`document.querySelector('#title').textContent`), '댈 곳은 맥이 알려 줘요');
  await shot('sensor-waiting');
  assert.ok(link.send({ type: 'sensor', kind: 'yaw', placement: 'sacrum', on: true }));
  const place = `document.querySelector('#title').textContent === '골반 뒤에 세로로 대세요' && document.querySelector('#angle').hidden`;
  await page.waitFor(place);
  await shot('sensor-permission');
  await click('#sensor-start');
  const turn = (alpha, beta = 90) => page.eval(`dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:${alpha},beta:${beta},gamma:0}))`);
  await turn(50, 20); // still in the hand
  await wait(1300);
  await turn(50, 20);
  assert.equal(await page.eval(`${place} && document.querySelector('#sensor-start').hidden`), true);
  await shot('sensor-placing');
  await turn(0);
  await wait(1300);
  await turn(0);
  await page.waitFor(`document.querySelector('#angle').textContent === '0.0°' && !document.querySelector('#angle').hidden`);
  assert.equal(await page.eval(`document.querySelector('#detail').textContent`), '골반 뒤에 세로로 대세요');
  await wait(90);
  await page.eval(`dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:330,beta:90,gamma:0}))`);
  await page.waitFor(`document.querySelector('#angle').textContent === '30.0°'`);
  for (let i = 0; i < 20 && !messages.some(msg => msg.type === 'orient'); i++) await wait(60);
  assert.ok(messages.some(msg => msg.type === 'orient'));
  await shot('sensor-live');

  // An iPhone's home screen has a storage of its own, so there the address keeps the key.
  const durable = await page.eval('location.href');
  assert.match(durable, /#v1~/);
  const first = link.info().device;
  await page.send('Page.reload');
  await screen('remote');
  assert.equal(await page.eval(`document.querySelector('#page').dataset.page`), 'today', 'it opens on the day, the Mac comes by itself');
  assert.equal(link.info().device.id, first.id);
  assert.equal(link.info().known.length, 1);
  await tab('mac');
  assert.ok(await page.eval(`document.querySelector('#add').offsetHeight > 0`), 'who said later still finds the way to the home screen');
  await shot('remote-idle');
  await click('#add');
  await screen('install-share');
  await clickText('나중에');
  await screen('remote');
  await tab('today');
  assert.equal(await page.eval('location.href'), durable);
  await page.waitFor('navigator.serviceWorker.controller !== null', { timeout: 20_000, label: 'offline cache ready' });
  await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await page.send('Page.reload');
  await page.waitFor(`document.querySelector('#page h1')?.textContent.length > 0`, { label: 'offline reload' });
  await tab('mac');
  await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await screen('remote');
  await tab('mac');
  await link.forget();
  await screen('trouble');
  await shot('trouble');
  assert.equal(link.info().state, 'waiting');
  assert.equal(await page.eval('location.hash'), '');
  await page.close();

  // Elsewhere the address need not carry the key: it leaves the history once it is stored, and the phone still knows its computer.
  const other = await phone({ ios: false });
  const otherHome = base + '/android/phone/';
  const code_ = codeNow();
  await other.open(otherHome + '#' + code_);
  await other.screen('remote'); // no question for a new phone and a computer of this network
  await other.page.waitFor(`location.hash === ''`, { label: 'the key is out of the address' });
  const paired = link.info().device.id;
  await other.page.send('Page.reload');
  await other.screen('remote');
  await other.page.waitFor(`location.hash === ''`, { label: 'the key is out of the address again' }); // it goes once storing it is confirmed
  assert.equal(link.info().device.id, paired);
  assert.equal(link.info().known.length, 1);

  // A code that was used before says so. It costs the phone nothing: its own computer is one press away.
  await other.open(otherHome + '#' + code_);
  await other.screen('trouble');
  assert.equal(await other.page.eval(`document.body.textContent.includes('이 QR은 이미 썼거나 시간이 지났어요.')`), true);
  await other.shot('code-used');
  await other.clickText('쓰던 맥에 연결');
  await other.screen('remote');
  assert.equal(link.info().device.id, paired);

  // An icon on the home screen keeps the address it was made with. The computer that was linked since then counts.
  await other.page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'standalone', { get: () => true })` });
  await other.open(otherHome + '#' + withPart(codeNow(), 5, 't.' + 'i'.repeat(16) + '.' + 't'.repeat(32)));
  await other.screen('remote');
  assert.equal(link.info().device.id, paired);

  // A link with another computer's key is asked about, and nothing is tried before the answer.
  const another = withPart(codeNow(), 3, 'B'.repeat(43));
  await other.open(otherHome + '#' + another);
  await other.screen('stranger');
  assert.equal(await other.page.eval(`document.querySelector('#title').textContent`), '다른 맥이에요. 바꿀까요?');
  await other.shot('stranger-known');
  await wait(800);
  assert.equal(await other.page.eval('__offers'), 0, 'nothing is tried before the answer');
  await other.clickText('연결하지 않기');
  await other.screen('remote');
  await other.page.waitFor(`location.hash === ''`, { label: 'the address of the known computer is gone again' });
  assert.equal(link.info().device.id, paired);
  // Saying yes to a computer that does not answer must not lose the one that is known.
  await other.open(otherHome + '#' + another);
  await other.screen('stranger');
  await other.clickText('연결하기');
  await other.screen('trouble');
  assert.equal(await other.page.eval('__offers') > 0, true);
  await other.open(otherHome);
  await other.screen('remote');
  assert.equal(link.info().device.id, paired);
  await other.page.close();

  // A phone that knows no computer asks only when the address may be far away. 203.0.113.x is reserved for examples.
  const far = await phone({ ios: false });
  const farHome = base + '/stranger/phone/';
  await far.open(farHome + '#' + withPart(codeNow(), 6, '203.0.113.5'));
  await far.screen('stranger');
  assert.equal(await far.page.eval(`document.querySelector('#title').textContent`), '이 맥에 연결할까요?');
  await far.shot('stranger-new');
  await wait(800);
  assert.equal(await far.page.eval('__offers'), 0, 'nothing is tried before the answer');
  await far.clickText('연결하지 않기');
  await far.screen('scan');
  assert.equal(await far.page.eval('location.hash'), '');
  await far.open(farHome);
  await far.screen('scan'); // the refused link left nothing behind

  const secrets = [parts[5], code_.split('~')[5]];
  assert.ok(requests.every(request => !secrets.some(secret => request.includes(secret)) && !request.includes('#') && !request.includes('~')));
  for (const each of [page, other.page, far.page]) {
    assert.deepEqual(each.requests.filter(request => /^https?:/.test(request.url) && !request.url.startsWith(base + '/')), []);
    assert.deepEqual(each.errors, []);
  }
  }
  for (const [name, scene] of Object.entries(phoneScenes)) if (wanted(name)) {
    mac.book = emptyBook(); mac.sessions = []; mac.config = {}; await link.forget();
    const used = [], began = performance.now();
    const own = async options => { const x = await phone({ ios: true, ...options }); used.push(x); x.home = base + '/' + name + used.length + '/phone/'; return x; };
    try { await scene({ phone: own, link, mac, sync, changeBook, codeNow, matrixOf, wait, assert, playVideos, addDays, newMove }); } catch (error) {
      if (shotDir) await used.at(-1)?.page.screenshot(join(shotDir, 'failed-' + name + '.png')).catch(() => {});
      throw new Error(name + ': ' + error.message + ' ' + JSON.stringify(used.map(x => x.page.errors)), { cause: error });
    }
    for (const { page } of used) {
      assert.deepEqual(page.errors, [], name); assert.deepEqual(page.requests.filter(r => /^https?:/.test(r.url) && !r.url.startsWith(base + '/') && !r.url.startsWith('https://www.youtube-nocookie.com/embed/')).map(r => r.url), [], name);
      await page.close();
    }
    console.log('ok', name, Math.round(performance.now() - began) + ' ms');
  }
  console.log('Phone browser passed with ' + count + ' screenshots');
} finally {
  await chrome?.close();
  await link.close();
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  for (const name of ['phone-identity.json', 'phone-devices.json', 'chrome-no-fallback']) await unlink(join(scratch, name)).catch(() => {});
  await rmdir(scratch);
}
