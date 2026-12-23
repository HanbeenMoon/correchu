import { readFile } from 'node:fs/promises';

export const PACK_IDS = Object.freeze(['light', 'standard', 'pro']);
const FILE_NAME = /^[a-z0-9][a-z0-9_.-]*$/i;
const RUNTIME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256 = /^[a-f0-9]{64}$/;
const FILE_KEYS = 'name role url bytes sha256 licence licenceUrl';
const CAPABILITIES = new Set(['talk', 'explain', 'records']);
const HOSTS = new Set([
  'huggingface.co', 'cdn-lfs.huggingface.co', 'cdn-lfs.hf.co',
  'cdn-lfs-us-1.hf.co', 'cdn-lfs-eu-1.hf.co',
  'cas-bridge.xethub.hf.co', 'transfer.xethub.hf.co',
  'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com',
]);

export function downloadURL(url) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port
    && !url.hash && (HOSTS.has(url.hostname) || url.hostname.endsWith('.hf.co')); // the store's own delivery hosts change; the hash decides
}

function check(ok, path) {
  if (!ok) throw new TypeError('Invalid model manifest at ' + path);
}

function keys(value, names, path) {
  check(value && Object.getPrototypeOf(value) === Object.prototype, path);
  const expected = names.split(' ');
  check(Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key)), path);
}

const safeInt = n => Number.isSafeInteger(n) && n > 0;
const matches = (text, pattern) => typeof text === 'string' && pattern.test(text);
function url(value, path) {
  check(typeof value === 'string', path);
  try { return new URL(value); } catch { throw new TypeError('Invalid URL at ' + path); }
}

function file(value, roles, path) {
  keys(value, FILE_KEYS, path);
  check(matches(value.name, FILE_NAME) && value.name.length <= 180 && !/\.(part|meta)$/.test(value.name), path + '.name');
  check(roles.includes(value.role) && safeInt(value.bytes) && matches(value.sha256, SHA256), path);
  const source = url(value.url, path + '.url');
  check(downloadURL(source) && !source.search, path + '.url');
  const licence = url(value.licenceUrl, path + '.licenceUrl');
  check(['Apache-2.0', 'MIT'].includes(value.licence) && licence.protocol === 'https:'
    && !licence.username && !licence.password, path + '.licence');
  if (value.role !== 'runtime') {
    check(source.hostname === 'huggingface.co'
      && source.pathname.split('/').slice(1).length === 5
      && /^\/[\w.-]+\/[\w.-]+\/resolve\/[a-f0-9]{40}\//.test(source.pathname)
      && source.pathname.endsWith('/' + value.name) && value.name.endsWith('.gguf'), path + '.url');
  }
}

export function validateManifest(input) {
  keys(input, 'version runtimes packs', 'root');
  check(input.version === 1 && Array.isArray(input.runtimes) && input.runtimes.length > 0, 'runtimes');
  const runtimes = new Map();
  for (const [index, runtime] of input.runtimes.entries()) {
    const path = 'runtimes.' + index;
    keys(runtime, 'id platform arch tag entry expandedBytes file', path);
    check(matches(runtime.id, RUNTIME_ID) && !runtimes.has(runtime.id)
      && runtime.platform === 'darwin' && runtime.arch === 'arm64'
      && matches(runtime.tag, /^b[0-9]+$/) && safeInt(runtime.expandedBytes)
      && runtime.entry === 'llama-' + runtime.tag + '/llama-server', path);
    file(runtime.file, ['runtime'], path + '.file');
    check(runtime.file.name === 'llama-' + runtime.tag + '-bin-macos-arm64.tar.gz'
      && runtime.file.url === 'https://github.com/ggml-org/llama.cpp/releases/download/' + runtime.tag + '/' + runtime.file.name
      && runtime.file.licence === 'MIT' && runtime.expandedBytes > runtime.file.bytes, path);
    runtimes.set(runtime.id, runtime);
  }
  check(Array.isArray(input.packs) && input.packs.length === PACK_IDS.length, 'packs');
  for (const [index, pack] of input.packs.entries()) {
    const path = 'packs.' + index;
    keys(pack, 'id runtime files needs gives', path);
    const runtime = runtimes.get(pack.runtime);
    check(pack.id === PACK_IDS[index] && runtime && Array.isArray(pack.files), path);
    const roles = new Set();
    const names = new Set();
    let bytes = runtime.file.bytes + runtime.expandedBytes;
    for (const [i, entry] of pack.files.entries()) {
      file(entry, ['model', 'draft'], path + '.files.' + i);
      check(!roles.has(entry.role) && !names.has(entry.name) && entry.licence === 'Apache-2.0', path + '.files.' + i);
      names.add(entry.name);
      roles.add(entry.role);
      bytes += entry.bytes;
    }
    keys(pack.needs, 'memoryGB diskGB arch', path + '.needs');
    check(roles.has('model') && safeInt(bytes) && safeInt(pack.needs.memoryGB) && safeInt(pack.needs.diskGB)
      && pack.needs.arch === runtime.arch && pack.needs.diskGB * 1e9 >= bytes, path + '.needs');
    check(Array.isArray(pack.gives) && pack.gives.includes('talk')
      && new Set(pack.gives).size === pack.gives.length && pack.gives.every(give => CAPABILITIES.has(give)), path + '.gives');
  }
  return freeze(structuredClone(input));
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export async function loadManifest(path = new URL('../../models/manifest.json', import.meta.url)) {
  return validateManifest(JSON.parse(await readFile(path, 'utf8')));
}
