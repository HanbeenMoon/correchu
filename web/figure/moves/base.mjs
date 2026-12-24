// Starting positions that several movements share.
const arm=(s,o)=>[`arm_${s}`,o],both=(make)=>Object.fromEntries([arm('L',make(1)),arm('R',make(-1))]);
const legs=(o)=>({leg_L:o,leg_R:o});

export const BASES={
  stand:{pelvis:{at:[0,0,0]},...legs({plant:[.1,.03],toe:7}),...both((s)=>({aim:[s*.17,-1,.05],reach:.98,pole:[s*.35,0,-1]}))},
  // on a stool: thighs level, feet flat
  sit:{pelvis:{at:[0,-.375,-.06]},...legs({plant:[.12,.43],toe:8,knee_dir:6}),...both((s)=>({on:s>0?'thigh_L':'thigh_R',palm:[0,-.2,-1],fingers:[0,-1,.25],pole:[s*.9,0,-.5]}))},
  // on hands and knees
  quad:{pelvis:{pitch:74.3},neck:{bend:-20},...legs({thigh:0,knee:90,ankle:-70}),...both((s)=>({floor:true,pole:[s*.25,0,-1]}))},
  // on the back, knees up, feet flat
  back:{pelvis:{pitch:-90},...legs({plant:[.1,.42],toe:4,pole:[.06,1,.25]}),...both((s)=>({aim:[s*.42,-.10,1],reach:.988,palm:[0,-1,0],fingers:[s*.3,0,1],pole:[s,-.5,-.2]}))},
};
