// The landing page as it is published, opened by itself. Tools: app.browser.mjs.
import { serve } from '../../docs/film.mjs';

export default ({ assert, wait, scene }) => ({
  /** The opening movement asks for one picture at a time. Asked twice, the requests double with every picture and the page stands still for seconds. */
  site_opens: scene({ config: null }, async (app) => {
    const site = await serve(); try {
      const p = await app.page({ sim: false, script: `(() => { const ask = requestAnimationFrame.bind(window); globalThis.__most = 0; let at = 0, n = 0; globalThis.requestAnimationFrame = (fn) => ask((t) => { if (t !== at) { at = t; n = 0; } __most = Math.max(__most, ++n); fn(t); }); })()` });
      await p.goto(site.url); await p.waitFor(`document.querySelector('.stage canvas') && __most > 0`, { timeout: 20000 }); await wait(5000);
      const most = await p.eval('__most'); assert.ok(most < 12, `${most} requests for one picture`); await app.shot(p, 'site-opens'); assert.deepEqual(p.errors, []);
    } finally { site.close(); }
  }),
});
