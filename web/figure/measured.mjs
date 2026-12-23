// The figure in a person's own measured posture. Values as they are recorded (shared/metric-defs.mjs): plus = towards the person's right,
// right side lower, or forward. The figure is posed so that measuring it gives the same values back (tests/figure.test.mjs).
import{add,deg,mul,spin,sub}from'./math.mjs';

export const FRONT=['pelvis_shift','pelvis_tilt','trunk_shift','shoulder_tilt','head_shift','head_tilt'],SIDE=['pelvis_forward','trunk_forward','head_forward'];
/** What the figure shows can hardly be seen at its real size: from the front and from behind it is shown this much larger, and the screen says so. */
export const LARGER=3;

const EAR=[.078,1.562,.038];
/** The points the camera looks for, on the figure. */
export function marks(body){
  const h=body.pos('head'),ear=(x)=>add(h,spin(body.world('head'),sub([x,EAR[1],EAR[2]],body.rest.head))),both=(n)=>[body.pos(`${n}_L`),body.pos(`${n}_R`)];
  return{ear:[ear(EAR[0]),ear(-EAR[0])],shoulder:both('upperarm'),hip:both('thigh'),ankle:both('foot')};
}
const mid=([a,b])=>mul(add(a,b),.5),tilt=([l,r])=>deg(Math.atan2(l[1]-r[1],l[0]-r[0])),lean=(lo,up)=>deg(Math.atan2(up[2]-lo[2],up[1]-lo[1]));
/** The same measuring as shared/features.mjs does with a person. */
export function measure(body){
  const m=marks(body),[ear,sh,hip,ank]=['ear','shoulder','hip','ankle'].map((k)=>mid(m[k])),right=(a,b)=>(b[0]-a[0])*100;
  return{pelvis_shift:right(hip,ank),pelvis_tilt:tilt(m.hip),trunk_shift:right(sh,hip),shoulder_tilt:tilt(m.shoulder),head_shift:right(ear,sh),head_tilt:tilt(m.ear),
    pelvis_forward:(hip[2]-ank[2])*100,trunk_forward:lean(hip,sh),head_forward:lean(sh,ear)};
}

const near=(x,most)=>Math.max(-most,Math.min(most,x)),of=(v,k,or=0)=>Number.isFinite(v[k])?v[k]:or;
/** One measured moment as a pose. The numbers are the figure's own levers: how far its shoulders or its head go for one degree of each joint group. */
export function measuredPose(v,{side=false,larger=1}={}){
  if(side){
    const bend=(of(v,'trunk_forward',2.4)-2.4)/.685,head=near((of(v,'head_forward',5)-5-bend)/.239,55);
    return{from:'stand',pelvis:{at:[0,0,(of(v,'pelvis_forward',-3)+3)/100]},spine:{bend},neck:{bend:head,nod:-head-bend}};
  }
  const g=(k)=>of(v,k)*larger,hips=g('pelvis_tilt'),shoulders=g('shoulder_tilt'),chest=.6*shoulders,blade=(shoulders-chest)/.69,neck=g('head_tilt')-chest;
  const shift=near((g('trunk_shift')-.797*hips-.5255*(chest-hips)+.0553*blade)/.8665,22),head=near((g('head_shift')-.3813*chest-.0553*blade-.1267*neck)/.2248,30);
  return{from:'stand',pelvis:{at:[-g('pelvis_shift')/100,0,0],roll:-hips},spine:{side:hips-chest,shift:-shift},neck:{side:-neck,shift:-head},girdle_L:{up:blade},girdle_R:{up:-blade}};
}
/** Several measured moments as one movement: second n of it is moment n, and between two of them the figure glides. Give it to showFigure as `move`. */
export function measuredMove(moments,options={}){
  const list=moments.length?moments:[{}];
  return{view:options.side?{az:-90,el:3}:{az:0,el:3},focus:[],poses:Object.fromEntries(list.map((v,i)=>[`m${i}`,measuredPose(v,options)])),steps:list.map((_,i)=>(i?{to:`m${i}`,sec:1,even:true}:{to:'m0'}))};
}
