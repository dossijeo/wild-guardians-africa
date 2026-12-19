import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from 'three';
import {WebGPURenderer,NodeMaterial} from 'three/webgpu';
import {vec4} from 'three/tsl';
import Renderer from '../node_modules/three/src/renderers/common/Renderer.js';
import {nativeFarmArrivalGraphicsFixture as fixture} from './helpers/native-farm-arrival-route-graphics.js';
import {nativeFarmArrivalRouteFixture} from './helpers/native-farm-arrival-route.js';
import {nativeWorkerGraphicsFixture} from './helpers/native-task-consequence-graphics.js';
import {PROFILES} from '../src/simulation/workforce.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {createWebGpuPicker} from '../src/rendering/webgpu-picker.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';

function meshes(root){const out=[];root.traverse(mesh=>{if(mesh.isMesh&&!mesh.userData.wgCpuPickProxy)out.push({mesh,geometry:mesh.geometry,index:mesh.geometry.index,material:mesh.material,visible:mesh.visible});});return out;}
const owned=f=>f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion');

test('Farm admission joins Idle preparation from the preceding gate wait before installing Walking',async()=>{
 const native=nativeFarmArrivalRouteFixture({peer:true,profile:'olderFemale'}),initial=structuredClone(native.state);
 const waiting=initial.workers.find(worker=>worker.id===native.worker.id);
 delete waiting.nativeRouteAdmission;
 waiting.gateWaiting=true;
 let releaseIdle,releaseWalk,signalIdle,f,part,settled=false;
 const idle=new Promise(resolve=>{releaseIdle=resolve;}),walk=new Promise(resolve=>{releaseWalk=resolve;});
 const idleStarted=new Promise(resolve=>{signalIdle=resolve;});
 try{
  f=await nativeWorkerGraphicsFixture({...native,actor:native.worker.id},{
   initialState:initial,idle:true,clips:['Walk_Skip','Idle'],coldWalk:true,
   beforeBake(clip){if(clip==='Idle'){signalIdle();return idle;}return walk;}
  });
  await idleStarted;
  const actor=f.roster.get(native.worker.id);
  assert(actor.root.visible);
  assert.equal(actor.hasBakedWalking(),false);
  f.state.workers=[structuredClone(native.worker)];f.roster.sync();
  const prepared=native.planner.prepareNativeFarmArrivalRouteProposal(native.requestSource);
  assert.equal(prepared.status,'proposed');
  const support=f.terrain.prepareNativeFarmArrivalProposal(prepared.proposal,{terrainManifest:f.manifest});
  assert(support.valid());
  const pending=f.roster.prepareNativeFarmArrivalProposal(support,{getPickTime:f.getPickTime});
  pending.then(()=>{settled=true;},()=>{settled=true;});
  releaseWalk();
  await new Promise(resolve=>setImmediate(resolve));
  if(settled)await pending;
  assert.equal(settled,false);
  releaseIdle();
  part=await pending;
  assert(part.valid());
  assert.equal(f.roster.get(native.worker.id),actor);
  assert(actor.hasBakedWalking());
  assert.equal(f.acquires,1);
  assert.deepEqual(f.errors,[]);
 }finally{releaseWalk();releaseIdle();part?.cancel();if(f)f.close();else native.close();}
});

for(const profile of PROFILES)for(const urgent of [false,true])test(`${profile.id} ${urgent?'running':'walking'} Farm preparation keeps the original actor/root/geometries/indices and source ownership`,async()=>{
 const f=await fixture({profile:profile.id,urgent});let part;try{const actor=f.roster.get(f.actor),root=actor.root,anchor=root.position.clone(),before=meshes(root),body=f.body(1),source=f.requestSource;assert.equal(f.acquires,1);assert.equal(f.worker.taskId,null);assert.equal(f.worker.status,'arriving');assert.equal(f.planner.nativeHomeRouteBinding(f.nativeActor),null);assert.equal(f.planner.nativeTaskStartBinding(f.nativeActor),null);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});assert(part.valid());assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);assert(part.request.options.include.every(mesh=>before.some(v=>v.mesh===mesh)));assert.deepEqual(f.body(1),body);assert.deepEqual(f.planner.nativeFarmArrivalRequestReference(f.nativeActor),source);part.activate();part.rollback();for(const v of before){assert.equal(v.mesh.material,v.material);assert.equal(v.mesh.visible,v.visible);}part.activate();const data=f.commitFarm();part.validateCommit(data);part.finalize(data);f.sync();f.flush();assert.equal(f.roster.get(f.actor),actor);assert.equal(actor.root,root);assert(root.position.equals(anchor));for(const v of before){assert.equal(v.mesh.geometry,v.geometry);assert.equal(v.mesh.geometry.index,v.index);}assert.equal(owned(f).length,1);assert.equal(f.acquires,1);assert.equal(f.worker.nativeRouteAdmission,'native-farm-arrival');f.advance(.2);f.setPickTime(f.proposal.startTime+.2);f.sync();const restore=actor.preparePick();restore();assert.notDeepEqual(f.body(1),body);assert(root.position.equals(anchor));assert.equal(f.planner.nativeGameExecutionState(),1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('late native revalidation keeps the prepared original actor and retires no geometry on adoption',async()=>{
 const f=await fixture({urgent:true});let part;try{const actor=f.roster.get(f.actor),before=meshes(actor.root),body=f.body(1);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});f.move(.3);const next=f.planner.revalidateNativeFarmArrivalRouteProposal(f.proposal.ticket);assert.equal(next.status,'revalidated');assert(next.timeTranslation.sameFloat32Motion);part.activate();const data=f.commitFarm();part.finalize(data);f.sync();f.flush();assert(data.nativeFarmArrivalBinding.reference.worldBoundary.effectiveTime>data.nativeFarmArrivalBinding.preparedReference.worldBoundary.effectiveTime);assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);assert.deepEqual(f.body(1),body);for(const v of before){assert.equal(v.mesh.geometry,v.geometry);assert.equal(v.mesh.geometry.index,v.index);}assert.equal(owned(f).length,1);}finally{part?.cancel();f.close();}
});

test('Farm cancellation restores current materials and removal retires its candidate without acquiring another model',async()=>{
 for(const remove of [false,true]){const f=await fixture({urgent:true});let part;try{const actor=f.roster.get(f.actor),before=meshes(actor.root),body=f.body(1);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});part.activate();if(remove){f.state.workers=[];f.roster.sync();assert.equal(part.valid(),false);assert.equal(part.cancel(),false);}else{assert(part.cancel());for(const v of before){assert.equal(v.mesh.material,v.material);assert.equal(v.mesh.visible,v.visible);assert.equal(v.mesh.geometry,v.geometry);}}f.flush();assert.equal(owned(f).length,0);assert.equal(f.acquires,1);assert.deepEqual(f.body(1),body);assert.equal(f.planner.nativeFarmArrivalRouteBinding(f.nativeActor),null);}finally{part?.cancel();f.close();}}
});

test('another center/source or changed arriving semantics cannot borrow the resident actor for Farm',async()=>{
 const f=await fixture();let part;try{const bad={...f.support,presentation:structuredClone(f.proposal)};bad.presentation.sourceRequest.goal.centerX+=1;await assert.rejects(f.roster.prepareNativeFarmArrivalProposal(bad,{getPickTime:f.getPickTime}));assert.equal(owned(f).length,0);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});f.state.workers[0].centerId='structure-999999';f.roster.sync();assert.equal(part.valid(),false);assert.throws(()=>part.activate(),/activation unavailable/);assert(part.cancel());f.flush();assert.equal(f.acquires,1);assert.equal(f.planner.nativeFarmArrivalRouteBinding(f.nativeActor),null);}finally{part?.cancel();f.close();}
});

test('Farm finalization requires the exact native association and cannot accept a changed receipt',async()=>{
 const f=await fixture();let part;try{part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});part.activate();const data=f.commitFarm(),bad=structuredClone(data);bad.nativeFarmArrivalBinding.assignmentSequence++;assert.throws(()=>part.validateCommit(bad),/farm arrival resource receipt/);assert(part.valid());part.finalize(data);f.sync();f.flush();assert.equal(owned(f).length,1);assert.equal(f.acquires,1);}finally{part?.cancel();f.close();}
});

test('unpublished Farm retarget reuses its original actor and single motion resource before cancellation',async()=>{
 const f=await fixture(),hook=installRemoteClockBindings({backend:{get:()=>({buffer:null}),updateBinding(){}}},{registerClockBinding(){throw Error('No physical binding compiled');}});let part;try{const actor=f.roster.get(f.actor);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});const before=owned(f);assert.equal(before.length,1);f.move(.2);const next=f.planner.revalidateNativeFarmArrivalRouteProposal(f.proposal.ticket);assert.equal(next.status,'revalidated');assert.equal(part.retarget(f.supportFor(next.proposal),{retagClock:hook.retagNativeFarmArrival}),true);assert.deepEqual(owned(f),before);assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);assert(part.cancel());f.flush();assert.equal(owned(f).length,0);}finally{part?.cancel();hook.dispose();f.close();}
});

test('zero Farm arrival prepares the original standing body without synthetic history or an Idle consequence',async()=>{
 const f=await fixture({inside:true,urgent:true});let part;try{const body=f.body(1),worker=structuredClone(f.worker),actor=f.roster.get(f.actor);assert.equal(f.proposal.distance,0);assert.equal(f.support.actor.segments.length,0);part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});part.activate();const data=f.commitFarm();part.finalize(data);f.sync();f.flush();assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);assert.deepEqual(f.body(1),body);for(const k of ['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(f.worker[k],worker[k]);assert.equal(f.worker.status,'arriving');assert.equal(f.worker.idleState,null);assert.equal(owned(f).length,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('ordinary on-demand picking uses the original Farm body at its native moving poses',async()=>{
 const f=await fixture({urgent:true});let part;try{part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});part.activate();part.finalize(f.commitFarm());f.sync();f.flush();const actor=f.roster.get(f.actor),anchor=actor.root.position.clone(),camera=new PerspectiveCamera(45,1,.1,100),picker=createWebGpuPicker({scene:f.scene,camera,state:f.state,animals:{get:()=>null},workers:f.roster,cropBounds:()=>[]});for(const age of [.1,1.6,3]){const at=f.proposal.startTime+age;if(at>f.nativeState.elapsed)f.advance(at-f.nativeState.elapsed);f.sync();f.setPickTime(at);const pose=f.body(1),y=f.residency.surface(pose.x,pose.z);camera.position.set(pose.x,y+3,pose.z+6);camera.lookAt(pose.x,y+.8,pose.z);camera.updateMatrixWorld(true);let hit=null;for(const height of [.7,1,1.3,.4,1.5]){const point=new Vector3(pose.x,y+height,pose.z).project(camera),result=picker.pick({x:point.x,y:point.y});if(result.entityId===f.actor){hit=result;break;}}assert(hit,'Farm age '+age+' had no body hit');assert(actor.root.position.equals(anchor));}assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('original Farm skinning carries the same typed clock through real color and shadow shader compilation',async()=>{
 const f=await fixture({urgent:true}),gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;let part;try{part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});let tags=0;for(const {mesh,material} of part.request.options.materialAlternatives){const previous=mesh.material;try{mesh.material=material;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/textureLoad/);for(const group of builder.getBindings())for(const b of group.bindings??[])for(const u of b.uniforms??[]){const tag=u.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')];if(tag?.nativeFarmArrival){tags++;assert.deepEqual(tag.nativeFarmArrival,f.proposal.nativeFarmArrival);assert.equal(tag.nativeHome,undefined);assert.equal(tag.nativeStart,undefined);}}const scene=new Scene(),shadow=new NodeMaterial();shadow.isShadowPassMaterial=true;shadow.colorNode=vec4(0,0,0,1);scene.overrideMaterial=shadow;let seen=false;Renderer.prototype.renderObject.call({_handleObjectFunction(object,selected){seen=true;assert.equal(selected.positionNode,material.positionNode);const saved=object.material;try{object.material=selected;const pass=gpu.backend.createNodeBuilder(object,gpu);pass.scene=scene;pass.camera=new PerspectiveCamera();pass.build();assert.match(pass.vertexShader,/textureLoad/);}finally{object.material=saved;}}},mesh,scene,{},mesh.geometry,material,null,null);assert(seen);}finally{mesh.material=previous;}}assert(tags>0);assert.equal(f.planner.nativeFarmArrivalRouteBinding(f.nativeActor),null);assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('pthread Farm source prepares and adopts the same original actor/bank and native association',async()=>{
 const {default:factory}=await import('../public/wild-engine/spatial-threaded.mjs'),runtime=await createThreadedSpatialWorld(factory);let f,part;try{f=await fixture({core:runtime.core,urgent:true});part=await f.roster.prepareNativeFarmArrivalProposal(f.support,{getPickTime:f.getPickTime});part.activate();const data=f.commitFarm();part.finalize(data);f.sync();f.flush();assert.equal(f.acquires,1);assert.equal(f.worker.nativeRouteAdmission,'native-farm-arrival');assert.equal(data.nativeFarmArrivalBinding.reference.actorId,f.nativeActor);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f?.close();await runtime.dispose();}
});
