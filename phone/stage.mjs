// The figure on the phone page. The engine and the body come after the first screen, so the page works before they arrive and without them.
let parts;
const load = () => parts ??= Promise.all([import('../web/figure/index.mjs'), import('../web/figure/moves/index.mjs'), import('../web/figure/moves/place.mjs'), import('./scenes.mjs')])
  .then(([engine, { MOVES }, { placeFigure }, scenes]) => ({ ...engine, MOVES, placeFigure, scenes }));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The figure of a movement, or somebody at the place where one of the person's own is done: nobody can draw what is in their video. */
export const figureOf = ({ id, own, place }) => (own ? `place:${place}` : id);
/** Facing us the figure works like a mirror, on the mat it keeps the true side; the numbers of a one-sided movement show the right one (web/js/guide.js). */
const mirrored = (data, side) => { const facing = !data.hold && !data.things?.some(x => (Array.isArray(x) ? x[0] : x) === 'mat'); return facing ? side !== 'left' : side === 'left'; };

/** what: 'camera' | 'remote' | 'sensor:<placement>' | 'place:<stand, sit or mat>' | an exercise id */
function sceneOf({ MOVES, placeFigure, scenes }, what) {
  const [name, placement] = what.split(':');
  const pad = [.06, .1, .06, .07];
  if (name === 'sensor') return { move: scenes.sensor(placement), under: null, pad };
  if (name === 'place') return { move: placeFigure(placement), under: null, pad };
  if (name === 'camera') return { move: scenes.camera, under: scenes.sightAndDistance, pad: [.06, .1, .06, .16] };
  return { move: name === 'remote' ? scenes.remote : MOVES[name] ?? scenes.remote, under: null, pad };
}

/** more: what showFigure takes besides, such as { pad, line }. */
export function stage(canvas, more = {}) {
  let figure, wanted = null, side = null, shown = null, loading = false, gone = false, still = false;
  const scene = engine => { const s = sceneOf(engine, wanted); return { ...s, ...more, mirror: Boolean(engine.MOVES[wanted]) && side !== null && mirrored(engine.MOVES[wanted], side) }; };
  async function paint() {
    canvas.hidden = !wanted;
    if (!wanted) { figure?.pause(); return; }
    if (loading) return;
    if (!figure) {
      loading = true;
      try {
        const engine = await load();
        for (let i = 0; i < 60 && !gone && !canvas.clientWidth; i++) await new Promise(resolve => requestAnimationFrame(resolve)); // it measures its canvas
        if (gone || !wanted) { loading = false; return; }
        const first = wanted + side;
        figure = await engine.showFigure(canvas, scene(engine));
        if (gone) { figure.free(); return; }
        shown = first;
        canvas.dataset.ready = '';
      } catch (error) { console.warn('figure', error); return; }
      loading = false;
      return paint();
    }
    const engine = await load();
    if (!wanted || gone) return;
    if (shown !== wanted + side) { shown = wanted + side; figure.set(scene(engine)); figure.seek(0); }
    if (still) figure.pause();
    else if (calm.matches) figure.seek(engine.keyTime(figure.move));
    else if (!document.hidden) figure.play();
  }
  return {
    /** at: 'right' | 'left' for a movement that does one side at a time. */
    show(what, at = null) { if (wanted === what && side === at) return; wanted = what; side = at; void paint(); },
    rest(on) { if (still === on) return; still = on; void paint(); },
    free() { gone = true; figure?.free(); },
    pause(hidden) { if (hidden) figure?.pause(); else void paint(); },
  };
}

/** Still pictures of movements by the dozen. Each is drawn when it comes near the screen, and the same canvas is given again when the page is built anew. */
export function pictures(root = null) {
  const all = new Map(); let gone = false, line = Promise.resolve();
  const watch = new IntersectionObserver(entries => { for (const { target, isIntersecting } of entries) if (isIntersecting) { watch.unobserve(target); line = line.then(() => draw(target)).catch(error => console.warn('figure', error)); } }, { root, rootMargin: '300px' });
  async function draw(canvas) {
    const engine = await load(), what = canvas.dataset.move;
    if (gone || !canvas.isConnected || !canvas.clientWidth) { if (!gone) all.delete(canvas.dataset.key); return; }
    const figure = await engine.showFigure(canvas, { ...sceneOf(engine, what), pad: [.05, .06, .05, .07] });
    figure.seek(engine.keyTime(figure.move)); canvas.dataset.ready = ''; all.get(canvas.dataset.key).figure = figure; if (gone) figure.free();
  }
  return {
    of(move) {
      const kept = all.get(move.id); if (kept) return kept.canvas;
      const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); canvas.dataset.key = move.id; canvas.dataset.move = figureOf(move); all.set(move.id, { canvas, figure: null }); watch.observe(canvas); return canvas;
    },
    free() { gone = true; watch.disconnect(); for (const { figure } of all.values()) figure?.free(); },
  };
}

/** Small still pictures for a choice. Returns a function that ends them. */
export function stills(list) {
  const figures = [];
  let gone = false;
  void load().then(async engine => {
    for (const [canvas, what] of list) {
      const figure = await engine.showFigure(canvas, { ...sceneOf(engine, what), ...(what === 'camera' && { under: engine.scenes.sight }), pad: [.03, .06, .03, .06] });
      if (gone) { figure.free(); return; }
      figure.seek(engine.keyTime(figure.move));
      figures.push(figure);
    }
  }).catch(error => console.warn('figure', error));
  return () => { gone = true; for (const figure of figures) figure.free(); };
}
