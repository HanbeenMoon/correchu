import { createHash } from 'node:crypto';
import { constants, closeSync, fstatSync, lstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';
import { join } from 'node:path';

const held = new Set();

/** After a crash the note stays, and its number may be this process's own or, once the computer was started again, that of another program. */
function alive(holder, path) {
  const { pid, startedAt } = holder ?? {};
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  if (pid === process.pid) return held.has(path);
  if (startedAt < Date.now() - uptime() * 1000 - 60_000) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

function lockStat(path) {
  try { return lstatSync(path); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function sameLock(a, b) {
  return a && b && a.dev === b.dev && a.ino === b.ino && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

export async function acquireLock(dataDir) {
  return claim(join(dataDir, '.writer.lock'));

  async function claim(path, isCurrent = () => true) {
    while (isCurrent()) {
      let fd;
      try { fd = openSync(path, 'wx', 0o600); } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      if (fd !== undefined) {
        let owner;
        function release() {
          process.off('exit', release);
          held.delete(path);
          if (sameLock(owner, lockStat(path))) unlinkSync(path);
        }
        try {
          writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
          owner = fstatSync(fd);
          held.add(path);
          process.on('exit', release);
          return release;
        } catch (error) {
          owner = fstatSync(fd);
          release();
          throw error;
        } finally {
          closeSync(fd);
        }
      }

      let snapshot;
      try {
        snapshot = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      try {
        const before = fstatSync(snapshot);
        if (!before.isFile()) throw new Error('데이터 폴더의 잠금 파일을 확인하세요.');
        let holder;
        try { holder = JSON.parse(readFileSync(snapshot, 'utf8')); } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          // Another process may still be publishing its record.
          if (Date.now() - before.mtimeMs < 1000) {
            await new Promise(resolve => setTimeout(resolve, 50));
            continue;
          }
        }
        if (alive(holder, path)) {
          if (path.endsWith('/.writer.lock')) {
            throw Object.assign(new Error('이 데이터 폴더를 쓰는 앱이 이미 켜져 있어요.'), { code: 'already_running' });
          }
          await new Promise(resolve => setTimeout(resolve, 50));
          continue;
        }
        const unchanged = () => isCurrent() && sameLock(before, lockStat(path));
        if (!unchanged()) continue;
        // Pin the inspected inode until reaping finishes so it cannot be
        // recycled, and let only one contender unlink that inode.
        const id = createHash('sha256').update(JSON.stringify([path, before.dev, before.ino])).digest('hex');
        const releaseReaper = await claim(join(dataDir, '.reap-' + id), unchanged);
        try {
          if (unchanged()) unlinkSync(path);
        } finally {
          releaseReaper?.();
        }
      } finally {
        closeSync(snapshot);
      }
    }
  }
}

