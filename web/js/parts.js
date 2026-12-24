// Pieces that more than one screen uses.
import { t } from '../../shared/i18n.mjs';
import { api } from './api.js';
import { placeFigure } from './film.js';
import { icon } from './icons.js';
import { keyTime, showFigure } from '../figure/index.mjs';
import { el } from './lib.js';

/** A line with stops and a bob to drag. values: [value, word]; works with the keyboard like any slider. */
export function dial({ values, value, label, onpick, oninput = null }) {
  const n = values.length - 1, at = (i) => `${(i / n) * 100}%`, start = Math.max(0, values.findIndex(([v]) => v === value));
  const words = values.map(([, word], i) => el('span.word', { text: word, style: { left: at(i) } })), bob = el('span.bob');
  const input = el('input', { type: 'range', min: 0, max: n, step: 1, value: start, 'aria-label': label });
  const paint = () => { const i = Number(input.value); bob.style.left = at(i); words.forEach((w, k) => w.toggleAttribute('data-on', k === i)); input.setAttribute('aria-valuetext', String(values[i][1])); };
  input.addEventListener('input', () => { paint(); oninput?.(values[Number(input.value)][0]); });
  input.addEventListener('change', () => onpick?.(values[Number(input.value)][0]));
  paint();
  return el('div.dial', {}, el('span.track'), values.map((_, i) => el('span.stop', { style: { left: at(i) } })), input, bob, words);
}

/** A small still picture of a movement that plays while the pointer or the focus is on `host`. */
export function thumb(move, { host = null, trace = true, pad = [.05, .06, .05, .07], ...options } = {}) {
  const canvas = el('canvas', { 'aria-hidden': 'true' }); let figure = null, gone = false;
  const ready = showFigureWhenSized(canvas, { move, trace, pad, ...options }).then((f) => { if (gone || !f) { f?.free(); return; } figure = f; f.seek(keyTime(f.move)); });
  const play = () => { if (!figure) return; figure.set({ trace: false }); figure.seek(0); figure.play(); }, rest = () => { if (!figure) return; figure.pause(); figure.set({ trace }); figure.seek(keyTime(figure.move)); };
  if (host) { host.addEventListener('pointerenter', play); host.addEventListener('pointerleave', rest); host.addEventListener('focus', () => host.matches(':focus-visible') && play()); host.addEventListener('blur', rest); }
  return { canvas, ready, free() { gone = true; figure?.free(); }, get figure() { return figure; } };
}

/** The figure that stands for a movement: its own, or for one of the person's own a quiet one in the same place. */
export const figureOf = (e) => (e?.own ? placeFigure(e.place) : e?.id ?? 'tall_stand');
/** The small picture of any movement: the figure that does it, or for one of the person's own the still of its video, else the quiet figure with a sign that a video plays. Returns { node, ready, free }. */
export function moveThumb(e, options = {}) {
  if (!e?.own) { const pic = thumb(e?.id ?? 'tall_stand', options); return { node: pic.canvas, ready: pic.ready, free: pic.free }; }
  const box = el('span.own-pic'); let pic = null, gone = false;
  const figure = () => { if (gone) return null; pic = thumb(figureOf(e), { ...options, host: null, trace: false, ...(e.place === 'mat' && { pad: [.02, .2, .02, .07] }) }); box.replaceChildren(pic.canvas, ...(e.source ? [icon('play', 16)] : [])); return pic.ready; };
  const ready = e.source?.kind !== 'file' ? figure() : new Promise((done) => { const img = el('img', { alt: '', onload: done, onerror: () => done(figure()), src: `${api.moveFile(e.id, 'picture')}?${e.source.bytes}-${e.source.start ?? 0}-${e.source.end ?? ''}` }); box.append(img); });
  return { node: box, ready, free() { gone = true; pic?.free(); } };
}

/** showFigure measures its canvas, so it waits until the canvas is on the page and has a size. No canvas and no 3D on this computer: null. */
export async function showFigureWhenSized(canvas, options) {
  for (let i = 0; i < 40 && !canvas.clientWidth; i++) await new Promise((r) => requestAnimationFrame(r));
  return canvas.isConnected ? showFigure(canvas, options).catch((e) => { if (e.message === 'no WebGL2') return null; throw e; }) : null;
}

/** One question with a few large answers. Resolves with nothing; calls pick(value). */
export const choices = (list, pick) => el('div.choices', {}, list.map(([value, text]) => el('button.btn', { type: 'button', onclick: () => pick(value) }, text)));

/** A screen whose records did not come: what happened, when the app has words for it, and one button. */
export const failed = (ctx, e) => el('section.trouble', { role: 'alert' }, el('h1', { text: t`불러오지 못했어요` }), e?.code || e?.status ? el('p', { text: e.message }) : null, el('button.btn.ink', { type: 'button', onclick: () => ctx.navigate(ctx.route.hash, true) }, t`다시 해 보기`));

/** The body beside words that have nothing to show yet. Returns the canvas and its cleanup. */
export function standIn(data) {
  const canvas = el('canvas.stand-in', { 'aria-hidden': 'true' }); let figure = null, gone = false;
  void showFigureWhenSized(canvas, { move: data, pad: [.04, .12, .04, .1], line: true, focus: [] }).then((f) => { if (gone) f?.free(); else { figure = f; f?.play(); } });
  return { canvas, free() { gone = true; figure?.free(); } };
}
