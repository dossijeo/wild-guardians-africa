import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {MeshBasicMaterial,Scene} from 'three';
import {uniform} from 'three/tsl';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createSpatialTerrainView} from '../src/world/wild-engine/spatial-terrain-view.js';
import {regionalGroundRecipe} from '../src/world/river-ground-recipe.js';
import {copyTerrainResourcePayload} from '../src/world/terrain-resource-payload.js';
import {createRiverGroundDerivation} from '../src/rendering/river-ground-derivation.js';
import {prepareNaturalWaterBed} from '../src/rendering/natural-water-edges.js';
import {nativeWaterBuffer} from '../src/rendering/water-geometry.js';
import {createWebGpuLavaMaterial} from '../src/rendering/webgpu-lava-material.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';

test('Volcanic pool uses its own confirmed terrain bed and releases its texture on retirement',async()=>{
  const read=path=>readFile(new URL(path,import.meta.url));
  const module=await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
  const save=JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/volcanes.json.gz')));
  const source=createSpatialWorld(module),derive=createRiverGroundDerivation(createSpatialWorld(module));
  const cx=2,cz=-1;
  source.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,cx,cz);
  if(source.selectChunk(cx,cz)<0)source.addChunk(cx,cz);
  const chunk=source.chunkPayload(),recipe=regionalGroundRecipe(source.terrainState(),cx,cz,'volcanoes');
  const payload=copyTerrainResourcePayload({...chunk,volcanicWater:recipe});
  assert.deepEqual(payload.volcanicWater,recipe);
  assert.notEqual(payload.volcanicWater.settlements,recipe.settlements);
  assert.throws(()=>copyTerrainResourcePayload({...chunk,volcanicWater:{...recipe,biome:'canyons'}}),/volcanic water/);
  assert.throws(()=>copyTerrainResourcePayload({...chunk,volcanicWater:recipe,canyonWater:{...recipe,biome:'canyons'}}),/volcanic water/);
  let bed;
  assert.equal(derive(payload,value=>{bed=value;}),null);
  const geometry=nativeWaterBuffer(chunk.water),world={state:{biome:'volcanes'},nav:{field:createSpatialTerrainView(source)}};
  try{assert.deepEqual(bed,prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false}).next().value);}
  finally{geometry.dispose();}
  const scene=new Scene(),ground=new MeshBasicMaterial();
  const material=createWebGpuLavaMaterial({color:'#ed5c18',seed:recipe.seed,clockNode:uniform(0),clip:false});
  const residency=createWebGpuTerrainResidency({scene,material:ground,waterMaterial:material});
  try{
    assert.ok(residency.prepareRevision(payload,1,null,{waterBed:bed}).abort());
    assert.equal(scene.children.length,0);
    assert.ok(residency.prepareRevision(payload,1,null,{waterBed:bed}).commit());
    const water=residency.getWater(cx,cz),lava=water.material;
    assert.equal(water.renderOrder,0);
    assert.equal(lava.bedMap.image.data,bed.bytes);
    assert.equal(lava.colorNode,material.colorNode);
    assert.equal(lava.depthWrite,false);
    assert.equal(lava.transparent,true);
    const released=[];
    for(const resource of [lava,lava.bedMap])resource.addEventListener('dispose',()=>released.push(resource));
    residency.dispose();assert.deepEqual(new Set(released),new Set([lava,lava.bedMap]));
  }finally{residency.dispose();ground.dispose();material.dispose();}
});
