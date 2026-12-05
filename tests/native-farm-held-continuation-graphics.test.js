import test from 'node:test';import assert from 'node:assert/strict';
import {nativeFarmArrivalStopGraphicsFixture as fixture} from './helpers/native-farm-arrival-stop-graphics.js';
import {PROFILES} from '../src/simulation/workforce.js';
import {copyNativeFarmArrivalRouteResources} from '../src/world/native-farm-arrival-route.js';
import {prepareNativeFarmArrivalGpuTable,sampleNativeRouteGpuTableRelative} from '../src/rendering/native-route-gpu-table.js';

// Actual native source, authored rig/banks, terrain and roster. Renderer and
// submitted picking witnesses are doubles; no GPU hardware receipt is claimed.
for(const profile of PROFILES)for(const commit of [false,true])test(`${profile.id} stopped Farm continuation ${commit?'adopts':'rolls back'} on the same actor and immutable geometry`,async()=>{
 const f=await fixture({profile:profile.id,urgent:true});let candidate;try{
  const stopped=await f.prepare();f.advance(.2);f.sync();const proof=f.commitStop();for(const part of stopped.parts){part.acceptNativeStopBinding(proof);part.activate();part.attach();const release=part.finalize();release.retire();release.notify();}f.projectHeld();f.submit();f.flush();
  const actor=f.roster.get(f.actor),body=f.body(1),meshes=[];actor.root.traverse(m=>{if(m.isMesh&&!m.userData.wgCpuPickProxy)meshes.push({mesh:m,geometry:m.geometry,index:m.geometry.index,material:m.material,visible:m.visible});});let restore=actor.preparePick();restore();
  const p=f.planner.prepareNativeFarmArrivalContinuationProposal(f.source);assert.equal(p.status,'proposed');const support=f.terrain.prepareNativeFarmArrivalProposal(p.proposal,{terrainManifest:f.manifest});assert(support.valid());
  assert.notEqual(f.source.pose.yaw,p.proposal.sourceRequest.pose.yaw);
  assert.equal(sampleNativeRouteGpuTableRelative(prepareNativeFarmArrivalGpuTable(support),0).yaw,Math.fround(f.source.pose.yaw));
  candidate=await f.roster.prepareNativeFarmArrivalProposal(support,{getPickTime:f.getPickTime});assert(candidate.valid());candidate.activate();candidate.rollback();assert(candidate.valid());restore=actor.preparePick();restore();
  for(const item of meshes){assert.equal(item.mesh.geometry,item.geometry);assert.equal(item.mesh.material,item.material);assert.equal(item.mesh.visible,item.visible);}assert.deepEqual(f.body(1),body);assert.equal(f.acquires,1);
  if(commit){candidate.activate();assert.equal(f.w.nav_farm_arrival_route_proposal_commit_bound(...f.tuple().slice(0,5),p.proposal.ticket.ticket),1);assert.equal(f.planner.beginNativeRouteExecution().status,'started');assert.equal(f.planner.commitNativeCausalClock().status,'committed');const binding=f.planner.nativeFarmArrivalRouteBinding(f.nativeActor),nativeRoute={actorId:f.nativeActor,routeHandle:binding.reference.expectedRouteHandle,assignmentSequence:binding.assignmentSequence},resources=copyNativeFarmArrivalRouteResources({version:1,kind:23,phase:'committed',worldBoundary:binding.reference.worldBoundary,nativeRoute,nativeFarmArrivalBinding:binding,presentation:{...f.planner.captureNativeRoutePresentation(nativeRoute.routeHandle),worldBoundary:binding.reference.worldBoundary}});candidate.finalize({resources,nativeRoute,nativeFarmArrivalBinding:binding});f.planner.projectNativeFarmArrivalExecution(f.nativeState,f.worker);f.sync();f.flush();f.setPickTime(binding.reference.worldBoundary.effectiveTime);restore=actor.preparePick();restore();assert.equal(f.worker.nativeRouteAdmission,'native-farm-arrival');assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,1);
  }else {assert(candidate.cancel());f.flush();restore=actor.preparePick();restore();assert.equal(f.worker.nativeRouteAdmission,'native-farm-arrival-held');assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,1);}
  assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);for(const item of meshes){assert.equal(item.mesh.geometry,item.geometry);assert.equal(item.mesh.geometry.index,item.index);}assert.deepEqual(f.body(1),body);assert.deepEqual(f.errors,[]);
 }finally{candidate?.cancel();f.close();}
});
