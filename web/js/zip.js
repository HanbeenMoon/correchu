const signatures = { end: 0x06054b50, locator: 0x07064b50, wideEnd: 0x06064b50, central: 0x02014b50, local: 0x04034b50 };
const wide32 = 0xffffffff, wide16 = 0xffff, probeSize = 64 * 1024;
const decoder = new TextDecoder();
const marker = /<HealthData[\s/>]/;
const messages = {
  not_zip: 'ZIP 또는 XML 파일을 선택하세요.',
  no_health: '건강 데이터가 없어요.',
  broken: '파일이 손상됐어요.',
  unsupported: '지원하지 않는 ZIP 형식이에요.',
};
const problem = (code) => Object.assign(new Error(messages[code]), { code });
const requireZip = (condition, code = 'broken') => {
  if (!condition) throw problem(code);
};
const u16 = (data, offset) => data.getUint16(offset, true);
const u32 = (data, offset) => data.getUint32(offset, true);
function u64(data, offset) {
  const value = data.getBigUint64(offset, true);
  requireZip(value <= BigInt(Number.MAX_SAFE_INTEGER));
  return Number(value);
}

async function read(file, offset, size) {
  requireZip(offset >= 0 && size >= 0 && offset <= file.size - size);
  return new DataView(await file.slice(offset, offset + size).arrayBuffer());
}

async function directory(file, tail, start, end) {
  requireZip(u16(tail, end + 4) === 0 && u16(tail, end + 6) === 0, 'unsupported');
  const diskEntries = u16(tail, end + 8);
  let count = u16(tail, end + 10), size = u32(tail, end + 12), offset = u32(tail, end + 16);
  let limit = start + end;
  const locator = limit >= 20 ? await read(file, limit - 20, 20) : null;
  if (locator && u32(locator, 0) === signatures.locator) {
    requireZip(u32(locator, 4) === 0 && u32(locator, 16) === 1, 'unsupported');
    const wideOffset = u64(locator, 8);
    const wide = await read(file, wideOffset, 56);
    requireZip(u32(wide, 0) === signatures.wideEnd);
    const length = u64(wide, 4);
    requireZip(length >= 44 && length === limit - 20 - wideOffset - 12);
    requireZip(u32(wide, 16) === 0 && u32(wide, 20) === 0, 'unsupported');
    count = u64(wide, 32);
    requireZip(u64(wide, 24) === count, 'unsupported');
    size = u64(wide, 40);
    offset = u64(wide, 48);
    limit = wideOffset;
  } else {
    requireZip(diskEntries === count, 'unsupported');
    requireZip(size !== wide32 && offset !== wide32);
  }
  requireZip(offset <= limit - size && count <= Math.floor(size / 46));
  return { count, size, offset };
}

function entrySizes(data, index, extraStart, extraLength) {
  let size = u32(data, index + 24), packed = u32(data, index + 20), offset = u32(data, index + 42);
  let disk = u16(data, index + 34);
  if (size === wide32 || packed === wide32 || offset === wide32 || disk === wide16) {
    const end = extraStart + extraLength;
    let found = false;
    for (let i = extraStart; i + 4 <= end;) {
      const length = u16(data, i + 2), limit = i + 4 + length;
      requireZip(limit <= end);
      if (u16(data, i) === 1) {
        let field = i + 4;
        const nextSize = () => {
          requireZip(field + 8 <= limit);
          const value = u64(data, field);
          field += 8;
          return value;
        };
        if (size === wide32) size = nextSize();
        if (packed === wide32) packed = nextSize();
        if (offset === wide32) offset = nextSize();
        if (disk === wide16) {
          requireZip(field + 4 <= limit);
          disk = u32(data, field);
        }
        found = true;
        break;
      }
      i = limit;
    }
    requireZip(found);
  }
  requireZip(disk === 0, 'unsupported');
  return { size, packed, offset };
}

async function candidates(file, { count, size, offset }) {
  const end = offset + size, xml = [];
  let position = offset, window = new DataView(new ArrayBuffer(0)), base = offset;
  for (let i = 0; i < count; i++) {
    requireZip(position <= end - 46);
    // Three variable-length fields can span up to 192 KiB. Refill only at entry boundaries.
    if (window.byteLength - (position - base) < Math.min(46 + 3 * wide16, end - position)) {
      base = position;
      window = await read(file, base, Math.min(512 * 1024, end - base));
    }
    const at = position - base;
    requireZip(u32(window, at) === signatures.central);
    const nameLength = u16(window, at + 28), extraLength = u16(window, at + 30);
    const length = 46 + nameLength + extraLength + u16(window, at + 32);
    requireZip(position <= end - length);
    const name = decoder.decode(new Uint8Array(window.buffer, at + 46, nameLength));
    if (/\.xml$/i.test(name)) {
      const sizes = entrySizes(window, at, at + 46 + nameLength, extraLength);
      xml.push({ ...sizes, name, method: u16(window, at + 10), flags: u16(window, at + 8), crc: u32(window, at + 16) });
    }
    position += length;
  }
  return xml.sort((a, b) => b.size - a.size);
}

function inflate(blob, method, size, crc) {
  if (method === 0) return blob.stream();
  let decoder;
  try {
    decoder = new DecompressionStream('deflate-raw');
  } catch {
    // Early Node 20 supports gzip only. A gzip envelope reuses the ZIP entry's raw DEFLATE and CRC.
    decoder = new DecompressionStream('gzip');
    const header = Uint8Array.of(0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255);
    const trailer = new DataView(new ArrayBuffer(8));
    trailer.setUint32(0, crc, true);
    trailer.setUint32(4, size % (wide32 + 1), true);
    blob = new Blob([header, blob, trailer]);
  }
  return blob.stream().pipeThrough(decoder);
}

async function probe(stream) {
  const reader = stream.getReader(), text = new TextDecoder();
  let remaining = probeSize, opening = '';
  try {
    while (remaining) {
      const { value, done } = await reader.read();
      if (done) break;
      const size = Math.min(remaining, value.byteLength);
      opening += text.decode(value.subarray(0, size), { stream: true });
      remaining -= size;
      if (marker.test(opening)) return true;
    }
    return false;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
  return byte;
});

function checkedStream(stream, size, crc) {
  const reader = stream.getReader();
  let bytes = 0, checksum = -1;
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          requireZip(bytes === size && ((checksum ^ -1) >>> 0) === crc);
          reader.releaseLock();
          controller.close();
          return;
        }
        bytes += value.byteLength;
        requireZip(bytes <= size);
        for (const byte of value) checksum = (checksum >>> 8) ^ crcTable[(checksum ^ byte) & 0xff];
        controller.enqueue(value);
      } catch {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
        controller.error(problem('broken'));
      }
    },
    cancel(reason) {
      return reader.cancel(reason).finally(() => reader.releaseLock());
    },
  });
}

export async function openHealthZip(file) {
  try {
    const header = await read(file, 0, Math.min(file.size, probeSize));
    const zipStart = header.byteLength >= 2 && u16(header, 0) === 0x4b50;
    // A bare XML file has no directory to inspect. Avoid probing stored ZIP bytes as if they were XML.
    if (!zipStart && marker.test(decoder.decode(header))) {
      return { stream: file.stream(), size: file.size, name: file.name || 'export.xml' };
    }
    const start = Math.max(0, file.size - (22 + wide16));
    const tail = await read(file, start, file.size - start);
    let end = tail.byteLength - 22;
    for (; end >= 0; end--) {
      if (u32(tail, end) === signatures.end && end + 22 + u16(tail, end + 20) === tail.byteLength) break;
    }
    if (end < 0) {
      if (zipStart) throw problem('broken');
      throw problem(decoder.decode(header).trimStart().startsWith('<') ? 'no_health' : 'not_zip');
    }
    const central = await directory(file, tail, start, end);
    let failure;
    for (const { name, size, packed, offset, method, flags, crc } of await candidates(file, central)) {
      if ((flags & 0x41) || (method !== 0 && method !== 8)) {
        failure ??= problem('unsupported');
        continue;
      }
      try {
        const local = await read(file, offset, 30);
        requireZip(u32(local, 0) === signatures.local);
        const start = offset + 30 + u16(local, 26) + u16(local, 28);
        requireZip(start <= central.offset - packed && (method !== 0 || size === packed));
        const blob = file.slice(start, start + packed);
        if (await probe(inflate(blob, method, size, crc))) {
          return { stream: checkedStream(inflate(blob, method, size, crc), size, crc), size, name };
        }
      } catch {
        failure = problem('broken');
      }
    }
    throw failure ?? problem('no_health');
  } catch (error) {
    if (Object.hasOwn(messages, error?.code)) throw error;
    throw problem('broken');
  }
}
