import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {settledMixedFlightStartup} from '../src/app/webgpu-native-startup.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {sameNativeHomeArrivalAttestation} from '../src/world/native-home-arrival.js';
import {matchesNativeRefugeRecovery,nativeRaidFlightApproachEndpoint,nativeRefugeApproachEndpoint} from '../src/world/native-worker-route-recovery.js';
import {canyonOpening} from './helpers/native-canyon-opening.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';

const animalPose=actor=>[actor.x,actor.z,actor.heading,actor.motionPhase];
const workerPose=actor=>[actor.x,actor.z,actor.heading,actor.runPhase,actor.walkPhase,actor.carryPhase,actor.runRemaining];
const bindings=frame=>({
 home:frame?.bindings.find(row=>row.nativeHome?.sourceRequest?.raidSpawnSequence&&row.semantic==='relative'),
 animal:frame?.bindings.find(row=>row.nativeAnimalCrop&&row.semantic==='relative'),
});

test('Canyon admits the selected live crop while the paid worker flees from an acquired Home',{timeout:150000},async t=>{
 const opening=await canyonOpening('native-moving-home-selected-crop');
 const {state:initial,center,chunkKeys,navigationView}=opening;
 let retained,release;
 const f=await nativeProductionAuthority(initial,{chunkKeys,navigationView,nativeWorkerLifecycle:true,onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence&&!retained){
   retained=record;return new Promise(resolve=>release=resolve);
  }
 }});
 let disk,prebirth,sharedStrike;
 try{
  const plots=[];
  for(const [x,z] of [[-4,10],[6,4]]){
   const purchase=await f.command({kind:'plant',id:`moving-home-crop-${x}`,species:'platano',x:center.x+x,z:center.z+z});
   assert.equal(purchase.value,true,purchase.rejection);
   plots.push(purchase.events.find(event=>event.type==='CropPlaced').targetId);
  }
  await f.command({kind:'pause',reason:'hiring'});
  const hire=await f.command({kind:'hire',id:'paid-moving-home-crop',selection:{olderFemale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'),hire.rejection);
  const paid=f.snapshot().ledger,events=[],drawn=new Map();
  let state=f.snapshot(),checkedBirth=false,sharedRoute;
  for(let i=0;i<1800&&!events.some(event=>event.type==='RaidEnded');i++){
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(!prebirth&&!state.raid&&state.nightPlan&&!state.nightPlan.done&&state.nightPlan.at-state.time<=.5&&
      state.workers[0].status==='returning'&&state.workers[0].nativeRouteAdmission==='native-home'){
    const checkpoint=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const saved=prepareWorkerCheckpoint(checkpoint,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(saved.saved,true,saved.reason);
    prebirth=saved.state;
   }
   if(retained&&!checkedBirth){
    const source=retained.resources.nativeHome.sourceRequest;
    state=f.snapshot();
    const [animal]=state.raid.animals,[worker]=state.workers;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    assert.equal(animal.targetId,plots[0]);
    assert.equal(state.raid.reservations[animal.reservation],animal.id);
    assert.deepEqual(workerPose(worker),['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>source.pose[key]));
    const waiting=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    const held=JSON.parse(waiting.snapshot);
    events.push(...waiting.events);
    assert.deepEqual(workerPose(held.workers[0]),workerPose(worker));
    assert.deepEqual(animalPose(held.raid.animals[0]),animalPose(animal));
    assert.equal(retained.committed,false);
    assert(!f.records.some(row=>row.kind==='animal-crop-route'));
    release();checkedBirth=true;
   }
   const frame=f.host.inspect().nativeRouteFrame,{home,animal}=bindings(frame);
   if(animal&&!drawn.has(animal.nativeAnimalCrop.worldBoundary.ticket))drawn.set(animal.nativeAnimalCrop.worldBoundary.ticket,animal);
   if(home&&animal&&animal.nativeAnimalCrop.kind===26&&!animal.nativeAnimalCrop.purpose)sharedRoute??={home,animal};
   if(home&&animal?.nativeAnimalCrop.kind===27&&!animal.nativeAnimalCrop.purpose&&animal.relativeTime>=.1&&!disk){
    const checkpoint=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    disk=prepareWorkerCheckpoint(checkpoint,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(disk.saved,true,disk.reason);
    assert(disk.state.workerNativeAuthorityCheckpoint.raidFlight.strike);
    sharedStrike={home,animal};
   }
   const reply=await f.command({kind:'advance',seconds:.05,steps:state.time<289?16:state.time<300?4:2,nightFastForward:true});
   state=JSON.parse(reply.snapshot);events.push(...reply.events);
   for(const key of reply.residency?.missing??[])await f.command({kind:'addChunk',key});
  }
  assert(checkedBirth&&sharedRoute&&sharedStrike&&prebirth);
  assert.notEqual(sharedRoute.home.nativeHome.bodyId,sharedRoute.animal.nativeAnimalCrop.bodyId);
  assert.equal(sharedRoute.home.nativeHome.bodyId,sharedStrike.home.nativeHome.bodyId);
  assert.deepEqual([...drawn.values()].map(({nativeAnimalCrop})=>[nativeAnimalCrop.kind,nativeAnimalCrop.purpose]),
   [[26,undefined],[27,undefined],[26,'center'],[27,'center'],[26,'retreat']]);
  assert([...drawn.values()].every(row=>row.relativeTime===0&&row.nativeAnimalCrop.bodyId===sharedStrike.animal.nativeAnimalCrop.bodyId));
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.deepEqual(hits.map(event=>event.targetId),[plots[0],center.id]);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,2);
  assert.deepEqual(events.filter(event=>event.type==='CropDestroyed').map(event=>event.targetId),[plots[0]]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(f.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  assert.equal(state.workers[0].status,'home');
  assert.equal(state.workers[0].hits,0);
  assert.deepEqual(state.plants.filter(plant=>plant.alive).map(plant=>plant.id),plots.slice(1));
  assert.equal(state.structures[0].hp,580);
  assert.deepEqual(state.ledger,paid);
  assert.deepEqual(f.host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({tickets:[...drawn.keys()],hits:hits.map(event=>[event.targetId,event.simulationTime]),checkpoint:disk.state.elapsed}));
 }finally{release?.();await f.close();}

 let releaseCivilHome,settled=false,heldStrike,arrivedDisk;
 const openingCold=await nativeProductionAuthority(prebirth,{...savedNativeAuthorityOptions(serialize(prebirth)),onReady(record,{signal}){
  if(record.kind==='home-route'&&!releaseCivilHome)return new Promise(resolve=>releaseCivilHome=resolve);
  if(record.kind==='animal-crop-strike'&&!heldStrike){
   heldStrike=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Draw lost','AbortError')),{once:true}));
  }
 }});
 try{
  await untilProduction(openingCold,()=>!!releaseCivilHome);
  const advance=openingCold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  advance.then(()=>settled=true,()=>settled=true);
  await openingCold.present();
  assert.equal(settled,false);
  assert(!openingCold.records.some(row=>row.kind==='home-route'&&row.committed));
  releaseCivilHome();
  await untilProduction(openingCold,()=>settled,{publish:false});
  const held=await advance;
  assert.equal(held.centerMotionPublication.kind,18);
  assert.equal(held.stepsExecuted,0);
  assert.equal(held.elapsed,prebirth.elapsed);
  assert.equal(JSON.parse(held.snapshot).workers[0].nativeRouteAdmission,'native-home');
  assert(!held.events.some(event=>event.type==='RaidSpawned'));
  const reply=await openingCold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert(reply.events.some(event=>event.type==='RaidSpawned'));
  assert.equal(JSON.parse(reply.snapshot).raid.animals[0].targetId,prebirth.plants[0].id);
  assert.deepEqual(openingCold.faults,[]);
  for(let i=0;i<80&&!heldStrike;i++){
   await openingCold.present();
   await openingCold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  }
  assert(heldStrike);
  arrivedDisk=await recoverCropEndpoint(openingCold,heldStrike);
 }finally{releaseCivilHome?.();await openingCold.close();}

 const saved=disk.state;
 const savedStrike=serialize(saved);
 assert.deepEqual(settledMixedFlightStartup(deserialize(savedStrike)),saved.workerNativeAuthorityCheckpoint.raidFlight);
 const cold=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(savedStrike),attach:false});
 try{
  await cold.command({kind:'pause',reason:'loading-reveal'});
  await cold.attach();
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='animal-crop-strike'&&row.committed));
  const current=cold.snapshot(),{home,animal}=bindings(cold.host.inspect().nativeRouteFrame);
  assert(home&&animal);
  assert.deepEqual(workerPose(current.workers[0]),workerPose(saved.workers[0]));
  assert.deepEqual(animalPose(current.raid.animals[0]),animalPose(saved.raid.animals[0]));
  assert.equal(current.raid.animals[0].attackId,saved.raid.animals[0].attackId);
  assert.equal(current.elapsed,saved.elapsed);
  assert(current.pauses.includes('loading-reveal'));
  assert.equal(home.relativeTime,0);
  assert.equal(animal.relativeTime,0);
  assert.notEqual(animal.nativeAnimalCrop.worldBoundary.authorityEpoch,sharedStrike.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  const resumed=await cold.command({kind:'resume',reason:'loading-reveal'});
  assert.equal(resumed.elapsed,saved.elapsed);
  await finishCropRaid(cold,[saved.plants[0].id,center.id]);
 }finally{await cold.close();}

 const atCrop=await nativeProductionAuthority(arrivedDisk,savedNativeAuthorityOptions(serialize(arrivedDisk)));
 try{
  const restored=atCrop.snapshot();
  assert.deepEqual(animalPose(restored.raid.animals[0]),animalPose(arrivedDisk.raid.animals[0]));
  assert.equal(restored.raid.animals[0].attackId,null);
  await finishCropRaid(atCrop,[saved.plants[0].id,center.id]);
 }finally{await atCrop.close();}

 await recoverStrikeAfterHomeArrival(prebirth,[saved.plants[0].id,center.id]);
 await recoverEndpointAfterHomeArrival(prebirth,[saved.plants[0].id,center.id]);
});

async function finishCropRaid(game,targets){
 const events=[];
 for(let i=0;i<350&&!events.some(event=>event.type==='RaidEnded');i++){
  await game.present();
  const reply=await game.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  events.push(...reply.events);
 }
 assert.deepEqual(events.filter(event=>event.type==='AnimalLogicalHit').map(event=>event.targetId),targets);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
 assert.deepEqual(game.faults,[]);
}

async function recoverCropEndpoint(game,heldStrike,shelteredTargets=null){
 const sheltered=shelteredTargets!==null;
 await game.present();
 const before=game.snapshot(),animal=before.raid.animals[0],at=before.elapsed;
 const old=bindings(game.host.inspect().nativeRouteFrame);
 assert.equal(!!old.home,!sheltered);
 assert(old.animal?.nativeAnimalCrop.kind===26&&at>old.animal.nativeAnimalCrop.endTime);
 if(sheltered)assert.equal(before.workers[0].status,'home');
 assert.equal(animal.status,'walking');
 assert.equal(animal.attackId,null);
 assert.equal(before.raid.reservations[animal.reservation],animal.id);
 assert.equal(heldStrike.committed,false);
 const checkpoint=await game.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 const saved=prepareWorkerCheckpoint(checkpoint,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:0});
 assert.equal(saved.saved,true,saved.reason);
 assert.deepEqual(saved.state.raid.animals[0].path,[{x:animal.x,z:animal.z}]);
 game.gpu.device.destroy();game.retireResourceEndpoint();
 const hold=await game.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
 assert.equal(game.authority.nativeIntentProductionStatus().last.status,'cancelled');
 assert((await game.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30})).callbacksSettled);
 const route=await game.authority.terminalWorkerRoute();
 assert.deepEqual(route.members.map(row=>row.kind),sheltered?[26]:[18,26]);
 assert.equal(!!route.refuge,sheltered);
 const ports=new MessageChannel();
 const replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
 let attached=false;
 try{
  const {recoveredWorkerRoute:source}=await game.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const crop=source.members.at(-1),home=sheltered?null:source.members[0];
  assert.deepEqual([crop.execution.x,crop.execution.z,crop.execution.yaw,crop.execution.phase],animalPose(animal));
  assert.equal(crop.execution.arrived,true);
  assert.equal(crop.execution.executedThrough,at);
  const homeRef=home?.resources.nativeHomeRouteBinding.reference,cropRef=crop.resources.nativeAnimalCropRouteBinding.reference;
  if(sheltered){
   const {worldBoundary,refuge}=source,proof=crop.execution.binding;
   assert(worldBoundary.ticket>cropRef.worldBoundary.ticket);
   assert.deepEqual(worldBoundary,refuge.reference.worldBoundary);
   assert.notEqual(cropRef.bodyId,refuge.reference.bodyId);
   assert.equal(nativeRefugeApproachEndpoint(worldBoundary,proof,at,refuge),true);
   assert.equal(nativeRefugeApproachEndpoint(worldBoundary,proof,at),false);
   assert.equal(nativeRefugeApproachEndpoint(worldBoundary,proof,cropRef.worldBoundary.effectiveTime,refuge),false);
   assert.equal(nativeRefugeApproachEndpoint({...worldBoundary,ticket:worldBoundary.ticket+1},proof,at,refuge),false);
  }else{
   assert.equal(nativeRaidFlightApproachEndpoint(source.worldBoundary,crop.execution.binding,at,home.execution.binding),true);
   assert.equal(nativeRaidFlightApproachEndpoint(source.worldBoundary,crop.execution.binding,homeRef.endTime,home.execution.binding),false);
   assert.equal(nativeRaidFlightApproachEndpoint(source.worldBoundary,crop.execution.binding,at),false);
  }
  const buffer=replacement.client.device.createBuffer({size:16,usage:72});
  const cropGroup=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  const clocks=[...(homeRef?[['nativeHome',homeRef,replacement.buffer]]:[]),['nativeAnimalCrop',cropRef,buffer]];
  for(const [binding,ref,resource] of clocks){
   const epoch=ref.worldBoundary.effectiveTime;
   replacement.client.registerClockBinding(resource,{byteOffset:0,semantic:'relative',epoch,
    resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),[binding]:ref});
  }
  await assert.rejects(game.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
  assert.equal(game.snapshot().elapsed,at);
  const presented=replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...game.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},homeRef?[replacement.group,cropGroup]:[cropGroup]);
  await flush();await replacement.host.idle();replacement.host.present();await presented;
  const witness=await game.authority.checkHeldDraw(30,hold,route);
  const start=cropRef.worldBoundary.effectiveTime;
  assert.deepEqual(witness.members.map(row=>row.relativeTime),[...(homeRef?[floorFloat32(at-homeRef.worldBoundary.effectiveTime)]:[]),
   floorFloat32(nativeClockResourceEnd(start,cropRef.endTime)-start)]);
  if(sheltered){
   assert(sameNativeHomeArrivalAttestation(witness.refuge,source.refuge));
   assert.deepEqual(witness.worldBoundary,source.worldBoundary);
   assert(!bindings(replacement.host.inspect().nativeRouteFrame).home);
  }
  await game.attachRecoveredResources(replacement,{cropGroups:[{ref:cropRef,group:cropGroup}]});attached=true;
  assert(game.authority.resumeNativeIntentProduction(hold));
  await untilProduction(game,()=>game.records.some(record=>record.kind==='animal-crop-strike'&&record.committed));
  const strike=game.records.find(record=>record.kind==='animal-crop-strike'&&record.committed);
  assert.notEqual(strike.resources.worldBoundary.ticket,heldStrike.resources.worldBoundary.ticket);
  assert.equal(heldStrike.committed,false);
  const next=game.snapshot().raid.animals[0];
  assert.equal(next.status,'attacking');
  assert.equal(next.targetId,animal.targetId);
  assert.deepEqual([next.x,next.z,next.motionPhase],[animal.x,animal.z,animal.motionPhase]);
  assert.equal(next.hitsRemaining,animal.hitsRemaining);
  assert.deepEqual(game.faults,[]);
  if(sheltered){
   await finishCropRaid(game,shelteredTargets);
   assert.equal(game.snapshot().workers[0].status,'home');
   assert.equal(game.snapshot().structures[0].hp,580);
  }
  return saved.state;
 }finally{if(!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
}

async function recoverEndpointAfterHomeArrival(prebirth,targets){
 let flight,releaseRoute,heldRoute,heldStrike;
 const game=await nativeProductionAuthority(prebirth,{...savedNativeAuthorityOptions(serialize(prebirth)),onCommit(record,data){
  if(record.kind==='home-route'&&data.nativeHomeRouteBinding.reference.sourceRequest?.raidSpawnSequence)
   flight=data.nativeHomeRouteBinding.reference;
 },onReady(record,{signal}){
  if(record.resources.reference?.purpose)return;
  if(record.kind==='animal-crop-route'&&!heldRoute){
   heldRoute=record;
   return new Promise(resolve=>releaseRoute=resolve);
  }
  if(record.kind==='animal-crop-strike'&&!heldStrike){
   heldStrike=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Draw lost','AbortError')),{once:true}));
  }
 }});
 try{
  let arrival;
  for(let i=0;i<240&&!(arrival&&heldStrike);i++){
   await game.present();
   const reply=await game.command({kind:'advance',steps:2,seconds:.05,nightFastForward:false});
   for(const chunk of reply.residency?.missing??[])await game.command({kind:'addChunk',key:chunk});
   if(releaseRoute&&flight&&reply.elapsed>=flight.endTime-.46){releaseRoute();releaseRoute=null;}
   arrival=game.records.find(record=>record.kind==='home-arrival'&&record.committed);
  }
  assert(arrival&&heldRoute?.committed&&heldStrike);
  await game.present();await arrival.packet.presented;
  await recoverCropEndpoint(game,heldStrike,targets);
 }finally{releaseRoute?.();await game.close();}
}

async function recoverStrikeAfterHomeArrival(prebirth,targets){
 let release,held,flight,saved;
 const game=await nativeProductionAuthority(prebirth,{...savedNativeAuthorityOptions(serialize(prebirth)),onCommit(record,data){
  if(record.kind==='home-route'&&data.nativeHomeRouteBinding.reference.sourceRequest?.raidSpawnSequence)
   flight=data.nativeHomeRouteBinding.reference;
 },onReady(record){
  if(record.kind==='animal-crop-strike'&&!record.resources.reference.purpose&&!held){
   held=record;
   return new Promise(resolve=>release=resolve);
  }
 }});
 try{
  let arrival;
  for(let i=0;i<240&&!arrival;i++){
   await game.present();
   const reply=await game.command({kind:'advance',steps:2,seconds:.05,nightFastForward:false});
   for(const chunk of reply.residency?.missing??[])await game.command({kind:'addChunk',key:chunk});
   if(release&&flight&&reply.elapsed>=flight.endTime-3.2){release();release=null;}
   arrival=game.records.find(record=>record.kind==='home-arrival'&&record.committed);
  }
  assert(arrival&&held?.committed);
  await game.present();await arrival.packet.presented;
  const before=game.snapshot(),animal=before.raid.animals[0],worker=before.workers[0],at=before.elapsed;
  const old=game.host.inspect().nativeRouteFrame,{home,animal:strike}=bindings(old);
  assert(!home&&strike?.nativeAnimalCrop.kind===27&&old.worldBoundary.ticket>held.acquiredReference.worldBoundary.ticket);
  assert.equal(worker.status,'home');
  assert.equal(animal.status,'attacking');
  assert.equal(animal.hitApplied,false);
  assert(at<held.acquiredReference.endTime);
  const checkpoint=await game.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const disk=prepareWorkerCheckpoint(checkpoint,{slotId:before.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(disk.saved,true,disk.reason);
  saved=disk.state;
  assert.equal(saved.workerNativeAuthorityCheckpoint.raidFlight,undefined);
  assert.deepEqual(animalPose(saved.raid.animals[0]),animalPose(animal));
  assert.equal(saved.raid.animals[0].attackRemaining,animal.attackRemaining);

  game.gpu.device.destroy();game.retireResourceEndpoint();
  const hold=await game.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const retired=await game.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await game.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,refuge:true,members:[{kind:27,actorId:strike.nativeAnimalCrop.actorId}]});
  const ports=new MessageChannel();
  const replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  let attached=false;
  try{
   const {recoveredWorkerRoute:source}=await game.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
   const [{execution}]=source.members,proof=execution.binding,ref=proof.reference,epoch=ref.worldBoundary.effectiveTime;
   const {worldBoundary,refuge}=source,retiredBody=refuge.reference.bodyId;
   assert.deepEqual(worldBoundary,old.worldBoundary);
   assert.equal(retiredBody,arrival.resources.nativeHomeArrival.bodyId);
   assert.notEqual(ref.bodyId,retiredBody);
   assert.equal(ref.bodyId,strike.nativeAnimalCrop.bodyId);
   assert.equal('attack-'+proof.attackId,animal.attackId);
   assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],animalPose(animal));
   assert.equal(execution.attackRemaining,animal.attackRemaining);
   assert(matchesNativeRefugeRecovery(worldBoundary,refuge,proof));
   assert(!matchesNativeRefugeRecovery({...worldBoundary,ticket:worldBoundary.ticket+1},refuge,proof));
   assert(!matchesNativeRefugeRecovery(worldBoundary,refuge,{...proof,assignmentSequence:refuge.retiredSequence}));
   assert(!matchesNativeRefugeRecovery(worldBoundary,refuge,{...proof,reference:{...ref,bodyId:retiredBody}}));
   assert(!matchesNativeRefugeRecovery(worldBoundary,refuge,{...proof,reference:{...ref,endTime:worldBoundary.effectiveTime}}));
   await assert.rejects(game.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);

   const buffer=replacement.client.device.createBuffer({size:16,usage:72});
   const group=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   replacement.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,resourceEnd:ref.endTime,nativeAnimalCrop:ref});
   const submitted=replacement.frame(0,{nativeWorldBoundary:worldBoundary,
    clock:{...game.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[group]);
   await flush();await replacement.host.idle();replacement.host.present();await submitted;
   const witness=await game.authority.checkHeldDraw(30,hold,route);
   assert(sameNativeHomeArrivalAttestation(witness.refuge,refuge));
   assert.deepEqual(witness.worldBoundary,worldBoundary);
   assert.equal(witness.members[0].relativeTime,floorFloat32(at-epoch));
   assert(!bindings(replacement.host.inspect().nativeRouteFrame).home);
   assert.deepEqual(workerPose(game.snapshot().workers[0]),workerPose(worker));
   await game.attachRecoveredResources(replacement,{cropGroups:[{ref,group}]});attached=true;
   assert(game.authority.resumeNativeIntentProduction(hold));
   await finishCropRaid(game,targets);
   const final=game.snapshot();
   assert.equal(final.events.filter(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId).length,1);
   assert.equal(final.workers[0].status,'home');
   assert.equal(final.structures[0].hp,580);
  }finally{if(!attached){replacement.client.dispose();await replacement.host.dispose();}ports.port1.close();ports.port2.close();}
 }finally{release?.();await game.close();}

 const cold=await nativeProductionAuthority(saved,savedNativeAuthorityOptions(serialize(saved)));
 try{
  await untilProduction(cold,()=>cold.records.some(record=>record.kind==='animal-crop-strike'&&record.committed));
  const original=saved.raid.animals[0],restored=cold.snapshot();
  const {home,animal}=bindings(cold.host.inspect().nativeRouteFrame);
  assert(!home&&animal?.nativeAnimalCrop.kind===27);
  assert.equal(restored.workers[0].status,'home');
  assert.deepEqual(animalPose(restored.raid.animals[0]),animalPose(original));
  assert.equal(restored.raid.animals[0].attackId,original.attackId);
  assert.equal(restored.raid.animals[0].attackRemaining,original.attackRemaining);
  await finishCropRaid(cold,targets);
 }finally{await cold.close();}
}
