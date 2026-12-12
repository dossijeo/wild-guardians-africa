import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';

const terrainBiomes=new Map([
 ['horizonTerrain',['canyons','desert']],
 ['regionalGroundTerrain',['savanna','grand_river','mangrove','volcanoes']]
]);

export function isFarTerrainRequest(request){return terrainBiomes.has(request?.kind);}

// Each query shares the regional port's existing credit, revision and cancellation.
// The horizon worker needs the terrain recipe only. Geometry is built at the
// receiving end so the multi-megabyte mesh never crosses the authority lane.
export function validFarSelection(request){
 if(isFarTerrainRequest(request))return request.slots===undefined&&Number.isSafeInteger(request.expectedRevision)&&request.expectedRevision>0;
 const slots=request?.slots;
 return request?.kind===undefined&&Array.isArray(slots)&&slots.length>0&&slots.every(slot=>Number.isInteger(slot)&&slot>=0&&slot<20)&&new Set(slots).size===slots.length;
}

export function validFarContents(request,value,validateInstances=false){
 if(isFarTerrainRequest(request)){
  if(value.kind!==request.kind||value.instances!==undefined||!terrainBiomes.get(request.kind).includes(value.terrain?.biome))return false;
  try{validateSpatialTerrainState(value.terrain);return true;}catch{return false;}
 }
 return value.kind===undefined&&Array.isArray(value.instances)&&value.instances.length===20&&value.instances.every((items,slot)=>
  Array.isArray(items)&&(!items.length||request.slots.includes(slot))&&(!validateInstances||items.every(item=>
   typeof item?.id==='string'&&item.id&&item.slot===slot&&[item.x,item.y,item.z,item.yaw,item.sx,item.sy,item.sz].every(Number.isFinite))));
}

export function farTerrainResult(request,terrain){
 if(!validFarSelection(request)||!terrainBiomes.get(request.kind)?.includes(terrain?.biome))return null;
 return {kind:request.kind,cx:request.cx,cz:request.cz,terrain:validateSpatialTerrainState(terrain)};
}
