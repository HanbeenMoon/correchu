// What a person does with the phone app, with and without a Mac. node tests/browser/phone.browser.mjs [name …]; SHOTS=<folder> keeps pictures.
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyBook } from '../../shared/book.mjs';
import { addDays } from '../../shared/days.mjs';
import { createRun, newRun } from '../../phone/run.mjs';
import { figureIn, spot, until as comes } from './friend.scenes.mjs';
const h1 = `document.querySelector('#page h1')?.textContent`;
const text = (page) => page.eval(`document.querySelector('#page').innerText`);
const pressIn = (page, words, where = 'dialog[open]') => page.eval(`[...document.querySelectorAll('${where} button')].find((b) => b.offsetHeight && b.textContent.includes(${JSON.stringify(words)})).click()`);
const setPain = (page, value) => page.eval(`(() => { const input = document.querySelector('#page .scale input'); input.value = ${value}; input.dispatchEvent(new Event('input')); })()`);
/** The clock of a visit reads performance.now: it runs so many times faster from here on. */
const hurry = (page, times) => page.eval(`(() => { const real = globalThis.__real ??= performance.now.bind(performance), from = real(), at = performance.now(); performance.now = () => at + (real() - from) * ${times}; })()`);
const fill = (page, k, value) => page.eval(`(() => { const x = document.querySelector('[data-k="${k}"]'); x.value = ${JSON.stringify(value)}; x.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const figures = (page) => page.waitFor(`[...document.querySelectorAll('#page canvas')].filter((c) => { const r = c.getBoundingClientRect(); return r.width && r.top < innerHeight && r.left < innerWidth; }).every((c) => c.width !== 300)`, { label: 'the figures' });
const noon = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const pair = async (p, codeNow) => { await p.page.goto('about:blank'); await p.page.goto(p.home + '#' + codeNow()); await p.screen('install-share'); await p.clickText('나중에'); await p.screen('remote'); };

/** What the page has written down. */
const kept = (page, key) => page.eval(`(async () => { const { name } = (await indexedDB.databases()).find((d) => d.name.includes('-phone:' + new URL('.', location.href).pathname)); return new Promise((done) => { const open = indexedDB.open(name); open.onsuccess = () => { const ask = open.result.transaction('settings').objectStore('settings').get('${key}'); ask.onsuccess = () => { open.result.close(); done(ask.result ?? null); }; }; }); })()`);
const waits = async (page) => (await kept(page, 'notebook'))?.out ?? [];
const until = async (fn) => { for (let i = 0; i < 100; i++) { const x = await fn(); if (x) return x; await new Promise((ok) => setTimeout(ok, 50)); } return fn(); };
/** The screen lock of a phone, written down. */
const watchLock = (page) => page.send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__lock = 0; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { __lock++; const lock = { released: false, addEventListener() {}, async release() { if (!lock.released) { lock.released = true; __lock--; } } }; return lock; } } });` });
/** The page's clock says the same time tomorrow. */
const tomorrow = (page) => page.eval(`(() => { const Real = Date, now = () => Real.now() + 864e5; globalThis.Date = class extends Real { constructor(...x) { if (x.length) super(...x); else super(now()); } static now() { return now(); } }; })()`);
const begin = async (p, pain = 0) => { await p.page.waitFor(`document.querySelector('.visit-before')`); await setPain(p.page, pain); await p.click('.visit-actions .main'); };
/** Begins with the first movement and puts it aside after some seconds of it. */
const putAside = async (p) => { const { page } = p; await begin(p); await page.waitFor(`document.querySelector('.visit-main .btn')`); await p.click('.visit-main .btn'); await hurry(page, 12); await new Promise((ok) => setTimeout(ok, 900)); await p.click('.topbar button'); await page.waitFor(`document.querySelector('dialog[open]')`); await hurry(page, 1); await p.click('dialog[open] .sheet-buttons .btn:nth-child(3)'); await page.waitFor(`document.querySelector('.now')`); };

// ---- cards to share ----
/** Writes into the phone's own storage and reloads, as if it had been there before. */
const plant = async (page, entries) => {
  await page.eval(`(async () => { const { name } = (await indexedDB.databases()).find((d) => d.name.includes('-phone:' + new URL('.', location.href).pathname)); await new Promise((done) => { const open = indexedDB.open(name); open.onsuccess = () => { const tx = open.result.transaction('settings', 'readwrite'); for (const [key, value] of Object.entries(${JSON.stringify(entries)})) tx.objectStore('settings').put(value, key); tx.oncomplete = () => { open.result.close(); done(); }; }; }); })()`);
  await page.send('Page.reload');
};
const routines = (lang) => [{ id: 'r_aaaaaa', name: lang === 'ko' ? '아침 몸풀기' : 'Morning loosening', color: 3, items: [{ id: 'box_squat' }, { id: 'neck_turn' }] }];
/** A visit that waits for its last question: finishing it takes one press. */
const almostDone = (pain = null) => { const run = newRun({ date: noon(), plan: { key: `p_aaaaaa|${noon()}`, routine: 'r_aaaaaa' }, before: 0, items: [{ id: 'box_squat', sets: 1 }, { id: 'arm_raise', sets: 1 }] }); run.did = run.steps.map((x) => ({ ms: 240_000, sets: 1, reps: 10, stopped: false, reason: '', pain })); run.at = run.steps.length; run.phase = 'after'; createRun(run); return run; };
const finish = async (p, pain = 1) => { await p.page.waitFor(`document.querySelector('.now [data-start], .now .btn.main')`); await p.page.eval(`document.querySelector('.now .btn.main').click()`); await p.page.waitFor(`document.querySelector('.visit-after')`); await setPain(p.page, pain); await p.click('.visit-actions .main'); await p.page.waitFor(`document.querySelector('.visit-done')`); };
/** Month of records: a few days in a row up to today, none before the first of the month. */
const monthOfRecords = (lang) => {
  const today = noon(), days = [0, -1, -2, -4, -7, -9, -11, -14, -16, -18, -21].map((n) => addDays(today, n)).filter((d) => d.slice(0, 7) === today.slice(0, 7));
  const out = days.map((date, i) => ({ id: `w${i}`, at: 1, visit: { id: `v${i}`, date, startedAt: Date.parse(`${date}T03:00:00Z`), endedAt: Date.parse(`${date}T03:10:00Z`), tz: '', plan: { key: `p_aaaaaa|${date}`, routine: 'r_aaaaaa', of: 1 }, before: null, after: null, ended: false, moves: [{ id: ['box_squat', 'arm_raise', 'bird_dog'][i % 3], side: 'both', ms: 60_000, sets: 2, reps: 20, stopped: false, reason: '', pain: null }] } }));
  return { count: days.length, notebook: { news: { v: 1, book: { ...emptyBook(), routines: routines(lang) }, visits: [], auto: [], nick: lang === 'ko' ? '하늘' : 'Sky', from: addDays(today, -100) }, id: 'a', at: 1, out } };
};
const label = (page) => page.eval(`document.querySelector('.card-preview').getAttribute('aria-label')`);
const drawn = (page) => page.waitFor(`document.querySelector('.card-give:not([aria-disabled])') || document.querySelector('img.card-preview[src]')`, { label: 'the card' });
/** A share sheet that writes down what it was given. */
const sheetStandIn = (page) => page.send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__shared = []; globalThis.__refuse = ''; navigator.canShare = (data) => data.files?.length === 1; navigator.share = async (data) => { if (__refuse) throw new DOMException('no', __refuse); const [file] = data.files, head = new DataView(await file.slice(0, 24).arrayBuffer()); __shared.push({ keys: Object.keys(data), files: data.files.length, name: file.name, type: file.type, png: head.getUint32(0) === 0x89504e47, size: [head.getUint32(16), head.getUint32(20)], tapped: navigator.userActivation.isActive }); };` });
const noSheet = (page, hover) => page.send('Page.addScriptToEvaluateOnNewDocument', { source: `navigator.canShare = undefined; navigator.share = undefined; const media = matchMedia.bind(globalThis); globalThis.matchMedia = (q) => (q === '(hover: hover)' ? { matches: ${hover} } : media(q));` });
const openMonth = async (p) => { await p.tab('days'); await p.page.waitFor(`document.querySelector('.days-grid')`); if (!await p.page.eval(`document.querySelectorAll('.days-grid button').length > 7`)) await p.click('[data-k="more"]'); await p.page.waitFor(`document.querySelector('.days-card')`); };

// ---- the demo ----
/** Everything this phone has kept, as text, read from a picture so that no code of the app runs meanwhile. */
const allKept = async (p) => { await p.page.goto('about:blank'); await p.page.goto(p.home + 'icon-180.png'); await p.page.waitFor(`document.images.length`); return p.page.eval(`(async () => {
  const at = new URL('.', location.href).pathname, own = (await indexedDB.databases()).filter((d) => d.name.endsWith('-phone:' + at)), out = [localStorage.length, sessionStorage.length, (await caches.keys()).filter((k) => k.startsWith(at + ':')), (await navigator.serviceWorker.getRegistrations()).filter((r) => r.scope.endsWith(at)).length];
  for (const { name } of own) out.push(await new Promise((done) => { const open = indexedDB.open(name); open.onsuccess = () => { const all = open.result.transaction('settings').objectStore('settings'), keys = all.getAllKeys(), values = all.getAll(); values.onsuccess = () => { open.result.close(); done([keys.result, values.result]); }; }; }));
  return JSON.stringify(out); })()`); };
/** Writes down everything the demo must not touch, and when it was at which point. */
const watchDemo = (page) => page.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.pathname.endsWith('/demo/')) {
  globalThis.__touched = []; globalThis.__when = {}; const spy = (host, name, label = name) => { if (!host?.[name]) return; const real = host[name]; host[name] = function (...x) { __touched.push(label); return real.apply(this, x); }; };
  for (const name of ['open', 'deleteDatabase', 'databases']) spy(IDBFactory.prototype, name, 'indexedDB'); for (const name of ['getItem', 'setItem', 'removeItem', 'clear']) spy(Storage.prototype, name); for (const name of ['open', 'match', 'keys']) spy(CacheStorage.prototype, name, 'caches');
  for (const name of ['register', 'getRegistration', 'getRegistrations']) spy(ServiceWorkerContainer.prototype, name, 'worker'); for (const name of ['persist']) spy(StorageManager.prototype, name); spy(navigator.mediaDevices, 'getUserMedia', 'camera'); spy(Clipboard.prototype, 'readText', 'clipboard'); spy(window, 'open');
  new MutationObserver(() => { const now = document.documentElement?.dataset.demo; if (now) __when[now] ??= performance.now(); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-demo'] });
}` });
/** Its page lies beside the one of the phone. */
const demoOf = (p, how = '') => new URL('../demo/', p.home).href + how;
const demoAt = (page, name) => page.waitFor(`document.documentElement.dataset.demo === '${name}'`, { timeout: 40_000, label: 'the demo: ' + name });

export const phoneScenes = {
  /** From the end of a visit to its card, to the share sheet and back. */
  async card_visit({ phone, assert }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang }), { page } = p, ko = lang === 'ko'; await sheetStandIn(page); await page.goto(p.home); await page.waitFor(h1);
      await plant(page, { notebook: { news: { v: 1, book: { ...emptyBook(), routines: routines(lang) }, visits: [], auto: [], nick: ko ? '하늘' : 'Sky', from: null }, id: 'a', at: 1, out: [] }, visit: almostDone() });
      await finish(p); await figures(page); await p.shot('card-from-visit'); await p.shot('card-from-visit-lying', { sizes: [[667, 375]] }); await p.clickText(ko ? '카드 만들기' : 'Make a card'); await drawn(page); assert.equal(await page.eval(`getComputedStyle(document.querySelector('#tabs')).display`), 'none');
      const first = await label(page), name = ko ? '코렉추' : 'Correchu'; assert.equal(first, ko ? `오늘 루틴을 마쳤어요, 8분, 동작 2가지, ${name}` : `Today's routine, done, 8 min, 2 moves, ${name}`, 'nothing private at the start');
      assert.deepEqual(await page.eval(`[...document.querySelectorAll('.card .chip')].map((b) => [b.dataset.k, b.getAttribute('aria-pressed')])`), [['amount', 'true'], ['date', 'false'], ['routine', 'false'], ['moves', 'false'], ['nick', 'false']]);
      await p.shot('card');
      await p.click('.card [data-k="routine"]'); await drawn(page); assert.ok((await label(page)).includes(routines(lang)[0].name)); await p.click('.card [data-k="moves"]'); await p.click('.card [data-k="nick"]'); await p.click('.card [data-k="date"]'); await drawn(page); const all = await label(page); for (const word of ko ? ['하늘', '의자 앉았다 서기'] : ['Sky']) assert.ok(all.includes(word), all);
      assert.doesNotMatch(all, /통증|아프|pain|hurt/i);
      const before = await page.eval(`document.querySelector('canvas.card-preview').toDataURL()`); await p.click('.card-other'); await drawn(page); assert.notEqual(await page.eval(`document.querySelector('canvas.card-preview').toDataURL()`), before, 'another figure');
      await p.shot('card-all', { sizes: [[360, 640], [667, 375]] });
      await p.click('.card [data-k="story"]'); await p.click('.card [data-k="dark"]'); await drawn(page); await p.shot('card-story');
      // several presses at once: the last one counts
      await page.eval(`for (const k of ['feed', 'light', 'story', 'dark', 'moves', 'date', 'nick', 'routine']) document.querySelector('.card [data-k="' + k + '"]').click()`); await drawn(page); assert.equal(await label(page), first);
      await page.send('Runtime.evaluate', { expression: `document.querySelector('.card-give').click()`, userGesture: true }); await page.waitFor('__shared.length === 1');
      assert.deepEqual(await page.eval('__shared[0]'), { keys: ['files'], files: 1, name: 'correchu-card.png', type: 'image/png', png: true, size: [1080, 1920], tapped: true });
      await page.eval(`__refuse = 'AbortError'; document.querySelector('.card-give').click()`); await new Promise((ok) => setTimeout(ok, 300)); assert.ok(await page.eval(`Boolean(document.querySelector('button.card-give'))`), 'the person closed the sheet: nothing changes');
      await page.eval(`__refuse = 'NotAllowedError'; document.querySelector('.card-give').click()`); await page.waitFor(`document.querySelector('.card-end p, a.card-give[href]')`);
      await p.click('.card .topbar button'); await page.waitFor(`document.querySelector('.now')`);
      // size and look stay, what stands on the next card is chosen anew
      await openMonth(p); await p.click('.days-card'); await drawn(page); assert.deepEqual(await page.eval(`[...document.querySelectorAll('.card [aria-pressed=true]')].map((b) => b.dataset.k).filter((k) => k !== 'streak')`), ['story', 'dark']);
    }
    // much pain, during the visit or at its end: no card
    for (const [run, pain] of [[almostDone(8), 1], [almostDone(), 8]]) { const p = await phone(), { page } = p; await page.goto(p.home); await page.waitFor(h1); await plant(page, { visit: run }); await finish(p, pain); assert.equal(await page.eval(`Boolean(document.querySelector('.card-make'))`), false); }
  },

  /** The card of a month: only from an open month that has something in it. */
  async card_month({ phone, assert, wait }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang }), { page } = p, ko = lang === 'ko', month = monthOfRecords(lang); await sheetStandIn(page); await page.goto(p.home); await page.waitFor(h1); await plant(page, { notebook: month.notebook }); await page.waitFor(h1);
      await p.tab('days'); await page.waitFor(`document.querySelector('.days-grid')`); assert.equal(await page.eval(`Boolean(document.querySelector('.days-card'))`), false, 'not on a week'); await openMonth(p); await figures(page); await p.shot('card-month-open');
      await page.eval(`document.querySelector('.days-move [aria-label="${ko ? '다음 달' : 'Next month'}"]').click()`); await wait(100); assert.equal(await page.eval(`Boolean(document.querySelector('.days-card'))`), false, 'nothing done in it');
      await page.eval(`document.querySelector('.days-move [aria-label="${ko ? '지난달' : 'Previous month'}"]').click()`); await page.waitFor(`document.querySelector('.days-card')`); await p.click('.days-card'); await drawn(page);
      const first = await label(page); assert.ok(first.includes(ko ? `${month.count}일 동안 운동했어요` : `${month.count} days in`), first); assert.ok(!first.includes(routines(lang)[0].name) && !first.includes(ko ? '하늘' : 'Sky'), first);
      await p.shot('card-month'); await p.click('.card [data-k="routine"]'); await p.click('.card [data-k="nick"]'); await drawn(page); const more = await label(page); assert.ok(more.includes(routines(lang)[0].name) && more.includes(ko ? '하늘' : 'Sky'), more);
      await p.click('.card [data-k="dark"]'); await drawn(page); await p.shot('card-month-dark', { sizes: [[390, 844]] }); await p.click('.card [data-k="story"]'); await drawn(page); await p.shot('card-month-story', { sizes: [[390, 844], [360, 640]] });
      await p.shot('card-month-lying', { sizes: [[667, 375]] });
      await p.click('.card .topbar button'); await page.waitFor(`document.querySelector('.days-card')`, { label: 'the month is still open' });
    }
  },

  /** No share sheet: a computer saves a file, on a phone the picture is held. */
  async card_without({ phone, assert }) {
    for (const hover of [false, true]) {
      const p = await phone(), { page } = p, month = monthOfRecords('ko'); await noSheet(page, hover); await page.goto(p.home); await page.waitFor(h1); await plant(page, { notebook: month.notebook }); await page.waitFor(h1); await openMonth(p); await p.click('.days-card'); await drawn(page);
      if (hover) {
        assert.deepEqual(await page.eval(`(() => { const a = document.querySelector('a.card-give'); return [a.download, a.href.slice(0, 22), a.textContent]; })()`), ['correchu-card.png', 'data:image/png;base64,', '저장하기']);
        // and pressed, it really saves: the page's own rules do not stand in the way
        const folder = await mkdtemp(join(tmpdir(), 'card-')); await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder }); await p.click('a.card-give');
        const saved = await until(async () => (await readdir(folder)).includes('correchu-card.png') && readFile(join(folder, 'correchu-card.png'))); assert.deepEqual([saved.readUInt32BE(16), saved.readUInt32BE(20)], [1080, 1350]); await rm(folder, { recursive: true, force: true });
      } else {
        await p.see('그림을 길게 눌러 저장해 주세요.'); const at = () => page.eval(`(async () => { const x = document.querySelector('img.card-preview'); await x.decode(); return [x.src.slice(0, 22), x.naturalWidth, x.naturalHeight, getComputedStyle(x).webkitTouchCallout ?? 'default', x.getAttribute('aria-label').length > 10]; })()`);
        assert.deepEqual((await at()).slice(0, 3), ['data:image/png;base64,', 1080, 1350]); await p.click('.card [data-k="story"]'); await page.waitFor(`document.querySelector('img.card-preview[data-size="story"]')`); await page.waitFor(`document.querySelector('img.card-preview').naturalHeight === 1920`);
      }
      await p.shot(`card-${hover ? 'save' : 'hold'}`, { sizes: hover ? [[390, 844], [1280, 800]] : [[390, 844], [360, 640]] }); await p.click('.card [data-k="feed"]');
    }
    // a phone that cannot make the picture says so, instead of showing an empty frame
    const p = await phone(), { page } = p; await page.goto(p.home); await page.waitFor(h1); await plant(page, { notebook: monthOfRecords('ko').notebook }); await page.waitFor(h1); await openMonth(p);
    await page.eval(`HTMLCanvasElement.prototype.toBlob = (done) => done(null); 1`); await p.click('.days-card'); await p.see('그림을 그리지 못했어요.'); assert.equal(await page.eval(`Boolean(document.querySelector('.card-preview, .card-give'))`), false); await p.shot('card-broken', { sizes: [[390, 844]] });
  },

  /** The card is made without the internet too, and the drawing code is not asked for before. */
  async card_offline({ phone, assert }) {
    const p = await phone(), { page } = p, month = monthOfRecords('ko'); await sheetStandIn(page); await page.goto(p.home); await page.waitFor(h1); await plant(page, { notebook: month.notebook }); await page.waitFor(h1);
    await page.waitFor('navigator.serviceWorker.controller !== null', { timeout: 20_000, label: 'the copy for later' }); await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.send('Page.reload'); await page.waitFor(h1); assert.equal(await page.eval(`performance.getEntriesByType('resource').some((e) => e.name.endsWith('/web/js/card.js'))`), false, 'the start does not load it');
    await openMonth(p); await p.click('.days-card'); await drawn(page); await page.send('Runtime.evaluate', { expression: `document.querySelector('.card-give').click()`, userGesture: true }); await page.waitFor('__shared.length === 1'); assert.deepEqual(await page.eval('__shared[0].size'), [1080, 1350]);
  },

  /** The demo plays itself on a phone that has records and a Mac of its own, and nothing of the two meets. */
  async demo({ phone, assert, codeNow, mac, wait, link }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang, ios: lang === 'ko' }), { page } = p, ko = lang === 'ko', day = noon(); await watchDemo(page);
      if (ko) {
        mac.book = { ...mac.book, routines: [{ id: 'r_aaaaaa', name: '진짜 루틴', color: 1, items: [{ id: 'one_leg' }] }], rules: [{ id: 'p_aaaaaa', routine: 'r_aaaaaa', start: day, until: null, every: 1, time: null, cue: '' }] };
        await pair(p, codeNow); await p.tab('today'); await page.waitFor(`${h1} === '진짜 루틴'`); await page.waitFor('navigator.serviceWorker.controller !== null', { timeout: 20_000, label: 'the copy for later' }); await wait(500);
      }
      const before = ko ? await allKept(p) : null; if (ko) assert.ok(before.includes('진짜 루틴') && before.includes('pairing'), 'there is something to lose');
      const asked = page.requests.length; await page.goto('about:blank'); await page.goto(demoOf(p)); await demoAt(page, 'cover'); await page.waitFor(`document.querySelector('.demo-cover video').currentTime > 1.5`, { label: 'the film on the cover' }); assert.equal(await page.eval('navigator.serviceWorker.controller'), null, 'no copy of the app, new or old, answers for it'); await p.shot('demo-cover');
      await page.eval(`globalThis.__pressed = performance.now()`); await p.clickText(ko ? '데모 보기' : 'Watch the demo'); await demoAt(page, 'hand');
      const [took, plan, marks, words] = await page.eval(`[__when.hand - __pressed, document.querySelector('.plan strong').textContent, document.querySelectorAll('.days-marks [data-color="3"]').length, document.querySelector('.demo-strip').innerText]`); console.log('  from the button to the end', Math.round(took), 'ms');
      assert.ok(took < 10_500, `it took ${took} ms`); assert.equal(plan, ko ? '아침 몸풀기' : 'Morning flow'); assert.ok(marks >= 3, `${marks} marks`); assert.ok(words.includes(ko ? '샘플' : 'Sample'));
      assert.equal(await page.eval(`document.querySelectorAll('.days-grid button').length > 27`), true, 'the whole month is open'); await p.shot('demo-end');
      // by hand it goes on: the routine with its film, and the tab of the Mac
      await p.tab('mac'); await p.see(ko ? '샘플에서는 연결하지 않아요.' : 'does not connect'); await p.shot('demo-mac'); await p.tab('today'); await page.waitFor(`${h1} === ${JSON.stringify(plan)}`); await figures(page); await p.shot('demo-today');
      await page.eval(`document.querySelector('[data-start]').click()`); await begin(p); await page.waitFor(`document.querySelector('.visit-main .btn')`); await p.click('.visit-main .btn'); await page.waitFor(`document.querySelector('.visit-video video').currentTime > 1.2 && !document.querySelector('.visit-video video').paused`, { label: 'the film runs in the visit' }); await p.shot('demo-visit');
      assert.deepEqual(await page.eval('__touched'), []); assert.equal(await page.eval('__offers'), 0, 'no Mac is looked for'); assert.deepEqual(page.requests.slice(asked).filter((r) => /^https?:/.test(r.url) && !r.url.startsWith(new URL(p.home).origin + '/')).map((r) => r.url), []);
      if (!ko) continue;
      assert.equal(await allKept(p), before, 'what the phone keeps is the same to the letter');
      await page.goto(demoOf(p)); await demoAt(page, 'cover'); await link.off(); await p.clickText('앱 시작하기'); await page.waitFor(`${h1} === '진짜 루틴'`, { label: 'the real app with its own records' }); assert.equal(await page.eval('location.href'), p.home); assert.ok(!(await text(page)).includes('아침 몸풀기')); await link.on();
      await page.eval('history.back()'); await demoAt(page, 'cover'); // and back
      // an icon that was put on the home screen while the demo was open is an icon of the app
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'standalone', { value: true })` }); await page.goto('about:blank'); await page.goto(demoOf(p)); await page.waitFor(`${h1} === '진짜 루틴'`, { label: 'the app itself from the home screen' });
    }
  },

  /** Whoever touches the screen has the app at once, and can see it again from the beginning. */
  async demo_touch({ phone, assert, wait }) {
    const p = await phone({ ios: false }), { page } = p; await watchDemo(page); await page.goto(demoOf(p, '#play')); await demoAt(page, 'playing'); await page.waitFor(`document.querySelector('.edit video')`); await wait(400);
    const name = `document.querySelector('[data-k="name"]')`; for (const type of ['touchStart', 'touchEnd']) await page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x: 370, y: 400 }] : [] });
    await demoAt(page, 'hand'); await wait(2500); assert.equal(await page.eval(`${name}.value`), '만세 스트레칭'); assert.equal(await page.eval(`document.querySelectorAll('[popover]').length`), 0, 'the dot is gone'); await p.shot('demo-taken');
    await p.clickText('저장'); await page.waitFor(`document.querySelector('.move-more')`); await p.clickText('원본 보기'); await p.see('샘플이라 열리는 곳이 없어요'); assert.equal(await page.eval('location.href'), demoOf(p, '#play'));
    await p.clickText('다시 보기'); await page.waitFor(`document.documentElement.dataset.demo === 'playing' && document.querySelector('.tile-add')`, { timeout: 40_000 }); assert.equal(await page.eval(`document.querySelectorAll('.tile-play').length`), 0, 'it begins anew');
    assert.deepEqual(await page.eval('__touched'), []);
    // for a film there is nothing left to press, and with less movement it plays all the same
    await page.media({ 'prefers-reduced-motion': 'reduce' }); await page.goto('about:blank'); await page.goto(demoOf(p, '#film')); await demoAt(page, 'end'); assert.equal(await page.eval(`document.querySelectorAll('.demo-strip button').length`), 0); assert.equal(await page.eval(`document.querySelector('.plan strong').textContent`), '아침 몸풀기');
  },

  /** Somebody who only has a phone: the page is of use at once, and stays so without the internet. */
  async alone({ phone, assert }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang }), { page } = p; await page.goto(p.home); await page.waitFor(h1); await figures(page);
      assert.equal(await page.eval(h1), lang === 'ko' ? '오늘 운동' : "Today's session"); assert.equal(await page.eval(`document.querySelectorAll('#page .btn.main').length`), 1); assert.equal(await page.eval('__offers'), 0, 'no Mac is looked for');
      await p.shot('today');
      await p.tab('library'); await page.waitFor(`document.querySelectorAll('.tile').length === 26`); await figures(page); await p.shot('library');
      await page.eval(`(() => { const x = document.querySelector('[data-k="box_squat"]'); x.scrollIntoView(); x.click(); })()`); await page.waitFor(`document.querySelector('.move-do')`); await figures(page); await p.shot('movement');
      const before = await page.eval(`document.querySelector('.topbar button').click()`); void before; await page.waitFor(`document.querySelectorAll('.tile').length === 26`); assert.ok(await page.eval(`document.querySelector('#page').scrollTop`) > 100, 'the list is where it was left');
      await p.tab('days'); await page.waitFor(`document.querySelector('.days-grid')`); await p.shot('calendar-empty'); await p.tab('mac'); await p.shot('mac-none');
      await page.waitFor('navigator.serviceWorker.controller !== null', { timeout: 20_000, label: 'the copy for later' });
      await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await page.goto('about:blank'); await page.goto(p.home); await page.waitFor(`${h1} && performance.now()`); const ms = await page.eval(`performance.now()`); assert.ok(ms < 1500, `it stood there after ${Math.round(ms)} ms`); console.log('  from the copy after', Math.round(ms), 'ms');
      // All phones of these scenes share one browser: this one's copy is the one with its own path in the name.
      const copy = await page.eval(`(async () => { const own = (await caches.keys()).filter((k) => k.startsWith(new URL('./', location.href).pathname + ':')), files = own.length === 1 ? await (await caches.open(own[0])).keys() : []; return [files.length, files.filter((r) => r.url.includes('/vendor/models/')).length]; })()`);
      assert.ok(copy[0] > 30, `the copy holds ${copy[0]} files`); assert.equal(copy[1], 0, 'no 25 MB for a camera nobody uses');
      assert.deepEqual(await page.eval(`(async () => { const r = await fetch('./icon.svg', { headers: { range: 'bytes=0-3' } }); return [r.status, await r.text(), r.headers.get('content-range').split('/')[0]]; })()`), [206, '<svg', 'bytes 0-3'], 'the copy gives pieces, as films need them');
    }
  },

  /** Paired, then away: a visit, a call in the middle, the page closed, and everything reaches the Mac when it is back. */
  async visit({ phone, link, mac, codeNow, assert, wait, sync }) {
    const p = await phone(), { page } = p; const day = noon();
    mac.config = { nick: '별이' }; mac.book = { ...mac.book, routines: [{ id: 'r_aaaaaa', name: '아침', color: 1, items: [{ id: 'one_leg', sets: 1 }, { id: 'box_squat', sets: 1 }] }], rules: [{ id: 'p_aaaaaa', routine: 'r_aaaaaa', start: day, until: null, every: 1, time: '07:30', cue: '아침 먹고' }] };
    await pair(p, codeNow); await p.tab('today'); await page.waitFor(`${h1} === '아침'`); await p.see('별이님'); await p.see('연결됨'); await figures(page); await p.shot('today-routine');
    await link.off(); await p.see('방금 맞춤', { timeout: 30_000 });
    await p.clickText('시작'); await page.waitFor(`document.querySelector('.visit-before')`); await p.shot('visit-pain'); assert.equal(await page.eval(`getComputedStyle(document.querySelector('#tabs')).display`), 'none');
    await p.clickText('시작하기'); assert.ok(await page.eval(`Boolean(document.querySelector('.visit-before'))`), 'nothing was chosen yet'); await setPain(page, 2); await p.clickText('시작하기');
    await page.waitFor(`document.querySelector('.visit-move')`); await figures(page); await p.shot('visit-ready'); await p.clickText('바로 하기'); await p.see('오른쪽'); await wait(1500); await p.shot('visit-time');
    // a call: the clock stands still, and what the page had in its hands is still there when it is opened anew
    await page.eval('hidePage(true)'); await wait(1200); await page.eval('hidePage(false)'); await p.see('멈췄어요'); await p.shot('visit-paused'); const left = await page.eval(`document.querySelector('.ring b').textContent`); await wait(900); assert.equal(await page.eval(`document.querySelector('.ring b').textContent`), left);
    await page.send('Page.reload'); await page.waitFor(`${h1} === '하던 운동이 있어요'`); await figures(page); await p.shot('today-resume'); await p.clickText('이어서 하기'); await p.see('멈췄어요'); assert.equal(await page.eval(`document.querySelector('.ring b').textContent`), left);
    await p.clickText('이어서 하기'); await hurry(page, 12); await page.waitFor(`document.querySelector('#page h1').textContent === '의자 앉았다 서기'`, { timeout: 30_000 }); await page.waitFor(`document.querySelector('.ring[data-count]')`, { timeout: 20_000 });
    for (let i = 0; i < 3; i++) { await page.eval(`document.querySelector('.ring').click()`); await wait(60); } assert.equal(await page.eval(`document.querySelector('.ring b').textContent`), '3'); await p.shot('visit-count');
    await p.clickText('아파요'); await page.waitFor(`document.querySelector('.visit-during')`); await p.shot('visit-hurts'); await p.clickText('저리거나 어지럽거나 숨이 차요'); await p.shot('visit-signs'); await page.eval(`document.querySelector('.visit .topbar button').click()`); await setPain(page, 4); await p.clickText('알리기');
    await page.waitFor(`document.querySelector('.visit-after')`); await setPain(page, 1); await p.clickText('마치기'); await page.waitFor(`document.querySelector('.visit-done')`); await figures(page); await p.shot('visit-done'); await p.clickText('확인'); await page.waitFor(`${h1} === '오늘 운동했어요'`); await p.shot('today-done');
    assert.equal(mac.sessions.length, 0); await hurry(page, 1); await link.on(); await page.waitFor(`document.querySelector('.mac-sign').hasAttribute('data-online')`, { timeout: 45_000, label: 'the Mac is back' }); for (let i = 0; i < 100 && !mac.sessions.length; i++) await wait(50);
    const [visit] = mac.sessions; assert.equal(mac.sessions.length, 1); assert.deepEqual(visit.plan, { key: `p_aaaaaa|${day}`, routine: 'r_aaaaaa', of: 2 }); assert.deepEqual(visit.scores, { pre: { pain: 2, places: [] }, post: { pain: 1, places: [] } });
    assert.deepEqual(visit.exercises.map((e) => [e.exerciseId, e.side, e.sets, e.reps, e.stopped, e.pain]), [['one_leg', 'both', 1, 0, false, null], ['box_squat', 'both', 0, 3, true, 4]]); assert.ok(visit.exercises[0].durationMs >= 38_000);
    await sync.settled(); await p.tab('days'); await page.waitFor(`document.querySelector('.plan[data-state="done"]')`); await p.shot('calendar-done');
  },

  /** Too much pain: a day of rest on the phone and on the Mac. */
  async hurts({ phone, assert }) {
    const p = await phone(), { page } = p; await page.goto(p.home); await page.waitFor(h1); await p.clickText('시작'); await page.waitFor(`document.querySelector('.visit-before')`); await setPain(page, 8); await p.clickText('시작하기');
    await page.waitFor(`${h1} === '오늘은 쉬어요'`); await figures(page); await p.shot('visit-rest'); await p.clickText('확인'); await page.waitFor(`${h1} === '오늘은 쉬어요'`); assert.equal(await page.eval(`document.querySelectorAll('#page .btn.main').length`), 0); await page.send('Page.reload'); await page.waitFor(`${h1} === '오늘은 쉬어요'`);
  },

  /** A routine is made, repeated, changed and moved, with a reload in the middle of the typing. */
  async routine({ phone, assert, addDays, link, mac, codeNow, wait }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang }), { page } = p, ko = lang === 'ko'; await page.goto(p.home); await page.waitFor(h1); await p.tab('days'); await page.waitFor(`document.querySelector('[data-k="new"]')`); await p.click('[data-k="new"]');
      await page.waitFor(`document.querySelector('[data-k="name"]')`); await fill(page, 'name', ko ? '저녁 스트레칭' : 'Evening stretch'); await p.click('.edit [data-k="add"]'); await page.waitFor(`document.querySelectorAll('.tile').length === 25`); await figures(page);
      for (const id of ['neck_turn', 'open_book', 'breath_lying']) await p.click(`[data-k="${id}"]`); assert.equal(await page.eval(`document.querySelectorAll('.tile-count').length`), 3); await p.shot('pick'); await p.click('.stick button');
      await page.waitFor(`document.querySelectorAll('.item').length === 3`); await p.click('[data-k="days"]'); await fill(page, 'time', '19:30'); await p.click('[data-k="set1+"]'); await wait(300);
      await page.send('Page.reload'); await page.waitFor(`document.querySelectorAll('.item').length === 3`, { label: 'what was typed is still there' }); assert.equal(await page.eval(`document.querySelector('[data-k="name"]').value`), ko ? '저녁 스트레칭' : 'Evening stretch');
      await figures(page); await p.shot('routine'); await page.eval(`(() => { const x = document.querySelector('#page'); x.scrollTop = x.scrollHeight; })()`); await p.shot('routine-repeat');
      // the focus and the place in the list survive that the screen is drawn anew
      await page.eval(`document.querySelector('[data-k="every"]').focus()`); const top = await page.eval(`document.querySelector('#page').scrollTop`); await p.click('[data-k="every"]'); assert.deepEqual(await page.eval(`[document.activeElement.dataset.k, Math.abs(document.querySelector('#page').scrollTop - ${top}) < 40]`), ['every', true]);
      await page.eval(`(() => { const x = document.querySelector('[data-k="grip2"]'); x.focus(); x.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); })()`); assert.equal(await page.eval(`document.activeElement.dataset.k`), 'grip1');
      await p.clickText(ko ? '저장' : 'Save'); await page.waitFor(`document.querySelector('.plan[data-state="open"]')`); await p.shot('calendar');
      await p.click('[data-k="more"]'); await page.waitFor(`document.querySelectorAll('.days-grid button').length > 27`); await p.shot('calendar-month'); await p.click('[data-k="more"]');
      // today goes to tomorrow, where nothing was planned
      const day = noon(), next = addDays(day, 1); await p.click('.plan .line'); await page.waitFor(`document.querySelector('dialog[open]')`); await p.shot('plan-sheet'); await pressIn(page, ko ? '다른 날로 옮기기' : 'Move to another day'); await page.waitFor(`document.querySelector('.pick-day')`); if (next.slice(0, 7) !== day.slice(0, 7)) await page.eval(`document.querySelectorAll('.pick-day .icon-btn')[1].click()`); await p.shot('plan-move'); await p.click(`.pick-day [data-k="${next}"]`);
      await page.waitFor(`document.querySelector('.days-grid [aria-pressed="true"]').dataset.k === '${next}'`); assert.ok(await page.eval(`Boolean(document.querySelector('.plan[data-state="later"]'))`)); await p.tab('today'); await page.waitFor(h1); assert.equal(await page.eval(h1), ko ? '오늘은 쉬는 날이에요' : 'A day off', 'nothing is left of it today');
      if (ko) { // and the Mac gets all of it
        await page.goto('about:blank'); await page.goto(p.home + '#' + codeNow()); await p.screen('stranger'); await p.clickText('연결하기'); await p.screen('install-share'); await p.clickText('나중에'); await p.screen('remote'); for (let i = 0; i < 100 && !mac.book.routines.length; i++) await wait(50); await wait(300); assert.equal(mac.book.routines[0].name, '저녁 스트레칭'); assert.deepEqual(mac.book.routines[0].items, [{ id: 'neck_turn' }, { id: 'breath_lying' }, { id: 'open_book', sets: 3 }]); assert.equal(mac.book.rules[0].every, 2); assert.equal(mac.book.rules[0].time, '19:30'); assert.equal(Object.values(mac.book.days)[0].to, next); await link.forget();
      }
    }
  },

  /** A video from YouTube becomes a movement: asked first, played in its frame, and without the internet the clock goes on without it. */
  async video({ phone, assert, playVideos, wait }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ ios: false, lang }), { page } = p, ko = lang === 'ko'; await playVideos(page, { duration: 40, title: ko ? '어깨 풀기 | 어느 채널 #shorts' : 'Loosen your shoulders | Some channel' });
      await page.goto(p.home + '?text=' + encodeURIComponent('look https://youtu.be/abcdefghijk?si=xyz')); await page.waitFor(`document.querySelector('.pl-ask')`); assert.equal(await page.eval('location.search'), '', 'what was shared leaves the address'); await p.shot('own-consent'); assert.ok(!page.requests.some((r) => r.url.includes('youtube')), 'nothing is asked for before the yes');
      await p.click('.pl-ask .main'); await page.waitFor(`document.querySelector('[data-k="name"]').value === ${JSON.stringify(ko ? '어깨 풀기' : 'Loosen your shoulders')}`, { label: 'the name comes from the video' }); await p.click('[data-k="count"]'); await p.click('[data-k="reps-"]'); assert.ok(await page.eval(`Boolean(document.querySelector('iframe.pl-video'))`)); await p.shot('own-new');
      await page.eval(`document.querySelector('.edit-end .main').click()`); await page.waitFor(`document.querySelector('.move-do')`); await p.shot('own'); await p.click('.move-do .main'); await page.waitFor(`document.querySelector('.visit-before')`); await setPain(page, 0); await p.click('.visit-actions .main');
      await page.waitFor(`document.querySelector('.visit-main .btn')`); await p.click('.visit-main .btn'); await page.waitFor(`document.querySelector('.ring[data-count]')`); await wait(600); await p.shot('visit-video');
      const box = await page.eval(`(() => { const v = document.querySelector('.pl').getBoundingClientRect(), r = document.querySelector('.ring').getBoundingClientRect(); return [v.width, v.height, r.top - v.bottom]; })()`); assert.ok(box[0] >= 200 && box[1] >= 200 && box[2] >= 0, `YouTube's rules: ${box}`);
      for (let i = 0; i < 9; i++) { await page.eval(`document.querySelector('.ring').click()`); await wait(40); } await page.waitFor(`document.querySelector('.visit-after')`); await page.eval(`document.querySelector('.visit-actions .bare').click()`); await page.waitFor(`document.querySelector('.visit-done')`); await p.click('.visit-actions .main');
      await p.tab('library'); await page.waitFor(`document.querySelector('.tile-play') || document.querySelector('.topbar button').click()`); await figures(page); await p.shot('library-own'); await p.click('[data-k="add"]'); await page.waitFor(`document.querySelector('[data-k="link"]')`); await p.shot('own-link');
    }
  },

  /** Another app was looked at. The line is dead and nobody said so; the page finds out and builds a new one, and the camera's picture is put in place again. */
  async back({ phone, link, codeNow, assert, wait }) {
    const p = await phone(), { page } = p; await pair(p, codeNow); await p.click('#menu'); await p.click('[data-mode="camera"]'); await p.click('#camera-start'); await page.waitFor(`document.querySelector('#title').textContent === '전신이 보여요'`); const before = await page.eval('__offers'), stream = `document.querySelector('#video').srcObject?.getVideoTracks()[0].readyState`;
    assert.equal(await page.eval(`localStorage.length`), 0); await page.eval('hidePage(true); killLines()'); await wait(700); assert.equal(await page.eval('__offers'), before, 'nothing is tried while nobody looks');
    const began = Date.now(); await page.eval('hidePage(false)'); await page.waitFor(`__offers > ${before}`, { timeout: 4000, label: 'a new line' }); const asked = Date.now() - began; assert.ok(asked > 1300 && asked < 3400, `after ${asked} ms`); assert.equal(await page.eval(stream), 'live'); assert.equal(await page.eval(`document.querySelector('#app').dataset.screen`), 'camera', 'the screen stays');
    for (let i = 0; i < 100 && link.info().state !== 'connected'; i++) await wait(50); await wait(500); assert.equal(link.info().known.length, 1); assert.equal(link.info().mode, 'camera'); assert.equal(await page.eval(`document.querySelector('#title').textContent`), '전신이 보여요'); console.log('  a new line after', asked, 'ms');
    // the camera was taken away meanwhile: a tap brings it back, not a question out of nowhere
    await page.eval(`document.querySelector('#video').srcObject.getVideoTracks()[0].stop(); hidePage(true); hidePage(false)`); await p.see('카메라가 꺼졌어요'); assert.ok(await page.eval(`document.querySelector('#camera-start').offsetHeight > 0`)); await p.shot('camera-gone'); await p.click('#camera-start'); await page.waitFor(`document.querySelector('#title').textContent === '전신이 보여요'`);
    await link.off(); await p.screen('trouble', 30_000); await p.tab('days'); await page.waitFor(`document.querySelector('.days')`); await link.on(); await page.waitFor(`document.querySelector('[data-tab="mac"]').hasAttribute('data-dot')`, { timeout: 45_000, label: 'by itself' }); assert.equal(await page.eval(`document.querySelector('#page').dataset.page`), 'days', 'nobody is taken away from what they look at');
  },

  /** The camera and the motion sensor are refused: each says where it is allowed again. */
  async refuse({ phone, codeNow, assert }) {
    const p = await phone(), { page } = p; await page.goto(p.home); await page.waitFor(h1); await p.tab('mac'); await page.eval('globalThis.__deny = true'); await p.clickText('카메라 켜기'); await p.see('아이폰 설정 > 앱 > Safari'); await p.shot('scan-refused');
    await pair(p, codeNow); await page.eval(`globalThis.__deny = true; DeviceOrientationEvent.requestPermission = async () => 'denied'`); await p.click('#menu'); await p.click('[data-mode="camera"]'); await p.see('영상은 폰 밖으로 나가지 않아요.'); await p.click('#camera-start'); await p.see('아이폰 설정 > 앱 > Safari'); assert.equal(await page.eval(`document.querySelector('#title').textContent`), '카메라를 허용해 주세요.'); await p.shot('camera-refused');
    await page.eval('globalThis.__deny = false'); await p.click('#camera-start'); await page.waitFor(`document.querySelector('#title').textContent === '전신이 보여요'`); await p.click('#menu'); await p.click('[data-mode="sensor"]'); await p.click('#sensor-start'); await p.see('다시 열면 또 물어봐요.'); await p.shot('sensor-refused');
    const app = await phone(); await app.page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'standalone', { get: () => true })` }); await app.page.goto(app.home + '#' + codeNow()); await app.screen('remote'); await app.click('#menu'); await app.click('[data-mode="camera"]'); await app.see('아이폰은 앱을 켤 때마다'); await app.page.eval('globalThis.__deny = true'); await app.click('#camera-start'); await app.see('앱을 완전히 닫았다 다시 열면');
  },

  /** The screen stays on while a movement runs, and only then. */
  async lock({ phone, assert }) {
    const p = await phone(), { page } = p; await watchLock(page); await page.goto(p.home); await page.waitFor(h1); await p.clickText('시작'); await page.waitFor(`document.querySelector('.visit-before')`); await p.see('폰이 무음이면'); assert.equal(await page.eval('__lock'), 0);
    await begin(p); await page.waitFor(`document.querySelector('.visit-move') && __lock === 1`, { timeout: 2000, label: 'the lock from the first movement on' }); await p.click('.visit-row .btn'); await page.waitFor('__lock === 0'); await p.click('.visit-main .btn'); await page.waitFor('__lock === 1');
    await p.click('.visit-row .btn:nth-child(3)'); await page.waitFor(`document.querySelector('.visit-during') && __lock === 0`); await p.click('.visit .topbar button'); await p.click('.visit-row .btn'); await p.click('dialog[open] .sheet-buttons .btn:nth-child(3)'); await page.waitFor(`document.querySelector('.now')`);
    await p.tab('library'); await page.waitFor(`document.querySelector('.tile')`); await p.click('[data-k="box_squat"]'); await p.click('.move-do .main'); await page.waitFor(`document.querySelector('.visit-before')`); assert.equal(await page.eval(`document.querySelector('#page').innerText.includes('무음')`), false, 'said once');
  },

  /** A visit put aside is never lost: another one begins, or another day does. */
  async aside({ phone, assert }) {
    const p = await phone(), { page } = p, day = noon(), saved = '지난번에 하던 운동을 기록해 뒀어요'; await page.goto(p.home); await page.waitFor(h1); await p.clickText('시작'); await putAside(p); assert.equal(await page.eval(h1), '하던 운동이 있어요'); const first = await kept(page, 'visit');
    await p.tab('library'); await page.waitFor(`document.querySelector('.tile')`); await p.click('[data-k="box_squat"]'); await p.click('.move-do .main'); await begin(p); await p.see(saved); await p.shot('visit-aside', { sizes: [[390, 844]] });
    const [one] = await until(async () => { const out = await waits(page); return out.length && out; }); assert.equal(one.visit.id, first.id); assert.equal(one.visit.moves.length, 1); assert.ok(one.visit.moves[0].ms > 5000); assert.notEqual((await kept(page, 'visit')).id, first.id);
    // nothing was done in this one: it goes without a word
    await p.click('.topbar button'); await p.click('dialog[open] .sheet-buttons .btn:nth-child(3)'); await page.waitFor(`document.querySelector('.move-do')`); await page.eval(`document.querySelector('.toast').replaceChildren()`); await p.click('.move-do .main'); await begin(p); await page.waitFor(`document.querySelector('.visit-move')`); assert.equal(await page.eval(`document.querySelector('.toast').textContent`), ''); assert.equal((await waits(page)).length, 1);
    // the page slept over night with a visit put aside, and with one on the screen
    for (const open of [false, true]) {
      const q = await phone(), { page: night } = q; await night.goto(q.home); await night.waitFor(h1); await q.clickText('시작'); await putAside(q); if (open) { await q.clickText('이어서 하기'); await q.see('멈췄어요'); }
      await night.eval('hidePage(true)'); await tomorrow(night); await night.eval('hidePage(false)'); await q.see(saved); await night.waitFor(`document.querySelector('.now') && ${h1} !== '하던 운동이 있어요'`); const out = await until(async () => { const x = await waits(night); return x.length && x; }); assert.equal(out.length, 1); assert.equal(out[0].visit.date, day, 'on its own day'); assert.equal(await kept(night, 'visit'), null);
    }
  },

  /** What was made on this phone goes to a computer only after a yes to that computer. */
  async consent({ phone, mac, link, codeNow, matrixOf, assert, wait }) {
    const p = await phone({ ios: false }), { page } = p, other = codeNow().split('~').map((x, i) => (i === 3 ? 'B'.repeat(43) : x)).join('~'), title = `document.querySelector('#title').textContent`, goes = '이 폰의 운동 기록과 아픈 정도, 루틴을 보내요.';
    const visitOnce = async () => { await p.tab('library'); await page.waitFor(`document.querySelector('.tile')`); await p.click('[data-k="box_squat"]'); await p.click('.move-do .main'); await begin(p, 3); await page.waitFor(`document.querySelector('.visit-main .btn')`); await p.click('.visit-main .btn'); for (let i = 0; i < 3; i++) await p.click('.ring'); await p.click('.topbar button'); await p.click('dialog[open] .sheet-buttons .btn:nth-child(2)'); await page.waitFor(`document.querySelector('.visit-after')`); await p.click('.visit-actions .bare'); await page.waitFor(`document.querySelector('.visit-done')`); await p.click('.visit-actions .main'); };
    const go = async (code) => { await page.goto('about:blank'); await page.goto(p.home + (code ? '#' + code : '')); await page.waitFor(`document.querySelector('[data-tab="mac"]')`); };
    await go(); await visitOnce(); await until(async () => (await waits(page)).length); assert.equal((await waits(page)).length, 1);
    // nobody is known yet: a link of this network is asked about too, and a no keeps everything
    await go(codeNow()); await p.screen('stranger'); assert.equal(await page.eval(title), '이 맥에 연결할까요?'); await p.see(goes); await p.shot('stranger-holds'); await wait(900); assert.equal(await page.eval('__offers'), 0); await p.clickText('연결하지 않기'); await p.screen('scan'); await go(); await wait(900); assert.equal(await page.eval('__offers'), 0); assert.equal((await waits(page)).length, 1); assert.equal(mac.sessions.length, 0);
    // the scanner in here asks the same
    await p.tab('mac'); await p.clickText('카메라 켜기'); await page.waitFor(`document.querySelector('#scan-video').readyState >= 2`); await page.eval(`drawTestQr(${JSON.stringify(matrixOf(p.home + '#' + codeNow()))})`); await p.screen('stranger'); await p.see(goes); assert.equal(await page.eval(`document.querySelector('#detail').textContent.includes('직접 찍었을 때만')`), false, 'it was just scanned'); await wait(900); assert.equal(await page.eval('__offers'), 0); await p.clickText('연결하지 않기'); await p.screen('scan'); assert.equal((await waits(page)).length, 1);
    await go(codeNow()); await p.screen('stranger'); await p.clickText('연결하기'); await p.screen('remote'); await until(() => mac.sessions.length); assert.equal(mac.sessions.length, 1); assert.equal(mac.sessions[0].scores.pre.pain, 3); await until(async () => !(await waits(page)).length); assert.equal((await waits(page)).length, 0);
    // the known Mac gets what comes later by itself, another one asks
    await link.off(); await p.see('다시', { timeout: 45_000 }); await visitOnce(); await until(async () => (await waits(page)).length); await go(other); await p.screen('stranger'); assert.equal(await page.eval(title), '다른 맥이에요. 바꿀까요?'); await p.see(goes); await wait(500); assert.equal(await page.eval('__offers'), 0); await link.on(); await p.clickText('연결하지 않기'); await until(() => mac.sessions.length > 1); assert.equal(mac.sessions.length, 2);
    // an empty phone looks for a computer without a question, and has something of its own when it answers at last
    const q = await phone({ ios: false }); await link.off(); await link.on(); const code = codeNow(); await link.off(); await q.page.goto(q.home + '#' + code); await q.screen('trouble', 30_000); await q.tab('days'); await q.click('[data-k="add"]'); await pressIn(q.page, '앱이 짠 운동'); await until(async () => (await waits(q.page)).length); const n = mac.book.once.length;
    await link.on(); await q.page.goto('about:blank'); await q.page.goto(q.home + '#' + codeNow()); await q.screen('stranger'); assert.equal(mac.book.once.length, n);
  },

  /** The same without a reload: the line comes up after the phone got something of its own. */
  async late({ phone, mac, link, codeNow, assert, wait }) {
    const p = await phone({ ios: false }), { page } = p; await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `const slow = RTCPeerConnection.prototype.setRemoteDescription; RTCPeerConnection.prototype.setRemoteDescription = async function (...x) { while (globalThis.__hold !== false) await new Promise((ok) => setTimeout(ok, 50)); return slow.apply(this, x); };` });
    await page.goto(p.home + '#' + codeNow()); await p.screen('connecting'); await p.tab('days'); await p.click('[data-k="add"]'); await pressIn(page, '앱이 짠 운동'); await until(async () => (await waits(page)).length); await page.eval('globalThis.__hold = false'); await p.screen('stranger'); await wait(600);
    assert.equal(mac.book.once.length, 0, 'nothing went before the answer'); assert.equal(link.info().state, 'waiting'); assert.equal(await kept(page, 'pairing'), null); await p.clickText('연결하기'); await until(() => mac.book.once.length); assert.equal(mac.book.once.length, 1);
  },

  /** Taken off on the Mac: the copy on the phone goes, and the phone says so wherever the person is. */
  async forgotten({ phone, mac, link, codeNow, assert }) {
    mac.config = { nick: '별이' }; const p = await phone(), { page } = p; await pair(p, codeNow); await p.tab('today'); await p.see('별이님'); await link.forget(); await p.see('맥에서 이 폰을 지워서, 폰의 기록도 지웠어요.'); await until(async () => !(await kept(page, 'notebook')).news); const left = await kept(page, 'notebook'); assert.equal(left.news, null); assert.equal(left.out.length, 0); assert.equal(await kept(page, 'pairing'), null); await p.tab('mac'); await p.screen('trouble'); await p.see('폰의 기록도 지웠어요.'); await p.shot('trouble-forgotten');
    // one that was away meanwhile hears of it as soon as it finds the Mac again; what it had not handed over goes too
    const q = await phone(); await pair(q, codeNow); await until(async () => (await kept(q.page, 'notebook'))?.news); const { id } = link.info().device; await link.off(); await q.tab('days'); await q.click('[data-k="add"]'); await pressIn(q.page, '앱이 짠 운동'); await until(async () => (await waits(q.page)).length); await q.page.goto('about:blank');
    await link.forget(id); await link.on(); assert.equal(link.info().known.some((x) => x.id === id), false); await q.page.goto(q.home); await q.see('맥에서 이 폰을 지워서, 폰의 기록도 지웠어요.'); await until(async () => !(await kept(q.page, 'notebook')).news); const after = await kept(q.page, 'notebook'); assert.equal(after.news, null); assert.equal(after.out.length, 0); assert.equal(await kept(q.page, 'pairing'), null);
  },

  /** An iPhone with another browser: its own way to the home screen, and its own name in the settings. */
  async browsers({ phone, codeNow, assert }) {
    for (const [sign, name, where] of [['CriOS', 'Chrome', '주소 옆의 공유를 누르세요.'], ['EdgiOS', 'Edge', '메뉴를 열고 공유를 누르세요.'], ['FxiOS', 'Firefox', '메뉴를 열고 공유를 누르세요.']]) {
      const p = await phone(), { page } = p; await page.send('Network.setUserAgentOverride', { userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${sign}/138.0 Mobile/15E148 Safari/604.1`, platform: 'iPhone' });
      await page.goto(p.home + '#' + codeNow()); await p.screen('install-share'); await p.see(where); await p.shot(`install-${name.toLowerCase()}`); await p.clickText('다음'); await p.screen('install-add'); await p.clickText('다음'); await p.screen('install-open'); assert.equal(await page.eval(`document.querySelector('#title').textContent`), '추가를 누르세요'); await p.clickText('다 했어요'); await p.screen('remote');
      await page.eval('globalThis.__deny = true'); await p.click('#menu'); await p.click('[data-mode="camera"]'); await p.click('#camera-start'); await p.see(`아이폰 설정 > 앱 > ${name} > 카메라`);
    }
  },

  /** A day between two planned ones, a routine with nothing in it, and days the Mac never told about. */
  async between({ phone, mac, sync, codeNow, assert, addDays, wait }) {
    const day = noon(), next = addDays(day, 2), old = addDays(day, -110); mac.book = { ...mac.book, routines: [{ id: 'r_aaaaaa', name: '아침', color: 1, items: [{ id: 'box_squat' }] }, { id: 'r_bbbbbb', name: '빈 루틴', color: 2, items: [] }], rules: [{ id: 'p_aaaaaa', routine: 'r_aaaaaa', start: addDays(day, -119), until: null, every: 11, time: null, cue: '' }], once: [{ id: 'o_aaaaaa', routine: 'r_aaaaaa', date: next, time: null }] };
    const p = await phone(), { page } = p; await pair(p, codeNow); await p.tab('today'); await page.waitFor(`${h1} === '오늘은 쉬는 날이에요'`); await p.see('다음은'); assert.equal(await page.eval(`document.querySelectorAll('#page .btn.main, #page [data-start]').length`), 0); await figures(page); await p.shot('today-off'); await p.clickText('그래도 하기'); await page.waitFor(`${h1} === '오늘 운동' && document.activeElement.matches('[data-start]')`);
    // days before the first one the Mac told about say nothing
    await p.tab('days'); await page.waitFor(`document.querySelector('.days-grid')`); await p.click('[data-k="more"]'); const months = (Number(day.slice(0, 4)) - Number(old.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(old.slice(5, 7)), at = (d) => page.eval(`document.querySelector('.days-grid [data-k="${d}"]')?.dataset.state ?? null`);
    for (let i = 0; i < months; i++) { await page.eval(`document.querySelector('.days-move .icon-btn').click()`); await wait(30); } const due = [0, 1, 2, 3].map((i) => addDays(day, -119 + 11 * i)); assert.equal(await at(due[0]) ?? await at(due[1]), null); const [shown] = await page.eval(`[...document.querySelectorAll('.days-grid [data-state]')].map((b) => b.dataset.k)`); assert.ok(!shown || shown >= addDays(day, -100), shown);
    await p.click(`.days-grid [data-k="${old}"]`); await p.see('더 오래된 날은 맥에 있어요.'); assert.equal(await page.eval(`document.querySelectorAll('.plan').length`), 0); assert.equal(await page.eval(`document.querySelector('#page').innerText.includes('이날은 기록이 없어요')`), false); await p.shot('calendar-old');
    // a routine without movements leads to them
    mac.book = { ...mac.book, once: [{ id: 'o_bbbbbb', routine: 'r_bbbbbb', date: day, time: null }, { id: 'o_cccccc', routine: 'r_aaaaaa', date: day, time: '06:00' }] }; sync.changed(); await p.tab('today'); await page.waitFor(`${h1} === '아침'`); await page.waitFor(`document.querySelector('.now-words .line .go')?.textContent === '동작 넣기'`); await p.shot('today-empty'); await p.click('.now-words .line'); await page.waitFor(`document.querySelector('.edit [data-k="add"]')`); await page.eval(`document.querySelector('.topbar button').click()`); await page.waitFor(`document.querySelector('.days')`); await p.clickText('오늘로');
    await page.waitFor(`document.querySelector('.plan')`); await page.eval(`[...document.querySelectorAll('.plan .line')].find((b) => b.textContent.includes('빈 루틴')).click()`); await page.waitFor(`document.querySelector('dialog[open]')`); const rows = await page.eval(`[...document.querySelectorAll('dialog[open] .line')].map((b) => b.textContent)`); assert.equal(rows[0], '동작 넣기'); assert.ok(!rows.includes('시작')); await p.shot('plan-empty'); await page.eval(`document.querySelector('dialog[open] .sheet-buttons .bare').click()`);
    // it became empty while the question stood there: that is said, and nobody is told to rest
    await p.tab('today'); await p.clickText('시작'); await page.waitFor(`document.querySelector('.visit-before')`); mac.book = { ...mac.book, routines: mac.book.routines.map((r) => ({ ...r, items: [] })) }; sync.changed(); await until(async () => (await kept(page, 'notebook')).news.book.routines[0].items.length === 0); await begin(p); await page.waitFor(`${h1} === '아직 넣은 동작이 없어요'`); await p.shot('visit-empty'); await p.clickText('동작 넣기'); await page.waitFor(`document.querySelector('.edit [data-k="add"]')`);
  },

  /** What the Mac chose comes without a reason, and the phone gives none: it says what kind of day it is. */
  async kinds({ phone, link, codeNow, assert }) {
    const p = await phone(), { page } = p, say = async (level) => { await page.eval(`(async () => { const { name } = (await indexedDB.databases()).find((d) => d.name.includes('-phone:' + new URL('.', location.href).pathname)); await new Promise((done) => { const open = indexedDB.open(name); open.onsuccess = () => { const tx = open.result.transaction('settings', 'readwrite'), all = tx.objectStore('settings'), ask = all.get('notebook'); ask.onsuccess = () => { const x = ask.result; for (const a of x.news.auto) Object.assign(a, { level: '${level}', why: [], items: '${level}' === 'light' ? [{ id: 'tall_stand', sets: 1 }] : [] }); all.put(x, 'notebook'); }; tx.oncomplete = () => { open.result.close(); done(); }; }; }); })()`); await page.send('Page.reload'); await page.waitFor(h1); };
    await pair(p, codeNow); await until(async () => (await kept(page, 'notebook'))?.news); await link.off();
    for (const [level, title, words] of [['light', '오늘은 가볍게', '평소보다 가볍게 해요.'], ['rest', '오늘은 쉬어요', '오늘은 몸을 쉬게 해 주세요.'], ['stop', '오늘은 쉬어요', '오늘은 몸을 쉬게 해 주세요.'], ['ask', '먼저 의사에게 물어보세요', '맥에서 답하면 여기에도 운동이 나와요.']]) { await say(level); assert.equal(await page.eval(h1), title); await p.see(words); }
  },

  /** A finger turns the figure sideways and scrolls the page up and down; a tap is answered; nothing of it in a visit. */
  async friend({ phone, wait, assert }) {
    const here = `(async () => [...(await (await import(new URL('../web/figure/index.mjs', location.href))).openStudio()).friends])()`, p = await phone(), { page } = p; await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type, at) => page.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] }), swipe = async ([x, y], [dx, dy], lift = true) => { await touch('touchStart', [x, y]); for (let i = 1; i <= 12; i++) { await touch('touchMove', [x + dx * i / 12, y + dy * i / 12]); await wait(14); } if (lift) await touch('touchEnd'); };
    const f = (x) => figureIn(page, x, here), when = (x) => comes(page, x, { here }), place = (joint) => spot(page, joint, here), steady = async () => { await when('f.view'); await f('(f.hands.guard.picture = () => false, f.hands.guard.level = 0)'); await when('!f.hands.turn.moving && f.time > .2'); };
    await page.goto(p.home); await page.waitFor(h1); await figures(page); await steady(); const home = await f('f.view');
    await swipe(await place('spine03'), [90, 30], false); const now = await f('f.view'); assert.ok(now[0] < home[0] - 20 && now[1] > home[1] + 3, `${home} ${now}`); await p.shot('friend-turned', { sizes: [[390, 844]] }); assert.equal(await f('f.busy'), true); await touch('touchEnd'); await when('!f.hands.turn.away && !f.hands.turn.moving && !f.hands.pointer');
    const at = await place('upperarm_L'); await touch('touchStart', at); await when('f.hands.dent.x > .8'); await touch('touchEnd'); await when('f.hands.friend.busy'); await when('f.hands.friend.still && !f.hands.add && f.hands.dent.still'); assert.equal(await page.eval('getSelection().toString()'), '');
    // the page of a movement: it stays as it was turned, and the page still scrolls over the figure
    await p.tab('library'); await page.waitFor(`document.querySelector('.tile')`); await page.eval(`document.querySelector('[data-k="box_squat"]').click()`); await page.waitFor(`document.querySelector('.move-figure')`); await figures(page); await steady(); assert.equal(await f('all.length'), 1); const first = await f('f.view');
    await swipe(await place('spine03'), [6, -160]); await wait(500); assert.ok(await page.eval(`document.querySelector('#page').scrollTop`) > 60, 'the page scrolls'); assert.deepEqual((await f('f.view')).map(Math.round), first.map(Math.round), 'and the figure is not turned by it'); await page.eval(`document.querySelector('#page').scrollTop = 0`); await wait(300);
    await swipe(await place('spine03'), [-90, 0]); await wait(1200); const turned = await f('f.view'); assert.ok(turned[0] > first[0] + 25, `${first} ${turned}`); await wait(2800); assert.deepEqual((await f('f.view')).map(Math.round), turned.map(Math.round)); assert.equal(await page.eval(`document.querySelector('#page').scrollTop`), 0); await p.shot('friend-page', { sizes: [[390, 844]] });
    // a visit takes no notice of anybody
    await p.tab('today'); await page.waitFor(`document.querySelector('[data-start]')`); await p.click('[data-start]'); await begin(p); await page.waitFor(`document.querySelector('.visit-main .btn')`); await figures(page); assert.equal(await f('all.length'), 0); await p.click('.visit-main .btn'); await wait(900); assert.equal(await f('all.length'), 0); assert.equal(await page.eval(`[...document.querySelectorAll('canvas')].some((c) => c.style.touchAction)`), false);
  },

  /** A small phone lying on its side: every page of a visit is whole. */
  async lying({ phone, assert }) {
    for (const lang of ['ko', 'en']) {
      const p = await phone({ lang }), { page } = p, sizes = [[667, 375], [844, 390]], shot = (name) => p.shot(`lying-${name}`, { sizes }); await page.goto(p.home); await page.waitFor(h1); await figures(page); await page.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 1, mobile: true }); await new Promise((ok) => setTimeout(ok, 1500)); const tall = await page.eval(`document.querySelector('.now-figure').clientHeight`); assert.ok(tall > 200 && tall <= 375, `the figure stays in its place: ${tall}`); await shot('today'); await p.click('[data-start]'); await page.waitFor(`document.querySelector('.visit-before')`); await shot('before'); await setPain(page, 3); await shot('before-told'); await p.click('.visit-actions .main');
      await page.waitFor(`document.querySelector('.visit-move')`); await figures(page); await shot('ready'); await p.click('.visit-main .btn'); await shot('move'); await p.click('.visit-row .btn'); await shot('paused'); await p.click('.visit-row .btn'); await page.waitFor(`document.querySelector('dialog[open]')`); await shot('stop'); await p.click('dialog[open] .sheet-buttons .btn'); await p.click('.visit-row .btn:nth-child(3)'); await page.waitFor(`document.querySelector('.visit-during')`); await shot('during'); await p.click('.visit-actions .bare'); await page.waitFor(`document.querySelector('.visit-odd')`); await shot('signs');
      await p.click('.visit .topbar button'); await p.click('.visit .topbar button'); await p.click('.visit-main .btn'); await hurry(page, 12); await new Promise((ok) => setTimeout(ok, 700)); await p.click('.topbar button'); await p.click('dialog[open] .sheet-buttons .btn:nth-child(2)'); await page.waitFor(`document.querySelector('.visit-after')`); await hurry(page, 1); await shot('after'); await setPain(page, 1); await p.click('.visit-actions .main'); await page.waitFor(`document.querySelector('.visit-done')`); await figures(page); await shot('done');
      const q = await phone({ lang }); await q.page.goto(q.home); await q.page.waitFor(h1); await q.click('[data-start]'); await begin(q, 8); await q.page.waitFor(`document.querySelector('.visit-rest')`); await figures(q.page); await q.shot('lying-rest', { sizes });
    }
  },
};
