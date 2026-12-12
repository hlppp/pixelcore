import {valueNoise,makeRng} from './engine/core/rng.js';

export const size=400;
export const shore=x=>258-.365*x+9*Math.sin(x*.019+.2)+3*Math.sin(x*.052);
const pi=Math.PI*2,clip=(x,a,b)=>Math.min(b,Math.max(a,x));
export function rgb(h){return ((255<<24)|((h&255)<<16)|(h&0xff00)|(h>>>16))>>>0;}
const gradient=(stops,steps)=>Array.from({length:steps},(_,i)=>{
 const f=i/(steps-1)*(stops.length-1),j=Math.min(stops.length-2,Math.floor(f)),v=f-j;
 const c=(shift)=>Math.round(((stops[j]>>shift)&255)*(1-v)+((stops[j+1]>>shift)&255)*v);
 return rgb(c(16)<<16|c(8)<<8|c(0));
});
const ocean=gradient([0x1f6481,0x227f94,0x2996a0,0x4eafb0,0x78c4ba,0xaed5c1,0xd0d9b3],36);
const dry=[0xe7bd84,0xeecb93,0xf2d39e,0xf4d8a7,0xf6dcaf].map(rgb);
const wet=[0xc6a77e,0xd3b58a,0xdbc095,0xe2c99c,0xe8cea0].map(rgb);
const froth=[0x9acabd,0xb5d8c8,0xcfe3ce,0xe2eed7,0xf7f5df].map(rgb);
export const crestTarget='water.breakingLip.bright';
// Entries 1 and 2 represent the shoulder and brightest tip of an exposed breaker.
export function crestTones(rule){
 if(!rule||rule.target!==crestTarget)return null;
 const target=parseInt(rule.color.slice(1),16);
 return [0,3,4].map(rank=>{
  const tint=shift=>{
   const source=(froth[rank]>>>shift)&255;
   const tip=(froth[4]>>>shift)&255;
   const channel=(rgb(target)>>>shift)&255;
   return Math.round(source+(channel*source/tip-source)*rule.strength);
  };
  return (0xff000000|(tint(16)<<16)|(tint(8)<<8)|tint(0))>>>0;
 });
}
const W=size,N=W*W;
export function createBeach(tags){
 const rng=makeRng(19041);
 const distance=new Float32Array(N),warp=new Float32Array(N),grain=new Float32Array(N),reef=new Float32Array(N),lace=new Float32Array(N);
 const sand=new Uint32Array(N),rim=new Float32Array(W),shoreWave=new Float32Array(W);
 for(let x=0;x<W;x++){
  rim[x]=shore(x);
  for(let y=0;y<W;y++){
   const k=y*W+x;
   const n=valueNoise(x*.042,y*.095,13)*2-1,detail=valueNoise(x*.22,y*.31,5)*2-1,broad=valueNoise(x*.019,y*.032,22)*2-1;
   distance[k]=rim[x]-y;warp[k]=4.4*n+1.35*detail+2.3*Math.sin(x*.047+y*.021);grain[k]=detail;
   reef[k]=broad*2.8+n*.75;
   lace[k]=valueNoise(x*.105+.35*n,y*.22,71);
   sand[k]=dry[clip(Math.round(2.8+.36*broad+.42*n+.2*detail),1,4)];
  }
 }
 // Wind-combed flecks accumulate in small patches on dry sand.
 for(let k=0;k<620;k++){
  const x=rng.int(0,W-1),y=rng.int(0,W-1);
  if(y<rim[x]+15||valueNoise(x*.042,y*.06,52)<.35)continue;
  const len=rng.int(2,4),clr=rng.pick([dry[1],dry[2],dry[2],rgb(0xf9e2b4)]);
  for(let j=0;j<len&&x+j<W;j++)sand[y*W+x+j]=clr;
 }
 const sine=Float32Array.from({length:2048},(_,i)=>Math.sin(pi*i/2048));
 const sin=r=>sine[(r*325.9493)&2047];
 return (t,out,roles=null,tones=null,features=null,owners=null)=>{
  if(roles)roles.fill(0);
  if(owners)owners.fill(0);
  const a=t*pi/8;
  for(let x=0;x<W;x++){
   const pulse=.5+.5*sin(a+x*.015+.7*sin(x*.037));
   shoreWave[x]=-5+12*pulse*pulse+1.3*sin(a*2-x*.052);
  }
  for(let y=0,k=0;y<W;y++)for(let x=0;x<W;x++,k++){
   const d=distance[k],g=grain[k],w=warp[k],edge=d+shoreWave[x]+.36*w;
   if(d< -18){out[k]=sand[k];if(features)features[k]=tags.sand;continue;}
   if(edge<0){
    const i=Math.round(clip((-edge)*.19+g*.35,0,4));
    out[k]=wet[i];if(features)features[k]=tags.wet;continue;
   }
   const surface=sin(x*.062+y*.255-a*2+1.15*w)+.45*sin(x*.103+y*.33-a*3);
   let shade=32-Math.min(31,Math.max(0,d)*.17)+reef[k]+surface*1.55;
   if(d<26)shade+=1.8*sin(x*.08+y*.49+a+w);
   // Several swell fronts travel shoreward. Crests only break where local depth and curvature permit it.
   const along=d+w+6*sin(x*.022+a*.5)+2.6*sin(x*.073-a);
   const phase=(along/35+t/8+16)%1;
   const crest=sin(phase*pi);
   shade+=2.0*crest;
   let color=ocean[clip(Math.round(shade),0,35)];
   const cell=Math.abs(lace[k]-.5+.095*sin(a+x*.073+y*.16));
   if(edge<15&&cell<.078*(1-edge/19))color=froth[edge<7?3:2];
   if(edge<1.6+g*.6)color=froth[4];
   else if(edge<4+w*.23&&g>-.5)color=froth[3];
   else if(edge<11&&sin(x*.21+y*.44+w+a)+.8*g>1.10-edge*.017)color=froth[2];
   let feature;
   if(features)feature=froth.includes(color)?tags.swash:tags.sea;
   if(d>4){
    const broken=sin(x*.029+y*.036-a)+.54*sin(x*.077+a)+g*.42;
    const distanceToLip=Math.abs(phase-.66)*35;
    const threshold=clip(1.25-d*.005+broken*.9,.05,2.8);
    if(broken>-.32+d*.0053&&distanceToLip<threshold){
     if(owners){
      // The swell phase identifies the travelling front. Each wind envelope
      // has its own breaking section, with the boundary in its quiet trough.
      const front=Math.floor(along/35+t/8+16);
      const packet=Math.floor((x*.029+y*.036-a+pi*.25)/pi);
      owners[k]=1+front*32+packet+8;
     }
     const rank=distanceToLip<threshold*.44&&d<115?4:d<98?3:1;
     const role=rank>=3?rank-2:0;
     if(roles)roles[k]=role;
     if(features)feature=role?tags.bright:tags.dim;
     color=role&&tones?tones[role]:froth[rank];
    }
    else if(d<100&&phase>.49&&phase<.66&&broken>.06&&cell<.069){color=froth[d<60?2:1];if(features)feature=tags.wake;}
    else if(surface>1.19&&g>.12&&d>50){color=ocean[clip(Math.round(shade+4),0,32)];if(features)feature=tags.glint;}
   }
   out[k]=color;
   if(features)features[k]=feature;
  }
 };
}
