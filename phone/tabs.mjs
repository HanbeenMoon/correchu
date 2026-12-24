// The four tabs and what is opened on top of them. Every tab remembers where it was left.
import { t } from '../shared/i18n.mjs';
import { el } from '../web/js/lib.js';
import { signs } from './art.mjs';

/**
 * pages: { name: mount(host, ctx, entry) → { paint?, free?, leave?, bare? } }. entry: { page, args, state }; state is the screen's own and stays when another tab is looked at.
 * leave(): may keep the person here by answering false. bare: the screen needs the whole display. mac: the tab that is not one of the pages but lies ready in the document.
 */
export function createTabs({ host, nav, mac, pages, ctx, history: past = null, changed = () => {} }) {
  const names = { today: t`오늘`, days: t`달력`, library: t`운동`, mac: t`맥` }, sign = { today: 'today', days: 'days', library: 'moves', mac: 'mac' };
  const stacks = Object.fromEntries(Object.keys(names).map((k) => [k, [{ page: k, args: {}, state: {}, top: 0 }]])); let tab = null, view = null, leaving = false;
  const buttons = Object.keys(names).map((k) => el('button', { type: 'button', 'data-tab': k, onclick: () => press(k) }, signs[sign[k]](), el('span', { text: names[k] })));
  nav.setAttribute('aria-label', t`화면`); nav.replaceChildren(...buttons);
  const entry = () => stacks[tab].at(-1);

  function close() { if (!view) return; entry().top = host.scrollTop; const old = view; view = null; old.free?.(); host.replaceChildren(); }
  function open(focus) {
    const x = entry(); mac.hidden = tab !== 'mac'; host.hidden = tab === 'mac'; for (const b of buttons) if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    host.dataset.page = x.page; if (tab !== 'mac') { view = pages[x.page](host, ctx, x); host.scrollTop = x.top; if (focus) host.querySelector('h1[tabindex]')?.focus({ preventScroll: true }); }
    bare(); changed(tab);
  }
  function bare() { document.body.toggleAttribute('data-bare', Boolean(tab === 'mac' ? mac.dataset.bare !== undefined : typeof view?.bare === 'function' ? view.bare() : view?.bare)); }
  function pop() { if (stacks[tab].length < 2) return; close(); stacks[tab].pop(); open(true); }
  async function press(k) {
    if (k !== tab) return go(k);
    if (stacks[k].length < 2) { host.scrollTo({ top: 0, behavior: 'smooth' }); return; } // once more on the same one: to its beginning
    if (view?.leave && !(await view.leave())) return; close(); stacks[k].length = 1; open(true);
  }
  function go(k, { focus = true } = {}) { if (k === tab) return; if (tab) close(); tab = k; open(focus); }
  past?.on(async () => { // the back key of the phone
    if (leaving) return; if (tab === 'mac' || stacks[tab].length < 2) return; leaving = true; const may = !view?.leave || await view.leave(); leaving = false; if (may) pop(); else past.push();
  });
  return {
    get tab() { return tab; }, get page() { return tab === 'mac' ? 'mac' : entry().page; }, get depth() { return stacks[tab]?.length ?? 1; }, go, bare,
    open(page, args = {}, state = {}) { close(); stacks[tab].push({ page, args, state, top: 0 }); past?.push(); open(true); },
    /** Another screen in the place of this one: there is no way back to a form that was saved. */
    swap(page, args = {}) { close(); stacks[tab][stacks[tab].length - 1] = { page, args, state: {}, top: 0 }; open(true); },
    /** What the person has here is given up on purpose: no question. */
    async back({ ask = true } = {}) { if (ask && view?.leave && !(await view.leave())) return; if (past && stacks[tab].length > 1) { leaving = true; past.back(); setTimeout(() => { leaving = false; }, 300); } pop(); },
    paint() { view?.paint?.(); }, awake: () => Boolean(view?.awake?.()), dot(k, on) { buttons.find((b) => b.dataset.tab === k).toggleAttribute('data-dot', on); },
  };
}
