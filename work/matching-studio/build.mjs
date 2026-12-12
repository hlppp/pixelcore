import fs from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const work = dirname(here);
const fork = resolve(process.argv[2] || join(work,'..'));
const skill = join(fork,'skills/pixelcore');
const temp = fs.mkdtempSync(join(tmpdir(),'pixelcore-matching-'));
try {
  for (const [dir, files] of [
    ['matching-studio',['editor.js','index.html','style.css','mukta.css','scenes.js','features.js','marks.js']],
    ['at-the-waterline',['water.js','main.js','figures.js']],
    ['brooklyn-in-october/src',['scene.js','sunlight.js','edit/patch.js']]
  ]) {
    for (const file of files) {
      const dest = join(temp,dir,file);
      fs.mkdirSync(dirname(dest),{recursive:true});
      fs.copyFileSync(join(work,dir,file),dest);
    }
    if (dir !== 'matching-studio') fs.cpSync(join(skill,'assets/engine'),join(temp,dir,'engine'),{recursive:true});
  }
  const entry = join(temp,'matching-studio/index.html');
  const license = fs.readFileSync(join(fork,'LICENSE'),'utf8');
  fs.writeFileSync(entry,fs.readFileSync(entry,'utf8').replace('<!-- LICENSE -->','<!--\n'+license+'\n-->'));
  execFileSync(process.execPath,[join(skill,'scripts/build-single.mjs'),entry,'--out',join(here,'Matching Brush.html')],{stdio:'inherit'});
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
