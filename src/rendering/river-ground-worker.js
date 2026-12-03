import {createRiverGroundDerivation} from './river-ground-derivation.js';
import {createSpatialWorld} from '../world/wild-engine/spatial-world.js';
import wasmUrl from '../world/wild-engine/spatial-savanna.wasm?url';

let ready;
async function load(){
  const response=await fetch(wasmUrl);
  if(!response.ok)throw Error('River terrain WASM '+response.status);
  const module=await WebAssembly.compile(await response.arrayBuffer());
  return createRiverGroundDerivation(createSpatialWorld(module));
}
self.onmessage=async({data:{id,request}})=>{
  try{
    const derive=await (ready??=load());
    let waterBed=null;
    const mask=derive(request,bed=>{waterBed=bed;});
    self.postMessage({id,result:{mask,waterBed}},waterBed?[mask.buffer,waterBed.bytes.buffer]:[mask.buffer]);
  }catch(error){self.postMessage({id,error:String(error.message??error)});}
};
