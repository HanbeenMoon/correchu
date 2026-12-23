import { BRAND } from '../shared/brand.mjs';
import { pickLang, setLang, t } from '../shared/i18n.mjs';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { picture, thread } from './art.mjs';
import { createCamera } from './camera.mjs';
import { connect, modes, needsConsent, parsePairing } from './connection.mjs';
import { scanner } from './scanner.mjs';
import { createSensor, placementText } from './sensor.mjs';
import { stage, stills } from './stage.mjs';
import { drop, load, save } from './storage.mjs';

if (window.top !== window) { document.documentElement.replaceChildren(); throw new Error('framed'); } // nobody else's page may hold this one
const $ = id => document.getElementById(id);
const lang = pickLang(null, navigator.language);
setLang(lang, lang === 'ko' ? null : (await import('../shared/en.mjs')).default);
document.documentElement.lang = lang;
document.title = lang === 'en' ? BRAND.nameEn : BRAND.name;
document.querySelector('meta[name=apple-mobile-web-app-title]').content = document.title;

const agent = navigator.userAgent;
const ios = /iPhone|iPad|iPod/.test(agent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const safari = ios && !/CriOS|FxiOS|EdgiOS/.test(agent) && Number(agent.match(/Version\/(\d+)/)?.[1] ?? 27);
if (/Android/.test(agent)) document.querySelector('link[rel=manifest]').href = './manifest-android.webmanifest';
const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const names = { camera: t`옆에서 보기`, sensor: t`몸에 대고 재기`, remote: t`리모컨` };
const guide = ['install-share', 'install-add', 'install-open'];
// One likely cause at a time: what it is, and what to do about it.
const causes = [
  () => [t`맥과 같은 와이파이에 연결하세요`, t`폰의 와이파이 이름이 맥과 같아야 해요.`],
  () => [t`맥에서 주추를 열어 주세요`, t`맥이 잠들었으면 깨워 주세요.`],
  () => [t`이 와이파이가 막는 것 같아요`, t`폰의 핫스팟을 켜고 맥을 연결해 보세요.`],
];
let screen = 'connecting', mode = 'remote', pairing, known, wire, retry, failure;
let online = false, retries = 0, installSeen = true, installPrompt, scanLive = false, scanError = false;
let filming = false; // the camera ran until the Mac needed the phone for something else
let battery = null, wake, pendingWake, wakeLost = false, audio, cue = {}, notice = '', noticeTimer, sequence = 0, slow = false, slowTimer, endStills;
const acks = new Map();
const enqueue = (...args) => wire?.send(...args);

const figure = stage($('figure'));
const camera = createCamera({ enqueue, changed, resumed: () => render() });
const sensor = createSensor({ enqueue, changed });
const scan = scanner($('scan-video'), begin, () => {
  scanLive = false;
  scanError = true;
  render(true);
});

function state() {
  const details = mode === 'camera' ? camera.state() : mode === 'sensor' ? sensor.state() : { fps: 0, error: null };
  return { type: 'state', battery, visible: !document.hidden, ...details };
}

function changed() {
  enqueue(state());
  render();
  void awake();
}

function buttons(node, list) {
  const key = JSON.stringify(list.map(([label, , cls, sign]) => [label, cls, sign]));
  if (key === node.dataset.key) return;
  node.dataset.key = key;
  node.replaceChildren(...list.map(([label, action, cls = '', sign, data = {}]) =>
    el('button' + (cls && '.' + cls), { type: 'button', onclick: action, ...data }, sign && icon(sign, 24), label)));
}

/** What the words, the picture, the figure and the buttons are on every screen. */
function view() {
  const rescan = [t`QR 다시 찍기`, scanAgain, 'bare'];
  const later = [t`나중에`, () => choose(mode), 'bare'];
  const sleepy = wakeLost && t`화면이 저절로 꺼질 수 있어요.`;
  switch (screen) {
    case 'scan': return {
      title: t`맥 화면의 QR을 비추세요`, picture: scanLive ? null : 'scan', detail: scanError ? t`카메라를 허용해 주세요.` : '',
      actions: scanLive ? [[t`취소`, () => { scan.stop(); scanLive = false; render(true); }, 'bare']]
        : [[t`카메라 켜기`, () => { scanLive = true; scanError = false; render(); void scan.start(); }, 'main']],
    };
    case 'stranger': return {
      title: known ? t`다른 맥이에요. 바꿀까요?` : t`이 맥에 연결할까요?`, detail: t`맥 화면의 QR을 직접 찍었을 때만 연결하세요.`, picture: 'connecting',
      actions: [[t`연결하기`, () => begin(pairing), 'main'], [t`연결하지 않기`, () => begin(known), 'bare']],
    };
    case 'connecting': return { title: t`맥에 연결해요`, picture: 'connecting', actions: slow ? [rescan] : [] };
    case 'trouble': {
      const spent = failure === 'auth' || failure === 'code'; // the phone was taken off, or only this one code was used before or is too old
      const [title, detail] = spent ? [t`맥에서 새 QR을 찍으세요`, failure === 'auth' ? t`이 폰의 연결이 지워졌어요.` : t`이 QR은 이미 썼거나 시간이 지났어요.`]
        : failure === 'rate' ? [t`잠깐 쉬었다 해 보세요`, t`너무 여러 번 시도했어요.`] : causes[(Math.max(1, retries) - 1) % causes.length]();
      return { title, detail, picture: spent ? 'scan' : 'trouble',
        actions: spent ? [[t`QR 찍기`, scanAgain, 'main'], ...(known ? [[t`쓰던 맥에 연결`, () => begin(known), 'bare']] : [])] : [[t`다시 연결`, () => begin(pairing, false), 'main'], rescan] };
    }
    case 'modes': return { title: t`폰으로 무엇을 할까요?` };
    case 'camera': {
      const { text, tone } = camera.status;
      return camera.running ? { title: text, tone, detail: tone === 'warn' ? t`폰을 조금 더 멀리 두세요.` : tone === 'empty' ? t`폰이 옆모습을 보게 서 주세요.` : sleepy }
        : { title: text || t`옆에, 골반 높이로 세우세요`, detail: t`영상은 폰 밖으로 나가지 않아요.`, figure: 'camera' };
    }
    case 'sensor': return {
      title: sensor.running ? sensor.label : placementText[sensor.placement](), figure: 'sensor:' + sensor.placement,
      detail: sensor.state().error || sleepy || (sensor.running ? placementText[sensor.placement]() : t`폰이 기울기를 재요.`),
    };
    case 'remote': return { title: cue.title || (cue.big ? '' : t`리모컨`), big: cue.big, detail: notice || cue.text || sleepy || (cue.title || cue.big ? '' : t`맥에서 운동을 시작하세요.`), figure: cue.move || 'remote' };
    case 'pain': return { title: t`지금 얼마나 아파요?`, actions: [[t`알리기`, () => { const value = Number($('pain').querySelector('input').value); show('remote'); remote('pain', value); }, 'main'], [t`돌아가기`, () => choose(mode), 'bare']] };
    case 'install': return { title: t`홈 화면에 추가하기`, detail: t`다음엔 눌러서 바로 열어요.`, picture: 'home', actions: [[t`추가하기`, install, 'main'], later] };
    case 'install-share': return { title: t`홈 화면에 추가하기`, detail: safari >= 26 ? t`메뉴를 열고 공유를 누르세요.` : t`아래의 공유를 누르세요.`, picture: screen, actions: [[t`다음`, onward, 'main'], later] };
    case 'install-add': return { title: t`홈 화면에 추가를 누르세요`, detail: t`안 보이면 목록을 위로 미세요.`, picture: screen, actions: [[t`다음`, onward, 'main'], later] };
    case 'install-open': return { title: t`켜고, 추가를 누르세요`, detail: t`다음엔 눌러서 바로 열어요.`, picture: screen, actions: [[t`다 했어요`, onward, 'main'], later] };
  }
}
const onward = () => { const next = guide[guide.indexOf(screen) + 1]; if (next) show(next); else choose(mode); };

function render(focus = false) {
  const now = view(), app = $('app');
  app.dataset.screen = screen;
  app.dataset.tone = now.tone ?? '';
  $('menu').hidden = !online || !modes.includes(screen);
  $('scan-frame').hidden = screen !== 'scan' || !scanLive;
  $('camera-actions').hidden = screen !== 'camera';
  $('sensor-actions').hidden = screen !== 'sensor';
  $('remote-actions').hidden = screen !== 'remote';
  $('pain').hidden = screen !== 'pain';
  $('angle').hidden = screen !== 'sensor' || !sensor.running;
  $('big').hidden = !now.big;
  $('big').textContent = now.big ?? '';
  $('title').textContent = now.title;
  $('detail').textContent = now.detail || '';
  figure.show(now.figure ?? null);
  if ($('picture').dataset.name !== (now.picture ?? '')) {
    $('picture').dataset.name = now.picture ?? '';
    $('picture').replaceChildren(...(now.picture ? picture(now.picture, { safari }) : []));
  }
  if ($('dynamic').dataset.screen !== screen) $('dynamic').dataset.key = '';
  $('dynamic').dataset.screen = screen;
  buttons($('dynamic'), now.actions ?? []);
  paintChoices();
  if (focus) $('title').focus({ preventScroll: true });
}

/** The three things the phone can do, as pictures. */
function paintChoices() {
  const node = $('choices'), open = screen === 'modes';
  if (node.hidden === !open) return;
  node.hidden = !open;
  endStills?.(); endStills = null;
  if (!open) { node.replaceChildren(); return; }
  const list = modes.map(name => [el('canvas', { 'aria-hidden': 'true' }), name === 'sensor' ? 'sensor:' + sensor.placement : name, name]);
  node.replaceChildren(...list.map(([canvas, , name]) => el('button', { type: 'button', 'data-mode': name, 'aria-pressed': String(name === mode), onclick: () => choose(name) }, canvas, el('span', { text: names[name] }))));
  endStills = stills(list);
}

function show(next) {
  if (screen === 'scan' && next !== 'scan') { scan.stop(); scanLive = false; }
  screen = next;
  render(true);
  void awake();
}

function choose(next, announce = true) {
  if (!modes.includes(next) || !online) return;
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
  clearTimeout(retry);
  wire?.close();
  wire = null;
  online = false;
  clearTimeout(noticeTimer);
  for (const timer of acks.values()) clearTimeout(timer);
  acks.clear();
  camera.leave();
  sensor.leave();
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
  installSeen = true;
  void save('install-seen', true);
  show(installPrompt ? 'install' : 'install-share');
}

function begin(next, user = true) {
  if (!next) return scanAgain();
  reset();
  pairing = next;
  if (user) retries = 0;
  if (user || retries === 0) { slow = false; clearTimeout(slowTimer); slowTimer = setTimeout(() => { slow = true; render(); }, 4000); show('connecting'); }
  function disconnected(reason) {
    reset();
    failure = reason;
    retries++;
    if (reason === 'auth') {
      history.replaceState(history.state, '', location.pathname + location.search);
      if (!pairing.auth.token) failure = 'code'; // it says nothing about the Mac this phone knows
      else if (known?.auth.token === pairing.auth.token) { known = null; void drop('pairing'); }
      pairing = null;
    } else if (reason === 'network' && pairing.auth.token && retries <= 3) {
      const again = pairing;
      retry = setTimeout(() => { if (!document.hidden) begin(again, false); }, 700 * 2 ** retries);
    }
    show('trouble');
  }
  const device = agent.match(/iPhone|iPad|iPod|Android/)?.[0] ?? (ios ? 'iPad' : t`휴대폰`);
  try {
    wire = connect(next, {
      hello: () => ({
        type: 'hello', device, mode,
        caps: { camera: Boolean(navigator.mediaDevices?.getUserMedia), motion: Boolean(window.DeviceOrientationEvent), wakeLock: Boolean(navigator.wakeLock) },
      }),
      ready(durable) {
        online = true;
        retries = 0;
        pairing = known = durable;
        history.replaceState(history.state, '', '#' + durable.fragment);
        // An iPhone's home screen keeps its own storage, so there the address has to carry the key. Elsewhere it need not stay in the history.
        void save('pairing', durable.fragment).then(() => ios ? null : load('pairing')).then(kept => {
          if (kept === durable.fragment && pairing === durable) history.replaceState(history.state, '', location.pathname + location.search);
        });
        if (!installSeen && !standalone() && (safari || installPrompt)) installedGuide();
        else choose(mode, false);
      },
      command,
      ended: disconnected,
    });
  } catch {
    disconnected('network');
  }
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
      else choose(msg.mode);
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
    case 'show':
      cue = Object.fromEntries(['title', 'text', 'big', 'move'].map(key => [key, typeof msg[key] === 'string' ? msg[key].slice(0, 200) : '']));
      notice = '';
      if (mode === 'remote') render();
      break;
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

async function awake() {
  const wants = () => online && !document.hidden;
  if (!wants()) {
    if (wake) { const lock = wake; wake = null; await lock.release().catch(() => {}); }
    wakeLost = false;
    return;
  }
  if (pendingWake || wake && !wake.released || wakeLost) return;
  pendingWake = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!wants()) { await lock.release(); return; }
    wake = lock;
    lock.addEventListener('release', () => {
      if (wake !== lock) return;
      wake = null;
      wakeLost = true;
      render();
    }, { once: true });
  } catch {
    wakeLost = wants();
    render();
  } finally { pendingWake = false; }
}

function beep(count) {
  if (audio?.state !== 'running') return;
  for (let i = 0; i < Math.min(8, Math.max(1, Math.round(count) || 1)); i++) {
    const start = audio.currentTime + .03 + i * .22;
    const sound = audio.createOscillator(), volume = audio.createGain();
    sound.frequency.value = 740;
    sound.connect(volume).connect(audio.destination);
    volume.gain.setValueAtTime(.12, start);
    volume.gain.exponentialRampToValueAtTime(.001, start + .14);
    sound.start(start);
    sound.stop(start + .15);
  }
}

async function install() {
  const prompt = installPrompt;
  installPrompt = null;
  await prompt?.prompt().catch(() => {});
  choose(mode);
}

$('menu').setAttribute('aria-label', t`다른 일 고르기`);
$('menu').append(icon('phone', 24));
$('menu').addEventListener('click', () => show('modes'));
buttons($('remote-actions'), [
  [t`다음`, () => remote('next'), 'main', 'next', { 'data-action': 'next' }],
  [t`잠깐 멈춤`, () => remote('pause'), '', 'pause', { 'data-action': 'pause' }],
  [t`다시`, () => remote('redo'), '', 'again', { 'data-action': 'redo' }],
  [t`건너뛰기`, () => remote('skip'), '', 'skip', { 'data-action': 'skip' }],
  [t`아파요`, () => show('pain'), '', undefined, { 'data-action': 'pain' }],
  [t`끝내기`, () => remote('stop'), 'bare', undefined, { 'data-action': 'stop' }],
]);

/** The bob of the plumb line is the handle: from not at all to the worst. */
{
  const words = [t`안 아파요`, t`조금 아파요`, t`꽤 아파요`, t`많이 아파요`, t`가장 아파요`];
  const input = el('input', { type: 'range', min: 0, max: 10, step: 1, value: 0, 'aria-label': t`지금 얼마나 아파요?` });
  const number = el('output.number'), word = el('p'), line = thread();
  const paint = () => {
    const value = Number(input.value);
    number.textContent = value;
    word.textContent = words[value === 0 ? 0 : value === 10 ? 4 : Math.ceil(value / 3)];
    input.setAttribute('aria-valuetext', value + ', ' + word.textContent);
    $('pain').style.setProperty('--at', value / 10);
  };
  input.addEventListener('input', paint);
  $('pain').append(number, word, el('div.scale', {}, line, input));
  paint();
}

let from = null;
$('picture').addEventListener('pointerdown', event => { from = event.clientX; });
$('picture').addEventListener('pointerup', event => {
  const at = guide.indexOf(screen), moved = event.clientX - from;
  if (at < 0 || from === null) return;
  from = null;
  if (moved > 40) { if (at) show(guide[at - 1]); } else onward();
});

document.addEventListener('click', () => {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (online && Context) {
      audio ??= new Context();
      void audio.resume().catch(() => {});
    }
  } catch { /* The Mac carries the spoken cues. */ }
}, { capture: true });

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  if (online && !installSeen && !standalone()) installedGuide();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    wakeLost = false;
    if (!online && pairing && screen === 'trouble' && failure === 'network') begin(pairing, false);
    if (online && mode === 'camera') camera.resume();
    if (online && mode === 'sensor') sensor.resume();
  }
  figure.pause(document.hidden);
  if (online) enqueue(state());
  void awake();
  render();
});

navigator.getBattery?.().then(manager => {
  function update() { battery = Number.isFinite(manager.level) ? manager.level : null; if (online) enqueue(state()); }
  manager.addEventListener('levelchange', update);
  update();
}).catch(() => {});

// The copy for later is 25 MB: it waits until this visit has what it needs.
const keep = () => setTimeout(() => void navigator.serviceWorker?.register('./sw.js', { type: 'module' }).catch(() => {}), 2500);
if (document.readyState === 'complete') keep(); else window.addEventListener('load', keep, { once: true });
render();
const initial = parsePairing(location.hash);
void Promise.all([load('install-seen'), load('pairing')]).then(([seen, kept]) => {
  installSeen = !!seen;
  if (screen !== 'connecting') return;
  known = parsePairing(kept);
  // An icon on the home screen keeps the address it was made with for ever; what was scanned since then counts more.
  const first = known && initial?.auth.token && standalone() ? known : initial;
  if (first && first !== known && needsConsent(first, known)) { pairing = first; show('stranger'); }
  else if (first || known) begin(first || known);
  else show('scan');
});
