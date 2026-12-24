// Films a page picture by picture, on a clock of its own: the film is smooth however busy the computer is, and two runs show the
// same at the same moment. With the 3D figure on the screen some pixels may differ by a shade that nobody sees; that comes from the graphics card.
//
//   const chrome = await launch({ args: [...FLAGS, …] }), page = await chrome.newPage(null);
//   await film({ page, url, w: 360, h: 640, scale: 3, seconds: 11, out: 'demo.mp4', before: async ({ until }) => until(`document.querySelector('h1')`) });
//
// Everything a page can measure time with stands still between two pictures and then goes on by exactly 1/fps: performance.now, Date, timers, animation
// frames, CSS and Web Animations, <video>. Loading and decoding happen meanwhile, in real time, and the clock waits for them.
// Not covered, because nothing here uses it in a film: smooth scrolling, scroll-driven animations, sound, a camera, frames within the page.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

/** For launch(): the same colours on every computer, and no picture is shown before it is decoded. */
export const FLAGS = ['--force-color-profile=srgb', '--disable-checker-imaging', '--disable-image-animation-resync', '--disable-threaded-animation', '--disable-lcd-text', '--hide-scrollbars'];
const PATIENCE = 30_000, ROOT = new URL('../', import.meta.url);
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4' };

/** The landing page and the phone page out of this folder, at the addresses they are published under. more: { path: HTML } for pages that exist only here. */
export async function serve(more = {}) {
  const server = createServer(async (q, r) => {
    const { pathname } = new URL(q.url, 'http://x'), path = `.${decodeURIComponent(pathname)}${pathname.endsWith('/') ? 'index.html' : ''}`, type = { 'Content-Type': TYPE[extname(path)] ?? 'application/octet-stream' };
    if (Object.hasOwn(more, pathname)) { r.writeHead(200, { 'Content-Type': TYPE['.html'] }).end(more[pathname]); return; }
    const data = await readFile(new URL(path, ROOT)).catch(() => readFile(new URL(path, new URL('site/', ROOT)))).catch(() => null); if (!data) { r.writeHead(404).end(); return; }
    const part = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ''); if (!part) { r.writeHead(200, { ...type, 'Accept-Ranges': 'bytes' }).end(data); return; } // Chrome goes to a place in a film only when it can ask for parts of it
    const from = Number(part[1]), to = Math.min(data.length - 1, part[2] ? Number(part[2]) : Infinity); r.writeHead(206, { ...type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${data.length}` }).end(data.subarray(from, to + 1));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** Runs in the page before any of its own scripts. start: the time of day at the beginning, in milliseconds. */
function clock(start) {
  if (window.top !== window) return;
  const Real = Date, frame = requestAnimationFrame.bind(window), port = new MessageChannel(), turns = [], waiting = new Map(), timers = new Map(), frames = new Map(), called = new Map(); // called: what still has its turn in this picture; it can be cancelled like the rest
  let now = 0, last = 0, id = 0;
  port.port1.onmessage = () => turns.shift()?.();
  const turn = () => new Promise((done) => { turns.push(done); port.port2.postMessage(0); }), put = (o, name, value) => Object.defineProperty(o, name, { value, configurable: true, writable: true });
  const call = (fn, ...args) => { try { fn(...args); } catch (e) { console.error(e); reportError(e); } };
  /** The clock stands still until this is over, whether it goes well or not. */
  const wait = (promise, what = 'a film') => { waiting.set(promise, what); promise.then(() => {}, () => {}).finally(() => waiting.delete(promise)); return promise; };
  const heard = (o, ...names) => wait(new Promise((done) => { for (const n of names) o.addEventListener(n, done, { once: true }); }), `${o.constructor.name} ${names[0]}`);

  put(performance, 'now', () => now); Object.defineProperty(performance, 'timeOrigin', { get: () => start });
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => now }); // how fast a pointer moves is read from it
  globalThis.Date = new Proxy(Real, { construct: (t, x, n) => Reflect.construct(t, x.length ? x : [start + now], n), apply: () => new Real(start + now).toString(), get: (t, k) => (k === 'now' ? () => Math.floor(start + now) : t[k]) });
  let seed = 7; Math.random = () => { seed = seed * 48271 % 2147483647; return seed / 2147483647; };
  const later = (every) => (fn, ms = 0, ...args) => { ms = Math.max(1, Number(ms) || 0); timers.set(++id, { at: now + ms, every: every ? ms : 0, run: () => fn(...args) }); return id; };
  put(window, 'setTimeout', later(false)); put(window, 'setInterval', later(true)); for (const name of ['clearTimeout', 'clearInterval']) put(window, name, (n) => { timers.delete(n); });
  put(window, 'requestAnimationFrame', (fn) => { frames.set(++id, fn); return id; }); put(window, 'cancelAnimationFrame', (n) => { frames.delete(n); called.delete(n); });

  // What takes real time and tells the page itself when it is done.
  for (const [o, ...names] of [[window, 'fetch', 'createImageBitmap'], [Response.prototype, 'json', 'text', 'arrayBuffer', 'blob'], [Blob.prototype, 'text', 'arrayBuffer'], [HTMLImageElement.prototype, 'decode'], [globalThis.SubtleCrypto?.prototype ?? {}, 'digest']]) {
    for (const name of names) if (o[name]) { const real = o[name]; put(o, name, function (...args) { return wait(real.apply(this, args), name); }); }
  }
  const { open } = IDBFactory.prototype, { transaction } = IDBDatabase.prototype;
  IDBFactory.prototype.open = function (...x) { const r = open.apply(this, x); heard(r, 'success', 'error', 'blocked'); return r; };
  IDBDatabase.prototype.transaction = function (...x) { const r = transaction.apply(this, x); heard(r, 'complete', 'abort', 'error'); return r; };

  // Films are never played, only shown at a time. A camera is left as it is.
  const Media = HTMLMediaElement.prototype, own = { play: Media.play, pause: Media.pause, paused: Object.getOwnPropertyDescriptor(Media, 'paused').get }, films = new Map();
  const tell = (v, ...names) => { for (const n of names) v.dispatchEvent(new Event(n)); };
  const filmOf = (v) => { if (!films.has(v)) films.set(v, { on: false, at: v.currentTime, set: v.currentTime }); return films.get(v); };
  Media.play = async function () {
    if (this.srcObject) return own.play.call(this);
    const f = filmOf(this), was = f.on; f.on = true; this.preload = 'auto'; if (this.ended) f.at = 0;
    if (this.readyState < 2 && !this.error) await heard(this, 'loadeddata', 'error', 'emptied');
    if (this.error) throw new DOMException('no film', 'NotSupportedError'); if (!was && f.on) tell(this, 'play', 'playing');
  };
  Media.pause = function () { const f = films.get(this); if (!f) { own.pause.call(this); return; } if (f.on) { f.on = false; void turn().then(() => tell(this, 'pause')); } };
  Object.defineProperty(Media, 'paused', { configurable: true, get() { return films.has(this) ? !films.get(this).on : own.paused.call(this); } });
  /** One that begins by itself does so at zero, however long it took to arrive. */
  function holdFilms() { for (const v of document.querySelectorAll('video')) if (!v.srcObject && !films.has(v) && !own.paused.call(v)) { own.pause.call(v); const f = { on: true, at: 0, set: 0 }; films.set(v, f); show(v, f); } }
  /** It is loading, on its way to another place, or about to begin by itself. */
  const comes = (v) => !v.srcObject && !v.error && v.networkState !== 3 && (v.seeking || (v.networkState === 2 && v.readyState < 2) || (v.autoplay && !films.has(v) && v.readyState < 4));
  function show(v, f) {
    f.set = Math.min(v.duration, f.at + .004); // well inside the picture, not on the edge between two
    const there = heard(v, 'seeked', 'emptied', 'error'), shown = wait(v.requestVideoFrameCallback ? Promise.race([new Promise((done) => { v.requestVideoFrameCallback(done); }), there.then(() => new Promise(frame))]) : there); v.currentTime = f.set; return shown;
  }
  function showFilms(ms) {
    holdFilms();
    for (const [v, f] of films) {
      if (!f.on || v.readyState < 1 || !(v.duration > 0)) continue;
      if (Math.abs(v.currentTime - f.set) > .02) f.at = v.currentTime; // the page has gone somewhere else in it
      f.at += ms / 1000 * v.playbackRate; const over = f.at >= v.duration; if (over) f.at = v.loop ? f.at % v.duration : v.duration;
      const shown = show(v, f); if (over && !v.loop) { f.on = false; void wait(shown.then(() => tell(v, 'pause', 'ended'))); }
    }
  }

  // The document's own animations: the timeline is stopped from outside, here each of them is set to its time.
  const moving = new WeakMap();
  function setAnimations() {
    for (const a of document.getAnimations()) {
      if (a.timeline !== document.timeline) continue;
      if (!moving.has(a)) { if (a.playState === 'paused') continue; const at = Number(a.currentTime ?? 0); a.pause(); a.currentTime = at; moving.set(a, now); continue; }
      const ms = (now - moving.get(a)) * a.playbackRate; if (!ms) continue;
      const at = Number(a.currentTime ?? 0) + ms, end = a.effect?.getComputedTiming().endTime ?? Infinity; moving.set(a, now);
      if (at >= end || at < 0) a.finish(); else a.currentTime = at;
    }
  }

  /** What is still on its way, or ''. */
  const loading = () => [...waiting.values()][0] ?? (document.readyState === 'loading' ? 'the document' : document.fonts.status === 'loading' ? 'the fonts' : [...document.images].some((i) => !i.complete && i.loading !== 'lazy') ? 'a picture' : [...document.querySelectorAll('video')].some(comes) ? 'a film' : '');
  put(globalThis, '__film', {
    get now() { return now; },
    /** The mark in a field would blink in real time, so it is not shown. Resolves when nothing has been on its way for `calm` milliseconds, or with what it is after `patience` milliseconds. */
    async quiet(calm, patience) {
      document.documentElement?.style.setProperty('caret-color', 'transparent'); const began = Real.now(); let since = began, n = 0;
      for (;;) { await turn(); holdFilms(); const what = loading(), at = Real.now(); if (what && at - began > patience) return what; if (what) { since = at; n = 0; await new Promise(frame); } else if (++n >= 3 && at - since >= calm) break; else if (n >= 3) await new Promise(frame); }
      await new Promise(frame); setAnimations(); return '';
    },
    async step(ms) {
      const to = now + ms;
      for (;;) { let next = null; for (const [n, t] of timers) if (t.at <= to && (!next || t.at < next[1].at)) next = [n, t]; if (!next) break; const [n, t] = next; now = Math.max(now, t.at); if (t.every) t.at += t.every; else timers.delete(n); call(t.run); await turn(); }
      now = to; setAnimations(); await turn(); showFilms(now - last); last = now;
      for (const [n, fn] of frames) called.set(n, fn); frames.clear(); for (const [n, fn] of called) { called.delete(n); call(fn, now); } setAnimations();
    },
  });
}

/** The language a page takes its visitor to speak. */
export async function speak(page, lang) {
  await page.send('Emulation.setLocaleOverride', { locale: lang === 'ko' ? 'ko_KR' : 'en_US' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'language', { value: '${lang === 'ko' ? 'ko-KR' : 'en-US'}' });` });
}

/** Counts what a page is still fetching. A stream that never ends does not count, nor do the bytes of a film. */
function watchNetwork(page) {
  const open = new Map(); let seen = 0;
  page.onEvent('Network.requestWillBeSent', ({ requestId, request, type }) => { if (/^https?:/.test(request.url) && !/Media|WebSocket|EventSource|Ping/.test(type)) { open.set(requestId, request.url); seen++; } });
  page.onEvent('Network.responseReceived', ({ requestId, type }) => { if (/Fetch|XHR/.test(type)) open.delete(requestId); }); // the clock in the page knows whether the rest is awaited
  for (const name of ['Network.loadingFinished', 'Network.loadingFailed']) page.onEvent(name, ({ requestId }) => { open.delete(requestId); });
  return { open, get seen() { return seen; } };
}

/** Films as the networks take them: H.264 High, 4:2:0, closed groups of two seconds at most, bt709, the index in front, a silent track, no edit list; the track begins later by what an AAC encoder puts before it. */
function encoder({ out, fps, seconds, crf }) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-itsoffset', '0.0213334', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a', '-t', String(seconds),
    '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-tune', 'animation', '-refs', '4', '-level:v', '4.2', '-crf', String(crf), '-g', String(fps * 2), '-flags', '+cgop', '-bf', '0', '-r', String(fps), '-c:a', 'aac', '-b:a', '128k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact+cgop', '-flags:a', '+bitexact', '-movflags', '+faststart', '-use_editlist', '0', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => { ff.once('error', no); ff.once('close', (code) => (code ? no(new Error(`ffmpeg ended with ${code}`)) : ok())); }); done.catch(() => {}); ff.stdin.on('error', () => {});
  return { write: (data) => (ff.stdin.write(data) ? null : Promise.race([new Promise((ok) => { ff.stdin.once('drain', ok); }), done])), end: () => { ff.stdin.end(); return done; } };
}

/** The time of day a film begins, today. */
export const morning = () => new Date().setHours(8, 20, 0, 0);

/**
 * page: a tab of tests/browser/cdp.mjs that is still empty; it belongs to the film from then on. w, h: the window in CSS pixels; the film is `scale` times as large.
 * clip: [x, y, width, height], the part of the window that is filmed; all of it when left out.
 * top: how much of the page the phone covers at the top, as a notch does. at: the time of day at the first moment of the page.
 * before({ page, run, until }): what happens before the first picture. run(ms) lets time pass, until(expression) lets it pass until the page says so.
 * each({ page, t }): what somebody does after the picture at t seconds.
 * Returns { pictures, bytes, ms, same }: `same` is equal for two films only when every picture is.
 */
export async function film({ page, url, w, h, scale, seconds, fps = 30, out, clip = [0, 0, w, h], before, each, at = morning(), mobile = false, top = 0, crf = 20 }) {
  const began = Date.now(), net = watchNetwork(page), tick = 1000 / fps, count = Math.round(seconds * fps), hash = createHash('sha256'), [x, y, width, height] = clip, size = [width, height].map((n) => Math.round(n * scale * 1000) / 1000);
  if (size.some((n) => n % 2)) throw new Error(`a film needs even sizes, not ${size.join('x')}`);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${clock})(${at})` });
  await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile });
  if (top) await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { top } });
  await page.send('Animation.enable'); await page.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await page.goto(url); await page.waitFor('globalThis.__film');
  /** Until nothing is on its way. After something was fetched, what it holds may ask for more, and nobody says when a module has been read. */
  async function settle(seen) {
    for (const end = Date.now() + PATIENCE; ;) {
      const before = net.seen, what = await page.eval(`__film.quiet(${before === seen ? 0 : 80}, ${PATIENCE})`); if (what) throw new Error(`still waiting for ${what}`);
      if (!net.open.size && net.seen === before) { if (before === seen) return; seen = before; }
      if (Date.now() > end) throw new Error(`still waiting for ${[...net.open.values()].join(', ') || 'the page'}`);
      if (net.open.size) await new Promise((r) => setTimeout(r, 15));
    }
  }
  const step = async () => { const { seen } = net; await page.eval(`__film.step(${tick})`); await settle(seen); };
  const run = async (ms) => { for (let n = Math.round(ms / tick); n > 0; n--) await step(); };
  const until = async (what, ms = 20_000) => { for (let n = Math.ceil(ms / tick); n > 0; n--) { if (await page.eval(`Boolean(${what})`)) return; await step(); } throw new Error(`never: ${what}`); };
  await settle(-1); await page.eval(`__film.quiet(300, ${PATIENCE})`); await before?.({ page, run, until });
  const pen = encoder({ out, fps, seconds: count / fps, crf });
  for (let i = 0; i < count; i++) {
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, clip: { x, y, width, height, scale: 1 } }), picture = Buffer.from(data, 'base64'); hash.update(picture);
    await pen.write(picture); if (i < count - 1) { await each?.({ page, t: i / fps }); await step(); }
  }
  await pen.end(); if (page.errors.length) throw new Error(page.errors.join('\n'));
  return { pictures: count, bytes: (await stat(out)).size, ms: Date.now() - began, same: hash.digest('hex').slice(0, 16) };
}
