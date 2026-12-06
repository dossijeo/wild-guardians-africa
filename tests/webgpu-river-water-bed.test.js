import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {DataTexture,Vector3} from 'three';
import {texture,uniform} from 'three/tsl';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createSpatialTerrainView} from '../src/world/wild-engine/spatial-terrain-view.js';
import {riverGroundRecipe} from '../src/world/river-ground-recipe.js';
import {createRiverGroundDerivation} from '../src/rendering/river-ground-derivation.js';
import {prepareNaturalWaterBed} from '../src/rendering/natural-water-edges.js';
import {nativeWaterBuffer} from '../src/rendering/water-geometry.js';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';

test('Grand River derives the WebGL bed and shoreline from each wet chunk of the saved village',async()=>{
 const read=path=>readFile(new URL(path,import.meta.url));
 const module=await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
 const save=JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/gran-rio.json.gz')));
 const source=createSpatialWorld(module),derive=createRiverGroundDerivation(createSpatialWorld(module));
 source.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,0,0);
 const world={state:{biome:'gran-rio'},nav:{field:createSpatialTerrainView(source)}};
 for(const [cx,cz,wet] of [[0,0,true],[-1,0,true],[2,0,false]]){
  if(source.selectChunk(cx,cz)<0)source.addChunk(cx,cz);
  const chunk=source.chunkPayload(),recipe=riverGroundRecipe(source.terrainState(),cx,cz);
  let bed=null;
  derive({...chunk,riverGround:recipe},value=>{bed=value;});
  assert.equal(!!bed,wet);
  if(wet){
   const geometry=nativeWaterBuffer(chunk.water);
   try{assert.deepEqual(bed,prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false}).next().value);}
   finally{geometry.dispose();}
  }
 }
});

test('Grand River uses the same reflected color with a per-region shoreline opacity',()=>{
 const atlas=new DataTexture(),clockNode=uniform(0);
 const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),blend:uniform(1),night:uniform(0),light:uniform(new Vector3(0,1,0))};
 const source=createWebGpuWaterMaterial({color:'#478996',seed:712,clockNode,environment,globalSurface:true,biome:'gran-rio'});
 const bed={nx:2,nz:2,width:1,height:1,minX:1,minZ:2,lo:.3,span:.4,bytes:new Uint8Array(16)};
 const river=source.userData.createRegionalWater(bed);
 try{
  assert.equal(river.colorNode,source.colorNode);assert.equal(river.transparent,true);assert.equal(river.depthWrite,false);
  assert(river.opacityNode?.isNode);assert.equal(river.bedMap.image.data,bed.bytes);
  assert.throws(()=>source.userData.createRegionalWater(bed,true),/sediment/);
 }finally{river.dispose();source.dispose();atlas.dispose();}
});
