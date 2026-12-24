// The desktop shares one stream, including while views mount and unmount.
const listeners = new Map();
const snapshots = new Map();
const knownChannels = new Set(['phone', 'models', 'talk', 'book']);
const lineLimit = 64 * 1024;
let current, retry, backoff = 300, away = false;

function emit(fn, event) {
  try { fn(event); } catch { /* One view must not interrupt the stream. */ }
}

function dispatch(event) {
  const { ch, type } = event ?? {};
  if (!listeners.has(ch) && !knownChannels.has(ch) && ch !== 'beat') return;
  backoff = 300;
  if (ch === 'beat') {
    for (const fn of listeners.get(ch) ?? []) emit(fn, event);
    return;
  }
  let snapshot = snapshots.get(ch);
  if (!snapshot) snapshots.set(ch, snapshot = new Map());
  if (ch === 'phone') {
    if (type === 'link' || !type && event.state) {
      const last = snapshot.get('link');
      if (event.device?.id !== last?.device?.id || event.device?.since !== last?.device?.since || event.connected === false) snapshot.clear();
      snapshot.set('link', event);
    } else if (['hello', 'sync', 'state'].includes(type)) snapshot.set(type, event);
  } else snapshot.set('current', event);
  for (const fn of listeners.get(ch) ?? []) emit(fn, event);
}

async function connect() {
  retry = undefined;
  if (current || away || !listeners.size) return;
  const controller = new AbortController();
  current = controller;
  let inactivity;
  const arm = () => {
    clearTimeout(inactivity);
    inactivity = setTimeout(() => controller.abort(), 25_000);
  };
  try {
    arm();
    const response = await fetch('/api/events', { signal: controller.signal, cache: 'no-store' });
    if (!response.ok || !response.body) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || controller !== current) break;
        arm();
        text += decoder.decode(value, { stream: true });
        let end;
        while ((end = text.indexOf('\n')) >= 0) {
          if (end > lineLimit) throw new Error('event line too large');
          const line = text.slice(0, end);
          text = text.slice(end + 1);
          let event;
          try { event = JSON.parse(line); } catch { continue; }
          dispatch(event);
          if (controller !== current) break;
        }
        if (text.length > lineLimit) throw new Error('event line too large');
      }
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch { /* Reconnect after the stream or network fails. */ }
  finally {
    clearTimeout(inactivity);
    if (controller === current) {
      current = undefined;
      if (listeners.size) {
        retry = setTimeout(connect, backoff);
        backoff = Math.min(8000, backoff * 2);
      }
    }
  }
}

export function on(ch, fn) {
  if (!listeners.has(ch)) listeners.set(ch, new Set());
  const set = listeners.get(ch);
  const callback = event => fn(event);
  set.add(callback);
  for (const event of snapshots.get(ch)?.values() ?? []) emit(callback, event);
  if (!current && !away && retry === undefined) void connect();
  return () => {
    if (!set.delete(callback)) return;
    if (!set.size) listeners.delete(ch);
    if (listeners.size) return;
    current?.abort();
    current = undefined;
    clearTimeout(retry);
    retry = undefined;
    backoff = 300;
    snapshots.clear();
  };
}

// A browser may keep a page that was left, for the way back. Its stream has to end all the same: a browser opens six connections to one
// server, and six pages left behind would hold them all. On the way back the stream begins again and tells what is true now.
globalThis.addEventListener?.('pagehide', () => {
  away = true;
  const last = current;
  current = undefined;
  last?.abort();
  clearTimeout(retry);
  retry = undefined;
});
globalThis.addEventListener?.('pageshow', () => {
  if (!away) return;
  away = false;
  backoff = 300;
  void connect();
});
