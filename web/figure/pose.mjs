// A movement is a few key poses in plain numbers; this file turns them into joint rotations at any moment.
//
// Angles are degrees, lengths metres, directions [own left, up, front]. Signs: bend + = forward, side + = to the
// figure's own left, twist + = turns to its own left, roll + = own left side down, up + = shoulder towards the ear.
//
// pose = {
//   from: 'other pose'                      starts from it; every part named here is merged over it
//   pelvis: {at:[x,y,z], pitch,yaw,roll,turn}
//   spine: {bend,side,twist,shift, low,up}  low / up = extra bend of the low back / the upper back only
//   neck: {bend,side,twist,nod,shift}  jaw: {open,side}  girdle_L: {up,fwd}      shift = sideways without tilting
//   leg_L: {plant:[x,z], toe, knee_dir, heel, pole}      foot stays flat on that spot (x = away from the middle)
//        | {hip | thigh, knee, abd, turn, ankle}         thigh = angle from straight down, whatever the pelvis does
//   arm_L: {aim:[..], reach}                 wrist in that direction from the shoulder, 1 = straight arm
//        | {floor:true | [x,z]}              hand flat on the floor (true = under the shoulder in the first pose)
//        | {on:'hip_L', off:[..]}            palm on a spot of the body
//        | {upper:[..], fore:[..]}           both parts given
//        + {frame:'chest'|'hips'|'head', pole, palm, fingers, roll}   roll = palm turned down
// }
//
// apply(t,{add}) puts numbers on top of whatever the movement does then, before arms and legs are solved, so a hand on the
// hips stays on the hips and a foot on its spot. add = {pelvis, spine, neck, jaw, girdle_L} as above, breath, and
//   leg_L: {by:[x,y,z], tip, hip, knee, ankle}      by = metres the foot leaves its place, tip = toes up
//   arm_L: {by:[x,y,z], roll}                       by = metres the wrist leaves its place
import{ONE,X,Y,Z,add,sub,mul,plus,dot,cross,len,unit,mix,mix3,clamp,glide,turn,qmul,chain,inv,spin,slerp,between,arc,carry,twistOf,deg,rad}from'./math.mjs';

const SPINE=['spine05','spine04','spine03','spine02','spine01'],NECK=['neck01','neck02','neck03','head'];
// how an angle of the whole spine is shared by its joints, low to high: the low back hardly turns, the chest does
const SHARE={
  bend:[.25,.25,.2,.15,.15],side:[.2,.25,.2,.2,.15],twist:[.04,.06,.14,.38,.38],
  shift:[1,1,0,-1,-1],low:[.5,.5,0,0,0],up:[0,0,.2,.4,.4],
};
/** Where a held part is pinned: its joint keeps x and z, its lowest skin stays on the floor. */
const HOLD={seat:'root',back:'spine02',upperBack:'spine01',headBack:'head'};
for(const s of['L','R']) Object.assign(HOLD,{[`knee_${s}`]:`shin_${s}`,[`elbow_${s}`]:`forearm_${s}`,[`foot_${s}`]:`foot_${s}`,[`hip_${s}`]:`thigh_${s}`,[`shin_${s}`]:`shin_${s}`,[`hand_${s}`]:`hand_${s}`});
/** Spots a palm can rest on: joint and place on the skin at rest, for the left side. */
const SPOTS={
  hip:['root',[.148,.945,.040]],shoulder:['clavicle',[.112,1.375,.062]],chest:['spine01',[.067,1.267,.105]],ribs:['spine03',[.118,1.11,.045]],
  belly:['spine04',[.045,1.0,.133]],knee:['shin',[.146,.49,.085]],thigh:['thighTwist',[.118,.655,.105]],headBack:['head',[.04,1.57,-.055]],cheek:['head',[.05,1.53,.120]],
};
/** 0 below, x above, and a soft bend of this width between them. */
const soft=(x,width)=>x<=-width?0:x>=width?x:(x+width)**2/(4*width);
/** An upper arm turns about itself about 85 degrees each way from where it rests (+ = inward); the last 15 come ever harder. */
const within=(roll)=>{const x=Math.abs(roll);return Math.sign(roll)*(x<=70?x:70+15*Math.tanh((x-70)/15));};
const other=(name)=>name.replace(/_(L|R)$/,(m,s)=>s==='L'?'_R':'_L');

/** The same pose for the other side of the body. */
export function mirrorPose(p){
  const out={};
  for(const[key,val]of Object.entries(p)){
    if(key==='from'){out.from=val;continue;}
    const o={...val};
    for(const a of['twist','side','shift','roll','yaw','turn']) if(typeof o[a]==='number'&&!/^(leg|arm)_/.test(key)) o[a]=-o[a];
    for(const a of['aim','pole','palm','fingers','off','upper','fore','at']) if(Array.isArray(o[a])) o[a]=[-o[a][0],o[a][1],o[a][2]];
    if(o.on) o.on=other(o.on);
    out[other(key)]=o;
  }
  return out;
}
const merge=(a,b)=>{const o={...a};for(const[k,v]of Object.entries(b)) if(k!=='from') o[k]=swap(a[k],v);return o;};
/** The flesh of a leg around its bones, at five heights from joint to joint: how far its middle lies in front and to the outside, and how thick it is. */
const LEG={thigh:[[.012,-.016,.098],[.019,-.006,.087],[.02,-.01,.0875],[.016,-.004,.0705],[-.007,.002,.063]],shin:[[-.008,.001,.062],[-.0225,.0115,.0635],[-.0205,.011,.054],[-.01,.011,.0385],[.005,.005,.038]]};
/** The air between a hand and the leg of its side in metres, below zero when it is in it, and the way from the leg to the hand. T: the wrist, q: how the hand is turned. */
function beside(b,s,T,q){
  const d=b.data.at,w=b.rest[`hand_${s}`],set=b.sets[`hand_${s}`],best={gap:Infinity,way:null},hand=[];let middle=[0,0,0];
  for(let i=0;i<set.length;i+=40){const k=set[i]*3,p=add(T,spin(q,[d[k]-w[0],d[k+1]-w[1],d[k+2]-w[2]]));hand.push(p);middle=add(middle,p);}
  middle=mul(middle,1/hand.length);
  for(const[bone,next]of[['thigh','shin'],['shin','foot']]){
    const turned=b.world(`${bone}_${s}`),front=spin(turned,Z),out=spin(turned,[s==='L'?1:-1,0,0]),a=b.pos(`${bone}_${s}`),v=sub(b.pos(`${next}_${s}`),a),l=dot(v,v);
    for(const p of hand){
      const h=clamp(dot(sub(p,a),v)/l),i=Math.min(3,Math.floor(h*4)),[x,y,thick]=mix3(LEG[bone][i],LEG[bone][i+1],h*4-i),c=plus(plus(plus(a,v,h),front,x),out,y),gap=len(sub(p,c))-thick;
      if(gap<best.gap){best.gap=gap;best.way=sub(middle,c);}
    }
  }
  best.way=unit(best.way);return best;
}
const KINDS={leg:['plant','hip','thigh'],arm:['aim','floor','on','upper']};
/** A limb that changes its kind (planted -> free) forgets the numbers of the old kind. */
function swap(old,now){
  if(!old) return now;
  for(const kinds of Object.values(KINDS)){const a=kinds.find((k)=>k in old),b=kinds.find((k)=>k in now);if(a&&b&&a!==b) return now;}
  return{...old,...now};
}

export class Move{
  /** data: see moves/*.mjs; base poses come from the same place. */
  constructor(body,data,{mirror=false,bases={}}={}){
    this.body=body;this.data=data;this.mirror=mirror;
    const poses={},get=(n)=>{
      if(poses[n]) return poses[n];
      const p=data.poses[n]??bases[n];if(!p) throw new Error(`no pose ${n}`);
      return poses[n]=p.from?merge(get(p.from),p):p;
    };
    for(const n of Object.keys(data.poses)) get(n);
    for(const s of data.steps) get(s.to);
    this.poses=mirror?Object.fromEntries(Object.entries(poses).map(([k,p])=>[k,mirrorPose(p)])):poses;
    const side=(n)=>mirror?other(n):n;
    this.hold=data.hold?side(data.hold):null;
    this.planted=(data.planted??[]).map(side);
    let t=0;
    this.steps=data.steps.map((s)=>({...s,t0:t,t1:t+=s.sec??0}));
    this.duration=t;
    this.arm={L:body.length('upperarm_L','forearm_L')+body.length('forearm_L','hand_L')};this.arm.R=this.arm.L;
    this.#setup();
  }

  // What must not move is solved once from the first pose and then kept in the world.
  #setup(){
    const b=this.body,first=this.poses[this.steps[0].to];
    this.pin=null;this.under={};
    this.#trunk(first);this.#legs(first,first,0);
    if(/^elbow/.test(this.hold??'')) this.#arms(first,first,0);
    if(this.hold){
      b.move([0,-b.lowest(this.hold),0]);
      const p=b.pos(HOLD[this.hold]);this.pin=[p[0],p[2]];
      if(this.#feet(first)) this.#legs(first,first,0);
    }
    for(const s of['L','R']){const p=b.pos(`upperarm_${s}`);this.under[s]=[p[0]+(s==='L'?.02:-.02),p[2]];}
    this.floorY=this.data.floor??0;
    this.apply(0);
    this.seatY=b.lowest('seat');
  }

  #feet(...poses){return poses.some((p)=>['L','R'].some((s)=>!p[`leg_${s}`]||p[`leg_${s}`].plant));}
  #trunk(p){
    const b=this.body,pel=p.pelvis??{};
    b.q=b.names.map(()=>ONE);
    this.own=qmul(turn(Y,pel.turn??0),turn(Z,-(pel.roll??0)));
    this.lean=[pel.yaw??0,pel.pitch??0];
    b.q[0]=chain(turn(Y,this.lean[0]),turn(X,this.lean[1]),this.own);
    b.root=add(b.restAt[0],pel.at??[0,0,0]);
    const s=p.spine??{},n=p.neck??{},of=(part,k,i)=>(part[k]??0)*SHARE[k][i];
    SPINE.forEach((name,i)=>{
      const bend=of(s,'bend',i)+of(s,'low',i)+of(s,'up',i),side=of(s,'side',i)+of(s,'shift',i);
      b.q[b.no[name]]=chain(turn(Y,of(s,'twist',i)),turn(X,bend),turn(Z,-side));
    });
    NECK.forEach((name,i)=>{
      const nod=(n.nod??0)*[-.15,0,.45,.7][i];
      b.q[b.no[name]]=chain(turn(Y,(n.twist??0)/4),turn(X,(n.bend??0)/4+nod),turn(Z,-(n.side??0)/4-(n.shift??0)*[1,.6,-.4,-1.2][i]));
    });
    const j=p.jaw??{};
    b.q[b.no.jaw]=qmul(turn(Y,-(j.side??0)),turn(X,j.open??0));
    b.update();
  }

  // ---- legs --------------------------------------------------------------------------------------------------------
  #limb(upper,twist,dirRest,q,share){ // the twist of a limb is spread along it, so the skin does not wring
    const b=this.body,rel=qmul(inv(b.wq[b.parent[b.no[upper]]]),q),tw=twistOf(rel,dirRest),u=qmul(qmul(rel,inv(tw)),slerp(ONE,tw,share));
    b.local(upper,u);b.local(twist,qmul(inv(u),rel));
  }
  #leg(s,l){
    const more=this.add?.[`leg_${s}`];if(more){l={...l};for(const n of['knee','ankle']) l[n]=(l[n]??0)+(more[n]??0);const n=l.thigh===undefined?'hip':'thigh';l[n]=(l[n]??0)+(more.hip??0);}
    const b=this.body,side=s==='L'?1:-1,rT=unit(b.seg(`thigh_${s}`,`shin_${s}`)),rS=unit(b.seg(`shin_${s}`,`foot_${s}`));
    let thigh,shin,foot,heel=0;
    if(l.plant){
      const a=b.length(`thigh_${s}`,`shin_${s}`),c=b.length(`shin_${s}`,`foot_${s}`),yaw=turn(Y,side*(l.toe??6));
      const toe=b.rest[`toe_${s}`],ank=sub(b.rest[`foot_${s}`],toe);heel=l.heel??0;
      foot=qmul(yaw,turn(X,heel));
      const T=add([side*l.plant[0],toe[1],l.plant[1]],add(spin(yaw,[-ank[0],0,-ank[2]]),add(spin(foot,ank),more?.by??[0,0,0])));
      if(more?.tip) foot=qmul(foot,turn(X,-more.tip));
      const H=b.pos(`thigh_${s}`),d0=sub(T,H),d=Math.min(len(d0),(a+c)*.9995),n=unit(d0);
      const pole=l.pole?[side*l.pole[0],l.pole[1],l.pole[2]]:spin(turn(Y,side*(l.knee_dir??l.toe??6)),Z);
      const up=unit(plus(pole,n,-dot(pole,n))),cosA=clamp((a*a+d*d-c*c)/(2*a*d),-1,1),E=add(H,add(mul(n,a*cosA),mul(up,a*Math.sqrt(1-cosA*cosA))));
      const hinge=unit(cross(up,n));
      thigh=carry(rT,X,sub(E,H),hinge);shin=carry(rS,X,sub(add(H,mul(n,d)),E),hinge);
    }else{
      const base=l.thigh===undefined?b.world('root'):chain(turn(Y,this.lean[0]),turn(X,this.lean[1]),this.own,turn(X,-this.lean[1]));
      const down=[0,-1,0],T=chain(base,turn(Z,side*(l.abd??0)),turn(X,-(l.thigh??l.hip??0)),turn(Y,side*(l.turn??0))),S=qmul(T,turn(X,l.knee??0));
      thigh=qmul(T,between(rT,down));shin=qmul(S,between(rS,down));foot=qmul(S,turn(X,-(l.ankle??0)));
    }
    return{thigh,shin,foot,heel};
  }
  #legs(A,B,k){
    const b=this.body;this.legs={};
    for(const s of['L','R']){
      const a=A[`leg_${s}`]??{plant:[.1,0]},z=B[`leg_${s}`]??{plant:[.1,0]};let q;
      if(!a.plant===!z.plant){
        const l=blend(a,z,k);if(a.plant) l.plant=[mix(a.plant[0],z.plant[0],k),mix(a.plant[1],z.plant[1],k)];
        q=this.#leg(s,l);
      }else{
        const p=this.#leg(s,a),r=this.#leg(s,z);
        q={thigh:slerp(p.thigh,r.thigh,k),shin:slerp(p.shin,r.shin,k),foot:slerp(p.foot,r.foot,k),heel:mix(p.heel,r.heel,k)};
      }
      this.#limb(`thigh_${s}`,`thighTwist_${s}`,unit(b.seg(`thigh_${s}`,`shin_${s}`)),q.thigh,.35);
      this.#limb(`shin_${s}`,`shinTwist_${s}`,unit(b.seg(`shin_${s}`,`foot_${s}`)),q.shin,.6);
      b.aim(`foot_${s}`,q.foot);b.local(`toe_${s}`,turn(X,-q.heel));
      this.legs[s]=q;
    }
  }

  // ---- arms --------------------------------------------------------------------------------------------------------
  #frame(name){const b=this.body;return name==='chest'?b.world('spine01'):name==='hips'?b.world('root'):name==='head'?b.world('head'):ONE;}
  /** What a hand wants, as world vectors: direction and reach from the shoulder, elbow, palm, fingers, and a point if it is held. */
  #goal(s,g){
    const b=this.body,S=b.pos(`upperarm_${s}`),sg=s==='L'?1:-1,spot=g.on?SPOTS[g.on.replace(/_(L|R)$/,'')]:null;
    let f=this.#frame(g.frame),point=null,dir,reach;
    const pole=(p)=>unit(spin(f,p));
    if(g.floor){
      const at=Array.isArray(g.floor)?[sg*g.floor[0],g.floor[1]]:this.under[s];
      const palm=g.palm??[0,-1,0],fingers=g.fingers??[0,0,1];
      point=[at[0],this.#wrist(s,palm,fingers)+(this.floorY??0),at[1]];
      return this.#to(point,S,{pole:pole(g.pole??[sg*.25,0,-1]),palm,fingers,point});
    }
    if(spot){
      const half=/_R$/.test(g.on)?-1:1,name=/^(clavicle|shin|thighTwist)$/.test(spot[0])?`${spot[0]}_${half>0?'L':'R'}`:spot[0];
      const at=[half*spot[1][0],spot[1][1],spot[1][2]];
      f=b.world(name);
      const palm=unit(spin(f,g.palm??[0,0,-1])),fingers=unit(spin(f,g.fingers??[-sg,0,0]));
      point=add(b.pos(name),spin(f,sub(add(add(at,g.off??[0,0,0]),this.#swell(add(at,g.off??[0,0,0]))),b.rest[name])));
      point=add(point,add(mul(fingers,-.075),mul(palm,-.022)));
      return this.#to(point,S,{pole:unit(spin(this.#frame(g.frame??'chest'),g.pole??[sg*.6,-.6,-.4])),palm,fingers,point});
    }
    if(g.upper){
      const a=b.length(`upperarm_${s}`,`forearm_${s}`),c=b.length(`forearm_${s}`,`hand_${s}`),E=add(S,mul(pole(g.upper),a)),T=add(E,mul(pole(g.fore),c));
      const v=sub(T,S);dir=unit(v);reach=len(v)/this.arm[s];
      const p=sub(E,S);return{dir,reach,pole:unit(plus(p,dir,-dot(p,dir))),palm:g.palm&&pole(g.palm),fingers:g.fingers&&pole(g.fingers),roll:g.roll??0};
    }
    dir=pole(g.aim);reach=g.reach??.985;
    return{dir,reach,pole:pole(g.pole??[sg*.25,-.3,-1]),palm:g.palm&&pole(g.palm),fingers:g.fingers&&pole(g.fingers),roll:g.roll??0};
  }
  /** How far the breath moves the skin next to a place on the resting body: a hand that lies there goes along. */
  #swell(at){
    const d=this.body.data,key=String(at);this.skins??={};
    if(!(key in this.skins)){let best=Infinity;for(let i=0;i<d.count*3;i+=3){const x=d.at[i]-at[0],y=d.at[i+1]-at[1],z=d.at[i+2]-at[2],far=x*x+y*y+z*z;if(far<best){best=far;this.skins[key]=i;}}}
    const i=this.skins[key];return mul([d.breathe[i],d.breathe[i+1],d.breathe[i+2]],this.body.breath*d.meta.breatheScale/127);
  }
  #to(point,S,rest){const v=sub(point,S);return{...rest,dir:unit(v),reach:len(v)/this.arm.L,roll:0};}
  /** Height of the wrist above the lowest skin of a hand laid in this direction. */
  #wrist(s,palm,fingers){
    const key=`${s}${palm}${fingers}`;this.wrists??={};
    if(key in this.wrists) return this.wrists[key];
    const b=this.body,i=b.limbs[`hand_${s}`],q=carry(i.dir,i.palm,fingers,palm),w=b.rest[`hand_${s}`],d=b.data;let low=0;
    for(const v of b.sets[`hand_${s}`]) low=Math.min(low,spin(q,sub([d.at[v*3],d.at[v*3+1],d.at[v*3+2]],w))[1]);
    return this.wrists[key]=-low;
  }
  /** The shoulder blade and the collar bone follow the upper arm (u, in the chest): degrees for both, up and forward. */
  #blade(s,u,own){
    const out=s==='L'?u[0]:-u[0],lift=deg(Math.acos(clamp(-u[1],-1,1))),above=soft(lift-30,12),level=glide(clamp((lift-25)/70));
    // from about 30 degrees a third of the lift: the collar bone rises to some 13, the blade turns the rest
    const rise=13*(1-Math.exp(-above/48)),turned=above/3-rise;
    // back when the arm goes out, up or behind; forward when it reaches to the front or across
    const high=Math.max(0,u[1]),fwd=18*Math.tanh((level*(12*Math.max(0,u[2])*(1-high)-13*out-15*high*high)-24*soft(-u[2]-.28,.06))/18);
    const up=own.up??0,ahead=own.fwd??0;
    return{clavicle:[up*.6+rise,ahead*.7+fwd*.8],shoulder:[up*.4+turned*.75,ahead*.3+fwd*.2]};
  }
  /**
   * Finds shoulder, elbow and wrist for a goal. The elbow goes to the side of `pole`, or is turned `swivel` degrees about the line
   * to the wrist, away from the way a resting arm would take there; with that angle two poses blend without a jump.
   */
  #solve(s,g,own,swivel){
    const b=this.body,sg=s==='L'?1:-1,chest=b.world('spine01'),toChest=inv(chest),at=b.pos('spine01');
    const names=[`clavicle_${s}`,`shoulder_${s}`,`upperarm_${s}`],off=names.map((n)=>b.offset[b.no[n]]);
    const a=b.length(names[2],`forearm_${s}`),c=b.length(`forearm_${s}`,`hand_${s}`),rU=unit(b.seg(names[2],`forearm_${s}`)),rH=unit(cross(rU,b.seg(`forearm_${s}`,`hand_${s}`))),rP=cross(rU,rH);
    const given=swivel!==undefined;let u=g.dir,back=0,r;
    for(let i=0;i<12;i++){
      const blade=this.#blade(s,spin(toChest,u),own),q=(k)=>qmul(turn(Z,sg*blade[k][0]),turn(Y,-sg*blade[k][1]));
      const qc=q('clavicle'),qs=q('shoulder'),wc=qmul(chest,qc),ws=qmul(wc,qs),S=add(add(add(at,spin(chest,off[0])),spin(wc,off[1])),spin(ws,off[2]));
      let n=g.dir,reach=g.reach;
      if(g.point||g.by){const v=add(g.point?sub(g.point,S):mul(n,reach*(a+c)),g.by??[0,0,0]);n=unit(v);reach=len(v)/(a+c);}
      const d=clamp(reach,.25,.9995)*(a+c),cosA=clamp((a*a+d*d-c*c)/(2*a*d),-1,1);
      const easy=spin(qmul(ws,between(rU,spin(inv(ws),n))),rP),side=cross(n,easy); // where the elbow would be without any roll
      if(!given) swivel=sg*deg(Math.atan2(dot(g.pole,side),dot(g.pole,easy)))+back;
      const k=rad(swivel*sg),pole=add(mul(easy,Math.cos(k)),mul(side,Math.sin(k)));
      const E=add(S,add(mul(n,a*cosA),mul(pole,a*Math.sqrt(1-cosA*cosA)))),T=add(S,mul(n,d)),hinge=unit(cross(pole,n)),q3=carry(rU,rH,sub(E,S),hinge);
      const last=u;u=unit(sub(E,S));r={qc,qs,E,T,n,reach,hinge,swivel,upper:q3};
      const still=len(sub(u,last))<1e-4;
      if(given&&still) break;
      if(given||i<1) continue;
      const tw=twistOf(qmul(inv(ws),q3),rU);let roll=sg*deg(2*Math.atan2(dot(tw,rU),tw[3]));roll-=360*Math.round(roll/360);
      // a straight arm gives way as far as it must; with a bent elbow that would carry the elbow far off, so only a little
      const most=20+160*glide(clamp((reach-.8)/.14)),next=clamp(back+within(roll-back)-roll,-most,most);
      if(Math.abs(next-back)<.02&&still) break;
      back=next;
    }
    return r;
  }
  /** World rotation of the hand. Neutral: straight wrist, thumb up, palm towards the middle; roll turns the palm down. */
  #hand(s,g,{hinge,E,T}){
    const sg=s==='L'?1:-1,f=unit(sub(T,E)),i=this.body.limbs[`hand_${s}`];
    return carry(i.dir,i.palm,g.fingers??f,g.palm??spin(turn(f,sg*(g.roll??0)),mul(hinge,sg)));
  }
  #arm(s,r,hand){
    const b=this.body,rU=b.seg(`upperarm_${s}`,`forearm_${s}`),rF=b.seg(`forearm_${s}`,`hand_${s}`),fore=carry(rF,unit(cross(rU,rF)),sub(r.T,r.E),r.hinge);
    b.local(`clavicle_${s}`,r.qc);b.local(`shoulder_${s}`,r.qs);
    this.#limb(`upperarm_${s}`,`upperarmTwist_${s}`,unit(rU),r.upper,.3);
    b.aim(`forearm_${s}`,fore);
    b.local(`forearmTwist_${s}`,slerp(ONE,twistOf(qmul(inv(fore),hand),unit(rF)),.55));
    b.aim(`hand_${s}`,hand);
  }
  #arms(A,B,k){
    this.reach={};
    for(const s of['L','R']){
      const down={aim:[s==='L'?.16:-.16,-1,.06],reach:.975},a=this.#goal(s,A[`arm_${s}`]??down),z=this.#goal(s,B[`arm_${s}`]??down);
      const more=this.add?.[`arm_${s}`];for(const g of more?[a,z]:[]){g.by=more.by;g.roll+=more.roll??0;}
      const own=[A,B].map((p)=>sum({...p[`girdle_${s}`]},this.add?.[`girdle_${s}`])),p=this.#solve(s,a,own[0]),q=A===B?p:this.#solve(s,z,own[1]);
      const g=a.point&&z.point?{point:mix3(a.point,z.point,k),dir:arc(p.n,q.n,k),by:more?.by}:{dir:arc(p.n,q.n,k),reach:mix(p.reach,q.reach,k)};
      const way=q.swivel-p.swivel;let r=A===B?p:this.#solve(s,g,blend(own[0],own[1],k),p.swivel+(way-360*Math.round(way/360))*k);
      g.roll=mix(a.roll,z.roll,k);
      for(const v of['palm','fingers']) if(a[v]&&z[v]) g[v]=arc(a[v],z[v],k);
      // hip and hand come together when somebody leans: the hand makes way, to the side where it was
      const keep=this.add?.keep?.[s];
      if(keep){
        const hand=this.#hand(s,g,r);let far=0,was=null;
        for(let i=0;i<5;i++){
          const gap=beside(this.body,s,plus(r.T,keep.way,far),hand).gap;
          if(gap>keep.gap-5e-4){if(was) far=was.far+(far-was.far)*(keep.gap-was.gap)/(gap-was.gap);break;}
          was={far,gap};far+=keep.gap-gap;
        }
        if(far) r=this.#solve(s,{point:plus(r.T,keep.way,far),dir:r.n,reach:r.reach},blend(own[0],own[1],k),r.swivel);
      }
      // a hand that has its own direction in one pose only is carried over by the solved hand of the other pose
      const mixed=!!a.palm!==!!z.palm||!!a.fingers!==!!z.fingers;
      this.#arm(s,r,mixed?slerp(this.#hand(s,a,p),this.#hand(s,z,q),k):this.#hand(s,g,r));
      this.reach[s]=r.reach;
    }
  }

  /** Puts the body where it is at time t. `wrong` shows the mistake instead. `add`: see the top of this file. */
  apply(t,{wrong=false,add=null}={}){
    this.add=add;
    const b=this.body,bad=wrong?this.data.wrong:null;
    let i=this.steps.findIndex((s)=>t<s.t1);if(i<0) i=this.steps.length-1;
    const to=this.steps[i],from=this.steps[Math.max(0,i-1)],raw=to.sec?clamp((t-to.t0)/to.sec):1,k=to.even?raw:glide(raw);
    const fix=(name)=>{
      const p=this.poses[name];if(!bad||![].concat(bad.at).includes(name)) return p;
      return merge(p,this.mirror?mirrorPose(bad.change):bad.change);
    };
    const A=fix(from.to),B=fix(to.to);
    this.#pose(A,B,k,to,raw,t);
    return{step:i,how:to.how??null,k:raw,breath:to.breath??null,reach:this.reach,A,B,ease:k};
  }
  #pose(A,B,k,step={},raw=1,t=0){
    const b=this.body,more=this.add,part=(n)=>sum(blend(A[n]??{},B[n]??{},k),more?.[n]),pel=part('pelvis');
    pel.at=add(mix3(A.pelvis?.at??[0,0,0],B.pelvis?.at??[0,0,0],k),more?.pelvis?.at??[0,0,0]);
    const e=glide(raw);
    b.breath=step.breath==='in'?e:step.breath==='out'?1-e:step.breath==='held'?0:.35+.35*Math.sin(t*1.5);
    if(more?.breath) b.breath=clamp(b.breath+more.breath,-.3,1.4);
    this.now={pelvis:pel,spine:part('spine'),neck:part('neck'),jaw:part('jaw')};
    this.#trunk(this.now);this.#legs(A,B,k);
    const elbow=/^elbow/.test(this.hold??'');
    if(elbow) this.#arms(A,B,k);
    if(this.pin){
      const p=b.pos(HOLD[this.hold]);
      b.move([this.pin[0]-p[0],(this.floorY??0)-b.lowest(this.hold),this.pin[1]-p[2]]);
      if(this.#feet(A,B)) this.#legs(A,B,k); // planted feet are found from where the hips are now
    }
    if(!elbow||A.arm_L?.floor||A.arm_R?.floor) this.#arms(A,B,k);
  }
  /** The air between a hand and the leg beside it, see beside(). */
  beside(s){return beside(this.body,s,this.body.pos(`hand_${s}`),this.body.world(`hand_${s}`));}
  /** One still pose from numbers, for the picture of the person's own posture. */
  still(pose){this.#pose(pose,pose,1);}
}
/** Numbers on top of numbers; places are added where they are used. */
function sum(a,b){if(b) for(const n of Object.keys(b)) if(typeof b[n]==='number') a[n]=(a[n]??0)+b[n];return a;}
function blend(a,b,k){const o={};for(const n of new Set([...Object.keys(a),...Object.keys(b)])){const x=a[n],y=b[n];if(typeof x==='number'||typeof y==='number') o[n]=mix(x??0,y??0,k);else o[n]=k<.5?x??y:y??x;}return o;}
