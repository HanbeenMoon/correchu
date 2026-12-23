// What an attacker would try, against our own instance only. docs/threat-model.md says why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer } from '../server/server.mjs';
import { externalLink } from '../server/links.mjs';
import { createLink } from '../server/phone/link.mjs';
import { transfer } from '../server/models/download.mjs';
import { downloadURL, loadManifest, validateManifest } from '../server/models/manifest.mjs';
import { toCsv } from '../shared/csv.mjs';
import { isAppURL } from '../app/protocol.mjs';
import { withoutUnused } from '../scripts/build-mac.mjs';
import { parsePairing } from '../phone/connection.mjs';

const root = new URL('../', import.meta.url);
const text = path => readFile(new URL(path, root), 'utf8');
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'security-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('web pages, other names for this computer and crafted paths do not reach the records', async t => {
  const dir = await folder(t), outside = await folder(t);
  const server = await startServer({ port: 0, dataDir: dir, noPhone: true });
  t.after(() => server.close());
  const own = '127.0.0.1:' + server.port;
  const call = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.port, path, method, headers }, res => {
      let answer = '';
      res.setEncoding('utf8').on('data', chunk => { answer += chunk; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: answer }));
    });
    req.on('error', reject);
    req.end(body);
  });
  const change = { 'X-App': '1', 'Content-Type': 'application/json' };
  const put = (path, body) => call(path, { method: 'PUT', headers: change, body: typeof body === 'string' ? body : JSON.stringify(body) });

  for (const Host of ['evil.example', 'evil.example:' + server.port, '127.0.0.1.nip.io:' + server.port]) {
    assert.equal((await call('/api/state', { headers: { Host } })).status, 403, Host);
  }
  for (const Origin of ['https://evil.example', 'null', 'http://localhost:1']) {
    assert.equal((await call('/api/state', { headers: { Origin } })).status, 403, Origin);
    assert.equal((await call('/api/wipe', { method: 'POST', headers: { ...change, Origin }, body: '{}' })).status, 403, Origin);
  }
  assert.equal((await call('/api/state', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await call('/api/wipe', { method: 'POST', headers: { Host: own }, body: '{}' })).status, 403);
  const preflight = await call('/api/wipe', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(preflight.status, 403);
  const plain = await call('/api/time');
  assert.equal(plain.headers['access-control-allow-origin'], undefined);
  assert.equal(plain.headers['x-content-type-options'], 'nosniff');

  for (const path of ['/../package.json', '/%2e%2e/package.json', '/js/..%2f..%2fpackage.json', '/phone/..%5c..%5cpackage.json', '/js/%00',
    '//evil.example/api/state', '/server/app.mjs', '/package.json', '/node_modules/werift/package.json', '/.git/config', '/js/.hidden']) {
    assert.ok([400, 404].includes((await call(path)).status), path);
  }

  const doc = (id, more) => ({ schema: 1, id, date: '2026-01-02', startedAt: Date.now() + 1000, ...more });
  assert.equal((await put('/api/sessions/..%2f..%2fx', doc('../../x'))).status, 400);
  assert.equal((await put('/api/sessions/a', doc('a', { date: '../../..' }))).status, 400);
  assert.equal((await put('/api/sessions/a', JSON.stringify(doc('a')).replace('{', '{"__proto__":{"polluted":1},'))).status, 200);
  assert.equal((await put('/api/config', '{"__proto__":{"polluted":1}}')).status, 200);
  assert.equal({}.polluted, undefined);
  assert.equal((await put('/api/config', '{"x":"' + 'a'.repeat(8.5 * 1024 * 1024) + '"}')).status, 413);
  assert.ok((await put('/api/config', '{"x":' + '['.repeat(2e5) + ']'.repeat(2e5) + '}')).status >= 400);
  assert.equal((await call('/api/config')).status, 200);

  await symlink('/etc/hosts', join(dir, 'sessions/2026-01-02/link.json'));
  await symlink(outside, join(dir, 'series/a'));
  assert.equal((await call('/api/sessions/link')).status, 500);
  assert.equal((await put('/api/sessions/a/series/c', { schema: 1, sessionId: 'a', captureId: 'c' })).status, 500);
  assert.deepEqual(await readdir(outside), []);
  assert.equal((await call('/api/sessions/a/video/c', { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'video/webm' }, body: 'x' })).status, 403);
});

test('only listed addresses open in the browser, and only our own pages count as the app', () => {
  for (const url of ['http://github.com/', 'https://github.com.evil.example/', 'https://github.com@evil.example/', 'https://github.com:444/',
    'file:///etc/hosts', 'javascript:alert(1)', 'x-apple.systempreferences:x', ' https://github.com/']) assert.throws(() => externalLink(url), url);
  for (const url of ['https://local/', 'app://local.evil.example/', 'app://x@local/', 'app://other/', 'file:///', 'about:blank']) assert.equal(isAppURL(url), false, url);
});

/** A signed ICE check, as only somebody who has seen the QR can make it. */
function binding(ufrag, pwd) {
  const attribute = (type, value) => {
    const head = Buffer.alloc(4);
    head.writeUInt16BE(type, 0);
    head.writeUInt16BE(value.length, 2);
    return Buffer.concat([head, value, Buffer.alloc((4 - value.length % 4) % 4)]);
  };
  const head = Buffer.alloc(20);
  head.writeUInt16BE(1, 0);
  head.writeUInt32BE(0x2112a442, 4);
  randomBytes(12).copy(head, 8);
  const message = Buffer.concat([head, attribute(6, Buffer.from(ufrag + ':abcd'))]);
  message.writeUInt16BE(message.length - 20 + 24, 2);
  return Buffer.concat([message, attribute(8, createHmac('sha1', pwd).update(message).digest())]);
}

test('the phone port', { timeout: 15_000 }, async t => {
  const link = await createLink({ dir: await folder(t), port: 0, computer: 'x' });
  t.after(() => link.close());
  assert.equal(link.info().url, null, 'closed until it is asked for');
  await link.on();
  const url = link.info().url;
  if (!url) return t.skip('this machine has no network address');
  const [, ufrag, pwd, fingerprint, port, secret] = new URL(url).hash.slice(1).split('~');
  const socket = createSocket('udp4');
  t.after(() => socket.close());
  let replies = 0;
  socket.on('message', () => { replies++; });
  const send = data => new Promise(resolve => socket.send(data, Number(port), '127.0.0.1', resolve));
  const answered = async (data, ms = 80) => { replies = 0; await send(data); await wait(ms); return replies; };

  await t.test('stays silent to everybody who has not seen the QR', async () => {
    assert.ok(pwd.length >= 24 && secret.length >= 22 && fingerprint.length === 43);
    assert.equal(await answered(binding(ufrag, 'x'.repeat(24))), 0);
    assert.equal(await answered(binding('AAAAAAAA', pwd)), 0);
    assert.equal(await answered(Buffer.concat([Buffer.from([22, 254, 253]), randomBytes(80)])), 0);
    assert.equal(await answered(randomBytes(3000)), 0);
    assert.equal(await answered(binding(ufrag, pwd)), 1);
  });

  await t.test('still answers its own phone while somebody else sends rubbish', async () => {
    let flooding = true;
    const noise = (async () => {
      while (flooding) {
        for (let i = 0; i < 40; i++) void send(Buffer.from([0]));
        await wait(5);
      }
    })();
    await wait(1100);
    let good = 0;
    try { for (let i = 0; i < 20; i++) good += Math.min(1, await answered(binding(ufrag, pwd), 60)); }
    finally { flooding = false; await noise; }
    assert.ok(good >= 18, good + ' of 20 answered');
  });
});

test('a pairing link', async t => {
  const link = address => parsePairing(['v1', 'A'.repeat(8), 'A'.repeat(24), 'A'.repeat(43), '443', 'A'.repeat(22), address].join('~'));
  for (const good of ['192.168.0.2', '10.0.0.2', '172.20.10.2', 'fd00::2', 'mac.local']) assert.ok(link(good), good);
  for (const bad of ['evil.example', '1.2.3.4\r\na=x', 'fe80::1', '999.1.1.1']) assert.equal(link(bad), null, bad);
  await t.test('cannot point the phone at a computer on the internet without a question', () => {
      for (const far of ['203.0.113.5', '8.8.8.8', '0.0.0.0', '255.255.255.255']) {
        const pairing = link(far);
        assert.ok(!pairing || pairing.confirm === true, far);
      }
    });
});

test('a model file is used only when it is exactly the listed one', async t => {
  const dir = await folder(t), good = Buffer.from('listed bytes'), bad = Buffer.from('forged bytes');
  const file = { url: 'https://huggingface.co/a', bytes: good.length, sha256: createHash('sha256').update(good).digest('hex') };
  const run = (name, fetcher) => transfer(file, join(dir, name), {
    fetcher, allowed: downloadURL, signal: new AbortController().signal, cache: new Map(), rate: 0, retryDelays: [], onProgress() {}, checkSpace() {},
  });
  await run('good', async () => new Response(good));
  await assert.rejects(run('forged', async () => new Response(bad)), { code: 'hash' });
  await assert.rejects(run('long', async () => new Response(Buffer.concat([good, bad]))), { code: 'size' });
  for (const [i, location] of ['http://huggingface.co/a', 'https://evil.example/a', 'https://huggingface.co.evil.example/a', 'https://huggingface.co:444/a', 'http://127.0.0.1/a'].entries()) {
    await assert.rejects(run('moved' + i, async () => new Response(null, { status: 302, headers: { location } })), { code: 'forbidden_host' });
  }
  const present = await readdir(dir);
  assert.ok(!present.some(name => /^(?:forged|long|moved\d)$/.test(name)), 'nothing unchecked under its final name');

  const manifest = await loadManifest();
  for (const spoil of [m => { m.runtimes[0].entry = '../../bin/sh'; }, m => { m.packs[0].files[0].name = '../x.gguf'; },
    m => { m.packs[0].files[0].url = m.packs[0].files[0].url.replace(/[a-f0-9]{40}/, 'main'); }]) {
    const copy = structuredClone(manifest);
    spoil(copy);
    assert.throws(() => validateManifest(copy));
  }
});

// What a model may read and say, and which words end an exercise: tests/talk.test.mjs.

test('exports and pages carry no script', async () => {
  for (const cell of ['=1+1', '+cmd', '-cmd', '@x', ' =x', '\t=x']) assert.match(toCsv(['a'], [{ a: cell }]).split('\r\n')[1], /^"?'/, cell);
  const phone = await text('phone/index.html');
  assert.match(phone, /connect-src 'self'/);
  assert.doesNotMatch(phone, /unsafe-inline|'unsafe-eval'|<script>|src="https?:/);
});

test('the build', async t => {
  const names = (await readdir(new URL('.github/workflows/', root))).filter(name => name.endsWith('.yml'));
  const flows = await Promise.all(names.map(async name => [name, await text('.github/workflows/' + name)]));
  for (const [name, flow] of flows) {
    assert.doesNotMatch(flow, /pull_request_target|workflow_run|permissions:\s*write-all/, name);
    for (const [, action] of flow.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/, name);
    if (/pull_request:/.test(flow)) assert.doesNotMatch(flow, /secrets\.|:\s*write/, name);
  }
  const lock = JSON.parse(await text('package-lock.json'));
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (name) assert.ok(entry.resolved?.startsWith('https://registry.npmjs.org/') && entry.integrity?.startsWith('sha512-'), name);
  }
  await t.test('the signing key waits for a person', () => {
    assert.match(flows.find(([name]) => name === 'release.yml')[1], /environment:/);
  });
  await t.test('install.sh knows our certificate', async () => {
    // `-R="=…"` hands codesign two equal signs: it cannot read that, and every install would be refused.
    for (const file of ['install.sh', '.github/workflows/release.yml']) assert.match(await text(file), /codesign --verify --deep --strict -R "=[^"\\]*(?:\\"[^"]*)*certificate leaf = H/, file);
  });
  await t.test('vendor/README.md lists the files that are really there', async () => {
    const listed = [...(await text('vendor/README.md')).matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)];
    assert.ok(listed.length >= 8);
    const wrong = [];
    for (const [, sum, name] of listed) {
      if (createHash('sha256').update(await readFile(new URL('vendor/' + name, root))).digest('hex') !== sum) wrong.push(name);
    }
    assert.deepEqual(wrong, []);
  });
});

test('the Mac app asks for nothing it does not use', async () => {
  const entry = (key, value = '<string>a &amp; b</string>') => `\t<key>${key}</key>\n\t${value}\n`;
  const plist = keys => `<plist version="1.0">\n<dict>\n${keys.join('')}</dict>\n</plist>\n`;
  const kept = [entry('CFBundleName'), entry('NSCameraUsageDescription'), entry('NSLocalNetworkUsageDescription'), entry('LSRequiresNativeExecution', '<true/>')];
  const stock = [kept[0], entry('NSAudioCaptureUsageDescription'), entry('NSBluetoothAlwaysUsageDescription'), kept[1],
    entry('NSBluetoothPeripheralUsageDescription', '<string/>'), kept[2], entry('NSMicrophoneUsageDescription'), kept[3]];
  assert.equal(withoutUnused(plist(stock)), plist(kept));
  // The microphone stays out only as long as nothing asks for it.
  for (const name of (await readdir(new URL('web/js/', root), { recursive: true })).filter(file => file.endsWith('.js'))) {
    assert.doesNotMatch(await text('web/js/' + name), /audio:\s*(true|\{)|askMicrophone/, name);
  }
});

test('what the person can see and undo', async t => {
  // A hidden window lets go of the camera: tests/app-config.test.mjs and the browser scenario covered_window.
  await t.test('the update switch and the shell use the same name', async () => {
    const saved = /save\(\{ (check\w+)/.exec(await text('web/js/views/settings.js'))?.[1];
    assert.ok(saved && (await text('app/main.mjs')).includes('settings.' + saved));
  });
});
