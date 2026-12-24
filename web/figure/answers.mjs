// How the figure answers a touch. Each answer is a few numbers over time in the words of pose.mjs (see `add` there); friend.mjs
// puts them on springs, so an answer that is cut short by the next one never jumps.
//
//   long: seconds it lasts     act(t, s, is): t seconds since the touch; s +1 touched on its own left, -1 right, 0 in the middle
//   is: {up 0 lies … 1 upright, sit 0 stands … 1 sits, limbs:{arm_L:'free'|'on'|'floor', leg_L:'plant'|'free' …}, hold}
import{clamp,glide}from'./math.mjs';

/** Rises for `a` seconds, stays for `b`, falls for `c`. */
export const beat=(t,a,b,c)=>glide(clamp(t/a))*(1-glide(clamp((t-a-b)/c)));
/** Swings `n` times a second and dies away. */
export const wave=(t,n,fade)=>Math.sin(t*n*Math.PI*2)*Math.exp(-t/fade);

export const ANSWERS={
  // both shoulders go up, the touched one first and higher
  shrug:{long:.95,act:(t,s)=>{const near=beat(t,.16,.16,.42),far=beat(t-.06,.16,.12,.4),u=(k)=>(s===0?1:s===k?1:.45)*(s===k||!s?near:far);return{girdle_L:{up:17*u(1),fwd:2*u(1)},girdle_R:{up:17*u(-1),fwd:2*u(-1)},neck:{side:-5*s*near,nod:-2*near},spine:{side:-2*s*near}};}},
  // the head tilts like that of somebody who asks a question
  tilt:{long:1.3,act:(t,s)=>{const k=beat(t,.24,.5,.5),d=s||1;return{neck:{side:-15*d*k,twist:4*d*k,nod:-3*k},spine:{side:-1.5*d*k}};}},
  // the side that was touched draws in
  flinch:{long:.9,act:(t,s)=>{const k=beat(t,.09,.1,.55),d=s||1;return{spine:{side:7*d*k,twist:-4*d*k,low:2*k},pelvis:{at:[-.022*d*k,-.006*k,0]},[d>0?'girdle_L':'girdle_R']:{up:-3*k,fwd:4*k},neck:{side:3*d*k}};}},
  // the belly draws in, the breath goes out
  belly:{long:1.1,act:(t)=>{const k=beat(t,.12,.14,.62);return{spine:{low:7*k,up:4*k},pelvis:{at:[0,-.008*k,-.018*k]},neck:{nod:5*k},breath:-.7*k};}},
  // a finger in the back: it stands up tall
  tall:{long:1.6,act:(t)=>{const k=beat(t,.18,.6,.7);return{spine:{low:-3*k,up:-7*k},pelvis:{at:[0,.004*k,.012*k]},girdle_L:{fwd:-9*k,up:-2*k},girdle_R:{fwd:-9*k,up:-2*k},neck:{bend:-3*k},breath:.5*k};}},
  // the hand leaves its place for a moment
  hand:{long:1,act:(t,s)=>{const k=beat(t,.16,.18,.5),n=s<0?'R':'L',d=s||1;return{[`arm_${n}`]:{by:[.03*d*k,.045*k,.02*k]},[`girdle_${n}`]:{up:5*k}};}},
  // sitting, the lower leg swings up; standing, the knee gives a little
  knee:{long:1,act:(t,s,is)=>{const n=s<0?'R':'L',d=s||1,kick=beat(t,.12,.05,.5)*is.sit,give=beat(t,.14,.06,.5)*(1-is.sit);return is.limbs[`leg_${n}`]==='plant'?{[`leg_${n}`]:{by:[0,.07*kick,.2*kick],tip:16*kick},pelvis:{at:[-.02*d*give,-.03*give,0]},spine:{low:2*(kick+give)}}:{[`leg_${n}`]:{knee:-14*(kick+give)}};}},
  // the toes tap twice
  foot:{long:.9,act:(t,s)=>{const n=s<0?'R':'L',k=Math.max(0,Math.sin(t*Math.PI*2/.42))*(t<.84?1:0);return{[`leg_${n}`]:{tip:13*k}};}},
  // enough now: it shakes its head
  enough:{long:1.7,act:(t)=>{const k=beat(t,.2,.9,.5);return{neck:{twist:17*k*Math.sin(t*Math.PI*2*1.7),nod:4*k},girdle_L:{up:3*k},girdle_R:{up:3*k}};}},
  // after many turns the world goes on turning
  dizzy:{long:2.6,act:(t,s)=>{const k=beat(t,.3,.7,1.5),a=t*Math.PI*2*.95,d=s||1;return{neck:{side:9*k*Math.cos(a)*d,bend:6*k*Math.sin(a)},spine:{side:4*k*Math.cos(a-.6)*d,bend:3*k*Math.sin(a-.6)},pelvis:{at:[-.02*k*Math.cos(a-1)*d,0,0]}};}},
};

/** Which answer belongs to a part of the body. */
const BY={head:'tilt',jaw:'tilt',neck:'shrug',shoulder:'shrug',upperArm:'shrug',forearm:'hand',chest:'belly',ribs:'flinch',obliques:'flinch',abdomen:'belly',upperBack:'tall',lowerBack:'tall',glutes:'flinch',hipFront:'flinch',groin:'flinch',thighFront:'knee',thighBack:'knee',knee:'knee',shin:'knee',calf:'knee',foot:'foot'};
export function answerTo(part,side,is){
  const name=BY[part]??null;
  if(is.up<.5&&name!=='tilt'&&name!=='hand'&&name!=='foot') return name?'tilt':null; // somebody who lies down only moves the head
  return name;
}
