// The figure notices whoever is there: its head follows a pointer that is near, a part that is touched answers, and being
// turned fast makes it dizzy. Only numbers in and numbers out, no page and no clock, so a test and a film get the same each time.
import{clamp,deg,inv,spin}from'./math.mjs';
import{ANSWERS,answerTo}from'./answers.mjs';

const H=1/120; // one step of the springs, whatever the pictures do
/** A number on a spring: `hz` waves a second, `damp` 1 goes there without swinging past. */
const pull=(s,to,hz,damp)=>{const w=hz*2*Math.PI;s.v+=(w*w*(to-s.x)-2*damp*w*s.v)*H;s.x+=s.v*H;};
const flat=(o,put,name='')=>{for(const[k,v]of Object.entries(o)) if(typeof v==='number') put(name+k,v);else if(v) flat(v,put,`${name}${k}.`);};
/** How far a neck and the chest under it go to look at something, in degrees. */
const TURN={head:58,chest:14,up:26,down:30};
const MANY=4,WINDOW=3.2; // so many touches within so many seconds are enough

export class Friend{
  constructor(){
    this.on=new Map(); // every number that is away from its place: 'neck.twist' -> {x,v}
    this.eyes={twist:{x:0,v:0},nod:{x:0,v:0},chest:{x:0,v:0}};this.seen=null;
    this.doing=[];this.clock=0;this.touched=[];this.deaf=0;
    this.speed=0;this.wound=0;this.slow={x:0,v:0};
    this.is={up:1,sit:0,limbs:{},own:{twist:0,nod:0}};
  }
  /** What the body is doing now, from Move.apply: how upright it is, whether it sits, and what each limb is busy with. */
  fit(move,state){
    const b=move.body,p=(n)=>b.pos(n),long=(a,c)=>Math.hypot(a[0]-c[0],a[1]-c[1],a[2]-c[2])||1;
    const up=clamp((p('neck01')[1]-p('root')[1])/long(p('neck01'),p('root'))),sit=clamp(1-(p('thigh_L')[1]+p('thigh_R')[1]-p('shin_L')[1]-p('shin_R')[1])/.7);
    const busy=(n,kinds)=>{for(const k of kinds) if(state.A[n]?.[k]||state.B[n]?.[k]) return k;return null;},limbs={};
    for(const s of['L','R']){limbs[`arm_${s}`]=busy(`arm_${s}`,['floor','on'])??'free';limbs[`leg_${s}`]=!state.A[`leg_${s}`]||!state.B[`leg_${s}`]?'plant':busy(`leg_${s}`,['plant'])??'free';}
    const own=move.now?.neck??{},mine=this.pose?.neck??{};
    this.is={up,sit:up>.7?sit:0,limbs,hold:move.hold,own:{twist:(own.twist??0)-(mine.twist??0),nod:(own.bend??0)+(own.nod??0)-(mine.nod??0)-(mine.bend??0)}};
  }
  /** Somebody's pointer: a point in the world the eyes go to, or null. near: 0 … 1. */
  look(move,point,near=1){
    if(!point||near<=0){this.seen=null;return;}
    const b=move.body,h=b.pos('head'),d=spin(inv(b.world('spine01')),[point[0]-h[0],point[1]-h[1]-.06,point[2]-h[2]]);
    let yaw=deg(Math.atan2(d[0],d[2]));const was=this.seen?.yaw??0;
    if(Math.abs(yaw)>150&&Math.sign(yaw)!==Math.sign(was)&&was) yaw=Math.sign(was)*179; // somebody right behind: it goes on looking over the same shoulder
    this.seen={yaw,pitch:deg(Math.atan2(d[1],Math.hypot(d[0],d[2]))),near};
  }
  /** A touch. part: a region of the body file ('shoulder', 'knee' …), side: 'L', 'R' or null for the middle. Returns the name of the answer, or null. */
  touch(part,side=null){
    if(this.clock<this.deaf) return null;
    this.touched=this.touched.filter((t)=>this.clock-t<WINDOW);this.touched.push(this.clock);
    let name=answerTo(part,side,this.is);if(!name) return null;
    if(this.touched.length>=MANY){name='enough';this.touched=[];this.deaf=this.clock+1.4;this.doing=[];}
    return this.do(name,side);
  }
  /** Starts an answer by its name. */
  do(name,side=null){
    const a=ANSWERS[name];if(!a) return null;
    this.doing=this.doing.filter((d)=>d.name!==name||d.side!==side);this.doing.push({name,side,t:0,a});return name;
  }
  /** It is being turned by hand, in degrees a second. 0 when nobody turns it. */
  turned(speed){this.speed=speed;}
  get busy(){return this.doing.length>0;}
  /** Whether anything moves or is about to. */
  get still(){return !this.doing.length&&!this.seen&&!this.on.size&&!this.wound&&Math.abs(this.slow.x)<.004&&Object.values(this.eyes).every((s)=>!s.x);}
  /** How fast the movement itself goes on meanwhile: it nearly waits while the body answers. */
  get pace(){return 1-clamp(this.slow.x)*.85;}
  /** What Move.apply puts on top, or null. */
  get pose(){
    const out={},put=(name,x)=>{const k=name.split('.');let o=out;for(let i=0;i<k.length-1;i++) o=o[k[i]]??=(k[i+1]==='0'||k[i+1]==='1'||k[i+1]==='2'?[0,0,0]:{});const l=k.at(-1);o[l]=(o[l]??0)+x;};
    for(const[n,s]of this.on) put(n,s.x);
    const e=this.eyes;if(e.twist.x) put('neck.twist',e.twist.x);if(e.nod.x) put('neck.nod',e.nod.x);if(e.chest.x) put('spine.twist',e.chest.x);
    return Object.keys(out).length?out:null;
  }
  step(dt){for(let left=Math.min(dt,.1)+(this.rest??0);;left-=H){if(left<H){this.rest=left;break;}this.#step();}}
  #step(){
    this.clock+=H;const want=new Map();
    // being turned: more than one and a half times round without a rest
    this.wound+=this.speed*H;this.wound*=Math.exp(-H/1.1);if(Math.abs(this.wound)<1&&!this.speed) this.wound=0;
    if(Math.abs(this.wound)>420&&Math.abs(this.speed)<140&&this.is.up>.7){this.do('dizzy',this.wound>0?'L':'R');this.wound=0;}
    for(const d of this.doing){d.t+=H;if(d.t<d.a.long) flat(d.a.act(d.t,d.side==='R'?-1:d.side==='L'?1:0,this.is),(n,x)=>want.set(n,(want.get(n)??0)+x));}
    this.doing=this.doing.filter((d)=>d.t<d.a.long);
    for(const n of want.keys()) if(!this.on.has(n)) this.on.set(n,{x:0,v:0});
    for(const[n,s]of this.on){pull(s,want.get(n)??0,5.2,.78);if(!want.has(n)&&Math.abs(s.x)<(n.includes('.by.')||n.includes('.at.')?.0002:.02)&&Math.abs(s.v)<(n.includes('.by.')||n.includes('.at.')?.002:.2)) this.on.delete(n);}
    // the head goes first, the chest follows later and less; a body that lies only turns its head
    const s=this.seen,e=this.eyes,k=s?s.near*clamp(this.is.up*1.6-.5,.35,1):0,far=s?clamp(s.yaw,-TURN.head-TURN.chest,TURN.head+TURN.chest):0;
    const chest=this.is.up>.6?clamp(far*.22,-TURN.chest,TURN.chest)*k:0,twist=clamp((far*k-chest)-this.is.own.twist*k,-TURN.head,TURN.head),nod=this.is.up>.6&&s?clamp(-s.pitch,-TURN.up,TURN.down)*k*.8:0;
    pull(e.twist,s?twist:0,1.5,1);pull(e.nod,nod,1.4,1);pull(e.chest,chest,.8,1);
    if(!s) for(const x of Object.values(e)) if(Math.abs(x.x)<.03&&Math.abs(x.v)<.1) x.x=x.v=0;
    pull(this.slow,this.doing.length?1:0,1.6,1);
  }
}
