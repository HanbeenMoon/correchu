// Draws the figure with plain WebGL2: one program for the body, one for solids, one for the floor.
// Shade comes from capsules inside the body, so there are no shadow maps and no textures.
import{add,sub,mul,dot,cross,unit,rad,spin}from'./math.mjs';
import{box,rod,place,along,capsules,spinePoints}from'./shapes.mjs';

const CAPS=26,JOINTS=43,SHAPES=8; // as many as in body.bin
const LIGHT=`
uniform vec4 capA[${CAPS}],capB[${CAPS}];uniform int caps;uniform vec3 sun;
float open(vec3 p,vec3 n){ // how much sky a point sees
  float o=1.;
  for(int i=0;i<caps;i++){
    vec3 ba=capB[i].xyz-capA[i].xyz;float h=clamp(dot(p-capA[i].xyz,ba)/max(dot(ba,ba),1e-6),0.,1.);
    vec3 d=capA[i].xyz+ba*h-p;float r=mix(capA[i].w,capB[i].w,h),l2=max(dot(d,d),r*r);
    o*=1.-clamp(dot(n,d)/sqrt(l2),0.,1.)*r*r/l2;
  }
  return o;
}
float lit(vec3 p,float own){ // how much of the lamp reaches it
  float o=1.;
  for(int i=0;i<caps;i++){
    vec3 a=capA[i].xyz,ba=capB[i].xyz-a,pa=a-p;float bb=max(dot(ba,ba),1e-6),bl=dot(ba,sun),pl=dot(pa,sun),pb=dot(pa,ba);
    float h=clamp(-pb/bb,0.,1.),r0=mix(capA[i].w,capB[i].w,h);if(length(pa+ba*h)<r0*own) continue;
    float s=clamp((bl*pl-pb)/max(bb-bl*bl,1e-6),0.,1.),t=max(pl+bl*s,0.),r=mix(capA[i].w,capB[i].w,s),w=.015+t*.16;
    o*=smoothstep(r-w,r+w,length(pa+ba*s-sun*t));
  }
  return o;
}`;
const TONE=`
uniform vec3 eye,key;uniform vec4 lamp;
vec3 toScreen(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float grain(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5;}
vec3 surface(vec3 base,vec3 p,vec3 n,vec3 shade){ // lamp from the upper left, soft sky, light back from the floor
  vec3 v=normalize(eye-p);float k=dot(n,key)*.5+.5;
  float k2=pow(clamp(k,0.,1.),1.9)*mix(.45,1.,shade.y),sky=(n.y*.5+.5)*shade.x,back=(.5-n.y*.5)*shade.x*smoothstep(-.05,.5,p.y);
  float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
  return base*(lamp.x*k2+lamp.y*sky+lamp.z*back)+vec3(lamp.w)*edge*shade.x*(.35+.65*k);
}`;
const WEAR=`
vec2 wear(vec3 p){ // a T-shirt and shorts, cut out in the resting position: metres inside the edge of the top (x) and of the shorts (y), below 0 is skin. The edges lie where the skin does not fold.
  p.x=abs(p.x);
  float waist=p.y-.985+.1*p.z,hem=.19-dot(p-vec3(.104,.887,0.),vec3(.104,-.991,.082));
  float sleeve=max(.1-dot(p-vec3(.177,1.343,.019),vec3(.663,-.749,0.)),.19-p.x),neck=(1.447-.62*p.z-p.y)*.85;
  return vec2(min(min(sleeve,neck),waist),min(min(-waist,hem),.27-p.x));
}`;
const BODY_V=`#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 at;layout(location=1) in vec3 normal;layout(location=2) in uvec4 joint;layout(location=3) in vec4 weight;layout(location=4) in vec3 breathe;layout(location=5) in float heat;layout(location=6) in uint slot;layout(location=7) in vec4 slopeU;layout(location=8) in vec4 slopeV;layout(location=9) in float seam;
layout(location=10) in vec4 fifth;layout(location=11) in vec4 sixth; // joints that only few points have: joint, weight, slope in U and in V
uniform vec4 bone[${JOINTS*3}],pull[${SHAPES/2}];uniform highp sampler2D shape;uniform mat4 view;uniform float breath,worn;uniform vec4 dent;uniform vec3 dentIn;${LIGHT}${WEAR}
centroid out vec3 vp,vn,vs,vr;centroid out float vh;
mat3x4 J(uint j){int i=int(j)*3;return mat3x4(bone[i],bone[i+1],bone[i+2]);}
void flesh(inout vec3 p,inout vec3 n){ // what the joints cannot do for a shoulder, see Body.settle; the right side is the mirror image
  int wide=textureSize(shape,0).x,k=int(slot)-1,right=k>=wide?1:0;vec3 a=vec3(0.),b=vec3(0.);k-=right*wide;
  for(int i=0;i<${SHAPES};i++){float s=pull[right*${SHAPES/4}+i/4][i%4];a+=texelFetch(shape,ivec2(k,i),0).xyz*s;b+=texelFetch(shape,ivec2(k,i+${SHAPES}),0).xyz*s;}
  vec3 m=vec3(right==1?-1.:1.,1.,1.);p+=a*m;n=normalize(n+b*m);
}
vec3 upright(mat3x4 m,vec3 p,vec3 n){ // the true normal: two directions along the skin, moved with the joints and with the change of the weights
  vec3 u=normalize(cross(normal,abs(normal.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),v=cross(normal,u);vec4 q=vec4(p,1.);vec3 o=q*m; // seen from where the point is, so that small numbers are added
  mat4x3 at=mat4x3(q*J(joint.x)-o,q*J(joint.y)-o,q*J(joint.z)-o,q*J(joint.w)-o);
  vec3 du=vec4(u-n*dot(n,u),0.)*m+at*slopeU,dv=vec4(v-n*dot(n,v),0.)*m+at*slopeV;
  if(fifth.y>0.){vec3 a=q*J(uint(fifth.x))-o;du+=a*fifth.z;dv+=a*fifth.w;}
  if(sixth.y>0.){vec3 a=q*J(uint(sixth.x))-o;du+=a*sixth.z;dv+=a*sixth.w;}
  return normalize(cross(du,dv));
}
void main(){
  mat3x4 m=J(joint.x)*weight.x+J(joint.y)*weight.y+J(joint.z)*weight.z+J(joint.w)*weight.w;
  if(fifth.y>0.) m+=J(uint(fifth.x))*fifth.y;if(sixth.y>0.) m+=J(uint(sixth.x))*sixth.y;
  vec2 w=wear(at);vr=at;vec3 p=at,n=normal;if(slot>0u) flesh(p,n);
  if(dent.w!=0.){vec3 d=at-dent.xyz;float g=dent.w*exp(-dot(d,d)/.00097)*smoothstep(-.1,.5,dot(normal,dentIn));p-=dentIn*g;n=normalize(n-(d-dentIn*dot(d,dentIn))*g/.00036);} // skin that gives way under a finger, three centimetres wide
  vp=vec4(p+breathe*breath+n*worn*.004*smoothstep(-.006,.006,max(w.x,w.y)),1.)*m;vn=normalize(vec4(n,0.)*m);float fold=0.;
  if(seam>0.){vec3 t=upright(m,p,n);fold=seam*(1.-smoothstep(.4,.85,dot(t,vn)));vn=normalize(mix(vn,t,seam-fold));} // squeezed skin, as above a raised arm, has no direction one could trust: it keeps that of the joints
  float free=open(vp+vn*.004,vn),sun=lit(vp+vn*.01,1.35); // and there the points lie by turns inside and outside of the arm's shadow: in spots, unless none of them gets dark
  vs=vec3(mix(1.,mix(free,max(free,.72),fold),.92)*mix(.55,1.,smoothstep(-.02,.22,vp.y+max(vn.y,0.)*.2)),mix(sun,max(sun,.6),fold),0.);
  vh=heat;gl_Position=view*vec4(vp,1.);
}`;
const BODY_F=`#version 300 es
precision highp float;
centroid in vec3 vp,vn,vs,vr;centroid in float vh;out vec4 o;
uniform vec3 clay,hot,top,shorts;uniform float alpha,glass,flat_,worn;${TONE}${WEAR}
float cut(float d){float w=fwidth(d)*.75+1e-5;return smoothstep(-w,w,d);}
void main(){
  vec3 n=normalize(vn),skin=clay;
  if(worn>0.){vec2 w=wear(vr),k=vec2(cut(w.x),cut(w.y))*worn;skin*=1.-.2*worn*smoothstep(-.016,0.,max(w.x,w.y))*(1.-max(k.x,k.y));skin=mix(mix(skin,top,k.x),shorts,k.y);}
  vec3 c=surface(mix(skin,hot,smoothstep(.12,.88,vh)*.92),vp,n,vs);float a=alpha;
  if(glass>0.){float e=1.-abs(dot(n,normalize(eye-vp)));a*=mix(1.,mix(.16,.95,e*e),glass);}
  c=mix(c,hot,flat_);c=toScreen(c)+grain(gl_FragCoord.xy)/255.;o=vec4(c*a,a);
}`;
const SOLID_V=`#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 at;layout(location=1) in vec3 normal;
uniform mat4 view,model;${LIGHT}
centroid out vec3 vp,vn,vs;
void main(){
  vec4 w=model*vec4(at,1.);vp=w.xyz;mat3 m=mat3(model);vn=normalize(cross(m[1],m[2])*normal.x+cross(m[2],m[0])*normal.y+cross(m[0],m[1])*normal.z);
  vs=vec3(open(vp+vn*.004,vn)*mix(.6,1.,smoothstep(-.02,.2,vp.y+max(vn.y,0.)*.3)),lit(vp+vn*.01,0.),0.);gl_Position=view*w;
}`;
const SOLID_F=`#version 300 es
precision highp float;
centroid in vec3 vp,vn,vs;out vec4 o;uniform vec3 clay;uniform float alpha;${TONE}
void main(){vec3 c=toScreen(surface(clay,vp,normalize(vn),vs))+grain(gl_FragCoord.xy)/255.;o=vec4(c*alpha,alpha);}`;
const FLOOR_V=`#version 300 es
precision highp float;layout(location=0) in vec2 at;uniform mat4 view;uniform vec4 spot;out vec3 vp;
void main(){vp=vec3(spot.x+at.x*spot.z,spot.w,spot.y+at.y*spot.z);gl_Position=view*vec4(vp,1.);}`;
const FLOOR_F=`#version 300 es
precision highp float;precision highp int;in vec3 vp;out vec4 o;uniform vec4 spot,shadow,pool;uniform vec2 size;${LIGHT}
void main(){
  vec2 rim=smoothstep(vec2(0.),vec2(.2),min(gl_FragCoord.xy,size-gl_FragCoord.xy)/size); // the floor ends softly before the picture does
  float r=length(vp.xz-spot.xy)/spot.z,fade=(1.-smoothstep(.35,1.,r))*rim.x*rim.y,glow=(1.-smoothstep(0.,.8,r))*rim.x*rim.y;vec3 up=vec3(0.,1.,0.),p=vp;
  float dark=1.-mix(1.,open(p,up),.85)*mix(1.,lit(p,0.),shadow.w);
  float a=dark*fade,g=pool.w*glow*glow*(1.-dark);
  o=vec4(shadow.rgb*a*.9+pool.rgb*g,a*.9+g*(1.-a*.9));
}`;

const hex=(h)=>[1,3,5].map((i)=>{const c=parseInt(h.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
export const LOOKS={
  light:{clay:hex('#c3c6c1'),hot:hex('#d8401c'),wood:hex('#d9dcd8'),mat:hex('#c9cfcc'),ink:hex('#3a4044'),top:hex('#8d9593'),shorts:hex('#4a5255'),bone:hex('#f3efe6'),lamp:[.98,.42,.2,.05],shadow:[.05,.065,.075,.62],pool:[1,1,1,0],line:'#c62f12',trace:hex('#8f9896')},
  dark:{clay:hex('#b9bdb9'),hot:hex('#ff5a33'),wood:hex('#5a6266'),mat:hex('#3b4347'),ink:hex('#8b9498'),top:hex('#7c8482'),shorts:hex('#4b5357'),bone:hex('#fff6e6'),lamp:[.78,.2,.1,.1],shadow:[0,0,0,.75],pool:[.62,.68,.7,.075],line:'#ff6a47',trace:hex('#7d888c')},
};
const multiply=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++) for(let r=0;r<4;r++) o[c*4+r]=a[r]*b[c*4]+a[r+4]*b[c*4+1]+a[r+8]*b[c*4+2]+a[r+12]*b[c*4+3];return o;};

/** A lens looking at a point from a direction: az 0 = from the front, 90 = from the figure's left. */
export function camera({az=0,el=6,fov=20,far=6,at=[0,.85,0]},w,h){
  const a=rad(az),e=rad(el),back=[Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)],eye=add(at,mul(back,far));
  const z=back,x=unit(cross([0,1,0],z)),y=cross(z,x),f=1/Math.tan(rad(fov)/2),n=Math.max(.05,far-3),r=far+4;
  const look=new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
  const lens=new Float32Array([f*h/w,0,0,0,0,f,0,0,0,0,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0]);
  const m=multiply(lens,look);
  return{m,eye,x,y,z,at,far,tan:[Math.tan(rad(fov)/2)*w/h,Math.tan(rad(fov)/2)],
    /** World point -> pixels in a w x h picture. */
    to:(p)=>{const k=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];return[((m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12])/k*.5+.5)*w,(.5-(m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13])/k*.5)*h];}};
}
/** Moves the lens so that all points fit with a margin (share of the picture on each side). */
export function frame(points,view,w,h,pad=[.08,.08,.08,.08]){
  let at=[0,0,0];for(const p of points) at=add(at,mul(p,1/points.length));
  let far=5;
  for(let turn=0;turn<6;turn++){
    const c=camera({...view,far,at},w,h),[l,t,r,b]=pad;
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const p of points){const[x,y]=c.to(p);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
    const sx=(x1-x0)/(w*(1-l-r)),sy=(y1-y0)/(h*(1-t-b)),s=Math.max(sx,sy),px=2*c.tan[1]*far/h;
    const cx=(x0+x1)/2-w*(l+(1-l-r)/2),cy=(y0+y1)/2-h*(t+(1-t-b)/2);
    at=add(at,add(mul(c.x,cx*px),mul(c.y,-cy*px)));far=Math.min(40,Math.max(.6,far*s));
  }
  return{...view,at,far};
}

export class Painter{
  constructor(canvas,data){
    const gl=this.gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true,powerPreference:'low-power'});
    if(!gl) throw new Error('no WebGL2');
    this.canvas=canvas;this.data=data;this.heats=new Map();this.solids=new Map();
    this.body=this.#program(BODY_V,BODY_F);this.solid=this.#program(SOLID_V,SOLID_F);this.floor=this.#program(FLOOR_V,FLOOR_F);
    const n=data.count,vao=this.vao=gl.createVertexArray();gl.bindVertexArray(vao);
    const put=(loc,array,size,type,norm,whole)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,array,gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);if(whole) gl.vertexAttribIPointer(loc,size,type,0,0);else gl.vertexAttribPointer(loc,size,type,norm,0,0);};
    put(0,data.at,3,gl.FLOAT);put(1,data.normal,3,gl.FLOAT);const four=(a)=>Uint8Array.from({length:n*4},(_,i)=>a[(i>>2)*6+(i&3)]);put(2,four(data.joints),4,gl.UNSIGNED_BYTE,false,true);put(3,four(data.weights),4,gl.UNSIGNED_BYTE,true);
    const br=new Float32Array(n*3);for(let i=0;i<br.length;i++) br[i]=data.breathe[i]/127*data.meta.breatheScale;put(4,br,3,gl.FLOAT);
    gl.enableVertexAttribArray(5);put(6,data.shape.slot,1,gl.UNSIGNED_SHORT,false,true);
    const h=data.shape,half=(o)=>Float32Array.from({length:n*4},(_,i)=>h.slope[(i>>2)*12+o+(i&3)]);put(7,half(0),4,gl.FLOAT);put(8,half(6),4,gl.FLOAT);put(9,h.seam,1,gl.FLOAT);
    for(const c of[4,5]){const l=new Float32Array(n*4);for(let i=0;i<n;i++) l.set([data.joints[i*6+c],data.weights[i*6+c]/255,h.slope[i*12+c],h.slope[i*12+6+c]],i*4);put(6+c,l,4,gl.FLOAT);}
    const cells=new Float32Array(h.n*h.many*8);this.shape=gl.createTexture(); // rows: first the moves, then the turns of the normals
    for(let i=0;i<h.n*h.many;i++){cells.set(h.move.subarray(i*3,i*3+3),i*4);cells.set(h.tilt.subarray(i*3,i*3+3),(h.n*h.many+i)*4);}
    gl.bindTexture(gl.TEXTURE_2D,this.shape);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,h.n,h.many*2,0,gl.RGBA,gl.FLOAT,cells);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.index,gl.STATIC_DRAW);
    this.ground=gl.createVertexArray();gl.bindVertexArray(this.ground);const g=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,g);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    gl.bindVertexArray(null);
    this.rows=new Float32Array(JOINTS*12);this.pull=new Float32Array(SHAPES*2);
  }
  #program(v,f){
    const gl=this.gl,p=gl.createProgram();
    for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);gl.attachShader(p,sh);p[t]=sh;}
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p),gl.getShaderInfoLog(p[gl.VERTEX_SHADER]),gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER])].join('\n'));
    const at={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(p,i).name.replace('[0]','');at[u]=gl.getUniformLocation(p,u);}
    return{p,at};
  }
  /** Warm regions of the body, with soft borders. Names like "glutes" or "glutes_L". */
  heat(names){
    const key=names.join();if(this.heats.has(key)) return this.heats.get(key);
    const gl=this.gl,d=this.data,n=d.count;let h=new Float32Array(n);
    for(const name of names){const[r,s]=name.split('_'),k=d.meta.regions.indexOf(r);for(let i=0;i<n;i++) if(d.region[i]===k&&(!s||(s==='L')===(d.at[i*3]>0))) h[i]=1;}
    for(let pass=0;pass<14&&names.length;pass++){ // spread along the edges of the mesh
      const sum=new Float32Array(n),c=new Uint8Array(n),x=d.index;
      for(let k=0;k<x.length;k+=3){const a=x[k],b=x[k+1],e=x[k+2],t=h[a]+h[b]+h[e];sum[a]+=t;sum[b]+=t;sum[e]+=t;c[a]+=3;c[b]+=3;c[e]+=3;}
      for(let i=0;i<n;i++) h[i]=sum[i]/(c[i]||1);
    }
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,h,gl.STATIC_DRAW);this.heats.set(key,b);return b;
  }
  #shape(kind,...a){
    const key=kind+a.join();if(this.solids.has(key)) return this.solids.get(key);
    const gl=this.gl,g=kind==='box'?box(...a):rod(...a),vao=gl.createVertexArray();gl.bindVertexArray(vao);
    for(const[loc,arr]of[[0,g.at],[1,g.normal]]){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);}
    const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(g.index),gl.STATIC_DRAW);
    const s={vao,n:g.index.length};this.solids.set(key,s);return s;
  }
  #light(at,caps,look,cam){
    const gl=this.gl,A=new Float32Array(CAPS*4),B=new Float32Array(CAPS*4),n=Math.min(CAPS,caps.length);
    for(let i=0;i<n;i++){A.set(caps[i].slice(0,4),i*4);B.set(caps[i].slice(4),i*4);}
    gl.uniform4fv(at.capA,A);gl.uniform4fv(at.capB,B);gl.uniform1i(at.caps,n);// the lamp hangs up and to the left of whoever looks, so the figure reads the same from every side
    const f=unit([cam.z[0],0,cam.z[2]]),dir=(a,b,c)=>unit([cam.x[0]*a+f[0]*c,b,cam.x[2]*a+f[2]*c]);
    gl.uniform3fv(at.sun,dir(-.34,.9,.26));
    if(at.lamp){gl.uniform4fv(at.lamp,look.lamp);gl.uniform3fv(at.key,dir(-.5,.78,.62));}
  }
  /**
   * Paints one picture into the lower left w x h pixels of the canvas.
   * scene: {body, ghost, solids:[{kind,size,m,color,alpha}], shade:[capsules], focus:[], look, cam, glass, beads, spot, dent}
   */
  paint(scene,w,h){
    const gl=this.gl,{cam,look}=scene;
    if(this.canvas.width<w||this.canvas.height<h){this.canvas.width=Math.max(this.canvas.width,w);this.canvas.height=Math.max(this.canvas.height,h);}
    gl.viewport(0,0,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.CULL_FACE);
    const caps=[...capsules(scene.body),...(scene.shade??[])];
    if(scene.spot){ // the floor first: only darkness and a soft pool of light
      const{p,at}=this.floor;gl.useProgram(p);gl.uniformMatrix4fv(at.view,false,cam.m);gl.uniform4fv(at.spot,scene.spot);gl.uniform4fv(at.shadow,look.shadow);gl.uniform4fv(at.pool,look.pool);gl.uniform2f(at.size,w,h);this.#light(at,caps,look,cam);
      gl.depthMask(false);gl.bindVertexArray(this.ground);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.depthMask(true);
    }
    const solids=scene.solids??[],things=()=>{
      if(!solids.length&&!scene.beads) return;
      const{p,at}=this.solid;gl.useProgram(p);gl.uniformMatrix4fv(at.view,false,cam.m);gl.uniform3fv(at.eye,cam.eye);this.#light(at,caps,look,cam);
      const one=(s,m,color,alpha=1)=>{gl.uniformMatrix4fv(at.model,false,m);gl.uniform3fv(at.clay,color);gl.uniform1f(at.alpha,alpha);gl.bindVertexArray(s.vao);gl.drawElements(gl.TRIANGLES,s.n,gl.UNSIGNED_SHORT,0);};
      for(const s of solids) one(this.#shape(s.kind,...s.size),s.m,look[s.color]??s.color,s.alpha);
      if(scene.beads){const s=this.#shape('box',.044,.0165,.034,.007,6);for(const v of spinePoints(scene.body)) one(s,place(v.p,mul(v.x,v.size),mul(v.tan,v.size),mul(v.z,v.size)),scene.beads===true?look.bone:look.hot);}
    };
    things();
    if(scene.ghost){ // the second figure always stands behind the first: where their skins cross, it would lie on the first one like a stain
      this.#figure(scene.ghost,scene,caps,{color:scene.trace?look.trace:look.hot,focus:[],alpha:scene.trace?.3:.5,glass:0,ghost:true});
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.colorMask(false,false,false,false);things();gl.colorMask(true,true,true,true);
    }
    this.#figure(scene.body,scene,caps,{color:look.clay,focus:scene.focus??[],alpha:1,glass:scene.glass??0});
  }
  #figure(body,scene,caps,o){
    const gl=this.gl,{cam,look}=scene,{p,at}=this.body;
    gl.useProgram(p);gl.uniformMatrix4fv(at.view,false,cam.m);gl.uniform3fv(at.eye,cam.eye);this.#light(at,o.ghost?[]:caps,look,cam);
    gl.uniform4fv(at.bone,body.rows(this.rows));body.pull.forEach((p,i)=>this.pull.set(p,i*SHAPES));gl.uniform4fv(at.pull,this.pull);gl.bindTexture(gl.TEXTURE_2D,this.shape);gl.uniform1f(at.breath,body.breath);{const d=o.ghost?null:scene.dent;gl.uniform4f(at.dent,...(d?.at??[0,0,0]),d?d.x*d.deep*.012:0);gl.uniform3f(at.dentIn,...(d?.in??[0,0,1]));}gl.uniform3fv(at.clay,o.color);gl.uniform3fv(at.hot,o.ghost&&scene.trace?look.trace:look.hot);
    gl.uniform1f(at.alpha,o.alpha);gl.uniform1f(at.glass,o.glass);gl.uniform1f(at.flat_,o.ghost?.55:0);
    gl.uniform1f(at.worn,o.ghost?0:1-o.glass);gl.uniform3fv(at.top,look.top);gl.uniform3fv(at.shorts,look.shorts);
    const heat=this.heat(o.focus);
    gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,heat);gl.vertexAttribPointer(5,1,gl.FLOAT,false,0,0);
    const go=()=>gl.drawElements(gl.TRIANGLES,this.data.index.length,gl.UNSIGNED_SHORT,0);
    gl.enable(gl.CULL_FACE); // the skin is closed; its far side would show through as hairlines along the edges of the triangles
    if(o.alpha<1||o.glass){ // only the nearest skin shows, so a clear body has no inner folds
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(o.ghost?2:0,o.ghost?4:0);
      gl.colorMask(false,false,false,false);go();gl.colorMask(true,true,true,true);go();gl.disable(gl.POLYGON_OFFSET_FILL);
    }else go();
    gl.disable(gl.CULL_FACE);
  }
  free(){this.gl.getExtension('WEBGL_lose_context')?.loseContext();}
}
