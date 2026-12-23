// The figure on the phone page. The engine and the body come after the first screen, so the page works before they arrive and without them.
let parts;
const load = () => parts ??= Promise.all([import('../web/figure/index.mjs'), import('../web/figure/moves/index.mjs'), import('./scenes.mjs')])
  .then(([engine, { MOVES }, scenes]) => ({ ...engine, MOVES, scenes }));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** what: 'camera' | 'remote' | 'sensor:<placement>' | an exercise id */
function sceneOf({ MOVES, scenes }, what) {
  const [name, placement] = what.split(':');
  const pad = [.06, .1, .06, .07];
  if (name === 'sensor') return { move: scenes.sensor(placement), under: null, pad };
  if (name === 'camera') return { move: scenes.camera, under: scenes.sightAndDistance, pad: [.06, .1, .06, .16] };
  return { move: name === 'remote' ? scenes.remote : MOVES[name] ?? scenes.remote, under: null, pad };
}

export function stage(canvas) {
  let figure, wanted = null, shown = null, loading = false;
  async function paint() {
    canvas.hidden = !wanted;
    if (!wanted) { figure?.pause(); return; }
    if (loading) return;
    if (!figure) {
      loading = true;
      try {
        const engine = await load();
        const first = wanted;
        figure = await engine.showFigure(canvas, sceneOf(engine, first ?? 'remote'));
        shown = first;
        canvas.dataset.ready = '';
      } catch (error) { console.warn('figure', error); return; }
      loading = false;
      return paint();
    }
    const engine = await load();
    if (!wanted) return;
    if (shown !== wanted) { shown = wanted; figure.set(sceneOf(engine, wanted)); figure.seek(0); }
    if (calm.matches) figure.seek(engine.keyTime(figure.move));
    else if (!document.hidden) figure.play();
  }
  return {
    show(what) { if (wanted === what) return; wanted = what; void paint(); },
    pause(hidden) { if (hidden) figure?.pause(); else void paint(); },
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
