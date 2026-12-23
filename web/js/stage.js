// The screen while somebody stands in front of it: their own outline on the floor of the app, the figure that shows the movement, one large word,
// and a ring that fills. Everything important can be read from three metres; the rest is said aloud.
import { t } from '../../shared/i18n.mjs';
import { icon } from './icons.js';
import { el } from './lib.js';
import { createOverlay } from './overlay.js';
import { showFigureWhenSized } from './parts.js';

const NS = 'http://www.w3.org/2000/svg', R = 44, svg = (tag, props) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); return n; };

/** A ring in parts. of: how many; done: how many are full, a fraction fills the next one in part. */
function createRing() {
  const node = svg('svg', { viewBox: '0 0 100 100', class: 'st-ring', 'aria-hidden': 'true' }), back = svg('g', { class: 'back' }), front = svg('g', { class: 'front' }); let parts = 0;
  node.append(back, front);
  const arc = () => svg('circle', { cx: 50, cy: 50, r: R, pathLength: 360, transform: 'rotate(-90 50 50)' });
  return {
    node,
    set(of, done) {
      const n = Math.max(1, Math.min(40, of)), gap = n > 1 ? Math.min(7, 100 / n) : 0, span = 360 / n - gap;
      if (parts !== n) {
        parts = n; back.replaceChildren(); front.replaceChildren();
        for (let i = 0; i < n; i++) for (const g of [back, front]) { const c = arc(); c.style.strokeDashoffset = String(-(i * 360) / n - gap / 2); g.append(c); }
        for (const c of back.children) c.style.strokeDasharray = `${n > 1 ? span : 360} 360`;
      }
      [...front.children].forEach((c, i) => { const k = Math.max(0, Math.min(1, done - i)); c.style.strokeDasharray = `${k * (n > 1 ? span : 360)} 720`; c.style.opacity = k > 0 ? 1 : 0; });
    },
  };
}

/** mirror: gets the words and the movement of the moment, { title, big, text, move }, for a phone in the hand. */
export function createStage(root, { control, video: withVideo = false, mirror = null }) {
  const you = el('canvas.st-you', { 'aria-hidden': 'true' }), show = el('canvas.st-guide', { 'aria-hidden': 'true' }), ring = createRing();
  const title = el('h1.st-title'), num = el('b.st-num', { 'aria-hidden': 'true' }), big = el('p.st-big'), word = el('p.st-word', { 'aria-hidden': 'true' }), held = el('p.st-word.st-held', { text: t`잠깐 멈춤` }), sub = el('p.st-sub');
  const hint = el('p.st-hint', { role: 'status', 'aria-live': 'polite' }), cue = el('p.st-cue', { role: 'status', 'aria-live': 'assertive', hidden: true }), meters = el('div.st-meters'), clock = el('div.st-clock', { hidden: true }, ring.node, num);
  const press = (type) => (e) => { if (e.detail) e.currentTarget.blur(); control.press(type); }, key = (name, pic, type) => el('button.icon-btn', { type: 'button', 'data-key': type, onclick: press(type) }, icon(pic), el('span', { text: name }));
  const nextBtn = el('button.btn.main.big', { type: 'button', hidden: true, onclick: press('next') }), onBtn = el('button.btn.main.big.st-on', { type: 'button', onclick: press('pause') }, t`계속하기`), pauseBtn = key('', 'pause', 'pause'), redoBtn = key(t`다시`, 'again', 'redo'), skipBtn = key('', 'skip', 'skip');
  const keys = el('div.st-keys', {}, pauseBtn, redoBtn, skipBtn, key(t`아파요`, 'chat', 'pain'), key(t`끝내기`, 'stop', 'stopask')), progress = el('ol.st-progress', { 'aria-label': t`순서` });
  const node = el('section.stage', { 'data-view': 'front', 'data-mode': 'you' }, you, show, el('div.st-words', {}, title, clock, el('div.st-far', {}, big, word, cue, held), sub, meters, hint, nextBtn, onBtn), keys, progress);
  root.replaceChildren(node);

  const overlay = createOverlay(you);
  let tracker = null, off = null, opts = {}, boxes = [], figure = null, loading = null, spec = null, free = false, timer = null, count = null, laps = null, tick = null, frame = null, cueNow = null, cueEnd = 0, idle = 0, until = null, waits = false, telling = null, told = '', last = [];

  // ---- the person ----
  function size() { const r = Math.min(1.5, devicePixelRatio || 1), w = Math.round(node.clientWidth * r), h = Math.round(node.clientHeight * r); if (you.width !== w || you.height !== h) { you.width = w; you.height = h; if (frame) paint(); } }
  const watch = new ResizeObserver(size); watch.observe(node);
  function paint() {
    const W = you.width, H = you.height, both = node.dataset.mode === 'both';
    overlay.draw(frame, { ...opts, boxes, cue: cueNow, video: withVideo ? tracker?.video : null, place: { x: W * (both ? .56 : .64), floor: H * .87, tall: H * .76 } });
  }

  // ---- the ring and the word ----
  function read() {
    const m = big.textContent.match(/^(.*?)\s*(\d+) \/ (\d+)\s*(.*)$/);
    count = m ? { n: Number(m[2]), of: Number(m[3]) } : null; word.textContent = m ? [m[1], m[4]].filter(Boolean).join(' ') : big.textContent; wheel(); fit();
  }
  function wheel() {
    const part = timer ? 1 - timer.left / Math.max(.1, timer.total) : 0; clock.hidden = tick === null && !timer && !count && !laps; if (clock.hidden) return;
    clock.toggleAttribute('data-tick', tick !== null);
    if (tick !== null) { ring.set(3, 3 - tick); num.textContent = tick; } else if (count) { ring.set(count.of, timer ? count.n - 1 + part : count.n); num.textContent = count.n; } else { ring.set(laps?.of ?? 1, (laps?.n ?? 0) + part); num.textContent = timer ? Math.max(0, Math.ceil(timer.left)) || '' : ''; }
  }
  /** The large words shrink to their column, never below a size that can be read from the mat. They stay on one line; only the name of the next movement may take two. */
  function fit() { for (const p of [word, cue, held]) { if (p.hidden || !p.textContent || !p.offsetWidth) continue; p.style.fontSize = ''; const room = p.parentNode.clientWidth, need = p.scrollWidth; if (need > room && room) p.style.fontSize = `max(44px, ${Math.floor((parseFloat(getComputedStyle(p).fontSize) * room) / need)}px)`; } }
  const awake = () => { node.toggleAttribute('data-awake', true); clearTimeout(idle); idle = setTimeout(() => node.removeAttribute('data-awake'), 2600); };
  node.addEventListener('pointermove', awake); node.addEventListener('focusin', awake); awake();
  addEventListener('resize', fit);

  const label = (b, text) => { b.lastChild.textContent = text; };
  /** Once things have settled, and only when something changed: the phone gets a handful of messages per movement. */
  const tell = () => { if (mirror && !telling && !free) telling = setTimeout(() => { telling = null; const now = { title: title.textContent, big: cue.hidden ? big.textContent : cue.textContent, text: hint.textContent || sub.textContent, move: typeof spec?.move === 'string' ? spec.move : '' }, key = JSON.stringify(now); if (key !== told) { told = key; mirror(now); } }, 150); };
  const stage = {
    node, overlay,
    attach(next) { off?.(); tracker = next; size(); off = tracker.onFrame((f) => { frame = f; if (cueNow && performance.now() > cueEnd) cueNow = null; paint(); }); },
    detach() { off?.(); off = null; frame = null; overlay.clear(); },
    toggleVideo() { withVideo = !withVideo; if (frame) paint(); return !withVideo; },
    /** Facing the screen it works like a mirror; from behind it shows the back as someone behind you would see it. */
    view(v) { node.dataset.view = v; },
    /** With the person: 'both'. Nobody to watch: 'guide', the figure alone and large. No figure: 'you'. */
    async guide(next, { alone = false } = {}) {
      spec = next; tell(); node.dataset.mode = !next ? 'you' : alone ? 'guide' : 'both'; if (!next) { figure?.pause(); return; }
      const looks = { ...next, pad: alone ? [.06, .09, .06, .1] : [.04, .04, .3, .07], line: alone, focus: alone ? null : [] };
      if (figure) figure.set(looks); else if (loading) { await loading; if (spec !== next || !figure) return; figure.set(looks); } else {
        const f = await (loading = showFigureWhenSized(show, looks)).finally(() => { loading = null; }); if (free) { f?.free(); return; } figure = f; f?.on('frame', ({ time }) => { if (until !== null && time >= until) { const end = until; until = null; waits = true; f.pause(); f.seek(end); } }); if (spec !== next) return; // another one was asked for meanwhile
      }
      until = null; waits = false; figure?.seek(0); figure?.play();
    },
    /** What runs, for anyone who has to know without reading the words: { step, side, live }. live: the part that counts. */
    now(what) { for (const [k, v] of Object.entries(what)) { if (v) node.dataset[k] = String(v); else delete node.dataset[k]; } },
    title(text) { title.textContent = text; tell(); }, sub(text) { sub.textContent = text; tell(); },
    big(text) { if (big.textContent !== text) { big.textContent = text; read(); tell(); } },
    hint(text, tone = '') { if (hint.textContent !== text) { hint.textContent = text; tell(); } hint.dataset.tone = tone; },
    count(n) { tick = n; wheel(); },
    /** The figure goes along with what is asked: R, L, C (turning), open, close (the jaw), in, out (breathing), stay (into the pose that is held), again (from the start, with the count),
     * start (it waits in the first pose, like the person).
     * null: it runs by itself again. */
    follow(what) {
      until = null; waits = false; if (!figure || !spec?.move) return;
      if (what === 'start') { waits = true; figure.pause(); figure.seek(0); return; }
      if (what === 'again') { figure.seek(0); if (!node.classList.contains('paused')) figure.play(); return; }
      if (!what) { if (!figure.playing && !node.classList.contains('paused')) figure.play(); return; }
      const steps = figure.move.steps, names = { R: 'right', L: 'left', C: steps[0].to, open: 'open', close: 'closed', stay: figure.move.data.stay }, now = figure.time;
      const there = (x, i) => x.to === names[what] && (Math.abs(now - x.t1) < .05 || (steps[i - 1]?.to === x.to && now > steps[i - 1].t1 - .05 && now < x.t1));
      if (names[what] && steps.some(there)) { waits = true; figure.pause(); figure.seek(now); return; } // it is there already
      const hits = steps.flatMap((x, i) => (i && (names[what] ? x.to === names[what] && steps[i - 1].to !== x.to : x.breath === what && steps[i - 1].breath !== what) ? [[steps[i - 1].t1, x.t1]] : [])), next = hits.find(([a]) => a >= now - .1) ?? hits[0];
      if (next) { figure.seek(next[0]); until = next[1]; figure.play(); if (!figure.playing) { until = null; waits = true; figure.seek(next[1]); } } else if (!node.classList.contains('paused')) figure.play();
    },
    timer(left, total) { timer = left === null ? null : { left, total }; wheel(); },
    /** Turning to one side after the other: how many of them are behind. The number in the ring stays the seconds. */
    laps(n, of) { laps = of ? { n, of } : null; wheel(); },
    boxes(b) { boxes = b; }, draw(o) { opts = o; }, rest(on) { node.toggleAttribute('data-rest', on); },
    /** Resting before the other side: nothing to do again, and the skip button says what it leaves out. */
    between(side) { redoBtn.hidden = Boolean(side); label(skipBtn, side ? t`${side} 건너뛰기` : t`건너뛰기`); },
    awaitNext(text) { nextBtn.hidden = !text; nextBtn.textContent = text ?? ''; node.toggleAttribute('data-next', Boolean(text)); fit(); },
    paused(on) { node.classList.toggle('paused', on); if (on) { figure?.pause(); awake(); fit(); } else if (spec && !waits) figure?.play(); pauseBtn.replaceChildren(icon(on ? 'play' : 'pause'), el('span', { text: on ? t`계속하기` : t`잠깐 멈춤` })); },
    /** items: names in order; i: the one that runs now. */
    progress(items, i) { progress.replaceChildren(...items.map((name, n) => el('li', { 'data-state': n < i ? 'done' : n === i ? 'now' : 'todo', title: name, 'aria-current': n === i ? 'step' : null }, el('span', { text: name })))); },
    /** rows: [{ id, name, value, band, level, one }], most important first. The two that matter most are shown, each as a level with its bubble; under a correction only the one it is about. */
    meters(all) {
      last = all; const rows = cueNow ? all.filter((r) => r.id === cueNow.rule) : all.slice(0, 2);
      while (meters.children.length < rows.length) meters.append(el('div.st-meter', {}, el('span'), el('div', {}, el('b'), el('i'))));
      while (meters.children.length > rows.length) meters.lastChild.remove();
      rows.forEach((r, i) => {
        const m = meters.children[i], x = Math.max(-1, Math.min(1, r.value / (r.band * 2.5))), half = 20, from = r.one === 'plus' ? 0 : 50 - half, to = r.one === 'minus' ? 100 : 50 + half; // only one way counts: the other side is all fine
        m.dataset.level = r.level; m.firstChild.textContent = t(r.name); const [band, bubble] = m.lastChild.children; band.style.left = `${from}%`; band.style.width = `${to - from}%`; bubble.style.left = `${50 + x * 50}%`;
      });
    },
    cue(c) {
      tell(); cue.hidden = !c; word.hidden = Boolean(c) || false; cueNow = c?.rule && c.tone !== 'good' ? { rule: c.rule, dir: c.dir } : null; if (cueNow) stage.meters(last); if (!c) return;
      cue.dataset.tone = c.tone; cue.textContent = t(c.show); fit(); clearTimeout(cue.timer); const ms = c.tone === 'good' ? 1800 : 3200; cueEnd = c.tone === 'stop' ? Infinity : performance.now() + ms;
      if (c.tone !== 'stop') cue.timer = setTimeout(() => stage.cue(null), ms); // a stop stays until it is over
    },
    destroy() { free = true; removeEventListener('resize', fit); watch.disconnect(); clearTimeout(idle); clearTimeout(telling); clearTimeout(cue.timer); stage.detach(); figure?.free(); node.remove(); },
  };
  stage.paused(false); stage.between(null);
  return stage;
}
