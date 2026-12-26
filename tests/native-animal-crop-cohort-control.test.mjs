import assert from 'node:assert/strict';
import test from 'node:test';
import {createWorkerSaveCoordinator} from '../src/persistence/worker-save.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {readFileSync} from 'node:fs';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeCropWaveCheckpoint,savedNativeWaveWait,validateNativeCropWaveCheckpoint} from '../src/simulation/native-crop-wave-checkpoint.js';
import {nativeAnimalCropPublicationMatches,nativeShelteredPressureWave,nativeWaveApproachRetirement,nativeWaveCropLossRetirement,nativeWaveCropReservationRetirement,planNight,savedRaidStrike} from '../src/simulation/raids.js';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {createNativeRouteControl} from '../src/rendering/native-route-control.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {copyAnimalWaveWaiting,copyNativeAnimalCropReference} from '../src/world/native-animal-crop-resource.js';
import {createNativeIntentControlPublication} from '../src/simulation/native-intent-control-publication.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {copyNativeRecoveryGroup,matchesStationaryCropWaveRecovery,recoveredCropWaveFinishedBodies} from '../src/world/native-worker-route-recovery.js';
import {centerRuinAnimalOwners,centerRuinClockRevocations,centerRuinRetirements,centerRuinStrikeCompletions,centerSource} from '../src/world/native-center-ruin-source.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url));
const seed712Wave = () => deserialize(gunzipSync(read('tests/fixtures/sabana712-d6-native-multi-reservation.json.gz')).toString());
const waveChunks = Array.from({length:12},(_,i)=>`${1+i%3},${-1+Math.floor(i/3)}`);
const liveWaveChunks = Array.from({length:25},(_,i)=>`${i%5},${Math.floor(i/5)-2}`);
const liveWave = () => deserialize(gunzipSync(read('tests/fixtures/raid-pressure-v3-saved-night6.json.gz')).toString());

test('a moved crop waiter can reload only from its confirmed loss and exact stopped pose',()=>{
  const state=liveWave(),crop=state.plants[0];
  const animal={id:'animal-64',species:'warthog',radius:1.1,x:39.93,z:115.69,heading:-1.035,motionPhase:.02,
    status:'waiting',hitsRemaining:3,attackId:'attack-62',hitApplied:true,attackRemaining:0,
    spawn:{x:40,z:115.65},exit:{x:40,z:118.65},raidWait:{reason:'contention',since:8,retryAt:16,moveRetryAt:8}};
  const other={...animal,id:'animal-65',status:'gone',spawn:{x:44,z:115.65},exit:{x:44,z:118.65}};
  state.elapsed=8.4;state.sequence=100;
  state.raid={id:'raid-6-night',daytime:false,pressureFacts:{introductory:false},waves:[[animal,other].map(({species})=>({species,hits:4}))],
    animals:[animal,other],reservations:{},waitQueue:[animal.id]};
  state.events=[{id:'event-60',type:'RaidSpawned',simulationTime:1,raidFacts:{id:state.raid.id,
    actors:[animal,other].map(({id,species,spawn,exit})=>({id,species,spawn,exit,hitsRemaining:4}))}},
  {id:'event-65',type:'CropDestroyed',targetId:crop.id,simulationTime:8}];
  crop.alive=false;
  animal.nativeCropLossWait={version:1,eventId:'event-65',raidSpawnSequence:60,cropId:crop.id,
    at:8,x:animal.x,z:animal.z,yaw:animal.heading,phase:animal.motionPhase,quota:3};
  assert.equal(savedNativeWaveWait({...state,raid:{...state.raid,waves:[{}]}},animal),null);
  const origin=savedNativeWaveWait(state,animal);
  assert.deepEqual(origin,{event:60,since:8,loss:{eventSequence:65,at:8}});
  const checkpoint=nativeCropWaveCheckpoint(state);
  assert.deepEqual(checkpoint?.actors,[{id:animal.id,mode:'waiting'}]);
  assert.equal(validateNativeCropWaveCheckpoint(checkpoint,state),checkpoint);
  for(const mutate of [
    a=>{delete a.nativeCropLossWait;},a=>{a.motionPhase=0;},a=>{a.x+=.1;},
    a=>{a.nativeCropLossWait.eventId='event-61';},a=>{a.nativeCropLossWait.quota++;},
    (_a,s)=>{s.events[1].targetId='plant-1';},(_a,s)=>{s.events[0].raidFacts.actors[0].species='hyena';},
  ]){
    const changed=structuredClone(state),a=changed.raid.animals[0];
    mutate(a,changed);
    assert.equal(savedNativeWaveWait(changed,a),null);
    assert.throws(()=>validateNativeCropWaveCheckpoint(checkpoint,changed),/another source/);
  }
  const standing={actorId:64,bodyId:2,x:animal.x,z:animal.z,radius:animal.radius,yaw:animal.heading,phase:animal.motionPhase,
    exitX:animal.exit.x,exitZ:animal.exit.z,at:8,since:8,quota:3,loss:origin.loss};
  const group={raidSpawnSequence:60,centerId:2,centerX:state.structures[0].x,centerZ:state.structures[0].z,bodies:[standing]};
  assert.deepEqual(copyAnimalWaveWaiting(group,[],state.elapsed,{recovery:true}).bodies,[standing]);
  for(const loss of [undefined,{eventSequence:60,at:8},{eventSequence:65,at:8.1}])
    assert.throws(()=>copyAnimalWaveWaiting({...group,bodies:[{...standing,loss}]},[],state.elapsed,{recovery:true}),/invalid waiting/i);
  const world={version:1,authorityEpoch:'stationary-crop-test',nativeSession:1,ticket:2,effectiveTime:7};
  const offer={version:2,members:[],cropWave:{version:1,raidId:state.raid.id,at:state.elapsed,
    pending:[],finished:[],waiting:group,stationary:true}};
  const stationary=copyNativeRecoveryGroup(offer,world).cropWave;
  assert(matchesStationaryCropWaveRecovery(stationary,offer.cropWave,world));
  assert(!matchesStationaryCropWaveRecovery(undefined,stationary,world));
  assert(!matchesStationaryCropWaveRecovery(stationary,undefined,world));
  assert(!matchesStationaryCropWaveRecovery(stationary,offer.cropWave,null));
  assert(!matchesStationaryCropWaveRecovery(stationary,offer.cropWave,{...world,effectiveTime:9}));
  const forged=structuredClone(stationary);
  forged.waiting.bodies[0].loss.eventSequence++;
  assert(!matchesStationaryCropWaveRecovery(forged,stationary,world));
  assert.throws(()=>copyNativeRecoveryGroup({...offer,cropWave:{...offer.cropWave,unacquired:true}},world),/Invalid held crop wave/);
  assert.throws(()=>copyNativeRecoveryGroup({...offer,cropWave:{...offer.cropWave,waiting:undefined}},world),/requires a confirmed crop loss/);
});

test('the crop roster retires a captured approach only after the confirmed loss of its own crop',()=>{
  const reference={kind:26,actorId:67,radius:1.1,targetId:33,targetX:12,targetZ:-4,phase:2,
    worldBoundary:{effectiveTime:55.60}};
  const crop={id:'plant-33',alive:false,x:12,z:-4};
  const loss={type:'CropDestroyed',targetId:crop.id,simulationTime:63.82};
  const state={elapsed:63.84,plants:[crop],events:[loss]};
  const actor={id:'animal-67',radius:1.1,status:'waiting',targetId:null,reservation:null,motionPhase:3};
  assert.equal(nativeWaveCropLossRetirement(state,actor,reference),loss);
  assert.equal(nativeWaveCropLossRetirement(state,{...actor,id:'animal-68'},reference),null);
  assert.equal(nativeWaveCropLossRetirement(state,{...actor,reservation:'crop:plant-33'},reference),null);
  assert.equal(nativeWaveCropLossRetirement(state,{...actor,targetId:crop.id},reference),null);
  assert.equal(nativeWaveCropLossRetirement({...state,plants:[{...crop,alive:true}]},actor,reference),null);
  assert.equal(nativeWaveCropLossRetirement({...state,events:[{...loss,targetId:'plant-35'}]},actor,reference),null);
  assert.equal(nativeWaveCropLossRetirement({...state,elapsed:63.80},actor,reference),null);
  assert.equal(nativeWaveCropLossRetirement(state,actor,{...reference,worldBoundary:{effectiveTime:63.83}}),null);
});

test('a stopped wave retreat keeps its exit and revokes only the matching generation',()=>{
  const worldBoundary={authorityEpoch:'wave',nativeSession:1,effectiveTime:63};
  const reference={kind:26,purpose:'retreat',actorId:67,bodyId:4,targetId:null,centerId:null,
    targetX:31,targetZ:-12,radius:1.1,slot:3,generation:5,worldBoundary,endTime:70};
  const animal={id:'animal-67',species:'warthog',status:'retreating',exit:{x:31,z:-12}};
  const cut={type:'AnimalRetreatRouteStopped',targetId:animal.id,species:animal.species,simulationTime:64,
    cropReservationStop:{bodyId:4,targetId:null,targetX:31,targetZ:-12,radius:1.1,
      handle:{authorityEpoch:'wave',session:1,slot:3,generation:5}}};
  const state={elapsed:65,events:[cut]};
  assert.equal(nativeWaveCropReservationRetirement(state,animal,reference),cut);
  for(const changed of [{generation:6},{slot:4},{actorId:68},{bodyId:5},{targetX:32},{targetZ:-11},
    {targetId:35},{centerId:2},{endTime:64},{purpose:undefined},{purpose:'center'},
    {worldBoundary:{...worldBoundary,nativeSession:2}},{worldBoundary:{...worldBoundary,authorityEpoch:'other'}}])
    assert.equal(nativeWaveCropReservationRetirement(state,animal,{...reference,...changed}),null);
});

test('a reservation stop retires only the revoked crop approach while the crop stays leased',()=>{
  const worldBoundary={authorityEpoch:'wave',nativeSession:1,effectiveTime:63};
  const reference={kind:26,actorId:67,bodyId:4,targetId:33,radius:1.1,slot:3,generation:5,worldBoundary,endTime:70};
  const animal={id:'animal-67',species:'warthog',status:'walking',targetId:'plant-33',reservation:'crop:plant-33'};
  const cut={type:'AnimalCropRouteStopped',targetId:animal.id,species:animal.species,simulationTime:64,
    cropReservationStop:{bodyId:4,targetId:33,radius:1.1,handle:{authorityEpoch:'wave',session:1,slot:3,generation:5}}};
  const state={elapsed:65,events:[cut],plants:[{id:animal.targetId,alive:true}],raid:{reservations:{[animal.reservation]:animal.id}}};
  assert.equal(nativeWaveCropReservationRetirement(state,animal,reference),cut);
  for(const changed of [{generation:6},{slot:4},{bodyId:5},{targetId:35},{endTime:64},{purpose:'retreat'},
    {worldBoundary:{...worldBoundary,nativeSession:2}},{worldBoundary:{...worldBoundary,authorityEpoch:'other'}}])
    assert.equal(nativeWaveCropReservationRetirement(state,animal,{...reference,...changed}),null);
  assert.equal(nativeWaveCropReservationRetirement({...state,elapsed:63.9},animal,reference),null);
});

test('an ordinary live crop wave keeps its born bodies stationary through corridor residency and first READY',async()=>{
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  const legacy=await nativeProductionAuthority(liveWave(),{chunkKeys:liveWaveChunks});
  let legacyTargets,legacySpawn;
  try{
    const waiting=legacy.command(step);
    for(const key of waiting.residency.missing)legacy.command({kind:'addChunk',key});
    const born=legacy.command(step);
    legacySpawn=born.events.find(event=>event.type==='RaidSpawned');
    legacyTargets=JSON.parse(born.snapshot).raid.animals.map(a=>a.targetId);
  }finally{await legacy.close();}
  let deliver,acquiredAdvance;
  const run=await nativeProductionAuthority(liveWave(),{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
    emptyBeastPhysics:true,drawCropCohort:true,
    onReady:record=>record===run.records[0]?new Promise(resolve=>{deliver=resolve;}):undefined,
    onCommit:record=>{if(record===run.records[0])acquiredAdvance=run.command(step);}});
  const frozen=rows=>rows.map(({id,x,z,heading,motionPhase})=>[id,x,z,heading??0,motionPhase??0]);
  try{
    const waiting=run.command(step);
    // The full footprint for ground contact can touch adjacent sectors.
    assert(waiting.residency.missing.includes('1,3'));
    for(const key of waiting.residency.missing)await run.command({kind:'addChunk',key});
    const born=await run.command(step),state=JSON.parse(born.snapshot);
    assert.deepEqual(born.events.find(event=>event.type==='RaidSpawned'),legacySpawn);
    assert.deepEqual(state.raid.animals.map(a=>a.targetId),legacyTargets);
    assert.equal(new Set(Object.values(state.raid.reservations)).size,8);
    assert.deepEqual(born.residency.missing,['0,3']);
    assert.deepEqual(run.records,[]);
    const poses=frozen(state.raid.animals);
    assert.deepEqual(poses,legacySpawn.raidFacts.actors.map(({id,spawn})=>[id,spawn.x,spawn.z,0,0]));
    const noTerrain=await run.command(step);
    assert.deepEqual(frozen(JSON.parse(noTerrain.snapshot).raid.animals),poses);
    assert.deepEqual(run.records,[]);
    await run.command({kind:'addChunk',key:'0,3'});
    await untilProduction(run,()=>deliver);
    const noReady=await run.command(step);
    assert.deepEqual(frozen(JSON.parse(noReady.snapshot).raid.animals),poses);
    assert.equal(run.records[0].committed,false);
    deliver();
    await untilProduction(run,()=>acquiredAdvance);
    assert(acquiredAdvance instanceof Promise);
    const advanced=await withDraw(run,acquiredAdvance);
    const record=run.records[0],source=record.cropBinding;
    const frame=(await record.packet.presented).nativeSubmission;
    assert.equal(frame.assignment,source.assignmentSequence);
    assert.equal(frame.elapsed,source.reference.worldBoundary.effectiveTime);
    const mover=JSON.parse(advanced.snapshot).raid.animals;
    const first=mover.findIndex(a=>a.id==='animal-'+source.reference.actorId);
    assert(first>=0&&mover[first].motionPhase>0);
    assert.equal(source.reference.bodyId,first+1);
    assert.deepEqual(frozen(mover).filter((_,i)=>i!==first),poses.filter((_,i)=>i!==first));
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{deliver?.();await run.close();}
});

for(const [expectedDay,title] of [
  [53,'the ordinary Sabana pressure plan declares its buffalo in the native crop wave'],
  [44,'an ordinary Sabana crop approach can replace an unswept graph route without changing its target'],
  [45,'the ordinary Sabana pressure plan declares its lion in the native crop wave'],
])test(title,async()=>{
  let state=liveWave();
  if(expectedDay!==53){
    const nightTime=state.time;
    state.time=0;
    const setup=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks});
    try{
      let planted=0;
      for(const z of [6,8,10,12])for(const x of [4,6,8,10,12,14]){
        if(planted===16)break;
        const result=setup.command({kind:'plant',id:`wave-yuca-${x}-${z}`,species:'yuca',x,z});
        if(result.value===true)planted++;
      }
      assert.equal(planted,16);
      state=setup.snapshot();
      state.time=nightTime;
      assert.deepEqual(state.ledger.balance,{n:'358',d:'1'});
    }finally{await setup.close();}
  }
  do{state.day++;state.nightPlan=null;planNight(state);}
  while(state.day<expectedDay);
  assert.equal(state.day,expectedDay);
  assert.equal(state.nightPlan.waves.length,1);
  assert(state.nightPlan.group.includes('buffalo'));
  assert.equal(state.nightPlan.group.includes('lion'),expectedDay===45);
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
    emptyBeastPhysics:true,drawCropCohort:true});
  const declarations=[],send=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{if(message.cropWaveBirth)declarations.push(message.cropWaveBirth);send(message);};
  try{
    let spawn;
    for(let i=0;i<16&&!spawn;i++){
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      spawn=result.events.find(event=>event.type==='RaidSpawned');
    }
    assert(spawn,'Expected the authored pressure wave');
    await untilProduction(run,()=>declarations.length&&run.records.some(row=>row.committed));
    assert.equal(declarations.length,1);
    assert.deepEqual(spawn.raidFacts.actors.map(actor=>actor.species),state.nightPlan.group);
    const owners=[...declarations[0].requests,...(declarations[0].waiting??[])];
    assert.equal(owners.length,spawn.raidFacts.actors.length);
    assert.equal(new Set(owners.map(owner=>owner.bodyId)).size,owners.length);
    for(const {id,spawn:point,species} of spawn.raidFacts.actors){
      const body=owners.find(owner=>owner.actorId===Number(id.slice(7)));
      assert(body,`Missing ${species} body for ${id}`);
      assert.deepEqual([body.x,body.z,body.phase],[point.x,point.z,0]);
    }
    const first=run.records.find(row=>row.committed);
    const {nativeSubmission}=await withDraw(run,first.packet.presented);
    assert.equal(nativeSubmission.assignment,first.cropBinding.assignmentSequence);
    if(expectedDay===44){
      const {actorId,bodyId,targetId,targetX,targetZ}=first.cropBinding.reference;
      const owner=declarations[0].requests[0];
      assert.equal(actorId,Number(spawn.raidFacts.actors[0].id.slice(7)));
      assert.deepEqual([actorId,bodyId,targetId,targetX,targetZ],
        [owner.actorId,owner.bodyId,owner.targetId,owner.targetX,owner.targetZ]);
    }
    assert.deepEqual(run.faults,[]);
  }finally{await run.close();}
});

for(const beforeDeparture of [true,false])test(`the last native departure releases the next planned wave (retreat in progress=${beforeDeparture})`,async()=>{
  const fixture=beforeDeparture?'sabana712-d38-before-native-wave-handoff':'sabana712-d38-native-wave-handoff';
  const disk=gunzipSync(read(`tests/fixtures/${fixture}.json.gz`)).toString(),state=deserialize(disk);
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),emptyBeastPhysics:true,drawCropCohort:true});
  const gone=[],declared=[],post=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{if(message.cropWaveBirth)declared.push(message.cropWaveBirth);post(message);};
  try{
    if(!beforeDeparture){
      const gap=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
      assert.equal(gap.saveAvailable,true);
      assert.deepEqual(gap.nativeAuthorityCheckpoint.cropWave,{version:3,raidId:state.raid.id,at:gap.elapsed,
        actors:[],nextWaveIndex:1,lastActorId:state.raid.animals.at(-1).id});
      const saved=prepareWorkerCheckpoint(gap,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
      saved.state.workerNativeAuthorityCheckpoint.cropWave.nextWaveIndex++;
      assert.throws(()=>savedNativeAuthorityOptions(serialize(saved.state)),/checkpoint has another source/);
    }
    let birth;
    for(let i=0;i<240&&!birth;i++){
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
      gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
      birth=result.events.find(event=>event.type==='RaidWaveSpawned');
      assert(!result.events.some(event=>event.type==='RaidEnded'||event.type==='RaidSpawned'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
    }
    assert(birth,'The scheduler did not publish the next birth');
    const previous=state.raid.animals.filter(a=>a.status!=='gone');
    assert.deepEqual(gone,previous.map(a=>a.id));
    assert.equal(birth.raidFacts.id,state.raid.id);
    assert.equal(birth.raidFacts.waveIndex,1);
    assert.deepEqual(birth.raidFacts.actors.map(actor=>actor.species),['warthog']);
    const actor=Number(birth.raidFacts.actors[0].id.slice(7));
    const row=()=>run.records.find(record=>record.committed&&record.acquiredReference?.actorId===actor);
    await untilProduction(run,()=>!!row(),{publish:false});
    assert.equal(declared.length,1);
    assert.equal(declared[0].raidSpawnSequence,Number(birth.id.slice(6)));
    assert.deepEqual(declared[0].requests.map(request=>request.actorId),[actor]);
    const route=row(),{nativeSubmission}=await withDraw(run,route.packet.presented,{publish:false});
    assert.equal(nativeSubmission.assignment,route.cropBinding.assignmentSequence);
    assert.equal(route.acquiredReference.bodyId,declared[0].requests[0].bodyId);
    if(beforeDeparture)assert.notEqual(route.acquiredReference.bodyId,run.records.find(record=>
      record.acquiredReference?.actorId===Number(previous[0].id.slice(7))).acquiredReference.bodyId);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

test('the second planned wave has stationary native bodies and retreats after the only center falls',async()=>{
  const state=deserialize(gunzipSync(read('tests/fixtures/sabana712-d38-before-two-wave-raid.json.gz')).toString());
  assert.deepEqual(state.nightPlan.waves.map(wave=>wave.length),[16,1]);
  // Keep the authored plan and reproduce the same post-loss empty target set.
  state.plants=[];
  state.tasks=[];
  state.structures[0].hp=145;
  const chunkKeys=Array.from({length:42},(_,i)=>`${i%6},${Math.floor(i/6)-3}`);
  const run=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true});
  const commands=[],events=[],departures=[],declarations=[],requests=[],post=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{
    if(message.cropWaveBirth)declarations.push(message);
    if(message.pendingAnimalCrop?.purpose==='retreat')requests.push(message);
    post(message);
  };
  try{
    for(let i=0;i<360&&!events.some(event=>event.type==='RaidEnded');i++){
      const command=commands.shift()??{kind:'advance',seconds:departures.length<15?.05:.02,
        steps:departures.length<15?2:1,nightFastForward:false};
      const result=await withDraw(run,run.command(command),{publish:false});
      assert.deepEqual(result.residency.missing,[]);
      const cut=result.centerMotionPublication;
      if(cut){
        const whole=command.steps-result.stepsExecuted-(cut.remainingSeconds>0?1:0);
        if(cut.remainingSeconds>0)commands.push({...command,seconds:cut.remainingSeconds,steps:1});
        if(whole)commands.push({...command,steps:whole});
      }
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone').map(event=>event.actorId));
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert.equal(declarations.length,2);
    const birth=events.find(event=>event.type==='RaidWaveSpawned');
    assert(birth);
    const [animal]=birth.raidFacts.actors,actorId=Number(animal.id.slice(7));
    const stationary=declarations[1];
    assert.equal(stationary.effectiveTime,birth.simulationTime);
    assert.equal(stationary.cropWaveBirth.raidSpawnSequence,Number(birth.id.slice(6)));
    assert.deepEqual(stationary.cropWaveBirth.requests,[]);
    const [body]=stationary.cropWaveBirth.waiting;
    assert.deepEqual([body.actorId,body.x,body.z,body.phase,body.exitX,body.exitZ],
      [actorId,animal.spawn.x,animal.spawn.z,0,animal.exit.x,animal.exit.z]);
    const retreat=events.find(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id);
    assert.equal(retreat.reason,'no-reachable-unleased-target');
    assert.equal(retreat.hitsRemaining,animal.hitsRemaining);
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    assert.equal(events.filter(event=>event.type==='StructureRuined').length,1);
    assert.equal(departures.length,17);
    assert.equal(departures.at(-1),animal.id);
    const routes=run.records.filter(record=>record.acquiredReference?.actorId===actorId);
    assert.equal(routes.length,1);
    const row=routes[0],ref=row.acquiredReference;
    assert.deepEqual([ref.kind,ref.purpose,ref.bodyId,ref.x,ref.z,ref.phase],
      [26,'retreat',body.bodyId,body.x,body.z,body.phase]);
    const {nativeSubmission}=await withDraw(run,row.packet.presented,{publish:false});
    assert.equal(nativeSubmission.assignment,row.cropBinding.assignmentSequence);
    const request=requests.find(message=>message.actorId===actorId);
    const epoch=stationary.authorityEpoch,at=stationary.effectiveTime;
    const mirror=createNativeRouteControl({authorityEpoch:epoch,initialSequence:stationary.sequence-1,initialTime:at});
    mirror.acceptClock({protocolVersion:2,clockVersion:1,authorityEpoch:epoch,nativeSession:ref.worldBoundary.nativeSession,
      clockSequence:1,intentSequence:stationary.sequence-1,committedThrough:at,rate:1,paused:false,reanchor:true,
      anchorAbsoluteMs:0,anchorLogicalTime:at},{baseline:true});
    assert.throws(()=>mirror.accept({...stationary,targetId:2}),/Stationary crop birth cannot authorize an intent/);
    assert.equal(mirror.accept(stationary),true);
    assert.throws(()=>mirror.accept({...request,pendingAnimalCrop:{...request.pendingAnimalCrop,bodyId:body.bodyId+1}}),
      /Live crop request differs from its waiting body/);
    assert.equal(mirror.accept(request),true);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

test('a later rhino with unknown approach retains its body while terrain is admitted',async()=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d35-before-rhino-second-wave.json.gz')).toString();
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk);
  assert.deepEqual(state.raid.pendingWavePlan.group,['rhino']);
  const run=await nativeProductionAuthority(state,{...options,emptyBeastPhysics:true,drawCropCohort:true,
    prepareNativeTerrainResources(){throw Error('No graphical route or terrain ticket has acquired yet');}});
  const declarations=[],departures=[],events=[],admitted=new Set(),send=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{if(message.cropWaveBirth)declarations.push(message.cropWaveBirth);send(message);};
  const advance={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  let origin,quota,checkpoint;
  try{
    for(let i=0;i<1100&&!events.some(event=>event.type==='RaidEnded');i++){
      const result=await withDraw(run,run.command(advance),{publish:false});
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      const live=JSON.parse(result.snapshot);
      const animal=live.raid?.waveIndex===1?live.raid.animals.at(-1):null;
      if(animal?.status==='waiting'){
        assert.equal(animal.targetId,null);
        assert.equal(animal.reservation,null);
        if(!origin){
          [{waiting:[origin]}]=declarations;
          quota=animal.hitsRemaining;
          checkpoint=await withDraw(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}),{publish:false});
        }
        assert.deepEqual([animal.x,animal.z,animal.motionPhase??0,animal.hitsRemaining],
          [origin.x,origin.z,origin.phase,quota]);
        assert(!run.records.some(record=>record.committed));
      }
      for(const key of result.residency.missing){
        const added=await withDraw(run,run.command({kind:'addChunk',key}),{publish:false});
        if(added.value)admitted.add(key);
      }
      await run.present();
    }
    assert.equal(declarations.length,1);
    const [{requests,waitingCenter,raidSpawnSequence}]=declarations;
    const birth=events.find(event=>event.type==='RaidWaveSpawned');
    assert.equal(raidSpawnSequence,Number(birth.id.slice(6)));
    const [animal]=birth.raidFacts.actors;
    assert.deepEqual(requests,[]);
    assert.deepEqual(waitingCenter,{centerId:2,centerX:83,centerZ:0});
    assert.deepEqual([origin.radius,origin.x,origin.z,origin.phase,quota],
      [ANIMAL_ACTIONS.animals.rhino.presentation.footprint.radius,animal.spawn.x,animal.spawn.z,0,animal.hitsRemaining]);
    assert(checkpoint.saveAvailable);
    assert.deepEqual(checkpoint.nativeAuthorityCheckpoint.cropWave.actors,[{id:animal.id,mode:'waiting'}]);
    assert(admitted.has('-1,-1'));
    const [route]=run.records.filter(record=>record.committed);
    assert.equal(run.records.filter(record=>record.committed).length,1);
    const ref=route.acquiredReference;
    assert.deepEqual([ref.bodyId,ref.x,ref.z,ref.phase,ref.purpose,ref.targetX,ref.targetZ],
      [origin.bodyId,origin.x,origin.z,0,'retreat',animal.exit.x,animal.exit.z]);
    const {nativeSubmission}=await withDraw(run,route.packet.presented,{publish:false});
    assert.equal(nativeSubmission.assignment,route.cropBinding.assignmentSequence);
    assert.deepEqual(departures.map(event=>event.actorId),[animal.id]);
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    assert(!events.some(event=>event.type==='AnimalLogicalHit'));
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

for(const liveCut of [false,true])test(`terminal Draw loss restores a rhino waiting at its birth before it owns a route (live=${liveCut})`,async t=>{
  const file=liveCut?'sabana712-d35-before-rhino-live-handoff':'sabana712-d35-before-rhino-second-wave';
  const disk=gunzipSync(read(`tests/fixtures/${file}.json.gz`)).toString();
  const options=savedNativeAuthorityOptions(disk),channel=new MessageChannel();
  const run=await nativeProductionAuthority(deserialize(disk),{...options,emptyBeastPhysics:true,drawCropCohort:true,
    prepareNativeTerrainResources(){throw Error('No graphical terrain ticket has acquired yet');}});
  const advance={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  let draw;
  try{
    let actor,birth,elapsed,priorRetreat,departure;
    if(liveCut){
      const retreat=()=>run.records.find(record=>record.committed&&record.acquiredReference?.purpose==='retreat');
      await untilProduction(run,()=>!!retreat(),{publish:false});
      priorRetreat=retreat().acquiredReference;
      await withDraw(run,retreat().packet.presented,{publish:false});
    }
    const stepLimit=liveCut?300:20;
    for(let i=0;i<stepLimit&&actor?.status!=='waiting';i++){
      const result=await withDraw(run,run.command(advance),{publish:false});
      birth??=result.events.find(event=>event.type==='RaidWaveSpawned');
      const gone=result.presentationJournal.find(fact=>fact.kind==='animalGone');
      if(liveCut&&gone){
        assert.equal(departure,undefined);
        assert.equal(gone.actorId,'animal-'+priorRetreat.actorId);
        departure=gone;
        await withDraw(run,run.drawCropCohort(),{publish:false});
        assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
      }
      const state=JSON.parse(result.snapshot);
      [actor]=state.raid.animals.filter(animal=>animal.status!=='gone');
      elapsed=state.elapsed;
      if(!liveCut&&actor?.status!=='waiting')for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
    }
    assert.equal(actor.status,'waiting');
    assert.equal(actor.raidWait.reason,'unknown');
    assert.equal(run.records.length,liveCut?1:0);
    if(liveCut)assert(departure?.at<=birth.simulationTime);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute(),waitingBirthAt=birth.simulationTime;
    assert.deepEqual(route,{version:2,cropWave:'raid-35-night',members:[],waitingBirthAt});
    const holdId=30,attach=proof=>run.authority.attachHeldWorkerRoute(channel.port1,'production-control',holdId,hold,proof);
    await assert.rejects(attach({...route,waitingBirthAt:elapsed}),/Expected current native recovery assignments/);
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:holdId}});
    const {recoveredWorkerRoute:recovered}=await attach(route),{cropWave,worldBoundary}=recovered;
    assert.deepEqual(worldBoundary,priorRetreat?.worldBoundary??null);
    assert.deepEqual(recovered.members,[]);
    assert.equal(cropWave.at,elapsed);
    assert.equal(cropWave.waitingBirthAt,waitingBirthAt);
    const [body]=cropWave.waiting.bodies;
    if(liveCut)assert.notEqual(body.bodyId,priorRetreat.bodyId);
    assert.deepEqual([body.actorId,body.x,body.z,body.phase,body.since,body.quota],
      [Number(actor.id.slice(7)),actor.x,actor.z,0,actor.raidWait.since,actor.hitsRemaining]);
    const submit=(proof,boundary=worldBoundary)=>draw.frame(3,{nativeWorldBoundary:boundary,
      ...(proof?{recoveredStationaryCropWave:proof}:{}),clock:{...run.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}},[]);
    if(liveCut){
      await assert.rejects(submit(cropWave,null),/Native mutation invalidated the prepared frame/);
      const formerBody={...body,bodyId:priorRetreat.bodyId,actorId:priorRetreat.actorId};
      await assert.rejects(submit({...cropWave,waiting:{...cropWave.waiting,bodies:[formerBody]}}),
        /Replacement requires its bound worker clock/);
      assert.equal(draw.gpu.canvasSubmissions.length,0);
    }
    for(const proof of [undefined,{...cropWave,waiting:{...cropWave.waiting,bodies:[{...body,bodyId:body.bodyId+1}]}},
      {...cropWave,waiting:{...cropWave.waiting,bodies:[{...body,x:body.x+.125}]}}]){
      await assert.rejects(submit(proof),/Replacement requires its bound worker clock/);
      assert.equal(draw.gpu.canvasSubmissions.length,0);
    }
    const presenting=submit(cropWave);
    await flush();await draw.host.idle();
    await assert.rejects(run.authority.checkHeldDraw(holdId,hold,route),/Missing submitted worker route/);
    assert.equal(run.authority.nativeIntentProductionStatus().phase,'suspended');
    draw.host.present();await presenting;
    const evidence=await run.authority.checkHeldDraw(holdId,hold,route);
    assert.deepEqual(evidence.stationaryCropWave,cropWave);
    assert.equal(evidence.elapsed,elapsed);
    assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
    await run.attachRecoveredResources(draw,{cropGroups:[]});
    assert(run.authority.resumeNativeIntentProduction(hold));
    const continued=await withDraw(run,run.command(advance),{publish:false});
    assert(continued.elapsed>elapsed);
    const waiting=JSON.parse(continued.snapshot).raid.animals.at(-1);
    assert.equal(waiting.status,'waiting');
    assert.deepEqual([waiting.x,waiting.z,waiting.hitsRemaining],[body.x,body.z,body.quota]);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    if(liveCut)t.diagnostic(JSON.stringify({departed:{actor:departure.actorId,body:priorRetreat.bodyId,at:departure.at},
      waiting:{actor:body.actorId,body:body.bodyId,born:waitingBirthAt,held:elapsed},
      world:worldBoundary.ticket,frame:evidence.frameSequence,resumed:continued.elapsed}));
  }finally{await run.close();}
});

for(const liveCut of [false,true])test(`terminal Draw recovery holds the empty wave census until the replacement submits it (live=${liveCut})`,async()=>{
  const file=liveCut?'sabana712-d38-before-native-wave-handoff':'sabana712-d38-native-wave-handoff';
  const disk=gunzipSync(read(`tests/fixtures/${file}.json.gz`)).toString(),options=savedNativeAuthorityOptions(disk);
  const state=deserialize(disk),channel=new MessageChannel();
  const run=await nativeProductionAuthority(state,{...options,
    chunkKeys:liveCut?options.chunkKeys.filter(key=>!key.startsWith('5,')):options.chunkKeys,
    navigationView:liveCut?null:options.navigationView,
    emptyBeastPhysics:true,drawCropCohort:true});
  let draw;
  try{
    if(liveCut){
      const retreat=()=>run.records.find(record=>record.committed&&record.acquiredReference?.purpose==='retreat');
      await untilProduction(run,()=>!!retreat(),{publish:false});
      await withDraw(run,retreat().packet.presented,{publish:false});
      let gap,latest;
      for(let i=0;i<600&&!gap;i++){
        const result=await withDraw(run,run.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false}),{publish:false});
        latest=result;
        gap=JSON.parse(result.snapshot).raid?.pendingWavePlan;
        await run.present();
      }
      const live=JSON.parse(latest.snapshot);
      assert.equal(gap?.index,1,JSON.stringify({elapsed:live.elapsed,steps:latest.stepsExecuted,missing:latest.residency.missing,
        plan:live.raid?.waveIndex,animals:live.raid?.animals.filter(animal=>animal.status!=='gone').map(({id,status,x,z})=>({id,status,x,z})),
        production:run.authority.nativeIntentProductionStatus()}));
    }
    const before=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const {raidId,at,nextWaveIndex,lastActorId}=before.nativeAuthorityCheckpoint.cropWave;
    run.gpu.device.destroy();
    run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    const intermission={nextWaveIndex,lastActorId};
    assert.deepEqual(route,{version:2,cropWave:raidId,members:[],intermission});
    const attach=proof=>run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,proof);
    await assert.rejects(attach({...route,intermission:{...intermission,nextWaveIndex:2}}),/Expected current native recovery assignments/);
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await attach(route);
    const {cropWave,worldBoundary}=recovered;
    if(liveCut)assert.equal(worldBoundary.ticket,run.records[0].acquiredReference.worldBoundary.ticket);
    else assert.equal(worldBoundary,null);
    assert.deepEqual(cropWave,{version:1,raidId,at,pending:[],finished:[],intermission});
    assert.deepEqual(recovered.members,[]);
    await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
    function submit(proof){
      return draw.frame(3,{nativeWorldBoundary:worldBoundary,
        ...(proof?{recoveredStationaryCropWave:proof}:{}),
        clock:{...run.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},[]);
    }
    for(const proof of [undefined,{...cropWave,intermission:{...intermission,lastActorId:'animal-1'}}]){
      await assert.rejects(submit(proof),/Replacement requires its bound worker clock/);
      assert.equal(draw.gpu.canvasSubmissions.length,0);
    }
    const presenting=submit(cropWave);
    await flush();await draw.host.idle();
    await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
    assert.equal(run.authority.nativeIntentProductionStatus().phase,'suspended');
    draw.host.present();
    await presenting;
    const evidence=await run.authority.checkHeldDraw(30,hold,route);
    assert.deepEqual(evidence.stationaryCropWave,cropWave);
    assert.deepEqual(evidence.members,[]);
    assert.equal(evidence.elapsed,at);
    assert.equal(evidence.frameSequence,draw.host.inspect().nativeRouteFrame.sequence);
    assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
    await run.attachRecoveredResources(draw,{cropGroups:[]});
    assert(run.authority.resumeNativeIntentProduction(hold));
    if(liveCut)run.command({kind:'setNavigationView',view:options.navigationView});
    const births=[];
    for(let i=0;i<120&&!births.length;i++){
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
      births.push(...result.events.filter(event=>event.type==='RaidWaveSpawned'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
    }
    assert.equal(births.length,1);
    assert.equal(births[0].raidFacts.waveIndex,nextWaveIndex);
    const actorId=Number(births[0].raidFacts.actors[0].id.slice(7));
    const acquisition=()=>run.records.find(record=>record.committed&&record.acquiredReference?.actorId===actorId);
    await untilProduction(run,()=>!!acquisition(),{publish:false});
    const routeDraw=await withDraw(run,acquisition().packet.presented,{publish:false});
    assert.equal(routeDraw.nativeSubmission.assignment,acquisition().cropBinding.assignmentSequence);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(draw.errors,[]);
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
});

test('an intact center at its collapse threshold publishes no partial native census',async()=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  state.structures[0].hp=126;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
    qualifyAnimalCrop:true,drawCropCohort:true});
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  try{
    const waiting=await run.command(step);
    for(const key of waiting.residency.missing)await run.command({kind:'addChunk',key});
    const before=run.host.inspect().nativeCausalClock;
    await assert.rejects(async()=>run.command(step),/Native raid wave birth could not reserve every approach/);
    await run.present();
    const after=run.host.inspect().nativeCausalClock;
    assert.equal(after.intentSequence,before.intentSequence);
    assert.deepEqual(run.records,[]);
    assert.deepEqual(run.errors,[]);
    assert.deepEqual(run.faults,[]);
  }finally{await run.close();}
});

test('the cold wave publishes all demanded chunks before its route uses their manifest',async()=>{
 const state=liveWave();for(const plant of state.plants)plant.alive=false;
 const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false},staged=[];
 let manifest={epoch:'wave-terrain',chunks:[]},routeSource,hold;
 const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
  qualifyAnimalCrop:true,drawCropCohort:true,retainTerrainHistory:true,getTerrainManifest:()=>manifest,
  prepareNativeTerrainResources(){throw Error('Cold residency unexpectedly needs a native world mutation');},
  onTerrainChunk({cx,cz},at){staged.push({cx,cz,revision:1,at});},
  onReady(record,options){routeSource={minSequence:options.minSequence,manifest:options.terrainManifest};return new Promise(resolve=>{hold=resolve;});}});
 try{
  const waiting=await run.command(step);
  for(const key of waiting.residency.missing)await run.command({kind:'addChunk',key});
  const born=await run.command(step),keys=born.residency.missing;
  assert.equal(born.residency.coldWaveBatch,true);
  assert.deepEqual(keys,['-1,0','-1,1','-1,2','0,3']);
  const prefix=staged.slice();
  const stale=await run.command({kind:'addChunks',keys:keys.slice(0,-1)});
  assert.equal(stale.deferredTerrainBatch,true);assert.deepEqual(staged,prefix);
  manifest={...manifest,chunks:prefix.map(({cx,cz,revision})=>({cx,cz,revision}))};
  const batch=await run.command({kind:'addChunks',keys});
  const additions=staged.slice(prefix.length);
  assert.deepEqual(additions.map(({cx,cz})=>`${cx},${cz}`),keys);
  assert(additions.every(({at})=>at===born.elapsed));
  assert.deepEqual(batch.residency.missing,[]);assert.equal(batch.value,true);
  assert.equal(batch.elapsed,born.elapsed);assert.deepEqual(JSON.parse(batch.snapshot).raid,JSON.parse(born.snapshot).raid);
  await run.present();assert.deepEqual(run.records,[]);
  assert.throws(()=>run.authority.confirmColdWaveTerrainPublication(batch.sequence),/manifest does not contain/);
  manifest={...manifest,chunks:staged.map(({cx,cz,revision})=>({cx,cz,revision}))};
  run.authority.confirmColdWaveTerrainPublication(batch.sequence);
  assert.throws(()=>run.authority.confirmColdWaveTerrainPublication(batch.sequence),/changed before confirmation/);
  await untilProduction(run,()=>hold);
  assert.deepEqual(routeSource,{minSequence:batch.sequence,manifest});
  assert.equal(run.records[0].committed,false);assert.deepEqual(run.faults,[]);
 }finally{hold?.();await run.close();}
});

test('the ordinary Sabana pressure plan admits a born rhino at its original radius',async()=>{
  const completedNight=deserialize(gunzipSync(read('tests/fixtures/sabana712-d6-native-multi-reservation-after-raid.json.gz')).toString());
  const setup=await nativeProductionAuthority(completedNight,{chunkKeys:liveWaveChunks});
  let state;
  try{
    const dawn=await setup.command({kind:'advance',seconds:.2,steps:256,nightFastForward:true});
    assert(JSON.parse(dawn.snapshot).pauses.includes('hiring'));
    await setup.command({kind:'hire',id:'rhino-field-decline-hiring',selection:{}});
    let paid=0;
    for(const z of [11,13,15,17,19,-11,-13,-15,-17,-19])for(const x of [77,79,81,83,85,87,89,91,93,95,97]){
      if(paid===56)break;
      const result=await setup.command({kind:'plant',id:`rhino-field-${x}-${z}`,species:'yuca',x,z});
      if(result.value===true)paid++;
    }
    state=setup.snapshot();
    assert.equal(paid,56);
    assert.equal(state.workers.length,0);
    assert.deepEqual(state.ledger.balance,{n:'147',d:'1'});
  }finally{await setup.close();}
  while(state.day<=18){
    state.nightPlan=null;
    planNight(state);
    if(state.day===18)break;
    state.day++;
  }
  assert.equal(state.nightPlan.waves.length,1);
  assert.equal(state.nightPlan.group.length,16);
  assert.equal(state.nightPlan.group.filter(species=>species==='rhino').length,1);
  state.time=state.nightPlan.at-.01;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
    emptyBeastPhysics:true,drawCropCohort:true});
  const declarations=[],send=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{if(message.cropWaveBirth)declarations.push(message.cropWaveBirth);send(message);};
  try{
    let spawn,admitted;
    for(let i=0;i<16&&!admitted;i++){
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      spawn??=result.events.find(event=>event.type==='RaidSpawned');
      await run.present();
      admitted=run.records.find(row=>row.committed&&row.cropBinding);
    }
    assert(spawn,'Expected the pressure-selected raid');
    assert(admitted,'The wave did not acquire a movement program');
    assert.equal(declarations.length,1);
    const live=run.snapshot();
    assert(nativeShelteredPressureWave(live));
    const secondRhino=structuredClone(live);
    secondRhino.raid.animals.find(animal=>animal.species!=='rhino').species='rhino';
    assert.equal(nativeShelteredPressureWave(secondRhino),false);
    const laterWave=structuredClone(live);
    laterWave.raid.waves.push([{species:'warthog'}]);
    assert(nativeShelteredPressureWave(laterWave));
    laterWave.raid.waves[1]=[{species:'rhino'},{species:'rhino'}];
    assert(nativeShelteredPressureWave(laterWave));
    laterWave.raid.waves[1][1].species='unregistered';
    assert.equal(nativeShelteredPressureWave(laterWave),false);
    laterWave.raid.waves[1]=Array.from({length:17},()=>({species:'rhino'}));
    assert.equal(nativeShelteredPressureWave(laterWave),false);
    const rhino=spawn.raidFacts.actors.find(actor=>actor.species==='rhino');
    const born=declarations[0].requests.find(row=>row.actorId===Number(rhino.id.slice(7)));
    assert(born,'Expected the original rhino body in the birth record');
    assert.deepEqual([born.x,born.z,born.phase,born.radius],[rhino.spawn.x,rhino.spawn.z,0,
      ANIMAL_ACTIONS.animals.rhino.presentation.footprint.radius]);
    const owners=[...declarations[0].requests,...(declarations[0].waiting??[])];
    assert.equal(owners.length,16);
    assert.equal(new Set(owners.map(row=>row.bodyId)).size,16);
    assert.equal(owners.find(row=>row.actorId===admitted.cropBinding.reference.actorId).bodyId,admitted.cropBinding.reference.bodyId);
    const {nativeSubmission}=await withDraw(run,admitted.packet.presented);
    assert.equal(nativeSubmission.assignment,admitted.cropBinding.assignmentSequence);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

// A motion request can end a batch after one step. Bound logical time
// and attempts independently so a stopped clock still fails.
function withinWaveBudget(game,start,attempts,seconds=.1){
  return game.raid&&game.elapsed-start<350&&attempts<350/seconds;
}

test('an ordinary native wave shares the surviving center without sharing bodies or attack sites',async t=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  let release,disk,actorCount,waitingDisk;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,emptyBeastPhysics:true,
    drawCropCohort:true,onReady:record=>record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
  const changes=[],send=run.controlPort.postMessage;
  run.controlPort.postMessage=event=>{if(event.type==='IntentChanged')changes.push(event);send(event);};
  const step={kind:'advance',seconds:.10,steps:2,nightFastForward:false},hits=[],damage=[],gone=[];
  async function advance(command=step){
    const result=await withDraw(run,run.command(command));
    hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'||event.type==='AnimalLogicalMiss'));
    damage.push(...result.events.filter(event=>event.type==='StructureHit'));
    gone.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
    for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    return JSON.parse(result.snapshot);
  }
  try{
    await advance();
    let born=await advance();
    if(!born.raid)born=await advance();
    const center=born.structures[0],members=born.raid.animals;
    const certificate=changes.find(change=>change.cropWaveBirth)?.cropWaveBirth;
    assert.deepEqual(certificate.requests.map(q=>[q.actorId,q.bodyId,q.purpose,q.targetId]),
      [[63,1],[64,2],[65,3],[66,4],[67,5]].map(([actor,body])=>[actor,body,'center',2]));
    assert.deepEqual(certificate.waiting.map(q=>[q.actorId,q.bodyId]),[[68,6],[69,7],[70,8]]);
    assert(members.slice(0,5).every(animal=>animal.targetId===center.id));
    assert.equal(new Set(members.slice(0,5).map(animal=>animal.reservation)).size,5);
    assert(members.slice(5).every(animal=>animal.status==='waiting'&&!animal.targetId));
    await untilProduction(run,()=>release);
    const held=await advance();
    const pose=animal=>[animal.x,animal.z,animal.heading??0,animal.motionPhase??0];
    assert.deepEqual(held.raid.animals.map(pose),members.map(pose));
    assert.equal(run.records[0].committed,false);
    release();
    await untilProduction(run,()=>run.records.some(row=>row.committed));
    await withDraw(run,run.records.find(row=>row.committed).packet.presented);
    const waitingSave=createWorkerSaveCoordinator({runtime:{submit:command=>withDraw(run,run.command(command))},
      repository:{async save(value){waitingDisk=serialize(value);}},slotId:state.slotId,checkpointPolicy:{nativeAuthority:true}});
    assert.equal((await waitingSave.request()).saved,true,'The cold save must include the waiting bodies');
    let game=held;
    for(let i=0,start=game.elapsed;withinWaveBudget(game,start,i);i++){
      game=await advance();
      if(run.faults.length)assert.fail(JSON.stringify({at:game.elapsed,faults:run.faults}));
      await run.present();
      const active=game.raid?.animals.filter(animal=>animal.status!=='gone');
      if(!disk&&active?.length>=3&&active.every(animal=>animal.status==='retreating'||animal.targetId===center.id)&&
         active.some(animal=>animal.status==='attacking')&&active.some(animal=>animal.status==='retreating')&&
         active.some(animal=>['entering','walking'].includes(animal.status))){
        const save=createWorkerSaveCoordinator({runtime:{submit:command=>withDraw(run,run.command(command))},
          repository:{async save(value){
            const wave=value.workerNativeAuthorityCheckpoint.cropWave;
            // Interrupt the most recent acquisition without invalidating a
            // subsequent owner's plan. Keep two retreats so that one
            // remains acquired alongside the strike and the approach.
            if(wave.actors.length===4&&wave.acquired.length===wave.actors.length&&
               wave.actors.filter(a=>a.mode==='retreat').length===2&&
               wave.actors.find(a=>a.id===wave.acquired.at(-1))?.mode==='retreat')disk=serialize(value);
          }},slotId:state.slotId,checkpointPolicy:{nativeAuthority:true}});
        assert.equal((await save.request()).saved,true,'Shared center approaches must be restorable');
        actorCount=active.length;
      }
    }
    assert.equal(game.raid,null,JSON.stringify({elapsed:game.elapsed,animals:game.raid?.animals.map(a=>[a.id,a.status,a.targetId,a.hitsRemaining]),
      production:run.authority.nativeIntentProductionStatus(),committed:run.records.filter(row=>row.committed).map(row=>row.cropBinding.reference.actorId)}));
    assert.equal(hits.length,21);
    assert(hits.every(hit=>hit.type==='AnimalLogicalHit'&&hit.targetId===center.id));
    assert.equal(new Set(hits.map(hit=>hit.attackId)).size,21);
    assert.equal(damage.length,21);
    assert.equal(game.structures[0].hp,159);
    assert.equal(game.structures[0].status,'intact');
    assert.deepEqual(gone.map(row=>row.actorId).sort(),members.map(row=>row.id).sort());
    for(const [i,animal] of members.entries()){
      const admissions=run.records.filter(row=>row.cropBinding?.reference.actorId===Number(animal.id.slice(7)));
      assert(admissions.some(row=>row.cropBinding.reference.kind===27));
      assert(admissions.every(row=>row.cropBinding.reference.bodyId===i+1));
      const first=admissions[0];
      assert.deepEqual([first.cropBinding.reference.purpose,first.cropBinding.reference.x,first.cropBinding.reference.z],
        ['center',animal.spawn.x,animal.spawn.z]);
      for(const row of admissions){
        const {nativeSubmission}=await withDraw(run,row.packet.presented);
        assert.equal(nativeSubmission.assignment,row.cropBinding.assignmentSequence);
        assert.equal(nativeSubmission.elapsed,row.cropBinding.reference.worldBoundary.effectiveTime);
      }
    }
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({elapsed:game.elapsed,hp:game.structures[0].hp,hits:hits.length,departures:gone.length,
      acquired:run.records.filter(row=>row.committed).length}));
  }finally{release?.();await run.close();}
  assert(disk,'Expected a save with a center approach, strike and retreats');
  await assertColdWaveHandoff(t,'strike-route-retreat',disk,{actorCount,centerHp:159});
  await assertCenterWaveRecovery(t,disk);
  // The pending version omits only the last grant. No younger plan can depend on it.
  const variant=deserialize(disk),checkpoint=variant.workerNativeAuthorityCheckpoint.cropWave;
  assert.equal(checkpoint.version,4);
  assert.deepEqual(new Set(checkpoint.acquired),new Set(checkpoint.actors.map(row=>row.id)));
  const departing=checkpoint.acquired.pop();
  await assertCenterWaveRecovery(t,serialize(variant),departing);
  checkpoint.version=1;
  delete checkpoint.acquired;
  await assertCenterWaveRecovery(t,serialize(variant));
  await assertColdCenterWaiters(t,waitingDisk);
});

for(const [hp,seconds] of [[453,.10],[200,.10],[200,.125]])test(`an ordinary native center wave starting at ${hp} HP presents the ruin and all departures with ${seconds}s steps`,async t=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  state.structures[0].hp=hp;
  const step={kind:'advance',seconds,steps:2,nightFastForward:false},remainders=[],events=[],departures=[],retreats=[],stoppedApproaches=[];
  let recaptured=false;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true,
    onPrepare(record){
      const reference=record.resources.reference;
      if(hp!==453||recaptured||reference?.purpose!=='retreat')return;
      const stopped=stoppedApproaches.find(event=>event.actorId!==reference.actorId&&event.waveApproachCut.handle);
      if(!stopped)return;
      const old=run.records.find(item=>item.cropBinding?.reference.actorId===stopped.actorId&&
        item.cropBinding.assignmentSequence===stopped.waveApproachCut.assignmentSequence);
      assert(old);
      record.retiredCrop=old;
      record.checkRetiredCropCapture=(error,submissions)=>{
        assert.equal(submissions,0);
        assert.deepEqual(error?.retiredCropPeer,old.cropBinding.preparedReference,error?.message);
        recaptured=true;
      };
    }});
  const send=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{
    if(message.pendingAnimalCrop?.purpose==='retreat')retreats.push(message);
    if(message.waveApproachCut)stoppedApproaches.push(message);
    send(message);
  };
  let game=state,spentApproach=false;
  try{
    for(let i=0;i<1900;i++){
      const command=remainders.shift()??step;
      const result=await withDraw(run,run.command(command));
      const cut=result.centerMotionPublication;
      if(cut){
        const full=(command.steps??1)-result.stepsExecuted-(cut.remainingSeconds>0?1:0);
        if(cut.remainingSeconds>0)remainders.push({...step,seconds:cut.remainingSeconds,steps:1});
        if(full)remainders.push({...step,seconds:command.seconds,steps:full});
      }
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      for(const event of result.events.filter(event=>event.centerApproachStop)){
        const actor=game.raid.animals.find(animal=>animal.id===event.targetId);
        assert.deepEqual(nativeWaveApproachRetirement(game,actor),event.centerApproachStop);
        if(actor.hitApplied){
          spentApproach=true;
          const invalid=structuredClone(game),foreign=invalid.raid.animals.find(animal=>animal.id===actor.id);
          foreign.attackId='attack-10000000';
          assert.equal(nativeWaveApproachRetirement(invalid,foreign),null);
        }
      }
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      assert.deepEqual(run.faults,[],run.errors.map(error=>String(error?.stack??error)).join('\n'));
      if(result.events.some(event=>event.type==='RaidEnded'))break;
    }
    const births=events.filter(event=>event.type==='RaidSpawned');
    const ruins=events.filter(event=>event.type==='StructureRuined');
    assert.equal(births.length,1);
    assert.equal(ruins.length,1);
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    assert.deepEqual(departures.map(event=>event.actorId).sort(),births[0].raidFacts.actors.map(actor=>actor.id).sort());
    assert.equal(game.raid,null);
    if(hp===453){
      assert(recaptured,'A stale center approach from a distinct peer must require recapture');
      const stop=events.find(event=>event.targetId==='animal-70'&&event.centerApproachStop)?.centerApproachStop;
      assert(stop,'The later approach must retain its executed pose at the collapse');
      const direct=stoppedApproaches.find(row=>row.actorId===70&&row.waveApproachCut.at===stop.at)?.waveApproachCut;
      assert(direct,'Draw must receive the exact retirement of the later approach');
      for(const key of ['bodyId','x','z','yaw','phase'])assert.equal(direct[key],stop[key]);
    }
    assert.deepEqual([game.structures[0].status,game.structures[0].hp],['ruined',0]);
    const outcomes=events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type));
    assert(outcomes.length>0);
    assert.equal(new Set(outcomes.map(event=>event.attackId)).size,outcomes.length);
    const records=run.records.filter(record=>record.kind==='center-ruin'&&record.committed);
    assert.equal(records.length,1);
    const {centerRuinSubmission}=await withDraw(run,records[0].packet.presented);
    assert.equal(centerRuinSubmission.elapsed,ruins[0].simulationTime);
    for(const event of events.filter(event=>event.centerApproachStop)){
      const cut=event.centerApproachStop,actorId=Number(event.targetId.slice(7));
      const request=retreats.find(row=>row.actorId===actorId&&row.effectiveTime>cut.at);
      assert(request);
      assert.equal(request.pendingAnimalCrop.previousStrike,undefined);
      assert.equal(request.pendingAnimalCrop.bodyId,cut.bodyId);
      const replacement=run.records.find(({acquiredReference:r})=>r?.purpose==='retreat'&&r.actorId===actorId&&r.worldBoundary.effectiveTime>=cut.at);
      assert(replacement);
      for(const key of ['bodyId','x','z','yaw','phase'])assert.equal(replacement.acquiredReference[key],cut[key]);
      const {nativeSubmission}=await withDraw(run,replacement.packet.presented);
      assert.equal(nativeSubmission.elapsed,replacement.acquiredReference.worldBoundary.effectiveTime);
    }
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({hp,seconds,ruin:ruins[0].simulationTime,departures:departures.length,spentApproach}));
  }finally{await run.close();}
});

test('a wave collapse preserves an outstanding swing and abandons an approach without spending its quota',async()=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  state.structures[0].hp=453;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks});
  const step={kind:'advance',seconds:.10,steps:2,nightFastForward:false},events=[],departures=[];
  let before,cut,game=state;
  try{
    for(let i=0;i<1400;i++){
      const center=game.structures[0];
      const command=center.status==='intact'&&center.hp===138?{...step,seconds:.02,steps:1}:step;
      const result=await run.command(command);
      const previous=game;
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      if(game.structures[0].status==='collapsing'&&previous.structures[0].status==='intact'){
        before=previous;
        cut=game;
      }
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      if(result.events.some(row=>row.type==='RaidEnded'))break;
    }
    assert(before&&cut);
    const swing=before.raid.animals.find(row=>row.id==='animal-68');
    const approach=before.raid.animals.find(row=>row.id==='animal-70');
    assert.equal(swing.status,'attacking');
    assert.equal(approach.status,'walking');
    assert.equal(swing.targetId,'structure-2');
    assert.equal(approach.targetId,swing.targetId);
    const stillSwinging=cut.raid.animals.find(row=>row.id===swing.id);
    assert.deepEqual([stillSwinging.status,stillSwinging.attackId,stillSwinging.hitsRemaining],
      ['attacking',swing.attackId,swing.hitsRemaining]);
    const damage=events.filter(row=>row.type==='StructureHit'),collapse=damage.at(-1);
    assert.equal(collapse.structureHit.previousHp,138);
    assert.equal(collapse.structureHit.hp,117);
    assert.equal(collapse.animalId,'animal-69');
    const outcomes=events.filter(row=>row.type.startsWith('AnimalLogical')&&row.attackId===swing.attackId);
    assert.equal(outcomes.length,1);
    const [miss]=outcomes;
    assert.equal(miss.type,'AnimalLogicalMiss');
    assert.equal(miss.targetId,swing.targetId);
    const [abandon]=events.filter(row=>row.type==='AnimalRetreating'&&row.targetId===approach.id);
    assert.equal(abandon.simulationTime,collapse.simulationTime);
    assert.equal(abandon.hitsRemaining,approach.hitsRemaining);
    const departing=cut.raid.animals.find(row=>row.id===approach.id);
    assert.equal(departing.status,'retreating');
    assert.deepEqual([departing.x,departing.z,departing.motionPhase],[approach.x,approach.z,approach.motionPhase]);
    const [leaveSwing]=events.filter(row=>row.type==='AnimalRetreating'&&row.targetId===swing.id);
    assert.equal(leaveSwing.hitsRemaining,swing.hitsRemaining-1);
    const ruins=events.filter(row=>row.type==='StructureRuined');
    assert.equal(ruins.length,1);
    assert(collapse.simulationTime<miss.simulationTime&&miss.simulationTime<leaveSwing.simulationTime&&
      leaveSwing.simulationTime<ruins[0].simulationTime);
    assert.deepEqual(departures.map(row=>row.actorId).sort(),before.raid.animals.map(row=>row.id).sort());
    assert.equal(events.filter(row=>row.type==='RaidEnded').length,1);
    assert.equal(game.raid,null);
    assert.equal(game.structures[0].status,'ruined');
  }finally{await run.close();}
});

test('two saved center strikes keep the second Draw clock until its single miss',async()=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-overlapping-strikes.json.gz')).toString();
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk);
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true});
  const attack=(id,game=state)=>game.raid.animals.find(animal=>animal.id==='animal-'+id);
  const outstanding=attack(68),first=attack(69);
  const strikeRecord=id=>run.records.find(row=>row.committed&&row.kind==='animal-crop-strike'&&row.acquiredReference?.actorId===id);
  const events=[],gone=[];
  let collapse,miss,game=state;
  try{
    await untilProduction(run,()=>strikeRecord(68)&&strikeRecord(69));
    const second=strikeRecord(68).cropBinding;
    const r=second.reference;
    assert.equal(second.attackId,Number(outstanding.attackId.slice(7)));
    assert.equal(strikeRecord(69).cropBinding.attackId,Number(first.attackId.slice(7)));
    assert(strikeRecord(69).acquiredReference.endTime<r.endTime);
    for(let i=0;i<620&&game.raid;i++){
      const command={kind:'advance',seconds:miss ? .10 : .02,steps:miss?2:1,nightFastForward:false};
      const result=await withDraw(run,run.command(command));
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      gone.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      const hit=result.events.find(row=>row.type==='StructureHit');
      if(hit){
        assert.equal(collapse,undefined);
        collapse=hit;
        assert.deepEqual([hit.animalId,hit.structureHit.previousHp,hit.structureHit.hp],['animal-69',138,117]);
        const stillSwinging=attack(68,game);
        assert.equal(game.structures[0].status,'collapsing');
        assert.deepEqual([stillSwinging.status,stillSwinging.attackId,stillSwinging.hitsRemaining,stillSwinging.x,
          stillSwinging.z,stillSwinging.heading,stillSwinging.motionPhase],
          ['attacking',outstanding.attackId,outstanding.hitsRemaining,r.x,r.z,r.yaw,r.phase]);
        assert(nativeAnimalCropPublicationMatches(game,second));
        assert.equal(nativeAnimalCropPublicationMatches(game,{...second,attackId:second.attackId+1}),false);
        assert.equal(nativeAnimalCropPublicationMatches(game,{...second,reference:{...r,x:r.x+.25}}),false);
        await withDraw(run,run.drawCropCohort());
        const frame=run.host.inspect().nativeRouteFrame;
        const active=frame.bindings.filter(row=>row.nativeAnimalCrop?.kind===27);
        assert.equal(active.length,1);
        assert.equal(active[0].nativeAnimalCrop.actorId,68);
        assert.equal(active[0].nativeAnimalCrop.bodyId,r.bodyId);
        assert.deepEqual(active[0].nativeAnimalCrop,second.preparedReference);
        assert.equal(active[0].executionEpoch,r.worldBoundary.effectiveTime);
        assert(active[0].relativeTime>0);
      }
      miss??=result.events.find(row=>row.type==='AnimalLogicalMiss'&&row.attackId===outstanding.attackId);
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert(collapse&&miss);
    assert.equal(miss.targetId,'structure-2');
    assert(miss.simulationTime>=r.endTime&&miss.simulationTime-r.endTime<.020000001);
    assert.deepEqual(events.filter(row=>row.attackId===outstanding.attackId&&row.type.startsWith('AnimalLogical')),[miss]);
    const retreat=events.find(row=>row.type==='AnimalRetreating'&&row.targetId===outstanding.id);
    assert.equal(retreat.hitsRemaining,outstanding.hitsRemaining-1);
    assert(retreat.simulationTime>miss.simulationTime);
    const successor=run.records.find(row=>row.committed&&row.acquiredReference?.actorId===68&&row.acquiredReference.purpose==='retreat');
    assert.equal(successor.acquiredReference.bodyId,r.bodyId);
    assert.deepEqual(['x','z','yaw','phase'].map(key=>successor.acquiredReference[key]),['x','z','yaw','phase'].map(key=>r[key]));
    assert.equal(events.filter(row=>row.type==='StructureHit').length,1);
    assert.equal(events.filter(row=>row.type==='StructureRuined').length,1);
    assert.deepEqual(gone.map(row=>row.actorId).sort(),state.raid.animals.filter(row=>row.status!=='gone').map(row=>row.id).sort());
    assert.equal(game.raid,null);
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

for(const [name,scenario] of [
  ['the ruin packet retains a saved strike that ends after polygon removal','present'],
  ['the first ruin submit precedes any further wave tick','withheld'],
  ['the ruin packet rejects an omitted acquired strike','omit'],
  ['terminal Draw recovery preserves the strike in a committed ruin packet','recover'],
  ['the ruin packet completes a strike and retains its body in the same substep','same-step'],
  ['the ruin packet rejects a live clock for a strike completing in the same substep','same-step-clock'],
  ['terminal Draw recovery keeps the body after the strike completes in the ruin substep','same-step-recover'],
  ['the ruin packet retains the stationary body of an earlier finished strike','prior-present'],
  ['a batched advance publishes its earlier finished strike before preparing the ruin','prior-batched'],
  ['terminal Draw recovery keeps an earlier finished strike in the committed ruin','prior-recover'],
  ['the ruin packet rejects an earlier finished strike at a different time','prior-forged'],
  ['a stationary wave submits the ruin before any retreat is acquired','prior-no-programs'],
  ['terminal Draw recovery restores the stationary wave after the ruin','prior-no-programs-recover'],
  ['terminal Draw recovery restores acquired and pending retreats together after the ruin','prior-mixed-programs-recover'],
  ['a stationary wave rejects a missing retreat request in the ruin packet','prior-no-programs-omit'],
])test(name,async t=>{
  const noPrograms=scenario.startsWith('prior-no-programs'),mixedRecovery=scenario==='prior-mixed-programs-recover',
    omitPending=scenario==='prior-no-programs-omit';
  const omitStrike=scenario==='omit',recovering=scenario.endsWith('recover'),withheld=scenario==='withheld'||scenario==='prior-no-programs';
  const finishesAtRuin=scenario.startsWith('same-step'),extraClock=scenario==='same-step-clock';
  const priorStrike=scenario.startsWith('prior-'),stationaryStrike=finishesAtRuin||priorStrike;
  const forgedStrike=scenario==='prior-forged',batchStrike=scenario==='prior-batched';
  const disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-overlapping-strikes.json.gz')).toString();
  const state=deserialize(disk);
  const hitter=state.raid.animals.find(animal=>animal.id==='animal-69');
  const striker=state.raid.animals.find(animal=>animal.id==='animal-68');
  // Keep the real clip duration and select the second strike's progress at restore.
  hitter.attackRemaining=.14;
  striker.animation='Weapon_Combo';
  striker.attackDuration=ANIMAL_ACTIONS.animals[striker.species].clips[striker.animation].duration;
  striker.attackRemaining=priorStrike?3.311:finishesAtRuin?3.331:withheld?3.351:striker.attackDuration-.02;
  if(noPrograms)for(const actor of state.raid.animals.filter(row=>['animal-65','animal-67'].includes(row.id))){
    // These saved retreats reacquire at startup. Start on their saved suffix
    // so they finish before the stationary ruin and release both bodies.
    const [origin,...path]=actor.path.slice(-3);
    Object.assign(actor,{x:origin.x,z:origin.z,path});
  }
  const options=savedNativeAuthorityOptions(disk);
  let readyRuin,draw,channel,recoveredFrame,heldFrame,heldPicks,heldTickChecked=false;
  let waitingRetreat,releaseRetreat;
  const retreatReady=noPrograms||mixedRecovery?new Promise(resolve=>{releaseRetreat=resolve;}):null;
  const rejectedPacket=omitStrike||extraClock||forgedStrike||omitPending;
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true,onPrepare(record){
    if(omitStrike&&record.kind==='center-ruin')record.omitClock='strike-peer';
    if(extraClock&&record.kind==='center-ruin')record.includeCompletedStrike=true;
    if(forgedStrike&&record.kind==='center-ruin'){
      const source=record.resources.nativeCenterRuin;
      record.preparedCenterRuin={...source,finishedStrikes:source.finishedStrikes.map(row=>({...row,at:row.at-.005}))};
    }
    if(omitPending&&record.kind==='center-ruin'){
      const source=record.resources.nativeCenterRuin;
      record.preparedCenterRuin={...source,pendingRoutes:source.pendingRoutes.slice(1)};
    }
  },onReady(record){
    if((recovering||withheld)&&record.kind==='center-ruin')readyRuin=record;
    const ref=record.resources.reference;
    if(retreatReady&&!waitingRetreat&&ref?.purpose==='retreat'&&(ref.actorId===69||noPrograms&&ref.actorId===70)){
      waitingRetreat=record;
      return retreatReady;
    }
  }});
  const events=[],departures=[];
  let game=state,frame=null,source=null;
  let catchupSeconds=null,priorPublication=null;
  const firstStrike=()=>run.records.find(record=>record.acquiredReference?.kind===27&&record.acquiredReference.actorId===68);
  try{
    await untilProduction(run,()=>run.records.filter(record=>record.acquiredReference?.kind===27).length===2);
    for(let i=0;i<750&&game.raid;i++){
      const waitingForMiss=!events.some(event=>event.type==='AnimalLogicalMiss'&&event.attackId===striker.attackId);
      const singleStep=waitingForMiss||priorStrike&&!frame;
      const crossesBoth=batchStrike&&!priorPublication&&game.elapsed>=215.38;
      const seconds=catchupSeconds??(singleStep&&!crossesBoth?.02:.10);
      catchupSeconds=null;
      const pending=run.command({kind:'advance',seconds,steps:singleStep?1:2,nightFastForward:false});
      const center=game.structures[0];
      if(releaseRetreat&&center.status==='collapsing'&&center.collapseRemaining<=seconds+1e-9){
        assert(waitingRetreat&&!waitingRetreat.committed);
        await flush();
        releaseRetreat();releaseRetreat=null;
      }
      if(rejectedPacket&&pending instanceof Promise){
        let settled=false;
        void pending.finally(()=>{settled=true;}).catch(()=>{});
        await untilProduction(run,()=>settled||run.errors.length>0,{publish:false});
        if(run.errors.length)throw run.errors[0];
      }
      const keepDraw=(recovering||withheld)&&!draw&&!heldTickChecked;
      if(keepDraw&&pending instanceof Promise){
        let settled=false;
        void pending.finally(()=>{settled=true;}).catch(()=>{});
        for(let i=0;i<2000&&!settled;i++){
          await flush();await new Promise(resolve=>setImmediate(resolve));await run.host.idle();
          if(!readyRuin)run.host.present();
        }
        assert(settled,'The authority must publish the ruin without presenting it on the old Draw');
      }
      const result=keepDraw?await pending:await withDraw(run,pending,{publish:!draw});
      let heldAdvanceResult;
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      if(crossesBoth){
        const cut=result.centerMotionPublication;
        assert.equal(cut.kind,27);
        assert.equal(cut.actorId,68);
        assert.equal(result.stepsExecuted,0);
        assert(cut.remainingSeconds>0&&cut.remainingSeconds<seconds);
        assert(result.events.some(event=>event.type==='AnimalLogicalMiss'&&event.attackId===striker.attackId));
        assert.equal(game.structures[0].status,'collapsing');
        assert(!run.records.some(record=>record.kind==='center-ruin'));
        priorPublication=result.elapsed;
        catchupSeconds=cut.remainingSeconds;
      }
      if(result.events.some(event=>event.type==='StructureHit'))await withDraw(run,run.drawCropCohort());
      if(withheld&&result.events.some(event=>event.type==='StructureRuined')){
        assert(readyRuin);
        const at=result.elapsed,next=run.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
        let settled=false;
        void Promise.resolve(next).finally(()=>{settled=true;}).catch(()=>{});
        for(let i=0;i<6;i++){await flush();await new Promise(resolve=>setImmediate(resolve));await run.host.idle();}
        assert(readyRuin.committed);
        assert.equal(settled,false);
        assert.equal(run.authority.nativeIntentProductionStatus().publicationSequence,result.sequence);
        assert.equal(run.host.inspect().nativeCausalClock.committedThrough,at);
        const submitted=await withDraw(run,readyRuin.packet.presented);
        assert.deepEqual(submitted.centerRuinSubmission,{version:1,sequence:readyRuin.packet.sequence,
          worldBoundary:readyRuin.commit.worldBoundary,elapsed:at});
        const heldSubmission=run.host.inspect();
        heldFrame=heldSubmission.nativeRouteFrame;
        // The next advance may retire the strike. Pick against its actual submission.
        heldPicks=captureNativeRoutePickFrame(heldSubmission);
        heldAdvanceResult=await withDraw(run,next);
        assert.equal(heldAdvanceResult.stepsExecuted,1);
        assert(Math.abs(heldAdvanceResult.elapsed-at-.05)<1e-9);
        const [miss]=heldAdvanceResult.events.filter(event=>event.type==='AnimalLogicalMiss'&&event.attackId===striker.attackId);
        if(priorStrike)assert.equal(miss,undefined);
        else assert(miss&&Math.abs(miss.simulationTime-at-.02)<1e-9);
        heldTickChecked=true;
      }
      if(recovering&&!draw&&result.events.some(event=>event.type==='StructureRuined')){
        assert(readyRuin);
        for(let i=0;i<5;i++){await flush();await new Promise(resolve=>setImmediate(resolve));await run.host.idle();}
        assert(readyRuin.committed);
        const previous=run.host.inspect();
        assert.equal(previous.pendingSequence,readyRuin.packet.sequence);
        assert.deepEqual(previous.nativeRouteFrame.worldBoundary,readyRuin.resources.nativeCenterRuin.previous);
        const queued=run.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
        queued.catch(()=>{});
        const holdId=30,loss={forLostDraw:true,lossHoldId:holdId};
        let holding=finishesAtRuin?null:run.authority.quiesceNativeIntentProduction(loss);
        run.gpu.device.destroy();run.retireResourceEndpoint();
        if(!holding){
          await assert.rejects(readyRuin.packet.presented,/WebGPU device lost/);
          holding=run.authority.quiesceNativeIntentProduction(loss);
        }
        const hold=await holding,retired=await run.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
        await assert.rejects(readyRuin.packet.presented,/WebGPU device lost/);
        assert(retired.terminal&&retired.callbacksSettled);
        const interrupted=await queued;
        assert.equal(interrupted.elapsed,result.elapsed);
        assert.equal(interrupted.stepsExecuted,0);
        assert.deepEqual(interrupted.events,[]);
        assert.deepEqual(interrupted.cropWaveRecoveryCut,{version:1,holdId,worldBoundary:readyRuin.commit.worldBoundary,remainingSeconds:.05});
        const route=await run.authority.terminalWorkerRoute();
        assert.equal(route?.cropWave,state.raid.id);
        const committed=readyRuin.resources.nativeCenterRuin,revoking=new Set(centerRuinClockRevocations(committed));
        const retained=centerRuinAnimalOwners(committed).filter(owner=>!revoking.has(owner));
        const owners=route.members.map(({kind,actorId})=>[kind,actorId]).sort((a,b)=>a[1]-b[1]);
        assert.deepEqual(owners,retained.map(({reference:r})=>[r.kind,r.actorId]).sort((a,b)=>a[1]-b[1]));
        assert.deepEqual(owners.filter(([kind])=>kind===27),stationaryStrike?[]:[[27,68]]);
        assert.equal(owners.some(([kind])=>kind===26),!noPrograms);
        if(mixedRecovery){
          assert.deepEqual(owners,[[26,65],[26,67]]);
          assert.deepEqual(committed.pendingRoutes.map(row=>row.actorId),[69]);
        }
        channel=new MessageChannel();
        draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
          {intentControl:{port:channel.port2,session:'production-control',recoveryHold:holdId}});
        const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',holdId,hold,route);
        assert.deepEqual(recoveredWorkerRoute.worldBoundary,readyRuin.commit.worldBoundary);
        assert.deepEqual(recoveredWorkerRoute.cropWave.pending.map(({actorId,bodyId,requestSequence})=>[actorId,bodyId,requestSequence]),
          (committed.pendingRoutes??[]).map(({actorId,bodyId,requestSequence})=>[actorId,bodyId,requestSequence]));
        assert.deepEqual(recoveredWorkerRoute.cropWave.finished.map(({proof,at})=>[proof.reference.actorId,proof.reference.bodyId,proof.attackId,at]),
          priorStrike?[[68,3,196,committed.boundary.effectiveTime]]:finishesAtRuin?[[68,3,196,committed.end]]:[]);
        const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute,{omitActor:stationaryStrike?undefined:68});
        assert.equal(witness.frameSequence,stationaryStrike?3:1);
        recoveredFrame=draw.host.inspect().nativeRouteFrame;
      }
      const removal=run.records.find(record=>record.kind==='center-ruin'&&record.committed);
      if(removal&&!frame){
        if(!recoveredFrame)await withDraw(run,removal.packet.presented);
        source=removal.resources.nativeCenterRuin;
        const proof=firstStrike().cropBinding,ref=proof.reference;
        const owners=centerRuinAnimalOwners(source);
        if(priorStrike){
          assert.deepEqual(source.finishedStrikes,[{proof,at:source.boundary.effectiveTime}]);
          assert(!owners.some(owner=>owner.reference.actorId===68));
          assert.throws(()=>centerSource({...source,finishedStrikes:[{proof,at:source.end}]}),/Invalid center removal finished strike owner/);
        }else assert.deepEqual(owners.find(owner=>owner.reference.kind===27),proof);
        assert.equal(owners.some(owner=>owner.reference.kind===26),!noPrograms);
        if(noPrograms){
          assert.deepEqual(owners,[]);
          assert.deepEqual(source.pendingRoutes.map(row=>row.actorId),[69,70]);
          assert.deepEqual(departures.filter(row=>row.at<source.end).map(row=>row.actorId).sort(),['animal-65','animal-67']);
          assert(!waitingRetreat.committed);
        }
        assert.deepEqual(centerRuinRetirements(source).filter(owner=>owner.reference.kind===27),[]);
        assert.deepEqual(centerRuinStrikeCompletions(source),finishesAtRuin?[proof]:[]);
        assert.throws(()=>centerSource({...source,strikePeers:[proof,proof]}),noPrograms?/Invalid center removal source/:/Duplicate center removal wave owner/);
        const host=draw?.host??run.host;
        frame=recoveredFrame??heldFrame??host.inspect().nativeRouteFrame;
        assert.deepEqual(frame.worldBoundary,removal.commit.worldBoundary);
        assert.equal(frame.clockElapsed,source.end);
        if(noPrograms)assert.deepEqual(frame.bindings,[]);
        const row=frame.bindings.find(binding=>binding.nativeAnimalCrop?.kind===27);
        if(stationaryStrike)assert.equal(row,undefined);
        else{
          assert.deepEqual(row.nativeAnimalCrop,recovering?ref:proof.preparedReference);
          assert.equal(row.executionEpoch,ref.worldBoundary.effectiveTime);
          assert.equal((heldPicks??captureNativeRoutePickFrame(host.inspect())).getAnimalCropAge(row.nativeAnimalCrop),row.relativeTime);
        }
        const active=game.raid.animals.find(animal=>animal.id===striker.id);
        assert((stationaryStrike?['walking','retreating']:['attacking']).includes(active.status));
        assert.deepEqual([active.attackId,active.hitsRemaining,active.x,active.z,active.heading,active.motionPhase],
          [striker.attackId,striker.hitsRemaining-Number(stationaryStrike),ref.x,ref.z,ref.yaw,ref.phase]);
      }
      if(heldAdvanceResult){
        game=JSON.parse(heldAdvanceResult.snapshot);
        events.push(...heldAdvanceResult.events);
        departures.push(...heldAdvanceResult.presentationJournal.filter(event=>event.kind==='animalGone'));
      }
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert(!rejectedPacket,'A ruin packet with the wrong census or strike evidence must fail');
    if(withheld)assert.equal(heldTickChecked,true);
    const ruins=events.filter(event=>event.type==='StructureRuined'),hits=events.filter(event=>event.type==='StructureHit');
    const resolution=events.filter(event=>event.attackId===striker.attackId&&event.type.startsWith('AnimalLogical'));
    assert.equal(ruins.length,1);
    assert.equal(hits.length,1);
    assert.equal(hits[0].animalId,hitter.id);
    assert.equal(ruins[0].simulationTime,source.end);
    assert.equal(resolution.length,1);
    const [miss]=resolution;
    assert.equal(miss.type,'AnimalLogicalMiss');
    assert(miss.simulationTime>=firstStrike().acquiredReference.endTime);
    if(finishesAtRuin){
      assert.equal(miss.simulationTime,source.end);
      assert(events.indexOf(ruins[0])<events.indexOf(miss));
    }else if(priorStrike){
      assert.equal(miss.simulationTime,source.boundary.effectiveTime);
      assert(events.indexOf(miss)<events.indexOf(ruins[0]));
      if(batchStrike)assert.equal(priorPublication,miss.simulationTime);
    }else assert(miss.simulationTime>source.end);
    const retreat=run.records.find(record=>record.acquiredReference?.purpose==='retreat'&&record.acquiredReference.actorId===68);
    const ref=firstStrike().acquiredReference;
    assert.deepEqual(['bodyId','x','z','yaw','phase'].map(key=>retreat.acquiredReference[key]),['bodyId','x','z','yaw','phase'].map(key=>ref[key]));
    assert.deepEqual(departures.map(event=>event.actorId).sort(),state.raid.animals.filter(animal=>animal.status!=='gone').map(animal=>animal.id).sort());
    assert.equal(game.raid,null);
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual((draw?.host??run.host).inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(draw?.errors??run.errors,[]);
    t.diagnostic(JSON.stringify({ruin:source.end,frame:frame.sequence,miss:miss.simulationTime,body:ref.bodyId,departures:departures.length}));
  }catch(error){
    if(!rejectedPacket)throw error;
    assert.match(error.message,forgedStrike||omitPending?/Center ruin lacks its exact stationary wave census/:/Center ruin lacks its acquired wave retreat clocks/);
    const removal=run.records.find(record=>record.kind==='center-ruin');
    assert.equal(centerRuinAnimalOwners(removal.resources.nativeCenterRuin).filter(owner=>owner.reference.kind===27).length,forgedStrike||omitPending?0:1);
    assert.equal(removal.committed,false);
    assert.equal(game.structures[0].status,'collapsing');
    assert.equal(game.structures[0].hp,117);
  }finally{releaseRetreat?.();await run.close();channel?.port1.close();channel?.port2.close();}
});

for(const [name,approachFirst,lateResources] of [
  ['keeps its prior pose through collapse and the first retreat submit',false,false],
  ['keeps its advanced pose through collapse and the first retreat submit',true,false],
  ['crosses a residency pin frontier while the ruin consumes its acquired retreat',false,true],
])test('a saved center approach '+name,async()=>{
  let disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-collapse-approach.json.gz')).toString();
  if(approachFirst){
    const input=JSON.parse(disk);
    for(const rows of [input.raid.animals,input.workerNativeAuthorityCheckpoint.cropWave.actors]){
      const hitter=rows.findIndex(row=>row.id==='animal-69');
      assert.equal(rows[hitter+1].id,'animal-70');
      [rows[hitter],rows[hitter+1]]=[rows[hitter+1],rows[hitter]];
    }
    disk=JSON.stringify(input);
  }
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk),id='animal-70';
  let firstRetreat,releaseResources;
  const delivery=lateResources?new Promise(resolve=>{releaseResources=resolve;}):null;
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true,onPrepare(record){
    const ref=record.resources.reference;
    if(lateResources&&ref?.purpose==='retreat'&&[69,70].includes(ref.actorId))return delivery;
  },onCommit(record){
    const reference=record.acquiredReference;
    if(reference?.actorId===70&&reference.purpose==='retreat')firstRetreat=record.packet.presented.then(()=>
      run.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.actorId===70));
  }});
  const pose=animal=>[animal.x,animal.z,animal.heading,animal.motionPhase];
  let result,game=state,previousPose,collapsePose,stop,approach,regionCrossed=false,delivered=false;
  const events=[],departures=[];
  try{
    if(lateResources){
      await untilProduction(run,()=>run.records.filter(record=>record.committed).length===4);
      game=run.snapshot();
    }
    for(let i=0;i<700;i++){
      const remaining=game.structures[0].collapseRemaining;
      const closeToCollapse=!lateResources&&!stop&&run.records.some(record=>record.committed&&record.kind==='animal-crop-strike');
      let seconds=closeToCollapse ? .02 : .10,steps=closeToCollapse?1:2;
      if(lateResources&&!regionCrossed){
        steps=1;seconds=.05;
        if(game.structures[0].status==='collapsing'&&remaining<.06){
          if(remaining<=.010000001&&!delivered){
            releaseResources();delivered=true;
            await untilProduction(run,()=>run.records.filter(record=>record.committed).length===6);
            game=run.snapshot();
          }
          seconds=delivered ? .01 : remaining-.01;
        }
      }
      const previous=game;
      result=await withDraw(run,run.command({kind:'advance',seconds,steps,nightFastForward:false}));
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      if(previous.structures[0].status==='intact'&&game.structures[0].status==='collapsing'){
        previousPose=pose(previous.raid.animals.find(animal=>animal.id===id));
        collapsePose=pose(game.raid.animals.find(animal=>animal.id===id));
        approach=run.records.find(record=>record.committed&&record.acquiredReference?.actorId===70&&
          record.acquiredReference.purpose==='center');
      }
      const fact=result.events.find(row=>row.type==='AnimalRetreating'&&row.targetId===id);
      if(fact){
        assert(!stop);
        stop=fact.centerApproachStop;
        assert(stop);
        const saved=structuredClone(game),retiring=saved.raid.animals.find(animal=>animal.id===id);
        assert.deepEqual(nativeWaveApproachRetirement(saved,retiring),stop);
        saved.events.find(event=>event.id===fact.id).centerApproachStop.attackId='attack-1';
        assert.equal(nativeWaveApproachRetirement(saved,retiring),null);
        if(!approachFirst){
          await withDraw(run,run.drawCropCohort());
          assert(!run.host.inspect().nativeRouteFrame.bindings.some(row=>[69,70].includes(row.nativeAnimalCrop?.actorId)));
        }else assert(run.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop?.actorId===70));
      }
      if(lateResources&&result.events.some(row=>row.type==='StructureRuined')){
        const before=previous.raid.animals.find(animal=>animal.id===id);
        const after=game.raid.animals.find(animal=>animal.id===id);
        assert.equal(delivered,true);
        assert(before.z>27.6&&after.z<27.6);
        assert(Math.abs(game.elapsed-previous.elapsed-.01)<1e-9);
        regionCrossed=true;
      }
      await run.present();
      assert.deepEqual(run.faults,[]);
      if(result.events.some(row=>row.type==='RaidEnded'))break;
    }
    assert(approach&&stop&&firstRetreat);
    const stoppedPose=[stop.x,stop.z,stop.yaw,stop.phase];
    assert.deepEqual(stoppedPose,collapsePose);
    if(lateResources)assert(regionCrossed);
    else if(approachFirst)assert(collapsePose[3]>previousPose[3]);
    else assert.deepEqual(collapsePose,previousPose);
    assert.equal(stop.bodyId,approach.acquiredReference.bodyId);
    assert.equal(stop.assignmentSequence,approach.cropBinding.assignmentSequence);
    const [hit]=events.filter(row=>row.type==='AnimalLogicalHit');
    assert.equal(stop.attackId,hit.attackId);
    assert.equal(stop.at,hit.simulationTime);
    assert.equal(events.filter(row=>row.type==='AnimalLogicalHit').length,1);
    assert.equal(events.filter(row=>row.type==='StructureRuined').length,1);
    assert.deepEqual(departures.map(row=>row.actorId).sort(),['animal-65','animal-67','animal-69','animal-70']);
    assert.equal(game.raid,null);
    const first=await firstRetreat;
    assert.equal(first.relativeTime,0);
    assert.equal(first.nativeAnimalCrop.bodyId,stop.bodyId);
    assert.deepEqual([first.nativeAnimalCrop.x,first.nativeAnimalCrop.z,first.nativeAnimalCrop.yaw,first.nativeAnimalCrop.phase],stoppedPose);
    assert.deepEqual(run.errors,[]);
  }finally{releaseResources?.();await run.close();}
});

for(const wrongBlocker of [false,true])test(wrongBlocker
  ?'Draw rejects a shared center retreat stop with a different blocker body'
  :'a shared center retreat stops for its peer and reacquires from the same pose',async()=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-retreat-conflict.json.gz')).toString();
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk);
  let firstRetreat,firstReplacement;
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true,attach:false,onCommit(record){
    if(record.acquiredReference?.actorId!==64)return;
    if(!firstRetreat)firstRetreat=record;
    else firstReplacement=record.packet.presented.then(()=>{
      const frame=run.host.inspect().nativeRouteFrame;
      return {frame,record,binding:frame.bindings.find(row=>row.nativeAnimalCrop?.actorId===64)};
    });
  }});
  const send=run.controlPort.postMessage;
  let stopMessage,approachMessage;
  run.controlPort.postMessage=message=>{
    if(message.waveApproachCut)approachMessage=structuredClone(message);
    if(message.waveRetreatCut){
      stopMessage=structuredClone(message);
      if(wrongBlocker){
        message=structuredClone(message);
        message.waveRetreatCut.blockerBody++;
      }
    }
    send(message);
  };
  const events=[],departures=[];
  let game=state,failure;
  try{
    await run.attach();
    game=run.snapshot();
    for(let i=0;i<1250&&game.raid;i++){
      const beforeCollapse=game.structures[0].status==='intact';
      let result;
      try{
        result=await withDraw(run,run.command({kind:'advance',seconds:beforeCollapse ? .02 : .10,
          steps:beforeCollapse?1:2,nightFastForward:false}));
        if(result.events.some(event=>event.type==='AnimalRetreatRouteStopped')){
          if(wrongBlocker)await withDraw(run,run.drawCropCohort());
          else assert(run.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop?.actorId===64));
        }
        await run.present();
        if(run.faults.length)throw Error(run.faults.join('\n'));
      }catch(error){failure=error;break;}
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      departures.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    }
    assert(stopMessage&&approachMessage&&firstRetreat);
    const stop=stopMessage.waveRetreatCut,blocker=approachMessage.waveApproachCut;
    assert.equal(stop.actorId,64);
    assert.equal(stop.blocker,69);
    assert.equal(stop.bodyId,firstRetreat.acquiredReference.bodyId);
    assert.equal(stop.assignmentSequence,firstRetreat.cropBinding.assignmentSequence);
    assert.equal(stop.blockerBody,blocker.bodyId);
    assert.equal(stop.at,blocker.at);
    assert(stop.contact>stop.at);
    if(wrongBlocker){
      assert.match(String(failure),/Wave retreat stop does not match its acquired route and stationary blocker/);
      assert.equal(firstReplacement,undefined);
      return;
    }
    assert.ifError(failure);
    const replacements=await firstReplacement;
    assert(replacements);
    const {frame,record,binding}=replacements,ref=record.acquiredReference;
    assert.equal(frame.sequence,record.packet.sequence);
    assert.equal(binding.relativeTime,0);
    assert.equal(ref.bodyId,stop.bodyId);
    assert.notDeepEqual([ref.slot,ref.generation],[stop.slot,stop.generation]);
    assert.deepEqual([ref.x,ref.z,ref.yaw,ref.phase],[stop.x,stop.z,stop.yaw,stop.phase]);
    assert.deepEqual(events.filter(row=>row.type==='AnimalRetreatRouteStopped').map(row=>row.retreatStop),[stop]);
    assert.equal(events.filter(row=>row.type==='StructureRuined').length,1);
    assert.deepEqual(departures.map(row=>row.actorId).sort(),state.raid.animals.filter(a=>a.status!=='gone').map(a=>a.id).sort());
    assert.equal(game.raid,null);
    assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
});

test('a shared center collapse detaches an arrived approach only at its admitted terminal pose',async()=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-collapse-approach.json.gz')).toString();
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk),id='animal-70';
  const actor=state.raid.animals.find(row=>row.id===id);
  // Start just inside the existing approach so this body arrives before the
  // already acquired strike of its peer finishes. Its own strike has no GO.
  Object.assign(actor,{x:-10,z:4.30,path:actor.path.slice(-2)});
  let releaseStrike;
  const holdStrike=new Promise(resolve=>{releaseStrike=resolve;});
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true,onReady(record){
    const ref=record.resources.reference;
    if(ref?.actorId===70&&ref.kind===27)return holdStrike;
  }});
  const retired=[],manifest={epoch:'arrived-approach',chunks:options.chunkKeys.map(key=>{
    const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
  })};
  let rig,approach,resting,confirmed,retirement;
  try{
    for(let i=0;i<170&&!retirement;i++){
      const result=await withDraw(run,run.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false}),{publish:false});
      const game=JSON.parse(result.snapshot);
      approach??=run.records.find(row=>row.committed&&row.acquiredReference?.actorId===70&&row.acquiredReference.purpose==='center');
      if(approach&&result.elapsed>=approach.acquiredReference.endTime&&game.structures[0].status==='intact')resting??=game;
      retirement=result.events.find(row=>row.type==='AnimalRetreating'&&row.targetId===id);
      if(retirement)confirmed=game;
      await run.present();
      assert.deepEqual(run.errors,[]);
      assert.deepEqual(run.faults,[]);
    }
    assert(approach&&resting&&retirement);
    assert(!run.records.some(row=>row.committed&&row.acquiredReference?.actorId===70&&row.acquiredReference.kind===27));
    const proof=approach.cropBinding,ref=proof.reference,stop=retirement.centerApproachStop;
    assert(stop.at>ref.endTime);
    assert.equal(stop.assignmentSequence,proof.assignmentSequence);
    assert.equal(stop.bodyId,ref.bodyId);
    assert.deepEqual(nativeWaveApproachRetirement(confirmed,confirmed.raid.animals.find(row=>row.id===id)),stop);
    rig=await originalRig(structuredClone(state),manifest,{actorId:id,onNativeCropStrikeRetired:(...args)=>retired.push(args)});
    await rig.prepare(approach.resources);
    rig.commit(proof,{nativeAnimalCropRouteBinding:proof});
    rig.update(resting);
    assert.deepEqual(rig.nativeCropReference(70),ref);
    // A consistent but different published pose cannot retire this endpoint.
    const wrong=structuredClone(confirmed);
    const wrongStop=wrong.events.find(row=>row.id===retirement.id).centerApproachStop;
    wrongStop.x+=.125;
    wrong.raid.animals.find(row=>row.id===id).x=wrongStop.x;
    rig.update(wrong);
    assert.deepEqual(rig.nativeCropReference(70),ref);
    assert.deepEqual(retired,[]);
    rig.update(confirmed);
    assert.equal(rig.nativeCropReference(70),null);
    assert.equal(rig.nativeCropReference(70,{prepared:true}),null);
    rig.update(confirmed);
    assert.deepEqual(retired,[[ref,state.raid.id,stop]]);
  }finally{releaseStrike();rig?.close();await run.close();}
});

test('a shared center collapse retires the pending approach before a late READY can move it',async()=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d6-center-retreat-conflict.json.gz')).toString();
  const state=deserialize(disk),options=savedNativeAuthorityOptions(disk),id='animal-69';
  let release,delayed,retreat;
  const delivery=new Promise(resolve=>{release=resolve;});
  const run=await nativeProductionAuthority(state,{...options,drawCropCohort:true,attach:false,onReady(record){
    if(record.resources.reference?.actorId===69&&record.resources.reference.purpose==='center'){
      delayed=record;
      return delivery;
    }
  },onCommit(record){
    if(record.acquiredReference?.actorId===69&&record.acquiredReference.purpose==='retreat')retreat=record.packet.presented.then(()=>
      ({record,binding:run.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.actorId===69)}));
  }});
  const send=run.controlPort.postMessage;
  let cancellation,stop;
  run.controlPort.postMessage=message=>{
    if(message.actorId===69&&message.waveApproachCut)cancellation=structuredClone(message);
    send(message);
  };
  let game=state;
  const departures=[];
  try{
    await run.attach();
    for(let i=0;i<1250&&game.raid;i++){
      const beforeCollapse=game.structures[0].status==='intact';
      const result=await withDraw(run,run.command({kind:'advance',seconds:beforeCollapse ? .02 : .10,
        steps:beforeCollapse?1:2,nightFastForward:false}));
      game=JSON.parse(result.snapshot);
      departures.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      const fact=result.events.find(row=>row.type==='AnimalRetreating'&&row.targetId===id);
      if(fact){
        assert(delayed?.packet);
        assert.equal(delayed.committed,false);
        stop=fact.centerApproachStop;
        assert.equal(fact.hitsRemaining,state.raid.animals.find(animal=>animal.id===id).hitsRemaining);
        release();
        await withDraw(run,assert.rejects(delayed.packet.presented,{name:'AbortError'}));
        // Revocation can admit another peer before this optional audit frame.
        await withDraw(run,run.client.whenFrameSettled(),{publish:false});
        await withDraw(run,run.drawCropCohort());
      }
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert(stop&&cancellation&&retreat);
    const old=delayed.resources.reference;
    const {record,binding}=await retreat,ref=record.acquiredReference;
    assert.equal(cancellation.type,'IntentChanged');
    assert.equal(cancellation.revokedRouteHandle,null);
    assert.equal(cancellation.waveApproachCut.requestSequence,old.requestSequence);
    assert.equal(stop.pendingRequestSequence,old.requestSequence);
    assert.equal(delayed.committed,false);
    assert.equal(delayed.packet.valid(),false);
    assert.equal(binding.relativeTime,0);
    assert.equal(ref.bodyId,old.bodyId);
    assert.deepEqual([ref.x,ref.z,ref.yaw,ref.phase],[old.x,old.z,old.yaw,old.phase]);
    assert.equal(game.raid,null);
    assert.equal(departures.length,7);
    assert.deepEqual(run.errors,[]);
  }finally{release();await run.close();}
});

for(const [name,initialHp,expectedHits,omitPeer] of [
  ['the final blow ruins the shared center while the native wave retains every retreat',558,21,false],
  ['the shared center ruin rejects a frame missing a retreat peer',558,21,true],
  ['the center hitter retires with its unused strike and the ruin omits only completed peers',537,20,false],
])test(name,async t=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  state.structures[0].hp=initialHp;
  const unspent=expectedHits===20;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,
    qualifyAnimalCrop:true,drawCropCohort:true,onPrepare(record){
      if(omitPeer&&record.kind==='center-ruin')record.omitClock='retreat-peer';
    }});
  const step={kind:'advance',seconds:.10,steps:2,nightFastForward:false};
  const hits=[],ruins=[],departures=[],retreats=[];
  let game=state,frame=null,disk;
  const ruinCheckpoints=new Map();
  async function saveCheckpoint(){
    let saved;
    const save=createWorkerSaveCoordinator({runtime:{submit:command=>withDraw(run,run.command(command))},
      repository:{async save(value){saved=serialize(value);}},slotId:state.slotId,checkpointPolicy:{nativeAuthority:true}});
    assert.equal((await save.request()).saved,true);
    return saved;
  }
  try{
    for(let i=0;i<1900;i++){
      const advance=run.command(step);
      if((omitPeer||unspent)&&advance instanceof Promise){
        let settled=false;
        void advance.finally(()=>{settled=true;}).catch(()=>{});
        await untilProduction(run,()=>settled||run.errors.length>0);
        if(run.errors.length)throw run.errors[0];
      }
      const result=await withDraw(run,advance);
      game=JSON.parse(result.snapshot);
      if(!omitPeer&&!unspent&&!disk&&game.structures[0].hp===138&&game.raid?.animals.some(animal=>animal.status==='attacking'))
        disk=await saveCheckpoint();
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      ruins.push(...result.events.filter(event=>event.type==='StructureRuined'));
      retreats.push(...result.events.filter(event=>event.type==='AnimalRetreating'));
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      assert.deepEqual(run.faults,[]);
      const removal=run.records.find(record=>record.kind==='center-ruin'&&record.committed);
      if(!frame&&removal){
        await withDraw(run,removal.packet.presented);
        frame=run.host.inspect().nativeRouteFrame;
      }
      const center=game.structures[0];
      if(unspent&&!ruinCheckpoints.has(center.status)&&game.raid?.animals.some(animal=>animal.status==='retreating'&&animal.hitsRemaining===1)&&
        (center.status==='ruined'||center.status==='collapsing'&&center.collapseRemaining<2))
        ruinCheckpoints.set(center.status,await saveCheckpoint());
      if(result.events.some(event=>event.type==='RaidEnded'))break;
    }
    assert(!omitPeer,'A frame missing a retreat peer must fail');
    const [removal,other]=run.records.filter(record=>record.kind==='center-ruin');
    assert(removal?.committed&&frame);assert.equal(other,undefined);
    const source=removal.resources.nativeCenterRuin,owners=centerRuinAnimalOwners(source);
    assert(owners.length>=2);
    assert.throws(()=>centerSource({...source,retreatPeers:[source.retreat]}),/Duplicate center removal retreat owner/);
    assert.equal(hits.length,expectedHits);assert.equal(new Set(hits.map(hit=>hit.attackId)).size,expectedHits);
    assert.equal(ruins.length,1);assert.equal(ruins[0].targetId,source.center);
    assert(hits.at(-1).simulationTime<ruins[0].simulationTime);
    assert.equal(ruins[0].simulationTime,source.end);
    assert.equal(removal.commit.nativeCenterRuin.polygon,source.polygon);
    assert.equal(removal.commit.nativeCenterRuin.revisions[1],source.revisions[1]+1);
    assert.deepEqual(frame.worldBoundary,removal.commit.worldBoundary);
    assert.deepEqual(frame.bindings.map(row=>row.nativeAnimalCrop.bodyId).sort((a,b)=>a-b),
      owners.map(row=>row.reference.bodyId).sort((a,b)=>a-b));
    if(unspent){
      const departure=retreats.find(row=>row.hitsRemaining===1);
      assert.equal(departure.reason,'no-reachable-unleased-target');
      assert(retreats.every(row=>row===departure||row.hitsRemaining===0));
      const actorId=Number(departure.targetId.slice(7));
      const sourceStrike=run.records.find(record=>record.cropBinding?.attackId===Number(hits.at(-1).attackId.slice(7)));
      const retreat=owners.find(owner=>owner.reference.actorId===actorId)?.reference;
      assert.equal(sourceStrike.acquiredReference.actorId,actorId);
      assert.deepEqual([retreat.bodyId,retreat.x,retreat.z,retreat.yaw,retreat.phase],
        [sourceStrike.acquiredReference.bodyId,sourceStrike.acquiredReference.x,sourceStrike.acquiredReference.z,
         sourceStrike.acquiredReference.yaw,sourceStrike.acquiredReference.phase]);
      assert(owners.every(owner=>!departures.some(row=>row.actorId==='animal-'+owner.reference.actorId&&row.at<=source.boundary.effectiveTime)));
    }
    assert.equal(new Set(departures.map(event=>event.actorId)).size,8);
    assert.equal(game.raid,null);assert.equal(game.structures[0].status,'ruined');assert.equal(game.structures[0].hp,0);
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({hitAt:hits.at(-1).simulationTime,ruinAt:source.end,ticket:source.boundary.ticket,
      frame:frame.sequence,owners:owners.map(q=>[q.reference.actorId,q.reference.bodyId,q.assignmentSequence]),
      endedAt:game.elapsed,departures:departures.length}));
  }catch(error){
    if(!omitPeer)throw error;
    assert.match(error.message,/Center ruin lacks its acquired wave retreat clocks/);
    const [removal]=run.records.filter(record=>record.kind==='center-ruin');
    assert(removal?.resources.nativeCenterRuin.retreatPeers.length>0);
    assert.equal(removal.committed,false);assert.deepEqual(ruins,[]);
    assert.equal(game.structures[0].status,'collapsing');assert.equal(game.structures[0].hp,117);
  }finally{await run.close();}
  if(!omitPeer&&!unspent)await verifySharedRuinReload(disk,step);
  if(unspent){
    assert.deepEqual([...ruinCheckpoints.keys()],['collapsing','ruined']);
    const collapsing=ruinCheckpoints.get('collapsing');
    const ruined=ruinCheckpoints.get('ruined');
    await verifySharedRetreatCheckpoint(t,collapsing,step);
    const restoredOwners=await verifySharedRetreatCheckpoint(t,ruined,step);
    await verifySharedPendingRetreatCheckpoint(t,ruined,step,restoredOwners.at(-1));
    const {disk:coincident,actorId}=coincidentRetreatCheckpoint(collapsing);
    await verifySharedRetreatCheckpoint(t,coincident,step,{coincidentActor:actorId});
    await verifySharedRuinTerminalLoss(t,collapsing,step);
    await verifySharedRuinTerminalLossAfterGo(t,coincident,step,actorId);
  }
});

async function verifySharedPendingRetreatCheckpoint(t,disk,step,waiting){
  const state=deserialize(disk),old=state.workerNativeAuthorityCheckpoint.cropWave;
  const checkpoint=nativeCropWaveCheckpoint(state,new Set([waiting]));
  assert.equal(checkpoint.version,2);
  assert.deepEqual(checkpoint.pendingRetreats,[waiting]);
  assert.deepEqual(checkpoint.actors,old.actors);
  assert.equal(validateNativeCropWaveCheckpoint(old,state),old);
  for(const pendingRetreats of [[],[waiting,waiting],['animal-999999']])
    assert.throws(()=>validateNativeCropWaveCheckpoint({...checkpoint,pendingRetreats},state),/Invalid pending wave retreat/);
  assert.throws(()=>validateNativeCropWaveCheckpoint({...checkpoint,version:1},state),/Invalid pending wave retreat/);
  state.workerNativeAuthorityCheckpoint.cropWave=checkpoint;
  const source=serialize(state);
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(source),attach:false,drawCropCohort:true});
  const channel=new MessageChannel(),holdId=30,loss={forLostDraw:true,lossHoldId:holdId};
  const withoutSnapshot={publish:false};
  const pose=animal=>[animal.x,animal.z,animal.heading,animal.motionPhase];
  const held=state.raid.animals.find(animal=>animal.id===waiting);
  try{
    // A save at the first cold publication must still require all the programs
    // acquired in the original save, even though they have fresh requests now.
    const again=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    assert.deepEqual(again.nativeAuthorityCheckpoint.cropWave,checkpoint);
    await run.attach();
    const acquired=new Set();
    for(let i=1;i<old.actors.length;i++){
      const cut=await withDraw(run,run.command(step),withoutSnapshot);
      assert.equal(cut.elapsed,checkpoint.at);
      assert.equal(cut.stepsExecuted,0);
      const actor='animal-'+cut.centerMotionPublication.actorId;
      assert.notEqual(actor,waiting);
      acquired.add(actor);
    }
    assert.deepEqual([...acquired].sort(),old.actors.map(row=>row.id).filter(id=>id!==waiting).sort());
    assert(!run.records.some(row=>'animal-'+row.resources.reference?.actorId===waiting));

    const holding=run.authority.quiesceNativeIntentProduction(loss);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await holding;
    const retired=await run.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route?.cropWave,checkpoint.raidId);
    assert.deepEqual(route.members.map(({actorId})=>'animal-'+actorId).sort(),[...acquired].sort());
    const heldWave=run.authority.captureHeldCropWave(hold);
    assert.equal(heldWave.at,checkpoint.at);
    assert.equal(heldWave.pending.length,1);
    const [pending]=heldWave.pending;
    assert.equal('animal-'+pending.actorId,waiting);
    assert.deepEqual([pending.x,pending.z,pending.yaw,pending.phase],pose(held));
    const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:holdId}});
    const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',holdId,hold,route);
    assert.deepEqual(recoveredWorkerRoute.cropWave.pending,[pending]);
    const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
    assert.equal(witness.frameSequence,1);
    assert.deepEqual(witness.members.map(({nativeAnimalCrop})=>'animal-'+nativeAnimalCrop.actorId).sort(),[...acquired].sort());
    let resumed=await withDraw(run,run.command(step),withoutSnapshot);
    assert(resumed.elapsed>checkpoint.at);
    assert.deepEqual(pose(JSON.parse(resumed.snapshot).raid.animals.find(animal=>animal.id===waiting)),pose(held));
    const departures=[];
    for(let i=0;i<600;i++){
      assert(!resumed.events.some(({type})=>['StructureHit','StructureRuined','AnimalLogicalHit'].includes(type)));
      departures.push(...resumed.presentationJournal.filter(({kind})=>kind==='animalGone').map(({actorId})=>actorId));
      if(!JSON.parse(resumed.snapshot).raid)break;
      for(const key of resumed.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      await new Promise(resolve=>setImmediate(resolve));
      resumed=await withDraw(run,run.command(step),withoutSnapshot);
    }
    assert.deepEqual(departures.sort(),old.actors.map(({id})=>id).sort());
    const late=run.records.find(row=>row.committed&&'animal-'+row.cropBinding?.reference.actorId===waiting);
    const ref=late?.cropBinding.reference;
    assert(ref?.worldBoundary.effectiveTime>checkpoint.at);
    assert.deepEqual([ref.x,ref.z,ref.yaw,ref.phase],pose(held));
    assert.equal(ref.requestSequence,pending.requestSequence);
    assert.equal(ref.bodyId,pending.bodyId);
    assert.equal((await late.packet.presented).nativeSubmission.elapsed,ref.worldBoundary.effectiveTime);
    await withDraw(run,run.drawCropCohort(),withoutSnapshot);
    assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({pending:waiting,at:checkpoint.at,replacement:witness.frameSequence,
      request:pending.requestSequence,body:pending.bodyId,acquiredAt:ref.worldBoundary.effectiveTime,departures}));
  }finally{await run.close();channel.port1.close();channel.port2.close();}
}

function coincidentRetreatCheckpoint(disk){
  const state=deserialize(disk);
  const distance=3.8*(state.structures[0].collapseRemaining-.005);
  assert(distance>0);
  // Use an active retreat and shorten its saved corridor so it ends in the collapse substep.
  for(const actor of state.raid.animals){
    if(actor.status!=='retreating'||!actor.path?.length)continue;
    const points=[{x:actor.x,z:actor.z},...actor.path];
    let remaining=distance;
    for(let i=points.length-1;i>0;i--){
      const from=points[i-1],to=points[i];
      const length=Math.hypot(to.x-from.x,to.z-from.z);
      if(remaining>length){remaining-=length;continue;}
      const fraction=remaining/length;
      actor.x=Math.fround(to.x+(from.x-to.x)*fraction);
      actor.z=Math.fround(to.z+(from.z-to.z)*fraction);
      actor.path=points.slice(i);
      return {disk:serialize(state),actorId:actor.id};
    }
  }
  assert.fail('No active retreat has enough corridor left to coincide with the collapse');
}

async function verifySharedRuinTerminalLoss(t,disk,step){
  const state=deserialize(disk),channel=new MessageChannel();
  const holdId=30,withoutSnapshot={publish:false};
  let interrupted,aborted=false,waiting;
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,onReady(record,{signal}){
    if(record.kind!=='center-ruin'||interrupted)return;
    interrupted=record;
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>{
      aborted=true;reject(new DOMException('Draw destroyed before center ruin GO','AbortError'));
    },{once:true}));
  }});
  try{
    for(let i=0;i<100&&!interrupted;i++){
      const planned=run.command(step);
      let settled=false;
      if(planned instanceof Promise){
        void planned.finally(()=>{settled=true;}).catch(()=>{});
        await untilProduction(run,()=>settled||interrupted,withoutSnapshot);
      }
      if(interrupted){waiting=planned;break;}
      const result=await planned;
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    }
    assert(interrupted&&waiting);
    const {boundary,previous,end,polygon}=interrupted.resources.nativeCenterRuin;
    const loss={forLostDraw:true,lossHoldId:holdId};
    const holding=run.authority.quiesceNativeIntentProduction(loss);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await holding;
    const retirement=run.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
    retirement.catch(()=>{});
    const frozen=await waiting;
    const retired=await retirement;
    assert(aborted&&retired.terminal&&retired.callbacksSettled);
    assert.equal(interrupted.committed,false);
    const cut=frozen.pendingRuinRecoveryCut;
    assert.deepEqual(cut.worldBoundary,previous);
    const saved=JSON.parse(frozen.snapshot);
    assert.equal(saved.structures[0].status,'collapsing');
    assert.equal(saved.elapsed,boundary.effectiveTime);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route.cropWave,saved.raid.id);
    const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:holdId}});
    const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',holdId,hold,route);
    const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
    const events=[],gone=[];
    let game=saved;
    for(let i=0;i<600&&game.raid;i++){
      const command=i===0?{...step,seconds:cut.remainingSeconds,steps:1}:step;
      const result=await withDraw(run,run.command(command),withoutSnapshot);
      events.push(...result.events);
      gone.push(...result.presentationJournal.filter(row=>row.kind==='animalGone').map(row=>row.actorId));
      game=JSON.parse(result.snapshot);
      await new Promise(resolve=>setImmediate(resolve));
      await draw.host.idle();draw.host.present();
    }
    const [cancelled,committed,...others]=run.records.filter(row=>row.kind==='center-ruin');
    assert.equal(cancelled,interrupted);assert.equal(others.length,0);
    assert(committed.committed&&committed.commit.worldBoundary.ticket>boundary.ticket);
    assert.equal(committed.commit.nativeCenterRuin.polygon,polygon);
    assert.deepEqual(events.filter(event=>event.type==='StructureRuined').map(event=>event.simulationTime),[end]);
    assert(!events.some(event=>event.type==='AnimalLogicalHit'||event.type==='StructureHit'));
    assert.deepEqual(gone.sort(),route.members.map(row=>'animal-'+row.actorId).sort());
    assert.equal(game.raid,null);
    assert.equal(game.structures[0].status,'ruined');
    assert.deepEqual(run.faults,[]);assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({terminalCut:witness.elapsed,replacement:witness.frameSequence,cancelled:boundary.ticket,
      committed:committed.commit.worldBoundary.ticket,ruinAt:end,departures:gone.length}));
  }finally{await run.close();channel.port1.close();channel.port2.close();}
}

async function verifySharedRuinTerminalLossAfterGo(t,disk,step,coincidentActor){
  const channel=new MessageChannel(),holdId=30,loss={forLostDraw:true,lossHoldId:holdId};
  let ready,committed,cut;
  const run=await nativeProductionAuthority(deserialize(disk),{...savedNativeAuthorityOptions(disk),drawCropCohort:true,
    onReady(record){if(record.kind==='center-ruin')ready=record;},
    onCommit(record){if(record.kind==='center-ruin')committed=record;}});
  try{
    async function pumpOriginal(){
      await flush();await new Promise(resolve=>setImmediate(resolve));await run.host.idle();
      if(!ready)run.host.present();
    }
    for(let i=0;i<180&&!committed;i++){
      const next=run.command({...step,seconds:.02,steps:1});
      if(next instanceof Promise){
        let settled=false;
        void next.finally(()=>{settled=true;}).catch(()=>{});
        for(let turn=0;turn<2000&&!settled;turn++)await pumpOriginal();
        assert(settled);
      }
      cut=await next;
      for(const key of cut.residency.missing)await run.command({kind:'addChunk',key});
      if(!committed)await pumpOriginal();
    }
    assert(committed&&committed===ready);
    const boundary=committed.commit.worldBoundary,saved=JSON.parse(cut.snapshot);
    assert.equal(cut.elapsed,boundary.effectiveTime);
    assert.equal(saved.structures[0].status,'ruined');
    assert.deepEqual(cut.events.filter(row=>row.type==='StructureRuined').map(row=>row.simulationTime),[cut.elapsed]);
    assert.deepEqual(cut.presentationJournal.filter(row=>row.kind==='animalGone').map(row=>[row.actorId,row.at]),[[coincidentActor,cut.elapsed]]);
    // Receive the direct GO while withholding the original consumer's next RAF.
    for(let i=0;i<4;i++)await pumpOriginal();
    const original=run.host.inspect();
    assert.equal(original.nativeMutationHold,null);
    assert.equal(original.nativeCausalClock.committedThrough,cut.elapsed);
    assert.equal(original.pendingSequence,committed.packet.sequence);
    assert.deepEqual(original.nativeRouteFrame.worldBoundary,committed.resources.nativeCenterRuin.previous);
    const holding=run.authority.quiesceNativeIntentProduction(loss);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await holding;
    const retired=await run.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
    await assert.rejects(committed.packet.presented,/WebGPU device lost/);
    assert(retired.terminal&&retired.callbacksSettled);
    if(run.authority.needsCropWaveLossPublication(hold)){
      const published=await run.command({kind:'snapshot',nativeCropLossHold:holdId});
      assert.deepEqual(published.cropWaveRecoveryCut,{version:1,holdId,worldBoundary:boundary,remainingSeconds:0});
      assert.equal(published.elapsed,cut.elapsed);
    }

    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route.cropWave,saved.raid.id);
    const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:holdId}});
    const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',holdId,hold,route);
    assert.deepEqual(recoveredWorkerRoute.worldBoundary,boundary);
    const survivors=saved.raid.animals.filter(row=>row.status==='retreating').map(row=>Number(row.id.slice(7))).sort((a,b)=>a-b);
    assert.deepEqual(route.members.map(row=>row.actorId).sort((a,b)=>a-b),survivors);
    const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
    assert.equal(witness.frameSequence,1);
    assert.equal(witness.elapsed,cut.elapsed);
    assert.deepEqual(witness.worldBoundary,boundary);

    const events=[],gone=[];
    let game=saved;
    for(let i=0;i<700&&game.raid;i++){
      const result=await withDraw(run,run.command(step),{publish:false});
      game=JSON.parse(result.snapshot);
      events.push(...result.events);
      gone.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
    }
    assert.equal(game.raid,null);
    assert.equal(game.structures[0].status,'ruined');
    assert(!events.some(row=>row.type==='StructureRuined'||row.type==='StructureHit'||row.type==='AnimalLogicalHit'));
    assert.deepEqual(gone.map(row=>Number(row.actorId.slice(7))).sort((a,b)=>a-b),survivors);
    assert.deepEqual(run.records.filter(row=>row.kind==='center-ruin'),[committed]);
    const checkpoint=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState;
    assert.deepEqual(checkpoint.polygons,[]);
    assert.deepEqual(run.faults,[]);assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({afterRuinGo:cut.elapsed,retiredFrame:original.pendingSequence,firstReplacement:witness.frameSequence,
      ticket:boundary.ticket,survivors,departures:gone.length}));
  }finally{await run.close();channel.port1.close();channel.port2.close();}
}

async function verifySharedRetreatCheckpoint(t,disk,step,{coincidentActor=null}={}){
  const state=deserialize(disk),checkpoint=state.workerNativeAuthorityCheckpoint;
  const {at,actors}=checkpoint.cropWave,center=state.structures[0],collapsing=center.status==='collapsing';
  const polygonIds=checkpoint.spatialState.polygons.map(row=>row.id);
  assert.equal(polygonIds.length,collapsing?1:0);
  assert(actors.length>1&&actors.every(row=>row.mode==='retreat'));
  let release,ruinFrame,game=state;
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,onReady(record){
    if(record===run.records[0])return new Promise(resolve=>{release=resolve;});
    if(coincidentActor&&record.kind==='center-ruin'){
      assert.equal(game.structures[0].status,'collapsing');
      assert.equal(game.raid.animals.find(row=>row.id===coincidentActor).status,'retreating');
      assert(run.host.inspect().nativeRouteFrame.bindings.some(row=>'animal-'+row.nativeAnimalCrop.actorId===coincidentActor));
    }
  }});
  const withoutSnapshot={publish:false};
  try{
    let settled=false;
    const first=run.command({...step,seconds:1});
    void first.finally(()=>{settled=true;}).catch(()=>{});
    await untilProduction(run,()=>release,withoutSnapshot);
    assert.equal(settled,false);
    assert.equal(run.records[0].resources.worldBoundary.effectiveTime,at);
    assert.equal(run.records[0].committed,false);
    release();
    const cuts=[await withDraw(run,first,withoutSnapshot)];
    for(let i=1;i<actors.length;i++)cuts.push(await withDraw(run,run.command(step),withoutSnapshot));
    for(const cut of cuts){
      assert.equal(cut.elapsed,at);
      assert.equal(cut.stepsExecuted,0);
      assert.equal(cut.centerMotionPublication.kind,26);
      assert.equal(JSON.parse(cut.snapshot).structures[0].collapseRemaining,center.collapseRemaining);
      assert.deepEqual(cut.events,[]);
    }
    assert.equal(new Set(cuts.map(row=>row.centerMotionPublication.actorId)).size,actors.length);
    const acquired=run.records.filter(row=>row.committed&&row.cropBinding);
    assert.equal(acquired.length,actors.length);
    for(const row of acquired){
      const {reference}=row.cropBinding,source=state.raid.animals.find(a=>a.id==='animal-'+reference.actorId);
      assert.deepEqual([reference.x,reference.z,reference.yaw,reference.phase],[source.x,source.z,source.heading,source.motionPhase]);
      assert.equal(reference.worldBoundary.effectiveTime,at);
      assert.equal((await row.packet.presented).nativeSubmission.elapsed,at);
    }
    const events=[],gone=[];
    for(let i=0;i<600&&game.raid;i++){
      const result=await withDraw(run,run.command(step),withoutSnapshot);
      events.push(...result.events);
      gone.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      game=JSON.parse(result.snapshot);
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      const ruin=run.records.find(row=>row.kind==='center-ruin'&&row.committed);
      if(!ruinFrame&&ruin){
        await withDraw(run,ruin.packet.presented,withoutSnapshot);
        ruinFrame=run.host.inspect().nativeRouteFrame;
      }
    }
    assert(!events.some(event=>event.type==='StructureHit'||event.type==='AnimalLogicalHit'));
    assert.equal(game.raid,null);
    assert.equal(game.structures[0].status,'ruined');
    assert.deepEqual(gone.map(row=>row.actorId).sort(),actors.map(row=>row.id).sort());
    const removal=run.records.filter(row=>row.kind==='center-ruin');
    const ruins=events.filter(event=>event.type==='StructureRuined');
    assert.equal(removal.length,collapsing?1:0);
    if(collapsing){
      assert(removal[0].committed);
      assert.equal(removal[0].commit.nativeCenterRuin.polygon,polygonIds[0]);
      const time=ruins[0].simulationTime,end=at+center.collapseRemaining;
      assert(time>=end-1e-8&&time<=end+.020000001);
      const source=removal[0].resources.nativeCenterRuin,retiring=centerRuinRetirements(source);
      assert.deepEqual(retiring.map(({reference})=>'animal-'+reference.actorId),coincidentActor?[coincidentActor]:[]);
      if(coincidentActor)assert.equal(gone.find(row=>row.actorId===coincidentActor)?.at,time);
      const surviving=centerRuinAnimalOwners(source).filter(owner=>!retiring.includes(owner));
      assert.deepEqual(ruinFrame.worldBoundary,removal[0].commit.worldBoundary);
      assert.equal(ruinFrame.clockElapsed,time);
      assert.deepEqual(ruinFrame.bindings.map(row=>row.nativeAnimalCrop.bodyId).sort((a,b)=>a-b),
        surviving.map(({reference})=>reference.bodyId).sort((a,b)=>a-b));
    }
    assert.equal(ruins.length,removal.length);
    const terminal=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint.spatialState;
    assert.deepEqual(terminal.settlements,checkpoint.spatialState.settlements);
    assert.deepEqual(terminal.polygons,[]);
    assert.deepEqual(run.errors,[]);
    assert.deepEqual(run.faults,[]);
    t.diagnostic(JSON.stringify({restored:center.status,at,admissions:cuts.length,ruins:ruins.map(row=>row.simulationTime),departures:gone.length}));
    return acquired.map(row=>'animal-'+row.cropBinding.reference.actorId);
  }finally{release?.();await run.close();}
}

async function verifySharedRuinReload(disk,step){
  assert(disk,'Expected a public save before the final strike');
  const state=deserialize(disk),strike=state.workerNativeAuthorityCheckpoint.cropWave.actors.find(row=>row.mode==='strike');
  assert(strike);
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true});
  const hits=[],ruins=[];
  try{
    for(let i=0;i<600;i++){
      const result=await withDraw(run,run.command(step));
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      ruins.push(...result.events.filter(event=>event.type==='StructureRuined'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      if(result.events.some(event=>event.type==='RaidEnded'))break;
    }
    const [record]=run.records.filter(record=>record.kind==='center-ruin');
    assert(record?.committed&&record.resources.nativeCenterRuin.retreatPeers.length>0);
    assert.deepEqual(hits.map(hit=>hit.attackId),['attack-'+strike.attackId]);
    assert.deepEqual(ruins.map(event=>event.simulationTime),[record.commit.worldBoundary.effectiveTime]);
    assert.equal(run.snapshot().raid,null);
    assert.deepEqual(run.faults,[]);assert.deepEqual(run.errors,[]);
  }finally{await run.close();}
}

test('the native animal sweep proves the raised center bank and still rejects the river',()=>{
  const state=liveWave(),loaded=new Map();
  const session=createSpatialGameSession(new WebAssembly.Module(read('src/world/wild-engine/spatial-savanna.wasm')),state,{
    loaded:()=>loaded,onData:row=>loaded.set(row.cx+','+row.cz,row)});
  try{
    for(const [cx,cz] of [[-1,0],[0,0],[-1,1],[0,1],[-1,-1],[0,-1]]){
      if(session.core.selectChunk(cx,cz)<0)assert(session.core.addChunk(cx,cz)>=0);
      session.stream.onData(session.core.chunkPayload());
    }
    createEventDrivenTaskPlanner(session).resetFromState(state);
    const w=session.core.wasm,actor=901,body=1,radius=1.1;
    session.actorSectorRevision({worker:false,species:'warthog'});
    const proof=(x,z)=>{
      w.nav_intent_reset();w.spatial_bodies_reset();
      assert.equal(w.spatial_body_upsert(body,x,z,radius,1,1),1);
      return w.nav_animal_restore_retreat_request(actor,w.nav_intent_session(),body,x,z,0,0);
    };
    const dry=[Math.fround(-13.207326910516542),Math.fround(3.554049294129257)];
    assert.equal(w.spatial_fluid_level(...dry),0);
    assert.equal(proof(...dry),1);
    const wet=[-22,0];
    assert(w.spatial_fluid_level(...wet)>0);
    assert.notEqual(proof(...wet),1);
  }finally{session.dispose();}
});

test('live crop wave contention keeps unassigned bodies at spawn during READY and acquired motion',async t=>{
  const state=liveWave(),crops=state.plants.filter(plant=>plant.alive);
  const first=crops[0];
  for(const plant of crops.slice(1))plant.alive=false;
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  let deliver;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true,
    onReady:row=>row===run.records[0]?new Promise(resolve=>{deliver=resolve;}):undefined});
  const changes=[],send=run.controlPort.postMessage;
  run.controlPort.postMessage=event=>{if(event.type==='IntentChanged')changes.push(event);send(event);};
  try{
    const initial=await run.command(step);
    for(const key of initial.residency.missing)await run.command({kind:'addChunk',key});
    const born=await run.command(step),spawn=born.events.find(event=>event.type==='RaidSpawned');
    const game=JSON.parse(born.snapshot),certificate=changes.find(change=>change.cropWaveBirth)?.cropWaveBirth;
    assert(spawn&&certificate);
    assert.equal(certificate.requests.length,1);
    assert.equal(certificate.waiting.length,7);
    assert.equal(game.raid.animals[0].targetId,first.id);
    const pose=({id,x,z,motionPhase,heading})=>[id,x,z,motionPhase??0,heading??0];
    const waiting=game.raid.animals.slice(1),bornPoses=waiting.map(pose);
    assert(waiting.every(animal=>animal.status==='waiting'&&animal.raidWait.reason==='contention'&&!animal.targetId));
    assert.deepEqual(certificate.waiting.map(q=>['animal-'+q.actorId,q.x,q.z,q.phase,q.yaw]),bornPoses);
    assert.equal(new Set([...certificate.requests,...certificate.waiting].map(q=>q.bodyId)).size,8);
    assert.deepEqual(born.events.filter(event=>event.type==='AnimalTargetUnavailable').map(event=>event.targetId),waiting.map(a=>a.id));
    for(const key of born.residency.missing)await run.command({kind:'addChunk',key});
    await untilProduction(run,()=>deliver);
    const held=await withDraw(run,run.command(step));
    assert.deepEqual(JSON.parse(held.snapshot).raid.animals.slice(1).map(pose),bornPoses);
    assert.equal(run.records[0].committed,false);
    deliver();
    await untilProduction(run,()=>run.records[0].committed);
    const route=run.records[0],reference=route.acquiredReference;
    assert.equal((await withDraw(run,route.packet.presented)).nativeSubmission.assignment,route.cropBinding.assignmentSequence);
    const moved=await withDraw(run,run.command(step)),members=JSON.parse(moved.snapshot).raid.animals;
    assert(members[0].motionPhase>0);
    assert.deepEqual(members.slice(1).map(pose),bornPoses);
    assert.equal(run.records.length,1);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({waiting:certificate.waiting.map(q=>q.actorId),actor:reference.actorId,body:reference.bodyId,target:reference.targetId}));
  }finally{deliver?.();await run.close();}
});

test('a native wave waiter retains its body and publishes only an accepted crop request',()=>{
  const state=liveWave(),module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??
    new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const loaded=new Map(),session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:row=>loaded.set(row.cx+','+row.cz,row)});
  try{
    for(const key of [...liveWaveChunks,'0,3','1,3']){
      const [cx,cz]=key.split(',').map(Number);
      if(session.core.selectChunk(cx,cz)<0)assert(session.core.addChunk(cx,cz)>=0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner=createEventDrivenTaskPlanner(session),w=session.core.wasm;
    planner.resetFromState(state);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    session.actorSectorRevision({worker:false,species:'warthog'});
    const id=w.nav_intent_session(),event=64,center=Number(state.structures[0].id.slice(10));
    const z=115.65,radius=1.1;
    assert.equal(w.spatial_body_upsert(1,37,z,radius,1,1),1);
    assert.equal(w.spatial_body_upsert(2,41,z,radius,1,1),1);
    new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),4).set([63,1,64,2]);
    // An unaccounted body is not a worker returning to its refuge.
    assert.equal(w.spatial_body_upsert(99,55,z,.5,0,1),1);
    assert.equal(w.nav_animal_begin_wave_birth(id,event,2),-2);
    assert.equal(w.spatial_body_remove(99),1);
    assert.equal(w.nav_animal_begin_wave_birth(id,event,2),1);
    w.nav_intent_attack_blockers_ptr(0);w.nav_intent_attack_reserved_targets_ptr(0);
    assert.equal(w.nav_animal_plan_wave_birth_crop(63,37,z,radius,1,0,0,0,id,event,1,center,0,0),1);
    assert.equal(w.nav_animal_stage_wave_wait(id,event,64,1,0,0,41,z+3,0),-2);
    assert.equal(w.nav_animal_stage_wave_wait(id,event,64,2,0,0,41,z+3,0),1);
    assert.equal(w.nav_animal_finish_wave_birth(id,event,1),1);
    const sequence=w.nav_intent_transition_sequence();
    assert.equal(w.spatial_body_upsert(2,41.1,z,radius,1,1),0);
    assert.equal(w.nav_animal_plan_wave_wait_crop(64,41.1,z,radius,1,0,0,0,center),-2);
    const plan=()=>w.nav_animal_plan_wave_wait_crop(64,41,z,radius,1,0,0,0,center);
    assert.equal(plan(),1);
    assert.equal(w.nav_intent_transition_sequence(),sequence);
    const target=new Float64Array(w.memory.buffer,w.nav_intent_attack_result_ptr(),2)[1];
    assert.equal(w.nav_animal_accept_wave_wait_crop(64,target+1),-2);
    assert.equal(w.nav_intent_attack_cancel(64),1);
    assert.equal(w.nav_intent_transition_sequence(),sequence);
    assert.equal(w.nav_animal_wave_wait(64),1);
    assert.equal(w.nav_animal_plan_wave_wait_retreat(id,event+1,64),-2);
    assert.equal(w.nav_intent_plan_retreat(64,41,z,41,z+3),-2);
    assert.equal(plan(),1);
    assert.equal(w.nav_animal_accept_wave_wait_crop(64,target),1);
    assert.equal(w.nav_intent_transition_sequence(),sequence+1);
    assert.equal(w.nav_animal_wave_wait(64),0);
    assert.equal(w.nav_animal_crop_state(64),1);
    assert(w.nav_animal_pending_crop_points(64,id,sequence+1)>0);

    // A confirmed crop loss retains the other actor's exact pending body in
    // the same transaction as target removal, without touching this request.
    assert.equal(w.nav_animal_crop_state(63),1);
    const snapshot=()=>Array.from(new Float64Array(w.memory.buffer,w.nav_animal_crop_state_ptr(),20));
    const before=snapshot(),target63=before[4],request63=before[19];
    assert.notEqual(target63,target);
    const next=w.nav_intent_last_sequence()+1;
    const row=[0,2,target63,63,37,z+3,1,event,state.elapsed,request63];
    const apply=rows=>{
      const ptr=w.nav_intent_changes_ptr(rows.length);
      new Float64Array(w.memory.buffer,ptr,rows.length*10).set(rows.flat());
      return w.nav_intent_apply_changes(next,rows.length);
    };
    for(const [index,bad] of [[3,64],[6,2],[7,event+1],[8,state.elapsed+.05],[9,request63+1]]){
      const changed=[...row];changed[index]=bad;
      assert.equal(apply([changed]),0);
      assert.equal(w.nav_intent_last_sequence(),next-1);
      assert.equal(w.nav_animal_wave_wait(63),0);
      assert.equal(w.nav_animal_crop_state(63),1);
      assert.deepEqual(snapshot(),before);
    }
    assert.equal(apply([row,row]),0);
    assert.equal(apply([row]),1);
    assert.equal(w.nav_animal_crop_state(63),0);
    assert.equal(w.nav_animal_wave_wait(63),1);
    assert.deepEqual(Array.from(new Float64Array(w.memory.buffer,w.nav_animal_wave_wait_ptr(),11)),
      [63,1,event,state.elapsed,37,z,radius,0,0,37,z+3]);
    assert(w.nav_animal_pending_crop_points(64,id,sequence+1)>0);
    assert.equal(w.spatial_body_upsert(1,37.1,z,radius,1,1),0);

    // The pending crop request can yield its stationary body and lease.
    assert.equal(w.nav_animal_encounter_wave_wait(id,64,1,41,z+3),-2);
    assert.equal(w.nav_animal_encounter_wave_wait(id,64,2,41,z+3),1);
    assert.equal(w.nav_animal_crop_state(64),0);
    assert.equal(w.nav_animal_pending_crop_points(64,id,sequence+1),-1);
    assert.equal(w.nav_animal_wave_wait(64),1);
    assert.deepEqual(Array.from(new Float64Array(w.memory.buffer,w.nav_animal_wave_wait_ptr(),11)),
      [64,2,event,state.elapsed,41,z,radius,0,0,41,z+3]);
    assert.equal(planner.commitNativeCausalClock().status,'committed');

    // Leave the released crop as the only eligible target for the waiting peer.
    const reserved=state.plants.filter(p=>p.alive&&Number(p.id.slice(6))!==target)
      .map(p=>Number(p.id.slice(6)));
    w.nav_intent_attack_blockers_ptr(0);
    new Float64Array(w.memory.buffer,w.nav_intent_attack_reserved_targets_ptr(reserved.length),reserved.length).set(reserved);
    assert.equal(w.nav_animal_plan_wave_wait_crop(63,37,z,radius,1,0,reserved.length,0,center),1);
    assert.equal(new Float64Array(w.memory.buffer,w.nav_intent_attack_result_ptr(),2)[1],target);
    assert.equal(w.nav_animal_accept_wave_wait_crop(63,target),1);
    assert.equal(w.nav_animal_crop_state(63),1);
    const accepted=new Float64Array(w.memory.buffer,w.nav_animal_crop_state_ptr(),20);
    assert.deepEqual([accepted[2],accepted[3],accepted[4]],[63,1,target]);

  }finally{session.dispose();}
});

// The visibility graph may remove hundreds of redundant grid samples.
// Check the swept disc along every edge, including the first and last.
function checkPeerDetour([x,z],source,proposal,[px,pz],radius){
  function distance(points){
    let cx=x,cz=z,nearest=Infinity;
    for(let i=0;i<points.length;i+=2){
      const dx=points[i]-cx,dz=points[i+1]-cz;
      const t=Math.max(0,Math.min(1,((px-cx)*dx+(pz-cz)*dz)/(dx*dx+dz*dz||1)));
      nearest=Math.min(nearest,Math.hypot(cx+t*dx-px,cz+t*dz-pz));
      cx=points[i];cz=points[i+1];
    }
    return nearest;
  }
  assert(distance(source)<radius,'The original path should cross the stationary peer');
  assert(distance(proposal)>=radius,'The replacement must clear both radii');
  assert.deepEqual(proposal.slice(-2),source.slice(-2));
}

test('a remote stationary peer can be bypassed without replacing the crop approach',()=>{
  const state=liveWave(),module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??
    new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const loaded=new Map(),session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:row=>loaded.set(row.cx+','+row.cz,row)});
  try{
    for(const key of [...liveWaveChunks,'0,3','1,3']){
      const [cx,cz]=key.split(',').map(Number);
      if(session.core.selectChunk(cx,cz)<0)assert(session.core.addChunk(cx,cz)>=0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner=createEventDrivenTaskPlanner(session),w=session.core.wasm;
    planner.resetFromState(state);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    session.actorSectorRevision({worker:false,species:'warthog'});
    const id=w.nav_intent_session(),center=Number(state.structures[0].id.slice(10)),event=64;
    const actor=65,body=3,peer=63,peerBody=1;
    assert.equal(w.spatial_body_upsert(body,44,115.65,1.1,1,1),1);
    assert.equal(w.spatial_body_upsert(peerBody,4.38754940032959,-2.550929307937622,.9,1,1),1);
    new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),4).set([actor,body,peer,peerBody]);
    assert.equal(w.nav_animal_begin_wave_birth(id,event,2),1);
    const reserved=state.plants.filter(plant=>plant.alive&&plant.id!=='plant-7').map(plant=>Number(plant.id.slice(6)));
    new Float64Array(w.memory.buffer,w.nav_intent_attack_blockers_ptr(2),6)
      .set([4.38754940032959,-2.550929307937622,1,6.849999904632568,-2.527756690979004,1.2]);
    new Float64Array(w.memory.buffer,w.nav_intent_attack_reserved_targets_ptr(reserved.length),reserved.length).set(reserved);
    assert.equal(w.nav_animal_plan_wave_birth_crop(actor,44,115.65,1.1,1,2,reserved.length,0,id,event,body,center,0,0),1);
    assert.equal(w.nav_animal_stage_wave_wait(id,event,peer,peerBody,0,0,36,118.65,0),1);
    assert.equal(w.nav_animal_finish_wave_birth(id,event,1),1);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    const request=w.nav_intent_transition_sequence(),count=w.nav_animal_pending_crop_points(actor,id,request);
    const source=[...new Float32Array(w.memory.buffer,w.nav_animal_pending_crop_points_ptr(actor,id,request),count*2)];
    assert(Number.isSafeInteger(count)&&count>0,'A pending crop route must contain at least one point');
    assert.deepEqual(source.slice(-2),[Math.fround(9.7),-4]);
    assert.equal(w.nav_animal_route_proposal_stage(actor,id,request),1);
    assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
    const [,ticket]=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6);
    const pointCount=w.nav_animal_route_proposal_points(id,ticket);
    const points=[...new Float32Array(w.memory.buffer,w.nav_animal_route_proposal_points_ptr(),pointCount*2)];
    assert.notDeepEqual(points,source);
    checkPeerDetour([44,115.65],source,points,[4.38754940032959,-2.550929307937622],1.1+.9);
    assert.equal(w.nav_animal_route_proposal_cancel(id,ticket),1);
    assert.equal(w.nav_animal_wave_wait(peer),1);
    assert.equal(w.nav_animal_pending_crop_points(actor,id,request),count);
  }finally{session.dispose();}
});

test('a native retreat can bypass a stationary wave peer and keep its exit corridor',()=>{
  const state=liveWave(),module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??
    new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const loaded=new Map(),session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:row=>loaded.set(`${row.cx},${row.cz}`,row)});
  try{
    for(let x=0;x<5;x++)for(let z=-3;z<=3;z++){
      if(session.core.selectChunk(x,z)<0)assert(session.core.addChunk(x,z)>=0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner=createEventDrivenTaskPlanner(session),w=session.core.wasm;
    const doubles=(ptr,count)=>Array.from(new Float64Array(w.memory.buffer,ptr,count));
    const points=(ptr,count)=>Array.from(new Float32Array(w.memory.buffer,ptr,2*count));
    planner.resetFromState(state);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    session.actorSectorRevision({worker:false,species:'warthog'});
    const id=w.nav_intent_session(),event=64,center=Number(state.structures[0].id.slice(10));
    const actor=95,body=1,peer=103,peerBody=9,entrant=101,entrantBody=7;
    const origin={x:10,z:Math.fround(-1.7),phase:79.36675877007617},exit={x:118.65,z:-52};
    assert.equal(w.spatial_body_upsert(body,origin.x,origin.z,1.1,1,1),1);
    assert.equal(w.spatial_body_upsert(peerBody,Math.fround(3.215),Math.fround(-3.35966),.97,1,1),1);
    assert.equal(w.spatial_body_upsert(entrantBody,115.65,-26,1.1,1,1),1);
    new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),6).set([actor,body,entrant,entrantBody,peer,peerBody]);
    assert.equal(w.nav_animal_begin_wave_birth(id,event,3),1);
    assert.equal(w.nav_animal_stage_wave_wait(id,event,actor,body,0,origin.phase,exit.x,exit.z,0),1);
    assert.equal(w.nav_animal_stage_wave_wait(id,event,peer,peerBody,0,0,118.65,-20,0),1);
    w.nav_intent_attack_blockers_ptr(0);w.nav_intent_attack_reserved_targets_ptr(0);
    assert.equal(w.nav_animal_plan_wave_birth_crop(entrant,115.65,-26,1.1,1,0,0,0,id,event,entrantBody,center,0,0),1);
    assert.equal(w.nav_animal_finish_wave_birth(id,event,1),1);
    state.elapsed+=.05;
    assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status,'advanced');
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    assert.equal(w.nav_animal_plan_wave_wait_retreat(id,event,actor),1);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    const sequence=w.nav_intent_transition_sequence();
    const count=w.nav_animal_pending_retreat_points(actor,id,sequence);
    assert(count>200);
    const source=points(w.nav_animal_pending_retreat_points_ptr(actor,id,sequence),count);
    assert.equal(w.nav_animal_route_proposal_stage(actor,id,sequence),1);
    assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
    const [,ticket]=doubles(w.nav_intent_barrier_proposal_ticket_ptr(),6);
    const header=doubles(w.nav_animal_route_proposal_header_ptr(),24);
    assert.deepEqual([header[1],header[2],header[8],header[9],header[21]],[actor,body,origin.x,origin.z,sequence]);
    const detour=points(w.nav_animal_route_proposal_points_ptr(),w.nav_animal_route_proposal_points(id,ticket));
    assert.notDeepEqual(detour,source);
    checkPeerDetour([origin.x,origin.z],source,detour,[Math.fround(3.215),Math.fround(-3.35966)],1.1+.97);
    assert.deepEqual(detour.slice(-2),[Math.fround(exit.x),exit.z]);
    assert.equal(w.nav_animal_route_proposal_cancel(id,ticket),1);
    assert.deepEqual(points(w.nav_animal_pending_retreat_points_ptr(actor,id,sequence),count),source);
    assert.equal(w.nav_animal_wave_wait(peer),1);
    assert.equal(w.nav_intent_route_reservation_count(),0);
  }finally{session.dispose();}
});

test('expired native wave waiters retreat on their own born bodies without spending a hit',async t=>{
  const state=liveWave(),crops=state.plants.filter(plant=>plant.alive);
  for(const plant of crops.slice(1))plant.alive=false;
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  let releaseApproach,releaseRetreat;
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true,
    onReady:record=>{
      if(record===run.records[0])return new Promise(resolve=>{releaseApproach=resolve;});
      if(!releaseRetreat&&record.resources.reference.purpose==='retreat')return new Promise(resolve=>{releaseRetreat=resolve;});
    }});
  const retreats=[],departures=[],hits=[];
  async function advance(command=step){
    const next=await withDraw(run,run.command(command));
    retreats.push(...next.events.filter(event=>event.type==='AnimalRetreating'));
    hits.push(...next.events.filter(event=>event.type==='AnimalLogicalHit'));
    departures.push(...next.presentationJournal.filter(event=>event.kind==='animalGone'));
    for(const key of next.residency.missing)await run.command({kind:'addChunk',key});
    return JSON.parse(next.snapshot);
  }
  try{
    await advance();
    const born=await advance();
    const waiters=born.raid.animals.slice(1),at=waiters[0].raidWait.since;
    await untilProduction(run,()=>releaseApproach);
    // The crop lease stays occupied through the ordinary ninety-second wait.
    let game=born;
    for(let i=0;i<89;i++){
      game=await advance({...step,seconds:1,steps:1});
      await run.present();
      await new Promise(resolve=>setImmediate(resolve));
    }
    assert(game.elapsed<at+90&&game.elapsed>at+88);
    assert(game.raid.animals.slice(1).every(animal=>animal.status==='waiting'));
    releaseApproach();
    await untilProduction(run,()=>run.records[0].committed);
    await withDraw(run,run.records[0].packet.presented);
    for(let i=0;i<25&&!releaseRetreat;i++){
      game=await advance();
      await run.present();
    }
    await untilProduction(run,()=>releaseRetreat);
    assert.equal(retreats.length,7);
    assert(retreats.every(event=>event.reason==='waiting-expired-or-stage-blocked'&&
      event.simulationTime>=at+90&&event.simulationTime<=at+90.021));
    assert.equal(departures.length,0);
    const held=await advance();
    assert(!run.records.some(record=>record.cropBinding?.reference.purpose==='retreat'));
    for(const [i,animal] of held.raid.animals.slice(1).entries()){
      const before=waiters[i];
      assert.deepEqual([animal.status,animal.x,animal.z,animal.motionPhase??0,animal.hitsRemaining,animal.hitApplied],
        ['retreating',before.x,before.z,0,before.hitsRemaining,false]);
    }
    const checkpoint=await withDraw(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
    const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert.equal(saved.saved,true);
    assert.deepEqual(saved.state.workerNativeAuthorityCheckpoint.cropWave.actors,
      [{id:born.raid.animals[0].id,mode:'approach'},...waiters.map(({id})=>({id,mode:'retreat'}))]);
    releaseRetreat();
    for(let i=0;i<160&&departures.length<7;i++){
      game=await advance();
      await run.present();
    }
    assert.deepEqual(departures.map(row=>row.actorId).sort(),waiters.map(a=>a.id).sort());
    assert.deepEqual(hits,[]);
    assert.equal(game.raid.animals[0].targetId,crops[0].id);
    for(const [i,animal] of waiters.entries()){
      const rows=run.records.filter(record=>record.cropBinding?.reference.actorId===Number(animal.id.slice(7)));
      assert.equal(rows.length,1);
      const {reference,assignmentSequence}=rows[0].cropBinding;
      assert.deepEqual([reference.purpose,reference.bodyId,reference.x,reference.z,reference.phase,reference.targetX,reference.targetZ],
        ['retreat',i+2,animal.x,animal.z,0,animal.exit.x,animal.exit.z]);
      const {nativeSubmission}=await withDraw(run,rows[0].packet.presented);
      assert.equal(nativeSubmission.assignment,assignmentSequence);
      assert.equal(nativeSubmission.elapsed,reference.worldBoundary.effectiveTime);
    }
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    const disk=serialize(saved.state);
    const restored=await nativeProductionAuthority(deserialize(disk),{...savedNativeAuthorityOptions(disk),drawCropCohort:true});
    try{
      const exited=[];
      for(let i=0;i<170&&exited.length<7;i++){
        const result=await withDraw(restored,restored.command(step));
        exited.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
        assert(result.events.every(event=>event.type!=='AnimalRetreating'&&event.type!=='AnimalLogicalHit'));
        await restored.present();
      }
      assert.deepEqual(exited.map(row=>row.actorId).sort(),waiters.map(a=>a.id).sort());
      assert.deepEqual(restored.faults,[]);
      assert.deepEqual(restored.errors,[]);
    }finally{await restored.close();}
    t.diagnostic(JSON.stringify({at:retreats[0].simulationTime,waiters:waiters.map(a=>a.id),departures:departures.length}));
  }finally{releaseApproach?.();releaseRetreat?.();await run.close();}
});

test('qualified cold wave still requires each saved corridor and inactive worker', async () => {
  const state=seed712Wave(),options={chunkKeys:waveChunks,nativeWorkerLifecycle:true};
  await assert.rejects(nativeProductionAuthority(state,options),/cannot bootstrap this roster/);
  const wrongEnd=structuredClone(state);
  wrongEnd.raid.animals.at(-1).path.at(-1).x+=.25;
  await assert.rejects(nativeProductionAuthority(wrongEnd,{...options,qualifyAnimalCrop:true}),/cannot bootstrap this roster/);
  const wrongHome=structuredClone(state);
  wrongHome.workers.at(-1).x+=.25;
  await assert.rejects(nativeProductionAuthority(wrongHome,{...options,qualifyAnimalCrop:true}),/not inactive at home/);
});

test('authority moves the saved Sabana wave only after each actor acquires Draw', async () => {
  const state=seed712Wave(), poses=rows=>rows.map(({id,x,z,motionPhase})=>({id,x,z,motionPhase}));
  let deliver,acquiredAdvance;
  const run=await nativeProductionAuthority(state,{chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,
    onReady:record=>record===run.records[0]?new Promise(resolve=>{deliver=resolve;}):undefined,
    onCommit:record=>{if(record===run.records[0])acquiredAdvance=run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});}});
  try{
    await untilProduction(run,()=>deliver);
    const held=run.advance();
    assert(held.elapsed>state.elapsed);
    assert.deepEqual(poses(held.raid.animals),poses(state.raid.animals));
    deliver();
    await untilProduction(run,()=>acquiredAdvance);
    assert(acquiredAdvance instanceof Promise,'GO must keep the next advance at the same cut until Draw submits');
    const moved=await withDraw(run,acquiredAdvance);
    const source=run.records[0].cropBinding;
    const draw=(await run.records[0].packet.presented).nativeSubmission;
    assert.equal(draw.assignment,source.assignmentSequence);
    assert.equal(draw.elapsed,source.reference.worldBoundary.effectiveTime);
    const moving=JSON.parse(moved.snapshot);
    const first='animal-'+run.records[0].resources.reference.actorId;
    for(const [i,animal] of moving.raid.animals.entries()){
      const saved=state.raid.animals[i];
      if(animal.id===first)assert(animal.motionPhase>saved.motionPhase);
      else assert.deepEqual(poses([animal]),poses([saved]));
    }
    assert.equal(run.command({kind:'snapshot'}).saveAvailable,false,'the wave requires the native snapshot policy');
    const checkpoint=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    assert.equal(checkpoint.saveAvailable,true);
    assert.equal(checkpoint.nativeAuthorityCheckpoint.cropWave.actors.length,8);
    assert.deepEqual(run.faults,[]);
  }finally{deliver?.();await run.close();}
});

async function withDraw(run,value,options){
  if(!(value instanceof Promise))return value;
  let settled=false;
  void value.finally(()=>{settled=true;}).catch(()=>{});
  await untilProduction(run,()=>settled,options);
  return value;
}

async function assertColdCenterWaiters(t,disk){
  const saved=deserialize(disk),options=savedNativeAuthorityOptions(disk);
  const waiters=saved.raid.animals.filter(animal=>animal.status==='waiting');
  const ids=waiters.map(animal=>animal.id);
  assert.deepEqual(ids,['animal-68','animal-69','animal-70']);
  assert.deepEqual(saved.workerNativeAuthorityCheckpoint.cropWave.actors.filter(row=>row.mode==='waiting').map(row=>row.id),ids);
  const moved=structuredClone(saved);
  moved.raid.animals.find(animal=>animal.id===ids[0]).x+=.125;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(moved)),/another source/);
  const pose=animal=>[animal.x,animal.z,animal.heading??0,animal.motionPhase??0,animal.hitsRemaining,animal.raidWait?.since];
  let release,baseline;
  const run=await nativeProductionAuthority(saved,{...options,attach:false,drawCropCohort:true,
    onReady:record=>record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
  const send=run.controlPort.postMessage;
  run.controlPort.postMessage=message=>{if(message.type==='IntentBaseline')baseline=message;send(message);};
  try{
    await run.attach();
    const cohort=baseline.pendingAnimalCropCohort;
    assert.equal(cohort.at,saved.elapsed);
    assert.deepEqual(cohort.waiting.bodies.map(row=>['animal-'+row.actorId,row.bodyId,row.at]),
      waiters.map((animal,i)=>[animal.id,6+i,animal.raidWait.since]));
    const forged=structuredClone(cohort);
    forged.waiting.bodies[0].bodyId=cohort.requests[0].bodyId;
    assert.throws(()=>createNativeRouteControl({authorityEpoch:baseline.authorityEpoch,initialSequence:baseline.sequence,
      initialTime:saved.elapsed,initialNativeSession:baseline.clock.nativeSession,pendingAnimalCropCohort:forged}),/invalid waiting body/);
    await untilProduction(run,()=>release);
    const step={kind:'advance',seconds:.10,steps:2,nightFastForward:false};
    const cold=run.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    const held=JSON.parse(cold.snapshot);
    assert.deepEqual(cold.nativeAuthorityCheckpoint.cropWave,saved.workerNativeAuthorityCheckpoint.cropWave);
    assert.deepEqual(ids.map(id=>pose(held.raid.animals.find(animal=>animal.id===id))),waiters.map(pose));
    assert.deepEqual(run.records.filter(row=>row.committed),[]);
    const first=run.command(step);
    assert(first instanceof Promise);
    release();
    let game=held;
    const hits=[],gone=[];
    for(let i=0,start=game.elapsed;withinWaveBudget(game,start,i,step.seconds);i++){
      const result=await withDraw(run,i===0?first:run.command(step),{publish:false});
      if(!i){
        assert.equal(result.stepsExecuted,0);
        assert.equal(result.elapsed,saved.elapsed);
      }
      game=JSON.parse(result.snapshot);
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      gone.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      if(run.faults.length)assert.fail(JSON.stringify({at:game.elapsed,faults:run.faults}));
    }
    assert.equal(game.raid,null);
    assert.equal(hits.length,21);
    assert.equal(new Set(hits.map(hit=>hit.attackId)).size,21);
    assert.equal(game.structures[0].hp,159);
    assert.deepEqual(gone.map(row=>row.actorId).sort(),saved.raid.animals.map(row=>row.id).sort());
    for(const row of cohort.waiting.bodies){
      const first=run.records.find(record=>record.committed&&record.acquiredReference.actorId===row.actorId);
      const ref=first?.acquiredReference;
      assert.equal(ref?.purpose,'center');
      assert.deepEqual([ref.bodyId,ref.x,ref.z,ref.yaw,ref.phase],[row.bodyId,row.x,row.z,row.yaw,row.phase]);
    }
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({waitingColdSave:{at:saved.elapsed,waiters:cohort.waiting.bodies.map(row=>[row.actorId,row.bodyId,row.at]),
      hits:hits.length,gone:gone.length,endedAt:game.elapsed}}));
  }finally{release?.();await run.close();}
}

test('a public checkpoint reload restores the sole surviving retreat of a crop wave',async t=>{
 const original=seed712Wave();
 const options={chunkKeys:waveChunks,nativeWorkerLifecycle:true,drawCropCohort:true};
 const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
 const run=await nativeProductionAuthority(original,{...options,qualifyAnimalCrop:true});
 let disk,actor,source;
 try{
  // An advance can publish after just one 50 ms step. Keep the 160 s budget.
  for(let i=0;i<3200;i++){
   const publication=await withDraw(run,run.command(step));
   const live=JSON.parse(publication.snapshot).raid?.animals.filter(animal=>animal.status!=='gone')??[];
   await run.present();
   if(live.length!==1||live[0].status!=='retreating')continue;
   actor=live[0];
   source=run.records.findLast(row=>row.committed&&row.acquiredReference?.purpose==='retreat'&&
    'animal-'+row.acquiredReference.actorId===actor.id)?.acquiredReference;
   if(!source)continue;
   const save=createWorkerSaveCoordinator({runtime:{submit:command=>withDraw(run,run.command(command))},
    repository:{async save(state){disk=serialize(state);}},slotId:original.slotId,checkpointPolicy:{nativeAuthority:true}});
   assert.equal((await save.request()).saved,true,'The wave must stay saveable with one animal left');
   break;
  }
  assert(disk&&source,'Expected a real final retreat before RaidEnded');
  assert.deepEqual(run.faults,[]);
 }finally{await run.close();}
 const saved=deserialize(disk),{actors,at}=saved.workerNativeAuthorityCheckpoint.cropWave;
 assert.deepEqual(actors,[{id:actor.id,mode:'retreat'}]);
 const native=savedNativeAuthorityOptions(disk);
 const wrong=structuredClone(saved);
 wrong.workerNativeAuthorityCheckpoint.cropWave.actors[0].id=original.raid.animals.find(a=>a.id!==actor.id).id;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(wrong)),/another source/);
 const resumed=await nativeProductionAuthority(saved,{...options,...native,attach:false});
 try{
  let baseline;
  const send=resumed.controlPort.postMessage;
  resumed.controlPort.postMessage=message=>{if(message.type==='IntentBaseline')baseline=message;send(message);};
  await resumed.attach();
  assert.equal(baseline.pendingAnimalCrop,undefined);
  assert.equal(baseline.pendingAnimalCropCohort.version,2);
  assert.equal(baseline.pendingAnimalCropCohort.at,at);
  assert.deepEqual(baseline.pendingAnimalCropCohort.requests.map(q=>['animal-'+q.actorId,q.purpose]),[[actor.id,'retreat']]);
  await untilProduction(resumed,()=>resumed.records.some(row=>row.committed));
  const restored=resumed.records.find(row=>row.committed);
  const ref=restored.acquiredReference;
  assert.equal(ref.purpose,'retreat');
  assert.equal(ref.worldBoundary.effectiveTime,at);
  assert.deepEqual([ref.actorId,ref.x,ref.z,ref.yaw,ref.phase,ref.targetX,ref.targetZ],
   [source.actorId,actor.x,actor.z,actor.heading,actor.motionPhase,source.targetX,source.targetZ]);
  assert.equal((await withDraw(resumed,restored.packet.presented)).nativeSubmission.assignment,restored.cropBinding.assignmentSequence);
  const gone=[],events=[];
  let state=saved;
  for(let i=0;i<800&&state.raid;i++){
   const publication=await withDraw(resumed,resumed.command(step),{publish:false});
   state=JSON.parse(publication.snapshot);
   gone.push(...publication.presentationJournal.filter(event=>event.kind==='animalGone'));
   events.push(...publication.events);
   await resumed.present();
  }
  assert.equal(state.raid,null);
  assert.deepEqual(gone.map(row=>row.actorId),[actor.id]);
  assert.deepEqual(events.filter(row=>['AnimalLogicalHit','AnimalLogicalMiss','RaidEnded'].includes(row.type)).map(row=>row.type),['RaidEnded']);
  await withDraw(resumed,resumed.drawCropCohort());
  assert.deepEqual(resumed.host.inspect().nativeRouteFrame.bindings,[]);
  assert.deepEqual(resumed.faults,[]);
  assert.deepEqual(resumed.errors,[]);
  t.diagnostic(JSON.stringify({actor:actor.id,at,end:state.elapsed,route:ref.worldBoundary.ticket}));
 }finally{await resumed.close();}
});

test('a peer strike that ends during the mutation opportunity invalidates the uncommitted crop packet',async()=>{
 const run=await nativeProductionAuthority(seed712Wave(),{chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true});
 const send=run.controlPort.postMessage;
 let held=null,watched=null,quiesced=false;
 run.controlPort.postMessage=message=>{
  if(!watched&&message.type==='IntentMutationOpportunity'){
   const proposal=run.records.findLast(row=>row.resources.worldBoundary.ticket===message.preparedWorldBoundary?.ticket),
     active=run.host.inspect().nativeRouteFrame?.bindings??[],
     peer=proposal?.kind==='animal-crop-strike'&&run.records.findLast(row=>row.kind==='animal-crop-strike'&&row.committed&&
       row.acquiredReference.actorId!==proposal.resources.reference.actorId&&
       row.acquiredReference.endTime>proposal.resources.worldBoundary.effectiveTime&&
       active.some(binding=>binding.nativeAnimalCrop?.actorId===row.acquiredReference.actorId&&binding.nativeAnimalCrop.kind===27));
   if(peer){held=message;watched={proposal,peer};return;}
  }
  if(watched&&message.type==='IntentMutationQuiesce'&&message.preparedWorldBoundary.ticket===held.preparedWorldBoundary.ticket)quiesced=true;
  send(message);
 };
 const step=()=>withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
 try{
  for(let i=0;i<1200&&!watched;i++){await step();await run.present();}
  assert(watched,'Expected another Strike27 to prepare while a peer was drawing');
  const {proposal,peer}=watched;
  assert(!proposal.committed&&!proposal.aborted);
  const events=[];
  for(let i=0;i<70&&!events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId==='attack-'+peer.cropBinding.attackId);i++)
   events.push(...(await step()).events);
  assert(events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId==='attack-'+peer.cropBinding.attackId));
  assert(run.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeAnimalCrop?.actorId===peer.acquiredReference.actorId&&row.nativeAnimalCrop.kind===27));
  send(held);
  await untilProduction(run,()=>proposal.aborted||run.faults.length);
  assert.equal(quiesced,false,'A stale packet must not request a physical hold');
  assert(proposal.aborted&&!proposal.committed);
  const old=proposal.resources.reference;
  const replacement=()=>run.records.find(row=>row.committed&&row.kind==='animal-crop-strike'&&
   row.acquiredReference.actorId===old.actorId&&row.acquiredReference.requestSequence===old.requestSequence);
  for(let i=0;i<320&&!replacement();i++){await step();await run.present();}
  assert(replacement(),'The original strike request should acquire a fresh packet');
  assert.equal(replacement().acquiredReference.bodyId,old.bodyId);
  assert(replacement().acquiredReference.worldBoundary.ticket>old.worldBoundary.ticket);
  assert.equal((await withDraw(run,replacement().packet.presented)).nativeSubmission.assignment,replacement().cropBinding.assignmentSequence);
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
 }finally{await run.close();}
});

test('the saved Sabana wave presents concurrent routes and finishes all eight animals', async t => {
  const state=seed712Wave();
  const run=await nativeProductionAuthority(state,{chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true});
  const hits=[],gone=[],ends=[],checkpointCuts=new Map();
  let peak=0,sim=state,frame=null,presentationFault;
  function draw(){
    if(frame||run.client.inspect().pendingFrame||run.authority.nativeIntentProductionStatus().active||!run.records.some(record=>record.committed))return;
    frame=run.drawCropCohort().catch(error=>{if(error.code!=='remote-frame-native-route-obsolete')presentationFault=error;})
      .finally(()=>{frame=null;});
  }
  try{
    await untilProduction(run,()=>run.records.some(record=>record.committed));
    const strikeOf=hit=>run.records.find(record=>record.cropBinding?.attackId===Number(hit.attackId.slice(7)));
    const successor=hit=>{
      const strike=strikeOf(hit)?.cropBinding.reference;
      return strike&&run.records.find(record=>{
        const q=record.cropBinding?.reference;
        return q?.kind===26&&q.actorId===strike.actorId&&!q.purpose&&q.targetId!==strike.targetId&&q.worldBoundary.effectiveTime>=hit.simulationTime;
      });
    };
    // A cut after step one need not consume both steps requested below.
    for(let i=0;i<2800&&sim.raid&&sim.elapsed-state.elapsed<140;i++){
      // Keep each ordinary publication paired with its Draw receipt. Native
      // proposals can still prepare and revalidate while Game advances.
      await withDraw(run,frame);
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
      sim=JSON.parse(result.snapshot);
      hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'||e.type==='AnimalLogicalMiss'));
      ends.push(...result.events.filter(e=>e.type==='RaidEnded'));
      gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone'));
      const animals=sim.raid?.animals??[];
      const striking=animals.find(animal=>animal.status==='attacking'&&animal.attackRemaining>0);
      const travelling=animals.some(animal=>animal.status==='walking'&&animal.targetId);
      const leaving=animals.find(animal=>animal.status==='retreating'&&run.records.some(({cropBinding})=>
        cropBinding?.reference.actorId===Number(animal.id.slice(7))&&cropBinding.reference.purpose==='retreat'&&
        sim.elapsed<cropBinding.reference.endTime));
      const cut=striking&&travelling?(leaving?'strike-route-retreat':'strike-route'):null;
      if(cut&&!checkpointCuts.has(cut)){
        await assertHeldWaveSource(t,run,cut);
        let checkpoint,persisted;
        const save=createWorkerSaveCoordinator({
          runtime:{async submit(command){checkpoint=await withDraw(run,run.command(command));return checkpoint;}},
          repository:{async save(value){persisted=serialize(value);}},slotId:state.slotId,checkpointPolicy:{nativeAuthority:true}
        });
        const gate=await save.request();
        assert.equal(gate.saved,true);
        assert(persisted,'the worker save coordinator must store the same checkpoint as a public save');
        assert.equal(checkpoint.nativeAuthorityCheckpoint.workerLifecycle,1);
        assert.throws(()=>prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:false},savedAt:0}),
          /requires a native checkpoint policy/);
        const forged=structuredClone(checkpoint);
        forged.nativeAuthorityCheckpoint.cropWave.actors.find(actor=>actor.mode==='strike').attackId++;
        assert.throws(()=>prepareWorkerCheckpoint(forged,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0}),/another source/);
        assert(checkpoint.liveSnapshot,'a cohort checkpoint needs its native corridors and a separate live projection');
        const disk=JSON.parse(checkpoint.snapshot),live=JSON.parse(checkpoint.liveSnapshot);
        assert.deepEqual(disk.raid.reservations,live.raid.reservations);
        assert.equal(disk.rng,live.rng);
        assert.equal(disk.elapsed,live.elapsed);
        assert.deepEqual(disk.raid.animals.map(({path,...animal})=>animal),live.raid.animals.map(({path,...animal})=>animal));
        assert.deepEqual(disk.raid.animals.find(animal=>animal.id===striking.id),live.raid.animals.find(animal=>animal.id===striking.id));
        if(leaving){
          assert.equal(live.raid.animals.find(animal=>animal.id===leaving.id).path,null);
          const goal=leaving.exit??leaving.spawn;
          assert.deepEqual(disk.raid.animals.find(animal=>animal.id===leaving.id).path.at(-1),{x:Math.fround(goal.x),z:Math.fround(goal.z)});
        }
        assertColdWaveDeclarations(deserialize(checkpoint.snapshot));
        checkpointCuts.set(cut,persisted);
      }
      await run.present();
      draw();
      peak=Math.max(peak,run.host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeAnimalCrop).length);
      if(run.faults.length){
        const {activeSequence,pendingSequence,nativeRouteFrame,presentationOpportunities,nativeMutationHold,errors}=run.host.inspect();
        assert.fail(JSON.stringify({faults:run.faults,elapsed:sim.elapsed,production:run.authority.nativeIntentProductionStatus(),
          records:run.records.slice(-10).map(({kind,resources,committed,aborted,packet})=>[kind,resources.reference.actorId,resources.worldBoundary.ticket,committed,aborted,packet?.sequence]),
          activeSequence,pendingSequence,nativeRouteFrame,nativeMutationHold,errors,presentationOpportunities:presentationOpportunities?.slice(-5)}));
      }
      if(presentationFault)throw presentationFault;
    }
    assert(sim.raid===null,JSON.stringify({elapsed:sim.elapsed,hits:hits.length,peak,animals:sim.raid?.animals.map(a=>[a.id,a.status,a.hitsRemaining,a.targetId])}));
    const hit=hits.find(successor);
    assert(hit,JSON.stringify({elapsed:sim.elapsed,hits:hits.length,peak,production:run.authority.nativeIntentProductionStatus()}));
    const next=successor(hit),actorId=next.resources.reference.actorId;
    const strike=strikeOf(hit);
    assert.equal(strike.resources.reference.actorId,actorId);
    assert.equal(strike.resources.reference.bodyId,next.resources.reference.bodyId);
    assert.notEqual(strike.resources.reference.targetId,next.resources.reference.targetId);
    assert(peak>=4);
    assert.equal(hits.length,24);
    assert(hits.every(hit=>hit.type==='AnimalLogicalHit'));
    assert.equal(new Set(hits.map(hit=>hit.attackId)).size,hits.length);
    assert.equal(sim.plants.find(p=>p.id===hit.targetId).alive,false);
    assert.equal(sim.plants.filter(p=>p.alive).length,93);
    assert.deepEqual(gone.map(row=>row.actorId).sort(),state.raid.animals.map(actor=>actor.id).sort());
    assert.equal(ends.length,1);
    assert.deepEqual([...checkpointCuts.keys()].sort(),['strike-route','strike-route-retreat']);
    const bodies=new Map(),receipts=run.records.filter(record=>record.committed);
    for(const record of receipts){
      const {reference,assignmentSequence}=record.cropBinding;
      if(!bodies.has(reference.actorId))bodies.set(reference.actorId,reference.bodyId);
      assert.equal(reference.bodyId,bodies.get(reference.actorId));
      const {nativeSubmission}=await withDraw(run,record.packet.presented);
      assert.equal(nativeSubmission.assignment,assignmentSequence);
      assert.equal(nativeSubmission.elapsed,reference.worldBoundary.effectiveTime);
    }
    assert.equal(new Set(bodies.values()).size,8);
    assert.equal(receipts.length,56);
    await withDraw(run,frame);
    const absence=await withDraw(run,run.drawCropCohort());
    assert.equal(run.host.inspect().nativeRouteFrame.sequence,absence.sequence);
    assert.equal(run.host.inspect().nativeRouteFrame.bindings.length,0);
    assert.deepEqual(run.host.inspect().errors,[]);
    t.diagnostic(JSON.stringify({peak,elapsed:sim.elapsed,actorId,attackId:hit.attackId,nextTarget:next.resources.reference.targetId,
      hits:hits.length,gone:gone.length,admissions:receipts.length,absence:absence.sequence}));
  }finally{await run.close();await frame;}
  for(const [cut,snapshot] of checkpointCuts)await assertColdWaveHandoff(t,cut,snapshot);
});

async function assertHeldWaveSource(t,run,cut){
  assert.equal(run.authority.captureHeldCropWave({}),null);
  const hold=await withDraw(run,run.authority.quiesceNativeIntentProduction());
  try{
    const frozen=run.snapshot();
    assert.equal(run.authority.captureHeldCropWave({}),null);
    const source=run.authority.captureHeldCropWave(hold);
    assert(source,`The native world lost a member at ${cut} (${frozen.elapsed})`);
    assert.deepEqual(run.authority.captureHeldCropWave(hold),source);
    assert.equal(source.raidId,frozen.raid.id);
    assert.equal(source.at,frozen.elapsed);
    const members=source.members.map(row=>row.execution);
    assert.equal(members.filter(row=>row.binding.reference.kind===27).length,1);
    assert(members.some(row=>row.binding.reference.kind===26));
    const live=frozen.raid.animals.filter(animal=>animal.status!=='gone');
    const finished=source.finished.map(({proof})=>proof.reference);
    assert.equal(members.length+source.pending.length+finished.length,live.length);
    assert.equal(new Set([...members,...source.pending,...finished].map(row=>row.bodyId)).size,live.length);
    for(const member of source.members){
      const {resources,execution}=member,{binding,actorId,bodyId}=execution,ref=binding.reference;
      const original=run.records.filter(row=>row.committed).findLast(row=>row.cropBinding?.reference.actorId===actorId).cropBinding;
      assert.equal(binding.assignmentSequence,original.assignmentSequence);
      assert.deepEqual(ref,original.reference);
      assert.deepEqual(binding.preparedReference,original.preparedReference);
      assert.equal(bodyId,ref.bodyId);
      const animal=live.find(row=>row.id===`animal-${actorId}`);
      assert.deepEqual([execution.x,execution.z,execution.phase,execution.yaw],[animal.x,animal.z,animal.motionPhase,animal.heading]);
      assert.equal(execution.executedThrough,frozen.elapsed);
      assert.deepEqual(resources.worldBoundary,ref.worldBoundary);
      if(ref.kind===26){
        assert.deepEqual(resources.presentation.worldBoundary,source.worldBoundary);
        assert(resources.presentation.rows.length>=16);
      }else assert.equal(execution.attackRemaining,animal.attackRemaining);
    }
    for(const request of [...source.pending,...finished]){
      const animal=live.find(row=>row.id===`animal-${request.actorId}`);
      assert.deepEqual([request.x,request.z,request.phase,request.yaw],[animal.x,animal.z,animal.motionPhase,animal.heading]);
    }
    t.diagnostic(JSON.stringify({cut,heldAt:source.at,world:source.worldBoundary.ticket,
      members:members.map(row=>[row.actorId,row.bodyId,row.binding.reference.kind,row.binding.reference.worldBoundary.ticket,row.arrived]),
      pending:source.pending.map(row=>[row.actorId,row.bodyId,row.requestSequence]),finished:finished.map(row=>row.actorId)}));
  }finally{run.authority.resumeNativeIntentProduction(hold);}
  assert.equal(run.authority.captureHeldCropWave(hold),null);
}

for(const order of ['idle','claim first','retire first'])test('terminal loss cancels an outstanding crop preparation and preserves its native request: '+order,async()=>{
  const channel=new MessageChannel();
  let draw;
  let interrupted,aborted=false;
  const run=await nativeProductionAuthority(seed712Wave(),{
    chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true,
    onReady(record,{signal}){
      if(interrupted||record.kind!=='animal-crop-route'||run.records.filter(row=>row.committed).length<5)return;
      interrupted=record;
      return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{
        aborted=true;
        reject(new DOMException('Native preparation interrupted','AbortError'));
      },{once:true}));
    }
  });
  try{
    await untilProduction(run,()=>run.records.some(row=>row.committed));
    for(let i=0;i<410&&!interrupted;i++){
      await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
      await run.present();
    }
    assert(interrupted,'Expected READY held before delivery to the authority');
    const before=run.snapshot(),reference=interrupted.resources.reference;
    assert.equal(before.pauses.length,0);
    assert.equal(run.authority.nativeIntentProductionStatus().active.actorId,'animal-'+reference.actorId);
    assert.equal(interrupted.committed,false);
    const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false,captureClockSegments:true};
    const pending=order==='idle'?null:run.dispatch(step);
    if(pending)assert(pending instanceof Promise);
    const claim=()=>run.authority.quiesceNativeIntentProduction({forLostDraw:true,...(pending?{lossHoldId:30}:{})});
    const holding=order==='retire first'?null:claim();
    run.gpu.device.destroy();
    run.retireResourceEndpoint();
    if(!holding)await untilProduction(run,()=>!run.authority.nativeIntentProductionStatus().active,{publish:false});
    const [hold,cut]=await Promise.all([holding??claim(),pending]);
    if(pending){
      assert.equal(cut.elapsed,before.elapsed);
      assert.equal(cut.stepsExecuted,0);
      assert.equal(cut.cropWaveRecoveryCut.holdId,30);
      assert.equal(cut.cropWaveRecoveryCut.remainingSeconds,.05);
      assert.equal(cut.cropWaveRecoveryCut.pendingAt,before.elapsed);
      assert.deepEqual(cut.clockSegments.segments,[]);
      assert.throws(()=>run.authority.resumeNativeIntentProduction(hold),/Replacement/);
    }
    assert(aborted,'The old resource callback never completed successfully');
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route.cropWave,before.raid.id);
    const source=run.authority.captureHeldCropWave(hold);
    const request=source.pending.find(row=>row.actorId===reference.actorId);
    assert(!source.members.some(row=>row.execution.actorId===reference.actorId));
    for(const key of ['bodyId','requestSequence','x','z','phase','yaw'])assert.equal(request[key],reference[key]);
    assert(source.worldBoundary.ticket<reference.worldBoundary.ticket);
    assert.equal(source.at,before.elapsed);
    assert.equal(interrupted.committed,false);
    if(pending){
      assert.deepEqual(cut.cropWaveRecoveryCut.worldBoundary,source.worldBoundary);
      draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
        {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
      const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
      const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
      assert.equal(witness.elapsed,before.elapsed);
      // Direct dispatch exposes the same partial batch that the Worker requeues.
      const first=await withDraw(run,run.dispatch(step));
      assert.equal(first.stepsExecuted,1);
      assert.deepEqual(first.motionDemand,{actorId:'animal-5067',requestSequence:31,at:first.elapsed});
      assert(Math.abs(first.elapsed-before.elapsed-.05)<1e-8);
      const after=await withDraw(run,run.dispatch({...step,steps:step.steps-first.stepsExecuted}));
      assert.equal(after.stepsExecuted,1);
      assert.equal(after.motionDemand,undefined);
      assert(Math.abs(after.elapsed-before.elapsed-.1)<1e-8);
    }
    assert.deepEqual(run.faults,[]);
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
});

for(const replaceDraw of [true,false])test(replaceDraw?
  'all departing bodies keep their exact pending exits across replacement before the first retreat grant':
  'all departing bodies retry the expired preparation once without replacing Draw',async()=>{
  const events=[];
  const disk=gunzipSync(read('tests/fixtures/gran-rio712-pressure-center-strike.json.gz')).toString();
  const channel=new MessageChannel();
  let draw,interrupted,aborted=false;
  const run=await nativeProductionAuthority(deserialize(disk),{
    ...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true,
    onReady(record,{signal}){
      if(interrupted||record.kind!=='animal-crop-route'||record.resources.reference.purpose!=='retreat')return;
      interrupted=record;
      return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{
        aborted=true;
        reject(new DOMException('Native preparation interrupted','AbortError'));
      },{once:true}));
    }
  });
  try{
    await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===3);
    const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false,captureClockSegments:true};
    let pending;
    for(let i=0;i<500&&!pending;i++){
      const cmd=run.dispatch(step);
      if(cmd instanceof Promise){
        let done=false;
        cmd.finally(()=>done=true).catch(()=>{});
        await untilProduction(run,()=>done||!!interrupted,{publish:false});
        if(!done){pending=cmd;break;}
      }
      const result=await cmd;
      events.push(...result.events);
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      await run.present();
      if(interrupted)pending=run.dispatch(step);
    }
    assert(pending instanceof Promise);
    assert.equal(interrupted.resources.reference.actorId,23);
    if(!replaceDraw){
      // Keep presenting on the same endpoint while the actual preparation expires.
      let settled=false;
      pending.finally(()=>settled=true).catch(()=>{});
      for(let i=0;i<2000&&!settled;i++){
        await run.present();
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert(settled);
      const outcome=await pending;
      assert(aborted);
      assert.equal(outcome.stepsExecuted,1);
      assert(Math.abs(outcome.elapsed-466.85)<1e-8);
      events.push(...outcome.events);
      for(let i=0;i<600;i++){
        await run.present();
        const result=await withDraw(run,run.dispatch(step));
        events.push(...result.events);
        for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
        if(result.events.some(e=>e.type==='RaidEnded'))break;
      }
      const attempts=run.records.filter(r=>r.kind===interrupted.kind&&r.resources.reference.actorId===23&&
        r.resources.reference.requestSequence===interrupted.resources.reference.requestSequence);
      assert.deepEqual(attempts.map(r=>r.committed),[false,true]);
      assert.deepEqual(events.filter(e=>e.type==='AnimalRetreating').map(e=>e.targetId).sort(),['animal-22','animal-23','animal-24']);
      assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
      assert.deepEqual(run.faults,[]);
      return;
    }
    const holding=run.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
    run.gpu.device.destroy();
    run.retireResourceEndpoint();
    const [hold,cut]=await Promise.all([holding,pending]);
    assert(aborted);
    assert.equal(cut.stepsExecuted,0);
    assert.equal(cut.cropWaveRecoveryCut.remainingSeconds,.05);
    assert(Math.abs(cut.elapsed-466.8)<1e-8);
    await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    const route=await run.authority.terminalWorkerRoute();
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:source}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    assert.equal(source.members.length,0);
    const wave=source.cropWave;
    assert.equal(wave.stationary,true);
    assert.deepEqual(wave.pending.map(row=>row.actorId),[22,23,24]);
    assert(wave.pending.every(row=>row.purpose==='retreat'));
    for(const requests of [wave.pending.slice(1),wave.pending.map((row,i)=>i?row:{...row,targetX:row.targetX+1})])
      assert.equal(matchesStationaryCropWaveRecovery({...wave,pending:requests},wave,source.worldBoundary),false);
    await submitRecoveredWave(run,draw,hold,route,source);
    const result=await withDraw(run,run.dispatch(step));
    assert.equal(result.stepsExecuted,1);
    assert(Math.abs(result.elapsed-cut.elapsed-.05)<1e-8);
    assert.deepEqual(run.faults,[]);
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
});

async function submitRecoveredWave(run,draw,hold,route,recovered,{omitActor}={}){
  const {members,cropWave,worldBoundary}=recovered;
  const cropGroups=members.map(({execution:{binding}})=>{
    const ref=binding.reference,epoch=ref.worldBoundary.effectiveTime;
    const buffer=draw.client.device.createBuffer({size:16,usage:72});
    draw.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
    draw.client.registerClockBinding(buffer,{byteOffset:0,epoch,semantic:'relative',nativeAnimalCrop:ref,
      resourceEnd:ref.kind===26?nativeClockResourceEnd(epoch,ref.endTime):ref.endTime});
    return {ref,group:draw.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]})};
  });
  async function presentFrame(groups,proof,finished){
    const pending=draw.frame(3,{nativeWorldBoundary:worldBoundary,
      ...(proof?{recoveredStationaryCropWave:proof}:{}),
      ...(finished?{recoveredFinishedCropBodies:finished}:{}),
      clock:{...run.clock,elapsed:cropWave.at,safeUntil:cropWave.at,paused:true,segments:[]}},groups.map(row=>row.group));
    pending.catch(()=>{});
    await flush();await draw.host.idle();draw.host.present();await pending;
  }
  const stationary=cropWave.unacquired||cropWave.stationary||cropWave.pending.length||cropWave.waiting?cropWave:null;
  const finished=recoveredCropWaveFinishedBodies(cropWave);
  if(cropGroups.length&&stationary){
    // Acquired clocks are correct in every packet. None can stand in for
    // the pose of a peer that is still awaiting a movement grant.
    const rejected=[undefined];
    for(const rows of [wave=>wave.pending,wave=>wave.waiting?.bodies]){
      const forged=structuredClone(stationary),[body]=rows(forged)??[];
      if(body){body.x+=1;rejected.push(forged);}
    }
    for(const proof of rejected){
      await assert.rejects(presentFrame(cropGroups,proof,finished),/Replacement requires its bound worker clock/);
      await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
    }
  }
  await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  if(finished){
    const forged=finished.map(row=>({...row,bodyId:row.bodyId+1}));
    for(const proof of [undefined,forged]){
      await assert.rejects(presentFrame(cropGroups,stationary,proof),/Replacement requires its bound worker clock/);
      await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
    }
  }
  await presentFrame(cropGroups,stationary,finished);
  const witness=await run.authority.checkHeldDraw(30,hold,route);
  assert.equal(witness.cropWaveId,cropWave.raidId);
  assert.equal(witness.elapsed,cropWave.at);
  assert.equal(witness.members.length,members.length);
  if(stationary)assert.deepEqual(witness.stationaryCropWave,stationary);
  assert.deepEqual(witness.finishedCropBodies,finished);
  const pick=captureNativeRoutePickFrame(draw.host.inspect());
  for(const row of witness.members)assert.equal(pick.getAnimalCropAge(row.nativeAnimalCrop),row.relativeTime);
  if(finished){
    await presentFrame(cropGroups,stationary);
    await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  }
  if(stationary||cropGroups.length){
    await presentFrame(omitActor===undefined?cropGroups.slice(1):cropGroups.filter(({ref})=>ref.actorId!==omitActor),null,finished);
    await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  }
  await presentFrame(cropGroups,stationary,finished);
  await run.authority.checkHeldDraw(30,hold,route);
  await run.attachRecoveredResources(draw,{cropGroups});
  assert(run.authority.resumeNativeIntentProduction(hold));
  return witness;
}

for(const [description,fixture,centers] of [
 ['gate strike alongside the wall members','gran-rio712-pressure-gate-strike',false],
 ['center strike alongside approaches to both centers','savanna712-pressure-centers',true]
])test('a replacement must present the acquired '+description+' before resuming the wave',async()=>{
  const disk=gunzipSync(read('tests/fixtures/'+fixture+'.json.gz')).toString();
  const state=deserialize(disk),at=state.elapsed;
  const owner=state.raid.animals.find(a=>centers?a.status==='attacking':state.structures.some(s=>s.gate&&s.id===a.targetId));
  assert.equal(owner.status,'attacking');
  const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true});
  let draw,channel;
  try{
    const acquired=state.workerNativeAuthorityCheckpoint.cropWave.acquired;
    await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===acquired.length);
    const refs=run.records.filter(r=>r.committed&&r.cropBinding).map(r=>r.cropBinding.reference);
    assert.deepEqual(refs.map(r=>'animal-'+r.actorId),acquired);
    const leaf=refs.find(r=>'animal-'+r.actorId===owner.id);
    assert.equal(leaf.kind,27);
    assert.equal(leaf.purpose,centers?'center':'gate');
    if(centers){
      assert.deepEqual(new Set(refs.filter(r=>r.kind===26).map(r=>'structure-'+r.targetId)),new Set(state.structures.map(s=>s.id)));
    }else assert(refs.some(r=>r.purpose==='wall'));
    // Lose the device after submission, not between commit and presentation.
    await withDraw(run,run.records.findLast(r=>r.committed&&r.cropBinding).packet.presented,{publish:false});
    const holding=run.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
    run.gpu.device.destroy();
    run.retireResourceEndpoint();
    const hold=await holding;
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    channel=new MessageChannel();
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},{intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    assert.equal(recovered.members.length,refs.length);
    const witness=await submitRecoveredWave(run,draw,hold,route,recovered,{omitActor:leaf.actorId});
    assert.equal(witness.elapsed,at);
    const hits=[],ends=[];
    for(let i=0;i<500&&!ends.length;i++){
      const result=await withDraw(run,run.dispatch({kind:'advance',seconds:.1,steps:8,nightFastForward:false}),{publish:false});
      for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
      hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'));
      ends.push(...result.events.filter(e=>e.type==='RaidEnded'));
      await run.present();
    }
    assert.equal(ends.length,1);
    assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
    assert.equal(hits.length,state.raid.animals.reduce((sum,a)=>sum+a.hitsRemaining,0));
    const impact=hits.find(e=>e.attackId===owner.attackId);
    assert.equal(impact.targetId,owner.targetId);
    assert(Math.abs(impact.simulationTime-at-owner.attackRemaining)<.100001);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
  }finally{
    if(draw){draw.client.dispose();await draw.host.dispose();}
    channel?.port1.close();channel?.port2.close();await run.close();
  }
});

for(const failAgain of [false,true])test(`a live wave retries its timed out first route once (${failAgain?'second timeout':'successful retry'})`,async()=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  const deliveries=[];
  let first,second,finishAbort,finishFailure;
  const cancellation=new Promise(resolve=>{finishAbort=resolve;}),failure=new Promise(resolve=>{finishFailure=resolve;});
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,
    drawCropCohort:true,onNativeIntentControlError:finishFailure,onReady(record,{signal}){
      if(!first){
        first=record;
        signal.addEventListener('abort',finishAbort,{once:true});
      }else if(failAgain&&!second)second=record;
      else return;
      return new Promise(resolve=>{deliveries.push(resolve);});
    }});
  async function advance(){
    const result=await withDraw(run,run.command({kind:'advance',seconds:.10,steps:2,nightFastForward:false}));
    for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    return result;
  }
  try{
    await advance();
    const start=await advance();
    if(!JSON.parse(start.snapshot).raid)await advance();
    await untilProduction(run,()=>first);
    const before=run.snapshot(),ref=first.resources.reference;
    const byId=game=>game.raid.animals.find(animal=>animal.id==='animal-'+ref.actorId);
    const pose=animal=>[animal.x,animal.z,animal.heading,animal.motionPhase,animal.hitsRemaining];
    await Promise.race([cancellation,new Promise((_,reject)=>{
      setTimeout(()=>reject(Error('Original READY was never cancelled')),12000).unref();
    })]);
    assert.equal(first.committed,false);
    deliveries[0]();
    if(failAgain){
      const error=await Promise.race([failure,new Promise((_,reject)=>{
        setTimeout(()=>reject(Error('Second timeout did not fail')),12000).unref();
      })]);
      assert.match(String(error),/Native resource preparation timed out/);
      assert.equal(run.records.length,2);
      for(const key of ['requestSequence','actorId','bodyId','x','z','yaw','phase'])
        assert.equal(second.resources.reference[key],ref[key]);
      assert.equal(second.committed,false);
      assert.equal(run.authority.nativeIntentProductionStatus().phase,'failed');
      assert.throws(()=>run.snapshot(),/Native intent production failed/);
      assert.equal(run.host.inspect().nativeRouteFrame?.bindings.length??0,0);
      return;
    }
    await untilProduction(run,()=>run.records.some(row=>row!==first&&row.committed));
    const retry=run.records.find(row=>row!==first&&row.committed);
    assert.equal(retry.resources.reference.actorId,ref.actorId);
    assert.equal(retry.resources.reference.bodyId,ref.bodyId);
    assert.equal(retry.resources.reference.requestSequence,ref.requestSequence);
    assert(retry.resources.worldBoundary.ticket>first.resources.worldBoundary.ticket);
    assert.equal(first.committed,false);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    assert.deepEqual(pose(byId(run.snapshot())),pose(byId(before)));
    const presented=await withDraw(run,retry.packet.presented);
    assert.equal(presented.nativeSubmission.elapsed,before.elapsed);
    assert.equal(presented.nativeSubmission.worldBoundary.ticket,retry.cropBinding.reference.worldBoundary.ticket);
  }finally{for(const deliver of deliveries)deliver();await run.close();}
});

test('terminal loss before the first READY recovers the live center wave without a world ticket',async t=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  let interrupted,retiredReady=false;
  const channel=new MessageChannel();
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,
    drawCropCohort:true,onReady(record,{signal}){
      if(interrupted)return;
      interrupted=record;
      return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{
        retiredReady=true;
        reject(new DOMException('Draw retired before the first acquisition','AbortError'));
      },{once:true}));
    }});
  async function advance(){
    const result=await withDraw(run,run.command({kind:'advance',seconds:.10,steps:2,nightFastForward:false}));
    for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    return result;
  }
  try{
    await advance();
    const start=await advance();
    if(!JSON.parse(start.snapshot).raid)await advance();
    await untilProduction(run,()=>interrupted);
    await advance();
    const frozen=run.snapshot(),old=interrupted.resources.reference;
    assert.equal(interrupted.committed,false);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled&&retiredReady);
    const route=await run.authority.terminalWorkerRoute();
    assert.deepEqual(route,{version:2,cropWave:frozen.raid.id,members:[]});
    const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    const {cropWave}=recovered;
    assert.equal(recovered.worldBoundary,null);
    assert.equal(cropWave.unacquired,true);
    assert.equal(cropWave.at,frozen.elapsed);
    assert.deepEqual(cropWave.finished,[]);
    assert.equal(cropWave.pending.length,5);
    assert.equal(cropWave.waiting.bodies.length,3);
    const bodies=[...cropWave.pending,...cropWave.waiting.bodies];
    assert.equal(new Set(bodies.map(({bodyId})=>bodyId)).size,8);
    for(const row of bodies){
      const animal=frozen.raid.animals.find(animal=>animal.id==='animal-'+row.actorId);
      assert.deepEqual([row.x,row.z,row.yaw,row.phase],[animal.x,animal.z,animal.heading??0,animal.motionPhase??0]);
    }
    for(const key of ['authorityEpoch','nativeSession','requestSequence','bodyId','x','z','yaw','phase'])
      assert.equal(cropWave.pending[0][key],old[key]??old.worldBoundary[key]);
    assert.throws(()=>copyNativeRecoveryGroup(recovered,old.worldBoundary),/Invalid held crop wave/);
    const foreign=structuredClone(recovered);foreign.cropWave.pending[1].nativeSession++;
    assert.throws(()=>copyNativeRecoveryGroup(foreign,null),/request differs/);
    const witness=await submitRecoveredWave(run,draw,hold,route,recovered);
    assert.deepEqual(witness.members,[]);
    assert.equal(witness.worldBoundary,null);
    let game=run.snapshot();
    const hits=[],departures=[];
    for(let i=0,start=game.elapsed;withinWaveBudget(game,start,i);i++){
      const result=await advance();game=JSON.parse(result.snapshot);
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert.equal(game.raid===null,true,JSON.stringify({elapsed:game.elapsed,hits:hits.length,
      production:run.authority.nativeIntentProductionStatus()}));
    assert.equal(hits.length,21);
    assert.equal(new Set(hits.map(hit=>hit.attackId)).size,21);
    assert.equal(new Set(departures.map(event=>event.actorId)).size,8);
    assert.equal(game.structures[0].hp,159);
    const record=run.records.find(row=>row.committed&&row.acquiredReference.requestSequence===old.requestSequence);
    const {nativeSubmission}=await withDraw(run,record.packet.presented);
    assert(record.acquiredReference.worldBoundary.ticket>old.worldBoundary.ticket);
    assert.equal(nativeSubmission.elapsed,record.acquiredReference.worldBoundary.effectiveTime);
    assert.equal(record.acquiredReference.bodyId,old.bodyId);
    assert.equal(interrupted.committed,false);
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(draw.errors,[]);
    assert.deepEqual(run.faults,[]);
    t.diagnostic(JSON.stringify({at:cropWave.at,pending:cropWave.pending.length,waiting:cropWave.waiting.bodies.length,
      first:record.acquiredReference.worldBoundary.ticket,aborted:old.worldBoundary.ticket,hits:hits.length,
      departures:departures.length,endedAt:game.elapsed,hp:game.structures[0].hp}));
  }finally{await run.close();channel.port1.close();channel.port2.close();}
});

test('terminal loss before the first READY of a later rhino preserves the acquired world and its pending crop',async t=>{
  const disk=gunzipSync(read('tests/fixtures/sabana712-d35-before-rhino-live-handoff.json.gz')).toString();
  const channel=new MessageChannel();
  const view={bounds:[-24,-96,204,108],eye:{x:83,z:-8},target:{x:83,z:0}};
  let interrupted,aborted=false,draw;
  const run=await nativeProductionAuthority(deserialize(disk),{...savedNativeAuthorityOptions(disk),
    emptyBeastPhysics:true,drawCropCohort:true,onReady(record,{signal}){
      if(interrupted||record.resources?.reference?.actorId!==5393)return;
      interrupted=record;
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>{
        aborted=true;reject(new DOMException('Original Draw lost with READY held','AbortError'));
      },{once:true}));
    }});
  const advance=()=>withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
  try{
    await untilProduction(run,()=>run.records[0]?.committed,{publish:false});
    const prior=run.records[0].acquiredReference;
    await withDraw(run,run.records[0].packet.presented,{publish:false});
    await withDraw(run,run.command({kind:'setNavigationView',view}),{publish:false});
    let birth,departure,elapsed;
    for(let i=0;i<100&&!interrupted;i++){
      const result=await advance();
      elapsed=result.elapsed;
      birth??=result.events.find(event=>event.type==='RaidWaveSpawned');
      const gone=result.presentationJournal.find(row=>row.kind==='animalGone');
      if(gone){departure=gone;await withDraw(run,run.drawCropCohort(),{publish:false});}
      await run.present();
      // Wait at the reported birth even if READY arrives after present().
      if(birth&&!interrupted)await untilProduction(run,()=>interrupted,{publish:false});
    }
    assert(birth&&departure&&interrupted);
    assert.equal(departure.actorId,'animal-'+prior.actorId);
    assert(departure.at<=birth.simulationTime);
    assert.equal(interrupted.committed,false);
    const old=interrupted.resources.reference,bornAt=birth.simulationTime,worldBoundary=prior.worldBoundary;
    assert.notEqual(old.bodyId,prior.bodyId);
    assert(old.worldBoundary.ticket>worldBoundary.ticket);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
    assert(retired.terminal&&retired.callbacksSettled&&aborted);
    const route=await run.authority.terminalWorkerRoute();
    assert.deepEqual(route,{version:2,cropWave:birth.raidFacts.id,members:[],pendingBirthAt:bornAt});
    // The advance cuts at birth before waiting for this preparation.
    // Forging the held clock itself would send the valid proof to an absent consumer.
    assert.equal(elapsed,bornAt);
    const attach=proof=>run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,proof);
    await assert.rejects(attach({...route,pendingBirthAt:bornAt-.02}),/Expected current native recovery assignments/);
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await attach(route),{cropWave}=recovered;
    assert.deepEqual(recovered.worldBoundary,worldBoundary);
    assert.deepEqual(recovered.members,[]);
    assert.equal(cropWave.pendingBirthAt,bornAt);
    assert.equal(cropWave.unacquired,true);
    assert.equal(cropWave.at,elapsed);
    const [pending]=cropWave.pending;
    assert.equal(cropWave.pending.length,1);
    for(const field of ['actorId','bodyId','requestSequence','targetId','x','z','yaw','phase'])assert.equal(pending[field],old[field]);
    assert.throws(()=>copyNativeRecoveryGroup(recovered,old.worldBoundary),/Invalid held crop wave/);
    const submit=(proof,boundary=worldBoundary)=>draw.frame(3,{nativeWorldBoundary:boundary,recoveredStationaryCropWave:proof,
      clock:{...run.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}},[]);
    await assert.rejects(submit(cropWave,old.worldBoundary),/Native mutation invalidated the prepared frame/);
    const forged={...cropWave,pending:[{...pending,bodyId:prior.bodyId}]};
    await assert.rejects(submit(forged),/Replacement requires its bound worker clock/);
    assert.equal(draw.gpu.canvasSubmissions.length,0);
    const first=await submitRecoveredWave(run,draw,hold,route,recovered);
    const reacquired=()=>run.records.find(row=>row.committed&&row.acquiredReference?.actorId===old.actorId);
    await untilProduction(run,()=>!!reacquired(),{publish:false});
    const retry=reacquired();
    const {nativeSubmission}=await withDraw(run,retry.packet.presented,{publish:false});
    assert.equal(retry.acquiredReference.bodyId,old.bodyId);
    assert.equal(retry.acquiredReference.requestSequence,old.requestSequence);
    assert(retry.acquiredReference.worldBoundary.ticket>old.worldBoundary.ticket);
    assert.equal(nativeSubmission.elapsed,retry.acquiredReference.worldBoundary.effectiveTime);
    assert.equal(captureNativeRoutePickFrame(draw.host.inspect()).getAnimalCropAge(retry.cropBinding.preparedReference),0);
    const outcomes=[];
    for(let i=0;i<600&&!outcomes.length;i++){
      const result=await advance();
      outcomes.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      await run.present();
    }
    assert.equal(outcomes.length,1);
    assert.equal(outcomes[0].targetId,'plant-'+pending.targetId);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(run.errors,[]);
    t.diagnostic(JSON.stringify({bornAt,held:elapsed,body:pending.bodyId,priorWorld:worldBoundary.ticket,
      cancelled:old.worldBoundary.ticket,firstFrame:first.frameSequence,firstAge:0,
      retry:retry.acquiredReference.worldBoundary.ticket,hit:outcomes[0].attackId}));
  }finally{await run.close();}
});

for(const loss of [null,'before READY','during the pre-GO fence','after the pre-GO fence retires'])test(loss?
 `a live birth waiter recovers when the next terrain region loses Draw ${loss}`:
 'a live birth waiter recovers its first pending retreat after terrain commits',async t=>{
  const loseDuringTerrain=loss!==null;
  const disk=gunzipSync(read('tests/fixtures/sabana712-d35-before-rhino-live-handoff.json.gz')).toString();
  const initial=deserialize(disk),channel=new MessageChannel(),{port1,port2}=new MessageChannel();
  const session='waiting-rhino-terrain',epoch='waiting-rhino-cut',errors=[],terrainWorlds=[],births=[],departures=[];
  const producer=createTerrainPublication({port:port1,session,epoch,retainRevisions:true});
  let run,terrainDraw,held,aborted=false,holdTerrain=false,terrainReady,releaseTerrain,releaseFence;
  const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:initial.elapsed,
    retainRevisions:true,autoBootstrap:true,residency:{replace(){},remove(){}},validateRevision(){},
    onError:error=>errors.push(String(error)),prepareGraphicalBatch:()=>({valid:()=>true,commit:()=>true,abort(){}}),
    async prepareGraphicalProposal(messages,{signal,proposedWorldBoundary:boundary}){
      assert(messages.length>0);
      const {client,pipeline,group}=terrainDraw??run,at=boundary.effectiveTime;
      const clock={...run.clock,elapsed:at,safeUntil:at,paused:true,segments:[]};
      client.beginFrame({nativeWorldBoundary:boundary});
      const encoder=client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
        view:client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'
      }]});
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();client.device.queue.submit([encoder.finish()]);
      const packet=await client.prepareNativeWorldFrame({nativeWorldBoundary:boundary,clock},{signal});
      packet.presented.catch(()=>{});terrainWorlds.push(boundary);
      if(holdTerrain){
        terrainReady={boundary,packet,signal};
        await new Promise(resolve=>{releaseTerrain=resolve;});
      }
      return {canonicalPropsUnmasked:true,preparedWorldBoundary:packet.preparedWorldBoundary,
        valid:packet.valid,commit:()=>packet.commit(boundary),abort:packet.abort};
    }
  });
  const publish=async result=>{
    assert(producer.commit(result.sequence),producer.status().failure);
    await untilProduction(run,()=>receiver.ready(result.sequence),{publish:false});
    receiver.confirm(result.sequence,result.elapsed);
    return result;
  };
  const command=async value=>publish(await withDraw(run,run.command(value),{publish:false}));
  const advance=()=>command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  try{
    run=await nativeProductionAuthority(initial,{...savedNativeAuthorityOptions(disk),attach:false,emptyBeastPhysics:true,
      drawCropCohort:true,retainTerrainHistory:true,getTerrainManifest:producer.manifest,onTerrainChunk:producer.stage,
      prepareNativeTerrainResources:producer.prepareNativeWorldResources,onReady(record,{signal}){
        if(held||record.resources?.reference?.actorId!==5393||record.resources.reference.purpose!=='retreat')return;
        held=record;
        return new Promise((_,reject)=>signal.addEventListener('abort',()=>{
          aborted=true;reject(new DOMException('Loss with the first retreat READY held','AbortError'));
        },{once:true}));
      }});
    await publish({sequence:0,elapsed:initial.elapsed});await run.attach();await publish({sequence:1,elapsed:initial.elapsed});
    let origin,elapsed,presentation;
    for(let i=0;i<1200&&!held;i++){
      const result=await advance();elapsed=result.elapsed;
      births.push(...result.events.filter(event=>event.type==='RaidWaveSpawned'));
      const gone=result.presentationJournal.filter(row=>row.kind==='animalGone');departures.push(...gone);
      presentation=JSON.parse(result.snapshot);
      const animal=presentation.raid?.animals.find(row=>row.id==='animal-5393');
      if(animal?.status==='waiting')origin??=animal;
      if(gone.length)await withDraw(run,run.drawCropCohort(),{publish:false});
      for(const key of result.residency.missing)await command({kind:'addChunk',key});
      await run.present();
      if(loseDuringTerrain&&origin&&terrainWorlds.at(-1)?.effectiveTime>births[0]?.simulationTime)break;
    }
    if(loseDuringTerrain){
      const [birth]=births,world=terrainWorlds.at(-1),key='3,-3';
      const hasRegion=()=>producer.manifest().chunks.some(row=>row.cx===3&&row.cz===-3);
      assert(origin&&birth&&departures[0]?.at<=birth.simulationTime&&!held&&!hasRegion());
      assert(world.effectiveTime>birth.simulationTime);
      holdTerrain=true;
      const adding=run.command({kind:'addChunk',key,visualTerrain:true,visualRecoveryOnly:true});
      adding.catch(()=>{});
      await untilProduction(run,()=>!!terrainReady,{publish:false});
      const stale=terrainReady;
      assert(stale.boundary.ticket>world.ticket);
      assert.equal(stale.boundary.effectiveTime,elapsed);
      await assert.rejects(run.authority.quiesceNativeIntentProduction(),/Native production is held by a world mutation/);
      assert.equal(stale.signal.aborted,false);

      if(loss!=='before READY'){
        const transport=run.controlPort,send=transport.postMessage,queue=run.gpu.device.queue;
        const onSubmittedWorkDone=queue.onSubmittedWorkDone;
        transport.postMessage=message=>{
          if(message.type==='IntentMutationQuiesce'&&message.preparedWorldBoundary?.ticket===stale.boundary.ticket){
            queue.onSubmittedWorkDone=()=>{
              queue.onSubmittedWorkDone=onSubmittedWorkDone;
              return new Promise(resolve=>{releaseFence=resolve;});
            };
          }
          send(message);
        };
        try{
          releaseTerrain();
          await untilProduction(run,()=>!!releaseFence,{publish:false});
        }finally{transport.postMessage=send;queue.onSubmittedWorkDone=onSubmittedWorkDone;}
        assert.equal(run.host.inspect().nativeMutationHold!==null,true);
        assert.deepEqual(run.host.inspect().nativeRouteFrame.worldBoundary,world);
        assert.equal(hasRegion(),false);
      }

      run.gpu.device.destroy();
      if(loss==='after the pre-GO fence retires'){
        await untilProduction(run,()=>run.authority.nativeIntentControlStatus().current?.drained,{publish:false});
        await flush();
      }
      let holdSettled=false;
      const suspending=run.authority.quiesceNativeIntentProduction({forLostDraw:true});
      suspending.then(()=>{holdSettled=true;},()=>{holdSettled=true;});
      const deferred=await publish(await Promise.race([adding,suspending.then(()=>{
        throw Error('The terrain demand must defer before the terminal hold settles');
      })]));
      assert.equal(deferred.deferredTerrainChunk,key);
      assert.equal(deferred.value,false);
      assert.equal(deferred.elapsed,elapsed);
      assert.deepEqual(deferred.terrainCheckpoint.nativeWorldBoundary,world);
      assert.equal(deferred.nativeWorldResources,undefined);
      assert.equal(hasRegion(),false);
      await assert.rejects(stale.packet.presented);
      assert.equal(stale.signal.aborted,true);
      assert.equal(stale.packet.valid(),false);
      await untilProduction(run,()=>run.authority.nativeIntentControlStatus().current?.drained,{publish:false});
      assert.equal(holdSettled,false,'A GPU drain alone cannot retire resource callbacks');
      assert.equal(run.authority.nativeIntentProductionStatus().phase,'suspended');
      run.retireResourceEndpoint();
      const hold=await suspending;
      releaseFence?.();
      releaseTerrain();
      holdTerrain=false;
      await flush();

      const route=await run.authority.terminalWorkerRoute();
      assert.deepEqual(route,{version:2,cropWave:birth.raidFacts.id,members:[],waitingBirthAt:birth.simulationTime});
      const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
        {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
      const {recoveredWorkerRoute:recovered}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
      const {cropWave}=recovered,[body]=cropWave.waiting.bodies;
      assert.deepEqual(recovered.worldBoundary,world);
      assert.deepEqual(cropWave.pending,[]);
      assert.deepEqual([body.actorId,body.x,body.z,body.quota],[5393,origin.x,origin.z,origin.hitsRemaining]);
      const heldFrame=draw.frame(3,{nativeWorldBoundary:world,recoveredStationaryCropWave:cropWave,
        clock:{...run.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}},[]);
      heldFrame.catch(()=>{});
      await flush();await draw.host.idle();
      await assert.rejects(run.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
      draw.host.present();await heldFrame;
      const witness=await run.authority.checkHeldDraw(30,hold,route);
      assert.deepEqual(witness.stationaryCropWave,cropWave);
      await run.attachRecoveredResources(draw,{cropGroups:[]});
      terrainDraw=draw;
      assert(run.authority.resumeNativeIntentProduction(hold));

      const retry=await command({kind:'addChunk',key});
      assert.equal(retry.value,true);
      assert.equal(retry.elapsed,elapsed);
      assert.equal(retry.deferredTerrainChunk,undefined);
      const acquired=terrainWorlds.at(-1);
      assert(acquired.ticket>stale.boundary.ticket);
      assert.deepEqual(receiver.admittedBoundary(retry.sequence).nativeWorldBoundary,acquired);
      assert.deepEqual(producer.manifest().chunks.filter(row=>row.cx===3&&row.cz===-3).map(row=>row.revision),[1]);
      await run.present();
      assert.deepEqual(draw.host.inspect().nativeRouteFrame.worldBoundary,acquired);
      assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
      const continued=await advance(),next=JSON.parse(continued.snapshot).raid.animals.at(-1);
      assert(continued.elapsed>elapsed);
      assert.deepEqual([next.id,next.status,next.x,next.z,next.hitsRemaining],[origin.id,'waiting',body.x,body.z,body.quota]);
      assert.deepEqual([...errors,...run.errors,...run.faults,...draw.errors],[]);
      t.diagnostic(JSON.stringify({loss,birth:birth.simulationTime,at:elapsed,world:world.ticket,cancelled:stale.boundary.ticket,
        acquired:acquired.ticket,body:body.bodyId,continued:continued.elapsed}));
      return;
    }
    assert(held&&!held.committed&&origin);
    assert.equal(births.length,1);assert.equal(departures.length,1);
    const [birth]=births,[former]=departures,old=held.resources.reference,world=terrainWorlds.at(-1);
    assert.equal(former.actorId,'animal-5378');assert(former.at<=birth.simulationTime);
    assert(world.effectiveTime>birth.simulationTime&&world.ticket<old.worldBoundary.ticket);
    assert.deepEqual([old.x,old.z,old.phase],[origin.x,origin.z,origin.motionPhase??0]);
    assert.deepEqual(run.host.inspect().nativeRouteFrame.worldBoundary,world);
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const drained=await run.authority.flushNativeResourcePreparation({forLostDraw:true,allowRetired:true});
    assert(drained.terminal&&drained.callbacksSettled&&aborted);
    const route=await run.authority.terminalWorkerRoute();
    assert.deepEqual(route,{version:2,cropWave:birth.raidFacts.id,members:[],pendingBirthAt:birth.simulationTime});
    const attach=proof=>run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,proof);
    await assert.rejects(attach({...route,pendingBirthAt:elapsed}),/Expected current native recovery assignments/);
    const draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await attach(route),{cropWave}=recovered;
    assert.deepEqual(recovered.worldBoundary,world);
    const [pending]=cropWave.pending;
    assert.equal(cropWave.pending.length,1);
    for(const field of ['actorId','bodyId','requestSequence','x','z','phase','purpose','targetX','targetZ'])assert.equal(pending[field],old[field]);
    assert.throws(()=>copyNativeRecoveryGroup(recovered,{...world,effectiveTime:elapsed+.05}),/Invalid held crop wave/);
    assert.throws(()=>copyNativeRecoveryGroup({...recovered,cropWave:{...cropWave,pending:[{...pending,phase:1}]}},world),
      /Held crop wave request differs/);
    const rig=await originalRig(presentation,producer.manifest(),{actorId:origin.id});
    try{
      const options={pending:true,isCurrent:()=>true};
      await assert.rejects(rig.prepareRecoveredStationaryCrop({...pending,x:pending.x+.125},options),/missing its stationary rig/);
      await assert.rejects(rig.prepareRecoveredStationaryCrop({...pending,purpose:undefined},options),/missing its stationary rig/);
      const resident=await rig.prepareRecoveredStationaryCrop(pending,options);
      assert.equal(resident.current(),true);
      assert.deepEqual([resident.root.position.x,resident.root.position.z,resident.root.rotation.y],[pending.x,pending.z,pending.yaw]);
    }finally{rig.close();}
    const wrong=draw.frame(3,{nativeWorldBoundary:old.worldBoundary,recoveredStationaryCropWave:cropWave,
      clock:{...run.clock,elapsed,safeUntil:elapsed,paused:true,segments:[]}},[]);
    await assert.rejects(wrong,/Native mutation invalidated the prepared frame/);
    assert.equal(draw.gpu.canvasSubmissions.length,0);
    await submitRecoveredWave(run,draw,hold,route,recovered);
    const acquired=()=>run.records.find(row=>row.committed&&row.acquiredReference?.actorId===old.actorId);
    await untilProduction(run,()=>!!acquired(),{publish:false});
    const retry=acquired();await withDraw(run,retry.packet.presented,{publish:false});
    assert(retry.acquiredReference.worldBoundary.ticket>old.worldBoundary.ticket);
    assert.equal(retry.acquiredReference.bodyId,old.bodyId);
    assert.equal(retry.acquiredReference.requestSequence,old.requestSequence);
    assert.equal(captureNativeRoutePickFrame(draw.host.inspect()).getAnimalCropAge(retry.cropBinding.preparedReference),0);
    const events=[],gone=[];
    for(let i=0;i<100&&!events.some(event=>event.type==='RaidEnded');i++){
      const result=await advance();events.push(...result.events);gone.push(...result.presentationJournal.filter(row=>row.kind==='animalGone'));
      await run.present();
    }
    assert.deepEqual(gone.map(row=>row.actorId),[origin.id]);
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    assert(!events.some(event=>event.type==='AnimalLogicalHit'||event.type==='AnimalLogicalMiss'));
    assert.deepEqual([...errors,...run.errors,...run.faults,...draw.errors],[]);
    t.diagnostic(JSON.stringify({birth:birth.simulationTime,world:world.ticket,held:elapsed,body:pending.bodyId,
      cancelled:old.worldBoundary.ticket,retry:retry.acquiredReference.worldBoundary.ticket,departed:gone[0].at}));
  }finally{releaseFence?.();releaseTerrain?.();await run?.close();producer.dispose();receiver.dispose();channel.port1.close();channel.port2.close();}
});

test('terminal Draw replacement keeps the unassigned bodies of a live center wave',async t=>{
  const state=liveWave();
  for(const plant of state.plants)plant.alive=false;
  let release,draw;
  const channel=new MessageChannel();
  const run=await nativeProductionAuthority(state,{chunkKeys:liveWaveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,
    drawCropCohort:true,onReady:record=>record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
  const step={kind:'advance',seconds:.10,steps:2,nightFastForward:false};
  async function advance(){
    const result=await withDraw(run,run.command(step));
    for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
    return result;
  }
  try{
    await advance();
    const start=await advance();
    if(!JSON.parse(start.snapshot).raid)await advance();
    await untilProduction(run,()=>release);
    await advance();
    release();
    await untilProduction(run,()=>run.records[0].committed);
    await withDraw(run,run.records[0].packet.presented);
    const frozen=run.snapshot(),waiting=frozen.raid.animals.filter(animal=>animal.status==='waiting');
    const first=run.records[0].cropBinding;
    assert.equal(run.host.inspect().nativeRouteFrame.bindings.length,1);
    assert.equal(frozen.elapsed,first.reference.worldBoundary.effectiveTime);
    assert.deepEqual(waiting.map(animal=>animal.id),['animal-68','animal-69','animal-70']);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route?.cropWave,frozen.raid.id);
    assert.deepEqual(route.members,[{kind:26,actorId:first.reference.actorId}]);
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    const {members,cropWave,worldBoundary}=recovered,{bodies}=cropWave.waiting;
    assert.equal(cropWave.pending.length,4);
    assert.deepEqual(cropWave.finished,[]);
    assert.equal(cropWave.at,frozen.elapsed);
    assert.deepEqual(members[0].execution.binding.reference,first.reference);
    assert.deepEqual(bodies.map(({actorId,bodyId,since,quota,x,z,yaw,phase})=>[actorId,bodyId,since,quota,x,z,yaw,phase]),
      waiting.map((animal,i)=>[Number(animal.id.slice(7)),6+i,animal.raidWait.since,animal.hitsRemaining,animal.x,animal.z,0,0]));
    assert.deepEqual(run.authority.captureHeldCropWave(hold).waiting,cropWave.waiting);
    const proof={...recovered,members:members.map(({execution})=>({kind:26,proof:execution.binding}))};
    const duplicate=structuredClone(proof);duplicate.cropWave.waiting.bodies[0].bodyId=cropWave.pending[0].bodyId;
    assert.throws(()=>copyNativeRecoveryGroup(duplicate,worldBoundary),/invalid waiting body/);
    const wrongTime=structuredClone(proof);wrongTime.cropWave.waiting.bodies[0].since=frozen.elapsed+.01;
    assert.throws(()=>copyNativeRecoveryGroup(wrongTime,worldBoundary),/invalid waiting body/);
    const witness=await submitRecoveredWave(run,draw,hold,route,recovered);
    assert.equal(witness.members[0].relativeTime,0);
    assert.equal(witness.members[0].nativeAnimalCrop.bodyId,first.reference.bodyId);
    let game=run.snapshot();
    assert.deepEqual(game.raid.animals.filter(animal=>animal.status==='waiting'),waiting);
    const hits=[],departures=[];
    for(let i=0,start=game.elapsed;withinWaveBudget(game,start,i);i++){
      const result=await advance();game=JSON.parse(result.snapshot);
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
      departures.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      await run.present();
      assert.deepEqual(run.faults,[]);
    }
    assert.equal(game.raid,null);
    assert.equal(hits.length,21);assert.equal(new Set(hits.map(hit=>hit.attackId)).size,21);
    assert.equal(new Set(departures.map(event=>event.actorId)).size,8);
    assert.equal(game.structures[0].hp,159);
    for(const {actorId,bodyId,x,z,yaw,phase} of bodies){
      const row=run.records.find(record=>record.committed&&record.acquiredReference.actorId===actorId);
      const ref=row?.acquiredReference;
      assert.equal(ref?.purpose,'center');
      assert.deepEqual([ref.bodyId,ref.x,ref.z,ref.yaw,ref.phase],[bodyId,x,z,yaw,phase]);
    }
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(draw.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({at:frozen.elapsed,world:worldBoundary.ticket,first:first.reference.actorId,
      pending:cropWave.pending.length,waiting:bodies.map(({actorId,bodyId,since})=>[actorId,bodyId,since]),
      hits:hits.length,departures:departures.length,endedAt:game.elapsed}));
  }finally{release?.();await run.close();channel.port1.close();channel.port2.close();}
});

async function assertCenterWaveRecovery(t,disk,blockedActorId=null){
  const saved=deserialize(disk),actors=saved.workerNativeAuthorityCheckpoint.cropWave.actors;
  if(blockedActorId)assert.equal(actors.find(row=>row.id===blockedActorId)?.mode,'retreat');
  const expectedAcquisitions=actors.filter(row=>row.id!==blockedActorId).map(row=>Number(row.id.slice(7))).sort((a,b)=>a-b);
  let interrupted=false;
  const run=await nativeProductionAuthority(saved,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,
    onReady(record,{signal}){
      if(!blockedActorId||interrupted||'animal-'+record.resources.reference.actorId!==blockedActorId)return;
      interrupted=true;
      return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Native preparation interrupted','AbortError')),{once:true}));
    }});
  const channel=new MessageChannel();
  let draw;
  const advance=()=>withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
  try{
    const committed=()=>new Set(run.records.filter(row=>row.committed).map(row=>row.cropBinding.reference.actorId));
    await untilProduction(run,()=>{
      const acquired=committed();
      return expectedAcquisitions.every(actorId=>acquired.has(actorId));
    });
    await advance();
    await run.present();
    const frozen=run.snapshot(),oldFrame=run.host.inspect().nativeRouteFrame;
    const active=frozen.raid.animals.filter(animal=>animal.status!=='gone');
    assert.equal(active.length,actors.length);
    run.gpu.device.destroy();run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route?.cropWave,frozen.raid.id,'The held center wave must keep a recoverable cut');
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    const {members,cropWave,worldBoundary}=recoveredWorkerRoute;
    assert.deepEqual(cropWave.finished,[]);
    if(blockedActorId){
      const blockedActor=active.find(row=>row.id===blockedActorId);
      const blockedId=Number(blockedActorId.slice(7));
      assert.deepEqual(cropWave.pending.map(row=>[row.actorId,row.purpose]),[[blockedId,'retreat']]);
      const {x,z,yaw,phase}=cropWave.pending[0];
      assert.deepEqual([x,z,yaw,phase],[blockedActor.x,blockedActor.z,blockedActor.heading,blockedActor.motionPhase]);
      assert(!oldFrame.bindings.some(row=>row.nativeAnimalCrop?.actorId===blockedId));
    }else assert.deepEqual(cropWave.pending,[]);
    assert.equal(cropWave.at,frozen.elapsed);
    assert.deepEqual(members.map(row=>row.execution.actorId).sort((a,b)=>a-b),expectedAcquisitions);
    for(const {execution} of members){
      const {actorId,x,z,yaw,phase,binding}=execution;
      const animal=active.find(row=>row.id==='animal-'+actorId);
      assert.deepEqual([x,z,yaw,phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
      assert(oldFrame.bindings.some(row=>row.nativeAnimalCrop?.actorId===actorId&&
        row.nativeAnimalCrop.bodyId===binding.reference.bodyId&&row.nativeAnimalCrop.kind===binding.reference.kind));
    }
    const centerMembers=members.filter(({execution})=>execution.binding.reference.purpose==='center');
    assert.deepEqual([...new Set(centerMembers.map(({execution})=>execution.binding.reference.kind))].sort(),[26,27]);
    const ballot={...recoveredWorkerRoute,members:members.map(({execution})=>({kind:execution.binding.reference.kind,proof:execution.binding}))};
    const differentCenter=structuredClone(ballot);
    const foreign=differentCenter.members.find(row=>row.kind===27).proof;
    for(const ref of [foreign.reference,foreign.preparedReference])ref.centerId=ref.targetId=90000;
    assert.throws(()=>copyNativeRecoveryGroup(differentCenter,worldBoundary),/another center/);
    const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
    assert.equal(witness.elapsed,frozen.elapsed);
    const {binding}=centerMembers.find(row=>row.execution.binding.reference.kind===27).execution;
    const hitId='attack-'+binding.attackId,hits=[];
    const continuation=()=>run.records.find(row=>row.committed&&row.acquiredReference?.actorId===binding.reference.actorId&&
      row.acquiredReference.kind===26&&row.acquiredReference.worldBoundary.effectiveTime>frozen.elapsed);
    // Peers can keep the exit reserved across multiple admissions.
    for(let i=0;withinWaveBudget(run.snapshot(),frozen.elapsed,i,.05)&&(!hits.length||!continuation());i++){
      const result=await advance();
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'&&event.attackId===hitId));
      await run.present();
    }
    assert.equal(hits.length,1);
    assert.equal(hits[0].targetId,'structure-'+binding.reference.targetId);
    assert.equal(continuation()?.acquiredReference.bodyId,binding.reference.bodyId,JSON.stringify({hitId,at:frozen.elapsed,actor:binding.reference.actorId,last:run.authority.nativeIntentProductionStatus()}));
    assert.deepEqual(run.faults,[]);assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({centerRecovery:{elapsed:frozen.elapsed,world:worldBoundary.ticket,
      members:witness.members.length,pendingRetreat:blockedActorId,hitId,hitAt:hits[0].simulationTime,successorAt:continuation().acquiredReference.worldBoundary.effectiveTime}}));
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
}

test('a terminal Draw replacement submits every held crop clock before the wave continues',async t=>{
  const run=await nativeProductionAuthority(seed712Wave(),{chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true});
  const channel=new MessageChannel();
  let draw;
  const advance=()=>withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
  try{
    await untilProduction(run,()=>run.records.some(row=>row.committed));
    let strike,retiredActor;
    for(let i=0;i<600&&(!strike||!retiredActor);i++){
      const {snapshot}=await advance(),live=JSON.parse(snapshot).raid.animals;
      strike=live.find(animal=>animal.status==='attacking'&&animal.attackRemaining>0);
      retiredActor=live.find(animal=>animal.status==='walking'&&animal.hitApplied&&!animal.targetId);
      await run.present();
    }
    assert(strike&&retiredActor,'The cut must include an active strike and a finished peer awaiting its next request');
    await untilProduction(run,()=>!run.authority.nativeIntentProductionStatus().active);
    const frozen=run.snapshot();
    run.gpu.device.destroy();
    run.retireResourceEndpoint();
    const hold=await run.authority.quiesceNativeIntentProduction({forLostDraw:true});
    const retired=await run.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await run.authority.terminalWorkerRoute();
    assert.equal(route.cropWave,frozen.raid.id);
    assert(route.members.some(member=>member.kind===26)&&route.members.some(member=>member.kind===27));
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute}=await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    const {members,cropWave,worldBoundary}=recoveredWorkerRoute;
    assert.equal(cropWave.at,frozen.elapsed);
    assert.equal(members.length+cropWave.pending.length+cropWave.finished.length,
      frozen.raid.animals.filter(animal=>animal.status!=='gone').length);
    assert(cropWave.finished.some(({proof})=>proof.reference.actorId===Number(retiredActor.id.slice(7))));
    const ballot={...recoveredWorkerRoute,members:members.map(({execution})=>({kind:execution.binding.reference.kind,proof:execution.binding}))};
    const duplicate=structuredClone(ballot);
    const duplicateProof=duplicate.cropWave.finished[0].proof;
    duplicateProof.reference.bodyId=duplicateProof.preparedReference.bodyId=members[0].execution.bodyId;
    assert.throws(()=>copyNativeRecoveryGroup(duplicate,worldBoundary),/Duplicate held crop wave owner/);
    const premature=structuredClone(ballot);
    premature.cropWave.finished[0].at=premature.cropWave.finished[0].proof.reference.worldBoundary.effectiveTime;
    assert.throws(()=>copyNativeRecoveryGroup(premature,worldBoundary),/Invalid held crop wave retirement/);
    const witness=await submitRecoveredWave(run,draw,hold,route,recoveredWorkerRoute);
    assert.equal(witness.elapsed,frozen.elapsed);
    const hits=[];
    const successor=()=>run.records.find(record=>record.committed&&record.cropBinding?.reference.kind===26&&
      record.cropBinding.reference.actorId===Number(retiredActor.id.slice(7))&&
      record.cropBinding.reference.worldBoundary.effectiveTime>=frozen.elapsed);
    for(let i=0;i<110&&(!hits.length||!successor());i++){
      const output=await advance();
      assert(!output.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===retiredActor.attackId));
      hits.push(...output.events.filter(event=>event.type==='AnimalLogicalHit'&&event.attackId===strike.attackId));
      await run.present();
    }
    assert.equal(hits.length,1);
    assert.equal(hits[0].targetId,strike.targetId);
    assert.equal(successor()?.cropBinding.reference.bodyId,cropWave.finished.find(({proof})=>proof.reference.actorId===Number(retiredActor.id.slice(7))).proof.reference.bodyId);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(draw.errors,[]);
    t.diagnostic(JSON.stringify({at:witness.elapsed,world:worldBoundary.ticket,kinds:witness.members.map(row=>row.kind),
      pending:cropWave.pending.length,finished:cropWave.finished.length,hitAt:hits[0].simulationTime,attackId:strike.attackId}));
  }catch(error){
    t.diagnostic(JSON.stringify({errors:draw?.errors.map(value=>value.message),state:run.authority.nativeIntentProductionStatus(),
      records:run.records.slice(-5).map(({kind,resources,committed,aborted})=>[kind,resources.reference.actorId,resources.worldBoundary.ticket,committed,aborted])}));
    throw error;
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
});

for(const interruptedAdvance of [false,true])test(`replacement submits the acquired crop frame lost before its first Draw (${interruptedAdvance?'queued advance':'idle queue'})`,{timeout:10000},async()=>{
  const step={kind:'advance',seconds:.05,steps:2,nightFastForward:false,captureClockSegments:true};
  let selected,deliver,holding,advance,oldFrame;
  const run=await nativeProductionAuthority(seed712Wave(),{chunkKeys:waveChunks,nativeWorkerLifecycle:true,
    qualifyAnimalCrop:true,drawCropCohort:true,
    onReady(record){
      if(!selected&&run.records.filter(row=>row.committed).length===2){
        selected=record;
        return new Promise(resolve=>{deliver=resolve;});
      }
    },
    onCommit(record){
      if(record!==selected)return;
      oldFrame=run.host.inspect().nativeRouteFrame;
      if(interruptedAdvance)advance=run.command(step);
      holding=run.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
      run.gpu.device.destroy();
      run.retireResourceEndpoint();
    }});
  const channel=new MessageChannel();
  let draw;
  try{
    for(let i=0;i<120&&!deliver;i++){
      await withDraw(run,run.command(step));
      await run.present();
    }
    assert(deliver,'Expected a third crop READY');
    deliver();
    await untilProduction(run,()=>holding);
    const hold=await holding;
    const source=selected.cropBinding,{worldBoundary}=source.reference;
    assert(oldFrame.worldBoundary.ticket<worldBoundary.ticket);
    assert.equal(run.authority.needsCropWaveLossPublication(hold),!interruptedAdvance);
    const publication=interruptedAdvance?await advance:run.command({kind:'snapshot',nativeCropLossHold:30});
    assert.deepEqual(publication.cropWaveRecoveryCut,{version:1,holdId:30,worldBoundary,remainingSeconds:interruptedAdvance ? .05 : 0});
    if(interruptedAdvance){
      assert.equal(publication.stepsExecuted,0);
      assert.deepEqual(publication.clockSegments,{version:1,start:publication.elapsed,end:publication.elapsed,
        startPauses:[],endPauses:[],complete:true,segments:[]});
    }
    assert.equal(publication.elapsed,worldBoundary.effectiveTime);
    assert.equal(run.authority.needsCropWaveLossPublication(hold),false);
    assert.throws(()=>run.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
    const route=await run.authority.terminalWorkerRoute();
    draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},
      {intentControl:{port:channel.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:recovered}=
      await run.authority.attachHeldWorkerRoute(channel.port1,'production-control',30,hold,route);
    assert.equal(recovered.cropWave.at,publication.elapsed);
    assert.deepEqual(recovered.worldBoundary,worldBoundary);
    assert(recovered.members.some(({execution})=>execution.binding.assignmentSequence===source.assignmentSequence&&
      execution.binding.reference.bodyId===source.reference.bodyId));
    const witness=await submitRecoveredWave(run,draw,hold,route,recovered);
    const acquired=witness.members.find(row=>row.assignmentSequence===source.assignmentSequence);
    assert.equal(acquired?.relativeTime,0);
    const resumed=await withDraw(run,run.command(step));
    assert.equal(resumed.stepsExecuted,2);
    assert(Math.abs(resumed.elapsed-publication.elapsed-.1)<1e-10);
    assert.deepEqual(run.faults,[]);
    assert.deepEqual(draw.errors,[]);
  }finally{
    try{await run.close();}finally{draw?.client.dispose();await draw?.host.dispose();channel.port1.close();channel.port2.close();}
  }
});

async function assertColdWaveHandoff(t,cut,snapshot,{actorCount=8,centerHp}={}){
  const state=deserialize(snapshot),options=savedNativeAuthorityOptions(snapshot);
  const {actors,at}=state.workerNativeAuthorityCheckpoint.cropWave;
  const saved=actors.find(actor=>actor.mode==='strike');
  const originals=new Map(state.raid.animals.map(animal=>[animal.id,animal]));
  const strike=originals.get(saved.id);
  assert.equal(actors.length,actorCount);
  const retreatIds=actors.filter(row=>row.mode==='retreat').map(row=>row.id);
  assert.deepEqual(retreatIds,state.raid.animals.filter(animal=>animal.status==='retreating').map(animal=>animal.id));
  assert.equal(retreatIds.length>0,cut==='strike-route-retreat');
  const wrong=structuredClone(state);
  wrong.workerNativeAuthorityCheckpoint.cropWave.actors.find(actor=>actor.mode==='strike').attackId++;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(wrong)),/another source/);
  await assert.rejects(nativeProductionAuthority(state,{...options,nativeWorkerLifecycle:false}),/Invalid native worker lifecycle restoration/);
  let release;
  const run=await nativeProductionAuthority(state,{...options,emptyBeastPhysics:true,drawCropCohort:true,
    onReady:record=>run.records[0]===record?new Promise(resolve=>{release=resolve;}):undefined});
  let frame=null;
  try{
    await untilProduction(run,()=>release);
    const shield=run.command({kind:'castShield',id:'shield-without-a-cohort-proposal',x:strike.x,z:strike.z});
    assert.equal(shield.value,false);
    assert.match(shield.rejection,/necesita preparar la presentación/);
    const pending=run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    if(state.workerNativeAuthorityCheckpoint.cropWave.version===4){
      assert(pending instanceof Promise);
      let settled=false;
      pending.then(()=>{settled=true;},()=>{settled=true;});
      await run.present();
      assert.equal(settled,false);
      release();
    }
    const held=await withDraw(run,pending,{publish:false});
    if(state.workerNativeAuthorityCheckpoint.cropWave.version===4){
      assert.equal(held.elapsed,at);
      assert.equal(held.stepsExecuted,0);
      assert.equal(held.centerMotionPublication.actorId,Number(state.workerNativeAuthorityCheckpoint.cropWave.acquired[0].slice(7)));
    }else{
      assert(held.elapsed>at);
      release();
    }
    assert.deepEqual(JSON.parse(held.snapshot).raid.animals,state.raid.animals);
    assert.equal(held.events.some(event=>event.attackId===strike.attackId),false);
    const hits=[],gone=[],ends=[];
    let sim=state;
    for(let i=0,start=sim.elapsed;withinWaveBudget(sim,start,i,.05);i++){
      await withDraw(run,frame);
      frame=null;
      const result=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}),{publish:false});
      if(run.faults.length)assert.fail(JSON.stringify({faults:run.faults,elapsed:result.elapsed,production:run.authority.nativeIntentProductionStatus(),
        records:run.records.slice(-5).map(({kind,resources,committed,aborted})=>[kind,resources.reference.actorId,committed,aborted])}));
      sim=JSON.parse(result.snapshot);
      hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'||event.type==='AnimalLogicalMiss'));
      gone.push(...result.presentationJournal.filter(event=>event.kind==='animalGone'));
      ends.push(...result.events.filter(event=>event.type==='RaidEnded'));
      await run.present();
      if(!run.client.inspect().pendingFrame&&!run.authority.nativeIntentProductionStatus().active&&run.records.some(record=>record.committed)){
        frame=run.drawCropCohort().catch(error=>{if(error.code!=='remote-frame-native-route-obsolete')throw error;});
        frame.catch(()=>{});
      }
    }
    const strikeRecord=run.records.find(record=>record.cropBinding?.attackId===saved.attackId);
    assert(strikeRecord,JSON.stringify(run.authority.nativeIntentProductionStatus()));
    const {reference,assignmentSequence}=strikeRecord.cropBinding;
    assert.deepEqual(reference.restore,{...savedRaidStrike(strike),requestedAt:at});
    assert.equal(reference.endTime,reference.worldBoundary.effectiveTime+strike.attackRemaining);
    assert.deepEqual([reference.x,reference.z,reference.phase,reference.yaw],[strike.x,strike.z,strike.motionPhase,strike.heading]);
    assert.equal((await withDraw(run,strikeRecord.packet.presented)).nativeSubmission.assignment,assignmentSequence);
    const [hit,...duplicates]=hits.filter(event=>event.attackId===strike.attackId);
    assert.equal(duplicates.length,0);
    assert.equal(hit?.type,'AnimalLogicalHit');
    assert.equal(hit.targetId,strike.targetId);
    assert(hit.simulationTime>=reference.endTime&&hit.simulationTime-reference.endTime<=.05);
    assert.equal(sim.raid,null,JSON.stringify({cut,elapsed:sim.elapsed,actors:sim.raid?.animals.map(a=>[a.id,a.status,a.x,a.z,a.targetId,a.hitsRemaining]),
      production:run.authority.nativeIntentProductionStatus(),admitted:run.records.filter(record=>record.committed).length}));
    if(centerHp!==undefined){
      assert.equal(reference.purpose,'center');
      assert(hits.every(event=>event.type==='AnimalLogicalHit'&&event.targetId===strike.targetId));
      assert.equal(sim.structures.find(structure=>structure.id===strike.targetId).hp,centerHp);
    }
    assert.equal(ends.length,1);
    assert.equal(hits.length,state.raid.animals.reduce((total,animal)=>total+animal.hitsRemaining,0));
    assert.equal(new Set(hits.map(event=>event.attackId)).size,hits.length);
    assert.deepEqual(gone.map(event=>event.actorId).sort(),actors.map(a=>a.id).sort());
    const retreats=run.records.filter(record=>record.committed&&record.cropBinding?.reference.purpose==='retreat');
    for(const id of retreatIds)assert(retreats.some(record=>'animal-'+record.cropBinding.reference.actorId===id));
    await withDraw(run,frame);
    await withDraw(run,run.client.whenFrameSettled());
    await withDraw(run,run.drawCropCohort());
    assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
    assert.deepEqual(run.host.inspect().errors,[]);
    t.diagnostic(JSON.stringify({cut,at,restoredStrike:hit.attackId,hitAt:hit.simulationTime,body:reference.bodyId,
      hits:hits.length,gone:gone.length,endedAt:sim.elapsed,
      restoredRetreats:retreatIds.length}));
  }finally{await run.close();await frame;}
}

function assertColdWaveDeclarations(state){
  const module=new WebAssembly.Module(read('src/world/wild-engine/spatial-savanna.wasm'));
  const loaded=new Map(),session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:row=>loaded.set(row.cx+','+row.cz,row)});
  try{
    for(const key of waveChunks){
      const [cx,cz]=key.split(',').map(Number);
      if(session.core.selectChunk(cx,cz)<0)assert(session.core.addChunk(cx,cz)>=0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner=createEventDrivenTaskPlanner(session),w=session.core.wasm,restored=planner.resetFromState(state);
    assert.equal(restored.invalidSavedAnimalRoutes+restored.invalidSavedRetreatRoutes,0);
    const actors=state.raid.animals.filter(animal=>animal.status!=='gone');
    const nativeSession=w.nav_intent_session(),center=Number(state.structures[0].id.slice(10));
    const rows=actors.map((animal,index)=>{
      const actor=Number(animal.id.slice(7)),body=index+1;
      assert.equal(w.spatial_body_upsert(body,animal.x,animal.z,animal.radius,1,1),1);
      return {animal,actor,body};
    });
    const pairs=rows.flatMap(({actor,body})=>[actor,body]);
    const input=new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),pairs.length);
    input.set(pairs);
    const declare=(session=nativeSession,count=rows.length)=>w.nav_animal_cold_cohort_declare(session,count,0);
    assert.equal(declare(nativeSession+1),-1);
    assert.equal(declare(nativeSession,rows.length-1),-2);
    input[3]=input[1];
    assert.equal(declare(),-2);
    input.set(pairs);
    [input[1],input[3]]=[input[3],input[1]];
    assert.equal(declare(),-2);
    input.set(pairs);
    assert.equal(declare(),1);
    assert.equal(declare(),-2);
    assert.equal(w.nav_intent_set_time(state.elapsed+.05),0);
    assert.equal(w.nav_intent_clock_commit(1,1),-2);
    assert.equal(w.nav_intent_clock_snapshot(),0);
    for(const {animal,actor,body} of rows){
      const {x,z,heading,motionPhase,radius}=animal;
      session.actorSectorRevision({worker:false,species:animal.species});
      const strike=savedRaidStrike(animal);
      if(strike){
        const request=id=>w.nav_animal_strike_restore_request(actor,nativeSession,id,center,
          strike.attackId,strike.clip,strike.duration,strike.remaining,motionPhase,heading);
        assert.equal(request(body%rows.length+1),-2);
        assert.equal(request(body),1);
      }else if(animal.status==='retreating'){
        const exit=animal.exit??animal.spawn;
        const request=id=>w.nav_animal_restore_retreat_request(actor,nativeSession,id,exit.x,exit.z,motionPhase,heading);
        assert.equal(request(body%rows.length+1),-2);
        assert.equal(request(body),1);
      }else assert.equal(planner.requestNativeAnimalCropRoute(state,animal,body),true);
      const motion=planner.nativeAnimalCropState(animal.id);
      assert.equal(motion.mode,strike?5:1);
      assert.deepEqual([motion.body,motion.x,motion.z,motion.yaw,motion.phase,motion.radius,motion.executedThrough],
        [body,x,z,heading,motionPhase,radius,state.elapsed]);
      if(strike)assert.deepEqual(motion.restore,{...strike,requestedAt:state.elapsed});
    }
    assert.equal(w.nav_intent_barrier_proposal_ticket(),0);
    assert.equal(w.nav_intent_route_reservation_count(),0);
    assert.equal(w.nav_intent_clock_commit(1,1),1);
    assert.equal(declare(),-2);
    const reopen=()=>{
      planner.resetFromState(state);
      for(const {animal,body} of rows)assert.equal(w.spatial_body_upsert(body,animal.x,animal.z,animal.radius,1,1),1);
      new Float64Array(w.memory.buffer,w.nav_animal_cold_cohort_input(),pairs.length).set(pairs);
      const epoch=w.nav_intent_session();
      assert.equal(declare(epoch),1);
      return epoch;
    };
    const abandoned=reopen();
    const replacement=reopen();
    assert.notEqual(abandoned,replacement);
    assert.equal(declare(abandoned),-1);
  }finally{session.dispose();}
}

test('a finished final strike waits to request Retreat while a peer owns the proposal slot',async()=>{
  const state=seed712Wave();
  let sim=state,hold=null,releasePeer,hit=null,boundaryWhileHeld;
  const peerReady=new Promise(resolve=>{releasePeer=resolve;});
  const run=await nativeProductionAuthority(state,{chunkKeys:waveChunks,nativeWorkerLifecycle:true,qualifyAnimalCrop:true,drawCropCohort:true,
    onPrepare(record){
      if(hold)return;
      const peer=record.resources.reference.actorId;
      const last=sim.raid?.animals.find(animal=>animal.status==='attacking'&&animal.hitsRemaining===1&&animal.id!=='animal-'+peer);
      if(last){hold={last:last.id,attack:last.attackId,record};return peerReady;}
    }});
  async function advance(){
    const publication=await withDraw(run,run.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
    sim=JSON.parse(publication.snapshot);
    await run.present();
    assert.deepEqual(run.faults,[]);
    return publication;
  }
  try{
    await untilProduction(run,()=>run.records.some(record=>record.committed));
    for(let i=0;i<850&&!boundaryWhileHeld;i++){
      const publication=await advance();
      if(!hold)continue;
      hit??=publication.events.find(event=>event.type==='AnimalLogicalHit'&&event.attackId===hold.attack);
      if(hit&&publication.elapsed>=hit.simulationTime+.10)boundaryWhileHeld=publication;
    }
    assert(hold&&hit&&boundaryWhileHeld,'expected a final hit while another animal holds preparation');
    assert.equal(hold.record.committed,false);
    const animal=sim.raid.animals.find(animal=>animal.id===hold.last);
    assert.deepEqual([animal.status,animal.attackId,animal.hitsRemaining,animal.x,animal.z,animal.heading],
      ['walking',hit.attackId,0,hit.presentation.animal.x,hit.presentation.animal.z,hit.presentation.animal.heading]);
    releasePeer();
    let retreat;
    for(let i=0;i<60&&!retreat;i++){
      const publication=await advance();
      assert(!publication.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===hit.attackId));
      retreat=publication.events.find(event=>event.type==='AnimalRetreating'&&event.targetId===hold.last);
    }
    assert(retreat,'expected the same animal to request Retreat after the slot was released');
  }finally{releasePeer();await run.close();}
});

test('Draw admits saved crop requests and preserves each finished strike through the next request', async t => {
  const fixture = 'tests/fixtures/sabana712-d6-native-multi-reservation.json.gz';
  const state = deserialize(gunzipSync(read(fixture)).toString());
  const wasm = new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??
    new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const chunks = new Map();
  const session = createSpatialGameSession(wasm, state, {loaded: () => chunks,
    onData: row => chunks.set(`${row.cx},${row.cz}`, row)});
  const numeric = id => Number(id.split('-').at(-1));
  let publication, ports, graphics;
  try {
    for (let z = -1; z <= 2; z++) for (let x = 1; x <= 3; x++) {
      if (session.core.selectChunk(x, z) < 0) assert(session.core.addChunk(x, z) >= 0);
      session.stream.onData(session.core.chunkPayload());
    }
    const planner = createEventDrivenTaskPlanner(session);
    const w = session.core.wasm, center = numeric(state.structures.find(s => s.kind === 'center').id);
    assert.equal(planner.resetFromState(state).restoredAnimalRoutes, 8);
    const animals = new Map();
    for (const animal of state.raid.animals) {
      const actor = numeric(animal.id), body = animals.size + 1;
      animals.set(actor, animal);
      assert.equal(w.spatial_body_upsert(body, animal.x, animal.z, animal.radius, 1, 1), 1);
      assert.equal(w.nav_animal_route_request(actor, body, center, 1, animal.heading, animal.motionPhase), 1);
    }
    const commitClock = () => {
      const clock = planner.commitNativeCausalClock();
      assert(['committed', 'unchanged'].includes(clock.status), JSON.stringify(clock));
    };
    commitClock();
    const declared=planner.nativeIntentControlBaseline();
    assert.equal(declared.pendingAnimalCrop,undefined);
    const cohort=declared.pendingAnimalCropCohort;
    assert.deepEqual(cohort.requests.map(q=>[q.actorId,q.bodyId,q.targetId]),
      state.raid.animals.map((animal,index)=>[numeric(animal.id),index+1,numeric(animal.targetId)]));
    const mirror=options=>createNativeRouteControl({authorityEpoch:declared.authorityEpoch,
      initialSequence:declared.sequence,initialTime:declared.effectiveTime,initialNativeSession:declared.clock.nativeSession,
      pendingAnimalCropCohort:cohort,...options});
    for(const replacement of [
      {bodyId:cohort.requests[0].bodyId},{actorId:cohort.requests[0].actorId},
      {requestSequence:cohort.requests[0].requestSequence},{targetId:cohort.requests[0].targetId},
      {authorityEpoch:'another-epoch'},{nativeSession:declared.clock.nativeSession+1},
      {previousStrike:{attackId:2,ticket:3}},
    ]){
      const [first,second,...rest]=cohort.requests;
      assert.throws(()=>mirror({pendingAnimalCropCohort:{version:1,requests:[first,{...second,...replacement},...rest]}}),
        /another or duplicate owner/);
    }
    assert.throws(()=>mirror({pendingAnimalCrop:cohort.requests[0]}),/conflicts with its native baseline/);
    assert.equal(w.spatial_body_upsert(99,300,300,.28,0,1),1);
    assert.throws(()=>planner.nativeIntentControlBaseline(),/requires a fresh sheltered baseline/);
    assert.equal(w.spatial_body_remove(99),1);
    const errors = [], transitions = [];
    let baseline,now=1000;
    const controlSession='saved-animal-crop-cohort';
    ports=new MessageChannel();
    const sendControl=ports.port1.postMessage.bind(ports.port1), heldClocks=[];
    let holdClocks=false;
    ports.port1.postMessage=message=>{
      if(holdClocks&&message.type==='IntentClock')heldClocks.push(message);
      else sendControl(message);
    };
    graphics=await drawFixture({capabilities:{width:20,height:10,format:'rgba8unorm',nativeAnimalCropVersion:1}},
      {intentControl:{port:ports.port2,session:controlSession},absoluteNow:()=>now});
    publication=createNativeIntentControlPublication({
      port:ports.port1,session:controlSession,absoluteNow:()=>now,timeoutMs:2000,onError:error=>errors.push(String(error)),
      observe:observers=>planner.observeNativeIntentControl({...observers,
        onChanges:events=>{transitions.push(...events);observers.onChanges(events);},
        onBaseline:message=>{baseline=message;observers.onBaseline(message);}}),
    });
    const clock=()=>({version:1,epoch:0,elapsed:state.elapsed,safeUntil:state.elapsed,anchorAbsoluteMs:1000,paused:true,segments:[]});
    const age=ref=>captureNativeRoutePickFrame(graphics.host.inspect()).getAnimalCropAge(ref);
    async function present(pending) {
      let settled=false;
      void pending.finally(()=>{settled=true;}).catch(()=>{});
      const end=performance.now()+2500;
      while(!settled&&performance.now()<end){
        await flush();await new Promise(resolve=>setImmediate(resolve));
        await graphics.host.idle();graphics.host.present();
      }
      if(!settled){
        const {nativeMutationHold,pendingSequence,activeSequence,errors}=graphics.host.inspect();
        throw Error(JSON.stringify({nativeMutationHold,pendingSequence,activeSequence,errors}));
      }
      return await pending;
    }
    function encode(prepare,worldBoundary,groups,ref) {
      const f=graphics, metadata={nativeWorldBoundary:worldBoundary,clock:clock(),...(ref?{nativeAnimalCropTemplate:ref}:{})};
      f.client.beginFrame({nativeWorldBoundary:worldBoundary});
      const encoder=f.client.device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[{view:f.client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
      pass.setPipeline(f.pipeline);
      for(const group of groups){pass.setBindGroup(0,group);pass.draw(3);}
      pass.end();f.client.device.queue.submit([encoder.finish()]);
      return prepare?f.client.prepareNativeWorldFrame(metadata):f.client.endFrame(metadata);
    }
    function createBinding(ref) {
      const f=graphics,epoch=ref.worldBoundary.effectiveTime;
      const buffer=f.client.device.createBuffer({label:'saved-cohort-actor-'+ref.actorId,size:16,usage:72});
      const group=f.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
      f.client.device.queue.writeBuffer(buffer,0,new Float32Array([123]));
      f.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,
        resourceEnd:ref.kind===26?nativeClockResourceEnd(epoch,ref.endTime):ref.endTime,nativeAnimalCrop:ref});
      return group;
    }
    await publication.ready;
    async function awaitClock() {
      const end = performance.now() + 2000;
      const clock = planner.nativeCausalClock();
      while (publication.status().appliedClockSequence !== clock.clockSequence) {
        assert.deepEqual(errors, []);
        assert.deepEqual(graphics.host.inspect().errors, []);
        assert(performance.now() < end, JSON.stringify(publication.status()));
        await new Promise(resolve => setTimeout(resolve, 1));
      }
    }
    const acquired = [], conflicts = [];
    const readDoubles=(ptr,length)=>Array.from(new Float64Array(w.memory.buffer,ptr,length));
    function readTicket(kind) {
      assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
      const row=readDoubles(w.nav_intent_barrier_proposal_ticket_ptr(),6);
      assert.equal(row[5],kind);
      return row;
    }
    function captureRequest(q,ticket) {
      const h=readDoubles(w.nav_animal_route_proposal_header_ptr(),24);
      assert.deepEqual([h[1],h[2],h[21]],[q.actorId,q.bodyId,q.requestSequence]);
      const worldBoundary={version:1,authorityEpoch:q.authorityEpoch,nativeSession:ticket[0],ticket:ticket[1],effectiveTime:ticket[3]};
      return copyNativeAnimalCropReference({...q,kind:26,sourceControlSequence:ticket[2],
        generation:h[4],slot:h[20],endTime:h[11],worldBoundary},26);
    }
    async function acquire(reference,ticket,{attackId,prior=null}={}) {
      const strike=reference.kind===27,worldBoundary=reference.worldBoundary;
      const api=strike?'nav_animal_strike_proposal':'nav_animal_route_proposal';
      const template=strike?'preparedAnimalCropStrikeTemplate':'preparedAnimalCropRouteTemplate';
      const releases=strike?'nativeAnimalCropStrikes':'nativeAnimalCropRoutes';
      const group=createBinding(reference),groups=[...acquired.filter(item=>item!==prior).map(item=>item.group),group];
      const submittedBefore=graphics.gpu.canvasSubmissions.length;
      const packet=await encode(true,worldBoundary,groups,reference);
      assert.equal(packet.valid(),true);
      assert.equal(graphics.gpu.canvasSubmissions.length,submittedBefore);
      await publication.waitForMutationOpportunity({preparedWorldBoundary:worldBoundary});
      const hold=await publication.quiesceGpuForMutation({preparedWorldBoundary:worldBoundary,[template]:reference});
      assert(Number.isSafeInteger(hold.preparedFrameSequence));
      assert.equal(w[api+'_revalidate'](ticket[0],ticket[1]),1);
      const go=readTicket(reference.kind);
      assert(go[1]>ticket[1]);
      if(!strike){
        const translation=readDoubles(w.nav_animal_route_proposal_time_translation_ptr(go[0],go[1]),11);
        assert.equal(translation[9],1);
      }
      const boundary={...worldBoundary,ticket:go[1],effectiveTime:go[3]};
      assert.equal(w[api+'_commit_bound'](...go.slice(0,5),ticket[1],...(strike?[attackId]:[])),1);
      if(!strike)assert.equal(planner.beginNativeRouteExecution().status,'started');
      commitClock();
      await awaitClock();
      const proof={version:1,reference:{...reference,worldBoundary:boundary},preparedReference:reference,
        assignmentSequence:go[2]+1,...(strike?{attackId}:{})};
      const wrongOwner={...proof,reference:{...proof.reference,bodyId:reference.bodyId+100}};
      assert.throws(()=>publication.releaseGpuAfterMutation(hold,
        {committed:true,worldBoundary:boundary,[releases]:[wrongOwner]}),/unrelated to its prepared resource/);
      assert.equal(graphics.host.inspect().nativeMutationHold,hold.holdId);
      assert.equal(packet.commit(boundary,proof),true);
      publication.releaseGpuAfterMutation(hold,{committed:true,worldBoundary:boundary,[releases]:[proof]});
      const receipt=await present(packet.presented);
      assert.equal(receipt.sequence,hold.preparedFrameSequence);
      assert.equal(age(reference),0);
      const result={proof,group,draw:receipt.sequence};
      if(prior)acquired.splice(acquired.indexOf(prior),1,result);
      else acquired.push(result);
      assert.equal(graphics.host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeAnimalCrop).length,acquired.length);
      return result;
    }
    for(const q of [...baseline.pendingAnimalCropCohort.requests].reverse()){
      const status=w.nav_animal_route_proposal_stage(q.actorId,q.nativeSession,q.requestSequence);
      if(status===0){
        const witness=readDoubles(w.nav_intent_route_reservation_result_ptr(),6);
        assert.equal(witness[0],1);
        conflicts.push(q.actorId);
        continue;
      }
      assert.equal(status,1);
      const ticket=readTicket(26);
      await acquire(captureRequest(q,ticket),ticket);
      assert(acquired.every(item=>age(item.proof.preparedReference)===0));
    }
    assert.deepEqual(errors, []);
    assert.equal(acquired.length, 4);
    assert.equal(conflicts.length, 4);
    assert.equal(w.nav_intent_route_reservation_count(), acquired.length);
    assert.equal(graphics.host.inspect().nativeRouteFrame.bindings.length,acquired.length);
    assert.throws(() => planner.nativeIntentControlBaseline(), /requires a fresh prepared graphical admission/);
    state.elapsed += .05;
    assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status, 'advanced');
    commitClock();
    await awaitClock();
    const latest=acquired.at(-1).proof.reference.worldBoundary;
    now+=100;
    const ordinary=await present(encode(false,latest,acquired.map(item=>item.group)));
    assert(ordinary.sequence>acquired.at(-1).draw);
    for (const {proof} of acquired) {
      const q=proof.preparedReference;
      const physical=graphics.gpu.buffers.find(item=>item.descriptor.label==='saved-cohort-actor-'+q.actorId);
      assert(physical);
      assert.equal(age(proof.preparedReference),new Float32Array(physical.data.buffer)[0]);
      assert(age(proof.preparedReference)>0);
      const step = planner.nativeAnimalCropState(animals.get(q.actorId).id);
      assert.equal(step.executedThrough, state.elapsed);
      assert(step.phase > q.phase);
    }
    for (const actor of conflicts) {
      const q = baseline.pendingAnimalCropCohort.requests.find(r => r.actorId === actor);
      const step = planner.nativeAnimalCropState(animals.get(actor).id);
      assert.equal(step.mode, 1);
      assert.deepEqual([step.x, step.z, step.phase], [q.x, q.z, q.phase]);
    }
    async function advance(at) {
      now+=(at-state.elapsed)*1000;
      state.elapsed=at;
      assert.equal(planner.advanceNativeRouteExecution(at).status,'advanced');
      commitClock();
      await awaitClock();
    }
    const arrivals=[...acquired].sort((a,b)=>a.proof.reference.endTime-b.proof.reference.endTime);
    const strikes=[];
    for(const prior of arrivals.slice(0,2)){
      const route=prior.proof.reference,actor=animals.get(route.actorId);
      await advance(route.endTime);
      assert.equal(planner.nativeAnimalCropState(actor.id).arrived,true);
      const duration=1.5,attackId=state.sequence+strikes.length;
      assert.equal(w.nav_animal_strike_proposal_stage(route.actorId,route.worldBoundary.nativeSession,prior.proof.assignmentSequence,0,duration),1);
      const ticket=readTicket(27),h=readDoubles(w.nav_animal_strike_proposal_header_ptr(),19);
      const worldBoundary={...route.worldBoundary,ticket:ticket[1],effectiveTime:ticket[3]};
      const reference=copyNativeAnimalCropReference({...route,kind:27,sourceControlSequence:ticket[2],worldBoundary,
        routeAssignment:h[4],routeTicket:h[5],clip:h[7],duration:h[8],x:h[11],z:h[12],phase:h[13],yaw:h[14],endTime:h[16]},27);
      strikes.push(await acquire(reference,ticket,{attackId,prior}));
    }
    assert.equal(graphics.host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeAnimalCrop?.kind===27).length,2);
    await advance(Math.max(...strikes.map(({proof})=>proof.reference.endTime)));
    const departureOrder=[...strikes].reverse();
    let peerTicket;
    for(const [index,{proof}] of departureOrder.entries()){
      holdClocks=index===1;
      assert.equal(w.nav_intent_attack_finished(proof.reference.actorId),0);
      if(!holdClocks){commitClock();await awaitClock();}
      const actor=animals.get(proof.reference.actorId);
      assert.equal(w.nav_animal_finished_strike_snapshot(proof.reference.actorId),1);
      session.actorSectorRevision({worker:false,species:actor.species});
      if(index===1){
        const terminal=readDoubles(w.nav_animal_strike_snapshot_ptr(),13);
        const [,,actorId,,,x,z,radius]=terminal;
        assert.deepEqual(readTicket(26),peerTicket);
        const calls=w.nav_intent_actor_planning_calls(actorId);
        w.nav_intent_attack_blockers_ptr(0);
        w.nav_intent_attack_reserved_targets_ptr(0);
        assert.equal(w.nav_animal_plan_finished_crop(actorId,x,z,radius,1,0,0,0),3);
        assert.equal(w.nav_intent_actor_planning_calls(actorId),calls,'a live peer ticket precludes a crop search');
        assert.deepEqual(readDoubles(w.nav_intent_attack_result_ptr(),13),[3,...new Array(12).fill(0)]);
        assert.deepEqual(readTicket(26),peerTicket);
        assert.equal(w.nav_animal_finished_strike_snapshot(actorId),1);
        assert.deepEqual(readDoubles(w.nav_animal_strike_snapshot_ptr(),13),terminal);
        assert.equal(w.nav_animal_route_proposal_cancel(peerTicket[0],peerTicket[1]),1);
      }
      assert.equal(w.nav_animal_plan_finished_retreat(proof.reference.actorId,proof.attackId,actor.exit.x,actor.exit.z),1,
        `${actor.id} can plan its saved exit at ${actor.exit.x},${actor.exit.z}`);
      commitClock();
      if(!holdClocks){
        await awaitClock();
        const {pendingAnimalCrop:peer}=transitions.find(event=>event.pendingAnimalCrop?.purpose==='retreat');
        assert.equal(w.nav_animal_route_proposal_stage(peer.actorId,peer.nativeSession,peer.requestSequence),1);
        peerTicket=readTicket(26);
      }
    }
    const successors=transitions.filter(event=>event.pendingAnimalCrop?.purpose==='retreat');
    assert.deepEqual(successors.map(event=>[event.actorId,event.pendingAnimalCrop.bodyId,event.pendingAnimalCrop.previousStrike]),
      departureOrder.map(({proof})=>[proof.reference.actorId,proof.reference.bodyId,
        {attackId:proof.attackId,ticket:proof.reference.worldBoundary.ticket}]));
    const current=acquired.filter(item=>!strikes.includes(item));
    // Draw has accepted the second strike's revocation. Hold just the clock
    // messages so its causal watermark still describes the preceding state.
    const deadline=performance.now()+2000;
    while(publication.status().appliedSequence!==publication.status().sentSequence){
      assert(performance.now()<deadline,JSON.stringify(publication.status()));
      await new Promise(resolve=>setTimeout(resolve,1));
    }
    assert.equal(heldClocks.length,1);
    assert.notEqual(publication.status().appliedClockSequence,planner.nativeCausalClock().clockSequence);
    const {pendingAnimalCrop:q}=successors[0];
    assert.equal(w.nav_animal_route_proposal_stage(q.actorId,q.nativeSession,q.requestSequence),1);
    const ticket=readTicket(26), waitingReference=captureRequest(q,ticket), retired=departureOrder[1];
    const before=graphics.gpu.canvasSubmissions.length;
    await assert.rejects(encode(true,waitingReference.worldBoundary,
      [...current.map(item=>item.group),retired.group,createBinding(waitingReference)],waitingReference),error=>{
      assert.deepEqual(error.retiredCropPeer,retired.proof.preparedReference,error.message);
      return true;
    });
    assert.equal(graphics.gpu.canvasSubmissions.length,before);
    assert.deepEqual(graphics.host.inspect().errors,[]);
    assert.equal(w.nav_animal_route_proposal_cancel(ticket[0],ticket[1]),1);
    holdClocks=false;
    for(const clock of heldClocks)sendControl(clock);
    await awaitClock();
    // The next retained packet has already omitted both retired strikes.
    // Keep the last presented packet active, with both strike clocks still attached.
    await advance(state.elapsed+.05);
    assert.equal(graphics.host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeAnimalCrop?.kind===27).length,2);
    const previousFrames=graphics.gpu.canvasSubmissions.length;
    graphics.host.present();
    assert.equal(graphics.gpu.canvasSubmissions.length,previousFrames);
    acquired.splice(0,acquired.length,...current);
    const admittedRetreats=[];
    for(const {pendingAnimalCrop:q} of successors){
      const status=w.nav_animal_route_proposal_stage(q.actorId,q.nativeSession,q.requestSequence);
      if(status!==1){assert.equal(status,0);continue;}
      const ticket=readTicket(26);
      const reference=captureRequest(q,ticket);
      if(!admittedRetreats.length){
        const retired=strikes.find(item=>item.proof.reference.actorId!==q.actorId);
        const before=graphics.gpu.canvasSubmissions.length;
        await assert.rejects(encode(true,reference.worldBoundary,
          [...acquired.map(item=>item.group),retired.group,createBinding(reference)],reference),error=>{
          assert.deepEqual(error.retiredCropPeer,retired.proof.preparedReference);
          return true;
        });
        assert.equal(graphics.gpu.canvasSubmissions.length,before);
        assert.equal(graphics.host.inspect().pendingSequence,null);
        assert.deepEqual(graphics.host.inspect().errors,[]);
        assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
      }
      admittedRetreats.push(await acquire(reference,ticket));
    }
    assert(admittedRetreats.length>0,'At least one completed strike has a clear exit');
    assert(graphics.host.inspect().nativeRouteFrame.bindings.every(row=>row.nativeAnimalCrop?.kind!==27));
    t.diagnostic(JSON.stringify({pending:cohort.requests.length,firstRoutes:4,
      strikes:strikes.map(({proof})=>proof.reference.actorId),successors:successors.map(event=>event.actorId),
      admittedRetreats:admittedRetreats.map(({proof})=>proof.reference.actorId)}));
    assert.deepEqual(graphics.host.inspect().errors, []);
    assert.deepEqual(graphics.errors, []);
    await graphics.client.disposeAsync();
  } finally {
    publication?.dispose();
    graphics?.client.dispose();
    graphics?.host.dispose();
    ports?.port1.close();
    ports?.port2.close();
    session.dispose();
  }
});
