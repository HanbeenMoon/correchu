// Small DOM and date helpers shared by the views.
import { getLang } from '../../shared/i18n.mjs';

export const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** el('button.primary', { onclick, text }, child, ...) */
export function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'style') for (const [name, x] of Object.entries(v)) node.style.setProperty(name, x); // an attribute would be refused by the page's own rules
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'htmlFor') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const localDate = (ms = Date.now()) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const english = (date, options) => new Intl.DateTimeFormat('en-US', options).format(new Date(date + 'T00:00:00'));
/** The year is only said for a day so long ago that the same day has come again, or nearly. */
const longAgo = (date) => Math.abs(new Date(localDate()) - new Date(date)) > 300 * 864e5;
export const dayLabel = (date) => { const year = longAgo(date); if (getLang() === 'en') return english(date, { ...(year ? { year: 'numeric' } : {}), month: 'short', day: 'numeric', weekday: 'short' }); const d = new Date(date + 'T00:00:00'); return `${year ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`; };
export const yearDay = (date) => (getLang() === 'en' ? english(date, { year: 'numeric', month: 'short', day: 'numeric' }) : `${date.slice(0, 4)}.${+date.slice(5, 7)}.${+date.slice(8, 10)}`);
/** Day and month alone, for the marks under a chart. */
export const monthDay = (date) => (getLang() === 'en' ? english(date, { month: 'short', day: 'numeric' }) : `${+date.slice(5, 7)}.${+date.slice(8, 10)}`);
export const shortDay = (date) => (longAgo(date) ? yearDay(date) : monthDay(date));
export const clock = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;
export function sessionId(ms = Date.now()) {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${crypto.randomUUID().slice(0, 4)}`;
}
/** Beside the centimetres in English: 178 -> 5′ 10″. Nothing in Korean. */
export const feet = (cm) => { if (getLang() !== 'en' || !(cm > 0)) return ''; const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′ ${inches % 12}″`; };
export const round = (v, d = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
/** Korean particle for a word that ends in a syllable block or digit. Other languages have none. */
export const josa = (word, withFinal, without) => { if (getLang() !== 'ko') return ''; const c = word.charCodeAt(word.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withFinal : without; };
