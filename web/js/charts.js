// Charts of the detail screens: thin lines in one ink, the person's usual range as a soft band, no grid.
// The value under the pointer stands in large type above the picture.
import { getLang, t } from '../../shared/i18n.mjs';
import { METRICS, formatNumber } from '../../shared/metric-defs.mjs';
import { DAY_MS } from '../../shared/stats.mjs';
import { el, monthDay } from './lib.js';

export const dateTime = (date) => Date.parse(date);
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** A value as a size and, for a signed one, the side it leans to; shared/metric-defs has the same rule in Korean only. */
export function sized(key, v) {
  const d = METRICS[key], unit = t(d.unit);
  if (!d.signed) return [`${formatNumber(key, v)}${unit}`, ''];
  const size = Math.abs(v).toFixed(d.digits ?? 1);
  const side = Number(size) === 0 || (d.zero && d.mdc0 && Math.abs(v) < d.mdc0 / 2) ? d.zero : v > 0 ? d.plus : d.minus;
  return [`${size}${unit}`, t(side ?? '')];
}

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
const line = (x1, y1, x2, y2, type) => svg('line', { x1, y1, x2, y2, class: `dt-${type}` });
const word = (x, y, text, anchor = 'start') => svg('text', { x, y, 'text-anchor': anchor }, String(text));

function roundedScale(min, max, parts = 3) {
  const rough = (max - min || 1) / parts, power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n >= rough / power) ?? 10) * power;
  const first = Math.floor(min / step), last = Math.max(first + 1, Math.ceil(max / step));
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(6)));
}

/** Days for a short span, the first of months or years for a long one. */
function timeTicks(from, to, most) {
  const span = (dateTime(to) - dateTime(from)) / DAY_MS;
  if (span <= 120) {
    const step = Math.max(1, Math.ceil(span / most));
    return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => { const date = isoDay(dateTime(from) + i * step * DAY_MS); return [date, monthDay(date)]; });
  }
  const month = (date) => +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1, first = month(from), last = month(to);
  const step = [1, 2, 3, 6, 12, 24, 60].find((n) => (last - first) / n <= most) ?? 120, ticks = [];
  const name = new Intl.DateTimeFormat(getLang(), { month: 'short', timeZone: 'UTC' });
  for (let m = Math.ceil(first / step) * step; m <= last; m += step) {
    const date = `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}-01`;
    if (date >= from) ticks.push([date, m % 12 ? name.format(dateTime(date)) : String(Math.floor(m / 12))]);
  }
  return ticks;
}

/**
 * points: [{ date, y, kind: 'solid' | 'ring' | 'small', dx, value, note }] in time order. joins: pairs of indexes.
 * band: [low, high] of the usual range. top and bottom name the two directions of a signed value: the scale then counts away from 0 both
 * ways, without a sign. start: the point that is read first.
 * The picture is drawn anew for every width, so that the letters keep their size.
 */
export function chart({ name, points, joins = [], band = null, unit = '', top = '', bottom = '', from = points[0].date, to = points.at(-1).date, height = 260, fromZero = true, least = 0, range = null, start = points.length - 1 }) {
  const value = el('strong'), note = el('span'), read = el('p.dt-read', { 'aria-live': 'polite' }, value, note);
  const frame = el('div.dt-chart', {}, read, band ? el('p.dt-key', {}, el('span.dt-bandmark', { text: t`평소 범위` })) : null);
  let at = start, xs = [], cross = null;
  const show = (i) => {
    at = Math.max(0, Math.min(points.length - 1, i));
    value.textContent = points[at].value; note.textContent = points[at].note;
    cross?.setAttribute('x1', xs[at]); cross?.setAttribute('x2', xs[at]);
  };
  function draw(width) {
    const sided = Boolean(top || bottom), left = sided ? 52 : 44, right = width - 14, head = top ? 34 : 22, foot = height - (bottom ? 40 : 24);
    const a = dateTime(from), span = dateTime(to) - a, x = (date) => (span ? left + 8 + (dateTime(date) - a) / span * (right - left - 16) : (left + right) / 2);
    const seen = [...points.map((p) => p.y), ...(band ?? [])], min = Math.min(...seen), max = Math.max(...seen), grow = Math.max(0, least - (max - min)) / 2;
    const ticks = range ?? roundedScale(fromZero ? Math.min(0, min) : Math.max(Math.min(0, min), min - grow), fromZero ? Math.max(0, max) : max + grow);
    const low = ticks[0], high = ticks.at(-1), y = (v) => foot - (v - low) / (high - low) * (foot - head);
    xs = points.map((p) => x(p.date) + (p.dx ?? 0));
    cross = line(0, head, 0, foot, 'cross');
    const picture = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, tabindex: 0, role: 'group', 'aria-label': `${name}. ${t`좌우 화살표로 값 보기`}` },
      ...(band ? [svg('rect', { class: 'dt-band', x: left, y: y(band[1]), width: right - left, height: Math.max(1, y(band[0]) - y(band[1])) })] : []),
      ...(sided && low <= 0 && high >= 0 || low < 0 && high > 0 ? [line(left, y(0), right, y(0), 'zero')] : []),
      ...ticks.map((v) => word(left - 10, y(v) + 4, sided && v ? `${Math.abs(v).toLocaleString('en-US')}${unit}` : v.toLocaleString('en-US'), 'end')),
      word(0, 12, !sided ? unit : high > 0 ? top : ''), ...(sided && low < 0 ? [word(0, height - 2, bottom)] : []),
      ...timeTicks(from, to, Math.max(2, Math.floor(width / 110))).map(([date, text]) => word(x(date), foot + 20, text, 'middle')),
      cross,
      ...joins.map(([i, k]) => line(xs[i], y(points[i].y), xs[k], y(points[k].y), 'join')),
      ...points.map((p, i) => svg('circle', { class: `dt-dot dt-${p.kind ?? 'solid'}`, cx: xs[i], cy: y(p.y), r: p.kind === 'small' ? 2.2 : 3.8 })));
    picture.addEventListener('pointermove', (e) => {
      const px = e.clientX - picture.getBoundingClientRect().left;
      show(xs.reduce((best, v, i) => (Math.abs(v - px) < Math.abs(xs[best] - px) ? i : best), 0));
    });
    picture.addEventListener('keydown', (e) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step) { e.preventDefault(); show(at + step); } });
    const focused = frame.querySelector('svg') === document.activeElement;
    frame.querySelector('svg')?.remove(); read.after(picture); show(at);
    if (focused) picture.focus({ preventScroll: true });
  }
  let drawn = 0;
  new ResizeObserver(([entry]) => { const width = Math.floor(entry.contentRect.width); if (width && width !== drawn) { drawn = width; draw(width); } }).observe(frame);
  return frame;
}

/** Feet, hips, shoulders and head seen from behind, against the plumb line that rises from between the feet. */
export function plumbChart(levels) {
  const max = Math.max(4, ...levels.flatMap(({ base, latest, mdc }) => [Math.abs(base ?? 0) + (mdc ?? 0), Math.abs(latest ?? 0)]));
  const x = (v) => 200 + v / max * 120, y = (i) => 56 + i * 66;
  const path = (key, type) => levels.slice(1).flatMap((level, i) => (levels[i][key] == null || level[key] == null ? [] : [line(x(levels[i][key]), y(i), x(level[key]), y(i + 1), type)]));
  return svg('svg', { class: 'dt-plumb', viewBox: '0 0 360 300', role: 'img', 'aria-label': t`뒤에서 본 몸의 수직선` },
    ...levels.flatMap(({ base, mdc }, i) => (base == null || mdc == null ? [] : [svg('rect', { class: 'dt-band', x: x(base - mdc), y: y(i) - 13, width: x(base + mdc) - x(base - mdc), height: 26, rx: 13 })])),
    line(x(0), 26, x(0), y(levels.length - 1), 'plumbline'), svg('path', { class: 'dt-bob', d: `M${x(0) - 2} ${y(levels.length - 1)}h4l1 3c5 2 4 10-3 19c-7-9-8-17-3-19z` }),
    ...path('base', 'was'), ...path('latest', 'join'),
    ...levels.flatMap(({ name, base, latest, low }, i) => [word(0, y(i) + 5, name),
      ...(base == null ? [] : [svg('circle', { class: 'dt-dot dt-ring', cx: x(base), cy: y(i), r: 5.5 }, svg('title', {}, `${name} ${t`처음`} ${base.toFixed(1)}cm`))]),
      ...(latest == null ? [] : [svg('circle', { class: `dt-dot dt-${low ? 'ring' : 'solid'}`, cx: x(latest), cy: y(i), r: 4.5 }, svg('title', {}, `${name} ${t`최근`} ${latest.toFixed(1)}cm`)), word(360, y(i) + 5, `${latest.toFixed(1)}cm`, 'end')])]),
    word(x(-max), 14, t`내 왼쪽`), word(x(max), 14, t`내 오른쪽`, 'end'));
}

/** A list on the left, one thing large on the right. groups: [[heading, [{ id, label, value, mark }]]], mark: why it stands out, or ''. */
export function picker(groups, selected, onpick, label) {
  return el('nav.dt-list', { 'aria-label': label }, groups.map(([heading, items]) => el('div', {}, el('h3', { text: heading }),
    items.map((x) => el('button', { type: 'button', 'data-id': x.id, 'aria-current': x.id === selected ? 'true' : false, title: x.mark || false, onclick: () => onpick(x.id) },
      el('span', { text: x.label }), el('b', { text: x.value }), x.mark ? el('i', { 'aria-hidden': 'true' }) : null)))));
}

/** Background is there for who wants it. */
export const why = (...lines) => more(t`왜?`, ...lines);
export const more = (title, ...lines) => el('details.dt-why', {}, el('summary', { text: title }), lines.filter(Boolean).map((text) => el('p', { text })));
