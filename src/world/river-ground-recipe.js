import {validateSpatialTerrainState} from './wild-engine/spatial-state.js';

// Match settlementNearChunk in the native terrain transaction. A distant village
// cannot change this region's yard or ponds, or the region's retained identity.
export function regionalGroundRecipe({seed,settlements},cx,cz,biome){
  const nearby=settlements.filter(site=>{
    const dx=Math.max(0,Math.abs(site.x-cx*48)-24);
    const dz=Math.max(0,Math.abs(site.z-cz*48)-24);
    const clear=Math.max(19,Math.hypot(site.hx,site.hz));
    return Math.hypot(dx,dz)<clear+13+32;
  });
  return {version:nearby.some(site=>site.waterFalloff!==undefined)?2:1,biome,seed,settlements:nearby};
}

export function riverGroundRecipe(state,cx,cz){return regionalGroundRecipe(state,cx,cz,'grand_river');}

export function validateRiverGroundRecipe(recipe){
  if(validateSpatialTerrainState(recipe).biome!=='grand_river')throw TypeError('Invalid river ground source');
  return recipe;
}
