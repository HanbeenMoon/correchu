// ICE-lite Binding request and response framing (RFC 8489 and RFC 8445).
import { createHmac, timingSafeEqual } from 'node:crypto';
const MAGIC = 0x2112a442;
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function parseStun(msg) {
  if (msg.length < 20 || msg.length % 4 || msg.readUInt32BE(4) !== MAGIC) return null;
  if (msg.readUInt16BE(2) + 20 !== msg.length) return null;
  const attrs = new Map();
  for (let o = 20; o + 4 <= msg.length;) {
    const type = msg.readUInt16BE(o), len = msg.readUInt16BE(o + 2);
    if (o + 4 + len > msg.length) return null;
    if (attrs.has(type)) return null;
    attrs.set(type, { offset: o, value: msg.subarray(o + 4, o + 4 + len) });
    o += 4 + len + ((4 - (len % 4)) % 4);
  }
  return { type: msg.readUInt16BE(0), tid: msg.subarray(8, 20), attrs };
}

const hmacUpTo = (msg, offset, key) => {
  const head = Buffer.from(msg.subarray(0, offset));
  head.writeUInt16BE(offset - 20 + 24, 2); // length as if MESSAGE-INTEGRITY were last
  return createHmac('sha1', key).update(head).digest();
};

function bindingSuccess(tid, ip, port, key) {
  const v4 = !ip.includes(':');
  const addr = v4 ? Buffer.from(ip.split('.').map(Number)) : ipv6Bytes(ip);
  const xor = Buffer.alloc(4 + addr.length);
  xor.writeUInt8(v4 ? 1 : 2, 1);
  xor.writeUInt16BE(port ^ (MAGIC >>> 16), 2);
  const mask = Buffer.alloc(16);
  mask.writeUInt32BE(MAGIC, 0);
  tid.copy(mask, 4);
  for (let i = 0; i < addr.length; i++) xor[4 + i] = addr[i] ^ mask[i];

  const attr = (t, v) => {
    const h = Buffer.alloc(4);
    h.writeUInt16BE(t, 0); h.writeUInt16BE(v.length, 2);
    return Buffer.concat([h, v, Buffer.alloc((4 - (v.length % 4)) % 4)]);
  };
  const header = Buffer.alloc(20);
  header.writeUInt16BE(0x0101, 0);
  header.writeUInt32BE(MAGIC, 4);
  tid.copy(header, 8);
  let msg = Buffer.concat([header, attr(0x0020, xor)]);
  msg = Buffer.concat([msg, attr(0x0008, hmacUpTo(msg, msg.length, key))]);
  msg.writeUInt16BE(msg.length - 20 + 8, 2);
  const fp = Buffer.alloc(4);
  fp.writeUInt32BE((crc32(msg) ^ 0x5354554e) >>> 0);
  msg = Buffer.concat([msg, attr(0x8028, fp)]);
  msg.writeUInt16BE(msg.length - 20, 2);
  return msg;
}

function ipv6Bytes(ip) {
  const [head, tail] = ip.split('%')[0].split('::');
  const parse = (s) => (s ? s.split(':').flatMap((g) => {
    if (g.includes('.')) { const [a, b, c, d] = g.split('.').map(Number); return [(a << 8) | b, (c << 8) | d]; }
    return [parseInt(g, 16)];
  }) : []);
  const h = parse(head), t = parse(tail);
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill(0), ...t];
  const out = Buffer.alloc(16);
  groups.forEach((g, i) => out.writeUInt16BE(g, i * 2));
  return out;
}

/** spend: allows this many checks a second. It is asked only for packets that carry the name in the code, so strangers cannot use it up. */
export function checkBinding(packet, ufrag, key, peer, spend = () => true) {
  const request = parseStun(packet);
  if (request?.type !== 1) return null;
  const user = request.attrs.get(0x0006);
  const mi = request.attrs.get(0x0008);
  const nominated = request.attrs.get(0x0025);
  if (!mi || mi.value.length !== 20 || !user || user.offset >= mi.offset || user.value.length > 265) return null;
  const [local, remote, extra] = user.value.toString('latin1').split(':');
  if (local !== ufrag || extra !== undefined || !/^[A-Za-z0-9+/]{4,256}$/.test(remote ?? '')) return null;
  if (!spend() || !timingSafeEqual(hmacUpTo(packet, mi.offset, key), mi.value)) return null;
  return {
    remote,
    nominated: nominated?.value.length === 0 && nominated.offset < mi.offset,
    response: bindingSuccess(request.tid, peer.address, peer.port, key),
  };
}
