import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BRAND } from '../shared/brand.mjs';
import files, { demo } from '../phone/files.mjs';
import { copyPhone } from '../scripts/build-pages.mjs';
import { answerSdp, computerOf, connect, durablePairing, needsConsent, parsePairing, scannedPairing, stamped } from '../phone/connection.mjs';

const fragment = ['v1', 'abcdEF+/', 'a'.repeat(24), 'A'.repeat(43), '47820', 'z'.repeat(22), '192.168.1.5,2001:db8::1,home.local'].join('~');

test('validates QR shape and rejects SDP injection before constructing the answer', () => {
  const pairing = parsePairing('#' + fragment);
  assert.equal(pairing.ufrag, 'abcdEF+/');
  assert.equal(pairing.fp.split(':').length, 32);
  assert.equal(pairing.addrs.length, 3);
  const sdp = answerSdp(pairing, '0');
  assert.match(sdp, /a=ice-lite\r\n/);
  assert.match(sdp, /a=fingerprint:sha-256 /);
  assert.equal(sdp.match(/ typ host/g).length, 3);
  assert.throws(() => answerSdp(pairing, '0\r\na=setup:active'));
  for (const invalid of ['v2', fragment + '~', fragment.replace('47820', '65536'),
    fragment.replace('2001:db8::1', 'fe80::1'), fragment.replace('home.local', 'home.local\r\na=setup:active')]) {
    assert.equal(parsePairing(invalid), null);
  }
});

test('a link to another computer than the known one, or to one that may be far away, is asked about first', () => {
  const at = (address, fp) => parsePairing(fragment.split('~').map((part, i) => i === 6 ? address : i === 3 && fp ? fp : part).join('~'));
  const home = at('192.168.0.2');
  assert.equal(needsConsent(home, null), false, 'a new phone, a computer of this network');
  assert.equal(needsConsent(at('10.0.0.7,home.local'), home), false, 'the same computer at another address');
  assert.equal(needsConsent(at('192.168.0.9', 'B'.repeat(43)), home), true, 'another computer');
  for (const far of ['203.0.113.5', '192.168.0.2,203.0.113.5', '2001:db8::1']) assert.equal(needsConsent(at(far), null), true, far);
  for (const never of ['0.0.0.0', '127.0.0.1', '224.0.0.1', '255.255.255.255']) assert.equal(at(never), null, never);
});

test('a phone with something of its own asks about every computer it does not know, and says which one it is', () => {
  const near = parsePairing(fragment), known = parsePairing(fragment.replace('z'.repeat(22), 't.' + 'i'.repeat(16) + '.' + 't'.repeat(32)));
  const home = parsePairing(fragment.replace('2001:db8::1,', ''));
  assert.equal(needsConsent(home, null, true), true); assert.equal(needsConsent(home, null, false), false);
  assert.equal(needsConsent(home, known, true), false, 'the known one gets what comes by itself');
  assert.equal(computerOf(near), 'home'); assert.equal(computerOf(parsePairing(fragment.replace(',2001:db8::1,home.local', ''))), '192.168.1.5');
});

/** One connection over a line that only this test speaks on. */
function dial(auth, on = {}) {
  const ended = [], channels = [], before = [globalThis.RTCPeerConnection, globalThis.document];
  globalThis.RTCPeerConnection = class { createDataChannel(label) { const c = { label, readyState: 'open', bufferedAmount: 0, send() {} }; channels.push(c); return c; } async createOffer() { return {}; } async setLocalDescription() { this.localDescription = { sdp: 'a=mid:0\r\n' }; } async setRemoteDescription() {} close() { for (const c of channels) c.readyState = 'closed'; } };
  globalThis.document = { hidden: false };
  const line = connect(parsePairing(fragment.replace('z'.repeat(22), auth)), { hello: () => ({ type: 'hello' }), ready() {}, command() {}, ended: reason => ended.push(reason), ...on });
  channels[0].onopen();
  return { line, ended, say: message => channels[0].onmessage({ data: JSON.stringify(message) }), done() { line.close(); [globalThis.RTCPeerConnection, globalThis.document] = before; } };
}
const key = 't.' + 'i'.repeat(16) + '.' + 't'.repeat(32);

test('the phone hears that it was taken off or replaced, and only the Mac that knew it may say so', () => {
  for (const [reason, heard] of [['forgotten', 'forgotten'], ['replaced', 'replaced'], ['anything', 'network']]) { const x = dial(key); x.say({ ok: true }); x.say({ type: 'bye', reason }); assert.deepEqual(x.ended, [heard]); x.done(); }
  for (const [auth, reason, heard] of [[key, 'forgotten', 'forgotten'], [key, 'auth', 'auth'], [key, 'rate', 'rate'], ['z'.repeat(22), 'forgotten', 'auth']]) { const x = dial(auth); x.say({ ok: false, reason }); assert.deepEqual(x.ended, [heard]); x.done(); }
});

test('a line that is given up while it opens leaves no clock running', t => {
  t.mock.timers.enable({ apis: ['setInterval'] }); const real = globalThis.setInterval; let clocks = 0; globalThis.setInterval = (...args) => { clocks++; return real(...args); };
  const x = dial(key, { ready: () => x.line.close() }); x.say({ ok: true }); globalThis.setInterval = real; assert.equal(clocks, 0); x.done();
});

test('every browser of an iPhone has its own name, and the ones that cannot add a page do not say they can', async t => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); t.after(() => Object.defineProperty(globalThis, 'navigator', had));
  const phone = (os, sign) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${sign} Mobile/15E148 Safari/604.1`, cases = [
    [phone('18_5', 'CriOS/138.0'), 'Chrome', true], [phone('16_4', 'EdgiOS/112.0'), 'Edge', true], [phone('16_3_1', 'FxiOS/110.0'), 'Firefox', false], [phone('15_0', 'Version/15.0'), 'Safari', true], ['Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile', '', false]];
  for (const [i, [userAgent, name, can]] of cases.entries()) { Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent, platform: '', maxTouchPoints: 5 } }); const { browser, canAdd } = await import(`../phone/device.mjs?${i}`); assert.deepEqual([browser, canAdd], [name, can], userAgent); }
});

test('scans canonical or same-page QR URLs, and rewrites only the auth slot', () => {
  const here = new URL('https://example.test/subpath/phone/index.html');
  const pairing = scannedPairing(BRAND.phoneUrl + '#' + fragment, here);
  assert.deepEqual(scannedPairing('https://example.test/subpath/phone/#' + fragment, here), pairing);
  assert.equal(scannedPairing('https://other.test/subpath/phone/#' + fragment, here), null);
  assert.equal(scannedPairing('https://example.test/other/#' + fragment, here), null);
  const deviceId = 'i'.repeat(16), token = 't'.repeat(32);
  const durable = durablePairing(pairing, { deviceId, token });
  assert.equal(durable.fragment, fragment.replace('z'.repeat(22), 't.' + deviceId + '.' + token));
  assert.deepEqual(parsePairing(durable.fragment).auth, { deviceId, token });
  assert.equal(durablePairing(pairing, { deviceId, token: 'short' }), null);
});

test('converts camera and sensor capture timestamps to the Mac clock', () => {
  assert.deepEqual(stamped({ type: 'noperson' }, 100, 12), { type: 'noperson', t: 100, ts: 112 });
  assert.deepEqual(stamped({ type: 'orient', rows: [[100, 1, 0, 0, 0], [110, 1, 0, 0, 0]] }, 100, 12),
    { type: 'orient', t: 100, ts: 112, rows: [[112, 1, 0, 0, 0], [122, 1, 0, 0, 0]] });
});

test('static entry uses relative resources and locks down external HTTP connections', async () => {
  const root = new URL('../', import.meta.url);
  const html = await readFile(new URL('phone/index.html', root), 'utf8');
  assert.match(html, /connect-src 'self'/);
  assert.doesNotMatch(html, /(?:src|href)="(?:\/|https?:)/);
  const manifest = JSON.parse(await readFile(new URL('phone/manifest.webmanifest', root)));
  assert.equal(manifest.start_url, undefined);
  assert.equal(new Set(files).size, files.length);
  await Promise.all(files.map(path => readFile(new URL(path, root))));
});

/** Follows every import, style and file from a page on, and returns what was met. Each has to be in the list. */
async function follow(page, listed, more = [], but = []) {
  const root = new URL('../', import.meta.url), seen = new Set();
  const html = await readFile(new URL(page, root), 'utf8');
  const open = [page, ...more].map(path => new URL(path, root)).concat([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, path]) => new URL(path, new URL(page, root))));
  while (open.length) {
    const url = open.pop(), path = url.href.slice(root.href.length);
    if (seen.has(path) || but.includes(path)) continue;
    seen.add(path);
    assert.ok(listed.has(path), path + ' is missing in phone/files.mjs');
    if (path.startsWith('vendor/') || !/\.(m?js|css)$/.test(path)) continue;
    const text = await readFile(url, 'utf8');
    const links = path.endsWith('.css') ? text.matchAll(/url\("([^")]+)"\)/g)
      : text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\()'(\.[^']*\.[a-z0-9]+)'/g);
    for (const [, link] of links) open.push(new URL(link, url));
  }
  return seen;
}

test('the lists for Pages and the worker hold every file the page and its demo can load', async () => {
  const seen = await follow('phone/index.html', new Set(files), ['phone/sw.js'], ['phone/demo.mjs']); // the page itself never asks for the demo
  assert.ok(seen.has('web/figure/body.bin') && seen.has('web/figure/moves/floor.mjs') && seen.has('shared/en.mjs'));
  const more = await follow('demo/index.html', new Set([...files, ...demo]));
  assert.deepEqual(demo.filter(path => !more.has(path)), [], 'nothing is published for nobody');
  assert.deepEqual(demo.filter(path => files.includes(path)), [], 'no phone keeps what only the demo needs');
});

test('the demo is the same page with samples in it, outside the folder that a kept copy answers for', async () => {
  const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8'), [page, own] = await Promise.all(['phone/index.html', 'demo/index.html'].map(read));
  const part = (html, from) => html.slice(html.indexOf(from)), rule = html => html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(part(own, '<body>'), part(page, '<body>')); assert.equal(rule(own), rule(page));
  const loads = html => [...html.matchAll(/<(?:script|link rel="stylesheet")[^>]*(?:src|href)="([^"]+)"/g)].map(([, path]) => path);
  assert.deepEqual(loads(own), loads(page).map(path => path.replace(/^\.\//, '../phone/')));
  assert.match(own, /<html lang="ko" data-demo>/); assert.doesNotMatch(page, /data-demo/); assert.doesNotMatch(own, /rel="manifest"|web-app-capable/, 'it is nothing to put on a home screen');
});

test('the built page carries a version made from its contents', async () => {
  const stage = await mkdtemp(join(tmpdir(), 'phone-pages-'));
  try {
    await copyPhone(stage);
    const version = /version = '([0-9a-f]{16})'/.exec(await readFile(join(stage, 'phone/files.mjs'), 'utf8'))?.[1];
    assert.ok(version); assert.match(await readFile(join(stage, 'phone/sw.js'), 'utf8'), new RegExp(`from './files\\.mjs\\?v=${version}'`), 'a list out of the cache of the browser would belong to another version');
    await Promise.all(demo.map(path => readFile(join(stage, path))));
  } finally { await rm(stage, { recursive: true, force: true }); }
});
