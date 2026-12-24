import { BRAND } from '../shared/brand.mjs';
import { createSync } from '../shared/timesync.mjs';

export const epoch = (time = performance.now()) => performance.timeOrigin + time;
export const modes = ['camera', 'sensor', 'remote'];
const maxMessage = 8192;
const flowTypes = new Set(['pose', 'noperson', 'orient', 'acc']);
const base64url = (text, size) => typeof text === 'string' && text.length === size && /^[A-Za-z0-9_-]+$/.test(text);
const hex = text => [...atob(text.replaceAll('-', '+').replaceAll('_', '/'))]
  .map(byte => byte.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':');

function addressAllowed(address) {
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/i.test(address)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) {
    const parts = address.split('.').map(Number);
    return parts.every(n => n <= 255) && parts[0] > 0 && parts[0] !== 127 && parts[0] < 224;
  }
  if (!/^[0-9a-f:.]+$/i.test(address) || !address.includes(':') || /^fe[89ab]/i.test(address)) return false;
  try { return new URL('https://[' + address + ']/').hostname.startsWith('['); } catch { return false; }
}

/** Only a computer on the same network can have such an address. Kept in step with server/phone/identity.mjs. */
const nearby = address => /\.local$/i.test(address) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address) || /^f[cd]/i.test(address);

/** Anybody can send a link. The phone asks before it follows one to another computer than its own, or to one that may be far away. holds: something on this phone would go there or be replaced. */
export const needsConsent = (next, known, holds = false) => known ? known.fp !== next.fp : next.confirm || holds;
/** What the person can tell a computer by before anything is sent to it: its name on the network, else its address. */
export const computerOf = pairing => (pairing.addrs.find(address => /\.local$/i.test(address)) ?? pairing.addrs[0]).replace(/\.local$/i, '');

export function parsePairing(fragment) {
  if (typeof fragment !== 'string' || fragment.length > 2048) return null;
  const parts = fragment.replace(/^#/, '').split('~');
  const [version, ufrag, pwd, fp, port, secret, hosts] = parts;
  if (parts.length !== 7 || version !== 'v1' || !/^[A-Za-z0-9+/]{8}$/.test(ufrag) ||
      !/^[A-Za-z0-9+/]{24}$/.test(pwd) || !base64url(fp, 43) || !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return null;
  const addrs = hosts.split(',');
  if (!addrs.length || addrs.length > 13 || !addrs.every(addressAllowed)) return null;
  const [prefix, id, token, extra] = secret.split('.');
  const auth = base64url(secret, 22) ? { pair: secret }
    : prefix === 't' && extra === undefined && base64url(id, 16) && base64url(token, 32) ? { deviceId: id, token } : null;
  return auth ? { fragment: parts.join('~'), ufrag, pwd, fp: hex(fp), port: +port, auth, addrs, confirm: addrs.some(address => !nearby(address)) } : null;
}

export function scannedPairing(value, here) {
  if (typeof value !== 'string' || value.length > 2300) return null;
  try {
    const url = new URL(value);
    const canonical = new URL(BRAND.phoneUrl);
    const samePage = base => url.origin === base.origin &&
      url.pathname.replace(/(?:index\.html)?\/$|index\.html$/, '').replace(/\/$/, '') === base.pathname.replace(/index\.html$|\/$/g, '').replace(/\/$/, '');
    return (samePage(here) || samePage(canonical)) && !url.username && !url.password ? parsePairing(url.hash) : null;
  } catch { return null; }
}

export function durablePairing(pairing, { deviceId, token }) {
  if (!base64url(deviceId, 16) || !base64url(token, 32)) return null;
  const parts = pairing.fragment.split('~');
  parts[5] = 't.' + deviceId + '.' + token;
  return parsePairing(parts.join('~'));
}

/** The same computer with the addresses it has now, the newest first. The old ones stay for a while: the next evening it may be back there. */
export function withAddresses(pairing, addrs) {
  if (!Array.isArray(addrs)) return null;
  const parts = pairing.fragment.split('~'), fresh = addrs.filter(address => typeof address === 'string' && addressAllowed(address));
  if (!fresh.length) return null;
  parts[6] = [...new Set([...fresh, ...pairing.addrs])].slice(0, 8).join(',');
  return parsePairing(parts.join('~'));
}

export function answerSdp(q, mid) {
  if (!/^[\w-]{1,32}$/.test(mid)) throw new Error('bad mid');
  return [
    'v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE ' + mid, 'a=ice-lite',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=mid:' + mid,
    'a=ice-ufrag:' + q.ufrag, 'a=ice-pwd:' + q.pwd, 'a=fingerprint:sha-256 ' + q.fp, 'a=setup:passive',
    'a=sctp-port:5000', 'a=max-message-size:' + maxMessage,
    ...q.addrs.map((addr, index) => 'a=candidate:' + (index + 1) + ' 1 udp ' + (2130706431 - index * 256) + ' ' + addr + ' ' + q.port + ' typ host'),
    'a=end-of-candidates', '',
  ].join('\r\n');
}

export function stamped(message, t, offset) {
  if (message.rows) return { ...message, t, ts: t + offset,
    rows: message.rows.map(([time, ...values]) => [time + offset, ...values]) };
  return { ...message, t, ts: t + offset };
}

export function connect(pairing, { hello, ready, command, ended }) {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const ctl = pc.createDataChannel('ctl');
  const flow = pc.createDataChannel('flow', { ordered: false, maxRetransmits: 0 });
  const sync = createSync();
  const rows = new Map();
  let open = false, closed = false, authenticating = false, timeout, ticker, lastSync = 0, lastReply = 0, sentSync;
  let syncCount = 0;

  function close(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearInterval(ticker);
    rows.clear();
    pc.close();
    if (reason) ended(reason);
  }

  function send(message, t = epoch()) {
    const channel = flowTypes.has(message.type) ? flow : ctl;
    if (!open || channel.readyState !== 'open' || channel.bufferedAmount > 16_384) return false;
    if (message.row) {
      let batch = rows.get(message.type);
      if (!batch) rows.set(message.type, batch = []);
      if (batch.length < 16) batch.push([t, ...message.row]);
      return true;
    }
    if (flowTypes.has(message.type) && (!sync.size() || document.hidden)) return false;
    try { channel.send(JSON.stringify(stamped(message, t, sync.offset()))); return true; }
    catch { return false; }
  }

  function askClock() {
    if (ctl.readyState !== 'open') return;
    sentSync = epoch();
    lastSync = performance.now();
    ctl.send(JSON.stringify({ type: 'sync', t0: sentSync }));
  }

  function tick() {
    if (performance.now() - lastReply > 30_000) return close('network');
    if (performance.now() - lastSync > 8000) askClock();
    for (const [type, batch] of rows) send({ type, rows: batch }, batch[0][0]);
    rows.clear();
  }

  ctl.onmessage = event => {
    if (typeof event.data !== 'string' || event.data.length > maxMessage) return close('network');
    let msg;
    try { msg = JSON.parse(event.data); } catch { return close('network'); }
    if (!msg || typeof msg !== 'object') return close('network');
    if (!open) {
      if (msg.ok !== true) return close(msg.reason === 'rate' || msg.reason === 'forgotten' && pairing.auth.token ? msg.reason : 'auth'); // only the Mac that knew this phone may say that it forgot it
      const durable = pairing.auth.pair ? durablePairing(pairing, msg) : pairing;
      if (!durable) return close('auth');
      open = true;
      clearTimeout(timeout);
      lastReply = performance.now();
      ready(durable, msg.computer);
      if (closed) return; // the person has to be asked first
      send(hello());
      askClock();
      ticker = setInterval(tick, 100);
      return;
    }
    if (msg.type === 'sync' && msg.t0 === sentSync) {
      sync.add({ ...msg, t3: epoch() });
      lastReply = performance.now();
      if (++syncCount < 4) askClock();
      if (sync.size()) send({ type: 'sync', offset: sync.offset(), rtt: sync.rtt(), unc: sync.uncertainty() });
    } else if (msg.type === 'bye') close(['forgotten', 'replaced'].includes(msg.reason) ? msg.reason : 'network');
    else if (msg.type === 'identify') {
      send(hello());
      askClock();
    } else command(msg);
  };

  function helloWhenOpen() {
    if (closed || authenticating || ctl.readyState !== 'open' || flow.readyState !== 'open') return;
    authenticating = true;
    clearTimeout(timeout);
    timeout = setTimeout(() => close('network'), 5200);
    const { device, mode } = hello();
    ctl.send(JSON.stringify({ type: 'hello', v: 1, device, mode, ...pairing.auth }));
  }

  ctl.onopen = flow.onopen = helloWhenOpen;
  ctl.onclose = () => close('network');
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) close('network'); };
  timeout = setTimeout(() => close('network'), 8200);
  void (async () => {
    await pc.setLocalDescription(await pc.createOffer());
    if (closed) return;
    const mid = /a=mid:(\S+)/.exec(pc.localDescription.sdp)?.[1];
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp(pairing, mid ?? '') });
  })().catch(() => close('network'));
  /** Does anybody still answer? Without a word within ms the line counts as cut, whatever the browser says about it. */
  function probe(ms) {
    if (!open || closed) return;
    const asked = performance.now();
    askClock();
    setTimeout(() => { if (lastReply < asked) close('network'); }, ms);
  }
  return { send, close, probe };
}
