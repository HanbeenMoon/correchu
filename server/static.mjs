import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { appDir, inside, missing } from './config.mjs';

export const headers = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; manifest-src 'self'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), accelerometer=(self), gyroscope=(self), screen-wake-lock=(self)',
  'Cache-Control': 'no-store',
});

const mime = {
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
};

function target(segments) {
  if (segments.some(part => part.startsWith('.'))) throw missing();
  const [first, ...rest] = segments;
  if (['shared', 'vendor', 'phone', 'web'].includes(first)) {
    return [first, rest.join('/') || (first === 'phone' || first === 'web' ? 'index.html' : '')];
  }
  if (first === 'models' && rest.join('/') === 'manifest.json') return ['models', 'manifest.json'];
  if (['js', 'css', 'figure', 'assets'].includes(first)) return ['web', segments.join('/')];
  if (!first || first === 'index.html') {
    if (rest.length) throw missing();
    return ['web', first || 'index.html'];
  }
  throw missing();
}

export function streamFile(file, options, signal) {
  const stream = file.createReadStream(options);
  const cancel = () => stream.destroy();
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
  stream.once('close', () => signal.removeEventListener('abort', cancel));
  return Readable.toWeb(stream, { strategy: { highWaterMark: 64 * 1024, size: chunk => chunk.byteLength } });
}

/** An open file, whole or the part that was asked for. Takes over the file: it is closed here or when the stream ends. */
export async function sendRange(file, type, request) {
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw missing();
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': stat.size };
    const range = request.headers.get('range');
    let start = 0, end = stat.size - 1;
    if (range !== null) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match?.[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      } else if (match?.[2]) start = Math.max(0, stat.size - Number(match[2]));
      if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || start > end) {
        return new Response(null, { status: 416, headers: { ...headers, 'Content-Length': 0, 'Content-Range': 'bytes */' + stat.size } });
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
      headers['Content-Length'] = end - start + 1;
    }
    let data = null;
    if (request.method !== 'HEAD' && stat.size && !request.signal.aborted) {
      data = streamFile(file, { start, end }, request.signal);
      file = undefined;
    }
    return new Response(data, { status: range === null ? 200 : 206, headers });
  } finally { await file?.close(); }
}

export async function serveStatic(req, segments) {
  const [dir, name] = target(segments);
  const root = resolve(appDir, dir);
  const requested = resolve(root, name);
  let file;
  try {
    if (!inside(root, requested) || await realpath(root) !== root) throw missing();
    const path = await realpath(requested);
    if (!inside(root, path)) throw missing();
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await file.stat();
    if (!stat.isFile()) throw missing();
    const etag = '"' + stat.size.toString(16) + '-' + stat.mtimeMs.toString(16) + '"';
    const result = {
      ETag: etag,
      'Cache-Control': dir === 'vendor' ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers.get('if-none-match')?.split(/\s*,\s*/).some(tag => tag === '*' || tag.replace(/^W\//, '') === etag)) {
      return new Response(null, { status: 304, headers: result });
    }
    result['Content-Type'] = mime[extname(name)] ?? 'application/octet-stream';
    result['Content-Length'] = stat.size;
    let body;
    if (req.method !== 'HEAD' && !req.signal.aborted) {
      body = streamFile(file, {}, req.signal);
      file = undefined;
    }
    return new Response(body, { headers: result });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP', 'EACCES'].includes(error.code)) throw missing();
    throw error;
  } finally { await file?.close(); }
}
