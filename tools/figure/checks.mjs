// Is a movement possible and honest? Runs without a screen: node tools/figure/checks.mjs [id …]
import{readFileSync}from'node:fs';
import{fileURLToPath}from'node:url';
import{readBody,Body}from'../../web/figure/body.mjs';
import{Move}from'../../web/figure/pose.mjs';
import{MOVES,BASES}from'../../web/figure/moves/index.mjs';
import{add,sub,mul,dot,cross,unit,len,dist,deg,spin,inv,qmul,twistOf,clamp}from'../../web/figure/math.mjs';

let data=null;
export const bodyData=()=>{if(!data){const f=readFileSync(new URL('../../web/figure/body.bin',import.meta.url));data=readBody(f.buffer.slice(f.byteOffset,f.byteOffset+f.length));}return data;};
export const makeMove=(id,o={})=>new Move(new Body(bodyData()),typeof id==='string'?MOVES[id]:id,{bases:BASES,...o});

// share of body weight, set at the middle of each segment (rounded from de Leva 1996)
const MASS=[['root','spine03',.26],['spine03','neck01',.175],['neck01','head',.069]];
for(const s of['L','R']) MASS.push([`upperarm_${s}`,`forearm_${s}`,.027],[`forearm_${s}`,`hand_${s}`,.022],[`thigh_${s}`,`shin_${s}`,.144],[`shin_${s}`,`foot_${s}`,.044],[`foot_${s}`,`toe_${s}`,.014]);
const hull=(pts)=>{
  pts=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const x=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const half=(l)=>{const h=[];for(const p of l){while(h.length>1&&x(h.at(-2),h.at(-1),p)<=0) h.pop();h.push(p);}h.pop();return h;};
  return half(pts).concat(half(pts.reverse()));
};
const inside=(h,p)=>Math.min(...h.map((a,i)=>{const b=h[(i+1)%h.length],dx=b[0]-a[0],dz=b[1]-a[1];return(dx*(p[1]-a[1])-dz*(p[0]-a[0]))/Math.hypot(dx,dz);}));
const TRUNK=/^(spine|root|thigh)/,ARM=/^(forearm|hand)/;

/** How deep (cm) forearms and hands sink into the trunk or the thighs. */
export function sunk(b){
  const x=b.data.index,P=Array.from({length:b.data.count},(_,i)=>b.vertex(i)),N=P.map(()=>[0,0,0]);
  for(let k=0;k<x.length;k+=3){const n=cross(sub(P[x[k+1]],P[x[k]]),sub(P[x[k+2]],P[x[k]]));for(const i of[x[k],x[k+1],x[k+2]]) N[i]=add(N[i],n);}
  const trunk=[];b.boneOf.forEach((n,i)=>{if(TRUNK.test(n)) trunk.push(i);});let worst=0;
  b.boneOf.forEach((n,i)=>{if(!ARM.test(n)||i%3) return;let best=.06,q=-1;for(const j of trunk){const d=dist(P[i],P[j]);if(d<best){best=d;q=j;}}if(q>=0) worst=Math.max(worst,-dot(sub(P[i],P[q]),unit(N[q]))*100);});
  return worst;
}

/** Gap (cm) between a hand and the skin it should lie on; below zero the hand is in the skin a little. */
export function hover(b,s){
  const at=b.sets[`hand_${s}`].filter((i)=>i%3===0).map((i)=>b.vertex(i)),mine=new RegExp(`^(forearm|hand)|^upperarm.*_${s}$`);let best=Infinity;
  b.boneOf.forEach((n,i)=>{if(mine.test(n)) return;const p=b.vertex(i);for(const q of at) best=Math.min(best,dist(p,q));});
  return best*100;
}
/** How far an upper arm is turned about itself against the way it rests, + = inward. */
export function roll(b,s){
  const axis=unit(b.seg(`upperarm_${s}`,`forearm_${s}`)),t=twistOf(qmul(inv(b.world(`shoulder_${s}`)),b.world(`upperarmTwist_${s}`)),axis),d=deg(2*Math.atan2(dot(t,axis),t[3]));
  return(s==='L'?1:-1)*(d-360*Math.round(d/360));
}

export function check(move,{fps=10,deep=true}={}){
  const b=move.body,n=b.data.count,r={frames:0,low:0,lowBone:'',drift:{},reach:0,elbow:[180,0],knee:[180,0],hip:[180,-90],wrist:0,bend:0,balance:Infinity,sunk:0,roll:[90,-90],hover:0,fail:[]};
  const seat=(move.data.things??[]).some((t)=>[].concat(t)[0]==='stool');let start=null,touch=null;
  const cover=(k,x)=>{r[k][0]=Math.min(r[k][0],x);r[k][1]=Math.max(r[k][1],x);};
  for(let f=0;f<=Math.round(move.duration*fps);f++){
    move.apply(f/fps);r.frames++;
    const on=[];
    for(let i=0;i<n;i+=2){const p=b.vertex(i);if(p[1]*100<r.low){r.low=p[1]*100;r.lowBone=b.boneOf[i];}if(p[1]<.025) on.push([p[0],p[2]]);}
    if(seat) for(const i of b.sets.seat){const p=b.vertex(i);if(p[1]<move.seatY+.05) on.push([p[0],p[2]]);}
    for(const x of move.data.rest??[]) on.push(...x.map((p)=>[p[0],p[1]]));
    if(!start){
      touch=Object.fromEntries(move.planted.map((s)=>{const y=b.lowest(s);return[s,b.sets[s].filter((i)=>b.vertex(i)[1]<y+.012)];}));
      start=Object.fromEntries(move.planted.map((s)=>[s,b.centre(touch[s])]));
    }
    for(const s of move.planted) r.drift[s]=Math.max(r.drift[s]??0,dist(b.centre(touch[s]),start[s])*100);
    for(const s of['L','R']){
      r.reach=Math.max(r.reach,move.reach[s]);cover('roll',roll(b,s));
      const angle=(a,c,d)=>deg(Math.acos(clamp(dot(unit(sub(b.pos(c),b.pos(a))),unit(sub(b.pos(d),b.pos(c)))),-1,1)));
      cover('elbow',angle(`upperarm_${s}`,`forearm_${s}`,`hand_${s}`));cover('knee',angle(`thigh_${s}`,`shin_${s}`,`foot_${s}`));
      const t=spin(inv(b.world('root')),unit(sub(b.pos(`shin_${s}`),b.pos(`thigh_${s}`))));cover('hip',deg(Math.atan2(t[2],-t[1])));
      const rel=qmul(inv(b.world(`forearmTwist_${s}`)),b.world(`hand_${s}`)),axis=unit(b.seg(`forearm_${s}`,`hand_${s}`)),d=unit(b.limbs[`hand_${s}`].dir);
      r.wrist=Math.max(r.wrist,deg(Math.acos(clamp(dot(spin(rel,d),axis),-1,1))));
      r.twist=Math.max(r.twist??0,Math.abs(deg(2*Math.atan2(len(twistOf(qmul(inv(b.world(`forearm_${s}`)),b.world(`hand_${s}`)),axis).slice(0,3)),Math.abs(twistOf(qmul(inv(b.world(`forearm_${s}`)),b.world(`hand_${s}`)),axis)[3])))));
    }
    let c=[0,0,0],m=0;for(const[p,q,w]of MASS){c=add(c,mul(add(b.pos(p),b.pos(q)),w/2));m+=w;}
    if(on.length>2) r.balance=Math.min(r.balance,inside(hull(on),[c[0]/m,c[2]/m])*100);
  }
  if(deep) for(const s of move.steps){
    move.apply(s.t1);r.sunk=Math.max(r.sunk,sunk(b));
    for(const h of['L','R']) if(move.poses[s.to][`arm_${h}`]?.on) r.hover=Math.max(r.hover,hover(b,h));
  }
  const bad=(when,why)=>{if(when) r.fail.push(why);},one=(x)=>Math.round(x*10)/10;
  bad(r.low<-1.5,`${r.lowBone} is ${one(-r.low)} cm under the floor`);
  for(const[s,d]of Object.entries(r.drift)) bad(d>1.2,`${s} slides ${one(d)} cm`);
  bad(r.reach>1.004,`arm is ${one(r.reach*100)}% of its length`);bad(r.elbow[1]>152,'elbow bends too far');bad(r.knee[1]>158,'knee bends too far');
  bad(r.hip[1]>132||r.hip[0]<-32,`hip goes to ${r.hip.map(Math.round)}`);bad(r.wrist>92,`wrist bends ${Math.round(r.wrist)}`);bad(r.twist>115,`forearm turns ${Math.round(r.twist)}`);
  bad(r.balance<0,`falls over by ${one(-r.balance)} cm`);bad(r.sunk>2.4,`hand sinks ${one(r.sunk)} cm into the body`);
  bad(r.roll[0]<-110||r.roll[1]>95,`upper arm turns ${r.roll.map(Math.round)} about itself`);bad(r.hover>.9,`hand hovers ${one(r.hover)} cm over the skin`);
  return r;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const ids=process.argv.slice(2).length?process.argv.slice(2):Object.keys(MOVES);let bad=0;
  for(const id of ids){
    const m=makeMove(id),r=check(m),x=(v)=>Array.isArray(v)?v.map(Math.round).join('..'):Math.round(v*10)/10;
    console.log(`${r.fail.length?'BAD ':'ok  '}${id.padEnd(18)} low ${x(r.low)} ${r.lowBone} | reach ${x(r.reach*100)}% | elbow ${x(r.elbow)} knee ${x(r.knee)} hip ${x(r.hip)} wrist ${x(r.wrist)} twist ${x(r.twist)} | balance ${x(r.balance)} | sunk ${x(r.sunk)} hover ${x(r.hover)} roll ${x(r.roll)} | drift ${Object.entries(r.drift).map(([k,v])=>`${k} ${x(v)}`).join(', ')||'-'}`);
    for(const f of r.fail) console.log(`       ${f}`);bad+=r.fail.length;
  }
  process.exitCode=bad?1:0;
}
