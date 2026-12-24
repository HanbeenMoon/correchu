// After a visit: did the posture change, how does it feel, what was done, what comes next. One figure that goes from before to after.
import { suggestSensitivity } from '../../../shared/coach-rules.mjs';
import { EXERCISE } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { beforeAfter, recordsUpTo } from '../../../shared/insight.mjs';
import { QUALITY_TEXT, replacedCaptures } from '../../../shared/measure.mjs';
import { METRICS } from '../../../shared/metric-defs.mjs';
import { RED_FLAGS } from '../../../shared/plan.mjs';
import { STEPS } from '../../../shared/protocols.mjs';
import { mean } from '../../../shared/stats.mjs';
import { FRONT, LARGER } from '../../figure/measured.mjs';
import { ask } from '../dialog.js';
import { dayLabel, el, josa } from '../lib.js';
import { ownBody } from '../ownbody.js';
import { failed, moveThumb, showFigureWhenSized } from '../parts.js';
import { adviceFor, flagAdvice } from '../scores.js';
import { cardButton, cardsOf } from '../sharecard.js';
import { colourOf, mark, nextText } from './plan.js';

/** What a part's distance from the plumb line is made of, from the feet up. */
const PARTS = {
  hip: { name: '골반', sum: ['pelvis_shift'], tilt: 'pelvis_tilt' },
  shoulder: { name: '어깨', sum: ['pelvis_shift', 'trunk_shift'], tilt: 'shoulder_tilt' },
  ear: { name: '머리', sum: ['pelvis_shift', 'trunk_shift', 'head_shift'], tilt: 'head_tilt' },
};
const VIEW = { static_front: ['front', '앞'], static_back: ['back', '뒤'] };
const total = (values, keys) => keys.reduce((n, k) => n + values[k], 0), shown = (v) => Math.round(v * 10) / 10, size = (v) => Math.abs(v).toFixed(1);
const isNumber = Number.isFinite, tie = (text) => text?.replace(/(약|오른발|왼발) (?=\d)/g, '$1\u00a0'); // a number stays on the line of its word

/** Standing as it was measured in one phase, or null. */
function standing(metrics) {
  const v = Object.fromEntries(FRONT.filter((k) => isNumber(metrics?.[k]?.v)).map((k) => [k, metrics[k].v]));
  return isNumber(v.pelvis_shift) ? v : null;
}
const kept = (doc) => { const gone = replacedCaptures(doc.captures); return doc.captures.filter((c) => !gone.has(c)); };

/**
 * The summary marks every value seen from one side only as weak, because the camera may stand crooked. Before and after in one visit the camera
 * is the same, so that falls out of the difference: what counts is that both were seen from the same sides, and well.
 */
function comparable(doc) {
  const caps = kept(doc).filter((c) => VIEW[c.stepId] && c.quality.level !== 'bad');
  const seen = (phase, key) => caps.filter((c) => c.phase === phase && isNumber(c.metrics?.[key]?.v) && c.metrics[key].q !== 'bad');
  const sides = (list) => [...new Set(list.map((c) => c.stepId))].sort().join();
  return (key) => { const a = seen('pre', key), b = seen('post', key); return a.length > 0 && sides(a) === sides(b) && [...a, ...b].every((c) => c.quality.level === 'ok' && c.metrics[key].q !== 'low'); };
}

/** The parts that moved by more than the error, the clearest first, each part once. judged: how many could be judged at all. */
function changes(doc, sessions) {
  const can = doc.events.some((e) => e.type === 'camera_moved') ? () => false : comparable(doc);
  const rows = Object.fromEntries(beforeAfter(doc, sessions, METRICS).filter((r) => can(r.key) && isNumber(r.mdc)).map((r) => [r.key, r]));
  const all = Object.entries(PARTS).flatMap(([part, { sum, tilt }]) => [[sum, false], [[tilt], true]].filter(([keys]) => keys.every((k) => rows[k])).map(([keys, isTilt]) => {
    const of = (when) => keys.reduce((n, k) => n + rows[k][when], 0), pre = of('pre'), post = of('post');
    return { part, tilt: isTilt, pre, post, times: Math.abs(post - pre) / Math.hypot(...keys.map((k) => rows[k].mdc)) };
  }));
  const moved = all.filter((x) => x.times > 1 && shown(x.pre) !== shown(x.post)).sort((a, b) => b.times - a.times);
  return { judged: all.length, moved: moved.filter((x, i) => moved.findIndex((y) => y.part === x.part) === i).slice(0, 2) };
}

/** Only what is seen: which way and how far. The number fits the two numbers of the picture. */
function changeText({ part, tilt, pre, post }) {
  const name = t(PARTS[part].name), be = josa(name, '이', '가'), a = shown(pre), b = shown(post), across = a * b < 0;
  if (across) { const by = size(b - a), right = b > a; return tilt ? (right ? t`${name}${be} 오른쪽으로 ${by}° 기울었어요` : t`${name}${be} 왼쪽으로 ${by}° 기울었어요`) : right ? t`${name}${be} 오른쪽으로 ${by}cm 옮겨 갔어요` : t`${name}${be} 왼쪽으로 ${by}cm 옮겨 갔어요`; }
  const by = size(Math.abs(b) - Math.abs(a)), less = Math.abs(b) < Math.abs(a);
  if (tilt) return less ? t`${name} 기울기가 ${by}° 줄었어요` : t`${name} 기울기가 ${by}° 늘었어요`;
  return less ? t`${name}${be} 수직선에 ${by}cm 가까워졌어요` : t`${name}${be} 수직선에서 ${by}cm 멀어졌어요`;
}

/** The part farthest from the line. */
function farthest(v) {
  return Object.entries(PARTS).filter(([, { sum }]) => sum.every((k) => isNumber(v[k]))).map(([part, { sum }]) => ({ part, tilt: false, pre: total(v, sum), post: total(v, sum) })).sort((a, b) => Math.abs(b.post) - Math.abs(a.post))[0];
}
function whereText({ part, post }) {
  const name = t(PARTS[part].name), be = josa(name, '이', '가'), by = size(post);
  return shown(post) === 0 ? t`${name}${be} 수직선 위에 있어요` : post > 0 ? t`${name}${be} 수직선보다 약 ${by}cm 오른쪽에 있어요` : t`${name}${be} 수직선보다 약 ${by}cm 왼쪽에 있어요`;
}

// ---- how it felt ----
const toward = (n) => ([0, 3, 6, 10].includes(n) ? josa('영', '으로', '로') : josa('이', '으로', '로')); // the numbers that end in a consonant when read aloud
function feeling({ scores }) {
  const a = scores.pre?.pain, b = scores.post?.pain, both = isNumber(a) && isNumber(b);
  if (!isNumber(b) && !a) return null;
  const text = both ? (a === b ? (a ? t`불편함은 ${a} 그대로예요` : t`불편한 곳이 없어요`) : t`불편함 ${a}에서 ${b}${toward(b)}`) : isNumber(b) ? t`지금 불편함 ${b}` : t`시작할 때 불편함 ${a}`;
  const bob = (kind, v) => (isNumber(v) ? el(`i.${kind}`, { style: { left: `${v * 10}%` } }) : null);
  const way = both && a !== b ? el('i.way', { style: { left: `${Math.min(a, b) * 10}%`, width: `${Math.abs(a - b) * 10}%` } }) : null;
  return { text, worse: both && b - a >= 2, line: el('div.result-line', { 'aria-hidden': 'true' }, el('span', { text: '0' }), el('div', {}, way, bob('was', a), bob('is', b)), el('span', { text: '10' })) };
}

// ---- what was done ----
/** One entry per movement in the order of the visit, with those that were skipped. */
function done(doc) {
  const all = new Map();
  for (const e of doc.exercises) all.set(e.exerciseId, [...(all.get(e.exerciseId) ?? []), e]);
  const list = [...all].map(([id, es]) => { const seen = es.map((e) => e.inBandPct).filter(isNumber); return { id, at: es[0].startedAt, quiet: es.every((e) => e.stopped), pct: seen.length ? Math.round(mean(seen)) : null }; });
  for (const e of doc.events) if (e.type === 'skip' && !all.has(e.detail)) { all.set(e.detail, []); list.push({ id: e.detail, at: e.t, quiet: true, skipped: true, pct: null }); }
  const names = Object.fromEntries((doc.summary.exercises ?? []).map((e) => [e.exerciseId, e.name])); // a movement of the person's own may be gone by now; what it was called is still in the record
  return list.map((x) => ({ ...x, name: EXERCISE[x.id] ? t(EXERCISE[x.id].name) : names[x.id] })).filter((x) => x.name).sort((a, b) => a.at - b.at);
}
function ring(pct) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true');
  for (const part of [100, pct]) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 49, pathLength: 100, 'stroke-dasharray': `${part} 100`, transform: 'rotate(-90 50 50)' })) c.setAttribute(k, v);
    svg.append(c);
  }
  return svg;
}

/** What was not seen well, each thing once. That a glance has one side only is so every time and is not said. */
function unclear(doc) {
  const rows = kept(doc).flatMap((c) => {
    const why = [...(c.quality.level === 'ok' ? [] : c.quality.reasons ?? []), ...Object.values(c.metrics ?? {}).map((m) => m.why)].filter((r) => QUALITY_TEXT[r]);
    const name = t(STEPS[c.stepId]?.name ?? '기록'); return why.length ? why.map((r) => `${name}: ${t(QUALITY_TEXT[r])}`) : c.quality.level === 'ok' ? [] : [t`${name}: 잘 안 보였어요`];
  });
  return [...new Set(rows)];
}

export function mount(root, ctx) {
  const { api, config } = ctx, id = ctx.route.params[0]; let alive = true, own = null, still = null, thumbs = [], timer = 0, saveNote = () => {};
  const canvas = el('canvas.result-stage', { 'aria-hidden': 'true' }), words = el('div.result-words'), controls = el('div.result-controls'), aside = el('div.result-aside'), strip = el('div.result-strip');
  const view = el('section.result', {}, canvas, words, controls, aside, strip); root.replaceChildren(view);

  async function load() {
    const [doc, { sessions }] = await Promise.all([api.session(id), api.sessions()]); if (!alive) return;
    const { pre, post, single } = doc.summary.metrics, before = standing({ ...single, ...pre }), after = standing(post), two = before && after, now = after ?? before;
    const ids = new Set(doc.events.filter((e) => e.type === 'redflag').map((e) => e.detail)), flags = RED_FLAGS.filter((f) => ids.has(f.id));
    const list = done(doc), felt = feeling(doc), today = doc.date === ctx.today(), change = two ? changes(doc, recordsUpTo(sessions, doc)) : null; // later records must not change what was said about this one
    const marked = flags.length ? [] : two ? change.moved : now && !list.length ? [farthest(now)] : [];
    const generic = !now && !list.length && !flags.length; // a photo, or one leg against the other: nothing to stand up from it
    view.dataset.kind = flags.length ? 'flags' : now || generic ? 'figure' : 'plain';

    view.toggleAttribute('data-short', !list.length || flags.length > 0); paintStrip(flags.length ? [] : list, ctx.book.now.routines.find((r) => r.id === doc.plan?.routine), doc.date); paintWords({ doc, sessions, flags, list, felt, today, change, two, now, marked, generic });
    canvas.hidden = !now && !generic; if (canvas.hidden) return;
    const pad = [.1, .17, .1, .055]; // even left and right: the camera turns about the middle of the canvas
    if (generic) { still = await showFigureWhenSized(canvas, { ...(legs(doc) ? { move: 'one_leg' } : { pose: { from: 'stand' }, az: 180 }), focus: [], pad, line: true, lineFrom: 56 }); if (!alive) still?.free(); return; }
    await stand({ doc, moments: two ? [before, after] : [now], marked, pad, flags });
  }

  // ---- the figure, from before to after ----
  async function stand({ doc, moments, marked, pad, flags }) {
    const two = moments.length > 1, phases = two ? ['pre', 'post'] : ['pre', 'post', 'single'], usable = kept(doc).filter((c) => phases.includes(c.phase) && c.quality.level !== 'bad');
    const views = Object.keys(VIEW).filter((s) => (two ? phases.every((p) => usable.some((c) => c.phase === p && c.stepId === s)) : usable.some((c) => c.stepId === s)));
    own = await ownBody(canvas, { moments, at: 0, view: VIEW[views[0] ?? 'static_front'][0], larger: config.larger ? LARGER : 1, pad, lineFrom: 56 });
    if (!alive || !own) { own?.free(); return; } // a computer that cannot draw the figure still has the words
    if (flags.length) { own.figure.set({ zoom: .82 }); own.go(moments.length - 1); return; }
    own.mark(marked.map((m) => ({ part: m.part, tilt: m.tilt, get text() { return `${size(m.pre + (m.post - m.pre) * own.at)}${m.tilt ? '°' : 'cm'}`; } }))); // read at every picture, so the number goes with the figure
    paintAside(views);
    if (!two) return;
    controls.replaceChildren(slider());
    timer = setTimeout(() => own.go(1, 1600), 900);
  }

  function slider() {
    const input = el('input', { type: 'range', min: 0, max: 1, step: .005, value: 0, 'aria-label': t`전과 후` }), bob = el('span.bob', { 'aria-hidden': 'true' });
    bob.innerHTML = '<svg viewBox="0 0 24 44"><path d="M12 0v17" stroke="currentColor" stroke-width="1.6"/><path d="M8.800 15.500h6.400l.7 3.200c7 2.500 5.500 12-3.900 24.300C2.600 30.700 1.100 21.200 8.100 18.700z" fill="currentColor"/></svg>';
    const glide = (n) => { clearTimeout(timer); own.go(n, 700); }, ends = [t`전`, t`후`].map((text, i) => el('button.end', { type: 'button', onclick: () => glide(i) }, text));
    const paint = (at) => { input.value = at; bob.style.left = `${at * 100}%`; ends.forEach((b, i) => b.toggleAttribute('data-on', Math.round(at) === i)); input.setAttribute('aria-valuetext', at < .5 ? t`전` : t`후`); };
    input.addEventListener('input', () => { clearTimeout(timer); const to = Number(input.value), push = (to - own.at) * 60; own.go(to); own.poke(push); });
    input.addEventListener('keydown', (e) => { const n = { ArrowLeft: 0, ArrowDown: 0, Home: 0, ArrowRight: 1, ArrowUp: 1, End: 1 }[e.key]; if (n !== undefined) { e.preventDefault(); glide(n); } });
    own.figure.on('frame', ({ time }) => paint(time)); paint(own.at);
    return el('div.result-slider', {}, ends[0], el('div.rail', {}, input, bob), ends[1]);
  }

  function paintAside(views) {
    const chips = views.length > 1 ? el('div.chips', { role: 'group', 'aria-label': t`보는 쪽` }, views.map((s, i) => el('button.chip', { type: 'button', 'aria-pressed': String(i === 0), onclick: (e) => { own.view(VIEW[s][0]); for (const b of chips.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, t(VIEW[s][1])))) : null;
    let large = Boolean(config.larger); const says = el('span', { 'aria-live': 'polite' }), turn = el('button', { type: 'button', onclick: () => { large = !large; void ctx.setConfig({ larger: large }); own.larger(large ? LARGER : 1); paint(); } });
    const paint = () => { says.textContent = large ? t`기울기를 ${LARGER}배로 보여요` : t`실제 모습이에요`; turn.textContent = large ? t`실제 모습으로` : t`기울기를 ${LARGER}배로 보기`; };
    paint(); aside.replaceChildren(...[chips, el('p.result-size', {}, says, turn)].filter(Boolean));
  }

  // ---- the words ----
  const legs = (doc) => { const m = doc.summary.metrics.single, r = m?.hr_r_reps?.v, l = m?.hr_l_reps?.v; return isNumber(r) && isNumber(l) ? [r, l] : null; };

  function headline({ doc, felt, today, change, two, now, marked, generic, list }) {
    if (generic) { const n = legs(doc); return n ? [t`뒤꿈치 들기, 오른발 ${n[0]}번 왼발 ${n[1]}번`] : [t`기록해 뒀어요`]; }
    if (two && change.moved.length) return change.moved.map(changeText);
    if (two && change.judged) return [today ? t`오늘은 자세가 그대로예요` : t`자세가 그대로였어요`, t`조금 다른 건 잴 때마다 생기는 차이예요.`];
    if (two) return [t`이번에는 자세를 또렷이 못 봤어요`];
    if (now && !list.length) return [whereText(marked[0])];
    const routine = !now && ctx.book.now.routines.find((r) => r.id === doc.plan?.routine); // a routine without a look at the posture: the routine is the news
    if (routine) return [routine.items.every((x) => list.some((y) => y.id === x.id && !y.quiet)) ? t`${routine.name}, 다 했어요` : t`${routine.name}, 여기까지 했어요`, today ? nextText(ctx.book.now, doc.date) : ''];
    const missed = doc.captures.some((c) => VIEW[c.stepId]) && !now ? t`자세는 잘 안 보였어요.` : now ? t`운동 전 모습만 봤어요.` : '';
    return felt && !now ? [felt.text, missed] : [today ? t`오늘 운동했어요` : t`이날 운동했어요`, missed];
  }

  function paintWords(all) {
    const { doc, sessions, flags, list, felt, today } = all, cards = flags.length ? [] : cardsOf(ctx, doc, sessions), alarm = adviceFor(flags), [title, sub] = alarm.length ? [alarm[0].now, alarm[0].about] : headline(all), hero = title === felt?.text;
    const more = el('button.btn.bare', { type: 'button', onclick: () => paintMore(all) }, t`메모와 지우기`), body = !list.length && !flags.length && doc.captures.length > 0;
    words.replaceChildren(...[
      el('div', { role: alarm.length ? 'alert' : null }, el('h1', { text: tie(title) }), sub ? el('p.sub', { text: sub }) : null, alarm.length > 1 ? flagAdvice(flags, 1) : null),
      felt && !flags.length ? el('div.result-felt', {}, hero ? null : el('h2', { text: felt.text }), felt.line) : null,
      felt?.worse && today && !flags.length ? el('p.result-calm', { text: t`오늘보다 내일 몸이 더 중요해요. 내일도 더 불편하면 운동을 줄일게요.` }) : null,
      el('div.result-go', {}, el('a.btn.big.main', { href: body ? '#/body' : today ? '#/' : `#/plan?day=${doc.date}` }, body ? t`내 몸 보기` : today ? t`끝` : t`달력으로`), body ? el('a.btn.bare', { href: '#/' }, t`끝`) : null, doc.captures.length ? el('a.btn.bare', { href: '#/numbers' }, t`모든 숫자`) : null, cards.length ? cardButton(() => cardsOf(ctx, doc, sessions)) : null, more),
      flags.length ? null : oftenTold(all), today ? null : el('p.result-day', { text: dayLabel(doc.date) }),
    ].filter(Boolean));
    return more;
  }

  /** The person was told more often than helps: offer to say it less, once, in the newest record only. */
  function oftenTold({ doc, sessions }) {
    if (sessions.at(-1)?.id !== doc.id) return null;
    for (const { exerciseId } of doc.exercises) {
      const history = sessions.flatMap((s) => s.summary.exercises ?? []).filter((x) => x.exerciseId === exerciseId && x.tracked !== false).map((x) => ({ cues: x.cues, inBandPct: x.inBandPct, minutes: x.durationMs / 60000 }));
      const tip = suggestSensitivity({ current: config.sensitivity?.[exerciseId] ?? 1, history }); if (tip?.why !== 'too_many' || !EXERCISE[exerciseId]) continue;
      const line = el('p.result-often', { 'aria-live': 'polite' }, t`${t(EXERCISE[exerciseId].name)}에서 알림이 잦았어요`, el('button.btn', { type: 'button', onclick: async () => { if (await ctx.setConfig({ sensitivity: { ...(config.sensitivity ?? {}), [exerciseId]: tip.to } })) line.replaceChildren(t`다음부터 덜 자주 알릴게요`); } }, t`덜 자주`));
      return line;
    }
    return null;
  }

  /** Takes the place of the words, so nothing lies over the figure. */
  function paintMore(all) {
    const { doc } = all, area = el('textarea.field', { rows: 3, maxlength: 2000, value: all.draft ?? doc.notes ?? '', 'aria-label': t`메모`, placeholder: t`나중에 볼 만한 것` }), rows = unclear(doc), goals = (doc.scores.pre?.goals ?? []).filter((g) => isNumber(g.v));
    saveNote = async () => { const notes = area.value.trim(); const was = doc.notes; all.draft = notes; if (notes === (was ?? '')) return; doc.notes = notes; try { await api.saveSession(doc); ctx.toast(t`적어 뒀어요`); } catch (e) { doc.notes = was; ctx.toast(e.message, 'warn'); } }; // not kept: the next try sends it again
    area.addEventListener('change', () => void saveNote());
    const remove = async () => {
      if (!(await ask({ title: t`이 기록을 지울까요?`, text: t`지우면 되돌릴 수 없어요.`, escape: false, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`지우기`, danger: true, value: true }] }))) return;
      try { await api.deleteSession(id); saveNote = () => {}; ctx.toast(t`지웠어요`); ctx.navigate('#/'); } catch (e) { ctx.toast(e.message, 'warn'); }
    };
    words.replaceChildren(el('div.result-more', {},
      el('h2', { text: t`메모` }), area,
      goals.length ? [el('h2', { text: t`되찾고 싶은 동작` }), el('ul.result-goals', {}, goals.map((g) => el('li', {}, el('span', { text: g.text }), el('div.result-line', { role: 'img', 'aria-label': t`10 가운데 ${g.v}` }, el('div', {}, el('i.is', { style: { left: `${g.v * 10}%` } }))))))] : null,
      rows.length ? [el('h2', { text: t`잘 안 보인 것` }), el('ul.result-unclear', {}, rows.map((text) => el('li', { text })))] : null,
      el('div.row', {}, el('button.btn', { type: 'button', onclick: () => paintWords(all).focus() }, t`닫기`), el('button.btn.bare', { type: 'button', onclick: remove }, t`이 기록 지우기`))));
    area.focus();
  }

  function paintStrip(list, routine = null, date = '') {
    strip.hidden = !list.length; if (!list.length) return;
    strip.replaceChildren(...[routine || list.some((x) => x.pct !== null) ? el('p.result-key', {}, routine && el('a', { href: `#/plan?day=${date}` }, mark('done', colourOf(ctx.book.now, routine.id)), routine.name), list.some((x) => x.pct !== null) && el('span', { text: t`원은 자세를 지킨 시간` })) : null, el('div.result-moves', { role: 'group', 'aria-label': t`오늘 한 동작` }, list.map(({ id: move, name, quiet, skipped, pct }) => {
      const e = EXERCISE[move], label = skipped ? t`${name}, 건너뛰었어요` : quiet ? t`${name}, 중간에 멈췄어요` : pct === null ? name : t`${name}, 자세를 지킨 시간 ${pct}%`;
      const a = el('a.result-move', { href: e ? `#/moves/${move}` : null, title: label, 'aria-label': label, 'data-quiet': quiet }), pic = moveThumb(e ?? { own: true }, { host: a }); thumbs.push(pic);
      a.append(el('div.pic', {}, pic.node, quiet || pct === null ? null : ring(pct)), el('span', { text: name })); return a;
    }))].filter(Boolean));
  }

  load().catch((e) => { if (!alive) return; if (e.status !== 404) { root.replaceChildren(failed(ctx, e)); return; } view.dataset.kind = 'plain'; canvas.hidden = strip.hidden = true; words.replaceChildren(el('h1', { text: t`없는 기록이에요` }), el('div.result-go', {}, el('a.btn.big.main', { href: '#/' }, t`처음으로`))); });
  return () => { alive = false; clearTimeout(timer); void saveNote(); own?.free(); still?.free(); for (const x of thumbs) x.free(); };
}
