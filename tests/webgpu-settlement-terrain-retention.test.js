import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWebGpuSettlements} from '../src/rendering/webgpu-settlements.js';
import {createChunkPublicationCoordinator} from '../src/rendering/webgpu-chunk-publication.js';

const turn=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){for(let n=0;n<100;n++){if(predicate())return;await turn();}throw Error('Settlement fixture did not become ready');}
async function fixture(){
 const originalFetch=globalThis.fetch,originalBitmap=globalThis.createImageBitmap,buffer=new ArrayBuffer(108);
 new Float32Array(buffer,0,24).set([-.5,0,-.5,0,1,0,0,0,.5,0,-.5,0,1,0,1,0,0,1,.5,0,1,0,.5,1]);new Uint32Array(buffer,96,3).set([0,1,2]);
 const unit=key=>({key,offset:0,count:3,min:[-.5,0,-.5],max:[.5,1,.5]}),village={id:'qa',vertexBytes:96,indexCount:3,units:[unit('house'),unit('hut')],binary:{url:'/qa/village.bin'},textures:{color:'/qa/color.png'}};
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).endsWith('/villages.json')?[village]:[],arrayBuffer:async()=>buffer.slice(0),blob:async()=>new Blob()});
 globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
 const scene=new THREE.Scene(),state={elapsed:10,villages:[{id:'village-1',culture:'qa',buildings:[{key:'house',x:1,z:2}]}],structures:[]},requests=[],errors=[],heights=new Map(),meshes=[],snapshots=[];
 const terrain=(y,key='0,0')=>{const mesh=new THREE.Mesh(new THREE.PlaneGeometry(48,48),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.rotation.x=-Math.PI/2;mesh.position.y=y;heights.set(key,mesh);meshes.push(mesh);return mesh;};terrain(2);
 const admission={prepare(object,{signal}){return new Promise((resolve,reject)=>{requests.push({object,signal,resolve,reject});signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true});});}};
 const owner=createWebGpuSettlements({scene,state,residency:{get:(cx,cz)=>heights.get(cx+','+cz)??null},pipelineAdmission:admission,onCameraStructures:value=>snapshots.push(value),onError:error=>errors.push(error.message)});
 owner.sync();await until(()=>requests.length===1);requests[0].resolve();await until(()=>owner.status().units===1&&owner.status().selectableReady);
 const group=scene.children.find(item=>item.userData.entityId==='village-1'),visible=()=>group.children.flatMap(root=>root.visible?root.children:[]);
 return {scene,state,requests,errors,owner,terrain,heights,group,visible,snapshots,async publish(index){requests[index].resolve();await turn();await turn();},async dispose(){owner.dispose();await turn();for(const mesh of meshes){mesh.geometry.dispose();mesh.material.dispose();}globalThis.fetch=originalFetch;if(originalBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=originalBitmap;}};
}

function proposed(f,height){const prior=f.heights.get('0,0'),mesh=f.terrain(height);f.heights.set('0,0',prior);return {mesh,view:{changedKeys:new Set(['0,0']),get:(cx,cz)=>cx===0&&cz===0?mesh:f.heights.get(cx+','+cz)??null}};}

test('the village foundation records every actual building and adopts the same meshes once',async()=>{
 const f=await fixture(),tickets=[],coordinator=createChunkPublicationCoordinator({admission:{async prepareManyAndPublish(){},async prepareTicket(object){tickets.push(object);return {valid:()=>true};}}});
 const signal=new AbortController().signal,proposal=proposed(f,5);
 const building=(key,x)=>({key,kind:'Edificio',x,z:2,yaw:0,footprint:[{x:x-1,z:1},{x:x+1,z:1},{x,z:3}]});
 const entity={id:'village-2',culture:'qa',x:3,z:2,entry:{x:3,z:3},buildings:[building('house',3),building('hut',4)]};
 const source={version:1,commandId:'purchase',entity,suppressed:[],polygonIds:[2,3]};
 try{
  const cancelled=await f.owner.prepareNativeVillageFoundation(source,proposal.view,{signal});
  const withdrawn=await coordinator.prepareBatch([],{signal,scene:f.scene,dependents:[cancelled]});
  assert.throws(()=>withdrawn.capturePresentation(()=>{throw Error('capture aborted');}),/capture aborted/);
  assert.equal(f.owner.status().villages,1);
  assert.equal(f.scene.children.some(item=>item.userData.entityId===entity.id),false);
  const part=await f.owner.prepareNativeVillageFoundation(source,proposal.view,{signal});
  const batch=await coordinator.prepareBatch([],{signal,scene:f.scene,dependents:[part]});
  const meshes=[...part.object.children];
  assert.equal(tickets.at(-1),part.object);
  assert.equal(meshes.length,2);
  assert(meshes.every(mesh=>mesh.position.y===5.018));
  batch.capturePresentation(()=>{
   const parent=f.scene.children.find(item=>item.userData.entityId===entity.id);
   assert.equal(parent,part.object.parent);
   assert.equal(parent.visible,true);
   assert.equal(part.object.visible,true);
  });
  assert.equal(f.scene.children.some(item=>item.userData.entityId===entity.id),false);
  assert.throws(()=>part.acceptVillageFoundation(source),/Confirmed village differs/);
  f.state.villages.push(entity);f.heights.set('0,0',proposal.mesh);
  assert.throws(()=>part.acceptVillageFoundation({...source,polygonIds:[2,4]}),/Confirmed village differs/);
  assert.equal(f.requests.length,1);
  part.acceptVillageFoundation(source);assert.equal(batch.commit(),true);
  const acquired=f.scene.children.find(item=>item.userData.entityId===entity.id);
  assert.deepEqual(acquired.children[0].children,meshes);
  f.owner.sync();
  assert.equal(f.owner.status().villages,2);
  assert.deepEqual(acquired.children[0].children,meshes);
  assert.equal(f.requests.length,1);
  assert.deepEqual(f.errors,[]);
 }finally{coordinator.dispose();await f.dispose();}
});

test('proposed equivalent village support allocates no replacement and leaves live residency intact',async()=>{
 const f=await fixture();try{const old=f.visible()[0],live=f.heights.get('0,0'),proposal=proposed(f,2);assert.deepEqual(f.owner.prepareVillageTerrain(proposal.view),[]);assert.equal(f.heights.get('0,0'),live);assert.deepEqual(f.visible(),[old]);assert.equal(f.requests.length,1);}finally{await f.dispose();}
});

test('changed proposed support stages actual shared village geometry before the physical terrain commit',async()=>{
 const f=await fixture();try{const old=f.visible()[0],live=f.heights.get('0,0'),proposal=proposed(f,5),[part]=f.owner.prepareVillageTerrain(proposal.view),candidate=part.object.children[0];assert.equal(candidate.geometry,old.geometry);assert.equal(candidate.material,old.material);assert.equal(candidate.position.y,5.018);assert.equal(f.heights.get('0,0'),live);assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,true);assert.equal(f.requests.length,1);f.owner.sync();assert.equal(part.valid(),true);
  f.heights.set('0,0',proposal.mesh);part.activate();part.attach();const result=part.finalize();result.retire();result.notify();assert.deepEqual(f.visible(),[candidate]);assert.equal(old.parent,null);assert.equal(f.owner.status().selectableReady,true);assert.equal(f.requests.length,1,'confirmation must not start late village admission');assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('a failed proposed village publication rolls back without starting confirmed admission',async()=>{
 const f=await fixture();try{const old=f.visible()[0],live=f.heights.get('0,0'),proposal=proposed(f,5),[part]=f.owner.prepareVillageTerrain(proposal.view);f.heights.set('0,0',proposal.mesh);part.activate();part.attach();part.finalize();part.rollbackFinalized();part.rollback();f.heights.set('0,0',live);part.cancel();f.owner.terrainChanged();assert.deepEqual(f.visible(),[old]);assert.equal(f.requests.length,1);assert.equal(f.owner.status().selectableReady,true);assert.deepEqual(f.errors,[]);}finally{await f.dispose();}
});

for(const mutation of ['layout','culture','removal'])test(`a proposed village rejects a later ${mutation} change before becoming effective`,async()=>{
 const f=await fixture();try{const proposal=proposed(f,5),[part]=f.owner.prepareVillageTerrain(proposal.view);assert.equal(part.valid(),true);if(mutation==='layout')f.state.villages[0].buildings[0].yaw=.8;else if(mutation==='culture')f.state.villages[0].culture='other';else f.state.villages=[];assert.equal(part.valid(),false);part.cancel();assert.equal(f.requests.length,1);}finally{await f.dispose();}
});

test('a proposed village rechecks its retained support from a chunk outside the mutation',async()=>{
 const f=await fixture();try{f.terrain(3,'1,0');f.state.villages[0].buildings.push({key:'hut',x:49,z:2});f.owner.sync();await until(()=>f.requests.length===2);await f.publish(1);const proposal=proposed(f,5),[part]=f.owner.prepareVillageTerrain(proposal.view);assert.equal(part.valid(),true);f.terrain(8,'1,0');assert.equal(part.valid(),false);part.cancel();assert.equal(f.requests.length,2);}finally{await f.dispose();}
});

test('partial dependent preparation failure releases its staged candidates and permits a retry',async()=>{
 const f=await fixture();try{const old=f.visible()[0],proposal=proposed(f,5);f.state.villages.push({id:'not-ready',culture:'qa',buildings:[{key:'house',x:2,z:1}]});assert.throws(()=>f.owner.prepareVillageTerrain(proposal.view),/unavailable/);f.state.villages.pop();assert.deepEqual(f.visible(),[old]);const [part]=f.owner.prepareVillageTerrain(proposal.view);assert.equal(part.valid(),true);part.cancel();assert.equal(f.requests.length,1);assert.equal(f.owner.status().selectableReady,true);}finally{await f.dispose();}
});

test('confirmed village retains actual objects and camera geometry through unrelated terrain notifications',async()=>{
 const f=await fixture();try{const old=f.visible()[0],geometry=old.geometry,material=old.material,camera=f.snapshots.at(-1);
  for(let n=0;n<30;n++){f.owner.terrainChanged();f.owner.sync();}await turn();
  assert.equal(f.requests.length,1);assert.deepEqual(f.visible(),[old]);assert.equal(old.geometry,geometry);assert.equal(old.material,material);assert.equal(f.owner.status().selectableReady,true);assert.deepEqual(f.snapshots.at(-1),camera);assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('replacement terrain with equal sampled height preserves the admitted village',async()=>{
 const f=await fixture();try{const old=f.visible()[0];f.terrain(2);f.owner.terrainChanged();await turn();assert.equal(f.requests.length,1);assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,true);}finally{await f.dispose();}
});

test('a changed building support height admits a real replacement while retaining the previous group',async()=>{
 const f=await fixture();try{const old=f.visible()[0],before=old.position.y;f.terrain(5);f.owner.terrainChanged();await until(()=>f.requests.length===2);
  assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,false);assert.equal(f.snapshots.at(-1).complete,false);
  const candidate=f.requests[1].object.children[0];assert.equal(candidate.position.y,5.018);assert(Math.abs(candidate.position.y-before-3)<1e-12);assert.equal(candidate.geometry,old.geometry);assert.equal(candidate.material,old.material);
  await f.publish(1);assert.deepEqual(f.visible(),[candidate]);assert.equal(old.parent,null);assert.equal(f.owner.status().selectableReady,true);assert.equal(f.snapshots.at(-1).complete,true);assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('unchanged pending support does not restart admission and a reversion cancels only the candidate',async()=>{
 const f=await fixture();try{const old=f.visible()[0];f.terrain(5);f.owner.terrainChanged();await until(()=>f.requests.length===2);for(let n=0;n<20;n++)f.owner.terrainChanged();await turn();assert.equal(f.requests.length,2);assert.equal(f.requests[1].signal.aborted,false);
  f.terrain(2);f.owner.terrainChanged();assert.equal(f.requests[1].signal.aborted,true);await f.publish(1);assert.equal(f.requests.length,2);assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,true);assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('residence loss and return change the actual village projection without inventing a height',async()=>{
 const f=await fixture();try{const old=f.visible()[0];f.heights.delete('0,0');f.owner.terrainChanged();await until(()=>f.requests.length===2);assert.deepEqual(f.visible(),[old]);assert.equal(f.requests[1].object.children.length,0);await f.publish(1);assert.equal(f.visible().length,0);
  f.terrain(2);f.owner.terrainChanged();await until(()=>f.requests.length===3);await f.publish(2);assert.equal(f.visible().length,1);assert.equal(f.visible()[0].position.y,old.position.y);assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('confirmed key, coordinate, yaw and order changes still replace the village layout',async()=>{
 const f=await fixture();try{let old=f.visible()[0];const building=f.state.villages[0].buildings[0];for(const change of [()=>{building.key='hut';},()=>{building.x=4;},()=>{building.yaw=.6;},()=>{f.state.villages[0].buildings.push({key:'house',x:2,z:1});},()=>{f.state.villages[0].buildings.reverse();}]){
   const index=f.requests.length;change();f.owner.sync();await until(()=>f.requests.length===index+1);assert.equal(f.visible()[0],old);await f.publish(index);assert.notEqual(f.visible()[0],old);old=f.visible()[0];assert.equal(f.owner.status().selectableReady,true);
  }assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});

test('a failed changed projection can retry on an unchanged notification while preserving the old village',async()=>{
 const f=await fixture();try{const old=f.visible()[0];f.terrain(5);f.owner.terrainChanged();await until(()=>f.requests.length===2);f.requests[1].reject(Error('temporary admission failure'));await turn();await turn();
  assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,false);f.owner.terrainChanged();await until(()=>f.requests.length===3);await f.publish(2);
  assert.notEqual(f.visible()[0],old);assert.equal(f.visible()[0].position.y,5.018);assert.equal(f.owner.status().selectableReady,true);assert.deepEqual(f.errors,['temporary admission failure']);
 }finally{await f.dispose();}
});

test('reverting a pending residence loss restores the visible-layout readiness proof',async()=>{
 const f=await fixture();try{const old=f.visible()[0];f.heights.delete('0,0');f.owner.terrainChanged();await until(()=>f.requests.length===2);assert.equal(f.requests[1].object.children.length,0);
  f.terrain(2);f.owner.terrainChanged();await turn();assert.equal(f.requests[1].signal.aborted,true);assert.deepEqual(f.visible(),[old]);assert.equal(f.owner.status().selectableReady,true);
  f.group.visible=false;assert.equal(f.owner.status().selectableReady,false,'the restored visible layout still participates in readiness');f.group.visible=true;
  await f.publish(1);assert.deepEqual(f.visible(),[old]);assert.deepEqual(f.errors,[]);
 }finally{await f.dispose();}
});
