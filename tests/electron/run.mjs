import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import electron from 'electron';

const args = [fileURLToPath(new URL('../..', import.meta.url)), '--self-test'];
if (process.platform === 'linux') args.push('--ozone-platform=headless');
const child = spawn(electron, args, {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, CORRECHU_SELF_TEST: '1' },
});
let out = '', err = '';
child.stdout.setEncoding('utf8').on('data', chunk => { out += chunk; });
child.stderr.setEncoding('utf8').on('data', chunk => { err += chunk; });
const timer = setTimeout(() => child.kill('SIGKILL'), 45_000);
try {
  const [exitCode, signal] = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (...result) => resolve(result));
  });
  assert.deepEqual([exitCode, signal], [0, null], err + out);
  assert.match(out, /Self-test passed/);
  process.stdout.write(out);
} finally { clearTimeout(timer); }
