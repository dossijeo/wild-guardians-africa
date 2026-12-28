'use strict';
// Offline, production fresh-world sites for a native C++ build.
// node convert-sites.cjs <repository-root> <destination-header> <balance.json>
const fs=require('node:fs'),path=require('node:path');
const [rootArg,destArg,balance]=process.argv.slice(2);
if(!rootArg||!destArg||!balance)throw Error('Usage: convert-sites.cjs <repository-root> <destination-header> <balance.json>');
const root=fs.realpathSync(path.resolve(rootArg)),dest=path.resolve(destArg);
require('./campaign/build-data.cjs')(root,balance,{
 stdin:{contents:"export {prepareFreshWorkerBootstrapFromOptions} from './src/simulation/fresh-worker-bootstrap.js'; export {deserialize} from './src/persistence/snapshots.js'; export {BIOMES,CULTURES} from './src/simulation/game.js'; export {createSpatialWorld} from './src/world/wild-engine/spatial-world.js'; export {footprintsOverlap} from './src/world/footprints.js';",resolveDir:root},
 write:false,metafile:true,bundle:true,platform:'node',format:'cjs',absWorkingDir:root,define:{'import.meta.env':'{}'}
}).then(emit).catch(error=>{console.error(error.stack||error);process.exitCode=1;});

function emit(build){
const moduleAPI={exports:{}};new Function('module','exports',build.outputFiles[0].text)(moduleAPI,moduleAPI.exports);
const {prepareFreshWorkerBootstrapFromOptions,deserialize,BIOMES,CULTURES,createSpatialWorld,footprintsOverlap}=moduleAPI.exports;
const selectorFile=path.join(root,'public/content/selector.json'),villagesFile=path.join(root,'public/content/villages.json'),wasmFile=path.join(root,'src/world/wild-engine/spatial-savanna.wasm');
const selector=JSON.parse(fs.readFileSync(selectorFile)),packs=JSON.parse(fs.readFileSync(villagesFile));
if(JSON.stringify(selector.biomes.map(b=>b.id))!==JSON.stringify(BIOMES)||JSON.stringify(selector.cultures.map(c=>c.id))!==JSON.stringify(CULTURES))throw Error('Selector order differs from game');
const wasm=new WebAssembly.Module(fs.readFileSync(wasmFile));
const culturePack=culture=>culture==='saheliana'?'saheliano':culture;
function scenery(state) {
 const village=state.villages[0],core=createSpatialWorld(wasm);
 const cx=Math.floor((village.x+24)/48),cz=Math.floor((village.z+24)/48);
 core.generate(state.seed,cx,cz,state.biome,state);
 const veg=core.instances().slice(0,7).reduce((sum,list)=>sum+list.length,0);
 let water=0;
 for(let dz=-72;dz<=72;dz+=24)for(let dx=-72;dx<=72;dx+=24)
  if(core.fluidLevelAnywhere(village.x+dx,village.z+dz)>0)water++;
 // A coarse, objective scenery proxy; not a visual or accessibility assessment.
 return {water,vegetation:veg,score:Math.min(veg,120)+(state.biome==='desierto'?0:Math.min(water,12)*4)};
}
function buildingOverlaps(village){
 const houses=village.buildings.filter(b=>b.kind!=='Zona común'&&Array.isArray(b.footprint));
 const overlaps=[];
 for(let i=0;i<houses.length;i++)for(let j=i+1;j<houses.length;j++)
  if(footprintsOverlap(houses[i].footprint,houses[j].footprint))overlaps.push([houses[i].key,houses[j].key]);
 return overlaps;
}
function depEscape(s){return s.replaceAll('\\','/').replaceAll(' ','\\ ').replaceAll('#','\\#').replaceAll('$','$$');}
async function main(){
 const began=performance.now(),states=[],choices=[];
 for(let b=0;b<BIOMES.length;b++){
  const row=[];
  for(let c=0;c<CULTURES.length;c++){
   const biome=BIOMES[b],culture=CULTURES[c],payload=packs.find(p=>p.id===culturePack(culture));
   if(!payload)throw Error('Village pack missing '+culture);
   let best=null,failures=[];
   // Two independent seeded, fully searched candidates per combination.
   for(let candidate=0;candidate<2;candidate++){
    const seed=1797673238643+b*100+c*2+candidate;
    try{
     const result=await prepareFreshWorkerBootstrapFromOptions(wasm,{biome,culture,seed,slotId:'native'},payload,{quality:'media'});
     const parsed=JSON.parse(result.initial.snapshot),state=deserialize(result.initial.snapshot),v=state.villages?.[0];
     if(state.elapsed!==0||state.raid||state.workerNativeAuthorityCheckpoint!==undefined||state.slotId!=='native'||String(state.seed)!==String(seed)||!v?.entry||!Array.isArray(v.buildings)||!v.buildings.length||!Array.isArray(state.suppressed))throw Error('Invalid fresh snapshot');
     const overlaps=buildingOverlaps(v),details=scenery(state),item={state:parsed,seed,...details,overlaps};
     item.score-=overlaps.length*200;
     if(!best||item.score>best.score)best=item;
    }catch(error){failures.push(String(error?.message??error));}
   }
   if(!best)throw Error(`No verified site ${biome}/${culture}: ${failures.join('; ')}`);
   row.push(best.state);choices.push({biome,culture,seed:best.seed,water:best.water,vegetation:best.vegetation,suppressed:best.state.suppressed.length,overlaps:best.overlaps,score:best.score});
   console.log(JSON.stringify(choices[choices.length-1]));
  }
  states.push(row);
 }
 // Keep each village separate so no compiler has to concatenate 450 KiB
 // into one string and a load only parses the selected layout.
 const literal = state => {
   const value = JSON.stringify(state);
   if (Buffer.byteLength(value) >= 65536 || value.includes(')WG"'))
     throw Error('Unsupported initial state literal');
   return value.match(/.{1,4096}/gu).map(chunk => 'R"WG(' + chunk + ')WG"').join('\n');
 };
 const rows = states.map(row => '{\n' + row.map(literal).join(',\n') + '\n}');
 const body = '#pragma once\nstatic constexpr const char* worldSites[6][5] = {\n' +
   rows.join(',\n') + '\n};\n';
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);
 const deps=[__filename,selectorFile,villagesFile,wasmFile,path.join(root,'package.json'),...Object.keys(build.metafile.inputs).filter(s=>!s.startsWith('<')).map(s=>path.resolve(root,s))];
 fs.writeFileSync(dest+'.d',depEscape(dest)+': '+[...new Set(deps)].map(depEscape).join(' ')+'\n');
 console.log(JSON.stringify({kind:'fresh-bootstrap',checkpoint:false,combinations:choices.length,candidatesPerCombination:2,elapsedSeconds:(performance.now()-began)/1000,jsonBytes:Buffer.byteLength(JSON.stringify(states)),headerBytes:Buffer.byteLength(body),depfileBytes:fs.statSync(dest+'.d').size,waterProxy:choices.filter(x=>x.water>0).length,overlapCases:choices.filter(x=>x.overlaps.length).length}));
}
return main();
}
