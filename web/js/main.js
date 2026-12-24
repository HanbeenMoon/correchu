// App shell: language, tabs, shared context, toasts, and the two things that can silently break (server gone, phone lost).
import { BRAND } from '../../shared/brand.mjs';
import { getLang, pickLang, setLang, t } from '../../shared/i18n.mjs';
import { api, syncClock } from './api.js';
import { createAudio } from './audio.js';
import { createBook } from './book.js';
import { icon } from './icons.js';
import { el, localDate } from './lib.js';
import { createPhoneHub } from './phonehub.js';

// tab: which of the four words is lit. bleed: the picture fills the window. full: no bar, somebody is standing in front of the camera.
const VIEWS = {
  '': { load: () => import('./views/today.js'), title: '오늘', tab: '', bleed: true },
  plan: { load: () => import('./views/plan.js'), title: '달력', tab: 'plan' },
  moves: { load: () => import('./views/moves.js'), title: '운동', tab: 'moves' },
  mine: { load: () => import('./views/mine.js'), title: '내 동작', tab: 'moves' },
  body: { load: () => import('./views/body.js'), title: '내 몸', tab: 'body', bleed: true },
  numbers: { load: () => import('./views/history.js'), title: '모든 숫자', tab: 'body' },
  photo: { load: () => import('./views/photo.js'), title: '등 사진', tab: 'body' },
  health: { load: () => import('./views/health.js'), title: '걸음과 수면', tab: 'body' },
  result: { load: () => import('./views/result.js'), title: '전과 후', tab: 'body', bleed: true },
  settings: { load: () => import('./views/settings.js'), title: '설정' },
  phone: { load: () => import('./views/phone.js'), title: '폰 연결', bleed: true },
  start: { load: () => import('./views/start.js'), title: '시작하기', full: true },
  run: { load: () => import('./views/run.js'), title: '운동 중', full: true },
};
const TABS = ['', 'plan', 'moves', 'body'];

const $ = (s) => document.querySelector(s), root = $('#view'), tabs = $('.tabs'), end = $('.bar-end'), toasts = $('.toasts'), banner = $('.banner');
let unmount = null, turn = 0;

function parse() {
  const hash = location.hash || '#/', [path, q = ''] = hash.replace(/^#\/?/, '').split('?'), [name, ...params] = path.split('/').map(decodeURIComponent);
  return { hash, path, name: VIEWS[name] ? name : '', params, query: Object.fromEntries(new URLSearchParams(q)) };
}
/** undo: [word, act], one button to take back what was just done. */
function toast(text, tone = '', ms = 4000, undo = null) {
  const node = el('p.toast', { 'data-tone': tone }, el('span', { text }), undo && el('button', { type: 'button', onclick: () => { node.remove(); undo[1](); } }, undo[0])); toasts.append(node);
  while (toasts.children.length > 3) toasts.firstChild.remove();
  setTimeout(() => node.remove(), ms);
}
function navigate(hash, force = false) {
  if ((location.hash || '#/') !== hash) location.hash = hash; else if (force) void show();
}

const config = {}, phone = createPhoneHub(), audio = createAudio({ config }), book = createBook({ onError: (text) => toast(text, 'warn', 7000) }); let sheet = null, saving = 0, paintMute = () => {}, newer = null;
const ctx = {
  api, audio, phone, config, book, toast, navigate, clearToasts: () => toasts.replaceChildren(), state: null, session: null, route: parse(),
  today: () => localDate(Date.now()),
  /** An address in the person's own browser. */
  openLink: (url) => void api.openLink(url).catch((e) => toast(e.message, 'warn')),
  /** Ask the app anything, from the screen one is on. */
  ask: { async open(more = {}) { const { name, params } = ctx.route, about = { page: name || 'today', ...(name === 'moves' && params[0] ? { move: params[0] } : {}), ...(name === 'result' && params[0] ? { result: params[0] } : {}) }; const { createAsk } = await import('./ask.js'); sheet ??= createAsk(ctx); sheet.open({ about, ...more }); } },
  /** Saves settings at once. Screens keep working when saving fails; the person is told. */
  async setConfig(patch) {
    Object.assign(config, patch); audio.configure(config); if ('muted' in patch) { audio.muted = Boolean(patch.muted); paintMute(); }
    if ('look' in patch) paintLook(); if ('lang' in patch) { await speak(); void window.shell?.setLang(config.lang ?? null).catch(() => {}); }
    saving++; try { await api.saveConfig(patch); return true; } catch (e) { toast(t`설정을 저장하지 못했어요. ${e.message}`, 'warn', 7000); return false; } finally { saving--; }
  },
};

function paintLook() { if (config.look === 'light' || config.look === 'dark') document.documentElement.dataset.theme = config.look; else delete document.documentElement.dataset.theme; }
async function speak() {
  const lang = pickLang(config.lang, navigator.language);
  setLang(lang, lang === 'ko' ? null : (await import('../../shared/en.mjs')).default);
  document.documentElement.lang = getLang(); if (ctx.state) paintShell();
}

async function show() {
  const my = ++turn, route = parse(), view = VIEWS[route.name], body = document.body;
  if (!config.welcomed && !['start', 'run', 'phone', 'settings'].includes(route.name)) { location.replace('#/start'); return; }
  unmount?.(); unmount = null; ctx.route = route;
  body.toggleAttribute('data-full', Boolean(view.full)); body.toggleAttribute('data-bleed', Boolean(view.bleed || view.full));
  paintTitle();
  for (const a of tabs.querySelectorAll('a')) { if (a.dataset.name === view.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  hang(view.tab);
  try {
    const mod = await view.load();
    if (my !== turn) return;
    root.replaceChildren(); root.scrollTo(0, 0);
    ctx.state = { ...(ctx.state ?? {}), now: Date.now() };
    unmount = mod.mount(root, ctx) ?? null;
    if (my > 1) root.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    if (my === turn) root.replaceChildren(trouble(t`화면을 열지 못했어요`, e.message));
  }
}
const trouble = (title, text) => el('section.trouble', { role: 'alert' }, el('h1', { text: title }), el('p', { text }), el('button.btn.ink', { type: 'button', onclick: () => location.reload() }, t`다시 열기`));

/** The small bob that hangs over the open tab. */
let at = null;
function hang(name) {
  const mark = tabs.querySelector('i'), a = name === undefined ? null : tabs.querySelector(`[data-name="${name}"]`);
  mark.hidden = !a; if (!a) { at = null; return; }
  const x = a.offsetLeft + a.offsetWidth / 2; mark.style.transform = `translateX(${x}px)`;
  if (at !== null && at !== x) { mark.classList.remove('sway'); mark.style.setProperty('--way', String(Math.sign(at - x))); void mark.offsetWidth; mark.classList.add('sway'); }
  at = x;
}

const paintTitle = () => { document.title = `${t(VIEWS[ctx.route.name].title)} · ${getLang() === 'ko' ? BRAND.name : BRAND.nameEn}`; };
function paintShell() {
  paintTitle();
  $('.skip').textContent = t`본문으로 바로가기`; tabs.setAttribute('aria-label', t`화면`);
  const bob = el('i', { 'aria-hidden': 'true' }); bob.innerHTML = '<svg viewBox="0 0 9 15"><path d="M4.5 0v7" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 6.2h2.2l.2 1c1.9.7 1.5 3.6-1.3 7.6C1.700 10.800 1.300 7.900 3.200 7.200z" fill="currentColor"/></svg>';
  tabs.replaceChildren(...TABS.map((n) => el('a', { href: `#/${n}`, 'data-name': n, text: t(VIEWS[n].title) })), bob);
  const asks = el('button.icon-btn', { type: 'button', 'data-ask': true, 'aria-label': t`물어보기`, title: t`물어보기`, onclick: () => void ctx.ask.open() }, icon('chat')), mute = el('button.icon-btn', { type: 'button', 'data-mute': true }), link = el('a.icon-btn', { href: '#/phone' }, icon('phone'));
  paintMute = () => { mute.replaceChildren(icon(audio.muted ? 'mute' : 'sound')); mute.setAttribute('aria-label', audio.muted ? t`소리 켜기` : t`소리 끄기`); mute.title = mute.getAttribute('aria-label'); };
  mute.addEventListener('click', () => void ctx.setConfig({ muted: !audio.muted })); paintMute();
  offPhone?.(); offPhone = phone.onState((s) => { link.dataset.on = String(s.connected); link.setAttribute('aria-label', s.connected ? t`폰 연결됨` : t`폰 연결`); link.title = link.getAttribute('aria-label'); });
  end.replaceChildren(asks, mute, link, el('a.icon-btn', { href: '#/settings', 'data-new': Boolean(newer), 'aria-label': newer ? t`설정, 새 버전이 있어요` : t`설정`, title: t`설정` }, icon('gear')));
  at = null; hang(VIEWS[ctx.route.name].tab);
}
let offPhone = null;

let down = false;
async function heartbeat() {
  try { await api.time(); if (down) { down = false; banner.hidden = true; void syncClock().catch(() => {}); } } catch { if (!down) { down = true; banner.hidden = false; banner.textContent = t`앱이 멈췄어요. 껐다가 다시 켜 주세요.`; } }
}

/** A second window may have changed the settings: they are read again when somebody comes back to this one. */
async function reread() {
  if (saving) return; const next = await api.config().catch(() => null); if (!next || saving) return;
  for (const k of Object.keys(config)) if (!(k in next)) delete config[k];
  Object.assign(config, next); audio.configure(config); paintLook();
}

async function boot() {
  let noBook = null;
  try {
    ctx.state = await api.state();
    Object.assign(config, ctx.state.config); audio.configure(config); audio.muted = Boolean(config.muted); paintLook();
    await Promise.all([speak(), syncClock(), book.load().catch((e) => { noBook = e; })]); // without the routines everything else still works
  } catch (e) {
    root.replaceChildren(trouble(t`앱을 열지 못했어요`, e.message)); return;
  }
  const listen = () => (document.hidden ? phone.close() : phone.open());
  book.listen((id) => { dispatchEvent(new CustomEvent('correchu:visit', { detail: { id } })); toast(t`폰에서 한 운동을 받았어요`); });
  listen(); document.addEventListener('visibilitychange', listen); addEventListener('pageshow', listen); addEventListener('pagehide', () => phone.close());
  const update = (version) => { newer = version ?? null; paintShell(); };
  addEventListener('correchu:update', (e) => update(e.detail.version)); void window.shell?.updateState?.().then(({ version }) => { if (version) update(version); });
  addEventListener('hashchange', () => { sheet?.close(); void show(); });
  document.addEventListener('keydown', (e) => { if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || document.body.hasAttribute('data-full') || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; e.preventDefault(); void ctx.ask.open(); }); addEventListener('resize', () => { at = null; hang(VIEWS[ctx.route.name].tab); });
  setInterval(() => { if (document.visibilityState === 'visible') void heartbeat(); }, 15000); if (!window.shell) addEventListener('focus', () => void reread()); // the Mac app has one window
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncClock().catch(() => {}); });
  globalThis.visiting = () => document.body.hasAttribute('data-full') && Boolean(ctx.session) && !ctx.session.closed; // the Mac app asks this too (app/window.mjs)
  addEventListener('beforeunload', (e) => { if (globalThis.visiting()) e.preventDefault(); });
  if (ctx.state.sample) await (await import('./demo.js')).mount(ctx);
  await document.fonts?.ready; await show(); hang(VIEWS[ctx.route.name].tab);
  const { damagedBook } = ctx.state; if (noBook) toast(noBook.message, 'warn', 15000);
  else if (damagedBook && config.bookTold !== damagedBook) { toast(t`저장된 루틴을 읽을 수 없어서 새 목록을 시작했고, 예전 파일은 데이터 폴더에 그대로 두었어요.`, 'warn', 15000); void ctx.setConfig({ bookTold: damagedBook }); }
}
void boot();
