import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {DataTexture,MeshBasicMaterial,Scene,Vector3} from 'three';
import {texture,uniform} from 'three/tsl';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createSpatialTerrainView} from '../src/world/wild-engine/spatial-terrain-view.js';
import {regionalGroundRecipe} from '../src/world/river-ground-recipe.js';
import {copyTerrainResourcePayload} from '../src/world/terrain-resource-payload.js';
import {createRiverGroundDerivation} from '../src/rendering/river-ground-derivation.js';
import {prepareNaturalWaterBed} from '../src/rendering/natural-water-edges.js';
import {nativeWaterBuffer} from '../src/rendering/water-geometry.js';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';

test('Canyon shore and opaque interior share the WebGL bed and retire with their terrain revision',async()=>{
 const read=path=>readFile(new URL(path,import.meta.url));
 const module=await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
 const save=JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/gran-canon.json.gz')));
 const source=createSpatialWorld(module),derive=createRiverGroundDerivation(createSpatialWorld(module));
 const cx=-1,cz=3;
 source.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,cx,cz);
 if(source.selectChunk(cx,cz)<0)source.addChunk(cx,cz);
 const chunk=source.chunkPayload(),recipe=regionalGroundRecipe(source.terrainState(),cx,cz,'canyons');
 const payload=copyTerrainResourcePayload({...chunk,canyonWater:recipe});
 assert.deepEqual(payload.canyonWater,recipe);
 assert.notEqual(payload.canyonWater.settlements,recipe.settlements);
 assert.throws(()=>copyTerrainResourcePayload({...chunk,canyonWater:{...recipe,biome:'grand_river'}}),/canyon water/);
 let bed;
 assert.equal(derive(payload,value=>{bed=value;}),null);
 const geometry=nativeWaterBuffer(chunk.water),world={state:{biome:'gran-canon'},nav:{field:createSpatialTerrainView(source)}};
 try{assert.deepEqual(bed,prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false}).next().value);}
 finally{geometry.dispose();}

 const atlas=new DataTexture(),clockNode=uniform(0);
 const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),blend:uniform(1),night:uniform(0),light:uniform(new Vector3(0,1,0))};
 const waterMaterial=createWebGpuWaterMaterial({color:'#478996',seed:712,clockNode,environment,globalSurface:true,biome:'gran-canon'});
 const scene=new Scene(),ground=new MeshBasicMaterial(),residency=createWebGpuTerrainResidency({scene,material:ground,waterMaterial});
 try{
  const cancelled=residency.prepareRevision(payload,1,null,{waterBed:bed});
  assert.equal(scene.children.length,0);
  assert(cancelled.abort());
  assert.equal(residency.size,0);
  assert(residency.prepareRevision(payload,1,null,{waterBed:bed}).commit());
  const water=residency.getWater(cx,cz),rim=water.material,core=water.children[0];
  assert.equal(water,residency.waterForGround(residency.get(cx,cz)));
  assert.equal(core.geometry,water.geometry);assert.equal(core.renderOrder,-1);
  assert.equal(core.material.bedMap,rim.bedMap);assert.equal(rim.bedMap.image.data,bed.bytes);
  assert.equal(rim.depthWrite,false);assert.equal(rim.transparent,true);
  assert.equal(core.material.depthWrite,true);assert.equal(core.material.transparent,false);
  assert(rim.maskNode?.isNode&&core.material.maskNode?.isNode);assert.equal(core.material.colorNode,rim.colorNode);
  const released=[];
  for(const resource of [rim,core.material,rim.bedMap])resource.addEventListener('dispose',()=>released.push(resource));
  residency.dispose();assert.equal(released.length,3);assert.equal(new Set(released).size,3);
 }finally{residency.dispose();waterMaterial.dispose();ground.dispose();atlas.dispose();}
});
