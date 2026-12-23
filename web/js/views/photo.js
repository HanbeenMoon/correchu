// Weekly photos of the back and of the face: points placed by hand say more than the models. The picture never leaves memory.
import { t } from '../../../shared/i18n.mjs';
import { FACE_POINTS, facePhotoMetrics, guessFacePoints, mmPerPixel } from '../../../shared/jaw.mjs';
import { LM } from '../../../shared/landmarks.mjs';
import { BACK_POINTS, backPhotoMetrics } from '../../../shared/measure.mjs';
import { metricLabel } from '../../../shared/metric-defs.mjs';
import { serverTime } from '../api.js';
import { gateHint } from '../capture.js';
import { sized, why } from '../charts.js';
import { createControl } from '../control.js';
import { dayLabel, el, round, shortDay } from '../lib.js';
import { failed, showFigureWhenSized } from '../parts.js';
import { onCover } from '../cover.js';
import { openRig } from '../rig.js';
import { createSession } from '../session.js';

const NS = 'http://www.w3.org/2000/svg';
const PAIRS = [['shoulderL', 'shoulderR'], ['axillaL', 'axillaR'], ['waistL', 'waistR'], ['hipL', 'hipR'], ['c7', 'cleft']];

/** Rough places from the pose, in picture pixels. Seen from behind the person's right is on the right. */
export function guessPoints(lm, w, h) {
  const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h }), mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const sL = P(LM.shoulderL), sR = P(LM.shoulderR), hL = P(LM.hipL), hR = P(LM.hipR), sM = mix(sL, sR, 0.5), hM = mix(hL, hR, 0.5), T = Math.hypot(hM.x - sM.x, hM.y - sM.y), W = Math.abs(sR.x - sL.x) || T * 0.6;
  const side = (s, sh, hip) => ({ [`shoulder${s.n}`]: { x: sh.x + s.d * W * 0.07, y: sh.y - T * 0.04 }, [`axilla${s.n}`]: { x: sh.x + s.d * W * 0.02, y: sh.y + T * 0.24 }, [`waist${s.n}`]: { x: mix(sM, hM, 0.66).x + s.d * W * 0.42, y: sM.y + T * 0.66 }, [`hip${s.n}`]: { x: hip.x + s.d * W * 0.2, y: hip.y } });
  return { c7: { x: mix(sM, mix(P(LM.earL), P(LM.earR), 0.5), 0.18).x, y: sM.y - T * 0.09 }, ...side({ n: 'L', d: -1 }, sL, hL), ...side({ n: 'R', d: 1 }, sR, hR), cleft: { x: hM.x, y: hM.y - T * 0.02 } };
}

/**
 * step: name of the stored step. pad, lens: how much around the points is shown, as parts of their height. task: what the tracker looks for. ready(frame): a hint while the picture would not do.
 * read(frame, w, h, tracker): the first places of the points and what turns pixels into lengths. az, warm: how the figure shows what is measured.
 */
const KINDS = {
  back: {
    step: 'back_photo', tab: '등', name: '등 사진', points: BACK_POINTS, pad: 0.18, lens: 0.1, view: 'back', az: 180, warm: ['upperBack', 'lowerBack'], task: { kind: 'body', view: 'back', need: 'fullbody' }, ready: () => '',
    say: '화면을 등지고 서 주세요', how: ['등이 보이게 매트 발 자리에 서기', '팔을 몸에서 조금 떼기', '삐 소리 세 번, 그대로 있기', '화면의 점 맞추기'], note: '겉모습을 잰 값이에요. 척추가 휜 각도는 아니에요.',
    read: (f, w, h, tracker) => ({ points: guessPoints(f.lm, w, h), scale: { cmPerPx: tracker.calibrate('standing') } }), values: (points, s) => backPhotoMetrics(points, s.scale), lines: (p) => PAIRS.map(([a, b]) => [p[a], p[b]]),
  },
  face: {
    step: 'face_photo', tab: '얼굴', name: '얼굴 사진', points: FACE_POINTS, pad: 0.5, lens: 0.2, view: 'face', az: 0, warm: ['jaw'], task: { kind: 'face' }, ready: (f) => (Math.abs(f.angles.yaw) > 2.5 ? '카메라를 똑바로 봐 주세요' : ''),
    say: '가까이 앉아 카메라를 봐 주세요', how: ['화면 가까이 앉아 카메라 보기', '입 다물고 힘 빼기', '삐 소리 세 번, 그대로 있기', '화면의 점 맞추기'], note: '겉모습을 잰 값이에요. 턱관절을 본 것은 아니에요.',
    read: (f, w, h) => ({ points: guessFacePoints(f.face, w, h), scale: { mmPerPx: mmPerPixel(f.j.irisPx), yaw: f.angles.yaw } }), values: (points, s) => facePhotoMetrics(points, s.scale),
    lines: (p, foot) => [[p.eyeR, p.eyeL], [p.mouthR, p.mouthL], [{ x: (p.eyeR.x + p.eyeL.x) / 2, y: (p.eyeR.y + p.eyeL.y) / 2 }, foot]],
  },
};

const valueList = (entries) => el('dl.dt-values', {}, entries.map(([k, m]) => { const [size, side] = sized(k, m.v); return el('div', {}, el('dt', { text: t(metricLabel(k)).replace(/^(등 사진|얼굴 사진) /, '') }), el('dd', { text: [side, size].filter(Boolean).join(' ') })); }));

export function mount(root, ctx) {
  const { config, audio, api } = ctx; let alive = true, rig = null, control = null, clearKeys = () => {}, still = null, figure = null, past = [], kind = ctx.route.params[0] === 'face' ? 'face' : 'back', turn = 0;
  const view = el('div.dt-page'); root.replaceChildren(view);
  const full = (on) => document.body.toggleAttribute('data-full', on);
  const closeAll = () => { clearKeys(); clearKeys = () => {}; rig?.close(); rig = null; full(false); };
  const drop = () => { turn++; figure?.free(); figure = null; };

  function intro() {
    const K = KINDS[kind], mine = past.filter((s) => s.summary?.metrics?.single && Object.keys(s.summary.metrics.single).some((k) => k.startsWith(kind === 'back' ? 'bp_' : 'fp_'))), last = mine.at(-1);
    const canvas = el('canvas.photo-figure', { 'aria-hidden': 'true' });
    drop(); const my = turn;
    view.replaceChildren(el('header.dt-head', {}, el('div', {}, el('h1', { text: t(K.name) }), el('p', { text: last ? t`마지막 사진은 ${dayLabel(last.date)}이에요.` : t`한 장 찍고 점을 맞춰요.` }))),
      el('div.photo-intro', {}, el('div.photo-words', {},
        el('div.chips', { role: 'group', 'aria-label': t`찍을 곳` }, Object.entries(KINDS).map(([id, k]) => el('button.chip', { type: 'button', 'aria-pressed': String(id === kind), onclick: () => { kind = id; intro(); view.querySelector('.chip[aria-pressed=true]').focus(); } }, t(k.tab)))),
        el('ol.photo-how', {}, K.how.map((text) => el('li', { text: t(text) }))),
        el('div.row', {}, el('button.btn.main.big', { type: 'button', onclick: () => void shoot() }, t`찍기`)),
        why(t`카메라 모델은 허리선이나 턱 끝을 잘 몰라서 손으로 맞춰요.`, t(K.note), t`사진은 저장하지 않고 점 자리와 값만 남겨요.`),
        last ? el('section', {}, valueList(Object.entries(last.summary.metrics.single).filter(([k]) => k.startsWith(kind === 'back' ? 'bp_' : 'fp_'))),
          el('div.row.photo-past', { role: 'group', 'aria-label': t`지난 사진` }, mine.slice(-6).reverse().map((s) => el('a.chip', { href: `#/result/${encodeURIComponent(s.id)}`, text: shortDay(s.date) })))) : null),
        canvas));
    void showFigureWhenSized(canvas, { pose: { from: 'stand' }, az: K.az, pad: [.04, .1, .04, .1] }).then((f) => { if (my !== turn || !f) { f?.free(); return; } figure = f; f.set({ focus: K.warm }); });
  }

  function trouble(title, steps) {
    drop();
    view.replaceChildren(el('section.trouble', { role: 'alert' }, el('h1', { text: title }), el('p', { text: steps.filter(Boolean).join(' ') }), el('button.btn.ink', { type: 'button', onclick: intro }, t`다시 하기`)));
  }

  async function shoot() {
    const K = KINDS[kind];
    drop(); view.replaceChildren(el('p.dt-say', { role: 'status', text: t`카메라를 여는 중` })); // first of all: a second press must not open a second camera
    await audio.unlock(); if (!alive) return;
    try { rig = await openRig({ config }); } catch (e) { if (alive) trouble(t(e.help?.title ?? '카메라를 열지 못했어요'), (e.help?.steps ?? [e.message]).map((s) => t(s))); return; }
    if (!alive) { rig.close(); rig = null; return; }
    control = createControl(); full(true);
    const hint = el('h1', { role: 'status', 'aria-live': 'polite', text: t(K.say) }), count = el('p.photo-count', { 'aria-hidden': 'true' });
    rig.video.classList.toggle('photo-mirror', K.view === 'face'); rig.video.classList.toggle('photo-hidden', Boolean(config.hideVideo));
    view.replaceChildren(el('section.photo-cam', {}, rig.video, hint, count, el('button.btn.ink.photo-stop', { type: 'button', onclick: () => control.press('stop') }, t`그만`)));
    void rig.video.play().catch(() => {});
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); control.press('stop'); } };
    document.addEventListener('keydown', onKey);
    let away = 0; const offCover = onCover((hidden) => { clearTimeout(away); if (hidden) away = setTimeout(() => control.press('stop'), 3000); }); // no camera behind a covered window
    clearKeys = () => { clearTimeout(away); offCover(); document.removeEventListener('keydown', onKey); };
    try {
      await rig.tracker.setTask({ ...K.task, average: config.average !== false });
      void audio.say(t(K.say), { interrupt: true });
      let since = null, said = 0;
      const r = await control.until((now) => {
        const f = rig.tracker.recent(400), ok = f.length > 0 && f.every((x) => x.ok && !K.ready(x));
        if (ok) { since ??= now; hint.textContent = t`그대로 계세요`; return now - since > 1500; }
        since = null; const h = t(gateHint(f.at(-1)) || (f.length ? K.ready(f.at(-1)) : ''));
        if (h) hint.textContent = h;
        if (h && now > 4000 && now - said > 7000) { said = now; void audio.say(h, { interrupt: true }); }
        return false;
      }, { timeout: 90000 });
      if (r.type === 'timeout') throw Object.assign(new Error('timeout'), { type: 'timeout' });
      for (let i = 3; i > 0; i--) { count.textContent = i; audio.count(); await control.sleep(1000); }
      const f = rig.tracker.recent(500).findLast((x) => x.ok && !K.ready(x)); if (!f) throw Object.assign(new Error('lost'), { type: 'timeout' });
      const c = document.createElement('canvas'); c.width = rig.video.videoWidth; c.height = rig.video.videoHeight; c.getContext('2d').drawImage(rig.video, 0, 0);
      still = { kind, canvas: c, w: c.width, h: c.height, ...K.read(f, c.width, c.height, rig.tracker), label: rig.camera.label, model: `pose_${rig.vision.model}`, delegate: rig.vision.delegate, at: serverTime() };
      audio.done(); void audio.say(t`찍었어요. 점을 맞춰 주세요`, { interrupt: true }); closeAll(); edit();
    } catch (e) {
      if (!alive) return; closeAll();
      if (e?.type === 'stop') intro();
      else trouble(t`사진을 찍지 못했어요`, [t(K.view === 'face' ? '얼굴이 화면 가운데에 크게 오게 앉아 주세요.' : '머리부터 발끝까지 보이게 서 주세요.'), e?.type ? '' : String(e?.message ?? '')]);
    }
  }

  function edit() {
    drop();
    const { canvas, w, h, points } = still, K = KINDS[still.kind]; let active = K.points[0][0];
    // Crop to the points so that a fingertip or a pointer can hit them.
    const xs = Object.values(points).map((p) => p.x), ys = Object.values(points).map((p) => p.y), pad = (Math.max(...ys) - Math.min(...ys)) * K.pad, x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad), vw = Math.min(w, Math.max(...xs) + pad) - x0, vh = Math.min(h, Math.max(...ys) + pad) - y0;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `${x0} ${y0} ${vw} ${vh}`); svg.setAttribute('class', 'photo-points'); const r = vh / 90, handles = {};
    const lines = K.lines(points, points[active]).map(() => { const l = document.createElementNS(NS, 'line'); l.setAttribute('stroke-width', vh / 420); svg.append(l); return l; });
    const pic = el('canvas'); pic.width = Math.round(vw); pic.height = Math.round(vh); pic.getContext('2d').drawImage(canvas, x0, y0, vw, vh, 0, 0, pic.width, pic.height);
    const lens = el('canvas.lens', { 'aria-hidden': 'true' }); lens.width = lens.height = 220;
    const named = el('p.photo-name', { 'aria-live': 'polite' }), values = el('div', { 'aria-live': 'polite' }), askAgain = (k) => t`점이 겹쳤거나 좌우가 바뀌었어요. ${t(K.points.find(([x]) => x === k)[1])} 쪽을 다시 봐 주세요.`;
    const draw = () => {
      const { metrics, foot, misplaced } = K.values(points, still);
      K.lines(points, foot).forEach(([a, b], i) => { for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) lines[i].setAttribute(k, v); });
      for (const [k, g] of Object.entries(handles)) { g.setAttribute('transform', `translate(${points[k].x} ${points[k].y})`); g.toggleAttribute('data-on', k === active); }
      named.textContent = t(K.points.find(([k]) => k === active)[1]);
      const x = lens.getContext('2d'), s = vh * K.lens, p = points[active]; x.clearRect(0, 0, 220, 220); x.drawImage(canvas, p.x - s / 2, p.y - s / 2, s, s, 0, 0, 220, 220); x.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(); x.lineWidth = 1.5; x.beginPath(); x.moveTo(110, 84); x.lineTo(110, 136); x.moveTo(84, 110); x.lineTo(136, 110); x.stroke();
      values.replaceChildren(...[misplaced ? el('p.dt-say', { text: askAgain(misplaced) }) : null, valueList(Object.entries(metrics))].filter(Boolean));
    };
    const move = (k, dx, dy) => { points[k].x = Math.max(0, Math.min(w, points[k].x + dx)); points[k].y = Math.max(0, Math.min(h, points[k].y + dy)); active = k; draw(); };
    for (const [k, name] of K.points) {
      const g = document.createElementNS(NS, 'g'); g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); g.setAttribute('aria-label', t`${t(name)}. 화살표 키로 옮기기`); g.innerHTML = `<circle class="hit" r="${r * 2.6}"/><circle class="ring" r="${r}" stroke-width="${r / 3}"/><circle class="core" r="${r / 5}"/>`;
      g.addEventListener('pointerdown', (e) => { e.preventDefault(); g.setPointerCapture(e.pointerId); active = k; g.focus(); draw(); });
      g.addEventListener('pointermove', (e) => { if (!g.hasPointerCapture(e.pointerId)) return; const s = vw / svg.getBoundingClientRect().width; move(k, e.movementX * s, e.movementY * s); });
      g.addEventListener('focus', () => { active = k; draw(); });
      g.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); const q = e.shiftKey ? 8 : 1; move(k, d[0] * q, d[1] * q); } });
      handles[k] = g; svg.append(g);
    }
    const save = async () => {
      const { metrics, parts = {}, misplaced } = K.values(points, still); if (misplaced) { ctx.toast(askAgain(misplaced), 'warn', 8000); return; }
      const s = createSession({ kind: 'free', app: { model: still.model, delegate: still.delegate }, env: { place: config.place ?? '', cameraLabel: still.label, note: K.name, frame: { w, h } }, onSaveError: (e) => ctx.toast(e.message, 'warn', 8000) });
      s.addCapture({ stepId: K.step, phase: 'single', repeat: 1, view: 'photo', source: 'main', startedAt: still.at, durationMs: 0, quality: { level: 'ok', reasons: [], validRatio: 1, n: 1 }, metrics: Object.fromEntries(Object.entries(metrics).map(([k, m]) => [k, { v: round(m.v, 2), n: 1, q: 'ok' }])), detail: { points: Object.fromEntries(Object.entries(points).map(([k, p]) => [k, { x: round(p.x, 1), y: round(p.y, 1) }])), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round(v, 1)])), ...Object.fromEntries(Object.entries(still.scale).map(([k, v]) => [k, round(v, 4)])) } });
      await s.settled(); if (s.failed) return;
      still = null; ctx.toast(t`저장했어요. 사진은 지웠어요.`); ctx.navigate(`#/result/${s.doc.id}`);
    };
    view.replaceChildren(el('header.dt-head', {}, el('div', {}, el('h1', { text: t`점 맞추기` }), el('p', { text: still.kind === 'face' ? t`점을 끌어 맞춰요. 내 오른쪽이 화면 왼쪽이에요.` : t`점을 끌어 맞춰요.`, title: t`점을 고르고 화살표 키로도 옮겨요. Shift를 누르면 크게 움직여요.` })),
      el('div.row', {}, el('button.btn.bare', { type: 'button', onclick: () => { still = null; intro(); } }, t`버리고 다시`), el('button.btn.main', { type: 'button', onclick: async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await save(); } finally { b.disabled = false; } } }, t`저장`))),
      el('div.photo-edit', { style: { '--ar': round(vw / vh, 4) } }, el('div.photo-pic', {}, pic, svg), el('div.photo-side', {}, lens, named, values, why(t(K.note), t`같은 날 두세 번 저장하면 내 손이 흔들리는 폭을 알 수 있어요.`))));
    draw();
  }

  api.sessions().then(({ sessions }) => { if (!alive) return; past = sessions; intro(); }, (e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; still = null; drop(); control?.press('stop'); closeAll(); audio.hush(); };
}
