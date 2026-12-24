import test from 'node:test';
import assert from 'node:assert/strict';
import { ALONE, Dent, Guard, Turn, apart, lookAt } from '../web/figure/hands.mjs';
import { camera } from '../web/figure/view.mjs';
import { makeMove } from '../tools/figure/checks.mjs';

const fling = (t, px, ms, dy = 0) => { t.grab(0); for (let k = 1; k <= 10; k++) t.drag(px * k / 10, dy * k / 10, ms * k / 10); t.drop(ms); };
const run = (t, sec, fps = 60) => { let most = 0; for (let i = 0; i < Math.round(sec * fps); i++) { const was = t.az.x; t.step(1 / fps); most = Math.max(most, Math.abs(t.az.x - was) * fps); } return most; };

test('a drag turns at once, and what is let go runs out in about 0.6 s, the same at any speed of pictures', () => {
  const ends = [30, 60, 120].map((fps) => { const t = new Turn(); fling(t, 200, 200); assert.equal(Math.round(t.az.x), -100); run(t, .6, fps); const near = t.az.x; run(t, 1.5, fps); assert.ok(!t.moving); assert.ok(Math.abs(t.az.x - near) < 8, 'nearly all of it within 0.6 s'); return t.az.x; });
  assert.ok(ends[0] < -160 && ends[0] > -250, String(ends[0])); assert.ok(Math.abs(ends[0] - ends[2]) < 2, ends.join());
  const slow = new Turn(); slow.grab(0); slow.drag(50, 0, 100); slow.drop(400); assert.ok(!slow.moving, 'held still before it was let go'); assert.equal(slow.az.x, -25);
});
test('the tilt ends softly: on a first screen before 40 degrees, on a page before 80', () => {
  for (const [home, high] of [[true, 40], [false, 80]]) {
    const t = new Turn(home); t.own = [0, 6]; t.grab(0); let was = 0; for (let y = 10; y < 900; y += 10) { t.drag(0, y, y); assert.ok(t.el.x > was && t.el.x < high + 1); was = t.el.x; }
    t.drop(3000); run(t, 1.5); assert.ok(Math.abs(t.el.x + 6 - high) < .1, `${t.el.x + 6}`);
    t.grab(0); t.drag(0, -2000, 10); t.drop(3000); run(t, 1.5); assert.ok(Math.abs(t.el.x + 6 + 4) < .1);
  }
});
test('it comes home by the shorter way, without a jerk and without swinging past', () => {
  const t = new Turn(true); t.grab(0); t.drag(-600, 40, 10); t.drop(5000); assert.equal(t.az.x, 300); t.back(); assert.equal(t.az.x, -60);
  const most = run(t, 1); assert.ok(most < 130, `${most} degrees a second`); assert.ok(t.az.x < 0); run(t, 3); assert.deepEqual([t.az.x, t.el.x, t.moving, t.away], [0, 0, false, false]); assert.ok(ALONE >= 2);
});
test('the lens steps back quickly for what would stick out and comes closer slowly, so that a spin does not pump', () => {
  const t = new Turn(), need = () => 1 + .3 * Math.abs(Math.sin(t.az.x * Math.PI / 180)), seen = [1]; fling(t, 700, 400);
  for (let i = 0; i < 480; i++) { t.step(1 / 60, need); seen.push(t.room.x); }
  assert.ok(Math.max(...seen) > 1.15 && Math.max(...seen) < 1.301); assert.ok(seen.every((x, i) => !i || (x - seen[i - 1] < .04 && x - seen[i - 1] > -.006)), 'no jerk'); assert.equal(t.room.x, need()); assert.ok(!t.moving);
  const first = new Turn(); first.open(-46); first.step(1 / 60, () => 1.2); assert.equal(first.room.x, 1.2, 'a page that opens turned begins where there is room'); run(first, 6); assert.deepEqual([first.az.x, first.room.x, first.moving], [0, 1, false]);
});
test('the skin springs back with one small wobble and is still again within a second', () => {
  const d = new Dent(); d.press([0, 1, 0], [0, 0, 1]); let low = 0; for (let i = 0; i < 20; i++) d.step(1 / 60); assert.ok(d.x > .95 && d.x < 1.01); d.leave();
  for (let i = 0; i < 60; i++) { d.step(1 / 60); low = Math.min(low, d.x); } assert.ok(low < -.1 && low > -.45, String(low)); assert.ok(d.still);
});
test('less is done where pictures come late because of it, or are slow anyway; a busy moment is not a slow computer', () => {
  const feed = (g, ms, there, sec) => { let steps = 0; for (let t = 0; t < sec * 1000; t += ms) if (g.picture(ms, there)) steps++; return steps; };
  const even = new Guard(); feed(even, 16.7, false, 3); feed(even, 17.5, true, 20); assert.equal(even.level, 0);
  const saving = new Guard(); feed(saving, 33.4, false, 5); feed(saving, 33.4, true, 20); assert.equal(saving.level, 0, 'a steady 30 is no reason');
  const late = new Guard(); feed(late, 16.7, false, 3); feed(late, 33.4, true, 6.5); assert.equal(late.level, 1); feed(late, 16.7, true, 8); assert.equal(late.level, 1);
  const slow = new Guard(); feed(slow, 50, false, 4.1); assert.equal(slow.level, 1); feed(slow, 50, false, 4.1); assert.equal(slow.level, 2); feed(slow, 50, false, 40); assert.equal(slow.level, 2);
  const slept = new Guard(); slept.picture(90000, false); feed(slept, 16.7, false, 3); assert.equal(slept.level, 0);
  const once = new Guard(); feed(once, 16.7, false, 1); once.picture(600, false); feed(once, 16.7, true, 4); assert.equal(once.level, 0, 'one long picture is not a slow computer');
  const busy = new Guard(); feed(busy, 16.7, false, 4.1); feed(busy, 70, false, 2.1); feed(busy, 16.7, false, 4.1); assert.equal(busy.level, 0, 'nor are two busy seconds');
});
test('what was left out comes back when the computer is quick again, and later each time that this was too early', () => {
  const feed = (g, ms, until, most) => { let t = 0; while (g.level !== until && t < most * 1000) { g.picture(ms, false); t += ms; } return t / 1000; };
  const g = new Guard(); feed(g, 50, 1, 9); assert.equal(g.level, 1);
  const first = feed(g, 16.7, 0, 60); assert.ok(first > 9 && first < 13, String(first)); feed(g, 50, 1, 9); assert.equal(g.level, 1);
  const second = feed(g, 16.7, 0, 60); assert.ok(second > 19 && second < 23, String(second));
  const weak = new Guard(); feed(weak, 50, 1, 9); feed(weak, 38, 0, 60); assert.equal(weak.level, 1, 'just fast enough is no reason to do more');
});
test('a pointer on the face means the viewer, one beside it the side, and distance is measured from the body', () => {
  const move = makeMove({ poses: { still: { from: 'stand' } }, steps: [{ to: 'still' }] }), body = move.body; move.apply(0);
  for (const az of [0, 60, 180]) {
    const cam = camera({ az, el: 6, fov: 20, far: 6, at: [0, .85, 0] }, 600, 800), head = body.pos('head'), [X, Y] = cam.to(head), eye = lookAt(cam, head, X / 300 - 1, 1 - Y / 400), way = eye.map((x, i) => x - head[i]), d = Math.hypot(...way);
    assert.ok(Math.abs(d - .6) < .03); assert.ok(way.reduce((s, x, i) => s + x * cam.z[i], 0) / d > .99, 'towards the viewer');
    const right = lookAt(cam, head, X / 300 - 1 + .5, 1 - Y / 400).map((x, i) => x - eye[i]); assert.ok(right.reduce((s, x, i) => s + x * cam.x[i], 0) > .3);
    assert.ok(apart(body, cam, X, Y) < 12); const foot = cam.to(body.pos('foot_L')); assert.ok(apart(body, cam, foot[0], foot[1]) < 1); assert.ok(apart(body, cam, 2000, Y) > 1300);
  }
});
