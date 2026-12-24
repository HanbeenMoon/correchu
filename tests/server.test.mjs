import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, stat, symlink, utimes, writeFile, cp } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir, uptime } from 'node:os';
import childProcess, { execFile } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/server.mjs';
import { getLang, setLang } from '../shared/i18n.mjs';

async function fixture(t, opts = {}, start = startServer) {
  const dir = await mkdtemp(join(tmpdir(), 'correction-server-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await start({ port: 0, phonePort: 0, dataDir: dir, noPhone: true, ...opts });
  t.after(() => server.close());
  return { ...server, dir, base: 'http://127.0.0.1:' + server.port };
}

function httpCall(port, path, opts = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, ...opts,
      headers: { ...opts.headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.on('error', reject);
    });
    req.on('error', reject);
    if (opts.slow) { req.write('{'); req.flushHeaders(); }
    else req.end(opts.body);
  });
}

const date = '2026-12-22';
const doc = { schema: 1, id: 's1', date, kind: 'daily', startedAt: 1, captures: [{ id: 'c1', series: true }], exercises: [{ id: 'e01', exerciseId: 'box_squat', series: true }], future: { value: 7 } };
const auth = { 'X-App': '1' };

test('sessions, moves, series, exports, reactions, video and wipe', async t => {
  const s = await fixture(t);
  const call = async (path, method = 'GET', data) => {
    const response = await fetch(s.base + '/api/' + path, { method, headers: auth,
      body: data === undefined ? undefined : JSON.stringify(data) });
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await stat(s.dir)).mode & 0o777, 0o700);
  assert.equal((await stat(join(s.dir, '.metadata_never_index'))).size, 0);
  assert.deepEqual(await call('sessions/s1', 'PUT', doc), doc);
  const moved = { ...doc, date: '2026-12-23' };
  await call('sessions/s1', 'PUT', moved);
  assert.deepEqual(await readdir(join(s.dir, 'sessions', date)), []);
  assert.equal((await stat(join(s.dir, 'sessions', moved.date, 's1.json'))).mode & 0o777, 0o600);
  assert.deepEqual(await call('sessions/s1'), moved);
  assert.equal((await call('sessions?to=' + date)).sessions.length, 0);
  await writeFile(join(s.dir, 'sessions', moved.date, 'broken.json'), '{');
  assert.equal((await call('sessions')).problems[0].file, moved.date + '/broken.json');
  const series = { schema: 1, sessionId: 's1', captureId: 'c1', rows: [[3]] };
  await call('sessions/s1/series/c1', 'PUT', series);
  assert.deepEqual(await call('sessions/s1/series/c1'), series);
  const coached = { schema: 1, sessionId: 's1', captureId: 'e01', columns: ['tRel', 'set'], rows: [[0, 1]] };
  await call('sessions/s1/series/e01', 'PUT', coached);
  const reaction = { date, schema: 1, forSession: 's1', note: '=formula' };
  await call('reactions/' + date, 'PUT', reaction);
  assert.deepEqual((await call('reactions')).reactions, [reaction]);
  // A record from a version that had an experiment field loads as it is.
  const old = { schema: 1, id: 'old', date, kind: 'daily', startedAt: 2, experiment: { id: 'x', condition: 'A' }, summary: {} };
  await call('sessions/old', 'PUT', old);
  assert.deepEqual(await call('sessions/old'), old);
  await call('sessions/old', 'DELETE');
  assert.deepEqual((await call('export?format=json&series=1')).sessions[0].captures[0].series, series);
  assert.deepEqual((await call('export?format=json&series=1')).sessions[0].exercises[0].series, coached, 'what was seen while exercising leaves with the rest');
  const csv = await httpCall(s.port, '/api/export?format=csv&table=reactions');
  assert.match(csv.headers['content-disposition'], /^attachment; filename="correchu-\d{4}-\d{2}-\d{2}-reactions.csv"$/);
  assert.ok(csv.body.startsWith('\uFEFF'));
  assert.match(csv.body, /'=formula/);
  const upload = () => fetch(s.base + '/api/sessions/s1/video/c1', {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'video/webm' }, body: new Uint8Array([1, 2, 3]),
  });
  const disabled = await upload();
  assert.equal(disabled.status, 403);
  assert.equal((await disabled.json()).error.code, 'video_off');
  await call('config', 'PUT', { saveVideo: true, custom: 3, look: 'dark' });
  assert.equal((await upload()).status, 200);
  assert.deepEqual(await readFile(join(s.dir, 'video/s1/c1.webm')), Buffer.from([1, 2, 3]));
  assert.equal((await call('state')).videoBytes, 3);
  const playback = s.base + '/api/sessions/s1/video/c1';
  const range = await fetch(playback, { headers: { Range: 'bytes=1-2' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-range'), 'bytes 1-2/3');
  assert.deepEqual(new Uint8Array(await range.arrayBuffer()), new Uint8Array([2, 3]));
  assert.equal((await fetch(playback, { headers: { Range: 'bytes=4-' } })).status, 416);
  assert.equal((await fetch(playback, { method: 'HEAD' })).headers.get('content-length'), '3');
  await call('wipe', 'POST', { confirm: '영상 삭제' });
  const kept = await call('state');
  assert.deepEqual([kept.videoBytes, kept.counts.sessions], [0, 1], 'only the pictures go');
  assert.deepEqual(await call('sessions/s1/series/c1'), series);
  assert.equal((await upload()).status, 200);
  await call('sessions/s1', 'DELETE');
  assert.deepEqual(await readdir(join(s.dir, 'video')), []);
  assert.deepEqual(await readdir(join(s.dir, 'series')), []);
  await call('wipe', 'POST', { confirm: '모두 삭제' });
  const state = await call('state');
  assert.deepEqual(state.counts, { sessions: 0, reactions: 0 });
  assert.deepEqual([state.config.look, state.config.custom], ['dark', undefined], 'how the computer is set up stays, the answers about the person go');
});

test('main guards rebinding, CSRF, traversal, malformed IDs, dates and export input', async t => {
  const s = await fixture(t);
  const cases = [
    ['/api/state', { headers: { Host: 'foreign.example:' + s.port } }, 403],
    ['/api/config', { method: 'PUT', body: '{}' }, 403],
    ['/api/config', { method: 'PUT', body: '{}', headers: { ...auth, Origin: 'http://evil.example' } }, 403],
    ['/shared/%2e%2e/server/store.mjs', {}, 400],
    ['/vendor/%2fetc/passwd', {}, 400],
    ['/js/%5c..%5cserver.mjs', {}, 400],
    ['/api/sessions/evil%0d%0aX', { method: 'PUT', body: JSON.stringify(doc), headers: auth }, 400],
    ['/api/export?format=csv&table=metrics%0d%0aX', {}, 400],
    ['/api/export?format=json&from=invalid', {}, 400],
    ['/api/wipe', { method: 'POST', body: '{}', headers: auth }, 400],
  ];
  for (const [path, options, status] of cases) {
    const result = await httpCall(s.port, path, options);
    assert.equal(result.status, status, path);
    assert.match(result.headers['content-security-policy'], /connect-src 'self'/);
    assert.equal(result.headers['cache-control'], 'no-store');
    assert.equal(result.headers.x, undefined);
  }
  const good = await httpCall(s.port, '/api/config', {
    method: 'PUT', body: '{}', headers: { ...auth, Origin: s.base },
  });
  assert.equal(good.status, 200);
});

test('static HEAD, MIME, ETag, missing files and symlink containment', async t => {
  const app = await mkdtemp(join(tmpdir(), 'correction-copy-'));
  t.after(() => rm(app, { recursive: true, force: true }));
  await cp(new URL('../server', import.meta.url), join(app, 'server'), { recursive: true });
  await cp(new URL('../shared', import.meta.url), join(app, 'shared'), { recursive: true });
  await cp(new URL('../package.json', import.meta.url), join(app, 'package.json'));
  await cp(new URL('../models', import.meta.url), join(app, 'models'), { recursive: true });
  await symlink(new URL('../node_modules', import.meta.url), join(app, 'node_modules'));
  await mkdir(join(app, 'web/js'), { recursive: true });
  await mkdir(join(app, 'vendor'));
  await writeFile(join(app, 'web/js/ok.js'), 'export {}');
  await writeFile(join(app, 'vendor/file.wasm'), 'fake');
  await symlink(join(app, 'server/config.mjs'), join(app, 'web/js/escaped.js'));
  await symlink(join(app, 'server'), join(app, 'web/css'));
  const copy = await import(pathToFileURL(join(app, 'server/server.mjs')));
  const s = await fixture(t, {}, copy.startServer);
  const getFile = (path, opts) => httpCall(s.port, path, opts);
  const head = await getFile('/js/ok.js', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal(head.headers['content-length'], '9');
  assert.equal((await getFile('/js/ok.js', { headers: { 'If-None-Match': head.headers.etag } })).status, 304);
  const vendor = await getFile('/vendor/file.wasm');
  assert.equal(vendor.headers['content-type'], 'application/wasm');
  assert.match(vendor.headers['cache-control'], /immutable/);
  for (const path of ['/', '/js/missing.js', '/js/escaped.js', '/css/config.mjs']) {
    assert.equal((await getFile(path)).status, 404);
  }
});

test('a browser that hangs up leaves no file open', { timeout: 20000 }, async t => {
  // Newer Node versions end the whole server when they find such a file later, in the middle of an exercise.
  const s = await fixture(t), files = () => readdirSync('/dev/fd').length, said = [], hear = warning => said.push(warning.message);
  process.on('warning', hear);
  t.after(() => process.off('warning', hear));
  const leave = (paths, after) => new Promise(done => {
    const socket = connect(s.port, '127.0.0.1', () => {
      socket.write(paths.map(path => `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\n\r\n`).join(''), () => setTimeout(() => socket.destroy(), after));
    });
    socket.on('error', () => {});
    socket.once('close', done);
  });
  const small = '/js/main.js', large = '/vendor/mediapipe/wasm/vision_wasm_internal.wasm', before = files(), left = {};
  for (const [name, paths] of Object.entries({ small: [small], large: [large], 'in a row': [large, large, small] })) {
    for (const after of [0, 2, 20]) await Promise.all(Array.from({ length: 20 }, () => leave(paths, after)));
    for (let i = 0; i < 40 && files() > before; i++) await delay(50);
    left[name] = Math.max(0, files() - before);
  }
  assert.deepEqual({ left, said }, { left: { small: 0, large: 0, 'in a row': 0 }, said: [] });
  assert.equal((await fetch(s.base + small)).status, 200);
});

test('oversized and slow uploads have bounded responses and no partial files', async t => {
  const s = await fixture(t, { bodyTimeoutMs: 250, videoTimeoutMs: 250 });
  const json = await httpCall(s.port, '/api/config', {
    method: 'PUT', headers: { ...auth, 'Content-Length': 8 * 1024 * 1024 + 1 },
  });
  assert.equal(json.status, 413);
  const series = await httpCall(s.port, '/api/sessions/s1/series/c1', {
    method: 'PUT', headers: { ...auth, 'Content-Length': 64 * 1024 * 1024 + 1 },
  });
  assert.equal(series.status, 413);
  assert.equal((await httpCall(s.port, '/api/config', { method: 'PUT', headers: auth, slow: true })).status, 408);
  await httpCall(s.port, '/api/config', { method: 'PUT', headers: auth, body: '{"saveVideo":true}' });
  assert.equal((await httpCall(s.port, '/api/sessions/s1', {
    method: 'PUT', headers: auth, body: JSON.stringify(doc),
  })).status, 200);
  const video = await httpCall(s.port, '/api/sessions/s1/video/c1', {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'video/webm', 'Content-Length': 1024 * 1024 * 1024 + 1 },
  });
  assert.equal(video.status, 413);
  const slow = await httpCall(s.port, '/api/sessions/s1/video/c1', {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'video/webm' }, slow: true,
  });
  assert.equal(slow.status, 408);
  assert.deepEqual(await readdir(join(s.dir, 'video')), []);
  assert.equal((await readdir(s.dir)).filter(name => /^\.[a-f0-9-]{36}$/.test(name)).length, 0);
});

test('occupied development ports fall forward on loopback', async t => {
  const blocker = createServer();
  await new Promise((resolve, reject) => blocker.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => blocker.close(resolve)));
  const port = blocker.address().port;
  const near = await fixture(t, { port });
  assert.ok(near.port > port && near.port <= port + 10);
  assert.equal((await fetch(near.base + '/api/time')).status, 200);
});

test('data directory guard checks physical paths and Git worktree marker files', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'correction-guard-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await mkdir(join(temp, 'work'));
  await writeFile(join(temp, 'work', '.git'), 'gitdir: somewhere\n');
  await symlink(join(temp, 'work'), join(temp, 'alias'));
  await assert.rejects(startServer({ dataDir: join(temp, 'alias', 'data'), port: 0, noPhone: true }), /Git/);
});

function api(port, path, method = 'GET', value) {
  return httpCall(port, '/api/' + path, { method, headers: auth, body: JSON.stringify(value) });
}

function stagedVideo(port, t) {
  const req = request({ hostname: '127.0.0.1', port, path: '/api/sessions/s1/video/c1', method: 'PUT',
    headers: { ...auth, Expect: '100-continue', 'Content-Type': 'video/webm', 'Content-Length': 2 } });
  t.after(() => req.destroy());
  const continued = once(req, 'continue');
  const response = once(req, 'response').then(async ([res]) => {
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    return { status: res.statusCode, code: JSON.parse(Buffer.concat(chunks)).error.code };
  });
  req.flushHeaders();
  return { continued, response, req };
}

test('the health record: one checked document, exported with the rest, gone with a full wipe only', async t => {
  const s = await fixture(t), call = (path, method = 'GET', value) => api(s.port, path, method, value), body = async (...a) => JSON.parse((await call(...a)).body);
  assert.deepEqual(await body('health'), { health: null });
  const health = { schema: 1, exportedAt: '2026-12-21', from: '2026-12-19', to: '2026-12-20', records: 3, skipped: 0, days: [{ date: '2026-12-19', steps: 4000, asym: 7.5 }, { date: '2026-12-20', steps: 5000, sleepH: 6.5, inBed: true }] };
  const put = (doc, begun = Date.now()) => call('health', 'PUT', { begun, health: doc }); assert.equal((await put(health)).status, 200);
  assert.deepEqual(await body('health'), { health }); assert.equal((await stat(join(s.dir, 'health.json'))).mode & 0o777, 0o600);
  for (const wrong of [{ ...health, heart: 60 }, { ...health, days: [{ date: '2026-12-20', heart: 60 }] }, [], null]) assert.equal((await put(wrong)).status, 400, 'only what the reader makes'); for (const wrong of [health, null, { health }]) assert.equal((await call('health', 'PUT', wrong)).status, 400, 'when it began has to be known');
  assert.deepEqual(await body('health'), { health }, 'a refused one leaves the old one');
  assert.deepEqual((await body('export?format=json')).health, health);
  const csv = (await call('export?format=csv&table=health&from=2026-12-20')).body.split('\r\n'); assert.match(csv[0], /^\uFEFFdate,steps,asym_pct,/); assert.equal(csv.length, 3); assert.match(csv[1], /^2026-12-20,5000,/);
  await call('wipe', 'POST', { confirm: '영상 삭제' }); assert.deepEqual(await body('health'), { health });
  await call('wipe', 'POST', { confirm: '모두 삭제' }); assert.deepEqual(await body('health'), { health: null });
  await delay(5); await put(health); assert.equal((await call('health', 'DELETE')).status, 200); assert.deepEqual(await body('health'), { health: null }); assert.equal((await call('health', 'DELETE')).status, 200);
  await writeFile(join(s.dir, 'health.json'), '{'); assert.equal((await call('health')).status, 500); assert.equal((await call('export?format=json')).status, 200, 'a broken file does not hold the rest back'); await delay(5); assert.equal((await put(health)).status, 200); assert.deepEqual(await body('health'), { health });
});

test('two windows: an import adds to what is there now, and one that began before the record was deleted brings nothing back', async t => {
  const s = await fixture(t), call = (path, method = 'GET', value) => api(s.port, path, method, value), body = async (...a) => JSON.parse((await call(...a)).body);
  const doc = (exportedAt, days) => ({ schema: 1, exportedAt, from: days[0].date, to: days.at(-1).date, records: days.length, skipped: 0, days }), put = (d, begun) => call('health', 'PUT', { begun, health: d });
  const start = Date.now(), first = doc('2026-12-10', [{ date: '2026-12-08', steps: 1 }]), other = doc('2026-12-12', [{ date: '2026-12-11', steps: 2 }]);
  await put(first, start); const kept = JSON.parse((await put(other, start)).body); assert.deepEqual(kept.health.days, [first.days[0], other.days[0]], 'the answer is what is kept now'); assert.deepEqual((await body('health')).health, kept.health);
  await call('health', 'DELETE'); const late = await put(first, start); assert.equal(late.status, 410); assert.match(JSON.parse(late.body).error.message, /지웠어요/); assert.deepEqual(await body('health'), { health: null });
  await delay(5); assert.equal((await put(first, Date.now())).status, 200, 'a new import may'); const before = Date.now(); await call('wipe', 'POST', { confirm: '모두 삭제' });
  assert.equal((await put(first, before)).status, 410); assert.deepEqual(await body('health'), { health: null });
});

test('an export of some days has the health record of these days only', async t => {
  const s = await fixture(t), call = (path, method = 'GET', value) => api(s.port, path, method, value), get = async (q) => JSON.parse((await call(`export?format=json${q}`)).body).health;
  const days = ['2026-11-30', '2026-12-05', '2026-12-20'].map((date, i) => ({ date, steps: 1000 * (i + 1) })), health = { schema: 1, exportedAt: '2026-12-21', from: days[0].date, to: days[2].date, records: 3, skipped: 0, days };
  await call('health', 'PUT', { begun: Date.now(), health });
  assert.deepEqual(await get(''), health); assert.deepEqual(await get('&from=2026-12-01&to=2026-12-10'), { ...health, from: '2026-12-05', to: '2026-12-05', days: [days[1]] }); assert.equal(await get('&from=2026-12-21'), null);
});

test('session deletion and full wipe reject late documents, series and streamed video', { timeout: 20000 }, async t => {
  const s = await fixture(t);
  const call = (path, method, value) => api(s.port, path, method, value);
  const path = 'sessions/s1';
  const series = { schema: 1, sessionId: 's1', captureId: 'c1', rows: [] };
  const deletedPath = join(s.dir, 'deleted.json');
  await call('config', 'PUT', { saveVideo: true });
  assert.equal((await call(path + '/series/c1', 'PUT', series)).status, 409);

  const rejected = stagedVideo(s.port, t);
  assert.deepEqual(await Promise.race([rejected.response, rejected.continued.then(() => 'accepted')]),
    { status: 409, code: 'no_session' });

  assert.equal((await call(path, 'PUT', doc)).status, 200);
  const upload = stagedVideo(s.port, t);
  await upload.continued;
  upload.req.write('a');
  assert.equal((await call(path, 'DELETE')).status, 200);
  upload.req.end('b');
  assert.deepEqual(await upload.response, { status: 410, code: 'deleted' });
  const put = await call(path, 'PUT', doc);
  assert.equal(put.status, 410);
  assert.deepEqual(JSON.parse(put.body), { error: { code: 'deleted', message: '이미 지운 기록이라 저장하지 않았어요.' } });
  assert.equal((await call(path + '/series/c1', 'PUT', series)).status, 410);
  assert.equal((await stat(deletedPath)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(deletedPath)), { wipedAt: null, ids: ['s1'] });
  await call('wipe', 'POST', { confirm: '영상 삭제' });
  assert.deepEqual(JSON.parse(await readFile(deletedPath)), { wipedAt: null, ids: ['s1'] });

  await s.close();
  const restarted = await startServer({ port: 0, dataDir: s.dir, noPhone: true });
  t.after(() => restarted.close());
  const next = (route, method, value) => api(restarted.port, route, method, value);
  assert.equal((await next(path, 'PUT', doc)).status, 410);
  await next('wipe', 'POST', { confirm: '모두 삭제' });
  const { wipedAt, ids } = JSON.parse(await readFile(deletedPath));
  assert.ok(wipedAt > doc.startedAt);
  assert.deepEqual(ids, []);
  assert.equal((await next(path, 'PUT', { ...doc, startedAt: wipedAt })).status, 410);
  assert.equal((await next(path, 'PUT', { ...doc, startedAt: wipedAt + 1 })).status, 200);
  const whileWiping = stagedVideo(restarted.port, t);
  await whileWiping.continued;
  whileWiping.req.write('a');
  await next('wipe', 'POST', { confirm: '모두 삭제' });
  whileWiping.req.end('b');
  assert.deepEqual(await whileWiping.response, { status: 409, code: 'no_session' });
  assert.equal((await next(path + '/series/c1', 'PUT', series)).status, 409);
  assert.deepEqual(await readdir(join(s.dir, 'video')), []);
  assert.deepEqual(await readdir(join(s.dir, 'series')), []);
  assert.equal((await readdir(s.dir)).filter(name => /^\.[a-f0-9-]{36}$/.test(name)).length, 0);
});

test('the writer lock excludes a second start, recovers stale locks, and releases on close', async t => {
  const s = await fixture(t);
  const opts = { port: 0, noPhone: true, dataDir: s.dir };
  const path = join(s.dir, '.writer.lock');
  const original = JSON.parse(await readFile(path));
  assert.equal(original.pid, process.pid);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  await assert.rejects(startServer(opts), { code: 'already_running' });
  const cli = promisify(execFile)(process.execPath, ['server/server.mjs', '--no-phone', '--port', '0', '--data', s.dir], {
    cwd: new URL('..', import.meta.url),
  });
  await assert.rejects(cli, error => error.code === 1 && error.stderr.includes('이미 켜져 있어요'));
  await s.close();
  await assert.rejects(stat(path), { code: 'ENOENT' });

  const starts = await Promise.allSettled([startServer(opts), startServer(opts)]);
  const winners = starts.filter(result => result.status === 'fulfilled');
  for (const { value } of winners) t.after(() => value.close());
  assert.equal(winners.length, 1);
  assert.equal(starts.find(result => result.status === 'rejected').reason.code, 'already_running');
  await winners[0].value.close();
  // After a crash the number of the process may be free, this one's own, or, when the computer was started again, that of another program.
  const child = childProcess.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); t.after(() => child.kill());
  await assert.rejects(writeFile(path, JSON.stringify({ pid: child.pid, startedAt: Date.now() })).then(() => startServer(opts)), { code: 'already_running' });
  for (const left of [{ ...original, pid: 2147483647 }, { ...original, pid: process.pid }, { pid: child.pid, startedAt: Date.now() - uptime() * 1000 - 3_600_000 }]) {
    await writeFile(path, JSON.stringify(left));
    const recovered = await startServer(opts);
    await recovered.close();
    await assert.rejects(stat(path), { code: 'ENOENT' });
  }
});

test('list and detail pick the same valid duplicate by end time, then file time', async t => {
  const s = await fixture(t);
  const a = { ...doc, endedAt: 10 };
  const b = { ...a, date: '2026-12-23', endedAt: 9 };
  const c = { ...b, date: '2026-12-24' };
  for (const candidate of [a, b, c]) await mkdir(join(s.dir, 'sessions', candidate.date));
  const path = candidate => join(s.dir, 'sessions', candidate.date, 's1.json');
  await writeFile(path(a), JSON.stringify(a));
  await writeFile(path(b), JSON.stringify(b));
  await writeFile(path(c), '{');
  await utimes(path(a), 10, 10);
  await utimes(path(b), 20, 20);
  await utimes(path(c), 30, 30);
  const list = async () => JSON.parse((await api(s.port, 'sessions')).body);
  const detail = async () => JSON.parse((await api(s.port, 'sessions/s1')).body);
  assert.equal((await list()).sessions[0].date, a.date);
  assert.deepEqual(await detail(), a);
  assert.equal((await list()).problems[0].file, c.date + '/s1.json');
  b.endedAt = a.endedAt;
  await writeFile(path(b), JSON.stringify(b));
  await utimes(path(b), 20, 20);
  assert.equal((await list()).sessions[0].date, b.date);
  assert.deepEqual(await detail(), b);
});

test('a reader who takes nothing more does not keep the app from ending', async t => {
  const s = await fixture(t), socket = connect(s.port, '127.0.0.1');
  socket.on('error', () => {});
  socket.write(`GET /vendor/mediapipe/wasm/vision_wasm_internal.wasm HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\n\r\n`);
  await once(socket, 'readable');
  await delay(300);
  const ended = await Promise.race([s.close().then(() => true), delay(4000, false)]);
  socket.destroy();
  assert.ok(ended);
  assert.deepEqual((await readdir(s.dir)).filter(name => name.includes('lock')), []);
});

test('started by hand it says where it is and how to stop it, and stops quietly', { timeout: 15000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'correction-server-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const child = childProcess.spawn(process.execPath, [new URL('../server/server.mjs', import.meta.url).pathname, '--port', '0', '--no-phone', '--data-dir', dir]);
  t.after(() => child.kill('SIGKILL'));
  let said = '', wrong = '';
  child.stderr.on('data', d => { wrong += d; });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => { said += d; if (said.includes('닫으세요')) resolve(); });
    child.once('exit', () => reject(new Error('stopped: ' + wrong)));
  });
  const url = said.match(/http:\/\/[^\s]+/)[0];
  assert.equal((await fetch(url)).status, 200);
  child.removeAllListeners('exit');
  const ended = once(child, 'exit');
  child.kill('SIGTERM');
  assert.deepEqual([(await ended)[0], wrong], [0, '']);
});

test('without the phone link the rest of the services still answer', async t => {
  const without = await fixture(t);
  assert.equal((await fetch(without.base + '/api/models')).status, 200);
  assert.equal((await fetch(without.base + '/api/phone')).status, 404);
  const standIn = await fixture(t, { noPhone: false });
  assert.equal((await (await fetch(standIn.base + '/api/phone')).json()).state, 'off');
});

test('the size of the records leaves out the models, and one damaged curve holds no export back', async t => {
  const s = await fixture(t), get = async path => (await fetch(s.base + '/api/' + path)).json();
  const put = (path, data) => fetch(s.base + '/api/' + path, { method: 'PUT', headers: auth, body: JSON.stringify(data) });
  await put('sessions/s1', { ...doc, env: { place: 'Studio', cameraLabel: 'x' } });
  await put('sessions/s1/series/c1', { schema: 1, sessionId: 's1', captureId: 'c1', rows: [[3]] });
  await mkdir(join(s.dir, 'models/light'), { recursive: true });
  await writeFile(join(s.dir, 'models/light/weights.gguf'), Buffer.alloc(300_000));
  const { bytes } = await get('state');
  assert.ok(bytes > 100 && bytes < 100_000, String(bytes));
  assert.deepEqual((await get('sessions')).sessions[0].env, { place: 'Studio' }, 'the list says where, and nothing else about the room');
  const curves = join(s.dir, 'series', 's1'), [name] = await readdir(curves);
  await writeFile(join(curves, name), 'half');
  const all = await get('export?format=json&series=1');
  assert.equal(all.sessions[0].id, 's1'); assert.equal(all.sessions[0].captures[0].series?.rows, undefined);
});

test('the server speaks the language that was chosen in the settings', async t => {
  t.after(() => setLang('ko'));
  const s = await fixture(t), put = lang => fetch(s.base + '/api/config', { method: 'PUT', headers: auth, body: JSON.stringify({ lang }) });
  await put('en'); assert.equal(getLang(), 'en');
  await put('ko'); assert.equal(getLang(), 'ko');
});

test('what a crash left half written is gone after the next start, and nothing else is', async t => {
  const s = await fixture(t), rest = '.0f8fad5b-d9cb-469f-a165-70867728950e';
  await fetch(s.base + '/api/sessions/s1', { method: 'PUT', headers: auth, body: JSON.stringify(doc) });
  await s.close();
  const day = join(s.dir, 'video', date); await mkdir(day, { recursive: true, mode: 0o700 });
  for (const at of [join(day, rest), join(s.dir, 'sessions', date, rest), join(s.dir, rest)]) await writeFile(at, 'half');
  await writeFile(join(s.dir, 'sessions', date, '.note'), 'mine');
  const again = await startServer({ port: 0, dataDir: s.dir, noPhone: true }); t.after(() => again.close());
  assert.deepEqual(await readdir(day), []); assert.deepEqual((await readdir(join(s.dir, 'sessions', date))).sort(), ['.note', 's1.json']);
  assert.equal((await readdir(s.dir)).includes(rest), false);
});

test('a damaged settings file is put aside: the app goes on with the records and can be set up again', async t => {
  const s = await fixture(t), file = join(s.dir, 'config.json'), get = async (path) => (await fetch(s.base + '/api/' + path)).json();
  await fetch(s.base + '/api/sessions/s1', { method: 'PUT', headers: auth, body: JSON.stringify(doc) });
  for (const text of ['', '{', '[]', 'null']) {
    await writeFile(file, text);
    const state = await fetch(s.base + '/api/state'); assert.equal(state.status, 200, text); assert.deepEqual((await state.json()).config, { saveVideo: false });
    assert.equal(await readFile(file + '.damaged', 'utf8'), text);
    const kept = await fetch(s.base + '/api/config', { method: 'PUT', headers: auth, body: JSON.stringify({ length: 20 }) }); assert.equal(kept.status, 200); assert.equal((await get('config')).length, 20);
    assert.equal((await get('sessions')).sessions.length, 1);
  }
  await fetch(s.base + '/api/wipe', { method: 'POST', headers: auth, body: JSON.stringify({ confirm: '모두 삭제' }) });
  await assert.rejects(stat(file + '.damaged'), { code: 'ENOENT' }, 'it holds answers about the person');
});

const added = { do: 'move', move: { id: 'my_aaaaaa', name: 'Test', source: { kind: 'file', type: 'video/mp4', bytes: 4 }, does: 'time', sec: 30, reps: 10, repSec: 4, sets: 1, restSec: 20, sides: 'none', place: 'stand', areas: [], gear: [], note: '', learned: null } };
const addMove = base => fetch(base + '/api/book', { method: 'POST', headers: auth, body: JSON.stringify({ acts: [added] }) });
const damaged = async dir => (await readdir(dir)).filter(name => name.startsWith('book.json.damaged')).sort();

test('each damaged book is put aside under a name of its own, the page hears of it, and no film is removed', async t => {
  const s = await fixture(t), file = join(s.dir, 'book.json'), state = async base => (await fetch(base + '/api/state')).json(), film = join(s.dir, 'moves/my_aaaaaa.video');
  assert.equal((await state(s.base)).damagedBook, null);
  await writeFile(join(s.dir, 'book.json.damaged'), 'from before');
  const texts = ['', '{', '[]', '{"schema":1}', '{"schema":"x"}'];
  for (const [i, text] of texts.entries()) {
    await writeFile(file, text); const names = await damaged(s.dir), now = await state(s.base), all = await damaged(s.dir);
    assert.equal(all.length, i + 2, text); assert.equal(now.damagedBook, all.at(-1)); assert.match(now.damagedBook, /^book\.json\.damaged-\d{4}-\d\d-\d\dT/);
    assert.equal(await readFile(join(s.dir, all.find(name => !names.includes(name))), 'utf8'), text);
  }
  assert.equal(await readFile(join(s.dir, 'book.json.damaged'), 'utf8'), 'from before');
  await writeFile(film, 'film'); await rm(join(s.dir, 'book.json.damaged')); await s.close();
  const again = await startServer({ port: 0, dataDir: s.dir, noPhone: true });
  try { assert.equal(await readFile(film, 'utf8'), 'film'); assert.equal((await addMove('http://127.0.0.1:' + again.port)).status, 200); } finally { await again.close(); }
  for (const name of await damaged(s.dir)) await rm(join(s.dir, name));
  await writeFile(join(s.dir, 'moves/my_bbbbbb.video'), 'nobody\'s'); await (await startServer({ port: 0, dataDir: s.dir, noPhone: true })).close();
  assert.deepEqual(await readdir(join(s.dir, 'moves')), ['my_aaaaaa.video'], 'with a whole book the clean-up goes on');
});

test('deleting everything takes the damaged books along, and a book nobody can read keeps no link shut', async t => {
  const opened = [], s = await fixture(t, { os: { openExternal: async url => { opened.push(url); } } }), post = (path, body) => fetch(s.base + '/api/' + path, { method: 'POST', headers: auth, body: JSON.stringify(body) });
  await writeFile(join(s.dir, 'book.json'), '{'); await fetch(s.base + '/api/state'); await writeFile(join(s.dir, 'book.json.damaged'), 'from an older version'); assert.equal((await damaged(s.dir)).length, 2);
  assert.equal((await post('wipe', { confirm: '모두 삭제' })).status, 200); assert.deepEqual(await damaged(s.dir), []);
  await writeFile(join(s.dir, 'book.json'), '{"schema":2}'); assert.equal((await post('open', { url: 'https://github.com/HanbeenMoon/correchu' })).status, 200); assert.equal(opened.length, 1);
});

test('a book from a newer version, or one that cannot be opened, is left as it is, and the rest of the app works', async t => {
  const s = await fixture(t), file = join(s.dir, 'book.json'), text = '{"schema":2,"rev":4,"anything":[]}'; await s.close();
  const works = async (message) => {
    await writeFile(join(s.dir, 'moves/my_cccccc.video'), 'film');
    const again = await startServer({ port: 0, dataDir: s.dir, noPhone: true }), base = 'http://127.0.0.1:' + again.port;
    try {
      const state = await fetch(base + '/api/state'); assert.equal(state.status, 200); assert.equal((await state.json()).damagedBook, null);
      for (const answer of [await fetch(base + '/api/book'), await addMove(base)]) { assert.equal(answer.status, 500); assert.match((await answer.json()).error.message, message); }
      assert.equal((await fetch(base + '/api/sessions/s1', { method: 'PUT', headers: auth, body: JSON.stringify(doc) })).status, 200);
    } finally { await again.close(); }
    assert.deepEqual(await damaged(s.dir), []); assert.equal(await readFile(join(s.dir, 'moves/my_cccccc.video'), 'utf8'), 'film');
  };
  await writeFile(file, text); await works(/새로운 버전/); assert.equal(await readFile(file, 'utf8'), text);
  await rm(file); await writeFile(join(s.dir, 'elsewhere.json'), text); await symlink(join(s.dir, 'elsewhere.json'), file); await works(/읽을 수 없어요/); assert.equal(await readFile(join(s.dir, 'elsewhere.json'), 'utf8'), text);
});

test('a damaged note of what was deleted does not keep the app from starting', async t => {
  const s = await fixture(t), file = join(s.dir, 'deleted.json');
  await s.close();
  for (const text of ['', '{', '[]', '{"wipedAt":"now","ids":[]}', '{"wipedAt":null,"ids":[7]}']) {
    await writeFile(file, text);
    const again = await startServer({ port: 0, dataDir: s.dir, noPhone: true });
    try { assert.equal((await fetch('http://127.0.0.1:' + again.port + '/api/state')).status, 200, text); assert.equal(await readFile(file + '.damaged', 'utf8'), text); }
    finally { await again.close(); }
  }
});

test('a clock that ran ahead when everything was deleted does not keep new records out', async t => {
  const s = await fixture(t), file = join(s.dir, 'deleted.json'), ahead = Date.now() + 86_400_000;
  const put = (base, id, startedAt) => fetch(base + '/api/sessions/' + id, { method: 'PUT', headers: auth, body: JSON.stringify({ ...doc, id, startedAt }) }).then((r) => r.status);
  const health = { schema: 1, exportedAt: '2026-12-21', from: '2026-12-19', to: '2026-12-19', records: 1, skipped: 0, days: [{ date: '2026-12-19', steps: 4000 }] };
  const keep = (base, begun) => fetch(base + '/api/health', { method: 'PUT', headers: auth, body: JSON.stringify({ begun, health }) }).then((r) => r.status);
  // while the app is on: everything is deleted a day ahead, then the clock is set right
  const real = Date.now; Date.now = () => real() + 86_400_000;
  try { await fetch(s.base + '/api/wipe', { method: 'POST', headers: auth, body: JSON.stringify({ confirm: '모두 삭제' }) }); } finally { Date.now = real; }
  assert.ok(JSON.parse(await readFile(file, 'utf8')).wipedAt >= ahead);
  assert.equal(await put(s.base, 'old', ahead - 5000), 410, 'begun before the deletion, by the same wrong clock');
  assert.equal(await put(s.base, 'new', Date.now() - 1000), 200); assert.equal(await keep(s.base, Date.now() - 10), 200);
  await s.close();
  // and found so at the next start
  await writeFile(file, JSON.stringify({ wipedAt: ahead, healthAt: ahead, ids: [] }));
  const again = await startServer({ port: 0, dataDir: s.dir, noPhone: true }); t.after(() => again.close());
  await delay(5); const base = 'http://127.0.0.1:' + again.port;
  assert.equal(await put(base, 'later', Date.now()), 200); assert.equal(await keep(base, Date.now()), 200);
  assert.ok(JSON.parse(await readFile(file, 'utf8')).wipedAt <= Date.now());
});

test('a damaged settings file keeps nobody from taking the records along or deleting them', async t => {
  const s = await fixture(t);
  await fetch(s.base + '/api/sessions/s1', { method: 'PUT', headers: auth, body: JSON.stringify(doc) });
  await writeFile(join(s.dir, 'config.json'), '{');
  const saved = await fetch(s.base + '/api/export?format=json'); assert.equal(saved.status, 200); assert.equal((await saved.json()).sessions.length, 1);
  const wiped = await fetch(s.base + '/api/wipe', { method: 'POST', headers: auth, body: JSON.stringify({ confirm: '모두 삭제' }) }); assert.equal(wiped.status, 200);
  assert.equal((await (await fetch(s.base + '/api/sessions')).json()).sessions.length, 0); assert.deepEqual(await (await fetch(s.base + '/api/config')).json(), { saveVideo: false });
});

test('the book: changes all or none, told to every window, own videos, links, export and wipe', async t => {
  const opened = [], s = await fixture(t, { os: { openExternal: async url => { opened.push(url); } } });
  const raw = (path, method = 'GET', data, headers = {}) => fetch(s.base + '/api/' + path, { method, headers: { ...auth, ...headers }, body: data === undefined ? undefined : typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data) });
  const ok = async (...args) => { const res = await raw(...args); assert.equal(res.status, 200, args.slice(0, 2).join(' ')); return res.json(); };
  const move = { id: 'my_abcdef', name: 'Wall slide', source: { kind: 'file', type: 'video/quicktime', bytes: 9 }, does: 'time', sec: 30, reps: 10, repSec: 4, sets: 2, restSec: 20, sides: 'none', place: 'stand', areas: [], gear: [], note: '', learned: null };
  const routine = { id: 'r_abcdef', name: 'Morning', color: 0, items: [{ id: move.id }, { id: 'box_squat', sets: 1 }] };
  assert.deepEqual((await ok('book')).moves, []);

  // The video first, then the movement: what is never saved is cleared away.
  assert.equal((await raw('moves/my_abcdef/video', 'PUT', 'film', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await raw('moves/..%2Fconfig/video', 'PUT', 'film', { 'Content-Type': 'video/mp4' })).status, 400);
  await ok('moves/my_abcdef/video', 'PUT', 'film-film', { 'Content-Type': 'video/quicktime' });
  await ok('moves/my_abcdef/picture', 'PUT', 'jpeg', { 'Content-Type': 'image/jpeg' });
  assert.equal((await ok('book', 'POST', { acts: [{ do: 'move', move }, { do: 'routine', routine }] })).rev, 2);
  const part = await raw('moves/my_abcdef/video', 'GET', undefined, { Range: 'bytes=5-8' });
  assert.deepEqual([part.status, part.headers.get('content-type'), part.headers.get('content-range'), await part.text()], [206, 'video/mp4', 'bytes 5-8/9', 'film']);
  assert.equal((await raw('moves/my_abcdef/picture')).headers.get('content-type'), 'image/jpeg');
  assert.equal((await raw('moves/my_zzzzzz/video')).status, 404);

  const before = await ok('book');
  assert.equal((await raw('book', 'POST', { acts: [{ do: 'routine', routine: { ...routine, name: 'Evening' } }, { do: 'move', move: { ...move, sec: 0 } }] })).status, 400);
  assert.equal((await raw('book', 'POST', { acts: [] })).status, 400);
  assert.deepEqual(await ok('book'), before, 'one bad change stops them all');
  assert.equal((await fetch(s.base + '/api/book', { method: 'POST', body: '{"acts":[]}' })).status, 403, 'another page cannot write');

  // An address the person keeps with a movement may be opened, any other stays shut.
  const link = 'https://example.org/stretch';
  assert.equal((await raw('open', 'POST', { url: link })).status, 403);
  await ok('book', 'POST', { acts: [{ do: 'move', move: { ...move, id: 'my_ghijkl', source: { kind: 'link', url: link, site: '' } } }] });
  await ok('open', 'POST', { url: link });
  assert.deepEqual(opened, [link]);

  // A visit says which plan it fulfilled, and the export holds the book.
  await ok('sessions/s1', 'PUT', { ...doc, plan: { key: 'p_abcdef|' + date, routine: routine.id } });
  assert.equal((await ok('sessions')).sessions[0].plan.routine, routine.id);
  assert.equal((await ok('export?format=json')).book.routines[0].name, 'Morning');

  await ok('book', 'POST', { acts: [{ do: 'move-out', id: move.id }] });
  assert.equal((await raw('moves/my_abcdef/video')).status, 404, 'the files go with the movement');
  await ok('moves/my_mnopqr/video', 'PUT', 'film', { 'Content-Type': 'video/mp4' });
  await ok('wipe', 'POST', { confirm: '모두 삭제' });
  assert.deepEqual([(await ok('book')).moves, (await ok('book')).routines], [[], []]);
  assert.equal((await raw('moves/my_mnopqr/video')).status, 404);
});
