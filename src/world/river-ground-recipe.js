import {BIOME_IDS} from './biome-ids.js';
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

export function regionalWaterSource({canyonWater, volcanicWater, savannaWater}){
  return canyonWater ?? volcanicWater ?? savannaWater;
}

const regionalWaterKinds = Object.freeze({
  volcanes: {key:'volcanicWater', label:'volcanic'},
  'gran-canon': {key:'canyonWater', label:'canyon'},
  sabana: {key:'savannaWater', label:'savanna'}
});
const bedBiomes = Object.keys(regionalWaterKinds);

export function regionalWaterKey(biome){
  return Object.hasOwn(regionalWaterKinds,biome) ? regionalWaterKinds[biome].key : null;
}

// Each bed is derived from one confirmed field. Keep the original payload
// names so replays and cached revisions retain their source identity.
export function validateRegionalWaterSource(payload){
  if (payload.volcanicWater === undefined && payload.canyonWater === undefined && payload.savannaWater === undefined) return;
  const supplied = bedBiomes.filter(biome => payload[regionalWaterKey(biome)] !== undefined);
  const biome = supplied[0], {key,label} = regionalWaterKinds[biome];
  if (supplied.length !== 1 || payload.riverGround !== undefined ||
      !payload.water?.length || validateSpatialTerrainState(payload[key]).biome !== BIOME_IDS[biome])
    throw TypeError('Invalid ' + label + ' water source');
  return biome;
}
