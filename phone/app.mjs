// The frame of the phone app: the tabs, what every screen may use, and the start. The screens have files of their own.
import { BRAND } from '../shared/brand.mjs';
import { useMoves } from '../shared/book.mjs';
import { firstDay } from '../shared/calendar.mjs';
import { pickLang, setLang, t } from '../shared/i18n.mjs';
import { readLink } from '../shared/source.mjs';
import { localDate } from '../web/js/lib.js';
import * as card from './card.mjs';
import * as days from './days.mjs';
import { android, ios, standalone, unlock, wakeful } from './device.mjs';
import { library, move, own, pick } from './library.mjs';
import { createMac } from './mac.mjs';
import { createNotebook } from './notebook.mjs';
import * as routine from './routine.mjs';
import { checkRun, visitOf } from './run.mjs';
import { toast } from './screen.mjs';
import { drop, load, save } from './storage.mjs';
import { createTabs } from './tabs.mjs';
import * as today from './today.mjs';
import * as visit from './visit.mjs';

if (window.top !== window) { document.documentElement.replaceChildren(); throw new Error('framed'); } // nobody else's page may hold this one
const lang = pickLang(null, navigator.language);
setLang(lang, lang === 'ko' ? null : (await import('../shared/en.mjs')).default);
document.documentElement.lang = lang;
document.title = lang === 'en' ? BRAND.nameEn : BRAND.name;
document.querySelector('meta[name=apple-mobile-web-app-title]').content = document.title;
if (android) document.querySelector('link[rel=manifest]').href = './manifest-android.webmanifest';

// With #demo in the address this is the same app with nothing real in it. Whatever differs is in this one object, chosen before anything is read; below, nobody asks which of the two it is.
const isDemo = () => /^#demo(=|$)/.test(location.hash), demo = isDemo();
const world = demo ? await (await import('./demo.mjs')).createDemo() : {
  load, save, drop, asked: location.search, createMac, paste: () => navigator.clipboard.readText(), film: () => null, opened,
  openLink: url => location.assign(url), // never into a new window: on an iPhone the camera is refused after one was closed
};
addEventListener('hashchange', () => { if (demo || isDemo()) location.reload(); });

// What another app shared comes as a question in the address. It is taken out at once.
const asked = new URLSearchParams(world.asked), shared = ['url', 'text', 'title'].map(key => asked.get(key)).find(text => text && readLink(text)) ?? null;
if (location.search) history.replaceState(history.state, '', location.pathname + location.hash);

let warned = false;
/** What the person did must survive a reload. When the phone will not keep it, it says so. */
async function keep(key, value) {
  const kept = await world.save(key, value);
  if (!kept && !warned) { warned = true; toast(t`이 폰에 저장하지 못했어요. 저장 공간을 비워 주세요.`); }
  return kept;
}
const store = { load: world.load, save: keep, drop: world.drop };
let mac = null, tabs = null;
const notebook = createNotebook({ send: message => mac?.send(message) ?? false, store,
  cleared: at => ctx.wipe(at), stayed: () => toast(t`맥에서도 바꾼 것이 있어서, 맥에 있는 대로 두었어요.`),
  changed() { useMoves(notebook.book.moves); changed(); } });
function changed() { if (!tabs) return; tabs.dot('mac', Boolean(mac?.online)); tabs.paint(); }

const [seen, cameraSaid, pairing, keptRun, keptDraft, youtube, told, silent] = await Promise.all(['install-seen', 'camera-said', 'pairing', 'visit', 'draft', 'youtube', 'told', 'silent'].map(world.load));
await notebook.ready;
useMoves(notebook.book.moves);

const wake = wakeful(() => (tabs?.tab === 'mac' ? Boolean(mac?.online) : Boolean(tabs?.awake())), () => mac?.render());
const ctx = {
  notebook, store, toast, first: firstDay(navigator.language), today: () => localDate(), wakeful: wake, awake: () => void wake.check(),
  config: { youtube: youtube === true, told: told === true, silent: silent === true }, set(key, value) { ctx.config[key] = value; void keep(key, value); },
  mac: () => ({ known: mac.known, online: mac.online }), mayInstall: () => !mac.known && mac.mayInstall(),
  install() { tabs.go('mac'); mac.installedGuide(); },
  openLink: world.openLink, paste: world.paste,
  /** The film of a movement that lies in the app itself, as a source with its title, or null. Only the demo has one. */
  film: world.film,
  /** The visit that is going on. It is kept with every step, so that a call or a closed page does not end it. */
  run: {
    kept: checkRun(keptRun) ? keptRun : null,
    keep(state) { this.kept = state; void keep('visit', state); }, clear() { this.kept = null; void world.drop('visit'); },
    /** Ended without the person: what was done goes into the records. Returns whether there was something. */
    close() { const run = this.kept; if (!run) return false; if (run.phase !== 'after' && run.phase !== 'done') run.ended = true; this.clear(); const doc = visitOf(run); return Boolean(doc && notebook.visit(doc)); },
  },
  /** What is being typed, for the case that the page is closed in the middle. */
  draft(what) { if (what) void keep('draft', { page: 'routine', ...what, state: structuredClone(what.state) }); else void world.drop('draft'); },
  /** Everything up to then was deleted on the Mac, or it let go of this phone: what was left half done from before goes too. A visit that runs right now goes on. */
  wipe(at = Infinity) { if (tabs?.awake()) return; if (!(ctx.run.kept?.startedAt > at)) ctx.run.clear(); ctx.draft(null); },
  /** Whether the phone has something of the person's own: then another computer is asked about first. */
  holds: () => Boolean(notebook.waiting || ctx.run.kept || notebook.visits.length || notebook.book.routines.length || notebook.book.moves.length),
  changed, bare: () => tabs?.bare(), home: () => tabs.go('today'),
  /** The Mac wants the screen. It gets it unless the person is in the middle of something here. */
  bring(force = false) { if (!tabs) return true; if (!force && (tabs.depth > 1 && tabs.tab !== 'mac' || document.querySelector('dialog[open]'))) return false; tabs.go('mac', { focus: false }); return true; },
};
mac = world.createMac(ctx, { seen: { install: Boolean(seen), camera: Boolean(cameraSaid) } });

/** The back key of an Android phone goes back inside the app first. An iPhone has none, and its page keeps to one address: a change of it has made it forget the camera before. */
const past = ios ? null : { on(fn) { addEventListener('popstate', () => void fn()); }, push() { history.pushState({ in: true }, ''); }, back() { history.back(); } };
let had = null;
tabs = createTabs({
  host: document.getElementById('page'), nav: document.getElementById('tabs'), mac: document.getElementById('app'), ctx, history: past,
  pages: { today: today.mount, days: days.mount, library, move, own, pick, routine: routine.mount, visit: visit.mount, card: card.mount },
  changed(tab) { if ((tab === 'mac') !== (had === 'mac') || had === null) mac.look(tab === 'mac'); had = tab; ctx.awake(); },
});
ctx.tabs = tabs;

/** A visit of another day belongs into its records. The one on the screen stays for an hour: it may go on past midnight. */
function turn() {
  const run = ctx.run.kept, here = Boolean(tabs.tab) && tabs.page === 'visit'; if (!run || run.phase !== 'done' && run.date === ctx.today() || here && (Date.now() - run.touched < 3_600_000 || document.querySelector('dialog[open]'))) return;
  if (ctx.run.close()) toast(t`지난번에 하던 운동을 기록해 뒀어요`); if (here) void tabs.back({ ask: false });
}
turn();
const forMac = mac.start(pairing);
if (forMac) tabs.go('mac', { focus: false });
else {
  tabs.go(shared || keptDraft?.page === 'own' ? 'library' : keptDraft ? 'days' : 'today', { focus: false });
  if (shared) tabs.open('own', { link: shared }); else if (keptDraft?.state) tabs.open(keptDraft.page, keptDraft.args, keptDraft.state);
}
changed();

document.addEventListener('click', unlock, { capture: true });
document.addEventListener('visibilitychange', () => { wake.seen(); ctx.awake(); if (!document.hidden) { turn(); changed(); } });
addEventListener('beforeinstallprompt', event => { event.preventDefault(); mac.offer(event); changed(); });

// The copy for later comes when this visit has what it needs. A new version waits until the next start; one that was waiting already is used now, before anything was touched.
async function copy() {
  const worker = navigator.serviceWorker; if (!worker) return;
  const fresh = await worker.register('./sw.js', { type: 'module' }).catch(() => null); if (!fresh) return;
  await worker.ready; if (mac.known) worker.controller?.postMessage('all'); // the 25 MB for the camera are for phones that work with a Mac
}
async function opened() {
  void navigator.storage?.persist?.().catch(() => {});
  const waiting = await navigator.serviceWorker?.getRegistration('./').catch(() => null);
  if (waiting?.waiting && navigator.serviceWorker.controller && !forMac && !ctx.run.kept && !keptDraft && !shared) {
    let untouched = true; addEventListener('pointerdown', () => { untouched = false; }, { once: true });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (untouched && performance.now() < 5000) location.reload(); }, { once: true });
    waiting.waiting.postMessage('now');
  }
  setTimeout(() => void copy(), 1500);
}
await world.opened(ctx);
