import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appOrigin, createApp } from '../server/app.mjs';

const request = (path, init) => new Request(appOrigin + path, init);
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'app-events-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  return dir;
}

async function lines(app) {
  const response = await app.fetch(request('/api/events'));
  assert.match(response.headers.get('content-type'), /^application\/x-ndjson/);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  return async () => {
    while (!buffer.includes('\n')) {
      const { done, value } = await reader.read();
      if (done) return null;
      buffer += value;
    }
    const at = buffer.indexOf('\n');
    const value = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    return value;
  };
}

test('events compose subsystem snapshots, live updates, heartbeat and shutdown', { timeout: 20000 }, async t => {
  const closed = [];
  const fake = (ch, state) => ({ info: () => ({ state }), close() { closed.push(ch); } });
  const link = fake('phone', 'waiting'), models = fake('models', 'paused'), talk = fake('talk', 'idle');
  const app = await createApp({
    dataDir: await fixture(t), beatMs: 10, link, models, talk,
    phoneRoutes: phone => (_req, url) => url.pathname === '/api/phone' ? Response.json(phone.info()) : null,
    modelRoutes: (model, speech) => (_req, url) => url.pathname === '/api/models' ? Response.json([model.info(), speech.info()]) : null,
  });
  t.after(() => app.close());
  assert.deepEqual(await (await app.fetch(request('/api/phone'))).json(), { state: 'waiting' });
  assert.deepEqual(await (await app.fetch(request('/api/models'))).json(), [{ state: 'paused' }, { state: 'idle' }]);
  const keepAlive = setTimeout(() => {}, 1000);
  t.after(() => clearTimeout(keepAlive));
  const next = await lines(app);
  assert.deepEqual(await next(), { ch: 'phone', state: 'waiting' });
  assert.deepEqual(await next(), { ch: 'models', state: 'paused' });
  assert.deepEqual(await next(), { ch: 'talk', state: 'idle' });
  assert.deepEqual(await next(), { ch: 'book', rev: 0 });
  assert.equal((await next()).ch, 'beat');
  app.emit('phone', { type: 'hello', ch: 'spoof' });
  assert.deepEqual(await next(), { ch: 'phone', type: 'hello' });
  assert.equal((await next()).ch, 'beat');
  await app.close();
  assert.equal(await next(), null);
  assert.deepEqual(closed, ['phone', 'models', 'talk']);
});

test('the ninth event reader displaces the first and the remaining readers stay alive', async t => {
  const app = await createApp({ dataDir: await fixture(t) });
  t.after(() => app.close());
  const viewers = [];
  for (let i = 0; i < 9; i++) {
    const next = await lines(app);
    for (const ch of ['phone', 'models', 'talk', 'book', 'beat']) assert.equal((await next()).ch, ch);
    viewers.push(next);
  }
  assert.equal(await viewers[0](), null);
  app.emit('talk', { type: 'idle' });
  assert.deepEqual(await Promise.all(viewers.slice(1).map(next => next())), Array(8).fill({ ch: 'talk', type: 'idle' }));
});
