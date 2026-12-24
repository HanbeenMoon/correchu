import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { demoLang, openDemo } from '../app/demo.mjs';
import { allowOnSamples, attachPermissions } from '../app/permissions.mjs';
import { launchAllowed, origin } from '../app/protocol.mjs';
import { createApp } from '../server/app.mjs';
import { startServer } from '../server/server.mjs';

const there = path => access(path).then(() => true, () => false);

test('the installed app starts on samples with two switches, and takes nothing beside them', () => {
  const run = (...args) => launchAllowed({ packaged: true, argv: ['/Applications/Correchu.app/Contents/MacOS/Correchu', ...args] });
  assert.equal(run('--demo'), true);
  assert.equal(run('--demo', '--lang=en'), true);
  for (const args of [['--lang=en'], ['--demo', '--lang=xx'], ['--demo', '--user-data-dir=/tmp/x'], ['--demo=1']]) assert.equal(run(...args), false, args.join(' '));
  assert.deepEqual([['app'], ['app', '--lang=en'], ['app', '--demo'], ['app', '--demo', '--lang=en']].map(demoLang), [null, null, 'ko', 'en']);
});

test('the menu opens a second process, which the first does not wait for', () => {
  const calls = [], run = (...call) => { calls.push(call); return Object.assign(new EventEmitter(), { unref() { calls.push('unref'); } }); };
  openDemo({ packaged: true, appPath: '/x', lang: 'en', run });
  openDemo({ packaged: false, appPath: '/x', lang: 'ko', run });
  assert.deepEqual(calls.filter(call => call !== 'unref').map(([program, args, options]) => [program, args, options.detached]), [[process.execPath, ['--demo', '--lang=en'], true], [process.execPath, ['/x', '--demo', '--lang=ko'], true]]);
  assert.equal(calls.filter(call => call === 'unref').length, 2);
});

test('the samples stay as long as the app that opened them, and no longer', async () => {
  const module = JSON.stringify(new URL('../app/demo.mjs', import.meta.url).href);
  const samples = `const { goesWith } = await import(${module}); goesWith(() => process.exit(0), 50); process.stdout.write('open');`;
  const opener = `const { spawn } = await import('node:child_process'); spawn(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(samples)}], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] }).unref(); process.stdin.resume();`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', opener], { stdio: ['pipe', 'pipe', 'ignore'] });
  let closed = false;
  const both = new Promise(done => { child.once('close', () => { closed = true; done(); }); }); // the pipe closes when neither holds it any more
  await new Promise(done => { child.stdout.once('data', done); });
  await delay(400);
  assert.equal(closed, false);
  child.stdin.end();
  await Promise.race([both, delay(8000, null, { ref: false }).then(() => assert.fail('the samples are still open'))]);
});

test('its folder goes with the process, also when that is killed', async () => {
  const module = new URL('../app/demo.mjs', import.meta.url).href;
  for (const end of ['process.exit(0)', "process.kill(process.pid, 'SIGKILL')", "throw new Error('at the start')"]) {
    const child = spawn(process.execPath, ['--input-type=module', '-e', `const { passingFolder } = await import(${JSON.stringify(module)}), { writeFileSync } = await import('node:fs'); const path = passingFolder('test'); writeFileSync(path + '/x', ''); process.stdout.write(path, () => { ${end}; });`], { stdio: ['ignore', 'pipe', 'ignore'] });
    let path = '';
    child.stdout.setEncoding('utf8').on('data', text => { path += text; });
    await new Promise(done => { child.once('close', done); });
    assert.match(path, /correchu-test-/);
    for (const until = Date.now() + 8000; await there(path); await delay(50)) assert.ok(Date.now() < until, `still there after ${end}`);
  }
});

test('on samples a card can be copied, and nothing else is allowed', () => {
  const handlers = {};
  attachPermissions({ setPermissionRequestHandler: fn => { handlers.request = fn; }, setPermissionCheckHandler: fn => { handlers.check = fn; } }, allowOnSamples);
  const frame = { url: origin + '/', origin }, contents = { getURL: () => frame.url, mainFrame: frame }, answers = [];
  for (const permission of ['media', 'clipboard-read', 'clipboard-sanitized-write']) handlers.request(contents, permission, answer => answers.push(answer), { mediaTypes: ['video'], requestingUrl: frame.url });
  assert.deepEqual(answers, [false, false, true]);
  assert.deepEqual([handlers.check(contents, 'media', origin, {}), handlers.check(contents, 'clipboard-sanitized-write', 'https://example.org', {})], [false, false]);
});

test('only a server that was started on samples says so, whatever the address or the settings', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'demo-test-')), app = await createApp({ dataDir });
  try {
    await app.fetch(new Request(origin + '/api/config', { method: 'PUT', headers: { 'X-App': '1' }, body: '{"sample":true}' }));
    const answer = await app.fetch(new Request(origin + '/api/state?demo=1&sample=1'));
    assert.equal('sample' in await answer.json(), false);
    assert.match(answer.headers.get('permissions-policy'), /camera=\(self\)/);
  } finally { await app.close(); await rm(dataDir, { recursive: true, force: true }); }
});

test('the invented person has a past and a plan, in either language, and leaves nothing behind', async () => {
  for (const [lang, name] of [['en', 'Shoulder wake-up'], ['ko', '어깨 깨우기']]) {
    const server = await startServer({ port: 0, sample: lang });
    const get = path => fetch(new URL(path, server.urls.main));
    try {
      const answer = await get('/api/state'), state = await answer.json(), book = await (await get('/api/book')).json();
      assert.equal(state.sample, true);
      assert.equal(state.phone.state, 'off');
      assert.match(answer.headers.get('permissions-policy'), /camera=\(\)/);
      assert.equal(state.counts.sessions, 15);
      assert.equal(book.moves.length, 0, 'the demo brings the first one in');
      assert.equal(book.routines[0].name, name);
      assert.ok((await readdir(server.dataDir)).includes('sessions'));
    } finally { await server.close(); }
    assert.equal(await there(server.dataDir), false);
  }
});
