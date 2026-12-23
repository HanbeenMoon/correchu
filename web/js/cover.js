// Whether anybody can see the window. The Mac app keeps a covered page running, camera included, so there the shell says it.
let page = document.hidden, shell = false, now = page;
const fns = new Set();
const tell = () => { const next = page || shell; if (next === now) return; now = next; for (const fn of [...fns]) fn(now); };
document.addEventListener('visibilitychange', () => { page = document.hidden; tell(); });
window.shell?.onCovered?.((v) => { shell = v; tell(); });

export const covered = () => now;
export const onCover = (fn) => { fns.add(fn); return () => fns.delete(fn); };
