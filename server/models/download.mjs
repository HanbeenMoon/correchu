import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rename, unlink, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

export class DownloadError extends Error {
  constructor(code, retry = false) {
    super(code);
    this.code = code;
    this.retry = retry;
  }
}

export async function regularFile(path) {
  const info = await lstat(path, { bigint: true }).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (info && !info.isFile()) throw new DownloadError('unsafe_file');
  return info;
}

const key = info => [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
/** The same bytes under another name: renaming changes only the ctime. */
const moved = (a, b) => ['dev', 'ino', 'size', 'mtimeNs'].every(name => a[name] === b[name]);

/** read: false answers at once, with null for a file of the right size that nobody has read yet. */
export async function verifiedFile(path, file, cache, signal, read = true) {
  const info = await regularFile(path);
  if (!info || info.size !== BigInt(file.bytes)) return false;
  if (cache.get(path) === key(info)) return true;
  if (!read) return null;
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat({ bigint: true });
    if (key(info) !== key(before)) return false;
    const hash = createHash('sha256');
    const stream = handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024, signal });
    for await (const chunk of stream) hash.update(chunk);
    if (hash.digest('hex') !== file.sha256
      || key(before) !== key(await handle.stat({ bigint: true }))
      || key(before) !== key(await regularFile(path) ?? {})) return false;
    cache.set(path, key(before));
    return true;
  } finally {
    await handle.close();
  }
}

export async function atomicJson(path, value) {
  const temp = path + '.new';
  await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
  await writeFile(temp, JSON.stringify(value) + '\n', { flag: 'wx', mode: 0o600 });
  await rename(temp, path);
}

async function allowedFetch(url, { fetcher, allowed, headers, signal }) {
  for (let n = 0; n <= 6; n++) {
    if (!allowed(url)) throw new DownloadError('forbidden_host');
    const response = await fetcher(url, { method: 'GET', redirect: 'manual', credentials: 'omit', headers, signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (!location) break;
    url = new URL(location, url);
  }
  throw new DownloadError('redirect');
}

export async function transfer(file, path, {
  fetcher, allowed, signal, cache, rate, retryDelays, onProgress, checkSpace,
}) {
  const part = path + '.part';
  let attempt = 0;
  while (true) {
    signal.throwIfAborted();
    try {
      if (!await verifiedFile(part, file, cache, signal)) {
        const size = Number((await regularFile(part))?.size ?? 0);
        if (size >= file.bytes) {
          await unlink(part);
          throw new DownloadError('hash');
        }
        await download(size);
        if (!await verifiedFile(part, file, cache, signal)) {
          await unlink(part);
          throw new DownloadError('hash');
        }
      }
      signal.throwIfAborted();
      const checked = await regularFile(part);
      await rename(part, path);
      const placed = await regularFile(path);
      if (cache.get(part) === key(checked) && moved(checked, placed)) cache.set(path, key(placed)); // 27 GB need not be read twice
      cache.delete(part);
      onProgress(file.bytes, 0);
      return;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error.retry || error instanceof TypeError) || attempt >= retryDelays.length) throw error;
      await sleep(retryDelays[attempt++], undefined, { signal });
    }
  }

  async function download(size) {
    // The address names one commit and the whole file is hashed at the end, so a part goes on without asking whether the file is still the same.
    const headers = { 'User-Agent': 'ModelDownloader/1', 'Accept-Encoding': 'identity', ...(size ? { Range: 'bytes=' + size + '-' } : {}) };
    await checkSpace();
    const controller = new AbortController();
    const requestSignal = AbortSignal.any([controller.signal, signal]);
    let timer;
    const armTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new DownloadError('network', true)), 30_000);
    };
    armTimeout();
    let response;
    try {
      response = await allowedFetch(new URL(file.url), { fetcher, allowed, headers, signal: requestSignal });
      if ([408, 425, 429].includes(response.status) || response.status >= 500) throw new DownloadError('network', true);
      let offset = 0;
      let end = file.bytes - 1;
      if (response.status === 206 && size) {
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
        if (!range || +range[1] !== size || +range[2] < size || +range[2] >= file.bytes
          || +range[3] !== file.bytes) throw new DownloadError('range');
        offset = size;
        end = +range[2];
      } else if (response.status !== 200) {
        throw new DownloadError('network');
      }
      const length = response.headers.get('content-length');
      if (!response.body || (length !== null && Number(length) !== end + 1 - offset)
        || ![null, 'identity'].includes(response.headers.get('content-encoding'))) throw new DownloadError('size', true);
      const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW
        | (offset ? constants.O_APPEND : constants.O_TRUNC);
      const handle = await open(part, flags, 0o600);
      try {
        if ((await handle.stat()).size !== offset) throw new DownloadError('range');
        let written = 0;
        let lastCheck = Date.now();
        const started = lastCheck;
        let mark = { at: started, written: 0 }; // the speed of the last seconds: the average since the start would hide a new pace for an hour
        let speed = null;
        onProgress(offset, 0);
        for await (const chunk of response.body) {
          requestSignal.throwIfAborted();
          armTimeout();
          if (offset + written + chunk.length > end + 1) throw new DownloadError('size');
          let cursor = 0;
          while (cursor < chunk.length) {
            const { bytesWritten } = await handle.write(chunk, cursor, chunk.length - cursor);
            if (!bytesWritten) throw new DownloadError('disk');
            cursor += bytesWritten;
          }
          written += chunk.length;
          const now = Date.now();
          const elapsed = now - started;
          if (now - mark.at >= 4000) {
            speed = 1000 * (written - mark.written) / (now - mark.at);
            mark = { at: now, written };
          }
          onProgress(offset + written, Math.round(speed ?? 1000 * written / Math.max(elapsed, 1)));
          if (Date.now() - lastCheck >= 1000) {
            await checkSpace();
            lastCheck = Date.now();
          }
          if (rate > 0) {
            const delay = 1000 * written / rate - elapsed;
            if (delay > 0) {
              clearTimeout(timer);
              await sleep(delay, undefined, { signal });
              armTimeout();
            }
          }
        }
        if (offset + written !== file.bytes) throw new DownloadError('truncated', true);
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (controller.signal.aborted && !signal.aborted) throw controller.signal.reason;
      throw error;
    } finally {
      clearTimeout(timer);
      if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
    }
  }
}
