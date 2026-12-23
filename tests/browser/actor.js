// Runs in the page before the app starts: the camera shows the app's own 3D figure, which does what the stage asks for, in the right form or in the
// wrong one (actor.wrong), to the other side if asked (actor.mirror). So the real pose model has a person to look at, and nobody has to stand in front of a camera.
(() => {
  const W = 1280, H = 720, state = globalThis.actor = { wrong: false, mirror: false, turn: 0 };
  let feed = null;
  const words = () => { const vis = (q) => { const n = document.querySelector(q); return n && !n.hidden && n.offsetParent ? n.textContent.trim() : ''; }; return { big: document.querySelector('.st-big')?.textContent.trim() ?? '', cue: vis('.st-cue'), hint: vis('.st-hint') }; };
  async function open() {
    const [{ showFigure }, { MOVES }, { EXERCISE }] = await Promise.all([import('/web/figure/index.mjs'), import('/web/figure/moves/index.mjs'), import('/shared/exercises.mjs')]);
    const c = document.createElement('canvas'); Object.assign(c.style, { position: 'fixed', left: '-4000px', top: '0', width: W + 'px', height: H + 'px' }); (document.body ?? document.documentElement).append(c);
    const r = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = r.getContext('2d');
    const stand = { poses: { up: { from: 'stand' } }, steps: [{ to: 'up' }, { to: 'up', sec: 1 }] };
    let f = null, loaded = '', time = 0, last = performance.now(), leg = '';
    const fix = { az: 0, el: 1.5, aim: [0, .86, 0], pad: [.1, .1, .1, .1], line: false, trace: false };
    async function load(name, mirror) {
      const move = name ? MOVES[name] : stand, key = `${name}|${mirror}|${state.wrong}`; if (key === loaded) return; loaded = key; time = 0;
      if (!f) f = await showFigure(c, { move, mirror, ...fix, zoom: 1 }); else f.set({ move, mirror, zoom: 1 });
      const tall = Math.abs(f.at([0, 0, 0])[1] - f.at([0, 1.683, 0])[1]); f.set({ zoom: (H * .74) / tall }); // the camera stands still, whatever the movement needs
      const m = f.move; if (!m.told) { m.told = true; const go = m.apply.bind(m); m.apply = (t, o = {}) => go(t, { ...o, wrong: state.wrong }); }
    }
    const EYES = {}, near = (b, q) => { let best = 0, d = 9; for (let v = 0; v < b.data.count; v++) { const p = [b.data.at[v * 3], b.data.at[v * 3 + 1], b.data.at[v * 3 + 2]]; if (p[2] < .08) continue; const e = Math.hypot(p[0] - q[0], p[1] - q[1]); if (e < d) { d = e; best = v; } } return best; };
    /** A few dark marks, so that front and back of the head can be told apart, as with a real person. */
    function face() {
      const b = f.body; EYES.l ??= near(b, [.03, 1.577]); EYES.r ??= near(b, [-.03, 1.577]); EYES.n ??= near(b, [0, 1.54]); EYES.m ??= near(b, [0, 1.507]); EYES.ml ??= near(b, [.022, 1.507]); EYES.mr ??= near(b, [-.022, 1.507]); EYES.bl ??= near(b, [.03, 1.592]); EYES.br ??= near(b, [-.03, 1.592]);
      const at = (k) => f.at(b.vertex(EYES[k])), px = Math.abs(f.at([0, 0, 0])[1] - f.at([0, 1, 0])[1]) / 1000; x.fillStyle = '#2b2522'; x.strokeStyle = '#5b4a42'; x.lineCap = 'round';
      const facing = b.vertex(EYES.n)[2] - b.pos('head')[2]; if (facing < .03) return;
      for (const k of ['l', 'r']) { const [X, Y] = at(k); x.beginPath(); x.ellipse(X, Y, 11 * px, 6 * px, 0, 0, 7); x.fill(); }
      x.lineWidth = 5 * px; for (const k of ['bl', 'br']) { const [X, Y] = at(k); x.beginPath(); x.moveTo(X - 13 * px, Y); x.lineTo(X + 13 * px, Y); x.stroke(); }
      const [ax, ay] = at('ml'), [bx, by] = at('mr'); x.strokeStyle = '#8d4b43'; x.lineWidth = 8 * px; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
      const [nx, ny] = at('n'); x.strokeStyle = '#8f877c'; x.lineWidth = 4 * px; x.beginPath(); x.moveTo(nx - 8 * px, ny + 4 * px); x.lineTo(nx + 8 * px, ny + 4 * px); x.stroke();
    }
    /** Where the movement should be now. Returns the time in the movement to go to, and whether it runs there at its own speed. */
    function goal(ex, big) {
      const s = f.move.steps, data = f.move.data, ends = (to) => s.findIndex((q, i) => i && q.to === to && s[i - 1].to !== to), hold = (i) => { let j = i; while (s[j + 1]?.to === s[i].to) j++; return s[j].t1; };
      if (!ex || document.querySelector('.stage')?.dataset.live === undefined || /멈추기|^쉬기|여기까지|^$/.test(big) || /그대로 계세요/.test(words().hint)) return { to: 0, run: false };
      if (ex.breathPace || (ex.mode === 'reps' && /\d+ \/ \d+/.test(big))) return { loop: true };
      if (ex.mode === 'turn') { const to = /오른쪽/.test(big) ? 'right' : /왼쪽/.test(big) ? 'left' : null; if (!to) return { to: 0 }; const i = ends(to); return { from: s[i - 1].t1, to: s[i].t1 }; }
      const stay = data.stay ?? s.find((q, i) => i && q.to !== s[0].to)?.to, i = ends(stay); return i > 0 ? { from: s[i - 1].t1, to: s[i].t1 } : { loop: true };
    }
    async function tick() {
      const now = performance.now(), dt = Math.min(.1, (now - last) / 1000), d = document.querySelector('.stage')?.dataset ?? {}, w = words(), ex = EXERCISE[d.step]; last = now;
      const side = d.side || ''; if (side && side !== leg) { leg = side; }
      await load(ex ? d.step : '', ex?.sides === 'each' && leg ? leg !== first(ex, MOVES) : state.mirror);
      if (!f?.move) return; const g = goal(ex, w.big);
      if (g.loop) time = (time + dt) % f.duration;
      else if (g.from !== undefined) time = time < g.from - .05 || time > g.to + .05 ? (Math.abs(time - g.from) > .05 && time > .05 && time < f.duration - .05 ? Math.max(0, time - dt * 2) < g.from ? g.from : time - dt * 2 : g.from) : Math.min(g.to, time + dt);
      else if (time > 0) { time += dt * 1.6; if (time >= f.duration) time = 0; } // on to the end of the movement, which is where it began
      f.seek(time);
      x.fillStyle = '#cfc9bf'; x.fillRect(0, 0, W, H); x.fillStyle = '#a3937e'; x.fillRect(0, H * .8, W, H * .2); x.fillStyle = '#ddd8cf'; x.fillRect(W * .08, H * .12, W * .16, H * .3);
      x.drawImage(c, 0, 0, W, H); face(); const nose = f.body.vertex(EYES.n), skull = f.body.pos('head'); Object.assign(state, { time, step: d.step, big: w.big, turn: (Math.atan2(nose[0] - skull[0], nose[2] - skull[2]) * 180) / Math.PI });
    }
    /** The side a one-sided movement shows by itself. */
    const first = (ex, moves) => moves[ex.id]?.side ?? 'R';
    let busy = false; setInterval(() => { if (busy) return; busy = true; tick().catch((e) => console.error('actor', e)).finally(() => { busy = false; }); }, 33);
    await tick(); return r;
  }
  const media = navigator.mediaDevices, device = { deviceId: 'actor', kind: 'videoinput', label: 'Actor', groupId: 'actor', toJSON() { return this; } };
  media.enumerateDevices = async () => [device];
  media.getUserMedia = async () => { feed ??= open(); const s = (await feed).captureStream(30); const [v] = s.getVideoTracks(), own = v.getSettings.bind(v); v.getSettings = () => ({ ...own(), deviceId: 'actor' }); return s; };
})();
