// The tab of the Mac: finding it, and the three things the phone does for it. Its parts lie ready in index.html, because the camera and the scanner live in them.
import { t } from '../shared/i18n.mjs';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { picture, signs } from './art.mjs';
import { createCamera } from './camera.mjs';
import { computerOf, modes, needsConsent, parsePairing } from './connection.mjs';
import { beep, browser, canAdd, ios, safari, standalone, wayOut } from './device.mjs';
import { createKeeper } from './keeper.mjs';
import { painScale } from './pain.mjs';
import { scanner } from './scanner.mjs';
import { createSensor, placementText } from './sensor.mjs';
import { stage, stills } from './stage.mjs';

const $ = id => document.getElementById(id);

/** ctx: { notebook, store, toast, wakeful, changed(), bring() → may the Mac have the screen now, home(), holds() → is there anything of the person's own here, wipe() }. seen: { install, camera } what was said before. */
export function createMac(ctx, { seen, installPrompt: offer = null }) {
const names = { camera: t`옆에서 보기`, sensor: t`몸에 대고 재기`, remote: t`리모컨` };
const guide = ['install-share', 'install-add', 'install-open'];
// One likely cause at a time: what it is, and what to do about it.
const causes = [
  () => [t`맥과 같은 와이파이에 연결하세요`, t`폰의 와이파이 이름이 맥과 같아야 해요.`],
  () => [t`맥에서 코렉추를 열어 주세요`, t`맥이 잠들었으면 깨워 주세요.`],
  () => [t`이 와이파이가 막는 것 같아요`, t`폰의 핫스팟을 켜고 맥을 연결해 보세요.`],
];
let screen = 'scan', mode = 'remote', pairing, known = null, failure = null, open = false;
let agreed = '', scanned = false; // agreed: the computer the person said yes to. scanned: its code was read in here, not opened as a link
let online = false, retries = 0, installPrompt = offer, scanLive = false, scanError = '';
let filming = false; // the camera ran until the Mac needed the phone for something else
let battery = null, cue = {}, notice = '', noticeTimer, sequence = 0, slow = false, slowTimer, endStills;
const acks = new Map(), { store, notebook } = ctx;

const keeper = createKeeper({
  hello: () => ({
    type: 'hello', page: 3, device: navigator.userAgent.match(/iPhone|iPad|iPod|Android/)?.[0] ?? (ios ? 'iPad' : t`휴대폰`), mode,
    caps: { camera: Boolean(navigator.mediaDevices?.getUserMedia), motion: Boolean(window.DeviceOrientationEvent), wakeLock: Boolean(navigator.wakeLock) },
  }),
  ready, lost, message(msg) { if (!notebook.message(msg)) command(msg); }, moved: remember,
});
const enqueue = (...args) => keeper.send(...args);
const figure = stage($('figure'));
const camera = createCamera({ enqueue, changed });
const sensor = createSensor({ enqueue, changed });
const scan = scanner($('scan-video'), next => { ctx.bring(true); if (ctx.holds() && needsConsent(next, known, true)) ask(next, true); else begin(next); }, refused => {
  scanLive = false;
  scanError = refused ? wayOut('camera') : t`카메라를 쓰는 다른 앱을 닫으세요.`;
  render(true);
});
const hurt = painScale($('pain'), { label: t`지금 얼마나 아파요?`, id: 'pain-word', changed: () => render() });

function state() {
  const details = mode === 'camera' ? camera.state() : mode === 'sensor' ? sensor.state() : { fps: 0, error: null };
  return { type: 'state', battery, visible: !document.hidden, ...details };
}

function changed() {
  enqueue(state());
  render();
  void ctx.wakeful.check();
}

function buttons(node, list) {
  const key = JSON.stringify(list.map(([label, , cls, sign, data]) => [label, cls, sign, data]));
  if (key === node.dataset.key) return;
  node.dataset.key = key;
  node.replaceChildren(...list.map(([label, action, cls = '', sign, data = {}]) =>
    el('button' + (cls && '.' + cls), { type: 'button', onclick: action, ...data }, sign && icon(sign, 24), label)));
}

/** What the words, the picture, the figure and the buttons are on every screen. */
function view() {
  const rescan = [t`QR 다시 찍기`, scanAgain, 'bare'];
  const later = [t`나중에`, leaveGuide, 'bare'], away = !online && t`맥과 다시 잇고 있어요`;
  const sleepy = away || ctx.wakeful.lost && t`화면이 저절로 꺼질 수 있어요.`;
  switch (screen) {
    case 'scan': return {
      title: t`맥 화면의 QR을 비추세요`, picture: scanLive ? null : 'scan', detail: scanError || t`맥과 이으면 자세도 함께 봐요.`,
      actions: scanLive ? [[t`취소`, () => { scan.stop(); scanLive = false; render(true); }, 'bare']]
        : [[t`카메라 켜기`, () => { scanLive = true; scanError = ''; render(); void scan.start(); }, 'main']],
    };
    case 'stranger': return {
      title: known ? t`다른 맥이에요. 바꿀까요?` : t`이 맥에 연결할까요?`, picture: 'pair',
      detail: [ctx.holds() && (notebook.waiting || ctx.run.kept ? t`‘${computerOf(pairing)}’ 맥으로 이 폰의 운동 기록과 아픈 정도, 루틴을 보내요.` : t`이 폰의 달력이 ‘${computerOf(pairing)}’ 맥의 것으로 바뀌어요.`), !scanned && t`맥 화면의 QR을 직접 찍었을 때만 연결하세요.`].filter(Boolean).join(' '),
      actions: [[t`연결하기`, () => { agreed = pairing.fp; begin(pairing); }, 'main'], [t`연결하지 않기`, () => begin(known), 'bare']],
    };
    case 'connecting': return { title: t`맥에 연결해요`, picture: 'connecting', actions: slow ? [rescan] : [] };
    case 'trouble': {
      const spent = ['auth', 'forgotten', 'code'].includes(failure); // the phone was taken off, or only this one code was used before or is too old
      const [title, detail] = spent ? [t`맥에서 새 QR을 찍으세요`, failure === 'forgotten' ? t`맥에서 이 폰을 지워서, 폰의 기록도 지웠어요.` : failure === 'auth' ? t`이 폰의 연결이 지워졌어요.` : t`이 QR은 이미 썼거나 시간이 지났어요.`]
        : failure === 'replaced' ? [t`다른 창에서 이어졌어요`, t`여기서 쓰려면 다시 연결하세요.`] : failure === 'rate' ? [t`잠깐 쉬었다 해 보세요`, t`너무 여러 번 시도했어요.`] : causes[Math.floor(Math.max(0, retries - 1) / 2) % causes.length]();
      return { title, detail, picture: spent ? 'scan' : 'trouble',
        actions: spent ? [[t`QR 찍기`, scanAgain, 'main'], ...(known ? [[t`쓰던 맥에 연결`, () => begin(known), 'bare']] : [])] : [[t`다시 연결`, () => begin(pairing), 'main'], rescan] };
    }
    case 'modes': return { title: t`폰으로 무엇을 할까요?` };
    case 'camera': {
      const { text, tone } = camera.status;
      return camera.running ? { title: text, tone, detail: tone === 'warn' ? t`폰을 조금 더 멀리 두세요.` : tone === 'empty' ? t`폰이 옆모습을 보게 서 주세요.` : sleepy }
        : { title: text || t`옆에, 골반 높이로 세우세요`, detail: camera.refused ? wayOut('camera') : away || [t`영상은 폰 밖으로 나가지 않아요.`, ios && standalone() && !seen.camera && t`아이폰은 앱을 켤 때마다 카메라를 물어봐요.`].filter(Boolean).join(' '), figure: 'camera' };
    }
    case 'sensor': {
      const trouble = sensor.refused ? sensor.state().error + ' ' + wayOut('motion') : sensor.state().error || sleepy;
      // Every measurement has a place of its own, so there is nothing to show before the Mac has asked for one.
      if (!sensor.asked) return { title: t`댈 곳은 맥이 알려 줘요`, detail: trouble || t`맥에서 운동이나 측정을 시작하세요.`, figure: 'remote' };
      const place = placementText[sensor.placement]();
      return { title: sensor.placed ? sensor.label : place, figure: 'sensor:' + sensor.placement,
        detail: trouble || (sensor.placed ? place : sensor.running ? t`가만히 대고 있으면 각도가 나와요.` : t`폰이 각도를 재요.`) };
    }
    case 'remote': return { title: cue.title || (cue.big ? '' : t`리모컨`), big: cue.big, detail: notice || cue.text || sleepy || (cue.title || cue.big ? '' : t`맥에서 운동을 시작하세요.`), figure: cue.move || 'remote' };
    case 'pain': return { title: t`지금 얼마나 아파요?`, actions: [[t`알리기`, tellPain, 'main', undefined, hurt.value === null ? { 'aria-disabled': 'true', 'aria-describedby': 'pain-word' } : {}], [t`돌아가기`, () => choose(mode), 'bare']] };
    case 'install': return { title: t`홈 화면에 추가하기`, detail: t`다음엔 눌러서 바로 열어요.`, picture: 'home', actions: [[t`추가하기`, install, 'main'], later] };
    case 'install-share': return { title: t`홈 화면에 추가하기`, detail: browser === 'Chrome' ? t`주소 옆의 공유를 누르세요.` : safari >= 26 || !safari ? t`메뉴를 열고 공유를 누르세요.` : t`아래의 공유를 누르세요.`, picture: screen, actions: [[t`다음`, onward, 'main'], later] };
    case 'install-add': return { title: t`홈 화면에 추가를 누르세요`, detail: t`안 보이면 목록을 위로 미세요.`, picture: screen, actions: [[t`다음`, onward, 'main'], later] };
    case 'install-open': return { title: safari >= 26 ? t`‘웹 앱으로 열기’를 켜고, 추가를 누르세요` : t`추가를 누르세요`, detail: !known && notebook.waiting ? t`여기서 만든 것은 따라오지 않아요. 새 아이콘에서 다시 만드세요.` : t`다음엔 눌러서 바로 열어요.`, picture: screen, actions: [[t`다 했어요`, onward, 'main'], later] };
  }
}
const onward = () => { const next = guide[guide.indexOf(screen) + 1]; if (next) show(next); else leaveGuide(); };
function leaveGuide() { if (online) choose(mode); else { show(!known ? 'scan' : failure ? 'trouble' : 'connecting'); if (!known) ctx.home(); } }

function render(focus = false) {
  const now = view(), app = $('app');
  app.dataset.screen = screen;
  app.toggleAttribute('data-bare', screen.startsWith('install') || screen === 'pain' || screen === 'camera' && camera.running || screen === 'scan' && scanLive);
  if (open) ctx.bare();
  app.dataset.tone = now.tone ?? '';
  $('menu').hidden = !online || !modes.includes(screen);
  add.hidden = !known || !mayInstall() || camera.running || Boolean(cue.title || cue.big) || ![...modes, 'connecting', 'trouble'].includes(screen);
  $('scan-frame').hidden = screen !== 'scan' || !scanLive;
  $('camera-actions').hidden = screen !== 'camera';
  $('sensor-actions').hidden = screen !== 'sensor';
  $('remote-actions').hidden = screen !== 'remote';
  $('pain').hidden = screen !== 'pain';
  $('angle').hidden = screen !== 'sensor' || !sensor.placed;
  $('big').hidden = !now.big;
  $('big').textContent = now.big ?? '';
  $('title').textContent = now.title.replace('Wi-Fi', 'Wi-\u2060Fi'); // never broken at its hyphen
  $('detail').textContent = now.detail || '';
  figure.show(open ? now.figure ?? null : null);
  if ($('picture').dataset.name !== (now.picture ?? '')) {
    $('picture').dataset.name = now.picture ?? '';
    $('picture').replaceChildren(...(now.picture ? picture(screen === 'install-share' && ios && !safari ? 'home' : now.picture, { safari }) : [])); // where the others keep their share button is only said
  }
  if ($('dynamic').dataset.screen !== screen) $('dynamic').dataset.key = '';
  $('dynamic').dataset.screen = screen;
  buttons($('dynamic'), now.actions ?? []);
  paintChoices();
  if (focus && open) $('title').focus({ preventScroll: true });
}

/** The three things the phone can do, as pictures. */
function paintChoices() {
  const node = $('choices'), chooses = open && screen === 'modes';
  if (node.hidden === !chooses) return;
  node.hidden = !chooses;
  endStills?.(); endStills = null;
  if (!chooses) { node.replaceChildren(); return; }
  const list = modes.map(name => [el('canvas', { 'aria-hidden': 'true' }), name === 'sensor' ? 'sensor:' + sensor.placement : name, name]);
  node.replaceChildren(...list.map(([canvas, , name]) => el('button', { type: 'button', 'data-mode': name, 'aria-current': name === mode && 'true', onclick: () => choose(name) },
    canvas, el('span', {}, names[name], name === mode && el('small', { text: t`지금 사용 중` })), icon(name === mode ? 'check' : 'next', 24))));
  endStills = stills(list);
}

function show(next) {
  if (next === 'pain') hurt.reset();
  if (screen === 'scan' && next !== 'scan') { scan.stop(); scanLive = false; }
  screen = next;
  render(true);
  void ctx.wakeful.check();
}

function choose(next, announce = true) {
  if (!modes.includes(next)) return;
  if (mode !== next) {
    if (mode === 'camera') { filming = camera.running; camera.leave(); }
    if (mode === 'sensor') sensor.leave();
    if (next === 'camera' && filming) void camera.open();
  }
  mode = next;
  notice = '';
  if (mode === 'sensor') sensor.enter();
  show(mode);
  if (announce) enqueue({ type: 'mode', mode });
  enqueue(state());
}

function reset() {
  keeper.stop();
  online = false;
  clearTimeout(noticeTimer);
  forgetAcks();
  release();
}
function forgetAcks() { for (const timer of acks.values()) clearTimeout(timer); acks.clear(); }
/** Nothing of the last visit stays on: no camera, no sensor, no words. */
function release() {
  camera.leave();
  sensor.leave();
  sensor.forget();
  filming = false;
  cue = {};
}

function scanAgain() {
  reset();
  pairing = null;
  history.replaceState(history.state, '', location.pathname + location.search);
  show('scan');
}

function installedGuide() {
  seen.install = true;
  void store.save('install-seen', true);
  show(installPrompt ? 'install' : 'install-share');
}
const mayInstall = () => !standalone() && Boolean(canAdd || installPrompt);

/** Nothing is tried and nothing is sent before the answer. */
function ask(next, inHere = false) { reset(); pairing = next; scanned = inHere; show('stranger'); }

function begin(next, user = true) {
  if (!next) return scanAgain();
  reset();
  pairing = next;
  retries = 0;
  failure = null;
  if (user) { slow = false; clearTimeout(slowTimer); slowTimer = setTimeout(() => { slow = true; render(); }, 4000); show('connecting'); }
  keeper.begin(next);
  ctx.changed();
}

/** The code or the key in the address and in the storage. An iPhone's home screen keeps its own storage, so there the address has to carry it. Elsewhere it need not stay in the history. */
function remember(durable) {
  pairing = known = durable;
  history.replaceState(history.state, '', '#' + durable.fragment);
  void store.save('pairing', durable.fragment).then(() => ios ? null : store.load('pairing')).then(kept => {
    if (kept === durable.fragment && pairing === durable) history.replaceState(history.state, '', location.pathname + location.search);
  });
}

function ready(durable, again) {
  // The phone was empty when it began to look for this computer, and is not any more.
  if (agreed !== durable.fp && ctx.holds() && needsConsent(durable, known, true)) { ask(durable, scanned); ctx.bring(); ctx.changed(); return; }
  online = true;
  retries = 0;
  failure = null;
  remember(durable);
  notebook.connected();
  if (!seen.install && mayInstall() && ctx.bring()) installedGuide();
  else if (!again || !modes.includes(screen) && !['modes', 'pain'].includes(screen) && !screen.startsWith('install')) choose(mode, false);
  else { enqueue(state()); render(); }
  void ctx.wakeful.check();
  ctx.changed();
}

/** The Mac is away. For the first moment everything stays as it is: after a look at another app the line is back in a second. */
function lost({ reason, tries, was }) {
  online = false;
  notebook.gone();
  forgetAcks();
  failure = reason;
  retries = tries;
  if (reason === 'forgotten') { notebook.forget(); ctx.wipe(); if (!open || screen.startsWith('install')) ctx.toast(t`맥에서 이 폰을 지워서, 폰의 기록도 지웠어요.`); }
  if (reason === 'forgotten' || reason === 'auth') {
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!pairing.auth.token) failure = 'code'; // it says nothing about the Mac this phone knows
    else if (known?.auth.token === pairing.auth.token) { known = null; void store.drop('pairing'); }
    pairing = null;
    keeper.stop();
  }
  ctx.changed();
  if (was && reason === 'network') { cue = {}; render(); return; }
  release();
  if (screen === 'trouble') render(); else if (!screen.startsWith('install') && screen !== 'scan') show('trouble');
}

function feedback(text) {
  clearTimeout(noticeTimer);
  notice = text;
  if (mode === 'remote') render();
  noticeTimer = setTimeout(() => {
    notice = '';
    if (screen === 'remote') render();
  }, 4000);
}

function remote(action, value = null) {
  const urgent = action === 'stop' || action === 'pain';
  const id = urgent ? Date.now() + '-' + ++sequence : undefined;
  if (urgent && acks.size >= 8) return;
  if (!enqueue({ type: 'remote', action, id, value })) {
    feedback(t`맥에 전하지 못했어요.`);
    return;
  }
  if (urgent) {
    feedback(t`맥에 전하고 있어요.`);
    acks.set(id, setTimeout(() => {
      acks.delete(id);
      feedback(action === 'stop' ? t`몸을 멈추고 맥에서 Esc를 누르세요.` : t`맥에서 P를 누르세요.`);
    }, 2500));
  }
}

function command(msg) {
  switch (msg.type) {
    case 'mode':
      if (screen.startsWith('install') && modes.includes(msg.mode)) mode = msg.mode; // the guide stays; its last button opens what the Mac wants
      else { choose(msg.mode); if (msg.mode !== 'remote') ctx.bring(); }
      break;
    case 'record':
      if (mode === 'camera') camera.record(msg.on === true, msg.fps);
      if (mode === 'sensor') sensor.record(msg.on === true);
      break;
    case 'sensor':
      sensor.configure(msg);
      break;
    case 'zero':
      sensor.zero();
      break;
    case 'show': {
      const idle = !cue.title && !cue.big;
      cue = Object.fromEntries(['title', 'text', 'big', 'move'].map(key => [key, typeof msg[key] === 'string' ? msg[key].slice(0, 200) : '']));
      notice = '';
      if (mode === 'remote') render();
      if (idle && (cue.title || cue.big)) ctx.bring(); // a visit begins on the Mac
      break;
    }
    case 'beep':
      beep(msg.n);
      break;
    case 'ack':
      if (!acks.has(msg.id)) break;
      clearTimeout(acks.get(msg.id));
      acks.delete(msg.id);
      feedback(msg.ok ? t`맥에 전했어요.` :
        msg.reason === 'busy' ? t`맥 화면에서 먼저 답하세요.` : t`맥에서 운동을 시작하세요.`);
      break;
  }
}

async function install() {
  const prompt = installPrompt;
  installPrompt = null;
  await prompt?.prompt().catch(() => {});
  leaveGuide();
}

$('menu').setAttribute('aria-label', t`폰으로 할 일 바꾸기`);
$('menu').append(icon('phone', 24), t`바꾸기`);
$('menu').addEventListener('click', () => show('modes'));
const add = el('button', { id: 'add', type: 'button', hidden: true, onclick: installedGuide }, signs.add(), t`홈 화면에 추가`); $('menu').before(add);
$('camera-start').addEventListener('click', () => { if (ios && standalone() && !seen.camera) { seen.camera = true; void store.save('camera-said', true); } }, true);
buttons($('remote-actions'), [
  [t`다음`, () => remote('next'), 'main', 'next', { 'data-action': 'next' }],
  [t`잠깐 멈춤`, () => remote('pause'), '', 'pause', { 'data-action': 'pause' }],
  [t`다시`, () => remote('redo'), '', 'again', { 'data-action': 'redo' }],
  [t`건너뛰기`, () => remote('skip'), '', 'skip', { 'data-action': 'skip' }],
  [t`아파요`, () => show('pain'), '', undefined, { 'data-action': 'pain' }],
  [t`끝내기`, () => remote('stop'), 'bare', undefined, { 'data-action': 'stop' }],
]);

function tellPain() {
  if (hurt.value === null) { hurt.input.focus(); return; }
  const value = hurt.value;
  show('remote');
  remote('pain', value);
}

let from = null;
$('picture').addEventListener('pointerdown', event => { from = event.clientX; });
$('picture').addEventListener('pointerup', event => {
  const at = guide.indexOf(screen), moved = event.clientX - from;
  if (at < 0 || from === null) return;
  from = null;
  if (moved > 40) { if (at) show(guide[at - 1]); } else onward();
});

navigator.getBattery?.().then(manager => {
  function update() { battery = Number.isFinite(manager.level) ? manager.level : null; if (online) enqueue(state()); }
  manager.addEventListener('levelchange', update);
  update();
}).catch(() => {});

/** The page was away and is back, or the network is. */
function wake() {
  keeper.wake();
  if (mode === 'camera') camera.resume();
  if (mode === 'sensor') sensor.resume();
  figure.pause(false);
  if (online) enqueue(state());
  render();
}
addEventListener('online', wake);
addEventListener('pageshow', wake);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); return; } keeper.sleep(); figure.pause(true); if (online) enqueue(state()); });
setInterval(() => { if (online && notebook.waiting) notebook.retry(); }, 10_000);

return {
  get online() { return online; }, get known() { return Boolean(known || pairing); }, mayInstall, installedGuide, render: () => render(), send: enqueue,
  /** The tab is the one that is seen, or not any more. */
  look(on) { open = on; if (!on && scanLive) { scan.stop(); scanLive = false; } render(on); },
  offer(prompt) { installPrompt = prompt; if (online && !seen.install && !standalone() && ctx.bring()) installedGuide(); },
  /** kept: the Mac this phone knows. Returns true when the person came here for the Mac: with a code, or with a question to answer. */
  start(kept) {
    const initial = parsePairing(location.hash);
    known = parsePairing(kept);
    // An icon on the home screen keeps the address it was made with for ever; what was scanned since then counts more.
    const first = known && initial?.auth.token && standalone() ? known : initial;
    if (first && first !== known && needsConsent(first, known, ctx.holds())) { ask(first); return true; }
    if (first || known) { begin(first || known); return Boolean(first && !first.auth.token); }
    show('scan'); return false;
  },
};
}
