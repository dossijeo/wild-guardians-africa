import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {createWebGpuSavannaGround,grassGroundParameters,grassGroundBiome} from '../src/rendering/webgpu-savanna-ground.js';
import {assetUrl} from '../src/rendering/asset-url.js';
import {DESERT_SAND_NORMAL_PATH} from '../src/rendering/global-desert-sand.js';
import {CANYON_ROCK_PATH} from '../src/rendering/global-canyon-rock.js';
import {savannaGroundRecipe} from '../src/rendering/webgpu-material-graph-catalog.js';
import {createWebGpuVolcanicGround} from '../src/rendering/webgpu-volcanic-ground.js';

const tile={base:'base',normal:'normal',arh:'arh',scale:.12,normalBoost:1.05,relief:.22};
const fetchImpl=async()=>({ok:true,json:async()=>({savanna:tile})});

test('all parallax ground shaders initialize the shared atlas gradients outside the relief branch',async()=>{
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 const geometry=new THREE.PlaneGeometry();
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3));
 const options={imageLoader:async()=>({close(){}}),fetchImpl:async()=>({ok:true,json:async()=>({savanna:tile,grand_river:tile,canyons:tile,volcanoes:tile})})};
 try{
  for(const biome of ['savanna','grand_river','canyons','volcanoes']){
   const create=biome==='volcanoes'?createWebGpuVolcanicGround:createWebGpuSavannaGround;
   const provider=await create({...options,biome}),material=provider.create({cx:0,cz:0});
   try{
    const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);
    builder.camera=new THREE.PerspectiveCamera();builder.scene=new THREE.Scene();builder.build();
    const shader=builder.fragmentShader,start=shader.indexOf('for ( var i : i32 = 0; i < 8;');
    assert.ok(start>0,biome);
    if(biome!=='volcanoes')assert.match(shader,/max\( 0\.86, mix\( 0\.92, clamp\(/,biome);
    assert.match(shader.slice(0,start),/^\tgroundUvDx = dpdx\(/m,biome);
    assert.match(shader.slice(0,start),/^\tgroundUvDy = - dpdy\(/m,biome);
    assert.equal((shader.slice(start).match(/textureSampleGrad\([^;]+groundUvDx, groundUvDy\s*\)/g)??[]).length,4,biome);
   }finally{material.dispose();provider.dispose();}
  }
 }finally{geometry.dispose();}
});

test('invalid light or incomplete environment fails before downloading assets',async()=>{
 let calls=0;const fetchSpy=async()=>{calls++;return fetchImpl();},day={isTextureNode:true},dark={isTextureNode:true},blend={isNode:true};
 await assert.rejects(createWebGpuSavannaGround({fetchImpl:fetchSpy,light:{}}),/options/);
 await assert.rejects(createWebGpuSavannaGround({fetchImpl:fetchSpy,environment:{day,dark,blend}}),/options/);
 assert.equal(calls,0);
});

test('grand river uses its authored atlas and river coverage and tint uniforms',async()=>{
 assert.equal(grassGroundBiome('gran-rio'),'grand_river');assert.equal(grassGroundBiome('sabana'),'savanna');assert.equal(grassGroundBiome('manglares'),null);
 const requests=[],river={...tile,base:'river-base',normal:'river-normal',arh:'river-arh'},provider=await createWebGpuSavannaGround({biome:'grand_river',fetchImpl:async()=>({ok:true,json:async()=>({savanna:tile,grand_river:river,canyons:tile})}),imageLoader:async url=>{requests.push(url);return {close(){}};}}),material=provider.create({cx:0,cz:0});
 const geometry=new THREE.PlaneGeometry(),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{assert.deepEqual(requests,['river-base','river-normal','river-arh','base','normal','arh']);assert.deepEqual(grassGroundParameters('grand_river'),{tint:[1.14,1.18,1.05],coverageFloor:.70});assert.equal(material._wgGroundMask.image.width,1);assert.deepEqual(Array.from(material._wgGroundMask.image.data),[128,128,166,0]);geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(.5),3));const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.fragmentShader,/textureSampleGrad/);}finally{geometry.dispose();material.dispose();provider.dispose();}
 await assert.rejects(createWebGpuSavannaGround({biome:'unknown',fetchImpl}),/options/);
});

test('grass parameters share a recipe while the river and canyon substrate layers compile distinct shaders',async()=>{
 const textures=[new THREE.Texture(),new THREE.Texture(),new THREE.Texture()],args={textures,scale:.155,normalBoost:1.2,relief:.075};
 assert.equal(savannaGroundRecipe(args).key,savannaGroundRecipe({...args,normalBoost:1.15,scale:.12,relief:.2}).key);
 assert.notEqual(savannaGroundRecipe(args).key,savannaGroundRecipe({...args,textures:[new THREE.Texture(),textures[1],textures[2]]}).key);
 const providerOptions={fetchImpl:async()=>({ok:true,json:async()=>({savanna:{...tile,normalBoost:1.2},grand_river:{...tile,base:'river-base',normalBoost:1.15},canyons:{...tile,base:'canyon-base',normalBoost:1.35}})}),imageLoader:async()=>({close(){}})},providers=await Promise.all([createWebGpuSavannaGround(providerOptions),createWebGpuSavannaGround({...providerOptions,biome:'grand_river'}),createWebGpuSavannaGround({...providerOptions,biome:'canyons'})]),materials=providers.map(p=>p.create({cx:0,cz:0})),geometry=new THREE.PlaneGeometry(),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(.5),3));
 try{const shaders=materials.map(material=>{const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();return {vertex:builder.vertexShader,fragment:builder.fragmentShader};});assert.notEqual(shaders[0].fragment,shaders[1].fragment);assert.equal((shaders[1].fragment.match(/textureSampleGrad\(/g)??[]).length,(shaders[0].fragment.match(/textureSampleGrad\(/g)??[]).length+3);assert.notEqual(shaders[0].fragment,shaders[2].fragment);}finally{geometry.dispose();for(const material of materials)material.dispose();for(const provider of providers)provider.dispose();for(const texture of textures)texture.dispose();}
});

test('canyon preparation distinguishes its cliff, sand normal and sand color from the grass tile',()=>{
 const textures=Array.from({length:6},()=>new THREE.Texture());
 try{
  const args={textures:textures.slice(0,3),scale:.08,normalBoost:1.35,relief:.1};
  const layers=textures.slice(3),canyon=savannaGroundRecipe({...args,canyonLayers:layers});
  const river=savannaGroundRecipe({...args,riverLayers:layers});
  assert.notEqual(canyon.key,river.key);assert.deepEqual(river.structural.layerIds,layers.map(t=>t.uuid));
  assert.deepEqual(canyon.structural.layerIds,layers.map(t=>t.uuid));
  assert.notEqual(canyon.key,savannaGroundRecipe(args).key);
  assert.notEqual(canyon.key,savannaGroundRecipe({...args,canyonLayers:[layers[0],layers[2],layers[1]]}).key);
  assert.throws(()=>savannaGroundRecipe({...args,canyonLayers:layers.slice(1)}),/canyon ground layers/);
 }finally{textures.forEach(t=>t.dispose());}
});

test('savanna chunks share their shader graph and own independent confirmed masks',async()=>{
 const images=[],provider=await createWebGpuSavannaGround({fetchImpl,imageLoader:async()=>{const bitmap={close(){this.closed=true;}};images.push(bitmap);return bitmap;}});
 const first=provider.create({cx:0,cz:0,groundMask:new Uint8Array(35*35*4)}),second=provider.create({cx:1,cz:-1,groundMask:new Uint8Array(35*35*4)});
 try{assert.equal(first.outputNode,second.outputNode);assert.notEqual(first._wgGroundMask,second._wgGroundMask);assert.deepEqual(second._wgGroundMin.toArray(),[24,-72]);assert.equal(first._wgGroundMask.image.width,35);let disposed=0;first._wgGroundMask.addEventListener('dispose',()=>disposed++);first.dispose();assert.equal(disposed,1);assert.equal(images.some(i=>i.closed),false);assert.throws(()=>provider.create({cx:0,cz:0,groundMask:new Uint8Array(2)}),/mask/);}finally{second.dispose();provider.dispose();}assert.ok(images.every(i=>i.closed));
});

test('savanna material generates WGSL including atlas gradients and parallax',async()=>{
 const provider=await createWebGpuSavannaGround({fetchImpl,imageLoader:async()=>({close(){}})}),material=provider.create({cx:0,cz:0,groundMask:new Uint8Array(35*35*4)}),geometry=new THREE.PlaneGeometry(),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(.5),3));const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.equal(material.vertexColors,true);assert.match(builder.vertexShader,/color/i);assert.match(builder.fragmentShader,/textureSampleGrad/);assert.match(builder.fragmentShader,/loop|for\s*\(/);}finally{material.dispose();geometry.dispose();provider.dispose();}
});

test('savanna ground waits for submitted atlas uploads and releases after cancellation',async()=>{
 const controller=new AbortController(),images=[],waiters=[],renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(resolve=>waiters.push(resolve))}}},initTexture(){}},pending=createWebGpuSavannaGround({renderer,signal:controller.signal,fetchImpl,imageLoader:async()=>{const image={closed:false,close(){this.closed=true;}};images.push(image);return image;}});
 for(let i=0;i<10&&!waiters.length;i++)await new Promise(resolve=>setImmediate(resolve));assert.equal(waiters.length,1);const rejected=assert.rejects(pending,{name:'AbortError'});controller.abort();await rejected;assert.equal(images[0].closed,false);waiters[0]();await new Promise(resolve=>setImmediate(resolve));assert.equal(images[0].closed,true);
});

test('canyon ground prepares the approved cliff detail and preserves confirmed chunk masks',async()=>{
 assert.equal(grassGroundBiome('gran-canon'),'canyons');
 const requests=[],images=[],canyon={...tile,base:'canyon-base',normal:'canyon-normal',arh:'canyon-arh',scale:.2,normalBoost:1.35,relief:.1},provider=await createWebGpuSavannaGround({biome:'canyons',fetchImpl:async()=>({ok:true,json:async()=>({canyons:canyon})}),imageLoader:async url=>{requests.push(url);const bitmap={closed:false,close(){this.closed=true;}};images.push(bitmap);return bitmap;}}),mask=new Uint8Array(35*35*4),material=provider.create({cx:2,cz:-3,groundMask:mask}),geometry=new THREE.PlaneGeometry(),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{assert.deepEqual(requests,['canyon-base','canyon-normal','canyon-arh',assetUrl(CANYON_ROCK_PATH),assetUrl(DESERT_SAND_NORMAL_PATH),assetUrl('/assets/visual-lab/aerial_beach_01-color.png')]);const lease=provider.acquireGrassResources();assert.equal(lease.scale.value,.08);lease.release();assert.deepEqual(grassGroundParameters('canyons'),{tint:[1.0325,.985,.95],coverageFloor:1});assert.equal(material._wgGroundMask.image.data,mask);assert.deepEqual(material._wgGroundMin.toArray(),[72,-168]);geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(.5),3));const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.fragmentShader,/textureSampleGrad/);assert.match(builder.fragmentShader,/5\.6/);assert.match(builder.fragmentShader,/0\.74/);}finally{material.dispose();geometry.dispose();provider.dispose();}assert.ok(images.every(image=>image.closed));
});

test('grass leases share ground bindings and retain atlases until their final release',async()=>{
 const images=[],provider=await createWebGpuSavannaGround({fetchImpl,imageLoader:async()=>{const image={closed:0,close(){this.closed++;}};images.push(image);return image;}}),a=provider.acquireGrassResources(),b=provider.acquireGrassResources();
 assert.equal(a.atlas,b.atlas);assert.equal(a.seed,b.seed);assert.equal(a.night,b.night);assert.equal(a.scale.value,tile.scale);assert.equal(a.nightLight.value,1.12);assert.equal(a.exposure.value,1);assert.ok(a.shadowVisibility.isNode);
 provider.update({seed:'123',time:350,day:2});assert.ok(a.night.value>.99);assert.deepEqual(a.seed.value.toArray(),b.seed.value.toArray());let disposed=0;a.atlas.addEventListener('dispose',()=>disposed++);
 provider.dispose();assert.throws(()=>provider.acquireGrassResources(),/disposed/);assert.equal(disposed,0);assert.ok(images.every(image=>image.closed===0));a.release();a.release();assert.equal(disposed,0);b.release();b.release();assert.equal(disposed,1);assert.ok(images.every(image=>image.closed===1));
});
