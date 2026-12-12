import { build as beach, period as beachPeriod, H as size } from '../at-the-waterline/main.js';
import { actors, outfits, decor, ball } from '../at-the-waterline/figures.js';
import { build as street, materials, W, H, period } from '../brooklyn-in-october/src/scene.js';
import { beams } from '../brooklyn-in-october/src/sunlight.js';

import { createFeatureCatalog } from './features.js';

function waterline() {
  const features = createFeatureCatalog();
  const tags = {};
  for (const [key, label] of Object.entries({
    bright:'Bright breaking crests', dim:'Distant breaking crests', wake:'Foam behind breakers',
    swash:'Shoreline foam', sea:'Open water', glint:'Water glints', sand:'Dry sand',
    wet:'Wet sand', shell:'Shells', print:'Footprints', moat:'Sandcastle moat', grass:'Dune grass'
  })) tags[key] = features.add('beach.'+key, label);

  const sprites = new Map(), spriteOwners = new Map(), placements = new Map();
  // Reserve the upper half of the owner plane for beach props and people.
  function registerOwner(name, frames) {
    const owner = {id:0x8000+placements.size, name, x:0, y:0};
    placements.set(name,owner);
    for (const sprite of frames) spriteOwners.set(sprite,owner);
  }
  function register(sprite, identify) {
    sprites.set(sprite, sprite.map(row => Uint16Array.from(row[3], identify)));
  }
  const objects = {towel:'Beach towel', blanket:'Beach blanket', bag:'Beach bag', chair:'Deck chair',
    castle:'Sandcastle', board:'Paddleboard', float:'Swim ring', ball:'Ball'};
  for (const [kind, sprite] of Object.entries({...decor, ball})) {
    registerOwner(kind,[sprite]);
    register(sprite, rgb => {
      if (kind === 'parasol' || kind === 'blueParasol') {
        const pole = [0xa97e57,0x8d735a].includes(rgb);
        const light = [0xf7e3b6,0xe0d9a3].includes(rgb);
        const part = pole ? 'pole' : light ? 'light' : 'accent';
        return features.add('umbrella.'+part, pole ? 'Umbrella poles' : light ? 'Light umbrella panels' : 'Colored umbrella panels');
      }
      return features.pigment(kind, rgb, objects[kind]);
    });
  }
  for (const [kind, frames] of Object.entries(actors)) {
    registerOwner(kind,frames);
    const parts = new Map(Object.entries(outfits[kind]).map(([part, rgb]) => [rgb, part]));
    const labels = {shirt:'Shirts', shorts:'Shorts', hair:'Hair', skin:'Skin', hat:'Hats'};
    for (const frame of frames) register(frame, rgb => {
      const part = parts.get(rgb);
      return part ? features.add('person.'+part, labels[part])
        : features.pigment('person.detail',rgb,'Figure detail');
    });
  }
  const crest = features.add('wave.crest','Breaking crest');
  const family = id => id===tags.bright || id===tags.dim ? crest : id;
  const draw = beach({tags, sprites, locateSprite(sprite,x,y) {
    const owner=spriteOwners.get(sprite);
    owner.x=x; owner.y=y; return owner.id;
  }});
  const terrain = new Set(Object.values(tags));
  const byId = new Map([...placements.values()].map(owner=>[owner.id,owner]));
  return {width:size, height:size, period:beachPeriod, features, family, tracked:crest, ridge:true,
    placementAt:(id,family)=>terrain.has(family)?null:byId.get(id), placement:name=>placements.get(name),
    overhang:new Set(['beach.sea','beach.glint','beach.wake']),
    draw(time, bytes, ids, paint, owners) { draw(time, bytes, null, null, ids, owners); paint(); }};
}

function brooklyn() {
  const features = createFeatureCatalog(), surfaces = new Map();
  function group(key, label, colors) {
    const index = features.add(key, label);
    for (const c of colors) surfaces.set(c, index);
  }
  for (const m of materials.slice(3)) group(m.id, m.label+' masonry', m.ramp);
  group('sky','Sky',[0xbcd3d1]);
  group('cloud','Clouds',[0xd8e0d7]);
  group('pane','Window glass',[0x35474b,0x44595a,0x526362,0x475958]);
  group('glazing','Window reflections',[0x637a79,0x78908c,0x6e817d]);
  group('lit-pane','Warm windows',[0xc6a179,0xd0aa80]);
  group('blind','Window blinds',[0xae9e83,0x89958a,0xbaa58a]);
  group('iron','Ironwork',[0x343a3c,0x63685e]);
  group('paving','Sidewalk slabs',[0xbab4a4,0xa7a596,0xa4a598]);
  group('road','Asphalt',[0x737b7b,0x646f70,0x78807e,0x6e7778]);
  group('litter','Fallen leaves',[0xb9a05d,0xc09258,0x9a7651,0xd1b066]);
  const foliage = new Map();
  for (const m of materials.slice(0,3)) m.ramp.forEach((rgb, rank) => {
    const part = rank >= 5 ? 'highlights' : rank < 2 ? 'shadows' : 'midtones';
    foliage.set(rgb, features.add('leaves.'+part, 'Leaf '+part));
  });
  const bark = features.add('bark','Tree bark');
  function identify(surface, packed) {
    const rgb = ((packed & 255)<<16) | (packed & 0xff00) | ((packed>>>16)&255);
    if (surface === 'leaf') return foliage.get(rgb);
    if (surface === 'wood') return bark;
    if (!surfaces.has(rgb)) surfaces.set(rgb, features.pigment('street',rgb,'Street detail'));
    return surfaces.get(rgb);
  }
  const light = {enabled:true, ...Object.fromEntries(beams.map(b=>[b.id,b.strength]))};
  const renderer = street({layers:{}, colors:{}, wind:1, light}, identify);
  const leaf = features.add('leaves.cluster','Leaf cluster');
  const tones = new Set(foliage.values());
  return {width:W, height:H, period, features, family:id=>tones.has(id)?leaf:id, tracked:leaf,
    origin(owner) {
      const piece = renderer.leafLayers[owner-1];
      return [piece.left+piece.dx,piece.top+piece.dy];
    },
    draw(time, bytes, ids, paint, owners) { renderer.draw(time,bytes,false,ids,paint,owners); }};
}

// New scenes supply dimensions, loop length, a catalog, and draw(time, rgba, ids, paint).
// Composite IDs in the same order and with the same transforms as the art. Call
// paint() once the visible surfaces are ready, before any final lighting pass.
export const scenes = {
  waterline:{title:'At the Waterline', create:waterline},
  brooklyn:{title:'Brooklyn in October', create:brooklyn}
};
