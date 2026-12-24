import { createHash } from 'node:crypto';
import { chmod, cp, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import files, { demo } from '../phone/files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Copies the phone page, its demo and everything they need, and stamps the worker's list with a hash of the contents: a phone fetches a new copy when any file it keeps changed. */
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
  const list = join(stage, 'phone/files.mjs'), text = await readFile(list, 'utf8');
  const stamped = text.replace("version = 'local'", `version = '${hash.digest('hex').slice(0, 16)}'`);
  if (stamped === text) throw new Error('phone/files.mjs has no version to stamp');
  await writeFile(list, stamped);
}

async function build() {
  const dist = join(root, 'dist');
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
    await copyPhone(stage);
    await writeFile(join(stage, '.nojekyll'), '');
    await chmod(stage, 0o755); // mkdtemp makes it 0700, and the host of the page has to read it
    await rm(join(dist, 'pages'), { recursive: true, force: true });
    await rename(stage, join(dist, 'pages'));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build();
