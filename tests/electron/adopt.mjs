// The real app opens on the records of version 2, which lie in a folder of the old name, in a home folder of its own.
// node tests/electron/adopt.mjs [the packaged app's program]   Without it, Electron runs this folder.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { oldDataDir } from '../../server/adopt.mjs';
import { defaultDataDir } from '../../server/config.mjs';
import { startServer } from '../../server/server.mjs';

const home = await mkdtemp(join(tmpdir(), 'adopt-')), from = oldDataDir(home), to = defaultDataDir(home), packaged = process.argv[2], json = { 'X-App': '1', 'Content-Type': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), there = (path) => access(path).then(() => true, () => false);

/** Runs the app until `done`, then ends it the way the system does, and gives back what it said. */
async function run(done, ms = 40000) {
  const command = packaged ?? (await import('electron')).default, args = packaged ? [] : [fileURLToPath(new URL('../..', import.meta.url)), ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--no-sandbox'] : [])];
  const child = spawn(command, args, { env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home, CORRECHU_LOG: '1' } }); let said = '', gone = null; for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d) => { said += d; });
  const over = new Promise((r) => { child.once('error', (e) => { said += e; r(); }); child.once('exit', (...how) => { gone = how; r(); }); });
  try { for (const end = Date.now() + ms; !(await done()); await wait(200)) assert.ok(Date.now() < end && !gone, `the app ${gone ? `ended (${gone})` : 'did not get there'}:\n${said.slice(-1500)}`); await wait(1500); assert.equal(gone, null, `the app ended by itself:\n${said.slice(-1500)}`); } finally { child.kill('SIGTERM'); await Promise.race([over, wait(5000)]); child.kill('SIGKILL'); await over; }
  assert.deepEqual(gone, [0, null], 'the app ends when it is told to');
}
try {
  // What version 2 left behind: settings with places as plain words, a visit, a model that had come half way.
  await mkdir(from, { recursive: true }); const server = await startServer({ port: 0, dataDir: from, noPhone: true }), put = async (path, body) => assert.equal((await fetch(new URL(path, server.urls.main), { method: 'PUT', headers: json, body: JSON.stringify(body) })).status, 200, path);
  await put('/api/config', { welcomed: true, heightCm: 171, look: 'dark', length: 20 });
  await put('/api/sessions/s-old', { schema: 1, id: 's-old', kind: 'daily', protocol: 'glance', date: '2026-01-02', startedAt: Date.parse('2026-01-02T08:00:00Z'), endedAt: Date.parse('2026-01-02T08:10:00Z'), tz: 'UTC', env: { place: '' }, scores: {}, captures: [], exercises: [], events: [], notes: '', summary: { metrics: {}, exercises: [], flags: [], durationMin: 10 } });
  await server.close(); const old = JSON.parse(await readFile(join(from, 'config.json'), 'utf8')); await writeFile(join(from, 'config.json'), JSON.stringify({ ...old, places: ['A room', 'Another room'], place: 'A room' })); await mkdir(join(from, 'models'), { recursive: true }); await writeFile(join(from, 'models', 'half.gguf.part'), 'x'.repeat(1000));

  await run(() => there(join(to, 'Shell', 'Local Storage')));
  assert.ok((await lstat(from)).isSymbolicLink(), 'the old name leads to the new folder'); assert.equal(await readlink(from), to);
  const config = JSON.parse(await readFile(join(to, 'config.json'), 'utf8')); assert.equal(config.heightCm, 171); assert.equal(config.look, 'dark');
  assert.ok((await readdir(join(to, 'sessions'), { recursive: true })).some((n) => n.includes('s-old'))); assert.equal((await lstat(join(to, 'models', 'half.gguf.part'))).size, 1000); assert.deepEqual((await readdir(join(to, '..'))).filter((n) => /ch(u|yu)/i.test(n)).sort(), [from, to].map((p) => p.split('/').at(-1)).sort(), 'one folder and its old name, no copy');
  assert.equal(await there(join(to, '.writer.lock')), false, 'the folder is free again'); await run(() => there(join(to, '.writer.lock'))); // and it opens a second time, now under the new name
  // The same records on another disk, which version 2 reached through a link. Without the disk the app says so and ends; it does not begin anew.
  const disk = join(home, 'disk'); await rm(from); await rename(to, disk); await symlink(disk, from); await run(() => there(join(to, '.writer.lock')));
  assert.equal(await readlink(to), disk); assert.equal(await readlink(from), to); assert.ok((await readdir(join(to, 'sessions'), { recursive: true })).some((n) => n.includes('s-old')));
  await rename(disk, `${disk} away`); await assert.rejects(run(() => there(join(to, 'sessions')), 6000)); assert.equal(await there(disk), false, 'nothing new was begun'); assert.equal(await readlink(to), disk);
  console.log('The records of version 2 were taken over.');
} finally { await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
