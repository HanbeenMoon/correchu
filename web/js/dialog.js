// A small modal used during a session. Resolves with the chosen value.
import { el } from './lib.js';

/** far: answered from the mat, so everything in it is large. wide: room for a picture beside what can be chosen. focus: the first thing to answer, when it is not the main button. An action's ref(button) hands it out. An action's check() returns what is still missing; a quiet one stands apart, below the others. Values and escape may be functions, asked when the question ends. */
export function ask({ title, text = '', body = null, actions, escape = null, focus = null, far = false, wide = false }) {
  return new Promise((resolve) => {
    const dlg = el(`dialog.dialog${far ? '.far' : ''}${wide ? '.wide' : ''}`, { 'aria-label': title });
    const done = (v) => { removeEventListener('hashchange', leave); const answer = typeof v === 'function' ? v() : v; dlg.close(); dlg.remove(); resolve(answer); }, leave = () => done(escape); // the screen that asked is gone
    addEventListener('hashchange', leave);
    const wrong = el('p.warn-text', { role: 'alert' });
    const button = (a) => { const b = el(`button.btn${['primary', 'danger', 'quiet'].filter((k) => a[k]).map((k) => `.${k}`).join('')}`, { type: 'button', onclick: () => { wrong.textContent = a.check?.() ?? ''; if (!wrong.textContent) done(a.value); } }, a.label); a.ref?.(b); return b; };
    dlg.append(el('h2', { text: title }), ...(text ? [el('p', { text })] : []), ...(body ? [body] : []),
      el('div.dialog-actions', {}, actions.filter((a) => !a.quiet).map(button)), ...actions.filter((a) => a.quiet).map(button), wrong);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(escape); });
    dlg.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && e.target.closest('.dial')) { e.preventDefault(); if (!e.repeat) dlg.querySelector('.primary')?.click(); } }); // a number, then Enter
    document.body.append(dlg); dlg.showModal();
    (focus ?? dlg.querySelector('.primary') ?? dlg.querySelector('button'))?.focus();
  });
}
