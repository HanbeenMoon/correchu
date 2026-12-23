import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRunner } from '../server/talk/runner.mjs';

const fake = `#!${process.execPath}
const http = require('node:http');
const fs = require('node:fs');
const socket = process.argv[process.argv.indexOf('--host') + 1];
if (process.argv.includes('--crash-immediately')) process.exit(1);
const api = http.createServer((req, res) => {
  if (req.url === '/health') return res.end('{}');
  if (req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
  if (req.headers.authorization !== 'Bearer ' + process.env.LLAMA_API_KEY) { res.writeHead(401); return res.end(); }
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    if (JSON.parse(body).messages[0].content === 'crash') process.exit(1);
    res.setHeader('content-type', 'text/event-stream');
    res.write('data: {"choices":[{"delta":{"content":"운동입니다."}}]}\\n\\n');
    res.end('data: {"choices":[{"finish_reason":"stop"}],"timings":{"predicted_per_second":42}}\\n\\ndata: [DONE]\\n\\n');
  });
});
if (!socket.endsWith('.sock') || !process.argv.includes('--offline') || process.argv[process.argv.indexOf('--cache-ram') + 1] !== '0') process.exit(2);
api.listen(socket);
`;

async function make(t) {
  const dir = await mkdtemp('/tmp/local-test-');
  const binary = join(dir, 'fake-server');
  await writeFile(binary, fake, { mode: 0o700 });
  const onState = [];
  let runner;
  const models = {
    info: () => ({ active: 'light' }),
    activeFiles: async () => ({ id: 'light', binary, model: join(dir, 'not-used.gguf') }),
  };
  t.after(async () => {
    await runner?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const build = async options => runner = await createRunner({
    dataDir: dir, models, emit: (ch, state) => onState.push({ ch, ...state }),
    healthMs: 15, idleMs: 100, startMs: 20000, requestMs: 20000, ...options,
  });
  return { dir, binary, models, onState, build, marker: join(dir, 'models', 'runner.pid.json') };
}
const messages = text => [{ role: 'user', content: text }];

async function until(predicate) {
  const deadline = Date.now() + 20000; // only a computer that stands still for a while needs more than a moment
  do {
    if (await predicate()) return;
    await sleep(10);
  } while (Date.now() < deadline);
  assert.fail('condition did not arrive');
}

test('runner starts on demand in a private Unix socket and stops on idle', async t => {
  const f = await make(t);
  const runner = await f.build();
  assert.equal(runner.info().state, 'off');
  await assert.rejects(access(f.marker), { code: 'ENOENT' });
  const stats = [];
  assert.equal(await runner.complete(messages('ok'), { onTiming: value => stats.push(value) }), '운동입니다.');
  assert.equal(stats[0].predicted_per_second, 42);
  const { dir } = JSON.parse(await readFile(f.marker));
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  assert.equal((await stat(join(dir, 'model.sock'))).isSocket(), true);
  assert.deepEqual(f.onState.map(value => value.state), ['starting', 'ready']);
  await until(() => runner.info().state === 'off');
  await until(async () => !(await access(f.marker).then(() => true).catch(() => false)));
  await assert.rejects(access(dir), { code: 'ENOENT' });
});

test('runner starts again after a crash, and gives up when it crashes again and again', async t => {
  const f = await make(t);
  const runner = await f.build({ crashLimit: 1 });
  const crash = async () => {
    await assert.rejects(runner.complete(messages('crash')));
    await until(() => runner.info().state === 'error');
  };
  await crash();
  assert.equal(await runner.complete(messages('ok')), '운동입니다.');
  await crash(); // an answer in between: weeks of use may hold a crash now and then
  assert.equal(await runner.complete(messages('ok')), '운동입니다.');
  await crash();
  await crash();
  const starts = f.onState.filter(value => value.state === 'starting').length;
  assert.equal(await runner.complete(messages('ok')), null);
  assert.equal(f.onState.filter(value => value.state === 'starting').length, starts, 'nothing is started any more');
});

test('parent SIGKILL closes the life-line socket and next start removes its marker', async t => {
  const f = await make(t);
  const launcher = join(f.dir, 'launcher.mjs');
  await writeFile(launcher, `
    import { createRunner } from ${JSON.stringify(new URL('../server/talk/runner.mjs', import.meta.url).href)};
    const runner = await createRunner({
      dataDir: ${JSON.stringify(f.dir)},
      models: {
        info: () => ({ active: 'light' }),
        activeFiles: async () => ({ id: 'light', binary: ${JSON.stringify(f.binary)}, model: 'unused' }),
      },
      healthMs: 15, idleMs: 60000, startMs: 20000,
    });
    await runner.complete([{ role: 'user', content: 'ok' }]);
    console.log('ready');
    setInterval(() => {}, 60000);
  `);
  const parent = spawn(process.execPath, [launcher], { stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => { if (parent.exitCode === null && !parent.signalCode) parent.kill('SIGKILL'); });
  const signal = await Promise.race([
    once(parent.stdout, 'data').then(([chunk]) => chunk.toString()),
    once(parent, 'exit').then(() => 'failed'),
    sleep(20000, 'timeout', { ref: false }),
  ]);
  assert.match(signal, /ready/);
  const { pid, dir } = JSON.parse(await readFile(f.marker));
  parent.kill('SIGKILL');
  await once(parent, 'exit');
  // In a container PID 1 may delay reaping a dead process. Check the executable is no longer live.
  await until(async () => {
    const ps = spawn('/bin/ps', ['-o', 'stat=', '-p', String(pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
    let state = '';
    for await (const chunk of ps.stdout) state += chunk;
    return !state.trim() || state.trim().startsWith('Z');
  });
  await f.build();
  await assert.rejects(access(f.marker), { code: 'ENOENT' });
  await assert.rejects(access(dir), { code: 'ENOENT' });
});

test('startup never signals a stale PID belonging to another process', async t => {
  const f = await make(t);
  await mkdir(join(f.dir, 'models'));
  const dir = await mkdtemp('/tmp/local-model-');
  await writeFile(f.marker, JSON.stringify({ pid: process.pid, dir, nonce: 'a'.repeat(36) }));
  await f.build();
  await assert.rejects(access(f.marker), { code: 'ENOENT' });
});
