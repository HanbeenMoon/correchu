import { BRAND } from '../shared/brand.mjs';

async function store(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open(BRAND.id + '-phone:' + new URL('.', location.href).pathname, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('settings');
    open.onsuccess = () => resolve(open.result);
    open.onerror = open.onblocked = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('settings', mode);
      const request = operation(tx.objectStore('settings'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const load = key => store('readonly', object => object.get(key)).catch(() => undefined);
/** false: the phone did not keep it. */
export const save = (key, value) => store('readwrite', object => object.put(value, key)).then(() => true, () => false);
export const drop = key => store('readwrite', object => object.delete(key)).catch(() => {});
