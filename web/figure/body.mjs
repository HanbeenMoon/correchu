// The mannequin: mesh, skeleton and weights from body.bin, forward kinematics and skinning on the CPU.
// World: metres, +Y up, +Z front, +X the figure's own left. At rest every joint has no rotation.
import{ONE,add,sub,dist,dot,cross,unit,inv,qmul,spin,slerp,twistOf}from'./math.mjs';

const KINDS={uint16:Uint16Array,uint8:Uint8Array,int8:Int8Array};

/** Reads body.bin (written by tools/body/build_body.py and shoulder.py). */
export function readBody(buffer){
  const head=new DataView(buffer);
  if(head.getUint32(0,true)!==0x31594442) throw new Error('not a body file');
  const size=head.getUint32(4,true),meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,size))),base=8+size,part={};
  for(const[name,p]of Object.entries(meta.parts)) part[name]=new KINDS[p.type](buffer,base+p.at,p.count);
  const n=meta.vertices,at=new Float32Array(n*3);
  for(let i=0;i<n*3;i++) at[i]=meta.low[i%3]+part.position[i]/65535*(meta.high[i%3]-meta.low[i%3]);
  // a point has up to four joints; under the armpits, where the spine turns against itself and the arm pulls as well, up to six
  const joints=new Uint8Array(n*6),weights=new Uint8Array(n*6);
  for(let i=0;i<n;i++) for(let c=0;c<4;c++){joints[i*6+c]=part.joints[i*4+c];weights[i*6+c]=part.weights[i*4+c];}
  part.full.forEach((i,k)=>{for(let c=0;c<2;c++){joints[i*6+4+c]=part.moreJoints[k*2+c];weights[i*6+4+c]=part.moreWeights[k*2+c];}});
  const normal=normals(at,part.index),shape=readShapes(meta,part,at,normal,joints,weights);
  return{meta,count:n,at,normal,index:part.index,joints,weights,region:part.region,breathe:part.breathe,shape};
}
function normals(at,x){
  const normal=new Float32Array(at.length);
  for(let k=0;k<x.length;k+=3){
    const a=x[k]*3,b=x[k+1]*3,c=x[k+2]*3,ux=at[b]-at[a],uy=at[b+1]-at[a+1],uz=at[b+2]-at[a+2],vx=at[c]-at[a],vy=at[c+1]-at[a+1],vz=at[c+2]-at[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const i of[a,b,c]){normal[i]+=nx;normal[i+1]+=ny;normal[i+2]+=nz;}
  }
  for(let i=0;i<at.length;i+=3){const l=Math.hypot(normal[i],normal[i+1],normal[i+2])||1;normal[i]/=l;normal[i+1]/=l;normal[i+2]/=l;}
  return normal;
}
/**
 * The correction shapes of the shoulders (tools/body/shoulder.py): small moves of the resting skin, and how its normals turn with them.
 * They are kept for the left shoulder; the right one is its mirror image. slot: 0 for skin without them, then the left points, then the right ones.
 * slope: how the six weights of such a point change along the skin, in the two directions of across(): without this the shade would
 * show dents that are not there, where one joint hands over to the next. seam: 0 at the rim of the region, 1 inside.
 */
function readShapes(meta,part,at,normal,joints,weights){
  const many=meta.drive.length,n=part.shaped.length/2,slot=new Uint16Array(at.length/3),move=new Float32Array(many*n*3),tilt=new Float32Array(many*n*3),far=.02;
  part.shaped.forEach((i,k)=>{slot[i]=k+1;});
  const near=[];for(let k=0;k<part.index.length;k+=3){const t=part.index.subarray(k,k+3);if(t.some((i)=>slot[i]&&slot[i]<=n)) near.push(...t);} // the triangles that these shapes bend
  for(let k=0;k<many;k++){
    const bent=at.slice();
    for(let j=0;j<n;j++) for(let c=0;c<3;c++){const o=(k*n+j)*3+c;move[o]=part.shapes[o]/127;bent[part.shaped[j]*3+c]+=move[o]*far;}
    const turned=normals(bent,near);
    for(let j=0;j<n;j++) for(let c=0;c<3;c++){const i=part.shaped[j]*3+c;tilt[(k*n+j)*3+c]=(turned[i]-normal[i])/far;}
  }
  // from the chest outwards: a joint that only a neighbour has counts for the nearest one that the point has itself
  const order=['clavicle','shoulder','delt','roll0','upperarm','roll2','upperarmTwist','forearm'],rank=meta.bones.map((b,i)=>{const k=order.indexOf(b.name.slice(0,-2));return k<0?i*.01:k+1;});
  const slope=new Float32Array(slot.length*12),seam=new Float32Array(slot.length),area=new Float32Array(slot.length),x=part.index,P=(i)=>[at[i*3],at[i*3+1],at[i*3+2]];
  for(let i=0;i<slot.length;i++) seam[i]=slot[i]?1:0;
  for(let turn=0;turn<4;turn++){ // the rim fades in over four rows of points
    const low=seam.slice();for(let k=0;k<x.length;k+=3){const m=Math.min(seam[x[k]],seam[x[k+1]],seam[x[k+2]]);for(let q=0;q<3;q++) low[x[k+q]]=Math.min(low[x[k+q]],m+.25);}
    seam.set(low);
  }
  for(let k=0;k<x.length;k+=3){
    const t=[x[k],x[k+1],x[k+2]];if(!t.some((i)=>slot[i])) continue;
    const[a,b,c]=t.map(P),f=cross(sub(b,a),sub(c,a)),size=Math.hypot(...f)||1e-9,edge=[cross(f,sub(c,b)),cross(f,sub(a,c)),cross(f,sub(b,a))];
    for(const i of t){
      if(!slot[i]) continue;
      const[u,v]=across([normal[i*3],normal[i*3+1],normal[i*3+2]]);area[i]+=size;
      t.forEach((o,e)=>{
        const du=dot(edge[e],u)/size,dv=dot(edge[e],v)/size;
        for(let c=0;c<6;c++){
          const w=weights[o*6+c]/255;if(!w) continue;
          let best=0,far=Infinity;for(let q=0;q<6;q++) if(weights[i*6+q]){const d=Math.abs(rank[joints[i*6+q]]-rank[joints[o*6+c]]);if(d<far){far=d;best=q;}}
          slope[i*12+best]+=w*du;slope[i*12+6+best]+=w*dv;
        }
      });
    }
  }
  for(let i=0;i<area.length;i++) if(area[i]) for(let q=0;q<12;q++) slope[i*12+q]/=area[i];
  return{many,n,slot,move,tilt,slope,seam};
}
/** Two directions along the skin for a normal; the vertex shader has the same rule. */
function across(n){const u=unit(cross(n,Math.abs(n[1])<.9?[0,1,0]:[1,0,0]));return[u,cross(n,u)];}

export class Body{
  constructor(data){
    this.data=data;
    const bones=data.meta.bones;
    this.names=bones.map((b)=>b.name);
    this.no=Object.fromEntries(this.names.map((n,i)=>[n,i]));
    this.parent=bones.map((b)=>b.parent);
    this.restAt=bones.map((b)=>b.at);
    this.rest=Object.fromEntries(bones.map((b)=>[b.name,b.at]));
    this.offset=bones.map((b)=>b.parent<0?b.at:sub(b.at,bones[b.parent].at));
    this.limbs=data.meta.limbs;
    this.breath=0;
    this.arms=['L','R'].map((s)=>({shoulder:this.no[`shoulder_${s}`],twist:this.no[`upperarmTwist_${s}`],delt:this.no[`delt_${s}`],roll0:this.no[`roll0_${s}`],roll2:this.no[`roll2_${s}`],
      axis:unit(sub(this.rest[`forearm_${s}`],this.rest[`upperarm_${s}`])),collar:this.no[`clavicle_${s}`],side:s==='L'?1:-1}));
    this.pull=this.arms.map(()=>new Float32Array(data.shape.many));
    this.reset();
    this.sets=this.#sets();
  }
  reset(){this.q=this.names.map(()=>[...ONE]);this.root=[...this.restAt[0]];this.wq=[];this.wp=[];this.update();}

  /** World rotation and position of every joint. Parents come before children in the file. */
  update(from=0){
    this.stale=true;
    for(let i=from;i<this.q.length;i++){
      const p=this.parent[i];
      if(p<0){this.wq[i]=this.q[i];this.wp[i]=this.root;continue;}
      this.wq[i]=qmul(this.wq[p],this.q[i]);
      this.wp[i]=add(this.wp[p],spin(this.wq[p],this.offset[i]));
    }
  }
  /**
   * The skin of a shoulder follows helper joints that nobody poses: "delt" takes half of the arm's swing, "roll0" all of it but not
   * the roll of the arm about itself, "roll2" two thirds of the roll. And the shares of the correction shapes for this position.
   */
  settle(){
    if(!this.stale) return;
    this.stale=false;
    this.arms.forEach((a,k)=>{
      const blade=this.wq[a.shoulder],rel=qmul(inv(blade),this.wq[a.twist]),roll=twistOf(rel,a.axis),swing=qmul(rel,inv(roll)),m=a.side;
      this.wq[a.delt]=qmul(blade,slerp(ONE,swing,.5));this.wq[a.roll0]=qmul(blade,swing);this.wq[a.roll2]=qmul(this.wq[a.roll0],slerp(ONE,roll,.67));
      // the same numbers as signs() in tools/body/shoulder.py, all 0 at rest; the right arm is read as a left one in a mirror
      const d=sub(spin(swing,a.axis),a.axis),x=d[0]*m,[,y,z]=d,r=dot(roll,a.axis)*Math.sign(roll[3]||1)*m,g=qmul(this.q[a.collar],this.q[a.shoulder]),fwd=g[1]*m,up=g[2]*m;
      const sign=[x,y,z,x*x,y*y,z*z,x*y,y*z,z*x,r,r*r,r*x,r*y,r*z,fwd,up,up*x,up*y,up*z];
      this.data.meta.drive.forEach((row,j)=>{let c=0;for(let i=0;i<row.length;i++) c+=row[i]*sign[i];this.pull[k][j]=c;});
    });
  }
  move(by){this.root=add(this.root,by);for(let i=0;i<this.wp.length;i++) this.wp[i]=add(this.wp[i],by);}
  pos(name){return this.wp[this.no[name]];}
  world(name){return this.wq[this.no[name]];}
  local(name,q){const i=this.no[name];this.q[i]=q;this.update(i);}
  /** Gives a joint the rotation it should have in the world. */
  aim(name,q){const i=this.no[name],p=this.parent[i];this.local(name,p<0?q:qmul(inv(this.wq[p]),q));}
  seg(a,b){return sub(this.rest[b],this.rest[a]);}
  length(a,b){return dist(this.rest[a],this.rest[b]);}

  vertex(i){
    this.settle();
    const d=this.data,h=d.shape,k=i*3,j=i*6,b=this.breath*d.meta.breatheScale/127,p=[d.at[k]+d.breathe[k]*b,d.at[k+1]+d.breathe[k+1]*b,d.at[k+2]+d.breathe[k+2]*b],o=[0,0,0];
    if(h.slot[i]){
      const right=h.slot[i]>h.n,j=h.slot[i]-1-(right?h.n:0),pull=this.pull[right?1:0];
      for(let c=0;c<h.many;c++){const m=(c*h.n+j)*3;p[0]+=h.move[m]*pull[c]*(right?-1:1);p[1]+=h.move[m+1]*pull[c];p[2]+=h.move[m+2]*pull[c];}
    }
    for(let c=0;c<6;c++){
      const w=d.weights[j+c]/255;if(!w) continue;
      const n=d.joints[j+c],v=add(spin(this.wq[n],sub(p,this.restAt[n])),this.wp[n]);
      o[0]+=v[0]*w;o[1]+=v[1]*w;o[2]+=v[2]*w;
    }
    return o;
  }
  lowest(set){let y=Infinity;for(const i of this.sets[set]) y=Math.min(y,this.vertex(i)[1]);return y;}
  centre(ids){let c=[0,0,0];for(const i of ids) c=add(c,this.vertex(i));return c.map((x)=>x/ids.length);}

  /** 3 rows of 4 numbers for each joint: what the vertex shader needs. */
  rows(out=new Float32Array(this.q.length*12)){
    this.settle();
    for(let i=0;i<this.q.length;i++){
      const[x,y,z,w]=this.wq[i],r=this.restAt[i],p=this.wp[i],o=i*12;
      const m=[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y),2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];
      for(let k=0;k<3;k++){
        out[o+k*4]=m[k*3];out[o+k*4+1]=m[k*3+1];out[o+k*4+2]=m[k*3+2];
        out[o+k*4+3]=p[k]-(m[k*3]*r[0]+m[k*3+1]*r[1]+m[k*3+2]*r[2]);
      }
    }
    return out;
  }

  // Which vertices stand for "knee", "hand", "seat" … when something must touch the floor.
  #sets(){
    const d=this.data,sets={seat:[],back:[],upperBack:[],headBack:[]};
    for(const s of['L','R']) for(const n of['knee','hand','foot','toes','shin','elbow','hip','arm']) sets[`${n}_${s}`]=[];
    this.boneOf=[];
    for(let i=0;i<d.count;i++){
      let best=0;for(let c=1;c<6;c++) if(d.weights[i*6+c]>d.weights[i*6+best]) best=c;
      const n=this.names[d.joints[i*6+best]],p=[d.at[i*3],d.at[i*3+1],d.at[i*3+2]],nz=d.normal[i*3+2],r=this.rest;
      this.boneOf.push(n);
      const s=n.endsWith('_L')?'L':n.endsWith('_R')?'R':null;
      if(s){
        if(/^(thighTwist|shin)_/.test(n)&&dist(p,r[`shin_${s}`])<.09&&nz>0) sets[`knee_${s}`].push(i);
        if(n===`hand_${s}`) sets[`hand_${s}`].push(i);
        if(n===`foot_${s}`||n===`toe_${s}`) sets[`foot_${s}`].push(i);
        if(n===`toe_${s}`) sets[`toes_${s}`].push(i);
        if(/^shin/.test(n)) sets[`shin_${s}`].push(i);
        if(/^(upperarmTwist|forearm)_/.test(n)&&dist(p,r[`forearm_${s}`])<.055) sets[`elbow_${s}`].push(i);
        if(/^forearm/.test(n)) sets[`arm_${s}`].push(i);
      }
      if(/^(root|thigh_|spine05)/.test(n)&&nz<.2&&p[1]<r.root[1]+.02&&p[1]>r.shin_L[1]+.25) sets.seat.push(i);
      if(/^(root|thigh_)/.test(n)&&Math.abs(p[0])>.1&&p[1]>r.thigh_L[1]-.12) sets[p[0]>0?'hip_L':'hip_R'].push(i);
      if(/^(spine|root|shoulder|clavicle)/.test(n)&&nz<-.2) sets.back.push(i);
      if(/^(spine0[12]|shoulder|clavicle)/.test(n)&&nz<-.2) sets.upperBack.push(i);
      if(n==='head'&&nz<-.1&&p[1]>r.head[1]) sets.headBack.push(i);
    }
    return sets;
  }
}
