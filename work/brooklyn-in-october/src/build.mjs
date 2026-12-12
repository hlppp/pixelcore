import {cpSync,mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const root=dirname(fileURLToPath(import.meta.url));
const fork=resolve(process.argv[2] || resolve(root,'../../..'));
const skill=join(fork,'skills/pixelcore');
const stage=mkdtempSync(join(tmpdir(),'brooklyn-editor-'));
try {
 cpSync(join(skill,'assets/engine'),join(stage,'engine'),{recursive:true});
 mkdirSync(join(stage,'edit'));
 cpSync(join(root,'edit/patch.js'),join(stage,'edit/patch.js'));
 for(const name of ['scene.js','editor.js','sunlight.js','style.css'])cpSync(join(root,name),join(stage,name));
 const page=readFileSync(join(root,'index.html'),'utf8').replace('<!-- PIXELCORE_LICENSE -->','<!--\n'+readFileSync(join(fork,'LICENSE'),'utf8')+'\n-->');
 writeFileSync(join(stage,'index.html'),page);
 const editor=join(root,'../Brooklyn Scene Editor.html');
 execFileSync(process.execPath,[join(skill,'scripts/build-single.mjs'),join(stage,'index.html'),'--out',editor],{stdio:'inherit'});
 const artwork=readFileSync(editor,'utf8').replace('<html lang="en">','<html lang="en" data-view="art">').replace('<title>Brooklyn in October · Pixelcore Studio</title>','<title>Brooklyn in Sunlight</title>');
 writeFileSync(join(root,'../Brooklyn in Sunlight.html'),artwork);
}finally{rmSync(stage,{recursive:true,force:true});}
