import { sunlight } from './sunlight.js';
import { applyPatches } from './edit/patch.js';
import { PixelBuf } from './engine/gfx/pixelbuf.js';
import { shadeBuffer } from './engine/gfx/shade.js';
import { createField } from './engine/live/field.js';
import { setFrame } from './engine/core/scale.js';

export const W=480, H=300, period=6;
setFrame(W,H);
const environment={ambient:{near:[.55,.61,.68],far:[.57,.63,.68]},sun:{dir:[.72,.78],color:[1,.85,.66],intensity:.66,face:.83,wrap:.86},litClamp:1.3};
let seed=81325;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const range=(a,b)=>a+random()*(b-a), int=(a,b)=>Math.floor(range(a,b+1)), pick=a=>a[int(0,a.length-1)];
const round=Math.round;
let pb;
const rect=(x,y,w,h,c)=>pb.rect(round(x),round(y),round(w),round(h),c);
const line=(x,y,xx,yy,c,w=1)=>pb.line(round(x),round(y),round(xx),round(yy),c,w);
const oval=(x,y,rx,ry,c)=>pb.ellipse(round(x),round(y),round(rx),round(ry),c);
const poly=(p,c)=>pb.poly(p,c);
const face=(nx=0,ny=0,ao=0)=>pb.brush({z:.52,ztest:false,nx,ny,ao});
const iron=0x343a3c, ironlit=0x63685e, glass=0x35474b;
const stones=[
  [0xab7565,0xb98472,0xce9b7e,0x8b625c,0x664f50],
  [0xb9785b,0xc68969,0xdb9e76,0x97634f,0x684e49],
  [0xc08e76,0xcc9e84,0xe2b79a,0xa68071,0x78625c],
  [0xa46050,0xb56c53,0xcb8a68,0x905949,0x6e4a46],
  [0xa39b80,0xb8ae90,0xd1c3a1,0x8b8976,0x64675e]
];
function course(x,y,w,h,p,brick){
 face();rect(x,y,w,h,p[0]);
 const ch=brick?4:9, cw=brick?11:31;
 for(let row=0;row<h/ch;row++){
  const yy=y+row*ch;
  for(let xx=x-(row%2)*Math.floor(cw/2); xx<x+w;xx+=cw){
   const left=Math.max(xx,x), right=Math.min(xx+cw-1,x+w);
   if(right-left<2)continue;
   if(random()<(brick?.32:.2)){face(range(-.08,.08),range(-.08,.08));rect(left,yy+1,right-left,Math.min(ch-1,y+h-yy-1),pick([p[0],p[1],p[0]]));}
   if(random()<(brick?.15:.5)){face(.15,.18);rect(left,yy,Math.min(right-left,int(4,cw)),1,p[0]);}
  }
 }
 face();
}
function mould(x,y,w,p){
 face(0,-.65);rect(x-2,y,w+4,2,p[2]);face();rect(x-1,y+2,w+2,2,p[1]);
 face(.2,.64,40);rect(x,y+4,w,2,p[3]);face();
}
function windowAt(x,y,w,h,p,style,lit=false){
 face();rect(x-2,y-1,w+4,h+4,p[3]);rect(x-1,y,w+2,h+2,p[2]);rect(x,y+1,w,h,iron);
 const pane=lit?pick([0xc6a179,0xd0aa80]):pick([glass,0x44595a,0x526362,0x475958]);
 rect(x+2,y+3,w-4,h-4,pane);
 // Stepped glints in the upper sash and fabric at different heights behind the lower glass.
 const mid=y+Math.floor(h*.49);
 if(!lit){
  poly([[x+2,y+3],[x+w-3,y+3],[x+w-3,y+6],[x+5,mid-1],[x+2,mid-1]],pick([0x637a79,0x78908c,0x6e817d]));
  if(random()<.7)rect(x+3,mid+2,int(2,4),h-(mid-y)-4,0x9c9c89);
 }
 if(random()<.57){const dh=int(4,Math.max(5,Math.floor(h*.44)));rect(x+2,y+2,w-4,dh,pick([0xae9e83,0x89958a,0xbaa58a]));line(x+2,y+dh+2,x+w-3,y+dh+2,p[4]);}
 rect(x+1,mid,w-2,2,iron);rect(x+2,mid,w-4,1,p[3]);
 if(style===2||style===4)rect(x+(w>>1),y+2,1,h-2,p[4]);
 if(style===1 || style===3){mould(x-1,y-4,w+2,p);}
 else {poly([[x-3,y],[x-2,y-3],[x+w/2,y-6],[x+w+2,y-3],[x+w+3,y]],p[1]);line(x-2,y-3,x+w/2,y-6,p[2]);}
 mould(x-2,y+h+1,w+4,p);
}
function railing(x,y,xx,yy,n){
 line(x,y-13,xx,yy-13,iron,2);line(x,y-15,xx,yy-15,ironlit);
 for(let i=0;i<=n;i++){let a=i/n,X=x+(xx-x)*a,Y=y+(yy-y)*a;line(X,Y-12,X,Y,iron);if(i%2===0)rect(X-1,Y-9,3,2,iron);}
}
function door(x,y,w,p,c){
 const h=34;face();rect(x-4,y-4,w+8,h+7,p[1]);oval(x+w/2,y,w/2+4,9,p[1]);oval(x+w/2,y,w/2+1,7,p[4]);
 rect(x-1,y,w+2,h+1,p[4]);oval(x+w/2,y,w/2-1,5,0x76908b);line(x+2,y,x+w-2,y,iron);line(x+w/2,y-5,x+w/2,y,iron);
 rect(x+1,y+2,w-2,h-2,c);
 for(let i=0;i<2;i++){let ax=x+3+i*Math.floor((w-4)/2);rect(ax,y+4,(w>>1)-5,13,0x354646);rect(ax+1,y+5,(w>>1)-7,8,0x69807b);rect(ax,y+20,(w>>1)-5,10,p[4]);rect(ax+1,y+21,(w>>1)-7,7,c);}
 rect(x+w/2+1,y+17,2,2,0xe9be73);
 for(const ax of [x-4,x+w+1]){rect(ax,y+2,3,h-1,p[2]);rect(ax-1,y+1,5,3,p[1]);}
}
function stoop(x,y,w,p){
 const steps=7;
 for(let i=0;i<steps;i++){
  const X=x-i*2,Y=y+i*3;
  face(0,.5);rect(X,Y,w+4,4,p[3]);face(0,-.7);rect(X,Y,w+4,1,p[2]);
 }
 face();railing(x+1,y,x-12,y+18,6);railing(x+w+1,y,x+w-12,y+18,6);
 for(const X of [x-12,x+w-12]){rect(X-1,y+3,3,17,iron);oval(X,y+2,2,2,ironlit);}
}
function cornice(x,y,w,p){
 face();rect(x,y+10,w,6,p[3]);rect(x,y+3,w,8,p[1]);
 for(let i=x+3;i<x+w-2;i+=7){rect(i,y+7,3,6,p[3]);rect(i-1,y+6,4,4,p[2]);rect(i,y+12,2,2,p[4]);}
 mould(x-2,y,w+4,p);line(x,y+16,x+w-1,y+16,p[2]);
}
function fireEscape(x,y,w){
 for(let i=0;i<2;i++){const Y=y+i*48;
  for(let j=0;j<=w;j+=4)line(x+j,Y-9,x+j,Y,iron);
  line(x,Y-10,x+w,Y-10,ironlit);line(x,Y-9,x+w,Y-9,iron);
  rect(x-2,Y,w+4,3,iron);line(x+1,Y+3,x+7,Y+7,iron);line(x+w-6,Y+7,x+w,Y+3,iron);
  const ax=x+(i?5:w-5), bx=x+(i?w-7:6);
  line(ax,Y+2,bx,Y+39,iron,2);line(ax+6,Y+2,bx+6,Y+39,iron);
  for(let k=0;k<9;k++){let u=k/9,X=ax+(bx-ax)*u,B=Y+3+37*u;line(X,B,X+7,B,iron);}
 }
}
function house(x,w,y,id,p=stones[id]){
  course(x,y,w,242-y,p,id===1||id===3);
 const foundation=220;rect(x,foundation,w,22,p[3]);mould(x,foundation-3,w,p);
 for(let bx=x+7;bx<x+w-12;bx+=27){rect(bx,227,17,10,p[4]);rect(bx+2,229,13,7,glass);for(let j=3;j<16;j+=4)rect(bx+j,228,1,9,iron);}
 const xs=[x+11,x+Math.floor(w*.405),x+w-28];
 for(let row=0;row<2;row++)for(let j=0;j<3;j++){windowAt(xs[j],y+25+row*46,17,29,p,id,random()<.15);}
 if(id===2){ // projecting sandstone oriel: a broad middle face and two canted returns
  const X=x+46,Y=151;poly([[X-6,Y+7],[X+3,Y],[X+38,Y],[X+47,Y+7],[X+47,217],[X-6,217]],p[1]);
  face(-.72,0);rect(X-5,Y+8,10,58,p[1]);face(.7,0);rect(X+36,Y+7,10,59,p[1]);face();
  for(const [a,b] of [[-2,8],[9,22],[35,8]])windowAt(X+a,Y+13,b,37,p,2);
  mould(X-7,Y+3,56,p);mould(X-7,215,56,p);
 } else for(const X of xs.slice(1))windowAt(X,166,18,36,p,id);
 const dx=x+10;door(dx,184,22,p,[0x4d655c,0x704837,0x45665e,0x704b40,0x4c6963][id]);
 cornice(x,y,w,p);stoop(dx-1,218,25,p);
}
const treeSpecs=[
 {x:42,y:253,height:166,width:64,kind:0,seed:1854},
 {x:292,y:252,height:153,width:58,kind:1,seed:8203},
 {x:460,y:250,height:137,width:42,kind:2,seed:719}
];
const leaves=[
 [0x796e39,0x9b8737,0xb89a37,0xd6ad41,0xe9bf4d,0xf4d56b,0xf9df90],
 [0x835039,0xa35c31,0xc57132,0xdb8535,0xe99f49,0xf5b759,0xf5c77b],
 [0x787143,0x8d853a,0xab993e,0xc3ac43,0xd9bc52,0xefce62,0xf3db87]
];
function tree(s,pal){
 seed=s.seed; pb=new PixelBuf(W,H);face();const {x,y,height:h,width:w,kind}=s,tips=[];
 // The branch graph owns the leaves, so the gaps between limbs remain open.
 const coordinate=(a,b)=>[x+a*w,y-b*h];
 function branch(P,Q,thick){
  const [x0,y0]=P,[x2,y2]=Q, sign=x2>x0?1:-1;
  const x1=(x0+x2)*.5+range(-3,3),y1=(y0+y2)*.5+2;
  const r=thick/2;
  face(.15,0);poly([[x0-r,y0],[x0+r,y0],[x1+r*.7,y1],[x2+Math.max(.6,r*.28),y2],[x2-.7,y2],[x1-r*.65,y1]],0x5a5146);
  line(x0-r*.6,y0-1,x1-r*.5,y1,0x8e775d,Math.max(1,Math.floor(r*.55)));line(x1,y1,x2,y2,0x675b49,Math.max(1,Math.floor(r*.42)));
  if(thick>5){line(x0+1,y0-3,x1+sign,y1+3,0x524d44);line(x0-1,y0-8,x0-2,y0-14,0xa3896b);}
 }
 const trunk=[[0,0],[-.025,.26],[.04,.44],[-.045,.61],[.02,.81],[-.025,.96]].map(([a,b])=>coordinate(a,b));
 for(let i=0;i<trunk.length-1;i++)branch(trunk[i],trunk[i+1],8.5-i*1.5);
 const arms=[[-.36,.76,2],[.28,.71,2],[-.075,.86,3],[-.86,.64,2],[-.68,.84,3],[-.45,.94,3],[-.15,1,4],[.18,.97,4],[.43,.90,3],[.82,.73,2],[.92,.59,2],[.54,.58,1],[-.58,.55,1]];
 for(const [a,b,row] of arms){
  let A=trunk[row],B=coordinate(a*.64,b-.13),C=coordinate(a+range(-.08,.08),b+range(-.035,.035));
  branch(A,B,4.6);branch(B,C,2.7);
  for(let j=0;j<6;j++){
   let t=range(.14,1),base=[B[0]+(C[0]-B[0])*t,B[1]+(C[1]-B[1])*t];
   const tip=[base[0]+range(-.24,.24)*w,base[1]-range(4,15)];
   branch(base,tip,1.4);tips.push({tip,base,arm:C});
  }
  tips.push({tip:C,base:B,arm:C});
 }
 const wood=pb;
 tips.sort((a,b)=>b.tip[1]-a.tip[1]);
 for(const tuft of tips){
  // A compact surface owns every shade of this spray, including the colors behind its neighbors.
  tuft.left=Math.floor(tuft.tip[0])-18;
  tuft.top=Math.floor(tuft.tip[1])-18;
  tuft.surface=new PixelBuf(37,37);
  pb=tuft.surface;
  const X=tuft.tip[0]-tuft.left,Y=tuft.tip[1]-tuft.top;
  const R=range(6,11)*(kind===2?.88:1),tone=int(1,3);
  for(let l=0;l<11;l++){
   const a=range(0,6.283),d=range(0,1),xx=X+Math.cos(a)*R*d,yy=Y+Math.sin(a)*R*.73*d;
   const value=Math.max(0,Math.min(6,tone+Math.round((Y-yy)*.23+(X-xx)*.13)+int(-1,1)));
   face((xx-X)/R,(yy-Y)/R);
   const r=range(2.6,5.1),v=range(2,3.9);
   poly([[xx-r,yy],[xx-r+1,yy-v+1],[xx-1,yy-v],[xx+1,yy-v-1],[xx+r,yy-1],[xx+r-1,yy+v-1],[xx+1,yy+v],[xx-2,yy+v+1]],pal[value]);
   if(random()<.62)line(xx-2,yy-2,xx,yy-3,pal[Math.min(value+1,6)]);
  }
 }
 for(const tuft of tips.filter((_,i)=>i%2===0)){
  pb=tuft.surface;
  const X=tuft.tip[0]-tuft.left,Y=tuft.tip[1]-tuft.top;
  face(-.3,-.4);
  line(X-3,Y-6,X-1,Y-7,pal[int(4,6)]);
  line(X+5,Y+2,X+7,Y+1,pal[int(2,5)]);
 }
 pb=wood;
 face();poly([[x-6,y+1],[x-3,y-3],[x+2,y-4],[x+5,y+1]],0x5b5549);
 return {wood,tips,spec:s};
}
function fence(x,xx,y){
 if(xx<=x)return;
 line(x,y-11,xx,y-11,iron);line(x,y-3,xx,y-3,iron);
 for(let px=x;px<=xx;px+=4){rect(px,y-12,1,15,iron);if((px-x)%8===0){rect(px-1,y-13,3,1,iron);rect(px,y-14,1,1,ironlit);}}
 for(const px of [x,xx]){rect(px-1,y-14,3,17,iron);oval(px,y-15,2,2,iron);}
}
function bike(x,y){
 const c=0x647e78;
 for(const dx of [-9,10]){oval(x+dx,y,7,7,iron);oval(x+dx,y,5,5,0x9f9789);oval(x+dx,y,4,4,0xb1aa97);line(x+dx-3,y+3,x+dx+3,y-3,0x8f9083);}
 const pts=[[-9,0],[-3,-9],[2,0],[-9,0],[7,-8],[-3,-9]];
 for(let i=1;i<pts.length;i++)line(x+pts[i-1][0],y+pts[i-1][1],x+pts[i][0],y+pts[i][1],c);
 line(x+2,y,x+7,y-8,c,2);line(x+10,y,x+6,y-12,iron);line(x+5,y-12,x+10,y-12,iron);line(x-3,y-9,x-5,y-12,iron);rect(x-7,y-13,6,2,iron);
}
function street(palettes){
 seed=107;pb=new PixelBuf(W,H);face();
 rect(0,0,W,H,0xbcd3d1);
 for(const [x,y,w] of [[15,19,60],[179,12,52],[344,18,41]]){rect(x,y,w,2,0xd8e0d7);rect(x+12,y-2,w*.45,2,0xd8e0d7);}
 const roofs=[[19,32,38],[112,35,42],[198,24,32],[303,30,41],[425,35,31]];
 for(const [x,y,w] of roofs){rect(x,y,w,40,0x939d98);rect(x-1,y-1,w+2,2,0xa9afa3);rect(x+7,y-8,5,8,0x929f9a);}
 // A small rooftop tank behind the cornices.
 const tx=348;for(const d of [-9,8])line(tx+d,24,tx+d*1.25,44,0x687871,2);
 rect(tx-12,12,24,18,0x8c8875);for(let i=-10;i<=10;i+=4)rect(tx+i,13,1,16,0x99937c);
 rect(tx-12,17,24,1,0x6b746d);rect(tx-12,25,24,1,0x6b746d);poly([[tx-15,13],[tx,5],[tx+15,13]],0x737c74);
 rect(0,238,W,37,0xbab4a4);
 for(let y=243;y<269;y+=10)line(0,y,W,y,0xa7a596);
 for(let j=-20;j<W+20;j+=38){line(j,242,j-10,252,0xa4a598);line(j+19,253,j+6,267,0xa4a598);}
 const houses=[[-68,108,51,0],[40,109,36,1],[149,112,45,2],[261,115,39,3],[376,114,54,4]];
 for(const [x,w,y,id] of houses){
  for(let j=0;j<2;j++){let X=x+15+j*48;rect(X,y-10-j*3,8,13+j*3,palettes[id][3]);rect(X-2,y-12-j*3,12,3,palettes[id][1]);}
  house(x,w,y,id,palettes[id]);
 }
 fireEscape(299,101,46);
 // Differing signs of habitation along the block.
 for(const [x,y,w] of [[85,141,16],[194,149,14],[419,160,16]]){
  for(let k=0;k<13;k++){const xx=x+int(0,w),yy=y-int(1,5);line(xx,y,xx-1,yy,pick([0x586950,0x70744f,0x81784d]));if(k%3===0)rect(xx-1,yy-1,2,2,0xb16c50);}
  rect(x-1,y,w+2,3,0x895e4b);rect(x-2,y,w+4,1,0xb48663);
 }
 rect(123,130,14,7,0x78817c);rect(122,129,16,2,0xc6bda6);
 for(let k=0;k<4;k++)line(125,131+k,131,131+k,k%2?0x626c68:0x9c9f90);
 rect(134,132,2,2,0xc1b8a3);
 for(const [x,w] of houses)fence(x+44,x+w-6,243);
 // Sidewalk tree pits, with iron grates set flush with the slab.
 for(const s of treeSpecs){oval(s.x+7,s.y+1,17,3,0x9b998c);rect(s.x-11,s.y-2,25,5,0x65695d);
  for(let xx=s.x-9;xx<s.x+14;xx+=3)line(xx,s.y-2,xx-2,s.y+2,0x878778);}
 rect(0,268,W,3,0xd5ccb4);rect(0,271,W,4,0x8b8c82);rect(0,275,W,25,0x737b7b);rect(0,275,W,2,0x646f70);
 for(let x=13;x<W;x+=34)line(x,268,x-1,273,0x999a8e);
 for(let i=0;i<105;i++){let x=int(0,W),y=int(278,299);rect(x,y,int(2,9),1,pick([0x78807e,0x6e7778]));}
 for(let i=0;i<140;i++){const x=int(0,W-1),y=random()<.73?int(266,277):int(245,265);line(x,y,x+int(1,3),y-(random()<.5?1:0),pick([0xb9a05d,0xc09258,0x9a7651,0xd1b066]));}
 bike(121,248);
 const hx=348,hy=258;rect(hx-4,hy-1,8,2,0x53574f);rect(hx-3,hy-11,6,11,0xa6543e);oval(hx,hy-11,3,3,0xbd6846);rect(hx-4,hy-10,8,2,0x814b3d);rect(hx-5,hy-7,10,3,0x9b563f);rect(hx-2,hy-7,1,7,0xd18a5a);
 return pb;
}
// Retain opaque runs from each separately lit surface. One offset moves the entire surface.
function baseImage(surface){
 const bytes=surface.albedo.slice();
 for(let i=3;i<bytes.length;i+=4)bytes[i]=255;
 return new Uint32Array(bytes.buffer);
}
// Foliage interrupts the haze. Its light-facing facets still catch a rim of direct sun.
function reception(surface,i,kind){
 const k=i*4;
 const normal=((128-surface.aux[k+2])*.62+(128-surface.aux[k+3])*.78)/127;
 const ao=(surface.mat?.[i*2+1]??0)/255;
 const body=kind==='leaf'?.56:kind==='wood'?.62:.99;
 return Math.round(255*Math.max(.12,Math.min(1,body+normal*.28-ao*.52)));
}
function makeStamp(surface,left,top,kind,identify){
 const base=baseImage(surface);
 const receive=Uint8Array.from({length:surface.w*surface.h},(_,i)=>reception(surface,i,kind));
 const colors=new Uint32Array(shadeBuffer(surface,environment).data.buffer);
 const runs=[];
 for(let y=0;y<surface.h;y++){
  let x=0;
  while(x<surface.w){
   while(x<surface.w&&!surface.has(x,y))x++;
   const from=x;
   while(x<surface.w&&surface.has(x,y))x++;
   if(x>from)runs.push({x:left+from,y:top+y,colors:colors.subarray(y*surface.w+from,y*surface.w+x),base:base.subarray(y*surface.w+from,y*surface.w+x),receive:receive.subarray(y*surface.w+from,y*surface.w+x)});
  }
 }
 if(identify)for(const row of runs)row.features=Uint16Array.from(row.base,c=>identify(kind,c));
 return runs;
}
function stamp(output,runs,dx,dy,field='colors'){
 for(const run of runs){
  const x=run.x+dx,y=run.y+dy;
  if(y<0||y>=H)continue;
  const values=run[field],start=Math.max(0,-x),end=Math.min(values.length,W-x);
  if(start===0&&end===values.length)output.set(values,y*W+x);
  else if(end>start)output.set(values.subarray(start,end),y*W+x+start);
 }
}
function castShadow(bg,runs,spec){
 for(const run of runs)for(let i=0;i<run.colors.length;i++){
  const x=run.x+i,y=run.y;
  if(x<0||x>=W||y>spec.y)continue;
  const sx=x+18+round((spec.y-y)*.10),sy=y+13;
  if(sx<W&&sy<241)bg.setAo(sx,sy,85);
  const gx=round(spec.x+(x-spec.x)*.64+(spec.y-y)*.39),gy=round(spec.y+2+(spec.y-y)*.068+(x-spec.x)*.026);
  if(gx>=0&&gx<W&&gy>=242&&gy<268)bg.setAo(gx,gy,120);
 }
}
export const materials=[
 ...leaves.map((r,i)=>({id:'leaves-'+i,label:['Left tree','Middle tree','Right tree'][i],ramp:r,anchor:3})),
 ...stones.map((r,i)=>({id:'stone-'+i,label:['West row house','Brick row house','Bay-front brownstone','Fire-escape row house','East row house'][i],ramp:r,anchor:0}))
];
function tintRamp(material,settings){
 const color=settings.colors[material.id];
 if(!color)return material.ramp;
 const target=parseInt(color.slice(1),16),base=material.ramp[material.anchor];
 return material.ramp.map(tone=>{
  let result=0;
  for(const shift of [16,8,0]){
   const b=(base>>shift)&255,t=(target>>shift)&255,v=(tone>>shift)&255;
   const channel=v<b?t*v/b:t+(255-t)*(v-b)/(255-b);
   result=(result<<8)|Math.round(channel);
  }
  return result;
 });
}
export function build(settings,identify){
 function layer(id,name,buf,left=0,top=0){
  applyPatches([{name:id,width:buf.w,height:buf.h,albedo:buf.albedo,aux:buf.aux}],settings);
  const layer={id,name,buf,left,top,dx:0,dy:0};
  return layer;
 }
 const ramps=materials.map(m=>tintRamp(m,settings));
 const bg=street(ramps.slice(3)),woodStamps=[],tufts=[];
 const streetLayer=layer('street','Street and façades',bg);
 const woodLayers=[];
 const leafLayers=[];
 for(const spec of treeSpecs){
  const treeArt=tree(spec,ramps[spec.kind]);
  woodLayers.push(layer('wood-'+spec.kind,materials[spec.kind].label+' · branches',treeArt.wood));
  const wood=makeStamp(treeArt.wood,0,0,'wood',identify);
  castShadow(bg,wood,spec);
  woodStamps.push(wood);
  for(const [index,{tip,base,arm,left,top,surface}] of treeArt.tips.entries()){
   const piece=layer('leaf-'+spec.kind+'-'+index,materials[spec.kind].label+' · cluster '+(index+1),surface,left,top);
   leafLayers.push(piece);
   const runs=makeStamp(surface,left,top,'leaf',identify);
   if(identify)for(const run of runs)run.owner=new Uint16Array(run.colors.length).fill(leafLayers.length);
   castShadow(bg,runs,spec);
   const height=(spec.y-tip[1])/spec.height;
   const twigX=tip[0]-base[0],twigRise=base[1]-tip[1];
   tufts.push({runs,piece,
    // Sprays on one limb lean together. Longer twigs flex a little further and recover later.
    armX:arm[0]+(spec.y-arm[1])*.24,
    tipX:tip[0]+(spec.y-tip[1])*.24-Math.min(22,Math.hypot(twigX,twigRise))*.8,
    reach:Math.min(1.15,height),twigX,twigRise
   });
  }
 }
 const back=new Uint32Array(shadeBuffer(bg,environment).data.buffer);
 const base=baseImage(bg);
 const backgroundFeatures=identify?Uint16Array.from(base,c=>identify('street',c)):null;
 const originalReceive=Uint8Array.from({length:W*H},(_,i)=>reception(bg,i,'street'));
 const receive=new Uint8Array(W*H),rays=sunlight(W,H);
 for(const wood of woodStamps){
  if(identify)stamp(backgroundFeatures,wood,0,0,'features');
  stamp(back,wood,0,0);stamp(base,wood,0,0,'base');stamp(originalReceive,wood,0,0,'receive');
 }
 const wind=createField('wave',{length:320,speed:320/period,axis:'x',amp:1,ragged:0});
 const followingGust=createField('wave',{length:165,speed:330/period,axis:'x',amp:1,ragged:0});
 const shared=new Float32Array(2),follow=new Float32Array(2);
 const drawOrder=[streetLayer,...woodLayers,...leafLayers];
 function pick(x,y){
  for(let i=drawOrder.length-1;i>=0;i--){
   const s=drawOrder[i],lx=x-s.left-s.dx,ly=y-s.top-s.dy;
   if(s.buf.has(lx,ly))return {id:s.id,name:s.name,x:lx,y:ly,color:s.buf.colorAt(lx,ly)};
  }
  return null;
 }
 function draw(seconds,output,baseOnly=false,features=null,beforeLight=null,owners=null){
  const time=((seconds%period)+period)%period;
  wind.time=followingGust.time=Math.floor(time*12+1e-8)/12;
  const pixels=new Uint32Array(output.buffer,output.byteOffset,W*H);
  const lighting=!baseOnly&&settings.light?.enabled;
  pixels.set(baseOnly?base:back);
  if(features)features.set(backgroundFeatures);
  if(owners)owners.fill(0);
  if(lighting){rays.update(settings.light);receive.set(originalReceive);}
  for(const tuft of tufts){
   wind.at(tuft.armX,0,shared);followingGust.at(tuft.tipX,0,follow);
   const lean=shared[0]*tuft.reach;
   const bend=(lean*.075+follow[0]*.042);
   // Small-angle rotation at the twig joint moves the spray's center along the tangent.
   const dx=tuft.piece.dx=round((lean*1.45+tuft.twigRise*bend)*settings.wind);
   const dy=tuft.piece.dy=round(tuft.twigX*bend*settings.wind);
   stamp(pixels,tuft.runs,dx,dy,baseOnly?'base':'colors');
   if(features)stamp(features,tuft.runs,dx,dy,'features');
   if(owners)stamp(owners,tuft.runs,dx,dy,'owner');
   if(lighting)stamp(receive,tuft.runs,dx,dy,'receive');
  }
  if(beforeLight)beforeLight();
  if(lighting)for(let i=0;i<W*H;i++)rays.illuminate(output,i*4,i,receive[i]);
 }
 function brushColor(hit,color,baseOnly=false){
  if(baseOnly)return "rgb("+color.join(",")+")";
  const buf=byId.get(hit.id).buf;
  const offset=(hit.y*buf.w+hit.x)*4;
  const rgb=buf.albedo.slice(offset,offset+3);
  buf.albedo.set(color,offset);
  try{
   const {data}=shadeBuffer(buf,environment,{x:hit.x,y:hit.y,w:1,h:1});
   if(settings.light?.enabled){
    const s=byId.get(hit.id),at=(s.top+s.dy+hit.y)*W+s.left+s.dx+hit.x;
    rays.illuminate(data,0,at,receive[at]);
   }
   return 'rgb('+data[0]+','+data[1]+','+data[2]+')';
  }finally{buf.albedo.set(rgb,offset);}
 }
 const byId=new Map(drawOrder.map(s=>[s.id,s]));
 return {draw,pick,brushColor,leafLayers};
}
