// What stands around the figure: mat, stool, roller, band, wall. Named in a movement as things:['mat','stool'].
// A phone stands beside: ['phone',{at:[x,y,z],face:90}], or is held to the body: ['phone',{on:'low_back'}], and goes with it.
import{add,sub,mul,plus,cross,rad,spin,unit}from'./math.mjs';
import{place,along}from'./shapes.mjs';

/** Where a phone is held: the joint, the height on the resting body, back or front, lying across or upright. */
const HELD={back:['spine01',1.29,-1,true],low_back:['spine04',1.035,-1,true],pelvis_flat:['root',.965,-1,true],sacrum:['root',.955,-1,false],sternum:['spine01',1.235,1,false],head:['head',1.625,1,false]};

export function things(move){
  const names=move.data.things??[],fixed=[],shade=[],points=[],bands=[],phones=[];let spot=1.5,floor=0;
  const solid=(kind,size,m,color,alpha)=>fixed.push({kind,size,m,color,alpha});
  const box3=(c,s)=>{for(const x of[-1,1]) for(const y of[-1,1]) for(const z of[-1,1]) points.push([c[0]+x*s[0]/2,c[1]+y*s[1]/2,c[2]+z*s[2]/2]);};
  /** Skin on the middle line of the resting body: the point furthest out at a height. */
  const skin=(y,out)=>{let best=null;const d=move.body.data.at;for(let i=0;i<d.length;i+=3) if(Math.abs(d[i])<.03&&Math.abs(d[i+1]-y)<.012&&(!best||d[i+2]*out>best[2]*out)) best=[0,d[i+1],d[i+2]];return best;};
  const phone=(c,x,y,z,glass='bone',k=1)=>[{kind:'box',size:[.076,.158,.009,.0044,14],m:place(c,...[x,y,z].map((v)=>mul(v,k))),color:'ink'},{kind:'box',size:[.069,.150,.002,.001],m:place(plus(c,z,.0042*k),...[x,y,z].map((v)=>mul(v,k))),color:glass},{kind:'box',size:[.032,.034,.004,.0019],m:place(add(plus(c,z,-.0055*k),add(mul(x,.017*k),mul(y,.056*k))),...[x,y,z].map((v)=>mul(v,k))),color:'ink'}];
  move.apply(0);
  const b=move.body,side=move.mirror?-1:1;
  for(const item of names){
    const[name,o={}]=[].concat(item);
    if(name==='mat'){
      const w=o.long==='x'?1.72:.64,d=o.long==='x'?.64:1.72,at=o.at??[0,0];
      solid('box',[w,.012,d,.006],place([side*at[0],-.006,at[1]]),'mat');floor=-.012;box3([side*at[0],-.006,at[1]],[w,.01,d]);spot=1.7;
    }
    if(name==='stool'){
      const c=b.centre(b.sets.seat),z=o.z??c[2]+.10,y=o.y??move.seatY,x=side*(o.x??0);
      solid('box',[.40,.036,.34,.016],place([x,y-.018,z]),'wood');box3([x,y-.02,z],[.4,.04,.34]);
      for(const i of[-1,1]) for(const j of[-1,1]){const top=[x+i*.155,y-.03,z+j*.125],foot=[x+i*.18,0,z+j*.15];solid('rod',[.011,1,.003],along(foot,top),'ink');shade.push([...foot,.014,...top,.014]);}
      shade.push([x-.13,y-.02,z-.07,.075,x+.13,y-.02,z-.07,.075],[x-.13,y-.02,z+.07,.075,x+.13,y-.02,z+.07,.075]);
    }
    if(name==='roller'){
      const c=o.at??[0,.075,0];solid('rod',[.072,o.long??.60,.012],place([c[0],c[1],c[2]],[0,1,0],[1,0,0],[0,0,-1]),'ink');shade.push([c[0]-.22,c[1],c[2],.07,c[0]+.22,c[1],c[2],.07]);
    }
    if(name==='towel'){const c=[side*o.at[0],o.at[1],o.at[2]];solid('box',o.size??[.24,.03,.18,.014],place(c),'wood');}
    if(name==='cushion'){const c=[side*o.at[0],o.at[1],o.at[2]];solid('box',o.size??[.30,.045,.30,.02],place(c),'wood');}
    if(name==='post'){const c=o.at;solid('box',[.05,1.5,.09,.006],place([c[0],.75,c[1]]),'wood');box3([c[0],.75,c[1]],[.05,1.5,.09]);}
    if(name==='wall'){const z=o.z??-.16;solid('box',[1.3,1.95,.02,.004],place([0,.975,z-.01]),'wood',.75);}
    if(name==='band') bands.push(o);
    if(name==='phone'&&o.at){
      const c=[side*o.at[0],o.at[1],o.at[2]],a=rad(side*(o.face??90)),z=[Math.sin(a),0,Math.cos(a)],foot=[c[0],0,c[2]],low=[c[0],c[1]-.115,c[2]];
      fixed.push(...phone(c,cross([0,1,0],z),[0,1,0],z,'bone',1.5));
      solid('rod',[.010,1,.003],along(foot,low),'ink');solid('rod',[.115,.016,.006],place([c[0],.008,c[2]]),'ink');
      shade.push([...foot,.012,...low,.012],[c[0]-.05,.0,c[2],.06,c[0]+.05,.0,c[2],.06],[...low,.03,c[0],c[1]+.05,c[2],.03]);box3([c[0],c[1]/2+.04,c[2]],[.2,c[1]+.08,.2]);
    }
    if(name==='phone'&&/^hand_/.test(o.on)) phones.push(()=>{
      const l=b.limbs[o.on],q=b.world(o.on),y=spin(q,l.dir),z=spin(q,l.palm);
      return phone(add(b.pos(o.on),add(mul(y,.135),mul(z,.030))),cross(y,z),y,z,'bone',1.15);
    });
    else if(name==='phone'&&o.on){
      const[joint,h,out,flat]=HELD[o.on],p=skin(h,out),t=unit(sub(skin(h+.05,out),skin(h-.05,out))),x=[out,0,0],z=cross(x,t),at=sub(plus(p,z,.013),b.rest[joint]);
      phones.push(()=>{const q=b.world(joint),v=(n)=>spin(q,n);return phone(add(b.pos(joint),v(at)),...(flat?[v(t),v(mul(x,-1)),v(z)]:[v(x),v(t),v(z)]),'hot',1.2);});
    }
  }
  const hand=(s)=>{const l=b.limbs[`hand_${s}`];return add(b.pos(`hand_${s}`),spin(b.world(`hand_${s}`),add(mul(l.dir,.075),mul(l.palm,.022))));};
  const spots={hand_L:()=>hand('L'),hand_R:()=>hand('R'),
    foot_L:()=>add(b.pos('toe_L'),spin(b.world('foot_L'),[.02,-.01,.02])),foot_R:()=>add(b.pos('toe_R'),spin(b.world('foot_R'),[-.02,-.01,.02]))};
  return{points,at(){
    const solids=[...fixed,...phones.flatMap((f)=>f())];
    for(const o of bands) for(const[p,q]of o.ties){
      const A=Array.isArray(p)?p:spots[p](),B=Array.isArray(q)?q:spots[q]();
      solids.push({kind:'rod',size:[.007,1,.002],m:along(A,B),color:'hot'});
    }
    return{solids,shade,spot,floor};
  }};
}
