import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { BRAND } from '../shared/brand.mjs';
import { YOUTUBE } from '../shared/source.mjs';
import { externalLink } from '../server/links.mjs';

function collect(value, found, seen = new Set()) {
  if (typeof value === 'string') { if (/^https?:\/\//.test(value)) found.add(value); }
  else if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    for (const part of Object.values(value)) collect(part, found, seen);
  }
  return found;
}

test('every address the app can open is on the list', async () => {
  const shared = new URL('../shared/', import.meta.url), found = new Set();
  for (const name of await readdir(shared)) if (name.endsWith('.mjs')) collect({ ...await import(new URL(name, shared)) }, found);
  // The model wizard opens the licence of each file it downloads.
  const licences = (value) => value && typeof value === 'object' && Object.entries(value)
    .forEach(([key, part]) => key === 'licenceUrl' ? found.add(part) : licences(part));
  licences(JSON.parse(await readFile(new URL('../models/manifest.json', import.meta.url), 'utf8')));
  // Built by the settings page.
  found.add(BRAND.releases).add(BRAND.repo + '/blob/main/THIRD_PARTY.md');
  for (const host of ['www.youtube.com', 'pubmed.ncbi.nlm.nih.gov', 'www.apache.org', 'github.com']) assert.ok([...found].some(url => new URL(url).hostname === host), host);
  found.delete(YOUTUBE.origin); // the player in a frame: a page of its own nobody opens
  const refused = [...found].filter(url => { try { externalLink(url); return false; } catch { return true; } });
  assert.deepEqual(refused, []);
});
