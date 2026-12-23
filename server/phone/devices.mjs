import { createHash, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { randomId, readPrivate, writePrivate } from './identity.mjs';

const hash = value => createHash('sha256').update(value).digest();
const maxDevices = 32;
const whole = record => typeof record?.id === 'string' && typeof record.name === 'string' && Number.isFinite(record.lastSeen) && /^[0-9a-f]{64}$/.test(record.hash);

export function devices(dir) {
  const file = join(dir, 'phone-devices.json');
  let records = readPrivate(file, [], Array.isArray).filter(whole);
  function save(next) {
    writePrivate(file, next);
    records = next;
  }

  return {
    known: () => records.map(({ id, name, lastSeen }) => ({ id, name, lastSeen })),
    pair(name, now) {
      const id = randomId(12), token = randomId(24);
      const device = { id, name, lastSeen: now, hash: hash(token).toString('hex') };
      save([...[...records].sort((a, b) => b.lastSeen - a.lastSeen).slice(0, maxDevices - 1), device]); // the one not seen for longest makes room
      return { device, token };
    },
    login(id, token, now) {
      const device = records.find(record => record.id === id);
      if (!device || typeof token !== 'string' || !timingSafeEqual(hash(token), Buffer.from(device.hash, 'hex'))) return null;
      const next = { ...device, lastSeen: now };
      save(records.map(record => record === device ? next : record));
      return next;
    },
    forget(id) { save(records.filter(record => record.id !== id)); },
  };
}
