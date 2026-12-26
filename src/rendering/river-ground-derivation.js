import {createSpatialTerrainView} from '../world/wild-engine/spatial-terrain-view.js';
import {regionalWaterSource,validateRegionalWaterSource,validateRiverGroundRecipe} from '../world/river-ground-recipe.js';
import {createRiverYardSites,riverYardIslands} from './river-yard-islands.js';
import {riverBankMask} from './river-bank-mask.js';
import {BufferAttribute,BufferGeometry} from 'three';
import {prepareNaturalWaterBed} from './natural-water-edges.js';

export function createRiverGroundDerivation(core){
  let seed,biome,field,signature,sites;
  return (payload,onWaterBed)=>{
    const {cx,cz,groundMask,riverGround,water}=payload;
    const bedSource=regionalWaterSource(payload),source=bedSource??riverGround;
    const gameBiome=bedSource?validateRegionalWaterSource(payload):'gran-rio';
    if(!bedSource)validateRiverGroundRecipe(source);
    if(!bedSource&&(!(groundMask instanceof Uint8Array)||groundMask.length!==35*35*4))throw TypeError('Invalid native river mask');
    if(seed!==source.seed||biome!==source.biome){
      core.generate(source.seed,cx,cz,source.biome);
      field=createSpatialTerrainView(core);
      seed=source.seed;biome=source.biome;
      signature=null;
    }
    const key=JSON.stringify(source.settlements);
    if(key!==signature){
      signature=null;
      const list=source.settlements;
      core.applySettlements(list.slice(0,256),{replace:true});
      for(let i=256;i<list.length;i+=256)core.applySettlements(list.slice(i,i+256));
      sites=bedSource?null:createRiverYardSites(field,{snapshot:()=>source})();
      signature=key;
    }
    const bounds={minX:cx*48-24,minZ:cz*48-24};
    if(onWaterBed&&water?.length){
      const geometry=new BufferGeometry();
      try{
        geometry.setAttribute('position',new BufferAttribute(water,3));
        const world={state:{biome:gameBiome},nav:{field}};
        onWaterBed(prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false,nativeGrid:source.biome==='canyons'}).next().value);
      }finally{geometry.dispose();}
    }
    if(bedSource)return null;
    return riverBankMask(riverYardIslands(groundMask,bounds,field,sites),field,bounds);
  };
}
