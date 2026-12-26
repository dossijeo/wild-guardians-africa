import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {createNativeGateGpuClock} from '../src/rendering/native-gate-gpu-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {MeshStandardNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {nativeGateCrossingFixture} from './helpers/native-gate-crossings.js';
import {createNativeRouteExecutionFixture} from './helpers/native-route-execution.js';
import {actorAsset} from './helpers/actor-geometry.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createWebGpuWorkerRoster} from '../src/rendering/webgpu-worker-roster.js';
import {createBakedWorkerWalkTexture,createBakedWorkerRunTexture,createBakedWorkerCarryTexture,createBakedWorkerIdleTexture} from '../src/rendering/webgpu-baked-walk.js';
import {prepareWorkerClips} from '../src/rendering/worker-clips.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {createWebGpuAdmittedWall} from '../src/rendering/webgpu-wall-admission.js';
import {gateMeshPrototype} from './helpers/gate-mesh-source.js';

async function fixture({nativeMotion={},withRunning=false,initialRunning=false,profile:requestedProfile=null,carrying=false,withCarry=false,withIdle=false,gateHolds=false}={}){
 const f=gateHolds?nativeGateCrossingFixture(gateHolds==='initial'?{}:{materials:['zarzas','empalizada'],positions:[-3,3]}):createNativeRouteExecutionFixture(),scene=new THREE.Scene(),ground=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),residency=createWebGpuTerrainResidency({scene,material:ground}),chunks=[];f.state.workers=f.state.workers.slice(0,1);const entity=f.state.workers[0];if(requestedProfile){entity.profile=requestedProfile;if(!gateHolds)f.bridge.resetFromState(f.state);}entity.running=initialRunning;entity.walkPhase=entity.runPhase=entity.carryPhase=0;if(carrying){entity.status='carrying';entity.crateId='crate-900020';f.state.crates=[{id:entity.crateId,carrierId:entity.id,delivered:false}];}
 for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){f.session.core.selectChunk(x,z);residency.replace(f.session.core.chunkPayload(),1,'native-roster');chunks.push({cx:x,cz:z,revision:1});}
 const terrain=createConfirmedTerrainSupport({residency}),manifest={epoch:'native-roster',chunks},handle=gateHolds?(()=>{const request=f.route({origin:gateHolds==='initial'?[.05,-1.4]:[.05,-9],points:[gateHolds==='initial'?[.05,6]:[.05,9]],facts:{...nativeMotion,...(carrying?{carrying:true}:{})}}),result=f.admit(request);assert.equal(result.status,'admitted');return result.routeHandle;})():f.worker(1,f.point(-6,0),f.point(6,0),{...nativeMotion,...(carrying?{carrying:true}:{})}),packet=f.bridge.captureNativeRoutePresentation(handle),support=terrain.prepareNativeRoute(packet,{terrainManifest:manifest}),profile=entity.profile,meta=JSON.parse(await readFile(`public/content/gpu-worker-walk/${profile}/walking.json`)),bytes=await readFile(`public/content/gpu-worker-walk/${profile}/walking.bin`),bake=createBakedWorkerWalkTexture(meta,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),asset=await actorAsset(meta.source),library=JSON.parse(await readFile('public/content/worker-actions.json'))[profile],retired=[],errors=[],registry=createWebGpuResourceRegistry();let hold=false,pending=null,acquires=0,releases=0,pickTime=packet.startTime;
 entity.x=packet.rows[1];entity.z=packet.rows[2];if(gateHolds==='initial')entity.gateWaiting=true;
 const idleMeta=withIdle?JSON.parse(await readFile(`public/content/gpu-worker-idle/${profile}/walking.json`)):null,idleBytes=withIdle?await readFile(`public/content/gpu-worker-idle/${profile}/walking.bin`):null,idleBake=withIdle?createBakedWorkerIdleTexture(idleMeta,idleBytes.buffer.slice(idleBytes.byteOffset,idleBytes.byteOffset+idleBytes.byteLength)):null;
 const runMeta=withRunning?JSON.parse(await readFile(`public/content/gpu-worker-run/${profile}/walking.json`)):null,runBytes=withRunning?await readFile(`public/content/gpu-worker-run/${profile}/walking.bin`):null,runBake=withRunning?createBakedWorkerRunTexture(runMeta,runBytes.buffer.slice(runBytes.byteOffset,runBytes.byteOffset+runBytes.byteLength)):null;
 const carryMeta=withCarry?JSON.parse(await readFile(`public/content/gpu-worker-carry/${profile}/walking.json`)):null,carryBytes=withCarry?await readFile(`public/content/gpu-worker-carry/${profile}/walking.bin`):null,carryBake=withCarry?createBakedWorkerCarryTexture(carryMeta,carryBytes.buffer.slice(carryBytes.byteOffset,carryBytes.byteOffset+carryBytes.byteLength)):null;
 const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:material=>new MeshStandardNodeMaterial({color:material.color})}},admission={prepare:async()=>{},deferRelease(_root,release){retired.push(release);},prepareAndPublish(root,options,publish){if(hold){return new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('Cancelled','AbortError'));options.signal?.addEventListener('abort',abort,{once:true});pending={root,options,finish(){options.signal?.removeEventListener('abort',abort);try{publish();resolve();}catch(error){reject(error);}}};});}publish();return Promise.resolve();}},bank={async acquire(){acquires++;const model=clone(asset.scene);return {model,clips:prepareWorkerClips(asset.animations),library,release(){releases++;const skeletons=new Set();model.traverse(node=>{if(node.isSkinnedMesh)skeletons.add(node.skeleton);});for(const skeleton of skeletons)skeleton.dispose();}};},dispose(){}},roster=createWebGpuWorkerRoster({scene,residency,state:f.state,renderer,assetBank:bank,bakedWalkBank:{get:async()=>bake},bakedIdleBank:idleBake?{get:async()=>idleBake}:null,bakedRunBank:runBake?{get:async()=>runBake}:null,bakedCarryBank:carryBake?{get:async()=>carryBake}:null,pipelineAdmission:admission,resourceRegistry:registry,onError:error=>errors.push(error),onBakedWalkError:(_profile,error)=>errors.push(error)});
 admission.prepareManyAndPublish=(requests,publish)=>admission.prepareAndPublish(requests[0].object,{...requests[0].options,requests},publish);
 const gateOwners=new Map(),gateTemplates=[];
 for(const gate of f.gates??[]){const prototype=gateMeshPrototype(gate.material);prototype.material.dispose();prototype.material=new MeshStandardNodeMaterial({side:THREE.DoubleSide});gateTemplates.push(prototype);const owner=createWebGpuAdmittedWall({prototypes:{[gate.material+'_puerta']:prototype},entity:{...gate,hp:1,maxHp:1},elapsed:10,pipelineAdmission:admission});owner.group.position.set(gate.x,f.session.core.surface(gate.x,gate.z)+.025,gate.z);owner.group.rotation.y=gate.yaw??0;scene.add(owner.group);gateOwners.set(gate.id,owner);}
 const prepareGateParticipants=({packet,motion,getPickTime,signal})=>{const result=[];try{for(const gate of packet.gates)result.push(gateOwners.get(gate.entityId).prepareNativeGate({presentation:gate,motion,getPickTime,signal}));return result;}catch(error){for(const participant of result)participant.cancel();throw error;}};
 roster.sync();
 return {...f,scene,gateOwners,prepareGateParticipants,admission,runBake,bake,carryBake,idleBake,entity,residency,terrain,manifest,handle,packet,support,roster,registry,retired,errors,renderer,get acquires(){return acquires;},get releases(){return releases;},get pending(){return pending;},set hold(value){hold=value;},set pickTime(value){pickTime=value;},getPickTime:()=>pickTime,flush(){for(const release of retired.splice(0))release();},async start(){return roster.prepareNativeRoute(entity.id,support,{getPickTime:()=>pickTime,prepareGateParticipants});},next(motion={}){assert.equal(f.bridge.beginNativeRouteExecution().status,'started');assert.equal(f.advance(10.4).status,'advanced');const origin=f.bridge.sampleNativeRoute(handle,10.4);const nextHandle=f.worker(1,origin,f.point(-6,0),motion);const nextPacket=f.bridge.captureNativeRoutePresentation(nextHandle),nextSupport=terrain.prepareNativeRoute(nextPacket,{terrainManifest:manifest});assert(nextSupport);return {handle:nextHandle,packet:nextPacket,support:nextSupport};},close(){roster.dispose();for(const owner of gateOwners.values())owner.dispose();for(const release of retired.splice(0))release();terrain.dispose();residency.dispose();ground.dispose();bake.dispose();runBake?.dispose();carryBake?.dispose();idleBake?.dispose();registry.dispose();for(const template of gateTemplates)template.material.dispose();f.session.dispose();}};
}
function geometry(root){const result=[];root.traverse(node=>{if(node.isMesh&&!node.userData.wgCpuPickProxy)result.push({mesh:node,geometry:node.geometry,index:node.geometry.index,position:node.geometry.attributes.position});});return result;}
function sameGeometry(before){for(const item of before){assert.equal(item.mesh.geometry,item.geometry);assert.equal(item.geometry.index,item.index);assert.equal(item.geometry.attributes.position,item.position);}}

test('ordinary worker roster prepares a native graph on its existing rig and reuses an unchanged assignment',async()=>{
 const f=await fixture();try{const first=await f.start(),actor=f.roster.get(f.entity.id),root=actor.root,meshes=geometry(root),materials=meshes.map(item=>item.mesh.material),resources=f.registry.status().owned.length,anchor=root.position.clone();assert.equal(first.reused,undefined);assert.equal(f.roster.status().native,1);assert.equal(f.acquires,1);f.entity.x+=.1;f.entity.walkPhase+=1;f.roster.sync();assert(root.position.equals(anchor));const again=await f.start();assert.equal(again.reused,true);assert.equal(f.registry.status().owned.length,resources);assert.equal(f.roster.get(f.entity.id),actor);sameGeometry(meshes);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert.deepEqual(f.errors,[]);}finally{f.close();}
});

async function prepareStop(f){
 assert.equal(f.bridge.beginNativeRouteExecution().status,'started');const at=f.service.read(f.gates[0].id).at+.3;assert.equal(f.advance(at).status,'advanced');f.bridge.commitNativeCausalClock();f.pickTime=at;
 const p=f.point(.05,5),ptr=f.w.spatial_world_proposal_float_ptr(6);new Float32Array(f.w.memory.buffer,ptr,6).set([p.x,p.z,.15,.15,0,0]);assert.equal(f.w.spatial_world_proposal_stage(2,0,6,0),1);assert.equal(f.w.nav_intent_barrier_proposal_ticket(),1);const ticket=Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_intent_barrier_proposal_ticket_ptr(),6)),count=f.w.nav_intent_world_proposal_route_effects(...ticket.slice(0,2)),rows=Float64Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_intent_world_proposal_route_effects_ptr(),count*26)),gateCount=f.w.nav_intent_world_proposal_gate_effects(...ticket.slice(0,2)),gateRows=Float64Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_intent_world_proposal_gate_effects_ptr(),gateCount*3)),boundary={version:1,authorityEpoch:f.packet.nativeRoute.routeHandle.authorityEpoch,nativeSession:ticket[0],ticket:ticket[1],effectiveTime:ticket[3]},stopEffects={version:1,phase:'proposal',...boundary,retainsNativeAssignments:false,routeEffects:{version:1,rowWidth:26,rows},gateEffects:{version:1,rowWidth:3,rows:gateRows}};
 assert.equal(count,1);assert.equal(rows[5],4);const view={changedKeys:new Set(),get:(x,z)=>f.residency.get(x,z)},projected=await f.roster.prepareNativeTerrainStops(view,{stopEffects,boundary,prepareBodySupport:(ref,pose)=>f.terrain.prepareNativeBody(ref,pose),getPickTime:f.getPickTime}),signal=new AbortController().signal,parts=[...projected.parts];
 for(const gate of projected.gates){const owner=f.gateOwners.get(gate.entityId),participant=owner.prepareNativeGate({presentation:gate,motion:createNativeGateGpuClock(gate),getPickTime:f.getPickTime,signal});parts.push(participant.chunkParticipant());}
 return {parts,ticket,boundary,stopEffects};
}

test('a projected stop prepares the original worker and fixed gate without changing their live materials or texture',async()=>{
 const f=await fixture({gateHolds:'initial',withIdle:true});try{const assignment=await f.start(),actor=f.roster.get(f.entity.id),before=geometry(actor.root),materials=before.map(item=>item.mesh.material),anchor=actor.root.position.clone(),owned=f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion'),{parts,ticket}=await prepareStop(f);assert.equal(parts.length,2);assert.equal(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion').length,1);assert.deepEqual(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion'),owned);
  let record=()=>{assert.notDeepEqual(before.map(item=>item.mesh.material),materials);assert.equal(f.roster.nativeRouteCurrent(f.entity.id,assignment.nativeRoute),true);};for(const part of parts){const next=record;record=()=>part.capturePresentation(next);}record();assert.deepEqual(before.map(item=>item.mesh.material),materials);assert(actor.root.position.equals(anchor));assert.equal(f.bridge.nativeSuspendedGateRoute(assignment.nativeRoute.actorId),null);
  assert.equal(f.w.spatial_world_proposal_commit(...ticket.slice(0,5)),1);for(const part of parts)part.activate();for(const part of parts)part.attach();const releases=parts.map(part=>part.finalize());assert(parts.every(part=>part.valid()));for(const result of releases)result.retire();for(const result of releases)result.notify();sameGeometry(before);assert(actor.root.position.equals(anchor));assert.equal(f.roster.nativeRouteCurrent(f.entity.id,assignment.nativeRoute),false);assert.equal(f.roster.releaseNativeRoute(f.entity.id,assignment.nativeRoute),false);assert.equal(f.roster.status().native,1);assert.equal(f.roster.nativeRouteLease().end,Number.MAX_SAFE_INTEGER);assert.equal(f.acquires,1);f.flush();assert.equal(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion').length,1);const restore=actor.preparePick();restore();assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

test('rolling back a stopped worker restores its exact old binding, selected variant and shared data owner',async()=>{
 const f=await fixture({gateHolds:'initial',withIdle:true});try{const assignment=await f.start(),actor=f.roster.get(f.entity.id),before=geometry(actor.root),materials=before.map(item=>item.mesh.material),{parts}=await prepareStop(f);for(const part of parts)part.activate();parts[0].attach();assert.equal(f.roster.nativeRouteCurrent(f.entity.id,assignment.nativeRoute),false);parts[0].rollback();for(const part of parts.reverse())part.cancel();f.flush();assert.deepEqual(before.map(item=>item.mesh.material),materials);assert.equal(f.roster.nativeRouteCurrent(f.entity.id,assignment.nativeRoute),true);assert.equal(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion').length,1);assert.equal(f.bridge.nativeSuspendedGateRoute(assignment.nativeRoute.actorId),null);const restore=actor.preparePick();restore();assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

for(const mode of ['cancel','adopt','refresh'])test(`the pinned original worker ${mode==='refresh'?'refreshes':mode+'s'} its exact native resume without replacing its rig`,async()=>{
 const cancel=mode==='cancel';
 const f=await fixture({gateHolds:'initial',withIdle:true});let part;
 try{await f.start();const actor=f.roster.get(f.entity.id),before=geometry(actor.root),anchor=actor.root.position.clone(),stop=await prepareStop(f);assert.equal(f.w.spatial_world_proposal_commit(...stop.ticket.slice(0,5)),1);const count=f.w.spatial_world_proposal_result_count();assert.equal(count,1);const barrier=new Int32Array(f.w.memory.buffer,f.w.spatial_world_proposal_result_ptr(),count)[0];for(const p of stop.parts)p.activate();for(const p of stop.parts)p.attach();const finished=stop.parts.map(p=>p.finalize());for(const value of finished)value.retire();for(const value of finished)value.notify();f.flush();assert.equal(f.bridge.commitNativeCausalClock().status,'committed');f.w.spatial_world_proposal_float_ptr(0);const ip=f.w.spatial_world_proposal_int_ptr(1);new Int32Array(f.w.memory.buffer,ip,1)[0]=barrier;assert.equal(f.w.spatial_world_proposal_stage(2,1,0,1),1);assert.equal(f.w.nav_intent_barrier_proposal_ticket(),1);const remove=Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_intent_barrier_proposal_ticket_ptr(),6));assert.equal(f.w.spatial_world_proposal_commit(...remove.slice(0,5)),1);f.bridge.commitNativeCausalClock();
  const source=f.bridge.nativeSuspendedGateRoute(f.packet.nativeRoute.actorId);let proposed=f.bridge.prepareNativeGateResumeProposal(source.resumeHandle);assert.equal(proposed.status,'proposed');const support=f.terrain.prepareNativeResumeProposal(proposed.proposal,{terrainManifest:f.manifest});assert(support?.valid());const materials=before.map(item=>item.mesh.material),owned=f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion');part=await f.roster.prepareNativeResumeProposal(support,{getPickTime:f.getPickTime});assert(part.valid());assert.deepEqual(before.map(item=>item.mesh.material),materials);assert.equal(f.bridge.nativeRouteTiming(proposed.proposal.expectedRouteHandle),null);assert.equal(f.roster.status().nativePreparing,1);part.activate();assert(part.valid());assert(actor.root.position.equals(anchor));sameGeometry(before);
  if(mode==='refresh'){
   const hook=installRemoteClockBindings({backend:{get(){return {};},updateBinding(){}}},{registerClockBinding(){throw Error('Uncompiled binding');}});
   try{const resources=f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion');part.rollback();assert.deepEqual(before.map(item=>item.mesh.material),materials);assert.equal(f.advance(proposed.proposal.startTime+.5).status,'advanced');f.bridge.commitNativeCausalClock();proposed=f.bridge.revalidateNativeGateResumeProposal(proposed.proposal.ticket);assert.equal(proposed.status,'revalidated');f.pickTime=proposed.proposal.startTime;const nextSupport=f.terrain.prepareNativeResumeProposal(proposed.proposal,{terrainManifest:f.manifest});assert(part.retarget(nextSupport,{retagClock:hook.retagNativeResume}));assert(part.valid());assert.deepEqual(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion'),resources);assert.equal(f.bridge.nativeRouteTiming(proposed.proposal.expectedRouteHandle),null);part.activate();assert(part.valid());sameGeometry(before);}finally{hook.dispose();}
  }
  if(cancel){part.cancel();f.bridge.cancelNativeGateResumeProposal(proposed.proposal.ticket);f.flush();assert.deepEqual(before.map(item=>item.mesh.material),materials);assert(f.bridge.nativeSuspendedGateRoute(f.packet.nativeRoute.actorId));assert.deepEqual(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion'),owned);return;}
  assert.equal(f.w.nav_intent_barrier_proposal_ticket(),1);const tuple=Array.from(new Float64Array(f.w.memory.buffer,f.w.nav_intent_barrier_proposal_ticket_ptr(),6));assert.equal(f.w.nav_gate_resume_proposal_commit(...tuple.slice(0,5)),1);assert.equal(f.bridge.beginNativeRouteExecution().status,'started');const presentation=f.bridge.captureNativeRoutePresentation(proposed.proposal.expectedRouteHandle),data={worldBoundary:proposed.proposal.worldBoundary,resources:{version:1,kind:13,phase:'committed',worldBoundary:proposed.proposal.worldBoundary,presentation}};assert.throws(()=>part.validateCommit({...data,resources:{...data.resources,presentation:{...presentation,nativeRoute:{...presentation.nativeRoute,assignmentSequence:proposed.proposal.sourceControlSequence}}}}),/committed resources|native gate presentation/);part.validateCommit(data);part.finalize(data);f.flush();assert.equal(f.roster.status().nativePreparing,0);assert.equal(f.roster.nativeRouteCurrent(f.entity.id,presentation.nativeRoute),true);assert.equal(f.roster.releaseNativeRoute(f.entity.id,f.packet.nativeRoute),false);assert.equal(f.registry.status().owned.filter(item=>item.namespace==='native-gpu-motion').length,1);assert.equal(f.acquires,1);sameGeometry(before);const restore=actor.preparePick();restore();assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('terrain retention keeps the original native rig and rejects changes to its full route support',async()=>{
 const f=await fixture();try{const assignment=await f.start(),actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),owned=f.registry.status().owned.length,parts=f.roster.prepareNativeTerrainRetention({changedKeys:new Set(['1,1'])});assert.equal(parts.length,1);assert.equal(parts[0].object,actor.root);assert.equal(parts[0].valid(),true);assert.throws(()=>f.roster.prepareNativeTerrainRetention({changedKeys:new Set(['0,0'])}),/route support/);parts[0].activate();parts[0].attach();const finished=parts[0].finalize();finished.retire();finished.notify();assert.equal(f.roster.status().native,1);sameGeometry(meshes);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert.equal(f.registry.status().owned.length,owned);assert.equal(f.acquires,1);const pending=f.roster.prepareNativeTerrainRetention({changedKeys:new Set()});assert.equal(f.roster.releaseNativeRoute(f.entity.id,assignment.nativeRoute),true);assert.equal(pending[0].valid(),false);pending[0].cancel();}finally{f.close();}
});

test('a native suffix replaces materials atomically while retaining rig, meshes, geometry and the original CPU anchor',async()=>{
 const f=await fixture();try{await f.start();const actor=f.roster.get(f.entity.id),root=actor.root,anchor=root.position.clone(),meshes=geometry(root),materials=meshes.map(item=>item.mesh.material),old=await f.start();f.pickTime=10.2;const restore=actor.preparePick();restore();const next=f.next();f.pickTime=next.packet.startTime+.1;f.hold=true;const preparing=f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});while(!f.pending)await new Promise(resolve=>setImmediate(resolve));assert.equal(f.roster.status().nativePreparing,1);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert(root.position.equals(anchor));assert(f.pending.options.materialAlternatives.length);f.pending.finish();await preparing;assert.equal(f.roster.status().nativePreparing,0);assert.equal(f.roster.get(f.entity.id),actor);assert(root.position.equals(anchor));sameGeometry(meshes);assert.notDeepEqual(meshes.map(item=>item.mesh.material),materials);assert.equal(f.roster.releaseNativeRoute(f.entity.id,old.nativeRoute),false);assert.equal(f.acquires,1);const restoreNext=actor.preparePick();restoreNext();assert.deepEqual(f.errors,[]);}finally{f.close();}
});

test('cancelled native preparation retains the previous actor and retires only the unused alternatives after its fence',async()=>{
 const f=await fixture();try{await f.start();const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),next=f.next(),controller=new AbortController();f.hold=true;const preparing=f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime,signal:controller.signal});while(!f.pending)await new Promise(resolve=>setImmediate(resolve));controller.abort();await assert.rejects(preparing,{name:'AbortError'});assert.equal(f.roster.status().native,1);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert(f.retired.length>0);f.flush();assert.deepEqual(meshes.map(item=>item.mesh.material),materials);sameGeometry(meshes);}finally{f.close();}
});

test('root changes during preparation reject publication and preserve the old material owner',async()=>{
 const f=await fixture();try{await f.start();const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),next=f.next();f.hold=true;const preparing=f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});while(!f.pending)await new Promise(resolve=>setImmediate(resolve));actor.root.rotation.y+=.1;f.pending.finish();await assert.rejects(preparing,{name:'AbortError'});assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert.equal(f.roster.status().native,1);}finally{f.close();}
});

test('native release reconciles the confirmed endpoint once and keeps retired resources alive until the existing fence',async()=>{
 const f=await fixture();try{const admitted=await f.start(),actor=f.roster.get(f.entity.id),root=actor.root,start=root.position.clone(),owned=f.registry.status().owned.length;f.entity.x+=1;f.roster.sync();assert(root.position.equals(start));assert.equal(f.roster.releaseNativeRoute(f.entity.id,admitted.nativeRoute),true);assert.equal(root.position.x,f.entity.x);assert.equal(f.roster.status().native,0);assert.equal(f.registry.status().owned.length,owned);f.flush();assert(f.registry.status().owned.length<owned);assert.equal(f.roster.releaseNativeRoute(f.entity.id,admitted.nativeRoute),false);}finally{f.close();}
});

test('replacement shader bindings contain the new native clock and exclude CPU picking proxies',async()=>{
 const f=await fixture();try{await f.start();const actor=f.roster.get(f.entity.id);f.pickTime=10.2;const restore=actor.preparePick();restore();const next=f.next();f.pickTime=next.packet.startTime+.1;await f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});let mesh;actor.root.traverse(node=>{if(node.isMesh&&node.visible&&node._wgWalkDuration!==undefined&&!mesh)mesh=node;});assert(mesh);const gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new THREE.PerspectiveCamera();builder.build();const refs=[];for(const group of builder.getBindings())for(const binding of group.bindings??[])for(const uniform of binding.uniforms??[]){const value=uniform.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')];if(value?.nativeRoute)refs.push(value.nativeRoute);}assert(refs.length>0);for(const ref of refs)assert.deepEqual(ref,next.packet.nativeRoute);assert.doesNotMatch(builder.vertexShader,/NaN/);}finally{f.close();}
});


test('reuse cannot bypass cancellation, caller validity or immutable assignment data',async()=>{
 const f=await fixture();try{await f.start();const controller=new AbortController();controller.abort();
 await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,f.support,{getPickTime:f.getPickTime,signal:controller.signal}),/unavailable/);
 await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,f.support,{getPickTime:f.getPickTime,isCurrent:()=>false}),/unavailable/);
 const rows=f.packet.rows.slice();rows[4]+=.1;const changed={...f.support,presentation:{...f.packet,rows}};
 await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,changed,{getPickTime:f.getPickTime}),/without a new identity/);assert.equal(f.roster.status().native,1);assert.equal(f.acquires,1);
 }finally{f.close();}
});

test('a stale gate in a prepared native cohort leaves the actor and both original walls unchanged',async()=>{
 const f=await fixture({gateHolds:true,withIdle:true});let pending;
 try{
  f.admission.prepareManyAndPublish=(requests,publish)=>new Promise((resolve,reject)=>{pending={requests,finish(){try{publish();resolve();}catch(error){reject(error);}}};});
  const preparing=f.start();while(!pending)await new Promise(resolve=>setImmediate(resolve));assert.equal(pending.requests.length,3);
  const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),owners=[...f.gateOwners.values()],walls=owners.map(owner=>owner.parts[0].mesh.material);
  owners[1].group.position.x+=1;pending.finish();await assert.rejects(preparing,{name:'AbortError'});
  assert.equal(f.roster.status().native,0);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert.deepEqual(owners.map(owner=>owner.parts[0].mesh.material),walls);assert(owners.every(owner=>owner.nativeGateLease===null));f.flush();
 }finally{f.close();}
});

test('a gate activation failure rolls back earlier gates before the native actor is published',async()=>{
 const f=await fixture({gateHolds:true,withIdle:true});try{
  const original=f.prepareGateParticipants;
  await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,f.support,{getPickTime:f.getPickTime,prepareGateParticipants(options){const participants=original(options);participants[1].activate=()=>{throw Error('gate activation failed');};return participants;}}),/gate activation failed/);
  assert.equal(f.roster.status().native,0);assert([...f.gateOwners.values()].every(owner=>owner.nativeGateLease===null));f.flush();
  // The failed cohort relinquishes its slots, so the same real resources can
  // subsequently be admitted through the normal shared operation.
  await f.start();assert.equal(f.roster.status().native,1);assert([...f.gateOwners.values()].every(owner=>owner.nativeGateLease!==null));
 }finally{f.close();}
});

test('reusing an assignment rejects a changed native gate curve under the same route reference',async()=>{
 const f=await fixture({gateHolds:'initial',withIdle:true});try{
  await f.start();const gate=f.packet.gates[0],rows=gate.rows.slice();rows[1]=.1;
  await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,{...f.support,presentation:{...f.packet,gates:[{...gate,rows}]}},{getPickTime:f.getPickTime,prepareGateParticipants:f.prepareGateParticipants}),/without a new identity/);
  assert.equal(f.roster.status().native,1);assert([...f.gateOwners.values()].every(owner=>owner.nativeGateLease!==null));
 }finally{f.close();}
});

test('missing running or idle resources reject the complete native assignment before publication',async()=>{
 const f=await fixture();try{for(const column of [14,15]){const rows=f.packet.rows.slice();rows[column]=column===14?1:0;const unsupported={...f.support,presentation:{...f.packet,rows}};
 await assert.rejects(f.roster.prepareNativeRoute(f.entity.id,unsupported,{getPickTime:f.getPickTime}),/idle resource unavailable|running resource unavailable/);assert.equal(f.roster.status().native,0);}
 }finally{f.close();}
});


function buildNativeShader(f,actor){let mesh;actor.root.traverse(node=>{if(node.isMesh&&node.visible&&node._wgWalkDuration!==undefined&&!mesh)mesh=node;});assert(mesh);const gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new THREE.PerspectiveCamera();builder.build();return builder;}
function pickPositions(actor){const restore=actor.preparePick(),result=[];try{actor.root.traverse(node=>{if(node.isMesh&&node.visible&&node.userData.wgCpuPickProxy)result.push(...node.geometry.attributes.position.array);});return result;}finally{restore();}}

test('one native assignment changes Run to Walk in its GPU graph without replacing meshes or updating the CPU rig',async()=>{
 const f=await fixture({nativeMotion:{urgent:true,runRemaining:1},withRunning:true});try{
 const cut=Array.from({length:f.packet.rows.length/16},(_,i)=>i*16).find(i=>i>0&&f.packet.rows[i+14]===0&&f.packet.rows[i-2]===1);assert.notEqual(cut,undefined);const at=f.packet.rows[cut];
 await f.start();const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),anchor=actor.root.position.clone(),materials=meshes.map(item=>item.mesh.material),pose=[];actor.root.traverse(node=>{if(node.isBone)pose.push(...node.matrix.toArray());});
 f.pickTime=at-.1;const running=pickPositions(actor);f.entity.running=false;f.entity.walkPhase+=2;f.roster.sync();f.pickTime=at+.1;const walking=pickPositions(actor);assert(running.length>0);assert.equal(running.length,walking.length);assert.notDeepEqual(running,walking);
 assert(actor.root.position.equals(anchor));sameGeometry(meshes);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);const after=[];actor.root.traverse(node=>{if(node.isBone)after.push(...node.matrix.toArray());});assert.deepEqual(after,pose);
 const builder=buildNativeShader(f,actor),textures=builder.getBindings().flatMap(group=>group.bindings??[]).map(binding=>binding.texture).filter(Boolean);assert(textures.includes(f.bake.texture));assert(textures.includes(f.runBake.texture));assert.doesNotMatch(builder.vertexShader,/NaN/);assert.match(builder.vertexShader,/if \(/);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

test('native locomotion reuses an already running presentation as its static mesh owner',async()=>{
 const f=await fixture({nativeMotion:{urgent:true,runRemaining:1},withRunning:true,initialRunning:true});try{await f.start();const actor=f.roster.get(f.entity.id);assert.equal(actor.isBakedRunning(),true);const meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material);f.entity.running=false;f.roster.sync();assert.equal(actor.isBakedRunning(),true);sameGeometry(meshes);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert(buildNativeShader(f,actor).vertexShader.length>100);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


test('native Run/Walk uses compatible original matrices for every supported worker profile',async()=>{
 for(const profile of ['youngMale','youngFemale','olderMale','olderFemale']){
  const f=await fixture({profile,nativeMotion:{urgent:true,runRemaining:1},withRunning:true});try{await f.start();const actor=f.roster.get(f.entity.id);assert.equal(f.roster.status().native,1);const builder=buildNativeShader(f,actor),textures=builder.getBindings().flatMap(group=>group.bindings??[]).map(binding=>binding.texture);assert(textures.includes(f.bake.texture),profile);assert(textures.includes(f.runBake.texture),profile);assert.deepEqual(f.errors,[]);}finally{f.close();}
 }
});


function crateMeshes(root){const result=[];root.traverse(node=>{if(node.isMesh&&node._wgWalkAttachmentIndex!==undefined&&!node.userData.wgCpuPickProxy)result.push(node);});return result;}
async function pendingAfter(f,before=null){const deadline=performance.now()+5000;while((!f.pending||f.pending===before)&&performance.now()<deadline)await new Promise(resolve=>setImmediate(resolve));assert(f.pending&&f.pending!==before,'a bounded native material preparation must arrive');return f.pending;}

test('native Carry prepares the original nine crate attachments under the same worker route clock',async()=>{
 const f=await fixture({carrying:true,withCarry:true});try{const result=await f.start(),actor=f.roster.get(f.entity.id),attachments=crateMeshes(actor.root);assert.equal(f.packet.motionFlags&8,8);assert.equal(attachments.length,9);assert(attachments.every(mesh=>mesh.visible));assert.equal(actor.isBakedCarrying(),true);assert.equal(f.acquires,1);const anchor=actor.root.position.clone(),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material);
 f.pickTime=f.packet.startTime+.6;const restore=actor.preparePick();restore();f.entity.x+=.1;f.entity.carryPhase+=2;f.roster.sync();assert(actor.root.position.equals(anchor));sameGeometry(meshes);assert.deepEqual(meshes.map(item=>item.mesh.material),materials);
 const visible=attachments[0],gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;const builder=gpu.backend.createNodeBuilder(visible,gpu);builder.scene=f.scene;builder.camera=new THREE.PerspectiveCamera();builder.build();const refs=[];for(const group of builder.getBindings())for(const binding of group.bindings??[])for(const uniform of binding.uniforms??[]){const ref=uniform.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')]?.nativeRoute;if(ref)refs.push(ref);}assert(refs.length>0);assert(refs.every(ref=>JSON.stringify(ref)===JSON.stringify(result.nativeRoute)));assert.match(builder.vertexShader,/textureLoad/);assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});

test('Walk to Carry prepares hidden attachments and publishes their native materials and visibility atomically',async()=>{
 const f=await fixture({withCarry:true});try{await f.start();const actor=f.roster.get(f.entity.id),root=actor.root,meshes=geometry(root),materials=meshes.map(item=>item.mesh.material),anchor=root.position.clone();f.entity.status='carrying';f.entity.crateId='crate-900020';f.state.crates=[{id:f.entity.crateId,carrierId:f.entity.id,delivered:false}];f.roster.sync();const next=f.next({carrying:true});f.hold=true;const preparing=f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});const resources=await pendingAfter(f);assert.equal(crateMeshes(root).length,9);assert(crateMeshes(root).every(mesh=>!mesh.visible));assert.deepEqual(meshes.map(item=>item.mesh.material),materials);resources.finish();const native=await pendingAfter(f,resources);assert(crateMeshes(root).every(mesh=>!mesh.visible));assert.deepEqual(meshes.map(item=>item.mesh.material),materials);native.finish();await preparing;assert(crateMeshes(root).every(mesh=>mesh.visible));assert.equal(actor.isBakedCarrying(),true);assert.equal(actor.isBakedWalking(),false);assert(root.position.equals(anchor));sameGeometry(meshes);assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


test('an observed incapacitated worker follows the slower Home flight after getting up',async()=>{
 const f=await fixture({nativeMotion:{flight:true,slow:true,incapacitated:true},withRunning:true,withIdle:true});
 try{
  assert.equal(f.packet.motionFlags,38);
  assert(Math.abs(f.packet.rows[15]-.84)<1e-12);
  Object.assign(f.entity,{status:'incapacitated',incapacitated:true,hits:2,running:true,fallRemaining:0});
  f.roster.sync();
  const observe=()=>f.roster.prepareObservedWorker({route:f.packet},new AbortController().signal,
   {...f.entity},f.getPickTime,{prepareTerrain:(_program,_signal,ready)=>ready()?f.support:{valid:()=>false}},
   {observedGateReadiness:()=>()=>true,prepareNativeRouteGates:()=>[]});
  assert(!(await observe()).valid());
  f.entity.nativeRouteAdmission='native-home';
  f.entity.hits=1;
  assert(!(await observe()).valid());
  f.entity.hits=2;
  f.entity.recoveryExitRemaining=.1;
  assert(!(await observe()).valid());
  f.entity.recoveryExitRemaining=0;
  await assert.rejects(f.start(),/Native worker preparation unavailable/);
  const view=await observe();
  assert(view.valid());
  assert(f.roster.nativeRouteCurrent(f.entity.id,f.packet.nativeRoute));
  assert.deepEqual(f.errors,[]);
  view.dispose();
  assert(!view.valid());
 }finally{f.close();}
});

test('a live return route can overtake a late crate material after delivery',async()=>{
 const f=await fixture({withCarry:true});
 try{
  for(let i=0;i<200&&!f.roster.get(f.entity.id)?.hasBakedWalking();i++)await new Promise(r=>setImmediate(r));
  const actor=f.roster.get(f.entity.id);
  assert(actor.hasBakedWalking());
  f.hold=true;
  f.entity.status='carrying';f.entity.crateId='crate-900020';
  f.state.crates=[{id:f.entity.crateId,carrierId:f.entity.id,delivered:false}];
  f.roster.sync();
  const carry=await pendingAfter(f);
  f.entity.status='returning';f.entity.crateId=null;f.state.crates=[];
  f.roster.sync();f.hold=false;
  const result=f.roster.prepareObservedWorker({route:f.packet},new AbortController().signal,
   {...f.entity},f.getPickTime,{prepareTerrain:()=>f.support},
   {observedGateReadiness:()=>()=>true,prepareNativeRouteGates:()=>[]});
  const settled=Promise.allSettled([result]);
  await new Promise(r=>setImmediate(r));
  carry.finish();
  await settled;
  const view=await result;
  assert(view.valid());
  assert.equal(f.roster.get(f.entity.id),actor);
  assert(actor.isBakedWalking());
  assert.deepEqual(f.errors,[]);
  view.dispose();
 }finally{f.close();}
});

test('Carry to Walk retires GPU and original crate geometry visibility without replacing the worker rig',async()=>{
 const f=await fixture({carrying:true,withCarry:true});try{await f.start();const actor=f.roster.get(f.entity.id),root=actor.root,meshes=geometry(root),anchor=root.position.clone();f.entity.status='walking';f.entity.crateId=null;f.state.crates[0].carrierId=null;f.roster.sync();const next=f.next();await f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});assert.equal(actor.isBakedWalking(),true);assert.equal(actor.isBakedCarrying(),false);assert(crateMeshes(root).every(mesh=>!mesh.visible));const originalCrates=[];root.traverse(node=>{if(f.carryBake.meta.attachments.some(item=>item.name===node.name))originalCrates.push(node);});assert.equal(originalCrates.length,9);assert(originalCrates.every(mesh=>!mesh.visible));assert(root.position.equals(anchor));sameGeometry(meshes);assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


test('carry ownership changing during native material preparation rejects publication and preserves the prior graph',async()=>{
 const f=await fixture({carrying:true,withCarry:true});try{await f.start();const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),next=f.next({carrying:true});f.hold=true;const preparing=f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime}),pending=await pendingAfter(f);f.state.crates[0].carrierId=null;pending.finish();await assert.rejects(preparing,{name:'AbortError'});assert.deepEqual(meshes.map(item=>item.mesh.material),materials);assert.equal(actor.isBakedCarrying(),true);sameGeometry(meshes);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


test('native preparation leaves original CPU rigs and inactive clips on their retained material owners',async()=>{
 const f=await fixture({carrying:true,withCarry:true});try{await f.start();const actor=f.roster.get(f.entity.id),sources=[];actor.root.traverse(mesh=>{if(mesh.isSkinnedMesh)sources.push({mesh,material:mesh.material,raycast:mesh.raycast});});assert(sources.length>0);await f.start();for(const item of sources){assert.equal(item.mesh.material,item.material);assert.equal(item.mesh.raycast,item.raycast);}const next=f.next({carrying:true});await f.roster.prepareNativeRoute(f.entity.id,next.support,{getPickTime:f.getPickTime});for(const item of sources){assert.equal(item.mesh.material,item.material);assert.equal(item.mesh.raycast,item.raycast);}f.flush();for(const item of sources)assert.equal(item.mesh.material,item.material);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


function heldInterval(packet){for(let i=0;i+16<packet.rows.length;i+=16)if(packet.rows[i+15]===0&&packet.rows[i+7]===0)return {from:packet.rows[i],until:packet.rows[i+16]};throw Error('Real native hold missing');}

test('native held worker intervals select Idle and resume locomotion without changing the CPU rig or materials',async()=>{
 const f=await fixture({gateHolds:'multi',withIdle:true,withRunning:true,nativeMotion:{urgent:true,runRemaining:5.25}});try{const hold=heldInterval(f.packet);assert(hold.until>hold.from);await f.start();const actor=f.roster.get(f.entity.id),meshes=geometry(actor.root),materials=meshes.map(item=>item.mesh.material),pose=[];actor.root.traverse(node=>{if(node.isBone)pose.push(...node.matrix.toArray());});f.pickTime=hold.from+.1;const first=pickPositions(actor);f.pickTime=hold.until-.1;const last=pickPositions(actor);assert(first.length>0);assert.equal(first.length,last.length);assert.notDeepEqual(first,last,'Idle continues while native movement phases are held');for(const at of [hold.from-.1,hold.from+.1,hold.until+.1]){f.pickTime=at;pickPositions(actor);}assert.deepEqual(meshes.map(item=>item.mesh.material),materials);const after=[];actor.root.traverse(node=>{if(node.isBone)after.push(...node.matrix.toArray());});assert.deepEqual(after,pose);sameGeometry(meshes);const builder=buildNativeShader(f,actor),textures=builder.getBindings().flatMap(group=>group.bindings??[]).map(binding=>binding.texture);for(const bake of [f.bake,f.runBake,f.idleBake])assert(textures.includes(bake.texture));assert.doesNotMatch(builder.vertexShader,/NaN/);assert.deepEqual(f.errors,[]);}finally{f.close();}
});

test('an already waiting actor retains its admitted Idle mesh as the native Walk/Idle owner',async()=>{
 const f=await fixture({gateHolds:'initial',withIdle:true});try{const hold=heldInterval(f.packet);assert.equal(hold.from,f.packet.startTime);await f.start();const actor=f.roster.get(f.entity.id);assert.equal(actor.isBakedIdle(),true);f.pickTime=hold.from+.2;const idle=pickPositions(actor);f.pickTime=hold.until+.2;const walk=pickPositions(actor);assert(idle.length>0);assert.notDeepEqual(idle,walk);assert.equal(actor.isBakedIdle(),true);const builder=buildNativeShader(f,actor),textures=builder.getBindings().flatMap(group=>group.bindings??[]).map(binding=>binding.texture);assert(textures.includes(f.bake.texture));assert(textures.includes(f.idleBake.texture));assert.deepEqual(f.errors,[]);}finally{f.close();}
});

test('carrying during native gate holds freezes its own crate phase and does not request Idle',async()=>{
 const f=await fixture({gateHolds:'multi',carrying:true,withCarry:true});try{const hold=heldInterval(f.packet);await f.start();const actor=f.roster.get(f.entity.id);f.pickTime=hold.from+.1;const first=pickPositions(actor);f.pickTime=hold.until-.1;assert.deepEqual(pickPositions(actor),first);assert.equal(actor.isBakedCarrying(),true);assert.equal(crateMeshes(actor.root).filter(mesh=>mesh.visible).length,9);assert.deepEqual(f.errors,[]);}finally{f.close();}
});


test('all four original worker profiles prepare the same native Idle/Run/Walk selector',async()=>{
 for(const profile of ['youngMale','youngFemale','olderMale','olderFemale']){const f=await fixture({profile,gateHolds:'multi',withIdle:true,withRunning:true,nativeMotion:{urgent:true,runRemaining:5.25}});try{await f.start();const actor=f.roster.get(f.entity.id),builder=buildNativeShader(f,actor),textures=builder.getBindings().flatMap(group=>group.bindings??[]).map(binding=>binding.texture);for(const bake of [f.bake,f.runBake,f.idleBake])assert(textures.includes(bake.texture),profile);const hold=heldInterval(f.packet);f.pickTime=(hold.from+hold.until)/2;assert(pickPositions(actor).length>0);assert.deepEqual(f.errors,[]);}finally{f.close();}}
});
