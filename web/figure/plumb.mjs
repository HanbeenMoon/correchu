// The plumb line: a thread from the top of the picture with a bob near the floor. It sways when something moves and settles.
import{rad}from'./math.mjs';

export class Plumb{
  constructor(){this.a=0;this.v=0;}
  /** A push in degrees per second; it swings out and comes to rest. */
  poke(v){this.v+=v;}
  get still(){return Math.abs(this.a)<.02&&Math.abs(this.v)<.05;}
  step(dt){
    for(let left=Math.min(dt,.1);left>0;left-=.008){const h=Math.min(.008,left);this.v+=(-34*this.a-1.9*this.v)*h;this.a+=this.v*h;}
    if(this.still) this.a=this.v=0;
  }
  /** x: where it hangs, floor: y of the bob's tip, in canvas pixels. unit: pixels of one centimetre there. soft: the thread comes out of nothing, for a small picture that does not begin at the top of the window. from: it only appears below this height, for a picture that reaches under a menu. */
  draw(ctx,{x,floor,unit,color,width=1.5,top=0,soft=false,from=0}){
    const long=Math.max(0,floor-top)-unit*1.2,a=rad(this.a),r=unit*1.55;
    ctx.save();ctx.translate(x,top);ctx.rotate(-a);
    ctx.strokeStyle=ctx.fillStyle=color;ctx.lineWidth=width;ctx.lineCap='round';
    if(soft&&long>0){const g=ctx.createLinearGradient(0,0,0,long);g.addColorStop(0,color+'00');g.addColorStop(.45,color);ctx.strokeStyle=g;}
    else if(from>0&&long>from){const g=ctx.createLinearGradient(0,0,0,long);g.addColorStop(from/long,color+'00');g.addColorStop(Math.min(1,from*1.5/long),color);ctx.strokeStyle=g;}
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,long-r*3.1);ctx.stroke();
    ctx.translate(0,long-r*3.1);
    ctx.beginPath();ctx.moveTo(-r*.28,0);ctx.lineTo(r*.28,0);ctx.lineTo(r*.34,r*.5);
    ctx.bezierCurveTo(r*1.25,r*.8,r*1.05,r*1.9,0,r*3.1);ctx.bezierCurveTo(-r*1.05,r*1.9,-r*1.25,r*.8,-r*.34,r*.5);
    ctx.closePath();ctx.fill();ctx.restore();
  }
}
