import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { devices } from '../server/phone/devices.mjs';
import { loadIdentity } from '../server/phone/identity.mjs';
import { budget } from '../server/phone/session.mjs';
import { createPhoneHub } from '../web/js/phonehub.js';

test('a phone goes back to what it was doing once a movement no longer needs its sensor', async t => {
  let told = []; const modes = () => told.filter(c => c.type === 'mode').map(c => c.mode);
  t.mock.method(globalThis, 'fetch', async (url, { body }) => { told.push(JSON.parse(body)); return new Response('{}'); });
  const hub = createPhoneHub(), from = mode => { told = []; Object.assign(hub.state, { connected: true, mode }); return hub.sensor(true); };
  await from('camera'); assert.deepEqual(modes(), ['sensor']); await hub.sensor(false); assert.deepEqual(modes(), ['sensor', 'camera']); assert.equal(told.at(-2).on, false, 'the sensor ends first');
  await from('camera'); hub.state.mode = 'remote'; await hub.sensor(false); assert.deepEqual(modes(), ['sensor'], 'a hand chose something else meanwhile');
  await from('sensor'); await hub.sensor(false); assert.deepEqual(modes(), []);
});

test('a clock of the day that is set back does not hold the phone up', async t => {
  const may = budget(1, 10); assert.equal(may(), true); assert.equal(may(), false);
  t.mock.method(Date, 'now', () => 0); await delay(20); assert.equal(may(), true);
});

test('a new phone always finds room: the one not seen for longest is forgotten', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'phone-devices-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const list = devices(dir), first = list.pair('첫 폰', 1), own = list.pair('내 폰', 2);
  for (let i = 0; i < 30; i++) list.pair('폰 ' + i, 10 + i);
  assert.equal(list.known().length, 32);
  assert.ok(list.login(own.device.id, own.token, 100), 'used again, so it is not the oldest any more');
  const next = list.pair('새 폰', 101);
  assert.equal(list.known().length, 32); assert.ok(list.login(next.device.id, next.token, 102)); assert.ok(list.login(own.device.id, own.token, 103));
  assert.ok(!list.login(first.device.id, first.token, 104), 'the phone not seen for longest made room');
});

test('a phone that was taken off is known by its key alone, and only the last ones are kept', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'phone-devices-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const list = devices(dir), gone = list.pair('떼어 낸 폰', 1), here = list.pair('내 폰', 2); assert.equal(list.wasRemoved(gone.device.id, gone.token), false);
  list.forget(gone.device.id); list.forget('nobody'); assert.equal(list.login(gone.device.id, gone.token, 3), null);
  for (const x of [list, devices(dir)]) { assert.equal(x.wasRemoved(gone.device.id, gone.token), true); assert.equal(x.wasRemoved(gone.device.id, here.token), false); assert.equal(x.wasRemoved(gone.device.id), false); assert.equal(x.wasRemoved(here.device.id, here.token), false); }
  const kept = join(dir, 'phone-removed.json'), text = await readFile(kept, 'utf8'); assert.ok(!text.includes(gone.token) && !text.includes('떼어 낸 폰')); assert.equal((await stat(kept)).mode & 0o777, 0o600);
  for (let i = 0; i < 32; i++) list.forget(list.pair('폰', 10 + i).device.id);
  assert.equal(JSON.parse(await readFile(kept, 'utf8')).length, 32); assert.equal(list.wasRemoved(gone.device.id, gone.token), false); assert.ok(list.login(here.device.id, here.token, 99));
});

test('damaged files of the phone link are put aside, and what is whole is kept', { timeout: 30_000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'phone-devices-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const list = join(dir, 'phone-devices.json'), own = join(dir, 'phone-identity.json');
  const first = await loadIdentity(dir); assert.deepEqual(await loadIdentity(dir), first); assert.equal((await stat(own)).mode & 0o777, 0o600);
  const whole = JSON.parse(await readFile(own, 'utf8'));
  for (const text of ['', '{', '[]', 'null', '{}', JSON.stringify({ ...whole, certPem: 'x' }), JSON.stringify({ ...whole, keyPem: undefined }), JSON.stringify({ ...whole, pwd: 5 })]) {
    await writeFile(own, text);
    const next = await loadIdentity(dir); assert.notEqual(next.fp, first.fp, text); assert.deepEqual(await loadIdentity(dir), next);
    assert.equal(await readFile(own + '.damaged', 'utf8'), text);
  }
  const { device, token } = devices(dir).pair('내 폰', 1), [record] = JSON.parse(await readFile(list, 'utf8'));
  for (const text of ['', '{', '{}', 'null', '{"length":1}']) { await writeFile(list, text); assert.deepEqual(devices(dir).known(), [], text); assert.equal(await readFile(list + '.damaged', 'utf8'), text); }
  await writeFile(list, JSON.stringify([null, { id: 'x' }, { ...record, hash: 'short' }, record]));
  const again = devices(dir); assert.deepEqual(again.known().map((d) => d.id), [device.id]); assert.ok(again.login(device.id, token, 5));
});
