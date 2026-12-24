// Pictures drawn with elements and lines: the code on the Mac, a broken link, and what the person sees on the own phone while adding the page.
import { t } from '../shared/i18n.mjs';
import { BRAND } from '../shared/brand.mjs';
import { el } from '../web/js/lib.js';

const NS = 'http://www.w3.org/2000/svg';
/** svg('0 0 20 20', ['path', { d }], …) */
function svg(box, ...parts) {
  const root = document.createElementNS(NS, 'svg');
  root.setAttribute('viewBox', box);
  for (const [tag, attributes] of parts) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    root.append(node);
  }
  return root;
}
const line = (d, more = {}) => ['path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...more }];
const box = (x, y, width, height, rx, more) => ['rect', { x, y, width, height, rx, ...more }];

export const signs = {
  share: () => svg('0 0 20 20', line('M10 12.4V2.4M6.8 5.4 10 2.2l3.2 3.2M7 7.6H4.6V17.8h10.8V7.6H13')),
  menu: () => svg('0 0 20 20', line('M4 6h12M4 10h12M4 14h7')),
  page: () => svg('0 0 20 20', line('M4 4.5h12v7H4zM4 15h12')),
  tabs: () => svg('0 0 20 20', line('M7 7h9.5v9.5H7zM13 4.2v-.7H3.5V13H4')),
  more: () => svg('0 0 20 20', ...[5, 10, 15].map(cx => ['circle', { cx, cy: 10, r: 1.4, fill: 'currentColor' }])),
  back: () => svg('0 0 20 20', line('M12 4.5 6.5 10l5.5 5.5')),
  forward: () => svg('0 0 20 20', line('M8 4.5 13.5 10 8 15.5')),
  book: () => svg('0 0 20 20', line('M10 5.5C8 4 5.5 4 3 4.5V15c2.5-.5 5-.5 7 1 2-1.5 4.5-1.5 7-1V4.5C14.5 4 12 4 10 5.5zM10 5.5V16')),
  add: () => svg('0 0 20 20', line('M5.5 3h9A2.5 2.5 0 0 1 17 5.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 3 14.5v-9A2.5 2.5 0 0 1 5.5 3zM10 6.5v7M6.5 10h7')),
  today: () => svg('0 0 20 20', line('M10 2v9'), ['path', { d: 'M8.6 11h2.8l.5 1.3c1.7.9 1.4 3.3-1.9 5.7-3.3-2.4-3.6-4.8-1.9-5.7z', fill: 'currentColor' }]),
  days: () => svg('0 0 20 20', line('M3.5 5h13v11.5h-13zM3.5 8.6h13M7 3v3.4M13 3v3.4')),
  moves: () => svg('0 0 20 20', ['circle', { cx: 10, cy: 4, r: 1.8, fill: 'currentColor' }], line('M3.6 6.6C6 8 8 8.4 10 8.4s4-.4 6.4-1.8M10 8.6v3.6M10 12.2 7 17.6M10 12.2l3 5.4')),
  mac: () => svg('0 0 20 20', line('M4.5 4.5h11v8h-11zM2.5 15.5h15')),
  grip: () => svg('0 0 20 20', line('M5 7.5h10M5 12.5h10')),
  plus: () => svg('0 0 20 20', line('M10 4v12M4 10h12')),
  minus: () => svg('0 0 20 20', line('M4 10h12')),
  link: () => svg('0 0 20 20', line('M8.4 11.6a3 3 0 0 0 4.3 0l2.6-2.6a3 3 0 0 0-4.3-4.3l-1 1M11.6 8.4a3 3 0 0 0-4.3 0L4.7 11a3 3 0 0 0 4.3 4.3l1-1')),
  close: () => svg('0 0 20 20', line('M5.5 5.5l9 9M14.5 5.5l-9 9')),
};

/** The mark of a routine, as on the Mac (web/css/mark.css): its colour, and as a shape what became of it on a day. id: a routine or 'auto', what the app chooses. */
export const markOf = (book, id, state = 'done') => el('i.mark', { 'data-color': String(book.routines.find(r => r.id === id)?.color ?? 'auto'), 'data-state': state, 'aria-hidden': 'true' });
/** The same for a whole day: one mark for everything planned or done, three at most. */
export const marksOf = (book, day) => [...day.plans.filter(p => p.state !== 'skip').map(p => [p.routine, p.state]), ...day.extra.map(v => [v.plan?.routine ?? 'auto', 'done'])].slice(0, 3).map(([id, state]) => markOf(book, id, state));

export const thread = () => el('div.thread', { 'aria-hidden': 'true' }, el('i'), svg('-8 14 26 32', ['path', { d: 'M3 14h4l1 3c7 3 5 15-3 29C-3 32-5 20 2 17z', fill: 'currentColor' }]));

// One finder square and a scatter of modules; it is a picture of a code, not a code.
const code = (x, y, m) => {
  const cells = [];
  const finder = (a, b) => cells.push(`M${x + a * m} ${y + b * m}h${7 * m}v${7 * m}h${-7 * m}zm${m} ${m}v${5 * m}h${5 * m}v${-5 * m}zm${m} ${m}h${3 * m}v${3 * m}h${-3 * m}z`);
  finder(0, 0); finder(14, 0); finder(0, 14);
  for (let i = 0, seed = 7; i < 441; i++) {
    seed = seed * 73 % 1009;
    const a = i % 21, b = Math.floor(i / 21);
    if ((a < 8 || a > 12) && b < 8 || a < 8 && b > 12 || seed % 2) continue;
    cells.push(`M${x + a * m} ${y + b * m}h${m}v${m}h${-m}z`);
  }
  return cells.join('');
};
const mac = [
  box(34, 20, 272, 178, 12, { class: 'edge' }), box(41, 27, 258, 164, 6, { class: 'glass' }),
  ['path', { d: 'M10 198h320v5c0 5-5 9-11 9H21c-6 0-11-4-11-9z', class: 'base' }], ['path', { d: 'M140 198h60c0 4-3 6-7 6h-46c-4 0-7-2-7-6z', class: 'edge' }],
];
const scenes = {
  pair: () => [svg('0 0 340 250', ...mac, box(252, 96, 74, 146, 14, { class: 'edge rim' }), box(258, 102, 62, 134, 9, { class: 'glass' }),
    line('M143 91a22 22 0 1 1 33 19c-7 4-11 8-11 16', { class: 'faint', 'stroke-width': 8 }), ['circle', { cx: 165, cy: 145, r: 5.5, class: 'faint-fill' }])],
  scan: () => [svg('0 0 340 250', ...mac, box(118, 57, 104, 104, 5, { fill: '#fff' }), ['path', { d: code(126.5, 65.5, 4.15), fill: '#111416', 'fill-rule': 'evenodd' }],
    line('M104 66V52a9 9 0 0 1 9-9h14M213 43h14a9 9 0 0 1 9 9v14M236 152v14a9 9 0 0 1-9 9h-14M127 175h-14a9 9 0 0 1-9-9v-14', { class: 'mark', 'stroke-width': 4 }))],
  trouble: () => [svg('0 0 340 250', ...mac, box(252, 96, 74, 146, 14, { class: 'edge rim' }), box(258, 102, 62, 134, 9, { class: 'glass' }),
    line('M118 116a62 62 0 0 1 88 0M134 133a39 39 0 0 1 56 0', { class: 'faint', 'stroke-width': 7 }), ['circle', { cx: 162, cy: 151, r: 6.5, class: 'faint-fill' }], line('M126 158 198 92', { class: 'mark', 'stroke-width': 5 }))],
};

const bar = width => el('i.bar', { style: { width } });
const icon = () => el('img.app-icon', { src: new URL('./icon-180.png', import.meta.url).href, alt: '' });
const row = (sign, text, target) => el('div.row', target ? { 'data-target': true } : {}, el('span', { text }), signs[sign]());
const blank = width => el('div.row', {}, bar(width), el('i.blank'));
const phone = (...inside) => el('div.frame', {}, el('div.page', {}, bar('58%'), bar('84%'), bar('70%'), bar('34%')), ...inside);
const host = new URL(BRAND.phoneUrl).host;

/** Where Safari keeps the share button. 27: in the page menu in the address bar; 26: behind the three dots; before: in the middle of the toolbar. */
function shareStep(version) {
  if (version < 26) return phone(el('div.old', {}, el('div.address', { text: host }), el('div.tools', {}, signs.back(), signs.forward(), el('span', { 'data-target': true }, signs.share()), signs.book(), signs.tabs())));
  const left = version >= 27;
  return phone(
    el('div.menu', { 'data-side': left ? 'left' : 'right' }, blank('46%'), row('share', t`공유`, true), blank('62%')),
    el('div.bar-new', {}, el('span.round', {}, signs.back()), el('div.address', {}, el('span', left ? { 'data-target': true } : {}, left ? signs.menu() : signs.page()), el('b', { text: host })), el('span.round', left ? {} : { 'data-target': true }, left ? signs.tabs() : signs.more())),
  );
}
const sheetStep = () => phone(el('div.sheet', {}, el('div.sheet-head', {}, icon(), el('div', {}, el('b', { text: t(BRAND.name) }), el('small', { text: host }))),
  blank('38%'), blank('54%'), row('add', t`홈 화면에 추가`, true), blank('42%')));
// The switch came with 26; before that there is only the button.
const openStep = version => phone(el('div.sheet', {}, el('div.sheet-bar', {}, el('span.round', {}, signs.close()), el('b', { text: t`홈 화면에 추가` }), el('span.do', { 'data-target': true, text: t`추가` })),
  el('div.sheet-head', {}, icon(), el('div', {}, el('b', { text: t(BRAND.name) }), el('small', { text: host }))),
  version >= 26 && el('div.row', { 'data-target': true }, el('span', { text: t`웹 앱으로 열기` }), el('span.toggle')), el('div.space')));
const homeStep = () => phone(el('div.home', {}, Array.from({ length: 11 }, (_, i) => (i === 6 ? el('div', { 'data-target': true }, icon()) : el('i')))));

export const picture = (name, { safari = 27 } = {}) => ({
  scan: scenes.scan, trouble: scenes.trouble, pair: scenes.pair, connecting: () => [thread()], home: () => [homeStep()],
  'install-share': () => [shareStep(safari)], 'install-add': () => [sheetStep()], 'install-open': () => [openStep(safari)],
})[name]?.() ?? [];
