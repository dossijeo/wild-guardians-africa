import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {uniform} from 'three/tsl';
import {readFile} from 'node:fs/promises';
import {createWebGpuSavannaGround} from '../src/rendering/webgpu-savanna-ground.js';
import {createWebGpuVolcanicGround} from '../src/rendering/webgpu-volcanic-ground.js';
import {createWebGpuMangroveGround} from '../src/rendering/webgpu-mangrove-ground.js';
import {AwakeningRoots} from '../src/rendering/awakening-roots.js';
import {createWebGpuAwakeningRoots} from '../src/rendering/webgpu-awakening-roots.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {prepareAwakeningMask} from '../src/rendering/prepare-awakening-mask.js';
import {createWebGpuDesertGround} from '../src/rendering/webgpu-desert-ground.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('restored mask matches WebGL bytes, stays shared across local revisions and fades on removal',async()=>{
 const p={id:'plant-10',alive:true,species:'mijo',blessing:{at:5},x:23.5,z:0};
 const state={plants:[p,{id:'plant-11',alive:true,x:25,z:0}],structures:[],elapsed:7};
 const clock={elapsed:7,node:uniform(7)},requests=[],uploads=[];
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(map){uploads.push(map);}};
 const queue={async submit(key,request){requests.push(key);return prepareAwakeningMask(request);},cancel(){},dispose(){}};
 const roots=createWebGpuAwakeningRoots({renderer,state,clock,onError:assert.fail,queueFactory:()=>queue});
 const reference=new AwakeningRoots(state),mats=[];
 try{
  for(const cx of [0,1,1,4]){const m=new THREE.MeshBasicMaterial();mats.push(m);roots.bind(m,cx,0);reference.uniforms(cx,0);}
  reference.flush();
  assert.equal(roots.canReplayUntil(8),false);await settle();
  assert.equal(roots.canReplayUntil(8),true);assert.equal(requests.length,2);
  for(const [i,cx] of [0,1].entries()){
   const u=reference.uniforms(cx,0);
   assert.deepEqual(mats[i]._wgRootsTexture.image.data,u.uAwakeningMap.value.image.data);
   assert.deepEqual(mats[i]._wgRootsRect.toArray(),u.uAwakeningBounds.value.toArray());
  }
  assert.equal(mats[1]._wgRootsTexture,mats[2]._wgRootsTexture);assert.equal(mats[3]._wgRootsChange.x,0);
  p.growth=55;roots.sync();assert.equal(requests.length,2);
  state.plants[1].alive=false;reference.mark(p);reference.flush();roots.sync();await settle();assert.equal(requests.length,4);
  const resident=mats[0]._wgRootsTexture;
  clock.elapsed=state.elapsed=9;delete p.blessing;
  reference.event({type:'BlessingRemoved',targetId:p.id});reference.flush();
  roots.sync();
  assert.equal(requests.length,4,'last-source removal reuses the visible mask immediately');
  assert.equal(mats[0]._wgRootsTexture,resident);
  assert.deepEqual(mats[0]._wgRootsChange.toArray(),[2,9]);
  const gl=reference.uniforms(0,0),glBytes=gl.uAwakeningMap.value.image.data;
  assert.deepEqual(mats[0]._wgRootsRect.toArray(),gl.uAwakeningBounds.value.toArray());
  for(let i=0;i<glBytes.length;i+=2){
   if(glBytes[i]!==0||glBytes[i+1]!==resident.image.data[i])assert.fail('Removal mask mismatch at '+i);
  }
  assert.equal(roots.canReplayUntil(9.6),true);assert.equal(roots.canReplayUntil(9.65),false);
  clock.elapsed=9.7;roots.expire();
  assert.equal(mats[0]._wgRootsChange.x,0);assert.equal(mats[0]._wgRootsTexture.image.width,1);
  assert.equal(uploads.length,4);
 }finally{mats.forEach(m=>m.dispose());roots.dispose();reference.dispose();}
});

test('a late mask upload cannot publish after restoring a pending ritual or evicting its tile',async()=>{
 const p={id:'plant-22',alive:true,species:'mijo',blessing:{at:5},x:0,z:0},state={plants:[p],structures:[],elapsed:5};
 const clock={elapsed:5,node:uniform(5)},fences=[],maps=[],errors=[];
 const queue={async submit(){return new Uint8Array(1024*1024*2);},cancel(){},dispose(){}};
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(done=>fences.push(done))}}},initTexture(map){maps.push(map);}};
 const roots=createWebGpuAwakeningRoots({renderer,state,clock,onError:e=>errors.push(e),queueFactory:()=>queue});
 const m=new THREE.MeshBasicMaterial();
 try{
  roots.bind(m,0,0);await settle();assert.equal(fences.length,1);
  let releases=0;maps[0].addEventListener('dispose',()=>releases++);
  roots.sync(new Map([[p.id,7.05]]),true);fences.shift()();await settle();
  assert.equal(m._wgRootsChange.x,0);assert.equal(releases,1);
  clock.elapsed=7.05;roots.sync(new Map());await settle();assert.equal(fences.length,1);
  maps[1].addEventListener('dispose',()=>releases++);m.dispose();fences.shift()();await settle();
  assert.equal(releases,2);assert.deepEqual(errors,[]);
 }finally{roots.dispose();}
});

test('closing World drops unfinished masks and lets an outstanding upload retire once',async()=>{
 const registry=createWebGpuResourceRegistry(),errors=[],masks=[],fences=[];
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(done=>fences.push(done))}}},
  initTexture(map){map.addEventListener('dispose',()=>releases++);}};
 let releases=0;
 const roots=createWebGpuAwakeningRoots({renderer,registry,clock:{elapsed:7,node:uniform(7)},
  state:{plants:[{id:'p',alive:true,x:23.5,z:0,blessing:{at:5}}]},onError:error=>errors.push(error),
  queueFactory:()=>({submit:()=>new Promise(done=>masks.push(done)),cancel(){},dispose(){}})});
 const a=new THREE.MeshBasicMaterial(),b=new THREE.MeshBasicMaterial();
 roots.bind(a,0,0);roots.bind(b,1,0);
 masks[0](new Uint8Array(1024*1024*2));await settle();
 assert.equal(fences.length,1);
 roots.stop();registry.dispose();
 masks[1](new Uint8Array(1024*1024*2));await settle();
 assert.deepEqual(errors,[]);assert.equal(fences.length,1);
 roots.dispose();a.dispose();b.dispose();
 assert.equal(releases,0);
 fences[0]();await settle();
 assert.equal(releases,1);assert.deepEqual(registry.status().owned,[]);assert.deepEqual(errors,[]);
});

test('the distant desert material has no local root binding',async()=>{
 const calls=[],roots={shade:linear=>linear,bind:(_m,x,z)=>calls.push([x,z])};
 const provider=await createWebGpuDesertGround({roots,imageLoader:async()=>({close(){}}),fetchImpl:async()=>({ok:true,json:async()=>({desert:{blend:.58}})})});
 const local=provider.create({cx:1,cz:2}),distant=provider.create({cx:0,cz:0},{local:false});
 try{assert.deepEqual(calls,[[1,2]]);assert.notEqual(local.outputNode,distant.outputNode);}
 finally{local.dispose();distant.dispose();provider.dispose();}
});

test('local terrain revisions and the mangrove mud edge receive the same mask while far terrain stays independent',async()=>{
 const state={plants:[{id:'plant-5',alive:true,x:48,z:0,blessing:{at:5}}],elapsed:9};
 const queue={async submit(){return new Uint8Array(1024*1024*2);},cancel(){},dispose(){}};
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}};
 const catalogue=JSON.parse(await readFile(new URL('../public/content/ground-materials.json',import.meta.url)));
 const roots=createWebGpuAwakeningRoots({renderer,state,clock:{elapsed:9,node:uniform(9)},queueFactory:()=>queue,onError:error=>assert.fail(error)});
 const options={roots,fetchImpl:async()=>({ok:true,json:async()=>catalogue}),imageLoader:async()=>({close(){}})};
 const data={cx:1,cz:0,groundMask:new Uint8Array(35*35*4)};
 const materials=[],providers=[],mud=[new THREE.Texture(),new THREE.Texture(),new THREE.Texture()];
 try{
  for(const [biome,create] of [['canyons',createWebGpuSavannaGround],['grand_river',createWebGpuSavannaGround],['savanna',createWebGpuSavannaGround],['volcanoes',createWebGpuVolcanicGround],['mangrove',createWebGpuMangroveGround]]){
   const provider=await create({...options,biome});providers.push(provider);
   const local=provider.create(data),far=provider.createFarMaterial?.()??provider.create(data,{local:false});
   materials.push(local,far);
   assert.equal(far._wgRootsTexture,undefined,biome);
   assert.notEqual(local.outputNode,far.outputNode,biome);
   if(biome==='mangrove'){
    const fallback=provider.createRegionalMaterial(data,null);materials.push(fallback);
    provider.connectSubstrate({map:mud[0],normalMap:mud[1],roughnessMap:mud[2]});
    const ground=provider.createRegionalMaterial(data,new Uint8Array(35*35));materials.push(ground);
    const patch=ground.userData.createMudPatchMaterial();
    await settle();
    assert.equal(patch._wgRootsTexture,ground._wgRootsTexture);
    assert.equal(fallback._wgRootsTexture,ground._wgRootsTexture);
   }
   await settle();
   assert.equal(local._wgRootsTexture.image.width,1024,biome);
   assert.equal(local._wgRootsChange.x,1,biome);
  }
  assert.equal(new Set(materials.filter(m=>m._wgRootsTexture).map(m=>m._wgRootsTexture)).size,1);
 }finally{materials.forEach(m=>m.dispose());providers.forEach(p=>p.dispose());roots.dispose();mud.forEach(m=>m.dispose());}
});

test('removing the last source during a replacement upload keeps the sampled field until its fade ends',async()=>{
 const p={id:'plant-8',alive:true,x:0,z:0,blessing:{at:1}};
 const state={plants:[p],elapsed:3},clock={elapsed:3,node:uniform(3)},maps=[],fences=[];
 const queue={async submit(){return new Uint8Array(1024*1024*2);},cancel(){},dispose(){}};
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(resolve=>fences.push(resolve))}}},initTexture(map){maps.push(map);}};
 const roots=createWebGpuAwakeningRoots({renderer,state,clock,onError:assert.fail,queueFactory:()=>queue});
 const material=new THREE.MeshBasicMaterial();
 try{
  roots.bind(material,0,0);await settle();fences.shift()();await settle();
  const original=material._wgRootsTexture;
  state.plants.push({id:'plant-9',alive:true,x:1,z:0});roots.sync();await settle();
  let discarded=0;maps[1].addEventListener('dispose',()=>discarded++);
  delete p.blessing;clock.elapsed=4;roots.sync();
  assert.equal(material._wgRootsTexture,original);
  assert.deepEqual(material._wgRootsChange.toArray(),[2,4]);
  fences.shift()();await settle();
  assert.equal(discarded,1);assert.equal(material._wgRootsTexture,original);assert.equal(maps.length,2);
  clock.elapsed=4.4;p.blessing={at:4.4};roots.sync();await settle();fences.shift()();await settle();
  assert.deepEqual(material._wgRootsChange.toArray(),[1,4.4]);
  clock.elapsed=4.66;roots.expire();assert.equal(material._wgRootsTexture,maps[2]);
 }finally{material.dispose();roots.dispose();await settle();for(const finish of fences)finish();}
});

test('both empty tiles prepare a first confirmed field during the ritual and fade from zero at the same pulse',async()=>{
 const state={plants:[],structures:[],elapsed:2},clock={elapsed:2,node:uniform(2)},requests=[];
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:async()=>{}}}},initTexture(){}};
 const queue={async submit(key,request){requests.push({key,request});return prepareAwakeningMask(request);},cancel(){},dispose(){}};
 const roots=createWebGpuAwakeningRoots({renderer,state,clock,onError:assert.fail,queueFactory:()=>queue});
 const materials=[new THREE.MeshBasicMaterial(),new THREE.MeshBasicMaterial()];
 const wall={id:'w',kind:'wall',status:'intact',x:24,z:0,blessing:{at:2}};
 try{
  materials.forEach((m,i)=>roots.bind(m,i,0));state.structures.push(wall);
  const pulse=3.4;roots.sync(new Map([['w',pulse]]));await settle();
  assert.equal(requests.length,2);
  for(const material of materials){
   assert.deepEqual(material._wgRootsChange.toArray(),[1,pulse]);
   const bytes=material._wgRootsTexture.image.data;
   assert.ok(bytes.some((v,i)=>i%2===0&&v>0));assert.ok(bytes.every((v,i)=>i%2===0||v===0));
  }
  // Withdrawing confirmation before the pulse must never fade in its future red channel.
  state.structures=[];clock.elapsed=2.2;roots.sync();
  assert.ok(materials.every(m=>m._wgRootsChange.x===0));assert.equal(requests.length,2);
  state.structures=[wall];roots.sync(new Map([['w',pulse]]));await settle();
  const maps=materials.map(m=>m._wgRootsTexture);clock.elapsed=pulse;roots.sync(new Map());
  assert.equal(requests.length,4);materials.forEach((m,i)=>assert.equal(m._wgRootsTexture,maps[i]));
 }finally{materials.forEach(m=>m.dispose());roots.dispose();}
});
