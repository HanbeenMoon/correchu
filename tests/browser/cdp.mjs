// Minimal Chrome driver over the DevTools protocol, so browser tests need no npm package.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

/** A test that is stopped from outside takes its browsers with it. */
const running = new Set();
process.on('exit', () => { for (const proc of running) proc.kill('SIGKILL'); });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

export const chromePath = () => CANDIDATES.find((p) => existsSync(p)) ?? null;

export async function launch({ args = [], fakeVideo = null, fakeDevices = 1, denyCamera = false, width = 1512, height = 860 } = {}) {
  const bin = chromePath();
  if (!bin) throw new Error('Chrome not found');
  const profile = await mkdtemp(join(tmpdir(), 'lab-chrome-'));
  const flags = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-component-update', '--disable-sync', '--use-mock-keychain', '--password-store=basic', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--enable-unsafe-swiftshader', `--window-size=${width},${height}`,
    ...(denyCamera ? ['--deny-permission-prompts'] : ['--use-fake-ui-for-media-stream', `--use-fake-device-for-media-stream=device-count=${fakeDevices}`]),
    ...(fakeVideo ? [`--use-file-for-fake-video-capture=${fakeVideo}`] : []),
    ...args, 'about:blank',
  ];
  const proc = spawn(bin, flags, { stdio: ['ignore', 'ignore', 'pipe'] });
  running.add(proc); proc.once('exit', () => running.delete(proc));
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${buf.slice(-400)}`)), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => reject(new Error(`Chrome exited ${code}: ${buf.slice(-400)}`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('DevTools socket failed')); });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(`${m.error.message} ${m.error.data ?? ''}`)) : resolve(m.result);
    } else for (const l of listeners) l(m);
  };
  // A Chrome that is gone answers nothing any more, not even that it closes: whoever still waits is told, or the test would stand still for ever.
  ws.onclose = () => { for (const x of pending.values()) x.reject(new Error('Chrome is gone')); pending.clear(); };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (ws.readyState !== 1) { reject(new Error('Chrome is gone')); return; }
    const n = ++id, late = setTimeout(() => { pending.delete(n); reject(new Error(`Chrome did not answer ${method} for two minutes`)); }, 120000), done = (fn) => (x) => { clearTimeout(late); fn(x); };
    pending.set(n, { resolve: done(resolve), reject: done(reject) });
    ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });

  /** A Korean voice that says nothing: it takes as long as speech, keeps the words in __spoken, and is the same on every machine.
   *  Chrome on a Mac has the real voices even without a window, so a test could talk out loud there. */
  const VOICE = `(() => {
    const voice = { name: 'Yuna', lang: 'ko-KR', localService: true, default: true, voiceURI: 'test' }, spoken = globalThis.__spoken = [];
    let queue = [], now = null, timer = 0;
    const next = () => { now = queue.shift() ?? null; if (now) timer = setTimeout((u) => { now = null; next(); u.onend?.(new Event('end')); }, 250 + now.text.length * 140, now); };
    const speechSynthesis = { getVoices: () => [voice], get speaking() { return Boolean(now); }, get pending() { return queue.length > 0; }, paused: false,
      speak(u) { spoken.push({ at: Math.round(performance.now()), text: u.text }); queue.push(u); if (!now) next(); },
      cancel() { const left = [now, ...queue].filter(Boolean); queue = []; now = null; clearTimeout(timer); for (const u of left) u.onerror?.(new Event('error')); },
      pause() {}, resume() {}, addEventListener() {}, removeEventListener() {} };
    for (const [name, value] of Object.entries({ speechSynthesis, SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } } })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  })()`;

  async function newPage(url, { mobile = false, w = width, h = height } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = { logs: [], errors: [], requests: [], sessionId };
    const s = (method, params) => send(method, params, sessionId);
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.consoleAPICalled') page.logs.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
      if (m.method === 'Runtime.exceptionThrown') page.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded') page.logs.push(`${m.params.entry.level}: ${m.params.entry.text}`);
      if (m.method === 'Network.requestWillBeSent') page.requests.push({ id: m.params.requestId, url: m.params.request.url, method: m.params.request.method });
      if (m.method === 'Network.loadingFailed') {
        const r = page.requests.find((q) => q.id === m.params.requestId);
        if (r) r.failed = m.params.blockedReason ?? m.params.errorText;
      }
      if (m.method === 'Network.responseReceived') {
        const r = page.requests.find((q) => q.id === m.params.requestId);
        if (r) r.status = m.params.response.status;
      }
    });
    await Promise.all([s('Runtime.enable'), s('Page.enable'), s('Network.enable'), s('Log.enable')]);
    await s('Page.addScriptToEvaluateOnNewDocument', { source: VOICE });
    await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    page.send = s;
    page.onEvent = (method, fn) => { listeners.add((m) => { if (m.sessionId === sessionId && m.method === method) fn(m.params); }); };
    page.close = () => send('Target.closeTarget', { targetId });
    page.goto = async (u) => { await s('Page.navigate', { url: u }); };
    page.eval = async (expression, { timeout = 60000 } = {}) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true, timeout });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return 'unserializableValue' in r.result ? Number(r.result.unserializableValue) : r.result.value; // NaN, Infinity and -0 come as words
    };
    page.waitFor = async (expression, { timeout = 15000, every = 120, label = expression } = {}) => {
      const end = Date.now() + timeout;
      for (;;) {
        const v = await page.eval(`(() => { try { return ${expression} } catch { return null } })()`);
        if (v) return v;
        if (Date.now() > end) throw new Error(`timed out waiting for: ${label}; the page at ${await page.eval('location.href')} says: ${await page.eval('(document.body?.innerText ?? "").replace(/\\s+/g, " ").slice(0, 300)')}; errors: ${JSON.stringify(page.errors)}`);
        await new Promise((r) => setTimeout(r, every));
      }
    };
    page.key = async (key, code = key, keyCode = 0) => {
      const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined; // with its text, Enter also presses the button that has the focus, as on a keyboard
      await s('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    };
    // The same everywhere until a test asks for something else: GitHub's Macs, for one, are set to less motion.
    const looks = { 'prefers-reduced-motion': 'no-preference' };
    page.media = (more = {}) => s('Emulation.setEmulatedMedia', { features: Object.entries(Object.assign(looks, more)).map(([name, value]) => ({ name, value })) });
    await page.media();
    page.size = (width, height) => s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    page.screenshot = async (path, { full = false } = {}) => {
      const { writeFile } = await import('node:fs/promises');
      const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
      await writeFile(path, Buffer.from(data, 'base64'));
      return path;
    };
    if (url) await page.goto(url);
    return page;
  }

  async function close() {
    try { await send('Browser.close'); } catch { /* already gone */ }
    await new Promise((r) => { if (proc.exitCode !== null) r(); else { proc.once('exit', r); setTimeout(() => { proc.kill('SIGKILL'); r(); }, 3000); } });
    proc.stderr.destroy(); // on a Mac, Chrome wakes Google's updater, which keeps this pipe for minutes and with it the finished test
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { newPage, close, send };
}
