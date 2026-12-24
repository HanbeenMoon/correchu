// The site as it is published: the accounts, the page of changes, and that nothing it points to is missing.
import { strict as assert } from 'node:assert';
import { access, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import changes from '../docs/changes.mjs';
import { made } from '../docs/make-changes.mjs';
import { buildPages, withAccounts } from '../scripts/build-pages.mjs';

/** The built site in a folder of its own: { page: text } for all that is not the phone page or its demo. */
async function built(t, social) {
  const dist = await mkdtemp(join(tmpdir(), 'site-pages-'));
  t.after(() => rm(dist, { recursive: true, force: true }));
  await buildPages(dist, social);
  const at = pathToFileURL(join(dist, 'pages') + '/'), names = (await readdir(at, { recursive: true })).filter((name) => name.endsWith('.html') && !/^(phone|demo)/.test(name));
  return { at, pages: Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readFile(new URL(name, at), 'utf8')]))) };
}

test('the accounts stand on every page once they are written down, and before that nothing stands for them', async (t) => {
  const none = await built(t, { instagram: '', threads: '', x: '' }), some = await built(t, { instagram: 'sample.name', threads: '', x: 'sample_name' });
  assert.deepEqual(Object.keys(none.pages).sort(), ['changes/index.html', 'index.html', 'press/index.html']);
  for (const [name, html] of Object.entries(none.pages)) assert.doesNotMatch(html, /<!-- account|class="accounts|twitter:site|instagram\.com|threads\.com|x\.com/, name);
  for (const [name, html] of Object.entries(some.pages)) {
    assert.match(html, /<meta name="twitter:site" content="@sample_name">/, name);
    assert.deepEqual([...html.matchAll(/<li><a href="([^"]+)" rel="me"><b>(\w+)<\/b> (@[\w.]+)<\/a><\/li>/g)].map((m) => m.slice(1)),
      [['https://www.instagram.com/sample.name/', 'Instagram', '@sample.name'], ['https://x.com/sample_name', 'X', '@sample_name']], name);
    assert.doesNotMatch(html, /Threads/, name);
  }
});

test('an account written with its @ or as an address stops the build instead of making a wrong link', () => {
  for (const name of ['@sample', 'https://x.com/sample', '"><script>']) assert.throws(() => withAccounts('', { x: name }), /without the @/);
});

test('CHANGELOG.md and the page of changes say what docs/changes.mjs says', async () => {
  for (const [file, text] of made) assert.equal(await readFile(file, 'utf8'), text, 'run: node docs/make-changes.mjs');
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(changes.some((c) => c.version === version), `docs/changes.mjs says nothing about ${version}`);
  for (const c of changes) for (const lang of ['ko', 'en']) assert.ok(c[lang].title && c[lang].text.length >= 3 && c[lang].text.length <= 6, `${c.version} ${lang}`);
});

test('every link, picture and film of the site leads to a file that is published', async (t) => {
  const { at, pages } = await built(t), missing = [];
  for (const [name, html] of Object.entries(pages)) {
    const here = new URL(name, at), home = 'https://hanbeenmoon.github.io/correchu/';
    for (const [, link] of html.matchAll(/\b(?:href|src|srcset|content)="([^"]+)"/g)) {
      const own = link.startsWith(home) ? link.slice(home.length) : null;
      if (own === null && !/^[\w./-]+(\.\w+|\/)(#.*)?$/.test(link)) continue;
      const file = new URL(own === null ? link : own, own === null ? here : at); file.hash = '';
      await access(file.href.endsWith('/') ? new URL('index.html', file) : file).catch(() => missing.push(`${name} -> ${link}`));
    }
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) if (!html.includes(`id="${id}"`)) missing.push(`${name} -> #${id}`);
  }
  assert.deepEqual([...new Set(missing)], []);
});
