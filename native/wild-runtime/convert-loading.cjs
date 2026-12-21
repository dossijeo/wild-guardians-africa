'use strict';
// node convert-loading.cjs --inputs <repository-root>
// node convert-loading.cjs <repository-root> <output-directory>
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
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
if(inputsOnly){console.log(JSON.stringify([__filename,bankFile,...clips.map(c=>c.file)]));return;}
const output=path.resolve(args[1]);fs.mkdirSync(output,{recursive:true});
const ffmpeg=process.env.WG_FFMPEG||'ffmpeg';
for(const {id,file} of clips){
 const dest=path.join(output,id+'.wav');
 const p=spawnSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-y','-i',file,'-vn','-ac','2','-ar','44100','-c:a','pcm_s16le',dest],{stdio:'inherit',windowsHide:true});
 if(p.error || p.status!==0) throw Error(`Unable to convert ${id}: ${p.error?.message??p.status}; set WG_FFMPEG`);
}
console.log(JSON.stringify({output,files:clips.map(c=>c.id+'.wav')}));
