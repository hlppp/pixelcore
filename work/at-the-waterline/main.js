import {size as W,createBeach,shore,rgb} from './water.js';
import {actors,decor,put,ball} from './figures.js';
import {makeRng} from './engine/core/rng.js';
import {loopT,cycle} from './engine/core/period.js';
export const H=W,period=32;
const T=Math.PI*2,round=Math.round;
const shadowPalette=new Map();
function shaded(c){
 let v=shadowPalette.get(c);
 if(v===undefined){
  const f=(s,b)=>round(((c>>>s)&255)*.76+b);
  v=(0xff000000|(f(16,8)<<16)|(f(8,2)<<8)|f(0,1))>>>0;shadowPalette.set(c,v);
 }
 return v;
}
function ellipse(out,x,y,rx,ry,paint,features=null,id=0){
 for(let j=Math.ceil(y-ry);j<=Math.floor(y+ry);j++){
  if(j<0||j>=W)continue;
  const half=rx*Math.sqrt(Math.max(0,1-((j-y)/ry)**2));
  for(let i=Math.max(0,Math.ceil(x-half));i<=Math.min(W-1,Math.floor(x+half));i++){
   const k=j*W+i;out[k]=paint===null?shaded(out[k]):paint;
   if(features)features[k]=id;
  }
 }
}
function line(out,x,y,X,Y,color,features=null,id=0){
 x=round(x);y=round(y);X=round(X);Y=round(Y);
 const n=Math.max(1,Math.abs(X-x),Math.abs(Y-y));
 for(let k=0;k<=n;k++){const xx=round(x+(X-x)*k/n),yy=round(y+(Y-y)*k/n);if(xx>=0&&xx<W&&yy>=0&&yy<W){const i=yy*W+xx;out[i]=color;if(features)features[i]=id;}}
}
const rng=makeRng(542);
const shells=Array.from({length:75},()=>({x:rng.int(0,W),y:rng.int(108,399),v:rng(),k:rng.int(0,4)})).filter(p=>p.y>shore(p.x)+12);
const dune=[];
for(const [cx,cy,w] of [[-2,395,33],[397,391,28],[132,410,29]]){
 for(let i=0;i<49;i++){
  const x=cx+rng.range(-w,w),y=cy+rng.range(-7,15)+Math.abs(x-cx)*.3;
  const tall=rng.range(3,16),dx=rng.range(-6,5);
  dune.push([x,y,dx,tall,rgb(rng.pick([0xa29b68,0xaeaa6d,0x9e9865,0xc2b77e,0xd4c38c]))]);
 }
}
const shellColor=[0xd0aa7e,0xf7e4c4,0xdfb28c,0xe4bf92,0xe6c18e].map(rgb);
export function build(matching){
 const tags=matching?.tags||{};
 const beach=createBeach(tags);
 return (time,bytes,roles=null,tones=null,features=null,owners=null)=>{
  const t=loopT(time,period),out=new Uint32Array(bytes.buffer,bytes.byteOffset,W*W);
  beach(t,out,roles,tones,features,owners);
  function drawSprite(sprite,x,y){
   const owner=owners&&matching?.locateSprite?.(sprite,round(x),round(y));
   put(out,sprite,x,y,roles,features,matching?.sprites.get(sprite),owners,owner||0);
  }
  for(const s of shells){line(out,s.x,s.y,s.x+2,s.y-1,shellColor[s.k],features,tags.shell);if(s.v>.75)line(out,s.x+1,s.y-2,s.x+3,s.y-2,shellColor[1],features,tags.shell);}
  const boardX=103+round(4*Math.sin(T*t/16)),boardY=87+round(2*Math.sin(T*t/8+.3));
  ellipse(out,boardX+2,boardY+4,12,2.7,null);drawSprite(decor.board,boardX,boardY);
  const swimmerX=221+2*Math.sin(T*t/16+.3),swimmerY=64+1.4*Math.sin(T*t/8-.8);
  drawSprite(decor.float,swimmerX,swimmerY);
  // Walking parallel to the swash, the two figures keep their own pace and leave paired impressions.
  const walkers=[['sunhat',cycle(t,period,1,.19)*444-22,26,1],['walker',422-cycle(t,period,1,.52)*444,39,-1]];
  for(const [,x,offset,dir] of walkers)for(let i=1;i<=7;i++){
   const anchor=(dir>0?Math.floor(x/5):Math.ceil(x/5))*5-dir*i*5;
   const y=shore(anchor)+offset+((Math.round(anchor/5)&1)?1.7:-1);
   line(out,anchor,y,anchor+dir*1.8,y-1,rgb(i<4?0xd6b184:0xe1bf8c),features,tags.print);
  }
  const leftX=209+round(2*Math.cos(t*T/4)),rightX=271-round(2*Math.cos(t*T/4));
  const players=[['left',leftX,290,cycle(t,period,8,.20)],['right',rightX,280,cycle(t,period,8,.70)]];
  const path=cycle(t,period,8,.20),there=path<.5,u=there?path*2:2-2*path;
  const bx=(leftX+11)*(1-u)+(rightX-11)*u,by=289-10*u,bz=17+19*4*u*(1-u);
  // An unfinished moat and a small pile of excavated sand.
  const sandEdge=rgb(0xd6b485),sandLip=rgb(0xfbe1ad);
  for(let i=0;i<31;i++){const a=.5+i*.153,b=a+.14;line(out,314+20*Math.cos(a),351+9*Math.sin(a),314+20*Math.cos(b),351+9*Math.sin(b),sandEdge,features,tags.moat);}
  ellipse(out,331,357,5,2,sandLip,features,tags.moat);
  const objects=[];
  function add(sprite,x,y,shadowW=0,shadowH=0,ox=3,oy=0,depth=y){
   if(shadowW)ellipse(out,x+ox,y+oy,shadowW,shadowH,null);
   objects.push({sprite,x,y,depth});
  }
  add(decor.towel,77,334,0,0,0,0,320);add(decor.blanket,356,191,0,0,0,0,180);
  add(decor.parasol,68,330,26,11,12,4);add(decor.blueParasol,352,191,19,8,10,3);
  add(decor.bag,103,338,7,2,2,1);add(decor.chair,112,352,12,5,5,2);
  for(const [kind,x,offset] of walkers){
   const y=shore(x)+offset,phase=cycle(t,period,kind==='sunhat'?28:30,kind==='sunhat'?.05:.67);
   add(actors[kind][Math.floor(phase*16)],x,y,5,2.2,3.5,1);
  }
  for(const [kind,x,y,phase] of players)add(actors[kind][Math.floor(phase*16)],x,y,5,2.4,4,1);
  ellipse(out,bx+4,by+1,2.4,1.2,null);
  add(ball,bx,by-bz,0,0,0,0,by+1);
  add(decor.castle,314,351,10,3,4,0);add(actors.child[Math.floor(cycle(t,period,10)*16)],297,356,4,2,3,1);
  for(const o of objects.sort((a,b)=>a.depth-b.depth))drawSprite(o.sprite,o.x,o.y);
  for(const [x,y,dx,h,c] of dune){line(out,x,y,x+dx*.6,y-h*.54,c,features,tags.grass);line(out,x+dx*.6,y-h*.54,x+dx,y-h,c,features,tags.grass);}
 };
}
