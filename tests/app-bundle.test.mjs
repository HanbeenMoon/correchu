import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyLegal, ignore, legal } from '../scripts/bundle-files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// node_modules is pruned by the packager itself.
async function packed(dir = '') {
  const found = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.name === 'node_modules' || ignore('/' + path)) continue;
    if (entry.isDirectory()) found.push(...await packed(path));
    else found.push(path);
  }
  return found;
}

test('the app is packed with everything it loads and nothing else', async () => {
  const files = await packed(), set = new Set(files);
  assert.deepEqual([...new Set(files.map(path => path.split('/')[0]))].sort(),
    ['app', 'models', 'package.json', 'phone', 'server', 'shared', 'vendor', 'web']);
  assert.deepEqual(files.filter(path => /^(phone|models)\//.test(path)).sort(), ['models/manifest.json', 'phone/scenes.mjs']);
  for (const path of ['app/preload.cjs', 'web/index.html', 'vendor/models/face_landmarker.task', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm']) assert.ok(set.has(path), path);
  for (const path of ['server/server.mjs', 'vendor/jsqr/jsQR.js', 'app/fuses.mjs']) assert.ok(!set.has(path), path);

  const missing = [];
  for (const file of files.filter(path => !path.startsWith('vendor/') && /\.(mjs|js|cjs|html|css)$/.test(path))) {
    const text = await readFile(join(root, file), 'utf8');
    for (const [, name] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*|\b(?:src|href)=)['"]((?:\.{1,2}\/|\/(?:vendor|shared|phone|web|js|css)\/)[^'"$]+\.\w+)['"]/g)) {
      // The server serves /js, /css and /figure out of web/.
      const target = name.startsWith('/') ? name.slice(1).replace(/^(js|css|figure)\//, 'web/$1/') : posix.join(posix.dirname(file), name);
      if (!set.has(target)) missing.push(file + ' -> ' + name);
    }
    for (const [, name] of text.matchAll(/['"]\/(vendor\/[\w./-]+\.\w+)['"]/g)) if (!set.has(name)) missing.push(file + ' -> ' + name);
  }
  assert.deepEqual(missing, []);
});

test('the licence texts go along, with the two Electron leaves beside the app', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'app-legal-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  for (const name of ['LICENSE', 'LICENSES.chromium.html']) await writeFile(join(temp, name), 'electron ' + name);
  const target = join(temp, 'legal');
  await copyLegal(root, temp, target);
  for (const path of [...legal, 'licenses/npm-packages.txt', 'licenses/Apache-2.0.txt']) await access(join(target, path));
  assert.equal(await readFile(join(target, 'Electron-LICENSE.txt'), 'utf8'), 'electron LICENSE');
  assert.equal(await readFile(join(target, 'LICENSES.chromium.html'), 'utf8'), 'electron LICENSES.chromium.html');
  assert.match(await readFile(join(target, 'LICENSE'), 'utf8'), /AFFERO/);
  // Every file THIRD_PARTY.md points to in this repository's licence folders is there.
  const links = [...(await readFile(join(target, 'THIRD_PARTY.md'), 'utf8')).matchAll(/\]\(((?:licenses\/|vendor\/)[^)]+)\)/g)];
  for (const [, path] of links.filter(([, path]) => !path.endsWith('/README.md'))) await access(join(target, path));
});
