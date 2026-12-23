import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { downloadURL, loadManifest, validateManifest } from '../server/models/manifest.mjs';
import { getHardware } from '../server/models/hardware.mjs';
import { recommend } from '../server/models/recommend.mjs';
import { createModels, hotspot } from '../server/models/manager.mjs';
import { modelRoutes } from '../server/models/routes.mjs';
import { setLang, speakIn } from '../shared/i18n.mjs';

const pinned = await loadManifest();
const hardware = { chip: 'Apple', arch: 'arm64', memoryGB: 64, freeDiskGB: 100, gpuCores: 12 };
const payload = Buffer.alloc(16_384, 33);
const runtime = Buffer.from('test release');
const hash = data => createHash('sha256').update(data).digest('hex');
const byId = (models, id = 'light') => models.info().packs.find(pack => pack.id === id);

test('files come from the two stores and their delivery hosts only', () => {
  const may = (url) => downloadURL(new URL(url));
  for (const url of ['https://huggingface.co/a', 'https://us.aws.cdn.hf.co/a?x=1', 'https://cas-bridge.xethub.hf.co/a', 'https://release-assets.githubusercontent.com/a']) assert.equal(may(url), true, url);
  for (const url of ['http://us.aws.cdn.hf.co/a', 'https://evilhf.co/a', 'https://hf.co.evil.example/a', 'https://us.aws.cdn.hf.co:444/a', 'https://name@us.aws.cdn.hf.co/a', 'https://127.0.0.1/a']) assert.equal(may(url), false, url);
});

test('manifest pins exact sizes and rejects malformed, mutable and unsupported entries', () => {
  assert.deepEqual(pinned.packs.map(pack => pack.files.reduce((n, file) => n + file.bytes, 0)), [
    5_154_941_280, 6_975_879_296, 27_321_627_776,
  ]);
  for (const mutate of [
    data => { data.packs[0].files[0].sha256 = 'bad'; },
    data => { data.packs[0].files[0].bytes = '2'; },
    data => { data.packs[0].files[0].name = '../bad'; },
    data => { data.packs[0].files[0].url = data.packs[0].files[0].url.replace(/resolve\/[^/]+/, 'resolve/main'); },
    data => { data.packs[0].files[0].url = data.packs[0].files[0].url.replace('huggingface.co', 'huggingface.co.example.com'); },
    data => { data.packs[0].files[0].licence = 'custom'; },
    data => { data.runtimes[0].entry = 'bin/other'; },
    data => { data.packs[0].needs.diskGB = 1; },
    data => { data.packs[0].extra = true; },
    data => { data.packs.push(data.packs[0]); },
  ]) {
    const bad = structuredClone(pinned);
    mutate(bad);
    assert.throws(() => validateManifest(bad), TypeError);
  }
});

test('recommendation table accounts for chip, memory, disk and partial installs', () => {
  for (const [memoryGB, expected] of [[8, null], [16, 'light'], [18, 'light'], [24, 'standard'],
    [36, 'standard'], [48, 'pro'], [64, 'pro'], [128, 'pro']]) {
    assert.equal(recommend(pinned, { ...hardware, memoryGB }).recommended, expected);
  }
  assert.equal(recommend(pinned, { ...hardware, freeDiskGB: 9.1 }).recommended, 'light');
  assert.equal(recommend(pinned, hardware, { platform: 'linux' }).recommended, null);
  assert.equal(recommend(pinned, { ...hardware, arch: 'x64' }).recommended, null);
  assert.equal(recommend(pinned, { ...hardware, freeDiskGB: 1 }, { remaining: { light: 0 } }).recommended, 'light');
});

test('hardware checks the data volume and parses installed GPU count', async () => {
  const info = await getHardware('/fixture-volume', {
    platform: 'darwin', arch: 'arm64', totalMemory: () => 24 * 1024 ** 3, cpus: () => [],
    stat: async path => { assert.equal(path, '/fixture-volume'); return { bsize: 4096, bavail: 100 }; },
    run: async command => ({ stdout: command.endsWith('sysctl') ? 'Apple M4\n' : '{"SPDisplaysDataType":[{"sppci_cores":"10"}]}' }),
  });
  assert.deepEqual(info, { chip: 'Apple M4', arch: 'arm64', memoryGB: 24, freeDiskGB: 0.0004096, gpuCores: 10 });
});

async function fixture(t, handle, options = {}, change = () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pack-test-'));
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ path: req.url, range: req.headers.range });
    if (req.url === '/runtime') return res.end(runtime);
    handle(req, res, requests);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const manifest = structuredClone(pinned);
  Object.assign(manifest.runtimes[0], { expandedBytes: 128 });
  Object.assign(manifest.runtimes[0].file, { bytes: runtime.length, sha256: hash(runtime) });
  for (const pack of manifest.packs) {
    pack.files = [pack.files[0]];
    Object.assign(pack.files[0], { bytes: payload.length, sha256: hash(payload) });
    change(pack);
  }
  const services = [];
  async function open() {
    const service = await createModels({
      dataDir: dir, manifest, hardware: async () => hardware, platform: 'darwin',
      disk: async () => 50e9, reserveBytes: 100, retryDelays: [5, 10], network: async () => false,
      fetcher(url, init) {
        // Keep production pins in the test manifest and redirect the transport to loopback.
        if (url.hostname === 'github.com') return fetch(origin + '/runtime', init);
        if (url.hostname === 'huggingface.co') return fetch(origin + '/weight', init);
        assert.equal(url.origin, origin);
        return fetch(url, init);
      },
      allowed: url => ['github.com', 'huggingface.co'].includes(url.hostname) || url.origin === origin,
      ...options,
    });
    services.push(service);
    return service;
  }
  t.after(async () => {
    for (const service of services) await service.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const models = await open();
  return { models, open, manifest, dir, requests };
}

function full(res, data = payload) {
  res.writeHead(200, { 'Content-Length': data.length });
  res.end(data);
}

function remainder(req, res) {
  const start = Number(/^bytes=(\d+)-$/.exec(req.headers.range)?.[1]);
  assert.ok(start > 0 && start < payload.length);
  res.writeHead(206, { 'Content-Length': payload.length - start, 'Content-Range': 'bytes ' + start + '-' + (payload.length - 1) + '/' + payload.length });
  res.end(payload.subarray(start));
}

async function until(predicate) {
  const deadline = Date.now() + 20000; // only a computer that stands still for a while needs more than a moment
  do {
    if (predicate()) return;
    await sleep(5);
  } while (Date.now() < deadline);
  assert.fail('condition did not arrive');
}

test('truncated transfer retries using a matching Range and validates the final file', async t => {
  let attempts = 0;
  const f = await fixture(t, (req, res) => {
    if (attempts++) return remainder(req, res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 1000));
    setTimeout(() => res.destroy(), 35);
  });
  await f.models.install('light');
  await until(() => byId(f.models).state === 'ready');
  assert.equal(attempts, 2);
  assert.equal(byId(f.models).done, payload.length + runtime.length);
});

test('pause, restart, concurrent install and active state are consistent', async t => {
  const f = await fixture(t, (req, res) => {
    if (req.headers.range) return remainder(req, res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 3072));
  });
  await f.models.install('light');
  await f.models.install('light');
  await assert.rejects(f.models.install('standard'), { code: 'models_busy' });
  await until(() => byId(f.models).done > runtime.length);
  await f.models.pause('light');
  assert.equal(byId(f.models).state, 'paused');
  await f.models.close();
  const next = await f.open();
  assert.equal(byId(next).state, 'paused');
  await next.install('light');
  await until(() => byId(next).state === 'ready');
  await next.setActive('light');
  await next.close();
  const latest = await f.open();
  assert.equal(latest.info().active, 'light');
  await latest.remove('light');
  assert.equal(latest.info().active, null);
  assert.equal(byId(latest).state, 'none');
});

test('ignored Range safely restarts the file from byte zero', async t => {
  let attempts = 0;
  const f = await fixture(t, (req, res) => {
    if (attempts++) return full(res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 1000));
    setTimeout(() => res.destroy(), 35);
  });
  await f.models.install('light');
  await until(() => byId(f.models).state === 'ready');
  assert.equal(f.requests.at(-1).range, 'bytes=1000-');
});

test('pause before the first bytes survives restart without starting a download', async t => {
  const f = await fixture(t, () => {});
  await f.models.install('light');
  await f.models.pause('light');
  await f.models.close();
  const requests = f.requests.length;
  const next = await f.open();
  assert.equal(byId(next).state, 'paused');
  assert.equal(f.requests.length, requests);
  await next.remove('light');
  await next.close();
  assert.equal(byId(await f.open()).state, 'none');
});

test('wrong hash, forbidden redirect and full disk never produce a ready file', async t => {
  for (const [name, handle, options, code] of [
    ['hash', (req, res) => full(res, Buffer.alloc(payload.length)), {}, 'hash'],
    ['host', (req, res) => { res.writeHead(302, { Location: 'https://forbidden.invalid/blob' }); res.end(); }, {}, 'forbidden_host'],
    ['disk', () => assert.fail('request on full volume'), { disk: async () => 50 }, 'disk'],
  ]) await t.test(name, async child => {
    const f = await fixture(child, handle, options);
    await f.models.install('light');
    await until(() => byId(f.models).state === 'error');
    assert.equal(byId(f.models).error.code, code);
    await assert.rejects(f.models.setActive('light'), { code: 'not_ready' });
    if (code === 'disk') assert.equal(f.requests.length, 0);
  });
});

test('hand-placed files are adopted only after hashing; pack symlinks cannot write elsewhere', async t => {
  const f = await fixture(t, () => assert.fail('adoption unexpectedly used the network'));
  const pack = f.manifest.packs[0];
  const tool = f.manifest.runtimes[0];
  await mkdir(join(f.dir, 'models', pack.id));
  await mkdir(join(f.dir, 'models', tool.id));
  await writeFile(join(f.dir, 'models', pack.id, pack.files[0].name), payload);
  await writeFile(join(f.dir, 'models', tool.id, tool.file.name), runtime);
  await f.models.install('light');
  await until(() => byId(f.models).state === 'ready');

  const target = join(f.dir, 'outside');
  await mkdir(target);
  await writeFile(join(target, 'keep'), 'keep');
  await symlink(target, join(f.dir, 'models', 'standard'), 'dir');
  await f.models.install('standard');
  await until(() => byId(f.models, 'standard').state === 'error');
  await f.models.remove('standard');
  assert.equal(await readFile(join(target, 'keep'), 'utf8'), 'keep');
});

// Waits of a minute hang until tick(); shorter ones are pacing delays and pass at once.
function fakeClock() {
  let time = 1000;
  const waiting = new Set();
  const delays = [];
  return {
    delays, waiting, now: () => time,
    sleep(ms, signal) {
      if (ms < 60_000) {
        time += ms;
        delays.push(ms);
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        waiting.add(resolve);
        signal.addEventListener('abort', () => { waiting.delete(resolve); reject(signal.reason); }, { once: true });
      });
    },
    tick() {
      const due = [...waiting];
      waiting.clear();
      for (const resolve of due) resolve();
    },
  };
}

test('hotspot reads only the default gateway and treats unknown as not metered', async () => {
  const route = gateway => async (command, args, options) => {
    assert.deepEqual([command, args, options.timeout], ['/sbin/route', ['-n', 'get', 'default'], 2000]);
    return { stdout: '   route to: default\n    gateway: ' + gateway + '\n  interface: en0\n' };
  };
  for (const gateway of ['172.20.10.1', '192.0.0.1', '192.168.43.1', '192.168.49.1']) {
    assert.equal(await hotspot('darwin', route(gateway)), true);
  }
  assert.equal(await hotspot('darwin', route('192.168.0.1')), false);
  assert.equal(await hotspot('darwin', async () => ({ stdout: 'interface: utun3\n' })), false);
  assert.equal(await hotspot('darwin', async () => { throw new Error('timeout'); }), false);
  assert.equal(await hotspot('linux', () => assert.fail('probe on linux')), false);
});

test('a hotspot holds the download until the network changes or the person allows it', async t => {
  for (const allow of [false, true]) await t.test(allow ? 'allowed' : 'other network', async child => {
    const clock = fakeClock();
    let metered = true;
    const f = await fixture(child, (req, res) => full(res), { clock, network: async () => metered });
    await f.models.install('light');
    await until(() => byId(f.models).reason === 'hotspot' && clock.waiting.size);
    assert.equal(byId(f.models).state, 'paused');
    clock.tick();
    await until(() => clock.waiting.size);
    assert.equal(f.requests.length, 0);
    if (allow) await f.models.install('light', { allowMetered: true });
    else {
      metered = false;
      clock.tick();
    }
    await until(() => byId(f.models).state === 'ready');
    assert.equal(byId(f.models).reason, null);
  });
});

test('a hotspot met mid-download keeps the part and resumes it by Range', async t => {
  const clock = fakeClock();
  let metered = false;
  let attempts = 0;
  const f = await fixture(t, (req, res) => {
    if (attempts++) return remainder(req, res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 3072));
  }, { clock, network: async () => metered });
  await f.models.install('light');
  await until(() => byId(f.models).done === runtime.length + 3072 && clock.waiting.size);
  metered = true;
  clock.tick();
  await until(() => byId(f.models).reason === 'hotspot' && clock.waiting.size);
  assert.deepEqual(f.models.loading(), { going: true, moving: false });
  assert.equal(byId(f.models).state, 'paused');
  assert.equal(byId(f.models).perSec, 0);
  metered = false;
  clock.tick();
  await until(() => byId(f.models).state === 'ready');
  assert.equal(f.requests.at(-1).range, 'bytes=3072-');
});

test('pace starts gentle and can be changed while the download runs', async t => {
  const clock = fakeClock();
  let response;
  const f = await fixture(t, (req, res) => {
    response = res;
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 8192));
  }, { clock, rates: { gentle: 1024, fast: 4096 } });
  await f.models.install('light');
  assert.equal(byId(f.models).pace, 'gentle');
  await until(() => byId(f.models).done === runtime.length + 8192);
  const slow = clock.delays.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(slow - 7900) < 1, String(slow));
  await f.models.install('light', { pace: 'fast' });
  assert.equal(byId(f.models).pace, 'fast');
  response.end(payload.subarray(8192));
  await until(() => byId(f.models).state === 'ready');
  const quick = clock.delays.reduce((a, b) => a + b, 0) - slow;
  assert.ok(Math.abs(quick - 2000) < 1, String(quick));
});

test('a complete hand-placed .part is adopted on a hotspot without the network', async t => {
  const f = await fixture(t, () => assert.fail('network used'), { network: async () => true });
  const pack = f.manifest.packs[0];
  const tool = f.manifest.runtimes[0];
  await mkdir(join(f.dir, 'models', pack.id));
  await mkdir(join(f.dir, 'models', tool.id));
  await writeFile(join(f.dir, 'models', pack.id, pack.files[0].name + '.part'), payload);
  await writeFile(join(f.dir, 'models', tool.id, tool.file.name), runtime);
  await f.models.install('light');
  await until(() => byId(f.models).state === 'ready');
});

test('a download that was running when the app closed goes on at the next start, and its pack is the one in use', async t => {
  const f = await fixture(t, (req, res) => {
    if (req.headers.range) return remainder(req, res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 3072));
  });
  await f.models.install('light');
  await until(() => byId(f.models).done === runtime.length + 3072);
  await f.models.close();
  const next = await f.open();
  await until(() => byId(next).state === 'ready');
  assert.equal(f.requests.at(-1).range, 'bytes=3072-');
  await until(() => next.info().active === 'light');
  await next.close();
  const requests = f.requests.length;
  assert.equal((await f.open()).info().active, 'light');
  assert.equal(f.requests.length, requests);
});

test('a pack that was checked once is not read again at the next start, unless it changed', async t => {
  const f = await fixture(t, (req, res) => full(res));
  await f.models.install('light');
  await until(() => f.models.info().active === 'light');
  await f.models.close();
  const pack = f.manifest.packs[0], path = join(f.dir, 'models', pack.id, pack.files[0].name), state = join(f.dir, 'models', 'state.json');
  await writeFile(path, Buffer.alloc(payload.length));
  let next = await f.open();
  await until(() => byId(next).state === 'paused');
  assert.equal(next.info().active, null);
  await next.close();
  // The file is wrong, but the note says that this very file was checked: it is believed without reading.
  const saved = JSON.parse(await readFile(state, 'utf8')), now = await lstat(path, { bigint: true });
  saved.verified[pack.id + '/' + pack.files[0].name] = [now.dev, now.ino, now.size, now.mtimeNs, now.ctimeNs].join(':');
  await writeFile(state, JSON.stringify(saved));
  next = await f.open();
  assert.equal(byId(next).state, 'ready');
});

test('files that nobody has read yet, from a backup for example, are read after the start, and the pack is in use again', async t => {
  const f = await fixture(t, (req, res) => full(res)), state = join(f.dir, 'models', 'state.json');
  await f.models.install('light');
  await until(() => f.models.info().active === 'light');
  await f.models.close();
  const note = JSON.parse(await readFile(state, 'utf8')), requests = f.requests.length;
  await writeFile(state, JSON.stringify({ ...note, verified: {} }));
  let next = await f.open();
  assert.deepEqual([byId(next).state, byId(next).done, next.info().active], ['downloading', byId(next).bytes, null], 'the window does not wait for it');
  assert.equal(byId(next, 'standard').state, 'none');
  await next.close(); // in the middle of it: the choice stays
  assert.equal(JSON.parse(await readFile(state, 'utf8')).active, 'light');
  next = await f.open();
  const told = []; next.onActive(id => told.push(id));
  await until(() => told.length); // told once the note is written
  assert.equal(next.info().active, 'light'); assert.equal(byId(next).state, 'ready'); assert.deepEqual(told, ['light']);
  await next.close();
  assert.deepEqual(Object.keys(JSON.parse(await readFile(state, 'utf8')).verified).sort(), Object.keys(note.verified).sort());
  assert.equal(f.requests.length, requests, 'nothing is downloaded for it');
});

test('what was checked is noted file by file, so closing during the second file does not read the first one again', async t => {
  let files = 0;
  const f = await fixture(t, (req, res) => {
    if (!files++) return full(res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 1000));
  }, {}, pack => { if (pack.id === 'light') pack.files.push({ ...pack.files[0], role: 'draft', name: 'draft.gguf', url: pack.files[0].url.replace(/[^/]+$/, 'draft.gguf') }); });
  await f.models.install('light');
  await until(() => byId(f.models).done === runtime.length + payload.length + 1000);
  const first = 'light/' + f.manifest.packs[0].files[0].name, note = async () => JSON.parse(await readFile(join(f.dir, 'models', 'state.json'), 'utf8'));
  assert.ok(first in (await note()).verified, 'even when the app is cut off');
  await f.models.close();
  assert.equal((await note()).going, 'light'); assert.ok(first in (await note()).verified);
});

test('a started runtime, which the packs share, makes no other pack look started', async t => {
  const f = await fixture(t, (req, res) => full(res)), tool = f.manifest.runtimes[0];
  await f.models.close();
  await mkdir(join(f.dir, 'models', tool.id), { recursive: true });
  await writeFile(join(f.dir, 'models', tool.id, tool.file.name + '.part'), runtime.subarray(0, 4));
  await writeFile(join(f.dir, 'models', 'state.json'), JSON.stringify({ active: null, going: null, attempted: ['light'], verified: {} }));
  const next = await f.open();
  assert.deepEqual(next.info().packs.map(pack => [pack.state, pack.done]), [['paused', 4], ['none', 0], ['none', 0]]);
});

test('on a disk that is nearly full by now, the program unpacked at an earlier start still serves', async t => {
  let free = 50e9;
  const f = await fixture(t, (req, res) => full(res), { disk: async () => free }), tool = f.manifest.runtimes[0];
  await f.models.install('light');
  await until(() => f.models.info().active === 'light');
  free = 10;
  await assert.rejects(f.models.activeFiles(), { code: 'disk' });
  const program = join(f.dir, 'models', tool.id, 'verified-' + tool.file.sha256, tool.entry);
  await mkdir(dirname(program), { recursive: true });
  await writeFile(program, '', { mode: 0o700 });
  assert.equal((await f.models.activeFiles()).binary, program);
});

test('what went wrong is told in the language chosen since then', async t => {
  t.after(() => setLang('ko'));
  const f = await fixture(t, (req, res) => full(res, Buffer.alloc(payload.length, 1)));
  await f.models.install('light');
  await until(() => byId(f.models).state === 'error');
  assert.match(byId(f.models).error.message, /[가-힣]/);
  await speakIn('en');
  assert.match(byId(f.models).error.message, /^[^가-힣]+$/);
});

test('a lost line is waited for, and the part goes on where it was', async t => {
  const clock = fakeClock();
  let line = true;
  const f = await fixture(t, (req, res) => {
    if (!line) return res.destroy();
    if (req.headers.range) return remainder(req, res);
    res.writeHead(200, { 'Content-Length': payload.length });
    res.write(payload.subarray(0, 2048));
    line = false;
    setTimeout(() => res.destroy(), 35);
  }, { clock });
  await f.models.install('light');
  await until(() => byId(f.models).reason === 'offline' && clock.waiting.size);
  assert.equal(byId(f.models).state, 'paused');
  assert.equal(byId(f.models).done, runtime.length + 2048);
  const tries = f.requests.length;
  await f.models.install('light'); // the button: try now
  await until(() => f.requests.length > tries && byId(f.models).reason === 'offline' && clock.waiting.size);
  line = true;
  clock.tick();
  await until(() => byId(f.models).state === 'ready');
  assert.equal(byId(f.models).reason, null);
  assert.equal(f.requests.at(-1).range, 'bytes=2048-');
});

test('a hand-placed part goes on by Range', async t => {
  const f = await fixture(t, (req, res) => remainder(req, res));
  const pack = f.manifest.packs[0];
  await mkdir(join(f.dir, 'models', pack.id));
  await writeFile(join(f.dir, 'models', pack.id, pack.files[0].name + '.part'), payload.subarray(0, 5000));
  await f.models.install('light');
  await until(() => byId(f.models).state === 'ready');
  assert.equal(f.requests.at(-1).range, 'bytes=5000-');
});

test('install route passes pace and allowMetered and rejects other values', async () => {
  const calls = [];
  const routes = modelRoutes({ install: (id, options) => { calls.push(options); return {}; } });
  const post = body => routes(new Request('http://local/api/models/light/install', {
    method: 'POST', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }));
  assert.equal((await post()).status, 200);
  assert.equal((await routes(new Request('http://local/api/models/light/install', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '',
  }))).status, 200);
  calls.pop();
  assert.equal((await post({ pace: 'fast', allowMetered: true })).status, 200);
  assert.equal((await post({ pace: 'turbo' })).status, 400);
  assert.equal((await post({ allowMetered: 'yes' })).status, 400);
  assert.deepEqual(calls, [{ pace: undefined, allowMetered: undefined }, { pace: 'fast', allowMetered: true }]);
});
