import { accessSync, constants, lstatSync, readdirSync, readlinkSync, renameSync, rmdirSync, statSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { defaultDataDir } from './config.mjs';
import { acquireLock } from './lock.mjs';

/** Until version 3 the app was called Juchu, and so was the folder of its records. */
export const oldDataDir = (home = homedir(), platform = process.platform) => {
  const now = defaultDataDir(home, platform);
  return join(dirname(now), platform === 'darwin' ? 'Juchu' : 'juchu');
};
const at = path => { try { return lstatSync(path); } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; } };
const leadsTo = path => at(path)?.isSymbolicLink() ? resolve(dirname(path), readlinkSync(path)) : null;
/** folder: shown to the person under the message. */
const stuck = (folder, message) => Object.assign(new Error(message), { code: 'records_out_of_reach', folder });
const away = path => stuck(leadsTo(path) ?? path, '기록이 있는 폴더를 찾을 수 없어요. 외장 디스크에 두었다면 디스크를 연결한 뒤 다시 열어 주세요.');
/**
 * Whether the app has worked in this folder. One with the right name alone may come from the browser inside the app, which likes to make itself at home.
 * null: there is nothing of this name. What is there and cannot be looked into is an error, never "nothing": the app would begin anew and hide the records.
 */
function used(path) {
  try {
    if (!at(path)) return null;
    if (!statSync(path).isDirectory()) throw stuck(path, '기록 폴더가 있어야 할 자리에 다른 파일이 있어요. 그 파일을 옮긴 뒤 다시 열어 주세요.');
    accessSync(path, constants.R_OK | constants.W_OK | constants.X_OK);
    const names = readdirSync(path);
    return ['.metadata_never_index', 'sessions', 'config.json'].some(name => names.includes(name));
  } catch (error) {
    if (error.folder) throw error;
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw away(path);
    throw stuck(path, '기록 폴더를 열 수 없어요. 폴더의 접근 권한을 확인해 주세요.');
  }
}

/**
 * Returns the folder to use. The old one is renamed where it lies, never copied: it may hold many GB of models, and records should not lie about twice.
 * Its old name leads to the new one, so that an older copy of the app still finds everything. When it cannot be renamed it goes on being used.
 * A link to a folder elsewhere is renamed as a link. When its target is out of reach, as on a disk that is not plugged in, the app says so instead of beginning anew.
 */
export async function adoptDataDir({ from = oldDataDir(), to = defaultDataDir() } = {}) {
  if (used(to)) return to;
  // The old name leads here already: only when the new one is a link itself do the records lie elsewhere; a folder the person threw away is a wish to begin anew.
  if (leadsTo(from) === resolve(to)) { if (leadsTo(to)) throw away(to); return to; }
  if (!used(from)) { if (leadsTo(from)) throw away(from); return to; } // a disk may leave an empty folder where it was
  let release;
  try { release = await acquireLock(from); } catch (error) {
    if (error.code !== 'already_running') return from;
    throw Object.assign(new Error('예전 이름의 앱(주추)이 켜져 있어요. 그 앱을 끄고 다시 열어 주세요.'), { code: error.code });
  }
  try {
    try {
      if (at(to)) try { rmdirSync(to); } catch { renameSync(to, `${to}.${Date.now()}`); }
      renameSync(from, to);
    } catch { return from; }
    try { symlinkSync(to, from, 'dir'); } catch { /* only an older copy of the app would have used it */ }
    return to;
  } finally { release(); }
}
