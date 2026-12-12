import {beams} from './sunlight.js';
import {W,H,period,build,materials} from './scene.js';

const byId=id=>document.getElementById(id);
const hex=value=>'#'+value.toString(16).padStart(6,'0');
const template=document.documentElement.outerHTML;
let settings=JSON.parse(byId('recipe').textContent);
settings.light??={enabled:false,...Object.fromEntries(beams.map(b=>[b.id,b.strength]))};
let scene=build(settings);
const canvas=byId('art'),ctx=canvas.getContext('2d',{alpha:false});
const image=ctx.createImageData(W,H);
const artOnly=document.documentElement.dataset.view==='art';
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let time=0,lastTick=-1,previous=performance.now(),tool='palette',sampling=false,stroke=null;
const undo=[],redo=[];
let saved=JSON.stringify(settings);
const swatches=new Map();
function render(){
 scene.draw(time,image.data,!artOnly&&byId('view').value==='base');
 ctx.putImageData(image,0,0);
 const tick=Math.floor(time*12+1e-8)%72;
 lastTick=tick;
 byId('time').value=tick;
 byId('clock').value=(tick/12).toFixed(1)+' / 6 s';
}
function playback(active){
 playing=active;previous=performance.now();
 byId('play').textContent=active?'Pause':'Play';
 byId('play').setAttribute('aria-label',active?'Pause animation':'Play animation');
}
function animate(now){
 if(playing&&!document.hidden){
  time=(time+Math.min(.1,(now-previous)/1000))%period;
  if(Math.floor(time*12+1e-8)!==lastTick)render();
 }
 previous=now;requestAnimationFrame(animate);
}
function sync(){
 for(const m of materials){
  const value=settings.colors[m.id]??hex(m.ramp[m.anchor]);
  const {input,label}=swatches.get(m.id);
  input.value=value;label.textContent=value.toUpperCase();
 }
 byId('beams').checked=settings.light.enabled;
 for(const beam of beams){
  const input=byId('beam-'+beam.id);
  input.value=settings.light[beam.id]??beam.strength;input.disabled=!settings.light.enabled;
  byId('value-'+beam.id).value=input.value+'%';
 }
 byId('strength').value=Math.round(settings.wind*100);
 byId('windvalue').value=byId('strength').value+'%';
 byId('undo').disabled=!undo.length;byId('redo').disabled=!redo.length;
}
function remember(before,message,rebuild=true){
 if(before===JSON.stringify(settings))return;
 undo.push(before);if(undo.length>40)undo.shift();redo.length=0;
 if(rebuild)scene=build(settings);
 render();sync();byId('status').textContent=message;
}
function history(from,to){
 if(!from.length||stroke)return;
 to.push(JSON.stringify(settings));settings=JSON.parse(from.pop());
 scene=build(settings);render();sync();byId('status').textContent=from===undo?'Undid last edit':'Restored edit';
}
for(const m of materials){
 const row=document.createElement('label');row.className='row';
 const name=document.createElement('span');name.textContent=m.label;
 const label=document.createElement('span');label.className='hex';label.setAttribute('aria-hidden','true');
 const input=document.createElement('input');input.type='color';input.setAttribute('aria-label',m.label+' base color');
 input.onchange=()=>{
  const before=JSON.stringify(settings);
  if(input.value===hex(m.ramp[m.anchor]))delete settings.colors[m.id];else settings.colors[m.id]=input.value;
  remember(before,m.label+' palette updated');
 };
 row.append(name,label,input);byId(m.id.startsWith('leaves')?'foliage':'facades').append(row);
 swatches.set(m.id,{input,label});
}
byId('view').onchange=render;
byId('beams').onchange=e=>{
 const before=JSON.stringify(settings);settings.light.enabled=e.target.checked;
 remember(before,settings.light.enabled?'Sunbeams enabled':'Sunbeams hidden',false);
};
for(const beam of beams){
 const group=document.createElement('div');group.className='beam-control';
 const label=document.createElement('label');label.className='row';label.textContent=beam.name;
 const input=document.createElement('input');input.type='range';input.id='beam-'+beam.id;
 input.min=0;input.max=100;input.step=1;label.htmlFor=input.id;
 const value=document.createElement('output');value.id='value-'+beam.id;value.htmlFor=input.id;
 label.append(value);group.append(label,input);byId('beam-controls').append(group);
 let before=null;
 input.oninput=()=>{
  before??=JSON.stringify(settings);settings.light[beam.id]=Number(input.value);
  value.value=input.value+'%';render();
 };
 input.onchange=()=>{
  const prior=before??JSON.stringify(settings);settings.light[beam.id]=Number(input.value);
  before=null;remember(prior,beam.name+' sunlight updated',false);
 };
}
let windBefore=null;
byId('strength').oninput=e=>{
 windBefore??=JSON.stringify(settings);settings.wind=Number(e.target.value)/100;
 byId('windvalue').value=e.target.value+'%';render();
};
byId('strength').onchange=e=>{
 const before=windBefore??JSON.stringify(settings);
 settings.wind=Number(e.target.value)/100;windBefore=null;remember(before,'Breeze strength updated',false);
};
byId('undo').onclick=()=>history(undo,redo);byId('redo').onclick=()=>history(redo,undo);
byId('play').onclick=()=>playback(!playing);
byId('time').oninput=e=>{playback(false);time=Number(e.target.value)/12;render();};
for(const tab of document.querySelectorAll('[data-tab]'))tab.onclick=()=>{
 tool=tab.dataset.tab;
 for(const t of document.querySelectorAll('[data-tab]'))t.setAttribute('aria-pressed',String(t===tab));
 for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==tool;
 canvas.classList.toggle('brush-mode',tool==='brush');canvas.parentElement.classList.toggle('brush-mode',tool==='brush');
 sampling=false;byId('sample').setAttribute('aria-pressed','false');
};
byId('sample').onclick=()=>{sampling=!sampling;byId('sample').setAttribute('aria-pressed',String(sampling));};
function point(e){
 const box=canvas.getBoundingClientRect();
 return [Math.floor((e.clientX-box.left)*W/box.width),Math.floor((e.clientY-box.top)*H/box.height)];
}
function dab(x,y){
 const radius=(stroke.size-1)/2;
 for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
  if(dx*dx+dy*dy>(radius+.35)**2)continue;
  const hit=scene.pick(x+dx,y+dy);
  if(!hit||(stroke.locked&&hit.id!==stroke.layer))continue;
  let marks=stroke.marks.get(hit.id);
  if(!marks){marks=new Map();stroke.marks.set(hit.id,marks);}
  const key=hit.x+','+hit.y;
  if(marks.has(key))continue;
  marks.set(key,[hit.x,hit.y,stroke.ink]);
  ctx.fillStyle=scene.brushColor(hit,stroke.rgb,byId('view').value==='base');
  ctx.fillRect(x+dx,y+dy,1,1);
 }
}
canvas.onpointerdown=e=>{
 if(artOnly){playback(!playing);return;}
 if(tool!=='brush'||stroke||e.button!==0)return;
 const [x,y]=point(e),hit=scene.pick(x,y);if(!hit)return;
 if(sampling){byId('ink').value=hex(hit.color);byId('sample').click();byId('status').textContent='Sampled '+hit.name;return;}
 stroke={pointer:e.pointerId,layer:hit.id,name:hit.name,wasPlaying:playing,x,y,marks:new Map(),size:Number(byId('size').value),ink:byId('ink').value};
 stroke.locked=byId('lock-surface').checked;
 const color=parseInt(stroke.ink.slice(1),16);
 stroke.rgb=[color>>16,(color>>8)&255,color&255];
 playback(false);e.preventDefault();
 canvas.setPointerCapture(e.pointerId);dab(x,y);
};
canvas.onpointermove=e=>{
 if(tool!=='brush'||artOnly)return;
 const [x,y]=point(e);
 if(!stroke){const hit=scene.pick(x,y);byId('hit').value=hit?hit.name+' · '+hex(hit.color):'Point to the scene';return;}
 if(stroke.pointer!==e.pointerId)return;
 paintTo(x,y);
};
function paintTo(x,y){
 const n=Math.max(Math.abs(x-stroke.x),Math.abs(y-stroke.y));
 for(let i=1;i<=n;i++)dab(Math.round(stroke.x+(x-stroke.x)*i/n),Math.round(stroke.y+(y-stroke.y)*i/n));
 stroke.x=x;stroke.y=y;
}
function endStroke(e){
 if(!stroke||stroke.pointer!==e.pointerId)return;
 if(e.type==='pointerup')paintTo(...point(e));
 const completed=stroke;stroke=null;
 if(completed.marks.size){
  const prior=JSON.stringify(settings);
  let count=0;
  for(const [layer,changes] of completed.marks){
   const marks=new Map((settings.layers[layer]||[]).map(mark=>[mark[0]+','+mark[1],mark]));
   for(const [key,mark] of changes)marks.set(key,mark);
   settings.layers[layer]=Array.from(marks.values());count+=changes.size;
  }
  const target=completed.marks.size===1?completed.name:completed.marks.size+' surfaces';
  remember(prior,'Painted '+count+' px on '+target);
 }
 render();playback(completed.wasPlaying);
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=endStroke;
canvas.onpointerleave=()=>{if(!stroke)byId('hit').value='Point to the scene';};
function download(art){
 const copy=new DOMParser().parseFromString(template,'text/html');
 copy.getElementById('recipe').textContent=JSON.stringify(settings);
 copy.documentElement.dataset.view=art?'art':'editor';
 copy.title=art?'Brooklyn in October':'Brooklyn in October · Pixelcore Studio';
 const blob=new Blob(['<!doctype html>\n'+copy.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=art?'Brooklyn in October - artwork.html':'Brooklyn in October - editable.html';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),10000);
 if(!art)saved=JSON.stringify(settings);
 byId('status').textContent=art?'Exported animated artwork':'Saved an editable HTML copy';
}
byId('save').onclick=()=>download(false);byId('export').onclick=()=>download(true);
window.addEventListener('beforeunload',e=>{if(!artOnly&&saved!==JSON.stringify(settings)){e.preventDefault();e.returnValue='';}});
window.addEventListener('keydown',e=>{
 if(stroke||e.target.matches('input,select,textarea'))return;
 if(!artOnly&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
  e.preventDefault();if(e.shiftKey)history(redo,undo);else history(undo,redo);
 }else if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();if(!e.repeat)playback(!playing);}
});
sync();playback(playing);render();requestAnimationFrame(animate);
