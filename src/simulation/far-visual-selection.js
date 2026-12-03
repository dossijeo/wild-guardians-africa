import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';

// Each query shares the regional port's existing credit, revision and cancellation.
// The horizon worker needs the terrain recipe only. Geometry is built at the
// receiving end so the multi-megabyte mesh never crosses the authority lane.
export function validFarSelection(request){
 if(request?.kind==='horizonTerrain')return request.slots===undefined&&Number.isSafeInteger(request.expectedRevision)&&request.expectedRevision>0;
 const slots=request?.slots;
 return request?.kind===undefined&&Array.isArray(slots)&&slots.length>0&&slots.every(slot=>Number.isInteger(slot)&&slot>=0&&slot<20)&&new Set(slots).size===slots.length;
}

export function validFarContents(request,value,validateInstances=false){
 if(request.kind==='horizonTerrain'){
  if(value.kind!=='horizonTerrain'||value.instances!==undefined||!['canyons','desert'].includes(value.terrain?.biome))return false;
  try{validateSpatialTerrainState(value.terrain);return true;}catch{return false;}
 }
 return value.kind===undefined&&Array.isArray(value.instances)&&value.instances.length===20&&value.instances.every((items,slot)=>
  Array.isArray(items)&&(!items.length||request.slots.includes(slot))&&(!validateInstances||items.every(item=>
   typeof item?.id==='string'&&item.id&&item.slot===slot&&[item.x,item.y,item.z,item.yaw,item.sx,item.sy,item.sz].every(Number.isFinite))));
}

export function horizonTerrainResult(request,terrain){
 if(!validFarSelection(request)||request.kind!=='horizonTerrain'||!['canyons','desert'].includes(terrain?.biome))return null;
 return {kind:'horizonTerrain',cx:request.cx,cz:request.cz,terrain:validateSpatialTerrainState(terrain)};
}
