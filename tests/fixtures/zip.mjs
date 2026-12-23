// Builds a ZIP file in memory, as the phone writes it or with the odd parts a reader has to cope with.
import { deflateRawSync } from 'node:zlib';

/** entries: [{ name, content, method, descriptor, encrypted }] */
export function zip(entries, zip64 = false) {
  const locals = [], central = [];
  let offset = 0;
  for (const { name, content, method = 8, descriptor = false, encrypted = false } of entries) {
    const filename = Buffer.from(name), plain = Buffer.from(content);
    const data = method === 8 ? deflateRawSync(plain) : plain;
    const crc = plain.reduce((crc, byte) => {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      return crc;
    }, -1) ^ -1;
    const flags = 0x800 | (descriptor ? 8 : 0) | (encrypted ? 1 : 0);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(45, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    if (!descriptor) {
      local.writeUInt32LE(crc >>> 0, 14);
      local.writeUInt32LE(data.length, 18);
      local.writeUInt32LE(plain.length, 22);
    }
    local.writeUInt16LE(filename.length, 26);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50);
    directory.writeUInt16LE(45, 6);
    directory.writeUInt16LE(flags, 8);
    directory.writeUInt16LE(method, 10);
    directory.writeUInt32LE(crc >>> 0, 16);
    directory.writeUInt32LE(zip64 ? 0xffffffff : data.length, 20);
    directory.writeUInt32LE(zip64 ? 0xffffffff : plain.length, 24);
    directory.writeUInt16LE(filename.length, 28);
    directory.writeUInt32LE(zip64 ? 0xffffffff : offset, 42);
    const extra = Buffer.alloc(zip64 ? 28 : 0);
    if (zip64) {
      directory.writeUInt16LE(extra.length, 30);
      extra.writeUInt16LE(1);
      extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(plain.length), 4);
      extra.writeBigUInt64LE(BigInt(data.length), 12);
      extra.writeBigUInt64LE(BigInt(offset), 20);
    }
    const trailer = Buffer.alloc(descriptor ? (zip64 ? 24 : 16) : 0);
    if (descriptor) {
      trailer.writeUInt32LE(0x08074b50);
      trailer.writeUInt32LE(crc >>> 0, 4);
      if (zip64) {
        trailer.writeBigUInt64LE(BigInt(data.length), 8);
        trailer.writeBigUInt64LE(BigInt(plain.length), 16);
      } else {
        trailer.writeUInt32LE(data.length, 8);
        trailer.writeUInt32LE(plain.length, 12);
      }
    }
    locals.push(local, filename, data, trailer);
    central.push(directory, filename, extra);
    offset += local.length + filename.length + data.length + trailer.length;
  }
  const centralSize = central.reduce((n, part) => n + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(zip64 ? 0xffff : entries.length, 8);
  end.writeUInt16LE(zip64 ? 0xffff : entries.length, 10);
  end.writeUInt32LE(zip64 ? 0xffffffff : centralSize, 12);
  end.writeUInt32LE(zip64 ? 0xffffffff : offset, 16);
  if (!zip64) return new Blob([Buffer.concat([...locals, ...central, end])]);
  const extended = Buffer.alloc(76);
  extended.writeUInt32LE(0x06064b50);
  extended.writeBigUInt64LE(44n, 4);
  extended.writeUInt16LE(45, 12);
  extended.writeUInt16LE(45, 14);
  extended.writeBigUInt64LE(BigInt(entries.length), 24);
  extended.writeBigUInt64LE(BigInt(entries.length), 32);
  extended.writeBigUInt64LE(BigInt(centralSize), 40);
  extended.writeBigUInt64LE(BigInt(offset), 48);
  extended.writeUInt32LE(0x07064b50, 56);
  extended.writeBigUInt64LE(BigInt(offset + centralSize), 64);
  extended.writeUInt32LE(1, 72);
  return new Blob([Buffer.concat([...locals, ...central, extended, end])]);
}
