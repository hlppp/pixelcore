import { PixelBuf } from '../engine/gfx/pixelbuf.js';
import { shadeBuffer } from '../engine/gfx/shade.js';

// Articulated pieces have stable local origins, including the sack as it slides.
export function createSanta(features, width, height, env) {
  const materials = new Map();
  function inks(key,label,...colors) {
    const id=features.add('santa.'+key,label);
    for(const color of colors)materials.set(color,id);
    return colors;
  }
  const [red,lightRed,darkRed]=inks('coat','Santa coat',0xc73639,0xe95142,0x912b39);
  const [cap,capLight]=inks('hat','Santa hat',0xd73c42,0xef584c);
  const [fur,furShade]=inks('trim','Santa fur trim',0xffefce,0xd9c9bd);
  const [beard,beardShade]=inks('beard','Santa beard',0xfff5df,0xe1d4cf);
  const [skin,nose,eye]=inks('face','Santa face',0xffca95,0xf3a47d,0x342736);
  const [leather,buckle]=inks('belt','Santa belt',0x462f39,0xffc466);
  const [boot,sole]=inks('boots','Santa boots',0x473546,0x302d40);
  const [mitten]=inks('mittens','Santa mittens',0x754342);
  const [canvas,fold,seam]=inks('sack','Santa sack',0xc09255,0x966444,0xe1b471);
  const [cord]=inks('cord','Sack cord',0xe2b878);
  const pieces=[];
  function piece(name,draw){
    const buf=new PixelBuf(46,48);
    buf.brush({z:.32,ztest:false,nx:.2,ny:-.22});
    draw(buf);
    const pixels=[];
    for(let y=0;y<buf.h;y++)for(let x=0;x<buf.w;x++)if(buf.has(x,y)){
      pixels.push({x,y,i:4*(y*buf.w+x),feature:materials.get(buf.colorAt(x,y))});
    }
    const p={id:16+pieces.length,name:'santa/'+name,x:0,y:0,buf,pixels,base:buf.albedo.slice(),visible:[]};
    pieces.push(p);return p;
  }
  const bag=piece('sack',b=>{
    b.poly([[1,16],[3,11],[7,7],[12,6],[16,8],[19,5],[22,6],[19,11],[21,16],[18,19],[5,20],[1,18]],canvas);
    b.poly([[1,16],[4,17],[12,17],[16,14],[19,11],[21,16],[18,19],[5,20],[1,18]],fold);
    b.line(6,12,11,9,seam,2);b.line(14,10,18,8,fold);b.line(18,7,20,9,cord,2);
  });
  function leg(name){
    return piece(name,b=>{
      b.rect(0,0,5,5,darkRed);b.rect(0,4,5,4,boot);b.rect(1,7,7,2,boot);b.rect(0,9,8,1,sole);
    });
  }
  const rear=leg('rear-boot'),near=leg('front-boot');
  const body=piece('body',b=>{
    // Drooping cap, forward-facing nose and stepped beard give him a readable profile.
    b.poly([[8,17],[17,14],[21,18],[21,22],[24,29],[20,32],[4,31],[4,25]],red);
    b.poly([[8,18],[12,17],[8,26],[5,29],[4,28]],darkRed);
    b.poly([[17,19],[20,20],[22,25],[17,24]],lightRed);
    b.rect(5,25,17,3,leather);b.rect(17,25,4,3,buckle);b.rect(18,26,2,1,leather);
    b.poly([[5,29],[22,29],[23,31],[20,33],[4,32]],fur);
    b.poly([[4,30],[9,31],[13,31],[11,33],[4,32]],furShade);
    b.rect(12,8,9,8,skin);b.rect(20,12,3,3,nose);b.rect(19,11,1,1,eye);
    b.poly([[10,12],[13,13],[15,16],[19,15],[21,14],[22,18],[20,21],[18,23],[14,21],[11,18]],beard);
    b.line(11,15,14,19,beardShade,2);
    b.poly([[9,8],[11,3],[8,4],[5,7],[5,4],[8,1],[14,0],[18,3],[21,8]],cap);
    b.line(13,2,17,5,capLight,2);b.rect(10,7,11,3,fur);b.rect(9,8,4,2,furShade);b.ellipse(4,7,2,2,fur);
    b.poly([[10,17],[13,20],[8,23],[3,25],[1,22],[6,20]],darkRed);
    b.line(3,22,4,24,fur,2);b.ellipse(1,25,2,2,mitten);
  });
  const rope=piece('rope',b=>{b.line(0,6,4,6,cord);b.line(4,6,12,1,cord);});
  // Keep the rope behind the hand.
  const order=[bag,rope,rear,near,body];
  const byName=new Map(pieces.map(p=>[p.name,p]));
  let groundX=0;
  function sample(t,rgba,ids,owners,blocked){
    const tick=Math.floor(t*12+1e-7), phase=tick*2*Math.PI/12;
    groundX=Math.round((width/2+(tick/12)*(width+84)/48)%(width+84))-18;
    const by=146+Math.round(Math.abs(Math.sin(phase)));
    function place(p,x,y){p.x=groundX+x;p.y=y;}
    place(body,0,by);place(rope,-11,by+24);place(bag,-30,168+Math.round(.7*Math.sin(phase)));
    place(rear,11-Math.round(4*Math.cos(phase)),177-Math.round(2*Math.max(0,-Math.sin(phase))));
    place(near,11+Math.round(4*Math.cos(phase)),177-Math.round(2*Math.max(0,Math.sin(phase))));
    for(const p of order){
      p.visible.length=0;
      for(const dot of p.pixels){
        const x=p.x+dot.x,y=p.y+dot.y;
        if(x<0||x>=width||y<0||y>=height)continue;
        const at=y*width+x;
        if(blocked(ids[at]))continue;
        ids[at]=dot.feature;owners[at]=p.id;
        rgba.set(p.base.subarray(dot.i,dot.i+3),at*4);
        p.visible.push([at,dot.i]);
      }
    }
  }
  function finish(rgba,owners,lamps){
    for(const p of order){
      if(!p.visible.length)continue;
      for(const [at,i] of p.visible)if(owners[at]===p.id)p.buf.albedo.set(rgba.subarray(at*4,at*4+3),i);
      const local=lamps(p.x,p.y).map(l=>({...l,x:l.x-p.x,y:l.y-p.y}));
      const lit=shadeBuffer(p.buf,env,{lamps:local}).data;
      for(const [at,i] of p.visible)if(owners[at]===p.id)rgba.set(lit.subarray(i,i+3),at*4);
    }
  }
  return {sample,finish,placement:name=>byName.get(name),placementAt:id=>pieces[id-16],get x(){return groundX;}};
}
