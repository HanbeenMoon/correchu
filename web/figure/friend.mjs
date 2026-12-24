// The figure notices whoever is there: its head follows a pointer that is near, a part that is touched answers, and being
// turned fast makes it dizzy. Only numbers in and numbers out, no page and no clock, so a test and a film get the same each time.
import{clamp,deg,inv,spin}from'./math.mjs';
import{ANSWERS,answerTo,beat}from'./answers.mjs';

const H=1/120; // one step of the springs, whatever the pictures do
const FAST=280; // degrees a second: nobody calm turns the head faster, not even between two fingers
/** A number on a spring: `hz` waves a second, `damp` 1 goes there without swinging past. */
const pull=(s,to,hz,damp)=>{const w=hz*2*Math.PI;s.v=clamp(s.v+(w*w*(to-s.x)-2*damp*w*s.v)*H,-FAST,FAST);s.x+=s.v*H;};
const flat=(o,put,name='')=>{for(const[k,v]of Object.entries(o)) if(typeof v==='number') put(name+k,v);else if(v) flat(v,put,`${name}${k}.`);};
/** How far a neck and the chest under it go to look at something, in degrees. */
const TURN={head:58,chest:14,up:26,down:30};
const MANY=4,WINDOW=3.2; // so many touches within so many seconds are enough
/** What a neck and a back can do altogether, the movement's own part included. A movement may go further by itself. */
const RANGE={'neck.twist':74,'neck.side':34,'neck.nod':[-42,46],'neck.bend':[-42,46],'spine.twist':48,'spine.side':24};
const PEEK=[1,2.1]; // when it looks once more after somebody who has gone, in seconds

export class Friend{
  constructor(){
    this.on=new Map(); // every number that is away from its place: 'neck.twist' -> {x,v}
    this.eyes={twist:{x:0,v:0},nod:{x:0,v:0},side:{x:0,v:0},chest:{x:0,v:0}};this.seen=null;this.gone=null;
    this.doing=[];this.clock=0;this.touched=[];this.deaf=0;
    this.speed=0;this.wound=0;this.slow={x:0,v:0};this.keep={}; // keep: how near a free hand may come to the leg beside it
    this.is={up:1,sit:0,trunk:1,lies:0,prone:0,free:1,seen:0,alone:false,grip:false,hold:null,limbs:{},bend:{},out:{},own:{}};
  }
  /**
   * What the body is doing now, from Move.apply. 0 … 1: up (upright), sit, lies (on the back), prone (face to the floor), trunk (how
   * much the trunk can answer), free (nothing but the feet carries it). alone: on one leg. grip: something is held between the knees.
   * limbs: arm 'free' | 'on' the body | 'floor' (carries, or leans on something); leg 'plant' | 'free' | 'kneel' (may lift its foot) | 'floor'.
   * bend: the knees in degrees. out: where a hand leaves the body to. own: what the movement does with neck and back.
   */
  fit(move,state){
    const b=move.body,p=(n)=>b.pos(n),d=move.data,long=(a,c)=>Math.hypot(a[0]-c[0],a[1]-c[1],a[2]-c[2])||1,has=(n)=>(d.things??[]).some((t)=>[].concat(t)[0]===n),floor=move.floorY??0;
    const up=clamp((p('neck01')[1]-p('root')[1])/long(p('neck01'),p('root'))),face=spin(b.world('spine01'),[0,0,1])[1];
    const stands=(s)=>[state.A,state.B].every((q)=>!q[`leg_${s}`]||!!q[`leg_${s}`].plant),pinned=(n)=>move.hold===n||move.planted.includes(n);
    const limbs={},bend={},out={},wall=has('wall');
    for(const s of['L','R']){
      const of=(k)=>state.A[`arm_${s}`]?.[k]??state.B[`arm_${s}`]?.[k],on=of('on');
      limbs[`arm_${s}`]=of('floor')||wall||pinned(`elbow_${s}`)||pinned(`hand_${s}`)||/^headBack/.test(on??'')?'floor':on?'on':'free';
      const hand=p(`hand_${s}`),c=p('spine03'),l=long(hand,c);out[s]=/^(thigh|knee)/.test(on??'')?[0,1,0]:[(hand[0]-c[0])/l,(hand[1]-c[1])/l,(hand[2]-c[2])/l];
      const hip=p(`thigh_${s}`),knee=p(`shin_${s}`),foot=p(`foot_${s}`),u=[hip,knee,foot],dot=[0,1,2].reduce((n,i)=>n+(u[1][i]-u[0][i])*(u[2][i]-u[1][i]),0);
      bend[s]=deg(Math.acos(clamp(dot/(long(hip,knee)*long(knee,foot)),-1,1)));
      const low=Math.min(knee[1],foot[1])-floor<.16;
      limbs[`leg_${s}`]=stands(s)?'plant':has('stool')&&up<.5?'floor':!low?'free':face<-.5&&!pinned(`knee_${s}`)&&bend[s]<120&&bend[s]>60?'kneel':'floor';
    }
    if(!this.on.size) for(const s of['L','R']){const near=limbs[`arm_${s}`]==='free'?move.beside(s):null;this.keep[s]=near&&{gap:Math.min(.004,near.gap),way:near.way};} // as near to its leg as it is now, or touching it
    const sit=up>.7&&((d.things??[]).includes('stool')||move.hold==='seat')?1:0,own=move.now??{},mine=this.pose??{},get=(k,n)=>(own[k]?.[n]??0)-(mine[k]?.[n]??0);
    this.is={up,sit,lies:clamp(face*3-1.2)*clamp((.6-up)*5),prone:clamp(-face*3-.6),trunk:wall?0:clamp((up-.6)/.25),free:up>.8&&!wall&&!move.hold?1:0,seen:0,
      alone:!sit&&(limbs.leg_L==='plant')!==(limbs.leg_R==='plant'),grip:!!sit&&has('towel'),hold:move.hold,limbs,bend,out,
      own:{twist:get('neck','twist'),nod:get('neck','bend')+get('neck','nod'),side:get('neck','side'),chest:get('spine','twist'),lean:get('spine','side')}};
  }
  /** Somebody's pointer: a point in the world the eyes go to, or null. near: 0 … 1. */
  look(move,point,near=1){
    if(!point||near<=0){
      if(this.seen&&this.clock-this.seen.since>1.2) this.gone={yaw:this.seen.yaw,near:this.seen.near,t:0};
      this.seen=null;return;
    }
    const b=move.body,h=b.pos('head'),d=spin(inv(b.world('spine01')),[point[0]-h[0],point[1]-h[1]-.06,point[2]-h[2]]);
    let yaw=deg(Math.atan2(d[0],d[2]))+this.eyes.chest.x;const was=this.seen?.yaw??0;
    if(Math.abs(yaw)>150&&Math.sign(yaw)!==Math.sign(was)&&was) yaw=Math.sign(was)*179; // somebody right behind: it goes on looking over the same shoulder
    this.seen={yaw,pitch:deg(Math.atan2(d[1],Math.hypot(d[0],d[2]))),near,since:this.seen?.since??this.clock};this.gone=null;
  }
  /** A touch. part: a region of the body file ('shoulder', 'knee' …), side: 'L', 'R' or null for the middle. Returns the name of the answer, or null. */
  touch(part,side=null){
    if(this.clock<this.deaf) return null;
    this.touched=this.touched.filter((t)=>this.clock-t<WINDOW);this.touched.push(this.clock);
    let name=answerTo(part,side,this.is);if(!name) return null;
    if(this.touched.length>=MANY){name='enough';this.touched=[];this.deaf=this.clock+1.4;this.doing=[];}
    return this.do(name,side);
  }
  /** Starts an answer by its name. One at a time: what was going on fades out under it. */
  do(name,side=null){
    const a=ANSWERS[name];if(!a) return null;
    this.doing=this.doing.filter((d)=>d.name!==name||d.side!==side);for(const d of this.doing) d.over=true;this.doing.push({name,side,t:0,a,part:1});return name;
  }
  /** It is being turned by hand, in degrees a second. 0 when nobody turns it. */
  turned(speed){this.speed=speed;}
  get busy(){return this.doing.length>0;}
  /** Whether anything moves or is about to. */
  get still(){return !this.doing.length&&!this.seen&&!this.gone&&!this.on.size&&!this.wound&&Math.abs(this.slow.x)<.004&&Object.values(this.eyes).every((s)=>!s.x);}
  /** How fast the movement itself goes on meanwhile: it nearly waits while the body answers. */
  get pace(){return 1-clamp(this.slow.x)*.85;}
  /** What Move.apply puts on top, or null. */
  get pose(){
    const out={},put=(name,x)=>{const k=name.split('.');let o=out;for(let i=0;i<k.length-1;i++) o=o[k[i]]??=(k[i+1]==='0'||k[i+1]==='1'||k[i+1]==='2'?[0,0,0]:{});const l=k.at(-1);o[l]=(o[l]??0)+x;};
    for(const[n,s]of this.on) if(n!=='away') put(n,/^leg.*by\.1$/.test(n)?Math.max(0,s.x):s.x); // a foot comes down to the floor, not into it
    const e=this.eyes;if(e.twist.x) put('neck.twist',e.twist.x);if(e.nod.x) put('neck.nod',e.nod.x);if(e.side.x) put('neck.side',e.side.x);if(e.chest.x) put('spine.twist',e.chest.x);
    const o=this.is.own,keep=(part,name,has,more=0)=>{const a=out[part];if(!a||a[name]===undefined) return;const r=RANGE[`${part}.${name}`],[lo,hi]=Array.isArray(r)?r:[-r,r],all=(has??0)+more;a[name]=clamp(a[name],Math.min(0,lo-all),Math.max(0,hi-all));};
    keep('neck','twist',o.twist);keep('neck','side',o.side);keep('neck','bend',o.nod);keep('neck','nod',o.nod,out.neck?.bend??0);keep('spine','twist',o.chest);keep('spine','side',o.lean);
    if(!Object.keys(out).length) return null;
    if(this.on.size) out.keep=this.keep;
    return out;
  }
  /** However long the pause since the last picture was, the time in it is lived through; more than a second of it nobody has seen. */
  step(dt){if(!(dt>0)) return;const left=Math.min(dt,1)+(this.rest??0),n=Math.floor(left/H+1e-6);this.rest=left-n*H;for(let i=0;i<n;i++) this.#step();}
  #step(){
    this.clock+=H;const want=new Map(),is=this.is;is.seen=this.seen?.near??0;
    // being turned: more than one and a half times round without a rest
    this.wound+=this.speed*H;this.wound*=Math.exp(-H/1.1);if(Math.abs(this.wound)<1&&!this.speed) this.wound=0;
    if(Math.abs(this.wound)>360&&Math.abs(this.speed)<140&&this.is.up>.7){this.do('dizzy',this.wound>0?'L':'R');this.wound=0;}
    for(const d of this.doing){d.t+=H;if(d.over) d.part-=H/.22;if(d.t<d.a.long&&d.part>0) flat(d.a.act(d.t,d.side==='R'?-1:d.side==='L'?1:0,this.is),(n,x)=>want.set(n,(want.get(n)??0)+x*d.part*(/^(spine|pelvis|girdle)/.test(n)?is.trunk:1)));}
    this.doing=this.doing.filter((d)=>d.t<d.a.long&&d.part>0);
    for(const n of want.keys()) if(!this.on.has(n)) this.on.set(n,{x:0,v:0});
    for(const[n,s]of this.on){pull(s,want.get(n)??0,5.2,n.startsWith('leg')?1:.78);if(!want.has(n)&&Math.abs(s.x)<(n.includes('.by.')||n.includes('.at.')?.0002:.02)&&Math.abs(s.v)<(n.includes('.by.')||n.includes('.at.')?.002:.2)) this.on.delete(n);}
    // the head goes first, the chest follows later and less. It takes a moment to notice somebody
    let s=this.seen;const e=this.eyes,o=is.own,gone=this.gone;
    if(gone){gone.t+=H;s={yaw:gone.yaw,pitch:-6,near:.5*gone.near*beat(gone.t-PEEK[0],.35,.2,.55)};if(gone.t>PEEK[1]) this.gone=null;}
    const k=s&&!(this.seen&&this.clock-s.since<.09)?s.near*clamp(is.up*1.6-.5,.85,1)*(1-clamp(this.on.get('away')?.x??0))*(1-clamp(Math.abs(o.nod??0)/70-.25,0,.6)):0;
    const all=s?clamp(s.yaw,-TURN.head-TURN.chest,TURN.head+TURN.chest):0,chest=clamp(all*.22,-TURN.chest,TURN.chest)*k*is.trunk,twist=clamp(all*k-chest-(o.twist??0)*k,-TURN.head,TURN.head);
    const nod=s&&k?clamp((-s.pitch-(o.nod??0))*.8,-TURN.up,is.trunk>.5?TURN.down:0)*k*Math.max(is.trunk,is.prone):0;
    pull(e.twist,twist,1.5,1);pull(e.nod,nod,1.4,1);pull(e.side,-twist*.07*is.trunk,1,1);pull(e.chest,chest,.8,1);
    if(!s) for(const x of Object.values(e)) if(Math.abs(x.x)<.03&&Math.abs(x.v)<.1) x.x=x.v=0;
    pull(this.slow,this.doing.some((d)=>d.t<(d.a.wait??d.a.long))?1:0,1.6,1);
  }
}
