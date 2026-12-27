'use strict';
// node convert-loading.cjs --inputs <repository-root>
// node convert-loading.cjs <repository-root> <output-directory>
const fs=require('node:fs'),path=require('node:path');
const args=process.argv.slice(2),inputsOnly=args[0]==='--inputs';
const root=path.resolve(inputsOnly?args[1]||'.':args[0]||'.');
if(!args[0] || (!inputsOnly&&!args[1])) throw Error('Expected root and output directory, or --inputs root');
const publicDir=path.join(root,'public');
const bankFile=path.join(publicDir,'content','sfx.json');
const bank=JSON.parse(fs.readFileSync(bankFile,'utf8'));
const ids=['amb_birds','amb_night','farm_crop_interact'];
const clips=ids.map(id=>{
 const item=bank.items.find(x=>x.id===id);
 if(!item || typeof item.audio?.url!=='string' || item.loop!==(id!=='farm_crop_interact')) throw Error('Invalid loading cue '+id);
 const rel=item.audio.url.replace(/^\/+/,''),file=path.resolve(publicDir,rel);
 if(!file.startsWith(publicDir+path.sep) || !fs.statSync(file).isFile())throw Error('Missing loading cue '+id);
 return {id,file};
});
if(inputsOnly){console.log(JSON.stringify([__filename,require.resolve('./audio/encode.cjs'),require.resolve('./audio/opus.cjs'),bankFile,...clips.map(c=>c.file)]));return;}
const output=path.resolve(args[1]);fs.mkdirSync(output,{recursive:true});
const {encode} = require('./audio/encode.cjs');
for (const {id,file} of clips) encode(file, path.join(output, id + '.opus'), 2, 160);
console.log(JSON.stringify({output:output, files:clips.map(c => c.id + '.opus')}));
