import {createSpatialTerrainView} from '../world/wild-engine/spatial-terrain-view.js';
import {validateSpatialTerrainState} from '../world/wild-engine/spatial-state.js';
import {validateRiverGroundRecipe} from '../world/river-ground-recipe.js';
import {createRiverYardSites,riverYardIslands} from './river-yard-islands.js';
import {riverBankMask} from './river-bank-mask.js';
import {BufferAttribute,BufferGeometry} from 'three';
import {prepareNaturalWaterBed} from './natural-water-edges.js';

export function createRiverGroundDerivation(core){
  let seed,biome,field,signature,sites;
  return ({cx,cz,groundMask,riverGround,canyonWater,volcanicWater,water},onWaterBed)=>{
    const bedSource=canyonWater??volcanicWater,source=bedSource??riverGround;
    if(bedSource){
      const expected=canyonWater?'canyons':'volcanoes';
      if(riverGround||(canyonWater&&volcanicWater)||validateSpatialTerrainState(source).biome!==expected)throw TypeError('Invalid regional water source');
    }else validateRiverGroundRecipe(source);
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
        const world={state:{biome:volcanicWater?'volcanes':canyonWater?'gran-canon':'gran-rio'},nav:{field}};
        onWaterBed(prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false,nativeGrid:!!canyonWater}).next().value);
      }finally{geometry.dispose();}
    }
    if(bedSource)return null;
    return riverBankMask(riverYardIslands(groundMask,bounds,field,sites),field,bounds);
  };
}
