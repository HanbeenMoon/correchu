// What the pages of a person's own movements share: a video in its frame, the line under it, the figure of a place, and taking in what is dropped or pasted.
import { t } from '../../shared/i18n.mjs';
import { pageOf, readLink, siteName } from '../../shared/source.mjs';
import { MOVES } from '../figure/moves/index.mjs';
import { icon } from './icons.js';
import { clock, el } from './lib.js';
import { askYoutube, createPlayer, linkCard, TROUBLE } from './player.js';

export const howLong = (s) => (s < 60 ? t`${s}초` : s % 60 ? t`${Math.floor(s / 60)}분 ${s % 60}초` : t`${s / 60}분`);

// ---- names ----------------------------------------------------------------------------------------------------------
/** Names a camera or a messenger gives: they say nothing, so the person is asked instead. */
const EMPTY = /^((img|vid|mov|dsc|pxl|mvi|gopr|video|movie|clip|untitled|download|kakaotalk|screen ?recording|동영상|영상|화면 ?기록|제목 ?없음)?[\s\d().:~-]*(copy|edited|hdr|복사본|am|pm|오전|오후|at)?[\s\d().:~-]*)$/i;
/** A name for the movement from the title of a video or the name of a file: without tags, signs and the name of the channel, at most `max` long. */
export function cleanName(text, { file = false, max = 40 } = {}) {
  let s = String(text ?? ''); if (file) s = s.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').replace(/(\S)-(?=\S)/g, '$1 ');
  s = s.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/#[^\s#]+/g, ' ').replace(/[\p{Extended_Pictographic}\u{fe0f}\u{200d}\u{1f3fb}-\u{1f3ff}]/gu, ' ').replace(/[[(【][^\])】]{0,60}[\])】]/g, (m) => (file ? m : ' ')).replace(/\s+/g, ' ').trim();
  const first = s.split(/\s[|｜•·/]\s|[|｜]/).map((x) => x.trim()).find((x) => x.length > 2) ?? s; s = first.replace(/^[\s\-–|,.]+|[\s\-–|,.]+$/g, '');
  if (file && EMPTY.test(s)) return '';
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1).replace(/\s+\S*$/, ''); return (cut.length > max / 2 && cut.length <= max ? cut : [...s].reduce((a, c) => (a.length + c.length <= max ? a + c : a), '')).trim();
}

// ---- a figure where no picture is -----------------------------------------------------------------------------------
const PLACES = { stand: ['stand', [], { az: 26, el: 6 }], sit: ['sit', ['stool'], { az: 34, el: 10 }], mat: null }; // whoever lies needs the floor under the back, and one of the app's movements begins just so
/** Somebody who stands, sits or lies there and does nothing yet: which movement it is, only the person knows. */
export const placeFigure = (place) => { if (place === 'mat') { const { poses, steps, ...more } = MOVES.glute_bridge; return { ...more, poses, steps: [{ to: steps[0].to }], view: { az: 62, el: 14 }, focus: [], wrong: undefined }; } const [from, things, view] = PLACES[place] ?? PLACES.stand; return { poses: { still: { from } }, steps: [{ to: 'still' }], things, view, focus: [] }; };

// ---- a video in its frame -------------------------------------------------------------------------------------------
/**
 * Shows the video of a movement in host, or what stands in its place: the question before the first one of YouTube, the way to the original, or why it does not play.
 * file: the address of an own video. roam: see player.js. auto: plays at once. onChange(now) hears of the player. Returns { player, playing, toggle, free }.
 */
export function showFilm(host, source, { ctx, file = null, roam = false, auto = true, onChange = () => {} }) {
  let player = null, gone = false; const open = (url) => ctx.openLink(url);
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const put = (node) => { host.classList.add('pl-instead'); host.style.removeProperty('--ratio'); host.replaceChildren(node); };
  function broken(trouble) {
    player?.free(); player = null; const page = pageOf(source);
    put(el('div.pl-ask', { role: 'alert' }, icon('wrong', 32), el('strong', { text: t(TROUBLE[trouble]) }), el('div.row', {}, trouble === 'offline' ? el('button.btn', { type: 'button', onclick: start }, t`다시 해 보기`) : null, page ? el('button.btn', { type: 'button', onclick: () => open(page) }, t`유튜브에서 보기`) : null)));
  }
  function start() {
    host.classList.remove('pl-instead'); host.replaceChildren(); host.style.setProperty('--ratio', String(source.tall ? 9 / 16 : 16 / 9));
    player = createPlayer(host, source, { file, roam, onChange(now) {
      if (gone) return; if (now.ratio) host.style.setProperty('--ratio', String(Math.max(.5, Math.min(2.4, now.ratio))));
      if (now.trouble) { const why = now.trouble; queueMicrotask(() => { if (!gone && player) broken(why); }); } onChange(now);
    } });
    if (auto && !still()) player.play();
  }
  host.classList.add('pl'); if (source.kind === 'file') host.addEventListener('click', () => api.toggle());
  if (source.kind === 'link') put(linkCard(source, { site: t(siteName(source)), open }));
  else if (source.kind === 'youtube' && ctx.config.youtube !== true) put(askYoutube(source, { yes: () => { void ctx.setConfig({ youtube: true }); start(); }, open }));
  else start();
  const api = {
    get player() { return player; }, get playing() { return ['playing', 'loading'].includes(player?.now.state); },
    toggle() { if (!player) return; if (player.now.state === 'playing') player.pause(); else player.play(); },
    free() { gone = true; player?.free(); player = null; },
  };
  return api;
}

/**
 * The line under a video: play, the moment that plays, and the part that belongs to the movement. part: { start, end }.
 * edit(part): given, the edges can be dragged and the whole video is on the line; otherwise only the part is.
 */
export function filmLine(film, { part, edit = null }) {
  let alive = true, held = null, last = 0, muted = true, wide = null; const sec = (v) => Math.round(v * 10) / 10;
  const play = el('button.icon-btn.move-play', { type: 'button', onclick: () => film.toggle() }), sound = el('button.icon-btn.film-sound', { type: 'button', onclick: () => { muted = !muted; film.player?.mute(muted); paintSound(); } });
  const bob = el('span.bob'), lit = el('span.film-part'), range = el('input', { type: 'range', min: 0, step: .5, 'aria-label': t`영상의 순간`, oninput: () => film.player?.seek(from() + Number(range.value)) });
  const edge = (name, label) => el(`span.film-edge.film-${name}`, { role: 'slider', tabindex: 0, 'aria-label': label, onkeydown: (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (!step) return; e.preventDefault(); e.stopPropagation(); set(name, value(name) + step * (e.shiftKey ? .1 : 1)); show(name);
  } });
  const edges = edit ? { start: edge('start', t`여기부터`), end: edge('end', t`여기까지`) } : {};
  const line = el('div.dial.film-line', {}, el('span.track'), lit, range, bob, Object.values(edges)), time = el('span.film-time');
  const total = () => film.player?.now.duration ?? null, end = () => Math.min(part.end ?? Infinity, total() ?? Infinity), from = () => (edit ? 0 : part.start ?? 0), long = () => (edit ? total() : end() - from());
  const value = (name) => (name === 'start' ? part.start ?? 0 : end());
  function set(name, to) {
    const all = total(); if (!all) return;
    if (name === 'start') part.start = sec(Math.max(0, Math.min(to, end() - 1)));
    else { const e = sec(Math.max((part.start ?? 0) + 1, Math.min(all, to))); part.end = e >= all - .2 ? null : e; }
    film.player.part(part); edit(part);
  }
  /** The moment an edge stands at, so that one sees what it cuts. */
  const show = (name) => { const s = value(name); film.player?.seek(name === 'end' ? Math.max(0, s - .1) : s); };
  const at = (e) => { const b = line.getBoundingClientRect(); return from() + Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (long() ?? 0); };
  let was = false, sent = 0; const drag = (e) => { const s = at(e), n = performance.now(); if (held === 'bob') { if (n - sent > 90) { sent = n; film.player.seek(s); } } else { set(held, s); if (n - sent > 90) { sent = n; show(held); } } };
  line.addEventListener('pointerdown', (e) => { if (!film.player || !long() || !Number.isFinite(long())) return; e.preventDefault(); held = Object.keys(edges).find((k) => edges[k].contains(e.target)) ?? 'bob'; if (held !== 'bob') edges[held].focus({ preventScroll: true }); line.setPointerCapture(e.pointerId); was = film.playing; film.player.pause(); sent = 0; drag(e); });
  line.addEventListener('pointermove', (e) => { if (held && film.player) drag(e); });
  line.addEventListener('lostpointercapture', () => { const h = held; held = null; if (!film.player || !h) return; if (h === 'bob') { if (was) film.player.play(); } else if (h === 'end') { film.player.seek(Math.max(part.start ?? 0, end() - 2)); film.player.play(); } else film.player.restart(); });
  function paintSound() { sound.replaceChildren(icon(muted ? 'mute' : 'sound')); sound.setAttribute('aria-label', muted ? t`영상 소리 켜기` : t`영상 소리 끄기`); sound.title = sound.getAttribute('aria-label'); }
  function paint() {
    if (!alive) return; requestAnimationFrame(paint);
    const on = film.player?.now.state === 'playing', word = on ? t`영상 멈추기` : t`영상 틀기`; if (play.getAttribute('aria-label') !== word) { play.replaceChildren(icon(on ? 'pause' : 'play', 24)); play.setAttribute('aria-label', word); }
    const ready = Boolean(film.player && long() > 0 && Number.isFinite(long())); if (ready !== wide) { wide = ready; box.toggleAttribute('data-ready', ready); } if (!ready) return;
    const now = Math.max(0, film.player.time() - from()), x = (s) => `${Math.max(0, Math.min(100, (s / long()) * 100))}%`; bob.style.left = x(now);
    if (edit) { lit.style.left = x(part.start ?? 0); lit.style.right = `${100 - Math.min(100, (end() / long()) * 100)}%`; for (const [k, n] of Object.entries(edges)) { n.style.left = x(value(k)); if (n.getAttribute('aria-valuenow') !== String(value(k))) for (const [a, v] of [['aria-valuemin', 0], ['aria-valuemax', Math.round(long())], ['aria-valuenow', value(k)], ['aria-valuetext', clock(value(k))]]) n.setAttribute(a, v); } }
    if (Math.abs(now - last) > .2 || !time.textContent) { last = now; range.max = long(); range.value = now; range.setAttribute('aria-valuetext', clock(now)); time.textContent = `${clock(now)} / ${clock(long())}`; }
  }
  const box = el('div.film-tools', {}, play, line, time, sound); paintSound(); paint();
  return {
    box, /** "From here", "to here": the moment that plays. false when nothing would be left between them. */
    mark(name) { if (!film.player || !total()) return false; const s = film.player.time(); if (name === 'end' && s < (part.start ?? 0) + 1) return false; if (name === 'start' && s > end() - 1) { if (s > total() - 1) return false; part.end = null; } set(name, s); if (name === 'end') film.player.restart(); return true; },
    whole() { part.start = 0; part.end = null; film.player?.part(part); edit(part); film.player?.restart(); },
    free() { alive = false; },
  };
}

// ---- what is dropped or pasted --------------------------------------------------------------------------------------
const isFilm = (f) => /^video\//.test(f.type) || (!f.type && /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(f.name));
/** A video or a link that is dropped or pasted anywhere on the page. take({ file } or { link }). Returns the way to stop listening. */
export function catchFilms({ take, toast, over = () => {} }) {
  let sheet = null, depth = 0;
  const cover = (on) => { if (on === Boolean(sheet)) return; if (on) { sheet = el('div.film-drop', {}, el('strong', { text: t`여기에 놓으세요` })); document.body.append(sheet); } else { sheet.remove(); sheet = null; depth = 0; } over(on); };
  const files = (d) => { const list = [...d?.files ?? []], f = list.find(isFilm); if (f) { if (list.filter(isFilm).length > 1) toast(t`영상은 한 번에 하나씩 넣어요. 첫 번째만 넣을게요.`); take({ file: f }); return true; } if (list.length) { toast(t`영상 파일이 아니에요. 영상이나 영상 링크를 넣어 주세요.`, 'warn'); return true; } return false; };
  const text = (s) => { const link = readLink(s); if (link) take({ link }); return Boolean(link); };
  const fits = (e) => [...e.dataTransfer?.types ?? []].some((x) => ['Files', 'text/uri-list', 'text/plain'].includes(x)) && !document.querySelector('dialog[open]');
  const on = {
    dragenter(e) { if (!fits(e)) return; e.preventDefault(); depth++; cover(true); }, dragover(e) { if (!fits(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }, dragleave() { if (sheet && --depth <= 0) cover(false); },
    drop(e) { if (!fits(e)) return; e.preventDefault(); cover(false); const d = e.dataTransfer; if (!files(d) && !text(d.getData('text/uri-list')) && !text(d.getData('text/plain'))) toast(t`영상 파일이 아니에요. 영상이나 영상 링크를 넣어 주세요.`, 'warn'); },
    paste(e) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return; if (files(e.clipboardData) || text(e.clipboardData.getData('text/plain'))) e.preventDefault(); },
  };
  for (const [k, fn] of Object.entries(on)) document.addEventListener(k, fn);
  return () => { cover(false); for (const [k, fn] of Object.entries(on)) document.removeEventListener(k, fn); };
}

// ---- a still picture ------------------------------------------------------------------------------------------------
/** One moment of a video as a JPEG, at most 640 px wide or high, or null when it does not come. src: an address of the page itself or a blob. */
export async function stillOf(src, at) {
  const video = el('video', { preload: 'auto', playsinline: true }); video.muted = true;
  const heard = (name, start) => new Promise((ok, no) => { const timer = setTimeout(() => no(new Error(name)), 6000); video.addEventListener(name, () => { clearTimeout(timer); ok(); }, { once: true }); video.addEventListener('error', () => { clearTimeout(timer); no(new Error('video')); }, { once: true }); start(); });
  try {
    await heard('loadeddata', () => { video.src = src; }); await heard('seeked', () => { video.currentTime = at; });
    const k = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight)), c = Object.assign(document.createElement('canvas'), { width: Math.round(video.videoWidth * k), height: Math.round(video.videoHeight * k) });
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); return await new Promise((r) => c.toBlob(r, 'image/jpeg', .84));
  } catch { return null; } finally { video.removeAttribute('src'); video.load(); }
}
