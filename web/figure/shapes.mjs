// Simple solids for the things around the figure, and the capsules that stand for the body when shade is computed.
import{add,sub,mul,plus,dot,cross,len,unit,spin,mix3}from'./math.mjs';

/** Box with round edges, centred on the origin. */
export function box(w,h,d,r=.01,n=10){
  const at=[],normal=[],index=[],half=[w/2,h/2,d/2];r=Math.min(r,...half);
  for(const[a,b,c,s]of[[0,1,2,1],[0,1,2,-1],[1,2,0,1],[1,2,0,-1],[2,0,1,1],[2,0,1,-1]]){
    const start=at.length/3;
    for(let i=0;i<=n;i++) for(let j=0;j<=n;j++){
      const p=[0,0,0],edge=(k,m)=>{const u=k/n*2-1,f=1-r/half[m];return Math.abs(u)<.8?u/.8*f*half[m]:Math.sign(u)*half[m]*(f+(Math.abs(u)-.8)/.2*(1-f));};
      p[a]=edge(i,a);p[b]=edge(j,b);p[c]=s*half[c];
      const q=p.map((x,m)=>Math.max(-half[m]+r,Math.min(half[m]-r,x))),v=unit(sub(p,q)),o=plus(q,v,r);
      at.push(...o);normal.push(...v);
    }
    for(let i=0;i<n;i++) for(let j=0;j<n;j++){const k=start+i*(n+1)+j,q=s>0?[k,k+n+1,k+1,k+1,k+n+1,k+n+2]:[k,k+1,k+n+1,k+1,k+n+2,k+n+1];index.push(...q);}
  }
  return{at,normal,index};
}
/** Cylinder along Y with softly turned ends. */
export function rod(r,h,soft=.006,n=40){
  const at=[],normal=[],index=[],rings=[];soft=Math.min(soft,r*.9,h/2);
  rings.push([0,-h/2,0,-1]);
  for(let k=0;k<=5;k++){const a=k/5*Math.PI/2;rings.push([r-soft+Math.sin(a)*soft,-h/2+soft-Math.cos(a)*soft,Math.sin(a),-Math.cos(a)]);}
  for(let k=1;k<10;k++) rings.push([r,-h/2+soft+(h-2*soft)*k/10,1,0]);
  for(let k=5;k>=0;k--){const a=k/5*Math.PI/2;rings.push([r-soft+Math.sin(a)*soft,h/2-soft+Math.cos(a)*soft,Math.sin(a),Math.cos(a)]);}
  rings.push([0,h/2,0,1]);
  for(const[x,y,nx,ny]of rings) for(let j=0;j<=n;j++){const a=j/n*Math.PI*2,c=Math.cos(a),s=Math.sin(a);at.push(x*c,y,x*s);normal.push(nx*c,ny,nx*s);}
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<n;j++){const k=i*(n+1)+j;index.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);}
  return{at,normal,index};
}
/** Column-major matrix: x, y, z axes and a place. */
export const place=(p=[0,0,0],x=[1,0,0],y=[0,1,0],z=[0,0,1])=>new Float32Array([...x,0,...y,0,...z,0,...p,1]);
/** Lays a unit rod (height 1) from one point to another. */
export function along(a,b){
  const v=sub(b,a),y=unit(v),x=unit(Math.abs(y[1])<.95?cross([0,1,0],y):cross([1,0,0],y));
  return place(mix3(a,b,.5),x,v,cross(x,y));
}

/** Capsules [ax,ay,az,ra, bx,by,bz,rb] that stand for the figure when the shade on the floor and on the body is computed. */
export function capsules(body){
  const P=(n)=>body.pos(n),off=(n,v)=>add(P(n),spin(body.world(n),v)),out=[];
  const c=(a,ra,b,rb=ra)=>out.push([...a,ra,...b,rb]);
  c(off('head',[0,.055,.015]),.088,off('head',[0,.085,.01]),.09);
  c(P('neck01'),.055,off('head',[0,-.01,-.01]),.052);
  for(const s of[1,-1]){
    c(off('spine02',[s*.062,-.02,.012]),.102,off('spine01',[s*.07,.03,.004]),.092);
    c(off('root',[s*.055,.0,.05]),.108,off('spine03',[s*.05,.02,.02]),.092);
    const k=s>0?'L':'R';
    c(P(`upperarm_${k}`),.05,P(`forearm_${k}`),.038);
    c(P(`forearm_${k}`),.038,P(`hand_${k}`),.026);
    c(P(`hand_${k}`),.028,off(`hand_${k}`,mul(body.limbs[`hand_${k}`].dir,.13)),.02);
    c(P(`thigh_${k}`),.082,P(`shin_${k}`),.055);
    c(P(`shin_${k}`),.054,P(`foot_${k}`),.035);
    c(off(`foot_${k}`,[0,-.03,-.03]),.034,off(`toe_${k}`,[s*.01,.0,.03]),.022);
  }
  return out;
}
/** Middle line of the back as points, low to high, for the beads and for the plumb line. */
export function spinePoints(body,n=22){
  const names=['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','neck03','head'];
  const deep=[-.02,-.066,-.045,-.065,-.075,-.055,-.05,-.048,-.045,-.04];
  const k=names.map((m,i)=>add(body.pos(m),spin(body.world(m),[0,i?0:.03,deep[i]]))),out=[];
  const at=(i)=>k[Math.max(0,Math.min(k.length-1,i))];
  const curve=[];
  for(let i=0;i<k.length-1;i++) for(let j=0;j<8;j++){
    const t=j/8,p0=at(i-1),p1=at(i),p2=at(i+1),p3=at(i+2);
    curve.push([0,1,2].map((a)=>.5*(2*p1[a]+(p2[a]-p0[a])*t+(2*p0[a]-5*p1[a]+4*p2[a]-p3[a])*t*t+(3*p1[a]-p0[a]-3*p2[a]+p3[a])*t*t*t)));
  }
  curve.push(k.at(-1));
  const sum=[0];for(let i=1;i<curve.length;i++) sum.push(sum[i-1]+len(sub(curve[i],curve[i-1])));
  const total=sum.at(-1);
  for(let i=0,j=0;i<n;i++){
    const want=total*(i+.5)/n;while(sum[j+1]<want) j++;
    const u=(want-sum[j])/(sum[j+1]-sum[j]),p=mix3(curve[j],curve[j+1],u),tan=unit(sub(curve[j+1],curve[j]));
    const f=want/total,q=body.world(names[Math.min(names.length-1,Math.round(f*(names.length-1)))]);
    let x=spin(q,[1,0,0]);x=unit(plus(x,tan,-dot(x,tan)));
    out.push({p,tan,x,z:cross(x,tan),size:1.12-.5*f});
  }
  return out;
}
