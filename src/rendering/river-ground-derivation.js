import {createSpatialTerrainView} from '../world/wild-engine/spatial-terrain-view.js';
import {validateRiverGroundRecipe} from '../world/river-ground-recipe.js';
import {createRiverYardSites,riverYardIslands} from './river-yard-islands.js';
import {riverBankMask} from './river-bank-mask.js';
import {BufferAttribute,BufferGeometry} from 'three';
import {prepareNaturalWaterBed} from './natural-water-edges.js';

export function createRiverGroundDerivation(core){
  let seed,field,signature,sites;
  return ({cx,cz,groundMask,riverGround,water},onWaterBed)=>{
    validateRiverGroundRecipe(riverGround);
    if(!(groundMask instanceof Uint8Array)||groundMask.length!==35*35*4)throw TypeError('Invalid native river mask');
    if(seed!==riverGround.seed){
      core.generate(riverGround.seed,cx,cz,riverGround.biome);
      field=createSpatialTerrainView(core);
      seed=riverGround.seed;
      signature=null;
    }
    const key=JSON.stringify(riverGround.settlements);
    if(key!==signature){
      signature=null;
      const list=riverGround.settlements;
      core.applySettlements(list.slice(0,256),{replace:true});
      for(let i=256;i<list.length;i+=256)core.applySettlements(list.slice(i,i+256));
      sites=createRiverYardSites(field,{snapshot:()=>riverGround})();
      signature=key;
    }
    const bounds={minX:cx*48-24,minZ:cz*48-24};
    if(onWaterBed&&water?.length){
      const geometry=new BufferGeometry();
      try{
        geometry.setAttribute('position',new BufferAttribute(water,3));
        const world={state:{biome:'gran-rio'},nav:{field}};
        onWaterBed(prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false}).next().value);
      }finally{geometry.dispose();}
    }
    return riverBankMask(riverYardIslands(groundMask,bounds,field,sites),field,bounds);
  };
}
