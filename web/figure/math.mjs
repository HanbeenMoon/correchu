// Small vector and quaternion kit. Vectors are [x,y,z], quaternions [x,y,z,w]; every function returns a new array.
export const rad=(d)=>d*Math.PI/180;
export const deg=(r)=>r*180/Math.PI;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const mix=(a,b,k)=>a+(b-a)*k;
/** Minimum-jerk easing: the way an unhurried human limb starts and stops. */
export const glide=(k)=>k*k*k*(k*(6*k-15)+10);

export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export const plus=(a,b,s)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const len=(a)=>Math.hypot(a[0],a[1],a[2]);
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const unit=(a)=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l];};
export const mix3=(a,b,k)=>[mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k)];

export const ONE=Object.freeze([0,0,0,1]);
export const X=Object.freeze([1,0,0]),Y=Object.freeze([0,1,0]),Z=Object.freeze([0,0,1]);
export const turn=(axis,d)=>{const h=rad(d)/2,s=Math.sin(h);return[axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(h)];};
export const qmul=(a,b)=>[
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const chain=(...qs)=>qs.reduce(qmul);
export const inv=(q)=>[-q[0],-q[1],-q[2],q[3]];
export const spin=(q,v)=>{
  const[x,y,z,w]=q,tx=2*(y*v[2]-z*v[1]),ty=2*(z*v[0]-x*v[2]),tz=2*(x*v[1]-y*v[0]);
  return[v[0]+w*tx+y*tz-z*ty,v[1]+w*ty+z*tx-x*tz,v[2]+w*tz+x*ty-y*tx];
};
const qunit=(q)=>{const l=Math.hypot(...q)||1;return[q[0]/l,q[1]/l,q[2]/l,q[3]/l];};
export const slerp=(a,b,k)=>{
  let c=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3],s=1;
  if(c<0){c=-c;s=-1;}
  if(c>.9995) return qunit([0,1,2,3].map((i)=>a[i]+(b[i]*s-a[i])*k));
  const w=Math.acos(c),d=Math.sin(w),p=Math.sin((1-k)*w)/d,r=Math.sin(k*w)/d*s;
  return[0,1,2,3].map((i)=>a[i]*p+b[i]*r);
};
/** Shortest rotation that takes one unit vector to another. */
export const between=(a,b)=>{
  const d=dot(a,b);
  if(d<-.99999){const n=unit(Math.abs(a[0])<.9?cross(X,a):cross(Y,a));return[...n,0];}
  const c=cross(a,b);return qunit([c[0],c[1],c[2],1+d]);
};
/** Moves a direction towards another along the sphere. */
export const arc=(a,b,k)=>spin(slerp(ONE,between(unit(a),unit(b)),k),unit(a));
const basis=(dir,side)=>{ // rotation whose +Y is dir and whose +X leans to side
  const y=unit(dir);let x=plus(side,y,-dot(side,y));
  if(len(x)<1e-6) x=Math.abs(y[0])<.9?plus(X,y,-y[0]):plus(Y,y,-y[1]);
  x=unit(x);const z=cross(x,y),t=x[0]+y[1]+z[2];let q;
  if(t>0){const s=Math.sqrt(t+1)*2;q=[(y[2]-z[1])/s,(z[0]-x[2])/s,(x[1]-y[0])/s,s/4];}
  else if(x[0]>y[1]&&x[0]>z[2]){const s=Math.sqrt(1+x[0]-y[1]-z[2])*2;q=[s/4,(y[0]+x[1])/s,(z[0]+x[2])/s,(y[2]-z[1])/s];}
  else if(y[1]>z[2]){const s=Math.sqrt(1+y[1]-x[0]-z[2])*2;q=[(y[0]+x[1])/s,s/4,(z[1]+y[2])/s,(z[0]-x[2])/s];}
  else{const s=Math.sqrt(1+z[2]-x[0]-y[1])*2;q=[(z[0]+x[2])/s,(z[1]+y[2])/s,s/4,(x[1]-y[0])/s];}
  return qunit(q);
};
/** Rotation that carries a limb from its rest direction and side to a new direction and side. */
export const carry=(restDir,restSide,dir,side)=>qmul(basis(dir,side),inv(basis(restDir,restSide)));
/** The part of a rotation that turns about one unit axis. */
export const twistOf=(q,axis)=>{const p=dot(q,axis);const t=[axis[0]*p,axis[1]*p,axis[2]*p,q[3]];return Math.hypot(...t)<1e-9?[...ONE]:qunit(t);};
