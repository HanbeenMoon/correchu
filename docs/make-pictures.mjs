// Makes the pictures of the README and of the landing page out of the real app, with example records and the app's 3D figure in front of the camera:
// node docs/make-pictures.mjs [today session move body plan follow app|plan|follow-[en-]light|dark moves stills]   `session` and the films need a graphics card.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/server.mjs';
import { newMove } from '../shared/book.mjs';
import { weekday } from '../shared/calendar.mjs';
import { addDays } from '../shared/plan.mjs';
import { STORY } from '../site/story.js';
import { launch } from '../tests/browser/cdp.mjs';

const out = new URL('./images/', import.meta.url).pathname, site = new URL('../site/', import.meta.url).pathname, wanted = process.argv.slice(2), args = process.env.APP_CHROME_ARGS?.split(' ') ?? [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), day = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const config = { welcomed: true, heightCm: 175, length: 15, level: 1, levelAsked: addDays(day, -2), measure: 'glance', care: ['neck', 'back', 'hip'], gear: ['chair', 'towel', 'cushion', 'band'], safety: { at: '2026-01-01T00:00:00.000Z', flags: [], asked: false } };

const WORDS = { ko: { film: '만세 스트레칭', wake: '아침 몸풀기', back: '등 펴기', cue: '커피 내리고 나서' }, en: { film: 'Reach-up stretch', wake: 'Morning warm-up', back: 'Open the back', cue: 'after making coffee' } };
/** Days of the week counted from today, so that the pictures look the same on every day: today the app's own plan. */
const on = (n) => ((weekday(day) - 1 + n) % 7) + 1, WAKE = [on(1), on(3), on(6)], BACK = [on(2), on(4)];
/** Three weeks of an invented person who trains most days and stands a little straighter at the end. */
async function records(put) {
  for (const n of [21, 20, 18, 17, 15, 14, 12, 10, 9, 7, 6, 4, 3, 2, 1]) {
    const date = addDays(day, -n), at = Date.parse(`${date}T08:00:00`), k = n / 21, jitter = Math.sin(n * 2.3) * .25;
    const v = { pelvis_shift: .6 + 1.4 * k + jitter, trunk_shift: -.5 - 1.1 * k - jitter, head_shift: .4 + .7 * k, shoulder_tilt: -.7 - 1.1 * k + jitter * .5, pelvis_tilt: .5 + .8 * k };
    const at0 = (d) => Object.fromEntries(Object.entries(v).map(([id, x]) => [id, { v: x + Math.sign(x) * d, q: 'ok' }]));
    const take = (phase, i, d) => ({ id: `c0${i}`, stepId: 'static_front', phase, repeat: 1, view: 'front', source: 'main', startedAt: at + i * 1000, metrics: Object.fromEntries(Object.entries(at0(d)).map(([id, x]) => [id, { ...x, sd: .2, n: 80 }])) });
    const w = weekday(date), [rule, routine, moves] = WAKE.includes(w) ? ['p_example1', 'r_example1', ['my_example1', 'neck_turn', 'trunk_turn']] : BACK.includes(w) ? ['p_example2', 'r_example2', ['bird_dog', 'open_book', 'breath_lying']] : w === weekday(day) ? ['p_example3', 'auto', ['box_squat', 'one_leg', 'open_book']] : [null, null, ['tall_stand', 'one_leg']]; // see calendar()
    const done = moves.map((exerciseId) => ({ exerciseId, ...(exerciseId.startsWith('my_') && { name: WORDS.ko.film }), side: 'none', durationMs: 60000, cues: 0, holds: 0, cut: 0, inBandPct: 88, pain: null, stopped: false, reason: '', tracked: true, usual: {} }));
    await put(`/api/sessions/example-${date}`, { schema: 1, id: `example-${date}`, kind: 'daily', protocol: 'glance', date, startedAt: at, endedAt: at + 900000, tz: 'Asia/Seoul', env: { place: '' }, ...(rule && { plan: { key: `${rule}|${date}`, routine } }), scores: { pre: { pain: 3, places: ['neck'] }, post: { pain: 2, places: [] } },
      captures: [take('pre', 1, .6), take('post', 2, 0)], exercises: done.map((x, i) => ({ ...x, id: `e0${i + 1}`, startedAt: at + i * 70000, sets: 1, reps: 0, cues: [], holds: [], rules: [], series: false })), events: [], notes: '',
      summary: { metrics: { pre: at0(.6), post: at0(0), single: {} }, repeats: {}, scores: { pre: { pain: 3 }, post: { pain: 2 } }, exercises: done, flags: [], durationMin: 15 } });
  }
  await put(`/api/reactions/${day}`, { schema: 1, date: day, forSession: `example-${addDays(day, -1)}`, at: new Date().toISOString(), worse: 'same', numb: false, weak: false });
}

/** The same person's calendar: two routines on days of their own, the app's plan today, and next week one day moved and one left out. The past is what the records above say. */
async function calendar(post, lang) {
  const w = WORDS[lang], start = addDays(day, -21), next = (days) => [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(day, n)).find((d) => days.includes(weekday(d)));
  await post({ do: 'move', move: newMove({ id: 'my_example1', name: w.film, place: 'stand', does: 'time', sec: 40, source: film ? { kind: 'file', type: 'video/webm', bytes: film.length } : null }) },
    { do: 'routine', routine: { id: 'r_example1', name: w.wake, color: 3, items: [{ id: 'my_example1' }, { id: 'neck_turn' }, { id: 'trunk_turn' }] } }, { do: 'routine', routine: { id: 'r_example2', name: w.back, color: 0, items: [{ id: 'bird_dog' }, { id: 'open_book' }, { id: 'breath_lying' }] } },
    { do: 'rule', rule: { id: 'p_example1', routine: 'r_example1', start, until: null, days: [...WAKE].sort(), time: '07:30', cue: w.cue } }, { do: 'rule', rule: { id: 'p_example2', routine: 'r_example2', start, until: null, days: [...BACK].sort(), time: '21:00', cue: '' } }, { do: 'rule', rule: { id: 'p_example3', routine: 'auto', start, until: null, days: [weekday(day)], time: '08:00', cue: '' } });
  await post({ do: 'day', key: `p_example2|${next(BACK)}`, day: { to: addDays(next(BACK), 3) } }, { do: 'day', key: `p_example1|${next(WAKE)}`, day: { skip: true } });
}
/** A film of nobody: the app's own figure in a room of another colour, eight seconds long. */
let film = null;
const makeFilm = (p) => p.eval(`(async () => {
  const { showFigure, keyTime } = await import('/figure/index.mjs'); document.documentElement.dataset.theme = 'dark'; const W = 1280, H = 720, small = document.body.appendChild(document.createElement('canvas')), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = out.getContext('2d');
  small.style.cssText = 'position:fixed;left:0;top:0;width:' + W / devicePixelRatio + 'px;height:' + H / devicePixelRatio + 'px'; const f = await showFigure(small, { move: 'arm_raise', pad: [.1, .06, .1, .05], focus: [] }), wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, '#33525a'); wall.addColorStop(.72, '#2a434a'); wall.addColorStop(.721, '#6e5a47'); wall.addColorStop(1, '#57473a');
  const rec = new MediaRecorder(out.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 4e6 }), parts = [], began = performance.now(); rec.ondataavailable = (e) => parts.push(e.data); let on = true;
  const draw = () => { if (!on) return; g.fillStyle = wall; g.fillRect(0, 0, W, H); f.seek(((performance.now() - began) / 1000) % f.duration); g.drawImage(small, 0, 0, W, H); requestAnimationFrame(draw); }; draw(); rec.start(); await new Promise((r) => setTimeout(r, 8000)); await new Promise((r) => { rec.onstop = r; rec.stop(); }); on = false;
  const code = async (blob) => { const bytes = new Uint8Array(await blob.arrayBuffer()); let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(text); };
  g.fillStyle = wall; g.fillRect(0, 0, W, H); f.seek(keyTime(f.move)); g.drawImage(small, 0, 0, W, H); const still = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }); still.getContext('2d').drawImage(out, 0, 0, 640, 360); f.free();
  return { film: await code(new Blob(parts)), still: await code(await new Promise((r) => still.toBlob(r, 'image/jpeg', .86))) }; })()`, { timeout: 60000 }).then((x) => ({ film: Buffer.from(x.film, 'base64'), still: Buffer.from(x.still, 'base64') }));

const dataDir = await mkdtemp(join(tmpdir(), 'pictures-')), server = await startServer({ port: 0, dataDir }), base = server.urls.main.replace(/\/$/, '');
const chrome = await launch({ args, width: 1280, height: 820 });
try {
  const put = async (path, body) => { const r = await fetch(base + path, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); };
  await put('/api/config', config); await records(put); await mkdir(out, { recursive: true });
  const post = async (...acts) => { const r = await fetch(`${base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts }) }); if (!r.ok) throw new Error(`book: ${r.status} ${await r.text()}`); };
  const page = async (hash, { actor, scheme } = {}) => { const p = await chrome.newPage(null, { w: 1280, h: 820 }); if (actor) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: await readFile(new URL('../tests/browser/actor.js', import.meta.url), 'utf8') }); if (scheme) await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] }); await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false }); await p.goto(`${base}/${hash}`); return p; };
  const until = async (p, when, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await p.eval(when)) return; throw new Error(`never: ${when}`); };
  /** The figure's shape has arrived and every canvas had time to draw it and to come to rest. */
  const drawn = async (p) => { await until(p, `performance.getEntriesByType('resource').some((r) => /body\\.bin/.test(r.name) && r.responseEnd > 0)`); await wait(6000); };
  const month = async (scheme) => { const p = await page('#/plan', { scheme }); await p.waitFor(`document.querySelector('.cal-chip')`); await drawn(p); return p; };
  /** Some seconds into the person's own film. */
  const along = async (scheme) => { const p = await page('#/run?only=my_example1', { scheme, actor: true }); await until(p, `[...document.querySelectorAll('.stage button.main')].some((b) => b.offsetParent)`); await wait(700); await p.eval(`[...document.querySelectorAll('.stage button.main')].find((b) => b.offsetParent).click()`); await wait(12000); return p; };
  const today = async (scheme) => { const p = await page('#/', { scheme }); await drawn(p); return p; };
  const SHOTS = {
    today: () => today(),
    async session() { // the figure leans on one leg, and the stage has just said so
      const p = await page('#/run?only=box_squat', { actor: true }); await p.waitFor('globalThis.actor'); await p.eval('void (actor.wrong = actor.mirror = true)');
      const go = `(() => { for (const b of document.querySelectorAll('.stage button.main, .question button')) if (b.offsetParent && /^(시작|바로 하기|건너뛰고 시작|0)$/.test(b.textContent.trim())) b.click(); const cue = document.querySelector('.st-cue'); return /^[2-5] \\/ /.test(document.querySelector('.st-big')?.textContent ?? '') && Boolean(cue?.offsetParent && !cue.hidden && cue.dataset.tone !== 'good' && cue.textContent.trim() && document.querySelector('.st-meter[data-level=out]')); })()`;
      for (const end = Date.now() + 240000; !await p.eval(go); await wait(60)) if (Date.now() > end) throw new Error(`the movement never began: ${await p.eval('document.body.innerText.slice(0, 300)')}`);
      await wait(160); return p; // before it has come back
    },
    async move() { const p = await page('#/moves/box_squat'); await drawn(p); return p; },
    async body() { const p = await page('#/body'); await drawn(p); await wait(2500); return p; },
    plan: () => month(), follow: () => along(),
    'app-light': () => today('light'), 'app-dark': () => today('dark'), 'plan-light': () => month('light'), 'plan-dark': () => month('dark'), 'follow-light': () => along('light'), 'follow-dark': () => along('dark'),
  };
  for (const n of Object.keys(SHOTS).filter((n) => /-(light|dark)$/.test(n))) SHOTS[n.replace('-', '-en-')] = SHOTS[n];
  const asked = (n) => !wanted.length || wanted.includes(n), save = async (n) => {
    const p = await SHOTS[n]();
    if (/-(light|dark)$/.test(n)) { // the landing page: smaller, and as WebP
      await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1.5, mobile: false }); await wait(1200);
      const { data } = await p.send('Page.captureScreenshot', { format: 'webp', quality: 88 }); await writeFile(join(site, `${n}.webp`), Buffer.from(data, 'base64'));
    } else await p.screenshot(join(out, `${n}.png`));
    console.log(n, p.errors.join(' ')); await p.close();
  };
  // The settings belong to the server, so pictures with other settings come one group after the other.
  if (Object.keys(SHOTS).some((n) => /^(today|app|plan|follow)/.test(n) && asked(n))) {
    const p = await page('#/moves'); await drawn(p); const made = await makeFilm(p); film = made.film; await p.close();
    for (const [kind, type, body] of [['video', 'video/webm', film], ['picture', 'image/jpeg', made.still]]) { const r = await fetch(`${base}/api/moves/my_example1/${kind}`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': type }, body }); if (!r.ok) throw new Error(`${kind}: ${r.status} ${await r.text()}`); }
  }
  for (const [lang, look, names] of [['ko', 'light', ['today', 'session', 'move', 'body', 'plan', 'follow']], ['ko', null, ['app-light', 'app-dark', 'plan-light', 'plan-dark', 'follow-light', 'follow-dark']], ['en', null, ['app-en-light', 'app-en-dark', 'plan-en-light', 'plan-en-dark', 'follow-en-light', 'follow-en-dark']]]) {
    const now = names.filter(asked); if (!now.length) continue;
    await put('/api/config', { ...config, lang, look }); if (film) await calendar(post, lang); for (const n of now) await save(n); // one at a time: a page that is not in front stands still
  }
  if (asked('moves')) { // the landing page's list: every exercise at its key moment, the start of it faint behind, on a clear ground
    const p = await page('#/'); await drawn(p);
    const made = JSON.parse(await p.eval(`(async () => {
      const { showFigure, keyTime } = await import('/figure/index.mjs'), { EXERCISE } = await import('/shared/exercises.mjs'), made = {}, canvas = document.body.appendChild(document.createElement('canvas'));
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:200px';
      for (const theme of ['light', 'dark']) { document.documentElement.dataset.theme = theme;
        for (const id of Object.keys(EXERCISE)) { const f = await showFigure(canvas, { move: id, trace: true, pad: [.05, .06, .05, .07] }); f.seek(keyTime(f.move)); made['m-' + id + '-' + theme] = canvas.toDataURL('image/webp', .8).split(',')[1]; f.free(); } }
      return JSON.stringify(made); })()`, { timeout: 120000 }));
    for (const [name, data] of Object.entries(made)) await writeFile(join(site, `${name}.webp`), Buffer.from(data, 'base64'));
    console.log('moves', Object.keys(made).length, p.errors.join(' ')); await p.close();
  }
  if (asked('stills')) { // the large pictures of the landing page, for whoever has no WebGL or no script, and the one that goes with a shared link
    const lean = { from: 'stand', pelvis: { at: [0, 0, .015] }, spine: { bend: 4, up: 14 }, neck: { bend: 20, nod: -9 }, girdle_L: { fwd: 8 }, girdle_R: { fwd: 8 } }, side = { az: -62, el: 5, line: true }, pad = [.06, .13, .06, .07];
    const STILLS = {
      story: [450, 670, { move: STORY, line: true, time: 2.2, pad }], before: [320, 550, { ...side, pose: lean, pad }], after: [320, 550, { ...side, pose: { from: 'stand' }, pad }],
      level: [750, 450, { move: 'bird_dog', on: 'low_back', az: 52, el: 24, focus: [], pad: [.03, .06, .03, .06] }],
    };
    const p = await page('#/'); await drawn(p);
    for (const theme of ['light', 'dark']) for (const [name, [w, h, o]] of Object.entries(STILLS)) {
      const data = await p.eval(`(async () => {
        const { showFigure, keyTime } = await import('/figure/index.mjs'), { MOVES } = await import('/figure/moves/index.mjs'), { on, time, ...o } = ${JSON.stringify(o)};
        document.documentElement.dataset.theme = '${theme}'; const canvas = document.body.appendChild(document.createElement('canvas')); canvas.style.cssText = 'position:fixed;left:0;top:0;width:${w}px;height:${h}px';
        if (on) o.move = { ...MOVES[o.move], things: [...MOVES[o.move].things, ['phone', { on }]] };
        const f = await showFigure(canvas, o), crown = (b) => { let top = [0, 0, 0]; for (let v = 0; v < b.data.count; v++) { const q = b.vertex(v); if (q[1] > top[1]) top = q; } return top[2]; };
        if (o.move) f.seek(time ?? keyTime(f.move)); if (o.line) f.set({ lineAt: [0, 0, '${name}' === 'before' ? -.012 : crown(f.body)] }); // the line belongs to the place, not to the head that leans away from it
        const data = canvas.toDataURL('image/webp', .86).split(',')[1]; f.free(); canvas.remove(); return data; })()`, { timeout: 60000 });
      await writeFile(join(site, `${name}-${theme}.webp`), Buffer.from(data, 'base64'));
    }
    const body = (await readFile(join(site, 'story-light.webp'))).toString('base64');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await p.eval(`(async () => { document.documentElement.dataset.theme = 'light'; document.body.replaceChildren();
      const add = (tag, css, more) => { const n = Object.assign(document.createElement(tag), more); n.style.cssText = 'position:absolute;' + css; document.body.append(n); return n; };
      add('div', 'inset:0;background:var(--ground)', {}); await add('img', 'left:64px;top:-8px;height:646px', { src: 'data:image/webp;base64,${body}' }).decode();
      add('div', 'left:556px;top:154px;font-weight:760;font-size:172px;letter-spacing:-.06em;line-height:1', { textContent: '코렉추' });
      add('div', 'left:568px;top:354px;font-weight:640;font-size:41px;letter-spacing:-.03em;line-height:1.42;white-space:pre', { textContent: '보고 따라 하는 집 운동\\nHome exercise you can follow' }); await document.fonts.ready; return 1; })()`);
    await wait(900); await p.screenshot(join(site, 'og.png')); console.log('stills', p.errors.join(' ')); await p.close();
  }
} finally { await chrome.close(); await server.close(); await rm(dataDir, { recursive: true, force: true }); }
