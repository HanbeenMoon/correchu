// A body to point at: the area under the pointer warms up and says its name, a tap picks it. Used wherever the question is "where?".
import { AREAS } from '../../shared/exercises.mjs';
import { t } from '../../shared/i18n.mjs';
import { icon } from './icons.js';
import { el } from './lib.js';
import { showFigureWhenSized } from './parts.js';

/** Which patches of the figure's skin make an area. */
export const REGIONS = Object.freeze({
  jaw: ['jaw'], neck: ['neck'], shoulder: ['shoulder', 'upperArm'], chest: ['chest'], upperBack: ['upperBack'], ribs: ['ribs', 'obliques'], belly: ['abdomen'],
  lowerBack: ['lowerBack'], hip: ['glutes', 'hipFront'], thigh: ['thighFront', 'thighBack'], knee: ['knee'], foot: ['foot', 'calf', 'shin'],
});
const AREA_OF = Object.fromEntries(Object.entries(REGIONS).flatMap(([a, list]) => list.map((r) => [r, a])).concat([['head', 'neck'], ['forearm', 'shoulder'], ['groin', 'hip']]));
const BACK = ['upperBack', 'lowerBack'], FRONT = ['jaw', 'chest', 'belly', 'knee'];

/**
 * Fills `host` with a standing figure. picked: area ids that stay warm. names: area -> what to call it here. tap(area) is called for a tap;
 * the caller answers with set({ picked }). invite: until the first touch the areas light up one after the other, with their names. Returns
 * { figure, set, turn, free }.
 */
export function bodyPicker(host, { picked = [], names = AREAS, invite = false, tap, pad = [.05, .06, .05, .08], label = t`몸에서 고르기` } = {}) {
  const canvas = el('canvas', { 'aria-hidden': 'true' }), tag = el('span.pick-tag', { hidden: true }), hidden = el('div.pick-keys', { role: 'group', 'aria-label': label });
  const flip = el('button.icon-btn.pick-turn', { type: 'button', onclick: () => turn() }, icon('turn'), t`돌리기`);
  let figure = null, on = [...picked], over = null, gone = false, down = null, spin = 0, az = 0, calling = 0, watch = null;
  const areas = Object.keys(REGIONS), keys = areas.map((a) => el('button', { type: 'button', text: t(names[a]), onclick: () => tap?.(a), onfocus: () => { face(a); hover(a, null); }, onblur: () => hover(null) }));
  hidden.append(...keys); host.classList.add('pick'); host.replaceChildren(canvas, hidden, tag, flip);

  const paint = () => {
    figure?.set({ focus: [...new Set([...on, ...(over ? [over] : [])])].flatMap((a) => REGIONS[a]) });
    keys.forEach((k, i) => k.setAttribute('aria-pressed', String(on.includes(areas[i]))));
  };
  /** The name beside a point, on the side that has room for it. */
  function put(x, y) {
    const wide = tag.offsetWidth, right = x + 14 + wide < host.clientWidth - 6;
    tag.style.left = `${right ? x : x - 28 - wide}px`; tag.style.top = `${y}px`;
  }
  function hover(area, e) {
    if (area !== over) { over = area; paint(); canvas.style.cursor = area ? 'pointer' : 'grab'; }
    tag.hidden = !area; tag.removeAttribute('data-beside'); if (!area) return;
    tag.textContent = t(names[area]);
    if (e) { const b = host.getBoundingClientRect(); put(e.clientX - b.left, e.clientY - b.top); }
    else { tag.style.left = '50%'; tag.style.top = '10%'; }
  }
  const quiet = () => { clearTimeout(calling); calling = 0; };
  /** Neck, chest, belly, thigh in turn, on the front that faces the person. */
  const CALLED = { neck: ['neck02', 'shoulder_L'], chest: ['spine01', 'forearm_L'], belly: ['spine04', 'hand_L'], thigh: ['thighTwist_L', 'hand_L'] };
  /** The name stands just outside the body, and a thread leads from the place to it. */
  function beside() {
    const at = (bone) => figure.at(figure.body.pos(bone)), [x, y] = at(CALLED[over][0]), metre = (at('root')[1] - at('head')[1]) / .65;
    tag.hidden = false; tag.setAttribute('data-beside', ''); const from = x + metre * .04, left = Math.min(at(CALLED[over][1])[0] + metre * .08 + 10, host.clientWidth - tag.offsetWidth - 6);
    tag.style.left = `${left}px`; tag.style.top = `${y}px`; tag.style.setProperty('--thread', `${Math.max(0, left - from)}px`);
  }
  function call(i = 0) {
    over = Object.keys(CALLED)[i % 4]; paint(); tag.textContent = t(names[over]); beside();
    calling = setTimeout(() => call(i + 1), 1500);
  }
  for (const type of ['pointerdown', 'pointerenter', 'keydown']) host.addEventListener(type, () => { if (calling) { quiet(); hover(null); } });
  const at = (e) => { const r = figure?.part(e.clientX, e.clientY); return r ? AREA_OF[r] ?? null : null; };
  const face = (a) => { if (BACK.includes(a)) turn(180); else if (FRONT.includes(a)) turn(0); };
  /** Turns the figure round, or to an angle. */
  function turn(to = Math.abs(((az % 360) + 540) % 360 - 180) < 90 ? 180 : 0) {
    cancelAnimationFrame(spin); const from = az, began = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go = (now) => { const k = still ? 1 : Math.min(1, (now - began) / 620), s = 1 - (1 - k) ** 3; az = from + (to - from) * s; figure?.set({ az }); if (k < 1 && !gone) spin = requestAnimationFrame(go); };
    go(began + (still ? 1 : 0));
  }
  canvas.addEventListener('pointerdown', (e) => { cancelAnimationFrame(spin); down = [e.clientX, e.clientY, az, false]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!down) { hover(at(e), e); return; }
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) down[3] = true;
    if (down[3]) { hover(null); az = down[2] - (e.clientX - down[0]) * .6; figure?.set({ az }); }
  });
  canvas.addEventListener('pointerup', (e) => { const moved = down?.[3]; down = null; if (!moved) { const a = at(e); if (a) tap?.(a); } });
  canvas.addEventListener('pointerleave', () => { if (!down) hover(null); });
  const ready = showFigureWhenSized(canvas, { pose: { from: 'stand' }, pad, az, line: false }).then((f) => { if (gone || !f) { f?.free(); return null; } figure = f; paint(); watch = new ResizeObserver(() => { if (calling && CALLED[over]) beside(); }); watch.observe(host); if (invite && !on.length) calling = setTimeout(() => { if (!gone && !on.length) call(); }, 1800); return f; });
  return {
    ready, turn, get figure() { return figure; }, set(patch) { if (calling) { quiet(); hover(null); } if (patch.picked) on = [...patch.picked]; paint(); },
    free() { gone = true; quiet(); watch?.disconnect(); cancelAnimationFrame(spin); figure?.free(); },
  };
}
