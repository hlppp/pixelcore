import {PixelBuf} from './engine/gfx/pixelbuf.js';
import {shadeBuffer} from './engine/gfx/shade.js';
import {setFrame} from './engine/core/scale.js';
setFrame(400,400);
const sun={ambient:{near:[.64,.66,.68],far:[.64,.66,.68]},sun:{dir:[.76,.91],color:[1,.88,.70],intensity:.68,wrap:.82,face:.85},litClamp:1.32};
const tau=Math.PI*2,C=48,F=61;
function art(paint){
 const p=new PixelBuf(100,96),r=Math.round;
 const pen={
  face:(nx=0,ny=0)=>p.brush({z:.45,ztest:false,nx,ny}),
  poly:(points,c)=>p.poly(points.map(([x,y])=>[C+x,F+y]),c),
  line:(x,y,X,Y,c,w=1)=>p.line(r(C+x),r(F+y),r(C+X),r(F+Y),c,w),
  oval:(x,y,rx,ry,c)=>p.ellipse(r(C+x),r(F+y),r(rx),r(ry),c),
  rect:(x,y,w,h,c)=>p.rect(r(C+x),r(F+y),r(w),r(h),c)
 };
 pen.face();paint(pen);
 const pixels=new Uint32Array(shadeBuffer(p,sun).data.buffer),rows=[];
 for(let y=0;y<p.h;y++){
  let x=0;while(x<p.w){
   while(x<p.w&&!p.has(x,y))x++;const start=x;
   while(x<p.w&&p.has(x,y))x++;
   if(start<x)rows.push([start-C,y-F,pixels.subarray(y*p.w+start,y*p.w+x),
    Uint32Array.from({length:x-start},(_,i)=>p.colorAt(start+i,y))]);
  }
 }
 return rows;
}
export function put(out,sprite,x,y,roles=null,features=null,featureRows=null,owners=null,owner=0){
 x=Math.round(x);y=Math.round(y);
 for(let i=0;i<sprite.length;i++){
  const [cx,cy,colors]=sprite[i];
  const X=x+cx,Y=y+cy;
  if(Y<0||Y>=400||X>=400||X+colors.length<=0)continue;
  const left=Math.max(0,-X),right=Math.min(colors.length,400-X);
  if(roles)roles.fill(0,Y*400+X+left,Y*400+X+right);
  if(owners)owners.fill(owner,Y*400+X+left,Y*400+X+right);
  if(features)features.set(featureRows[i].subarray(left,right),Y*400+X+left);
  out.set(left===0&&right===colors.length?colors:colors.subarray(left,right),Y*400+X+left);
 }
}
const coral=0xcc583c,cream=0xf7e3b6,teal=0x2d817c,navy=0x344f54,wood=0xa97e57;
export function umbrella(radius,colors,rotation=0){
 return art(({face,poly,line,oval})=>{
  const cx=-2,cy=-22,n=10;
  face(.4,.45);line(0,0,cx,cy,wood,2);line(1,0,2,-14,0x8d735a);
  const edge=(a)=>[cx+radius*Math.cos(a),cy+radius*.66*Math.sin(a)+3];
  for(let i=0;i<n;i++){
   const a=rotation+i*tau/n,b=a+tau/n,m=(a+b)/2,A=edge(a),B=edge(b),E=edge(m);
   const M=[E[0],E[1]+1],tip=[cx,cy-8];
   face(Math.cos(m)*.64,Math.sin(m)*.66-.35);poly([tip,A,M,B],colors[i%2]);
   // A woven perimeter stripe follows the changing pitch of each fabric panel.
   const at=(pt,f)=>[tip[0]+(pt[0]-tip[0])*f,tip[1]+(pt[1]-tip[1])*f];
   const band=colors[(i+1)%2];
   poly([at(A,.79),at(M,.79),at(B,.79),at(B,.84),at(M,.84),at(A,.84)],band);
   if(Math.sin(m)>.05){face(Math.cos(m)*.4,.72);poly([A,M,B,[B[0],B[1]+3],[M[0],M[1]+4],[A[0],A[1]+2]],colors[i%2]);}
  }
  face(-.36,-.6);oval(cx,cy-8,2,1,cream);line(cx,cy-10,cx,cy-8,wood);
 });
}
export const decor={
 parasol:umbrella(30,[coral,cream],-.15),blueParasol:umbrella(21,[teal,0xe0d9a3],.3),
 towel:art(({poly,line})=>{
  const point=(u,v)=>[-20+u+v*.30,-9-u*.19+v];
  poly([point(0,0),point(36,0),point(36,17),point(0,17)],0x428990);
  for(const u of [2,5,30,33])poly([point(u,0),point(u+1.5,0),point(u+1.5,17),point(u,17)],cream);
  for(let v=1;v<17;v+=3)for(const u of [0,36])line(...point(u,v),...point(u+(u?2:-2),v),cream);
 }),
 blanket:art(({poly,line})=>{
  const P=(u,v)=>[u-.30*v-.5*16,v+.17*u-11];
  poly([P(0,0),P(18,0),P(18,30),P(0,30)],0xb96148);
  for(let y=2;y<30;y+=5)line(...P(1,y),...P(17,y),0xf0b77f);
 }),
 bag:art(({oval,poly,line})=>{line(-3,-5,-3,-10,wood);line(-3,-10,1,-11,wood);line(1,-11,3,-5,wood);poly([[-6,-5],[5,-7],[6,-1],[-4,1]],0xc09054);line(-4,-3,4,-5,0xe1b26f);oval(9,-2,3,2,0xc96e4a);oval(14,-1,3,2,0xd37b51);}),
 castle:art(({rect,poly,oval,line,face})=>{
  const sand=0xe0b781,top=0xf5d5a0;
  function tower(x,y,h,w){face(-.3,-.2);rect(x-w,y-h,w*2,h,sand);face(.61,.25);rect(x+1,y-h,w-1,h,0xcaa16e);face(0,-.8);oval(x,y-h,w,2,top);
   for(let j=-w;j<w;j+=3)rect(x+j,y-h-2,2,2,top);}
  tower(-8,1,8,3);tower(6,-1,10,3);face();poly([[-8,-4],[5,-6],[7,-1],[-7,2]],sand);
  tower(-1,3,12,4);face();rect(-2,-1,3,4,0xa88660);line(-1,-10,-1,-20,wood);poly([[0,-20],[7,-18],[0,-16]],coral);
  oval(12,4,3,2,0xc75a40);rect(9,0,6,4,coral);oval(12,0,3,1,0xedb482);line(15,1,18,-5,teal);
 }),
 chair:art(({face,poly,line,oval})=>{
  const rail=0x926e51,canvas=0xf0dfb4;
  face(.2,.22);line(-9,1,9,8,rail,2);line(9,8,7,-8,rail,2);line(-7,7,10,-1,rail,2);
  poly([[-10,-3],[2,1],[11,-7],[-1,-11]],canvas);
  poly([[-10,-3],[-14,-15],[-3,-19],[1,-7]],canvas);
  for(let j=0;j<3;j++){const x=-12+j*4;line(x,-15-j,x+4,-5-j,0x478f90,2);}
  line(-15,-16,-9,-2,rail,2);line(-3,-20,2,-7,rail,2);
  face(0,-.3);oval(-4,-11,3,3,0xaf7756);oval(-5,-13,3,2,0x5e4134);
  poly([[-6,-10],[-1,-11],[3,-5],[1,-2],[-5,-4]],0xc77355);
  line(1,-3,7,-1,0xb7835e,3);line(7,-1,10,3,0xb7835e,2);
  line(-1,-2,5,1,0xb7835e,3);line(5,1,7,6,0xb7835e,2);
  poly([[-2,-9],[1,-10],[4,-8],[6,-10],[7,-7],[4,-4],[0,-6]],0xf2d99e);line(3,-8,4,-5,0x9e7b5c);
 }),
 float:art(({face,oval,line})=>{
  face(.15,.25);oval(0,1,7,4,0xc96d5c);face(-.25,-.4);oval(0,-1,7,4,0xe59082);
  oval(0,-1,3,2,0x539d9d);line(-5,-3,-3,-4,cream,2);line(4,0,5,1,cream,2);
  oval(-1,-3,2,3,0xb87852);oval(-2,-5,2,2,0x55453c);
  line(-2,-2,-4,0,0xcd9467,2);line(0,-2,3,-3,0xcd9467,2);
 }),
 board:art(({poly,line,oval,face})=>{
  face(-.2,-.25);poly([[-17,8],[-15,4],[7,-6],[15,-7],[18,-6],[16,-3],[-8,9],[-15,10]],0xf5dcb0);
  poly([[-14,8],[11,-5],[16,-5],[-9,8]],0xd0744e);line(-11,7,11,-4,teal);
  line(0,-1,0,-6,0x935b44,2);line(0,-2,-4,1,0xa77151,2);line(1,-3,4,-2,0xb27c53,2);
  oval(0,-7,3,3,teal);oval(-1,-11,2,2,0xa4744e);oval(-1,-12,2,1,0x4a423c);
  line(1,-8,4,-6,0xca8f62,2);line(4,-6,9,-9,0xb77c54);line(9,-12,4,1,0x5e655a);oval(4,1,1,2,0x546358);
 })
};
export const outfits={
 sunhat:{skin:0xc58d61,hair:0x734833,shirt:0xf1d7a3,shorts:0x4b8881,hat:0xd8aa66},
 walker:{skin:0x995f44,hair:0x4f3936,shirt:0xd47150,shorts:navy},
 left:{skin:0xad7759,hair:0x4b3a34,shirt:0x388b92,shorts:0xe1ac69},
 right:{skin:0xd59b71,hair:0x754a35,shirt:0xe7b650,shorts:0xa04f45},
 child:{skin:0xb87856,hair:0x604337,shirt:0xdb8950,shorts:teal,hat:0xd05e42}
};
function person(kind,phase){
 const o=outfits[kind],walk=kind==='sunhat'||kind==='walker',player=kind==='left'||kind==='right';
 const sign=kind==='right'||kind==='walker'?-1:1;
 const a=phase*tau,gait=Math.sin(a),squat=kind==='child'?4+Math.round(1.6*Math.cos(a)):0;
 const bob=walk?Math.round(.8*Math.abs(gait)):player?Math.round(Math.max(0,Math.cos(a))*1.4):0;
 return art(({line,oval,poly,face,rect})=>{
  const Y=y=>y+squat-bob,stroke=(x,y,xx,yy,c,w)=>line(x*sign,y,xx*sign,yy,c,w);
  const stride=walk?gait*4:player?3:2;
  for(const side of [-1,1]){
   const X=side*1.5,foot=side*stride+(kind==='child'?1:0),lift=walk?Math.max(0,side*Math.cos(a))*2:0;
   face(side*.35,.14);
   stroke(X,Y(-9),foot*.65,Y(-4)-lift,o.skin,3);stroke(foot*.65,Y(-4)-lift,foot,-1-lift,o.skin,2);
   stroke(foot,-1-lift,foot+2,0-lift,kind==='sunhat'?0x997854:o.skin,2);
  }
  face(.35,0);stroke(-2,Y(-15),-3-stride*.45,Y(-10),o.skin,2);
  face(-.15,-.04);poly([[-3,Y(-17)],[2,Y(-17)],[4,Y(-13)],[2,Y(-9)],[-3,Y(-9)],[-4,Y(-13)]],o.shirt);
  if(kind==='sunhat'){stroke(-3,Y(-14),2,Y(-14),navy,1);stroke(-3,Y(-12),2,Y(-12),navy,1);}
  face(0,.15);rect(-3,Y(-10),6,3,o.shorts);
  face(-.22,-.19);oval(0,Y(-19),3,3,o.skin);oval(-sign,Y(-21),3,2,o.hair);
  if(o.hat){face(-.25,-.6);oval(0,Y(-21),5,2,o.hat);oval(0,Y(-23),3,2,o.hat);stroke(-2,Y(-22),2,Y(-22),0xa97c50,1);}
  if(kind==='right'){oval(-3*sign,Y(-19),2,2,o.hair);}
  const armX=player?5+4*Math.cos(a):walk?2-stride*.68:5;
  const armY=player?Y(-13)-4*Math.cos(a):walk?Y(-9):Y(-8)+Math.cos(a)*2;
  face(-.24,-.12);stroke(2,Y(-15),4,Y(-12),o.skin,2);stroke(4,Y(-12),armX,armY,o.skin,2);
  if(player){stroke(armX,armY,armX+2,armY-2,wood,1);oval((armX+3)*sign,armY-4,2,3,kind==='left'?0xbd6a46:teal);}
  if(kind==='child'){stroke(armX,armY,armX+2,armY+3,wood,1);oval((armX+2)*sign,armY+3,2,1,teal);}
 });
}
export const actors=Object.fromEntries(Object.keys(outfits).map(k=>[k,Array.from({length:16},(_,i)=>person(k,i/16))]));
export const ball=art(({face,oval})=>{face(-.1,-.4);oval(0,0,2,2,0xea783e);oval(-1,-1,1,1,0xffdf88);});
