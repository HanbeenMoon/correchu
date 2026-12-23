import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, appOrigin } from '../server/app.mjs';
import { externalHosts } from '../server/links.mjs';

test('only credential-free HTTPS links on the exact allow-list reach the OS', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'app-links-'));
  const opened = [];
  const app = await createApp({ dataDir: dir, os: { openExternal: async url => opened.push(url) } });
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  const check = (url, headers = { 'X-App': '1' }) => app.fetch(new Request(appOrigin + '/api/open', {
    method: 'POST', headers, body: JSON.stringify({ url }),
  }));
  for (const host of externalHosts) assert.equal((await check('https://' + host + '/safe')).status, 200);
  for (const url of ['http://github.com', 'https://github.com.bad.example', 'https://github.com@bad.example',
    'https://who@github.com/', 'https://github.com:444/', 'https://github.com./', 'file:///tmp', 'javascript:alert(1)']) {
    const response = await check(url);
    assert.equal(response.status, 403, url);
    assert.equal((await response.json()).error.code, 'forbidden');
  }
  assert.equal((await check('https://github.com', {})).status, 403);
  assert.equal((await check('https://github.com', { 'X-App': '1', Origin: 'https://example.invalid' })).status, 403);
  assert.deepEqual(opened, externalHosts.map(host => 'https://' + host + '/safe'));
});
