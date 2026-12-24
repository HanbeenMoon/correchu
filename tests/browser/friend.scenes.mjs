// The figure answers a person: turned, touched and looked at with a real pointer, and only on the screens where nobody exercises. Tools: app.browser.mjs.
import { newMove } from '../../shared/book.mjs';

/** The figures of this page that take notice of somebody, as the page itself has them. */
const HERE = `(async () => [...(await (await import('/figure/index.mjs')).openStudio()).friends])()`;
export const figureIn = (page, expression, here = HERE) => page.eval(`(async () => { const all = await ${here}, f = all[0]; return ${expression}; })()`);
/** Waits until the expression about the figure is true. */
export async function until(page, expression, { timeout = 12000, here = HERE } = {}) {
  const end = Date.now() + timeout; for (;;) { if (await figureIn(page, `f && Boolean(${expression})`, here)) return; if (Date.now() > end) throw new Error(`the figure never came to: ${expression}; it is ${JSON.stringify(await figureIn(page, `f && [f.view, f.time, f.hands.add, f.hands.guard.level]`, here))}`); await new Promise((r) => setTimeout(r, 40)); }
}
/** Where a joint is on the screen. */
export const spot = (page, joint, here = HERE) => figureIn(page, `(() => { const b = f.canvas.getBoundingClientRect(), [x, y] = f.at(f.body.pos('${joint}')); return [b.left + x, b.top + y]; })()`, here);

export default ({ KNOWN, assert, wait, scene, press, title, key }) => {
const mouse = (p, type, [x, y], more = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !more.buttons ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1, ...more });
/** The events carry the times of a hand that moves evenly, however long this computer takes to hand them over. */
const drag = async (p, from, by, { steps = 12, hold = 0, drop = true } = {}) => { const t = Date.now() / 1000, at = (ms) => ({ buttons: 1, timestamp: t + ms / 1000 }); await mouse(p, 'mouseMoved', from); await mouse(p, 'mousePressed', from, at(0)); for (let i = 1; i <= steps; i++) { await mouse(p, 'mouseMoved', [from[0] + by[0] * i / steps, from[1] + by[1] * i / steps], at(i * 14)); await wait(12); } if (hold) await wait(hold); if (drop) await mouse(p, 'mouseReleased', [from[0] + by[0], from[1] + by[1]], { ...at(steps * 14 + 6 + hold), buttons: 0 }); };
const tap = async (p, at) => { await mouse(p, 'mouseMoved', at); await mouse(p, 'mousePressed', at, { buttons: 1 }); await wait(60); await mouse(p, 'mouseReleased', at); };
/** A computer that is busy with other tests must not make the figure do less. */
const steady = (p) => figureIn(p, `(() => { const g = f.hands.guard; g.level = 0; g.__picture = g.picture; g.picture = () => false; return 1; })()`);
const view = (p) => figureIn(p, 'f.view'), far = (p) => mouse(p, 'mouseMoved', [6, 700]);
const ready = async (p, hash) => { await p.open(hash); await p.waitFor(`document.querySelector('h1')`); await until(p, 'f.playing && f.time > .3 && !f.hands.turn.moving'); await steady(p); };

return {
  /** The first screen: a drag turns, runs out and comes home; the head follows and lets go; a press is answered; words, week and strip work as before. */
  friend_home: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await ready(p, '#/'); await press(p, await p.eval(`document.querySelector('.strip-show').title`)); await far(p); await wait(400); const home = await view(p); // a movement that was chosen by hand stays
    const from = await spot(p, 'spine03'), end = [from[0] + 120, from[1] + 30]; await drag(p, from, [120, 30], { drop: false }); let now = await view(p); assert.ok(now[0] < home[0] - 40 && now[1] > home[1] + 4, `${home} ${now}`); assert.equal(await figureIn(p, 'getComputedStyle(f.canvas).cursor'), 'grabbing'); await app.shot(p, 'friend-home-turned');
    await mouse(p, 'mouseReleased', end); await far(p); await until(p, '!f.hands.turn.away'); await drag(p, from, [120, 30]); now = await figureIn(p, 'f.hands.turn.track.at(-1)[1]'); await until(p, `f.view[0] - ${home[0]} < ${now - 5}`, { timeout: 2400 }); // it runs out
    assert.equal(await figureIn(p, 'f.busy'), true); await far(p);
    await until(p, '!f.hands.turn.away && !f.hands.turn.moving'); assert.deepEqual((await view(p)).map(Math.round), home.map(Math.round), 'it comes home');
    // a drag that begins far from the figure does nothing
    await drag(p, [600, 560], [60, 0]); await wait(300); assert.deepEqual((await view(p)).map(Math.round), home.map(Math.round)); assert.notEqual(await figureIn(p, 'getComputedStyle(f.canvas).cursor'), 'grab');
    // the head follows a pointer on either side, also over the words, and lets go
    const head = await spot(p, 'head'); await mouse(p, 'mouseMoved', [head[0] + 150, head[1]]); await until(p, 'Math.abs(f.hands.add?.neck?.twist ?? 0) > 8'); await wait(700); const right = await figureIn(p, 'f.hands.add.neck.twist'); assert.equal(await figureIn(p, 'f.canvas.style.cursor'), ''); await app.shot(p, 'friend-home-right');
    await mouse(p, 'mouseMoved', [head[0] - 150, head[1]]); await wait(1200); const left = await figureIn(p, 'f.hands.add?.neck?.twist ?? 0'); assert.ok(right - left > 20 || left - right > 20, `${right} ${left}`); await app.shot(p, 'friend-home-left');
    await far(p); await until(p, 'f.hands.friend.still && !f.hands.add');
    // a press: the skin gives way while the button is down, then the body answers and is quiet again
    const at = await spot(p, 'upperarm_L'); await mouse(p, 'mouseMoved', at); await mouse(p, 'mousePressed', at, { buttons: 1 }); await until(p, 'f.hands.dent.x > .8'); await mouse(p, 'mouseReleased', at); await until(p, 'f.hands.friend.busy'); assert.equal(await figureIn(p, 'f.busy'), true); await far(p); await until(p, 'f.hands.friend.still && f.hands.dent.still && !f.hands.add');
    // what lies around it
    await p.waitFor(`document.querySelectorAll('.strip-show').length > 2`); const third = await p.eval(`document.querySelectorAll('.strip-show')[2].title`); await press(p, third); await p.waitFor(`document.querySelectorAll('.strip-item')[2].hasAttribute('data-on')`); await press(p, '시작'); await p.waitFor(`location.hash.startsWith('#/run')`); app.clean(/run|camera|vendor/);
  }),

  /** While somebody is busy with it the first screen does not go on to the next movement; left alone it does. */
  friend_waits: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await ready(p, '#/'); const on = () => p.eval(`[...document.querySelectorAll('.strip-item')].findIndex((x) => x.hasAttribute('data-on'))`), first = await on(), at = await spot(p, 'spine03');
    await mouse(p, 'mouseMoved', at); await mouse(p, 'mousePressed', at, { buttons: 1 }); await figureIn(p, 'f.seek(f.duration - .4)'); await wait(1200); assert.equal(await on(), first); assert.ok(await figureIn(p, 'f.time < 3'), 'it begins again');
    await mouse(p, 'mouseReleased', at); await far(p); await until(p, '!f.busy'); await figureIn(p, 'f.seek(f.duration - .4)'); await p.waitFor(`![...document.querySelectorAll('.strip-item')][${first}].hasAttribute('data-on')`); app.clean();
  }),

  /** The page of a movement: it comes round once, stays as it was turned, may be seen from above, and the keys and buttons do what they did. */
  friend_page: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await p.open('#/moves/box_squat'); await until(p, 'f.hands.turn.to[0] === 0 && f.view[0] < f.move.data.view.az - 10'); await steady(p); await until(p, '!f.hands.turn.moving'); const home = await view(p);
    await drag(p, await spot(p, 'spine03'), [-140, 260], { hold: 120 }); await wait(700); const now = await view(p); assert.ok(now[0] > home[0] + 60 && now[1] > 70 && now[1] <= 80.5, `${now}`); await far(p); await app.shot(p, 'friend-page-above'); await wait(3200); assert.deepEqual((await view(p)).map(Math.round), now.map(Math.round), 'it stays');
    await press(p, '멈추기'); assert.equal(await figureIn(p, 'f.playing'), false); const time = await figureIn(p, 'f.time'); await key(p, 'ArrowRight'); assert.notEqual(await figureIn(p, 'f.time'), time, 'the arrows still choose the moment'); await press(p, '틀린 예'); await wait(200);
    // it stands still: it looks, and then nothing is drawn any more
    await figureIn(p, `(f.on('frame', () => { globalThis.__n = (globalThis.__n ?? 0) + 1; }), 1)`); const head = await spot(p, 'head'); await mouse(p, 'mouseMoved', [head[0] + 90, head[1] + 20]); await wait(2500); assert.ok(await p.eval('__n') > 20); const n = await p.eval('__n'); await wait(600); assert.equal(await p.eval('__n'), n, 'nothing is drawn when nothing moves');
    // reduced motion: only the hand turns it
    await p.media({ 'prefers-reduced-motion': 'reduce' }); await wait(200); await far(p); const from = await view(p), body = await spot(p, 'spine03'); await drag(p, body, [80, 0]); const there = await view(p); assert.ok(there[0] < from[0] - 25, `${from} ${there}`); await wait(500); assert.deepEqual(await view(p), there, 'nothing runs out'); await tap(p, await spot(p, 'upperarm_L')); await wait(200); assert.equal(await figureIn(p, 'f.hands.add'), null); assert.equal(await figureIn(p, 'f.hands.dent.still'), true); app.clean();
  }),

  /** Turned to any side, nothing of the body is cut off at the edge of the picture, and nothing while it looks at somebody: in a tall window whoever sits is wider from the side. */
  friend_whole: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await p.send('Emulation.setDeviceMetricsOverride', { width: 1045, height: 1402, deviceScaleFactor: 1, mobile: false }); await ready(p, '#/moves/breath_seated'); await press(p, '멈추기');
    const beyond = () => figureIn(p, `(() => { const w = f.canvas.clientWidth, h = f.canvas.clientHeight; let most = -Infinity; for (let v = 0; v < f.body.data.count; v += 7) { const [x, y] = f.at(f.body.vertex(v)); most = Math.max(most, -x, x - w, -y, y - h); } return Math.round(most); })()`);
    for (const by of [40, 50, 90, 90]) { await figureIn(p, `(f.turn(${by}), 1)`); await until(p, '!f.hands.turn.moving'); assert.ok(await beyond() <= 0, `${await view(p)}: ${await beyond()} pixels outside`); }
    // somebody beside the picture: the chest turns to look and takes the shoulders along
    await mouse(p, 'mouseMoved', [4, 560]); await until(p, 'Math.abs(f.hands.add?.spine?.twist ?? 0) > 11 && Math.abs(f.hands.friend.eyes.chest.v) < .5 && !f.hands.turn.moving'); assert.ok(await beyond() <= 0, `while it looks: ${await beyond()} pixels outside`);
    await app.shot(p, 'friend-whole'); app.clean();
  }),

  /** A movement of one's own without a video: somebody stands there, and the arrow keys turn them. */
  friend_own: scene({}, async (app) => {
    const move = newMove({ name: 'Mine', place: 'sit' }); await fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts: [{ do: 'move', move }] }) });
    const p = await app.page({ sim: false }); await p.open(`#/moves/${move.id}`); await until(p, 'f.view'); await steady(p); await until(p, '!f.hands.turn.moving'); const home = await view(p); await key(p, 'ArrowRight'); await wait(900); assert.equal(Math.round((await view(p))[0] - home[0]), -20); await press(p, '고치기'); await until(p, `f.canvas.closest('.mine')`); app.clean();
  }),

  /** Nobody is noticed where exercising, measuring or choosing goes on. */
  friend_nowhere: scene({ config: { ...KNOWN } }, async (app) => {
    const p = await app.page({}); for (const [hash, there] of [['#/', 1], ['#/moves', 0], ['#/moves/tall_stand', 1], ['#/body', 0], ['#/phone', 0], ['#/start', 0], ['#/photo', 0], ['#/plan', 0], ['#/run?only=tall_stand', 0]]) {
      await p.open(hash); if (there) await until(p, 'true'); else await p.waitFor(`document.querySelectorAll('canvas').length > 0`, { timeout: 5000 }).catch(() => {}); await wait(1500);
      assert.equal(await figureIn(p, 'all.length'), there, hash); assert.equal(await p.eval(`[...document.querySelectorAll('canvas')].filter((c) => c.style.touchAction).length`), there, hash);
    }
    app.clean(/odml|vendor|run/);
  }),

  /** Handed the times of a slow computer, it does less: no looking, a coarser picture, then only answers. Turning always works. */
  friend_guard: scene({}, async (app) => {
    const p = await app.page({ sim: false }); await ready(p, '#/'); await figureIn(p, '(f.pause(), 0)'); const slow = () => figureIn(p, `(() => { f.hands.guard.clear(); for (let i = 0; i < 82; i++) f.hands.guard.__picture(50, false); return f.hands.guard.level; })()`), wide = await figureIn(p, 'f.canvas.width'), head = await spot(p, 'head');
    // times of one frame with everybody there
    const ms = await figureIn(p, `(() => { const h = f.hands, m = f.move; h.friend.look(m, [1, 1.6, 1.5], 1); const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1], one = [], two = []; for (let i = 0; i < 600; i++) { const a = performance.now(); h.pointer = { x: ${head[0] + 60}, y: ${head[1]}, at: a, until: Infinity, fresh: true }; h.step(1 / 60, a); h.friend.fit(m, m.apply(f.time, { add: h.add })); one.push(performance.now() - a); const b = performance.now(); m.apply(f.time); two.push(performance.now() - b); } return [mid(one), mid(two)]; })()`);
    console.log(`     with everything ${ms[0].toFixed(3)} ms, the movement alone ${ms[1].toFixed(3)} ms`); assert.ok(ms[0] - ms[1] < (process.env.CI ? 1.5 : .3), String(ms));
    await far(p); await until(p, '!f.hands.add'); await figureIn(p, `(f.play(), 0)`); assert.equal(await slow(), 1); await mouse(p, 'mouseMoved', [head[0] + 100, head[1]]); await wait(700); assert.equal(await figureIn(p, 'f.hands.add'), null, 'it does not look any more'); assert.ok(await figureIn(p, `f.canvas.width < ${wide}`), 'a coarser picture');
    assert.equal(await slow(), 2); const was = await view(p); await drag(p, await spot(p, 'spine03'), [100, 0]); assert.ok((await view(p))[0] < was[0] - 30); await far(p); await until(p, '!f.busy'); await tap(p, await spot(p, 'upperarm_L')); await until(p, 'f.hands.friend.busy'); app.clean();
  }),
};
};
