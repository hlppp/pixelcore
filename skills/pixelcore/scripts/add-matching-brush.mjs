#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, runMain, UsageError } from './lib/cli.mjs';

const assets=fileURLToPath(new URL('../assets/matching-brush/',import.meta.url));
const help=`Add the matching brush to a Pixelcore project.

  node scripts/add-matching-brush.mjs <project-dir> [--scenes path/to/adapter.js]

Creates <project-dir>/matching-brush with an editor and a working three-tile adapter.
With --scenes, the editor imports the named scenes export from your existing JS module.
Paths are relative to the current directory. The project directory must already exist.`;

runMain('add-matching-brush',()=>{
  const {pos,opt}=parseArgs(process.argv.slice(2),{known:['scenes']});
  if(opt.help){console.log(help);return;}
  if(pos.length!==1)throw new UsageError('expected one project directory');
  const project=path.resolve(pos[0]), dest=path.join(project,'matching-brush');
  if(!fs.statSync(project,{throwIfNoEntry:false})?.isDirectory())throw new UsageError('project directory does not exist');
  if(fs.existsSync(dest))throw new UsageError('matching-brush already exists. Edit its scenes.js to connect your artwork.');
  const adapter=opt.scenes && path.resolve(opt.scenes);
  if(adapter && !fs.statSync(adapter,{throwIfNoEntry:false})?.isFile())throw new UsageError('--scenes needs an existing scene adapter file');
  const stage=fs.mkdtempSync(path.join(project,'.matching-brush-'));
  try {
    fs.cpSync(assets,stage,{recursive:true});
    if(adapter) {
      const rel=path.relative(dest,adapter).split(path.sep).join('/');
      fs.writeFileSync(path.join(stage,'scenes.js'),'export { scenes } from '+JSON.stringify('./'+rel)+';\n');
    }
    fs.renameSync(stage,dest);
  } finally {fs.rmSync(stage,{recursive:true,force:true});}
  console.log('Created '+dest);
  if(!adapter)console.log('Try the test tiles, then connect your artwork in matching-brush/scenes.js.');
  console.log('Bundle matching-brush/index.html with build-single.mjs to share one offline HTML file.');
});
