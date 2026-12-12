import {build,period} from './main.js';
import {size,crestTarget,crestTones,rgb} from './water.js';
import {featureBrush} from './feature-brush.js';

const el=id=>document.getElementById(id);
const template=document.documentElement.outerHTML;
const artOnly=document.documentElement.dataset.mode==='art';
const recipe=JSON.parse(el('recipe').textContent);
const brush=featureBrush(recipe.rules.find(r=>r.target===crestTarget)??null);
const canvas=el('art'),ctx=canvas.getContext('2d',{alpha:false});
const frame=ctx.createImageData(size,size),display=ctx.createImageData(size,size);
const colors=new Uint32Array(display.data.buffer),roles=artOnly?null:new Uint8Array(size*size);
const draw=build(),sample=new Set(),fps=12;
let elapsed=0,tick=0,previous=performance.now(),playing=artOnly&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
let pointer=null,lastSaved=JSON.stringify(brush.applied);
const status=message=>{el('status').textContent=message;};
const readRule=()=>({target:crestTarget,operation:'tintMaterial',color:el('ink').value,strength:Number(el('strength').value)/100});
function useRule(rule){
 if(!rule)return;
 el('ink').value=rule.color;el('strength').value=Math.round(rule.strength*100);
}
function sync(){
 const pending=!!brush.pending;
 el('hex').value=el('ink').value.toUpperCase();el('percent').value=el('strength').value+'%';
 el('play').textContent=playing?'Pause':'Play';el('play').disabled=pending&&!brush.preview;
 el('time').disabled=pending&&!brush.preview;el('guide').disabled=brush.preview;
 el('next').disabled=!pending;
 el('next').textContent=brush.preview?'Apply to matching crests':'Preview matching crests';
 el('discard').hidden=!pending;
 el('undo').disabled=pending||!brush.canUndo;el('redo').disabled=pending||!brush.canRedo;
 el('save').disabled=el('export').disabled=pending;
 el('rule').hidden=!brush.applied;el('edit').disabled=el('remove').disabled=pending;
 if(brush.applied)el('chip').style.backgroundColor=brush.applied.color;
}
function present(){
 if(artOnly){ctx.putImageData(frame,0,0);return;}
 display.data.set(frame.data);
 if(el('guide').checked&&!brush.preview){
  for(let i=0;i<roles.length;i++)if(roles[i])colors[i]=rgb(0xda378b);
 }
 if(brush.pending&&!brush.preview){
  const tones=crestTones(brush.pending);
  for(const i of sample)if(roles[i])colors[i]=tones[roles[i]];
 }
 ctx.putImageData(display,0,0);
}
function render(){
 draw(tick/fps,frame.data,roles,crestTones(brush.displayed));present();
 el('time').value=tick;el('clock').value=(tick/fps).toFixed(1)+' / '+period+' s';
}
function play(on){playing=on;previous=performance.now();sync();}
function animate(now){
 if(playing&&!document.hidden){
  elapsed=(elapsed+Math.min(.1,Math.max(0,(now-previous)/1000)))%period;
  const next=Math.floor(elapsed*fps);
  if(next!==tick){tick=next;render();}
 }
 previous=now;requestAnimationFrame(animate);
}
el('play').onclick=()=>play(!playing);
el('time').oninput=e=>{play(false);tick=Number(e.target.value);elapsed=tick/fps;render();};
el('guide').onchange=present;
function updateTint(){
 if(brush.pending)brush.revise(readRule());
 sync();render();
}
el('ink').oninput=el('strength').oninput=updateTint;
function point(e){
 const b=canvas.getBoundingClientRect();
 return [Math.floor((e.clientX-b.left)*size/b.width),Math.floor((e.clientY-b.top)*size/b.height)];
}
function dab(x,y){
 for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
  const X=x+dx,Y=y+dy;
  if(dx*dx+dy*dy>10||X<0||Y<0||X>=size||Y>=size)continue;
  const i=Y*size+X;if(roles[i])sample.add(i);
 }
}
function pathTo(x,y){
 const dx=x-pointer.x,dy=y-pointer.y,steps=Math.max(1,Math.abs(dx),Math.abs(dy));
 for(let j=1;j<=steps;j++)dab(pointer.x+Math.round(dx*j/steps),pointer.y+Math.round(dy*j/steps));
 pointer.x=x;pointer.y=y;
 if(sample.size&&!brush.pending){brush.sample(readRule());sync();}
 present();
}
function sampled(){
 if(sample.size)status('Crest sampled. Preview the other bright edges that would inherit this color.');
 else status('This stroke missed the bright edge of a breaking wave. Turn on Show eligible crests or select an example.');
}
canvas.onpointerdown=e=>{
 if(artOnly){play(!playing);return;}
 if(e.button!==0||pointer)return;
 if(brush.preview){status('Apply or discard this preview before taking another sample.');return;}
 e.preventDefault();play(false);canvas.setPointerCapture(e.pointerId);
 const [x,y]=point(e);pointer={id:e.pointerId,x,y};pathTo(x,y);
};
canvas.onpointermove=e=>{if(pointer?.id===e.pointerId)pathTo(...point(e));};
function finish(e){
 if(pointer?.id!==e.pointerId)return;
 if(e.type==='pointerup')pathTo(...point(e));
 pointer=null;sampled();
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
el('example').onclick=()=>{
 play(false);brush.discard();sample.clear();render();
 // Pick an exposed crest near the middle of the sea at this frame.
 let best=-1,nearest=Infinity;
 for(let i=0;i<roles.length;i++)if(roles[i]===2){
  const d=(i%size-size*.43)**2+(Math.floor(i/size)-size*.28)**2;
  if(d<nearest){nearest=d;best=i;}
 }
 if(best>=0){dab(best%size,Math.floor(best/size));brush.sample(readRule());}
 sync();present();sampled();
};
el('next').onclick=()=>{
 if(!brush.pending)return;
 if(brush.preview){
  brush.apply();sample.clear();status('Rule applied. Every bright breaking crest now inherits this tint.');
 }else{
  brush.setPreview(true);el('guide').checked=false;
  status('Preview only. Play or scrub forward to inspect another breaker, then apply or discard.');
 }
 sync();render();
};
el('discard').onclick=()=>{brush.discard();sample.clear();useRule(brush.applied);sync();render();status('Sample discarded.');};
el('edit').onclick=()=>{
 play(false);useRule(brush.applied);brush.sample(brush.applied);brush.setPreview(true);el('guide').checked=false;
 sync();render();status('Adjust the tint, then apply to replace the current rule.');
};
el('remove').onclick=()=>{brush.remove();sync();render();status('Crest tint removed.');};
function history(redo){
 if(brush.pending||pointer)return;
 if(redo)brush.redo();else brush.undo();
 useRule(brush.applied);sync();render();status(brush.applied?'Crest tint restored.':'Original crests restored.');
}
el('undo').onclick=()=>history(false);el('redo').onclick=()=>history(true);
function download(art){
 if(brush.pending)return;
 const doc=new DOMParser().parseFromString(template,'text/html');
 doc.documentElement.dataset.mode=art?'art':'editor';
 doc.getElementById('recipe').textContent=JSON.stringify({version:1,rules:brush.applied?[brush.applied]:[]});
 const url=URL.createObjectURL(new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='At the Waterline - '+(art?'artwork':'editable')+'.html';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),10000);if(!art)lastSaved=JSON.stringify(brush.applied);
 status(art?'Exported animated artwork.':'Saved an editable copy.');
}
el('save').onclick=()=>download(false);el('export').onclick=()=>download(true);
window.addEventListener('beforeunload',e=>{
 if(!artOnly&&(brush.pending||lastSaved!==JSON.stringify(brush.applied))){e.preventDefault();e.returnValue='';}
});
window.addEventListener('keydown',e=>{
 if(e.target.closest('input,select,button')||pointer)return;
 if(!artOnly&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();history(e.shiftKey);}
 else if(e.code==='Space'&&!el('play').disabled){e.preventDefault();if(!e.repeat)play(!playing);}
});
useRule(brush.applied);sync();render();requestAnimationFrame(animate);
