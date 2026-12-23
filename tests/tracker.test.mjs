// The frame loop with a pretend camera and a pretend model: how each picture is looked at, and that none is missed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyPoints, project, mulberry } from './fixtures/body.mjs';
import { face } from './fixtures/face.mjs';
import { QUALITY_TEXT, captureQuality } from '../shared/measure.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ drawImage() {}, setTransform() {} }) }) };
globalThis.HTMLVideoElement ??= class { requestVideoFrameCallback() {} };
const { createTracker } = await import('../web/js/tracker.js');
const { faceSeries, keptFace, taskFor } = await import('../web/js/capture.js');

/** A face model that reads everything 6 degrees to one side, one side a tenth too large, and loses the face earlier there. */
function seenFace(yaw) {
  if (yaw > 58 || yaw < -66) return null;
  const a = (yaw + 6 + (yaw > 0 ? yaw / 10 : 0)) * Math.PI / 180, m = Array(16).fill(0); m[0] = Math.cos(a); m[5] = m[15] = 1; m[8] = -Math.sin(a); m[10] = Math.cos(a);
  return { matrix: m };
}

/** One picture after the other, 33 ms apart. `partner`: whether the mirror image finds the same person. */
function setup() {
  const video = { readyState: 4, videoWidth: 1280, videoHeight: 720, asked: 0, requestVideoFrameCallback(fn) { this.next = fn; return ++this.asked; }, cancelVideoFrameCallback() {} };
  const rand = mulberry(3), body = () => { const r = project(bodyPoints({ H: 1.8, headYaw: state.yaw }), { view: 'front', w: 1280, h: 720, dist: 3, camH: 1, focal: 756, noise: 0.5, rand }); return { lm: r.lm, world: r.world }; };
  const seen = { one: 0, two: 0, asked: [] }, state = { partner: true, yaw: 0 };
  const vision = { prepareAverage: async () => {}, prepareFace: async () => {}, prepareFaceAverage: async () => {}, face: () => seenFace(state.yaw), faceFlipped: () => seenFace(-state.yaw), pose() { seen.one++; return body(); }, poseAveraged() { seen.two++; seen.asked.push(video.asked); return { ...body(), ...(state.partner ? { averaged: true } : {}) }; } };
  const tracker = createTracker({ video, vision, heightCm: 180 }), frames = []; tracker.onFrame((x) => frames.push(x)); tracker.start();
  let t = 0; const run = (n) => { frames.length = 0; for (let i = 0; i < n; i++) { t += 33; video.next(t, {}); } return [...frames]; };
  return { tracker, run, seen, state };
}
const task = { kind: 'body', view: 'front', need: 'fullbody', average: true };

test('every step of the body gets two looks, moving or not, unless that is switched off', () => {
  for (const kind of ['static', 'side', 'squat', 'turn', 'single', 'bend', 'breath', 'breath_deep']) {
    assert.equal(taskFor({ kind, view: 'front', need: 'fullbody' }).average, true, kind);
    assert.equal(taskFor({ kind, view: 'front', need: 'fullbody' }, { average: false }).average, false, kind);
  }
});

test('a picture without its mirror partner counts as lost and never mixes in', async () => {
  const { tracker, run, seen, state } = setup();
  await tracker.setTask(task);
  assert.ok(run(5).every((x) => x.ok && x.averaged && !x.lone));
  state.partner = false;
  assert.ok(run(3).every((x) => !x.ok && x.reason === 'no_person'));
  state.partner = true;
  assert.ok(run(3).every((x) => x.ok && x.averaged));
  assert.equal(seen.one, 0);
});

test('without any partner one look goes on, the values are for reference only, and the next step tries again', async () => {
  const { tracker, run, state } = setup();
  await tracker.setTask(task); const both = run(30); assert.equal(captureQuality(both).level, 'ok');
  state.partner = false; run(21);
  const lone = run(30); assert.ok(lone.every((x) => x.ok && x.lone && !x.averaged));
  const q = captureQuality([...both, ...lone]); assert.equal(q.level, 'low'); assert.deepEqual(q.reasons, ['one_look']); assert.ok(QUALITY_TEXT.one_look);
  state.partner = true; await tracker.setTask(task);
  assert.ok(run(5).every((x) => x.averaged && !x.lone));
  await tracker.setTask({ ...task, average: false }); const off = run(30); // the person's own choice, the same every day
  assert.ok(off.every((x) => x.ok && !x.lone)); assert.equal(captureQuality(off).level, 'ok');
});

test('the next picture is asked for before the present one is read, so that none is missed meanwhile', async () => {
  const { tracker, run, seen } = setup();
  await tracker.setTask(task); run(4);
  assert.deepEqual(seen.asked, [2, 3, 4, 5]);
});

test('the whole face is kept once per jaw step, with the mouth closed and at the widest', () => {
  const chin = 152 * 3 + 1, at = (gap) => Math.round(face({ gap }).lm[152].y * 1e4), frame = (gap, i) => ({ t: i * 33, ok: true, face: face({ gap }).lm, j: { gap, jaw_dev: 0 }, angles: {} });
  const rec = { startedAt: 0, frames: Array.from({ length: 60 }, (_, i) => frame(i % 30 < 15 ? 0 : 40, i)) }, { mesh, landmarks } = faceSeries(rec, { landmarks: true }, { open: true });
  assert.deepEqual([mesh.names, mesh.closed.length, mesh.open.length], ['face478', 478 * 3, 478 * 3]);
  assert.ok(Math.abs(mesh.closed[chin] - at(0)) <= 1 && Math.abs(mesh.open[chin] - at(40)) <= 1, 'the two are not mixed');
  assert.equal(landmarks.frames[0].length, 29 * 3, 'every picture keeps the points of the jaw only');
  const shut = faceSeries({ ...rec, frames: rec.frames.map((x, i) => frame(i % 2 ? 1 : 0, i)) }, { landmarks: true }).mesh;
  assert.ok(!shut.open && Math.abs(shut.closed[chin] - at(0.5)) <= 1, 'a closed mouth: all pictures averaged');
  assert.equal(faceSeries(rec, { landmarks: false }, { open: true }).mesh, undefined, 'switched off with the other coordinates');
  assert.equal(faceSeries({ ...rec, frames: rec.frames.map((x) => ({ ...x, face: keptFace(x.face) })) }, { landmarks: true }).mesh, undefined, 'while exercising the rest of the face is dropped at once');
});

test('both sides of a head turn are read alike, and losing the face is no movement', async () => {
  const { tracker, run, state } = setup(), far = {};
  await tracker.setTask({ ...task, need: 'seated', head: true, turning: true });
  for (const side of [1, -1]) {
    const got = []; for (let a = 0; a <= 75; a += 1.5) { state.yaw = side * a; got.push(...run(1)); }
    const v = got.map((x) => x.headYaw * side), jump = Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])));
    assert.ok(jump < 5, `a jump of ${jump.toFixed(1)}`); assert.equal(got[10].headSource, 'face'); assert.equal(got.at(-1).headSource, 'pose');
    far[side] = [v[20], v.at(-1)]; state.yaw = 0; run(3);
  }
  for (const i of [0, 1]) assert.ok(Math.abs(far[1][i] - far[-1][i]) < 3, `${far[1][i]} and ${far[-1][i]}`);
  assert.ok(Math.abs(far[1][0] - 30) < 4); assert.ok(Math.abs(far[1][1] - 75) < 10);
});
