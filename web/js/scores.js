// How strong is it, and is it one of the feelings that mean stop. Used before, during and after a visit.
import { t } from '../../shared/i18n.mjs';
import { el } from './lib.js';
import { dial } from './parts.js';

/** 0-10 on a line. before: the answer given at the start of the visit, kept visible as a mark, and the word says how it changed. */
export function painDial({ value, before = null, onpick, oninput = onpick }) {
  const word = el('p.pain-word', { 'aria-live': 'polite' });
  const paint = (v) => { word.textContent = before ? (v < before ? t`편해졌어요` : v > before ? t`더 불편해요` : t`비슷해요`) : v === 0 ? t`없어요` : v <= 3 ? t`조금` : v <= 6 ? t`꽤` : t`아주 많이`; word.dataset.level = String(v); };
  const line = dial({ label: t`얼마나 불편해요?`, value, values: Array.from({ length: 11 }, (_, i) => [i, String(i)]), oninput: (v) => { paint(v); oninput?.(v); }, onpick });
  if (before) line.append(el('span.pain-was', { style: { left: `${before * 10}%` }, title: t`아까` }));
  paint(value); return el('div.pain', {}, word, line);
}

/** What to do now and what it is about: [{ now, about }]. Signs that ask for the same share an entry; what cannot wait comes first. */
export function adviceFor(flags) {
  const list = [...flags].sort((a, b) => Boolean(b.first) - Boolean(a.first));
  return [...new Set(list.map((f) => f.now))].map((now) => ({ now: t(now), about: list.filter((f) => f.now === now).map((f) => t(f.text)).join(', ') }));
}
/** The same on the page, what to do in large type. */
export const flagAdvice = (flags, from = 0) => el('ul.flag-now', {}, adviceFor(flags).slice(from).map((x) => el('li', {}, el('strong', { text: x.now }), el('p', { text: x.about }))));

/** Yes/no switches for warning signs. What to do shows as soon as one is chosen, not after the form is sent. */
export function flagList(items, { onChange } = {}) {
  const on = new Set(), now = el('div', { role: 'alert' });
  const pick = (f, b) => { if (!on.delete(f.id)) on.add(f.id); b.setAttribute('aria-pressed', String(on.has(f.id))); now.replaceChildren(...(on.size ? [flagAdvice(items.filter((x) => on.has(x.id)))] : [])); onChange?.([...on]); };
  const node = el('div.flags', {}, el('div', {}, items.map((f) => { const b = el('button.btn', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(f, b) }, t(f.text)); return b; })), now);
  return { node, get value() { return [...on]; } };
}
