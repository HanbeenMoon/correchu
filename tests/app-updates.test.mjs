import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkForUpdate, createUpdates, isNewer } from '../app/updates.mjs';

test('only a higher version is news', () => {
  assert.equal(isNewer('2.10.0', '2.9.9'), true);
  assert.equal(isNewer('2.0.0', '2.0.0'), false);
  assert.equal(isNewer('1.9.0', '2.0.0'), false);
});

test('the question goes to the number of the repository, which another name does not change', async () => {
  let asked = '';
  assert.deepEqual(await checkForUpdate(async url => { asked = String(url); return Response.json({ tag_name: 'v3.1.0' }); }), { version: '3.1.0' });
  assert.match(asked, /^https:\/\/api\.github\.com\/repositories\/\d+\/releases\/latest$/);
});

test('no release yet is an answer, a broken connection is not', async () => {
  assert.deepEqual(await checkForUpdate(async () => new Response('', { status: 404 })), { version: null });
  assert.deepEqual(await checkForUpdate(async () => new Response('', { status: 500 })), { version: null, failed: true });
  assert.deepEqual(await checkForUpdate(async () => { throw new Error('offline'); }), { version: null, failed: true });
});

test('asks at start only when switched on, at most once a day, and remembers the answer', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'app-updates-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let time = 1e9, asked = 0, answer = { version: '2.1.0' };
  const make = (current = '2.0.0') => createUpdates({ file: join(dir, 'update.json'), current, now: () => time, check: async () => { asked++; return answer; } });

  await make().atStart(undefined);
  assert.equal(asked, 0);
  const first = make();
  void first.atStart(true);
  assert.deepEqual(await first.state(), { version: '2.1.0' }, 'the first question waits for the check at start');
  time += 60_000;
  await make().atStart(true);
  assert.equal(asked, 1);
  assert.deepEqual(await make().state(), { version: '2.1.0' });
  assert.deepEqual(await make('2.1.0').state(), { version: null }, 'installed by now');

  time += 24 * 60 * 60_000;
  answer = { version: null, failed: true };
  await make().atStart(true);
  assert.equal(asked, 2);
  assert.deepEqual(await make().state(), { version: '2.1.0' }, 'a failed check forgets nothing');
  answer = { version: '2.0.0' };
  await make().atStart(true);
  assert.equal(asked, 3, 'and does not use up the day');
  assert.deepEqual(await make().checkNow(), { version: null, failed: false });
  assert.equal(asked, 4, 'the button asks at once');
  time -= 40 * 24 * 60 * 60_000;
  await make().atStart(true);
  assert.equal(asked, 5, 'a stamp from the future says that the clock was wrong');
});
