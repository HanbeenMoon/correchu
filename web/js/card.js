// Draws a card that somebody shares. shared/card.mjs decides what may stand on it; here it only becomes a picture. The Mac and the phone use this file.
//
//   await drawCard(canvas, card, { size: 'feed' | 'story', look: 'light' | 'dark' });
//
// done     the figure repeated along the way of its movement, on one flat field of the routine's colour
// month    a day on which something was done holds that day's figure where its number would be
// measure  somebody from behind on the plumb line; a value stands at the height of the part it belongs to
import { SIZES } from '../../shared/card.mjs';
import { keyTime, showFigure } from '../figure/index.mjs';
import { MOVES } from '../figure/moves/index.mjs';
import { placeFigure } from '../figure/moves/place.mjs';
import { Plumb } from '../figure/plumb.mjs';
import { LOOKS } from '../figure/view.mjs';

const W = 1080, EDGE = 60;
/** What must be read stands between these heights. On a story the network puts its own buttons above and below. */
const SAFE = { feed: [60, 1290], story: [270, 1580] };
/** The colours of web/css/tokens.css. The look of a card is chosen for the card, so they cannot be read from the page. */
const TOKENS = {
  light: { ground: '#e9ecea', ink: '#111416', quiet: '#565e62', accent: '#c62f12' },
  dark: { ground: '#121517', ink: '#f1f4f2', quiet: '#9aa4a8', accent: '#ff6a47' },
};
const PAPER = '#f5f7f6';
/** The colours of the routines: as a field under pale words, three of them deeper than on the screen, or small words could not be read; as a trace on the dark ground, the bright ones. */
const FIELD = ['#184da3', '#866b1a', '#1f6d02', '#8a235e', '#5369bd', '#a5547d'], TRACE = ['#68a0fe', '#ae8a0d', '#4f9a3c', '#dd7ead', '#7d92ea', '#d070a4'];

/** The ground of a card. A routine has its colour, a visit without one the colour of the app. */
export const groundOf = ({ kind, color }, look) => (kind !== 'done' || look === 'dark' ? TOKENS[look].ground : color === null ? TOKENS.light.accent : FIELD[color]);

const turns = new WeakMap(), LOST = 'graphics lost';
/** Draws the card into the canvas, all at once when it is finished. Returns false when the canvas was asked for another card meanwhile. */
export async function drawCard(canvas, card, { size = 'feed', look = 'light' } = {}) {
  const turn = {}, [, H] = SIZES[size], [top, bottom] = SAFE[size], own = document.createElement('canvas'); turns.set(canvas, turn);
  await Promise.all([TITLE, TEXT, NAME].map((w) => document.fonts.load(font(40, w), card.title)));
  for (let tries = 0; ; tries++) {
    own.width = W; own.height = H; // empty again
    try { await { done: drawDone, month: drawMonth, measure: drawMeasure }[card.kind](own.getContext('2d'), card, { H, top, bottom, look }); break; }
    catch (e) { if (tries > 1 || e.message !== LOST) throw e; await new Promise((done) => { setTimeout(done, 700); }); } // after sleep the graphics come back in a moment; without them the card would have no body on it
    if (turns.get(canvas) !== turn) return false;
  }
  if (turns.get(canvas) !== turn) return false;
  canvas.width = W; canvas.height = H; canvas.getContext('2d').drawImage(own, 0, 0); return true;
}
/** The picture as a file. */
export const pngOf = (canvas) => new Promise((done, fail) => { canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'); });
/** Lets the page paint and answer between two pieces of long work. */
const breathe = () => new Promise((next) => { setTimeout(next); });
/** Movements with the longest way first: they make the better picture. */
export async function byTravel(moves) {
  const far = new Map(); for (const m of moves) { await breathe(); far.set(m, (await wayOf(m)).travel); }
  return [...moves].sort((a, b) => far.get(b) - far.get(a));
}

// ---- the figure ----
const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
const shade = (rgb, k) => rgb.map((c) => c * k);
/** The clothes of a trace are nearly the colour of its skin, so that many of them read as one body in motion and not as a pile of shorts. */
export const traceLook = (base, rgb) => ({ ...base, clay: rgb, top: shade(rgb, .74), shorts: shade(rgb, .5), wood: shade(rgb, .6), ink: shade(rgb, .4), hot: rgb });

/** Mats and towels go: the figure stands or lies in the colour itself. What it sits on stays; what stands beside or behind somebody on their feet does not. */
function dataOf(move) {
  const [name, place] = String(move).split(':'), d = name === 'place' ? placeFigure(place) : MOVES[name] ?? MOVES.tall_stand;
  const kept = (thing) => { const [what, o] = [].concat(thing); return /^(stool|roller|band)$/.test(what) && !o?.x && !(what === 'stool' && d.poses.up?.from === 'stand'); };
  return { ...d, things: (d.things ?? []).filter(kept), view: { ...d.view, near: undefined, line: undefined } };
}
/** Hands a figure of `side` x `side` pixels, on a canvas nobody sees, to `use`, and takes both away afterwards. */
async function withFigure(data, side, use) {
  const canvas = document.createElement('canvas'), r = Math.min(2, devicePixelRatio || 1); let f = null;
  Object.assign(canvas.style, { position: 'fixed', left: 0, top: 0, visibility: 'hidden', pointerEvents: 'none', width: `${side / r}px`, height: `${side / r}px` });
  document.body.append(canvas);
  try {
    f = await showFigure(canvas, { move: data, pad: [.03, .03, .03, .03], focus: [], floor: false });
    const o = { f, canvas, cam: null }; f.on('frame', (e) => { o.cam = e.cam; }); f.seek(0); const out = await use(o); if (f.lost) throw new Error(LOST); return out;
  } finally { f?.free(); canvas.remove(); }
}
/** Where the figure is now, as shares of its canvas: [left, top, right, bottom]. */
function boxOf({ f, canvas, cam }, every) {
  let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
  for (let v = 0; v < f.body.data.count; v += every) { const [x, y] = cam.to(f.body.vertex(v)).map((p) => p / canvas.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}
const around = (boxes) => [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...boxes.map((b) => b[i])));

const ways = new Map();
/**
 * The way from the first pose to the one that shows the movement best: time by the share of the way, not by the clock, so that no two
 * figures of a trace stand in the same pose while the movement waits. Also how far the body travels, to compare movements.
 */
async function wayOf(move) {
  if (ways.has(move)) return ways.get(move);
  const way = await withFigure(dataOf(move), 240, (o) => {
    const { f, cam } = o, end = keyTime(f.move), N = 32, at = [], boxes = []; let last = null, sum = 0;
    for (let i = 0; i <= N; i++) {
      f.seek(end * i / N); const now = []; for (let v = 0; v < f.body.data.count; v += 61) now.push(cam.to(f.body.vertex(v)));
      if (last) sum += now.reduce((s, p, k) => s + Math.hypot(p[0] - last[k][0], p[1] - last[k][1]), 0) / now.length;
      last = now; at.push(sum); boxes.push(boxOf(o, i < N ? 13 : 3));
    }
    const time = (share) => { const goal = share * sum; let i = 1; while (i < N && at[i] < goal) i++; const a = at[i - 1], b = at[i]; return end * (i - 1 + (b > a ? Math.min(1, (goal - a) / (b - a)) : 1)) / N; };
    return { time, travel: sum / 240, all: around(boxes), last: boxes.at(-1) };
  });
  ways.set(move, way); return way;
}

/**
 * Draws the trace into the box [x, y, w, h]. Time runs across the body's long side: whoever lies or kneels comes down the card, whoever
 * stands comes from the left. The last figure is whole and full; the first ones may run over `over` = [left, top] pixels beyond the box.
 */
export async function drawTrace(ctx, move, [x, y, w, h], { over, ghost, full }) {
  const { all, last, time } = await wayOf(move), aw = all[2] - all[0], ah = all[3] - all[1], lw = last[2] - last[0], lh = last[3] - last[1];
  const down = Math.min(w / aw, h * .72 / lh), right = Math.min(h / ah, w * .68 / lw), falls = ah < aw * 1.4 && down > right, side = Math.round(falls ? down : right);
  const run = falls ? h + over[1] - lh * side : Math.min(w + over[0] - lw * side, side * ah * .95), n = Math.max(7, Math.min(14, Math.round(run / 62) + 1));
  const left = falls ? x + w / 2 - (all[0] + all[2]) / 2 * side : x + (w + lw * side + Math.min(run, w - lw * side)) / 2 - last[2] * side, top = falls ? y + h - last[3] * side : y + h - all[3] * side;
  await withFigure(dataOf(move), side, ({ f, canvas }) => {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), back = (1 - u) * run;
      f.set({ look: i < n - 1 ? ghost : full }); f.seek(time(u));
      ctx.globalAlpha = i < n - 1 ? .1 + .5 * u ** 1.6 : 1;
      ctx.drawImage(canvas, Math.round(left - (falls ? 0 : back)), Math.round(top - (falls ? back : 0)));
    }
    ctx.globalAlpha = 1;
  });
}
/** The pose of a movement for one day of the month, two faint moments of the way behind it. */
async function still(move, w, h) {
  const { last: [x0, y0, x1, y1], time } = await wayOf(move), side = Math.round(Math.min(w / (x1 - x0), h / (y1 - y0))), out = Object.assign(document.createElement('canvas'), { width: side, height: side }), ctx = out.getContext('2d');
  await withFigure(dataOf(move), side, ({ f, canvas }) => {
    for (const [u, a] of [[0, .2], [.5, .34], [1, 1]]) { f.set({ look: u < 1 ? traceLook(LOOKS.light, LOOKS.light.bone) : LOOKS.light }); f.seek(time(u)); ctx.globalAlpha = a; ctx.drawImage(canvas, 0, 0); }
  });
  return { canvas: out, at: [(x0 + x1) / 2 * side, (y0 + y1) / 2 * side] };
}

// ---- words, always set by measuring them ----
const TITLE = 680, TEXT = 520, NAME = 700, SMALL = 34, LEAD = 46;
const font = (px, weight) => `${weight} ${px}px "Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
function type(ctx, px, weight, color, align = 'left') { ctx.font = font(px, weight); ctx.letterSpacing = `${(px > 60 ? -.045 : -.015) * px}px`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; }
const widthOf = (ctx, text) => ctx.measureText(text).width;
/** Breaks between words into as few lines as fit, and then makes the longest of them as short as it can be. A Korean word of one syllable goes with the next one: 선 모습을, 재 봤어요. */
function lines(ctx, text, width, least = 1) {
  const words = text.replace(/(^| )([가-힣]) /g, '$1$2\u00a0').split(' ');
  const fill = (max) => { const out = []; let line = ''; for (const w of words) { const next = line ? `${line} ${w}` : w; if (line && widthOf(ctx, next) > max) { out.push(line); line = w; } else line = next; } out.push(line); return out; };
  const n = Math.min(words.length, Math.max(least, fill(width).length)); let lo = 0, hi = width;
  while (hi - lo > 2) { const mid = (lo + hi) / 2; if (fill(mid).length <= n) hi = mid; else lo = mid; }
  return fill(hi);
}
/** The largest size, at most `from`, at which the text fits a width in at most `count` lines and `tall` pixels: [size, its lines]. */
function sizeFor(ctx, text, width, { count, from, tall = Infinity }) {
  for (let px = from; ; px -= 2) {
    type(ctx, px, TITLE, '#000');
    for (let n = 1; n <= count; n++) { const l = lines(ctx, text, width, n); if (l.length <= n && l.length * px * 1.12 <= tall && l.every((s) => widthOf(ctx, s) <= width)) return [px, l]; }
    if (px <= 48) return [px, lines(ctx, text, width, count)];
  }
}
/** What people wrote themselves may be longer than its place. */
function cut(ctx, text, max) { if (widthOf(ctx, text) <= max) return text; let s = [...text]; while (s.length && widthOf(ctx, `${s.join('')}…`) > max) s = s.slice(0, -1); return `${s.join('').trimEnd()}…`; }

/** The mark, the name and, when there is one, the handle, from x to the right. Returns the width; without `ink` it only measures. */
function drawFoot(ctx, foot, x, y, ink) {
  type(ctx, SMALL, NAME, ink ?? '#000'); const name = widthOf(ctx, foot.name), mark = 32;
  if (ink) { ctx.fillText(foot.name, x + mark, y); new Plumb().draw(ctx, { x: x + 9, floor: y + 9, unit: 6.4, color: ink, width: 3, top: y - 38 }); }
  type(ctx, SMALL, TEXT, ink ?? '#000'); if (!foot.handle) return mark + name;
  const handle = cut(ctx, foot.handle, 520); if (ink) ctx.fillText(handle, x + mark + name + 18, y);
  return mark + name + 18 + widthOf(ctx, handle);
}
/**
 * The small words in columns as wide as what they say, and the foot at the end of their last line, or on a line of its own when that is
 * taken. Everything ends at `bottom`. Returns the first baseline.
 */
function drawColumns(ctx, columns, foot, bottom, ink) {
  type(ctx, SMALL, TEXT, ink); const full = columns.filter((c) => c.length), rows = Math.max(1, ...full.map((c) => c.length)), gap = 56;
  const wide = full.map((c) => Math.max(...c.map((s) => widthOf(ctx, s)))); // too much for the card: the widest column gives way
  for (let over = wide.reduce((a, b) => a + b, (full.length - 1) * gap) - (W - 2 * EDGE); over > 0; over -= 10) wide[wide.indexOf(Math.max(...wide))] -= 10;
  const xs = wide.map((_, k) => EDGE + wide.slice(0, k).reduce((a, b) => a + b + gap, 0)), said = full.map((c, k) => c.map((s) => cut(ctx, s, wide[k] + 1)));
  const taken = Math.max(0, ...said.flatMap((c, k) => c.slice(Math.max(0, rows - 2)).map((s) => xs[k] + widthOf(ctx, s))));
  const at = W - EDGE - drawFoot(ctx, foot, 0, 0), own = at < taken + 48, first = bottom - 8 - (rows - 1) * LEAD - (own ? LEAD + 30 : 0);
  type(ctx, SMALL, TEXT, ink); said.forEach((c, k) => c.forEach((s, i) => ctx.fillText(s, xs[k], first + i * LEAD)));
  drawFoot(ctx, foot, own ? EDGE : at, bottom - 8, ink); return first;
}

// ---- the cards ----
async function drawDone(ctx, m, { H, top, bottom, look }) {
  const dark = look === 'dark', t = TOKENS[look], ink = dark ? t.ink : PAPER;
  ctx.fillStyle = groundOf(m, look); ctx.fillRect(0, 0, W, H);
  const first = drawColumns(ctx, [m.facts, m.list, [m.who, m.place].filter(Boolean)], m.foot, bottom, ink);
  // the title with the minutes at the end of its last line: in two lines when little else is said, a comma ending the first, and in one when the words below need the room
  const big = m.big ? `${m.big.value}${m.lang === 'ko' ? '' : ' '}${m.big.unit}` : '', count = bottom - first > 160 ? 1 : 2, said = m.title.split(/(?<=,) /); let px = 114, l;
  do { px -= 2; type(ctx, px, TITLE, ink); const free = W - 2 * EDGE - (big ? widthOf(ctx, big) + px * .5 : 0); l = said.length === count ? said : lines(ctx, m.title, free, count); if (l.length <= count && l.every((s, i) => widthOf(ctx, s) <= (i < l.length - 1 ? W - 2 * EDGE : free))) break; } while (px > 48);
  const lead = Math.round(px * 1.1), base = first - SMALL - 40;
  type(ctx, px, TITLE, ink); l.forEach((s, i) => ctx.fillText(s, EDGE - px * .05, base - (l.length - 1 - i) * lead));
  if (big) { type(ctx, px, TITLE, ink, 'right'); ctx.fillText(big, W - EDGE, base); }
  const end = base - (l.length - 1) * lead - px * .8 - 48, full = LOOKS[look];
  const ghost = dark ? traceLook(full, linear(m.color === null ? t.accent : TRACE[m.color])) : traceLook(full, full.bone);
  await drawTrace(ctx, m.move, [40, top, W - 80, end - top], { over: [60, top], ghost, full });
}

const GAP = 5, SIDE = 34; // between the frames of the sheet; what a profile grid cuts off on each side: the frames run through it, the figures do not
async function drawMonth(ctx, m, { H, top, bottom, look }) {
  const t = TOKENS[look], { days, blanks } = m.month, rows = Math.ceil((blanks + days.length) / 7), feed = top === SAFE.feed[0];
  ctx.fillStyle = t.ground; ctx.fillRect(0, 0, W, H);
  const first = drawColumns(ctx, [[m.streak?.text, ...m.facts].filter(Boolean), [m.who, m.place].filter(Boolean)], m.foot, bottom, t.ink);
  const [px, [title]] = sizeFor(ctx, m.title, W - 2 * EDGE, { count: 1, from: 112 }), base = first - SMALL - 40; type(ctx, px, TITLE, t.ink); ctx.fillText(title, EDGE - px * .05, base);
  const from = feed ? 0 : top, end = base - px * .8 - 52, cw = (W - 2 * SIDE) / 7, ch = Math.min(236, (end - from) / rows), y0 = feed ? 0 : end - ch * rows, made = new Map();
  for (const d of days) {
    const k = blanks + d.n - 1, col = k % 7, row = Math.floor(k / 7), mid = SIDE + (col + .5) * cw - GAP / 2;
    const x = col ? Math.round(SIDE + col * cw) : 0, y = Math.round(y0 + row * ch), w = (col < 6 ? Math.round(SIDE + (col + 1) * cw) - GAP : W) - x, h = Math.round(y0 + (row + 1) * ch) - y - GAP;
    if (!d.done) { type(ctx, SMALL, TEXT, t.quiet, 'center'); ctx.fillText(d.n, mid, y + h / 2 + 12); continue; }
    ctx.fillStyle = d.color === null ? TOKENS.light.accent : FIELD[d.color]; ctx.fillRect(x, y, w, h);
    if (!made.has(d.move)) made.set(d.move, await still(d.move, cw - 18, ch - 26));
    const s = made.get(d.move); ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(s.canvas, Math.round(mid - s.at[0]), Math.round(y + h / 2 - s.at[1])); ctx.restore();
  }
}

/** Joints whose middle is the height of a part, and how many metres above them it is. */
const PART = { head: ['head', 'head', .055], shoulders: ['upperarm_L', 'upperarm_R', 0], hips: ['thigh_L', 'thigh_R', .045] };
async function drawMeasure(ctx, m, { H, top, bottom, look }) {
  // On a story the feet stand lower than the last word: the body gets larger, and nothing is lost if a button covers them.
  const t = TOKENS[look], story = H > SIZES.feed[1], floor = story ? bottom + 150 : bottom - 4, X = 318, col = story ? 618 : 596, width = W - EDGE - col, side = Math.round((floor - top) / .94);
  ctx.fillStyle = t.ground; ctx.fillRect(0, 0, W, H);
  const heights = await withFigure({ ...dataOf('tall_stand'), view: { az: 180, el: 3 } }, side, (o) => {
    const { f, canvas } = o, base = LOOKS[look], on = (p) => o.cam.to(p); f.set({ look: { ...base, shorts: shade(base.top, .72) } }); f.seek(0);
    const y = floor - boxOf(o, 3)[3] * canvas.height; ctx.drawImage(canvas, Math.round(X - on([0, 0, 0])[0]), Math.round(y));
    return Object.fromEntries(Object.entries(PART).map(([id, [a, b, up]]) => [id, y + [a, b].reduce((s, j) => { const p = f.body.pos(j); return s + on([p[0], p[1] + up, p[2]])[1] / 2; }, 0)]));
  });
  new Plumb().draw(ctx, { x: X, floor: floor + 34, unit: 24, color: t.accent, width: 9 });
  let low = top;
  for (const v of m.values) {
    const y = heights[v.part]; type(ctx, 42, 640, t.ink); // only words: a dot on the line would say that the part stands on it
    ctx.fillText(cut(ctx, `${v.name} ${v.now}`, width), col, y + 15); low = y + 25;
    if (v.first) { type(ctx, SMALL, TEXT, t.quiet); ctx.fillText(cut(ctx, v.first, width), col, y + 62); low = y + 72; }
  }
  // the words from the bottom up, beside the legs
  let y = bottom - 8; const up = (rows, most, weight, color, gap) => { type(ctx, most, weight, color); const px = Math.max(32, Math.min(most, most * width / Math.max(1, ...rows.map((s) => widthOf(ctx, s))))); type(ctx, px, weight, color); for (const s of [...rows].reverse()) { ctx.fillText(cut(ctx, s, width), col, y); y -= Math.round(px * 1.36); } if (rows.length) y -= gap; };
  if (drawFoot(ctx, m.foot, 0, 0) <= width) { drawFoot(ctx, m.foot, col, y, t.ink); y -= LEAD + 26; } else { up([m.foot.handle], SMALL, TEXT, t.ink, 0); drawFoot(ctx, { name: m.foot.name }, col, y, t.ink); y -= LEAD + 26; }
  if (m.note) { type(ctx, 32, TEXT, t.quiet); up(lines(ctx, m.note, width), 32, TEXT, t.quiet, 22); }
  up([...m.facts, [m.who, m.place].filter(Boolean).join(', ')].filter(Boolean), 40, TEXT, t.ink, 10);
  const [px, l] = sizeFor(ctx, m.title, width, { count: 3, from: 150, tall: y - low - 60 }); y -= px * .1;
  type(ctx, px, TITLE, t.ink); [...l].reverse().forEach((s, i) => ctx.fillText(s, col - px * .05, y - i * px * 1.12));
}
