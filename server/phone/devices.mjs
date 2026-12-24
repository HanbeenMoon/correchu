import { createHash, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { randomId, readPrivate, writePrivate } from './identity.mjs';

const hash = value => createHash('sha256').update(value).digest();
const maxDevices = 32, maxRemoved = 32;
const key = record => typeof record?.id === 'string' && /^[0-9a-f]{64}$/.test(record.hash);
const whole = record => key(record) && typeof record.name === 'string' && Number.isFinite(record.lastSeen);
const fits = (record, token) => typeof token === 'string' && timingSafeEqual(hash(token), Buffer.from(record.hash, 'hex'));

export function devices(dir) {
  const file = join(dir, 'phone-devices.json');
  let records = readPrivate(file, [], Array.isArray).filter(whole);
  // The phones that were taken off, without a name: one that was away hears of it when it comes back, and deletes its copy of the records.
  const removedFile = join(dir, 'phone-removed.json');
  let removed = readPrivate(removedFile, [], Array.isArray).filter(key);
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
      if (!device || !fits(device, token)) return null;
      const next = { ...device, lastSeen: now };
      save(records.map(record => record === device ? next : record));
      return next;
    },
    forget(id) {
      const device = records.find(record => record.id === id);
      if (!device) return;
      removed = [...removed, { id, hash: device.hash }].slice(-maxRemoved);
      writePrivate(removedFile, removed);
      save(records.filter(record => record !== device));
    },
    /** Was this phone here, and was taken off? Only whoever has its key hears it. */
    wasRemoved(id, token) {
      const device = removed.find(record => record.id === id);
      return Boolean(device) && fits(device, token);
    },
  };
}
