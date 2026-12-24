import { lstat, mkdir, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appDir = fileURLToPath(new URL('..', import.meta.url));
export const version = JSON.parse(await readFile(join(appDir, 'package.json'), 'utf8')).version;
export const defaults = { saveVideo: false };
/** Where the Mac app's browser keeps its own files, inside the data folder. */
export const shellFolder = 'Shell';
/** Settings about the computer. All others are answers about the person and go when everything is deleted. */
export const deviceSettings = ['lang', 'look', 'speak', 'speakShare', 'voice', 'rate', 'volume', 'muted', 'cameraId', 'secondCameraId', 'secondView', 'model', 'average', 'checkUpdates', 'saveVideo', 'saveLandmarks', 'showVideo', 'hideVideo', 'usePhoneSensor'];

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const invalid = () => new ApiError(400, 'invalid_input', '입력값을 확인하세요.');
export const missing = () => new ApiError(404, 'not_found', '찾을 수 없어요.');
export const forbidden = () => new ApiError(403, 'forbidden', '여기서는 열 수 없어요.');
// Smooth like performance.now(), but pulled back to the wall clock after the computer slept or its clock was set.
let skew = 0;
export function now() {
  const t = performance.timeOrigin + performance.now() + skew, off = Date.now() - t;
  if (Math.abs(off) < 1500) return t;
  skew += off;
  return t + off;
}

export function inside(root, path) {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep));
}

async function physical(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== 'ENOENT' || path === dirname(path)) throw error;
    return resolve(await physical(dirname(path)), relative(dirname(path), path));
  }
}

export async function prepareDataDir(path) {
  const dataDir = await physical(resolve(path));
  if (process.env.CORRECHU_ALLOW_UNSAFE_DATA_DIR !== '1') {
    let unsafe = inside(await realpath(appDir), dataDir);
    for (let dir = dataDir; !unsafe; dir = dirname(dir)) {
      unsafe = await lstat(join(dir, '.git')).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw error;
      });
      if (dir === dirname(dir)) break;
    }
    if (unsafe) throw new Error('앱이나 Git 작업 폴더 밖에 데이터 폴더를 지정하세요.');
  }
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  return dataDir;
}

export function defaultDataDir(home = homedir(), platform = process.platform) {
  return platform === 'darwin' ? join(home, 'Library/Application Support/Correchu')
    : join(process.env.XDG_DATA_HOME || join(home, '.local/share'), 'correchu');
}
