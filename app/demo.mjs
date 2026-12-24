import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRAND } from '../shared/brand.mjs';

/** The language of the samples, or null when the app was started for its owner. */
export function demoLang(argv) {
  if (!argv.includes('--demo')) return null;
  return argv.includes('--lang=en') ? 'en' : 'ko';
}

/** "Look around with samples" is a process of its own: it never learns where the person's records lie, so nothing can mix. */
export function openDemo({ packaged, appPath, lang, run = spawn }) {
  run(process.execPath, [...(packaged ? [] : [appPath]), '--demo', '--lang=' + lang], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

/**
 * The samples end when the app that opened them has ended. Left alone in the Dock under the same icon they would come to the front the next time
 * somebody wants the app itself. The system hands a process whose opener is gone to another one, and that is all there is to see of it.
 */
export function goesWith(quit, every = 1000) {
  const opener = process.ppid;
  if (opener <= 1) return; // started by the system
  const looking = setInterval(() => {
    if (process.ppid === opener) return;
    clearInterval(looking);
    quit();
  }, every);
}

/**
 * A folder for one run of the app. The browser still writes into it after the last line of this program has run, and a crash runs no last line at
 * all. So a small process waits until the pipe to this one breaks, for whatever reason, and takes the folder away.
 */
export function passingFolder(kind) {
  const path = mkdtempSync(join(tmpdir(), BRAND.id + '-' + kind + '-'));
  const waiting = spawn('/bin/sh', ['-c', 'cat; sleep 1; exec /bin/rm -rf "$1"', 'sh', path], { cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'ignore'] }).on('error', () => {});
  waiting.unref();
  waiting.stdin.unref();
  return path;
}
