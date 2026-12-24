// Whether anybody can see the window. The Mac app keeps a covered page running, camera included, so there the shell says it.
// Without a page, as in the tests, nothing is ever covered.
let page = globalThis.document?.hidden ?? false, shell = false, now = page;
const fns = new Set();
const tell = () => { const next = page || shell; if (next === now) return; now = next; for (const fn of [...fns]) fn(now); };
globalThis.document?.addEventListener('visibilitychange', () => { page = document.hidden; tell(); });
globalThis.shell?.onCovered?.((v) => { shell = v; tell(); });

export const covered = () => now;
export const onCover = (fn) => { fns.add(fn); return () => fns.delete(fn); };
