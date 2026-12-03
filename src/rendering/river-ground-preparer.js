import {createGrassGenerationQueue} from './grass-generation-queue.js';

export function createRiverGroundPreparer(){
  const queue=createGrassGenerationQueue(new Worker(new URL('./river-ground-worker.js',import.meta.url),{type:'module'}));
  let serial=0;
  async function prepare({cx,cz,groundMask,riverGround},signal){
    signal?.throwIfAborted();
    const id=++serial,cancel=()=>queue.cancel(id);
    signal?.addEventListener('abort',cancel,{once:true});
    try{
      const data=await queue.submit(id,{cx,cz,groundMask,riverGround});
      signal?.throwIfAborted();
      if(!(data instanceof Uint8Array)||data.length!==35*35*4)throw Error('River ground preparation incomplete');
      return data;
    }finally{signal?.removeEventListener('abort',cancel);}
  }
  return {prepare,dispose:queue.dispose};
}
