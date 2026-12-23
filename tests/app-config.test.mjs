import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outliveWindow, watchCover, webPreferences } from '../app/window.mjs';
import { fuseSettings } from '../app/fuses.mjs';
import { allowPermission, authorizedFrame } from '../app/permissions.mjs';
import { debuggingAllowed, launchAllowed, origin, scheme } from '../app/protocol.mjs';
import { headers } from '../server/static.mjs';
import { checkForUpdate } from '../app/updates.mjs';
import { readFile } from 'node:fs/promises';
import { version as served } from '../server/config.mjs';
import { createSession } from '../web/js/session.js';

test('window preferences and fuses explicitly set Electron trust boundaries', () => {
  const options = webPreferences(true, '2.0.0');
  assert.deepEqual(
    Object.fromEntries(['contextIsolation', 'sandbox', 'nodeIntegration', 'webSecurity', 'webviewTag', 'backgroundThrottling', 'devTools'].map(key => [key, options[key]])),
    { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false, backgroundThrottling: false, devTools: false },
  );
  assert.deepEqual(fuseSettings, {
    RunAsNode: false, EnableCookieEncryption: false, EnableNodeOptionsEnvironmentVariable: false,
    EnableNodeCliInspectArguments: false, EnableEmbeddedAsarIntegrityValidation: true, OnlyLoadAppFromAsar: true,
    LoadBrowserProcessSpecificV8Snapshot: false, GrantFileProtocolExtraPrivileges: false, WasmTrapHandlers: true,
  });
  assert.deepEqual(scheme.privileges, { secure: true, standard: true, stream: true, codeCache: true, supportFetchAPI: true });
  const cmd = { hasSwitch: flag => flag === 'remote-debugging-port' };
  assert.equal(debuggingAllowed({ packaged: true, selfTest: true, commandLine: cmd }), false);
  assert.equal(debuggingAllowed({ packaged: false, selfTest: true, commandLine: cmd }), true);
  assert.equal(debuggingAllowed({ packaged: false, selfTest: false, commandLine: cmd }), false);
});

test('the installed app takes no switches: another program could borrow its camera permission with them', () => {
  const run = (...args) => launchAllowed({ packaged: true, argv: ['/Applications/Juchu.app/Contents/MacOS/Juchu', ...args] });
  assert.equal(run(), true);
  assert.equal(run('--self-test', '-psn_0_1234', '-NSQuitAlwaysKeepsWindows', 'NO'), true);
  for (const arg of ['--inspect', '--load-extension=/tmp/x', '--use-file-for-fake-video-capture=/tmp/x', '--remote-debugging-port=1', '-r']) assert.equal(run(arg), false, arg);
  assert.equal(launchAllowed({ packaged: false, argv: ['electron', '--inspect', '.'] }), true);
});

test('the page hears once that nobody can see the window, and once that it is back', () => {
  const window = new EventEmitter(), powerMonitor = new EventEmitter(), heard = [];
  watchCover({ window, powerMonitor, tell: covered => heard.push(covered) });
  window.emit('minimize');
  powerMonitor.emit('lock-screen');
  powerMonitor.emit('unlock-screen');
  assert.deepEqual(heard, [true], 'unlocked, but still minimized');
  window.emit('restore');
  powerMonitor.emit('suspend');
  powerMonitor.emit('lock-screen');
  powerMonitor.emit('resume');
  assert.deepEqual(heard, [true, false, true], 'awake, but still locked');
  window.emit('focus');
  window.emit('hide');
  window.emit('show');
  assert.deepEqual(heard, [true, false, true, false, true, false]);
});

test('while a model comes in the app outlives its window, stays awake on mains power, and ends by itself', async () => {
  const app = Object.assign(new EventEmitter(), { quits: 0, quit() { this.quits++; } }), powerMonitor = { battery: true, isOnBatteryPower() { return this.battery; } }, blockers = new Set();
  const powerSaveBlocker = { start: kind => { blockers.add(kind); return 0; }, stop: () => blockers.clear() };
  const contents = Object.assign(new EventEmitter(), { visiting: false, crashed: false, left: 0, isCrashed() { return this.crashed; },
    async executeJavaScript(source) { if (source.includes('visiting')) return this.visiting; this.left++; this.visiting = false; return true; } });
  const window = Object.assign(new EventEmitter(), { webContents: contents, visible: true, full: false, isDestroyed: () => false, isMinimized: () => false, isFullScreen() { return this.full; }, setFullScreen(on) { this.full = on; },
    hide() { this.visible = false; }, show() { this.visible = true; }, focus() {} });
  const state = { going: false, moving: false }, answers = []; let tick;
  outliveWindow({ app, window, ask: async () => answers.shift(), powerMonitor, powerSaveBlocker, loading: () => state, every: run => { tick = run; } });
  const close = async () => { let held = false; window.emit('close', { preventDefault() { held = true; } }); await new Promise(done => { setImmediate(done); }); return held; };
  assert.equal(await close(), false, 'nothing to wait for: the window closes');
  Object.assign(state, { going: true, moving: true }); tick(); assert.equal(blockers.size, 0, 'on battery it may fall asleep');
  powerMonitor.battery = false; tick(); assert.deepEqual([...blockers], ['prevent-app-suspension']);
  assert.equal(await close(), true); assert.equal(window.visible, false); tick(); assert.equal(app.quits, 0);
  app.emit('activate'); assert.equal(window.visible, true);
  window.full = true; assert.equal(await close(), true); assert.equal(window.visible, true, 'first out of full screen'); window.emit('leave-full-screen'); assert.equal(window.visible, false);
  state.moving = false; tick(); assert.equal(blockers.size, 0, 'waiting for a line needs nobody awake'); assert.equal(app.quits, 0);
  state.going = false; tick(); assert.equal(app.quits, 1, 'done: no app is left without a window');
  app.emit('activate'); Object.assign(state, { going: true, moving: true }); contents.visiting = true;
  answers.push(false); assert.equal(await close(), true); assert.equal(window.visible, true, 'a visit is asked about, and goes on'); assert.equal(contents.left, 0);
  answers.push(true); assert.equal(await close(), true); assert.equal(window.visible, false, 'or it ends, and the model still comes in'); assert.equal(contents.left, 1);
  app.emit('activate'); contents.visiting = contents.crashed = true; assert.equal(await close(), true); assert.equal(window.visible, false, 'a page that is gone cannot answer'); contents.crashed = contents.visiting = false;
  app.emit('before-quit'); assert.equal(await close(), false, 'who quits means it');
  contents.emit('will-prevent-unload'); assert.equal(await close(), true, 'unless the visit was kept after all');
});

test('IPC and permissions are limited to the local main frame', () => {
  const frame = { url: origin + '/', origin };
  const contents = { getURL: () => frame.url, mainFrame: frame };
  assert.equal(allowPermission('media', contents, origin, { mediaTypes: ['video'] }), true);
  assert.equal(allowPermission('media', contents, origin, { mediaTypes: ['video', 'audio'] }), false, 'nothing here listens');
  assert.equal(allowPermission('media', contents, origin, { mediaType: 'audio' }), false);
  assert.equal(allowPermission('media', contents, origin + '.example', {}), false);
  assert.equal(allowPermission('media', contents, origin, { isMainFrame: false }), false);
  assert.equal(allowPermission('notifications', contents, origin, {}), false);
  assert.equal(allowPermission('media', null, origin, {}), false);
  assert.equal(authorizedFrame({ sender: contents, senderFrame: frame }, { webContents: contents }), true);
  assert.equal(authorizedFrame({ sender: contents, senderFrame: { ...frame } }, { webContents: contents }), false);
});

test('all responses isolate the renderer and disallow external connections', () => {
  const csp = headers['Content-Security-Policy'];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self';/);
  assert.match(csp, /font-src 'self';/);
  assert.match(csp, /worker-src 'self';/);
  assert.doesNotMatch(csp, /unsafe-inline|https?:/);
  assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(headers['Cross-Origin-Embedder-Policy'], 'require-corp');
  assert.match(headers['Permissions-Policy'], /camera=\(self\), microphone=\(\)/);
});

test('a requested update sends generic headers and returns only the release version', async () => {
  const check = await checkForUpdate(async (url, options) => {
    assert.equal(new URL(url).hostname, 'api.github.com');
    assert.equal(new URL(url).search, '');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['User-Agent'], 'DesktopClient/1.0');
    return Response.json({ tag_name: 'v2.1.7', assets: [{ url: 'https://example.invalid/' }] });
  });
  assert.deepEqual(check, { version: '2.1.7' });
});

test('the package, the server and the records a visit writes name one version', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(served, version, 'server/config.mjs');
  // A record that names no version gets the server's (server/app.mjs).
  assert.equal(createSession({ kind: 'free' }).doc.app.version ?? version, version, 'web/js/session.js');
});
