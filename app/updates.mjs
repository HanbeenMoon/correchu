import { readFile } from 'node:fs/promises';
import { BRAND } from '../shared/brand.mjs';
import { atomic } from '../server/store.mjs';

const day = 24 * 60 * 60_000;

export async function checkForUpdate(fetcher = fetch) {
  const repo = new URL(BRAND.repo);
  const api = 'https://api.github.com/repos' + repo.pathname + '/releases/latest';
  try {
    const response = await fetcher(api, {
      headers: { 'User-Agent': 'DesktopClient/1.0', Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    // 404: nothing has been released yet.
    if (!response.ok) return { version: null, ...(response.status === 404 ? {} : { failed: true }) };
    const { tag_name: tag } = await response.json();
    return { version: typeof tag === 'string' && /^v?\d+\.\d+\.\d+$/.test(tag) ? tag.replace(/^v/, '') : null };
  } catch { return { version: null, failed: true }; }
}

export function isNewer(latest, current) {
  const [a, b] = [latest, current].map(version => version.split('.').map(Number));
  const at = a.findIndex((part, i) => part !== b[i]);
  return at >= 0 && a[at] > b[at];
}

/** Keeps the last answer in a file: asks at most once a day at start, and a version is news only while this app is older. */
export function createUpdates({ file, current, check = checkForUpdate, now = Date.now }) {
  let pending, starting = Promise.resolve();
  const read = () => readFile(file, 'utf8').then(JSON.parse).catch(() => ({}));
  const news = latest => latest && isNewer(latest, current) ? latest : null;
  async function ask() {
    const saved = await read(), answer = await check();
    const latest = answer.version ?? saved.latest ?? null;
    await atomic(file, JSON.stringify({ at: answer.failed ? saved.at ?? 0 : now(), latest })); // a try without a line does not use up the day
    return { version: news(latest), failed: answer.failed === true };
  }
  const checkNow = () => pending ??= ask().finally(() => { pending = undefined; });
  return {
    checkNow,
    atStart(on) {
      if (on === true) starting = read().then(saved => { const age = now() - saved.at; return age >= 0 && age < day ? null : checkNow(); }); // a stamp from the future says that the clock was wrong
      return starting;
    },
    /** What is known, after a check that began at start has ended. */
    async state() {
      await starting.catch(() => {});
      return { version: news((await read()).latest) };
    },
  };
}
