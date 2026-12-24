import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adoptDataDir, oldDataDir } from '../server/adopt.mjs';
import { createApp } from '../server/app.mjs';
import { acquireLock } from '../server/lock.mjs';

async function folders(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'adopt-')));
  t.after(async () => { await chmod(root, 0o700); await rm(root, { recursive: true, force: true }); });
  return { root, from: join(root, 'Juchu'), to: join(root, 'Correchu') };
}
async function records(dir) {
  const app = await createApp({ dataDir: dir });
  const put = (path, body) => app.fetch(new Request('http://localhost' + path, { method: 'PUT', headers: { 'X-App': '1' }, body: JSON.stringify(body) }));
  assert.equal((await put('/api/sessions/s1', { schema: 1, id: 's1', date: '2030-01-02', kind: 'free', startedAt: 1 })).status, 200);
  assert.equal((await put('/api/config', { welcomed: true, places: ['가', '나'], look: 'dark' })).status, 200);
  await app.close();
  await mkdir(join(dir, 'models'), { recursive: true }); await writeFile(join(dir, 'models/half.part'), 'half of a model');
}

test('the records of the app under its old name are taken over where they lie, once', async t => {
  const { from, to } = await folders(t);
  await records(from);
  const model = (await lstat(join(from, 'models/half.part'))).ino;
  await mkdir(to); // Electron makes this folder itself, before a line of the app has run
  assert.equal(await adoptDataDir({ from, to }), to);
  assert.equal((await lstat(join(to, 'models/half.part'))).ino, model, 'moved, not copied');
  assert.equal(await readlink(from), to, 'an older copy of the app finds the same records');
  assert.deepEqual((await readdir(to)).filter(name => name.includes('lock')), []);
  for (const dir of [to, from]) {
    const app = await createApp({ dataDir: dir }), get = async path => (await app.fetch(new Request('http://localhost' + path))).json();
    assert.equal((await get('/api/sessions')).sessions[0].id, 's1'); assert.deepEqual((await get('/api/config')).places, ['가', '나']);
    await app.close();
  }
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal(await readlink(from), to);
});

test('nothing is taken over where there is nothing, or where both have worked', async t => {
  const { from, to } = await folders(t);
  assert.equal(await adoptDataDir({ from, to }), to); await assert.rejects(lstat(to));
  await mkdir(from); await writeFile(join(from, 'notes.txt'), 'somebody else');
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal((await lstat(from)).isDirectory(), true, 'a folder that only has the name');
  await rm(from, { recursive: true }); await records(from); await records(to);
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal((await lstat(from)).isDirectory(), true, 'two sets of records are never mixed');
});

test('what lies in the way is put beside, and what cannot be moved is used where it is', async t => {
  const { root, from, to } = await folders(t);
  await records(from); await mkdir(join(to, 'Shell'), { recursive: true });
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal((await readdir(root)).filter(name => /^Correchu\.\d+$/.test(name)).length, 1);
  const other = await folders(t); await records(other.from);
  if (process.getuid() !== 0) { await chmod(other.root, 0o500); assert.equal(await adoptDataDir(other), other.from); }
});

/** The records lie on another disk, and the old folder is a link to them. */
async function onDisk(t) {
  const f = await folders(t), disk = join(f.root, 'disk'), own = join(disk, 'Records');
  await mkdir(disk); await records(own); await symlink(own, f.from); return { ...f, disk, own };
}
const out = folder => error => error.code === 'records_out_of_reach' && error.folder === folder && /[가-힣]/.test(error.message);

test('a folder that is a link goes on as a link under the new name, and nothing is copied', async t => {
  const { root, from, to, own } = await onDisk(t), model = (await lstat(join(own, 'models/half.part'))).ino;
  await mkdir(to);
  assert.equal(await adoptDataDir({ from, to }), to);
  assert.equal(await readlink(to), own); assert.equal(await readlink(from), to);
  assert.equal((await lstat(join(to, 'models/half.part'))).ino, model); assert.deepEqual((await readdir(root)).sort(), ['Correchu', 'Juchu', 'disk']);
  for (const dir of [to, from]) {
    const app = await createApp({ dataDir: dir });
    assert.equal((await (await app.fetch(new Request('http://localhost/api/sessions'))).json()).sessions.length, 1); await app.close();
  }
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal(await readlink(to), own);
});

test('a link that is written beside its own folder still leads there', async t => {
  const { from, to } = await folders(t);
  await records(from); await rename(from, `${from} elsewhere`); await symlink('Juchu elsewhere', from);
  assert.equal(await adoptDataDir({ from, to }), to); assert.equal((await readdir(join(to, 'models'))).length, 1);
});

test('a disk that is not plugged in never leads to an empty beginning, before the first start or after it', async t => {
  const { root, from, to, disk, own } = await onDisk(t), gone = join(root, 'unplugged');
  await mkdir(to); // by Electron
  await rename(disk, gone); await assert.rejects(adoptDataDir({ from, to }), out(own)); assert.equal(await readlink(from), own); assert.deepEqual(await readdir(to), []);
  await mkdir(own, { recursive: true }); await assert.rejects(adoptDataDir({ from, to }), out(own), 'an empty folder where the disk belongs'); await rm(disk, { recursive: true });
  await rename(gone, disk); assert.equal(await adoptDataDir({ from, to }), to);
  await rename(disk, gone); await assert.rejects(adoptDataDir({ from, to }), out(own)); assert.equal(await readlink(to), own);
  await mkdir(own, { recursive: true }); await assert.rejects(adoptDataDir({ from, to }), out(own)); await rm(disk, { recursive: true });
  await rename(gone, disk); assert.equal(await adoptDataDir({ from, to }), to); assert.equal((await readdir(join(to, 'sessions'))).length, 1);
});

test('a file in its place, or a folder nobody may open, is told and not passed over', async t => {
  const { from, to } = await folders(t);
  await writeFile(from, 'an alias'); await assert.rejects(adoptDataDir({ from, to }), out(from)); await rm(from);
  if (process.getuid() !== 0) {
    await records(from); await chmod(from, 0); await assert.rejects(adoptDataDir({ from, to }), out(from));
    await chmod(from, 0o700); await adoptDataDir({ from, to }); await chmod(to, 0); await assert.rejects(adoptDataDir({ from, to }), out(to)); await chmod(to, 0o700);
  }
});

test('whoever threw the new folder away begins anew', async t => {
  const { from, to } = await folders(t);
  await records(from); await adoptDataDir({ from, to }); await rm(to, { recursive: true });
  assert.equal(await adoptDataDir({ from, to }), to); await mkdir(to); assert.equal(await adoptDataDir({ from, to }), to);
});

test('while the old app is open its folder stays, and the person is told', async t => {
  const { from, to } = await folders(t);
  await records(from);
  const holder = spawn(process.execPath, ['--input-type=module', '-e', `import { acquireLock } from ${JSON.stringify(new URL('../server/lock.mjs', import.meta.url).href)}; await acquireLock(${JSON.stringify(from)}); console.log('held'); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => holder.kill('SIGKILL'));
  await new Promise(done => holder.stdout.once('data', done));
  await assert.rejects(adoptDataDir({ from, to }), error => error.code === 'already_running' && /주추/.test(error.message));
  assert.equal((await lstat(from)).isDirectory(), true); await assert.rejects(lstat(to));
  holder.kill('SIGKILL'); await new Promise(done => holder.once('exit', done));
  assert.equal(await adoptDataDir({ from, to }), to, 'the note of an app that crashed holds nobody back');
  (await acquireLock(to))();
});

test('the old folder is looked for beside the new one', () => {
  assert.equal(oldDataDir('/Users/somebody', 'darwin'), '/Users/somebody/Library/Application Support/Juchu');
});
