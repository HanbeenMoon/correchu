import { DtlsServer, Event, RTCSctpTransport } from 'werift';

export const maxMessage = 8192;
const maxBuffered = 64 * 1024;

// A fixed-window limit uses no state keyed by untrusted inputs.
export function budget(max, interval = 1000) {
  let until = 0, count = 0;
  return (cost = 1, now = performance.now()) => { // the clock of the day may be set back
    if (now >= until) { until = now + interval; count = 0; }
    if (count + cost > max) return false;
    count += cost;
    return true;
  };
}

// Limit stream identifiers and the work queued before calling the pinned SCTP implementation.
function boundedSctp(packet) {
  let offset = 12, chunks = 0;
  while (offset + 4 <= packet.length) {
    const type = packet[offset], size = packet.readUInt16BE(offset + 2);
    if (size < 4 || offset + size > packet.length || ++chunks > 32) return false;
    if (type === 0 && (size <= 16 || packet.readUInt16BE(offset + 8) > 15)) return false;
    offset += (size + 3) & ~3;
  }
  return chunks > 0 && offset === packet.length;
}

export function createSession({ identity, reply, address, onMessage, onClose }) {
  let closed = false, closing = false, pending = 0;
  const channels = new Map();
  const packetBudget = budget(400), messageBudget = budget(100);
  const transport = { type: 'udp', address, onData() {}, async send(data) { if (!closed) reply(data); }, async close() {} };
  const dtls = new DtlsServer({
    transport, cert: identity.certPem, key: identity.keyPem, signatureHash: identity.signatureHash,
    certificateRequest: true, extendedMasterSecret: true,
  });
  const shim = {
    id: 'phone', role: 'server', state: 'connecting',
    onStateChange: new Event(), onRoleChange: new Event(),
    iceTransport: { role: 'controlled' }, sendData: data => dtls.send(data),
  };
  const sctp = new RTCSctpTransport(5000);
  sctp.setDtlsTransport(shim);

  function finish() {
    if (closed) return;
    closed = true;
    onClose();
    void sctp.stop().catch(() => {});
    void dtls.close().catch(() => {});
  }

  function send(message) {
    const ctl = channels.get('ctl');
    if (closed || closing || ctl?.readyState !== 'open' || ctl.bufferedAmount > maxBuffered) return false;
    const text = JSON.stringify(message);
    if (Buffer.byteLength(text) > maxMessage) return false;
    ctl.send(text);
    return true;
  }

  sctp.onDataChannel.subscribe(channel => {
    const valid = channel.label === 'ctl' ? channel.ordered && channel.maxRetransmits == null && channel.maxPacketLifeTime == null
      : channel.label === 'flow' && !channel.ordered && channel.maxRetransmits === 0;
    if (!valid || channels.has(channel.label)) return finish();
    channels.set(channel.label, channel);
    channel.onMessage.subscribe(data => {
      if (closed || closing) return;
      try {
        if (typeof data !== 'string' || Buffer.byteLength(data) > maxMessage || !messageBudget()) return finish();
        onMessage(JSON.parse(data), channel.label);
      } catch { finish(); }
    });
  });

  const association = sctp.sctp;
  const window = association.advertisedRwnd;
  let queue = Promise.resolve();
  dtls.onData.subscribe(data => {
    if (closed || closing) return;
    if (++pending > 32 || !boundedSctp(data)) return finish();
    // BridgeDtls discards the promise from handleData. Await it here to contain
    // malformed packets, and cap its internal reassembly and out-of-order state.
    queue = queue.then(async () => {
      if (closed || closing) return;
      await association.handleData(data);
      if (window - association.advertisedRwnd > maxBuffered || association.sackMisOrdered.size > 128) finish();
    }).catch(finish).finally(() => { pending--; });
  });
  dtls.onConnect.subscribe(() => {
    if (closed) return;
    shim.state = 'connected';
    shim.onStateChange.execute('connected');
    void sctp.start(5000).catch(finish);
  });
  dtls.onError.subscribe(finish);
  dtls.onClose.subscribe(finish);

  return {
    send,
    packet(data, peer) {
      if (closed || closing) return;
      if (!packetBudget()) return finish();
      try { Promise.resolve(transport.onData(data, peer)).catch(finish); } catch { finish(); }
    },
    close(message) {
      if (closed || closing) return;
      if (!message || !send(message)) return finish();
      closing = true;
      setTimeout(finish, 100).unref();
    },
  };
}
