// Keeps the line to the Mac. An iPhone cuts it in the background and says nothing, so coming back asks first and builds a new one when no answer comes.
import { connect as dial, withAddresses } from './connection.mjs';

const PAUSES = [1, 2, 4, 8, 15, 30], PROBE = 1500;

/**
 * heard: { hello(), ready(pairing, again), message(m), lost({ reason, tries, was }) }. reason: 'network' is tried again by itself while the page can be seen;
 * 'auth', 'rate' and 'replaced' are not. was: the line stood until now.
 */
export function createKeeper(heard, { connect = dial, seen = () => !document.hidden, later = setTimeout, never = clearTimeout, now = Date.now } = {}) {
  let pairing = null, wire = null, open = false, tries = 0, timer = null, again = false, began = 0;
  const cut = () => { never(timer); timer = null; const old = wire; wire = null; open = false; old?.close(); };
  function start() {
    cut(); if (!pairing) return; began = now();
    const mine = {}; let line = null;
    const lost = (reason) => {
      if (wire !== mine) return; const was = open; cut(); tries = was ? 0 : tries + 1; if (was) again = true;
      if (reason === 'network' && seen()) timer = later(() => start(), PAUSES[Math.min(tries - (was ? 0 : 1), PAUSES.length - 1)] * 1000);
      heard.lost({ reason, tries, was });
    };
    wire = mine; mine.close = () => line?.close(); mine.send = (...args) => line?.send(...args) ?? false; mine.probe = (ms) => line?.probe(ms);
    try {
      line = connect(pairing, { hello: heard.hello, ended: lost, command: (m) => { if (m.type === 'home') moved(m.addrs); else heard.message(m); }, ready(durable) { open = true; tries = 0; pairing = durable; heard.ready(durable, again); again = true; } });
    } catch { lost('network'); }
  }
  /** The Mac has other addresses than before. The newest ones are tried first the next time. */
  function moved(addrs) { const next = withAddresses(pairing, addrs); if (next && next.fragment !== pairing.fragment) { pairing = next; heard.moved(next); } }
  return {
    get online() { return open; }, get pairing() { return pairing; }, get busy() { return Boolean(wire); }, get tries() { return tries; },
    begin(next) { pairing = next; tries = 0; again = false; start(); },
    send: (...args) => (open ? wire.send(...args) : false),
    /** The page can be seen again, or the network is back. */
    wake() {
      if (!pairing || !seen()) return;
      if (open) { void wire.probe(PROBE); return; } // without an answer it ends as 'network' and is built anew
      if (wire && now() - began < PROBE) return; // an attempt that has just begun: several events tell of the same return
      tries = 0; start();
    },
    /** Nobody looks: no new attempts. A line that stands is left alone. */
    sleep() { never(timer); timer = null; },
    stop() { cut(); pairing = null; tries = 0; },
  };
}
