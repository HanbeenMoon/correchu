// The first start: one stage for all pages. The same figure stays, changes its pose, and the plumb line sinks until it rests between the feet.
import { BRAND } from '../../../shared/brand.mjs';
import { getLang, t } from '../../../shared/i18n.mjs';
import { DEFAULT_GEAR, DEFAULT_LENGTH, LENGTHS, mayBeOld } from '../../../shared/plan.mjs';
import { todaysPlan } from '../../../shared/today.mjs';
import { GEAR } from '../../../shared/exercises.mjs';
import { MOVES } from '../../figure/moves/index.mjs';
import { LOOKS, camera } from '../../figure/view.mjs';
import { REGIONS, bodyPicker } from '../bodypick.js';
import { onCover } from '../cover.js';
import { on as listen } from '../events.js';
import { icon } from '../icons.js';
import { el, feet } from '../lib.js';
import { dial, showFigureWhenSized, thumb } from '../parts.js';

const PAGES = ['hello', 'promise', 'safety', 'doctor', 'care', 'gear', 'length', 'height', 'place', 'camera', 'models', 'ready'];
/** Pages that can be done again by themselves, from the settings. */
const AGAIN = { camera: ['place', 'camera'], safety: ['safety', 'doctor'] };
/** How far down the bob hangs on each page, as a share of the window. The last page puts it between the feet. */
const DEPTH = { hello: .30, promise: .36, safety: .42, doctor: .45, care: .51, gear: .57, length: .63, height: .74, place: .82, camera: .82, models: .82 };
const FLAGS = [
  ['numb', '팔다리가 저리거나 힘이 빠져요', ['forearm', 'upperArm', 'thighFront', 'thighBack', 'knee', 'shin', 'calf', 'foot']], ['chest', '가슴이 아프거나 숨이 차요', ['chest']],
  ['injury', '최근에 다치거나 수술했어요', ['knee', 'shoulder']], ['pregnant', '임신 중이에요', ['abdomen']],
];
const GROUPS = {
  neck: ['목과 어깨', ['jaw', 'neck', 'shoulder']], back: ['등과 가슴', ['chest', 'upperBack', 'ribs']],
  core: ['배와 허리', ['belly', 'lowerBack']], hip: ['엉덩이와 다리', ['hip', 'thigh', 'knee', 'foot']],
};
const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, [, areas]]) => areas.map((a) => [a, g])));
/** Who uses what, where it can be seen: the towel under the head, and a cushion thicker than in the movement itself. */
const SHOWN_WITH = {
  chair: MOVES.box_squat, towel: MOVES.chin_nod, band: MOVES.band_w, roller: MOVES.roller_chest,
  cushion: { ...MOVES.half_kneel_front, floor: .07, things: [['cushion', { at: [-.105, .035, -.03], size: [.36, .07, .36, .03] }]] },
};
const LOW = 120, HIGH = 230, FLOOR = .9, REACH = .8, FOV = 18; // the measuring post: the floor line, and how much of the window 230 cm take
const LAPTOP = 2.5, HANG = .575; // metres from the feet to the MacBook; where the line hangs beside the figure

const themeLook = () => LOOKS[document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')];
/** Things in ink instead of near-white, where the question is about the things. */
const props = (l) => ({ ...l, wood: l.ink });
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mix = (a, b, k) => (Array.isArray(a) ? a.map((x, i) => mix(x, b[i], k)) : a + (b - a) * k);
const pose = (still, view, things) => ({ poses: { still: { from: 'stand', ...still } }, steps: [{ to: 'still' }, { to: 'still', sec: 6 }], view, things });
const seen = (id, view) => ({ ...MOVES[id], view: { ...MOVES[id].view, ...view } });
/** All of the body, also where the movement itself is shown from close by. */
const whole = Object.fromEntries(Object.entries(MOVES).map(([id, m]) => [id, m.view?.near ? seen(id, { near: null }) : m]));

const HEART = pose({ arm_R: { on: 'chest_L', pole: [-1, -.5, .1] }, neck: { bend: 8, nod: 5 } }, { az: 28, el: 5 });
const SEATED = (az) => ({ ...pose({ from: 'sit' }, { az, el: 7 }, ['stool']) });
const STANDING = pose({}, { az: 0, el: 6 });
const PLACING = pose({}, { az: -58, el: 11 }, ['mat', ['stool', { x: 0, y: .45, z: LAPTOP }], ['cushion', { at: [0, .46, LAPTOP - .02], size: [.32, .016, .22, .006] }], ['towel', { at: [0, .565, LAPTOP + .09], size: [.32, .21, .012, .005] }]]);

/** Lifted off the floor, a body can walk from one pose into the next. Lying and kneeling ones are pinned to the mat and fade over instead. */
const free = (data) => !data.hold && !(data !== PLACING && data.things?.some((x) => [].concat(x)[0] === 'mat'));

/** Sitting feet stand this far in front of standing ones. Who sits down from here keeps the feet where they are and finds the stool behind. */
const STRIDE = .4, sits = (p) => (p.pelvis?.at?.[1] ?? 0) < -.2;
const ahead = (p) => { const [x, y, z] = p.pelvis?.at ?? [0, 0, 0], leg = (l) => (l?.plant ? { ...l, plant: [l.plant[0], l.plant[1] + STRIDE] } : l); return { ...p, pelvis: { ...p.pelvis, at: [x, y, z + STRIDE] }, leg_L: leg(p.leg_L), leg_R: leg(p.leg_R) }; };

/** One figure whose pose, camera, light and line all glide from scene to scene. */
async function openStage(canvas, first) {
  const figure = await showFigureWhenSized(canvas, { move: first.data, pad: first.pad, line: true, focus: [] });
  if (!figure) return null;
  let scene = null, last = null, now = null, base = 1, home = null, raf = 0, timer = 0, shift = 0, things = [], alive = true, fade = null;
  figure.on('frame', (f) => { last = f; });
  const theme = matchMedia('(prefers-color-scheme: dark)');
  const look = () => { const l = themeLook(); return { ...(scene.props ? props(l) : l), lamp: l.lamp.map((x, i) => x * now.lamp[i]) }; };

  /** Where the camera would stand by itself for what is loaded now. */
  function measure() {
    const on = figure.playing; figure.pause(); figure.set({ aim: null, zoom: 1, az: null, el: null }); base = last.cam.far; if (on) figure.play();
    return { at: last.cam.at, far: base, az: scene.data.view?.az ?? 0, el: scene.data.view?.el ?? 6 };
  }
  function put() {
    const at = [now.at[0], now.at[1], now.at[2] + shift], c = camera({ ...now, at, fov: FOV }, last.w, last.h), dx = (now.line[0] - .5) * 2 * c.tan[0] * now.far, dy = (.5 - now.line[1]) * 2 * c.tan[1] * now.far;
    figure.set({ az: now.az, el: now.el, aim: at, zoom: base / now.far, look: look(), lineAt: at.map((v, i) => v + c.x[i] * dx + c.y[i] * dy) });
    scene.onview?.(figure);
  }
  function goal() {
    const view = scene.view ? scene.view(last.w / last.h) : home, lamp = scene.lamp ?? [1, 1, 1, 1]; let line = scene.line;
    if (!line) { const c = camera({ ...view, fov: FOV }, last.w, last.h), b = figure.body, p = ['foot_L', 'foot_R'].map((n) => b.pos(n)), z = ['toe_L', 'toe_R'].map((n) => b.pos(n)[2]); const [x, y] = c.to([(p[0][0] + p[1][0]) / 2, 0, (z[0] + z[1]) / 2 - .06]); line = [x / last.w, y / last.h]; }
    return { at: view.at, far: view.far, az: view.az, el: view.el, line, lamp };
  }
  function glide(ms = 850, slide = null) {
    cancelAnimationFrame(raf); const from = now, began = performance.now(), to = goal();
    if (!from || calm() || !ms) { now = to; put(); return; }
    if (slide) shift = slide[0];
    to.az = from.az + ((to.az - from.az + 540) % 360 + 360) % 360 - 180;
    const go = (at) => { const k = Math.max(0, Math.min(1, (at - began) / ms)), s = k * k * (3 - 2 * k); if (slide) shift = mix(...slide, s); now = Object.fromEntries(Object.keys(to).map((n) => [n, mix(from[n], to[n], s)])); put(); if (k < 1 && alive) raf = requestAnimationFrame(go); };
    raf = requestAnimationFrame(go);
  }
  function load(data, loop = true) { figure.pause(); figure.set({ move: data, pad: scene.pad, focus: scene.focus ?? [], under: scene.under ?? null, over: scene.over ?? null, loop }); figure.seek(0); return measure(); }
  /** A stool finds its place by the pose that sits on it, so it is written down before other poses share it. */
  const settle = (data) => { const b = figure.body, c = b.centre(b.sets.seat); return (data.things ?? []).map((x) => { const [n, o = {}] = [].concat(x); return n === 'stool' ? [n, { ...o, y: o.y ?? figure.move.seatY, z: o.z ?? c[2] + .1 }] : x; }); };
  function run() { figure.set({ loop: true }); if (calm() && scene.data.steps.length > 2) figure.seek(figure.move.steps[1].t1); figure.play(); }

  let step = 0;
  figure.on('step', (s) => { if (s.step < step && scene.onloop) { step = 0; scene.onloop(); return; } step = s.step; });

  function show(next) {
    const before = scene, state = last?.state, even = figure.move.steps[state?.step ?? 0]?.even, old = things;
    cancelAnimationFrame(raf); if (shift) { now = { ...now, at: [now.at[0], now.at[1], now.at[2] + shift] }; shift = 0; }
    clearTimeout(timer); fade?.cancel(); fade = null; figure.on('end', null); scene = next; step = 0;
    const swap = () => { home = load(next.data); things = settle(next.data); };
    if (!before) { swap(); now = goal(); now.line = [now.line[0], -.04]; glide(1300); run(); figure.poke(30); return; }
    if (before.data === next.data) { const time = figure.time; figure.pause(); home = load(next.data); figure.seek(time); glide(); run(); return; }
    if (!calm() && free(before.data) && free(next.data)) {
      swap(); const to = figure.move.poses[next.data.steps[0].to], near = state.k < .5, stool = (x) => x[0] === 'stool';
      const from = near ? state.A : state.B, down = sits(to) && !sits(from), up = !sits(to) && sits(from), moved = (p, on) => (on ? ahead(p) : p), aim = things;
      const set = up ? aim.map((x) => (stool(x) ? ['stool', { ...x[1], z: x[1].z + STRIDE }] : x)) : aim; things = set.some(stool) ? set : [...set, ...old.filter(stool)];
      // back or on to the nearer key pose of the old movement, then over to the new one
      load({ poses: { a: moved(near ? state.B : state.A, down), b: moved(from, down), c: moved(to, up) }, steps: [{ to: 'a' }, { to: 'b', sec: .5, even }, { to: 'c', sec: .8 }], things }, false);
      const done = (near ? 1 - state.k : state.k) * .5; figure.seek(done);
      figure.on('end', () => { figure.on('end', null); cancelAnimationFrame(raf); load(next.data); things = aim; shift = 0; now = goal(); put(); run(); });
      glide((1.3 - done) * 1000, [down ? STRIDE : 0, up ? STRIDE : 0]); figure.play();
    } else if (calm()) { swap(); glide(0); run(); } else {
      fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: 'forwards', easing: 'ease-out' });
      timer = setTimeout(() => { swap(); const line = now.line; now = { ...goal(), line }; glide(700); run(); fade.cancel(); fade = canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); }, 170);
    }
    figure.poke(next.sway ?? 26);
  }
  const watch = new ResizeObserver(() => { if (!scene || !canvas.clientWidth) return; home = measure(); glide(0); }); watch.observe(canvas);
  const retint = () => put(); theme.addEventListener('change', retint);
  return {
    figure, show, glide, 
    focus(list) { scene.focus = list; figure.set({ focus: list }); },
    turned(az) { now = { ...now, az }; put(); },
    free() { alive = false; clearTimeout(timer); cancelAnimationFrame(raf); watch.disconnect(); theme.removeEventListener('change', retint); figure.free(); },
  };
}

export function mount(root, ctx) {
  const { config } = ctx, wish = ctx.route.query.page, again = AGAIN[wish] ?? null, home = () => ctx.navigate(wish === 'safety' ? '#/settings/me' : '#/settings/device'); let alive = true, page = again?.[0] ?? (PAGES.includes(wish) ? wish : 'hello'), stage = null, leave = [], thumbs = new Map(), fits = false;
  ctx.api.models.info().then((i) => { fits = i.packs.some((p) => p.fits); }).catch(() => {}); // a computer too small for every model is not asked
  const canvas = el('canvas.start-stage', { 'aria-hidden': 'true' }), words = el('div.start-words'), low = el('div.start-low'), layer = el('div.start-layer'), far = el('span.start-far'), farAway = () => { far.textContent = getLang() === 'en' ? '2.5 m / 8 ft' : '2.5m'; return far; }; // the language may be chosen on the way
  const back = el('button.icon-btn.start-back', { type: 'button', 'aria-label': t`뒤로`, onclick: () => go(-1) }, icon('back', 22));
  root.replaceChildren(el('section.start', {}, canvas, layer, words, low, back));

  const skips = (p) => (p === 'doctor' && !config.safety?.flags.length) || (p === 'models' && !fits);
  function go(way) {
    if (way < 0 && page === again?.[0]) { home(); return; }
    let i = PAGES.indexOf(page) + way;
    while (skips(PAGES[i]) || (way < 0 && PAGES[i] === 'camera')) i += way;
    if (PAGES[i]) open(PAGES[i], way);
  }
  function open(name, way = 1) {
    if (again && !again.includes(name)) { home(); return; }
    for (const f of leave) f(); leave = []; page = name;
    back.hidden = name === 'hello'; back.setAttribute('aria-label', t`뒤로`); low.replaceChildren(); layer.replaceChildren();
    DRAW[name](way); words.querySelector('h1')?.focus({ preventScroll: true });
  }
  /** New words rise while the old ones fade where they stand. */
  function say(title, ...rest) {
    const old = words.lastElementChild, block = el('div.start-block', {}, el('h1', { text: title, tabindex: '-1' }), ...rest);
    for (const x of [...words.children]) if (x !== old) x.remove();
    if (old) { old.classList.add('gone'); old.inert = true; setTimeout(() => old.remove(), 240); }
    words.append(block); return block;
  }
  const scene = (data, more = {}) => ({ data, pad: [.42, .115, .05, .1], line: [HANG, DEPTH[page]], sway: PAGES.indexOf(page) % 2 ? 26 : -26, ...more });
  const show = (x) => stage?.show(x);
  const next = (text = t`다음`, act = () => go(1), kind = '.main') => el(`button.btn.big${kind}`, { type: 'button', 'data-next': true, onclick: act }, text);
  const line = (text) => el('p.sub', { text });
  /** After a tap with the pointer the focus goes back to the page, so that Enter goes on instead of undoing the tap. */
  const settleFocus = (e) => { if (e.detail) words.querySelector('.start-block:last-child h1')?.focus({ preventScroll: true }); };
  const toggle = (spec, on, act, ...kids) => { const b = el(spec, { type: 'button', 'aria-pressed': String(on), onclick: (e) => { b.setAttribute('aria-pressed', String(act())); settleFocus(e); } }, ...kids); return b; };

  const enter = (hash) => async (e) => { e?.preventDefault(); if (hash === '#/run') void ctx.audio.unlock(); await ctx.setConfig({ welcomed: true }); ctx.navigate(hash); };

  const DRAW = {
    hello() {
      const lang = (id, name) => el('button', { type: 'button', lang: id, 'aria-pressed': String(getLang() === id), text: name, onclick: async () => { await ctx.setConfig({ lang: id }); if (alive && page === 'hello') open('hello'); } });
      say(getLang() === 'ko' ? BRAND.name : BRAND.nameEn, line(t`집에서 보고 따라 하는 운동이에요. 카메라가 자세를 봐 드려요.`), next(t`시작하기`)).classList.add('hello');
      low.replaceChildren(el('div.start-lang', { role: 'group', 'aria-label': '한국어 / English' }, lang('ko', '한국어'), lang('en', 'English')));
      show(scene(HELLO, { lamp: [.92, .95, 1, 1] }));
    },
    promise() {
      say(t`카메라 영상은 이 컴퓨터를 떠나지 않아요`, line(t`의료기기가 아니에요. 진단이나 치료는 하지 않아요.`), next());
      show(scene(HEART, { lamp: [.72, .8, 1, 2] }));
    },
    safety() {
      const flags = new Set(config.safety?.flags), warm = () => FLAGS.filter(([id]) => flags.has(id)).flatMap(([, , parts]) => parts);
      const save = (patch = {}) => void ctx.setConfig({ safety: { at: new Date().toISOString(), flags: [...flags], asked: false, ...patch } });
      const on = next('', () => { save(flags.size ? { asked: config.safety?.asked ?? false } : {}); go(1); }), name = () => { on.textContent = flags.size ? t`다음` : t`없어요`; }; name();
      say(t`요즘 이런 일이 있나요?`, el('div.start-toggles', {}, FLAGS.map(([id, text]) => toggle('button.btn', flags.has(id), () => { if (!flags.delete(id)) flags.add(id); save(); name(); stage?.focus(warm()); return flags.has(id); }, t(text)))), on);
      show(scene(SIT, { focus: warm(), lamp: [.85, .9, 1, 1.4] }));
    },
    doctor() {
      const answer = (asked) => () => { void ctx.setConfig({ safety: { ...config.safety, asked } }); if (asked === 'same') ctx.toast(t`평소보다 심해지면 멈추고 병원에 가세요.`); if (asked) go(1); else if (again) home(); else void enter('#/moves')(); }; // who only wants to look is taken there; the other questions wait
      say(t`먼저 의사에게 물어보세요`, line(t`동작을 구경하는 건 언제든 괜찮아요.`), config.safety.flags.includes('chest') && line(t`지금 심하면 119에 전화하세요.`),
        el('div.start-two', {}, next(t`병원에 물어봤어요`, answer(true)), mayBeOld(config) && el('button.btn.big', { type: 'button', onclick: answer('same') }, t`오래전부터 그대로예요`), el('button.btn.big', { type: 'button', onclick: answer(false) }, t`구경만 할게요`)));
      show(scene(SIT_TURNED, { focus: FLAGS.filter(([id]) => config.safety.flags.includes(id)).flatMap(([, , parts]) => parts), line: [.525, DEPTH.doctor], lamp: [.8, .9, 1, 1.6] }));
    },
    care() {
      const care = new Set(config.care), areas = () => [...care].flatMap((g) => GROUPS[g]?.[1] ?? []);
      const flip = (g) => { if (!care.delete(g)) care.add(g); void ctx.setConfig({ care: [...care] }); chips[g].setAttribute('aria-pressed', String(care.has(g))); picker.set({ picked: areas() }); return care.has(g); };
      const chips = Object.fromEntries([...Object.entries(GROUPS).map(([g, [name]]) => [g, name]), ['breath', '숨']].map(([g, name]) => [g, toggle('button.chip', care.has(g), () => flip(g), t(name))]));
      const host = el('div.start-pick'), names = Object.fromEntries(Object.entries(GROUP_OF).map(([a, g]) => [a, GROUPS[g][0]]));
      layer.append(host);
      const picker = bodyPicker(host, { picked: areas(), names, pad: [.42, .115, .05, .1], label: t`어디를 더 돌볼까요?`, invite: true, tap: (a) => flip(GROUP_OF[a]) });
      say(t`어디를 더 돌볼까요?`, line(t`몸을 누르거나 골라 주세요. 안 골라도 돼요.`), el('div.start-areas', {}, Object.values(chips)), next());
      const warm = areas().flatMap((a) => REGIONS[a]); show(scene(STANDING, { focus: warm }));
      // the figure to point at takes over the place, the line and the light of the one that walked in
      let over = false; const wait = new Promise((r) => { const id = setTimeout(r, calm() ? 0 : 1300); leave.push(() => clearTimeout(id)); });
      void Promise.all([picker.ready, wait]).then(([f]) => {
        if (!f || !stage || page !== 'care' || !host.isConnected) return;
        const hang = ({ cam }) => { const dx = (HANG - .5) * 2 * cam.tan[0] * cam.far, dy = (.5 - DEPTH.care) * 2 * cam.tan[1] * cam.far, p = cam.at.map((v, i) => v + cam.x[i] * dx + cam.y[i] * dy), q = f.hung; if (!q || Math.hypot(...p.map((v, i) => v - q[i])) > 1e-4) { f.hung = p; f.set({ line: true, lineAt: p }); } };
        f.on('frame', (x) => { f.cam = x.cam; hang(x); }); f.refresh(); over = true; host.classList.add('on'); canvas.classList.add('off');
      });
      leave.push(() => {
        if (over) { const c = picker.figure.cam; stage.turned(Math.atan2(c.eye[0] - c.at[0], c.eye[2] - c.at[2]) * 180 / Math.PI); stage.focus(areas().flatMap((a) => REGIONS[a])); }
        canvas.classList.remove('off'); picker.free();
      });
    },
    gear() {
      const gear = new Set(config.gear ?? DEFAULT_GEAR), save = () => void ctx.setConfig({ gear: [...gear] });
      const play = (id) => show(scene(SHOWN_WITH[id], { pad: STRIP, props: true }));
      say(t`무엇이 있나요?`, line(t`집에 있는 것을 눌러 주세요. 없는 것은 빼고 골라 드려요.`), next(undefined, () => { save(); go(1); }));
      low.replaceChildren(el('div.start-gear', { role: 'group', 'aria-label': t`무엇이 있나요?` }, ['chair', 'towel', 'cushion', 'band', 'roller'].map((id) => {
        const pic = thumb(SHOWN_WITH[id], { trace: false, focus: [], look: props(themeLook()) }); leave.push(() => pic.free());
        return toggle('button', gear.has(id), () => { if (!gear.delete(id)) gear.add(id); save(); play(id); return gear.has(id); }, pic.canvas, el('span', {}, el('i.tick', {}, icon('check', 18)), t(GEAR[id])));
      })));
      play('chair');
    },
    length() {
      let list = [], at = 0, minutes = Number(config.length ?? DEFAULT_LENGTH);
      const number = el('p.start-number'), strip = el('div.start-day', { 'aria-hidden': 'true' });
      const save = () => void ctx.setConfig({ length: minutes, level: 1 });
      const turnTo = (i) => { at = i % list.length; [...strip.children].forEach((c, k) => c.toggleAttribute('data-on', k === at)); show(scene(whole[list[at]], { pad: STRIP, onloop: () => turnTo(at + 1) })); };
      function plan() {
        number.textContent = t`${minutes}분`;
        const before = list; list = todaysPlan({ date: ctx.today(), sessions: [], reactions: [], config: { ...config, length: minutes, level: 1 } }).plan.exercises.map((x) => x.id);
        for (const id of list) if (!thumbs.has(id)) thumbs.set(id, thumb(id, { trace: false, focus: [] }));
        strip.replaceChildren(...list.map((id) => el('span', {}, thumbs.get(id).canvas)));
        const same = list.indexOf(before[at]); if (same < 0) turnTo(0); else { at = same; strip.children[at].toggleAttribute('data-on', true); }
      }
      say(t`하루에 얼마나 할까요?`, number, dial({ label: t`하루에 얼마나 할까요?`, value: minutes, values: Object.keys(LENGTHS).map((m) => [Number(m), t`${m}분`]), oninput: (v) => { minutes = v; plan(); }, onpick: save }), next(undefined, () => { save(); go(1); }));
      low.append(strip); plan();
      leave.push(() => { for (const x of thumbs.values()) x.free(); thumbs = new Map(); });
    },
    height() {
      let cm = config.heightCm ?? 170, grab = 0;
      const tall = { at: 0, view(aspect) { const span = 2 * Math.tan(FOV * Math.PI / 360), far = BODY * HIGH / (REACH * span * cm); return { at: [-.14 * span * aspect * far, (FLOOR - .5) * span * far, 0], far, az: 0, el: 0 }; } };
      const field = el('input', { type: 'text', inputmode: 'numeric', maxlength: 3, role: 'spinbutton', 'aria-label': t`키, cm`, 'aria-valuemin': LOW, 'aria-valuemax': HIGH });
      const foot = el('small'), bar = el('div.start-bar', {}, el('i'), el('u', {}, icon('updown', 26)), el('label', {}, field, el('span', { text: 'cm' }), foot)), post = el('div.start-post', {}, Array.from({ length: 12 }, (_, i) => el('b', { style: { top: `${(FLOOR - (LOW + i * 10) / HIGH * REACH) * 100}%` } })), bar);
      const set = (v, { glide = 0, typed = false } = {}) => { cm = Math.max(LOW, Math.min(HIGH, Math.round(v))); if (!typed) field.value = cm; field.setAttribute('aria-valuenow', cm); foot.textContent = feet(cm); bar.style.top = `${(FLOOR - cm / HIGH * REACH) * 100}%`; stage?.glide(glide); };
      const save = () => void ctx.setConfig({ heightCm: cm });
      const at = (e) => { const b = post.getBoundingClientRect(); return (FLOOR - (e.clientY - b.top) / b.height) * HIGH / REACH; };
      const typed = () => { const v = Number(field.value); if (v >= LOW && v <= HIGH) set(v, { typed: true }); };
      const key = (e) => { const d = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); set(cm + d); save(); } };
      post.addEventListener('pointerdown', (e) => { if (e.target === field) return; e.preventDefault(); field.blur(); post.setPointerCapture(e.pointerId); const v = at(e); grab = Math.abs(v - cm) < 12 ? cm - v : 0; post.classList.add('held'); set(v + grab); });
      post.addEventListener('pointermove', (e) => { if (post.hasPointerCapture(e.pointerId)) set(at(e) + grab); });
      for (const n of ['pointerup', 'pointercancel']) post.addEventListener(n, () => { if (post.classList.contains('held')) { post.classList.remove('held'); save(); } });
      field.addEventListener('input', typed); field.addEventListener('focus', () => field.select()); field.addEventListener('change', () => { typed(); set(cm); save(); });
      document.addEventListener('keydown', key); leave.push(() => document.removeEventListener('keydown', key));
      say(t`키가 얼마예요?`, line(t`선을 위아래로 끌어 맞추거나 숫자를 눌러 적어 주세요.`), next(undefined, () => { typed(); save(); go(1); })); layer.append(post);
      show(scene(STANDING, { view: tall.view, line: [.5, DEPTH.height] })); set(cm, { glide: 1000 });
    },
    place() {
      layer.append(farAway());
      say(t`맥북을 이렇게 놓아 주세요`, el('div.start-two', {}, next(t`카메라 켜기`), el('button.btn.big', { type: 'button', onclick: () => open(skips('models') ? 'ready' : 'models') }, t`나중에`)));
      show(scene(PLACING, { pad: [.44, .16, .05, .16], line: [.415, DEPTH.place], under: sight, over: distance, onview: (f) => { const [x, y] = f.at([-.62, 0, LAPTOP / 2]); far.style.left = `${x}px`; far.style.top = `${y}px`; } }));
    },
    camera() {
      const host = el('div.start-camera'); let off = null, gone = false, away = 0; const uncover = onCover((hidden) => { clearTimeout(away); if (hidden) away = setTimeout(() => go(-1), 3000); }); // no camera behind a covered window
      leave.push(() => { gone = true; clearTimeout(away); uncover(); off?.(); });
      words.replaceChildren(); layer.append(farAway(), host);
      void import('../placing.js').catch(() => null).then(async (m) => {
        if (gone) return;
        if (!m) { host.remove(); say(t`지금은 카메라를 켤 수 없어요`, next(t`나중에`)); return; }
        const stop = await m.placing(host, ctx, { onready: () => { if (!gone) go(1); }, onskip: () => { if (!gone) go(1); } });
        if (gone) stop?.(); else off = stop;
      });
    },
    /** A language model of the person's choice, or none. It goes on loading while the rest is used. */
    models() {
      const host = el('div.start-models'), on = el('button.btn.big', { type: 'button', 'data-next': true, onclick: () => go(1) }, t`나중에`); let off = null, gone = false;
      const busy = (packs) => { const any = packs?.some((p) => p.reason || ['downloading', 'ready'].includes(p.state)); on.textContent = any ? t`다음` : t`나중에`; on.classList.toggle('main', Boolean(any)); };
      const heard = listen('models', (e) => busy(e.packs)); canvas.classList.add('off'); leave.push(() => { gone = true; off?.(); heard(); canvas.classList.remove('off'); });
      say(t`모델을 고르세요`, line(t`궁금한 걸 물으면 이 컴퓨터 안에서 답해요. 없어도 운동은 다 돼요.`), on); layer.append(host);
      void import('../modelwizard.js').then((m) => { if (!gone) off = m.modelWizard(host, ctx); }); ctx.api.models.info().then((i) => busy(i.packs)).catch(() => {});
    },
    ready() {
      const quiet = (hash, text) => el('a.btn.bare', { href: hash, onclick: enter(hash) }, text);
      // Quietly at the end: a name to be greeted by, for whoever likes that.
      const nick = el('input.field.start-nick', { type: 'text', maxlength: 20, autocomplete: 'off', 'aria-label': t`별명`, placeholder: t`별명, 안 적어도 돼요`, value: config.nick ?? '', onchange: () => void ctx.setConfig({ nick: nick.value.trim() }) });
      say(t`준비됐어요`, nick, next(t`첫 운동 하기`, enter('#/run')), el('div.start-links', {}, quiet('#/', t`둘러보기`), quiet('#/phone', t`폰도 쓰기`)));
      show(scene(STANDING_TURNED, { line: null, lamp: [1.06, 1.05, 1, 1], sway: 40 }));
    },
  };

  const onKey = (e) => {
    if (e.defaultPrevented || e.repeat) return;
    if (e.key === 'Escape' && page !== 'hello' && !e.target.closest('input.start-nick')) { e.preventDefault(); go(-1); }
    if (e.key === 'Enter' && page !== 'camera' && !e.target.closest('button,a,input.start-nick')) { e.preventDefault(); words.querySelector('.start-block:last-child [data-next]')?.click(); }
  };
  document.addEventListener('keydown', onKey);
  open(page);
  const opening = scene(HELLO, { lamp: [.92, .95, 1, 1] });
  openStage(canvas, opening).then((s) => { if (!alive) { s?.free(); return; } stage = s; if (page === 'hello') stage.show(opening); else open(page); }).catch((e) => { if (alive) ctx.toast(e.message, 'warn'); });
  return () => { alive = false; for (const f of leave) f(); document.removeEventListener('keydown', onKey); stage?.free(); };
}

const STRIP = [.42, .09, .05, .29], BODY = 1.683;
const HELLO = seen('arm_raise', { az: -32, el: 6 }), SIT = SEATED(24), SIT_TURNED = SEATED(-26), STANDING_TURNED = pose({}, { az: 16, el: 7 });

const INK = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function stroke(ctx, cam, width, color, ...paths) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width * Math.min(2, devicePixelRatio || 1); ctx.lineCap = 'round'; ctx.beginPath();
  for (const path of paths) path.forEach((p, i) => { const [x, y] = cam.to(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.stroke(); ctx.restore();
}
/** What the camera takes in: from the lens to the head and to the feet. */
const sight = (ctx, cam) => { const eye = [0, .665, LAPTOP + .08]; stroke(ctx, cam, 1.2, INK('--line-2'), [eye, [0, 1.71, .05]], [eye, [0, 0, 0]]); };
const distance = (ctx, cam) => { const x = -.62, at = (z) => [x, 0, z]; stroke(ctx, cam, 1.6, INK('--ink-2'), [at(0), at(LAPTOP / 2 - .2)], [at(LAPTOP / 2 + .2), at(LAPTOP)], [[x - .06, 0, 0], [x + .06, 0, 0]], [[x - .06, 0, LAPTOP], [x + .06, 0, LAPTOP]]); };
