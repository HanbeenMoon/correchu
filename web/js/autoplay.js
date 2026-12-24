// Lets the app show itself: a dot travels to the real controls and presses them at fixed moments. It knows nothing about what they do. The demo on the phone page and the one on the Mac use it.
//
//   const show = autoplay({ taken: () => … });
//   await show.press('.tile-add', 1200);                     the press lands 1.2 seconds after the start
//   await show.type('[data-k=name]', '아침 몸풀기', 4000);      begins to type at 4 seconds
//   await show.until(9500); show.end();
//
// A control that is not there yet is waited for, and everything after it comes later by as much. Whoever touches the screen takes over: the dot
// goes, `taken` is called, and every step that is still to come rejects with Stopped.
const TRAVEL = 420, WAIT = 4000, KEY = 60, WORD = 540, SIZE = 36;
export class Stopped extends Error {}

export function autoplay({ taken = () => {} } = {}) {
  const dot = document.createElement('div'), began = performance.now(), off = new AbortController(); let over = false, late = 0, x = innerWidth / 2, y = innerHeight * .86;
  dot.popover = 'manual'; dot.setAttribute('aria-hidden', 'true');
  Object.assign(dot.style, { position: 'fixed', inset: 'auto', left: '0', top: '0', margin: '0', padding: '0', border: '3px solid #fff', boxSizing: 'border-box', width: `${SIZE}px`, height: `${SIZE}px`, borderRadius: '50%', background: 'rgba(17,20,22,.42)', pointerEvents: 'none', opacity: '0' });
  document.body.append(dot);
  const now = () => performance.now() - began - late, frame = () => new Promise((next) => { requestAnimationFrame(next); }), place = (scale = 1) => { dot.style.transform = `translate(${x - SIZE / 2}px, ${y - SIZE / 2}px) scale(${scale})`; };
  const alive = () => { if (over) throw new Stopped(); };
  const end = () => { over = true; off.abort(); dot.remove(); };
  addEventListener('pointerdown', (e) => { if (e.isTrusted && !over) { end(); taken(); } }, { capture: true, signal: off.signal }); // a press of its own is not trusted
  /** From now until `ms`, picture by picture: part is 0 at the beginning and 1 at the end. */
  async function through(ms, each) { const from = now(); for (;;) { await frame(); alive(); const part = Math.min(1, (now() - from) / Math.max(1, ms - from)); each?.(part); if (part >= 1) return; } }
  /** The last control that matches and can be seen; the ones of a dialog come after the ones of the page. */
  async function found(what) {
    const from = performance.now();
    for (;;) { const node = typeof what === 'function' ? what() : [...document.querySelectorAll(what)].findLast((n) => n.getClientRects().length); if (node?.getClientRects().length) return node; if (performance.now() - from > WAIT) throw new Error(`not on the screen: ${what}`); await frame(); alive(); }
  }
  async function reach(what, at) {
    if (now() < at - TRAVEL) await through(at - TRAVEL);
    const node = await found(what); const behind = now() - (at - TRAVEL); if (behind > 100) late += behind; // it came later than planned
    if (dot.matches(':popover-open')) dot.hidePopover(); dot.showPopover(); // in front of a dialog that opened meanwhile
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const [x0, y0] = [x, y];
    await through(at, (part) => { const r = node.getBoundingClientRect(), ease = 1 - (1 - part) ** 3; x = x0 + (r.left + r.width / 2 - x0) * ease; y = y0 + (r.top + r.height / 2 - y0) * ease; dot.style.opacity = String(Math.min(1, part * 4)); place(1 - .28 * Math.max(0, part * 5 - 4)); });
    return node;
  }
  return {
    /** what: a selector, or a function that returns the control. at: when the press lands, in milliseconds. */
    async press(what, at) { const node = await reach(what, at); node.click(); void through(now() + 160, (part) => place(.72 + .28 * part)).catch(() => {}); return node; },
    /** Writes into a field letter by letter, a long word faster. The field is not focused: on a phone the keyboard would cover the page. */
    async type(what, text, at) { const node = await reach(what, at), letters = [...text]; let put = 0; await through(now() + Math.min(KEY * letters.length, WORD), (part) => { const n = Math.max(1, Math.ceil(part * letters.length)); if (n === put) return; put = n; node.value = letters.slice(0, n).join(''); node.dispatchEvent(new Event('input', { bubbles: true })); }); place(); return node; },
    /** The dot goes out of sight until the next step. */
    rest() { dot.style.opacity = '0'; },
    until: (ms) => (now() < ms ? through(ms) : Promise.resolve()), get time() { return now(); }, get over() { return over; }, end,
  };
}
