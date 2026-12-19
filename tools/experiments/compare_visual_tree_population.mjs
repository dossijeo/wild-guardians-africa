import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {collectSpatialFarTrees,createFarSpatialReplica} from '../../src/rendering/spatial-far-data.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {createSimulationAuthority} from '../../src/simulation/simulation-authority.js';
import {restoreSpatialFarState} from '../../src/world/wild-engine/spatial-far-state.js';
import {createSpatialWorld} from '../../src/world/wild-engine/spatial-world.js';

const root='docs/qa/visual-parity-20261203';
const fixtures={manglares:'manglares',sabana:'sabana-fases',volcanes:'volcanes','gran-rio':'gran-rio','gran-canon':'gran-canon',desierto:'desierto-fases'};
const wasm=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm'));
const banks=JSON.parse(readFileSync('public/content/far-vegetation.json')).biomes;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const rows=[];
for(const [biome,save] of Object.entries(fixtures)){
 const bytes=gunzipSync(readFileSync(`${root}/saves/${save}.json.gz`));
 const view=JSON.parse(readFileSync(`${root}/scenes/${biome}-gl-day.json`));
 if(hash(bytes)!==view.sha256||view.pose.quality!=='media')throw Error('Mismatched reference for '+biome);
 const options=savedNativeAuthorityOptions(bytes.toString());
 const authority=createSimulationAuthority(wasm,options.snapshot,options.chunkKeys,options);
 const {snapshot}=authority.captureFarVisualState();
 authority.dispose();
 const reference=createFarSpatialReplica(wasm,snapshot.terrain),replica=createSpatialWorld(wasm);
 restoreSpatialFarState(replica,snapshot);
 const slots=banks[snapshot.terrain.biome].map(species=>species.slot);
 const [x,,z]=view.pose.position,gl=[],gpu=[];
 let regions=0;
 // Same 90–330 m medium-quality demand as the ordinary regional owner.
 for(let cz=Math.floor((z-330+24)/48);cz<=Math.floor((z+330+24)/48);cz++){
  for(let cx=Math.floor((x-330+24)/48);cx<=Math.floor((x+330+24)/48);cx++){
   const dx=Math.abs(cx*48-x),dz=Math.abs(cz*48-z);
   if(Math.hypot(Math.max(0,dx-24),Math.max(0,dz-24))>330||Math.hypot(dx+24,dz+24)<90)continue;
   const region={minX:cx*48-24,maxX:cx*48+24,minZ:cz*48-24,maxZ:cz*48+24};
   gl.push(...collectSpatialFarTrees(reference,region,{slots,suppressed:snapshot.removedProps}));
   gpu.push(...replica.queryFarVisualChunk(cx,cz,{slots}).instances.flat());
   regions++;
  }
 }
 const signature=trees=>hash(JSON.stringify(trees.map(t=>[t.id,t.slot,t.x,t.y,t.z,t.yaw,t.sx,t.sy,t.sz]).sort((a,b)=>a[0].localeCompare(b[0]))));
 const row={biome,save:view.sha256,eye:view.pose.position,slots,regions,reference:gl.length,replica:gpu.length,gl:signature(gl),gpu:signature(gpu)};
 rows.push(row);
 if(row.gl!==row.gpu)process.exitCode=1;
}
console.log(JSON.stringify(rows,null,2));
