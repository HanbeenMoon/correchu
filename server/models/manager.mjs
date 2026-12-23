import { execFile } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import os from 'node:os';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { t } from '../../shared/i18n.mjs';
import { freeBytes, GB, getHardware } from './hardware.mjs';
import { downloadURL, loadManifest, validateManifest } from './manifest.mjs';
import { recommend } from './recommend.mjs';
import { atomicJson, DownloadError, regularFile, transfer, verifiedFile } from './download.mjs';

const exec = promisify(execFile);
const releaseFile = (runtime, base) => join(base, runtime.id, runtime.file.name);
export const modelError = (status, code, message) => Object.assign(new Error(message), { status, code });

const errorText = {
  disk: () => t`빈 저장 공간이 부족해요.`,
  hash: () => t`파일이 원본과 달라요. 다시 받아 주세요.`,
  forbidden_host: () => t`허용된 다운로드 주소가 아니에요.`,
  unsafe_file: () => t`모델 폴더에 쓸 수 없는 파일이 있어요.`,
};
const problem = code => ({ code, message: (errorText[code] ?? (() => t`모델을 받지 못했어요. 다시 해 보세요.`))() });

// Default routes handed out by iPhone and Android hotspots. Anything unreadable counts as not metered.
const HOTSPOTS = new Set(['172.20.10.1', '192.0.0.1', '192.168.43.1', '192.168.49.1']);
export async function hotspot(platform, run = exec) {
  if (platform !== 'darwin') return false;
  try {
    const { stdout } = await run('/sbin/route', ['-n', 'get', 'default'], { timeout: 2000, maxBuffer: 64 * 1024 });
    return HOTSPOTS.has(/^\s*gateway:\s*(\S+)/m.exec(stdout)?.[1]);
  } catch { return false; }
}

async function privateDir(path) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  if (!(await lstat(path)).isDirectory()) throw new DownloadError('unsafe_file');
  await chmod(path, 0o700);
  return path;
}

export async function createModels({
  dataDir, emit = () => {}, hardware: detect = getHardware, platform = os.platform(),
  manifest: injected, fetcher = fetch, allowed = downloadURL, disk = freeBytes,
  reserveBytes = 2 * GB, rates = { gentle: 1_000_000, fast: 8 * 1024 * 1024 }, retryDelays = [500, 1500, 4000],
  network = () => hotspot(platform),
  clock = { now: Date.now, sleep: (ms, signal) => sleep(ms, undefined, { signal }) },
} = {}) {
  const manifest = injected ? validateManifest(injected) : await loadManifest();
  const root = await privateDir(join(dataDir, 'models'));
  const stateFile = join(root, 'state.json');
  const cache = new Map();
  const records = new Map(manifest.packs.map(pack => [pack.id, {
    state: 'none', done: 0, perSec: 0, error: null, remaining: 0, pace: 'gentle',
  }]));
  let hardware = await detect(root);
  let active = null;
  let operation = null;
  let closed = false;
  let extraction = null;
  const listeners = new Set();
  const attempted = new Set();
  const unread = new Set(); // packs with whole files that nobody has read yet
  let going = null; // the pack whose download goes on at the next start
  let resume = null; // the pack that was going when the app was closed

  function packFor(id) {
    const pack = manifest.packs.find(item => item.id === id);
    if (!pack) throw modelError(404, 'unknown_pack', t`모델을 찾을 수 없어요.`);
    return pack;
  }
  const runtimeFor = pack => manifest.runtimes.find(item => item.id === pack.runtime);
  const packDir = pack => join(root, pack.id);
  function filesFor(pack) {
    const runtime = runtimeFor(pack);
    return [
      [runtime.file, releaseFile(runtime, root)],
      ...pack.files.map(file => [file, join(packDir(pack), file.name)]),
    ];
  }
  const total = pack => filesFor(pack).reduce((n, [file]) => n + file.bytes, 0);
  const paths = [...new Set(manifest.packs.flatMap(pack => filesFor(pack).map(([, path]) => path)))];
  const verified = () => Object.fromEntries(paths.filter(path => cache.has(path)).map(path => [relative(root, path), cache.get(path)]));
  const saveState = (id = active) => atomicJson(stateFile, { active: id, going, attempted: [...attempted], verified: verified() });
  const checking = pack => operation?.kind === 'check' && unread.has(pack.id);
  function info() {
    const remaining = Object.fromEntries([...records].map(([id, value]) => [id, value.remaining / GB]));
    const { recommended, packs } = recommend(manifest, hardware, { platform, remaining });
    return { hardware: { ...hardware }, recommended, active, packs: packs.map(pack => {
      const { state, done, perSec, error: code, pace } = records.get(pack.id);
      const installing = operation?.kind === 'install' && operation.id === pack.id;
      const reason = installing ? operation.reason ?? null : null;
      return { ...pack, state: checking(pack) || (installing && !reason) ? 'downloading' : installing ? 'paused' : state, done, perSec, pace, reason,
        error: installing || !code ? null : code === 'incompatible' ? { code, message: pack.why } : problem(code) }; // in words only here: the language may have changed since
    }) };
  }
  const publish = () => emit('models', info());
  function activeChanged() {
    return Promise.allSettled([...listeners].map(async listener => listener(active)));
  }
  const refreshDisk = async () => {
    hardware = { ...hardware, freeDiskGB: await disk(root) / GB };
    return hardware.freeDiskGB * GB;
  };

  async function inspect(pack, signal, read = true) {
    const record = records.get(pack.id);
    for (const path of [packDir(pack), join(root, pack.runtime)]) {
      const dir = await lstat(path).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (dir && !dir.isDirectory()) throw new DownloadError('unsafe_file');
    }
    let done = 0;
    let own = false;
    let unknown = false;
    for (const [file, path] of filesFor(pack)) {
      signal?.throwIfAborted();
      const whole = await verifiedFile(path, file, cache, signal, read);
      if (whole !== false) {
        done += file.bytes;
        if (file.role !== 'runtime') own = true;
        if (whole === null) unknown = true;
      } else {
        const part = Number((await regularFile(path + '.part'))?.size ?? 0);
        if (part > 0 && part <= file.bytes) {
          done += Math.min(part, file.bytes - 1);
          if (file.role !== 'runtime') own = true; // the packs share the runtime
        } else if (file.role !== 'runtime' && await regularFile(path)) {
          own = true;
        }
      }
    }
    if (own && unknown) unread.add(pack.id); else unread.delete(pack.id);
    const begun = own || attempted.has(pack.id);
    record.state = done === total(pack) && !unread.has(pack.id) ? 'ready' : begun ? 'paused' : 'none';
    record.done = begun ? done : 0;
    record.remaining = remainingBytes(pack, done);
    record.perSec = 0;
  }

  function remainingBytes(pack, done) {
    return done === total(pack) ? 0 : total(pack) - done + runtimeFor(pack).expandedBytes + reserveBytes;
  }

  async function inspectAll(signal, read) {
    for (const pack of manifest.packs) {
      try { await inspect(pack, signal, read); }
      catch (error) {
        signal?.throwIfAborted();
        Object.assign(records.get(pack.id), { state: 'error', error: error.code ?? 'failed', remaining: pack.needs.diskGB * GB });
      }
    }
  }

  const saved = await regularFile(stateFile) ? await readFile(stateFile, 'utf8').then(JSON.parse).catch(() => null) : null;
  if (Array.isArray(saved?.attempted)) for (const id of saved.attempted) if (records.has(id)) attempted.add(id);
  // Reading 27 GB would keep the window waiting at every start: a file that was checked once is believed until it changes.
  for (const path of paths) {
    const checked = saved?.verified?.[relative(root, path)];
    if (typeof checked === 'string') cache.set(path, checked);
  }
  await inspectAll(undefined, false);
  await refreshDisk();
  const takeUp = () => { if (records.get(saved?.active)?.state === 'ready' && info().packs.find(pack => pack.id === saved.active)?.fits) active = saved.active; };
  takeUp();

  function lock(id, kind) {
    if (closed) throw modelError(409, 'closed', t`앱을 닫는 중이에요.`);
    if (operation) throw modelError(409, 'models_busy', t`다른 모델을 받고 있어요. 끝나면 다시 해 보세요.`);
    operation = { id, kind, controller: new AbortController(), promise: null };
    return operation;
  }

  function run(job, work) {
    job.promise = Promise.resolve().then(() => work(job.controller.signal)).finally(() => {
      if (operation === job) operation = null;
      publish();
    });
    return job.promise;
  }

  const blocked = async job => !job.allowMetered && await network().catch(() => false) === true && !job.allowMetered;

  // The cap is applied here, chunk by chunk, so a new pace takes effect on the running transfer.
  const paced = (record, signal) => async (url, init) => {
    const response = await fetcher(url, init);
    if (!response.body) return response;
    let due = 0;
    const body = response.body.pipeThrough(new TransformStream({
      async transform(chunk, controller) {
        due = Math.max(due, clock.now() - 100) + 1000 * chunk.length / rates[record.pace];
        const delay = due - clock.now();
        if (delay > 0) await clock.sleep(delay, signal);
        controller.enqueue(chunk);
      },
    }));
    return new Response(body, { status: response.status, headers: response.headers });
  };

  /** Holds for a minute, or until the person presses the button. */
  async function hold(job, reason, signal) {
    signal.throwIfAborted();
    if (job.reason !== reason) {
      job.reason = reason;
      records.get(job.id).perSec = 0;
      publish();
    }
    await clock.sleep(60_000, AbortSignal.any([signal, job.wake.signal])).catch(() => {});
    signal.throwIfAborted();
  }

  // Fetches one file. On a hotspot and without a line it holds and looks again every minute, for as long as it takes.
  async function fetchFile(job, file, path, options, signal) {
    const record = records.get(job.id);
    const onProgress = (...progress) => {
      options.onProgress(...progress);
      if (!job.reason) return;
      job.reason = null;
      publish();
    };
    while (!await verifiedFile(path, file, cache, signal)) {
      job.wake = new AbortController();
      // A complete .part needs no network.
      if (!await verifiedFile(path + '.part', file, cache, signal) && await blocked(job)) {
        await hold(job, 'hotspot', signal);
        continue;
      }
      signal.throwIfAborted();
      const cut = new AbortController();
      const over = new AbortController();
      const both = AbortSignal.any([signal, cut.signal]);
      void (async () => {
        while (!over.signal.aborted) {
          await clock.sleep(60_000, over.signal);
          if (await blocked(job)) return cut.abort();
        }
      })().catch(() => {});
      try {
        // A bad hand-placed file is preserved until a checked replacement is ready.
        await transfer(file, path, { ...options, onProgress, signal: both, fetcher: paced(record, both), rate: 0 });
      } catch (error) {
        if (signal.aborted) throw error;
        if (cut.signal.aborted) continue;
        if (!error.retry && !(error instanceof TypeError)) throw error;
        over.abort();
        await hold(job, 'offline', signal);
      } finally {
        over.abort();
      }
    }
  }

  async function install(id, { pace, allowMetered } = {}) {
    const pack = packFor(id);
    const record = records.get(id);
    if (operation?.kind === 'install' && operation.id === id) {
      if (pace) record.pace = pace;
      if (allowMetered !== undefined) operation.allowMetered = allowMetered;
      operation.wake?.abort(); // whoever presses the button does not want to wait for the minute to pass
      publish();
      return info();
    }
    if (operation?.kind === 'check') await operation.promise; // files are only being read: the wish waits for its turn
    const job = lock(id, 'install');
    job.allowMetered = allowMetered === true;
    if (pace) record.pace = pace;
    record.state = 'downloading';
    record.error = null;
    publish();
    void run(job, async signal => {
      let done = 0;
      let lastEmit = 0;
      try {
        attempted.add(id);
        going = id;
        await saveState();
        await privateDir(packDir(pack));
        await privateDir(join(root, pack.runtime));
        await inspect(pack, signal);
        const fit = info().packs.find(item => item.id === id);
        if (platform !== runtimeFor(pack).platform || hardware.arch !== pack.needs.arch || hardware.memoryGB < pack.needs.memoryGB) {
          throw modelError(409, 'incompatible', fit.why);
        }
        record.state = 'downloading';
        const checkSpace = async () => {
          const free = await refreshDisk();
          if (free < record.remaining) throw new DownloadError('disk');
        };
        if (record.remaining) await checkSpace();
        for (const [file, path] of filesFor(pack)) {
          signal.throwIfAborted();
          await fetchFile(job, file, path, { allowed, cache, retryDelays, checkSpace, onProgress(bytes, perSec) {
            const next = done + bytes;
            record.done = next;
            record.perSec = perSec;
            record.remaining = remainingBytes(pack, next);
            if (Date.now() - lastEmit >= 250) {
              lastEmit = Date.now();
              publish();
            }
          } }, signal);
          done += file.bytes;
          await saveState(); // what was read is not read again, also when the app is cut off now
        }
        await inspectAll(signal);
        records.get(id).error = null;
      } catch (error) {
        if (signal.aborted) {
          await inspectAll();
          if (record.state !== 'ready') record.state = 'paused';
        } else {
          try { await inspect(pack, signal); } catch {}
          record.state = 'error';
          record.error = error.code === 'ENOSPC' ? 'disk' : error.code ?? 'failed';
        }
      }
      record.perSec = 0;
      // Closing the app is no pause: the download goes on at the next start.
      if (!closed) {
        going = null;
        const first = active === null && record.state === 'ready';
        if (first) active = id; // somebody who gets a model wants to use it
        await saveState();
        if (first) await activeChanged();
      }
      await refreshDisk().catch(() => {});
    }).catch(() => {});
    return info();
  }

  /** Files from a backup or put there by hand. Reading 27 GB takes a while, so the window does not wait for it. */
  function check() {
    return run(lock(null, 'check'), async signal => {
      try {
        await inspectAll(signal);
        if (active === null) takeUp();
        await saveState();
        if (active) await activeChanged();
      } catch {}
    });
  }

  async function pause(id) {
    packFor(id);
    if (resume === id) resume = null;
    if (operation?.kind === 'check' || (operation?.kind === 'install' && operation.id === id)) {
      operation.controller.abort();
      await operation.promise;
    }
    return info();
  }

  async function setActive(id) {
    if (id !== null) packFor(id);
    return run(lock(id, 'activate'), async () => {
      if (id !== null && (!info().packs.find(pack => pack.id === id)?.fits || records.get(id).state !== 'ready')) {
        throw modelError(409, 'not_ready', t`사용할 준비가 된 모델 팩을 골라 주세요.`);
      }
      await saveState(id);
      active = id;
      await activeChanged();
      return info();
    });
  }

  async function remove(id) {
    const pack = packFor(id);
    await pause(id);
    return run(lock(id, 'remove'), async () => {
      if (active === id) {
        await saveState(null);
        active = null;
        await activeChanged();
        await extraction?.promise.catch(() => {});
      }
      await rm(packDir(pack), { recursive: true, force: true });
      attempted.delete(id);
      for (const [, path] of filesFor(pack).slice(1)) cache.delete(path);
      await saveState();
      await inspectAll();
      await refreshDisk();
      return info();
    });
  }

  async function unpack(runtime, archive) {
    const parent = join(root, runtime.id);
    const destination = join(parent, 'verified-' + runtime.file.sha256);
    const executable = join(destination, runtime.entry);
    if (extraction?.runtime === runtime.id) return extraction.promise;
    const promise = (async () => {
      if (await disk(root) < runtime.expandedBytes + reserveBytes) {
        // Nearly full by now: what was unpacked at an earlier start still serves.
        if (await regularFile(executable).catch(() => null)) return executable;
        throw new DownloadError('disk');
      }
      const temporary = await mkdtemp(join(parent, '.extract-'));
      try {
        await exec('/usr/bin/tar', ['-xzf', archive, '-C', temporary], {
          timeout: 30_000, maxBuffer: 64 * 1024, env: { PATH: '/usr/bin:/bin' },
        });
        const entry = await regularFile(join(temporary, runtime.entry));
        if (!entry || !(entry.mode & 0o100n)) throw new DownloadError('runtime');
        // The verified release archive is the sole source of both the server and its sibling dylibs.
        await rm(destination, { recursive: true, force: true });
        await rename(temporary, destination);
        return executable;
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    })();
    extraction = { runtime: runtime.id, promise };
    try { return await promise; }
    catch (error) {
      if (extraction?.promise === promise) extraction = null;
      throw error;
    }
  }

  async function activeFiles({ signal } = {}) {
    const id = active;
    if (closed || !id || records.get(id).state !== 'ready') return null;
    const pack = packFor(id);
    const [[runtimeFile, archive], ...files] = filesFor(pack);
    for (const [file, path] of [[runtimeFile, archive], ...files]) {
      if (!await verifiedFile(path, file, cache, signal)) {
        if (active === id) {
          active = null;
          void activeChanged();
          Object.assign(records.get(id), { state: 'error', error: 'hash' });
          publish();
        }
        return null;
      }
    }
    const binary = await unpack(runtimeFor(pack), archive);
    if (active !== id || closed || signal?.aborted) return null;
    return { id, binary, ...Object.fromEntries(files.map(([file, path]) => [file.role, path])) };
  }

  resume = saved?.going ?? null;
  const goOn = async () => { if (!closed && records.get(resume)?.state === 'paused') await install(resume); };
  if (unread.size) void check().then(goOn).catch(() => {});
  else await goOn();

  return {
    info, manifest, install, pause, remove, setActive, activeFiles,
    /** going: a download is under way, or waits for a line it may use. moving: bytes are coming in. */
    loading() {
      const going = operation?.kind === 'install';
      return { going, moving: going && !operation.reason };
    },
    onActive(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async close() {
      closed = true;
      operation?.controller.abort();
      await operation?.promise;
      await extraction?.promise.catch(() => {});
    },
  };
}
