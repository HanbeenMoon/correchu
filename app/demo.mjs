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
