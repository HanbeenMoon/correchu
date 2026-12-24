// Lets a browser test walk through whole sessions without a person: the pose model is replaced by a synthetic body that
// reads the instruction on the screen and does it. Everything else (camera, tracker, capture, saving) is the real app.
import { readFile } from 'node:fs/promises';

const here = new URL('../../', import.meta.url);
const FILES = { '/js/vision.js': null, '/__sim/body.mjs': 'tests/fixtures/body.mjs', '/__sim/face.mjs': 'tests/fixtures/face.mjs' };

const VISION = `
import { bodyPoints, project, mulberry } from '/__sim/body.mjs';
import { face } from '/__sim/face.mjs';
import { t as word } from '/shared/i18n.mjs'; // the same words as on the screen, whatever the language
const rand = mulberry(11), W = 1280, H = 720;
// Habits of the synthetic person, in metres and degrees. + is the person's right. rise: one shoulder lifted. gone: out of the picture.
const habit = { H: 1.8, pelvisShift: 0.02, trunkShift: -0.025, headShift: 0.012, pelvisTilt: 2, shoulderTilt: -2.5, risingYaw: 10, turnR: 47, turnL: 38, sway: -0.03, jaw: 3, gap: 36, deep: 0.018, raisesR: 14, raisesL: 17, raise: 0.08, ...globalThis.__habit };
let odd = 0, last = 0, cur = { headYaw: 0, shoulderYaw: 0, slide: 0, lift: 0, bend: 0, gap: 3, deep: 0 }, squatT = 0, heelT = 0;
const says = (big, key) => big === word(key), counts = (big, key) => { const n = big.match(/\\d+/g); return n?.length === 2 && big === word(key, ...n); };
const text = (s) => document.querySelector(s)?.textContent.trim() ?? '';
function scene(t) {
  const dt = Math.min(1000, Math.max(0, t - last)) / 1000; last = t; Object.assign(habit, globalThis.__habitNow); // a test may change the person while the app runs
  const node = document.querySelector('.stage, .placing'), { step = '', side = '', live = '', view = 'front' } = node?.dataset ?? {}, big = text('.st-big'), to = {};
  const paused = node?.classList.contains('paused'), resting = node?.hasAttribute('data-rest');
  const go = (k, v, tau = 0.35) => { cur[k] += (v - cur[k]) * (1 - Math.exp(-dt / tau)); };
  const turning = /^(neck|trunk)_turn$/.test(step) && (says(big, '오른쪽') || says(big, '왼쪽')), dir = says(big, '오른쪽') ? 1 : -1, trunk = step === 'trunk_turn';
  go('headYaw', turning && !trunk ? (dir > 0 ? habit.turnR : -habit.turnL) : 0);
  go('shoulderYaw', turning && trunk ? dir * 35 : 0);
  go('slide', turning && dir > 0 ? habit.sway : 0);
  const R = side === 'R';
  // Heel raises on one leg, two seconds each, until this leg can do no more; then the other foot comes down.
  let raise = 0, tired = false;
  if (step.startsWith('heel_') && live && !paused) {
    heelT += dt; const u = heelT - 1.5, n = R ? habit.raisesR : habit.raisesL; tired = u >= 2 * n; raise = u > 0 && !tired ? habit.raise * Math.sin(Math.PI * u / 2) ** 2 : 0;
  } else heelT = 0;
  go('lift', (live && !resting && (step.startsWith('single_') || (step === 'one_leg' && big !== ''))) || (heelT > 0 && !tired) ? 0.22 : 0, 0.2);
  go('bend', says(big, '숙이기') ? 75 : 0, 0.9);
  go('gap', ['벌리기 {0} / 3', '{0} / {1} 벌리기'].some((k) => k.includes('{1}') ? counts(big, k) : [1, 2, 3].some((n) => big === word(k, n))) ? habit.gap : 3, 0.3); go('deep', step === 'breath_deep' && big.startsWith(word('들이쉬기')) ? habit.deep : 0, 0.8);
  let squat = 0, yaw = 0, shift = 0;
  if (/^(squat|box_squat|hip_hinge|my_\\w+)$/.test(step) && /^\\d+ \\/ \\d+$/.test(big) && !paused) {
    squatT += dt; const u = squatT % 3.4;
    const d = u < 0.6 ? 0 : u < 1.6 ? (1 - Math.cos(Math.PI * (u - 0.6))) / 2 : u < 1.9 ? 1 : u < 2.9 ? (1 + Math.cos(Math.PI * (u - 1.9))) / 2 : 0;
    squat = 0.3 * d; if (u >= 1.9 && u < 2.9) { yaw = habit.risingYaw * Math.sin(Math.PI * (u - 1.9)); shift = 0.02 * Math.sin(Math.PI * (u - 1.9)); }
  } else squatT = 0;
  const breath = step === 'breath_deep' ? cur.deep : 0.004 * Math.sin(2 * Math.PI * 0.25 * t / 1000), aside = view === 'left' || view === 'right';
  return { view: view === 'face' ? 'front' : view, p: { H: habit.H, pelvisShift: habit.pelvisShift + shift, trunkShift: habit.trunkShift + cur.slide, headShift: habit.headShift, pelvisTilt: habit.pelvisTilt, shoulderTilt: habit.shoulderTilt, headYaw: cur.headYaw, shoulderYaw: cur.shoulderYaw,
    pelvisYaw: yaw, squat, shoulderRise: breath, trunkForward: aside ? 3 + cur.bend : 0, liftL: R ? cur.lift : 0, liftR: R ? 0 : cur.lift, heelR: R ? raise : 0, heelL: R ? 0 : raise }, handUp: step === 'hand' };
}
const matrix = (yaw) => { const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, -50, 1]; };
export async function createVision({ model = 'full', face: near3 = true } = {}) {
  const eye = near3 ? null : habit.secondView ?? 'right'; // the second camera has no face model and stands somewhere else
  const pose = (t) => {
    const s = scene(t); if (habit.gone) return null;
    const pts = bodyPoints(s.p); if (habit.rise) for (const i of [12]) pts[i].u += habit.rise; if (s.handUp) for (const i of [16, 18, 20, 22]) pts[i].u = pts[12].u + 0.35;
    if (globalThis.__hands) { // both hands over the head; now and then the real model then takes the person for turned aside
      for (let i = 15; i <= 22; i++) pts[i].u = pts[11].u + 0.35;
      if (++odd % 9 < 2) for (const [a, b] of [[11, 12], [23, 24]]) { const m = (pts[a].r + pts[b].r) / 2; for (const i of [a, b]) pts[i].r = m + (pts[i].r - m) * 0.3; }
    }
    const r = project(pts, { view: eye ?? s.view, w: W, h: H, dist: 3, camH: 1, focal: H * 1.05, noise: 0.6, rand }); return { lm: r.lm, world: r.world };
  };
  const near = (flip) => { const o = { dev: habit.jaw, gap: cur.gap, openDev: -0.05 * (cur.gap - 3), flip }, f = face(o); return { lm: f.lm.map((p) => ({ ...p, x: p.x + rand() * 2e-4, y: p.y + rand() * 2e-4 })), matrix: matrix(cur.headYaw * (flip ? -1 : 1)) }; };
  return { delegate: 'SIM', model, prepareAverage: async () => {}, prepareFace: async () => {}, prepareFaceAverage: async () => {}, pose: (_, t) => pose(t), poseAveraged: (_, w, h, t) => { const r = pose(t); return r && { ...r, averaged: true }; },
    face: (_, t) => { if (document.querySelector('.stage')?.dataset.view === 'face') scene(t); return habit.gone ? null : near(false); }, faceFlipped: () => (habit.gone ? null : near(true)), close() {} };
}
`;

/** The phone page loads MediaPipe itself: the same person, seen from the side the phone stands on. */
const PHONE_VISION = `
import { bodyPoints, project, mulberry } from '/__sim/body.mjs';
const rand = mulberry(23), W = 720, H = 1280;
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ close() {}, detectForVideo(video) {
  const r = project(bodyPoints({ H: 1.8, trunkForward: globalThis.__lean ?? 6, headShift: 0 }), { view: globalThis.__side ?? 'right', w: video.videoWidth || W, h: video.videoHeight || H, dist: 3, camH: 1, focal: (video.videoHeight || H) * 1.05, noise: 0.6, rand });
  return { landmarks: [r.lm], worldLandmarks: [r.world] };
} }) };
`;
/** Attitude of a phone strapped across the upper back, port to the right. globalThis.__bend is where the trunk should go; tilt is the known answer. */
const strapped = (tilt) => `(() => {
  const D = Math.PI / 180, mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  let bend = 0; globalThis.__bend = 0;
  setInterval(() => {
    bend += (globalThis.__bend - bend) * 0.03;
    const c = Math.cos(bend * D), s = Math.sin(bend * D), a = -${tilt} * D * (bend > 5 ? 1 : 0), Rx = [[1, 0, 0], [0, c, s], [0, -s, c]], Rz = [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
    const R = mul(mul(Rx, Rz), [[0, -1, 0], [0, 0, -1], [1, 0, 0]]);
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: Math.atan2(-R[0][1], R[1][1]) / D, beta: Math.asin(Math.max(-1, Math.min(1, R[2][1]))) / D, gamma: Math.atan2(-R[2][0], R[2][2]) / D, absolute: true }));
  }, 16);
})()`;

/** Prepares the phone page. tilt switches the motion sensor on. */
export async function simulatePhone(page, { side = 'right', lean = 6, tilt = null } = {}) {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__side = '${side}'; globalThis.__lean = ${lean};${tilt === null ? '' : strapped(tilt)}` });
  await replaceFiles(page, { '/vendor/mediapipe/vision_bundle.mjs': PHONE_VISION, '/__sim/body.mjs': await simFile('tests/fixtures/body.mjs') });
}
const simFile = async (f) => (await readFile(new URL(f, here), 'utf8')).replaceAll("'../../shared/", "'/shared/");
async function replaceFiles(page, texts) {
  page.onEvent('Fetch.requestPaused', ({ requestId, request }) => {
    const body = texts[new URL(request.url).pathname]; if (body === undefined && page.playsVideos && request.url.startsWith('https:')) return; // videos.mjs answers that one
    void (body === undefined ? page.send('Fetch.continueRequest', { requestId }) : page.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from(body).toString('base64') })).catch(() => {});
  });
  page.caught = [...(page.caught ?? []), ...Object.keys(texts).map((p) => ({ urlPattern: `*${p}*` }))]; await page.send('Fetch.enable', { patterns: page.caught }); // a second list would take the place of the first
}

/** Runs the page's clock \`speed\` times faster, camera frames included. */
const clock = (speed) => `(() => {
  const S = ${speed}, p = performance, real = p.now.bind(p), t0 = real(), st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
  p.now = () => t0 + (real() - t0) * S;
  window.setTimeout = (f, ms = 0, ...a) => st(f, ms / S, ...a); window.setInterval = (f, ms = 0, ...a) => si(f, Math.max(4, ms / S), ...a);
  const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf(() => f(p.now())); // the time a picture is drawn at belongs to the same clock
  HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) { return st(() => cb(p.now(), {}), Math.max(4, 40 / S)); };
  HTMLVideoElement.prototype.cancelVideoFrameCallback = (h) => clearTimeout(h);
})()`;

/** Prepares a page before it is opened. habit overrides the synthetic person; speed the clock. */
export async function simulate(page, chrome, { habit = null, speed = 6 } = {}) {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: clock(speed) });
  if (habit) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__habit = ${JSON.stringify(habit)}` });
  await replaceFiles(page, Object.fromEntries(await Promise.all(Object.entries(FILES).map(async ([k, f]) => [k, f ? await simFile(f) : VISION]))));
}
