// Placing the computer: the person stands in front of it and their own picture says what is still missing, one thing at a time,
// in words that can be read from the mat and are spoken as well. At the end the place is remembered, so that every later day is seen the same way.
import { t } from '../../shared/i18n.mjs';
import { LM, framing } from '../../shared/landmarks.mjs';
import { readPlaces } from '../../shared/places.mjs';
import { lightCheck, lightHint, switchPicture } from './camera.js';
import { gateHint } from './capture.js';
import { covered, onCover } from './cover.js';
import { icon } from './icons.js';
import { el } from './lib.js';
import { openRig } from './rig.js';

const NEAR = .84, FAR = .5, ASIDE = .04, STEADY = 900, STILL = 2500, GIVE_UP = 9000; // sizes as parts of the picture's height, times in ms
const BONES = [[LM.shoulderL, LM.shoulderR], [LM.hipL, LM.hipR], [LM.shoulderL, LM.hipL], [LM.shoulderR, LM.hipR], [LM.hipL, LM.kneeL], [LM.kneeL, LM.ankleL], [LM.hipR, LM.kneeR], [LM.kneeR, LM.ankleR]];
const JOINTS = [...new Set(BONES.flat())];
const up = (lm, wrist, shoulder) => lm[wrist].y < lm[shoulder].y - .04;

/** What to do next, or '' when this part is fine. The first one that says something is on the screen. */
const CHECKS = [
  { id: 'body', name: '온몸', say: (f) => (f?.lm && f.ok ? '' : gateHint(f)) },
  { id: 'far', name: '거리', say: (f) => { const { size } = framing(f.lm); return size > NEAR ? t`한 걸음 뒤로` : size < FAR ? t`한 걸음 앞으로` : ''; } },
  { id: 'middle', name: '가운데', say: (f) => { const off = framing(f.lm).x - .5; return Math.abs(off) < ASIDE ? '' : off < 0 ? t`왼쪽으로 조금` : t`오른쪽으로 조금`; } },
  { id: 'light', name: '밝기', soft: true, say: (f, light) => lightHint(light) },
  { id: 'hand', name: '오른손 들기', soft: true, say: (f) => (up(f.lm, LM.wristR, LM.shoulderR) && !up(f.lm, LM.wristL, LM.shoulderL) ? '' : up(f.lm, LM.wristL, LM.shoulderL) ? t`다른 손이에요. 오른손을 들어 주세요` : t`오른손을 들어 주세요`) },
];

/** Asks for the camera itself. onready(result) after the place is stored, onskip() when the person leaves it for later. Returns the cleanup. */
export function placing(host, ctx, { onready, onskip }) {
  const { config, audio } = ctx; let alive = true, rig = null, off = () => {}, timer = 0, i = 0, since = null, stuck = null, spoken = '', spokenAt = 0, still = null, away = 0, asleep = false, done = false;
  const big = el('h1', { tabindex: '-1' }), sub = el('p.quiet-text', { role: 'status' }), bar = el('i'), hold = el('div.placing-hold', { 'aria-hidden': 'true' }, bar), row = el('div.placing-row');
  const marks = el('ol.placing-marks', { 'aria-label': t`확인할 것` }, CHECKS.map((c) => el('li', {}, el('i.tick', {}, icon('check', 18)), el('span', { text: t(c.name) })))), canvas = el('canvas', { 'aria-hidden': 'true' }), picture = el('div.placing-picture', {}, canvas);
  const later = el('button.btn.bare', { type: 'button', onclick: () => { audio.hush(); onskip(); } }, t`나중에`);
  const node = el('section.placing', {}, el('div.placing-words', {}, places(), big, sub, hold, row, later), picture, marks); host.replaceChildren(node);

  /** Somebody with more than one room says which one this is. */
  function places() {
    const { list, place } = readPlaces(config); if (list.length < 2) return null;
    const chips = list.map(({ id, name }) => el('button.chip', { type: 'button', 'aria-pressed': String(id === place), onclick: () => { void ctx.setConfig({ place: id }); chips.forEach((c, k) => c.setAttribute('aria-pressed', String(list[k].id === id))); waived.clear(); restart(); } }, name));
    return el('div.placing-places', { role: 'group', 'aria-label': t`어느 곳` }, chips);
  }
  const waived = new Set(); // what could not be had here: light, a hand that is seen
  const restart = () => { i = 0; since = stuck = still = null; };
  function word(text, more = '') {
    if (big.textContent !== text) big.textContent = text; sub.textContent = more;
    const time = performance.now(); if (text !== spoken || time - spokenAt > 6500) { spoken = text; spokenAt = time; void audio.say(more ? `${text}. ${more}` : text, { interrupt: true }); }
  }

  async function open() {
    row.replaceChildren(); picture.dataset.state = 'wait'; big.textContent = t`카메라를 켜고 있어요`; sub.textContent = ''; void audio.unlock();
    try { rig = await openRig({ config }); } catch (e) { if (alive) trouble(e.help ?? { title: t`카메라가 켜지지 않아요`, steps: [e.message] }); return; }
    if (!alive || asleep) { rig.close(); rig = null; return; }
    rig.video.classList.remove('st-hidden'); picture.prepend(rig.video); picture.dataset.state = 'on'; void rig.video.play().catch(() => {});
    picture.style.aspectRatio = `${rig.video.videoWidth || 16} / ${rig.video.videoHeight || 9}`;
    await rig.tracker.setTask({ kind: 'body', view: 'front', need: 'fullbody', average: config.average !== false }); if (!alive) return;
    waived.clear(); restart(); off = rig.tracker.onFrame(look); timer = setInterval(() => { if (rig.camera.ended) { stop(); trouble({ title: t`카메라가 꺼졌어요`, steps: [] }); } }, 700);
  }
  function stop() { off(); off = () => {}; clearInterval(timer); rig?.close(); rig = null; }
  function trouble({ title, steps, settings }) {
    stop(); picture.dataset.state = 'off'; big.textContent = title; sub.textContent = steps.join(' ');
    const list = settings && window.shell; // the list itself is one press away
    row.replaceChildren(...(settings ? [switchPicture()] : []), ...(list ? [el('button.btn.main.big', { type: 'button', onclick: () => void window.shell.openPrivacySettings('camera') }, t`설정 열기`)] : []), el(`button.btn.big${list ? '' : '.main'}`, { type: 'button', onclick: () => void open() }, t`다시 켜기`));
    row.querySelector('button').focus();
  }

  function look(frame) {
    const time = performance.now(), light = lightCheck(rig.video); let help = '', at = -1;
    if (still === null) {
      // everything before the current step has to stay right; the hand is only asked for at the end
      for (let k = 0; k <= i && !help; k++) { if (!waived.has(k)) help = CHECKS[k].say(frame, light); if (help) at = k; }
      if (help) {
        since = null; if (at < i) i = at;
        stuck ??= time; if (CHECKS[at].soft && time - stuck > GIVE_UP) { waived.add(at); stuck = null; i++; } // a dark room or a hidden hand shall not end it here
        else word(help, at === 0 && frame && !frame.lm ? t`머리부터 발까지 보이게요` : '');
      } else { stuck = null; word(t`좋아요. 그대로 계세요`); since ??= time; if (time - since > (i === 4 ? 500 : STEADY)) { since = null; i++; audio.tick(); } }
      if (i >= CHECKS.length) { still = time; word(t`좋아요. 손 내리고 가만히`); }
    } else if (!frame.lm || !frame.ok) restart();
    else if (time - still > STILL) { void keep(frame.lm); return; }
    bar.style.width = `${still === null ? (i / CHECKS.length) * 100 : 100}%`; hold.toggleAttribute('data-still', still !== null);
    [...marks.children].forEach((m, k) => { m.dataset.state = k < i ? 'done' : k === i ? 'now' : 'todo'; }); node.dataset.step = still === null ? CHECKS[i].id : ''; draw(frame);
  }
  async function keep(lm) {
    done = true; off(); off = () => {}; rig.tracker.calibrate('standing'); const spot = framing(lm), place = config.place ?? '', today = ctx.today();
    await ctx.setConfig({ setupDone: today, body: rig.tracker.body, cameraId: rig.camera.deviceId, frameRef: { ...(config.frameRef ?? {}), [place]: { ...spot, at: today, camera: rig.camera.label } } });
    if (!alive) return;
    big.textContent = t`여기예요`; sub.textContent = t`발 자리를 테이프로 표시해 두면 내일도 같은 곳이에요.`; hold.hidden = true; audio.done(); void audio.say(t`여기예요. 이 자리를 기억할게요.`, { interrupt: true });
    row.replaceChildren(el('button.btn.main.big', { type: 'button', onclick: () => { stop(); onready({ place, spot }); } }, t`다음`)); later.remove(); row.querySelector('button').focus();
  }

  /** On the picture: the plumb line in the middle, where head and feet belong, and what the app recognises of the person. */
  function draw(frame) {
    const r = Math.min(2, devicePixelRatio || 1), W = Math.round(canvas.clientWidth * r), H = Math.round(canvas.clientHeight * r); if (!W) return; if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d'), css = getComputedStyle(canvas), line = (width, color, ...ps) => { g.lineWidth = width * r; g.strokeStyle = color; g.beginPath(); ps.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    g.clearRect(0, 0, W, H); g.lineCap = 'round'; const white = '#fff', accent = css.getPropertyValue('--accent').trim(), lm = frame?.lm, X = (p) => (1 - p.x) * W, Y = (p) => p.y * H;
    if (lm) {
      for (const [a, b] of BONES) if (lm[a].visibility > .5 && lm[b].visibility > .5) line(2.2, white, [X(lm[a]), Y(lm[a])], [X(lm[b]), Y(lm[b])]);
      g.fillStyle = white; for (const k of JOINTS) if (lm[k].visibility > .5) { g.beginPath(); g.arc(X(lm[k]), Y(lm[k]), 4.5 * r, 0, 7); g.fill(); }
      if (i === 2) { const spot = framing(lm), x = (1 - spot.x) * W, y = Math.min(H * .95, spot.foot * H + 12 * r); line(2.2, white, [x, y], [W / 2, y]); for (const e of [x, W / 2]) line(2.2, white, [e, y - 7 * r], [e, y + 7 * r]); }
    }
    for (const y of [.07, .955]) line(1.6, white, [W * .34, H * y], [W * .66, H * y]);
    line(2, accent, [W / 2, 0], [W / 2, H * .9]); g.fillStyle = accent; g.beginPath(); g.moveTo(W / 2 - 6 * r, H * .9); g.quadraticCurveTo(W / 2 - 7 * r, H * .925, W / 2, H * .95); g.quadraticCurveTo(W / 2 + 7 * r, H * .925, W / 2 + 6 * r, H * .9); g.fill();
  }

  // Nobody can place themselves in front of a covered window: the camera goes off, and on again when the window is back.
  const cover = (hidden) => {
    clearTimeout(away);
    if (hidden) { audio.hush(); away = setTimeout(() => { asleep = true; stop(); }, 3000); } else if (asleep) { asleep = false; if (!done) void open(); }
  };
  const offCover = onCover(cover); if (covered()) cover(true);
  void open(); big.focus({ preventScroll: true });
  return () => { alive = false; clearTimeout(away); offCover(); stop(); audio.hush(); };
}
