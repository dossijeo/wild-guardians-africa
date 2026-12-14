import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MessageChannel} from 'node:worker_threads';
import {nativeFarmArrivalRouteFixture} from './helpers/native-farm-arrival-route.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {rational} from '../src/simulation/money.js';
import {sweptFootprintDistance} from '../src/world/footprints.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {fixedGateProxies,spatialStructureBarriers} from '../src/world/wild-engine/spatial-wall-bridge.js';
import {gateFrameFootprints,gatePortalPoints} from '../src/world/gate-passages.js';
import {WILD_ENGINE_WORLD_VERSION} from '../src/world/wild-engine/world-version.js';
import {canRestoreWorkerOnly} from '../src/app/worker-navigation-projection.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {copyNativeBarrierAdditionReference,barrierRuinAnimalMotion} from '../src/world/native-barrier-addition.js';
import {copyNativeRuinMotors,nativeOrdinaryRecoveryKinds,nativeRecoveryCovers,nativeWorkerRouteRecoveryProfile,recoveredCropWaveFinishedBodies,recoveredGateRemovalReference,recoveredSharedWorkerGate,requiresStationaryCropWaveProof} from '../src/world/native-worker-route-recovery.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';
import {recoveredWallRepairs} from '../src/world/restored-wall-repair-reference.js';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {plant} from '../src/simulation/game.js';
import {waterPlant} from '../src/simulation/crops.js';

async function assertColdFarmSurfaceRecovery(source,state,motorId){
 const surface=readFileSync(new URL('../src/rendering/webgpu-world-surface.js',import.meta.url),'utf8');
 const extract=(start,end)=>{
  const from=surface.indexOf(start),to=surface.indexOf(end,from);
  assert(from>=0&&to>from);return surface.slice(from,to);
 };
 const code=extract('  const nativePublicationWaiters','  const nativeFrameState')+
  extract('  let firstReplacementFrame','  function remoteClockLease');
 const boundary=source.execution.binding.reference.worldBoundary;
 for(const phase of ['foreign-Draw','newer-replay','cold-replay']){
  const calls=[],required=phase==='foreign-Draw'?{...boundary,nativeSession:boundary.nativeSession+1}:boundary;
  const deps={barrierRuinAnimalMotion,copyNativeRuinMotors,nativeOrdinaryRecoveryKinds,nativeRecoveryCovers,nativeWorkerRouteRecoveryProfile,
   recoveredCropWaveFinishedBodies,recoveredGateRemovalReference,recoveredSharedWorkerGate,requiresStationaryCropWaveProof,
   sameNativeWorldBoundary,recoveredWallRepairs,recoveryHold:source.holdId,state,stream:{status:()=>({sequence:source.publicationSequence})},
   remoteGpu:{requiredNativeWorldBoundary:()=>required},terrainSupport:{},
   settlements:{nativeGatePreparationReadiness({gates}){
    assert.deepEqual(gates.map(gate=>gate.gateId),[motorId]);
    assert(gates.every(gate=>sameNativeWorldBoundary(gate.worldBoundary,boundary)));
    calls.push('motor');return ()=>true;
   }},
   workers:{prepareRecoveredWorkerRoute({execution},{isCurrent}){assert.equal(execution,source.execution);assert(isCurrent());calls.push('route');},nativeRouteCurrent:()=>true},
   admitRecoveredNativeWorld:async(world,sequence)=>{assert.deepEqual(world,boundary);assert.equal(sequence,source.publicationSequence);calls.push('frame');return world;},
   onPresentationReady(){},replay:phase==='newer-replay'?{...boundary,ticket:boundary.ticket+1}:null
  };
  const start=new Function(...Object.keys(deps),`let closed=false,timelineRecovering=true,preparedNativeWorldBoundary=replay,
   nativeRoutePreparations=0,nativeWorldFrameAdmission=null,nativeRouteResourceRevision=0,nativeRouteRejected=false;
   ${code}\nreturn {prepareRecoveredWorkerRoute,firstFrame:()=>firstReplacementFrame};`);
  const api=start(...Object.values(deps)),preparing=api.prepareRecoveredWorkerRoute(source);
  if(phase==='cold-replay'){
   await preparing;
   assert.deepEqual(calls,['motor','route','frame']);
   assert.deepEqual(api.firstFrame(),{at:state.elapsed,sequence:source.publicationSequence,worldBoundary:boundary,revision:1});
  }else{
   await assert.rejects(preparing,/Route recovery needs its replayed publication and current Draw/);
   assert.deepEqual(calls,[]);
   assert.equal(api.firstFrame(),null);
  }
 }
}

async function withFarm(operation,material='zarzas'){
 const source=nativeFarmArrivalRouteFixture({peer:false});
 const chunks=[...Array.from({length:9},(_,index)=>`${index%3-1},${Math.floor(index/3)-1}`),'2,-1','2,0','2,1'];
 const state=structuredClone(source.state);
 state.ledger.balance=rational(100000);
 let authority;
 try{
  authority=await nativeProductionAuthority(state,{chunkKeys:chunks});
  await untilProduction(authority,()=>authority.records.some(record=>record.kind==='farm-arrival'&&record.committed));
  authority.advance();
  await authority.present();
  const command={kind:'placeStructure',id:'native-ordinary-gate',structure:{kind:'wall',material,gate:true,yaw:0,...source.point(0,8)}};
  await operation(authority,command,chunks);
 }finally{await authority?.close();source.close();}
}

async function withPreparedFrame(f,pending,onPresent){
 let complete=false,result,failure;
 Promise.resolve(pending).then(value=>{result=value;complete=true;},error=>{failure=error;complete=true;});
 for(let index=0;index<500&&!complete;index++){
  await f.present();
  onPresent?.();
 }
 assert(complete,'authority never completed its frame transaction');
 if(failure)throw failure;
 return result;
}

test('one solid wall placement charges only after the prepared world is acquired',async()=>{
 const opening=await createSpatialCampaignOpening({seed:259,biome:'desierto',culture:'mapungubwe'});
 const {state,loaded}=opening,chunkKeys=[...loaded.keys()];
 await opening.dispose();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 const command={kind:'placeStructure',id:'place-single-solid-wall',
  structure:{kind:'wall',material:'zarzas',gate:false,x:55,z:20,yaw:0}};
 try{
  const before=f.snapshot();
  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const cancelled=f.records.findLast(row=>row.kind==='barrier-addition');
  assert(cancelled?.packet);
  assert.equal(cancelled.committed,false);
  assert.deepEqual(f.snapshot().structures,before.structures);
  assert.deepEqual(f.snapshot().ledger,before.ledger);
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  await assert.rejects(cancelled.packet.presented);
  assert.deepEqual(f.snapshot().ledger,before.ledger);

  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const acquired=f.records.findLast(row=>row.kind==='barrier-addition');
  const result=await withPreparedFrame(f,f.structureCommand(command));
  assert.equal(result.value,true,result.rejection);
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  await acquired.packet.presented;
  const after=f.snapshot(),wall=after.structures.at(-1),proof=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  const [part]=spatialStructureBarriers(wall);
  assert.equal(wall.gate,false);
  assert.deepEqual(after.ledger.entries[command.id],rational(-wall.cost));
  assert.equal(result.events.filter(row=>row.type==='PlacementCommitted'&&row.targetId===wall.id).length,1);
  assert.deepEqual(proof.reference.additions,[{entityId:wall.id,...Object.fromEntries(
   Object.entries(part).map(([key,value])=>[key,Math.fround(value)]))}]);
  assert.equal(proof.nativeIds.length,1);
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,proof.reference.worldBoundary);
  const save=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
  assert.deepEqual(save.nativeAuthorityCheckpoint.wallOwners.find(owner=>owner.entityId===wall.id).ids,proof.nativeIds);
 }finally{await f.close();}
});

for(const [biome,culture,x,z,yaw] of [
 ['gran-rio','mapungubwe',64,0,Math.PI/2],
 ['volcanes','etiope',60,4,0],
 ['manglares','suajili',64,0,Math.PI/2],
])test(`a flat ${biome} settlement mounts a paid Palisade and restores the same proxy triplet`,async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome,culture});
 const {state,session,loaded}=opening,chunkKeys=[...loaded.keys()];
 const rootY=session.core.surfaceAnywhere(x,z)+.025;
 await opening.dispose();
 const options={chunkKeys,nativeWorkerLifecycle:true};
 const f=await nativeProductionAuthority(state,options);
 let saved;
 try{
  const command={kind:'placeStructure',id:'mount-regional-palisade',structure:{kind:'wall',material:'empalizada',gate:true,x,z,yaw}};
  const before=f.snapshot();
  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const ready=f.records.find(row=>row.kind==='barrier-addition');
  assert(ready?.packet,'the resident datum should produce a prepared gate');
  assert.equal(ready.committed,false);
  assert.deepEqual(f.snapshot().structures,before.structures);
  assert.deepEqual(f.snapshot().ledger,before.ledger);
  const result=await withPreparedFrame(f,f.structureCommand(command));
  assert.equal(result.value,true,result.rejection);
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  await ready.packet.presented;
  const {reference,nativeIds}=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  assert.equal(new Set(nativeIds).size,3);
  assert.deepEqual(reference.gate.proxies.map(p=>p.passMask),[0,0,1]);
  const current=f.snapshot(),gate=current.structures.find(s=>s.id===reference.gate.entityId);
  assert.equal(reference.gate.rootMatrix[13],rootY);
  assert.equal(gate.gateOpen,0);
  assert.deepEqual(current.ledger.entries[command.id],rational(-20));
  assert.equal(result.events.filter(e=>e.type==='PlacementCommitted'&&e.targetId===gate.id).length,1);
  const snapshot=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
  const disk=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(disk.saved);
  saved=serialize(disk.state);
  assert.deepEqual(savedNativeAuthorityOptions(saved).nativeBootstrap.wallOwners.find(owner=>owner.entityId===gate.id)?.ids,nativeIds);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
 const restored=await nativeProductionAuthority(deserialize(saved),{...options,...savedNativeAuthorityOptions(saved)});
 try{
  const before=deserialize(saved),after=restored.snapshot();
  assert.deepEqual(after.structures,before.structures);
  assert.deepEqual(after.ledger,before.ledger);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
});

test('a Canyon gate without leaf clearance purchases no motor or proxy',async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome:'gran-canon',culture:'musgum'});
 const {state,loaded}=opening,chunkKeys=[...loaded.keys()];
 await opening.dispose();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true});
 try{
  const command={kind:'placeStructure',id:'sloping-canyon-palisade',structure:{kind:'wall',material:'empalizada',gate:true,x:9,z:-18,yaw:0}};
  const before=f.snapshot();
  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const result=await withPreparedFrame(f,f.structureCommand(command));
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  assert.equal(result.value,false);
  assert.match(result.rejection,/no tiene espacio/);
  const after=f.snapshot();
  assert.equal(after.nextId,before.nextId);
  assert.deepEqual(after.structures,before.structures);
  assert.deepEqual(after.ledger,before.ledger);
  assert.deepEqual(f.records,[]);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

for(const {name,biome='manglares',culture='suajili',recipe,crop,gate,openingSteps} of [
 {name:'a classic Mangrove',recipe:{},crop:[87,-7],gate:[64,0],openingSteps:20},
 {name:'an estuary',recipe:{mangroveNetwork:true,mangroveSettlementVersion:2},crop:[94,-1],gate:[86,2],openingSteps:160},
 {name:'a Great River',biome:'gran-rio',culture:'mapungubwe',recipe:{},crop:[87,-7],gate:[65,2],openingSteps:120}
])test(`${name} worker resumes the Palisade crossing and relinquishes its reservation on the next route`,async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome,culture,...recipe});
 const {state,loaded,nav}=opening;
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 const navigationView={bounds:[...nav.activeBounds],eye:{...nav.raidView.eye},target:{...nav.raidView.target}};
 const options={chunkKeys:[...loaded.keys()],nativeWorkerLifecycle:true,drawFarmGate:true,navigationView};
 try{
  state.tutorial.step='plant';
  assert(plant(state,'regional-crop','platano',...crop,nav));
  assert(waterPlant(state.plants[0]));
 }finally{await opening.dispose();}
 const f=await nativeProductionAuthority(state,options);
 const [x,z]=gate;
 const command={kind:'placeStructure',id:'mangrove-crossing',structure:{kind:'wall',material:'empalizada',gate:true,x,z,yaw:Math.PI/2}};
 const advance=owner=>withPreparedFrame(owner,owner.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
 const pose=({x,z,heading,runPhase,walkPhase,carryPhase,runRemaining})=>[x,z,heading,runPhase,walkPhase,carryPhase,runRemaining];
 let saved,gateId,bodyId;
 try{
  if(recipe.mangroveNetwork){
   const blocked={...command,id:'blocked-estuary-palisade',structure:{...command.structure,x:83,z:0}};
   const before=f.snapshot();
   await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(blocked));
   const refused=await withPreparedFrame(f,f.structureCommand(blocked));
   await withPreparedFrame(f,f.authority.finishNativeStructureCommand(blocked));
   assert.equal(refused.value,false);
   assert.match(refused.rejection,/espacio para abrirse y cerrarse/);
   const after=f.snapshot();
   assert.deepEqual(after.structures,before.structures);
   assert.deepEqual(after.ledger,before.ledger);
   assert.equal(after.nextId,before.nextId);
   assert.deepEqual(f.records,[]);
  }
  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const purchase=await withPreparedFrame(f,f.structureCommand(command));
  assert.equal(purchase.value,true,purchase.rejection);
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  gateId=purchase.nativeWorldResources[0].nativeBarrierAdditionBinding.reference.gate.entityId;
  await withPreparedFrame(f,f.command({kind:'openInitialHiring'}));
  await withPreparedFrame(f,f.command({kind:'hire',id:'mangrove-gate-hire',selection:{youngMale:1}}));
  await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const farm=f.records.find(row=>row.kind==='farm-arrival');bodyId=farm.resources.bodyId;
  assert.deepEqual(farm.resources.gates.map(row=>`structure-${row.gateId}`),[gateId]);
  let stopped;
  for(let i=0;i<openingSteps&&!saved;i++){
   await advance(f);
   const snapshot=f.snapshot(),[worker]=snapshot.workers,gate=snapshot.structures.find(s=>s.id===gateId);
   if(gate.gateOpen<=0||gate.gateOpen>=1)continue;
   if(!stopped){stopped=pose(worker);continue;}
   assert.deepEqual(pose(worker),stopped);
   const receipt=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   assert(receipt.nativeAuthorityCheckpoint?.civilFarmGate,'the held worker and motor must share a reconstructible program');
   const disk=prepareWorkerCheckpoint(receipt,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(disk.saved);saved=serialize(disk.state);
  }
  assert(saved);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
 const disk=deserialize(saved),[savedWorker]=disk.workers;
 for(const [key,value] of Object.entries(recipe))assert.equal(disk[key],value);
 assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const checkpoint=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 const restored=await nativeProductionAuthority(deserialize(checkpoint.initial.snapshot),{...options,...checkpoint.initial});
 try{
  await untilProduction(restored,()=>restored.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const first=restored.host.inspect().nativeRouteFrame;
  assert.equal(first.clockElapsed,disk.elapsed);
  const binding=first.bindings.find(row=>row.nativeFarmArrival);
  assert.equal(binding?.nativeFarmArrival.bodyId,bodyId);
  assert.equal(binding.relativeTime,0);
  assert.deepEqual(first.bindings.flatMap(row=>row.nativeGate?[`structure-${row.nativeGate.gateId}`]:[]),[gateId]);
  const origin=restored.snapshot();
  assert.deepEqual(pose(origin.workers[0]),pose(savedWorker));
  assert.deepEqual(origin.structures.find(s=>s.id===gateId),disk.structures.find(s=>s.id===gateId));
  let crossing,previous=origin.workers[0];
  for(let i=0;i<100&&!crossing;i++){
   await advance(restored);
   const current=restored.snapshot(),[worker]=current.workers;
   if(previous.x<command.structure.x&&worker.x>=command.structure.x){
    assert(Math.abs(worker.z-command.structure.z)<.5,'the body should pass through the aperture');
    assert.equal(current.structures.find(s=>s.id===gateId).gateOpen,1);
    crossing=worker;
   }
   previous=worker;
  }
  assert.equal(crossing?.id,savedWorker.id);
  assert.equal(crossing.nativeRouteAdmission,'native-farm-arrival');
  assert.deepEqual(restored.snapshot().ledger,disk.ledger);
  let idle;
  for(let turn=0;turn<450&&!idle;turn++){
   await advance(restored);
   const [worker]=restored.snapshot().workers;
   if(worker.nativeRouteAdmission==='native-idle')idle=worker;
  }
  assert.equal(idle?.id,savedWorker.id);
  const stroll=restored.records.find(row=>row.kind==='idle-stroll'&&row.committed);
  assert(stroll,'the crossing must hand off to a distinct stroll');
  assert.deepEqual(stroll.resources.gates,[],'the stroll stays away from the aperture');
  const removal={kind:'removeWall',id:'remove-after-mangrove-stroll',targetId:gateId};
  await withPreparedFrame(restored,restored.authority.prepareNativeStructureCommand(removal));
  const removed=await withPreparedFrame(restored,restored.structureCommand(removal));
  await withPreparedFrame(restored,restored.authority.finishNativeStructureCommand(removal));
  assert.equal(removed.value,true,removed.rejection);
  const after=restored.snapshot();
  assert.equal(after.structures.some(row=>row.id===gateId),false);
  assert.deepEqual(after.ledger.entries[removal.id],rational(20));
  assert.deepEqual(pose(after.workers[0]),pose(idle));
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
});

test('the first Great River night uses the resident terrain with the default camera and a closed Palisade',async()=>{
 const name='./fixtures/gran-rio712-palisade-before-first-night.json.gz';
 const saved=gunzipSync(readFileSync(new URL(name,import.meta.url))).toString();
 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const restore=async disk=>{
  const {initial}=prepareSavedWorkerCheckpoint(disk,catalog,{normalizeForStart:true});
  return nativeProductionAuthority(deserialize(initial.snapshot),{...initial,drawFarmGate:true});
 };
 const opening=deserialize(saved),gate=opening.structures.find(row=>row.gate),worker=opening.workers[0];
 assert.equal(opening.raid,null);
 assert.equal(worker.status,'home');
 assert.equal(gate.gateOpen,0);
 const validateEnclosure=current=>{
  assert.deepEqual(current.structures.find(row=>row.id===gate.id),gate);
  assert.equal(current.workers[0].id,worker.id);
  assert.equal(current.workers[0].status,'home');
  assert.deepEqual(current.ledger,opening.ledger);
 };
 const advance=async owner=>{
  const result=await withPreparedFrame(owner,owner.command({kind:'advance',seconds:.1,steps:16,nightFastForward:true}));
  for(const key of result.residency?.missing??[])await withPreparedFrame(owner,owner.command({kind:'addChunk',key}));
  return result;
 };
 const first=await restore(saved);
 let checkpoint;
 try{
  // Continue equips the camera with a wider view than the authority's saved terrain.
  const view={bounds:[-24,-120,216,120],eye:{x:92.54427161156724,z:17.470671997662542},target:{x:83,z:0}};
  await withPreparedFrame(first,first.command({kind:'setNavigationView',view}));
  for(let i=0;i<32&&!first.records.some(row=>row.kind==='animal-crop-route'&&row.committed);i++)await advance(first);
  const acquired=first.records.find(row=>row.kind==='animal-crop-route'&&row.committed);
  const approach=acquired?.acquiredReference;
  assert.equal(approach?.purpose,'center');
  assert(first.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop?.bodyId===approach.bodyId));
  await advance(first);
  const receipt=first.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
  assert.deepEqual(receipt.nativeAuthorityCheckpoint.navigationView,view);
  assert.deepEqual(receipt.nativeAuthorityCheckpoint.chunkKeys,opening.workerNativeAuthorityCheckpoint.chunkKeys);
  const disk=prepareWorkerCheckpoint(receipt,{slotId:opening.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(disk.saved,disk.reason);
  validateEnclosure(disk.state);
  assert.equal(disk.state.raid.animals[0].hitsRemaining,2);
  checkpoint=serialize(disk.state);
  const holdId=30,{elapsed,raid:{animals:[animal]}}=disk.state;
  const epoch=approach.worldBoundary.effectiveTime,age=floorFloat32(elapsed-epoch);
  assert(age>0);
  first.gpu.device.destroy();
  first.retireResourceEndpoint();
  const hold=await first.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  const retired=await first.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await first.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route,{kind:26,actorId:approach.actorId});
  const ports=new MessageChannel();
  const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},{
   intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId},
  });
  let attached=false;
  try{
   const {recoveredWorkerRoute:{execution}}=await first.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
   assert.equal(execution.executedThrough,elapsed);
   assert.deepEqual(execution.binding.reference,approach);
   assert.deepEqual(execution.binding.preparedReference,acquired.cropBinding.preparedReference);
   assert.equal(execution.binding.assignmentSequence,acquired.cropBinding.assignmentSequence);
   assert.deepEqual(execution.binding.gateIds,[]);
   assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
   draw.client.registerClockBinding(draw.buffer,{byteOffset:0,semantic:'relative',epoch,nativeAnimalCrop:approach,
    resourceEnd:nativeClockResourceEnd(epoch,approach.endTime)});
   await assert.rejects(first.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
   const frame=draw.frame(0,{nativeWorldBoundary:approach.worldBoundary,
    clock:{...first.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}});
   await flush();await draw.host.idle();draw.host.present();await frame;
   assert.equal((await first.authority.checkHeldDraw(holdId,hold,route)).relativeTime,age);
   await first.attachRecoveredResources(draw,{cropGroups:[{ref:approach,group:draw.group}]});
   attached=true;
   assert(first.authority.resumeNativeIntentProduction(hold));
   validateEnclosure(first.snapshot());
  }finally{
   if(!attached){draw.client.dispose();await draw.host.dispose();}
  }
  assert.deepEqual(first.faults,[]);
 }finally{await first.close();}

 const restored=await restore(checkpoint),events=[];
 try{
  await untilProduction(restored,()=>restored.records.some(row=>row.kind==='animal-crop-route'&&row.committed));
  const approach=restored.host.inspect().nativeRouteFrame;
  assert.equal(approach.clockElapsed,deserialize(checkpoint).elapsed);
  assert(approach.bindings.some(row=>row.nativeAnimalCrop?.purpose==='center'&&row.relativeTime===0));
  for(let i=0;i<100&&!events.some(e=>e.type==='RaidEnded');i++)events.push(...(await advance(restored)).events);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.equal(hits.length,2);
  assert(hits.every(hit=>hit.targetId===opening.structures[0].id));
  assert.equal(new Set(hits.map(hit=>hit.attackId)).size,2);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  const routes=restored.records.filter(row=>row.kind==='animal-crop-route'&&row.committed);
  assert.equal(routes.at(-1)?.acquiredReference.purpose,'retreat');
  assert.equal(new Set(routes.map(route=>route.acquiredReference.bodyId)).size,1);
  const closed=gateFrameFootprints(gate,0);
  for(const {resources:{rows,rowWidth,radius,gates}} of routes){
   assert.deepEqual(gates,[]);
   for(let i=rowWidth;i<rows.length;i+=rowWidth){
    const from={x:rows[i-rowWidth+1],z:rows[i-rowWidth+2]},to={x:rows[i+1],z:rows[i+2]};
    assert(closed.every(part=>sweptFootprintDistance(from,to,part)>=radius),'the animal stays clear of the closed gate');
   }
  }
  const after=restored.snapshot();
  assert.equal(after.raid,null);
  assert.equal(after.structures[0].hp,560);
  validateEnclosure(after);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
});

for(const [purpose,name,view] of [
 ['center','./fixtures/gran-rio712-palisade-before-first-night.json.gz'],
 ['gate','./fixtures/gran-rio712-direct-palisade-before-night.json.gz'],
 ['wall','./fixtures/gran-rio712-direct-palisade-before-night.json.gz',
  {bounds:[-24,-120,216,120],eye:{x:92.54427161156724,z:17.470671997662542},target:{x:83,z:0}}],
])test(`a pending first Great River ${purpose} approach survives Draw loss before READY`,async()=>{
 const saved=gunzipSync(readFileSync(new URL(name,import.meta.url))).toString();
 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const {initial}=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 for(const retireFirst of [true,false]){
  let pending;
  const f=await nativeProductionAuthority(deserialize(initial.snapshot),{...initial,drawFarmGate:true,onReady(record,{signal}){
   if(record.kind!=='animal-crop-route'||pending)return;
   pending=record;
   return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  }});
  const ports=new MessageChannel(),holdId=30;
  let draw,attached=false;
  try{
   if(view)await f.command({kind:'setNavigationView',view});
   for(let i=0;i<32&&!pending;i++){
    let done=false;
    const advance=Promise.resolve(f.command({kind:'advance',seconds:.1,steps:16,nightFastForward:true}));
    advance.finally(()=>{done=true;}).catch(()=>{});
    await untilProduction(f,()=>done||pending,{publish:false});
    if(!pending)await advance;
   }
   assert(pending);
   assert.equal(pending.committed,false);
   const before=f.snapshot(),animal=before.raid.animals[0],source=pending.resources.reference;
   assert.equal(source.purpose,purpose);
   const retire=()=>{f.gpu.device.destroy();f.retireResourceEndpoint();};
   if(retireFirst)retire();
   const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
   if(!retireFirst)retire();
   const hold=await holding;
   const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
   assert(retired.terminal&&retired.callbacksSettled);
   const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
   assert.deepEqual(route,{version:2,cropWave:before.raid.id,members:[]});
   const cut=f.snapshot();
   assert.deepEqual(cut.raid.animals[0],animal);
   assert.deepEqual(cut.structures,before.structures);
   draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},{
    intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId},
   });
   const {recoveredWorkerRoute:{cropWave,worldBoundary}}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
   assert.equal(worldBoundary,null);
   assert.equal(cropWave.unacquired,true);
   assert.equal(cropWave.pending[0].requestSequence,source.requestSequence);
   assert.equal(cropWave.pending[0].bodyId,source.bodyId);
   await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
   const frame=draw.frame(0,{nativeWorldBoundary:worldBoundary,recoveredStationaryCropWave:cropWave,
    clock:{...f.clock,elapsed:cut.elapsed,safeUntil:cut.elapsed,paused:true,segments:[]}},[]);
   frame.catch(()=>{});
   await flush();await draw.host.idle();draw.host.present();await frame;
   const witness=await f.authority.checkHeldDraw(holdId,hold,route);
   assert.deepEqual(witness.stationaryCropWave,cropWave);
   assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
   await f.attachRecoveredResources(draw);
   attached=true;
   assert(f.authority.resumeNativeIntentProduction(hold));
   await untilProduction(f,()=>f.records.some(row=>row.kind===pending.kind&&row.committed));
   const retry=f.records.find(row=>row.kind===pending.kind&&row.committed).cropBinding;
   assert.notEqual(retry.preparedReference.worldBoundary.ticket,source.worldBoundary.ticket);
   for(const key of ['actorId','bodyId','requestSequence','purpose','targetId','x','z','yaw','phase'])
    assert.equal(retry.reference[key],source[key],key);
   const drawn=draw.host.inspect().nativeRouteFrame;
   assert(drawn.bindings.some(row=>row.nativeAnimalCrop?.bodyId===source.bodyId&&row.relativeTime===0));
   assert.equal(pending.committed,false);
   assert.deepEqual(f.snapshot().structures,before.structures);
   assert.deepEqual(f.faults,[]);
  }finally{
   if(!attached){draw?.client.dispose();await draw?.host.dispose();}
   ports.port1.close();ports.port2.close();await f.close();
  }
 }
});

for(const [material,cost] of [['empalizada',20],['reforzado',55]])test(
 `a purchased ${material} motor resumes its Farm crossing and passes Home and civilian return after reload`,async()=>{
 const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desierto983-gated-flight-input.json.gz',import.meta.url))));
 const state=deserialize(fixture.snapshot),original=state.structures.find(row=>row.gate);
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 state.structures=state.structures.filter(row=>!row.gate);
 state.dayPlan.at=105.1;
 const options={chunkKeys:fixture.chunkKeys,navigationView:fixture.navigationView,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true};
 const gateSpec={kind:'wall',gate:true,material,x:original.x,z:original.z,yaw:0};
 const [entrance]=gatePortalPoints(gateSpec);
 assert(entrance);
 gateSpec.x+=original.x-entrance.x;
 const purchase={kind:'placeStructure',id:`moving-${material}-across-farm`,structure:gateSpec};
 const clock=f=>f.snapshot().elapsed;
 const command=(f,data)=>withPreparedFrame(f,f.command(data));
 async function advance(f){
  const result=await command(f,{kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert.equal(result.rejection,undefined);
  for(const key of result.residency?.missing??[])await command(f,{kind:'addChunk',key});
  return result;
 }
 const readPose=worker=>[worker.id,worker.x,worker.z,worker.heading,worker.runPhase,worker.walkPhase,worker.carryPhase,worker.runRemaining];
 const live=await nativeProductionAuthority(state,options);
 let saved,gateId,firstEpoch;
 const gateOf=current=>current.structures.find(row=>row.id===gateId);
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  firstEpoch=live.records.find(row=>row.kind==='farm-arrival').resources.worldBoundary.authorityEpoch;
  await withPreparedFrame(live,live.authority.prepareNativeStructureCommand(purchase));
  const placed=await withPreparedFrame(live,live.structureCommand(purchase));
  await withPreparedFrame(live,live.authority.finishNativeStructureCommand(purchase));
  assert.equal(placed.value,true,placed.rejection);
  const gate=live.snapshot().structures.find(row=>row.gate);
  assert.equal(gate.material,material);
  gateId=gate.id;
  assert.deepEqual(live.snapshot().ledger.entries[purchase.id],rational(-cost));
  for(let turn=0;turn<35&&!saved;turn++){
   await advance(live);
   const current=live.snapshot(),opening=gateOf(current).gateOpen,worker=current.workers[0];
   if(worker.nativeRouteAdmission!=='native-farm-arrival'||worker.z<=gate.z||!(opening>.15&&opening<.8))continue;
   const snapshot=await command(live,{kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const disk=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(disk.saved);
   assert.deepEqual(readPose(disk.state.workers[0]),readPose(worker));
   assert.equal(gateOf(disk.state).gateOpen,opening);
   saved=serialize(disk.state);
  }
  assert(saved,'The paid gate must be saved during native Farm and partial opening');
  assert.deepEqual(live.faults,[]);
 }finally{await live.close();}

 let ready,release;
 const hold=new Promise(resolve=>{release=resolve;});
 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const checkpoint=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 const disk=deserialize(checkpoint.initial.snapshot),gateNumber=Number(gateId.slice('structure-'.length));
 assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
 const restored=await nativeProductionAuthority(disk,{...options,...checkpoint.initial,onReady(row){
  if(row.kind==='farm-arrival'&&!ready){ready=row;return hold;}
 }});
 try{
  await untilProduction(restored,()=>ready?.packet);
  assert.equal(ready.committed,false);
  assert.deepEqual(readPose(restored.snapshot().workers[0]),readPose(disk.workers[0]));
  assert.equal(gateOf(restored.snapshot()).gateOpen,gateOf(disk).gateOpen);
  release();
  await untilProduction(restored,()=>ready.committed);
  assert.notEqual(ready.resources.worldBoundary.authorityEpoch,firstEpoch);
  assert.deepEqual(ready.resources.gates.map(gate=>gate.gateId),[gateNumber]);
  const frame=restored.host.inspect().nativeRouteFrame;
  const farm=frame.bindings.find(row=>row.nativeFarmArrival);
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert.equal(farm.relativeTime,0);
  assert.deepEqual(frame.bindings.flatMap(row=>row.nativeGate?.gateId??[]),[gateNumber]);

  await command(restored,{kind:'pause',reason:'menu'});
  await advance(restored);
  const paused=restored.snapshot();
  assert.equal(paused.elapsed,disk.elapsed);
  assert.deepEqual(readPose(paused.workers[0]),readPose(disk.workers[0]));
  assert.equal(gateOf(paused).gateOpen,gateOf(disk).gateOpen);
  await command(restored,{kind:'resume',reason:'menu'});

  const samples={farm:[],home:[],returned:[]},events=[];
  let final;
  for(let turn=0;turn<900;turn++){
   const result=await advance(restored),worker=restored.snapshot().workers[0];
   events.push(...result.events);
   if(worker.nativeRouteAdmission==='native-farm-arrival')samples[events.some(event=>event.type==='RaidEnded')?'returned':'farm'].push(worker.z);
   if(worker.nativeRouteAdmission==='native-home')samples.home.push(worker.z);
   if(events.some(event=>event.type==='RaidEnded')&&worker.nativeRouteAdmission==='native-idle'){final=worker;break;}
  }
  const z=gateSpec.z;
  for(const direction of ['farm','returned'])assert(samples[direction][0]>z&&samples[direction].at(-1)<z,direction);
  assert(samples.home[0]<z&&samples.home.at(-1)>z);
  const home=restored.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  assert.equal(home.bodyId,farm.nativeFarmArrival.bodyId);
  assert.deepEqual(home.gates.map(gate=>gate.gateId),[gateNumber]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(events.filter(event=>event.type==='AnimalLogicalHit').length,4);
  assert.equal(final?.id,disk.workers[0].id);
  assert.equal(final.hits,0);
  assert.deepEqual(restored.snapshot().ledger,disk.ledger);
  assert.deepEqual(restored.faults,[]);
  assert(clock(restored)>disk.elapsed);
 }finally{release();await restored.close();}
});

for(const [material,x] of [['piedra',-14.15],['adobe',-14]])test(
 `a fixed ${material} passage keeps Farm and Home traversable and redirects the same animal after public reload`,async()=>{
 const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desierto983-gated-flight-input.json.gz',import.meta.url))));
 const state=deserialize(fixture.snapshot);
 state.structures=state.structures.filter(row=>!row.gate);
 const options={chunkKeys:fixture.chunkKeys,navigationView:{...fixture.navigationView,eye:{x:-10,z:17}},
  nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true};
 const z=8.2;
 const firstRoute=f=>f.records.find(row=>row.kind==='animal-crop-route'&&row.committed)?.resources;
 async function runRaid(f,finish,onPresent){
  const workers=[],events=[];
  let birth;
  for(let i=0;i<700;i++){
   const result=await withPreparedFrame(f,f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),onPresent);
   assert.equal(result.rejection,undefined);
   for(const key of result.residency?.missing??[])await withPreparedFrame(f,f.command({kind:'addChunk',key}));
   const worker=JSON.parse(result.snapshot).workers[0];
   workers.push(worker);
   const spawn=result.events.find(event=>event.type==='RaidSpawned');
   if(spawn)birth={at:spawn.simulationTime,worker,publication:result.centerMotionPublication};
   events.push(...result.events);
   const route=firstRoute(f);
   if(route&&(!finish||events.some(event=>event.type==='RaidEnded')&&workers.at(-1).nativeRouteAdmission==='native-idle')){
    assert.deepEqual(f.faults,[]);
    return {route,workers,events,birth};
   }
  }
  assert.fail(`raid did not reach its expected native boundary (${workers.at(-1)?.nativeRouteAdmission})`);
 }
 function crossing(route){
  const {rows,rowWidth}=route;
  for(let i=rowWidth;i<rows.length;i+=rowWidth){
   const px=rows[i-rowWidth+1],pz=rows[i-rowWidth+2],nx=rows[i+1],nz=rows[i+2];
   if(pz>z&&nz<=z)return px+(nx-px)*(z-pz)/(nz-pz);
  }
  assert.fail('the animal did not cross the plane of the gate');
 }
 const control=await nativeProductionAuthority(structuredClone(state),options);
 let ungated;
 try{ungated=await runRaid(control,false);}finally{await control.close();}

 const live=await nativeProductionAuthority(state,options);
 let saved,binding,original;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const initialFarm=live.records.find(row=>row.kind==='farm-arrival');
  const command={kind:'placeStructure',id:`${material}-over-farm`,structure:{kind:'wall',gate:true,material,x,z,yaw:0}};
  await withPreparedFrame(live,live.authority.prepareNativeStructureCommand(command));
  const placed=await withPreparedFrame(live,live.structureCommand(command));
  await withPreparedFrame(live,live.authority.finishNativeStructureCommand(command));
  assert.equal(placed.value,true,placed.rejection);
  assert.deepEqual(live.records.map(row=>row.kind),['farm-arrival','barrier-addition']);
  binding=placed.nativeWorldResources[0].nativeBarrierAdditionBinding;
  await live.records[1].packet.presented;
  const receipt=await live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const checkpoint=prepareWorkerCheckpoint(receipt,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(checkpoint.saved);
  saved=serialize(checkpoint.state);
  original=await runRaid(live,true);
  assert.equal(live.records.find(row=>row.kind==='home-route').resources.bodyId,initialFarm.resources.bodyId);
 }finally{await live.close();}

 let stop,releaseStop;
 const hold=new Promise(resolve=>{releaseStop=resolve;});
 const restored=await nativeProductionAuthority(deserialize(saved),{...options,...savedNativeAuthorityOptions(saved),onReady(record){
  if(record.kind==='farm-arrival-stop'&&!stop){stop=record;return hold;}
 }});
 try{
  await untilProduction(restored,()=>restored.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const receipt=await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const checkpoint=prepareWorkerCheckpoint(receipt,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:2});
  assert(checkpoint.saved);
  const owner=binding.reference.additions[0];
  const ownership=savedNativeAuthorityOptions(serialize(checkpoint.state)).nativeBootstrap.wallOwners;
  assert.deepEqual(ownership.find(row=>row.entityId===owner.entityId)?.ids,binding.nativeIds);
  const farm=restored.records.find(row=>row.kind==='farm-arrival').resources;
  let readyTurns=0;
  const replay=await runRaid(restored,true,()=>{
   if(!stop||readyTurns>=65)return;
   assert.equal(stop.committed,false);
   assert(!restored.records.some(row=>row.kind==='home-route'||row.kind==='animal-crop-route'));
   if(++readyTurns===65)releaseStop();
  });
  assert.equal(readyTurns,65);
  assert.equal(stop.committed,true);
  assert.equal(stop.aborted,false);
  assert.equal(restored.records.filter(row=>row.kind==='farm-arrival-stop').length,1);
  const home=restored.records.find(row=>row.kind==='home-route').resources;
  const {at,worker,publication}=replay.birth;
  assert.equal(publication?.phase,'spawn');
  assert.equal(worker.nativeRouteAdmission,'pending-farm-flight-stop');
  assert(worker.z<z&&worker.z>farm.destination.z);
  assert.equal(home.bodyId,farm.bodyId);
  assert.equal(stop.resources.worldBoundary.effectiveTime,at);
  assert.equal(home.worldBoundary.effectiveTime,at);
  assert.equal(home.sourceRequest.raidSpawnSequence,Number(replay.events.find(event=>event.type==='RaidSpawned').id.split('-').at(-1)));
  assert.deepEqual(home.sourceRequest.pose,{...farm.nativeFarmArrival.sourceRequest.pose,
   x:worker.x,z:worker.z,yaw:worker.heading,runPhase:worker.runPhase,walkPhase:worker.walkPhase,
   carryPhase:worker.carryPhase,runRemaining:worker.runRemaining});
  const raidFacts=result=>result.events.filter(event=>['StructureHit','AnimalLogicalHit','RaidEnded'].includes(event.type))
   .map(({type,simulationTime,targetId})=>[type,simulationTime,targetId]);
  assert.deepEqual(raidFacts(replay),raidFacts(original));
  assert.notEqual(farm.worldBoundary.authorityEpoch,binding.reference.worldBoundary.authorityEpoch);
  assert.deepEqual(Array.from(replay.route.rows.slice(1,3)),Array.from(original.route.rows.slice(1,3)));
  if(material==='piedra'){
   assert.deepEqual(Array.from(original.route.rows.slice(1,3)),Array.from(ungated.route.rows.slice(1,3)));
   assert(Math.abs(crossing(ungated.route)-x)<3);
  }
  const obstacles=owner.proxies.map(proxy=>{
   assert.equal(proxy.yaw,0);
   return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dz])=>({
    x:proxy.x+dx*proxy.halfX,z:proxy.z+dz*proxy.halfZ,
   }));
  });
  for(const observed of [original,replay]){
   const farm=observed.workers.find(row=>row.nativeRouteAdmission==='pending-farm-flight-stop'&&row.z<z);
   const home=observed.workers.find(row=>row.nativeRouteAdmission==='native-home'&&row.z>z);
   assert.equal(farm?.x,-14);
   assert.equal(home?.x,-14);
   assert(observed.workers.some(row=>row.nativeRouteAdmission==='native-home'&&row.z<z));
   assert.equal(observed.route.reference.targetId,ungated.route.reference.targetId);
   crossing(observed.route);
   const {rows,rowWidth,reference}=observed.route;
   for(let i=rowWidth;i<rows.length;i+=rowWidth){
    const from={x:rows[i-rowWidth+1],z:rows[i-rowWidth+2]},to={x:rows[i+1],z:rows[i+2]};
    for(const obstacle of obstacles){
     const distance=sweptFootprintDistance(from,to,obstacle);
     assert(distance+1e-5>=reference.radius,material+' barrier clearance '+distance+' m at segment '+i/rowWidth);
    }
   }
   assert.equal(observed.events.filter(row=>row.type==='StructureHit').length,4);
   assert.equal(observed.events.filter(row=>row.type==='RaidEnded').length,1);
   assert.equal(observed.workers.at(-1).id,state.workers[0].id);
  }
 }finally{releaseStop();await restored.close();}
});

test('a mixed passage corridor restores its only motor and supports the return journeys',async()=>{
 const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desierto983-gated-flight-input.json.gz',import.meta.url))));
 const state=deserialize(fixture.snapshot);
 state.dayPlan.at=105.1;
 const motor=state.structures.find(row=>row.gate),motorId=Number(motor.id.split('-').at(-1));
 const fixedZ=11.55;
 const options={chunkKeys:fixture.chunkKeys,navigationView:fixture.navigationView,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawFarmGate:true};
 async function advance(f){
  const result=await withPreparedFrame(f,f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
  assert.equal(result.rejection,undefined);
  for(const key of result.residency?.missing??[])await withPreparedFrame(f,f.command({kind:'addChunk',key}));
  return {state:JSON.parse(result.snapshot),events:result.events};
 }
 const live=await nativeProductionAuthority(state,options);
 let save,cut,barriers;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const command={kind:'placeStructure',id:'mixed-fixed-passage',structure:{kind:'wall',gate:true,material:'adobe',x:-14,z:fixedZ,yaw:0}};
  await withPreparedFrame(live,live.authority.prepareNativeStructureCommand(command));
  const result=await withPreparedFrame(live,live.structureCommand(command));
  await withPreparedFrame(live,live.authority.finishNativeStructureCommand(command));
  assert.equal(result.value,true,result.rejection);
  barriers=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
  assert.deepEqual(live.snapshot().ledger.entries[command.id],rational(-35));
  for(let i=0;i<15;i++){
   const {state:current}=await advance(live),worker=current.workers[0];
   const opening=current.structures.find(row=>row.id===motor.id).gateOpen;
   if(worker.z<fixedZ&&worker.z>motor.z&&opening>0.15&&opening<0.7){
    cut={worker,opening};
    break;
   }
  }
  assert(cut,'the first crossing reaches the opening motor from the fixed passage');
  const snapshot=await live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const checkpoint=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert(checkpoint.saved);
  save=serialize(checkpoint.state);
 }finally{await live.close();}

 const restored=savedNativeAuthorityOptions(save);
 const fixedId=barriers.reference.additions[0].entityId;
 assert.deepEqual(restored.nativeBootstrap.wallOwners.find(row=>row.entityId===fixedId).ids,barriers.nativeIds);
 const cold=await nativeProductionAuthority(deserialize(save),{...options,...restored});
 try{
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const start=cold.snapshot(),firstDraw=cold.host.inspect().nativeRouteFrame,initial=start.workers[0];
  for(const key of ['id','x','z','heading','walkPhase','runPhase','carryPhase'])assert.equal(initial[key],cut.worker[key],key);
  assert.equal(start.structures.find(row=>row.id===motor.id).gateOpen,cut.opening);
  assert.equal(start.structures.find(row=>row.id===fixedId).gateOpen,undefined);
  const gates=firstDraw.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId);
  assert.deepEqual([...new Set(gates)],[motorId]);
  const farm=firstDraw.bindings.find(row=>row.nativeFarmArrival);
  assert(farm&&farm.relativeTime===0);

  const events=[],homeSamples=[],returnSamples=[];
  let final=null;
  for(let i=0;i<900;i++){
   const turn=await advance(cold),worker=turn.state.workers[0];
   events.push(...turn.events);
   if(worker.nativeRouteAdmission==='native-home')homeSamples.push(worker.z);
   if(!turn.state.raid&&worker.raidReturn) returnSamples.push(worker.z);
   if(events.some(event=>event.type==='RaidEnded')&&worker.nativeRouteAdmission==='native-idle'){final=worker;break;}
  }
  assert(final&&final.id===initial.id&&final.hits===0);
  assert(homeSamples[0]<motor.z&&homeSamples.at(-1)>fixedZ);
  assert(returnSamples[0]>fixedZ&&returnSamples.at(-1)<motor.z);
  const home=cold.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  assert.equal(home.bodyId,farm.nativeFarmArrival.bodyId);
  assert.deepEqual(home.gates.map(row=>row.gateId),[motorId]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(events.filter(event=>event.type==='AnimalLogicalHit').length,4);
  assert.deepEqual(cold.snapshot().ledger,start.ledger);
  assert.deepEqual(cold.faults,[]);
 }finally{await cold.close();}

 const interrupted=await nativeProductionAuthority(deserialize(save),{...options,...restored});
 const ports=new MessageChannel(),holdId=30;
 let replacement,reattached=false;
 try{
  await untilProduction(interrupted,()=>interrupted.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const before=interrupted.snapshot(),worker=before.workers[0];
  interrupted.gpu.device.destroy();
  interrupted.retireResourceEndpoint();
  const hold=await interrupted.authority.quiesceNativeIntentProduction();
  const settled=await interrupted.authority.flushNativeResourcePreparation({allowRetired:true});
  assert(settled.terminal&&settled.callbacksSettled);
  const route=await interrupted.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:23,actorId:Number(worker.id.split('-').at(-1))});
  replacement=await drawFixture({capabilities:{nativeFarmArrivalVersion:1}},{
   intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId},
  });
  const {recoveredWorkerRoute}=await interrupted.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
  const {resources,execution}=recoveredWorkerRoute,ref=resources.nativeFarmArrivalBinding.reference;
  const boundary=ref.worldBoundary,epoch=boundary.effectiveTime,at=execution.executedThrough;
  assert.equal(at,before.elapsed);
  assert.deepEqual(resources.presentation.gates.map(gate=>gate.gateId),[motorId]);
  await assertColdFarmSurfaceRecovery(recoveredWorkerRoute,before,motorId);
  await assert.rejects(interrupted.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  const clock={version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]};
  const span={epoch,semantic:'relative',resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)};
  replacement.client.registerClockBinding(replacement.buffer,{...span,byteOffset:0,nativeFarmArrival:ref});
  replacement.client.registerClockBinding(replacement.buffer,{...span,byteOffset:4,nativeGate:{gateId:motorId,worldBoundary:boundary}});
  const frame=replacement.frame(3,{nativeWorldBoundary:boundary,clock});
  await flush();await replacement.host.idle();replacement.host.present();await frame;
  const proved=await interrupted.authority.checkHeldDraw(holdId,hold,route);
  assert.equal(proved.relativeTime,0);
  assert.deepEqual((proved.nativeGates??[proved]).map(row=>row.nativeGate.gateId),[motorId]);
  await interrupted.attachRecoveredResources(replacement);reattached=true;
  assert.equal(interrupted.authority.resumeNativeIntentProduction(hold),true);
  const next=interrupted.advance(.025);
  assert(next.elapsed>at);
  assert(next.structures.find(row=>row.id===motor.id).gateOpen>cut.opening);
  assert.deepEqual(next.structures.find(row=>row.id===fixedId),before.structures.find(row=>row.id===fixedId));
  assert.deepEqual(next.ledger,before.ledger);
  assert.deepEqual(interrupted.faults,[]);
 }finally{
  if(!reattached){replacement?.client.dispose();await replacement?.host.dispose();}
  ports.port1.close();ports.port2.close();await interrupted.close();
 }
});

test('one prepared gate is paid once, retains Farm and restores from its save',()=>withFarm(async(f,command,chunks)=>{
 const before=f.snapshot();
 await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
 const ready=f.snapshot(),candidate=f.records.find(record=>record.kind==='barrier-addition');
 assert.deepEqual(ready.ledger,before.ledger);
 assert.deepEqual(ready.structures,before.structures);
 const result=await withPreparedFrame(f,f.structureCommand(command));
 assert.equal(result.value,true,result.rejection);
 await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
 const committed=f.snapshot(),binding=result.nativeWorldResources[0].nativeBarrierAdditionBinding;
 const gate=committed.structures.find(entity=>entity.id===binding.reference.gate.entityId);
 assert.equal(gate.gate,true);
 assert.equal(gate.gateOpen,binding.reference.gate.opening);
 assert.equal(committed.structures.length,before.structures.length+1);
 assert.deepEqual(committed.ledger.entries[command.id],{n:'-10',d:'1'});
 assert.equal(result.events.filter(event=>event.type==='PlacementCommitted'&&event.targetId===gate.id).length,1);
 assert.deepEqual(binding.preparedReference,candidate.resources.nativeBarrierAddition);
 assert.equal(new Set(binding.nativeIds).size,3);
 assert.deepEqual(binding.reference.gate.proxies.map(proxy=>proxy.passMask),[0,0,1]);
 await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
 assert.equal((await withPreparedFrame(f,f.structureCommand(command))).value,false);
 await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
 const after=f.advance(.1),worker=after.workers[0],prior=committed.workers[0];
 assert.equal(worker.nativeRouteAdmission,'native-farm-arrival');
 assert.equal(worker.id,prior.id);
 assert.notDeepEqual([worker.x,worker.z],[prior.x,prior.z]);
 assert.deepEqual(f.records.map(record=>record.kind),['farm-arrival','barrier-addition']);
 assert.deepEqual(after.ledger,committed.ledger);
 assert.deepEqual(f.faults,[]);
 const restored=await nativeProductionAuthority(after,{chunkKeys:chunks});
 try{
  await untilProduction(restored,()=>restored.records.some(record=>record.kind==='farm-arrival'&&record.committed));
  const next=restored.snapshot();
  assert.deepEqual(next.structures.find(entity=>entity.id===gate.id),gate);
  assert.deepEqual(next.ledger,after.ledger);
  assert.equal(next.workers[0].id,worker.id);
  assert.equal(next.workers[0].nativeRouteAdmission,'native-farm-arrival');
  assert.notEqual(restored.records[0].resources.worldBoundary.authorityEpoch,binding.reference.worldBoundary.authorityEpoch);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
}));

for(const [material,cost] of [['adobe',35],['piedra',80]])test(`fixed ${material} passage adopts its authored barriers and reloads without a motor`,()=>withFarm(async(f,command,chunks)=>{
 const before=f.snapshot(),oldFarm=f.records.find(row=>row.kind==='farm-arrival');
 await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
 const proposed=f.records.find(row=>row.kind==='barrier-addition');
 assert(proposed?.packet,'the ordinary purchase must prepare a native draw');
 const prepared=proposed.resources.nativeBarrierAddition;
 assert.equal(prepared.version,5);
 assert.deepEqual(f.snapshot().structures,before.structures);
 assert.deepEqual(f.snapshot().ledger,before.ledger);
 const invalid=structuredClone(prepared);invalid.additions[0].proxies[2].passMask=0;
 assert.throws(()=>copyNativeBarrierAdditionReference(invalid),/Invalid native gate proxy/);
 const result=await withPreparedFrame(f,f.structureCommand(command));
 assert.equal(result.value,true,result.rejection);
 await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
 await proposed.packet.presented;
 const acquired=result.nativeWorldResources[0].nativeBarrierAdditionBinding,after=f.snapshot();
 const gate=after.structures.find(row=>row.gate&&row.material===material);
 assert(gate);
 assert.equal(gate.gateOpen,undefined);
 assert.deepEqual(acquired.preparedReference,prepared);
 assert.deepEqual(acquired.reference.additions,[{entityId:gate.id,proxies:fixedGateProxies(gate)}]);
 assert.deepEqual(acquired.reference.additions[0].proxies.map(row=>row.passMask),[0,0,1]);
 assert.equal(new Set(acquired.nativeIds).size,3);
 assert.deepEqual(after.ledger.entries[command.id],rational(-cost));
 assert.equal(result.events.filter(row=>row.type==='PlacementCommitted').length,1);
 assert.equal(f.command(command).value,false);
 assert.deepEqual(f.snapshot().ledger,after.ledger);
 const next=f.advance(.1);await f.present();
 assert.notDeepEqual([next.workers[0].x,next.workers[0].z],[after.workers[0].x,after.workers[0].z]);
 assert.equal(f.records.filter(row=>row.kind==='farm-arrival').length,1);
 const receipt=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 const checkpoint=prepareWorkerCheckpoint(receipt,{slotId:after.slotId,policy:{nativeAuthority:true},savedAt:1});
 assert(checkpoint.saved);
 const saved=checkpoint.state,options=savedNativeAuthorityOptions(serialize(saved));
 let removalReady,releaseReady;
 const hold=new Promise(resolve=>{releaseReady=resolve;});
 const restored=await nativeProductionAuthority(saved,{...options,chunkKeys:options.chunkKeys??chunks,onReady(record){
  if(record.resources.nativeBarrierAddition?.removal&&!removalReady){removalReady=record;return hold;}
 }});
 try{
  await untilProduction(restored,()=>restored.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const ready=restored.records.find(row=>row.kind==='farm-arrival');
  assert.notEqual(ready.resources.worldBoundary.authorityEpoch,oldFarm.resources.worldBoundary.authorityEpoch);
  assert.deepEqual(restored.snapshot().structures.find(row=>row.id===gate.id),gate);
  assert.deepEqual(restored.snapshot().ledger,after.ledger);
  const restoredWorld=restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint;
  assert.deepEqual(restoredWorld.wallOwners,receipt.nativeAuthorityCheckpoint.wallOwners);
  assert.deepEqual(restoredWorld.spatialState.barriers,receipt.nativeAuthorityCheckpoint.spatialState.barriers);
  const command={kind:'removeWall',id:'native-fixed-passage-removal',targetId:gate.id};
  assert.equal(restored.command(command).value,false,'fixed gate removal requires a prepared frame');
  const waiting=restored.authority.prepareNativeStructureCommand(command);
  waiting.catch(()=>{});
  await untilProduction(restored,()=>removalReady?.packet,{publish:false});
  const prepared=removalReady.resources.nativeBarrierAddition;
  assert.equal(prepared.version,6);
  assert.deepEqual(prepared.removal,{entityId:gate.id,nativeIds:acquired.nativeIds,proxies:fixedGateProxies(gate)});
  assert.deepEqual(restored.snapshot().structures.find(row=>row.id===gate.id),gate);
  assert.deepEqual(restored.snapshot().ledger,after.ledger);
  assert.deepEqual(restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers,restoredWorld.spatialState.barriers);
  releaseReady();await withPreparedFrame(restored,waiting);
  if(material==='adobe'){
   await withPreparedFrame(restored,restored.authority.finishNativeStructureCommand(command));
   assert(removalReady.aborted);
   assert.deepEqual(restored.snapshot().ledger,after.ledger);
   assert.deepEqual(restored.snapshot().structures.find(row=>row.id===gate.id),gate);
   await withPreparedFrame(restored,restored.authority.prepareNativeStructureCommand(command));
  }
  const removed=await withPreparedFrame(restored,restored.structureCommand(command));
  await withPreparedFrame(restored,restored.authority.finishNativeStructureCommand(command));
  assert.equal(removed.value,true,removed.rejection);
  assert.deepEqual(removed.nativeWorldResources[0].nativeBarrierAdditionBinding.nativeIds,acquired.nativeIds);
  assert.equal(removed.events.filter(row=>row.type==='WallRemoved'&&row.targetId===gate.id).length,1);
  const savedAfterRemoval=restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert(!JSON.parse(savedAfterRemoval.snapshot).structures.some(row=>row.id===gate.id));
  assert.deepEqual(savedAfterRemoval.nativeAuthorityCheckpoint.spatialState.barriers,
   restoredWorld.spatialState.barriers.filter(row=>!acquired.nativeIds.includes(row.id)));
  assert.equal(savedAfterRemoval.nativeAuthorityCheckpoint.spatialState.nextBarrierId,restoredWorld.spatialState.nextBarrierId);
  assert.deepEqual(restored.snapshot().ledger.entries[command.id],rational(cost));
  assert.equal(restored.command(command).value,false);
  assert.equal(restored.records.filter(row=>row.kind==='farm-arrival').length,1);
  const removedSave=prepareWorkerCheckpoint(savedAfterRemoval,{slotId:after.slotId,policy:{nativeAuthority:true},savedAt:2});
  assert(removedSave.saved);
  const reopened=await nativeProductionAuthority(removedSave.state,savedNativeAuthorityOptions(serialize(removedSave.state)));
  try{
   await untilProduction(reopened,()=>reopened.records.some(row=>row.kind==='farm-arrival'&&row.committed));
   const world=reopened.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint;
   assert.deepEqual(world.wallOwners,savedAfterRemoval.nativeAuthorityCheckpoint.wallOwners);
   assert.deepEqual(world.spatialState.barriers,savedAfterRemoval.nativeAuthorityCheckpoint.spatialState.barriers);
   assert.equal(world.spatialState.nextBarrierId,savedAfterRemoval.nativeAuthorityCheckpoint.spatialState.nextBarrierId);
   assert.deepEqual(reopened.snapshot().ledger.entries[command.id],rational(cost));
   assert.deepEqual(reopened.faults,[]);
  }finally{await reopened.close();}
  const last=restored.snapshot().workers[0];
  assert.equal(last.nativeRouteAdmission,'native-farm-arrival');
  const next=restored.advance(.1).workers[0];
  assert.notDeepEqual([next.x,next.z],[last.x,last.z]);
  assert.deepEqual([...f.faults,...restored.faults],[]);
 }finally{releaseReady();await restored.close();}
},material));

for(const material of ['zarzas','adobe'])test(`cancelling a ${material} gate after resource preparation keeps the previous world and balance`,()=>withFarm(async(f,command)=>{
 const before=f.snapshot();
 await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
 const candidate=f.records.find(record=>record.kind==='barrier-addition');
 await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
 const after=f.advance(.1);
 assert.equal(candidate.committed,false);
 assert.equal(candidate.aborted,true);
 assert.deepEqual(after.structures,before.structures);
 assert.deepEqual(after.ledger,before.ledger);
 assert.equal(after.workers[0].nativeRouteAdmission,'native-farm-arrival');
 assert.notDeepEqual([after.workers[0].x,after.workers[0].z],[before.workers[0].x,before.workers[0].z]);
 assert.deepEqual(f.faults,[]);
},material));

test('cold restore honors the native proxy triplet of a purchased rotated gate',async()=>{
 const snapshot=gunzipSync(readFileSync(new URL('./fixtures/desierto712-native-gate-prehire.json.gz',import.meta.url))).toString();
 const state=deserialize(snapshot),before=state.workerNativeAuthorityCheckpoint;
 const [owner]=before.wallOwners,gate=state.structures.find(row=>row.id===owner.entityId);
 assert.deepEqual(owner.ids,[1,2,3]);
 assert.equal(gate.gateOpen,0);
 const js=spatialStructureBarriers(gate).map((row,i)=>({id:owner.ids[i],...Object.fromEntries(
  Object.entries(row).map(([key,value])=>[key,Math.fround(value)]))}));
 assert.notEqual(js[0].halfX,before.spatialState.barriers[0].halfX);
 const f=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(snapshot),emptyBeastPhysics:true});
 try{
  const after=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint;
  assert.deepEqual(after.spatialState,before.spatialState);
  assert.deepEqual(after.wallOwners,before.wallOwners);
  assert.deepEqual(f.snapshot().structures,state.structures);
  assert.deepEqual(f.snapshot().ledger,state.ledger);
  const command={kind:'removeWall',id:'remove-restored-paid-gate',targetId:gate.id};
  await withPreparedFrame(f,f.authority.prepareNativeStructureCommand(command));
  const result=await withPreparedFrame(f,f.structureCommand(command));
  await withPreparedFrame(f,f.authority.finishNativeStructureCommand(command));
  assert.equal(result.value,true,result.rejection);
  assert.deepEqual(result.nativeWorldResources[0].nativeBarrierAdditionBinding.nativeIds,owner.ids);
  const removed=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint;
  assert.deepEqual(removed.wallOwners,[]);
  assert.deepEqual(removed.spatialState.barriers,[]);
  assert.equal(removed.spatialState.nextBarrierId,before.spatialState.nextBarrierId);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
 const legacy=structuredClone(state);
 legacy.workerNativeAuthorityCheckpoint.spatialState.barriers=js;
 const legacyOptions=savedNativeAuthorityOptions(serialize(legacy)),old=await nativeProductionAuthority(legacy,legacyOptions);
 try{assert.deepEqual(old.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState.barriers,js);}
 finally{await old.close();}
 for(const alter of [
  checkpoint=>{checkpoint.spatialState.barriers[1].halfX+=.01;},
  checkpoint=>{checkpoint.spatialState.barriers[2].passMask=0;},
  checkpoint=>{checkpoint.wallOwners[0].ids.reverse();}
 ]){
  const broken=structuredClone(state);
  alter(broken.workerNativeAuthorityCheckpoint);
  await assert.rejects(nativeProductionAuthority(broken,savedNativeAuthorityOptions(serialize(broken))),/Native world bootstrap reconstruction mismatch/);
 }
});
