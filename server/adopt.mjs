import { lstatSync, renameSync, rmdirSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { defaultDataDir } from './config.mjs';
import { acquireLock } from './lock.mjs';

/** Until version 3 the app was called Juchu, and so was the folder of its records. */
export const oldDataDir = (home = homedir(), platform = process.platform) => {
  const now = defaultDataDir(home, platform);
  return join(dirname(now), platform === 'darwin' ? 'Juchu' : 'juchu');
};
const at = path => { try { return lstatSync(path); } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; } };
/** A folder the app has worked in. One with the right name alone may come from the browser inside the app, which likes to make itself at home. */
const used = dir => ['.metadata_never_index', 'sessions', 'config.json'].some(name => at(join(dir, name)));

/**
 * Returns the folder to use. The old one is renamed where it lies, never copied: it may hold many GB of models, and records should not lie about twice.
 * Its old name leads to the new one, so that an older copy of the app still finds everything. When it cannot be renamed it goes on being used.
 */
export async function adoptDataDir({ from = oldDataDir(), to = defaultDataDir() } = {}) {
  if (used(to) || !at(from)?.isDirectory() || !used(from)) return to;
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
