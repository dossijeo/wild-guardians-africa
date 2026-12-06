import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Mesh,PlaneGeometry,MeshBasicMaterial,DoubleSide,Group,PerspectiveCamera} from 'three';
import {createWebGpuCrateRoster} from '../src/rendering/webgpu-crate-roster.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {createChunkPublicationCoordinator} from '../src/rendering/webgpu-chunk-publication.js';

test('loose crate support is prepared on the admitted root without reacquiring its assets',async()=>{
 const scene=new Scene(),state={crates:[{id:'crate-original',x:1,z:2}]},material=new MeshBasicMaterial({side:DoubleSide}),geometry=new PlaneGeometry(48,48);geometry.rotateX(-Math.PI/2);
 const old=new Mesh(geometry,material),next=new Mesh(geometry,material);old.position.y=2;next.position.y=6;let current=old,loads=0,releases=0;const model=new Group(),residency={get:()=>current},owner=createWebGpuCrateRoster({scene,state,residency,assetBank:{async acquireCrate(){loads++;return {model,release(){releases++;}};}},pipelineAdmission:{prepare(){},prepareAndPublish:async(_root,_options,publish)=>publish()}});
 try{owner.sync();await flush();const root=scene.children[0],view={get:()=>next,changedKeys:new Set(['0,0'])},[part]=owner.prepareTerrainSupport(view);assert.equal(root.position.y,2.025);assert.equal(part.terrainSupport.entity,state.crates[0]);assert.equal(part.presentation().placements[0].position[1],6.025);assert.equal(loads,1);current=next;part.activate();part.attach();const result=part.finalize();result.retire();result.notify();owner.sync();assert.equal(root.position.y,6.025);assert.equal(root.children[0],model);assert.equal(scene.children[0],root);assert.equal(loads,1);assert.equal(releases,0);
  const retirement=owner.prepareTerrainSupport({get:()=>null,changedKeys:new Set(['0,0'])})[0];retirement.activate();retirement.attach();assert.equal(root.visible,false);retirement.rollback();retirement.cancel();assert.equal(root.visible,true);assert.equal(root.position.y,6.025);
 }finally{owner.dispose();geometry.dispose();material.dispose();}assert.equal(releases,1);
});
test('a crate is attached inside its verified admission callback',async()=>{
 const scene=new Scene(),state={crates:[{id:'a',x:0,z:0}]};let commit,released=0;
 const admission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(root,_options,publish){return new Promise(resolve=>{commit=()=>{assert.equal(root.parent,null);publish();resolve();};});}},roster=createWebGpuCrateRoster({scene,state,residency:{get:()=>null},pipelineAdmission:admission,assetBank:{async acquireCrate(){return {model:new Group(),release(){released++;}};}}});
 try{roster.sync();await flush();assert.equal(scene.children.length,0);commit();assert.equal(scene.children.length,1);await flush();}finally{roster.dispose();assert.equal(released,1);}
});
test('a cancelled pending crate retains its asset through compilation',async()=>{
 const scene=new Scene(),state={crates:[{id:'a',x:0,z:0}]};let finish,released=0;
 const admission=createWebGpuPipelineAdmission({scene,camera:new PerspectiveCamera(),renderer:{backend:{isWebGPUBackend:true},compileAsync:()=>new Promise(resolve=>{finish=resolve;})}}),roster=createWebGpuCrateRoster({scene,state,residency:{get:()=>null},pipelineAdmission:admission,assetBank:{async acquireCrate(){return {model:new Group(),release(){released++;}};}}});
 roster.sync();await flush();state.crates=[];roster.sync();assert.equal(released,0);finish();await flush();assert.equal(released,1);roster.dispose();admission.dispose();
});
test('crate remains unpublished until admission and is released on cancellation',async()=>{
 const scene=new Scene(),state={crates:[{id:'a',x:0,z:0}]},pending=[],released=[],bank={async acquireCrate(){return {model:new Group(),release(){released.push('crate');}};}};
 const roster=createWebGpuCrateRoster({scene,residency:{get:()=>null},state,assetBank:bank,pipelineAdmission:{prepare(root,{signal}){assert.equal(root.visible,false);assert.equal(root.parent,null);return new Promise((resolve,reject)=>{pending.push({resolve,signal});signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});});}}});
 roster.sync();await flush();assert.equal(scene.children.length,0);assert.equal(roster.status().ready,0);state.crates=[];roster.sync();await flush();assert.equal(pending[0].signal.aborted,true);assert.deepEqual(released,['crate']);
 state.crates=[{id:'b',x:0,z:0}];roster.sync();await flush();pending[1].resolve();await flush();assert.equal(scene.children.length,1);assert.equal(scene.children[0].visible,false);roster.dispose();assert.deepEqual(released,['crate','crate']);
});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('crate visibility and support follow the admitted terrain',async()=>{const scene=new Scene(),make=y=>{const m=new Mesh(new PlaneGeometry(48,48),new MeshBasicMaterial({side:DoubleSide}));m.rotation.x=-Math.PI/2;m.position.y=y;return m;},old=make(2),next=make(9),state={crates:[{id:'a',x:0,z:0}]};let visible=null;const roster=createWebGpuCrateRoster({scene,state,residency:{get:()=>next,getVisible:()=>visible},assetBank:{async acquireCrate(){return {model:new Group(),release(){}};}}});try{roster.sync();await flush();const root=scene.children[0];assert.equal(root.visible,false);visible=old;roster.sync();assert.equal(root.visible,true);assert.ok(Math.abs(root.position.y-2.025)<1e-5);visible=next;roster.sync();assert.ok(Math.abs(root.position.y-9.025)<1e-5);}finally{roster.dispose();old.geometry.dispose();old.material.dispose();next.geometry.dispose();next.material.dispose();}});
function fixture(onSelectableChange=()=>{}){const scene=new Scene(),floor=new Mesh(new PlaneGeometry(48,48),new MeshBasicMaterial({side:DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);let resident=true,released=0;const pending=[];const bank={acquireCrate:profile=>new Promise(resolve=>pending.push({profile,resolve}))},state={crates:[]},roster=createWebGpuCrateRoster({scene,residency:{get:()=>resident?floor:null},state,assetBank:bank,onSelectableChange});return {scene,state,roster,pending,set resident(value){resident=value;},resolve(index){pending[index].resolve({model:new Group(),release(){released++;}});},get released(){return released;}};}
test('the first recovered stopped draw waits for the admitted loose crate',async()=>{
 const f=fixture(),crate={id:'crate-10',x:1,z:2},controller=new AbortController();
 try{
  f.state.crates=[crate];f.roster.sync();
  await assert.rejects(f.roster.prepareRecoveredDrop(11),/lacks its loose crate/);
  const cancelled=f.roster.prepareRecoveredDrop(10,controller.signal);
  controller.abort();
  await assert.rejects(cancelled,{name:'AbortError'});
  const ready=f.roster.prepareRecoveredDrop(10);let settled=false;
  ready.then(()=>{settled=true;},()=>{settled=true;});
  await flush();assert.equal(settled,false);
  f.resolve(0);const current=await ready;assert(current());
  f.state.crates=[{...crate,x:3}];f.roster.sync();
  assert.equal(current(),false);
 }finally{f.roster.dispose();}
});
test('selectable generation observes crate admission, motion and removal',async()=>{let changes=0;const f=fixture(()=>changes++);f.state.crates=[{id:'a',x:0,z:0}];f.roster.sync();await flush();f.resolve(0);await flush();const admitted=changes;assert.ok(admitted>0);f.state.crates[0].x=1;f.roster.sync();assert.ok(changes>admitted);const moved=changes;f.state.crates[0].delivered=true;f.roster.sync();assert.ok(changes>moved);f.roster.dispose();});
test('confirmed crate sync runs only for crate changes and terrain sync remains independent',async()=>{const f=fixture();f.state.crates=[{id:'a',x:0,z:0}];f.roster.sync();await flush();f.resolve(0);await flush();const root=f.scene.children[0];assert.equal(root.position.x,0);f.state.crates[0].x=1;f.roster.syncConfirmed(new Set(['suppressed']));assert.equal(root.position.x,0);f.roster.syncConfirmed(new Set(['crates']));assert.equal(root.position.x,1);f.resident=false;f.roster.sync();assert.equal(root.visible,false);f.resident=true;f.roster.sync();assert.equal(root.visible,true);f.state.crates[0].delivered=true;f.roster.syncConfirmed(null);assert.equal(f.scene.children.length,0);f.roster.dispose();});
test('tracks only confirmed loose crates and releases resources on collection or delivery',async()=>{const f=fixture();f.state.crates=[{id:'a',x:0,z:0},{id:'done',x:1,z:0,delivered:true},{id:'held',x:2,z:0,carrierId:'worker'}];f.roster.sync();await flush();assert.equal(f.pending.length,1);assert.equal(f.pending[0].profile,'olderMale');f.resolve(0);await flush();assert.deepEqual(f.roster.status(),{closed:false,count:1,ready:1,pending:0});assert.equal(f.scene.children[0].userData.entityId,'a');f.state.crates[0].carrierId='worker';f.roster.sync();assert.equal(f.released,1);assert.equal(f.scene.children.length,0);f.roster.dispose();assert.equal(f.released,1);});
test('discarded async loads release their lease and invisible terrain remains incomplete',async()=>{const f=fixture();f.state.crates=[{id:'a',x:0,z:0,profile:'youngMale'}];f.roster.sync();await flush();f.state.crates[0].delivered=true;f.roster.sync();f.resolve(0);await flush();assert.equal(f.released,1);assert.equal(f.scene.children.length,0);f.state.crates=[{id:'b',x:1,z:1}];f.resident=false;f.roster.sync();await flush();f.resolve(1);await flush();assert.equal(f.roster.status().ready,0);f.resident=true;f.roster.sync();assert.equal(f.roster.status().ready,1);f.roster.dispose();assert.equal(f.released,2);});
test('late load is released after the roster is disposed',async()=>{const f=fixture();f.state.crates=[{id:'a',x:0,z:0}];f.roster.sync();await flush();f.roster.dispose();f.resolve(0);await flush();assert.equal(f.released,1);assert.equal(f.scene.children.length,0);});

function carryFlightFixture(){
 const f=fixture();
 const crate={id:'crate-4',profile:'youngMale',carrierId:'worker-1',x:-2,z:5,delivered:false};
 f.state.crates=[crate];
 f.state.workers=[{id:'worker-1',nativeRouteAdmission:'native-delivery',crateId:crate.id}];
 const worldBoundary={version:1,authorityEpoch:'carry-flight',nativeSession:1,ticket:5,effectiveTime:3};
 const nativeRoute={actorId:1,assignmentSequence:4,routeHandle:{authorityEpoch:'carry-flight',session:1,slot:0,generation:2}};
 const reference={version:1,kind:'native-task-route-stop-reference',worldBoundary,sourceRoute:nativeRoute,
  routes:[{nativeRoute,bodyId:1,state:4,resumeGeneration:3}],gates:[],carryFlight:{crateId:4,raidSpawnSequence:23}};
 const stopEffects={version:1,routeEffects:{version:1,rowWidth:26,rows:Float64Array.from([1,4,0,2,1,4,3,3,2,1,0,0,.2,0,0,3,0,0,0,0,0,0,40,0,0,2])},
  gateEffects:{version:1,rowWidth:3,rows:new Float64Array()}};
 const proof={kind:'native-task-route-stop-attestation',version:1,projectionVersion:1,reference,preparedReference:reference,projection:stopEffects};
 const terrain=new Mesh(new PlaneGeometry(48,48),new MeshBasicMaterial({side:DoubleSide}));
 terrain.rotation.x=-Math.PI/2;
 const view={get:()=>terrain,changedKeys:new Set()};
 return {...f,proof,crate,view,stopEffects,reference,readReleases:()=>f.released,close(){f.roster.dispose();terrain.geometry.dispose();terrain.material.dispose();}};
}

test('Carry flight records and adopts the same unloaded crate at the native stop pose',async()=>{
 const f=carryFlightFixture(),coordinator=createChunkPublicationCoordinator({admission:{
  prepareManyAndPublish(){throw Error('ordinary crate admission should not run');},
  async prepareTicket(){return {valid:()=>true};}
 }});
 try{
  const pending=f.roster.prepareCarryFlightDrop(f.view,{template:f.reference,stopEffects:f.stopEffects});
  f.resolve(0);
  const part=await pending,root=part.object;
  assert.equal(f.scene.children.length,0);
  const batch=await coordinator.prepareBatch([],{scene:f.scene,dependents:[part]});
  batch.capturePresentation(()=>{
   assert.equal(root.parent,f.scene);
   assert.equal(root.visible,true);
   assert.deepEqual([root.position.x,root.position.z],[2,1]);
   assert(Math.abs(root.position.y-.025)<1e-12);
  });
  assert.equal(root.parent,null);
  assert.equal(root.visible,false);
  const wrong=structuredClone(f.proof);wrong.projection.routeEffects.rows[8]++;
  assert.throws(()=>part.acceptNativeStopBinding(wrong),/differs from the committed stop/);
  part.acceptNativeStopBinding(f.proof);
  assert(batch.commit());
  f.roster.sync();
  assert.deepEqual(f.scene.children,[root]);
  f.state.crates=[{...f.crate,carrierId:null,x:2,z:1}];
  f.state.workers[0].crateId=null;
  f.roster.sync();
  assert.deepEqual(f.scene.children,[root]);
  assert.equal(f.pending.length,1);
  assert.equal(f.readReleases(),0);
 }finally{coordinator.dispose();f.close();}
 assert.equal(f.readReleases(),1);
});

test('aborted Carry flight releases the late crate and leaves the carrier live',async()=>{
 const f=carryFlightFixture(),abort=new AbortController();
 try{
  const pending=f.roster.prepareCarryFlightDrop(f.view,{template:f.reference,stopEffects:f.stopEffects,signal:abort.signal});
  abort.abort();
  f.resolve(0);
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(f.readReleases(),1);
  assert.equal(f.scene.children.length,0);
  assert.equal(f.state.crates[0].carrierId,'worker-1');
  f.roster.sync();
  assert.equal(f.pending.length,1);
 }finally{f.close();}
});
