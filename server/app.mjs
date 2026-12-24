import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { BRAND } from '../shared/brand.mjs';
import { ApiError, defaultDataDir, forbidden, invalid, missing, now, prepareDataDir, version } from './config.mjs';
import { acquireLock } from './lock.mjs';
import { checkId, createStore } from './store.mjs';
import { headers, serveStatic } from './static.mjs';
import { makeExport, range } from './export.mjs';
import { createEvents } from './events.mjs';
import { externalLink } from './links.mjs';
import { speakIn } from '../shared/i18n.mjs';
import { pageOf } from '../shared/source.mjs';

const mb = 1024 * 1024;
const readMethods = new Set(['GET', 'HEAD']);
const logGroups = new Set(['state', 'time', 'config', 'sessions', 'reactions', 'health', 'export', 'book', 'moves',
  'wipe', 'open-data-dir', 'open', 'phone', 'models', 'talk', 'events']);
export const appOrigin = BRAND.scheme + '://local';
export const json = (value, status = 200) => Response.json(value, { status });
export function failure(error) {
  const known = error instanceof ApiError || (Number.isInteger(error?.status) && typeof error?.code === 'string'
    && error.status >= 400 && error.status < 500);
  return json({ error: { code: known ? error.code : 'internal_error', message: known ? error.message : '지금은 할 수 없어요. 다시 해 보세요.' } },
    known ? error.status : 500);
}

export function pathParts(raw) {
  if (!raw.startsWith('/') || raw.startsWith('//')) throw invalid();
  return raw.split('/').slice(1).map(segment => {
    let value;
    try { value = decodeURIComponent(segment); } catch { throw invalid(); }
    if (value === '.' || value === '..' || /[/\\\x00-\x1f\x7f]/.test(value)) throw invalid();
    return value;
  });
}

export function secure(response) {
  for (const [name, value] of Object.entries(headers)) {
    if (!response.headers.has(name) || name !== 'Cache-Control') response.headers.set(name, value);
  }
  return response;
}

async function* body(req, limit, timeout, signal) {
  const tooBig = () => new ApiError(413, 'too_large', '보낸 데이터가 너무 커요.');
  if (Number(req.headers.get('content-length')) > limit) throw tooBig();
  if (!req.body) return;
  const slow = new ApiError(408, 'body_timeout', '너무 오래 걸려서 멈췄어요. 다시 해 보세요.');
  const reader = req.body.getReader();
  let abort, timer;
  const deadline = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => reject(slow), timeout);
  });
  let size = 0, done = false;
  try {
    while (!done) {
      const next = await Promise.race([reader.read(), deadline]);
      done = next.done;
      if (done) break;
      size += next.value.byteLength;
      if (size > limit) throw tooBig();
      yield next.value;
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    if (!done) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function readObject(request, limit, timeout, signal) {
  const chunks = [];
  for await (const chunk of body(request, limit, timeout, signal)) chunks.push(chunk);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw invalid(); }
}

export async function createApp({
  dataDir = defaultDataDir(), os = {}, link, models, talk, phoneRoutes, modelRoutes, createServices, log,
  bodyTimeoutMs = 15_000, videoTimeoutMs = 600_000, beatMs = 10_000, sample = false, // sample: see sample.mjs
} = {}) {
  const root = await prepareDataDir(dataDir);
  const release = await acquireLock(root);
  const shutdown = new AbortController();
  const active = new Set();
  let closing, store, events, routes, phoneSnapshot, sync, rev = 0;
  try {
    try { await (await open(join(root, '.metadata_never_index'), 'wx', 0o600)).close(); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    store = await createStore(root);
    events = createEvents({
      phone: () => phoneSnapshot?.() ?? link?.info?.() ?? { state: 'off' },
      models: () => models?.info?.() ?? null,
      talk: () => talk?.info?.() ?? null,
      book: () => ({ rev }),
    }, beatMs);
    ({ rev } = await store.book().catch(() => ({ rev: 0 }))); // one that cannot be read says so where it is asked for; the rest of the app works
    if (createServices) {
      ({ link, models, talk, phoneRoutes, modelRoutes, phoneSnapshot, sync } =
        await createServices({ dataDir: root, emit: events.emit, os, store, changeBook }));
    }
    routes = [phoneRoutes?.(link), modelRoutes?.(models, talk)].filter(Boolean);
  } catch (error) {
    events?.close();
    await stopServices();
    release();
    throw error;
  }

  /** Every way to change the book goes through here, so that each open window and the phone hear of it. */
  async function changeBook(acts, phone) {
    const changed = await store.changeBook(acts, phone);
    if (changed.book.rev !== rev) {
      ({ rev } = changed.book);
      events.emit('book', { rev });
      sync?.changed();
    }
    return changed;
  }

  function stopServices() {
    return Promise.allSettled([sync, link, models, talk].map(async service => service?.close?.()));
  }

  async function localRoutes(req, url, segments, signal) {
    const dataDir = root;
    const params = url.searchParams;
    const readJson = () => readObject(req, 8 * mb, bodyTimeoutMs, signal);
    const [, type] = segments;
    if (segments.length === 2) {
      if (req.method === 'GET') {
        if (type === 'state') {
          const [sessions, reactions, config, bytes, videoBytes, , damagedBooks] = await Promise.all([
            store.list('sessions'), store.list('reactions'), store.config(), store.bytes(), store.videoBytes(), store.book().catch(() => null), store.damagedBooks(), // reading it is what puts a damaged one aside
          ]);
          return json({ app: BRAND.id, version, ...(sample ? { sample } : {}), icon: Boolean(os.openPath), now: now(), dataDir, node: process.version, bytes, videoBytes, phone: link?.info?.() ?? { state: 'off' }, config, damagedBook: damagedBooks.at(-1) ?? null,
            counts: { sessions: sessions.documents.length, reactions: reactions.documents.length } });
        }
        if (type === 'time') return json({ now: now() });
        if (type === 'config') return json(await store.config());
        if (type === 'health') return json({ health: await store.health() });
        if (type === 'book') return json(await store.book());
        if (type === 'export') {
          const file = await makeExport(store, params);
          return new Response(file.body, { headers: { 'Content-Type': file.contentType, 'Content-Disposition': 'attachment; filename="' + file.name + '"' } });
        }
        if (['sessions', 'reactions'].includes(type)) {
          const { documents, problems } = await store.list(type);
          const result = type === 'sessions' ? documents.filter(range(params))
            .map(({ id, date, kind, startedAt, endedAt, env, plan, summary }) => ({ id, date, kind, startedAt, endedAt, env: { place: env?.place ?? '' }, ...(plan ? { plan } : {}), summary })) : documents;
          return json({ [type]: result, problems });
        }
      }
      if (type === 'config' && req.method === 'PUT') {
        const patch = await readJson(), config = await store.saveConfig(patch);
        if ('lang' in patch) await speakIn(config.lang);
        sync?.changed();
        return json(config);
      }
      if (type === 'book' && req.method === 'POST') {
        const { acts } = (await readJson()) ?? {};
        if (!Array.isArray(acts) || !acts.length || acts.length > 100) throw invalid();
        return json((await changeBook(acts)).book);
      }
      if (type === 'health' && req.method === 'PUT') {
        const { health, begun } = (await readJson()) ?? {};
        return json(await store.saveHealth(health, begun));
      }
      if (type === 'health' && req.method === 'DELETE') return json(await store.deleteHealth());
      if (type === 'wipe' && req.method === 'POST') {
        const { confirm } = (await readJson()) ?? {};
        if (confirm === '영상 삭제') return json(await store.wipe(['video']));
        if (confirm !== '모두 삭제') throw invalid();
        const wiped = await store.wipe();
        ({ rev } = await store.book());
        events.emit('book', { rev });
        sync?.wiped();
        return json(wiped);
      }
      if (type === 'open-data-dir' && req.method === 'POST') {
        if (!os.openPath) throw new ApiError(501, 'unsupported', '이 기능은 맥에서 쓸 수 있어요.');
        const error = await os.openPath(dataDir);
        if (error) throw new ApiError(500, 'open_failed', '데이터 폴더를 열 수 없어요.');
        return json({ ok: true });
      }
    }
    return null;
  }

  async function recordRoutes(req, _url, segments, signal) {
    const [, type, key, captureType, capture] = segments;
    const readJson = limit => readObject(req, limit ?? 8 * mb, bodyTimeoutMs, signal);
    if (segments.length === 3 && ['sessions', 'reactions'].includes(type)) {
      if (req.method === 'GET') return json(await store.get(type, key));
      if (req.method === 'PUT') {
        const doc = await readJson();
        if (type === 'sessions' && doc?.app && typeof doc.app === 'object' && !doc.app.version) doc.app.version = version; // which app wrote the record
        const saved = await store.put(type, key, doc);
        sync?.changed();
        return json(saved);
      }
      if (req.method === 'DELETE') {
        const gone = await store.delete(type, key);
        sync?.changed();
        return json(gone);
      }
    }
    // The person's own video of a movement and one picture of it. The book says what kind of video it is.
    if (segments.length === 4 && type === 'moves' && ['video', 'picture'].includes(captureType)) {
      if (readMethods.has(req.method)) {
        const source = captureType === 'video' ? (await store.book()).moves.find(move => move.id === key)?.source : null;
        // Chrome plays what comes from an iPhone or a Mac, but only under the name of the other wrapper.
        return store.moveFile(key, captureType, captureType === 'picture' ? 'image/jpeg' : (source?.type ?? 'video/mp4').replace('quicktime', 'mp4'), req);
      }
      if (req.method === 'PUT') {
        const kind = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
        if (captureType === 'video' ? !/^video\/[\w.+-]{2,40}$/.test(kind) : kind !== 'image/jpeg') {
          throw new ApiError(415, 'invalid_type', captureType === 'video' ? '영상 파일만 넣을 수 있어요.' : 'JPEG 사진만 저장할 수 있어요.');
        }
        const picture = captureType === 'picture';
        return json(await store.saveMoveFile(key, captureType, () => body(req, picture ? mb : 2048 * mb, picture ? bodyTimeoutMs : videoTimeoutMs, signal)));
      }
    }
    if (segments.length === 5 && type === 'sessions') {
      checkId(key);
      checkId(capture);
      if (captureType === 'series') {
        if (req.method === 'GET') return json(await store.series(key, capture));
        if (req.method === 'PUT') return json(await store.saveSeries(key, capture, await readJson(64 * mb)));
      }
      if (captureType === 'video' && readMethods.has(req.method)) {
        return store.video(key, capture, req);
      }
      if (captureType === 'video' && req.method === 'PUT') {
        return json(await store.saveVideo(key, capture, async function* () {
          if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'video/webm') {
            throw new ApiError(415, 'invalid_type', 'WebM 영상만 저장할 수 있어요.');
          }
          yield* body(req, 1024 * mb, videoTimeoutMs, signal);
        }));
      }
    }
    return null;
  }

  async function handle(req) {
    const started = now();
    let logPath = '/';
    let response;
    try {
      if (closing) throw new ApiError(503, 'unavailable', '잠시 후 다시 시도하세요.');
      const url = new URL(req.url);
      const origin = url.protocol + '//' + url.host;
      if (url.username || url.password || (origin !== appOrigin &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) throw forbidden();
      const from = req.headers.get('origin');
      if ((from !== null && from !== origin) || ['cross-site', 'same-site'].includes(req.headers.get('sec-fetch-site')) ||
          (!readMethods.has(req.method) && req.headers.get('x-app') !== '1')) throw forbidden();
      const segments = pathParts(url.pathname);
      const signal = AbortSignal.any([req.signal, shutdown.signal]);
      if (segments[0] === 'api') {
        if (logGroups.has(segments[1])) logPath += 'api/' + segments[1];
        if (url.pathname === '/api/events' && req.method === 'GET') response = events.open(signal);
        else if (url.pathname === '/api/open' && req.method === 'POST') {
          const value = await readObject(req, 8192, bodyTimeoutMs, signal);
          const own = (await store.book().catch(() => ({ moves: [] }))).moves.map(move => pageOf(move.source)); // a book nobody can read keeps no other link shut
          const target = externalLink(value?.url, own);
          if (!os.openExternal) throw new ApiError(501, 'unsupported', '이 기능은 맥에서 쓸 수 있어요.');
          await os.openExternal(target);
          response = json({ ok: true });
        } else {
          for (const route of routes) {
            response = await route(req, url);
            if (response) break;
          }
          response ??= await localRoutes(req, url, segments, signal);
          response ??= await recordRoutes(req, url, segments, signal);
        }
      } else if (readMethods.has(req.method)) {
        response = await serveStatic(req, segments);
      }
      if (!response) throw missing();
    } catch (error) { response = failure(error); }
    if (typeof log === 'function') log(req.method, logPath, response.status, Math.round(now() - started) + 'ms');
    secure(response);
    if (sample) response.headers.set('Permissions-Policy', headers['Permissions-Policy'].replace('camera=(self)', 'camera=()')); // an invented person has no camera
    return response;
  }

  return {
    dataDir: root,
    emit: events.emit,
    loading: () => models?.loading?.() ?? { going: false, moving: false },
    fetch(request) {
      const task = handle(request);
      active.add(task);
      task.then(() => active.delete(task), () => active.delete(task));
      return task;
    },
    close() {
      return closing ??= Promise.resolve().then(async () => {
        shutdown.abort();
        events.close();
        try { await Promise.all([stopServices(), Promise.allSettled(active)]); }
        finally { release(); }
      });
    },
  };
}
