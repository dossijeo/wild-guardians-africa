import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {canyonOpening} from './helpers/native-canyon-opening.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {createNativeRouteControl} from '../src/rendering/native-route-control.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {nativeRaidFlightCheckpointActors} from '../src/simulation/native-raid-flight-checkpoint.js';

const pose=actor=>[actor.x,actor.z,actor.heading,actor.runPhase,actor.walkPhase,actor.carryPhase,actor.runRemaining];

test('the paid Canyon worker flees from an acquired Home while the first-night warthog approaches the center',{timeout:90000},async()=>{
 const opening=await canyonOpening('canyon-first-night-flight');
 const {center,chunkKeys,navigationView}=opening;
 let held,heldVerified=false,disk,oldEpoch;
 const control=[],events=[],clockSegments=[],permits=[];
 const authority=await nativeProductionAuthority(opening.state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,
  onReady(record){
   if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence&&!held)
    return new Promise(resolve=>{held={record,release:resolve};});
  }});
 const post=authority.controlPort.postMessage;
 authority.controlPort.postMessage=message=>{
  if(message.type==='RouteInvalidated'||message.type==='ActorRetired')control.push(message);
  if(message.type==='IntentClock')permits.push(message);
  post(message);
 };
 const note=result=>{
  events.push(...result.events);
  if(result.clockSegments?.complete)clockSegments.push(...result.clockSegments.segments);
  return JSON.parse(result.snapshot);
 };
 try{
  note(await authority.command({kind:'pause',reason:'hiring'}));
  const hired=await authority.command({kind:'hire',id:'paid-canyon-flight',selection:{olderFemale:1}});
  let state=note(hired),mixedDraw=null,atRefuge;
  assert(hired.events.some(event=>event.type==='HiringConfirmed'));
  const workerId=state.workers[0].id,ledger=state.ledger;
  for(let i=0;i<1600&&state.day===1;i++){
   await authority.present();
   assert.deepEqual(authority.faults,[],JSON.stringify({records:authority.records.map(({kind,committed})=>({kind,committed})),host:authority.host.inspect().errors}));
   if(held&&!heldVerified){
    const before=authority.snapshot(),worker=before.workers[0],animal=before.raid.animals[0];
    const source=held.record.resources.nativeHome.sourceRequest;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    assert.equal(animal.targetId,center.id);
    assert.deepEqual(pose(worker),['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>source.pose[key]));
    const waiting=await authority.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    state=note(waiting);
    assert.equal(waiting.stepsExecuted,2);
    assert.equal(waiting.saveAvailable,false);
    assert.deepEqual(pose(state.workers[0]),pose(worker));
    assert.deepEqual(pose(state.raid.animals[0]),pose(animal));
    assert.equal(held.record.committed,false);
    heldVerified=true;
    held.release();
   }
   const draw=authority.host.inspect().nativeRouteFrame;
   const home=draw?.bindings.find(binding=>binding.nativeHome?.sourceRequest?.homeFlightSourceSequence&&binding.semantic==='relative');
   const crop=draw?.bindings.find(binding=>binding.nativeAnimalCrop?.kind===26&&binding.nativeAnimalCrop.purpose==='center');
   if(home&&crop&&!mixedDraw)mixedDraw={home,crop};
   if(home&&crop&&crop.relativeTime>.1&&!disk){
    const checkpoint=await authority.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    disk=prepareWorkerCheckpoint(checkpoint,{slotId:opening.state.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(disk.saved,true);
    assert(disk.state.workerNativeAuthorityCheckpoint.raidFlight.homePath.length);
    oldEpoch=home.nativeHome.worldBoundary.authorityEpoch;
   }

   const seconds=state.elapsed<1||state.raid?0.05:1;
   const advance=await authority.command({kind:'advance',seconds,steps:1,nightFastForward:true,captureClockSegments:true});
   state=note(advance);
   for(const key of advance.residency?.missing??[])assert.equal((await authority.command({kind:'addChunk',key})).rejection,undefined);
   if(state.raid&&state.workers[0]?.status==='home'&&!atRefuge)atRefuge=state.workers[0];
  }
  assert(heldVerified);
  const home=held.record.resources.nativeHome,source=home.sourceRequest;
  const revoked=control.find(event=>event.type==='RouteInvalidated'&&event.sequence===source.requestSequence);
  const spawn=events.find(event=>event.type==='RaidSpawned');
  const end=events.find(event=>event.type==='RaidEnded');
  const epsilon=1e-8;
  const atRate=(time,edge,rate)=>clockSegments.some(segment=>Math.abs(segment[edge]-time)<epsilon&&segment.rate===rate);
  assert(atRate(spawn.simulationTime,'end',5));
  assert(atRate(spawn.simulationTime,'start',1));
  assert(atRate(end.simulationTime,'end',1));
  assert(atRate(end.simulationTime,'start',5));
  const during=permits.filter(permit=>permit.committedThrough>spawn.simulationTime+epsilon&&permit.committedThrough<end.simulationTime-epsilon);
  assert(during.length>1&&during.every(permit=>permit.rate===1));
  for(const [event,rate] of [[spawn,1],[end,5]]){
   const entry=permits.find(permit=>permit.rate===rate&&Math.abs(permit.committedThrough-event.simulationTime)<epsilon);
   assert(entry,`Missing ${rate}× clock at ${event.type}`);
   assert.equal(entry.anchorLogicalTime,entry.committedThrough);
  }
  assert(permits.some(permit=>permit.rate===5&&permit.committedThrough<spawn.simulationTime-epsilon));
  assert(permits.some(permit=>permit.rate===5&&permit.committedThrough>end.simulationTime+epsilon));
  assert.equal(revoked.actorId,source.actorId);
  assert.equal(source.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.equal(source.bodyId,1);
  assert.equal(held.record.resources.runSpeed,1.6*1.5);
  assert(mixedDraw,'a single Draw packet must contain both acquired clocks');
  assert.equal(mixedDraw.home.nativeHome.bodyId,source.bodyId);
  assert.notEqual(mixedDraw.crop.nativeAnimalCrop.bodyId,source.bodyId);
  assert.equal(mixedDraw.crop.relativeTime,0);
  assert.equal(atRefuge.id,workerId);
  assert.deepEqual([atRefuge.x,atRefuge.z,atRefuge.hits],[source.home.x,source.home.z,0]);
  assert.equal(atRefuge.runRemaining,source.pose.runRemaining);
  assert.equal(authority.records.filter(record=>record.kind==='home-arrival'&&record.committed).length,1);
  assert.deepEqual(authority.records.filter(record=>record.kind.startsWith('animal-crop-')&&record.committed)
   .map(({resources})=>[resources.reference.kind,resources.reference.purpose]),[[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.equal(hits.length,2);
  assert.notEqual(hits[0].attackId,hits[1].attackId);
  assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[580,560]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(state.day,2);
  assert.equal(state.raid,null);
  assert.equal(state.workers.length,0);
  assert.deepEqual(state.ledger,ledger);
  assert.deepEqual(authority.host.inspect().errors,[]);
 }finally{held?.release();await authority.close();}

 assert(disk?.saved,'a moving shared submission must provide a public checkpoint');
 const stateOnDisk=disk.state;
 for(const field of ['spawnSequence','homePath']){
  const altered=structuredClone(stateOnDisk),marker=altered.workerNativeAuthorityCheckpoint.raidFlight;
  if(field==='spawnSequence')marker.spawnSequence++;
  else marker.homePath.at(-1).x++;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(altered)),/differs from/);
 }
 const options=savedNativeAuthorityOptions(serialize(stateOnDisk));
 let coldHeld,releaseCold;
 const cold=await nativeProductionAuthority(stateOnDisk,{...options,onReady(record){
  if(record.kind==='home-route'&&!coldHeld)return new Promise(resolve=>{coldHeld=record;releaseCold=resolve;});
 }});
 try{
  assert(cold.authority.verifyNativeBootstrap(options.nativeBootstrap));
  for(let i=0;i<80&&!coldHeld;i++)await cold.present();
  assert(coldHeld,'a restored worker must acquire its own flight resources');
  const waiting=JSON.parse((await cold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false})).snapshot);
  assert.deepEqual(pose(waiting.workers[0]),pose(stateOnDisk.workers[0]));
  const animal=waiting.raid.animals[0],savedAnimal=stateOnDisk.raid.animals[0];
  for(const key of ['x','z','heading','motionPhase','targetId','reservation','hitsRemaining'])assert.equal(animal[key],savedAnimal[key]);
  assert.equal(coldHeld.committed,false);
  releaseCold();
  const restoredEvents=[];
  let resumed,shared=false;
  for(let i=0;i<1600;i++){
   await cold.present();
   assert.deepEqual(cold.faults,[]);
   const bindings=cold.host.inspect().nativeRouteFrame?.bindings??[];
   const home=bindings.find(row=>row.nativeHome),crop=bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.nativeAnimalCrop.purpose==='center');
   if(home&&crop&&!shared){
    assert.notEqual(home.nativeHome.worldBoundary.authorityEpoch,oldEpoch);
    assert.equal(home.nativeHome.worldBoundary.authorityEpoch,crop.nativeAnimalCrop.worldBoundary.authorityEpoch);
    assert.equal(crop.relativeTime,0);
    shared=true;
   }
   const result=await cold.command({kind:'advance',seconds:resumed&&!resumed.raid?1:.05,steps:1,nightFastForward:true});
   restoredEvents.push(...result.events);
   resumed=JSON.parse(result.snapshot);
   for(const key of result.residency?.missing??[])await cold.command({kind:'addChunk',key});
   if(resumed.day===2)break;
  }
  assert(shared,'both routes must be presented in the fresh authority');
  assert.equal(resumed.day,2);
  assert.equal(resumed.raid,null);
  assert.deepEqual(resumed.ledger,stateOnDisk.ledger);
  assert.deepEqual(restoredEvents.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[580,560]);
  assert.equal(restoredEvents.filter(event=>event.type==='AnimalLogicalHit').length,2);
  assert.deepEqual(cold.host.inspect().errors,[]);
 }finally{releaseCold?.();await cold.close();}
});

for(const [kind,scenario,crop] of [[26,{seed:712,culture:'mapungubwe'}],[27,{seed:714,culture:'saheliana'}],
 [27,{seed:712,culture:'mapungubwe'},true]])
test(`terminal Canyon Draw loss preserves Home18 and ${kind===26?'the acquired approach':crop?'the crop Strike27':'the center Strike27'} from the live raid`,{timeout:90000},async()=>{
 const {state,center,chunkKeys,navigationView}=await canyonOpening(`canyon-terminal-flight-${kind}${crop?'-crop':''}`,scenario);
 const original=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true});
 const ports=new MessageChannel(),fields=['nativeHome','nativeAnimalCrop'];
 let replacement,disk,baseline;
 ports.port2.addEventListener('message',({data})=>{if(data.type==='IntentBaseline')baseline=data;});
 try{
  const plots=[];
  if(crop)for(const [x,z] of [[-4,10],[6,4]]){
   const purchase=await original.command({kind:'plant',id:`paid-terminal-flight-${x}`,species:'platano',x:center.x+x,z:center.z+z});
   assert.equal(purchase.value,true,purchase.rejection);
   plots.push(purchase.events.find(event=>event.type==='CropPlaced').targetId);
  }
  await original.command({kind:'pause',reason:'hiring'});
  const hire=await original.command({kind:'hire',id:'paid-canyon-terminal-flight',selection:{olderFemale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'));
  let current=JSON.parse(hire.snapshot),frame,bindings,spawn;
  for(let i=0;i<1600;i++){
   await original.present();
   assert.deepEqual(original.faults,[]);
   frame=original.host.inspect().nativeRouteFrame;
   bindings=[frame?.bindings.find(row=>row.nativeHome&&row.semantic==='relative'),
    frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===kind&&row.semantic==='relative')];
   if(bindings.every(row=>row?.relativeTime>0))break;
   const steps=crop?(current.time<289?16:current.time<300?4:2):1;
   const seconds=crop||current.raid||current.elapsed<1?.05:1;
   const step=await original.command({kind:'advance',seconds,steps,nightFastForward:true});
   current=JSON.parse(step.snapshot);
   spawn??=step.events.find(event=>event.type==='RaidSpawned');
   for(const key of step.residency?.missing??[])await original.command({kind:'addChunk',key});
  }
  assert(bindings.every(row=>row?.relativeTime>0),'the original Draw must present both moving bodies');
  assert.equal(bindings[0].nativeHome.sourceRequest.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert.equal(bindings[1].nativeAnimalCrop.purpose,crop?undefined:'center');
  const before=original.snapshot(),at=before.elapsed,attack=before.raid.animals[0];
  if(kind===27){
   assert.equal(attack.status,'attacking');
   assert.equal(attack.targetId,crop?plots[0]:center.id);
   const checkpoint=await original.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   disk=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert(disk.saved);
  }
  original.gpu.device.destroy();
  original.retireResourceEndpoint();
  const receipt=await original.authority.quiesceNativeIntentProduction();
  const retired=await original.authority.flushNativeResourcePreparation({allowRetired:true});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await original.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,members:fields.map((field,index)=>({kind:index===0?18:kind,actorId:bindings[index][field].actorId}))});

  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:recovered}=await original.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,receipt,route);
  assert.deepEqual(recovered.worldBoundary,frame.worldBoundary);
  if(crop){
   const control=createNativeRouteControl({authorityEpoch:baseline.authorityEpoch,initialSequence:baseline.sequence,
    initialTime:baseline.effectiveTime,routes:baseline.routes});
   control.acceptClock(baseline.clock,{baseline:true});
   const [home,strike]=baseline.recoveredWorkerRoute.members.map(member=>member.proof);
   const {homeFlightSourceSequence,...unproven}=home.reference.sourceRequest;
   assert(Number.isSafeInteger(homeFlightSourceSequence));
   const options={cohortSize:2,movingCount:1,sharedCut:true};
   for(const strikeHome of [null,{...home,reference:{...home.reference,sourceRequest:unproven}},
    {...home,reference:{...home.reference,bodyId:strike.reference.bodyId}}])
    assert.throws(()=>control.prepareRecoveredWorkerRoute(27,strike,baseline.worldBoundary,{...options,strikeHome}),/Recovered strike conflicts/);
  }
  const ages=recovered.members.map(({execution,resources},i)=>{
   assert.equal(execution.executedThrough,at);
   if(i===1&&kind===27)assert.deepEqual(resources.worldBoundary,recovered.worldBoundary);
   else assert.deepEqual(resources.presentation.worldBoundary,recovered.worldBoundary);
   const {reference:ref,preparedReference}=resources[i===0?'nativeHomeRouteBinding':kind===26?'nativeAnimalCropRouteBinding':'nativeAnimalCropStrikeBinding'];
   assert.deepEqual(preparedReference,bindings[i][fields[i]]);
   if(i===1&&kind===27)assert.equal('attack-'+execution.binding.attackId,attack.attackId);
   const epoch=ref.worldBoundary.effectiveTime;
   replacement.client.registerClockBinding(replacement.buffer,{byteOffset:i*4,epoch,semantic:'relative',
    resourceEnd:i===1&&kind===27?ref.endTime:nativeClockResourceEnd(epoch,ref.endTime),[fields[i]]:ref});
   return floorFloat32(at-epoch);
  });
  await assert.rejects(original.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  assert.equal(original.snapshot().elapsed,at);
  const submit=replacement.frame(0,{nativeWorldBoundary:recovered.worldBoundary,
   clock:{version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}});
  await flush();await replacement.host.idle();replacement.host.present();await submit;
  const witness=await original.authority.checkHeldDraw(30,receipt,route);
  assert.deepEqual(witness.members.map(row=>row.relativeTime),ages);
  assert.deepEqual(witness.members.map(row=>row.assignmentSequence),recovered.members.map(row=>row.execution.binding.assignmentSequence));
  assert.deepEqual([...new Float32Array(replacement.gpu.buffers[0].data.buffer).subarray(0,2)],ages);
  await original.attachRecoveredResources(replacement);
  original.authority.resumeNativeIntentProduction(receipt);
  const result=await original.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
  assert.equal(result.stepsExecuted,1);
  const after=JSON.parse(result.snapshot);
  assert(Math.abs(after.elapsed-at-.05)<1e-10);
  assert.notDeepEqual(pose(after.workers[0]),pose(before.workers[0]));
  if(kind===27){
   const striker=after.raid.animals[0];
   assert.equal(striker.attackId,attack.attackId);
   assert(striker.attackRemaining<attack.attackRemaining);
   assert.deepEqual([striker.x,striker.z,striker.heading,striker.motionPhase],[attack.x,attack.z,attack.heading,attack.motionPhase]);
   assert.deepEqual(after.structures,before.structures);
   const hits=[];
   let impactState;
   for(let i=0;i<Math.ceil(attack.attackRemaining/.05)+4&&!hits.length;i++){
    const step=await original.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    hits.push(...step.events.filter(event=>event.type==='AnimalLogicalHit'));
    impactState=JSON.parse(step.snapshot);
    await original.present();
   }
   assert.deepEqual(hits.map(event=>event.attackId),[attack.attackId]);
   assert.equal(impactState.workers[0].nativeRouteAdmission,'native-home');
   if(crop){
    assert.equal(impactState.structures[0].hp,before.structures[0].hp);
    assert.deepEqual(impactState.plants.filter(plant=>plant.alive).map(plant=>plant.id),plots.slice(1));
   }else assert.equal(impactState.structures[0].hp,before.structures[0].hp-20);
   const following=await original.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   assert(!following.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===attack.attackId));
  }else assert.notEqual(after.raid.animals[0].motionPhase,attack.motionPhase);
  assert.deepEqual(after.raid.reservations,before.raid.reservations);
  assert.deepEqual(after.ledger,before.ledger);
  assert.deepEqual(original.faults,[]);
 }finally{
  await original.close();
  replacement?.client.dispose();
  await replacement?.host.dispose();
  ports.port1.close();ports.port2.close();
 }
 if(disk&&!crop){await verifyColdStrikeRetreat(disk.state);await verifySharedRetreatRecovery(disk.state);}
});

async function verifyColdStrikeRetreat(saved){
 const options=savedNativeAuthorityOptions(serialize(saved)),attackId=saved.raid.animals[0].attackId;
 const events=[];
 let held,unblock,released=false;
 const cold=await nativeProductionAuthority(saved,{...options,onReady(record){
  if(!held&&record.resources.reference?.purpose==='retreat'){
   held=record;
   return new Promise(resolve=>{unblock=resolve;});
  }
 }});
 try{
  assert(cold.authority.verifyNativeBootstrap(options.nativeBootstrap));
  await untilProduction(cold,()=>cold.records.some(record=>record.kind==='animal-crop-strike'&&record.committed));
  await cold.present();
  const first=cold.host.inspect().nativeRouteFrame;
  assert.equal(first.clockElapsed,saved.elapsed);
  assert.equal(first.bindings.find(row=>row.nativeHome).relativeTime,0);
  assert.equal(first.bindings.find(row=>row.nativeAnimalCrop?.kind===27).relativeTime,0);
  const restored=cold.snapshot();
  assert.equal(restored.raid.animals[0].attackId,attackId);
  assert.equal(restored.raid.animals[0].attackRemaining,saved.raid.animals[0].attackRemaining);
  let state=restored,jointRetreat;
  for(let i=0;i<700&&state.day===1;i++){
   await cold.present();
   assert.deepEqual(cold.faults,[]);
   if(held&&!released){
    const before=cold.snapshot();
    assert.equal(before.workers[0].nativeRouteAdmission,'native-home');
    assert.equal(before.raid.animals[0].status,'retreating');
    const step=await cold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    state=JSON.parse(step.snapshot);events.push(...step.events);
    assert.equal(step.stepsExecuted,2);
    assert.deepEqual(pose(state.raid.animals[0]),pose(before.raid.animals[0]));
    assert.notDeepEqual(pose(state.workers[0]),pose(before.workers[0]));
    assert.equal(held.committed,false);
    released=true;unblock();
   }
   const frame=cold.host.inspect().nativeRouteFrame;
   const home=frame?.bindings.find(row=>row.nativeHome),retreat=frame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat');
   if(home&&retreat&&!jointRetreat)jointRetreat={home,retreat};
   const step=await cold.command({kind:'advance',seconds:state.raid ? .05 : 1,steps:1,nightFastForward:!state.raid});
   state=JSON.parse(step.snapshot);events.push(...step.events);
   for(const key of step.residency?.missing??[])await cold.command({kind:'addChunk',key});
  }
  assert(jointRetreat,'the retreat must share a submit with the original Home');
  assert.equal(jointRetreat.retreat.relativeTime,0);
  assert(jointRetreat.home.relativeTime>0);
  assert.equal(events.filter(e=>e.type==='AnimalLogicalHit'&&e.attackId===attackId).length,1);
  assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>e.structureHit.hp),[580,560]);
  assert.equal(events.filter(e=>e.type==='AnimalRetreating').length,1);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.equal(state.day,2);
  assert.deepEqual(state.ledger,saved.ledger);
  assert.deepEqual(cold.host.inspect().errors,[]);
 }finally{unblock?.();await cold.close();}
}

async function verifySharedRetreatRecovery(saved){
 const original=await nativeProductionAuthority(saved,savedNativeAuthorityOptions(serialize(saved)));
 const ports=new MessageChannel();
 let replacement,disk;
 try{
  let state=original.snapshot(),frame,home,retreat;
  for(let i=0;i<170;i++){
   await original.present();
   frame=original.host.inspect().nativeRouteFrame;
   home=frame?.bindings.find(row=>row.nativeHome&&row.semantic==='relative');
   retreat=frame?.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat'&&row.semantic==='relative');
   if(home?.relativeTime>0&&retreat?.relativeTime>0&&frame.clockElapsed===state.elapsed)break;
   const publication=await original.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   state=JSON.parse(publication.snapshot);
   for(const key of publication.residency?.missing??[])await original.command({kind:'addChunk',key});
  }
  assert(home?.relativeTime>0&&retreat?.relativeTime>0);
  assert.equal(frame.clockElapsed,state.elapsed);
  const snapshot=await original.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert.equal(snapshot.saveAvailable,true);
  disk=prepareWorkerCheckpoint(snapshot,{slotId:saved.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert(disk.saved);
  assert.equal(disk.state.workerNativeAuthorityCheckpoint.raidFlight.retreat,true);

  original.gpu.device.destroy();original.retireResourceEndpoint();
  const receipt=await original.authority.quiesceNativeIntentProduction();
  const terminal=await original.authority.flushNativeResourcePreparation({allowRetired:true});
  assert(terminal.terminal&&terminal.callbacksSettled);
  const route=await original.authority.terminalWorkerRoute(),at=state.elapsed;
  assert.deepEqual(route,{version:2,members:[{kind:18,actorId:home.nativeHome.actorId},{kind:26,actorId:retreat.nativeAnimalCrop.actorId}]});
  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:recovered}=await original.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,receipt,route);
  assert.deepEqual(recovered.worldBoundary,frame.worldBoundary);
  const ages=recovered.members.map(({execution,resources},i)=>{
   assert.equal(execution.executedThrough,at);
   const field=i===0?'nativeHome':'nativeAnimalCrop';
   const {reference,preparedReference}=resources[i===0?'nativeHomeRouteBinding':'nativeAnimalCropRouteBinding'];
   assert.deepEqual(preparedReference,[home,retreat][i][field]);
   const actor=i===0?state.workers[0]:state.raid.animals[0];
   assert.deepEqual([execution.x,execution.z,execution.yaw],[actor.x,actor.z,actor.heading]);
   const epoch=reference.worldBoundary.effectiveTime;
   replacement.client.registerClockBinding(replacement.buffer,{byteOffset:i*4,epoch,semantic:'relative',
    resourceEnd:nativeClockResourceEnd(epoch,reference.endTime),[field]:reference});
   return floorFloat32(at-epoch);
  });
  const proofs=recovered.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}));
  assert.throws(()=>copyNativeRecoveryGroup({version:2,members:proofs},proofs[0].proof.reference.worldBoundary),/Mixed recovery/);
  const forged=structuredClone(proofs);
  forged[0].proof.assignmentSequence=forged[1].proof.assignmentSequence;
  assert.throws(()=>copyNativeRecoveryGroup({version:2,members:forged},recovered.worldBoundary),/Mixed recovery/);

  await assert.rejects(original.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  const submit=replacement.frame(0,{nativeWorldBoundary:recovered.worldBoundary,
   clock:{version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}});
  await flush();await replacement.host.idle();replacement.host.present();await submit;
  const witness=await original.authority.checkHeldDraw(30,receipt,route);
  assert.deepEqual(witness.members.map(row=>row.relativeTime),ages);
  assert.deepEqual([...new Float32Array(replacement.gpu.buffers[0].data.buffer).subarray(0,2)],ages);
  await original.attachRecoveredResources(replacement);
  original.authority.resumeNativeIntentProduction(receipt);
  const next=await original.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
  assert.equal(next.stepsExecuted,1);
  const after=JSON.parse(next.snapshot);
  assert.notDeepEqual(pose(after.workers[0]),pose(state.workers[0]));
  assert.notDeepEqual(pose(after.raid.animals[0]),pose(state.raid.animals[0]));
  assert.deepEqual(after.structures,state.structures);
  assert.deepEqual(original.faults,[]);
 }finally{
  await original.close();replacement?.client.dispose();await replacement?.host.dispose();ports.port1.close();ports.port2.close();
 }
 await verifyColdSavedRetreat(disk.state);
}

async function verifyColdSavedRetreat(saved){
 const marker=saved.workerNativeAuthorityCheckpoint.raidFlight,exit=saved.raid.animals[0].exit;
 const changed=structuredClone(saved);
 changed.raid.animals[0].exit.x+=1;
 changed.raid.animals[0].path.at(-1).x=Math.fround(exit.x+1);
 assert.throws(()=>nativeRaidFlightCheckpointActors(changed,marker),/differs from the saved cohort/);
 assert.throws(()=>nativeRaidFlightCheckpointActors(saved,{...marker,spawnSequence:marker.spawnSequence+1}),/differs from the saved cohort/);

 const input=serialize(saved),holds=new Map();
 const fresh=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(input),onReady(record){
  if(record.kind==='home-route'||record.resources.reference?.purpose==='retreat')
   return new Promise(resolve=>holds.set(record.kind,{record,release:resolve}));
 }});
 const assertPose=state=>{
  assert.equal(state.elapsed,saved.elapsed);
  assert.deepEqual(pose(state.workers[0]),pose(saved.workers[0]));
  const keys=['x','z','heading','motionPhase','attackId','hitApplied','hitsRemaining','targetId','reservation'];
  assert.deepEqual(keys.map(k=>state.raid.animals[0][k]),keys.map(k=>saved.raid.animals[0][k]));
 };
 try{
  await untilProduction(fresh,()=>holds.has('home-route'));
  assertPose(fresh.snapshot());
  assert.equal(fresh.records.some(row=>row.resources.reference?.purpose==='retreat'),false);
  holds.get('home-route').release();
  await untilProduction(fresh,()=>holds.has('animal-crop-route'));
  assertPose(fresh.snapshot());
  assert.equal(holds.get('animal-crop-route').record.committed,false);
  holds.get('animal-crop-route').release();
  await untilProduction(fresh,()=>holds.get('animal-crop-route').record.committed);
  await fresh.present();
  const frame=fresh.host.inspect().nativeRouteFrame;
  assert.equal(frame.clockElapsed,saved.elapsed);
  assert.equal(frame.bindings.find(row=>row.nativeHome).relativeTime,0);
  assert.equal(frame.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat').relativeTime,0);
  assertPose(fresh.snapshot());

  const events=[];
  let after=fresh.snapshot();
  for(let i=0;i<180&&after.raid;i++){
   await fresh.present();
   const next=await fresh.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   events.push(...next.events);after=JSON.parse(next.snapshot);
   for(const key of next.residency?.missing??[])await fresh.command({kind:'addChunk',key});
  }
  assert.equal(after.raid,null);
  assert.equal(after.workers[0].status,'home');
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert(!events.some(event=>['AnimalLogicalHit','AnimalLogicalMiss','StructureHit'].includes(event.type)));
  assert.deepEqual(after.structures,saved.structures);
  assert.deepEqual(after.ledger,saved.ledger);
  assert.deepEqual([...fresh.faults,...fresh.errors],[]);
 }finally{
  for(const {release} of holds.values())release();
  await fresh.close();
 }
}

test('terminal Canyon Draw loss retries the two live flight declarations before either GO',{timeout:90000},async()=>{
 const {state,chunkKeys,navigationView}=await canyonOpening('canyon-terminal-pending-flight');
 let held,unblock;
 const original=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,
  onReady(record,{signal}){
   if(held||record.kind!=='home-route'||!record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence)return;
   held=record;
   return new Promise((resolve,reject)=>{
    const abort=()=>reject(new DOMException('Preparation cancelled','AbortError'));
    unblock=()=>{signal.removeEventListener('abort',abort);resolve();};
    signal.addEventListener('abort',abort,{once:true});
   });
  }});
 const ports=new MessageChannel();
 let replacement;
 try{
  await original.command({kind:'pause',reason:'hiring'});
  const hire=await original.command({kind:'hire',id:'paid-canyon-pending-flight',selection:{olderFemale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'));
  let current=JSON.parse(hire.snapshot),spawn;
  for(let i=0;i<1600&&!held;i++){
   await original.present();
   if(held)break;
   const step=await original.command({kind:'advance',seconds:current.raid||current.elapsed<1?.05:1,steps:1,nightFastForward:true});
   current=JSON.parse(step.snapshot);
   spawn??=step.events.find(event=>event.type==='RaidSpawned');
   for(const key of step.residency?.missing??[])await original.command({kind:'addChunk',key});
  }
  assert(held?.packet,'the first flight Home READY must be retained by the original preparer');
  const before=original.snapshot(),at=before.elapsed,homeSource=held.resources.nativeHome.sourceRequest;
  assert.equal(before.workers[0].nativeRouteAdmission,'pending-raid-flight-resources');
  assert.equal(before.raid.animals[0].status,'entering');
  assert.equal(homeSource.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert(!original.records.some(record=>record.kind==='animal-crop-route'&&record.committed));
  original.gpu.device.destroy();
  original.retireResourceEndpoint();
  const hold=await original.authority.quiesceNativeIntentProduction({forLostDraw:true});
  const retired=await original.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(retired.terminal&&retired.callbacksSettled);
  await assert.rejects(held.packet.presented);
  assert.equal(held.committed,false);
  const route=await original.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,pendingFlight:true,members:[]});

  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:q}=await original.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(q.pendingFlight.home,homeSource);
  assert(q.worldBoundary.ticket<held.resources.worldBoundary.ticket,'world retains the earlier committed ticket');
  assert.deepEqual(q.members,[]);
  assert.equal(q.pendingFlight.at,at);
  assert.deepEqual(q.pendingFlight.worldBoundary,q.worldBoundary);
  const metadata={nativeWorldBoundary:q.worldBoundary,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  await assert.rejects(original.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  await assert.rejects(replacement.frame(0,metadata),/Replacement requires its bound worker clock/);
  const foreign={...q.pendingFlight,worldBoundary:{...q.worldBoundary,ticket:held.resources.worldBoundary.ticket}};
  await assert.rejects(replacement.frame(0,{...metadata,recoveredPendingFlight:foreign}),/Replacement requires its bound worker clock/);
  const presented=replacement.frame(0,{...metadata,recoveredPendingFlight:q.pendingFlight});
  await flush();await replacement.host.idle();replacement.host.present();await presented;
  const witness=await original.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(witness.pendingFlight,q.pendingFlight);
  assert.deepEqual(witness.worldBoundary,q.worldBoundary);
  assert.deepEqual(replacement.host.inspect().nativeRouteFrame.bindings,[]);
  assert.deepEqual(pose(original.snapshot().workers[0]),pose(before.workers[0]));
  assert.deepEqual(pose(original.snapshot().raid.animals[0]),pose(before.raid.animals[0]));
  await original.attachRecoveredResources(replacement);
  original.authority.resumeNativeIntentProduction(hold);
  await untilProduction(original,()=>original.records.some(record=>record.kind==='animal-crop-route'&&record.committed));
  const [home,crop]=['home-route','animal-crop-route'].map(kind=>original.records.findLast(record=>record.kind===kind&&record.committed));
  assert(home.resources.worldBoundary.ticket>held.resources.worldBoundary.ticket);
  assert.deepEqual(home.resources.sourceRequest,homeSource);
  assert.equal(crop.resources.reference.requestSequence,q.pendingFlight.animal.requestSequence);
  assert.equal(crop.resources.reference.bodyId,q.pendingFlight.animal.bodyId);
  assert.deepEqual(original.faults,[]);
 }finally{
  unblock?.();
  await original.close();
  replacement?.client.dispose();
  await replacement?.host.dispose();
  ports.port1.close();ports.port2.close();
 }
});

test('terminal Canyon Draw loss keeps moving Home while retrying the pending center approach',{timeout:90000},async()=>{
 const {state,chunkKeys,navigationView}=await canyonOpening('canyon-terminal-pending-approach');
 let held,unblock,homeBinding;
 const original=await nativeProductionAuthority(state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,
  onCommit(record,receipt){
   if(record.kind==='home-route'&&record.resources.sourceRequest?.homeFlightSourceSequence)homeBinding=receipt.nativeHomeRouteBinding;
  },
  onReady(record,{signal}){
   if(held||record.kind!=='animal-crop-route')return;
   held=record;
   return new Promise((resolve,reject)=>{
    const abort=()=>reject(new DOMException('Preparation cancelled','AbortError'));
    unblock=()=>{signal.removeEventListener('abort',abort);resolve();};
    signal.addEventListener('abort',abort,{once:true});
   });
  }});
 const ports=new MessageChannel();
 let replacement;
 try{
  await original.command({kind:'pause',reason:'hiring'});
  const hire=await original.command({kind:'hire',id:'paid-canyon-pending-approach',selection:{olderFemale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'));
  let current=JSON.parse(hire.snapshot),spawn;
  for(let i=0;i<1600&&!held;i++){
   await original.present();
   if(held)break;
   const step=await original.command({kind:'advance',seconds:current.raid||current.elapsed<1?.05:1,steps:1,nightFastForward:true});
   current=JSON.parse(step.snapshot);
   spawn??=step.events.find(event=>event.type==='RaidSpawned');
   for(const key of step.residency?.missing??[])await original.command({kind:'addChunk',key});
  }
  assert(held?.packet&&homeBinding,'the center READY must wait while the declared flight Home is acquired');
  assert.equal(homeBinding.reference.sourceRequest.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  const stationary=original.snapshot();
  const step=await original.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert.equal(step.stepsExecuted,2);
  const before=JSON.parse(step.snapshot),at=before.elapsed;
  assert.equal(before.workers[0].nativeRouteAdmission,'native-home');
  assert.notDeepEqual(pose(before.workers[0]),pose(stationary.workers[0]));
  assert.deepEqual(before.raid.animals[0],stationary.raid.animals[0]);
  original.gpu.device.destroy();
  original.retireResourceEndpoint();
  const hold=await original.authority.quiesceNativeIntentProduction({forLostDraw:true});
  assert((await original.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true})).terminal);
  await assert.rejects(held.packet.presented);
  assert.equal(held.committed,false);
  const route=await original.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:18,actorId:homeBinding.reference.actorId});

  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:q}=await original.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  assert.deepEqual(q.execution.binding,homeBinding);
  assert.equal(q.execution.executedThrough,at);
  assert.deepEqual(pose({...q.execution,heading:q.execution.yaw}),pose(before.workers[0]));
  const ref=homeBinding.reference,epoch=ref.worldBoundary.effectiveTime;
  replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
   resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),nativeHome:ref});
  const metadata={nativeWorldBoundary:ref.worldBoundary,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  await assert.rejects(original.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  const presented=replacement.frame(0,metadata);
  await flush();await replacement.host.idle();replacement.host.present();await presented;
  const witness=await original.authority.checkHeldDraw(30,hold,route);
  assert(witness.relativeTime>0);
  assert.equal(witness.relativeTime,floorFloat32(at-epoch));
  assert(!replacement.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop));
  assert.deepEqual(original.snapshot().raid.animals[0],before.raid.animals[0]);
  await original.attachRecoveredResources(replacement);
  original.authority.resumeNativeIntentProduction(hold);
  await untilProduction(original,()=>original.records.some(record=>record.kind==='animal-crop-route'&&record.committed));
  const crop=original.records.find(record=>record.kind==='animal-crop-route'&&record.committed);
  assert(crop.resources.worldBoundary.ticket>held.resources.worldBoundary.ticket);
  for(const key of ['bodyId','requestSequence','targetId','x','z','yaw','phase'])
   assert.equal(crop.resources.reference[key],held.resources.reference[key]);
  await original.present();await crop.packet.presented;
  const joint=replacement.host.inspect().nativeRouteFrame.bindings;
  assert.equal(joint.find(row=>row.nativeAnimalCrop).relativeTime,0);
  assert.equal(joint.find(row=>row.nativeHome).relativeTime,witness.relativeTime);
  assert.deepEqual(original.faults,[]);
 }finally{
  unblock?.();
  await original.close();
  replacement?.client.dispose();
  await replacement?.host.dispose();
  ports.port1.close();ports.port2.close();
 }
});
