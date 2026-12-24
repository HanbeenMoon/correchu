// The hands of whoever looks at the figure: a drag turns it, a press gives way under the finger and is answered, and a pointer
// that is near is looked at. Only for screens where nobody exercises. What it does to the body is in friend.mjs.
//
//   'home'  a figure behind the words of a first screen: it comes back to its own side when it is left alone
//   'page'  the page of one movement: it stays as it was turned, and may be seen from above
import{Friend}from'./friend.mjs';
import{add,clamp,dot,glide,mul,plus,rad,spin,sub}from'./math.mjs';

const RUN=.2,FAST=720,DEGREES=[.5,.3]; // seconds in which a turn that is let go loses most of its speed; degrees a second; degrees for one pixel
export const ALONE=2.5; // seconds after which nobody is there any more
const wrap=(a)=>((a+180)%360+360)%360-180;
/** Beyond the limits it still gives a little, and less and less. */
const soft=(x,a,b)=>x>b?b+7*(1-Math.exp((b-x)/14)):x<a?a-3*(1-Math.exp((x-a)/6)):x;
/** One picture further on a spring that never swings past its goal: the same whatever the pictures do. */
const settle=(s,to,w,dt)=>{const d=s.x-to,k=(s.v+w*d)*dt,e=Math.exp(-w*dt);s.x=to+(d+k)*e;s.v=(s.v-w*k)*e;};

/** How far the figure is turned away from the side it shows by itself, in degrees. */
export class Turn{
  constructor(home=false){this.home=home;this.own=[0,6];this.az={x:0,v:0};this.el={x:0,v:0};this.to=[null,null];this.w=[0,0];this.held=null;this.track=[];this.room={x:1,v:0};this.tight=1;}
  get limits(){return[Math.min(-4,this.own[1])-this.own[1],Math.max(this.home?40:80,this.own[1]+8)-this.own[1]];}
  get away(){return Boolean(this.az.x||this.el.x);}
  get moving(){return Boolean(this.az.v)||this.to[0]!==null||this.to[1]!==null||(this.room?.x??1)!==this.tight;}
  grab(t){this.az.x=wrap(this.az.x);this.held=[this.az.x,this.el.x];this.az.v=this.el.v=0;this.to=[null,null];this.track=[[t,...this.held]];}
  /** dx, dy: pixels since it was taken hold of. t: milliseconds. */
  drag(dx,dy,t){
    if(!this.held) return;
    this.az.x=this.held[0]-dx*DEGREES[0];this.el.x=soft(this.held[1]+dy*DEGREES[1],...this.limits);
    this.track.push([t,this.az.x,this.el.x]);while(this.track.length>2&&t-this.track[0][0]>90) this.track.shift();
  }
  /** Let go: it runs out with the speed of the last moment. still: it stops where it is. */
  drop(t,still=false){
    if(!this.held) return;this.held=null;
    const[a,b]=[this.track[0],this.track.at(-1)],ms=b[0]-a[0],go=!still&&ms>0&&t-b[0]<70,v=(k)=>go?clamp((b[k]-a[k])/ms*1000,-FAST,FAST):0,[low,high]=this.limits;
    this.az.v=Math.abs(v(1))<12?0:v(1);const el=clamp(this.el.x+v(2)*RUN*.6,low,high);
    if(still) this.el.x=clamp(this.el.x,low,high);else if(Math.abs(el-this.el.x)>.05){this.el.v=0;this.to[1]=el;this.w[1]=11;}
  }
  /** Back to its own side by the shorter way. */
  back(){if(this.held||!this.away||this.to[0]===0) return;this.az.x=wrap(this.az.x);this.az.v=0;this.to=[0,0];this.w=[4.4,4.4];}
  /** So many degrees further, for keys. */
  by(d,still=false){if(this.held) return;const to=(this.to[0]??this.az.x)+d;if(still) this.az.x=to;else{this.to[0]=to;this.w[0]=11;}}
  /** Begins turned to the side and comes round. */
  open(d){this.az.x=d;this.to[0]=0;this.w[0]=3.6;this.room=null;}
  halt(tight){this.az.v=this.el.v=0;this.to=[null,null];this.tight=tight();this.room={x:this.tight,v:0};}
  reset(){if(this.held) return;this.az={x:0,v:0};this.el={x:0,v:0};this.to=[null,null];this.room={x:1,v:0};this.tight=1;}
  /** tight(): how much further away the lens has to stand for nothing to be cut off, turned as it is now. It goes there quickly and comes closer again slowly, so that a spin does not pump. */
  step(dt,tight=()=>1){
    if(!this.held) this.#run(dt);
    const to=this.tight=tight(),r=this.room??={x:to,v:0};
    if(r.x!==to){settle(r,to,to>r.x?14:3,dt);if(Math.abs(r.x-to)<.002&&Math.abs(r.v)<.02) this.room={x:to,v:0};}
  }
  #run(dt){
    for(const[i,s]of[this.az,this.el].entries()){
      if(this.to[i]!==null){settle(s,this.to[i],this.w[i],dt);if(Math.abs(s.x-this.to[i])<.03&&Math.abs(s.v)<.3){s.x=this.to[i];s.v=0;this.to[i]=null;}}
      else if(s.v){const e=Math.exp(-dt/RUN);s.x+=s.v*RUN*(1-e);s.v*=e;if(Math.abs(s.v)<2) s.v=0;}
    }
  }
}

/** The skin under a finger: it gives way, and springs back with one small wobble. */
export class Dent{
  constructor(){this.at=[0,0,0];this.in=[0,0,1];this.x=0;this.v=0;this.to=0;this.deep=1;}
  /** deep: 1 for flesh, less where bone lies under the skin. */
  press(at,inwards,deep=1){this.deep=deep;this.at=at;this.in=inwards;this.to=1;this.x*=.3;this.v=0;}
  leave(){this.to=0;}
  get still(){return !this.to&&!this.x&&!this.v;}
  step(dt){
    const w=this.to?34:27,d=this.to?1:.36;
    for(let left=Math.min(dt,.1);left>1e-9;left-=1/240){const h=Math.min(1/240,left);this.v+=(w*w*(this.to-this.x)-2*d*w*this.v)*h;this.x+=this.v*h;}
    if(!this.to&&Math.abs(this.x)<.01&&Math.abs(this.v)<.2) this.x=this.v=0;
  }
}

/**
 * Watches the time between two pictures, with and without somebody there, and says how much is left out: 0 nothing, 1 the looking
 * and the fine picture, 2 all but the answers to a press. A computer that is busy for a moment is not a slow one: it takes two slow
 * stretches in a row, and after a good while a step comes back. If that was too early, the next try waits twice as long.
 */
export class Guard{
  constructor(){this.level=0;this.wait=10;this.good=0;this.slow=0;this.clear();}
  clear(){this.sum=0;this.n=0;this.with=[];this.without=[];this.age=0;}
  /** ms since the picture before; there: whether the figure is busy with somebody. True when the level has changed. */
  picture(ms,there){
    if(ms>1000) return false; // a window that slept says nothing about the speed
    this.sum+=ms;this.n++;(there?this.with:this.without).push(ms);
    if(there) this.age+=ms;else this.age=0;
    if(this.with.length>60) this.with.shift();if(this.without.length>60) this.without.shift();if(this.age>10000) this.without=[]; // too long ago to compare with
    if(this.sum<2000) return false;
    const rate=this.n/this.sum*1000,seconds=this.sum/1000;let slow=rate<25;this.sum=this.n=0;
    if(there&&this.with.length===60&&this.without.length>=30){const mean=(l)=>{const s=[...l].sort((a,b)=>a-b).slice(0,Math.ceil(l.length*.9));return s.reduce((a,b)=>a+b,0)/s.length;},a=mean(this.with),b=mean(this.without);slow||=a>b*1.35&&a-b>4;}
    if(slow){
      this.good=0;if(++this.slow<2||this.level>1) return false;
      if(this.back) this.wait*=2;this.back=false;this.level++;this.slow=0;this.clear();return true;
    }
    this.slow=0;if(!this.level||rate<28||(this.good+=seconds)<this.wait) return false;
    this.good=0;this.back=true;this.level--;this.clear();return true;
  }
}

/** Where the eyes go for a pointer: on its ray, an arm's length in front of the head, so a pointer on the face means the viewer. x, y from -1 to 1. */
export function lookAt(cam,head,x,y){
  const ray=plus(plus(mul(cam.z,-1),cam.x,x*cam.tan[0]),cam.y,y*cam.tan[1]);
  return plus(cam.eye,ray,Math.max(.1,dot(sub(cam.eye,head),cam.z)-.6));
}
const LINES=[['crown','neck01','spine03','root'],['upperarm_L','forearm_L','hand_L'],['upperarm_R','forearm_R','hand_R'],['thigh_L','shin_L','foot_L','toe_L'],['thigh_R','shin_R','foot_R','toe_R']];
/** How far a point of the picture is from the body, in pixels. */
export function apart(body,cam,x,y){
  let best=Infinity;
  for(const line of LINES){let was=null;for(const n of line){
    const p=cam.to(n==='crown'?add(body.pos('head'),spin(body.world('head'),[0,.14,.02])):body.pos(n));
    if(was){const a=p[0]-was[0],b=p[1]-was[1],k=clamp(((x-was[0])*a+(y-was[1])*b)/(a*a+b*b||1));best=Math.min(best,Math.hypot(x-was[0]-a*k,y-was[1]-b*k));}
    was=p;
  }}
  return best;
}

const MIDDLE=/^(head|jaw|neck|chest|abdomen|upperBack|lowerBack|groin)$/;
let greeted=false;

export class Hands{
  /** on: {body, move(), lens() the camera now, tight() see Turn.step, size() [w,h] of the picture, skin(x,y,near) a vertex or null, wake(), swing(v)} */
  constructor(canvas,mode,on){
    Object.assign(this,{canvas,on,home:mode==='home',turn:new Turn(mode==='home'),dent:new Dent(),guard:new Guard(),friend:new Friend()});
    this.pointer=null;this.grip=null;this.used=-Infinity;this.add=null;this.quiet=0;this.speed=0;
    this.calm=matchMedia('(prefers-reduced-motion: reduce)');this.end=new AbortController();
    const more={signal:this.end.signal,passive:true},style=canvas.style;
    Object.assign(style,{touchAction:'pan-y pinch-zoom',userSelect:'none',webkitUserSelect:'none',webkitTouchCallout:'none',webkitTapHighlightColor:'transparent'});if(!this.home) style.cursor='grab';
    canvas.addEventListener('pointerdown',(e)=>this.#down(e),more);
    for(const[n,fn]of Object.entries({pointerdown:(e)=>this.#see(e),pointermove:(e)=>{this.#see(e);this.#move(e);},pointerup:(e)=>this.#up(e,true),pointercancel:(e)=>this.#up(e,false)})) addEventListener(n,fn,more);
    canvas.addEventListener('lostpointercapture',(e)=>this.#up(e,false),more);
    const gone=(e)=>{if(e.pointerType==='touch') return;if(!this.grip) this.pointer=null;on.wake();};document.documentElement.addEventListener('pointerleave',gone,more);addEventListener('blur',gone,more);
    if(!this.home&&!greeted&&!this.calm.matches){greeted=true;this.turn.open(-46);} // the first page of a movement comes round once: that says that it can be turned
  }
  /** Somebody is here: a hand on it, a pointer that moved near it a moment ago, or it is still on its way. */
  get busy(){return Boolean(this.grip)||performance.now()-this.used<ALONE*1000||this.friend.busy||(this.home&&this.turn.away);}
  get moving(){return this.turn.moving||!this.dent.still||(!this.friend.still&&this.quiet<20);}
  #see(e){
    if(!e.isPrimary) return;
    this.pointer={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',at:performance.now(),until:Infinity,fresh:true};this.quiet=0;
    this.on.wake();
  }
  /** x and y of the pointer in pixels of the picture, and how far it is from the body in metres of a person who fills the picture. */
  #place(x,y){
    const box=this.canvas.getBoundingClientRect(),[w,h]=this.on.size();if(!box.width||!w) return null;
    const cam=this.on.lens(),X=(x-box.left)/box.width*w,Y=(y-box.top)/box.height*h,head=this.on.body.pos('head'),one=cam.to(head),up=cam.to(add(head,cam.y)),metre=Math.min(h/1.9,Math.hypot(up[0]-one[0],up[1]-one[1]));
    return{cam,x:X/w*2-1,y:1-Y/h*2,far:apart(this.on.body,cam,X,Y)/metre,metre:Math.hypot(up[0]-one[0],up[1]-one[1])*box.width/w};
  }
  #down(e){
    if(!e.isPrimary||e.button) return;
    const at=this.#place(e.clientX,e.clientY),touch=e.pointerType==='touch',v=at&&this.on.skin(e.clientX,e.clientY,Math.max(touch?14:6,at.metre*.03));
    if(!at||(v===null&&this.home&&at.far>.22)) return;
    this.grip={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,touch,v,turning:false};this.used=performance.now();
    if(v!==null&&!this.calm.matches&&this.guard.level<2){const d=this.on.body.data,of=(l)=>[l[v*3],l[v*3+1],l[v*3+2]];this.dent.press(of(d.at),of(d.normal),/^(head|jaw)$/.test(d.meta.regions[d.region[v]])?.3:1);}
    if(!touch){this.canvas.setPointerCapture(e.pointerId);this.canvas.style.cursor='grabbing';}
    this.on.wake();
  }
  #move(e){
    const g=this.grip;if(!g||e.pointerId!==g.id) return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;this.used=performance.now();
    if(!g.turning){
      if(Math.hypot(dx,dy)<6||(g.touch&&Math.abs(dy)>Math.abs(dx))) return; // up and down belongs to the page
      g.turning=true;g.from=[dx,dy];this.dent.leave();this.turn.grab(e.timeStamp);if(g.touch) this.canvas.setPointerCapture(e.pointerId);
    }
    this.turn.drag(dx-g.from[0],dy-g.from[1],e.timeStamp);this.on.wake();
  }
  #up(e,good){
    const g=this.grip;
    if(this.pointer?.touch&&e.isPrimary&&e.type!=='lostpointercapture') this.pointer.until=performance.now()+900;
    if(!g||e.pointerId!==g.id) return;
    this.grip=null;this.used=performance.now();this.dent.leave();if(!g.touch) this.canvas.style.cursor='grab';
    if(g.turning) this.turn.drop(e.timeStamp,this.calm.matches);
    else if(good&&g.v!==null&&e.timeStamp-g.t<500&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<6) this.touch(g.v);
    this.on.wake();
  }
  /** A press on the skin at this vertex. Returns the name of the answer. */
  touch(v){
    if(this.calm.matches) return null;
    const d=this.on.body.data,part=d.meta.regions[d.region[v]],x=d.at[v*3];this.quiet=0;
    return this.friend.touch(part,MIDDLE.test(part)&&Math.abs(x)<.025?null:x>0?'L':'R');
  }
  /** Before a picture. dt: seconds since the last one. True when something has moved. */
  step(dt,now){
    const{turn,friend,dent}=this,calm=this.calm.matches,level=this.guard.level;let moved=false;
    if(calm){ // turning by hand is all there is
      if(!friend.still||this.add||!dent.still){this.friend=new Friend();this.dent=new Dent();this.add=null;moved=true;}
      turn.halt(this.on.tight);
    }else turn.step(dt,this.on.tight);
    const by=wrap(turn.az.x-(this.was?.[0]??turn.az.x));if(by||turn.el.x!==this.was?.[1]||turn.room.x!==this.was?.[2]) moved=true;this.was=[turn.az.x,turn.el.x,turn.room.x];
    this.#watch(now,level>0||calm);
    const alone=this.home&&turn.away&&!this.grip&&now-this.used>ALONE*1000;
    if(calm){if(alone){turn.reset();moved=true;}return moved;} // back at once, without a way there
    if(alone) turn.back();
    // Coming home by itself, or because of a key, is not being turned.
    const own=turn.to[0]!==null,v=own||dt<=0?0:by/dt;this.speed+=(v-this.speed)*(1-Math.exp(-dt/.06));if(!v&&Math.abs(this.speed)<4) this.speed=0;
    friend.turned(level<2?this.speed:0);if(by&&level<2) this.on.swing(clamp(-by*.22,-6,6));
    if(!dent.still){dent.step(dt);moved=true;}
    if(!friend.still||this.add){
      friend.step(dt);const next=friend.pose;
      if(friend.busy||!same(next,this.add)){this.quiet=0;moved=true;}else this.quiet++;
      this.add=next;
    }
    return moved;
  }
  /** What the pointer means for the head and for the cursor. */
  #watch(now,blind){
    const p=this.pointer,f=this.friend;if(!p||now>p.until){if(p) this.pointer=null;if(f.seen){f.look(null);this.quiet=0;}return;}
    const at=this.#place(p.x,p.y);if(!at) return;
    if(p.fresh){p.fresh=false;if(at.far<.8) this.used=Math.max(this.used,p.at);if(this.home&&!p.touch&&!this.grip) this.canvas.style.cursor=at.far<.22?'grab':'';}
    // It loses interest in a pointer that only lies there.
    const near=blind||(!this.grip&&now-p.at>6000)?0:1-glide(clamp((at.far-.4)/1.1));
    if(near<=.02){if(f.seen){f.look(null);this.quiet=0;}return;}
    f.look(this.on.move(),lookAt(at.cam,this.on.body.pos('head'),at.x,at.y),near);
  }
  /** The pictures stop because nothing moves: wake up again when a pointer is forgotten or it is time to come home. */
  rest(now){
    const p=this.pointer,due=[p?.until,p&&this.friend.seen&&p.at+6000,this.home&&this.turn.away&&!this.grip&&this.used+ALONE*1000].filter((t)=>t>now&&t<Infinity);
    clearTimeout(this.later);if(due.length) this.later=setTimeout(this.on.wake,Math.min(...due)-now+30);
  }
  free(){this.end.abort();clearTimeout(this.later);}
}
/** Whether two poses look alike. */
function same(a,b){
  if(!a||!b) return a===b;
  const list=(o,n,out)=>{for(const k in o) if(typeof o[k]==='number') out[n+k]=o[k];else list(o[k],n+k,out);return out;},x=list(a,'',{}),y=list(b,'',{});
  for(const k of new Set([...Object.keys(x),...Object.keys(y)])) if(Math.abs((x[k]??0)-(y[k]??0))>(/by|at\d/.test(k)?1e-4:.012)) return false;
  return true;
}
