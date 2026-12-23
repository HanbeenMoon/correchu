// 내 몸: the figure in the person's own posture on the plumb line, one part and one number at a time, and the days to drag through.
import { mirrorPose } from '../../figure/pose.mjs';
import { MOVES } from '../../figure/moves/index.mjs';
import { LARGER, marks } from '../../figure/measured.mjs';
import { t } from '../../../shared/i18n.mjs';
import { baselineSessions, compareToBaseline, dayValue } from '../../../shared/insight.mjs';
import { byHandMetrics, byHandProblem } from '../../../shared/measure.mjs';
import { BY_HAND, METRICS } from '../../../shared/metric-defs.mjs';
import { protocolSeconds } from '../../../shared/protocols.mjs';
import { classifyChange, personalError } from '../../../shared/stats.mjs';
import { todaysPlan } from '../../../shared/today.mjs';
import { ask } from '../dialog.js';
import { dayLabel, el, round, shortDay } from '../lib.js';
import { ownBody } from '../ownbody.js';
import { failed } from '../parts.js';
import { createSession } from '../session.js';

const RIGHT = ['오른쪽', '왼쪽', '오른쪽으로', '왼쪽으로'], AHEAD = ['앞쪽', '뒤쪽', '앞으로', '뒤로'];
const LINE = ['수직선 오른쪽', '수직선 왼쪽'], LEAN = ['앞으로 기울었어요', '뒤로 기울었어요'];
/** of: what the number measures, in small letters beside it. where: on which side it lies, when the ways alone do not say of what. */
const FRONT = {
  head: { name: '머리', of: '머리 가운데', keys: ['pelvis_shift', 'trunk_shift', 'head_shift'], tilt: 'head_tilt', mark: 'ear', ways: RIGHT, where: LINE },
  shoulder: { name: '어깨', of: '어깨 가운데', keys: ['pelvis_shift', 'trunk_shift'], tilt: 'shoulder_tilt', mark: 'shoulder', ways: RIGHT, where: LINE },
  hip: { name: '골반', of: '골반 가운데', keys: ['pelvis_shift'], tilt: 'pelvis_tilt', mark: 'hip', ways: RIGHT, where: LINE },
};
const VIEWS = {
  front: { name: '앞', parts: FRONT }, back: { name: '뒤', parts: FRONT },
  side: { name: '옆', parts: {
    head: { name: '머리', of: '어깨에서 귀까지', keys: ['head_forward'], mark: 'ear', ways: AHEAD, where: LEAN }, shoulder: { name: '몸통', of: '골반에서 어깨까지', keys: ['trunk_forward'], mark: 'shoulder', ways: AHEAD, where: LEAN },
    hip: { name: '골반', of: '골반 가운데', keys: ['pelvis_forward'], mark: 'hip', ways: AHEAD, where: ['수직선 앞쪽', '수직선 뒤쪽'] },
  } },
};
const PART_OF = { head: 'head', jaw: 'head', neck: 'head', shoulder: 'shoulder', upperArm: 'shoulder', chest: 'shoulder', upperBack: 'shoulder', ribs: 'shoulder', abdomen: 'hip', obliques: 'hip', lowerBack: 'hip', glutes: 'hip', hipFront: 'hip', groin: 'hip', thighFront: 'hip', thighBack: 'hip' };

// ---- what the other measurements look like. Poses are given for the person's own right and left; the picture is a mirror. ----
const both = (right) => [right, mirrorPose(right)];
/** There and back on the right, then on the left. side marks whose bar is lit meanwhile. */
const rightThenLeft = (view, middle, [r, l], [go, stay]) => ({ view, focus: [], poses: { middle, r, l }, steps: [{ to: 'middle' }, ...['r', 'l'].flatMap((side) => [{ to: side, sec: go, side }, { to: side, sec: stay, side }, { to: 'middle', sec: go, side }, { to: 'middle', sec: .3 }])] });
const oneLeg = MOVES.one_leg.poses.balance, JAW_MM = 1.09; // the chin goes this many millimetres aside for one degree of the jaw
const heelDown = { from: 'stand', pelvis: { at: [-.112, -.02, .01] }, leg_R: { plant: [.112, .025], toe: 4 }, leg_L: { thigh: 4, knee: 58, abd: 2, ankle: -10 } };
const EXTRA = {
  neck: { name: '목 돌리기', keys: ['neck_yaw_r', 'neck_yaw_l'], diff: 'neck_yaw_diff', more: (side, n) => (side > 0 ? t`오른쪽으로 ${n}° 더 돌아가요` : t`왼쪽으로 ${n}° 더 돌아가요`),
    move: ([r = 0, l = 0]) => rightThenLeft({ az: 0, el: 40, near: ['head', .92] }, { from: 'stand' }, [{ from: 'stand', neck: { twist: -r } }, { from: 'stand', neck: { twist: l } }], [1.5, .8]) },
  leg: { name: '한 발 서기', keys: ['sl_r_time', 'sl_l_time'], more: (side, n) => (side > 0 ? t`오른발로 ${n}초 더 섰어요` : t`왼발로 ${n}초 더 섰어요`), line: true,
    move: () => rightThenLeft({ az: 0, el: 5 }, { from: 'stand' }, both({ from: 'stand', pelvis: { at: [-.112, -.031, .014] }, leg_R: { plant: [.112, .025] }, leg_L: oneLeg.leg_L }), [1.4, 2.6]) },
  heel: { name: '뒤꿈치 들기', keys: ['hr_r_reps', 'hr_l_reps'], diff: 'hr_diff', more: (side, n) => (side > 0 ? t`오른발로 ${n}번 더 들었어요` : t`왼발로 ${n}번 더 들었어요`), line: true,
    move: () => { const [r, l] = both(heelDown), up = (p, leg) => ({ ...p, pelvis: { at: [p.pelvis.at[0], .062, .03] }, [leg]: { ...p[leg], heel: 34 } }), poses = { middle: { from: 'stand' }, r, l, rUp: up(r, 'leg_R'), lUp: up(l, 'leg_L') };
      return { view: { az: 48, el: 6 }, focus: [], poses, steps: [{ to: 'middle' }, ...['r', 'l'].flatMap((side) => [{ to: side, sec: 1.1, side }, ...[0, 1, 2].flatMap(() => [{ to: `${side}Up`, sec: .8, side }, { to: side, sec: .9, side }]), { to: 'middle', sec: 1.1, side }])] }; } },
  jaw: { name: '턱', of: '얼굴 가운데에서 턱 끝까지', keys: ['jaw_dev'], ways: RIGHT, grows: true,
    move: ([mm = 0], larger) => ({ view: { az: 0, el: 1, near: ['head', .5] }, focus: [], poses: { still: { from: 'stand', jaw: { side: mm * larger / JAW_MM } } }, steps: [{ to: 'still' }] }) },
  breath: { name: '숨', of: '1분에 쉬는 숨', keys: ['br_rate'], ways: ['', '', '많아요', '적어요'],
    move: ([rate = 12]) => ({ view: { az: 0, el: 4, near: ['spine01', 1.25] }, focus: ['ribs'], poses: { out: { from: 'stand' }, in: { from: 'stand', girdle_L: { up: 3 }, girdle_R: { up: 3 } } }, steps: [{ to: 'out' }, { to: 'in', sec: 24 / rate, breath: 'in' }, { to: 'out', sec: 36 / rate, breath: 'out' }] }) },
};

// ---- numbers ----
const dayKeys = (parts) => [...new Set(Object.values(parts).flatMap((p) => [...p.keys, ...(p.tilt ? [p.tilt] : [])]))];
/** One record a day that has one of these values; a movement tried on its own does not stand for a day with an ordinary record (as in shared/insight.mjs). */
function daysWith(sessions, keys) {
  const by = Map.groupBy(sessions.filter((s) => keys.some((k) => dayValue(s, k) !== null)), (s) => s.date);
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, session: list.findLast((s) => s.kind !== 'free') ?? list.at(-1) }));
}
const isLow = (s, k) => (s.summary.metrics.pre?.[k] ?? s.summary.metrics.single?.[k])?.q === 'low';
function read(session, keys) {
  const all = keys.map((k) => dayValue(session, k));
  return all.includes(null) ? null : { v: all.reduce((a, b) => a + b, 0), low: keys.some((k) => isLow(session, k)) };
}
/** The person's usual value of a part and how far one day may lie from it without meaning anything. */
function usualOf(sessions, days, keys) {
  const each = keys.map((k) => compareToBaseline(sessions, k)), first = new Set(keys.flatMap((k) => baselineSessions(sessions, k).map((s) => s.date))), had = days.filter((d) => read(d.session, keys));
  if (each.includes(null)) return null;
  return { base: each.reduce((a, c) => a + c.base, 0), mdc: Math.hypot(...each.map((c) => c.mdc)), known: had.length > 3, judged: (date) => !first.has(date) && had.findIndex((d) => d.date === date) >= 3 };
}
const digits = (key) => METRICS[key].digits ?? 1, size = (key, v) => Math.abs(v).toFixed(digits(key)), unitOf = (key) => t(METRICS[key].unit);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); node.append(...children); return node;
}

/** The days on a line, and the bob that hangs from it. move(n) while dragging, n between two days too; pick(i) when it comes to rest. */
function dayLine({ days, at, move, pick }) {
  const n = days.length, first = Date.parse(days[0].date), span = Date.parse(days.at(-1).date) - first, x = days.map((d) => (span ? (Date.parse(d.date) - first) / span : 0)), pct = (v) => `${v * 100}%`;
  const bob = svg('svg', { viewBox: '0 0 22 44', width: 22, height: 44, class: 'body-bob', 'aria-hidden': 'true' }, svg('path', { d: 'M11 0v17', class: 'thread' }), svg('path', { d: 'M8.600 16h4.800l.5 3.400c6 2.300 5 10.300-2.900 21.600C3.100 29.700 2.100 21.700 8.100 19.400z' }));
  const word = el('p.body-date'), input = el('input', { type: 'range', min: 0, max: Math.max(0, n - 1), step: 1, value: at, 'aria-label': t`날짜`, disabled: n < 2 });
  const node = el('div.body-days', { 'data-many': n > 70, 'data-one': n < 2 }, input, el('span.body-track'), days.map((d, i) => el('i', { 'data-low': d.low, style: { left: pct(x[i]) } })), bob, word);
  const hang = (v) => { bob.style.left = word.style.left = pct(v); word.style.transform = `translateX(${-100 * v}%)`; };
  const say = (i) => { const d = days[i]; word.replaceChildren(dayLabel(d.date), ...(d.low ? [el('span', { text: t`흐릿하게 잡힌 날` })] : [])); input.value = i; input.setAttribute('aria-valuetext', word.textContent); };
  const whereIs = (e) => { // the place between two days that lies under the pointer
    const box = node.getBoundingClientRect(), v = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)); let i = x.findLastIndex((a) => a <= v); if (i >= n - 1) return n - 1;
    return i + (v - x[i]) / (x[i + 1] - x[i]);
  };
  let held = false;
  const drag = (e) => { const f = whereIs(e), i = Math.floor(f); hang(i >= n - 1 ? 1 : x[i] + (x[i + 1] - x[i]) * (f - i)); say(Math.round(f)); move(f); };
  if (n > 1) {
    node.addEventListener('pointerdown', (e) => { e.preventDefault(); input.focus({ focusVisible: false, preventScroll: true }); held = true; node.setPointerCapture(e.pointerId); node.toggleAttribute('data-held', true); drag(e); });
    node.addEventListener('pointermove', (e) => { if (held) drag(e); });
    for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, () => { if (!held) return; held = false; node.removeAttribute('data-held'); const i = Number(input.value); hang(x[i]); pick(i); });
    input.addEventListener('input', () => { const i = Number(input.value); hang(x[i]); pick(i); });
  }
  hang(x[at]); say(at);
  return { node, set(i) { hang(x[i]); say(i); }, /** Runs from the first day to this one, together with the figure. */ run(ms) { if (n < 2 || still()) return; for (const it of [bob, word]) it.animate([{ left: '0%', transform: it === word ? 'none' : getComputedStyle(it).transform }, { left: it.style.left, transform: getComputedStyle(it).transform }], { duration: ms, easing: 'ease-in-out' }); } };
}

/** Every day as a dot beside its date, right of the line when the part was right of it; the latest day lies lowest. hover(i) with null when the pointer leaves. */
function dots({ days, keys, usual, ways, height, hover, pick }) {
  const W = 320, G = 92, rows = days.map((d, i) => ({ i, date: d.date, ...read(d.session, keys) })).filter((r) => Number.isFinite(r.v)), zero = METRICS[keys[0]].signed !== false, band = usual?.known ? [usual.base - usual.mdc, usual.base + usual.mdc] : [];
  const all = [...rows.map((r) => r.v), ...band, ...(zero ? [0] : [])]; let lo = Math.min(...all), hi = Math.max(...all);
  if (zero) { const most = Math.max(-lo, hi) * .4; lo = Math.min(lo, -most); hi = Math.max(hi, most); } // the other side of the line stays in sight
  const room = (hi - lo || 1) * .08; lo -= room; hi += room;
  const top = 20, foot = height - 24, x = (v) => G + (v - lo) / (hi - lo) * (W - G), y = (k) => (rows.length > 1 ? top + 8 + k / (rows.length - 1) * (foot - top - 16) : (top + foot) / 2), r = rows.length > 70 ? 2 : 3.4;
  const every = rows.length < 2 || y(1) - y(0) >= 17; // room for every date, or only for the first and the latest
  const word = (at, h, text, anchor) => svg('text', { x: at, y: h, 'text-anchor': anchor }, text), dates = rows.map((d, k) => (every || !k || k === rows.length - 1 ? word(0, y(k) + 4.5, k === rows.length - 1 ? t`최근 ${shortDay(d.date)}` : shortDay(d.date), 'start') : null)), circles = rows.map((d, k) => svg('circle', { cx: x(d.v), cy: y(k), r, ...(d.low ? { class: 'low' } : {}) }));
  const node = svg('svg', { class: 'body-dots', viewBox: `0 0 ${W} ${height}`, 'aria-hidden': 'true' },
    ...(band.length ? [svg('rect', { x: x(band[0]), y: top, width: x(band[1]) - x(band[0]), height: foot - top, rx: 6 }), word(Math.max(G + 16, Math.min(W - 16, x(usual.base))), 12, t`평소`, 'middle')] : []),
    ...(zero ? [svg('line', { x1: x(0), x2: x(0), y1: top - 6, y2: foot + 6 })] : []), ...dates.filter(Boolean), ...circles, ...(zero ? [word(G, height - 4, t(ways[1]), 'start'), word(W, height - 4, t(ways[0]), 'end')] : []));
  const near = (e) => { const b = node.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W, py = (e.clientY - b.top) / b.height * height; let best = 0, d = Infinity; rows.forEach((q, k) => { const s = Math.hypot((x(q.v) - px) / 3, y(k) - py); if (s < d) { d = s; best = k; } }); return rows[best].i; };
  node.addEventListener('pointermove', (e) => hover(near(e))); node.addEventListener('pointerleave', () => hover(null)); node.addEventListener('click', (e) => pick(near(e)));
  return { node, set(i) { circles.forEach((c, k) => { c.setAttribute('r', rows[k].i === i ? 6 : r); c.toggleAttribute('data-on', rows[k].i === i); dates[k]?.toggleAttribute('data-on', rows[k].i === i); }); const on = circles[rows.findIndex((d) => d.i === i)]; if (on) node.append(on); } };
}

export function mount(root, ctx) {
  const { api, config } = ctx; let alive = true, own = null, sessions = [], due = false, larger = config.larger ? LARGER : 1, line = null, plot = null, bars = null;
  let view = 'front', part = null, extra = null, tilt = false, days = [], at = 0, shown = 0, anchor = null, usual = null, lit = null, date = null; // date: the day somebody chose; null is the latest
  const canvas = el('canvas.body-stage', { 'aria-hidden': 'true' }), names = el('nav.body-names', { 'aria-label': t`몸` }), panel = el('div.body-read'), act = el('div.body-act'), foot = el('div.body-foot');
  const links = el('div.body-links', {}, [['#/numbers', t`모든 숫자`], ['#/photo', t`등 사진`], ['#/health', t`걸음과 수면`], ['#/run?only=measure&kind=strength', t`다리 힘 재기`]].map(([href, text]) => el('a', { href }, text)), el('button', { type: 'button', onclick: () => void byHand(ctx) }, t`직접 적기`));
  root.replaceChildren(el('section.body', {}, canvas, names, panel, foot, act, links));

  const what = () => (extra ? EXTRA[extra] : VIEWS[view].parts[part]), listFor = () => daysWith(sessions, extra ? EXTRA[extra].keys : dayKeys(VIEWS[view].parts));
  /** What the figure stands in: the day's own values; a value that is missing on a day is carried on from the day before. The first day is there once more at the end, next to the latest. */
  function moments(list) {
    let last = {}; const keys = dayKeys(VIEWS[view].parts), out = list.map(({ session }) => (last = { ...last, ...Object.fromEntries(keys.map((k) => [k, dayValue(session, k)]).filter(([, v]) => v !== null)) }));
    return out.length ? [...out, out[0]] : [];
  }

  // ---- the picture ----
  function stand() {
    own.figure.pause(); own.figure.set({ el: null, line: true, focus: null }); own.mark([]);
    own.larger(view === 'side' ? 1 : larger); own.view(view); own.moments(moments(days), at); fade();
  }
  function perform() { // the figure does what was measured, as it was on the shown day
    const e = EXTRA[extra], f = own.figure, values = days.length ? e.keys.map((k) => dayValue(days[shown].session, k) ?? undefined) : []; own.mark([]);
    f.set({ move: e.move(values, larger), mirror: true, az: null, el: null, line: Boolean(e.line), lineAt: null, focus: null }); lit = null;
    if (still()) f.seek(f.move.steps[1]?.t1 ?? 0); else f.play();
  }
  const fade = () => { if (!still()) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }); };

  function markPart() {
    const p = what(); if (!own || extra || !p) return;
    const has = days.length && read(days[shown].session, p.keys), to = panel.offsetLeft - 16, unit = METRICS[p.keys[0]].unit;
    own.mark(!has ? [] : [tilt && p.tilt ? { part: p.mark, tilt: true, text: dayValue(days[shown].session, p.tilt) === null ? '' : `${size(p.tilt, dayValue(days[shown].session, p.tilt))}°` } : { part: p.mark, lean: unit === '°', to }]);
  }
  /** Runs with every picture: keeps the number at the height of its part and draws what only the other measurements have. */
  function onFrame({ cam, state }) {
    const r = canvas.width / canvas.clientWidth, g = canvas.getContext('2d'), body = own.figure.body;
    const p = what(); if (p?.mark) { const [a, b] = marks(body)[p.mark]; place((cam.to(a)[1] + cam.to(b)[1]) / 2 / r); }
    if (!extra) return;
    const side = own.figure.move.steps[state.step].side ?? null;
    if (bars && side !== lit) { lit = side; for (const [k, b] of Object.entries(bars)) b.toggleAttribute('data-on', k === side); }
    const css = getComputedStyle(canvas), ink = css.color, warm = css.getPropertyValue('--accent');
    const path = (points, color, wide, alpha = 1) => { g.beginPath(); points.forEach((q, i) => { const [x, y] = cam.to(q); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.strokeStyle = color; g.lineWidth = wide * r; g.globalAlpha = alpha; g.stroke(); };
    g.save(); g.lineCap = 'round';
    if (extra === 'neck' && days.length) { // how far to each side, on the level of the chin
      const [hx, hy, hz] = body.pos('neck01'), R = .27, on = (deg, k = R) => [hx + Math.sin(deg * Math.PI / 180) * k, hy + .02, hz + Math.cos(deg * Math.PI / 180) * k], arc = (a, b) => Array.from({ length: 31 }, (_, i) => on(a + (b - a) * i / 30));
      const [right, left] = EXTRA.neck.keys.map((k) => dayValue(days[shown].session, k) ?? 0), now = own.figure.move.now.neck.twist ?? 0; // in the mirror the person's right is the figure's left, and that is +
      path(arc(-left, right), ink, 1.5, .4); for (const a of [-left, 0, right]) path([on(a, R - .014), on(a, R + .014)], ink, 1.5, a ? 1 : .5); if (Math.abs(now) > .5) path(arc(0, now), ink, 5);
    }
    if (extra === 'jaw') { // the line in front of the face, and the chin beside it
      const chin = body.vertex(chinOf(body)), [x, , z] = body.pos('head'), mid = [x, 0, z + .1];
      path([[mid[0], 1.72, mid[2]], [mid[0], chin[1] - .045, mid[2]]], warm, 1.6); const [cx, cy] = cam.to(chin), [px] = cam.to([mid[0], chin[1], chin[2]]);
      g.globalAlpha = 1; g.strokeStyle = ink; g.lineWidth = 1.4 * r; g.beginPath(); g.moveTo(cx, cy - 9 * r); g.lineTo(cx, cy + 9 * r); g.moveTo(px, cy); g.lineTo(cx, cy); g.stroke();
      g.globalAlpha = .45; g.lineWidth = r; g.beginPath(); g.moveTo(Math.max(px, cx), cy); g.lineTo((panel.offsetLeft - 16) * r, cy); g.stroke(); place(cy / r);
    }
    g.restore();
  }
  function place(y) { const top = Math.round(Math.min(y - 40, act.offsetTop - panel.offsetHeight - 18)); if (top !== anchor) { anchor = top; panel.style.transform = `translateY(${top}px)`; } }

  // ---- the words ----
  function paintNames() {
    const chip = (text, on, pick, id) => el('button.chip', { type: 'button', 'aria-pressed': String(on), 'data-id': id, onclick: () => { pick(); names.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true }); } }, text);
    const has = Object.keys(EXTRA).filter((k) => EXTRA[k].keys.some((key) => sessions.some((s) => dayValue(s, key) !== null)));
    names.replaceChildren(el('div.body-views', { role: 'group', 'aria-label': t`보는 쪽` }, ['front', 'side', 'back'].map((v) => chip(t(VIEWS[v].name), !extra && v === view, () => open({ view: v }), v))),
      el('div.body-parts', { role: 'group', 'aria-label': t`어디` }, days.length || extra ? Object.entries(VIEWS[extra ? 'front' : view].parts).map(([k, p]) => chip(t(p.name), !extra && k === part, () => (extra ? open({ view: 'front', part: k }) : choose(k)), `p-${k}`)) : null,
        has.length ? el('span.body-gap') : null, has.map((k) => chip(t(EXTRA[k].name), k === extra, () => open({ extra: k }), k))));
  }
  const minutes = (name) => Math.max(1, Math.ceil(protocolSeconds(name, 'pre', { off: config.stepsOff ?? [] }) / 60));
  function paintAct() {
    const quick = '#/run?only=measure', full = `${quick}&kind=weekly`, first = due && days.length > 0;
    const now = t`지금 재기, ${minutes('look')}분`, whole = t`자세히 재기, ${minutes('weekly')}분`;
    act.replaceChildren(...[first ? el('p', { text: t`이번 주에 한 번 자세히 재 볼까요?` }) : null,
      el('div.row', {}, el('a.btn.main.big', { href: first ? full : quick }, first ? whole : now), el('a.btn.bare', { href: first ? quick : full }, first ? now : whole))].filter(Boolean));
  }
  function paintFoot() {
    const grows = days.length && (extra ? EXTRA[extra].grows : view !== 'side');
    foot.replaceChildren(...[grows ? el('p.body-larger', {}, larger > 1 ? t`기울기를 ${larger}배로 보여요` : t`실제 모습이에요`, el('button', { type: 'button', onclick: () => { larger = larger > 1 ? 1 : LARGER; void ctx.setConfig({ larger: larger > 1 }); paintFoot(); foot.querySelector('button').focus(); if (extra) perform(); else own?.larger(larger); } }, larger > 1 ? t`실제 모습으로` : t`기울기를 ${LARGER}배로 보기`)) : null, line?.node].filter(Boolean));
  }
  const hidden = (text) => el('span.body-hid', { text });

  /** The number of the shown day. The plot and the bars stay; only what changes with the day is written again. */
  function paintDay() {
    const p = what(), d = days[shown], say = panel.querySelector('.body-say'); if (!p || !d) return;
    plot?.set(shown); if (bars) { paintBars(p, d, say); return; }
    const x = read(d.session, p.keys), h = panel.querySelector('h1'), key = p.keys[0], unit = unitOf(key);
    if (!x) { h.replaceChildren(hidden(t(p.name)), el('span', { text: t`이날은 못 쟀어요` })); say.textContent = ''; }
    else {
      const signed = METRICS[key].signed !== false, close = signed && (Number(size(key, x.v)) === 0 || Math.abs(x.v) < (usual?.mdc ?? 0) / 2);
      h.replaceChildren(el('strong', { text: `${size(key, x.v)}${unit}` }), el('span', {}, el('small', { text: t(p.of) }), ' ', !signed ? '' : close ? t`수직선 가까이` : t((p.where ?? p.ways)[x.v > 0 ? 0 : 1])));
      const off = usual ? x.v - usual.base : 0, moved = usual && ['more', 'less'].includes(classifyChange(off, usual.mdc)), way = t(p.ways[off > 0 ? 2 : 3]);
      say.textContent = x.low ? t`흐릿하게 잡힌 날이에요` : !usual?.judged(d.date) ? t`평소를 모으는 중이에요` : !moved ? t`평소와 같아요` : signed ? t`평소보다 ${way} ${size(key, off)}${unit}` : t`평소보다 ${size(key, off)}${unit} ${way}`;
    }
    const second = panel.querySelector('.body-tilt'), v = p.tilt ? dayValue(d.session, p.tilt) : null;
    if (second) { second.hidden = v === null; if (v !== null) second.textContent = Math.abs(v) < METRICS[p.tilt].mdc0 / 2 ? t`양쪽 높이는 비슷해요 (${size(p.tilt, v)}°)` : v > 0 ? t`오른쪽이 ${size(p.tilt, v)}° 낮아요` : t`왼쪽이 ${size(p.tilt, v)}° 낮아요`; }
    markPart();
  }
  function paintBars(p, d, say) {
    const most = Math.max(1, ...days.flatMap((x) => p.keys.map((k) => dayValue(x.session, k) ?? 0))), [r, l] = p.keys.map((k) => dayValue(d.session, k)), low = p.keys.some((k) => isLow(d.session, k));
    [r, l].forEach((v, i) => { const b = bars['rl'[i]]; b.querySelector('b').textContent = v === null ? '–' : `${size(p.keys[i], v)}${unitOf(p.keys[i])}`; b.style.setProperty('--long', String((v ?? 0) / most)); });
    const error = p.diff ? personalError(sessions, p.diff).mdc : Math.hypot(...p.keys.map((k) => personalError(sessions, k).mdc));
    say.textContent = r === null || l === null ? t`한쪽만 쟀어요` : low ? t`흐릿하게 잡힌 날이에요` : ['more', 'less'].includes(classifyChange(r - l, error)) ? p.more(r - l, size(p.keys[0], r - l)) : Number(size(p.keys[0], r - l)) ? t`다르다고 하기엔 작은 차이예요` : t`오른쪽과 왼쪽이 같아요`;
  }
  function paintPanel() {
    const p = what(), say = el('p.body-say', { 'aria-live': 'polite' }); plot = bars = null; usual = null;
    if (!days.length) { // nothing to show from here
      const none = !sessions.some((s) => Object.keys(METRICS).some((k) => METRICS[k].group === '서기' && dayValue(s, k) !== null));
      panel.replaceChildren(el('h1.body-none', { text: view === 'side' && !none ? t`옆모습은 아직 안 쟀어요` : t`${minutes('look')}분만 재면 내\u00a0몸이 여기 보여요` })); place(canvas.clientHeight * .36); return;
    }
    if (p.more) {
      bars = Object.fromEntries([['r', t`오른쪽`], ['l', t`왼쪽`]].map(([k, text]) => [k, el('div.body-bar', {}, el('span', { text }), el('b'), el('i'))]));
      panel.replaceChildren(el('h1.body-hid', { text: t(p.name) }), bars.r, bars.l, say); paintDay(); place(canvas.clientHeight * .36); return;
    }
    usual = usualOf(sessions, days, p.keys); plot = days.length < 3 ? null : dots({ days, keys: p.keys, usual, ways: p.ways, height: innerHeight < 760 ? 118 : extra ? 132 : 168, hover: (i) => show(i ?? at, 160), pick: rest });
    panel.replaceChildren(...[el('h1.body-number'), say, p.tilt ? el('button.body-tilt', { type: 'button', 'aria-pressed': 'false', onclick: (e) => { tilt = !tilt; e.currentTarget.setAttribute('aria-pressed', String(tilt)); markPart(); } }) : null, plot?.node].filter(Boolean));
    paintDay(); if (extra || anchor === null) place(canvas.clientHeight * ({ ear: .15, shoulder: .27, hip: .49 }[p.mark] ?? .36)); // until the figure says it exactly
  }

  // ---- what can be done ----
  /** Shows day i without leaving the chosen one. */
  function show(i, ms) { line?.set(i); if (i !== shown) { shown = i; paintDay(); if (extra && own) { const was = own.figure.time; perform(); own.figure.seek(was); } } if (!extra) own?.go(i, ms); }
  function rest(i) { at = i; date = i === days.length - 1 ? null : days[i].date; show(i, 220); }
  function drag(n) { const i = Math.round(n); if (i !== shown) { at = shown = i; paintDay(); if (extra && own) { const was = own.figure.time; perform(); own.figure.seek(was); } } if (!extra) own?.go(n); }
  function choose(k) { part = k; tilt = false; paintNames(); paintPanel(); own?.poke(10); }
  function open(next) {
    extra = next.extra ?? null; if (next.view) view = next.view; tilt = false;
    days = listFor(); at = shown = Math.max(0, date ? days.findLastIndex((d) => d.date <= date) : days.length - 1); // that day, or the one before it that has these values
    begin(next.part); if (!own) return;
    turnTo(); own.poke(18);
  }
  /** The figure goes to what is chosen. */
  function turnTo() { if (extra) { perform(); fade(); } else { stand(); if (!part) { part = farthest(); paintNames(); paintPanel(); } markPart(); } }
  function begin(wanted) {
    days = days.map((d) => ({ ...d, low: (extra ? EXTRA[extra].keys : dayKeys(VIEWS[view].parts)).some((k) => isLow(d.session, k)) }));
    line = days.length ? dayLine({ days, at, move: drag, pick: rest }) : null; part = extra || !days.length ? null : wanted ?? (VIEWS[view].parts[part] && view !== 'side' ? part : view === 'side' && own ? null : farthest());
    canvas.dataset.show = extra ?? view; paintNames(); if (extra || part || !days.length) paintPanel(); paintAct(); paintFoot();
  }
  /** The part that lies farthest from the line on the shown day; from the side the figure itself says it, because angles cannot be held against centimetres. */
  function farthest() {
    if (!days.length) return null; const has = Object.entries(VIEWS[view].parts).filter(([, p]) => read(days[at].session, p.keys)); if (!has.length) return 'hip';
    const m = view === 'side' && own ? marks(own.figure.body) : null, mid = ([a, b]) => (a[2] + b[2]) / 2, far = ([, p]) => Math.abs(m ? mid(m[p.mark]) - mid(m.ankle) : read(days[at].session, p.keys).v);
    return has.reduce((a, b) => (far(b) > far(a) ? b : a))[0];
  }

  const under = (e) => (own && !extra && days.length ? PART_OF[own.figure.part(e.clientX, e.clientY)] ?? null : null);
  canvas.addEventListener('pointermove', (e) => { const k = under(e); canvas.style.cursor = k ? 'pointer' : ''; for (const b of names.querySelectorAll('.body-parts .chip')) b.toggleAttribute('data-near', b.dataset.id === `p-${k}`); });
  canvas.addEventListener('click', (e) => { const k = under(e); if (k) choose(k); });
  const watch = new ResizeObserver(() => { anchor = null; if (!own) return; if (extra || !days.length) place(canvas.clientHeight * .36); markPart(); own.figure.refresh(); }); watch.observe(canvas);

  async function load() {
    const [a, b] = await Promise.all([api.sessions(), api.reactions()]); if (!alive) return;
    sessions = a.sessions; due = todaysPlan({ date: ctx.today(), sessions, reactions: b.reactions, config }).plan.checkDue;
    days = listFor(); at = shown = Math.max(0, days.length - 1); begin(); root.firstChild.dataset.in = '';
    const asked = { view, larger }, body = await ownBody(canvas, { moments: moments(days), at: days.length, view, larger, pad: [.06, .145, .06, .065], lineFrom: 56 }); if (!alive || !body) { body?.free(); return; }
    own = body; own.figure.on('frame', onFrame);
    if (extra || view !== asked.view || larger !== asked.larger) { turnTo(); own.poke(14); return; } // somebody was quicker than the figure
    markPart(); own.figure.refresh();
    if (days.length > 1) { own.go(at, 1200); line.run(1200); } own.poke(14);
  }
  load().catch((e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; watch.disconnect(); own?.free(); };
}

/** The tip of the chin: on the middle of the jaw, the point that lies farthest forward and down. */
let chinNo = null;
function chinOf({ data }) {
  if (chinNo !== null) return chinNo; const jaw = data.meta.regions.indexOf('jaw'); let best = -Infinity;
  for (let i = 0; i < data.count; i++) { const [x, y, z] = data.at.subarray(i * 3, i * 3 + 3), far = z - .8 * y; if (data.region[i] === jaw && Math.abs(x) < .004 && far > best) { best = far; chinNo = i; } }
  return chinNo;
}

/** Numbers from a scale, a tape measure or the phone, kept as a record of their own. */
async function byHand(ctx) {
  const inputs = Object.fromEntries(BY_HAND.map((f) => [f.id, el('input.field', { type: 'number', inputmode: 'decimal', min: f.min, max: f.max, step: f.step })]));
  const typed = () => Object.fromEntries(BY_HAND.filter((f) => inputs[f.id].value !== '').map((f) => [f.id, Number(inputs[f.id].value)]));
  const check = () => {
    if (BY_HAND.some((f) => inputs[f.id].validity.badInput)) return t`숫자만 적어 주세요`; const v = typed(); if (!Object.keys(v).length) return t`하나만 적어도 돼요`;
    const far = BY_HAND.find((f) => v[f.id] !== undefined && !(v[f.id] >= f.min && v[f.id] <= f.max)); return far ? t`${t(far.label)}: ${far.min}에서 ${far.max} 사이로 적어 주세요` : t(byHandProblem(v, BY_HAND));
  };
  const body = el('div.body-hand', { onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) { e.preventDefault(); e.target.closest('dialog').querySelector('.primary').click(); } } },
    BY_HAND.map((f) => el('label', { title: f.hint ? t(f.hint) : false }, el('span', { text: t(f.label) }), el('span.body-unit', {}, inputs[f.id], el('small', { text: t(f.unit) })))));
  if ((await ask({ title: t`직접 적기`, body, focus: inputs.weight, actions: [{ label: t`닫기`, value: false }, { label: t`저장`, value: true, primary: true, check }] })) !== true) return;
  const values = typed(), session = createSession({ kind: 'free', env: { place: ctx.config.place ?? '' }, onSaveError: (e) => ctx.toast(e.message, 'warn', 7000) });
  session.addCapture({ stepId: 'by_hand', phase: 'pre', repeat: 1, view: 'none', source: 'hand', startedAt: session.doc.startedAt, durationMs: 0, quality: { level: 'ok', reasons: [], validRatio: 1, n: 1 },
    metrics: Object.fromEntries(Object.entries(byHandMetrics(values)).map(([k, m]) => [k, { ...m, v: round(m.v, 2) }])), detail: { typed: values } });
  await session.settled(); if (!session.failed) ctx.toast(t`적어 뒀어요`);
}
