// The landing page: language, the live body that follows the page, the twenty-five moves, and what comes into view.
const root = document.documentElement, $ = (s, at = document) => at.querySelector(s), $$ = (s, at = document) => [...at.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 860px)');
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = (x) => x * x * (3 - 2 * x), ko = () => root.lang === 'ko';
root.classList.add('js');

// ---- language
const bar = $('.bar'), pull = $('.pull'), stage = $('#stage'), title = $('.stage-name'), tiles = $$('.move'), nameOf = (b) => $(`span[lang=${root.lang}]`, b).textContent;
function speak(lang, keep) {
  root.lang = lang; document.title = lang === 'ko' ? '코렉추, 보고 따라 하는 집 운동' : 'Correchu, home exercise you can follow';
  if (keep) try { localStorage.setItem('correchu.lang', lang); } catch { /* private window: the choice lasts for this visit */ }
  for (const b of $$('.langs button')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  for (const i of $$('img[data-alt-en]')) { i.dataset.altKo ??= i.alt; i.alt = lang === 'ko' ? i.dataset.altKo : i.dataset.altEn; }
  pull.setAttribute('aria-label', lang === 'ko' ? '몸을 세우거나 숙이기' : 'Lift or lower the body');
  if (title.textContent && chosen) title.textContent = nameOf(chosen);
  for (const p of $$('.told')) p.textContent = '';
}
let chosen = null, quiet = 0;
for (const b of $$('.langs button')) b.addEventListener('click', () => {
  speak(b.dataset.lang, true);
  if (!b.offsetWidth) $('.langs [aria-pressed=false]').focus(); // a phone shows only the other language, and the focus must not vanish with the button
});
speak(root.lang, false);

// ---- on a phone: the page goes to the person's Mac, by the share sheet or by hand. It says only what it knows: the sheet does not tell where the link went.
const address = $('link[rel=canonical]').href;
for (const b of $$('.send')) b.addEventListener('click', async () => {
  const place = b.closest('.acts, .bar'), told = $('.told', place);
  told.textContent = '';
  if (navigator.share) try { await navigator.share({ title: document.title, url: address }); return; } catch (e) { if (e.name === 'AbortError') return; }
  try {
    await navigator.clipboard.writeText(address);
    told.textContent = ko() ? '주소를 복사했어요. 나에게 보내 두고 맥에서 열어요.' : 'Address copied. Message it to yourself and open it on your Mac.';
  } catch {
    const plain = address.replace(/^https:\/\/|\/$/g, '');
    told.textContent = ko() ? `맥에서 이 주소를 열어요: ${plain}` : `On your Mac, open ${plain}`;
  }
  if (place !== bar) told.scrollIntoView({ block: 'nearest' });
  else { clearTimeout(quiet); quiet = setTimeout(() => { told.textContent = ''; }, 8000); }
});

// ---- what comes into view. The safety and install words are simply there and never wait for a script.
const seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }, { threshold: .08 });
for (const s of $$('.hero, .pin, .hold, .compare-words, .private-words, .count, .phone-words, .qr, .models-words, .packs li')) {
  [...s.children].filter((x) => !x.matches('.wall, table')).forEach((x, i) => { x.classList.add('rise'); x.style.setProperty('--d', `${i * .08}s`); seen.observe(x); });
}
$$('.wall li, tbody tr').forEach((x, i) => { x.classList.add('rise'); x.style.setProperty('--d', `${(i % 5) * .05}s`); seen.observe(x); });
// A clipped picture never counts as visible, so its frame is watched instead.
const frames = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { $('.shutter', e.target).classList.add('in'); frames.unobserve(e.target); } }, { threshold: .15 });
$$('.pair > div').forEach((d, i) => { $('.shutter', d).style.setProperty('--d', `${i * .18}s`); frames.observe(d); });

// ---- connections to other servers, measured
const count = $('#count output'), others = new Set();
$('#count').hidden = false;
new PerformanceObserver((list) => { for (const e of list.getEntries()) if (new URL(e.name).host !== location.host) others.add(e.name + e.startTime); count.textContent = others.size; }).observe({ type: 'resource', buffered: true });

// ---- the body
const TALL = 2.2, UP = 6.2, END = 9.2, SIDE = -62, chapter = Object.fromEntries($$('[data-chapter]').map((s) => [s.dataset.chapter, s])), beats = $$('.beats li'), acts = $('.hero .acts');
let figure = null, story = null, mode = 'story', raf = 0, last = 0, still = 0, visible = true, line = 0, crowns = [], lifted = calm.matches ? TALL : 0, intro = null, held = false;
const leaving = $$('.hero > :not(.acts), .pin > *, .beats > li, .hold > :not(.wall)');
const now = { t: lifted, az: SIDE, eye: 0 }, goal = { t: lifted, az: SIDE, eye: 0 };

/** Where the page is: the moment of the take, the side it is seen from, and how much of the camera's view is drawn. */
function aim() {
  const H = innerHeight, top = narrow.matches ? stage.offsetHeight : 0, run = (s) => { const r = s.getBoundingClientRect(); return (top - r.top) / Math.max(1, r.height - (H - top)); };
  const away = clamp(-chapter.hero.getBoundingClientRect().top + top, 0, H) / (H * .55), show = run(chapter.show), watch = run(chapter.watch), near = clamp(1 - (chapter.watch.getBoundingClientRect().top - top) / (H - top));
  const moves = chapter.moves.getBoundingClientRect().top < top + (H - top) * .55;
  if (moves !== (mode === 'moves')) change(moves ? 'moves' : 'story');
  goal.t = watch > 0 ? UP + (END - UP) * clamp(watch * 1.12) : show > 0 ? TALL + (UP - TALL) * clamp(show * 1.12) : Math.max(lifted, TALL * ease(clamp(away)));
  if (calm.matches) goal.t = watch > -.4 ? 7.9 : show > -.4 ? 4.4 : lifted;
  goal.az = SIDE * (1 - ease(near)); goal.eye = near;
  // On a phone the words leave before they slide under the body.
  for (const x of leaving) x.classList.toggle('under', narrow.matches && x.getBoundingClientRect().top < top - 6);
  pull.toggleAttribute('data-off', away > .25 || mode !== 'story');
  // The bar has no ground of its own while the line and its handle run through it.
  bar.toggleAttribute('data-solid', narrow.matches ? away > .25 : scrollY > 8);
  bar.toggleAttribute('data-get', acts.getBoundingClientRect().bottom < Math.max(top, bar.offsetHeight));
  wake();
}
/** The height of the lifted bead for a moment of the lift, and back. */
const crownAt = (t) => { const x = clamp(t / TALL) * (crowns.length - 1), i = Math.min(crowns.length - 2, Math.floor(x)); return crowns[i] + (crowns[i + 1] - crowns[i]) * (x - i); };
function liftAt(y) { let i = 0; while (i < crowns.length - 2 && crowns[i + 1] < y) i++; return clamp((i + (y - crowns[i]) / Math.max(1e-4, crowns[i + 1] - crowns[i])) / (crowns.length - 1)) * TALL; }

function paint() {
  if (mode !== 'story') return;
  figure.set({ az: now.az }); figure.seek(now.t);
  const say = now.t > 7.15 && now.t < 8.55 ? 'fix' : now.t > 8.9 ? 'good' : ''; if ((stage.dataset.say ?? '') !== say) stage.dataset.say = say;
  const beat = now.t < 4 ? 0 : now.t < 4.75 ? 1 : 2; beats.forEach((b, i) => b.toggleAttribute('data-on', i === beat));
}
/** The bead moves in the same frame as the body, also when frames are slow. */
function ride({ time }) {
  if (mode !== 'story') return;
  const [x, y] = figure.at([0, crownAt(time) + .035, line]); pull.style.transform = `translate(${x}px,${y}px)`;
}
function tick(at) {
  raf = 0; const dt = clamp((at - last) / 1000, 0, .05); last = at;
  if (intro) { const k = clamp((at - intro) / 2600); lifted = TALL * ease(k); if (k === 1) { intro = null; pull.toggleAttribute('data-hint', true); } if (at > intro) aim(); }
  const k = calm.matches ? 1 : 1 - Math.exp(-dt * 10); let far = 0;
  for (const n of ['t', 'az', 'eye']) { const d = goal[n] - now[n]; now[n] += d * k; far = Math.max(far, Math.abs(d) / (n === 'az' ? 60 : 1)); }
  if (far < .0008) { Object.assign(now, goal); still++; } else still = 0;
  paint();
  if (still > 3 && !intro) { if (mode === 'story') figure.pause(); return; }
  raf = requestAnimationFrame(tick);
}
function wake() {
  if (!figure || !visible || mode !== 'story') return;
  still = 0; figure.play(); // at speed 0: the engine then draws once per frame, however often it is moved
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

function change(next) {
  mode = next; delete stage.dataset.say;
  if (!figure) { title.textContent = next === 'moves' && chosen ? nameOf(chosen) : ''; return; }
  if (next === 'moves') pick(chosen ?? tiles[2], false);
  else { title.textContent = ''; cut(() => { figure.set({ move: story, speed: 0, trace: false, lineAt: [0, 0, line], pad: padFor('story') }); Object.assign(now, goal); wake(); }); }
}
/** A hard cut between two takes, softened by one blink of the canvas. */
function cut(then) { if (calm.matches) { then(); return; } stage.toggleAttribute('data-cut', true); setTimeout(() => { then(); stage.toggleAttribute('data-cut', false); }, 150); }
/** Room around the body. Above it: the bar, and on a wide screen the handle under the bar. */
const padFor = (what) => { const H = stage.offsetHeight; return narrow.matches ? [.06, Math.max(.19, 68 / H), .06, .07] : [.08, Math.max(.13, 122 / H), .08, what === 'moves' ? .17 : .09]; };

/** Plays one of the moves on the large body. Without WebGL its still picture takes the place. */
function pick(b, mine = true) {
  if (mine) held = true;
  if (b === chosen && mine && mode === 'moves' && title.textContent) return;
  chosen = b; for (const x of tiles) x.setAttribute('aria-pressed', String(x === b));
  title.textContent = nameOf(b);
  if (!figure) { const from = $('picture', b), to = $('.still', stage); if (failed) { to.children[0].srcset = $('source', from).srcset; to.children[1].src = $('img', from).src; } return; }
  cut(() => {
    if (mode !== 'moves' || chosen !== b) return;
    figure.set({ move: b.dataset.move, az: null, speed: 1, lineAt: null, trace: calm.matches, pad: padFor('moves') });
    if (calm.matches) { figure.seek(keyTime(figure.move)); return; }
    figure.seek(0); if (visible) figure.play(); figure.poke(22);
  });
}
let keyTime = null, failed = false, over = 0;
for (const b of tiles) {
  b.addEventListener('click', () => pick(b));
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') over = setTimeout(() => { if (mode === 'moves') pick(b); }, 110); });
  b.addEventListener('pointerleave', () => clearTimeout(over));
}

/** What the camera follows: shoulders, elbows, wrists, hips, knees and ankles. */
function joints(ctx, cam, { w }) {
  if (mode !== 'story' || now.eye < .02) return;
  const at = (n) => cam.to(figure.body.pos(n)), r = Math.max(4, w / 170); ctx.save(); ctx.globalAlpha = now.eye; ctx.fillStyle = ctx.strokeStyle = getComputedStyle(stage).color; ctx.lineWidth = r * .5; ctx.lineCap = 'round';
  const chain = (...names) => { ctx.beginPath(); names.forEach((n, i) => { const [x, y] = at(n); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); for (const n of names) { const [x, y] = at(n); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); } };
  chain('hand_L', 'forearm_L', 'upperarm_L', 'upperarm_R', 'forearm_R', 'hand_R'); chain('foot_L', 'shin_L', 'thigh_L', 'thigh_R', 'shin_R', 'foot_R'); ctx.restore();
}

async function start() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('no WebGL2');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const [engine, own] = await Promise.all([import('./web/figure/index.mjs'), import('./story.js')]);
  story = own.STORY; keyTime = engine.keyTime;
  const f = await engine.showFigure($('canvas', stage), { move: story, speed: 0, line: true, pad: padFor('story'), over: (...x) => figure && joints(...x) });
  // The line hangs where the top of the head is when the body stands tall; the bead rides on it at the height of the head.
  const b = f.body, top = []; f.move.apply(TALL); const high = b.pos('head')[1] - .02;
  for (let v = 0; v < b.data.count; v++) if (b.vertex(v)[1] > high) top.push(v);
  const crown = () => top.reduce((m, v) => { const p = b.vertex(v); return p[1] > m[1] ? p : m; }, [0, 0, 0]); line = crown()[2];
  for (let i = 0; i <= 24; i++) { f.move.apply(TALL * i / 24); crowns.push(Math.max(crown()[1], (crowns.at(-1) ?? 0) + .0005)); }
  figure = f; f.on('frame', ride); f.set({ lineAt: [0, 0, line] }); stage.toggleAttribute('data-live', true); pull.hidden = false;
  if (mode === 'moves') change('moves');
  if (!calm.matches && scrollY < innerHeight * .4) { lifted = 0; intro = performance.now() + 500; f.poke(20); } else lifted = TALL;
  Object.assign(now, goal, { t: lifted }); aim(); paint(); value();
}
const value = () => pull.setAttribute('aria-valuenow', Math.round(lifted / TALL * 100));

// ---- pulling the bead: the body goes with it, and a sideways pull swings the line
let grip = null;
const used = () => { pull.removeAttribute('data-hint'); pull.toggleAttribute('data-used', true); };
pull.addEventListener('pointerdown', (e) => {
  intro = null; used(); pull.setPointerCapture(e.pointerId);
  const [, a] = figure.at([0, 0, line]), [, b] = figure.at([0, 1, line]); grip = { y: e.clientY, x: e.clientX, crown: crownAt(lifted), px: a - b };
});
pull.addEventListener('pointermove', (e) => {
  if (!grip) return;
  lifted = liftAt(grip.crown + (grip.y - e.clientY) / grip.px); const dx = e.clientX - grip.x; if (Math.abs(dx) > 6) { figure.poke(clamp(-dx * .9, -30, 30)); grip.x = e.clientX; }
  value(); aim();
});
for (const n of ['pointerup', 'pointercancel']) pull.addEventListener(n, () => { if (grip) figure.poke(lifted > TALL * .9 ? 14 : -14); grip = null; });
pull.addEventListener('keydown', (e) => {
  const by = { ArrowUp: .08, ArrowRight: .08, ArrowDown: -.08, ArrowLeft: -.08, PageUp: .3, PageDown: -.3, Home: -1, End: 1 }[e.key]; if (!by) return;
  e.preventDefault(); intro = null; used(); lifted = clamp(lifted + by * TALL, 0, TALL); value(); aim();
});

let before = scrollY;
addEventListener('scroll', () => { const d = scrollY - before; before = scrollY; if (figure && visible && Math.abs(d) > 14) figure.poke(clamp(d * .12, -9, 9)); aim(); }, { passive: true });
addEventListener('resize', () => { if (figure) { figure.set({ pad: padFor(mode) }); figure.set({ mirror: false }); } aim(); });
new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!figure) return; if (!visible) figure.pause(); else if (mode === 'moves') { if (!calm.matches) figure.play(); } else wake(); }).observe(stage);
// Left alone, the wall goes on to the next move by itself.
setInterval(() => { if (figure && visible && mode === 'moves' && !held && !calm.matches && !document.hidden) pick(tiles[(tiles.indexOf(chosen) + 1) % tiles.length], false); }, 6500);
aim();
start().catch((e) => { failed = true; console.info('The body is shown as a still picture:', e.message); aim(); });
