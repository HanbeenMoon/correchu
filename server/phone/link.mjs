import { timingSafeEqual } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { BRAND } from '../../shared/brand.mjs';
import { now as clock } from '../config.mjs';
import { devices } from './devices.mjs';
import { isPrivate, lanAddresses, loadIdentity, randomId } from './identity.mjs';
import { budget, createSession } from './session.mjs';
import { checkBinding } from './stun.mjs';

export const modes = new Set(['camera', 'sensor', 'remote']);
const samples = new Set(['pose', 'noperson', 'orient', 'acc']);
const actions = new Set(['next', 'pause', 'stop', 'redo', 'skip', 'pain']);
const pairLifetime = 5 * 60_000, helloLifetime = 5000;
const maxSessions = 8, maxWaiting = 2, maxChecks = 64;
const isId = value => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
const safeText = (value, limit) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, limit) : '';
const vector = (value, max, min = max) => Array.isArray(value) && value.length >= min && value.length <= max && value.every(Number.isFinite);

function applicationMessage(message) {
  const { type, t, ts } = message;
  if (!Number.isFinite(t) || !Number.isFinite(ts)) return null;
  const base = { type, t, ts };
  switch (type) {
    case 'hello':
      if (!modes.has(message.mode)) return null;
      return { ...base, device: safeText(message.device, 60), ua: safeText(message.ua, 240), mode: message.mode, page: Number.isInteger(message.page) ? message.page : 2,
        caps: Object.fromEntries(['camera', 'motion', 'wakeLock'].map(key => [key, message.caps?.[key] === true])) };
    case 'mode':
      return modes.has(message.mode) ? { ...base, mode: message.mode } : null;
    case 'sync':
      return [message.offset, message.rtt, message.unc].every(Number.isFinite)
        ? { ...base, offset: message.offset, rtt: message.rtt, unc: message.unc } : null;
    case 'state':
      return { ...base, battery: Number.isFinite(message.battery) ? message.battery : null, visible: message.visible === true,
        fps: Number.isFinite(message.fps) ? message.fps : 0, error: safeText(message.error, 160) || null };
    case 'pose':
      if (!vector(message.lm, 132) || !vector(message.wl, 99) || ![message.w, message.h].every(n => Number.isInteger(n) && n > 0 && n <= 8192) ||
          !['environment', 'user'].includes(message.facing)) return null;
      return { ...base, w: message.w, h: message.h, facing: message.facing, lm: message.lm, wl: message.wl };
    case 'noperson':
      return base;
    case 'orient':
    case 'acc':
      return Array.isArray(message.rows) && message.rows.length > 0 && message.rows.length <= 16 &&
        message.rows.every(row => vector(row, type === 'orient' ? 5 : 4)) ? { ...base, rows: message.rows } : null;
    case 'remote':
      return actions.has(message.action) && (message.action !== 'pain' || Number.isInteger(message.value) && message.value >= 0 && message.value <= 10)
        ? { ...base, action: message.action, value: message.action === 'pain' ? message.value : null, id: safeText(message.id, 64) || undefined } : null;
    // What the phone keeps for itself, see sync.mjs. Its acts and visits are checked where they are written.
    case 'want':
      return { ...base, have: isId(message.have) ? message.have : '' };
    case 'do':
      return isId(message.id) && Number.isFinite(message.at) && Array.isArray(message.acts) && message.acts.length > 0 && message.acts.length <= 20
        ? { ...base, id: message.id, at: message.at + ts - t, acts: message.acts } : null;
    case 'visit':
      return isId(message.id) ? { ...base, id: message.id, visit: message.visit } : null;
    default: return null;
  }
}

/** name: what the computer is called on its own network. It stays the same on another Wi-Fi, where the addresses do not. */
export async function createLink({ dir, port = 47820, computer, name = '', onState, onMessage, log } = {}) {
  const identity = await loadIdentity(dir);
  const key = Buffer.from(identity.pwd);
  const registry = devices(dir);
  const sockets = new Map(), sessions = new Map(), checks = new Map();
  const bindingBudget = budget(400), failures = new Map();
  let enabled = false, disposed = false, active = null, secret = null, expiresAt = null;
  let error = null, timer, networkTimer;
  let lifecycle = Promise.resolve();

  const refresh = now => {
    secret = randomId();
    expiresAt = now + pairLifetime;
  };

  function home() {
    const all = [...sockets.keys()].filter(address => address !== '127.0.0.1'), near = all.filter(isPrivate);
    const addresses = near.length ? near : all; // a public address makes the phone ask first, so it is only given when there is no other
    return addresses.length && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(name) ? [...addresses, name + '.local'] : addresses;
  }

  function info() {
    const addresses = home();
    const url = enabled && addresses.length && secret
      ? BRAND.phoneUrl + '#' + ['v1', identity.ufrag, identity.pwd, identity.fp, port, secret, addresses.join(',')].join('~')
      : null;
    return {
      state: !enabled ? 'off' : active ? 'connected' : 'waiting',
      device: active ? { id: active.device.id, name: active.device.name, since: active.since } : null,
      known: registry.known(), mode: active?.mode ?? null, url, expiresAt, addresses: addresses.length, error,
    };
  }

  function emit(callback, value) {
    try { Promise.resolve(callback?.(value)).catch(() => {}); } catch {}
  }

  const publish = () => emit(onState, info());
  function release(session, message) {
    if (sessions.get(session.remote) === session) sessions.delete(session.remote);
    for (const [path, check] of checks) if (check.remote === session.remote) checks.delete(path);
    if (active === session) {
      active = [...sessions.values()].reverse().find(client => client.device) ?? null;
      publish();
      active?.wire.send({ type: 'identify' });
    }
    session.wire.close(message);
  }

  function reject(session, reason = 'auth') {
    const now = Date.now();
    const failure = failures.get(session.peer);
    if (failure && failure.until > now) failure.count++;
    else if (failures.has(session.peer) || failures.size < maxChecks) {
      failures.set(session.peer, { count: 1, until: now + 60_000 });
    }
    release(session, { ok: false, reason });
  }

  function authenticate(session, message, channel, now) {
    if (now - session.since >= helloLifetime || channel !== 'ctl' || message.type !== 'hello') return reject(session);
    const failure = failures.get(session.peer);
    if (failure?.until > now && failure.count >= 10) {
      return release(session, { ok: false, reason: 'rate' });
    }
    const name = safeText(message.device, 60).trim() || '휴대폰';
    let device, token;
    if (typeof message.pair === 'string' && message.v === 1 && secret && now < expiresAt) {
      const candidate = Buffer.from(message.pair), expected = Buffer.from(secret);
      if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
        const paired = registry.pair(name, now);
        if (paired) {
          ({ device, token } = paired);
          refresh(now);
        }
      }
    } else if (/^[\w-]{16}$/.test(message.deviceId ?? '') && typeof message.token === 'string' && message.token.length === 32) {
      device = registry.login(message.deviceId, message.token, now);
      if (!device && registry.wasRemoved(message.deviceId, message.token)) return reject(session, 'forgotten');
    }
    if (!device) return reject(session);
    session.device = device;
    session.since = now;
    session.mode = modes.has(message.mode) ? message.mode : 'remote';
    if (!session.wire.send({ ok: true, deviceId: device.id, ...(token ? { token } : {}), computer: safeText(computer, 80) })) return release(session);
    const previous = active;
    active = session;
    for (const other of sessions.values()) {
      if (other !== session && other.device?.id === device.id) release(other, { type: 'bye', reason: 'replaced' });
    }
    if (previous && previous !== session && previous.device?.id !== device.id) {
      previous.wire.send({ type: 'record', on: false });
      previous.wire.send({ type: 'sensor', on: false });
    }
    publish();
  }

  function received(session, message, channel) {
    const now = Date.now(), arrived = clock();
    if (!enabled || !message || typeof message !== 'object' || Array.isArray(message)) return release(session);
    if (!session.device) return authenticate(session, message, channel, now);
    if (channel === 'ctl' && message.type === 'sync' && Number.isFinite(message.t0)) {
      session.lastSeen = now;
      session.wire.send({ type: 'sync', t0: message.t0, t1: arrived, t2: clock() });
      return;
    }
    if (samples.has(message.type) !== (channel === 'flow')) return release(session);
    const safe = applicationMessage(message);
    if (!safe) return;
    session.lastSeen = now;
    if (safe.mode) session.mode = safe.mode;
    if (active !== session) return;
    if (safe.mode) publish();
    emit(onMessage, safe);
  }

  /** Who only knows an old code holds a place for a moment, two at most: the oldest one waiting goes when a place is needed. */
  function makeRoom(address) {
    const waiting = [...sessions.values()].filter(session => !session.device), same = waiting.filter(session => session.peer === address);
    if (same.length >= maxWaiting) release(same[0]);
    else if (sessions.size >= maxSessions && waiting.length) release(waiting[0]);
    return sessions.size < maxSessions;
  }

  function packet(sock, local, data, peer) {
    if (!enabled || data.length === 0 || data.length > 4096) return;
    const path = local + '|' + peer.address + '|' + peer.port;
    const now = Date.now();
    const reply = value => {
      try { sock.send(value, peer.port, peer.address, () => {}); } catch {}
    };
    let session;
    try {
      if (data[0] < 4) {
        const binding = checkBinding(data, identity.ufrag, key, peer, bindingBudget);
        if (!binding) return;
        if (!checks.has(path) && checks.size >= maxChecks) {
          const idle = [...checks].find(([, check]) => !sessions.has(check.remote));
          if (!idle) return;
          checks.delete(idle[0]);
        }
        session = sessions.get(binding.remote);
        checks.set(path, { remote: binding.remote, until: now + (session ? 45_000 : helloLifetime) });
        if (session && binding.nominated) Object.assign(session, { local, reply });
        reply(binding.response);
        return;
      }
      if (data[0] < 20 || data[0] > 63) return;
      const check = checks.get(path);
      if (!check || check.until <= now) return;
      session = sessions.get(check.remote);
      if (!session && data[0] === 22 && makeRoom(peer.address)) {
        // ICE may nominate a different checked route after the DTLS handshake.
        // Keep the same DTLS association for this ICE generation.
        const client = {
          remote: check.remote, local, reply, peer: peer.address, dtlsPeer: [peer.address, peer.port],
          since: now, lastSeen: now, device: null, mode: null,
        };
        client.wire = createSession({
          identity, reply: value => client.reply(value), address: sock.address(),
          onMessage: (message, channel) => received(client, message, channel),
          onClose: () => { if (sessions.get(client.remote) === client) release(client); },
        });
        sessions.set(client.remote, client);
        check.until = now + 45_000;
        session = client;
      }
      session?.wire.packet(data, session.dtlsPeer);
    } catch {
      if (session) release(session);
    }
  }

  function bind(local) {
    return new Promise(resolve => {
      const ipv6 = local.includes(':');
      const sock = createSocket({ type: ipv6 ? 'udp6' : 'udp4', ipv6Only: ipv6 });
      sock.on('message', (data, peer) => packet(sock, local, data, peer));
      sock.on('error', () => {
        if (sockets.get(local) === sock) {
          sockets.delete(local);
          for (const session of sessions.values()) if (session.local === local) release(session);
          closeSocket(sock);
          error = 'bind';
          emit(log, 'phone_udp_bind');
          publish();
        } else {
          closeSocket(sock);
          resolve(false);
        }
      });
      sock.bind(port, local, () => {
        if (!port) port = sock.address().port;
        sock.unref();
        sockets.set(local, sock);
        resolve(true);
      });
    });
  }

  function closeSocket(sock) {
    return new Promise(resolve => {
      try { sock.close(resolve); } catch { resolve(); }
    });
  }

  async function reconcile() {
    if (!enabled) return;
    const found = lanAddresses(), near = found.filter(isPrivate);
    const desired = ['127.0.0.1', ...(near.length ? near : found)]; // a public address would open the port to the internet
    let changed = false;
    for (const [local, sock] of sockets) {
      if (desired.includes(local)) continue;
      sockets.delete(local);
      for (const session of sessions.values()) if (session.local === local) release(session);
      for (const path of checks.keys()) if (path.startsWith(local + '|')) checks.delete(path);
      await closeSocket(sock);
      changed = true;
    }
    const previous = error;
    let failed = false;
    for (const local of desired) {
      if (sockets.has(local)) continue;
      if (await bind(local)) changed = true;
      else failed = true;
    }
    error = failed ? 'bind' : desired.length === 1 ? 'no_address' : null;
    if (changed || previous !== error) publish();
  }

  function sweep() {
    const now = Date.now();
    for (const [peer, failure] of failures) if (failure.until <= now) failures.delete(peer);
    for (const [path, { until }] of checks) if (until <= now) checks.delete(path);
    for (const session of sessions.values()) {
      if (session.device ? now - session.lastSeen > 45_000 : now - session.since >= helloLifetime) release(session);
    }
    if (secret && now >= expiresAt) { refresh(now); publish(); }
  }

  function serialize(fn) {
    const work = lifecycle.then(fn);
    lifecycle = work.catch(() => {});
    return work;
  }

  async function stop() {
    enabled = false;
    clearInterval(timer);
    clearInterval(networkTimer);
    active = null;
    for (const session of sessions.values()) release(session);
    checks.clear();
    const closing = [...sockets.values()].map(closeSocket);
    sockets.clear();
    secret = expiresAt = error = null;
    if (closing.length) await Promise.all(closing);
    publish();
    return info();
  }

  return {
    info, home,
    /** Without pairing there is no code and no new phone gets in: only the ones already known find the computer again. */
    on({ pairing = true } = {}) {
      return serialize(async () => {
        if (disposed) return info();
        const opened = pairing && !secret;
        if (opened) refresh(Date.now());
        if (enabled) {
          if (opened) publish();
          return info();
        }
        enabled = true;
        await reconcile();
        timer = setInterval(sweep, 250);
        networkTimer = setInterval(() => { void serialize(reconcile).catch(() => {}); }, 4000);
        timer.unref();
        networkTimer.unref();
        return info();
      });
    },
    off: () => serialize(stop),
    forget(deviceId) {
      return serialize(() => {
        const id = deviceId ?? active?.device.id;
        if (!id) return info();
        registry.forget(id);
        for (const session of sessions.values()) {
          if (session.device?.id === id) release(session, { type: 'bye', reason: 'forgotten' });
        }
        publish();
        return info();
      });
    },
    send(msg) {
      if (!active || !active.wire.send({ t: Date.now(), ...msg })) return false;
      if (msg.type === 'mode') { active.mode = msg.mode; publish(); }
      return true;
    },
    close() { disposed = true; return serialize(stop); },
  };
}
