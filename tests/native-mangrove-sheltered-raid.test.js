import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {recoverRouteAfterRuin} from './helpers/native-center-ruin-recovery.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {settledMixedFlightStartup} from '../src/app/webgpu-native-startup.js';
import {deserialize,serialize,validateSnapshot} from '../src/persistence/snapshots.js';
import {nativeRaidFlightCheckpointActors} from '../src/simulation/native-raid-flight-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {sameNativeAnimalCropReference} from '../src/world/native-animal-crop-resource.js';
import {sameNativeHomeRouteReference} from '../src/world/native-home-route.js';
import {sameNativeHomeArrivalAttestation} from '../src/world/native-home-arrival.js';
import {CENTER_COLLAPSE_SECONDS} from '../src/simulation/rules.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {nativeGateFlightLayout,nativeMovingHomeCenterRaid,nativeShelteredNightCenterTarget} from '../src/simulation/raids.js';
import {fixture as drawFixture,flush,pair} from './helpers/remote-webgpu-fixture.js';

test('the estuary lion preserves the civil Home body when it spawns after the Palisade crossing',async()=>{
 const saved=gunzipSync(readFileSync(new URL('./fixtures/native-estuary-pre-lion-home.json.gz',import.meta.url))).toString();
 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const {initial}=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 let held,release,oldHome,flightHome;
 const ready=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(deserialize(initial.snapshot),{...initial,nativeWorkerLifecycle:true,drawFarmGate:true,
  async onReady(record){
   if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence){
    held=record;
    await ready;
   }
  },
  onCommit(record,receipt){
   if(record.kind==='home-route'){
    const binding=receipt.nativeHomeRouteBinding;
    if(binding.reference.sourceRequest?.homeFlightSourceSequence)flightHome=binding;
    else oldHome=binding;
   }
  }});
 const events=[];
 const advance=async(fixture=f,log=events)=>{
  let done=false;
  const pending=Promise.resolve().then(()=>fixture.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true}));
  pending.finally(()=>{done=true;}).catch(()=>{});
  await untilProduction(fixture,()=>done,{publish:false});
  const result=await pending;
  assert.equal(result.rejection,undefined);
  log.push(...result.events);
  return result;
 };
 let savedFlight;
 try{
  await untilProduction(f,()=>oldHome,{publish:false});
  for(let i=0;i<8&&!events.some(event=>event.type==='RaidSpawned');i++)await advance();
  await untilProduction(f,()=>held,{publish:false});
  const spawn=events.find(event=>event.type==='RaidSpawned'),state=f.snapshot(),[worker]=state.workers,[lion]=state.raid.animals;
  assert.equal(spawn.simulationTime,2132.678094768564);
  assert.equal(worker.profile,'olderFemale');
  assert.equal(worker.status,'fleeing');
  assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
  assert.equal(lion.species,'lion');
  assert.equal(lion.targetId,state.structures[0].id);
  assert.equal(state.structures.find(row=>row.gate).gateOpen,1);
  assert(nativeMovingHomeCenterRaid(state,lion));
  assert.equal(nativeShelteredNightCenterTarget(state,lion,state.structures[0]),false);
  // Returning home is legal independently of the leaf. The gate layout
  // is the predicate that verifies the settled leaf and the raid origin.
  assert(nativeGateFlightLayout(state,lion));
  const unsupported=structuredClone(state);
  const gate=unsupported.structures.find(row=>row.gate);
  gate.gateOpen=.99;
  assert.equal(nativeGateFlightLayout(unsupported,unsupported.raid.animals[0]),false);
  gate.gateOpen=1;
  unsupported.events=unsupported.events.filter(event=>event.id!==spawn.id);
  assert.equal(nativeGateFlightLayout(unsupported,unsupported.raid.animals[0]),false);
  const source=held.resources.nativeHome.sourceRequest;
  assert.equal(source.bodyId,oldHome.reference.bodyId);
  assert.equal(source.homeFlightSourceSequence,oldHome.assignmentSequence);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.deepEqual([source.pose.x,source.pose.z,source.pose.walkPhase],[worker.x,worker.z,worker.walkPhase]);
  const waiting=await advance();
  assert.equal(waiting.saveAvailable,false);
  assert.equal(held.committed,false);
  assert.deepEqual(f.snapshot().workers[0],worker);
  assert.deepEqual(f.snapshot().raid.animals[0],lion);
  release();
  await untilProduction(f,()=>flightHome,{publish:false});
  assert.equal(flightHome.reference.bodyId,oldHome.reference.bodyId);
  assert.notEqual(flightHome.assignmentSequence,oldHome.assignmentSequence);
  let shared;
  for(let i=0;i<1000&&!events.some(event=>event.type==='RaidEnded');i++){
   await f.present();
   const frame=f.host.inspect().nativeRouteFrame,animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='center');
   if(!shared&&animal){
    const home=frame.bindings.find(row=>row.nativeHome);
    assert(home);
    assert.equal(home.nativeHome.bodyId,oldHome.reference.bodyId);
    assert.notEqual(animal.nativeAnimalCrop.bodyId,home.nativeHome.bodyId);
    assert.equal(animal.relativeTime,0);
    assert.equal(captureNativeRoutePickFrame(f.host.inspect()).getAnimalCropAge(animal.nativeAnimalCrop),0);
    shared=frame;
   }
   if(!savedFlight&&animal?.relativeTime>.05&&frame.bindings.some(row=>row.nativeHome)){
    const receipt=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const checkpoint=prepareWorkerCheckpoint(receipt,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert.equal(checkpoint.saved,true);
    savedFlight=serialize(checkpoint.state);
   }
   await advance();
  }
  assert(shared&&savedFlight);
  const final=f.snapshot(),hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(events.filter(event=>event.type==='AnimalRetreating').length,1);
  assert.equal(hits.length,4);
  assert.equal(new Set(hits.map(hit=>hit.attackId)).size,4);
  assert(hits.every(hit=>hit.targetId===state.structures[0].id));
  assert.equal(final.structures[0].hp,185);
  assert.equal(final.structures.find(row=>row.gate).hp,120);
  assert.equal(final.workers[0].status,'home');
  assert.equal(final.workers[0].hits,0);
  assert(f.records.some(record=>record.kind==='home-arrival'&&record.committed));
  assert.deepEqual(f.faults,[]);
 }finally{release();await f.close();}
 const disk=deserialize(savedFlight),{marker}=nativeRaidFlightCheckpointActors(disk,disk.workerNativeAuthorityCheckpoint.raidFlight);
 assert.deepEqual(marker.gate,{id:disk.structures[1].id,opening:1,reservedByHome:false});
 const forged={...marker,gate:{id:marker.gate.id,opening:marker.gate.opening}};
 assert.throws(()=>nativeRaidFlightCheckpointActors(disk,forged),/saved cohort/);
 assert.deepEqual(settledMixedFlightStartup(disk),marker);
 const restored=prepareSavedWorkerCheckpoint(savedFlight,catalog,{normalizeForStart:true}).initial;
 const replacement=await nativeProductionAuthority(deserialize(restored.snapshot),{...restored,nativeWorkerLifecycle:true,drawFarmGate:true});
 try{
  const both=()=>{
   const frame=replacement.host.inspect().nativeRouteFrame,home=frame?.bindings.find(row=>row.nativeHome),
    approach=frame?.bindings.find(row=>row.nativeAnimalCrop);
   return home&&approach&&{frame,home,approach};
  };
  await untilProduction(replacement,both);
  const {frame,home,approach}=both(),picking=captureNativeRoutePickFrame(replacement.host.inspect());
  assert.equal(frame.clockElapsed,marker.at);
  assert.equal(picking.getHomeElapsed(home.nativeHome),0);
  assert.equal(picking.getAnimalCropAge(approach.nativeAnimalCrop),0);
  assert.equal(home.nativeHome.sourceRequest.raidSpawnSequence,marker.spawnSequence);
  assert.deepEqual([approach.nativeAnimalCrop.x,approach.nativeAnimalCrop.z,approach.nativeAnimalCrop.phase],
   [marker.animalPose.x,marker.animalPose.z,marker.animalPose.phase]);
  assert.notEqual(home.nativeHome.bodyId,approach.nativeAnimalCrop.bodyId);
  const remaining=[];
  for(let i=0;i<1000&&!remaining.some(event=>event.type==='RaidEnded');i++){
   const result=await advance(replacement,remaining);
   for(const key of result.residency?.missing??[])await replacement.command({kind:'addChunk',key});
  }
  assert.equal(remaining.filter(event=>event.type==='RaidSpawned').length,0);
  assert.equal(remaining.filter(event=>event.type==='AnimalLogicalHit').length,4);
  assert.equal(remaining.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(replacement.snapshot().structures[0].hp,185);
  assert.equal(replacement.snapshot().workers[0].status,'home');
  assert.deepEqual(replacement.faults,[]);
 }finally{await replacement.close();}
});

test('the first estuary night retains a paid closed Palisade through a sheltered center raid',async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome:'manglares',culture:'suajili',mangroveNetwork:true,mangroveSettlementVersion:2});
 const {state,nav,session}=opening,[center]=state.structures;
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 nav.setActiveBounds(bounds);
 const chunkKeys=session.core.captureResidentChunks().keys,navigationView={bounds,...nav.raidView};
 await opening.dispose();
 let firstRoute,release;
 const ready=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,drawFarmGate:true,
  async onReady(record){if(record.kind==='animal-crop-route'&&!firstRoute){firstRoute=record;await ready;}}});
 const settle=async pending=>{
  let done=false;
  Promise.resolve(pending).finally(()=>{done=true;}).catch(()=>{});
  await untilProduction(f,()=>done,{publish:false});
  return pending;
 };
 const submit=async command=>{
  const result=await settle(f.command(command));
  assert.equal(result.rejection,undefined);
  return result;
 };
 const advance=seconds=>submit({kind:'advance',seconds,steps:1,nightFastForward:true});
 try{
  const command={kind:'placeStructure',id:'estuary-night-palisade',
   structure:{kind:'wall',material:'empalizada',gate:true,x:86,z:2,yaw:Math.PI/2}};
  await settle(f.authority.prepareNativeStructureCommand(command));
  assert.equal((await settle(f.structureCommand(command))).value,true);
  await settle(f.authority.finishNativeStructureCommand(command));
  await submit({kind:'pause',reason:'hiring'});
  const hire=await submit({kind:'hire',id:'estuary-first-night-hire',selection:{youngMale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'));
  const events=[];
  let gateAtSpawn,workerAtSpawn,drawnOrigin,finished,recovered;
  for(let step=0;step<2200&&!finished;step++){
   const before=f.snapshot();
   const result=await advance(before.time<1||before.raid?.animals.length ? .05 : 1);
   events.push(...result.events);
   if(result.events.some(event=>event.type==='RaidSpawned')){
    await untilProduction(f,()=>firstRoute,{publish:false});
    const waiting=f.snapshot(),[animal]=waiting.raid.animals;
    gateAtSpawn=waiting.structures.find(row=>row.gate);
    workerAtSpawn=waiting.workers[0];
    assert.equal(gateAtSpawn.gateOpen,0);
    assert.equal(workerAtSpawn.status,'home');
    assert.equal(workerAtSpawn.nativeRouteAdmission,undefined);
    assert.equal(animal.targetId,center.id);
    assert.equal(firstRoute.committed,false);
    assert(nativeShelteredNightCenterTarget(waiting,animal,waiting.structures[0]));
    const unsupported=structuredClone(waiting);
    const supported=()=>nativeShelteredNightCenterTarget(unsupported,unsupported.raid.animals[0],unsupported.structures[0]);
    const gate=unsupported.structures.find(row=>row.gate);
    gate.gateOpen=.25;
    assert.equal(supported(),false);
    gate.gateOpen=0;
    unsupported.workers[0].status='fleeing';
    assert.equal(supported(),false);
    assert(!(await advance(.05)).events.some(event=>event.type==='StructureHit'));
    assert.equal(firstRoute.committed,false);
    const sameAnimal=f.snapshot().raid.animals[0];
    assert.deepEqual([sameAnimal.x,sameAnimal.z,sameAnimal.motionPhase],[animal.x,animal.z,animal.motionPhase]);
    release();
    await untilProduction(f,()=>firstRoute.committed,{publish:false});
    await untilProduction(f,()=>{
     drawnOrigin=f.host.inspect().nativeRouteFrame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='center');
     return !!drawnOrigin;
    },{publish:false});
    assert.equal(drawnOrigin.relativeTime,0);
   }
   if(gateAtSpawn){
    const current=f.snapshot();
    assert.deepEqual(current.structures.find(row=>row.gate),gateAtSpawn);
    assert.deepEqual(current.workers[0],workerAtSpawn);
    const ref=firstRoute.cropBinding?.reference;
    if(ref&&!recovered&&current.elapsed>ref.worldBoundary.effectiveTime+.1){
     const [animal]=current.raid.animals;
     f.gpu.device.destroy();f.retireResourceEndpoint();
     const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
     const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true});
     assert(retired.terminal&&retired.callbacksSettled);
     const route=await f.authority.terminalWorkerRoute();
     assert.deepEqual(route,{kind:26,actorId:ref.actorId});
     const [authorityPort,drawPort]=pair();
     const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
     let attached=false;
     try{
      const {recoveredWorkerRoute:{execution}}=await f.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
      assert.equal(execution.executedThrough,current.elapsed);
      assert.deepEqual(execution.binding.reference,ref);
      assert.deepEqual(execution.binding.preparedReference,firstRoute.cropBinding.preparedReference);
      assert.equal(execution.binding.assignmentSequence,firstRoute.cropBinding.assignmentSequence);
      assert.deepEqual(execution.binding.gateIds,[]);
      assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
      const epoch=ref.worldBoundary.effectiveTime;
      draw.client.registerClockBinding(draw.buffer,{byteOffset:0,semantic:'relative',epoch,nativeAnimalCrop:ref,
       resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
      await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
      const frame=draw.frame(0,{nativeWorldBoundary:ref.worldBoundary,
       clock:{...f.clock,elapsed:current.elapsed,safeUntil:current.elapsed,paused:true,segments:[]}});
      await flush();await draw.host.idle();draw.host.present();await frame;
      const witness=await f.authority.checkHeldDraw(30,hold,route);
      const age=floorFloat32(current.elapsed-epoch);
      assert(age>0);
      assert.equal(witness.relativeTime,age);
      assert.equal(captureNativeRoutePickFrame(draw.host.inspect()).getAnimalCropAge(ref),age);
      await f.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});attached=true;
      assert(f.authority.resumeNativeIntentProduction(hold));
      recovered=witness;
     }finally{if(!attached){draw.client.dispose();await draw.host.dispose();}}
    }
    if(result.events.some(event=>event.type==='RaidEnded'))finished=current;
   }
  }
  assert(finished&&drawnOrigin&&recovered);
  assert.equal(finished.raid,null);
  const strikes=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.deepEqual(strikes.map(event=>event.targetId),[center.id,center.id]);
  assert.equal(new Set(strikes.map(event=>event.attackId)).size,2);
  assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>event.targetId),[center.id,center.id]);
  assert.equal(events.filter(event=>event.type==='AnimalRetreating').length,1);
  const motions=f.records.filter(record=>record.cropBinding);
  assert.deepEqual(motions.map(record=>record.cropBinding.reference.purpose),['center','center','center','center','retreat']);
  assert(motions.every(record=>record.committed&&record.cropBinding.reference.bodyId===drawnOrigin.nativeAnimalCrop.bodyId));
  assert.deepEqual(f.faults,[]);
 }finally{release();await f.close();}
});

for(const [biome,seed,estuaryGate] of [['manglares',123],['gran-rio',712],['volcanes',712],['gran-canon',712],['manglares',712,true]])test(`the ${estuaryGate?'gated estuary':biome} introductory raids present every center strike and withdrawal`,async()=>{
 const canyon=biome==='gran-canon',inland=biome==='gran-rio'||biome==='volcanes',strikes=[2,3,4,4,1];
 const selection=estuaryGate?{youngMale:1}:{olderFemale:1};
 const opening=await createSpatialCampaignOpening({seed,biome,culture:estuaryGate?'suajili':'mapungubwe',slotId:`${biome}-first-night`,
  ...(biome==='manglares'?{mangroveNetwork:true,mangroveSettlementVersion:2}:{})});
 const state=opening.state,[center]=state.structures,[village]=state.villages;
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 opening.nav.setActiveBounds(bounds);
 const chunkKeys=opening.session.core.captureResidentChunks().keys;
 const navigationView={bounds,...opening.nav.raidView};
 await opening.dispose();

 let held,release,heldFlight,heldRuin,ruin,ruinFrame,checkedRuin=false;
 const ready=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,drawFarmGate:estuaryGate===true,
  async onReady(record){
   if(record.kind==='animal-crop-route'&&!held){held=record;await ready;}
   if(!canyon&&record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence&&!heldFlight)
    await new Promise(resolve=>{heldFlight={record,release:resolve};});
   if(record.kind==='center-ruin')await new Promise(resolve=>{heldRuin={record,release:resolve};});
  },onCommit(record,receipt){
   if(record.kind==='center-ruin'){
    assert.equal(ruin,undefined);
    ruin=receipt.nativeCenterRuin;
   }
  }});
 const events=[],submitted=new Map();
 const rememberDraw=()=>{
  const frame=f.host.inspect().nativeRouteFrame;
  if(ruin&&frame?.worldBoundary.ticket===ruin.acquired.ticket)ruinFrame??=frame;
  const binding=frame?.bindings.find(row=>row.nativeAnimalCrop);
  const ticket=binding?.nativeAnimalCrop.worldBoundary.ticket;
  if(ticket&&!submitted.has(ticket))submitted.set(ticket,binding.relativeTime);
 };
 const settle=async pending=>{
  if(pending instanceof Promise){
   let settled=false;
   pending.then(()=>{settled=true;},()=>{settled=true;});
   for(let frame=0;frame<1000&&!settled;frame++){
    await f.present();rememberDraw();
    assert.deepEqual(f.faults,[]);
    if(heldRuin&&!checkedRuin){
     const {record}=heldRuin,source=record.resources.nativeCenterRuin;
     assert(source.retreat);
     assert.equal(source.center,center.id);
     const before=f.host.inspect().nativeRouteFrame;
     for(let wait=0;wait<3;wait++)await f.present();
     assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.ticket,source.previous.ticket);
     assert.equal(f.host.inspect().nativeRouteFrame.clockElapsed,before.clockElapsed);
     assert(!settled&&!record.committed&&!ruin);
     checkedRuin=true;heldRuin.release();
    }
   }
   assert(settled);
  }
  return pending;
 };
 const submit=async command=>{
  const result=await settle(command.kind==='placeStructure'?f.structureCommand(command):f.command(command));
  assert.equal(result.rejection,undefined);
  events.push(...result.events);
  return result;
 };
 const advance=seconds=>submit({kind:'advance',seconds,steps:1,nightFastForward:true});
 async function presentAbsence(state){
  const {elapsed}=state;
  const {client,host}=f,nativeWorldBoundary=client.requiredNativeWorldBoundary();
  const previous=host.inspect().nativeRouteFrame;
  assert(previous.bindings.some(binding=>binding.nativeAnimalCrop?.purpose==='retreat'));
  const worker=state.workers[0];
  const home=canyon&&state.result==='defeat'&&worker?.nativeRouteAdmission==='native-home'?
   f.records.findLast(record=>record.kind==='home-route'&&record.committed&&record.resources.nativeHome.actorId===Number(worker.id.split('-').at(-1))):null;
  client.beginFrame({nativeWorldBoundary});
  const encoder=client.device.createCommandEncoder();
  const pass=encoder.beginRenderPass({colorAttachments:[{view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
  if(home){pass.setPipeline(f.pipeline);pass.setBindGroup(0,home.homeGroup??f.group);pass.draw(3);}
  pass.end();
  client.device.queue.submit([encoder.finish()]);
  const frame=client.endFrame({nativeWorldBoundary,clock:{...f.clock,elapsed,safeUntil:elapsed,segments:[],paused:true}});
  let settled=false;
  frame.finally(()=>{settled=true;}).catch(()=>{});
  await untilProduction(f,()=>settled);
  await frame;
  const draw=host.inspect().nativeRouteFrame;
  assert.equal(draw.clockElapsed,elapsed);
  assert(draw.sequence>previous.sequence);
  if(home){
   assert.equal(draw.bindings.length,1);
   const [binding]=draw.bindings;
   assert.equal(binding.nativeHome.bodyId,home.resources.nativeHome.bodyId);
   assert(binding.relativeTime>0);
   assert.equal(captureNativeRoutePickFrame(host.inspect()).getHomeElapsed(binding.nativeHome),binding.relativeTime);
  }else assert.deepEqual(draw.bindings,[]);
 }
 try{
  let gate;
  if(estuaryGate){
   const command={kind:'placeStructure',id:'introductory-estuary-palisade',
    structure:{kind:'wall',material:'empalizada',gate:true,x:86,z:2,yaw:Math.PI/2}};
   await settle(f.authority.prepareNativeStructureCommand(command));
   assert.equal((await submit(command)).value,true);
   await settle(f.authority.finishNativeStructureCommand(command));
   gate=f.snapshot().structures.find(row=>row.gate);
   assert.equal(gate.gateOpen,0);
  }
  if(inland){
   const planted=await submit({kind:'plant',id:`${biome}-paid-millet`,species:'mijo',x:center.x+4,z:center.z-7});
   assert.equal(planted.value,true);
   const opened=await submit({kind:'openInitialHiring'});
   assert(JSON.parse(opened.snapshot).pauses.includes('hiring'));
  }else await submit({kind:'pause',reason:'hiring'});
  await submit({kind:'hire',id:`${biome}-paid-hire`,selection});
  let current=f.snapshot(),testedHeld=false,testedFlight=false,sharedDraw=null,savedFlight=null,savedRhinoRetreat=null;
  for(let i=0;i<2400*strikes.length&&current.day<=strikes.length&&!current.result;i++){
   if(current.pauses.includes('hiring')){
    const hired=await submit({kind:'hire',id:`${biome}-paid-hire-${current.day}`,selection});
    current=JSON.parse(hired.snapshot);
    assert.equal(current.workers.length,1);
   }
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(current.raid)rememberDraw();
   if(heldFlight&&!testedFlight){
    const before=f.snapshot(),[worker]=before.workers,[animal]=before.raid.animals;
    const {record}=heldFlight,source=record.resources.nativeHome.sourceRequest;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    assert.equal(source.bodyId,record.resources.nativeHome.bodyId);
    assert.equal(record.resources.runSpeed,1.6*1.5);
    const waiting=await submit({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    current=JSON.parse(waiting.snapshot);
    assert.equal(waiting.stepsExecuted,2);
    assert.equal(waiting.saveAvailable,false);
    assert.equal(record.committed,false);
    for(const [original,confirmed] of [[worker,current.workers[0]],[animal,current.raid.animals[0]]])
     for(const key of ['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining','motionPhase'])
      assert.equal(confirmed[key],original[key]);
    heldFlight.release();
    for(let pass=0;pass<300&&!record.committed;pass++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(record.committed,true);
    const flightRow=()=>f.host.inspect().nativeRouteFrame?.bindings.find(row=>row.nativeHome?.sourceRequest?.homeFlightSourceSequence&&row.semantic==='relative');
    assert.equal(flightRow(),undefined,'the first RAF is still retained');
    current=JSON.parse((await submit({kind:'advance',seconds:.05,steps:1,nightFastForward:false})).snapshot);
    await f.present();
    const origin=flightRow();
    assert(origin);
    assert(f.host.inspect().nativeRouteFrame.clockElapsed>origin.executionEpoch);
    assert.equal(origin.relativeTime,0);
    assert.equal(captureNativeRoutePickFrame(f.host.inspect()).getHomeElapsed(origin.nativeHome),0);
    testedFlight=true;
   }
   if(current.day===4&&current.raid){
    const frame=f.host.inspect().nativeRouteFrame;
    const home=frame?.bindings.find(row=>row.nativeHome?.sourceRequest?.homeFlightSourceSequence&&row.semantic==='relative');
    const animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='center'&&row.semantic==='relative');
    if(home&&animal){
     sharedDraw??={home:home.nativeHome,homeAge:home.relativeTime,animal:animal.nativeAnimalCrop,age:animal.relativeTime};
     if(!savedFlight&&animal.relativeTime>.05){
      const result=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
      const checkpoint=prepareWorkerCheckpoint(result,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
      assert.equal(checkpoint.saved,true);
      const restored=deserialize(serialize(checkpoint.state));
      savedFlight=nativeRaidFlightCheckpointActors(restored,restored.workerNativeAuthorityCheckpoint.raidFlight);
     }
    }
   }
   if(canyon&&!savedRhinoRetreat&&current.day===5&&current.raid?.animals[0].status==='retreating'){
    const frame=f.host.inspect().nativeRouteFrame;
    if(frame?.bindings.some(row=>row.nativeHome)&&frame.bindings.some(row=>row.nativeAnimalCrop?.purpose==='retreat')){
     const ack=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
     const saved=prepareWorkerCheckpoint(ack,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
     assert.equal(saved.saved,true);
     savedRhinoRetreat=serialize(saved.state);
    }
   }
   const beforeBirth=estuaryGate&&current.nightPlan?.at-current.time;
   let result;
   try{result=await advance(current.time<1||current.raid?.animals.length||beforeBirth>0&&beforeBirth<6 ? .05 : 1);}
   catch(error){
    if(!estuaryGate)throw error;
    throw new Error(`Estuary night ${current.day}, t=${current.elapsed}, workers ${current.workers.map(w=>w.status).join(', ')}, gate ${current.structures.find(row=>row.gate)?.gateOpen}: ${error.message}`,{cause:error});
   }
   current=JSON.parse(result.snapshot);
   if(result.events.some(event=>event.type==='RaidEnded')){
    if(canyon&&current.result==='defeat')assert.equal(result.saveAvailable,false);
    if(gate)assert.deepEqual(current.structures.find(row=>row.id===gate.id),gate);
    await presentAbsence(current);
   }
   for(const key of result.residency?.missing??[])await submit({kind:'addChunk',key});
   if(result.events.some(event=>event.type==='RaidSpawned')){
    const [worker]=current.workers,[animal]=current.raid.animals;
    if(gate)assert.deepEqual(current.structures.find(row=>row.id===gate.id),gate);
    if(inland&&(current.day===4||current.day===5&&worker.status==='fleeing')||canyon&&[1,4,5].includes(current.day)){
     assert.equal(worker.status,'fleeing');
     assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    }else{
     assert.equal(worker.status,'home');
     assert.deepEqual([worker.x,worker.z],[village.entry.x,village.entry.z]);
    }
    assert.equal(animal.targetId,center.id);
   }
   if(current.raid&&!testedHeld){
    const [animal]=current.raid.animals;
    await untilProduction(f,()=>held);
    assert.equal(held.committed,false);
    const waiting=JSON.parse((await advance(.05)).snapshot).raid.animals[0];
    assert.deepEqual([waiting.x,waiting.z,waiting.hitsRemaining],[animal.x,animal.z,animal.hitsRemaining]);
    release();
    await untilProduction(f,()=>held.committed);
    await untilProduction(f,()=>{rememberDraw();return submitted.size>0;});
    testedHeld=true;
   }
  }
  assert(testedHeld);
  assert.equal(current.day,strikes.length);
  assert.equal(current.raid,null);
  assert.equal(current.result,'defeat');
  assert.equal(events.filter(event=>event.type==='HiringConfirmed').length,strikes.length);
  if(inland){
   const waters=events.filter(event=>event.type==='WaterSatisfied');
   const delivery=events.filter(event=>event.type==='CrateDelivered');
   assert.equal(waters.length,2);
   assert.equal(delivery.length,1);
   assert(waters[0].simulationTime<waters[1].simulationTime&&waters[1].simulationTime<delivery[0].simulationTime);
   assert(delivery[0].simulationTime<events.find(event=>event.type==='RaidSpawned').simulationTime);
   assert.equal(current.plants.filter(plant=>plant.alive).length,0);
   assert(testedFlight&&sharedDraw&&savedFlight);
   assert.equal(sharedDraw.age,0);
   assert(sharedDraw.homeAge>0);
   assert.notEqual(sharedDraw.home.bodyId,sharedDraw.animal.bodyId);
   assert.equal(sharedDraw.home.bodyId,heldFlight.record.resources.nativeHome.bodyId);
   assert.equal(savedFlight.animal.species,'lion');
   assert(savedFlight.marker.homePath.length);
  }
  if(canyon){
   assert(sharedDraw&&savedFlight);
   assert.equal(savedFlight.animal.species,'lion');
   assert.equal(current.structures[0].status,'collapsing');
   assert(current.structures[0].collapseRemaining>0);
   assert.equal(current.workers[0].nativeRouteAdmission,'native-home');
   assert(!events.some(event=>event.type==='StructureRuined'));
   assert.throws(()=>validateSnapshot(current),/Solicitud de recursos nativa inválida/);
   const forged=structuredClone(current);
   forged.events.at(-1).simulationTime-=.01;
   assert.throws(()=>validateSnapshot(forged,{livePhysics:true}),/Solicitud de recursos nativa inválida/);
   assert(savedRhinoRetreat);
   await verifyCanyonRetreatReload(savedRhinoRetreat,current);
  }else{
   assert(checkedRuin&&ruin&&ruinFrame);
   if(gate)assert.equal(ruin.prepared.footprint.length,58);
   assert.equal(ruinFrame.clockElapsed,ruin.acquired.effectiveTime);
   assert(sameNativeAnimalCropReference(ruinFrame.bindings.find(row=>row.nativeAnimalCrop)?.nativeAnimalCrop,ruin.prepared.retreat.preparedReference));
   assert.deepEqual(events.filter(event=>event.type==='StructureRuined').map(event=>[event.targetId,event.simulationTime]),[[center.id,ruin.acquired.effectiveTime]]);
  }
  assert.equal(events.findLast(event=>event.type==='AnimalRetreating').hitsRemaining,4);
  assert.equal(events.filter(event=>event.type==='GameOver').length,1);
  const acquired=f.records.filter(record=>record.committed&&record.kind.startsWith('animal-crop'));
  let first=0;
  for(const count of strikes){
   const raid=acquired.slice(first,first+2*count+1);
   assert.deepEqual(raid.map(r=>[r.kind,r.resources.reference.purpose]),[
    ...Array.from({length:count},()=>[['animal-crop-route','center'],['animal-crop-strike','center']]).flat(),['animal-crop-route','retreat']]);
   assert.equal(new Set(raid.map(r=>r.resources.reference.bodyId)).size,1);
   assert(raid.every(r=>submitted.get(r.resources.reference.worldBoundary.ticket)===0));
   first+=raid.length;
  }
  assert.equal(acquired.length,first);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  const total=strikes.reduce((sum,count)=>sum+count,0);
  assert.equal(hits.length,total);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,total);
  assert(hits.every(event=>event.targetId===center.id));
  const damage=events.filter(event=>event.type==='StructureHit');
  const hp=[600,580,560,535,510,485,450,415,380,345,305,265,225,185,125].slice(0,total+1);
  assert.deepEqual(damage.map(event=>[event.structureHit.previousHp,event.structureHit.hp]),hp.slice(1).map((n,i)=>[hp[i],n]));
  assert.equal(current.structures[0].hp,canyon?125:0);
 assert.deepEqual(events.filter(event=>event.type==='RaidSpawned').map(event=>event.raidFacts.actors.map(actor=>actor.species)),
  [['warthog'],['hyena'],['buffalo'],['lion'],['rhino']].slice(0,strikes.length));
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,strikes.length);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{release();heldFlight?.release();heldRuin?.release();await f.close();}
});

async function verifyCanyonRetreatReload(source,uninterrupted){
 const saved=deserialize(source),nativeBootstrap=saved.workerNativeAuthorityCheckpoint,marker=nativeBootstrap.raidFlight;
 const {worker,animal}=nativeRaidFlightCheckpointActors(saved,marker);
 assert.equal(marker.retreat,true);
 assert.equal(animal.hitsRemaining,4);
 assert.equal(worker.nativeRouteAdmission,undefined);
 const alreadyRuined=saved.structures[0].status==='ruined';
 assert.equal(saved.structures[0].status,alreadyRuined?'ruined':'collapsing');
 for(const changed of ['budget',alreadyRuined?'ruin position':'countdown']){
  const wrong=structuredClone(saved);
  if(changed==='budget')wrong.events.findLast(event=>event.type==='AnimalRetreating').hitsRemaining--;
  else if(changed==='ruin position')wrong.events.findLast(event=>event.type==='StructureRuined').presentation.x+=.02;
  else wrong.structures[0].collapseRemaining+=.02;
  assert.throws(()=>nativeRaidFlightCheckpointActors(wrong,marker),/Native raid flight checkpoint differs/);
 }
 const restored=await nativeProductionAuthority(saved,savedNativeAuthorityOptions(source));
 try{
  const currentFrame=()=>restored.host.inspect().nativeRouteFrame;
  await untilProduction(restored,()=>{
   const frame=currentFrame();
   return frame?.bindings.some(row=>row.nativeHome)&&frame.bindings.some(row=>row.nativeAnimalCrop?.purpose==='retreat');
  });
  const frame=currentFrame();
  assert.equal(frame.clockElapsed,saved.elapsed);
  assert.equal(frame.bindings.find(row=>row.nativeHome).relativeTime,0);
  assert.equal(frame.bindings.find(row=>row.nativeAnimalCrop).relativeTime,0);
  let current=restored.snapshot();
  const [restoredWorker]=current.workers,[restoredAnimal]=current.raid.animals;
  assert.deepEqual([restoredWorker.x,restoredWorker.z,restoredWorker.walkPhase],[worker.x,worker.z,worker.walkPhase]);
  assert.deepEqual([restoredAnimal.x,restoredAnimal.z,restoredAnimal.motionPhase,restoredAnimal.attackId,restoredAnimal.hitsRemaining],
   [animal.x,animal.z,animal.motionPhase,animal.attackId,animal.hitsRemaining]);
  const emitted=[];
  for(let i=0;i<100&&!current.result;i++){
   const result=await restored.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true});
   emitted.push(...result.events);
   current=JSON.parse(result.snapshot);
   await restored.present();
  }
  assert.equal(current.elapsed,uninterrupted.elapsed);
  assert.equal(current.result,'defeat');
  assert.equal(current.structures[0].status,uninterrupted.structures[0].status);
  assert.equal(current.structures[0].hp,uninterrupted.structures[0].hp);
  assert.equal(current.structures[0].collapseRemaining,uninterrupted.structures[0].collapseRemaining);
  assert.deepEqual(emitted.filter(event=>['AnimalLogicalHit','StructureHit','StructureRuined','RaidEnded','GameOver'].includes(event.type)).map(event=>event.type),['RaidEnded','GameOver']);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
}

for(const [loss,endpoint,foreignRefuge] of [[null,null],['before GO',null],['after GO',null],
 [null,'crosses'],[null,'waits'],['before GO','waits'],['after GO','crosses'],
 [null,'retired'],['before GO','retired'],['after GO','retired'],[null,'retired',true]])test(
 `Canyon center ruin ${foreignRefuge?'rejects a changed Home19 receipt':endpoint==='retired'?'preserves Retreat26 after Home19':'preserves both Retreat26 and Home18 when it precedes the animal exit'}${loss?' with Draw loss '+loss:''}${endpoint&&endpoint!=='retired'?' at Home endpoint '+endpoint:''}`,async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/native-canyon-pre-rhino-home.json.gz',import.meta.url))).toString();
 const saved=deserialize(source),options=savedNativeAuthorityOptions(source);
 const terrain={epoch:'canyon-paired-ruin',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 const retired=endpoint==='retired';
 const collapseOffset=retired?.38:endpoint==='crosses'?.008:.16;
 let retreat,ruin,proof,homeEnd,strike,arrival,homeRetirement,altered;
 const f=await nativeProductionAuthority(saved,{...options,getTerrainManifest:()=>terrain,
  onPrepare(record){
   if(!foreignRefuge||record.kind!=='center-ruin')return;
   const source=structuredClone(record.resources.nativeCenterRuin);
   source.refuge.reference.pose.runPhase+=.125;
   source.refuge.preparedReference.pose.runPhase+=.125;
   record.preparedCenterRuin=source;
   altered=record;
  },
  onReady(record,{signal}){
   if(endpoint&&!strike&&record.kind==='animal-crop-strike'){
    const go=homeEnd-CENTER_COLLAPSE_SECONDS-record.resources.reference.duration+collapseOffset;
    return new Promise(release=>{strike={record,release,go};});
   }
   if(endpoint==='waits'&&!proof&&!arrival&&record.kind==='home-arrival')return new Promise(release=>{
    arrival={record,release,signal};signal.addEventListener('abort',release,{once:true});
   });
   if(record.resources.reference?.purpose==='retreat')return new Promise(release=>{retreat={record,release};});
   if(record.kind==='center-ruin')return new Promise(release=>{
    ruin={record,release};signal.addEventListener('abort',release,{once:true});
   });
  },onCommit(record,receipt){
   if(record.kind==='center-ruin')proof=receipt.nativeCenterRuin;
   if(record.kind==='home-arrival')homeRetirement=receipt.nativeHomeArrivalBinding;
   const home=receipt.nativeHomeRouteBinding?.reference;
   if(home?.sourceRequest?.homeFlightSourceSequence)homeEnd=home.endTime;
  },
 });
 const events=[];
 let ruinFrame,replacement,checkpointAfterRuin;
 try{
  await untilProduction(f,()=>f.records.some(record=>record.kind==='home-route'&&record.committed));
  let current=f.snapshot();
  for(let step=0;step<700&&!current.result;step++){
   let seconds=current.raid?.animals.length ? .05 : 1;
   if(strike?.release){
    assert(strike.go>current.elapsed,'Strike preparation missed the test boundary');
    seconds=Math.min(seconds,strike.go-current.elapsed);
   }else if(endpoint&&strike?.record.committed&&current.raid?.animals[0]?.status==='attacking'){
    seconds=Math.min(seconds,strike.record.acquiredReference.endTime-current.elapsed+1e-8);
   }else if(endpoint==='crosses'&&current.structures[0].status==='collapsing'&&current.structures[0].collapseRemaining<.07){
    const remaining=current.structures[0].collapseRemaining;
    seconds=remaining>.020000001?remaining-.02:.02;
   }
   const advance={kind:'advance',seconds,steps:1,nightFastForward:true};
   let pending=f.command(advance);
   if(pending instanceof Promise){
    let settled=false;
    const watch=()=>pending.finally(()=>{settled=true;}).catch(()=>{});
    watch();
    for(let frame=0;frame<1000&&!settled;frame++){
     await f.present();
     if(arrival?.release&&!arrival.signal.aborted&&f.authority.nativeIntentProductionStatus().phase==='quiescing'){
      arrival.release();arrival.release=null;
     }
     assert.deepEqual(f.faults,[]);
     const consumer=(replacement??f).host.inspect();
     if(altered&&consumer.failed){
      assert.equal(consumer.errors.length,1);
      assert.match(consumer.errors[0],/Center ruin lacks its acquired animal clock or Home retirement/);
      assert(!proof&&!altered.committed&&!events.some(event=>event.type==='StructureRuined'));
      assert.deepEqual(consumer.nativeRouteFrame.worldBoundary,homeRetirement.reference.worldBoundary);
      assert(!consumer.nativeRouteFrame.bindings.some(row=>row.nativeHome));
      return;
     }
     assert.deepEqual(consumer.errors,[]);
     if(ruin?.release){
      const prepared=ruin.record.resources.nativeCenterRuin;
      assert(prepared.retreat);
      const active=(replacement??f).host.inspect().nativeRouteFrame;
      assert.equal(active.worldBoundary.ticket,prepared.previous.ticket);
      if(retired){
       assert(sameNativeHomeArrivalAttestation(prepared.refuge,homeRetirement));
       assert(!prepared.home&&!active.bindings.some(row=>row.nativeHome));
      }else assert(prepared.home);
      assert(!settled&&!proof&&!ruin.record.committed);
      if(loss==='before GO'&&!replacement){
       const abandoned=ruin.record;
       replacement=await recoverRouteAfterRuin(f,prepared,prepared.boundary.effectiveTime,null,{beforeRuin:true,interrupted:pending});
       const prefix=await pending;
       assert(!prefix.events.some(event=>event.type==='StructureRuined'));
       assert(!abandoned.committed);
       await assert.rejects(abandoned.packet.presented);
       events.push(...prefix.events);
       ruin=null;settled=false;
       pending=f.command({...advance,seconds:prefix.pendingRuinRecoveryCut.remainingSeconds});
       watch();
       continue;
      }
      ruin.release();ruin.release=null;
     }
     const submitted=(replacement??f).host.inspect().nativeRouteFrame;
     if(proof&&submitted?.worldBoundary.ticket===proof.acquired.ticket)ruinFrame??=submitted;
    }
    assert(settled);
   }
   const result=await pending;
   events.push(...result.events);
   current=JSON.parse(result.snapshot);
   if(strike?.release&&current.elapsed>=strike.go-1e-8){
    assert(Math.abs(current.elapsed-strike.go)<1e-8);
    strike.release();strike.release=null;
    await untilProduction(f,()=>strike.record.committed);
    current=f.snapshot();
   }
   await f.present();
   const submitted=(replacement??f).host.inspect().nativeRouteFrame;
   if(proof&&submitted?.worldBoundary.ticket===proof.acquired.ticket)ruinFrame??=submitted;
   if(!endpoint&&!loss&&ruinFrame&&!checkpointAfterRuin){
    const ack=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const disk=prepareWorkerCheckpoint(ack,{slotId:saved.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(disk.saved,true);
    assert.equal(disk.state.structures[0].status,'ruined');
    assert(!disk.state.workerNativeAuthorityCheckpoint.spatialState.polygons.some(polygon=>polygon.id===proof.polygon));
    checkpointAfterRuin=serialize(disk.state);
   }
   if(loss==='after GO'&&ruinFrame&&!replacement){
    replacement=await recoverRouteAfterRuin(f,proof,current.elapsed,current);
    const recovered=replacement.host.inspect().nativeRouteFrame;
    assert.deepEqual(recovered.worldBoundary,proof.acquired);
    assert.equal(recovered.clockElapsed,current.elapsed);
    if(retired)assert(!recovered.bindings.some(row=>row.nativeHome));
    for(const role of retired?['nativeAnimalCrop']:['nativeHome','nativeAnimalCrop']){
     const previous=ruinFrame.bindings.find(row=>row[role]);
     const restored=recovered.bindings.find(row=>row[role]);
     assert.equal(restored[role].bodyId,previous[role].bodyId);
     assert.equal(restored.executionEpoch,previous.executionEpoch);
     const time=role==='nativeHome'&&endpoint?nativeClockResourceEnd(previous.executionEpoch,proof.prepared.home.reference.endTime):current.elapsed;
     assert.equal(restored.relativeTime,floorFloat32(time-previous.executionEpoch));
    }
   }
   if(retreat?.release&&current.elapsed>=retreat.record.resources.worldBoundary.effectiveTime+.55){
    retreat.release();retreat.release=null;
   }
  }
  assert(proof&&ruinFrame,`Ruin proof ${!!proof}, submitted ${!!ruinFrame}`);
  const hit=events.find(event=>event.type==='StructureHit');
  const [ruined]=events.filter(event=>event.type==='StructureRuined');
  const end=events.find(event=>event.type==='RaidEnded');
  assert.equal(hit.structureHit.hp,125);
  assert.equal(ruined.simulationTime,proof.acquired.effectiveTime);
  assert.equal(ruinFrame.clockElapsed,ruined.simulationTime);
  assert(ruined.simulationTime<end.simulationTime);
  const drawnReference=loss==='before GO'?'reference':'preparedReference';
  if(retired){
   assert(!ruinFrame.bindings.some(row=>row.nativeHome));
   assert(sameNativeHomeArrivalAttestation(proof.prepared.refuge,homeRetirement));
   assert.equal(f.records.filter(record=>record.kind==='home-arrival'&&record.committed).length,1);
   assert.equal(proof.prepared.previous.ticket,homeRetirement.reference.worldBoundary.ticket);
  }else assert(ruinFrame.bindings.some(row=>sameNativeHomeRouteReference(row.nativeHome,proof.prepared.home[drawnReference])));
  assert(ruinFrame.bindings.some(row=>sameNativeAnimalCropReference(row.nativeAnimalCrop,proof.prepared.retreat[drawnReference])));
  if(endpoint&&!retired){
   const home=ruinFrame.bindings.find(row=>row.nativeHome);
   const {reference,preparedReference}=proof.prepared.home;
   const end=reference.endTime;
   assert.equal(proof.prepared.boundary.effectiveTime<end,endpoint==='crosses');
   assert(proof.acquired.effectiveTime>end);
   const drawnHome=loss==='before GO'?reference:preparedReference,epoch=drawnHome.worldBoundary.effectiveTime;
   assert.equal(home.relativeTime,floorFloat32(nativeClockResourceEnd(epoch,drawnHome.endTime)-epoch));
   if(endpoint==='waits')assert(arrival?.signal.aborted&&!arrival.record.committed);
   const arrived=f.records.filter(record=>record.kind==='home-arrival'&&record.committed);
   assert.equal(arrived.length,1);
   assert.equal(arrived[0].resources.nativeHomeArrival.sourceHome.reference.bodyId,home.nativeHome.bodyId);
  }
  assert.equal(current.result,'defeat');
  assert.equal(!!replacement,!!loss);
  assert.deepEqual(f.faults,[]);
  if(!endpoint&&!loss){
   assert(checkpointAfterRuin);
   await verifyCanyonRetreatReload(checkpointAfterRuin,current);
  }
 }finally{strike?.release?.();arrival?.release?.();retreat?.release?.();ruin?.release?.();await f.close();}
});
