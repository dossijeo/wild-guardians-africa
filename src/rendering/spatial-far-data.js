import {createSpatialWorld} from '../world/wild-engine/spatial-world.js';
import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';

// Worker-owned visual replica. Never expand gameplay residency or navigation.
export function createFarSpatialReplica(module,terrain){
 validateSpatialTerrainState(terrain);
 const core=createSpatialWorld(module);
 core.generate(terrain.seed,0,0,terrain.biome,terrain);
 terrain.settlements.forEach((s,i)=>{if(s.waterFalloff!==undefined){core.applySettlements([s],{replace:i===0});return;}if(i===0)core.setSettlement(s.x,s.z,s.hx,s.hz);else core.addSettlement(s.x,s.z,s.hx,s.hz);});
 core.removeChunk(0,0);
 return core;
}

export function collectSpatialFarTrees(core,bounds,{slots=[0,1,2,3],suppressed=[]}={}){
 if(![bounds?.minX,bounds?.maxX,bounds?.minZ,bounds?.maxZ].every(Number.isFinite)||bounds.minX>=bounds.maxX||bounds.minZ>=bounds.maxZ)throw TypeError('Invalid far spatial bounds');
 const minX=Math.floor((bounds.minX+24)/48),maxX=Math.floor((bounds.maxX+24-1e-9)/48),minZ=Math.floor((bounds.minZ+24)/48),maxZ=Math.floor((bounds.maxZ+24-1e-9)/48);
 if((maxX-minX+1)*(maxZ-minZ+1)>1024)throw RangeError('Far spatial region exceeds budget');
 if(!Array.isArray(slots)||slots.some(s=>!Number.isInteger(s)||s<0||s>19))throw TypeError('Invalid far slots');
 slots=[...new Set(slots)];
 if(!slots.length)return [];
 const hidden=new Set(suppressed),trees=[],seen=new Set();
 for(let cz=minZ;cz<=maxZ;cz++)for(let cx=minX;cx<=maxX;cx++){
  // Tree contacts need only the requested prop slots. Building a playable
  // chunk here also rasterizes the full river network for every distant tile.
  const {instances}=core.queryFarVisualChunk(cx,cz,{slots});
  for(const slot of slots)for(const t of instances[slot]){
   if(t.x<bounds.minX||t.x>=bounds.maxX||t.z<bounds.minZ||t.z>=bounds.maxZ||hidden.has(t.id)||seen.has(t.id))continue;
   seen.add(t.id);trees.push(t);
  }
 }
 return trees.sort((a,b)=>a.id.localeCompare(b.id));
}
