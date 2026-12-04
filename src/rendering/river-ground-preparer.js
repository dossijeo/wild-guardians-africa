import {regionalWaterSource} from '../world/river-ground-recipe.js';
import {createGrassGenerationQueue} from './grass-generation-queue.js';
import {validateWaterBed} from '../world/terrain-resource-payload.js';

export function createRiverGroundPreparer(){
  const queue=createGrassGenerationQueue(new Worker(new URL('./river-ground-worker.js',import.meta.url),{type:'module'}));
  let serial=0;
  async function prepare(payload,signal,onWaterBed){
    const {cx,cz,groundMask,riverGround,canyonWater,volcanicWater,savannaWater,water,waterBed}=payload;
    signal?.throwIfAborted();
    const bedOnly=!!regionalWaterSource(payload);
    if(bedOnly&&waterBed)return null;
    const id=++serial,cancel=()=>queue.cancel(id);
    signal?.addEventListener('abort',cancel,{once:true});
    try{
      const triangles=waterBed?null:water;
      const data=await queue.submit(id,{cx,cz,groundMask,riverGround,canyonWater,volcanicWater,savannaWater,water:triangles});
      signal?.throwIfAborted();
      if(!bedOnly&&(!(data?.mask instanceof Uint8Array)||data.mask.length!==35*35*4))throw Error('River ground preparation incomplete');
      if(triangles?.length){validateWaterBed(data.waterBed);onWaterBed?.(data.waterBed);}
      return data.mask;
    }finally{signal?.removeEventListener('abort',cancel);}
  }
  return {prepare,dispose:queue.dispose};
}
