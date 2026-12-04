import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {DataTexture,LinearFilter,Mesh,MeshBasicMaterial,PerspectiveCamera,PlaneGeometry,Scene,Vector3} from 'three';
import {texture,uniform} from 'three/tsl';
import {WebGPURenderer} from 'three/webgpu';
import {createSpatialWorld} from '../src/world/wild-engine/spatial-world.js';
import {createSpatialTerrainView} from '../src/world/wild-engine/spatial-terrain-view.js';
import {regionalGroundRecipe} from '../src/world/river-ground-recipe.js';
import {copyTerrainResourcePayload} from '../src/world/terrain-resource-payload.js';
import {createRiverGroundDerivation} from '../src/rendering/river-ground-derivation.js';
import {prepareNaturalWaterBed} from '../src/rendering/natural-water-edges.js';
import {nativeWaterBuffer} from '../src/rendering/water-geometry.js';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';

test('Canyon water mixes display color with atmospheric fog at camera depth',()=>{
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 const atlas=new DataTexture(new Uint8Array([128,128,128,255]),1,1);
 atlas.minFilter=LinearFilter;atlas.magFilter=LinearFilter;
 const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),blend:uniform(1),night:uniform(.25),light:uniform(new Vector3(0,1,0))};
 const geometry=new PlaneGeometry(),clockNode=uniform(0);
 const materials=['gran-canon','sabana'].map(biome=>createWebGpuWaterMaterial({color:'#478996',seed:712,clockNode,environment,globalSurface:true,biome}));
 try{
  const [canyon,savanna]=materials.map(material=>{
   const builder=renderer.backend.createNodeBuilder(new Mesh(geometry,material),renderer);
   builder.scene=new Scene();builder.camera=new PerspectiveCamera();builder.build();
   return builder.fragmentShader;
  });
  const depthFog=/smoothstep\(\s*90\.0,\s*480\.0,\s*\(\s*-\s*v_positionView\.z\s*\)\s*\)/;
  assert.match(canyon,depthFog);
  assert.match(canyon,/sRGBTransferOETF\( mix\(/);
  assert.doesNotMatch(savanna,depthFog);
 }finally{for(const material of materials)material.dispose();geometry.dispose();atlas.dispose();}
});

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

test('Savanna resident river derives the approved bed from its own wet region',async()=>{
 const read=path=>readFile(new URL(path,import.meta.url));
 const module=await WebAssembly.compile(await read('../src/world/wild-engine/spatial-savanna.wasm'));
 const save=JSON.parse(gunzipSync(await read('../docs/qa/visual-parity-20261203/saves/sabana-fases.json.gz')));
 const source=createSpatialWorld(module),derive=createRiverGroundDerivation(createSpatialWorld(module));
 const cx=0,cz=-1;
 source.restoreState(save.workerNativeAuthorityCheckpoint.spatialState,cx,cz);
 if(source.selectChunk(cx,cz)<0)source.addChunk(cx,cz);
 const chunk=source.chunkPayload(),recipe=regionalGroundRecipe(source.terrainState(),cx,cz,'savanna');
 const payload=copyTerrainResourcePayload({...chunk,savannaWater:recipe});
 assert.deepEqual(payload.savannaWater,recipe);
 assert.notEqual(payload.savannaWater.settlements,recipe.settlements);
 assert.throws(()=>copyTerrainResourcePayload({...chunk,savannaWater:{...recipe,biome:'canyons'}}),/savanna water/);
 assert.throws(()=>copyTerrainResourcePayload({...payload,water:new Float32Array()}),/savanna water/);
 assert.throws(()=>copyTerrainResourcePayload({...payload,canyonWater:{...recipe,biome:'canyons'}}),/water source/);
 let bed;
 assert.equal(derive(payload,value=>{bed=value;}),null);
 const geometry=nativeWaterBuffer(chunk.water),world={state:{biome:'sabana'},nav:{field:createSpatialTerrainView(source)}};
 try{assert.deepEqual(bed,prepareNaturalWaterBed(world,geometry,cx,cz,{yielding:false}).next().value);}
 finally{geometry.dispose();}
 const atlas=new DataTexture();
 const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),blend:uniform(1),night:uniform(0),light:uniform(new Vector3(0,1,0))};
 const base=createWebGpuWaterMaterial({color:'#478996',seed:recipe.seed,clockNode:uniform(0),environment,globalSurface:true,biome:'sabana'});
 const ground=new MeshBasicMaterial(),scene=new Scene(),residency=createWebGpuTerrainResidency({scene,material:ground,waterMaterial:base});
 try{
  assert(residency.prepareRevision(payload,1,null,{waterBed:bed}).abort());
  assert.equal(scene.children.length,0);
  assert(residency.prepareRevision(payload,1,null,{waterBed:bed}).commit());
  const water=residency.getWater(cx,cz);
  assert.equal(water.children.length,0);
  assert.equal(water.material.bedMap.image.data,bed.bytes);
  assert.equal(water.material.colorNode,base.colorNode);
  assert.equal(water.material.depthWrite,false);
  assert(water.material.opacityNode?.isNode);
  assert.equal(water.material.userData.ownedTerrainTextureBytes,bed.bytes.byteLength);
 }finally{residency.dispose();ground.dispose();base.dispose();atlas.dispose();}
});
