// Movements on the mat.
const floorHands = {
  arm_L: { floor: true, pole: [.25, 0, -1] },
  arm_R: { floor: true, pole: [-.25, 0, -1] },
};
const tabletop = {
  leg_L: { hip: 90, knee: 90 },
  leg_R: { hip: 90, knee: 90 },
};
const handOnRibs = (side) => ({
  on: `ribs_${side}`, off: [side === 'L' ? -.035 : .035, -.007, .080],
  palm: [side === 'L' ? .05 : -.05, .19, -.98], fingers: [side === 'L' ? -1 : 1, .13, .02], pole: [side === 'L' ? 1 : -1, .35, -.35],
});
const supportedHead = (side) => ({
  on: `headBack_${side}`, off: [side === 'L' ? .011 : -.011, .02, .009], palm: [side === 'L' ? -.11 : .11, -.37, .92], fingers: [side === 'L' ? -.9 : .9, .44, .06],
  pole: [side === 'L' ? 1 : -1, .2, 1.3],
});
// on the back, the head lies on the mat: the neck goes back a little and the chin comes down again
const LAID = { bend: -20, nod: 16 };

export default {
  bird_dog: {
    view: { az: 62, el: 13 }, side: 'R', focus: ['glutes', 'lowerBack', 'abdomen'],
    things: ['mat'], hold: 'knee_L', planted: ['knee_L', 'hand_R'],
    poses: {
      table: { from: 'quad' },
      long: {
        from: 'table',
        arm_L: { aim: [.04, -.035, 1], reach: .993, pole: [1, -.4, 0], palm: [-1, 0, 0], fingers: [0, -.035, 1] },
        leg_R: { thigh: -88, knee: 5, ankle: -25 },
      },
    },
    steps: [{ to: 'table' }, { to: 'table', sec: 1, how: 0 }, { to: 'long', sec: 2, how: 1, breath: 'out' },
      { to: 'long', sec: 3, how: 2 }, { to: 'table', sec: 2, how: 2, breath: 'in' }],
    wrong: { at: 'long', change: { pelvis: { pitch: 99, turn: -20 }, spine: { twist: 20, bend: -37, low: 22, up: -35 }, neck: { bend: -30 } } },
  },
  glute_bridge: {
    view: { az: 72, el: 12 }, focus: ['glutes', 'thighBack'], things: ['mat'],
    hold: 'upperBack', planted: ['foot_L', 'foot_R'],
    poses: {
      down: {
        from: 'back', neck: LAID,
        arm_L: { aim: [.42, -.035, 1] }, arm_R: { aim: [-.42, -.035, 1] },
      },
      up: { from: 'down', pelvis: { pitch: -117 }, spine: { bend: 2 }, neck: { bend: 52, nod: 0 } },
    },
    steps: [{ to: 'down' }, { to: 'down', sec: .5, how: 0 }, { to: 'up', sec: 1.7, how: 1, breath: 'out' },
      { to: 'up', sec: 3, how: 2 }, { to: 'down', sec: 1.8, how: 2, breath: 'in' }],
    wrong: { at: 'up', change: { pelvis: { pitch: -126 }, spine: { low: -26 } } },
  },
  side_plank: {
    stay: 'up', view: { az: 6, el: 8 }, side: 'R', focus: ['obliques_R', 'glutes_R'], things: [['mat', { long: 'x' }]],
    hold: 'elbow_R', planted: ['elbow_R'],
    poses: {
      down: {
        pelvis: { roll: -86.6 }, spine: { side: 40 }, neck: { side: 0 }, girdle_R: { up: -7 },
        leg_L: { hip: 0, knee: 90, abd: -12, ankle: -12 }, leg_R: { hip: -4, knee: 90, abd: -2, ankle: -6 },
        arm_R: { upper: [0, -1, 0], fore: [0, .16, 1], palm: [0, -1, 0], fingers: [0, 0, 1] },
        arm_L: { on: 'hip_L', off: [.021, .028, .013], palm: [-.9, .4, -.18], fingers: [-.45, -.69, .57], pole: [.6, -.6, -.5] },
      },
      up: { from: 'down', pelvis: { roll: -68.4 }, spine: { side: -2 }, neck: { side: -1 }, leg_L: { hip: -23, abd: -12 }, leg_R: { hip: -4, abd: -4 },
        arm_L: { off: [.008, .022, .002], palm: [-.99, .14, -.03], fingers: [-.07, -.94, .32] } },
    },
    steps: [{ to: 'down' }, { to: 'down', sec: 1, how: 0 }, { to: 'up', sec: 2, how: 1, breath: 'out' },
      { to: 'up', sec: 2, how: 2, breath: 'in' }, { to: 'down', sec: 2, how: 2 }],
    wrong: { at: 'up', change: { pelvis: { roll: -82 }, spine: { side: 30 }, leg_R: { abd: -3 }, leg_L: { abd: -11 } } },
  },
  dead_bug: {
    view: { az: 64, el: 18 }, side: 'R', focus: ['abdomen', 'obliques'], things: ['mat'], hold: 'back',
    poses: {
      ready: {
        from: 'back', ...tabletop, neck: LAID,
        arm_L: { aim: [.035, 1, 0], reach: .993, pole: [1, 0, .3], palm: [-1, 0, 0], fingers: [0, 1, 0] },
        arm_R: { aim: [-.035, 1, 0], reach: .993, pole: [-1, 0, .3], palm: [1, 0, 0], fingers: [0, 1, 0] },
      },
      reach: {
        from: 'ready', leg_R: { hip: 12, knee: 8 },
        arm_L: { aim: [.07, .20, -1], reach: .994, pole: [1, 0, .3], palm: [-1, 0, 0], fingers: [0, .2, -1] },
      },
    },
    steps: [{ to: 'ready' }, { to: 'ready', sec: 1, how: 0 }, { to: 'reach', sec: 3, how: 1, breath: 'out' },
      { to: 'ready', sec: 3, how: 2, breath: 'in' }],
    wrong: { at: 'reach', change: { pelvis: { pitch: -63 }, spine: { low: -30, up: -7 },
      leg_L: { hip: 117 }, leg_R: { hip: 39 } } },
  },
  child_reach: {
    stay: 'reach', view: { az: 76, el: 14 }, focus: ['upperBack', 'lowerBack', 'shoulder'], things: ['mat'], hold: 'knee_R',
    planted: ['knee_R', 'hand_L', 'hand_R'],
    poses: {
      // hands start a palm ahead of the shoulders, so that the arms end up long
      table: {
        from: 'quad',
        arm_L: { floor: [.2, .53], pole: [.4, .3, -1] }, arm_R: { floor: [.2, .53], pole: [-.4, .3, -1] },
      },
      reach: {
        from: 'table', pelvis: { pitch: 66 }, spine: { bend: 34 }, neck: { bend: -5 },
        leg_L: { thigh: 63, knee: 154 }, leg_R: { thigh: 63, knee: 154 },
        girdle_L: { up: -8 }, girdle_R: { up: -8 },
      },
    },
    steps: [{ to: 'table' }, { to: 'table', sec: .7, how: 0 }, { to: 'reach', sec: 2.6, how: 1, breath: 'out' },
      { to: 'reach', sec: 2, how: 2, breath: 'in' }, { to: 'table', sec: 2.5, how: 2 }],
    wrong: { at: 'reach', change: { neck: { bend: -34 }, spine: { bend: 24 }, girdle_L: { up: 30 }, girdle_R: { up: 30 } } },
  },
  open_book: {
    view: { az: 24, el: 46 }, side: 'R', focus: ['upperBack', 'ribs_R', 'chest_R'],
    things: [['mat', { long: 'x' }], ['towel', { at: [.66, .041, .03], size: [.26, .082, .22, .014] }]], hold: 'hip_L', floor: .004, planted: ['knee_L'],
    rest: [[[.57, .01], [.73, .01], [.73, .08], [.57, .08]]],
    poses: {
      closed: {
        pelvis: { roll: 90 }, ...tabletop, leg_R: { hip: 94, knee: 90, abd: -19 },
        spine: { side: -8 }, neck: { side: 7 },
        arm_L: { floor: [.5, .49], pole: [-1, 0, 0], palm: [0, 1, 0] },
        arm_R: { aim: [.22, -.44, 1], reach: .925, pole: [-1, .1, 0], fingers: [0, -.38, 1] },
      },
      middle: {
        from: 'closed', spine: { twist: -24 }, neck: { twist: -23 },
        arm_R: { aim: [-.10, 1, .08], reach: .977, pole: [-1, 0, .2], fingers: [0, 1, 0] },
      },
      open: {
        from: 'closed', spine: { twist: -45 }, neck: { twist: -45 },
        arm_R: { aim: [.22, .02, -1], reach: .985, pole: [-1, .2, 0], fingers: [.2, 0, -1] },
      },
    },
    steps: [{ to: 'closed' }, { to: 'closed', sec: 1, how: 0 }, { to: 'middle', sec: 1.5, how: 1, breath: 'in' },
      { to: 'open', sec: 1.5, how: 1 }, { to: 'open', sec: 1, how: 1 },
      { to: 'middle', sec: 1.5, how: 2, breath: 'out' }, { to: 'closed', sec: 1.5, how: 2 }],
    wrong: { at: 'open', change: { pelvis: { roll: 67 }, leg_R: { abd: 28 }, spine: { twist: -26 } } },
  },
  chin_nod: {
    view: { az: 94, el: 9, near: ['head', 1] }, focus: ['neck'], things: ['mat', ['towel', { at: [0, .014, -.77], size: [.25, .028, .17, .012] }]],
    hold: 'back', planted: ['foot_L', 'foot_R'],
    poses: {
      rest: { from: 'back', neck: { bend: 0, nod: -4 } },
      nod: { from: 'rest', neck: { bend: -10, nod: 17 } },
    },
    steps: [{ to: 'rest' }, { to: 'rest', sec: .8, how: 0 }, { to: 'nod', sec: 1, how: 1 },
      { to: 'nod', sec: 5, how: 2 }, { to: 'rest', sec: 1.2, how: 2 }],
    wrong: { at: 'nod', change: { neck: { bend: 38, nod: 17 } } },
  },
  roller_chest: {
    view: { az: 69, el: 17 }, focus: ['upperBack', 'chest'], things: ['mat', ['roller', { at: [0, .072, -.35] }]],
    hold: 'seat', floor: -.078, planted: ['foot_L', 'foot_R'],
    rest: [[[-.22, -.35], [.22, -.35]]],
    poses: {
      ready: {
        from: 'back', pelvis: { pitch: -63.5 }, spine: { up: 2.5 }, neck: { bend: 8 },
        arm_L: supportedHead('L'), arm_R: supportedHead('R'),
      },
      extend: { from: 'ready', spine: { up: -20 }, neck: { bend: 6 } },
    },
    steps: [{ to: 'ready' }, { to: 'ready', sec: 1, how: 0 }, { to: 'extend', sec: 2.8, how: 1, breath: 'out' },
      { to: 'extend', sec: 1.4, how: 1 }, { to: 'ready', sec: 2.8, how: 2, breath: 'in' }],
    wrong: { at: 'extend', change: { pelvis: { pitch: -46 }, spine: { low: -34, up: -8 } } },
  },
  breath_lying: {
    view: { az: 90, el: 15 }, focus: ['ribs', 'abdomen'], things: ['mat', ['stool', { y: .43, z: .24 }]], hold: 'back',
    poses: {
      empty: {
        from: 'back', ...tabletop, neck: LAID,
        arm_L: { on: 'belly_L', off: [.037, .047, .003], palm: [.04, .28, -.96], fingers: [-1, .04, -.03], pole: [1, .1, .1] },
        arm_R: { on: 'chest_R', off: [.04, -.035, .013], palm: [-.13, .25, -.96], fingers: [.97, .22, -.08], pole: [-1, 0, -1] },
      },
      full: { from: 'empty' },
    },
    steps: [{ to: 'empty' }, { to: 'empty', sec: .8, how: 0, breath: 'held' }, { to: 'full', sec: 4, how: 1, breath: 'in' },
      { to: 'empty', sec: 6, how: 2, breath: 'out' }],
    wrong: { at: 'full', change: { girdle_L: { up: 22 }, girdle_R: { up: 22 }, neck: { bend: 17, nod: 0 },
      arm_R: { off: [.04, -.035, .063] } } },
  },
  breath_rock: {
    view: { az: 86, el: 5 }, focus: ['lowerBack', 'ribs'], things: ['mat'], hold: 'upperBack',
    planted: ['foot_L', 'foot_R'],
    poses: {
      flat: {
        from: 'back', pelvis: { pitch: -91 }, spine: { low: 2 }, neck: LAID,
        arm_L: handOnRibs('L'), arm_R: handOnRibs('R'),
      },
      arch: { from: 'flat', pelvis: { pitch: -85 }, spine: { low: -7 } },
    },
    steps: [{ to: 'flat' }, { to: 'flat', sec: .8, how: 0, breath: 'held' }, { to: 'arch', sec: 4, how: 1, breath: 'in' },
      { to: 'flat', sec: 6, how: 2, breath: 'out' }],
    wrong: { at: 'arch', change: { pelvis: { pitch: -106 }, spine: { low: -8 }, neck: { bend: 22, nod: 0 } } },
  },
  knee_pushup_plus: {
    view: { az: 70, el: 13 }, focus: ['chest', 'upperBack', 'upperArm'], things: ['mat'], hold: 'knee_R',
    planted: ['knee_R', 'hand_L', 'hand_R'],
    poses: {
      // shins rest on the mat, one straight line from the shoulders to the knees
      up: {
        pelvis: { pitch: 53.5 }, neck: { bend: -8 },
        leg_L: { thigh: -53.5, knee: 36.5, ankle: -76 }, leg_R: { thigh: -53.5, knee: 36.5, ankle: -76 },
        arm_L: { ...floorHands.arm_L, floor: [.22, .39], pole: [.4, .1, -1] },
        arm_R: { ...floorHands.arm_R, floor: [.22, .39], pole: [-.4, .1, -1] },
      },
      lower: {
        from: 'up', pelvis: { pitch: 75 }, neck: { bend: -16 },
        leg_L: { thigh: -75, knee: 16 }, leg_R: { thigh: -75, knee: 16 },
      },
      plus: { from: 'up', pelvis: { pitch: 48 }, leg_L: { thigh: -48, knee: 42 }, leg_R: { thigh: -48, knee: 42 }, neck: { bend: -2 }, spine: { up: 11 }, girdle_L: { fwd: 18 }, girdle_R: { fwd: 18 } },
    },
    steps: [{ to: 'up' }, { to: 'up', sec: .7, how: 0 }, { to: 'lower', sec: 2.3, how: 1, breath: 'in' },
      { to: 'up', sec: 1.7, how: 1, breath: 'out' }, { to: 'plus', sec: .8, how: 2 },
      { to: 'plus', sec: 1, how: 2 }, { to: 'up', sec: 1.5, how: 2, breath: 'in' }],
    wrong: { at: ['up', 'plus'], change: { pelvis: { pitch: 67 }, spine: { low: -30 }, neck: { bend: -16 }, leg_L: { thigh: -67, knee: 23 }, leg_R: { thigh: -67, knee: 23 } } },
  },
};
