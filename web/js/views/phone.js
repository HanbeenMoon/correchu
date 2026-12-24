// Connecting the phone: one code to point the phone at; once it is there, the three things it can do.
import qrcode from '../../../vendor/qrcode/qrcode.mjs';
import { camera, remote, sensor, sight } from '../../../phone/scenes.mjs';
import { t } from '../../../shared/i18n.mjs';
import { ask } from '../dialog.js';
import { on } from '../events.js';
import { el, localDate, shortDay } from '../lib.js';
import { showFigureWhenSized, thumb } from '../parts.js';

const CHOICES = [['camera', '옆에서 보기', { move: camera, under: sight, pad: [.03, .11, .03, .06] }], ['sensor', '몸에 대고 재기', { move: sensor() }], ['remote', '리모컨', { move: remote }]];
// The likely causes, one at a time, each with what to do.
const CAUSES = [
  ['폰과 맥의 와이파이가 같아야 해요.', '폰 설정에서 와이파이 이름을 보세요.'],
  ['주소를 눌러야 열려요.', '폰 카메라로 비추고, 뜨는 주소를 누르세요.'],
  ['기기끼리 막아 둔 와이파이일 수 있어요.', '폰의 핫스팟을 켜고 맥을 연결하세요.'],
  ['VPN이 막을 수 있어요.', '맥과 폰의 VPN을 잠깐 끄세요.'],
  ...(window.shell ? [['맥이 로컬 네트워크를 막았을 수 있어요.', '맥 설정에서 코렉추를 켜 주세요.', 'localNetwork']] : []),
];

/** Black on white with its quiet zone, whatever the theme. */
function qr(text) {
  const code = qrcode(0, 'M'); code.addData(text); code.make();
  const n = code.getModuleCount(), d = [], svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d.push(`M${x + 4} ${y + 4}h1v1h-1z`);
  for (const [k, v] of Object.entries({ class: 'phone-qr', viewBox: `0 0 ${n + 8} ${n + 8}`, role: 'img', 'aria-label': t`폰으로 찍는 QR`, 'shape-rendering': 'crispEdges' })) svg.setAttribute(k, v);
  path.setAttribute('d', d.join('')); svg.append(path); return svg;
}

export function mount(root, ctx) {
  const { api, phone } = ctx; let alive = true, link = null, shown = '', cause = -1, later = false, stage = null, thumbs = [], fault = null;
  const canvas = el('canvas.phone-stage', { 'aria-hidden': 'true' }), words = el('div.phone-words', { 'aria-live': 'polite' }), choices = el('div.phone-choices', { role: 'group', 'aria-label': t`폰으로 할 일`, hidden: true });
  root.replaceChildren(el('section.phone', {}, canvas, words, choices));

  const quietButton = ([text, onclick]) => el('button.btn.bare', { type: 'button', onclick }, text), quiet = (...list) => el('div.phone-quiet', {}, list.map(quietButton));
  async function act(work) { try { const next = await work(); if (alive && next?.state) take(next); } catch (e) { if (alive) ctx.toast(e.message, 'warn'); } }

  /** Every phone that may connect by itself. A lost one is taken off here, whether it is connected or not. */
  function knownPhones() {
    const list = el('ul.phone-known'), paint = () => list.replaceChildren(...link.known.map((k) => el('li', {}, el('span', {}, el('strong', { text: k.name }), el('small', { text: k.id === link.device?.id ? t`지금 연결됨` : t`${shortDay(localDate(k.lastSeen))}에 연결` })),
      el('button.btn', { type: 'button', 'aria-label': t`${k.name} 지우기`, onclick: async () => { await act(() => api.phone.forget(k.id)); if (link.known.length) paint(); else list.closest('dialog')?.querySelector('.primary')?.click(); } }, t`지우기`)))); paint();
    return ask({ title: t`연결했던 폰`, text: t`지운 폰은 QR을 다시 찍어야 이어져요. 그 폰에 남은 기록도 지워져요.`, body: list, escape: null, actions: [{ label: t`닫기`, primary: true, value: null }] });
  }
  const phonesButton = () => [t`연결했던 폰`, () => void knownPhones()];

  function paintWaiting() {
    const help = el('p.phone-help'), allow = quietButton([t`맥 설정 열기`, () => act(() => window.shell.openPrivacySettings(CAUSES[cause][2]))]), more = el('button.btn.bare', { type: 'button', onclick: () => { cause = (cause + 1) % CAUSES.length; say(); } });
    const say = () => {
      if (cause < 0) help.textContent = link.known.length ? t`쓰던 폰이면 폰에서 코렉추를 열기만 하세요.` : t`같은 와이파이면 돼요.`;
      else help.replaceChildren(el('strong', { text: t(CAUSES[cause][0]) }), t(CAUSES[cause][1]));
      allow.hidden = !CAUSES[cause]?.[2]; more.textContent = cause < 0 ? t`연결이 안 돼요` : t`그래도 안 돼요`;
    };
    say(); words.replaceChildren(el('h1', { text: t`폰으로 찍으세요` }), el('p.sub', { text: t`폰이 옆모습을 함께 봐 주고, 리모컨도 돼요.` }), qr(link.url), help, el('div.phone-quiet', {}, allow, more, link.known.length ? quietButton(phonesButton()) : null, quietButton([t`연결 끄기`, () => act(api.phone.off)])));
  }
  function paintTrouble(title, text, label = null, again = null) {
    words.replaceChildren(...[el('h1', { text: title }), el('p.sub', { text }), label && el('button.btn.big.main', { type: 'button', onclick: again }, label)].filter(Boolean));
  }
  /** A phone that still has the page from before the app got its new name. That page lives at another address and will never learn anything new, so its owner scans once more. */
  const old = () => link?.state === 'connected' && link.url && phone.state.connected && phone.state.page !== null && phone.state.page < 3;
  function paintOld() {
    words.replaceChildren(el('h1', { text: t`폰을 한 번만 더 이어 주세요` }), el('p.sub', { text: t`폰 앱이 새로워졌어요. QR을 찍고, 새 아이콘을 홈 화면에 두세요.` }), qr(link.url), quiet([t`나중에`, () => { later = true; take(link); }], [t`연결 끊기`, () => act(api.phone.off)]));
  }
  function paintConnected() {
    words.replaceChildren(el('h1', { text: t`연결됐어요` }), el('p.sub', { text: link.device.name }), el('a.btn.big.main', { href: '#/' }, t`운동하러 가기`),
      quiet([t`연결 끊기`, () => act(api.phone.off)], [t`내 폰이 아니에요`, () => act(() => api.phone.forget(link.device.id))], ...(link.known.length > 1 ? [phonesButton()] : [])));
    choices.replaceChildren(...CHOICES.map(([mode, name, scene]) => {
      const button = el('button.phone-choice', { type: 'button', 'data-mode': mode, onclick: () => void phone.cmd({ type: 'mode', mode }) }), pic = thumb(scene.move, { trace: false, pad: [.03, .04, .03, .06], ...scene });
      button.append(pic.canvas, el('span', { text: t(name) })); void pic.ready.then(mark); thumbs.push(pic); return button;
    }));
  }
  /** The picture of what the phone shows now is the one that moves. */
  function mark() {
    if (!alive || link?.state !== 'connected') return;
    for (const [i, button] of [...choices.children].entries()) {
      const chosen = button.dataset.mode === link.mode, figure = thumbs[i]?.figure; button.setAttribute('aria-pressed', String(chosen));
      if (chosen && figure && !figure.playing) figure.play(); else if (!chosen) figure?.pause();
    }
  }
  /** Every change of the link comes here: from the first answer, from a button, and from the stream of events. */
  function take(next) {
    link = next; const key = JSON.stringify([next.state, next.url, next.device?.id, next.error, next.known.length, !later && Boolean(old())]);
    if (key !== shown) {
      const came = next.state === 'connected' && shown; shown = key;
      for (const x of thumbs) x.free(); thumbs = [];
      const connected = next.state === 'connected'; choices.hidden = !connected; canvas.hidden = connected; if (connected) { cause = -1; stage?.pause(); choices.replaceChildren(); } else stage?.play();
      if (connected && !later && old()) { paintOld(); choices.replaceChildren(); choices.hidden = true; canvas.hidden = false; stage?.play(); } else if (connected) paintConnected();
      else if (next.url) paintWaiting();
      else if (next.error === 'no_address') paintTrouble(t`와이파이를 켜 주세요`, t`맥이 와이파이에 연결되면 QR이 나와요.`);
      else if (next.error === 'bind') paintTrouble(t`코렉추를 껐다 켜 주세요`, t`다른 앱이 연결 자리를 쓰고 있어요.`, t`다시 연결`, start);
      else if (next.error === 'sample') paintTrouble(t`샘플에서는 폰을 연결하지 않아요`, t`폰이 옆모습을 함께 봐 주고, 리모컨도 돼요.`);
      else if (next.error) paintTrouble(t`맥 앱에서 열어 주세요`, t(next.error));
      else paintTrouble(t`연결을 껐어요`, t`폰은 이제 이 맥에 닿지 않아요.`, t`다시 연결`, start);
      if (came) words.querySelector('.btn')?.focus({ preventScroll: true });
    }
    mark(); paintFault();
  }
  /** What the phone itself cannot do right now, such as a camera that was not allowed. */
  function paintFault() { const sub = words.querySelector('.sub'); if (sub && link?.state === 'connected' && (later || !old())) sub.textContent = fault ? t`폰에서: ${fault}` : link.device.name; }
  const start = () => act(api.phone.on);

  const offLink = on('phone', (m) => { if (m.type === 'link' && link) take(m); }), offState = phone.onState((s) => { fault = s.error; if (link) take(link); });
  void showFigureWhenSized(canvas, { move: camera, under: sight, pad: [.55, .13, .05, .08], line: true, lineAt: [0, 0, .1] }).then((f) => { if (!alive) { f?.free(); return; } stage = f; if (link?.state !== 'connected' || !canvas.hidden) f?.play(); });
  api.phone.on().then((info) => { if (alive) take(info); }, (e) => { if (alive) paintTrouble(t`연결을 켜지 못했어요`, e.message, t`다시 연결`, start); });
  return () => { alive = false; offLink(); offState(); stage?.free(); for (const x of thumbs) x.free(); };
}
