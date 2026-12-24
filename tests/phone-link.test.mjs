import { strict as assert } from 'node:assert';
import { randomBytes, X509Certificate } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { once } from 'node:events';
import { test } from 'node:test';
import { classes, DtlsClient, Event, Message, methods, parseMessage, RTCDataChannel, RTCDataChannelParameters, RTCSctpTransport } from 'werift';
import { now } from '../server/config.mjs';
import { createLink } from '../server/phone/link.mjs';
import { loadIdentity } from '../server/phone/identity.mjs';
import { parsePairing } from '../phone/connection.mjs';

async function until(read, timeout = 20000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    const result = read();
    if (result) return result;
    await wait(20);
  }
  throw new Error('event timeout');
}

const fields = info => {
  const value = new URL(info.url).hash.slice(1).split('~');
  value[6] = '192.168.0.2'; // a phone only takes addresses of its own network; the socket below talks to this computer
  return value;
};

/** The first packet of a phone: a check signed with the password in the QR. */
function checkFor({ ufrag, pwd }) {
  const request = new Message(methods.BINDING, classes.REQUEST);
  request.setAttribute('USERNAME', ufrag + ':' + randomBytes(6).toString('base64').replace(/=/g, ''));
  request.addMessageIntegrity(Buffer.from(pwd));
  request.addFingerprint();
  return request;
}

async function client(t, parts, certificate) {
  const pairing = parsePairing(parts.join('~'));
  const socket = createSocket('udp4');
  socket.connect(pairing.port, '127.0.0.1');
  await once(socket, 'connect');
  const transport = {
    type: 'udp', address: socket.address(), onData() {},
    async send(data) { socket.send(data, () => {}); },
    async close() {},
  };
  const key = Buffer.from(pairing.pwd), request = checkFor(pairing);
  let bound = false, badCertificate = false, error;
  const dtls = new DtlsClient({
    transport, cert: certificate.certPem, key: certificate.keyPem, signatureHash: certificate.signatureHash,
    extendedMasterSecret: true,
    verifyRemoteCertificate(der) {
      badCertificate = new X509Certificate(der).fingerprint256 !== pairing.fp;
      return !badCertificate;
    },
  });
  dtls.onError.subscribe(cause => { error = cause; });
  const shim = {
    id: 'test', role: 'client', state: 'connecting',
    onStateChange: new Event(), onRoleChange: new Event(),
    iceTransport: { role: 'controlling' }, sendData: data => dtls.send(data),
  };
  const sctp = new RTCSctpTransport(5000);
  sctp.setDtlsTransport(shim);
  let queue = Promise.resolve();
  dtls.onData.subscribe(data => {
    queue = queue.then(() => sctp.sctp.handleData(data)).catch(cause => { error = cause; });
  });
  dtls.onConnect.subscribe(() => {
    shim.state = 'connected';
    shim.onStateChange.execute('connected');
    void sctp.start(5000).catch(cause => { error = cause; });
  });
  const ctl = new RTCDataChannel(sctp, new RTCDataChannelParameters({ label: 'ctl', ordered: true }));
  const flow = new RTCDataChannel(sctp, new RTCDataChannelParameters({ label: 'flow', ordered: false, maxRetransmits: 0 }));
  const messages = [];
  ctl.onMessage.subscribe(data => messages.push(JSON.parse(data.toString())));
  socket.on('error', cause => { error = cause; });
  socket.on('message', data => {
    if (data[0] < 4) {
      const response = parseMessage(data, key);
      bound ||= response?.messageClass === classes.RESPONSE && response.transactionIdHex === request.transactionIdHex;
      return;
    }
    Promise.resolve(transport.onData(data, ['127.0.0.1', pairing.port])).catch(cause => { error = cause; });
  });
  t.after(async () => {
    await sctp.stop().catch(() => {});
    await dtls.close().catch(() => {});
    socket.close();
  });
  await new Promise((resolve, reject) => socket.send(request.bytes, cause => cause ? reject(cause) : resolve()));
  await until(() => bound);
  void dtls.connect().catch(cause => { error = cause; });
  return {
    pairing, messages, ctl, flow, badCertificate: () => badCertificate,
    async hello(auth = pairing.auth) {
      await until(() => {
        if (error) throw error;
        return ctl.readyState === 'open' && flow.readyState === 'open';
      });
      ctl.send(JSON.stringify({ type: 'hello', v: 1, mode: 'remote', device: '시험 폰', ...auth }));
      return until(() => messages.find(msg => 'ok' in msg));
    },
  };
}

test('real UDP link authenticates, bounds input and keeps revocable devices', { timeout: 30_000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'phone-link-'));
  const events = [];
  const certificate = await loadIdentity(dir);
  const open = (scope, parts) => client(scope, parts, certificate);
  let link = await createLink({ dir, port: 0, computer: '우리 집', onMessage: m => events.push(m) });
  t.after(async () => {
    await link.close();
    await rm(dir, { recursive: true, force: true });
  });
  assert.equal(link.info().state, 'off');
  await link.on();
  const initial = fields(link.info());
  const port = +initial[4];
  let first, second, authenticated;

  await t.test('drops garbage and pairs once', async st => {
    const udp = createSocket('udp4');
    for (const packet of [Buffer.alloc(0), randomBytes(25), Buffer.alloc(1024, 22), Buffer.alloc(4150, 0)]) {
      udp.send(packet, port, '127.0.0.1');
    }
    udp.close();
    first = await open(t, initial);
    authenticated = await first.hello();
    assert.equal(authenticated.ok, true);
    assert.equal(authenticated.computer, '우리 집');
    assert.equal(link.info().device.id, authenticated.deviceId);
    assert.notEqual(fields(link.info())[5], initial[5]);
    const duplicate = await open(st, initial);
    assert.equal((await duplicate.hello()).ok, false);
    assert.equal(link.info().known.length, 1);
  });

  await t.test('pairs a second device while the first stays authenticated', async () => {
    second = await open(t, fields(link.info()));
    assert.equal((await second.hello()).ok, true);
    assert.equal(first.ctl.readyState, 'open');
    assert.equal(link.info().known.length, 2);
    const now = Date.now();
    second.flow.send(JSON.stringify({ type: 'noperson', t: now, ts: now }));
    assert.equal((await until(() => events.at(-1))).type, 'noperson');
  });

  await t.test('the time for the phone is the time the page works with', async st => {
    const real = Date.now;
    now(); Date.now = () => real() + 1000; st.after(() => { Date.now = real; }); // a jump this small is smoothed away
    second.ctl.send(JSON.stringify({ type: 'sync', t0: 7 }));
    const reply = await until(() => second.messages.find(msg => msg.type === 'sync'));
    assert.equal(reply.t0, 7); assert.ok(reply.t2 >= reply.t1); assert.ok(Math.abs(now() - reply.t1) < 500, String(now() - reply.t1));
  });

  const signed = initial.slice();
  signed[5] = 't.' + authenticated.deviceId + '.' + authenticated.token;
  await t.test('strangers who saw the QR and then say nothing do not keep a phone out', async st => {
    const pairing = parsePairing(signed.join('~'));
    for (let i = 0; i < 10; i++) {
      const stranger = createSocket('udp4');
      st.after(() => stranger.close());
      const answered = once(stranger, 'message');
      stranger.send(checkFor(pairing).bytes, port, '127.0.0.1');
      await answered;
      stranger.send(Buffer.concat([Buffer.from([22, 254, 253]), randomBytes(60)]), port, '127.0.0.1');
    }
    await wait(50);
    const phone = await open(st, signed);
    assert.equal((await phone.hello()).ok, true);
  });

  await t.test('rejects a wrong token and a wrong pinned certificate', async st => {
    const wrongToken = await open(st, signed);
    assert.equal((await wrongToken.hello({ deviceId: authenticated.deviceId, token: randomBytes(24).toString('base64url') })).ok, false);
    const wrongCert = signed.slice();
    wrongCert[3] = randomBytes(32).toString('base64url');
    const other = await open(st, wrongCert);
    await until(other.badCertificate);
    assert.notEqual(other.ctl.readyState, 'open');
    assert.equal(link.info().known.length, 2);
  });

  await t.test('rejects a pairing secret past its five-minute expiry', async st => {
    const expired = fields(link.info());
    st.mock.timers.enable({ apis: ['Date'], now: link.info().expiresAt + 1 });
    try {
      const other = await open(st, expired);
      assert.equal((await other.hello()).ok, false);
    } finally { st.mock.timers.reset(); }
  });

  let known;
  await t.test('restart retains token hashes, and the same durable URL works', async () => {
    await link.close();
    link = await createLink({ dir, port, computer: '우리 집', onMessage: m => events.push(m) });
    assert.equal(link.info().known.length, 2);
    await link.on();
    assert.deepEqual(fields(link.info()).slice(0, 5), signed.slice(0, 5));
    known = await open(t, signed);
    assert.deepEqual(await known.hello(), { ok: true, deviceId: authenticated.deviceId, computer: '우리 집' });
    for (const name of ['phone-identity.json', 'phone-devices.json']) assert.equal((await stat(join(dir, name))).mode & 0o777, 0o600);
    assert.ok(!(await readFile(join(dir, 'phone-devices.json'), 'utf8')).includes(authenticated.token));
  });

  await t.test('cuts oversized messages and message floods', async st => {
    known.ctl.send(JSON.stringify({ type: 'state', error: 'x'.repeat(8500) }));
    await until(() => link.info().state === 'waiting');
    const flood = await open(st, signed);
    assert.equal((await flood.hello()).ok, true);
    const before = events.length;
    for (let i = 0; i < 150; i++) flood.ctl.send(JSON.stringify({ type: 'mode', mode: 'remote', t: i, ts: i }));
    await until(() => link.info().state === 'waiting');
    assert.ok(events.length - before <= 100);
  });

  await t.test('forget cuts the active session and refuses the old token', async st => {
    known = await open(st, signed);
    assert.equal((await known.hello()).ok, true);
    await link.forget();
    assert.equal(link.info().state, 'waiting');
    assert.equal(link.info().known.length, 1);
    assert.equal(link.send({ type: 'mode', mode: 'sensor' }), false);
    assert.equal((await until(() => known.messages.find(msg => msg.type === 'bye'))).reason, 'forgotten');
    // A phone that was away meanwhile hears why, but only with its own key.
    const revoked = await open(st, signed);
    assert.deepEqual(await revoked.hello(), { ok: false, reason: 'forgotten' });
    const guess = await open(st, signed);
    assert.deepEqual(await guess.hello({ deviceId: authenticated.deviceId, token: randomBytes(24).toString('base64url') }), { ok: false, reason: 'auth' });
  });
  await t.test('rate-limits repeated bad hellos', async st => {
    // Restart clears the per-IP failure window and retains the other device.
    await link.close();
    link = await createLink({ dir, port, computer: '우리 집' });
    await link.on();
    for (let i = 0; i < 11; i++) {
      await st.test('hello ' + (i + 1), async attempt => {
        const other = await open(attempt, signed);
        assert.deepEqual(await other.hello(), { ok: false, reason: i < 10 ? 'forgotten' : 'rate' });
      });
    }
  });

});
