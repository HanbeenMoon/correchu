// One continuous take: the body is lifted from a slump on a stool until it stands, sits down and stands up once, leans and comes back.
const mild = { aim: [.1, -1, .1], reach: .97 };
const both = (o) => ({ arm_L: o, arm_R: { ...o, aim: [-o.aim[0], o.aim[1], o.aim[2]] } });
export const STORY = {
  view: { az: -62, el: 5 }, focus: [], things: [['stool', { y: .44, z: -.4 }]],
  poses: {
    slump: { from: 'stand', pelvis: { at: [0, -.372, -.385], pitch: -16 }, spine: { bend: 44, up: 18 }, neck: { bend: 26, nod: 6 }, girdle_L: { fwd: 16 }, girdle_R: { fwd: 16 }, ...both({ aim: [.06, -1, .34], reach: .95 }), leg_L: { plant: [.11, .05], toe: 7 }, leg_R: { plant: [.11, .05], toe: 7 } },
    sit: { from: 'slump', pelvis: { at: [0, -.362, -.385], pitch: 0 }, spine: { bend: 0, up: 0 }, neck: { bend: 0, nod: 0 }, girdle_L: { fwd: 0 }, girdle_R: { fwd: 0 }, ...both({ aim: [.1, -1, .22], reach: .96 }) },
    rise: { from: 'sit', pelvis: { at: [0, -.2, -.16], pitch: 16 }, spine: { bend: -4 }, neck: { bend: -8 } },
    tall: { from: 'stand', leg_L: { plant: [.11, .05], toe: 7 }, leg_R: { plant: [.11, .05], toe: 7 }, ...both(mild), neck: { bend: 0, nod: 2 } },
    down: { from: 'tall', pelvis: { at: [0, -.345, -.36], pitch: 34 }, spine: { bend: -6 }, neck: { bend: -14 }, leg_L: { knee_dir: 14 }, leg_R: { knee_dir: 14 }, arm_L: { aim: [.05, -.16, 1], reach: .95, palm: [-.25, -1, 0], fingers: [-.05, -.22, 1] }, arm_R: { aim: [-.05, -.16, 1], reach: .95, palm: [.25, -1, 0], fingers: [.05, -.22, 1] } },
    lean: { from: 'tall', pelvis: { at: [-.05, -.004, 0], roll: -4 }, spine: { side: -17 }, neck: { side: -5 }, arm_L: { aim: [.46, -1, .1] }, arm_R: { aim: [-.06, -1, .12] } },
  },
  steps: [{ to: 'slump' }, { to: 'sit', sec: 1 }, { to: 'rise', sec: .6 }, { to: 'tall', sec: .6 }, { to: 'down', sec: 2 }, { to: 'down', sec: .4 }, { to: 'tall', sec: 1.6 }, { to: 'lean', sec: 1.4 }, { to: 'lean', sec: .6 }, { to: 'tall', sec: 1 }],
};
