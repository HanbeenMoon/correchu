// The figure on a page. One WebGL canvas paints for every place that shows a figure; each place is a plain 2D canvas.
//
//   const figure = await showFigure(canvas, {move:'box_squat'});
//   figure.play(); figure.seek(1.2); figure.set({mirror:true, wrong:true, az:40}); figure.free();
//
//   friendly: 'home' | 'page'   people may turn and touch it (hands.mjs); without it a figure takes no notice of anybody
import{readBody,Body}from'./body.mjs';
import{Move}from'./pose.mjs';
import{Painter,LOOKS,camera,frame}from'./view.mjs';
import{add,clamp,dot,mul}from'./math.mjs';
import{things}from'./things.mjs';
import{MOVES,BASES}from'./moves/index.mjs';
import{Plumb}from'./plumb.mjs';
import{Hands}from'./hands.mjs';

let studio=null;
/** Loads the body once and keeps one painter for the whole page. */
export function openStudio(url=new URL('./body.bin',import.meta.url)){
  return studio??=(async()=>{
    const r=await fetch(url);if(!r.ok) throw new Error('figure file missing');
    const data=readBody(await r.arrayBuffer()),canvas=document.createElement('canvas'),s={data,painter:new Painter(canvas,data),canvas,shown:new Map(),friends:new Set()};
    // The graphics can be taken away, by sleep or by a restart of their driver. The browser gives them back only to who asks, and empty.
    canvas.addEventListener('webglcontextlost',(e)=>e.preventDefault());
    canvas.addEventListener('webglcontextrestored',()=>{s.painter=new Painter(canvas,data);for(const again of s.shown.keys()) again();});
    return s;
  })().catch((e)=>{studio=null;throw e;});
}
/** The moment that shows best what a movement is: when it reaches the pose people get wrong. */
export function keyTime(move){
  const at=move.data.key??[].concat(move.data.wrong?.at??[])[0],s=move.steps.find((x,i)=>i&&x.to===at)??move.steps[1]??move.steps[0];
  return s.t1;
}
const dark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;};

/** Points the whole movement passes through, so that the picture never has to move. */
export function reachOf(move,extra=[]){
  const pts=[],b=move.body,n=Math.max(1,Math.min(14,Math.ceil(move.duration*2)));
  for(let i=0;i<=n;i++){move.apply(move.duration*i/n);for(let v=0;v<b.data.count;v+=61) pts.push(b.vertex(v));}
  return pts.concat(extra);
}
/** Enough of the skin to see where the body ends just now, as shares of all its points. */
const FEW=Array.from({length:120},(_,i)=>(i+.5)/120);
/** The few of these points that can stick out, seen from any side: the farthest in 120 directions. */
export function outline(points){
  const out=new Set();
  if(points.length) for(const e of[-1.1,-.5,0,.5,1.1]) for(let a=0;a<6.28;a+=.262){
    const x=Math.sin(a)*Math.cos(e),y=Math.sin(e),z=Math.cos(a)*Math.cos(e);let far=-Infinity,at=null;
    for(const p of points){const d=p[0]*x+p[1]*y+p[2]*z;if(d>far){far=d;at=p;}}
    out.add(at);
  }
  return[...out];
}

/** A close view cuts the body: it fades towards the sides and the bottom instead of ending at an edge. */
function vanish(ctx,w,h){
  ctx.globalCompositeOperation='destination-in';
  for(const[x,y,X,Y]of[[0,0,w*.18,0],[w,0,w*.82,0],[0,h,0,h*.82]]){const g=ctx.createLinearGradient(x,y,X,Y);g.addColorStop(0,'#0000');g.addColorStop(1,'#000');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
  ctx.globalCompositeOperation='source-over';
}
/** Where the bob hangs: between the feet, just off the floor; over a body that lies or kneels, a hand above it. */
function hangAt(b,points){
  const l=b.pos('foot_L'),r=b.pos('foot_R'),low=Math.max(l[1],r[1])<.16,hips=b.pos('root');
  if(low&&hips[1]>.5) return[(l[0]+r[0])/2,0,(b.pos('toe_L')[2]+b.pos('toe_R')[2])/2-.06];
  const c=b.pos('spine02'),x=(hips[0]+c[0])/2,z=(hips[2]+c[2])/2;let top=0;
  for(const p of points) if(Math.hypot(p[0]-x,p[2]-z)<.22) top=Math.max(top,p[1]);
  return[x,top+.07,z];
}

export async function showFigure(canvas,options={}){
  const studio=await openStudio(),{data,canvas:source}=studio,ctx=canvas.getContext('2d');
  const o={move:null,pose:null,mirror:false,wrong:false,trace:false,glass:0,beads:false,focus:null,aim:null,loop:true,speed:1,az:null,el:null,zoom:1,pad:[.06,.07,.06,.09],floor:true,look:null,line:false,lineAt:null,lineFrom:0,friendly:null,...options};
  const body=new Body(data),plumb=new Plumb();let double=null,first=null,move=null,lens=null,scenery=null,time=0,playing=false,last=0,raf=0,alive=true,w=0,h=0,dirty=true,hang=null,hands=null;
  const events={};

  function load(){
    const d=typeof o.move==='string'?MOVES[o.move]:o.move;
    if(!d&&!o.pose) throw new Error(`no movement ${o.move}`);
    move=new Move(body,d??{poses:{still:o.pose},steps:[{to:'still'}]},{mirror:o.mirror,bases:BASES});
    double=first=null;scenery=things(move);fit();time=Math.min(time,move.duration);dirty=true;
  }
  function fit(){
    if(!move||!w) return;
    const v={az:0,el:6,fov:18,...(move.data.view??{})};if(o.mirror) v.az=-v.az;
    const reach=reachOf(move,scenery.points);
    lens=frame(reach,{az:v.az,el:v.el,fov:v.fov},w,h,o.pad);
    lens.home=[v.az,v.el];if(hands){hands.turn.own=[o.az??v.az,o.el??v.el];hands.turn.room=null;}move.apply(0);lens.bob=hangAt(body,reach);
    lens.pivot=[0,1,2].map((i)=>{let a=Infinity,b=-Infinity;for(const p of reach){a=Math.min(a,p[i]);b=Math.max(b,p[i]);}return(a+b)/2;});
    lens.reach=reach;
    if(v.near){ // small movements: one part of the body fills the picture, within the margins
      const[part,span]=v.near,[l,t,r,b]=o.pad,far=span/2/Math.tan(v.fov*Math.PI/360)/Math.min(1,Math.min(1-t-b,(1-l-r)*w/h)/.84),c=camera({...lens,far},w,h),px=2*c.tan[1]*far;
      lens.reach=[];lens.pivot=body.pos(part).slice();lens.far=far;lens.at=add(lens.pivot,add(mul(c.x,-(l-r)/2*px*w/h),mul(c.y,(t-b)/2*px)));
    }
  }
  /** The camera now. Seen from another side, the body turns about its own middle and keeps its place in the picture; what would stick out makes it step back. */
  function lensNow(given=null){
    const t=hands?.turn,az=(o.az??lens.home[0])+(t?.az.x??0),el=(o.el??lens.home[1])+(t?.el.x??0),room=given??(!t||o.aim?1:(t.room??={x:tight(),v:0}).x);let at=o.aim??lens.at;
    if(!o.aim&&(az!==lens.home[0]||el!==lens.home[1])){const a=camera({...lens,az:lens.home[0],el:lens.home[1]},w,h),b=camera({...lens,az,el},w,h),d=lens.at.map((x,i)=>x-lens.pivot[i]);at=['x','y','z'].reduce((p,k)=>add(p,mul(b[k],dot(d,a[k]))),lens.pivot);}
    return camera({...lens,at,az,el,far:lens.far*room/o.zoom},w,h);
  }
  /** How much further away it would have to stand for that, 1 or more. A chest that turns to look reaches further than the movement does, and so does a leg that swings after a touch: for these it goes back a little, not all the way, or every touch would pull at the picture. */
  function tight(){
    if(!hands.turn.away||o.aim||o.zoom!==1) return 1;
    const far=(points)=>{let k=1;for(let i=0;i<3;i++){const c=lensNow(k);k=Math.max(1,k*points.reduce((n,p)=>{const[x,y]=c.to(p);return Math.max(n,Math.abs(x/w*2-1),Math.abs(y/h*2-1));},0)/.9);}return k;};
    const room=far(lens.edge??=outline(lens.reach));
    return hands.add&&lens.reach.length?clamp(far(FEW.map((i)=>body.vertex(Math.floor(i*data.count)))),room,room*1.12):room;
  }
  function size(){
    const d=Math.min(2,devicePixelRatio||1),r=hands?.guard.level?Math.max(.75,d*.6):d,W=Math.round(canvas.clientWidth*r),H=Math.round(canvas.clientHeight*r);
    if(W===w&&H===h) return;
    w=W;h=H;if(w&&h){canvas.width=w;canvas.height=h;fit();}dirty=true;
  }
  function draw(){
    if(!alive||!w||!h||!move) return;
    const wrong=o.wrong&&Boolean(move.data.wrong),itself=wrong&&Boolean(move.data.view?.line); // beside a line of its own the figure makes the mistake itself; a jaw behind a jaw would not show
    const state=move.apply(time,{wrong:itself,add:hands?.add??null}),look=o.look??LOOKS[dark()?'dark':'light'];
    hands?.friend.fit(move,state);let ghost=null;
    if(wrong&&!itself){double??=new Move(new Body(data),move.data,{mirror:o.mirror,bases:BASES});double.apply(time,{wrong:true});ghost=double.body;}
    else if(o.trace){first??=new Move(new Body(data),move.data,{mirror:o.mirror,bases:BASES});first.apply(0);ghost=first.body;}
    const cam=lensNow(),set=scenery.at(move);
    studio.painter.paint({body,ghost,trace:!wrong||itself,cam,look,solids:set.solids,shade:set.shade,focus:o.focus??(move.data.focus??[]).map((n)=>o.mirror?n.replace(/_(L|R)$/,(m,s)=>s==='L'?'_R':'_L'):n),glass:o.glass,beads:o.beads,dent:hands&&!hands.dent.still?hands.dent:null,spot:o.floor?[lens.at[0],lens.at[2],set.spot,set.floor]:null},w,h);
    ctx.clearRect(0,0,w,h);
    const view=move.data.view??{},before=view.line,hang=(p,size=1)=>{const[x,y]=cam.to(p),[,y1]=cam.to([p[0],p[1]+.1,p[2]]);plumb.draw(ctx,{x,floor:y,soft:!o.line,from:o.lineFrom*h/canvas.clientHeight,unit:(y-y1)/10*size,color:look.line,width:1.6*Math.min(2,devicePixelRatio||1)});}; // some movements follow a line that hangs in front of the body
    if(o.line&&!before) hang(o.lineAt??lens.bob);
    o.under?.(ctx,cam,{w,h,state,move,look});
    ctx.drawImage(source,0,source.height-h,w,h,0,0,w,h);
    if(view.near) vanish(ctx,w,h);
    if(before) hang(before,.55);
    o.over?.(ctx,cam,{w,h,state,move,look});
    events.frame?.({time,state,cam,w,h});
    dirty=false;
    return state;
  }
  let step=-1,running=false; // running: the picture before was only a moment ago
  function tick(now){
    raf=0;if(!alive) return;
    const gap=now-last,dt=Math.max(0,Math.min(.3,gap/1000));last=now;
    if(hands){if(running) hands.guard.picture(gap,!hands.friend.still||hands.turn.away||Boolean(hands.grip));if(w&&hands.step(dt,now)) dirty=true;}
    size();
    if(playing&&move.duration){
      time+=dt*o.speed*(hands?.friend.pace??1);
      if(time>=move.duration){if(o.loop) time%=move.duration;else{time=move.duration;playing=false;events.end?.();}}
      dirty=true;
    }
    if((o.line||move.data.view?.line)&&!plumb.still){plumb.step(Math.min(.1,dt));dirty=true;}
    if(dirty){const s=draw();if(s&&s.step!==step){step=s.step;events.step?.(s);}}
    running=playing||o.live||(o.line&&!plumb.still)||hands?.moving;if(running) ask(false);else hands?.rest(now);
  }
  // Going on, the clock runs from picture to picture: started anew each time, it would lose whatever the page did in between.
  const ask=(fresh=true)=>{if(!raf&&alive){if(fresh){last=performance.now();running=false;}raf=requestAnimationFrame(tick);}};
  const watch=new ResizeObserver(()=>{size();if(!playing) draw();});watch.observe(canvas);
  const theme=matchMedia('(prefers-color-scheme: dark)'),retint=()=>{dirty=true;ask();};theme.addEventListener('change',retint);studio.shown.set(retint,()=>[w,h]);
  /** The skin under a point of the screen: a vertex, or null. */
  function skin(clientX,clientY,reach=15){
    const box=canvas.getBoundingClientRect(),c=lensNow(),X=(clientX-box.left)/box.width*w,Y=(clientY-box.top)/box.height*h,near=reach*w/box.width;
    let best=null,score=Infinity;
    for(let v=0;v<data.count;v+=2){
      const k=data.region[v];if(!k) continue;
      const p=body.vertex(v),[x,y]=c.to(p),d=Math.hypot(x-X,y-Y);if(d>near) continue;
      const s=Math.hypot(p[0]-c.eye[0],p[1]-c.eye[1],p[2]-c.eye[2])*60+d; // the skin nearest to the eye wins
      if(s<score){score=s;best=v;}
    }
    return best;
  }
  if(o.friendly) hands=new Hands(canvas,o.friendly,{body,move:()=>move,lens:()=>lensNow(),tight,size:()=>[w,h],skin,wake:()=>ask(),swing:(v)=>{if(o.line) plumb.poke(v);}});
  size();load();draw();if(hands?.moving) ask();
  const figure={
    canvas,get move(){return move;},get time(){return time;},get duration(){return move.duration;},get playing(){return playing;},
    on(name,fn){events[name]=fn;return this;},
    play(){if(matchMedia('(prefers-reduced-motion: reduce)').matches&&!o.always) return;playing=true;if(!o.loop&&time>=move.duration) time=0;ask();},
    pause(){playing=false;},
    seek(t){time=Math.max(0,Math.min(move.duration,t));dirty=true;if(!playing) return draw();},
    set(next){
      const before=lens?.home,reload='move'in next||'pose'in next||('mirror'in next&&next.mirror!==o.mirror);Object.assign(o,next);
      if(reload) load();
      if(hands){const t=hands.turn;
        if(reload&&hands.home) t.reset(); // another movement begins on the side that shows it best
        else if(reload&&t.away&&o.az===null&&before&&lens) t.az.x+=before[0]-lens.home[0]; // the other way round, but seen from where it was seen
        if(!hands.home&&('az'in next||'el'in next)) t.reset();
        if(reload||'az'in next) hands.was=null; // that was no hand
        if(lens) t.own=[o.az??lens.home[0],o.el??lens.home[1]];
      }
      dirty=true;if(!playing) draw();
    },
    refresh(){dirty=true;if(!playing) draw();},
    /** Lets the plumb line swing. */
    poke(v=26){if(!o.line||matchMedia('(prefers-reduced-motion: reduce)').matches) return;plumb.poke(v);ask();},
    /** The part of the body under a point of the screen: a region name of the body file, or null. */
    part(clientX,clientY){const v=skin(clientX,clientY);return v===null?null:data.meta.regions[data.region[v]];},
    /** World point -> CSS pixels on the canvas, for labels and dimension lines. */
    at(p){const c=lensNow(),[x,y]=c.to(p);return[x/w*canvas.clientWidth,y/h*canvas.clientHeight];},
    /** The graphics were taken away: what was drawn since then is empty. */
    get lost(){return studio.painter.gl.isContextLost();},
    /** How it is seen now, turned by hand or not. */
    get view(){return[(o.az??lens.home[0])+(hands?.turn.az.x??0),(o.el??lens.home[1])+(hands?.turn.el.x??0)];},
    /** Whether somebody is busy with it. */
    get busy(){return hands?.busy??false;},
    /** So many degrees round, for keys. */
    turn(by){if(!hands) return;hands.turn.by(by,hands.calm.matches);dirty=true;ask();},
    hands,body,free(){
      alive=false;hands?.free();studio.friends.delete(figure);cancelAnimationFrame(raf);watch.disconnect();theme.removeEventListener('change',retint);studio.shown.delete(retint);
      // One large picture, such as a card, would leave a large canvas behind, and every small figure pays for it.
      const need=[1,1];for(const size of studio.shown.values()) size().forEach((x,i)=>{need[i]=Math.max(need[i],x);});
      if(source.width*source.height>2*need[0]*need[1]) [source.width,source.height]=need;
    },
  };
  if(hands) studio.friends.add(figure);
  return figure;
}
