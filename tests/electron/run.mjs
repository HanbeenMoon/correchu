import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import electron from 'electron';
import { defaultDataDir } from '../../server/config.mjs';

/** Runs this folder with the switches and gives back how it ended and what it said. during(child) may end it earlier. */
async function run(switches, env = {}, during = () => {}) {
  const args = [fileURLToPath(new URL('../..', import.meta.url)), ...switches, ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : [])];
  const child = spawn(electron, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CORRECHU_SELF_TEST: '1', ...env } });
  let out = '', err = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { out += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { err += chunk; });
  const timer = setTimeout(() => child.kill('SIGKILL'), 90_000);
  try {
    const ended = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (...result) => resolve(result));
    });
    await during(child);
    return { ended: await ended, out, err };
  } finally { clearTimeout(timer); }
}

const { ended, out, err } = await run(['--self-test']);
assert.deepEqual(ended, [0, null], err + out);
assert.match(out, /Self-test passed/);
process.stdout.write(out);

// On samples: the folder of the person stays as it was, and that of the samples goes, also after a crash.
const place = await mkdtemp(join(tmpdir(), 'demo-run-')), home = join(place, 'home'), temporary = join(place, 'tmp'), own = defaultDataDir(home);
const env = { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: temporary };
const samples = async () => (await readdir(temporary)).filter(name => name.startsWith('correchu-demo-'));
const gone = async () => { for (const end = Date.now() + 8000; (await samples()).length; await delay(100)) assert.ok(Date.now() < end, 'the folder of the samples is still there'); };
try {
  await mkdir(own, { recursive: true });
  await mkdir(temporary);
  await writeFile(join(own, 'config.json'), '{"heightCm":181}');
  const demo = await run(['--demo', '--lang=ko'], env, async () => { for (const end = Date.now() + 20_000; !(await samples()).length; await delay(20)) assert.ok(Date.now() < end, 'the samples have a folder'); });
  assert.deepEqual(demo.ended, [0, null], demo.err + demo.out);
  assert.match(demo.out, /Demo passed/, demo.err + demo.out);
  await gone();
  const crash = await run(['--demo'], env, async child => {
    for (const end = Date.now() + 20_000; !(await samples()).length; await delay(20)) assert.ok(Date.now() < end, 'the samples have a folder');
    child.kill('SIGKILL');
  });
  assert.equal(crash.ended[1], 'SIGKILL');
  await gone();
  assert.deepEqual(await readdir(own), ['config.json']);
  assert.equal(await readFile(join(own, 'config.json'), 'utf8'), '{"heightCm":181}');
  console.log('The app on samples passed.');
} finally { await rm(place, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
