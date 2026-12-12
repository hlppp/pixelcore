import fs from 'node:fs';import {join,dirname,resolve} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
const root=dirname(fileURLToPath(import.meta.url)),fork=resolve(process.argv[2]||join(root,'../..')),skill=join(fork,'skills/pixelcore'),tmp=fs.mkdtempSync(join(tmpdir(),'at-the-waterline-'));
try{
 fs.cpSync(join(skill,'assets/engine'),join(tmp,'engine'),{recursive:true});
 for(const f of ['player.js','main.js','water.js','figures.js','editor.js','editor.css','feature-brush.js'])fs.copyFileSync(join(root,f),join(tmp,f));
 const license='<!--\n'+fs.readFileSync(join(fork,'LICENSE'),'utf8')+'\n-->';
 for(const [page,output] of [['index.html','At the Waterline.html'],['editor.html','Wave Crest Editor.html']]){
  fs.writeFileSync(join(tmp,page),fs.readFileSync(join(root,page),'utf8').replace('<!-- LICENSE -->',license));
  execFileSync(process.execPath,[join(skill,'scripts/build-single.mjs'),join(tmp,page),'--out',join(root,output)],{stdio:'inherit'});
 }
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
