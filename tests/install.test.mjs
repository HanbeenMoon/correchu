// install.sh run against stand-ins for the Mac's tools. /Applications does not exist where the tests run without a Mac, so it installs under HOME.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), script = new URL('../install.sh', import.meta.url).pathname, bundle = 'io.github.hanbeenmoon.juchu';
const TOOLS = {
  uname: 'echo Darwin', sysctl: 'echo 1', sw_vers: 'echo 15.0', shasum: 'exit 0',
  pgrep: '[ "$2" = "$RUNNING" ]',
  curl: 'for a; do out=$a; done; case "$*" in *SHA256SUMS*) printf "%064d  Correchu-3.0.0-arm64.zip\\n%064d  Correchu-3.0.0-arm64.dmg\\n" 1 2 > "$out";; *Correchu-3.0.0-arm64.zip*) : > "$out";; *) exit 22;; esac',
  ditto: 'mkdir -p "$4/Correchu.app/Contents"; echo ' + bundle + ' > "$4/Correchu.app/Contents/Info.plist"',
  plutil: 'cat "$4"',
  codesign: 'for a; do target=$a; done; case "$target" in */Applications/Correchu.app) [ -z "$BROKEN" ];; *) exit 0;; esac',
};
async function mac(t, { apps = {}, env = {} } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'install-')), bin = join(home, 'bin'); t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(bin);
  for (const [name, body] of Object.entries(TOOLS)) { await writeFile(join(bin, name), `#!/bin/sh\n${body}\n`); await chmod(join(bin, name), 0o755); }
  for (const [name, id] of Object.entries(apps)) { await mkdir(join(home, 'Applications', name, 'Contents'), { recursive: true }); await writeFile(join(home, 'Applications', name, 'Contents/Info.plist'), id); }
  const records = join(home, 'Library/Application Support/Juchu'); await mkdir(records, { recursive: true }); await writeFile(join(records, 'config.json'), '{}');
  const result = await run('sh', [script], { env: { PATH: `${bin}:${process.env.PATH}`, HOME: home, LANG: 'ko_KR.UTF-8', ...env } }).then((r) => ({ ok: true, ...r }), (e) => ({ ok: false, ...e }));
  const there = (path) => access(join(home, path)).then(() => true, () => false);
  assert.equal(await readFile(join(records, 'config.json'), 'utf8'), '{}', 'the records are never touched');
  return { ...result, there };
}
const skip = await access('/Applications').then(() => 'this computer has an /Applications of its own', () => false);

test('a fresh install takes the latest version named in the checksums', { skip }, async (t) => {
  const m = await mac(t); assert.ok(m.ok, m.stderr); assert.ok(await m.there('Applications/Correchu.app'));
});
test('the app under its old name is removed once the new one is in place', { skip }, async (t) => {
  const m = await mac(t, { apps: { 'Juchu.app': bundle } }); assert.ok(m.ok, m.stderr);
  assert.ok(await m.there('Applications/Correchu.app')); assert.equal(await m.there('Applications/Juchu.app'), false);
});
test('somebody else\'s app of that name stays', { skip }, async (t) => {
  const m = await mac(t, { apps: { 'Juchu.app': 'example.other' } }); assert.ok(m.ok, m.stderr); assert.ok(await m.there('Applications/Juchu.app'));
});
test('while the old app runs nothing is changed', { skip }, async (t) => {
  const m = await mac(t, { apps: { 'Juchu.app': bundle }, env: { RUNNING: 'Juchu' } });
  assert.equal(m.ok, false); assert.match(m.stderr, /끄고/); assert.ok(await m.there('Applications/Juchu.app')); assert.equal(await m.there('Applications/Correchu.app'), false);
});
test('a new app that does not check out leaves both old ones as they were', { skip }, async (t) => {
  const m = await mac(t, { apps: { 'Juchu.app': bundle, 'Correchu.app': bundle }, env: { BROKEN: '1' } });
  assert.equal(m.ok, false); assert.ok(await m.there('Applications/Juchu.app')); assert.ok(await m.there('Applications/Correchu.app'));
});
