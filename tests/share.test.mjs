// A card on its way out of the Mac app: only a PNG, only where the person says, and no copy that stays behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createCards } from '../app/share.mjs';

const picture = (size = 64, fill = 1) => { const b = new Uint8Array(size).fill(fill); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); return b; };
async function setup(t, answer = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'card-test-')), window = {}, opened = [], asked = []; t.after(() => rm(folder, { recursive: true, force: true }));
  class ShareMenu { constructor(what) { this.what = what; } popup(options) { opened.push({ files: this.what.filePaths, options, there: existsSync(this.what.filePaths[0]) }); } }
  const dialog = { showSaveDialog: async (over, options) => { asked.push([over, options]); return typeof answer === 'function' ? answer(folder) : answer; } };
  return { cards: createCards({ window, dialog, ShareMenu, folder }), folder, window, opened, asked };
}

test('the share menu gets a file only this person can read, with a name that says nothing about the card', async (t) => {
  const { cards, folder, window, opened } = await setup(t); assert.equal(await cards.share(picture()), true);
  const [{ files: [file], options, there }] = opened; assert.equal(there, true); assert.equal(options.browserWindow, window); assert.match(file, /[\\/]correchu-card\.png$/); assert.deepEqual(new Uint8Array(await readFile(file)), picture());
  if (process.platform !== 'win32') { assert.equal((await stat(file)).mode & 0o777, 0o600); assert.equal((await stat(dirname(file))).mode & 0o777, 0o700); }
  await cards.share(picture(64, 2)); assert.equal(existsSync(file), false, 'the next card takes the last one away'); assert.equal((await readdir(folder)).length, 1); assert.equal(existsSync(opened[1].files[0]), true, 'the menu closing takes nothing away');
  await Promise.all([cards.share(picture()), cards.share(picture())]); assert.equal((await readdir(folder)).length, 1, 'two at once leave nothing over');
  await cards.close(); assert.deepEqual(await readdir(folder), [], 'and the end of the app takes everything'); await cards.close();
});

test('nothing but a PNG of a sensible size gets out', async (t) => {
  const { cards, folder, opened, asked } = await setup(t, (f) => ({ canceled: false, filePath: join(f, 'x.png') }));
  for (const bad of [undefined, null, 'text', '/etc/hosts', {}, [0x89, 0x50], new Uint8Array(), new Uint8Array(64), picture().subarray(0, 7), picture(20_000_001)]) for (const way of ['share', 'save']) await assert.rejects(cards[way](bad), /not a picture/);
  assert.deepEqual([opened, asked, await readdir(folder)], [[], [], []]); assert.equal(await cards.save(picture(20_000_000)), true);
});

test('a card is saved where the person says, and giving up saves nothing', async (t) => {
  const yes = await setup(t, (f) => ({ canceled: false, filePath: join(f, 'my.png') })); assert.equal(await yes.cards.save(picture()), true); assert.deepEqual(new Uint8Array(await readFile(join(yes.folder, 'my.png'))), picture());
  const [[over, options]] = yes.asked; assert.equal(over, yes.window); assert.equal(options.defaultPath, 'correchu-card.png');
  const no = await setup(t, { canceled: true, filePath: '' }); assert.equal(await no.cards.save(picture()), false); assert.deepEqual(await readdir(no.folder), []);
});
