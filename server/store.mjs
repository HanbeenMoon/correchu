import { constants, createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { change, checkBook, emptyBook, namesOf, routinesOf } from '../shared/book.mjs';
import { checkHealth, mergeHealth } from '../shared/health.mjs';
import { ApiError, defaults, deviceSettings, invalid, missing } from './config.mjs';
import { sendRange } from './static.mjs';

const zip = promisify(gzip);
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const folders = ['sessions', 'series', 'video', 'reactions', 'moves'];
/** Files that belong to a movement of the person's own: the video they gave the app, and one picture of it. */
const movePattern = /^my_[a-z0-9]{6,20}$/, moveFiles = { video: '.video', picture: '.jpg' };
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
/** How many changes of the book are remembered with their time, the newest. */
const mostTimes = 1000;
/**
 * Did somebody else change or delete the same thing, so that what a phone brings from an older copy must not replace it?
 * times: id or day -> [when, on which phone, or '' for this Mac]. at: when it was changed on the phone `id`.
 */
function outdated(book, act, times, { at, id }) {
  const other = name => times.has(name) && times.get(name)[1] !== id;
  const thing = act.move ?? act.routine ?? act.once ?? (act.do === 'rule' ? act.rule : null);
  const deleted = thing && other(thing.id) && ![...book.moves, ...routinesOf(book), ...book.rules, ...book.once].some(x => x.id === thing.id);
  return deleted || namesOf(act).some(name => other(name) && times.get(name)[0] > at);
}
/** The phone is not told what the camera has learned about a movement, so its copy says nothing about that either. */
function keepLearned(book, act) {
  if (act?.do !== 'move' || !isObject(act.move)) return act;
  const old = book.moves.find(move => move.id === act.move.id), page = move => move?.source?.ref ?? move?.source?.url;
  return { ...act, move: { ...act.move, learned: old && page(old) === page(act.move) ? old.learned : null } };
}
export function checkId(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw invalid();
  return value;
}
export function checkDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) throw invalid();
  return value;
}

function validate(type, key, doc) {
  if (!isObject(doc) || doc.schema !== 1) throw invalid();
  if (type === 'reactions') {
    if (doc.date !== checkDate(key)) throw invalid();
    if (doc.forSession != null) checkId(doc.forSession);
  } else {
    if (doc.id !== checkId(key)) throw invalid();
    if (type === 'sessions') checkDate(doc.date);
  }
}

async function entries(dir) {
  return readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
}

export async function privateDir(dir) {
  await mkdir(dir, { mode: 0o700 }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  if (!(await lstat(dir)).isDirectory()) throw new Error('데이터 폴더를 확인하세요.');
}

export async function atomic(path, data) {
  const temp = join(dirname(path), '.' + randomUUID());
  try {
    // Open first: a write stream that is still opening when the upload fails would create the file after the clean-up.
    const file = await open(temp, 'wx', 0o600);
    try {
      await file.writeFile(data);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

/** What a crash left half written: it may hold a video or a record, and nothing else would ever delete it. */
async function removeUnfinished(dir, deep) {
  for (const entry of await entries(dir)) {
    const path = join(dir, entry.name);
    if (entry.isFile() && /^\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.name)) await rm(path, { force: true });
    else if (deep && entry.isDirectory()) await removeUnfinished(path, true);
  }
}

/** A file that cannot be read any more goes beside the others, so that one of them never keeps the whole app from starting. */
const setAside = path => rename(path, path + '.damaged');
const damagedBook = /^book\.json\.damaged/;

async function readJson(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new Error('파일을 읽을 수 없어요.');
    return JSON.parse(await file.readFile('utf8'));
  } finally {
    await file.close();
  }
}

export async function createStore(root) {
  await Promise.all(folders.map(folder => privateDir(join(root, folder))));
  await chmod(root, 0o700);
  for (const folder of ['', ...folders]) await removeUnfinished(join(root, folder), folder !== '');
  let pending = Promise.resolve();
  let videoGeneration = 0;
  const deletedPath = join(root, 'deleted.json');
  let deleted = await readJson(deletedPath).catch(error => {
    if (error.code === 'ENOENT') return { wipedAt: null, ids: [] };
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  });
  if (!isObject(deleted) || ![deleted.wipedAt, deleted.healthAt ?? null].every(at => at === null || Number.isFinite(at)) ||
      !Array.isArray(deleted.ids) || deleted.ids.length > 1000 || !deleted.ids.every(id => typeof id === 'string' && idPattern.test(id))) {
    await setAside(deletedPath);
    deleted = { wipedAt: null, ids: [] };
  }

  async function saveDeleted(next) {
    await atomic(deletedPath, JSON.stringify(next));
    deleted = next;
  }
  for (const key of ['wipedAt', 'healthAt']) if (deleted[key] > Date.now()) await saveDeleted({ ...deleted, [key]: Date.now() });

  /** Was this begun before the deletion? One in the future was noted by a clock that ran ahead: what began since it was set right is new. */
  async function undone(key, begun) {
    const at = deleted[key] ?? null;
    if (at === null || !(begun <= at)) return false;
    if (at <= Date.now() || begun > Date.now()) return true;
    await saveDeleted({ ...deleted, [key]: begun - 1 });
    return false;
  }

  const deletedError = () => new ApiError(410, 'deleted', '이미 지운 기록이라 저장하지 않았어요.');
  function rejectDeleted(id) {
    if (deleted.ids.includes(id)) throw deletedError();
  }

  function noSession() {
    return new ApiError(409, 'no_session', '기록 문서가 먼저 있어야 해요.');
  }

  async function requireSession(id) {
    rejectDeleted(id);
    if (!(await bestSession(id)).doc) throw noSession();
  }
  function serial(action) {
    const result = pending.then(action);
    pending = result.catch(() => {});
    return result;
  }

  async function config() {
    const path = join(root, 'config.json');
    let doc;
    try { doc = await readJson(path); } catch (error) {
      if (error.code === 'ENOENT') return { ...defaults };
      if (!(error instanceof SyntaxError)) throw new ApiError(500, 'invalid_config', '설정 파일을 읽을 수 없어요.');
    }
    if (isObject(doc)) return { ...defaults, ...doc };
    await setAside(path);
    return { ...defaults };
  }

  /** One document for the whole record of the phone. An import adds its days to those that are there now, whatever the page knew of them. */
  const healthPath = join(root, 'health.json');
  async function health() {
    try {
      const doc = await readJson(healthPath);
      if (!checkHealth(doc)) throw new Error();
      return doc;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new ApiError(500, 'invalid_file', '건강 기록 파일을 읽을 수 없어요.');
    }
  }

  const bookPath = join(root, 'book.json');
  async function book() {
    let doc;
    try { doc = await readJson(bookPath); } catch (error) {
      if (error.code === 'ENOENT') return emptyBook();
      if (!(error instanceof SyntaxError)) throw new ApiError(500, 'invalid_file', '루틴 파일을 읽을 수 없어요.');
    }
    if (checkBook(doc)) return doc;
    if (isObject(doc) && doc.schema > 1) throw new ApiError(500, 'newer_file', '루틴이 더 새로운 버전에서 만들어졌어요. 앱을 새 버전으로 바꾸면 다시 보여요.');
    // Under a name of its own each time: the routines may be in the first of several.
    const name = bookPath + '.damaged-' + new Date().toISOString().replace(/[:.]/g, '-');
    let path = name;
    for (let n = 2; await lstat(path).catch(() => null); n++) path = name + '-' + n;
    await rename(bookPath, path);
    return emptyBook();
  }
  /** The names of the books that were put aside, the newest last. */
  const damagedBooks = async () => (await entries(root)).map(entry => entry.name).filter(name => damagedBook.test(name)).sort();
  const movePath = (id, kind) => {
    if (typeof id !== 'string' || !movePattern.test(id) || !Object.hasOwn(moveFiles, kind)) throw invalid();
    return join(root, 'moves', id + moveFiles[kind]);
  };

  async function sessionPaths(key) {
    const paths = [];
    for (const dir of await entries(join(root, 'sessions'))) {
      if (dir.isDirectory() && datePattern.test(dir.name)) {
        const path = join(root, 'sessions', dir.name, key + '.json');
        if (await lstat(path).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        })) paths.push(path);
      }
    }
    return paths;
  }

  async function readSession(path, key, date) {
    const doc = await readJson(path);
    validate('sessions', key, doc);
    if (doc.date !== date) throw invalid();
    return { doc, at: (await lstat(path)).mtimeMs, path };
  }

  function newer(candidate, current) {
    const endedAt = ({ doc }) => Number.isFinite(doc.endedAt) ? doc.endedAt : 0;
    return !current || (endedAt(candidate) - endedAt(current) || candidate.at - current.at ||
      candidate.path.localeCompare(current.path)) > 0;
  }

  async function bestSession(key, paths) {
    let best;
    let broken = false;
    for (const path of paths ?? await sessionPaths(key)) {
      try {
        const candidate = await readSession(path, key, basename(dirname(path)));
        if (newer(candidate, best)) best = candidate;
      } catch (error) {
        if (error.code !== 'ENOENT') broken = true;
      }
    }
    return { doc: best?.doc, broken };
  }

  async function list(type) {
    const documents = [];
    const problems = [];
    const newest = new Map();
    async function scan(dir, date) {
      for (const entry of await entries(dir)) {
        if (!entry.name.endsWith('.json')) continue;
        const path = join(dir, entry.name);
        try {
          const key = entry.name.slice(0, -5);
          if (date) {
            const candidate = await readSession(path, key, date);
            if (newer(candidate, newest.get(key))) newest.set(key, candidate);
          } else {
            const doc = await readJson(path);
            validate(type, key, doc);
            documents.push(doc);
          }
        } catch {
          problems.push({ file: (date ? date + '/' : '') + entry.name, error: '파일을 읽을 수 없어요.' });
        }
      }
    }
    const dir = join(root, type);
    if (type === 'sessions') {
      for (const entry of await entries(dir)) {
        if (entry.isDirectory() && datePattern.test(entry.name)) await scan(join(dir, entry.name), entry.name);
      }
      for (const { doc } of newest.values()) documents.push(doc);
      documents.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || a.id.localeCompare(b.id));
    } else {
      await scan(dir);
      documents.sort((a, b) => type === 'reactions' ? a.date.localeCompare(b.date) : a.id.localeCompare(b.id));
    }
    return { documents, problems };
  }

  async function documentPaths(type, key) {
    if (type === 'sessions') return sessionPaths(checkId(key));
    return [join(root, type, (type === 'reactions' ? checkDate(key) : checkId(key)) + '.json')];
  }

  async function get(type, key) {
    if (type === 'sessions') {
      const { doc, broken } = await bestSession(checkId(key));
      if (doc) return doc;
      if (broken) throw new ApiError(500, 'invalid_file', '파일을 읽을 수 없어요.');
      throw missing();
    }
    const [path] = await documentPaths(type, key);
    if (!path) throw missing();
    try {
      const doc = await readJson(path);
      validate(type, key, doc);
      return doc;
    } catch (error) {
      if (error.code === 'ENOENT') throw missing();
      throw new ApiError(500, 'invalid_file', '파일을 읽을 수 없어요.');
    }
  }

  function capturePath(type, id, capture, extension) {
    return join(root, type, checkId(id), checkId(capture) + extension);
  }

  async function writeCapture(path, data) {
    await privateDir(dirname(path));
    await atomic(path, data);
  }

  async function bytes(dir) {
    let size = 0;
    for (const entry of await entries(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) size += await bytes(path);
      else if (entry.isFile()) size += (await lstat(path).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      }))?.size ?? 0;
    }
    return size;
  }

  // A video whose movement was never saved. When the book was damaged nobody knows which movements there were, so nothing is removed.
  const kept = await book().catch(() => null);
  if (kept && !(await damagedBooks()).length) {
    const known = new Set(kept.moves.map(move => move.id));
    for (const { name } of await entries(join(root, 'moves'))) if (!known.has(name.split('.')[0])) await rm(join(root, 'moves', name), { force: true });
  }

  const store = {
    config: () => serial(config),
    saveConfig: patch => serial(async () => {
      if (!isObject(patch)) throw invalid();
      const doc = { ...await config(), ...patch };
      await atomic(join(root, 'config.json'), JSON.stringify(doc));
      return doc;
    }),
    book: () => serial(async () => {
      const { changedAt, ...doc } = await book();
      return doc;
    }),
    damagedBooks: () => serial(damagedBooks),
    /** When everything was deleted the last time, or null. */
    wipedAt: () => deleted.wipedAt,
    /**
     * Changes to the routines, movements or days (shared/book.mjs): all of them or none. With phone {at, id} they were made on a phone, perhaps long ago, and are taken one by one.
     * What was changed later elsewhere, was deleted, or makes no sense any more stays as it is here; `left` counts that. A movement that is taken out loses its files too.
     */
    changeBook: (acts, phone = null) => serial(async () => {
      const { changedAt, ...before } = await book(), now = Date.now();
      const times = new Map(isObject(changedAt) ? Object.entries(changedAt).filter(([, x]) => Array.isArray(x)) : []);
      const done = [];
      let next = before, left = 0;
      for (const given of acts) {
        const act = phone ? keepLearned(next, given) : given;
        const changed = !isObject(act) || phone && outdated(next, act, times, phone) ? null : change(next, act);
        if (!changed) {
          if (!phone) throw invalid();
          left++;
          continue;
        }
        if (changed === next) continue;
        next = changed;
        done.push(act);
        for (const name of namesOf(act)) times.set(name, phone ? [Math.min(phone.at, now), phone.id] : [now, '']);
      }
      if (next === before) return { book: before, left };
      await atomic(bookPath, JSON.stringify({ ...next, changedAt: Object.fromEntries([...times].sort((a, b) => a[1][0] - b[1][0]).slice(-mostTimes)) }));
      for (const act of done) {
        const stays = act.do === 'move' ? act.move : act.do === 'move-out' ? { id: act.id } : null;
        if (stays && !next.moves.some(move => move.id === stays.id && move.source?.kind === 'file')) {
          for (const kind of Object.keys(moveFiles)) await rm(movePath(stays.id, kind), { force: true });
        }
      }
      return { book: next, left };
    }),
    async moveFile(id, kind, type, request) {
      const path = movePath(id, kind);
      try {
        return await sendRange(await serial(() => open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)), type, request);
      } catch (error) {
        if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw missing();
        throw error;
      }
    },
    /** It comes before the movement itself is saved, so what is never saved is removed at the next start. */
    async saveMoveFile(id, kind, data) {
      const path = movePath(id, kind), temp = join(root, 'moves', '.' + randomUUID()), generation = videoGeneration;
      const file = await open(temp, 'wx', 0o600);
      try {
        try {
          await file.writeFile(data());
          await file.sync();
        } finally {
          await file.close();
        }
        return await serial(async () => {
          if (generation !== videoGeneration) throw new ApiError(410, 'deleted', '그사이에 모두 지웠어요.');
          await rename(temp, path);
          return { ok: true, bytes: (await lstat(path)).size };
        });
      } finally {
        await rm(temp, { force: true });
      }
    },
    health: () => serial(health),
    /** begun: when the import began. Reading takes a while, and what was deleted meanwhile must not come back. */
    saveHealth: (doc, begun) => serial(async () => {
      if (!checkHealth(doc) || !Number.isFinite(begun)) throw invalid();
      if (await undone('healthAt', begun) || await undone('wipedAt', begun)) {
        throw new ApiError(410, 'deleted', '가져오는 동안 건강 기록을 지웠어요. 다시 가져오려면 파일을 다시 고르세요.');
      }
      const next = mergeHealth(await health().catch(() => null), doc); // a broken file is replaced: the phone still has everything
      await atomic(healthPath, JSON.stringify(next));
      return { health: next };
    }),
    deleteHealth: () => serial(async () => {
      await saveDeleted({ ...deleted, healthAt: Date.now() });
      await rm(healthPath, { force: true });
      return { ok: true };
    }),
    list: type => serial(() => list(type)),
    get: (type, key) => serial(() => get(type, key)),
    /** fromPhone: a visit that was done with the phone alone. It never takes the place of a record of the Mac, and whoever brings it has looked whether it is from before a deletion. */
    put: (type, key, doc, { fromPhone = false } = {}) => serial(async () => {
      validate(type, key, doc);
      const paths = await documentPaths(type, key);
      let path = paths[0];
      if (type === 'sessions') {
        rejectDeleted(key);
        if (fromPhone) {
          const { doc: old, broken } = await bestSession(key, paths);
          if (broken || old && old.app?.on !== 'phone') throw invalid();
        } else if (await undone('wipedAt', doc.startedAt) && !(await bestSession(key, paths)).doc) {
          throw deletedError();
        }
        const dir = join(root, type, doc.date);
        await privateDir(dir);
        path = join(dir, key + '.json');
      }
      await atomic(path, JSON.stringify(doc));
      for (const oldPath of paths) {
        if (oldPath !== path) await rm(oldPath, { force: true });
      }
      return doc;
    }),
    delete: (type, key) => serial(async () => {
      const paths = await documentPaths(type, key);
      if (type === 'sessions') {
        await saveDeleted({ ...deleted, ids: [key, ...deleted.ids.filter(id => id !== key)].slice(0, 1000) });
      }
      for (const path of paths) await rm(path, { force: true });
      if (type === 'sessions') {
        for (const folder of ['series', 'video']) {
          await rm(join(root, folder, key), { recursive: true, force: true });
        }
      }
      return { ok: true };
    }),
    series: (id, capture) => serial(async () => {
      const path = capturePath('series', id, capture, '.json.gz');
      try {
        const chunks = [];
        const source = createReadStream(path, { flags: constants.O_RDONLY | constants.O_NOFOLLOW });
        const decoder = createGunzip();
        await Promise.all([
          pipeline(source, decoder),
          (async () => {
            let size = 0;
            for await (const chunk of decoder) {
              size += chunk.length;
              if (size > 64 * 1024 * 1024) throw invalid();
              chunks.push(chunk);
            }
          })(),
        ]);
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') throw missing();
        throw new ApiError(500, 'invalid_file', '파일을 읽을 수 없어요.');
      }
    }),
    saveSeries: (id, capture, doc) => serial(async () => {
      const path = capturePath('series', id, capture, '.json.gz');
      await requireSession(id);
      if (!isObject(doc) || doc.schema !== 1 || doc.sessionId !== id || doc.captureId !== capture) throw invalid();
      await writeCapture(path, await zip(JSON.stringify(doc)));
      return doc;
    }),
    async video(id, capture, request) {
      let file;
      try {
        file = await serial(async () => {
          if (deleted.ids.includes(id) || !(await bestSession(id)).doc) throw missing();
          const dir = join(root, 'video', id);
          if (!(await lstat(dir)).isDirectory()) throw missing();
          return open(capturePath('video', id, capture, '.webm'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        });
        return await sendRange(file, 'video/webm', request);
      } catch (error) {
        if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw missing();
        throw error;
      }
    },
    async saveVideo(id, capture, data) {
      const path = capturePath('video', id, capture, '.webm');
      const temp = join(root, '.' + randomUUID());
      async function checkVideo() {
        await requireSession(id);
        if ((await config()).saveVideo !== true) {
          throw new ApiError(403, 'video_off', '영상 저장이 꺼져 있어요.');
        }
      }
      const { file, generation } = await serial(async () => {
        await checkVideo();
        return { file: await open(temp, 'wx', 0o600), generation: videoGeneration };
      });
      try {
        try {
          await file.writeFile(data());
          await file.sync();
        } finally {
          await file.close();
        }
        return await serial(async () => {
          await checkVideo();
          if (generation !== videoGeneration) throw noSession();
          await privateDir(dirname(path));
          await rename(temp, path);
          return { ok: true };
        });
      } finally {
        await rm(temp, { force: true });
      }
    },
    wipe: (only = folders) => serial(async () => {
      if (only === folders) {
        await saveDeleted({ wipedAt: Date.now(), ids: [] });
        for (const path of [healthPath, bookPath, ...(await damagedBooks()).map(name => join(root, name)), join(root, 'config.json.damaged')]) await rm(path, { force: true });
        await rm(join(root, 'experiments'), { recursive: true, force: true }); // left by an older version; "delete all" means all
        const settings = Object.entries(await config().catch(() => ({}))).filter(([key]) => deviceSettings.includes(key));
        await atomic(join(root, 'config.json'), JSON.stringify(Object.fromEntries(settings)));
      }
      videoGeneration++;
      for (const folder of only) {
        const dir = join(root, folder);
        await rm(dir, { recursive: true, force: true });
        await privateDir(dir);
      }
      return { ok: true };
    }),
    /** What was recorded. The models and the browser's own files lie in the same folder and are no records. */
    bytes: () => serial(async () => {
      let size = 0;
      for (const folder of folders) size += await bytes(join(root, folder));
      for (const path of [healthPath, bookPath, deletedPath, join(root, 'config.json')]) size += (await lstat(path).catch(() => null))?.size ?? 0;
      return size;
    }),
    videoBytes: () => serial(() => bytes(join(root, 'video'))),
  };
  return store;
}
