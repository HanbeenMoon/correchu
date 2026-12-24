import { createHash } from 'node:crypto';
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import files, { demo } from '../phone/files.mjs';
import { accounts, BRAND } from '../shared/brand.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Copies the phone page, its demo and everything they need, and stamps the worker and its list with a hash of the contents: a phone fetches a new copy when any file it keeps changed. */
export async function copyPhone(stage) {
  const hash = createHash('sha256');
  for (const file of [...files, ...demo]) {
    if (!/^(phone|shared|vendor|web|demo)\//.test(file) || file.split('/').some(part => !part || part.startsWith('.'))) {
      throw new Error('Invalid Pages asset: ' + file);
    }
    const source = join(root, file);
    if (await realpath(source) !== source) throw new Error('Pages asset resolves outside its path: ' + file);
    const target = join(stage, file);
    await mkdir(dirname(target), { recursive: true });
    await cp(source, target);
    if (!demo.includes(file)) hash.update(file).update(await readFile(target));
  }
  const version = hash.digest('hex').slice(0, 16);
  // A browser always fetches the worker itself anew, but may take the list it imports out of its cache: with the old list, a phone would keep
  // new files under the old version, and some would be missing. So the list has another address in every version.
  for (const [file, from, to] of [['phone/files.mjs', "version = 'local'", `version = '${version}'`], ['phone/sw.js', "from './files.mjs'", `from './files.mjs?v=${version}'`]]) {
    const text = await readFile(join(stage, file), 'utf8');
    if (!text.includes(from)) throw new Error(`${file} has no version to stamp`);
    await writeFile(join(stage, file), text.replace(from, to));
  }
}

/** Puts the accounts where a page of the site leaves room for them. While there are none, the room goes too. */
export function withAccounts(html, social = BRAND.social) {
  const wrong = Object.entries(social).find(([, name]) => name && !/^[\w.]+$/.test(name));
  if (wrong) throw new Error(`shared/brand.mjs: write the ${wrong[0]} account without the @ and without an address, not ${JSON.stringify(wrong[1])}`);
  const all = accounts(social), x = all.find(({ id }) => id === 'x');
  const put = (html, mark, text) => html.replace(new RegExp(`^ *<!-- ${mark} -->\\n`, 'm'), text && text + '\n');
  return put(put(html, 'account', x ? `<meta name="twitter:site" content="${x.handle}">` : ''), 'accounts',
    all.length ? `<ul class="accounts">${all.map(({ site, handle, url }) => `<li><a href="${url}" rel="me"><b>${site}</b> ${handle}</a></li>`).join('')}</ul>` : '');
}

/** Makes the folder that is published, all of it or nothing. */
export async function buildPages(dist = join(root, 'dist'), social = BRAND.social) {
  if (!(await lstat(join(root, 'site/index.html')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }))?.isFile()) throw new Error('Missing Pages entry: site/index.html');
  await mkdir(dist, { recursive: true });
  const stage = await mkdtemp(join(dist, '.pages-'));
  try {
    await cp(join(root, 'site'), stage, {
      recursive: true,
      filter: path => !path.split('/').at(-1).startsWith('.'),
    });
    for (const page of (await readdir(stage, { recursive: true })).filter(path => path.endsWith('.html'))) {
      await writeFile(join(stage, page), withAccounts(await readFile(join(stage, page), 'utf8'), social));
    }
    await copyPhone(stage);
    await writeFile(join(stage, '.nojekyll'), '');
    await chmod(stage, 0o755); // mkdtemp makes it 0700, and the host of the page has to read it
    await rm(join(dist, 'pages'), { recursive: true, force: true });
    await rename(stage, join(dist, 'pages'));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildPages();
