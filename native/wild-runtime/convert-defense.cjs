'use strict';
// node convert-defense.cjs --inputs root | root output-directory
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const args=process.argv.slice(2),inputsOnly=args[0]==='--inputs';
if(args.length!==2)throw Error('Expected --inputs root or root output-directory');
const root=path.resolve(args[inputsOnly?1:0]),publicDir=path.join(root,'public');
const bankFile=path.join(publicDir,'content','sfx.json'),bank=JSON.parse(fs.readFileSync(bankFile,'utf8'));
const ids=['game_attack_alert','game_attack_over','spirit_power_activate','beast_take_damage','build_place','build_wood','build_stone','build_adobe','build_repair','wall_hit_thorns','wall_hit_wood','wall_hit_stone','wall_hit_adobe','wall_hit_reinforced_adobe','wall_collapse_full','ui_buy','farm_crop_to_crate','eco_crop_sold','farm_crate_move','npc_hit','npc_fall','beast_hit_character','game_farmer_hurt','farm_watering_can','farm_water_soil','farm_sow','farm_seeds_drop','farm_harvest_pick','farm_plant_pull','eco_item_pickup'];
const clips=ids.map(id=>{const x=bank.items.find(i=>i.id===id);if(!x||x.loop||typeof x.audio?.url!=='string')throw Error('Invalid cue '+id);const file=path.resolve(publicDir,x.audio.url.replace(/^\/+/,''));if(!file.startsWith(publicDir+path.sep)||!fs.statSync(file).isFile())throw Error('Missing cue '+id);return {id,file};});
if(inputsOnly){console.log(JSON.stringify([__filename,bankFile,...clips.map(c=>c.file)]));return;}
const output=path.resolve(args[1]);fs.mkdirSync(output,{recursive:true});
for(const {id,file} of clips){const p=spawnSync(process.env.WG_FFMPEG||'ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-i',file,'-vn','-ac','2','-ar','44100','-c:a','pcm_s16le',path.join(output,id+'.wav')],{stdio:'inherit',windowsHide:true});if(p.error||p.status!==0)throw Error(`Unable to convert ${id}: ${p.error?.message??p.status}; set WG_FFMPEG`);}
console.log(JSON.stringify({output,files:ids.map(id=>id+'.wav')}));
