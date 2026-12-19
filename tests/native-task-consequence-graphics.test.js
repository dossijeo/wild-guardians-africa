import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeTaskConsequenceGraphicsFixture,nativeWorkerGraphicsFixture} from './helpers/native-task-consequence-graphics.js';
import {nativeTaskConsequenceFixture} from './helpers/native-task-consequence.js';
import {createNativeAdmissionVertical} from './helpers/native-admission-vertical.js';
import {Group,PerspectiveCamera} from 'three';
import {createWebGpuCrateRoster} from '../src/rendering/webgpu-crate-roster.js';
import {createChunkPublicationCoordinator} from '../src/rendering/webgpu-chunk-publication.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import {dropCarriedCrate,projectNativeHarvestConsequence} from '../src/simulation/game.js';

test('a fresh Carry consumer prepares and picks the attached crate on the acquired corridor',async()=>{
 const native=nativeTaskConsequenceFixture({admitPeer:false});
 let f,vertical,handedOff=false;
 try{
  vertical=await createNativeAdmissionVertical({planner:native.planner,elapsed:native.state.elapsed,kind:'task-consequence'});
  const result=await vertical.run(options=>native.planner.startNativeTaskConsequenceAfterGpuQuiescence({...options,actorId:native.actor}));
  assert.equal(result.status,'committed');
  await vertical.present();
  native.advance(.05);
  const execution=native.planner.projectNativeDeliveryExecution(native.state,native.worker),{nativeRoute}=execution;
  const resources=result.resources;
  handedOff=true;
  f=await nativeWorkerGraphicsFixture(native);
  f.setPickTime(execution.executedThrough);
  const actor=f.roster.get(f.actor),bakedPieces=[];
  await f.roster.prepareRecoveredWorkerRoute({execution,resources,terrain:f.terrain,terrainManifest:f.manifest},
   {isCurrent:()=>true,getPickTime:f.getPickTime});
  actor.root.traverse(mesh=>{if(Number.isInteger(mesh._wgWalkAttachmentIndex)&&mesh.visible)bakedPieces.push(mesh);});
  assert.equal(f.roster.get(f.actor),actor);
  assert(f.roster.nativeRouteCurrent(f.actor,nativeRoute));
  assert.deepEqual(bakedPieces.map(mesh=>mesh._wgWalkAttachmentIndex).sort((a,b)=>a-b),Array.from({length:9},(_,i)=>i));
  const restore=actor.preparePick();
  assert(bakedPieces.every(mesh=>!mesh.visible));
  restore();
  assert(bakedPieces.every(mesh=>mesh.visible));
  assert.deepEqual(f.errors,[]);
 }finally{await vertical?.close();if(f)f.close();else if(!handedOff)native.close();}
});

test('Carry can prepare from the authored rig while rendering still retains the retired historical materials',async()=>{
 const f=await nativeTaskConsequenceGraphicsFixture({historicalSource:true});
 let part;
 try{
  const actor=f.roster.get(f.actor),retirement=f.historicalMaterials;
  assert(retirement.size>0);
  assert([...retirement.values()].every(count=>count===0));
  assert(f.historicalMeshes.every(({mesh,material})=>mesh.material!==material));
  // Reproduce an original source still showing a previously composed material
  // while the current scoped action owns only its baked meshes.
  const [{mesh,material}]=f.historicalMeshes,authored=mesh.material;
  mesh.material=material;
  part=await f.roster.prepareNativeTaskConsequenceProposal(f.support,{getPickTime:f.getPickTime});
  assert(part.valid());
  assert.equal(mesh.material,material);
  assert.equal(f.roster.get(f.actor),actor);
  assert.equal(f.state.crates.length,0);
  assert.equal(part.request.options.include.filter(mesh=>mesh._wgWalkAttachmentIndex!==undefined).length,9);
  assert([...retirement.values()].every(count=>count===0));
  part.activate();part.rollback();assert(part.valid());
  f.flush();
  assert([...retirement.values()].every(count=>count===1));
  assert.equal(mesh.material,authored);
  assert(part.valid());
 }finally{part?.cancel();f.close();}
});

test('the native consequence prepares original Carry and nine crate pieces on its resident action actor, and can roll back before commit',async()=>{
 const f=await nativeTaskConsequenceGraphicsFixture();let part;try{const actor=f.roster.get(f.actor),root=actor.root,oldRootMeshes=[];root.traverse(mesh=>{if(mesh.isMesh)oldRootMeshes.push({mesh,geometry:mesh.geometry,material:mesh.material,visible:mesh.visible});});assert.equal(f.carries,0);assert.equal(actor.hasBakedCarrying(),false);part=await f.roster.prepareNativeTaskConsequenceProposal(f.support,{getPickTime:f.getPickTime});assert.equal(f.carries,1);assert.equal(f.acquires,1);assert.equal(f.roster.get(f.actor),actor);assert.equal(actor.root,root);assert.equal(f.state.crates.length,0);assert(part.valid());
  const pieces=part.request.options.include.filter(mesh=>mesh._wgWalkAttachmentIndex!==undefined);assert.equal(pieces.length,9);assert(pieces.every(mesh=>!mesh.visible));part.activate();assert(actor.isBakedCarrying());assert(pieces.every(mesh=>mesh.visible));part.rollback();assert(part.valid());assert.equal(actor.isBakedCarrying(),false);assert(pieces.every(mesh=>!mesh.visible));for(const item of oldRootMeshes){assert.equal(item.mesh.geometry,item.geometry);assert.equal(item.mesh.material,item.material);assert.equal(item.mesh.visible,item.visible);}part.activate();const data=f.commit();part.finalize(data);f.flush();assert(actor.isBakedCarrying());assert.equal(f.roster.get(f.actor),actor);assert.equal(f.roster.status().nativePreparing,0);assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('a foreign consequence proof cannot finalize the Carry candidate and cancelling preserves its native action actor',async()=>{
 const f=await nativeTaskConsequenceGraphicsFixture();let part;try{const actor=f.roster.get(f.actor);part=await f.roster.prepareNativeTaskConsequenceProposal(f.support,{getPickTime:f.getPickTime});part.activate();const data=f.commit(),foreign=structuredClone(data);foreign.nativeTaskConsequenceBinding.reference.crateId++;foreign.nativeTaskConsequenceBinding.preparedReference.crateId++;assert.throws(()=>part.validateCommit(foreign),/committed resources/);assert(part.valid());part.rollback();assert(part.cancel());f.flush();assert.equal(f.roster.get(f.actor),actor);assert.equal(actor.isBakedCarrying(),false);assert.equal(f.roster.status().native,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('the prepared Carry flight replaces the nine attached crate pieces with one loose crate in the same scene packet',async()=>{
 const f=await nativeTaskConsequenceGraphicsFixture({idle:true,admitPeer:false});
 const crateRoster=createWebGpuCrateRoster({scene:f.scene,state:f.state,residency:f.residency,assetBank:{
  async acquireCrate(){return {model:new Group(),release(){}};}
 }});
 const admission=createWebGpuPipelineAdmission({scene:f.scene,camera:new PerspectiveCamera(),
  renderer:{backend:{isWebGPUBackend:true},compileAsync:async()=>{}}});
 const coordinator=createChunkPublicationCoordinator({admission});
 let batch,submittedPose=null;
 try{
  const carry=await f.roster.prepareNativeTaskConsequenceProposal(f.support,{getPickTime:f.getPickTime});
  carry.activate();
  const acquired=f.commit();
  projectNativeHarvestConsequence(f.nativeState,f.worker,f.preview,f.planner);
  carry.finalize(acquired);
  f.advance(.05);
  const execution=f.planner.projectNativeDeliveryExecution(f.nativeState,f.worker),{nativeRoute}=execution,h=nativeRoute.routeHandle;
  f.state.elapsed=f.nativeState.elapsed;
  f.state.workers[0]=structuredClone(f.worker);
  f.state.crates=structuredClone(f.nativeState.crates);
  f.roster.sync();

  const event=130,crateId=execution.crateId,w=f.w,actor=f.roster.get(f.actor);
  const ids=[h.session,0,nativeRoute.actorId,0,h.slot,h.generation,nativeRoute.assignmentSequence,0,crateId,0,event,0];
  w.spatial_world_proposal_float_ptr(0);
  new Int32Array(w.memory.buffer,w.spatial_world_proposal_int_ptr(ids.length),ids.length).set(ids);
  assert.equal(w.spatial_world_proposal_stage_resources(25,1,0,ids.length),1);
  const tuple=f.tuple(),[nativeSession,ticket,,effectiveTime]=tuple;
  const boundary={version:1,authorityEpoch:h.authorityEpoch,nativeSession,ticket,effectiveTime};
  const effects=f.session.core.captureNativeWorldProposalResources(boundary);
  const template={kind:'native-task-route-stop-reference',version:1,worldBoundary:boundary,sourceRoute:nativeRoute,
   routes:[{nativeRoute,bodyId:execution.bodyId,state:4,resumeGeneration:h.generation+1}],gates:[],carryFlight:{crateId,raidSpawnSequence:event}};
  const view={get:(x,z)=>f.residency.get(x,z),changedKeys:new Set()};
  const pieces=[];actor.root.traverse(mesh=>{if(Number.isInteger(mesh._wgWalkAttachmentIndex)&&mesh.visible)pieces.push(mesh);});
  assert.equal(pieces.length,9);
  const worker=await f.roster.prepareNativeTerrainStops(view,{stopEffects:effects,boundary,nativeTaskRouteStopTemplate:template,
   prepareBodySupport:(r,p)=>f.terrain.prepareNativeBody(r,p),getPickTime:f.getPickTime,
   getStoppedProjection(){assert(submittedPose);return submittedPose;}});
  const loose=await crateRoster.prepareCarryFlightDrop(view,{template,stopEffects:effects});
  batch=await coordinator.prepareBatch([],{scene:f.scene,dependents:[...worker.parts,loose]});
  batch.capturePresentation(()=>{
   assert(pieces.every(mesh=>!mesh.visible));
   assert.equal(loose.object.visible,true);
   assert.equal(loose.object.parent,f.scene);
   assert.equal(actor.isBakedIdle(),true);
  });
  assert(pieces.every(mesh=>mesh.visible));
  assert.equal(loose.object.parent,null);
  assert.equal(w.spatial_world_proposal_stop_commit_bound(...tuple.slice(0,5),ticket),1);
  const proof=f.planner.nativeTaskRouteStopBinding(template,template,{projection:{
   version:1,routeEffects:effects.routeEffects,gateEffects:effects.gateEffects}});
  assert(proof);
  for(const item of [...worker.parts,loose])item.acceptNativeStopBinding(proof);
  assert(batch.commit());
  assert.equal(f.roster.get(f.actor),actor);
  assert(pieces.every(mesh=>!mesh.visible));
  assert.equal(loose.object.parent,f.scene);
  assert.equal(loose.object.userData.entityId,'crate-'+crateId);
  assert.deepEqual([loose.object.position.x,loose.object.position.z],[execution.x,execution.z]);
  const [entity]=f.state.workers,animal={id:'animal-129',species:'warthog'};
  f.state.raid={id:'raid-test-day',daytime:true,animals:[animal]};
  dropCarriedCrate(f.state,entity);
  f.state.events.push({id:'event-'+event,type:'RaidSpawned',simulationTime:effectiveTime,
   raidFacts:{id:f.state.raid.id,day:f.state.day,daytime:true,elapsed:effectiveTime,actors:[animal]}});
  Object.assign(entity,{status:'fleeing',nativeRouteAdmission:'pending-raid-flight-resources',running:false,gateWaiting:false,
   hits:0,path:null,destinationId:null});
  delete entity.nativeDelivery;
  f.roster.sync();
  crateRoster.sync();
  const age=effectiveTime-f.proposal.startTime;
  submittedPose={x:execution.x,z:execution.z,yaw:execution.yaw,at:effectiveTime,age:Math.fround(age),relativeTime:Math.fround(age),runPhase:execution.runPhase,
   walkPhase:execution.walkPhase,carryPhase:execution.carryPhase,phase:execution.phase,arrived:0};
  actor.preparePick()();
  assert.equal(loose.object.parent,f.scene);
  assert.equal(crateRoster.status().count,1);
  assert.deepEqual(f.errors,[]);
 }finally{batch?.abort();coordinator.dispose();admission.dispose();crateRoster.dispose();f.close();}
});

test('only a prepared Carry leaves its compiled materials resident while a fresh binding is admitted',async()=>{
 const f=await nativeTaskConsequenceGraphicsFixture();let early,ready,next;
 try{
  const actor=f.roster.get(f.actor),options={getPickTime:f.getPickTime};
  const observe=part=>{
   const seen=new Map();
   for(const {material} of part.request.options.materialAlternatives){
    for(const value of [material].flat()){
     if(seen.has(value))continue;
     seen.set(value,0);
     value.addEventListener('dispose',()=>seen.set(value,seen.get(value)+1));
    }
   }
   assert(seen.size>0);
   return seen;
  };
  early=await f.roster.prepareNativeTaskConsequenceProposal(f.support,options);
  const unprepared=observe(early);
  assert.throws(()=>early.markReady(),/Carry frame is unavailable/);
  assert(early.cancel());f.flush();
  assert([...unprepared.values()].every(count=>count===1));

  ready=await f.roster.prepareNativeTaskConsequenceProposal(f.support,options);
  const resident=observe(ready);
  ready.activate();ready.markReady();assert(ready.cancel());f.flush();
  assert([...resident.values()].every(count=>count===0));
  assert.equal(actor.isBakedCarrying(),false);
  assert.equal(ready.valid(),false);
  assert.equal(f.roster.get(f.actor),actor);

  next=await f.roster.prepareNativeTaskConsequenceProposal(f.support,options);
  assert([...observe(next).keys()].every(material=>!resident.has(material)));
  next.activate();next.markReady();next.finalize(f.commit());
  assert.equal(actor.isBakedCarrying(),true);
  assert([...resident.values()].every(count=>count===0));
  f.flush();
  assert([...resident.values()].every(count=>count===1));
  f.state.workers=[];f.roster.sync();f.flush();
  assert([...resident.values()].every(count=>count===1));
  assert.deepEqual(f.errors,[]);
 }finally{next?.cancel();ready?.cancel();early?.cancel();f.close();}
});
