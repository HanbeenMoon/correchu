// The whole way with the real pose model: the app's own 3D figure stands in for a person, once in the right form and once in the wrong one.
// node tests/browser/actor.browser.mjs [move …]   Needs a graphics card; takes about a minute for each move. APP_CHROME_ARGS adds flags.
import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../server/server.mjs';
import { launch } from './cdp.mjs';

// What the camera in front can tell apart. The others hide their mistake from it and say so on their page (`blind`).
const TELLS = ['box_squat', 'one_leg', 'band_w', 'shoulder_down', 'trunk_turn', 'neck_turn'], QUIET = ['hip_hinge', 'arm_raise', 'tall_stand', 'breath_seated', 'pelvis_center'];
const wanted = process.argv.slice(2), moves = wanted.length ? wanted : [...TELLS, ...QUIET], source = await readFile(new URL('./actor.js', import.meta.url), 'utf8');
const unknown = moves.filter((m) => ![...TELLS, ...QUIET].includes(m)); if (unknown.length) { console.log(`not a movement for this test: ${unknown.join(', ')}; there are: ${[...TELLS, ...QUIET].join(' ')}`); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One visit with one movement, from its first picture to the saved record. */
async function visit(base, move, wrong) {
  const had = (await fetch(`${base}/api/sessions`).then((r) => r.json())).sessions.map((s) => s.id), chrome = await launch({ width: 1280, height: 820, args: process.env.APP_CHROME_ARGS?.split(' ') ?? [] });
  try {
    const p = await chrome.newPage(null, { w: 1280, h: 820 }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source }); await p.goto(`${base}/#/run?only=${move}`); await p.waitFor('globalThis.actor'); await p.eval(`void (actor.wrong = ${wrong})`);
    for (let seen = false, end = Date.now() + 240000; Date.now() < end; await wait(100)) {
      const step = await p.eval(`(() => { for (const b of document.querySelectorAll('.stage button.main, .question button')) if (b.offsetParent && /^(시작|바로 하기|건너뛰고 시작|0)$/.test(b.textContent.trim())) b.click(); return document.querySelector('.stage')?.dataset.step ?? ''; })()`);
      if (step === move) seen = true; else if (seen) {
        const s = (await fetch(`${base}/api/sessions`).then((r) => r.json())).sessions.find((x) => !had.includes(x.id)), e = s && (await fetch(`${base}/api/sessions/${s.id}`).then((r) => r.json())).exercises?.[0];
        if (e) { assert.deepEqual(p.errors, []); return e; }
      }
    }
    throw new Error('it never came to an end');
  } finally { await chrome.close(); }
}

const told = (e) => [...e.cues, ...e.holds].map((c) => `${c.rule} ${c.dir} ${c.value}`); let bad = 0;
for (const move of moves) {
  const dataDir = await mkdtemp(join(tmpdir(), 'actor-')), server = await startServer({ port: 0, dataDir }), base = server.urls.main.replace(/\/$/, '');
  try {
    // Korean, whatever the browser speaks: the figure does what the words on the stage say (actor.js).
    await fetch(`${base}/api/config`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'ko', welcomed: true, heightCm: 168, length: 15, level: 1, muted: true, measure: 'glance' }) });
    const right = await visit(base, move, false); assert.ok(right.tracked, 'the camera followed it'); assert.deepEqual(told(right), [], 'the right form is left in peace');
    if (!TELLS.includes(move)) { console.log(`ok   ${move}`); continue; }
    const wrong = await visit(base, move, true); assert.ok(told(wrong).length, 'the wrong form is noticed'); console.log(`ok   ${move}: ${told(wrong).slice(0, 3).join(', ')}`); // the first visit has shown the app what is usual here
  } catch (e) { bad++; console.log(`FAIL ${move}: ${e.message}`); } finally { await server.close(); await rm(dataDir, { recursive: true, force: true }); }
}
process.exit(bad ? 1 : 0);
