// What the figure does next to the person: the movement of an exercise, or where to stand for a measuring step.
import { MOVES } from '../figure/moves/index.mjs';

/**
 * Standing and sitting moves face the viewer, so the figure behaves like a mirror: the person's right is on the right of the screen. The
 * numbers of a one-sided move show the right side (side: 'R'), which a figure that faces us has on the left. Floor moves are seen from the side
 * and keep the true side.
 */
export function exerciseGuide(id, side = null) {
  const m = MOVES[id]; if (!m) return null;
  const facing = !m.hold && !m.things?.some((x) => (Array.isArray(x) ? x[0] : x) === 'mat');
  return { move: id, pose: null, az: null, el: null, mirror: facing ? side !== 'L' : side === 'L' };
}

/** A movement of the person's own that has no video to show: somebody who waits where it is done. Nobody knows what it looks like, so nothing moves. */
const PLACES = { stand: ['stand', 0, 6, []], sit: ['sit', 25, 8, ['stool']], mat: ['back', 90, 15, ['mat'], 'back'] };
export function placeGuide(place) {
  const [from, az, el, things, hold] = PLACES[place] ?? PLACES.stand;
  return { move: { view: { az, el }, things, ...(hold ? { hold } : {}), poses: { still: { from } }, steps: [{ to: 'still' }] }, pose: null, az: null, el: null, mirror: false };
}

/** Seen from behind the person's right is on the right anyway. */
const away = (move, side) => ({ move, pose: null, az: null, el: null, mirror: side === 'L' });
const STAND = { from: 'stand' }, still = (az, pose = STAND) => ({ move: null, pose, az, el: 6, mirror: false });
const STEPS = {
  static_back: still(180), static_front: still(0), static_right: still(-90), static_left: still(90), bend_phone: still(180), bend_phone_low: still(180),
  bend_side: still(-90, { from: 'stand', pelvis: { at: [0, -.01, -.09], pitch: 62 }, spine: { bend: 24 }, neck: { bend: 12 } }),
  squat: exerciseGuide('box_squat'), neck_turn: exerciseGuide('neck_turn'), trunk_turn: exerciseGuide('trunk_turn'),
  single_r: exerciseGuide('one_leg', 'R'), single_l: exerciseGuide('one_leg', 'L'), heel_r: away('heel_raise', 'R'), heel_l: away('heel_raise', 'L'),
  breath: exerciseGuide('breath_seated'), breath_deep: exerciseGuide('breath_seated'), jaw_closed: exerciseGuide('jaw_straight'), jaw_open: exerciseGuide('jaw_straight'),
};
export const stepGuide = (id) => STEPS[id] ?? null;
