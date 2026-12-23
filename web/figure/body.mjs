// The mannequin: mesh, skeleton and weights from body.bin, forward kinematics and skinning on the CPU.
// World: metres, +Y up, +Z front, +X the figure's own left. At rest every joint has no rotation.
import{ONE,add,sub,dist,inv,qmul,spin}from'./math.mjs';

const KINDS={uint16:Uint16Array,uint8:Uint8Array,int8:Int8Array};

/** Reads body.bin (written by tools/body/build_body.py). */
export function readBody(buffer){
  const head=new DataView(buffer);
  if(head.getUint32(0,true)!==0x31594442) throw new Error('not a body file');
  const size=head.getUint32(4,true),meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,size))),base=8+size,part={};
  for(const[name,p]of Object.entries(meta.parts)) part[name]=new KINDS[p.type](buffer,base+p.at,p.count);
  const n=meta.vertices,at=new Float32Array(n*3);
  for(let i=0;i<n*3;i++) at[i]=meta.low[i%3]+part.position[i]/65535*(meta.high[i%3]-meta.low[i%3]);
  const normal=new Float32Array(n*3),x=part.index;
  for(let k=0;k<x.length;k+=3){
    const a=x[k]*3,b=x[k+1]*3,c=x[k+2]*3,ux=at[b]-at[a],uy=at[b+1]-at[a+1],uz=at[b+2]-at[a+2],vx=at[c]-at[a],vy=at[c+1]-at[a+1],vz=at[c+2]-at[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const i of[a,b,c]){normal[i]+=nx;normal[i+1]+=ny;normal[i+2]+=nz;}
  }
  for(let i=0;i<n*3;i+=3){const l=Math.hypot(normal[i],normal[i+1],normal[i+2])||1;normal[i]/=l;normal[i+1]/=l;normal[i+2]/=l;}
  return{meta,count:n,at,normal,index:part.index,joints:part.joints,weights:part.weights,region:part.region,breathe:part.breathe};
}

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
    this.reset();
    this.sets=this.#sets();
  }
  reset(){this.q=this.names.map(()=>[...ONE]);this.root=[...this.restAt[0]];this.wq=[];this.wp=[];this.update();}

  /** World rotation and position of every joint. Parents come before children in the file. */
  update(from=0){
    for(let i=from;i<this.q.length;i++){
      const p=this.parent[i];
      if(p<0){this.wq[i]=this.q[i];this.wp[i]=this.root;continue;}
      this.wq[i]=qmul(this.wq[p],this.q[i]);
      this.wp[i]=add(this.wp[p],spin(this.wq[p],this.offset[i]));
    }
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
    const d=this.data,k=i*3,j=i*4,b=this.breath*d.meta.breatheScale/127,p=[d.at[k]+d.breathe[k]*b,d.at[k+1]+d.breathe[k+1]*b,d.at[k+2]+d.breathe[k+2]*b],o=[0,0,0];
    for(let c=0;c<4;c++){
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
      let best=0;for(let c=1;c<4;c++) if(d.weights[i*4+c]>d.weights[i*4+best]) best=c;
      const n=this.names[d.joints[i*4+best]],p=[d.at[i*3],d.at[i*3+1],d.at[i*3+2]],nz=d.normal[i*3+2],r=this.rest;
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
