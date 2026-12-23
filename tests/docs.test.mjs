import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { fill, specFile } from '../docs/make-tables.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const SKIP = ['node_modules', 'dist', '.git'];

async function markdown(dir = '') {
  const found = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
    if (entry.isDirectory() && !SKIP.includes(entry.name)) found.push(...await markdown(`${dir}${entry.name}/`));
    else if (entry.isFile() && entry.name.endsWith('.md')) found.push(dir + entry.name);
  }
  return found;
}

test('the tables in SPEC.md say what the code does', async () => {
  const text = await readFile(specFile, 'utf8');
  assert.equal(fill(text), text, 'run: node docs/make-tables.mjs');
});

test('every relative link in every Markdown file points to something that exists', async () => {
  const broken = [];
  for (const file of await markdown()) {
    const text = (await read(file)).replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, target] of text.matchAll(/\]\(\s*<?([^)\s>]+)/g)) {
      if (/^([a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
      const path = new URL(decodeURI(target.split('#')[0]), new URL(file, root));
      await access(path).catch(() => broken.push(`${file} -> ${target}`));
    }
  }
  assert.deepEqual(broken, []);
});

test('the package, the lock file, the records and the documents name one version', async () => {
  const { version } = JSON.parse(await read('package.json')), lock = JSON.parse(await read('package-lock.json'));
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version], 'package-lock.json');
  const said = { 'SPEC.md': /^Version (\d+\.\d+\.\d+)\./m, 'docs/CONTRACTS.md': /"app": \{ "version": "([\d.]+)"/ };
  for (const [path, pattern] of Object.entries(said)) assert.equal(pattern.exec(await read(path))?.[1], version, path);
  const written = /app: \{ version: '([\d.]+)'/.exec(await read('web/js/session.js'))?.[1];
  assert.equal(written ?? version, version, 'web/js/session.js writes its own version into records');
});
