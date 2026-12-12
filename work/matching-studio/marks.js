// Index only the families a stroke touches. Generators can supply moving owners;
// ordinary painted surfaces fall back to eight-connected islands of source paint.
export function indexFrame(scene, ids, owners) {
  const {width:w, height:h} = scene;
  const families = Uint16Array.from(scene.features.entries, (_,i)=>scene.family?.(i) ?? i);
  const cache = new Map();
  function shapes(family) {
    if (cache.has(family)) return cache.get(family);
    const tracked = family===scene.tracked;
    const at = new Uint32Array(ids.length), regions = new Map();
    const queue = tracked ? null : new Int32Array(ids.length);
    function visit(p, owner) {
      let r = regions.get(owner);
      const x=p%w, y=Math.floor(p/w);
      if (!r) {
        r={owner, count:0, left:x, right:x, top:y, bottom:y};
        if (tracked && scene.ridge) r.columns = new Map();
        if (tracked && scene.origin) r.origin = scene.origin(owner);
        regions.set(owner,r);
      }
      r.count++; r.left=Math.min(r.left,x); r.right=Math.max(r.right,x);
      r.top=Math.min(r.top,y); r.bottom=Math.max(r.bottom,y);
      if (r.columns) {
        const col=r.columns.get(x);
        if (col) col[1]=Math.max(col[1],y);
        else r.columns.set(x,[y,y]);
      }
    }
    for (let i=0;i<ids.length;i++) {
      if (families[ids[i]]!==family || at[i]) continue;
      if (tracked) {
        if (owners[i]) {at[i]=owners[i]; visit(i,owners[i]);}
        continue;
      }
      const owner=regions.size+1; at[i]=owner;
      let head=0,tail=1; queue[0]=i;
      while (head<tail) {
        const p=queue[head++], x=p%w, y=Math.floor(p/w);
        visit(p,owner);
        for(let yy=Math.max(0,y-1); yy<=Math.min(h-1,y+1); yy++)
          for(let xx=Math.max(0,x-1); xx<=Math.min(w-1,x+1); xx++) {
            const q=yy*w+xx;
            if(!at[q] && families[ids[q]]===family){at[q]=owner;queue[tail++]=q;}
          }
      }
    }
    const result={at,regions}; cache.set(family,result); return result;
  }
  return {shapes, familyAt:p=>families[ids[p]], ownerAt:p=>owners[p]};
}

function middle(region,x) {
  const ends=region.columns?.get(x);
  return ends ? Math.round((ends[0]+ends[1])/2) : undefined;
}

// Vote using the entire set of strokes. A narrow generated form carries more
// evidence per touched pixel than the broad background seen between its edges.
export function recognize(scene, frame, strokes) {
  const votes=new Map(), seen=new Set();
  for (const stroke of strokes) for(const p of stroke.pixels) {
    if(seen.has(p)) continue; seen.add(p);
    const family=frame.familyAt(p);
    if(family)votes.set(family,(votes.get(family)||0)+(family===scene.tracked?4:1));
  }
  const family=[...votes.keys()].sort((a,b)=>votes.get(b)-votes.get(a))[0];
  if (!family) return null;
  const {at,regions}=frame.shapes(family), hits=new Map();
  for(const p of seen) if(at[p]) hits.set(at[p],(hits.get(at[p])||0)+1);
  const owner=[...hits.keys()].sort((a,b)=>hits.get(b)-hits.get(a))[0];
  const r=regions.get(owner);
  if(!r) return null;
  const first=[...seen].find(p=>at[p]===owner), x=first%scene.width, y=Math.floor(first/scene.width);
  const anchor=r.origin ? [x-r.origin[0],y-r.origin[1]] :
    [(x-r.left)/Math.max(1,r.right-r.left),(y-r.top)/Math.max(1,r.bottom-r.top)];
  const marks=[];
  for(const {color,strength,pixels} of strokes) {
    const dots=[];
    for(const p of pixels) {
      const px=p%scene.width, py=Math.floor(p/scene.width);
      const base=r.columns ? middle(r,px) : y;
      if(base===undefined) continue;
      if(at[p]===owner) dots.push([px-x,py-base]);
      else if(r.columns && !at[p] && Math.abs(py-base)<=4) {
        // Keep the artist's small overhangs on water, but never project them
        // through a foreground figure, board or another breaking section.
        const backing=scene.features.entries[frame.familyAt(p)]?.key;
        if(scene.overhang?.has(backing)) dots.push([px-x,py-base,backing]);
      }
    }
    if(dots.length) marks.push({color,strength,dots});
  }
  return {target:scene.features.entries[family].key,owner,anchor,area:r.count,strokes:marks,scope:'matches'};
}

function paintPixel(bytes,p,channels,strength) {
  const k=p*4;
  for(let c=0;c<3;c++)bytes[k+c]+=(channels[c]-bytes[k+c])*strength;
}
function channels(color) {
  const rgb=parseInt(color.slice(1),16);
  return [rgb>>16,(rgb>>8)&255,rgb&255];
}
export function drawSample(bytes,strokes) {
  for(const {color,strength,pixels} of strokes) {
    const rgb=channels(color);
    for(const p of pixels) paintPixel(bytes,p,rgb,strength);
  }
}

// Local paint records every sampled pixel, including strokes that cross materials.
// Use the moving object's coordinates when the generator provides them.
export function localMark(scene,frame,strokes,target) {
  const localStrokes=strokes.map(({color,strength,pixels})=>{
    const pieces=new Map(), moving=new Map();
    for(const p of pixels) {
      const family=frame.familyAt(p), id=frame.ownerAt(p);
      if(family===scene.tracked && id) {
        if(!moving.has(id))moving.set(id,new Set());
        moving.get(id).add(p);
        continue;
      }
      const sprite=scene.placementAt?.(id,family);
      const key=(sprite?.name||'')+'/'+family;
      if(!pieces.has(key))pieces.set(key,{surface:scene.features.entries[family]?.key,
        sprite:sprite?.name,dots:[]});
      pieces.get(key).dots.push([p%scene.width-(sprite?.x||0),
        Math.floor(p/scene.width)-(sprite?.y||0)]);
    }
    for(const [id,sample] of moving) {
      const shape=recognize(scene,frame,[{color,strength,pixels:sample}]);
      pieces.set(id,{target:shape.target,owner:id,anchor:shape.anchor,dots:shape.strokes[0].dots});
    }
    return {color,strength,pieces:[...pieces.values()]};
  });
  return {scope:'local',target,strokes:localStrokes};
}

function drawLocal(scene,frame,bytes,mark) {
  let visible=false;
  for(const {pieces,color,strength} of mark.strokes) {
    const rgb=channels(color);
    for(const piece of pieces) {
      if(piece.owner) {
        const count=drawMark(scene,frame,bytes,{...piece,scope:'one',strokes:[{color,strength,dots:piece.dots}]});
        if(count)visible=true;
        continue;
      }
      const sprite=piece.sprite && scene.placement?.(piece.sprite);
      if(piece.sprite && !sprite)continue;
      const family=scene.features.byKey.get(piece.surface)||0;
      for(const [dx,dy] of piece.dots) {
        const x=dx+(sprite?.x||0),y=dy+(sprite?.y||0);
        if(x<0||y<0||x>=scene.width||y>=scene.height)continue;
        const p=y*scene.width+x;
        if(frame.familyAt(p)!==family || (sprite && frame.ownerAt(p)!==sprite.id))continue;
        paintPixel(bytes,p,rgb,strength); visible=true;
      }
    }
  }
  return visible?1:0;
}

export function drawMark(scene,frame,bytes,mark) {
  if(mark.scope==='local')return drawLocal(scene,frame,bytes,mark);
  const family=scene.features.byKey.get(mark.target);
  if(!family) return 0;
  const {at,regions}=frame.shapes(family);
  const strokes=mark.strokes.map(s=>({...s,rgb:channels(s.color)}));
  let copies=0;
  for(const r of regions.values()) {
    if(mark.scope==='one' && r.owner!==mark.owner) continue;
    if(family!==scene.tracked && (r.count<mark.area/4 || r.count>mark.area*4)) continue;
    const [u,v]=mark.anchor;
    const ox=r.origin?r.origin[0]+u:Math.round(r.left+u*(r.right-r.left));
    const oy=r.origin?r.origin[1]+v:Math.round(r.top+v*(r.bottom-r.top));
    let visible=false;
    for(const s of strokes) for(const [dx,dy,backing] of s.dots) {
      const x=ox+dx, base=r.columns?middle(r,x):oy;
      if(base===undefined) continue;
      const y=base+dy;
      if(x<0||x>=scene.width||y<0||y>=scene.height) continue;
      const p=y*scene.width+x;
      if (backing ? frame.familyAt(p)!==scene.features.byKey.get(backing) : at[p]!==r.owner) continue;
      paintPixel(bytes,p,s.rgb,s.strength); visible=true;
    }
    if(visible) copies++;
  }
  return copies;
}
