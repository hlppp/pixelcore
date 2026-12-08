import { createFeatureCatalog } from './features.js';

// A working adapter to replace with your scene's renderer. The same loop
// places each visible color, feature ID and owner at the same pixel.
function create() {
  const width=96, height=48, period=4;
  const features=createFeatureCatalog();
  const ground=features.add('ground','Background');
  const tile=features.add('tile','Tile');
  const origins=[null,[12,15],[40,15],[68,15]];
  return {
    width,height,period,features,tracked:tile,
    origin:id=>origins[id],
    draw(time,rgba,ids,paint,owners) {
      ids.fill(ground); owners.fill(0);
      for(let i=0;i<rgba.length;i+=4) {
        rgba[i]=35; rgba[i+1]=51; rgba[i+2]=59; rgba[i+3]=255;
      }
      for(let id=1;id<origins.length;id++) {
        const pos=origins[id];
        pos[1]=15+Math.round(3*Math.sin(time*2*Math.PI/period+id));
        for(let y=0;y<16;y++)for(let x=0;x<16;x++) {
          if((x<2||x>13)&&(y<2||y>13))continue;
          const p=(pos[1]+y)*width+pos[0]+x;
          rgba[p*4]=202; rgba[p*4+1]=156; rgba[p*4+2]=91;
          ids[p]=tile; owners[p]=id;
        }
      }
      paint();
    }
  };
}

export const scenes={tiles:{title:'Brush test tiles',create}};
