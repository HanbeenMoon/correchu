// The small things every screen of the phone app is made of.
import { getLang, t } from '../shared/i18n.mjs';
import { siteName } from '../shared/source.mjs';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { signs } from './art.mjs';

const REACH = 'button, input, textarea, select, a[href], [tabindex]';
const nameOf = (node) => node.dataset.k ?? node.getAttribute('aria-label') ?? node.textContent;
/** New content in the place of the old: the focus stays on the same thing, a list stays where it was scrolled to. */
export function repaint(host, ...children) {
  const at = host.contains(document.activeElement) && document.activeElement !== host ? document.activeElement : null, name = at && nameOf(at), from = at?.selectionStart ?? null, to = at?.selectionEnd ?? null;
  const tops = [host, ...host.querySelectorAll('[data-scroll]')].map((x) => [x === host ? null : x.dataset.scroll, x.scrollTop, x.scrollLeft]);
  host.replaceChildren(...children.flat().filter(Boolean));
  for (const [key, top, left] of tops) { const x = key === null ? host : host.querySelector(`[data-scroll="${key}"]`); if (x) { x.scrollTop = top; x.scrollLeft = left; } }
  if (!at || at.isConnected) { if (at && document.activeElement !== at) at.focus({ preventScroll: true }); return; }
  const same = [...host.querySelectorAll(REACH)].find((x) => x.tagName === at.tagName && nameOf(x) === name) ?? host.querySelector('h1[tabindex]');
  same?.focus({ preventScroll: true }); if (from !== null && same?.setSelectionRange) try { same.setSelectionRange(from, to); } catch { /* not every field has a cursor */ }
}

export const heading = (text, more = {}) => el('h1', { tabindex: -1, ...more }, text);
export const button = (label, onclick, kind = '', more = {}) => el(`button.btn${kind ? `.${kind.replaceAll(' ', '.')}` : ''}`, { type: 'button', onclick, ...more }, label);
export const round = (sign, label, onclick, more = {}) => el('button.icon-btn', { type: 'button', 'aria-label': label, onclick, ...more }, typeof sign === 'string' ? icon(sign, 24) : sign);
/** The line at the top of a screen that was opened from another one. */
export const topBar = (ctx, ...right) => el('div.topbar', {}, round('back', t`돌아가기`, () => ctx.tabs.back()), el('span.gap'), ...right);
/** One line of a list: something small before it, a name with a word under it, something after it. */
export const row = ({ before = null, name, sub = '', after = null, ...more }, onclick) => el('button.line', { type: 'button', onclick, ...more }, before, el('span.line-words', {}, el('strong', { text: name }), sub && el('small', { text: sub })), after);

/** A sheet from below. Every answer closes it; a tap beside it or the back key answers null. */
export function sheet({ title, text = '', body = null, rows = [], buttons = [] }) {
  return new Promise((resolve) => {
    const node = el('dialog.sheet-up', { 'aria-label': title }), done = (value) => { if (!node.isConnected) return; node.close(); node.remove(); resolve(value); };
    node.append(el('h2', { text: title, tabindex: -1, autofocus: true }), ...[text && el('p', { text }), typeof body === 'function' ? body(done) : body].filter(Boolean),
      ...rows.filter(Boolean).map(({ value, ...more }) => row(more, () => done(value))), el('div.sheet-buttons', {}, buttons.filter(Boolean).map(([label, value, kind]) => button(label, () => done(value), kind)), button(t`닫기`, () => done(null), 'bare')));
    node.addEventListener('cancel', (e) => { e.preventDefault(); done(null); }); node.addEventListener('click', (e) => { if (e.target === node) done(null); });
    document.body.append(node); node.showModal();
  });
}

let toasts = null, fading;
/** One short line, with one thing to press at most. */
export function toast(text, action = null) {
  toasts ??= document.body.appendChild(el('div.toast', { role: 'status' })); clearTimeout(fading);
  toasts.replaceChildren(el('span', { text }), ...(action ? [el('button', { type: 'button', onclick: () => { toasts.replaceChildren(); action[1](); } }, action[0])] : [])); fading = setTimeout(() => toasts.replaceChildren(), action ? 7000 : 4000);
}

/** minus, a number, plus. value() is asked again after every step. */
export function stepper({ label, value, text, step, k }) {
  const out = el('output', { text: text(value()) }), press = (by) => { step(by); out.textContent = text(value()); };
  return el('div.stepper', { role: 'group', 'aria-label': label }, el('button', { type: 'button', 'aria-label': t`${label} 줄이기`, 'data-k': `${k}-`, onclick: () => press(-1) }, signs.minus()), out, el('button', { type: 'button', 'aria-label': t`${label} 늘리기`, 'data-k': `${k}+`, onclick: () => press(1) }, signs.plus()));
}

const locale = () => (getLang() === 'en' ? 'en-US' : 'ko-KR'), format = (date, options) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`));
/** The day of the week, 1 Monday … 7 Sunday. */
export const weekdayName = (n, width = 'short') => format(`2024-01-0${n}`, { weekday: width }); // 1 January 2024 was a Monday
export const monthName = (date, today) => format(date, date.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { year: 'numeric', month: 'long' });
export const longDay = (date) => format(date, { month: 'long', day: 'numeric', weekday: 'long' });
export const timeText = (time) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(`2024-01-01T${time}:00Z`));
/** When a routine comes back, in a few words. */
export const repeatText = (rule) => [!rule ? t`반복 안 해요` : rule.every === 1 || rule.days?.length === 7 ? t`매일` : rule.every ? t`${rule.every}일마다` : [...rule.days].sort().map((d) => weekdayName(d)).join(' '), rule?.time && timeText(rule.time), rule?.cue].filter(Boolean).join(', ');
/** How long ago the phone and the Mac last agreed. */
export function agoText(at, now = Date.now()) {
  const min = Math.floor((now - at) / 60_000), midnight = new Date(now).setHours(0, 0, 0, 0);
  return min < 2 ? t`방금` : min < 60 ? t`${min}분 전` : at >= midnight ? t`오늘` : at >= midnight - 864e5 ? t`어제` : t`${Math.ceil((midnight - at) / 864e5)}일 전`;
}
export const amountText = (e) => (e.cycles ? t`${e.cycles * 2}번` : e.does === 'time' || !e.reps ? t`${e.sec ?? e.holdSec}초` : t`${e.reps}번`);
export const siteText = (source) => { const name = siteName(source); return name ? t(name) : t`링크`; };
