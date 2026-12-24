// The landing page as it is published, opened by itself. Tools: app.browser.mjs.
import { serve } from '../../docs/film.mjs';
import { figureIn, spot, until } from './friend.scenes.mjs';

const HERE = `(async () => [...(await (await import('/web/figure/index.mjs')).openStudio()).friends])()`;
/** How often the page asks for the same picture. */
const COUNT = `(() => { const ask = requestAnimationFrame.bind(window); globalThis.__most = 0; let at = 0, n = 0; globalThis.requestAnimationFrame = (fn) => ask((t) => { if (t !== at) { at = t; n = 0; } __most = Math.max(__most, ++n); fn(t); }); })()`;

export default ({ assert, wait, scene }) => ({
  /** The opening movement asks for one picture at a time. Asked twice, the requests double with every picture and the page stands still for seconds. Then the bead is pulled and the body is turned. */
  site_opens: scene({ config: null }, async (app) => {
    const site = await serve(); try {
      const p = await app.page({ sim: false, script: COUNT }), mouse = (type, [x, y], buttons = 0) => p.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
      const drag = async (from, [dx, dy]) => { await mouse('mouseMoved', from); await mouse('mousePressed', from, 1); for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', [from[0] + dx * i / 10, from[1] + dy * i / 10], 1); await wait(16); } };
      await p.goto(site.url); await until(p, `document.querySelector('.stage[data-live]') && !f.busy`, { here: HERE, timeout: 20000 }); await wait(4500);
      const most = await p.eval('__most'); assert.ok(most < 12, `${most} requests for one picture`); await app.shot(p, 'site-opens');
      const tall = await figureIn(p, 'f.time', HERE), bead = await p.eval(`(() => { const b = document.querySelector('.pull').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
      await drag(bead, [0, 70]); await until(p, `f.time < ${tall - .3}`, { here: HERE }); await mouse('mouseReleased', [bead[0], bead[1] + 70]);
      const body = await spot(p, 'spine03', HERE), side = await figureIn(p, 'f.view[0]', HERE); await drag(body, [120, 0]); const turned = await figureIn(p, 'f.view[0]', HERE); assert.ok(turned < side - 40, `${side} ${turned}`); await app.shot(p, 'site-turned');
      await mouse('mouseReleased', [body[0] + 120, body[1]]); await mouse('mouseMoved', [5, 700]); await until(p, `Math.abs(f.view[0] - ${side}) < 1`, { here: HERE }); assert.deepEqual(p.errors, []);
    } finally { site.close(); }
  }),
});
