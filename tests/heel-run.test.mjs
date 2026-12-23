import test from 'node:test';
import assert from 'node:assert/strict';
import { measureStep } from '../web/js/capture.js';
import { STEPS } from '../shared/protocols.mjs';
import { openRoom } from './fixtures/room.mjs';

const STAND = { hip_y: 100, shoulder_y: 50, ankle_r_y: 190, ankle_l_y: 190, leg_len: 90, trunk_lean: 0 };
/** Somebody at the wall who raises the heel `n` times on the beat once the foot is up, then puts the foot down. seen(t, k): false loses the person. */
function person({ n, high = 8, seen = () => true, begin = 1500 }) {
  let from = null, tries = 0, was = '';
  return { get tries() { return tries; }, frame(t, room) {
    const { step, side, big } = room.screen; if (big === '발 들기' && was !== big) { from = t; tries++; } was = big;
    if (!step.startsWith('heel') || from === null || big === '쉬기') return { view: 'back', f: { ...STAND } };
    const u = (t - from - begin) / 2000, k = Math.floor(u), R = side === 'R', count = typeof n === 'function' ? n(R ? 'R' : 'L') : n, on = u >= 0 && k < count, up = on ? high * Math.sin(Math.PI * (u % 1)) ** 2 : 0, air = t - from > 300 && u < count + 0.3 ? 15 : 0;
    return { view: 'back', ok: seen(t, k), f: { ...STAND, hip_y: 100 - up, ankle_r_y: 190 - (R ? up : air + (air ? up : 0)), ankle_l_y: 190 - (R ? air + (air ? up : 0) : up) } };
  } };
}
async function steps(list, who, { during } = {}) {
  const room = openRoom({ frame: (t, r) => { during?.(t, r); return who.frame(t, r); } }), kept = room.captures;
  const env = { ...room.env, phase: 'post', average: true, cameraMoved: () => false }, levels = [];
  try { for (const item of list) { const at = room.now; levels.push(await room.run(measureStep(item, STEPS[item.id], env))); kept.at(-1).took = (room.now - at) / 1000; } return { room, kept, levels }; } finally { room.close(); }
}

test('the voice counts every raise, the count is a value of the day, and the foot on the floor ends it', async () => {
  const { room, kept, levels } = await steps([{ id: 'heel_l', repeat: 1 }], person({ n: 8 }));
  assert.deepEqual(levels, ['ok']); assert.equal(kept[0].metrics.hr_l_reps.v, 8); assert.equal(kept[0].phase, 'single'); assert.equal(kept[0].detail.end, 'foot');
  const said = room.said.map((x) => x.text); for (const w of ['하나', '둘', '여덟', '여덟 번']) assert.ok(said.includes(w), `${w}: ${said.join(' | ')}`);
  assert.ok(!said.includes('아홉')); assert.ok(said.some((x) => x.includes('벽을 보고')) && said.includes('올리고') && said.includes('내리고'));
});

test('the second leg waits for a minute of rest after the first, less when the person is ready, none when the first leg was not done', async () => {
  const both = [{ id: 'heel_l', repeat: 1 }, { id: 'heel_r', repeat: 1, rest: 60 }], n = (s) => (s === 'L' ? 9 : 7);
  const a = await steps(both, person({ n })); assert.deepEqual([a.kept[0].metrics.hr_l_reps.v, a.kept[1].metrics.hr_r_reps.v], [9, 7]); assert.ok(a.room.said.some((x) => x.text.startsWith('쉬세요'))); assert.ok(a.kept[1].took > 78, `${a.kept[1].took} s`);
  let pressed = false; const b = await steps(both, person({ n }), { during: (t, r) => { if (r.screen.big === '쉬기' && !pressed) { pressed = true; assert.ok(r.screen.waiting, 'the space bar goes on'); setTimeout(() => r.control.press('next'), 5000); } } });
  assert.ok(pressed); assert.ok(b.kept[1].took < a.kept[1].took - 45, `${b.kept[1].took} s`);
  const alone = await steps([both[1]], person({ n })); assert.ok(alone.kept[0].took < 45, `${alone.kept[0].took} s`);
});

test('a tired leg is not asked to do it all again, but one that has not begun yet is', async () => {
  const patchy = person({ n: 9, seen: (t, k) => k < 0 || t % 80 < 40 }), a = await steps([{ id: 'heel_l', repeat: 1 }], patchy); assert.equal(patchy.tries, 1); assert.deepEqual(a.levels, ['bad']); assert.ok(a.kept[0].detail.reps.length >= 3);
  const still = person({ n: 0 }), b = await steps([{ id: 'heel_l', repeat: 1 }], still); assert.equal(still.tries, 2, 'nothing was seen: once more'); assert.deepEqual(b.levels, ['bad']); assert.deepEqual(b.kept[0].metrics, {});
});

test('who walks out of the picture is not waited for, and the count is not used', async () => {
  const { kept, levels } = await steps([{ id: 'heel_l', repeat: 1 }], person({ n: 20, seen: (t, k) => k < 6 })); assert.deepEqual(levels, ['bad']);
  assert.deepEqual(kept[0].metrics, {}); assert.equal(kept[0].detail.reps.length, 6); assert.equal(kept[0].detail.end, 'lost'); assert.ok(kept[0].durationMs < 25000, `${kept[0].durationMs}`);
});

test('the person may end it from the keyboard or the phone: that is no limit of the leg, and it is not asked for again', async () => {
  for (const at of ['7번', '1번', '발 들기']) {
    let pressed = false; const who = person({ n: 20 }), { kept, levels, room } = await steps([{ id: 'heel_r', repeat: 1 }], who, { during: (t, r) => { if (r.screen.big === at && !pressed) { pressed = true; setTimeout(() => r.control.press('next'), 700); } } });
    assert.ok(pressed); assert.equal(who.tries, 1, `${at}: once is enough`); assert.deepEqual(levels, ['bad']); assert.deepEqual(kept[0].metrics, {}); assert.equal(kept[0].detail.end, null);
    assert.ok(!room.said.some((x) => /한 번 더/.test(x.text)), at);
  }
});
