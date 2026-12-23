import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createServices } from '../server/services.mjs';

async function start(t, { known, desktop = true }) {
  const dataDir = await mkdtemp(join(tmpdir(), 'app-phone-'));
  await mkdir(join(dataDir, 'phone'), { mode: 0o700 });
  if (known) await writeFile(join(dataDir, 'phone/phone-devices.json'),
    JSON.stringify([{ id: 'a'.repeat(16), name: '시험 폰', lastSeen: 1, hash: createHash('sha256').update('x').digest('hex') }]), { mode: 0o600 });
  const services = await createServices({ dataDir, emit() {}, desktop, phonePort: 0 });
  t.after(async () => {
    await Promise.all([services.link, services.models, services.talk].map(service => service?.close?.()));
    await rm(dataDir, { recursive: true, force: true });
  });
  return services.link;
}

test('a known phone finds the computer again, with no code and no way in for new phones', async t => {
  const link = await start(t, { known: true });
  await delay(600); // the sweep that renews codes has run
  const info = link.info();
  assert.equal(info.state, 'waiting');
  assert.equal(info.url, null);
  assert.equal(info.expiresAt, null);
  // The phone screen asks for the link to be on: only then is there a code.
  const opened = await link.on();
  assert.ok(opened.expiresAt > Date.now());
  if (opened.addresses) assert.match(opened.url, /#v1~/);
  assert.equal((await link.on()).expiresAt, opened.expiresAt);
  assert.equal((await link.off()).state, 'off');
});

test('with no known phone, or outside the Mac app, the link stays off', async t => {
  assert.equal((await start(t, { known: false })).info().state, 'off');
  assert.equal((await start(t, { known: true, desktop: false })).info().state, 'off');
});
