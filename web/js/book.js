// The person's own movements, routines and days, as the server keeps them (shared/book.mjs). One copy for the whole page.
import { t } from '../../shared/i18n.mjs';
import { change, emptyBook, useMoves } from '../../shared/book.mjs';
import { api } from './api.js';
import { on } from './events.js';

/** onError(text): told to the person. Listeners hear of every change, whoever made it: this page, another window or the phone. */
export function createBook({ onError = () => {} } = {}) {
  let book = emptyBook(), loading = null; const listeners = new Set();
  const take = (next) => { book = next; useMoves(book.moves); for (const fn of [...listeners]) fn(book); return book; };
  const load = () => loading ??= api.book().then(take).finally(() => { loading = null; });
  return {
    get now() { return book; }, load,
    /** Shows the change at once and saves it. Resolves with true when it is kept; otherwise everything is as before and the person was told. */
    async change(...acts) {
      let next = book; for (const act of acts) { next = change(next, act); if (!next) { onError(t`바꾸지 못했어요.`); return false; } }
      const before = book; take(next);
      try { take(await api.changeBook(acts)); return true; } catch (e) { take(before); onError(e.message); void load().catch(() => {}); return false; }
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Keeps the copy fresh while the page is open. visit: the id of a visit that arrived from the phone. */
    listen(onVisit = () => {}) { return on('book', (m) => { if (m.visit) onVisit(m.visit); else if (Number.isFinite(m.rev) && m.rev !== book.rev) void load().catch(() => {}); }); },
  };
}
