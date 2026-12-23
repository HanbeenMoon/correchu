// A room without a browser: a clock that is moved by hand, a camera that reports the features a script asks for, and a screen and a voice
// that keep what they were given. For testing how a set of an exercise runs, minutes of it in a moment.
import { createControl } from '../../web/js/control.js';

const real = { now: performance.now.bind(performance), setInterval, clearInterval, setTimeout, clearTimeout };

/** frame(t, room) -> { f, ok?, reason?, headYaw? }: what the camera sees at that moment. phone(t, room): tilt in degrees, or null when it sends nothing. */
export function openRoom({ frame = () => ({ f: {} }), phone = null, every = 40 } = {}) {
  let now = 1000, id = 0, nextFrame = now; const timers = new Map(), listeners = new Set(), ring = [], rowTakers = new Set();
  performance.now = () => now;
  globalThis.setInterval = (fn, ms = 0) => { timers.set(++id, { fn, at: now + ms, every: Math.max(1, ms) }); return id; };
  globalThis.setTimeout = (fn, ms = 0) => { timers.set(++id, { fn, at: now + ms }); return id; };
  globalThis.clearInterval = globalThis.clearTimeout = (i) => { timers.delete(i); };

  const control = createControl(), said = [], shown = [], hints = [], screen = { big: '', hint: '', cue: null, waiting: false, step: '', side: '' };
  const stage = new Proxy({
    big: (t) => { if (t !== screen.big) shown.push({ t: now, big: t }); screen.big = t; }, hint: (t) => { if (t && t !== screen.hint) hints.push(t); screen.hint = t; },
    cue: (c) => { screen.cue = c; }, now: (what) => Object.assign(screen, what), overlay: { lock() {} }, awaitNext: (label) => { screen.waiting = Boolean(label); },
  }, { get: (o, k) => o[k] ?? (() => {}) });
  const audio = new Proxy({ hasVoice: true, speaks: true, say: (text) => { said.push({ t: now, text }); return Promise.resolve(true); } }, { get: (o, k) => o[k] ?? (() => {}) });
  const tracker = { scale: 0.1, recent: (ms) => ring.filter((x) => x.t > now - ms), onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn); }, setTask: async () => {}, calibrate() {}, startChest() {}, stopChest() {} };
  const hub = { state: { connected: Boolean(phone) }, sensor: async () => true, alive: () => Boolean(phone), show() {}, startRows() {}, stopRows: () => [], onRows(fn) { rowTakers.add(fn); return () => rowTakers.delete(fn); } };
  const kept = [], captures = [], session = { addExercise: (entry, series) => kept.push({ entry, series }), addCapture: (capture, series) => { captures.push({ ...capture, curve: series }); return `c${captures.length}`; }, event() {} };
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));

  const room = {
    env: { stage, audio, control, tracker, session, phone: hub, keep: { landmarks: false } }, control, screen, said, shown, hints, kept, captures, get now() { return now; },
    spoken: (text) => said.some((x) => x.text.startsWith(text)),
    /** Moves the clock until the promise is done. */
    async run(promise, { limit = 20 * 60000 } = {}) {
      let state = 'open', value; promise.then((v) => { state = 'done'; value = v; }, (e) => { state = 'failed'; value = e; });
      const end = now + limit;
      while (state === 'open') {
        if (now > end) throw new Error(`still running after ${limit / 1000} s: ${screen.step} ${screen.side} / ${screen.big} / ${screen.hint}`);
        now += 20;
        if (now >= nextFrame) {
          nextFrame += every;
          const x = { t: now, ok: true, reason: '', missing: [], kind: 'body', view: 'front', w: 1280, h: 720, lm, headYaw: 0, averaged: true, ...frame(now, room) };
          ring.push(x); if (ring.length > 60) ring.shift(); for (const fn of [...listeners]) fn(x);
          const tilt = phone?.(now, room) ?? null; if (tilt !== null) { const a = (tilt * Math.PI) / 360; for (const fn of [...rowTakers]) fn([[performance.timeOrigin + now, Math.cos(a), -Math.sin(a), 0, 0]]); }
        }
        for (const [k, t] of [...timers]) if (timers.has(k) && t.at <= now) { if (t.every) t.at += t.every; else timers.delete(k); t.fn(); }
        await new Promise((r) => setImmediate(r));
      }
      if (state === 'failed') throw value;
      return value;
    },
    close() { performance.now = real.now; Object.assign(globalThis, { setInterval: real.setInterval, clearInterval: real.clearInterval, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout }); },
  };
  return room;
}
