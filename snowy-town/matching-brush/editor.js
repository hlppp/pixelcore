import { scenes } from './scenes.js';
import { indexFrame, recognize, localMark, drawSample, drawMark } from './marks.js';

const el = id => document.getElementById(id);
const template = document.documentElement.outerHTML;
const artOnly = document.documentElement.dataset.mode === 'art';
const recipe = JSON.parse(el('recipe').textContent), saved = recipe.rules || {};
let lastSaved = JSON.stringify(saved);
const canvas = el('art'), ctx = canvas.getContext('2d');
const instances = new Map(), histories = new Map(), fps=12;
let key,scene,image,ids,owners,forms,indexTime,time,playing,lastTick;
let strokes=[], undone=[], active=null, mark=null, preview=false, editing=null, sampleTime=0, hover='';
// The visible window in artwork px, reported by pan.js. Scenes with setView() redraw their depth planes for it.
let view=null;
const palette=()=>saved[key]||{};
const history=()=>histories.get(key);
const drafted=()=>!!(editing||strokes.length||undone.length);
const label=target=>scene.features.entries[scene.features.byKey.get(target)]?.label||target;
function setRules(rules) {
  history().past.push(palette()); history().future.length=0; saved[key]=rules;
}
function resetDraft() {
  strokes=[]; undone=[]; active=null; mark=null; editing=null; preview=false;
}
function setPlay(on) {
  playing=on; lastTick=performance.now(); el('play').textContent=on?'Pause':'Play';
}
function controls() {
  const draft=drafted();
  el('apply').disabled=!mark || !!active;
  el('apply').dataset.action=editing?'edit':preview?'apply':'preview';
  el('apply').textContent=preview?(editing?'Save changes':'Apply matches'):'Preview matches';
  el('one').hidden=!!editing;
  el('one').disabled=!strokes.length || !!active;
  el('back').hidden=!preview || !!editing;
  el('discard').hidden=!draft;
  el('scene').disabled=el('save').disabled=el('export').disabled=draft;
  el('time').disabled=el('play').disabled=draft && !preview;
  el('undo').disabled=draft ? (preview||!!active||!strokes.length) : !history().past.length;
  el('redo').disabled=draft ? (preview||!!active||!undone.length) : !history().future.length;
  el('size').disabled=preview||!!active;
  el('diameter').value=el('size').value+'px';
  el('hex').value=el('ink').value; el('percent').value=el('strength').value+'%';
}
function list() {
  const box=el('rules'); box.replaceChildren();
  for(const [key,rule] of Object.entries(palette())) {
    const row=document.createElement('div'), edit=document.createElement('button');
    const chip=document.createElement('i'), remove=document.createElement('button');
    row.className='row'; const target=rule.target||key;
    const tip=rule.strokes?.at(-1)||rule; chip.style.background=tip.color;
    edit.append(chip,label(target)+(rule.scope==='one'||rule.scope==='local'?' · local':''));
    edit.disabled=remove.disabled=drafted();
    edit.title='Edit paint color and opacity';
    edit.onclick=()=>{
      setPlay(false); editing=key; mark=structuredClone(rule); mark.target=target; preview=true;
      el('ink').value=tip.color; el('strength').value=Math.round(tip.strength*100);
      status(rule.strokes?'Editing the last stroke in this mark.':'Editing a saved tint.'); refresh();
    };
    remove.textContent='[x]'; remove.setAttribute('aria-label','Remove '+label(target));
    remove.onclick=()=>{const rules={...palette()}; delete rules[key]; setRules(rules);refresh();};
    row.append(edit,remove); box.append(row);
  }
  if(!box.childElementCount)box.textContent='No marks saved yet.';
}
function status(message) { el('status').textContent=message; }
function refresh() { controls(); list(); render(); }

// Version-one editable files can still display and edit their saved tints.
function legacyTint(bytes,target,rule) {
  const id=scene.features.byKey.get(target), rgb=parseInt(rule.color.slice(1),16);
  const channels=[rgb>>16,(rgb>>8)&255,rgb&255];
  for(let p=0;p<ids.length;p++)if(ids[p]===id) {
    const i=p*4, delta=.2126*bytes[i]+.7152*bytes[i+1]+.0722*bytes[i+2]-rule.anchor;
    for(let c=0;c<3;c++)bytes[i+c]+=(Math.max(0,Math.min(255,channels[c]+delta))-bytes[i+c])*rule.strength;
  }
}
function render() {
  let copies=0;
  // A draft's sampled pixels are screen positions, so depth planes hold still until it is applied or discarded.
  if(view && !drafted() && scene.setView?.(view))forms=null;
  scene.draw(time,image.data,ids,()=>{
    if(indexTime!==time || !forms) {forms=indexFrame(scene,ids,owners);indexTime=time;}
    for(const [id,rule] of Object.entries(palette())) {
      if(id===editing)continue;
      if(rule.strokes)drawMark(scene,forms,image.data,rule);
      else legacyTint(image.data,rule.target||id,rule);
    }
    if(preview && mark) {
      if(mark.strokes)copies=drawMark(scene,forms,image.data,mark);
      else legacyTint(image.data,mark.target,mark);
    } else if(strokes.length)drawSample(image.data,strokes);
  },owners);
  ctx.putImageData(image,0,0);
  el('target').textContent=mark?label(mark.target):(active?'Drawing…':hover||'Draw on the artwork');
  el('count').value=preview && mark?.strokes ? copies+' visible '+(copies===1?'match':'matches') :
    strokes.length ? strokes.length+(strokes.length===1?' stroke':' strokes')+' on the sample' : '';
  el('time').value=Math.round(time*fps); el('clock').value=time.toFixed(1)+' / '+scene.period+' s';
}
function openScene(id) {
  key=Object.hasOwn(scenes,id)?id:Object.keys(scenes)[0];
  if(!instances.has(key))instances.set(key,scenes[key].create());
  if(!histories.has(key))histories.set(key,{past:[],future:[]});
  scene=instances.get(key);
  canvas.width=scene.width; canvas.height=scene.height;
  canvas.style.setProperty('--aspect',scene.width/scene.height);
  image=ctx.createImageData(scene.width,scene.height);
  ids=new Uint16Array(scene.width*scene.height); owners=new Uint16Array(ids.length);
  resetDraft(); forms=null; hover=''; time=0;
  canvas.setAttribute('aria-label',scenes[key].title+' artwork'); el('scene').value=key; el('time').max=scene.period*fps-1;
  status(''); setPlay(artOnly&&!matchMedia('(prefers-reduced-motion: reduce)').matches); refresh();
}
function point(e) {
  const r=canvas.getBoundingClientRect();
  return [Math.floor((e.clientX-r.left)*canvas.width/r.width),Math.floor((e.clientY-r.top)*canvas.height/r.height)];
}
// Cache one circular footprint per gesture. Diameters are in artwork pixels.
function brushFootprint(size) {
  const offsets=[], center=(size-1)/2, anchor=Math.floor(center);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if((x-center)**2+(y-center)**2<=(size/2)**2) offsets.push([x-anchor,y-anchor]);
  }
  return offsets;
}
function trace(e) {
  const [x,y]=point(e), [px,py]=active.last;
  const steps=Math.max(1,Math.abs(x-px),Math.abs(y-py));
  for(let i=1;i<=steps;i++) {
    const xx=Math.round(px+(x-px)*i/steps), yy=Math.round(py+(y-py)*i/steps);
    for(const [dx,dy] of active.footprint) {
      const sx=xx+dx, sy=yy+dy;
      if(sx>=0 && sx<canvas.width && sy>=0 && sy<canvas.height)active.stroke.pixels.add(sy*canvas.width+sx);
    }
  }
  active.last=[x,y];
}
function infer() { mark=recognize(scene,forms,strokes); }
canvas.onpointerdown=e=>{
  if(artOnly||preview||active||!e.isPrimary||e.button!==0)return;
  setPlay(false); if(!strokes.length)sampleTime=time;
  const stroke={color:el('ink').value,strength:+el('strength').value/100,pixels:new Set()};
  active={id:e.pointerId,last:point(e),stroke,footprint:brushFootprint(+el('size').value)}; strokes.push(stroke); undone=[];
  canvas.setPointerCapture(e.pointerId); trace(e); status(''); refresh();
};
let queued=false;
window.addEventListener('pointermove',e=>{
  if(artOnly||preview)return;
  if(active) {
    if(active.id!==e.pointerId)return;
    for(const sample of e.getCoalescedEvents?.()||[])trace(sample);
    trace(e);
    if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;if(active)render();});}
  } else if(!strokes.length && e.target===canvas) {
    const [x,y]=point(e),id=forms.familyAt(y*scene.width+x);
    hover=scene.features.entries[id]?.label||''; el('target').textContent=hover||'Draw on the artwork';
  }
});
window.addEventListener('pointerup',e=>{
  if(active?.id!==e.pointerId)return;
  trace(e); active=null; infer();refresh();
});
function cancelPointer(e) {
  if(active?.id!==e.pointerId)return;
  strokes.pop();active=null;infer();refresh();
}
window.addEventListener('pointercancel',cancelPointer);
window.addEventListener('blur',()=>{if(active){active=null;infer();refresh();}});
canvas.onpointerleave=()=>{if(!drafted()){hover='';el('target').textContent='Draw on the artwork';}};
canvas.onclick=()=>{if(artOnly)setPlay(!playing);};
function commit(scope) {
  if(!mark)return;
  if(mark.strokes)mark.scope=scope;
  const id=editing||('mark-'+Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"));
  setRules({...palette(),[id]:mark}); resetDraft();status(scope==='local'?'Applied locally.':'Mark saved.');refresh();
}
el('apply').onclick=()=>{
  if(!mark)return;
  if(preview)commit(mark.scope||'matches');
  else {preview=true; status('Play or scrub to inspect the repeated strokes.'); refresh();}
};
el('one').onclick=()=>{
  if(active || editing || !strokes.length)return;
  setPlay(false);
  if(time!==sampleTime){time=sampleTime;render();}
  mark=localMark(scene,forms,strokes,mark?.target||'Brush stroke');
  commit('local');
};
el('back').onclick=()=>{setPlay(false);time=sampleTime;preview=false;status('');refresh();};
el('discard').onclick=()=>{resetDraft();status('Draft discarded.');refresh();};
function travel(back) {
  if(active||preview)return;
  if(drafted()) {
    const from=back?strokes:undone;
    if(!from.length)return;
    (back?undone:strokes).push(from.pop()); infer();
  } else {
    const {past,future}=history(), from=back?past:future;
    if(!from.length)return;
    (back?future:past).push(palette()); saved[key]=from.pop();
  }
  status('');refresh();
}
el('undo').onclick=()=>travel(true); el('redo').onclick=()=>travel(false);
el('size').oninput=controls;
el('ink').oninput=el('strength').oninput=()=>{
  if(preview && mark) {
    const tip=mark.strokes?.at(-1)||mark;
    tip.color=el('ink').value;tip.strength=+el('strength').value/100;
    if (!editing && strokes.length) {
      const last=strokes.at(-1);last.color=tip.color;last.strength=tip.strength;
    }
    render();
  }
  controls();
};
el('scene').onchange=()=>openScene(el('scene').value);
canvas.addEventListener('viewchange',e=>{
  view=e.detail;
  if(scene && !drafted() && scene.setView?.(view)){forms=null;render();}
});
el('play').onclick=()=>setPlay(!playing);
el('time').oninput=()=>{setPlay(false);time=+el('time').value/fps;render();};
function animate(now) {
  if(playing && now-lastTick>=1000/fps) {
    const ticks=Math.floor((now-lastTick)*fps/1000); lastTick+=ticks*1000/fps;
    time=((Math.round(time*fps)+ticks)%(scene.period*fps))/fps;render();
  }
  requestAnimationFrame(animate);
}
function download(art) {
  const doc = new DOMParser().parseFromString(template,'text/html');
  doc.documentElement.dataset.mode = art?'art':'editor';
  doc.title = scenes[key].title+(art?'':' · edit');
  doc.getElementById('recipe').textContent = JSON.stringify({version:2,scene:key,rules:art?{[key]:palette()}:saved});
  const url = URL.createObjectURL(new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html'}));
  const a = document.createElement('a'); a.href=url; a.download=scenes[key].title+(art?' - artwork':' - matching brush')+'.html'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  if (!art) lastSaved=JSON.stringify(saved);
  el('status').textContent = art?'Exported animated artwork.':'Saved editable copy.';
}
el('save').onclick = () => download(false);
el('export').onclick = () => download(true);
window.addEventListener('beforeunload',event=>{
  if (!artOnly && (drafted() || lastSaved!==JSON.stringify(saved))) {event.preventDefault(); event.returnValue='';}
});
window.addEventListener('keydown',event=>{
  if (artOnly && event.code==='Space') { event.preventDefault(); if (!event.repeat) setPlay(!playing); }
  if (artOnly || event.target.closest('input,select')) return;
  if ((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==='z') {event.preventDefault(); travel(!event.shiftKey);}
  if (event.key==='Escape' && drafted()) el('discard').click();
});
for (const [id,{title}] of Object.entries(scenes)) el('scene').add(new Option(title,id));
el('scene').hidden=Object.keys(scenes).length===1;
openScene(recipe.scene); requestAnimationFrame(animate);
