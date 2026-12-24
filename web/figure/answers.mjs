// How the figure answers a touch. Each answer is a few numbers over time in the words of pose.mjs (see `add` there); friend.mjs
// puts them on springs, so an answer that is cut short by the next one never jumps.
//
// Who it is: attentive, a little shy, kind, with a dry sense of humour. It glances at the finger first, answers small, and does
// one more little thing afterwards, when it thinks nobody looks. By then the movement already goes on (`wait`).
//
//   long: seconds it lasts     wait: seconds the movement waits for it (all of it when left out)
//   act(t, s, is): t seconds since the touch; s +1 touched on its own left, -1 right, 0 in the middle
//   is: what the body does now, see Friend.fit. Whatever moves the trunk is made smaller there when the trunk cannot answer.
//   Besides the words of pose.mjs: away 0 … 1, how far the eyes let go of the pointer meanwhile.
import{clamp,glide}from'./math.mjs';

/** Rises for `a` seconds, stays for `b`, falls for `c`. */
export const beat=(t,a,b,c)=>glide(clamp(t/a))*(1-glide(clamp((t-a-b)/c)));
const own=(s)=>s<0?'R':'L',far=(s)=>s<0?'L':'R';
/** The head goes to the finger: `turn` to its side, `down` to its height. Who looks at the finger already hardly has to. */
const glance=(k,s,is,turn,down)=>{const see=k*(1-.65*(is.seen??0));return{twist:turn*s*see,nod:down*see};};
const both=(up,fwd=0)=>({girdle_L:{up,fwd},girdle_R:{up,fwd}});
/** Toes up while the heel stays where it is. */
const toes=(a)=>({by:[0,.055*Math.sin(a*Math.PI/180),0],tip:a});

export const ANSWERS={
  // the shoulder goes up, the other one follows for company; later it rolls the shoulder back into its place
  shrug:{long:1.9,wait:.95,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.17,.14,.44),l=beat(t-.08,.18,.1,.42),after=beat(t-1.05,.28,.06,.46),g=glance(beat(t,.2,.25,.5),s,is,13,5);
    return{[`girdle_${own(d)}`]:{up:19*k+5*after,fwd:3*k-9*after},[`girdle_${far(d)}`]:{up:(s?9:18)*l,fwd:2*l},neck:{...g,side:7*s*l},spine:{side:-2.5*s*l,twist:-2*s*after}};
  }},
  // a poke at the arm turns it a little; it turns back and gives as good as it got, only softer
  nudge:{long:1.5,wait:1.1,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.16,.06,.36),back=beat(t-.42,.24,.06,.48),g=glance(beat(t,.2,.45,.55),s,is,15,7),n=own(d);
    return{spine:{twist:d*(8*k-6*back),side:d*(-2*k+3*back)},pelvis:{at:[d*(-.012*k+.012*back),-.004*(k+back),0]},[`girdle_${n}`]:{up:5*k,fwd:-9*k+12*back},neck:{...g,twist:g.twist-d*(5*k-4*back),side:-3*d*k}};
  }},
  // ear and shoulder meet, as with somebody whose neck is tickled
  scrunch:{long:1.35,wait:1.1,act:(t,s)=>{
    const d=s||1,k=beat(t,.17,.26,.46),l=beat(t-.07,.18,.2,.42),shake=beat(t-.7,.14,.05,.4);
    return{neck:{side:(s?15:0)*d*k-4*d*shake,nod:6*k,twist:-5*s*k},[`girdle_${own(d)}`]:{up:19*k,fwd:3*k},[`girdle_${far(d)}`]:{up:(s?5:17)*l},spine:{side:2.5*s*l}};
  }},
  // the head tilts like that of somebody who asks a question; then a small polite nod
  tilt:{long:1.9,wait:1.3,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.24,.5,.46),bow=beat(t-1.12,.2,.03,.42),g=glance(beat(t-.08,.28,.42,.5),s,is,20,-7);
    return{neck:{side:-16*d*k,twist:g.twist,nod:g.nod+7*bow},spine:{side:-2*d*beat(t-.08,.26,.4,.46)}};
  }},
  // the chin draws back and a little aside, a shy one; the jaw sorts itself out
  chin:{long:1.45,wait:1.1,act:(t,s)=>{
    const d=s||1,k=beat(t,.18,.24,.5);return{neck:{nod:19*k,bend:-6*k,side:5*d*k,twist:-13*d*beat(t-.05,.2,.24,.5)},jaw:{side:9*d*(beat(t-.42,.14,0,.16)-beat(t-.62,.14,0,.26))},spine:{up:-2*k}};
  }},
  // "who, me?": down to the finger, then the chest fills and the chin goes up. A little proud of it
  me:{long:2,wait:1.45,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.2,.12,.32),ask=beat(t-.42,.3,.5,.6),g=glance(k,s,is,7,17);
    return{neck:{...g,nod:g.nod-9*ask,side:-9*d*ask},spine:{up:4*k-10*ask,low:-1.5*ask},...both(6*ask,-11*ask),pelvis:{at:[0,-.004*k,-.012*k+.01*ask]},breath:.95*ask-.4*k};
  }},
  // ribs and waist are ticklish: that side gives way, the elbow comes to guard it. A look back later whether the finger is really gone
  flinch:{long:2.1,wait:.95,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.13,.1,.42),l=beat(t-.06,.16,.14,.44),wag=beat(t-.52,.18,0,.36),after=beat(t-1.15,.24,.16,.5),n=own(d),g=glance(l+.6*after,d,is,15,13);
    return{spine:{side:d*(10*k-3.5*wag),twist:-5*d*k,low:2*k},pelvis:{at:[d*(-.032*k+.009*wag),-.011*k,0]},[`girdle_${n}`]:{up:-3*k,fwd:5*k},
      neck:{...g,side:-5*d*l},...(is.limbs[`arm_${n}`]==='free'&&is.free?{[`arm_${n}`]:{by:[-.012*d*l,.05*l,.03*l]}}:{})};
  }},
  // the belly goes in, and stays in while somebody might look; then it is let go. Lying down only the head comes up to see
  belly:{long:2.2,wait:1.35,act:(t,s,is)=>{
    const k=beat(t,.17,.08,.34),proud=beat(t-.36,.3,.45,.4),go=beat(t-1.34,.22,.08,.5),g=glance(k,s,is,5,16),lies=is.lies??0;
    return{spine:{low:6*k-2*proud+2.5*go,up:3*k-7*proud+3*go},pelvis:{at:[0,-.008*k-.003*go,-.02*k]},...both(-2*proud,-7*proud+3*go),
      neck:{twist:g.twist*(1-lies),nod:(g.nod-3*proud+4*go)*(1-lies),bend:24*beat(t,.28,.4,.6)*lies},breath:-.85*Math.max(k,proud)+.4*go};
  }},
  // a finger between the shoulder blades: it stands up tall. It sinks a little, notices, and is tall once more
  tall:{long:2.5,wait:1.45,act:(t,s)=>{
    const k=beat(t,.2,.5,.55),more=beat(t-1.42,.18,.28,.56),a=k+.55*more;
    return{spine:{low:-2*a,up:-9*a,twist:-2*s*k},pelvis:{at:[0,0,.012*a]},...both(-3*a,-12*a),neck:{nod:4*a,bend:-2*a},breath:.5*a};
  }},
  // a finger at the small of the back: the hips go forward, and it looks over its shoulder who that was
  behind:{long:1.75,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.17,.12,.46),turn=beat(t-.1,.26,.4,.6),see=1-.5*(is.seen??0);
    return{pelvis:{at:[0,-.008*k,.03*k]},spine:{low:-5*k,up:-3*k,twist:7*d*turn*see},...both(0,-5*k),neck:{twist:30*d*turn*see,nod:7*turn*see,side:3*d*turn}};
  }},
  // hips: the weight goes to the other foot, nothing else; sitting, to the other half of the seat
  weight:{long:1.2,act:(t,s,is)=>{const d=s||1,k=beat(t,.26,.2,.62);if(is.sit>.5) return{pelvis:{at:[-.018*d*k,0,0]},spine:{side:4.5*d*beat(t-.08,.3,.16,.6),shift:1.5*d*k}};return{pelvis:{at:[-.034*d*k,-.012*k,0]},spine:{shift:3.6*d*k}};}},
  // the hand. Free, it gives a shy wave low beside the hip; resting on the body, it pats twice
  hand:{long:1.7,act:(t,s,is)=>{
    const d=s||1,n=own(d),how=is.limbs[`arm_${n}`],g=glance(beat(t,.22,.6,.5),d,is,16,12*(is.free??1));
    if(how==='on'){const pat=.07*(beat(t,.17,.02,.2)+.7*beat(t-.42,.13,0,.24)),o=is.out?.[n]??[d,0,0];return{[`arm_${n}`]:{by:[o[0]*pat,o[1]*pat,o[2]*pat]},neck:g};}
    if(how!=='free') return{neck:g};
    const k=beat(t,.24,.7,.5),w=beat(t-.24,.12,.5,.24)*Math.sin((t-.24)*Math.PI*2*2.1);
    return{[`arm_${n}`]:{by:[d*(.055*k+.03*w),.1*k,.075*k],roll:20*w},[`girdle_${n}`]:{up:4*k},neck:{...g,side:-4*d*k}};
  }},
  // sitting, the lower leg swings up and once more, smaller; a leg in the air does the same; standing, the knee gives
  knee:{long:1.35,wait:1.1,act:(t,s,is)=>{
    const d=s||1,n=own(d),leg=`leg_${n}`,g=glance(beat(t-.03,.22,.2,.5),d,is,9,13),swing=beat(t,.17,.03,.34)+.3*beat(t-.56,.17,0,.36);
    if(is.limbs[leg]==='free') return{[leg]:{knee:((is.bend?.[n]??90)>32?-20:is.prone?16:9)*swing,ankle:5*swing},neck:g}; // a long leg can only bend
    if(is.limbs[leg]==='kneel') return{[leg]:{knee:15*swing},neck:g};
    if(is.limbs[leg]!=='plant') return{neck:g};
    if(is.sit>.5){const k=swing*(is.grip?0:1);return is.grip?{[leg]:toes(12*swing),neck:g}:{[leg]:{by:[0,.065*k,.165*k],tip:14*k},spine:{low:2*k,up:-2*k},neck:g};}
    const k=beat(t,.16,.05,.4),up=beat(t-.5,.2,.05,.45),one=is.alone?0:1,room=1-clamp((is.bend?.[n]??0)/75); // knees that are bent already have a stool under them, or no strength to give away
    return{pelvis:{at:[.012*d*k*one,-.03*k*room,.012*k],roll:4*d*k*one},spine:{side:-5*d*k*one,low:3*k,up:-3*up},neck:g};
  }},
  // shin and calf: it makes room, as one lifts a foot for somebody who sweeps
  step:{long:1.45,act:(t,s,is)=>{
    const d=s||1,n=own(d),lean=beat(t,.2,.36,.6),k=beat(t-.08,.2,.14,.34);
    return{pelvis:{at:[-.05*d*lean,-.014*lean,0]},spine:{shift:4.4*d*lean},[`leg_${n}`]:{by:[0,.055*k,.012*k],tip:-9*k},neck:glance(beat(t,.22,.42,.5),d,is,10,13)};
  }},
  // the toes tap twice. And, after a while, once more
  foot:{long:2,wait:1,act:(t,s,is)=>{
    const d=s||1,n=own(d),leg=`leg_${n}`,k=beat(t,.13,0,.15)+beat(t-.3,.13,0,.18)+.8*beat(t-1.3,.15,0,.28),g=glance(beat(t,.22,.4,.5),d,is,8,16),how=is.limbs[leg];
    return how==='plant'?{[leg]:toes(17*k),neck:g}:how==='free'?{[leg]:{ankle:16*k},neck:g}:{neck:g};
  }},
  // somebody who lies or kneels turns the head to see who is there, and has one more look
  hello:{long:2.2,wait:1.2,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.26,.4,.5),after=beat(t-1.3,.24,.12,.5),see=1-.5*(is.seen??0);
    return{neck:{twist:d*(36*k+13*after)*see,nod:-17*(k+.4*after)*(is.prone??0)}};
  }},
  // enough now: a patient breath, eyes to the ceiling. Then a friendly look out of the corner, no hard feelings
  enough:{long:2.6,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.3,.55,.5),sigh=beat(t-1.02,.3,.1,.6),peek=beat(t-1.42,.26,.3,.6),u=1-(is.lies??0);
    return{away:Math.max(k,beat(t,.2,1,.4)),neck:{twist:d*(-22*k+13*peek),nod:u*(-17*k+4*sigh),side:d*(5*k-11*peek)},spine:{up:-5*k+4*sigh,twist:-3*d*k},...both(11*k-4*sigh,-3*k+3*sigh),pelvis:{at:[0,-.004*sigh,0]},breath:.6*k-.5*sigh};
  }},
  // after many turns the world goes on turning; then it shakes that off
  dizzy:{long:2.6,act:(t,s,is)=>{
    const d=s||1,k=beat(t,.28,.45,1.15),a=t*Math.PI*2*.9,off=beat(t-1.72,.12,.22,.4)*Math.sin((t-1.72)*Math.PI*2*2.6),q=is.alone?.45:1,arm=beat(t,.3,.7,.8)*q;
    const out={neck:{side:13*k*Math.cos(a)*d,bend:8*k*Math.sin(a),twist:11*off*d},spine:{side:5*q*k*Math.cos(a-.6)*d,bend:3.5*q*k*Math.sin(a-.6)},pelvis:{at:[-.024*q*k*Math.cos(a-1.1)*d,-.012*q*k,0]}};
    if(is.free) for(const[n,x]of[['L',1],['R',-1]]) if(is.limbs[`arm_${n}`]==='free') out[`arm_${n}`]={by:[x*.07*arm*(x===d?1:.75),.035*arm,.01*arm]};
    return out;
  }},
};

/** Which answer belongs to a part of the body. */
const BY={head:'tilt',jaw:'chin',neck:'scrunch',shoulder:'shrug',upperArm:'nudge',forearm:'hand',chest:'me',ribs:'flinch',obliques:'flinch',abdomen:'belly',upperBack:'tall',lowerBack:'behind',glutes:'weight',hipFront:'weight',groin:'weight',thighFront:'knee',thighBack:'knee',knee:'knee',shin:'step',calf:'step',foot:'foot'};
export function answerTo(part,side,is){
  const name=BY[part]??null,n=side==='R'?'R':'L',leg=is.limbs[`leg_${n}`],trunk=is.trunk??1;if(!name) return null;
  if(name==='hand') return is.limbs[`arm_${n}`]==='floor'?'hello':name;
  if(name==='weight') return trunk>.5&&(is.sit>.5||!is.alone&&leg==='plant'&&!is.hold)?name:null; // no other foot to go to
  if(name==='step') return trunk>.5&&!is.alone&&is.sit<.5&&!is.hold?name:leg==='floor'?'hello':'knee';
  if(name==='knee') return leg==='floor'||(leg==='plant'&&trunk<=.5)?'hello':name;
  if(name==='foot') return leg==='plant'||leg==='free'?name:'hello';
  if(name==='belly'&&is.lies>.5) return name;
  return trunk>.5||name==='tilt'&&is.lies<.5&&is.up>.5?name:'hello';
}
