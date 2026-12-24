import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeBeforeEnd, outliveWindow, watchCover, webPreferences } from '../app/window.mjs';
import { fuseSettings } from '../app/fuses.mjs';
import { createPlayerGate } from '../app/player.mjs';
import { appReferer } from '../shared/source.mjs';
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
  const run = (...args) => launchAllowed({ packaged: true, argv: ['/Applications/Correchu.app/Contents/MacOS/Correchu', ...args] });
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
  assert.equal(allowPermission('clipboard-read', contents, origin, {}), true, 'the button that pastes a link'); assert.equal(allowPermission('clipboard-read', contents, 'https://www.youtube-nocookie.com', {}), false, 'not for the player'); assert.equal(allowPermission('clipboard-read', contents, origin, { isMainFrame: false }), false);
  const copying = (...more) => allowPermission('clipboard-sanitized-write', contents, ...more);
  assert.deepEqual([copying(origin, {}), copying(undefined, { isMainFrame: true, requestingUrl: origin + '/' }), copying('https://www.youtube-nocookie.com', {}), copying(origin, { isMainFrame: false })], [true, true, false, false], 'the button that copies a card');
  assert.equal(allowPermission('media', null, origin, {}), false);
  assert.equal(authorizedFrame({ sender: contents, senderFrame: frame }, { webContents: contents }), true);
  assert.equal(authorizedFrame({ sender: contents, senderFrame: { ...frame } }, { webContents: contents }), false);
});

test('the network opens for the frame of the player alone, and only while there is one', async () => {
  const calls = [], heard = {}, opened = [];
  const session = { setProxy: async ({ mode }) => { calls.push(mode); }, closeAllConnections: async () => { calls.push('closed'); }, clearCache: async () => { calls.push('forgotten'); },
    webRequest: { onBeforeSendHeaders(filter, listener) { Object.assign(heard, { filter, listener }); } } };
  const gate = createPlayerGate(session, url => opened.push(url));
  const main = { url: origin + '/', parent: null }, player = 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?enablejsapi=1', frame = { url: '', parent: main };
  const inside = { url: player, parent: main }, deeper = { url: 'https://example.invalid/ad', parent: inside }, stranger = { url: 'https://example.invalid/', parent: main };
  await gate.attach(); assert.deepEqual(calls, ['fixed_servers']);
  const ask = (frame, url, resourceType = 'subFrame') => gate.request({ frame, url, resourceType });
  assert.equal(ask(frame, player), false, 'nothing is shown yet');
  assert.equal(await gate.set('yes'), false); assert.equal(await gate.set(true), true); assert.equal(calls.at(-1), 'system');
  assert.equal(ask(frame, player), true); assert.equal(ask(inside, 'https://i.ytimg.com/vi/x/0.jpg', 'image'), true); assert.equal(ask(deeper, 'https://example.invalid/x.js', 'script'), true); assert.equal(ask(deeper, 'https://example.invalid/ad'), true);
  assert.equal(ask(frame, 'https://www.youtube.com/'), false); assert.equal(ask(stranger, 'https://i.ytimg.com/vi/x/0.jpg', 'image'), false);
  assert.equal(ask(main, 'https://i.ytimg.com/vi/x/0.jpg', 'image'), false, 'the page itself never'); assert.equal(ask(main, player, 'xhr'), false); assert.equal(ask(null, 'https://i.ytimg.com/', 'xhr'), false, 'nor a worker');
  assert.equal(gate.navigation({ frame: main, url: player }), false, 'the window never leaves the app'); assert.equal(gate.navigation({ frame: inside, url: player }), true); assert.equal(gate.navigation({ frame: inside, url: 'https://www.youtube.com/' }), false);
  let sent; heard.listener({ resourceType: 'subFrame', requestHeaders: { Accept: '*/*' } }, answer => { sent = answer.requestHeaders; });
  assert.deepEqual(sent, { Accept: '*/*', Referer: appReferer() }); assert.deepEqual(heard.filter.urls, ['https://www.youtube-nocookie.com/embed/*']);
  gate.window('https://www.youtube.com/watch?v=aqz-KE-bpKQ'); gate.window('https://example.invalid/'); gate.window('javascript:1'); assert.deepEqual(opened, ['https://www.youtube.com/watch?v=aqz-KE-bpKQ']);
  await gate.set(false); assert.deepEqual(calls.slice(-3), ['fixed_servers', 'closed', 'forgotten']); assert.equal(ask(inside, 'https://i.ytimg.com/', 'image'), false);
  gate.window('https://www.youtube.com/watch?v=aqz-KE-bpKQ'); assert.equal(opened.length, 1);
});

test('all responses isolate the renderer and disallow external connections', () => {
  const csp = headers['Content-Security-Policy'];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self';/);
  assert.match(csp, /font-src 'self';/);
  assert.match(csp, /worker-src 'self';/);
  assert.doesNotMatch(csp, /unsafe-inline/);
  assert.deepEqual(csp.match(/[^;]*https?:[^;]*/g), [' frame-src https://www.youtube-nocookie.com'], 'one player, and only in a frame');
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

test('the app ends even when there was nothing to wait for', async () => {
  const app = new EventEmitter();
  let quitting = false, closed = 0, ended = 0;
  app.quit = async () => { // like Electron: it takes a prevented quit back only after the promises of its listeners have run
    if (quitting) return;
    quitting = true;
    let prevented = false;
    app.emit('will-quit', { preventDefault: () => { prevented = true; } });
    if (!prevented) { ended++; return; }
    for (let i = 0; i < 100; i++) await null;
    quitting = false;
  };
  closeBeforeEnd(app, async () => { closed++; });
  void app.quit();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual([closed, ended], [1, 1]);
});
