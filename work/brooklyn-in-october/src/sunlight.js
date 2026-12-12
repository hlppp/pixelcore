// Fixed-camera sunlight. Each opening has a feathered core, a softer fringe and a footprint that
// widens toward the sidewalk. The three strengths are independent of all material and paint data.
export const beams=[
 {id:'west',name:'West stoops',start:-31,width:17,strength:85},
 {id:'center',name:'Bay windows',start:119,width:10,strength:52},
 {id:'east',name:'East sidewalk',start:284,width:21,strength:32}
];
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);};

export function sunlight(width,height){
 const masks=beams.map(({start,width:opening})=>{
  const mask=new Uint8Array(width*height);
  for(let y=0;y<height;y++){
   const depth=y/height,axis=start+y*.53,spread=opening*(.73+.9*depth);
   const air=.75+.25*smooth(y/52);
   for(let x=0;x<width;x++){
    const distance=(x-axis)/spread;
    const core=1-smooth((Math.abs(distance)-.23)/.9);
    const fringe=1-smooth(Math.abs(distance+.67)/1.35);
    mask[y*width+x]=Math.round(255*air*(.80*core+.20*fringe));
   }
  }
  return mask;
 });
 const intensity=new Uint8Array(width*height);
 // Direct sunlight brightens the surface; a smaller amount of golden air lifts the deepest shade.
 const channels=[0,1,2].map((channel)=>{
  const table=new Uint8Array(256*256);
  const direct=[.45,.29,.095][channel],air=[.24,.155,.045][channel];
  for(let power=0;power<256;power++)for(let color=0;color<256;color++){
   const amount=power/255;
   table[(power<<8)+color]=Math.round(color+(255-color)*(1-Math.exp(-amount*(air+direct*color/165))));
  }
  return table;
 });
 let lastKey;
 function update(light){
  const powers=beams.map(b=>light?.enabled?(light[b.id]??b.strength)/100:0);
  const key=powers.join(',');
  if(key===lastKey)return;
  lastKey=key;
  for(let i=0;i<intensity.length;i++){
   intensity[i]=Math.min(255,Math.round(masks[0][i]*powers[0]+masks[1][i]*powers[1]+masks[2][i]*powers[2]));
  }
 }
 function illuminate(data,offset,position,response){
  const power=Math.round(intensity[position]*response/255)<<8;
  if(!power)return;
  for(let c=0;c<3;c++)data[offset+c]=channels[c][power+data[offset+c]];
 }
 return {update,illuminate};
}
