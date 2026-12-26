import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {createConfirmedPresentationClock} from '../src/rendering/confirmed-presentation-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWebGpuGuardianAttack} from '../src/rendering/webgpu-guardian-attack.js';
import {createWebGpuBlessingVfx} from '../src/rendering/webgpu-blessing-vfx.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {RITUAL} from '../src/rendering/awakening-presentation.js';

function historicalBlessingFixture(options={}){
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);
 const plant={id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[plant],structures:[],events:[]},clock=createConfirmedPresentationClock(5),effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},confirmedClock:clock,...options});
 return {scene,state,plant,clock,effect,preview:(end=5.1)=>({sequence:1,start:5,end}),dispose(){effect.dispose();clock.dispose();floor.geometry.dispose();floor.material.dispose();}};
}

test('stable blessing particles authorize GPU replay without rebuilding instance data',()=>{
 const f=historicalBlessingFixture();try{
  const interval=f.preview(),geometry=f.scene.children[0].geometry,base=geometry.getAttribute('aBase');
  assert.equal(f.effect.status().sources,1);assert.equal(f.effect.canReplayHistoricalInterval(interval),true);
  f.clock.commit(5.05);assert.equal(f.effect.canReplayHistoricalInterval(interval),true);
  assert.equal(geometry.getAttribute('aBase'),base);
  f.clock.commit(5.1);assert.equal(f.effect.canReplayHistoricalInterval(interval),true);
  f.effect.terrainChanged();assert.equal(f.effect.canReplayHistoricalInterval(interval),false);
  assert.equal(f.effect.canReplayHistoricalInterval(f.preview()),true);
  f.effect.dispose();assert.equal(f.effect.canReplayHistoricalInterval(f.preview()),false);
 }finally{f.dispose();}
});

test('blessing replay stops before ritual membership and fade expiration boundaries',()=>{
 const f=historicalBlessingFixture();try{
  const first=f.preview();assert.equal(f.effect.canReplayHistoricalInterval(first),true);
  f.effect.sync(false,[{id:'apply',type:'BlessingApplied',targetId:'p',presentation:{elapsed:5}}]);
  const due=5+RITUAL.pulse;
  assert.equal(f.effect.canReplayHistoricalInterval(first),false);
  assert.equal(f.effect.canReplayHistoricalInterval(f.preview(due-.001)),true);
  assert.equal(f.effect.canReplayHistoricalInterval(f.preview(due)),false);
  assert.equal(f.effect.canReplayHistoricalInterval(f.preview(due+.001)),false);
 }finally{f.dispose();}
 const g=historicalBlessingFixture();try{
  g.scene.children[0].onAfterRender();delete g.plant.blessing;
  g.effect.sync(false,[{id:'remove',type:'BlessingRemoved',targetId:'p',presentation:{elapsed:5}}]);
  assert.equal(g.effect.status().sources,0);assert.ok(g.effect.status().particles>0);
  assert.equal(g.effect.canReplayHistoricalInterval(g.preview(5.64)),true);
  assert.equal(g.effect.canReplayHistoricalInterval(g.preview(5.65)),false);
 }finally{g.dispose();}
});

test('pending blessing admission cannot be mistaken for autonomous visible particles',async()=>{
 let finish;const f=historicalBlessingFixture({pipelineAdmission:{prepare(){return new Promise(resolve=>{finish=resolve;});}}});try{
  await new Promise(resolve=>setImmediate(resolve));
  const interval=f.preview();assert.equal(f.effect.canReplayHistoricalInterval(interval),false);
  finish();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.effect.canReplayHistoricalInterval(interval),true);
  f.state.elapsed=5.1;assert.equal(f.effect.canReplayHistoricalInterval(interval),false);
 }finally{f.dispose();}
});

test('reduced motion retains the blessing shader while disabling particle displacement',async()=>{
 const {WebGPURenderer}=await import('three/webgpu'),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);
 const state={elapsed:5,plants:[{id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;const shaders=[];
 try{for(const motion of [true,false]){const scene=new THREE.Scene(),effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},motion});try{assert.equal(effect.status().motion,motion);const mesh=scene.children.find(item=>item.isMesh),builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=scene;builder.camera=new THREE.PerspectiveCamera();builder.build();shaders.push(builder.vertexShader);}finally{effect.dispose();}}assert.equal(shaders[0],shaders[1]);}finally{floor.geometry.dispose();floor.material.dispose();}
});

test('blessing checkpoint retains the ritual delay after graphics recovery',()=>{const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:1,plants:[],structures:[],events:[]},make=()=>createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}}),first=make();state.plants.push({id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}});first.sync(false,[{id:'e',type:'BlessingApplied',targetId:'p',presentation:{elapsed:1}}]);const checkpoint=first.exportRecoveryCheckpoint(4),second=make();try{assert.equal(second.status().sources,1);assert.equal(second.restoreRecoveryCheckpoint(checkpoint,4),true);assert.equal(second.status().sources,0);assert.equal(second.status().pending,1);state.elapsed=4;second.syncConfirmed(new Set(),[]);assert.equal(second.status().sources,1);}finally{first.dispose();second.dispose();floor.geometry.dispose();floor.material.dispose();}});

test('blessing is admitted before display and a removed target cannot reappear',async()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const plant={id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[plant],structures:[],events:[]};let finish,mesh,requests=0;const admission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(object,_options,publish){requests++;mesh=object;return new Promise(resolve=>{finish=()=>{publish();resolve();};});}},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},pipelineAdmission:admission});
 try{await new Promise(resolve=>setImmediate(resolve));assert.equal(requests,1);assert.equal(mesh.visible,false);assert.equal(effect.status().admitted,false);assert.equal(effect.hasVisibleParticles,false);assert.equal(effect.hasConfirmedGlowSources,true);delete plant.blessing;effect.sync();assert.equal(effect.hasConfirmedGlowSources,false);finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(effect.status().admitted,true);assert.equal(mesh.visible,false);assert.equal(effect.status().particles,0);
 }finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('a transient admission failure retries without waiting for another state change',async()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const plant={id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[plant],structures:[],events:[]},camera=new THREE.PerspectiveCamera(),errors=[];let time=0,attempts=0,mesh;
 const effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},now:()=>time,onError:error=>errors.push(error.message),pipelineAdmission:{prepare(){throw Error('non-atomic admission used');},async prepareAndPublish(object,_options,publish){mesh=object;if(++attempts===1)throw Error('temporary pipeline error');publish();}}});
 try{await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);assert.equal(mesh.visible,false);assert.deepEqual(errors,['temporary pipeline error']);time=999;effect.prepare(camera);await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);time=1000;effect.prepare(camera);effect.prepare(camera);await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,2);assert.equal(effect.status().admitted,true);assert.equal(effect.status().admissionError,null);assert.equal(mesh.visible,true);assert.equal(effect.hasVisibleParticles,true);delete plant.blessing;effect.sync();assert.equal(effect.hasVisibleParticles,false);assert.equal(state.plants[0],plant);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('an unpublished admission is throttled and removal cancels retries',async()=>{
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const plant={id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[plant],structures:[],events:[]},camera=new THREE.PerspectiveCamera();let time=0,attempts=0;
 const effect=createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor},now:()=>time,pipelineAdmission:{prepare(){throw Error('non-atomic admission used');},async prepareAndPublish(){attempts++;}}});
 try{await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);effect.prepare(camera);await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);delete plant.blessing;effect.sync();time=2000;effect.prepare(camera);await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);assert.equal(effect.status().particles,0);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('closing a blessing retains geometry until its active compilation settles',async()=>{
 const registry=createWebGpuResourceRegistry(),scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);let finish,mesh,released=0;const renderer={backend:{isWebGPUBackend:true},compileAsync:object=>{mesh=object;return new Promise(resolve=>{finish=resolve;});}},admission=createWebGpuPipelineAdmission({renderer,scene,camera:new THREE.PerspectiveCamera()}),state={elapsed:5,plants:[{id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},pipelineAdmission:admission,resourceRegistry:registry});
 try{await new Promise(resolve=>setImmediate(resolve));mesh.geometry.addEventListener('dispose',()=>released++);assert.equal(registry.status().owned.length,1);registry.dispose();effect.dispose();assert.equal(registry.status().owned.length,1);assert.equal(scene.children.length,0);assert.equal(released,0);finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(released,1);assert.equal(registry.status().owned.length,0);}finally{effect.dispose();admission.dispose();registry.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('confirmed blessings appear after ritual, loaded blessings immediately, and disappear on removal',()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);let resident=true;const saved={id:'plant-1',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[saved],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>resident?floor:null}});assert.equal(effect.status().particles,19);const fresh={id:'wall-2',kind:'wall',status:'intact',x:2,z:0,blessing:{at:5}};state.structures.push(fresh);state.events.push({id:'event-1',type:'BlessingApplied',targetId:fresh.id,presentation:{elapsed:5}});effect.sync();assert.equal(effect.status().sources,1);state.elapsed=7.1;effect.sync();assert.equal(effect.status().sources,2);assert.equal(effect.status().particles,35);delete saved.blessing;effect.sync();assert.equal(effect.status().sources,1);resident=false;effect.terrainChanged();assert.equal(effect.status().sources,0);effect.dispose();assert.equal(scene.children.length,0);floor.geometry.dispose();floor.material.dispose();
});
test('confirmed blessing synchronization wakes on target changes, events and ritual deadlines',()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const plants=[],state={elapsed:1,structures:[],events:[]},clock=createConfirmedPresentationClock(1);let reads=0;Object.defineProperty(state,'plants',{get(){reads++;return plants;}});const effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},confirmedClock:clock});
 try{const initial=reads;clock.commit(1.5);state.elapsed=1.5;effect.syncConfirmed(new Set(),[]);assert.equal(reads,initial);plants.push({id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:1.5}});effect.syncConfirmed(new Set(['plants']),[{id:'e',type:'BlessingApplied',targetId:'p',presentation:{elapsed:1.5}}]);assert.equal(effect.status().pending,1);const waiting=reads;clock.commit(2);state.elapsed=2;effect.syncConfirmed(new Set(),[]);assert.equal(reads,waiting);clock.commit(4);state.elapsed=4;effect.syncConfirmed(new Set(),[]);assert.equal(effect.status().sources,1);plants[0].alive=false;effect.syncConfirmed(new Set(['plants']),[]);assert.equal(effect.status().sources,0);}finally{effect.dispose();clock.dispose();floor.geometry.dispose();floor.material.dispose();}
});
test('a blessing event wakes synchronization even without a changed target field',()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:5,plants:[{id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}});
 try{assert.equal(effect.status().sources,1);effect.syncConfirmed(new Set(),[{id:'event-1',type:'BlessingApplied',targetId:'p',presentation:{elapsed:5}}]);assert.equal(effect.status().sources,0);assert.equal(effect.status().pending,1);state.elapsed=8;effect.syncConfirmed(new Set(),[]);assert.equal(effect.status().sources,1);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});
test('new confirmed source waits for the ritual even if its event arrives later',()=>{const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:1,plants:[],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}});state.plants.push({id:'p1',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}});effect.sync();assert.equal(effect.status().sources,0);state.events.push({id:'e1',type:'BlessingApplied',targetId:'p1',presentation:{elapsed:1}});state.elapsed=3.1;effect.sync();assert.equal(effect.status().sources,1);effect.dispose();floor.geometry.dispose();floor.material.dispose();});
test('confirmed batch delivers blessing events evicted from the state ring exactly once',()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);
 const state={elapsed:10,plants:[],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}});
 state.plants.push({id:'plant-1',species:'maiz',alive:true,x:0,z:0,blessing:{at:0}});
 const event={id:'event-1',type:'BlessingApplied',targetId:'plant-1',presentation:{elapsed:10}};
 state.events=Array.from({length:200},(_,i)=>({id:`event-${i+2}`,type:'CropHit'}));
 effect.sync(false,[event,...state.events]);assert.equal(effect.status().sources,0);assert.equal(effect.status().pending,1);
 state.elapsed=13;effect.sync(false,[{...event,presentation:{elapsed:100}}]);assert.equal(effect.status().sources,1);assert.equal(effect.status().pending,0);
 effect.dispose();floor.geometry.dispose();floor.material.dispose();
});
test('a confirmed blessing event does not recreate a target absent from the final state',()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial());const state={elapsed:1,plants:[],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}});
 effect.sync(false,[{id:'event-1',type:'BlessingApplied',targetId:'missing',presentation:{elapsed:1}}]);assert.equal(effect.status().pending,0);assert.equal(effect.status().sources,0);
 state.plants.push({id:'p1',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}});effect.sync(false,[{id:'event-2',type:'BlessingApplied',targetId:'p1',presentation:{elapsed:1}}]);assert.equal(effect.status().pending,1);
 state.plants[0].alive=false;effect.sync(false,[{id:'event-3',type:'BlessingApplied',targetId:'p1',presentation:{elapsed:1}}]);assert.equal(effect.status().pending,0);assert.equal(effect.status().sources,0);
 effect.dispose();floor.geometry.dispose();floor.material.dispose();
});

test('shared confirmed clock drives blessing timing without advancing on unconfirmed state',()=>{const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:1,plants:[],structures:[],events:[]},confirmedClock=createConfirmedPresentationClock(1),effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},confirmedClock});state.plants.push({id:'p1',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}});state.elapsed=100;effect.sync();assert.equal(effect.status().pending,1);assert.equal(effect.status().sources,0);assert.equal(confirmedClock.node.value,1);effect.prepare(new THREE.PerspectiveCamera());assert.equal(confirmedClock.node.value,1);confirmedClock.commit(3.1);state.elapsed=3.1;effect.sync();assert.equal(effect.status().sources,1);const camera=new THREE.PerspectiveCamera();effect.prepare(camera);assert.equal(confirmedClock.node.value,3.1);effect.dispose();confirmedClock.dispose();floor.geometry.dispose();floor.material.dispose();});
test('confirmed blessing removal fades in GPU time and survives a recovery checkpoint',()=>{
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:4,plants:[{id:'p4',species:'maiz',growth:2,alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},scene=new THREE.Scene(),make=target=>createWebGpuBlessingVfx({scene:target,state,residency:{get:()=>floor}}),effect=make(scene),event={id:'loss1',type:'BlessingDestroyed',targetId:'p4',presentation:{elapsed:4,source:{id:'p4',species:'maiz',growth:2,x:0,z:0}}};
 try{assert.equal(effect.status().sources,1);scene.children.find(item=>item.isMesh).onAfterRender();state.plants=[];effect.syncConfirmed(new Set(['plants']),[event]);assert.equal(effect.status().sources,0);assert.equal(effect.status().particles,19);const mesh=scene.children.find(item=>item.isMesh);assert.equal(mesh.geometry.getAttribute('aSource').getZ(0),4);const checkpoint=effect.exportRecoveryCheckpoint(8),nextScene=new THREE.Scene(),next=make(nextScene);try{next.restoreRecoveryCheckpoint(checkpoint,8);assert.equal(next.status().particles,19);effect.syncConfirmed(new Set(),[event]);assert.equal(effect.status().particles,19);state.elapsed=4.66;effect.syncConfirmed(new Set(),[]);next.syncConfirmed(new Set(),[]);assert.equal(effect.status().particles,0);assert.equal(next.status().particles,0);}finally{next.dispose();}}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});
test('a blessing removed before becoming visible does not create a fade',()=>{const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:1,plants:[],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}});try{effect.syncConfirmed(new Set(),[{id:'removed',type:'BlessingRemoved',targetId:'missing',presentation:{elapsed:1}}]);assert.equal(effect.status().particles,0);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}});
test('blessing fade is evaluated in the GPU graph from simulation time',async()=>{const {WebGPURenderer}=await import('three/webgpu'),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const scene=new THREE.Scene(),state={elapsed:4,plants:[{id:'p1',species:'maiz',growth:1,alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}}),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}},renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;try{const mesh=scene.children.find(item=>item.isMesh);assert.equal(mesh.geometry.getAttribute('aSource').itemSize,4);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=scene;builder.camera=new THREE.PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/smoothstep\( 0\.0, 0\.65/);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}});
test('reveal timing for crop materials follows the recovered ritual checkpoint',()=>{const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:1,plants:[],structures:[],events:[]},make=()=>createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}}),first=make();try{state.plants.push({id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}});first.sync(false,[{id:'e',type:'BlessingApplied',targetId:'p',presentation:{elapsed:1}}]);assert.equal(first.visibleAt('p'),3.05);const checkpoint=first.exportRecoveryCheckpoint(8),recovered=make();try{assert.equal(recovered.visibleAt('p'),1);recovered.restoreRecoveryCheckpoint(checkpoint,8);assert.equal(recovered.visibleAt('p'),3.05);state.elapsed=4;recovered.syncConfirmed(new Set(),[]);assert.equal(recovered.visibleAt('p'),1);}finally{recovered.dispose();}}finally{first.dispose();floor.geometry.dispose();floor.material.dispose();}});
test('confirmed crop hit preserves the material flash across a recovery checkpoint',()=>{const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:5,plants:[{id:'p',species:'maiz',alive:true,x:0,z:0,blessing:{at:1}}],structures:[],events:[]},make=()=>createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}}),first=make();try{first.syncConfirmed(new Set(),[{id:'hit',type:'CropHit',targetId:'p',presentation:{elapsed:4.9}}]);assert.equal(first.woundAt('p'),4.9);const checkpoint=first.exportRecoveryCheckpoint(9),second=make();try{second.restoreRecoveryCheckpoint(checkpoint,9);assert.equal(second.woundAt('p'),4.9);state.elapsed=5.4;second.syncConfirmed(new Set(['plants']),[]);assert.equal(second.woundAt('p'),-1000);}finally{second.dispose();}}finally{first.dispose();floor.geometry.dispose();floor.material.dispose();}});
test('confirmed wall hit preserves its blessing flash through recovery',()=>{const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:5,plants:[],structures:[{id:'w',kind:'wall',status:'intact',x:0,z:0,blessing:{at:1}}],events:[]},make=()=>createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}}),first=make();try{first.syncConfirmed(new Set(),[{id:'hit',type:'StructureHit',targetId:'w',presentation:{elapsed:4.9}}]);assert.equal(first.woundAt('w'),4.9);const checkpoint=first.exportRecoveryCheckpoint(9),second=make();try{second.restoreRecoveryCheckpoint(checkpoint,9);assert.equal(second.woundAt('w'),4.9);}finally{second.dispose();}}finally{first.dispose();floor.geometry.dispose();floor.material.dispose();}});

test('removal before GPU admission cannot produce a retrospective fade',async()=>{
 const scene=new THREE.Scene(),floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const plant={id:'p',species:'maiz',growth:1,alive:true,x:0,z:0,blessing:{at:0}},state={elapsed:5,plants:[plant],structures:[],events:[]};let finish,mesh;
 const admission={prepare(){throw Error('non-atomic admission used');},prepareAndPublish(object,_options,publish){mesh=object;return new Promise(resolve=>{finish=()=>{publish();resolve();};});}},effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},pipelineAdmission:admission});
 try{await new Promise(resolve=>setImmediate(resolve));assert.equal(mesh.visible,false);delete plant.blessing;effect.syncConfirmed(new Set(['plants']),[{id:'remove-1',type:'BlessingRemoved',targetId:'p',presentation:{elapsed:5}}]);assert.equal(effect.status().particles,0);finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(mesh.visible,false);assert.equal(effect.hasVisibleParticles,false);assert.equal(effect.exportRecoveryCheckpoint(1).expiring.length,0);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('a new source in a visible shared batch must render before it can fade',()=>{
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const first={id:'p1',species:'maiz',growth:1,alive:true,x:0,z:0,blessing:{at:0}},second={id:'p2',species:'maiz',growth:1,alive:true,x:1,z:0,blessing:{at:0}},state={elapsed:5,plants:[first],structures:[],events:[]},scene=new THREE.Scene(),effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}}),mesh=scene.children.find(item=>item.isMesh);
 try{mesh.onAfterRender();state.plants.push(second);effect.syncConfirmed(new Set(['plants']),[]);assert.equal(effect.status().sources,2);state.plants=[first];effect.syncConfirmed(new Set(['plants']),[{id:'lost2',type:'BlessingRemoved',targetId:'p2',presentation:{elapsed:5}}]);assert.equal(effect.status().particles,19);assert.equal(effect.exportRecoveryCheckpoint(1).expiring.length,0);state.plants=[];effect.syncConfirmed(new Set(['plants']),[{id:'lost1',type:'BlessingRemoved',targetId:'p1',presentation:{elapsed:5}}]);assert.equal(effect.status().particles,19);assert.equal(effect.exportRecoveryCheckpoint(2).expiring.length,1);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('presented source survives a recovery checkpoint before the next draw',()=>{
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);const state={elapsed:5,plants:[{id:'p1',species:'maiz',growth:1,alive:true,x:0,z:0,blessing:{at:0}}],structures:[],events:[]},scene=new THREE.Scene(),first=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor}}),next=createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor}});
 try{scene.children.find(item=>item.isMesh).onAfterRender();const checkpoint=first.exportRecoveryCheckpoint(1);assert.deepEqual(checkpoint.presented,['p1']);next.restoreRecoveryCheckpoint(checkpoint,1);state.plants=[];next.syncConfirmed(new Set(['plants']),[{id:'loss',type:'BlessingRemoved',targetId:'p1',presentation:{elapsed:5}}]);assert.equal(next.exportRecoveryCheckpoint(2).expiring.length,1);}finally{first.dispose();next.dispose();floor.geometry.dispose();floor.material.dispose();}
});

test('a confirmed wall supplies glow while particle admission is pending',async()=>{
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);let finish;const state={elapsed:5,plants:[],structures:[{id:'wall',kind:'wall',status:'intact',x:0,z:0,blessing:{at:0}}],events:[]},effect=createWebGpuBlessingVfx({scene:new THREE.Scene(),state,residency:{get:()=>floor},pipelineAdmission:{prepare:()=>new Promise(resolve=>{finish=resolve;})}});
 try{await new Promise(resolve=>setImmediate(resolve));assert.equal(effect.hasConfirmedGlowSources,true);assert.equal(effect.hasVisibleParticles,false);state.structures[0].status='destroyed';effect.sync();assert.equal(effect.hasConfirmedGlowSources,false);finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(effect.hasVisibleParticles,false);}finally{effect.dispose();floor.geometry.dispose();floor.material.dispose();}
});

for(const scenario of ['loaded','timed out','superseded','removed']){
 test('a cold guardian keeps the blessing pulse with its gesture: '+scenario,async t=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(10,10),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);
  const plant={id:'p',species:'mijo',alive:true,x:0,z:0,growth:1};
  const state={elapsed:0,plants:[plant],structures:[],events:[]};
  let load,effect;
  const guardian=createWebGpuGuardianAttack({
   scene,state,renderer:{backend:{isWebGPUBackend:true}},clock:()=>state.elapsed*1000,
   loadModel:()=>new Promise(resolve=>{load=resolve;}),
   onAwakeningPulseChanged:(id,at)=>effect.rescheduleAwakening(id,at)
  });
  effect=createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},
   confirmedAwakeningPulse:(id,target)=>guardian.confirmedAwakeningPulse(id,target)});
  t.after(()=>{effect.dispose();guardian.dispose();floor.geometry.dispose();floor.material.dispose();});
  const selection={origin:{x:1,y:2,z:1},contact:{x:0,y:0,z:0}};
  assert(guardian.beginAwakening({kind:'bless',id:'cast',targetId:'p',selection}));
  await new Promise(resolve=>setImmediate(resolve));
  state.elapsed=.1;
  plant.blessing={at:state.elapsed};
  state.events.push({id:'bless',type:'BlessingApplied',commandId:'cast',targetId:'p',presentation:{elapsed:.1}});
  if(scenario==='superseded'){
   state.events.push({id:'shield',type:'SpellActivated',kind:'shield',commandId:'next',presentation:{elapsed:.1,...selection}});
  }
  guardian.sync(null,state.events);
  effect.sync(false,state.events);
  if(scenario==='superseded'){
   assert.equal(guardian.status().active.id,'next');
   assert.equal(effect.status().sources,1);
   assert.equal(guardian.confirmedAwakeningPulse('cast','p'),null);
   return;
  }
  state.elapsed=3;
  guardian.tick(camera);effect.sync();
  assert.equal(guardian.status().active.kind,'awakening');
  assert.equal(effect.status().sources,0);
  if(scenario==='loaded'){
   load({scene:new THREE.Group(),animations:[]});
   await guardian.prepare({awakening:true});
   guardian.tick(camera);
   assert.equal(effect.visibleAt('p'),state.elapsed+RITUAL.pulse);
   state.elapsed+=RITUAL.pulse+.01;
   guardian.tick(camera);effect.sync();
   assert.equal(effect.status().sources,1);
  }else{
   if(scenario==='removed')plant.alive=false;
   else state.elapsed=11;
   guardian.tick(camera);effect.sync();
   assert.equal(guardian.status().active,null);
   assert.equal(effect.status().sources,scenario==='removed'?0:1);
  }
 });
}

test('the confirmed guardian pulse reveals its own target and survives recovery at that time',()=>{
 const scene=new THREE.Scene(),wall={id:'w',kind:'wall',status:'intact',x:0,z:0};
 const state={elapsed:10,plants:[],structures:[wall],events:[]};
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(10,10),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 floor.rotation.x=-Math.PI/2;floor.updateMatrixWorld(true);
 let now=0;
 const guardian=createWebGpuGuardianAttack({scene,state,renderer:{backend:{isWebGPUBackend:true}},clock:()=>now,loadModel:()=>new Promise(()=>{})});
 const makeEffect=()=>createWebGpuBlessingVfx({scene,state,residency:{get:()=>floor},confirmedAwakeningPulse:(command,target)=>guardian.confirmedAwakeningPulse(command,target)});
 const effect=makeEffect();let recovered;
 try{
  const command={kind:'bless',id:'cast',targetId:'w',selection:{origin:{x:1,y:2,z:1},contact:{x:0,y:0,z:0}}};
  assert.ok(guardian.beginAwakening(command));
  assert.equal(guardian.confirmedAwakeningPulse('cast','w'),null);
  now=900;wall.blessing={at:10};
  const event={id:'confirmed',type:'BlessingApplied',commandId:'cast',targetId:'w',presentation:{elapsed:10}};
  guardian.sync(null,[event]);effect.syncConfirmed(new Set(['structures']),[event]);
  const pulse=10-.65+RITUAL.pulse;
  assert.equal(effect.visibleAt('w'),pulse);
  assert.equal(guardian.confirmedAwakeningPulse('other','w'),null);
  assert.equal(guardian.confirmedAwakeningPulse('cast','other'),null);
  const checkpoint=effect.exportRecoveryCheckpoint(5);recovered=makeEffect();recovered.restoreRecoveryCheckpoint(checkpoint,5);
  for(const time of [pulse-.05,pulse]){
   state.elapsed=time;
   for(const owner of [effect,recovered]){owner.syncConfirmed(new Set(),[]);assert.equal(owner.status().sources,Number(time===pulse));}
  }
 }finally{recovered?.dispose();effect.dispose();guardian.dispose();floor.geometry.dispose();floor.material.dispose();}
});
