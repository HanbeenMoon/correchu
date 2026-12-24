import assert from 'node:assert/strict';
import { app, BrowserWindow, powerMonitor, powerSaveBlocker } from 'electron';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { origin, isAppURL } from './protocol.mjs';
import { allowPermission } from './permissions.mjs';
import { outliveWindow } from './window.mjs';

export async function selfTest({ window, extended, answer }) {
  await window.loadURL(origin + '/');
  const page = window.webContents;
  const run = source => page.executeJavaScript(source, true);
  assert.equal(window.isVisible(), false);
  assert.equal(await run('location.origin'), origin);
  assert.equal(await run('isSecureContext && crossOriginIsolated'), true);
  assert.equal(await run("Boolean(document.querySelector('main'))"), true);
  assert.equal(await run('typeof window.shell.version'), 'string');
  assert.equal(await run("typeof require"), 'undefined');
  assert.equal(await run("navigator.permissions.query({ name: 'clipboard-write' }).then(answer => answer.state)"), 'granted', 'a card can be copied');
  assert.equal(await run("window.shell.saveCard(new Uint8Array(64)).then(() => 'taken', error => /not a picture/.test(error.message))"), true);
  assert.equal(await run('typeof window.shell.shareCard'), process.platform === 'darwin' ? 'function' : 'undefined');
  assert.ok(await run(`(async () => {
    const src = '/vendor/mediapipe/wasm/vision_wasm_internal.wasm';
    const res = await fetch(src);
    if (res.headers.get('content-type') !== 'application/wasm') return false;
    await WebAssembly.compileStreaming(res);
    return true;
  })()`));
  console.log('Custom protocol and WebAssembly passed.');
  assert.equal(await run(`(async () => {
    const response = await fetch('/api/events', { signal: AbortSignal.timeout(5000) });
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let initial = '';
    try {
      while (!initial.includes('"beat"')) {
        const { value, done } = await reader.read();
        if (done) return false;
        initial += decoder.decode(value, { stream: true });
      }
      return ['phone', 'models', 'talk', 'book', 'beat'].every(channel => initial.includes('"ch":"' + channel + '"'));
    } finally { void reader.cancel(); }
  })()`), true);
  console.log('Events and session storage passed.');
  assert.equal(await run(`(async () => {
    const path = '/api/sessions/test';
    const doc = { schema: 1, id: 'test', date: '2026-01-01', startedAt: 1 };
    const response = await fetch(path, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
    return response.ok && (await (await fetch(path)).json()).id === doc.id;
  })()`), true);

  if (extended) {
    assert.equal(await run(`(async () => {
      const media = await navigator.mediaDevices.getUserMedia({ video: true });
      const tracks = media.getTracks();
      tracks.forEach(track => track.stop());
      return tracks.map(track => track.kind).sort().join(',');
    })()`), 'video');
    assert.equal(await run("navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'heard', error => error.name)"), 'NotAllowedError');
    console.log('Fake camera passed, the microphone stays shut.');
    assert.equal(await run("window.open('https://example.invalid/') === null"), true);
    assert.equal(BrowserWindow.getAllWindows().length, 1);
    const navigation = new Promise(resolve => {
      for (const name of ['will-frame-navigate', 'will-navigate']) {
        page.once(name, event => { if (event.defaultPrevented) resolve(true); });
      }
    });
    await run("setTimeout(() => { location.href = 'https://example.invalid/'; }, 0); void 0");
    assert.equal(await Promise.race([navigation, delay(5000, false, { ref: false })]), true, 'foreign navigation must be blocked');
    assert.equal(isAppURL(page.getURL()), true);
    assert.equal(allowPermission('media', page, 'https://example.invalid', { mediaTypes: ['video'] }), false);
    const loading = { going: true, moving: true };
    let look;
    outliveWindow({ app, window, ask: async () => answer.leave, powerMonitor, powerSaveBlocker, loading: () => loading, every: run => { look = run; } });
    look();
    window.close();
    await delay(300);
    assert.equal(window.isDestroyed(), false, 'a model that is coming in outlives the window');
    assert.equal(await run("fetch('/api/time').then(answer => answer.status)"), 200);
    const visiting = await run("const real = globalThis.visiting; globalThis.visiting = () => location.hash === '#/run'; history.replaceState(null, '', '#/run'); typeof real");
    assert.equal(visiting, 'function', 'the page says whether a visit is going on');
    for (const leave of [false, true]) {
      answer.leave = leave;
      window.close();
      await delay(300);
      assert.equal(window.isDestroyed(), false, 'and a visit does not change that');
      assert.equal(await run("location.hash === '#/run'"), !leave, 'the visit ends only when the person says so');
    }
    answer.leave = false;
    Object.assign(loading, { going: false, moving: false });
    console.log('Closing during a download passed.');
    await run("addEventListener('beforeunload', event => event.preventDefault()); void 0");
    for (const end of [() => app.quit(), () => window.close()]) {
      end();
      await delay(300);
      assert.equal(window.isDestroyed(), false, 'a visit is not cut off without a question');
      assert.equal(await run("fetch('/api/time').then(answer => answer.status)"), 200, 'and its server goes on');
    }
    answer.leave = true; // the end of this test: the window goes, then the server, then the app
  }
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await promisify(execFile)('/usr/sbin/lsof', ['-nP', '-a', '-p', String(process.pid), '-iTCP', '-sTCP:LISTEN']);
      assert.equal(stdout.trim(), '', 'the app owns a listening TCP socket');
    } catch (error) {
      if (error.code !== 1 || error.stdout || error.stderr) throw error;
    }
  }
}

/** The app on samples: it says so, has no camera and no phone, and plays itself to the end. */
export async function demoTest(window) {
  const run = source => window.webContents.executeJavaScript(source, true);
  const until = async (source, name) => {
    for (const end = Date.now() + 40_000; !await run(source); await delay(50)) assert.ok(Date.now() < end, name);
  };
  await until("Boolean(document.querySelector('.demo-go') && document.querySelector('h1'))", 'the first page');
  assert.equal(window.isVisible(), true);
  assert.equal(await run("document.querySelector('.demo-word').innerText"), '샘플');
  assert.equal(await run("navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'open', error => error.name)"), 'NotAllowedError');
  assert.equal(await run('window.shell.askCamera()'), false);
  assert.equal(await run("fetch('/api/phone').then(answer => answer.json()).then(phone => phone.state)"), 'off');
  const before = await run("fetch('/api/book').then(answer => answer.json()).then(book => book.moves.length)");
  await run("document.querySelector('.demo-go').click()");
  await until("!document.querySelector('.demo-go').hidden", 'the end of the demo');
  assert.equal(await run('location.hash'), '#/plan');
  assert.equal(await run("fetch('/api/book').then(answer => answer.json()).then(book => book.moves.length)"), before + 1);
}
