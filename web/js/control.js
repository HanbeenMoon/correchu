// One place for "next, pause, skip, redo, stop, pain", whether it comes from a key, a button, raised hands or the phone.
export class Signal extends Error {
  constructor(type, value) { super(type); this.type = type; this.value = value; }
}
const ABORT = new Set(['skip', 'redo', 'stop']);

export function createControl() {
  let paused = false, pausedAt = 0, pausedTotal = 0, held = null; // held: a stop that came while nothing was waiting
  const waiters = new Set(), subs = new Set();
  const notify = (type, value) => { for (const fn of subs) fn(type, value); };
  const now = () => performance.now();
  const self = {
    get paused() { return paused; },
    /** Milliseconds without the paused time. */
    time: () => (paused ? pausedAt : now()) - pausedTotal,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    setPaused(v) {
      if (v === paused) return;
      if (v) pausedAt = now(); else pausedTotal += now() - pausedAt;
      paused = v; notify(v ? 'paused' : 'resumed');
    },
    press(type, value) {
      if (type === 'pause') { self.setPaused(!paused); return; }
      if (type === 'next' && paused) { self.setPaused(false); return; }
      if (ABORT.has(type)) self.setPaused(false);
      notify(type, value);
      const all = [...waiters]; if (type === 'stop' && !all.length) held = new Signal(type, value);
      for (const w of all) w(type, value);
    },
    /** Waits until fn() is true, a wanted key comes, or time runs out. Skip, redo and stop throw. */
    until(fn, { timeout = Infinity, accept = [], onTick, every = 60 } = {}) {
      return new Promise((resolve, reject) => {
        if (held) { const s = held; held = null; reject(s); return; }
        const t0 = self.time();
        let timer;
        const finish = (how, v) => { clearInterval(timer); waiters.delete(waiter); how(v); };
        const waiter = (type, value) => {
          if (accept.includes(type)) finish(resolve, { type, value });
          else if (ABORT.has(type)) finish(reject, new Signal(type, value));
        };
        const tick = () => {
          if (paused) return;
          const t = self.time() - t0;
          try {
            onTick?.(t);
            if (fn?.(t)) finish(resolve, { type: 'done', t });
            else if (t >= timeout) finish(resolve, { type: 'timeout', t });
          } catch (e) { finish(reject, e); }
        };
        waiters.add(waiter); timer = setInterval(tick, every); tick();
      });
    },
    sleep: (ms, opts = {}) => self.until(null, { ...opts, timeout: ms }),
    /** Lets a promise finish, but skip, redo and stop still cut it short. */
    race(promise) {
      return new Promise((resolve, reject) => {
        if (held) { const s = held; held = null; reject(s); return; }
        const waiter = (type, value) => { if (ABORT.has(type)) { waiters.delete(waiter); reject(new Signal(type, value)); } };
        waiters.add(waiter);
        Promise.resolve(promise).then((v) => { waiters.delete(waiter); resolve(v); }, (e) => { waiters.delete(waiter); reject(e); });
      });
    },
  };
  return self;
}
