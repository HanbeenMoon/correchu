import test from 'node:test';
import assert from 'node:assert/strict';
import { measureStep, sayWhole } from '../web/js/capture.js';
import { STEPS } from '../shared/protocols.mjs';
import { openRoom } from './fixtures/room.mjs';

const STAND = { hip_y: 100, shoulder_y: 50, leg_len: 90, trunk_lean: 0, pelvis_shift: 0, pelvis_yaw: 0, shoulder_yaw: 0, sh_up_r: 0, sh_up_l: 0 };
const envOf = (room) => ({ ...room.env, phase: 'pre', average: true, cameraMoved: () => false });

test('what a pause cuts off is said once more when the run goes on, and nobody is told anything after the end', async () => {
  const said = []; let cut = null;
  const audio = { say: (text) => new Promise((done) => { said.push(text); cut = done; setTimeout(done, 3000); }) }, room = openRoom(), { control } = room;
  try {
    const words = sayWhole('앉으세요. 팔짱을 끼세요.', { audio, control }), from = room.now;
    setTimeout(() => { control.setPaused(true); cut(); }, 1000); setTimeout(() => control.setPaused(false), 6000);
    await room.run(words.done);
    assert.equal(said.length, 2); assert.ok(room.now - from >= 9000, 'the second time to its end');
    const late = sayWhole('다음', { audio, control }); control.setPaused(true); cut(); control.on((type) => { if (type === 'skip') late.stop(); }); control.press('skip');
    await room.run(new Promise((done) => setTimeout(done, 500))); assert.equal(said.length, 3, 'skipped in the pause');
  } finally { room.close(); }
});

test('a step that is left in the middle leaves nothing behind that goes on recording', async () => {
  for (const id of ['static_front', 'static_right', 'squat', 'bend_side', 'breath', 'breath_deep', 'neck_turn', 'single_r', 'jaw_closed', 'jaw_open']) {
    const room = openRoom({ frame: () => ({ view: STEPS[id].view, f: { ...STAND }, j: { jaw_dev: 0, jaw_angle: 0, mouth_tilt: 0, gap: 0, irisPx: 12 } }) }), env = envOf(room), open = new Set(), { onFrame } = env.tracker;
    env.tracker.onFrame = (fn) => { const off = onFrame(fn); open.add(fn); return () => { open.delete(fn); off(); }; };
    try {
      for (const after of [2000, 12000, 16000]) {
        setTimeout(() => room.control.press('skip'), after);
        await room.run(measureStep({ id, repeat: 1 }, STEPS[id], env)).catch((e) => assert.equal(e.type, 'skip', `${id}: ${e.stack}`));
        assert.equal(open.size, 0, `${id} after ${after} ms`);
      }
    } finally { room.close(); }
  }
});

test('squats are counted, also when nobody was to be seen as they began', async () => {
  for (const gone of [0, 1200]) {
    let from = null, last = null;
    const room = openRoom({ frame(t, { screen }) {
      if (screen.big === '0 / 5') from ??= t;
      const s = from === null ? -1 : (t - from - 1600) / 3000, down = s >= 0 && s < 5 ? 45 * Math.sin(Math.PI * (s % 1)) ** 2 : 0;
      return { ok: last === null || t - last > gone, f: { ...STAND, hip_y: 100 + down } };
    } }), env = envOf(room);
    env.stage = new Proxy(room.env.stage, { get: (o, k) => (k === 'count' ? (n) => { if (n === 1) last = room.now; } : o[k]) });
    try {
      await room.run(measureStep({ id: 'squat', repeat: 1 }, STEPS.squat, env));
      for (const word of ['하나', '셋', '다섯']) assert.ok(room.said.some((x) => x.text === word), `${gone}: ${room.said.map((x) => x.text).join(' | ')} / ${room.shown.map((x) => x.big).join(' ')}`);
    } finally { room.close(); }
  }
});
