import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {uniform} from 'three/tsl';
import {AwakeningRoots} from '../src/rendering/awakening-roots.js';
import {createWebGpuAwakeningRoots} from '../src/rendering/webgpu-awakening-roots.js';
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
  state.plants[1].alive=false;roots.sync();await settle();assert.equal(requests.length,4);
  clock.elapsed=9;delete p.blessing;roots.sync();await settle();
  const last=mats[0]._wgRootsTexture.image.data;
  assert.ok(last.some((v,i)=>i%2===1&&v>0));assert.ok(last.every((v,i)=>i%2===1||v===0));
  assert.equal(roots.canReplayUntil(9.8),false);clock.elapsed=9.7;roots.expire();
  assert.equal(mats[0]._wgRootsChange.x,0);assert.equal(mats[0]._wgRootsTexture.image.width,1);
  assert.equal(uploads.length,6);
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

test('the distant desert material has no local root binding',async()=>{
 const calls=[],roots={shade:linear=>linear,bind:(_m,x,z)=>calls.push([x,z])};
 const provider=await createWebGpuDesertGround({roots,imageLoader:async()=>({close(){}}),fetchImpl:async()=>({ok:true,json:async()=>({desert:{blend:.58}})})});
 const local=provider.create({cx:1,cz:2}),distant=provider.create({cx:0,cz:0},{local:false});
 try{assert.deepEqual(calls,[[1,2]]);assert.notEqual(local.outputNode,distant.outputNode);}
 finally{local.dispose();distant.dispose();provider.dispose();}
});
