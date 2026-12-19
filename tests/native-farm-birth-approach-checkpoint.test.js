import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';
import {MessageChannel} from 'node:worker_threads';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeEncounterCheckpointActors} from '../src/simulation/native-encounter-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {nativeAnimalStrikeClipAge,sameNativeAnimalCropReference} from '../src/world/native-animal-crop-resource.js';
import {nativeHomeRouteAttestationCovers} from '../src/world/native-home-route.js';
import {encounterMotionStartup,publishEncounterMotionStartup} from '../src/app/webgpu-native-startup.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';

const load=()=>JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desert-farm-birth-approach.json.gz',import.meta.url))));
const advance=world=>world.command({kind:'advance',seconds:.02,steps:1,nightFastForward:false});
const admitted=(world,kind)=>world.records.filter(record=>record.kind===kind&&record.committed);
const stages=[
 [11.179999999999975,'animal-crop-strike',1],
 [12.759999999999941,'animal-crop-strike',2],
 [17.339999999999844,'animal-crop-strike',3],
 [17.55999999999984,'home-route',1],
 [21.059999999999764,'animal-crop-route',4],
 [22.019999999999744,'farm-arrival',1],
 [25.819999999999663,'idle-cycle',1],
];

// Captured on cdeda2afb with its own WASM, before changing the writer.
// The existing approach fixture is v6. All six go through cold admission.
const historical=[load(),...JSON.parse(brotliDecompressSync(readFileSync(
 new URL('./fixtures/desert-farm-birth-v7-v11.json.br',import.meta.url))))];
for(const [index,state] of historical.entries())test('historical Farm encounter v'+(index+6)+' reconstructs one program set',async()=>{
 const original=state.workerNativeAuthorityCheckpoint.encounter;
 assert.equal(original.version,index+6);
 const normalized={...original,version:12,confirmedCenterHits:[0,0,1,2,2,3][index]};
 assert.deepEqual(nativeEncounterCheckpointActors(state,original).marker,normalized);
 assert.deepEqual(nativeEncounterCheckpointActors(state,normalized).marker,normalized);
 for(const altered of [
  {...normalized,confirmedCenterHits:(normalized.confirmedCenterHits+1)%4},
  {...normalized,ticket:1},{...normalized,version:13},{...original,confirmedCenterHits:0},
 ])assert.throws(()=>nativeEncounterCheckpointActors(state,altered),/Farm birth|encounter checkpoint/);
 const world=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(serialize(state)),
   attach:false,emptyBeastPhysics:true,drawCropCohort:!original.retreat,drawAllFarmActors:true});
 try{
  await world.command({kind:'pause',reason:'loading-reveal'});
  await world.attach();
  const kind=original.strike?'animal-crop-strike':'animal-crop-route';
  await untilProduction(world,()=>admitted(world,kind).length===1&&(!original.homeProgram||admitted(world,'home-route').length===1));
  await world.present();
  const frame=world.host.inspect().nativeRouteFrame;
  assert.equal(frame.worldBoundary.effectiveTime,state.elapsed);
  const animal=frame.bindings.find(row=>row.nativeAnimalCrop);
  assert.equal(animal.nativeAnimalCrop.actorId,original.animalId);
  assert.equal(animal.relativeTime,0);
  if(original.homeProgram)assert(frame.bindings.some(row=>row.nativeHome?.actorId===original.workerId&&row.relativeTime===0));
  const result=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert.deepEqual(result.nativeAuthorityCheckpoint.encounter,normalized);
 }finally{await world.close();}
});

async function restore(state,{drawCropCohort=true}={}){
 const options=savedNativeAuthorityOptions(serialize(state));
 const {strike}=state.workerNativeAuthorityCheckpoint.encounter;
 const kind=strike?'animal-crop-strike':'animal-crop-route';
 let ready,release;
 const held=new Promise(resolve=>{release=resolve;});
 const world=await nativeProductionAuthority(state,{...options,attach:!strike,emptyBeastPhysics:true,drawCropCohort,
  async onReady(record){if(!ready&&record.kind===kind){ready=record;await held;}}});
 try{
  if(strike){
   await world.command({kind:'pause',reason:'loading-reveal'});
   await world.attach();
  }
  await untilProduction(world,()=>!!ready);
  assert.equal(ready.committed,false);
  const waiting=await advance(world);
  assert.equal(waiting.stepsExecuted,0);
  assert.equal(waiting.elapsed,state.elapsed);
  release();
  await untilProduction(world,()=>admitted(world,kind).length===1);
  const first=admitted(world,kind)[0];
  await world.present();await first.packet.presented;
  const frame=world.host.inspect().nativeRouteFrame,animal=frame.bindings.find(row=>row.nativeAnimalCrop);
  assert.equal(frame.worldBoundary.effectiveTime,state.elapsed);
  assert.equal(animal.nativeAnimalCrop.actorId,1000000);
  assert.equal(animal.relativeTime,0);
  if(strike){
   const action=animal.nativeAnimalCrop;
   assert.equal(action.kind,27);
   assert.equal(action.restore.attackId,strike.attackId);
   assert.equal(action.endTime,strike.end);
   assert.equal(action.restore.remaining,state.raid.animals[0].attackRemaining);
   assert(Math.abs(nativeAnimalStrikeClipAge(action,animal.relativeTime)-(state.elapsed-strike.start))<1e-7);
   const startup=await publishEncounterMotionStartup({
    cut:encounterMotionStartup(state),runtime:{submit:world.command},isCurrent:()=>true,
    client:{inspect:()=>({drawExecution:{consumer:world.host.inspect()}})},
   });
   assert.equal(startup.animal.nativeAnimalCrop.restore.attackId,strike.attackId);
   await world.command({kind:'resume',reason:'loading-reveal'});
  }
  return world;
 }catch(error){release();await world.close();throw error;}
}

async function play(world,at,{checkpointAtArrival=false,resumedStrike=0}={}){
 const events=[];
 let checkpoint;
 for(let i=0;i<800&&world.snapshot().elapsed<at;i++){
  const elapsed=world.snapshot().elapsed,stage=stages.find(([time])=>time===elapsed);
  const previous=stage?.[1]==='animal-crop-route'?resumedStrike:
   stage?.[1]==='animal-crop-strike'?Math.max(0,resumedStrike-1):0;
  if(stage)await untilProduction(world,()=>admitted(world,stage[1]).length>=stage[2]-previous);
  if(world.authority.nativeIntentProductionStatus().active)
   await untilProduction(world,()=>!world.authority.nativeIntentProductionStatus().active);
  const result=await advance(world);
  events.push(...result.events);
  await world.present();
  if(checkpointAtArrival&&result.elapsed===at)
   checkpoint=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 }
 assert.equal(world.snapshot().elapsed,at);
 return {events,checkpoint};
}

function assertSavedRetreatFacts(world,origin,retreat,departure){
 const state=world.snapshot(),[worker]=state.workers,[animal]=state.raid.animals;
 delete worker.nativeRouteAdmission;
 const home=admitted(world,'home-route')[0].resources;
 const path=[];
 for(let i=0;i<home.points.length;i+=2)path.push({x:home.points[i],z:home.points[i+1]});
 const {version,...birth}=origin.workerNativeAuthorityCheckpoint.encounter;
 const marker={...birth,version:11,
  homeProgram:{startTime:home.startTime,endTime:home.endTime,...home.origin,yaw:home.sourceRequest.pose.yaw,
   runPhase:home.rows[8],walkPhase:home.rows[9],carryPhase:home.rows[10],runRemaining:home.rows[13],
   exitRemaining:worker.recoveryExitRemaining,path},
  retreat:{startTime:retreat.worldBoundary.effectiveTime,endTime:retreat.endTime,
   x:retreat.x,z:retreat.z,yaw:retreat.yaw,phase:retreat.phase,impact:29218,departure}};
 const loaded=nativeEncounterCheckpointActors(state,marker);
 assert.deepEqual(loaded.marker,{...marker,version:12,confirmedCenterHits:3});
 assert.deepEqual(loaded.exit,animal.exit);
 assert.equal(loaded.target.hp,540);
 for(const change of [
  copy=>{copy.raid.animals[0].hitApplied=false;},
  copy=>{copy.events.find(event=>event.id==='event-29217').animalId='animal-9989';},
  copy=>{copy.events.find(event=>event.id==='event-29217').structureHit.previousHp++;},
  copy=>{copy.raid.animals[0].exit.x+=1;},
 ]){
  const invalid=structuredClone(state);
  change(invalid);
  assert.throws(()=>nativeEncounterCheckpointActors(invalid,marker),/Saved Farm birth/);
 }
 assert.throws(()=>nativeEncounterCheckpointActors(state,{...marker,retreat:{...marker.retreat,departure:departure?0:29219}}),
  /differs from its first impact or approach|differs from its final impact or departure/);
}

test('Desert reload during the first approach resumes the same three impacts, Home, Retreat and Idle',async()=>{
 const origin=load();
 let moving,arrived;
 try{
  moving=await restore(origin,{drawCropCohort:false});
  const {checkpoint}=await play(moving,stages[0][0],{checkpointAtArrival:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  assert.equal(stored.state.workerNativeAuthorityCheckpoint.encounter.version,12);
  assert.equal(stored.state.workerNativeAuthorityCheckpoint.encounter.confirmedCenterHits,0);
  arrived=await restore(stored.state);
  const expected=[
   ['AnimalLogicalHit','attack-29210',12.739999999999942],
   ['AnimalLogicalHit','attack-29213',17.319999999999844],
   ['AnimalLogicalHit','attack-29216',21.059999999999764],
   ['AnimalRetreating',undefined,21.079999999999764],
   ['RaidEnded',undefined,22.019999999999744],
  ];
  for(const world of [moving,arrived]){
   const events=[];
   if(world===moving){
    const retreatAt=stages[4][0],firstStepAt=expected[3][2];
    events.push(...(await play(world,retreatAt)).events);
    await untilProduction(world,()=>admitted(world,'animal-crop-route').length===4);
    const retreat=admitted(world,'animal-crop-route').at(-1);
    await world.present();await retreat.packet.presented;
    const frame=world.host.inspect().nativeRouteFrame;
    assert.equal(frame.worldBoundary.effectiveTime,retreatAt);
    const home=frame.bindings.find(row=>row.nativeHome?.actorId===900011);
    const animal=frame.bindings.find(row=>row.nativeAnimalCrop?.actorId===1000000);
    assert.equal(home?.nativeHome.bodyId,1);
    assert.equal(home.executionEpoch,stages[3][0]);
    assert.equal(home.relativeTime,floorFloat32(retreatAt-home.executionEpoch));
    assert.equal(animal?.nativeAnimalCrop.bodyId,2);
    assert.equal(animal.nativeAnimalCrop.purpose,'retreat');
    assert.equal(animal.nativeAnimalCrop.endTime,22.00550257231665);
    assert.equal(animal.relativeTime,0);
    const held=world.snapshot().raid.animals[0];
    assert.equal(held.status,'walking');
    assert.equal(held.hitApplied,true);
    assert.equal(held.attackId,'attack-29216');
    assertSavedRetreatFacts(world,origin,retreat.acquiredReference,0);
    events.push(...(await play(world,firstStepAt)).events);
    const running=world.snapshot().raid.animals[0];
    assert.equal(running.status,'retreating');
    assert.notEqual(running.heading,held.heading);
    assertSavedRetreatFacts(world,origin,retreat.acquiredReference,29219);
   }
   events.push(...(await play(world,stages.at(-1)[0])).events);
   assert.deepEqual(events.filter(e=>['AnimalLogicalHit','AnimalRetreating','RaidEnded','WorkerHit'].includes(e.type))
    .map(e=>[e.type,e.attackId,e.simulationTime]),expected);
   await untilProduction(world,()=>admitted(world,'idle-cycle').length===1);
   const idle=admitted(world,'idle-cycle')[0];
   await world.present();await idle.packet.presented;
   const frame=world.host.inspect().nativeRouteFrame,state=world.snapshot();
   assert.equal(frame.worldBoundary.effectiveTime,stages.at(-1)[0]);
   assert(frame.bindings.some(row=>row.nativeIdleCycle?.actorId===900011&&row.relativeTime===0));
   assert.equal(state.workers[0].status,'idle');
   assert.equal(state.workers[0].hits,1);
   assert.equal(state.structures[0].hp,540);
   assert.deepEqual(world.faults,[]);
  }
 }finally{await arrived?.close();await moving?.close();}
});

test('Desert reload in the first Strike27 preserves the attack and its remaining damage window',async()=>{
 const origin=load();
 let live,restored;
 try{
  live=await restore(origin);
  let at=stages[0][0];
  for(let i=0;i<10;i++)at+=.02;
  const {checkpoint}=await play(live,at,{checkpointAtArrival:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  const cut=stored.state.workerNativeAuthorityCheckpoint.encounter;
  assert.deepEqual([cut.version,cut.confirmedCenterHits],[12,0]);
  assert.equal(cut.strike.attackId,29210);
  assert.equal(cut.strike.start,stages[0][0]);
  assert.equal(stored.state.structures[0].hp,600);
  for(const change of [strike=>strike.attackId++,strike=>strike.end+=.02]){
   const invalid=structuredClone(stored.state);
   change(invalid.workerNativeAuthorityCheckpoint.encounter.strike);
   assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/differs from its confirmed action/);
  }
  restored=await restore(stored.state);
  assert.equal(restored.snapshot().rng,stored.state.rng);
  const resaved=await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  assert.equal(resaved.saveAvailable,true);
  assert.deepEqual(resaved.nativeAuthorityCheckpoint.encounter,cut);
  const {events}=await play(restored,stages.at(-1)[0],{resumedStrike:1});
  assert.deepEqual(events.filter(e=>e.type==='AnimalLogicalHit').map(e=>[e.attackId,e.simulationTime]),[
   ['attack-29210',12.739999999999942],['attack-29213',17.319999999999844],['attack-29216',21.059999999999764],
  ]);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.equal(events.filter(e=>e.type==='WorkerHit').length,0);
  assert.equal(restored.snapshot().workers[0].hits,1);
  assert.equal(restored.snapshot().structures[0].hp,540);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored?.close();await live?.close();}
});

test('Desert reload in the second Strike27 preserves the confirmed first impact through Fall and GetUp',async()=>{
 const origin=load(),cuts=[13.019999999999936,16.199999999999868];
 let live,restored;
 try{
  live=await restore(origin);
  for(const [index,at] of cuts.entries()){
   const {checkpoint}=await play(live,at,{checkpointAtArrival:true});
   const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
   assert.equal(stored.saved,true);
   const {state}=stored,cut=state.workerNativeAuthorityCheckpoint.encounter;
   assert.deepEqual([cut.version,cut.confirmedCenterHits],[12,1]);
   assert.equal(cut.strike.attackId,29213);
   assert.equal(cut.strike.previousImpact,29212);
   assert.equal(cut.strike.start,stages[1][0]);
   assert.equal(state.structures[0].hp,580);
   assert.equal(!!state.workers[0].recovery,index===1);
   const invalid=structuredClone(state);
   invalid.workerNativeAuthorityCheckpoint.encounter.strike.previousImpact--;
   assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/differs from its preceding impacts/);
   restored=await restore(state);
   assert.deepEqual(restored.snapshot().workers[0].recovery,state.workers[0].recovery);
   assert.deepEqual((await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true})).nativeAuthorityCheckpoint.encounter,cut);
   const {events}=await play(restored,stages.at(-1)[0],{resumedStrike:2});
   assert.deepEqual(events.filter(e=>['AnimalLogicalHit','AnimalRetreating','RaidEnded','WorkerHit'].includes(e.type))
    .map(e=>[e.type,e.attackId,e.simulationTime]),[
     ['AnimalLogicalHit','attack-29213',17.319999999999844],
     ['AnimalLogicalHit','attack-29216',21.059999999999764],
     ['AnimalRetreating',undefined,21.079999999999764],
     ['RaidEnded',undefined,22.019999999999744],
    ]);
   assert.equal(restored.snapshot().structures[0].hp,540);
   assert.equal(restored.snapshot().workers[0].hits,1);
   assert.deepEqual(restored.faults,[]);
   await restored.close();
   restored=null;
  }
 }finally{await restored?.close();await live?.close();}
});

test('Desert reload in the third Strike27 keeps that strike through GetUp and Home18',async()=>{
 const origin=load();
 let live,restored;
 try{
  live=await restore(origin);
  let at=stages[2][0];
  for(let i=0;i<5;i++)at+=.02;
  const {checkpoint}=await play(live,at,{checkpointAtArrival:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  const {state}=stored,cut=state.workerNativeAuthorityCheckpoint.encounter;
  assert.deepEqual([cut.version,cut.confirmedCenterHits],[12,2]);
  assert.equal(cut.strike.attackId,29216);
  assert.equal(cut.strike.previousImpact,29215);
  assert.equal(cut.strike.start,stages[2][0]);
  assert.equal(state.structures[0].hp,560);
  assert(state.workers[0].recovery);
  const invalid=structuredClone(state);
  invalid.events.find(event=>event.id==='event-29212').presentation.animal.x+=.1;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/differs from its preceding impacts/);
  restored=await restore(state);
  assert.deepEqual(restored.snapshot().workers[0].recovery,state.workers[0].recovery);
  assert.deepEqual((await restored.command({kind:'snapshot',nativeAuthorityCheckpoint:true})).nativeAuthorityCheckpoint.encounter,cut);
  const overlap=await play(restored,stages[3][0],{resumedStrike:3});
  await untilProduction(restored,()=>admitted(restored,'home-route').length===1);
  const home=admitted(restored,'home-route')[0];
  const attack=admitted(restored,'animal-crop-strike')[0].cropBinding;
  await restored.present();await home.packet.presented;
  const frame=restored.host.inspect().nativeRouteFrame;
  assert.equal(frame.worldBoundary.effectiveTime,stages[3][0]);
  assert(frame.bindings.some(row=>row.nativeHome?.bodyId===1&&row.relativeTime===0));
  const activeStrike=frame.bindings.find(row=>[attack.reference,attack.preparedReference].some(ref=>
   sameNativeAnimalCropReference(row.nativeAnimalCrop,ref)));
  assert.equal(activeStrike?.nativeAnimalCrop.bodyId,2);
  assert.equal(activeStrike.nativeAnimalCrop.restore.attackId,29216);
  assert(Math.abs(nativeAnimalStrikeClipAge(activeStrike.nativeAnimalCrop,activeStrike.relativeTime)-.22)<1e-7);
  const {events}=await play(restored,stages.at(-1)[0],{resumedStrike:3});
  assert.deepEqual([...overlap.events,...events].filter(e=>['AnimalLogicalHit','AnimalRetreating','RaidEnded','WorkerHit'].includes(e.type))
   .map(e=>[e.type,e.attackId,e.simulationTime]),[
    ['AnimalLogicalHit','attack-29216',21.059999999999764],
    ['AnimalRetreating',undefined,21.079999999999764],
    ['RaidEnded',undefined,22.019999999999744],
   ]);
  await untilProduction(restored,()=>admitted(restored,'idle-cycle').length===1);
  const idle=admitted(restored,'idle-cycle')[0];
  await restored.present();await idle.packet.presented;
  assert(restored.host.inspect().nativeRouteFrame.bindings.some(row=>
   row.nativeIdleCycle?.bodyId===1&&row.relativeTime===0));
  assert.equal(restored.snapshot().workers[0].status,'idle');
  assert.equal(restored.snapshot().structures[0].hp,540);
  assert.equal(restored.snapshot().workers[0].hits,1);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored?.close();await live?.close();}
});


// Both clips come from the normal RNG. With a 10 ms step the stationary
// strike starts before Fall ends, then spans GetUp and the Home handoff.
test('a short center clip can leave another attack inside Fall, including a cold restart',async t=>{
 const start=structuredClone(historical[1]);
 start.rng=58;
 let live,loaded;
 const advanceTo=async(world,done)=>{
  const facts=[];
  for(let i=0;i<1650;i++){
   await untilProduction(world,()=>!world.authority.nativeIntentProductionStatus().active);
   const state=world.snapshot();
   if(done(state))return {state,facts};
   const reply=await world.command({kind:'advance',seconds:.01,steps:1,nightFastForward:false});
   await world.present();
   for(const e of reply.events)if(['WorkerHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(e.type))
    facts.push([e.type,e.attackId,e.simulationTime]);
  }
  assert.fail('Encounter made no progress');
 };
 try{
  live=await restore(start);
  const first=await advanceTo(live,state=>state.raid?.animals[0].attackId==='attack-29216');
  assert.deepEqual(first.facts.map(e=>e[1]),['attack-29210','attack-29213']);
  const checkpoint=await live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const stored=prepareWorkerCheckpoint(checkpoint,{slotId:start.slotId,policy:{nativeAuthority:true},savedAt:123});
  assert.equal(stored.saved,true);
  const cut=stored.state.workerNativeAuthorityCheckpoint.encounter;
  assert.equal(cut.confirmedCenterHits,2);
  assert(stored.state.elapsed<cut.fallEnd&&cut.strike.end>cut.getUpEnd);
  loaded=await restore(stored.state);
  const idle=state=>state.workers[0].nativeRouteAdmission==='native-idle';
  let reference;
  for(const world of [live,loaded]){
   const {facts,state}=await advanceTo(world,idle);
   assert.deepEqual(facts.map(([kind,id])=>[kind,id]),[['AnimalLogicalHit','attack-29216'],['AnimalRetreating',undefined],['RaidEnded',undefined]]);
   assert(!state.raid);
   assert.equal(state.structures[0].hp,540);
   assert.equal(state.workers[0].hits,1);
   const {x,z,walkPhase}=state.workers[0];
   const outcome={facts,at:state.elapsed,x,z,walkPhase,rng:state.rng};
   if(reference)assert.deepEqual(outcome,reference);
   else reference=outcome;
   assert.deepEqual(world.faults,[]);
  }
  t.diagnostic(JSON.stringify({before:first.facts,cut:stored.state.elapsed,fallEnd:cut.fallEnd,...reference}));
 }finally{await loaded?.close();await live?.close();}
});

test('the first approach checkpoint rejects a different Fall clock or spawn identity',()=>{
 for(const change of [cut=>cut.fallEnd+=.1,cut=>{cut.hit+=10;cut.spawn+=10;}]){
  const state=load();
  change(state.workerNativeAuthorityCheckpoint.encounter);
  assert.throws(()=>savedNativeAuthorityOptions(serialize(state)),/differs from its first impact or approach/);
 }
});

test('Desert reload in Home18 admits the saved corridor and last Strike27 together',async()=>{
 const origin=load();
 let live,loaded,release;
 try{
  live=await restore(origin);
  for(const cutAt of [17.57999999999984,19.999999999999787]){
   const {checkpoint}=await play(live,cutAt,{checkpointAtArrival:true});
   assert.equal(checkpoint.saveAvailable,true);
   const stored=prepareWorkerCheckpoint(checkpoint,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
   assert.equal(stored.saved,true);
   const cut=stored.state.workerNativeAuthorityCheckpoint.encounter;
   assert.deepEqual([cut.version,cut.confirmedCenterHits],[12,2]);
   assert.equal(cut.homeProgram.startTime,stages[3][0]);
   assert.equal(cut.homeProgram.endTime,24.489619796780985);
   assert.equal(cut.homeProgram.exitRemaining>0,cutAt<18);
   assert.equal(cut.strike.attackId,29216);

   const corrupt=structuredClone(stored.state);
   corrupt.workerNativeAuthorityCheckpoint.encounter.homeProgram.path[0].x=Math.fround(cut.homeProgram.path[0].x+.01);
   const corruptOptions=savedNativeAuthorityOptions(serialize(corrupt));
   await assert.rejects(nativeProductionAuthority(corrupt,{...corruptOptions,emptyBeastPhysics:true,drawCropCohort:true}),
    /could not rebuild the animal action/);

   let ready;
   const held=new Promise(resolve=>{release=resolve;});
   loaded=await nativeProductionAuthority(stored.state,{...savedNativeAuthorityOptions(serialize(stored.state)),
    attach:false,emptyBeastPhysics:true,drawCropCohort:true,async onReady(record){
     if(record.kind==='home-route'&&!ready){ready=record;await held;}
    }});
   await loaded.command({kind:'pause',reason:'loading-reveal'});
   await loaded.attach();
   await untilProduction(loaded,()=>!!ready);
   assert.equal(admitted(loaded,'animal-crop-strike').length,1);
   assert.equal(ready.committed,false);
   const waiting=await advance(loaded);
   assert.equal(waiting.stepsExecuted,0);
   assert.equal(waiting.elapsed,cutAt);
   release();
   await untilProduction(loaded,()=>admitted(loaded,'home-route').length===1);
   const [home]=admitted(loaded,'home-route');
   await loaded.present();await home.packet.presented;
   const startup=await publishEncounterMotionStartup({
    cut:encounterMotionStartup(stored.state),runtime:{submit:loaded.command},isCurrent:()=>true,
    client:{inspect:()=>({drawExecution:{consumer:loaded.host.inspect()}})},
   });
   assert.equal(startup.home.nativeHome.worldBoundary.effectiveTime,cutAt);
   assert.equal(startup.home.relativeTime,0);
   assert.equal(startup.animal.nativeAnimalCrop.restore.attackId,cut.strike.attackId);
   assert(Math.abs(nativeAnimalStrikeClipAge(startup.animal.nativeAnimalCrop,startup.animal.relativeTime)-(cutAt-cut.strike.start))<1e-7);
   const again=await loaded.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   assert.deepEqual(again.nativeAuthorityCheckpoint.encounter,cut);
   await loaded.command({kind:'resume',reason:'loading-reveal'});

   const {events}=await play(loaded,stages.at(-1)[0],{resumedStrike:3});
   assert.deepEqual(events.filter(e=>['AnimalLogicalHit','AnimalRetreating','RaidEnded','WorkerHit'].includes(e.type))
    .map(e=>[e.type,e.attackId,e.simulationTime]),[
     ['AnimalLogicalHit','attack-29216',21.059999999999764],
     ['AnimalRetreating',undefined,21.079999999999764],
     ['RaidEnded',undefined,22.019999999999744],
    ]);
   assert.equal(loaded.snapshot().structures[0].hp,540);
   await untilProduction(loaded,()=>admitted(loaded,'idle-cycle').length===1);
   assert.deepEqual(loaded.faults,[]);
   await loaded.close();loaded=null;release=null;
  }
 }finally{
  release?.();
  await loaded?.close();
  await live?.close();
 }
});

async function replaceRetreatDraw(world,startup,marker,releaseObsoletePreparation,lateAck){
 const holdId=30,at=startup.clock.committedThrough;
 const holding=world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
 holding.catch(()=>{});
 world.retireResourceEndpoint();releaseObsoletePreparation?.();await world.host.dispose();
 const hold=await holding;
 const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
 assert(retired.terminal&&retired.callbacksSettled);
 const route=await world.authority.terminalWorkerRoute({lossHoldId:holdId});
 const homeRoute={kind:18,actorId:marker.workerId};
 assert.deepEqual(route,startup.animal?{version:2,members:[homeRoute,{kind:26,actorId:marker.animalId}]}:
  startup.home?homeRoute:{version:2,pendingFlight:true,members:[]});
 const publishHome=startup.unpublishedHome===true;
 assert.equal(world.authority.needsTaskLossPublication(hold),publishHome);
 if(publishHome){
  const sequence=world.authority.nativeIntentProductionStatus().publicationSequence+1;
  assert.throws(()=>world.authority.execute({kind:'snapshot',sequence,nativeTaskLossHold:holdId-1}),/Acquired Home is held/);
  const cut=await world.command({kind:'snapshot',nativeTaskLossHold:holdId});
  assert.deepEqual(cut.taskRecoveryCut,{version:1,holdId,worldBoundary:startup.worldBoundary});
  assert.equal(cut.elapsed,at);
  const [worker]=JSON.parse(cut.snapshot).workers;
  assert.equal(worker.nativeRouteAdmission,'native-home');
  assert.equal(world.authority.needsTaskLossPublication(hold),false);
 }

 const ports=new MessageChannel();
 const replacement=await drawFixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1,nativeFarmArrivalVersion:1,nativeIdleCycleVersion:1}},
  {intentControl:{port:ports.port2,session:'production-control',recoveryHold:holdId}});
 let attached=false;
 try{
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(ports.port1,'production-control',holdId,hold,route);
  const [home,retreat]=source.members??[source],worldBoundary=source.members?source.worldBoundary:home.resources.worldBoundary;
  const groups=[],cropGroups=[],expected=[];
  if(home){
   const homeRef=home.resources.nativeHomeRouteBinding.reference,epoch=homeRef.worldBoundary.effectiveTime;
   assert(nativeHomeRouteAttestationCovers(home.execution.binding,startup.home.nativeHome));
   assert.equal(home.execution.executedThrough,at);
   replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,semantic:'relative',epoch,
    resourceEnd:nativeClockResourceEnd(epoch,homeRef.endTime),nativeHome:homeRef});
   groups.push(replacement.group);expected.push([home.execution.binding.assignmentSequence,homeRef,0]);
  }
  if(retreat){
   const retreatRef=retreat.resources.nativeAnimalCropRouteBinding.reference;
   assert([retreatRef,retreat.execution.binding.preparedReference].some(ref=>sameNativeAnimalCropReference(ref,startup.animal.nativeAnimalCrop)));
   assert.equal(retreat.execution.executedThrough,at);
   const buffer=replacement.client.device.createBuffer({size:16,usage:72});
   const cropGroup=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   const epoch=retreatRef.worldBoundary.effectiveTime;
   replacement.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,
    resourceEnd:nativeClockResourceEnd(epoch,retreatRef.endTime),nativeAnimalCrop:retreatRef});
   groups.push(cropGroup);cropGroups.push({ref:retreatRef,group:cropGroup});
   expected.push([retreat.execution.binding.assignmentSequence,retreatRef,0]);
  }
  if(lateAck)await lateAck();
  await assert.rejects(world.authority.checkHeldDraw(holdId,hold,route),/Missing submitted worker route/);
  const metadata={nativeWorldBoundary:worldBoundary,clock:{...world.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}};
  if(!home){
   assert.equal(source.pendingFlight.home.actorId,marker.workerId);
   assert.equal(source.pendingFlight.animal.actorId,marker.animalId);
   assert.equal(source.pendingFlight.animal.purpose,'retreat');
   assert.equal(source.pendingFlight.at,at);
   const foreign={...source.pendingFlight,animal:{...source.pendingFlight.animal,targetX:source.pendingFlight.animal.targetX+.125}};
   await assert.rejects(replacement.frame(0,{...metadata,recoveredPendingFlight:foreign},groups),
    /Replacement requires its bound worker clock/);
   metadata.recoveredPendingFlight=source.pendingFlight;
  }
  const submitted=replacement.frame(0,metadata,groups);
  await flush();await replacement.host.idle();replacement.host.present();await submitted;
  const witness=await world.authority.checkHeldDraw(holdId,hold,route);
  assert.deepEqual((witness.members??[witness]).map(row=>[row.assignmentSequence,row.nativeHome??row.nativeAnimalCrop,row.relativeTime]),expected);
  await world.attachRecoveredResources(replacement,{cropGroups});
  assert(world.authority.resumeNativeIntentProduction(hold));
  attached=true;
  return {host:replacement.host,close(){ports.port1.close();ports.port2.close();},uploadRetiredHomeClock(){
   replacement.client.device.queue.writeBuffer(replacement.buffer,0,new Float32Array([0]));
  }};
 }finally{
  if(!attached){replacement.client.dispose();await replacement.host.dispose();ports.port1.close();ports.port2.close();}
 }
}

test('Desert reload during Retreat recovers before Home and on either side of Retreat admission',async()=>{
 const origin=load(),retreatAt=stages[4][0],idleAt=stages.at(-1)[0];
 let live,loaded,releaseHome,releaseRetreat,releaseFarm,replacement;
 try{
  live=await restore(origin,{drawCropCohort:false});
  // Reserved cut 18 fixed ticks inside both programs, away from either boundary.
  let interior=retreatAt;
  for(let i=0;i<18;i++)interior+=.02;
  for(const [cutAt,loss] of [[retreatAt,'submitted'],[retreatAt,'pair'],[retreatAt,'home-ready'],[retreatAt,'retreat-ready'],[retreatAt,'unpublished-home'],[interior,'pair'],[21.999999999999744,'pair']]){
   const unpublishedHome=loss==='unpublished-home';
   await play(live,cutAt);
   await untilProduction(live,()=>admitted(live,'animal-crop-route').length===4);
   const snapshot=await live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   assert.equal(snapshot.saveAvailable,true);
   const {state,saved}=prepareWorkerCheckpoint(snapshot,{slotId:origin.slotId,policy:{nativeAuthority:true},savedAt:123});
   const cut=state.workerNativeAuthorityCheckpoint.encounter;
   assert.equal(saved,true);
   assert.deepEqual([cut.version,cut.confirmedCenterHits],[12,3]);
   assert.equal(cut.retreat.departure,cutAt===retreatAt?0:29219);

   let home,retreat,farm;
   const heldHome=new Promise(resolve=>{releaseHome=resolve;});
   const heldRetreat=new Promise(resolve=>{releaseRetreat=resolve;});
   const heldFarm=new Promise(resolve=>{releaseFarm=resolve;});
   loaded=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(serialize(state)),attach:false,emptyBeastPhysics:true,drawAllFarmActors:true,
    onPrepare(record){if(record.kind==='farm-arrival')record.beforeDraw=replacement.uploadRetiredHomeClock;},
    async onReady(record){
     if(record.kind==='home-route'){home=record;await heldHome;}
     if(record.kind==='animal-crop-route'){retreat=record;await heldRetreat;}
     if(record.kind==='farm-arrival'){farm=record;await heldFarm;}
    }});
   await loaded.command({kind:'pause',reason:'loading-reveal'});
   await loaded.attach();
   await untilProduction(loaded,()=>!!home);
   assert.equal(admitted(loaded,'animal-crop-route').length,0);
   assert.equal((await advance(loaded)).stepsExecuted,0);
   assert.equal(loaded.snapshot().elapsed,cutAt);
   if(cutAt===interior){
    await new Promise(resolve=>setTimeout(resolve,550));
    const blocked=await loaded.command({kind:'advance',seconds:.02,steps:8,nightFastForward:true});
    assert.equal(blocked.stepsExecuted,0);
    assert.equal(loaded.snapshot().elapsed,cutAt);
    assert.equal(home.committed,false);
   }
   if(loss==='home-ready'){
    const obsolete=home;
    replacement=await replaceRetreatDraw(loaded,{clock:{committedThrough:cutAt}},cut,releaseHome);
    await untilProduction(loaded,()=>home!==obsolete);
    assert.equal(obsolete.committed,false);
    assert.equal(home.resources.sourceRequest.requestSequence,obsolete.resources.sourceRequest.requestSequence);
    assert(home.resources.worldBoundary.ticket>obsolete.resources.worldBoundary.ticket);
   }
   releaseHome();
   await untilProduction(loaded,()=>home.committed,{publish:!unpublishedHome});
   await loaded.present();await home.packet.presented;
   if(!unpublishedHome)await untilProduction(loaded,()=>!!retreat);
   if(loss==='retreat-ready'||unpublishedHome){
    const obsolete=retreat,frame=loaded.host.inspect().nativeRouteFrame;
    const home=frame.bindings.find(row=>row.nativeHome&&row.semantic==='relative');
    assert(home&&!frame.bindings.some(row=>row.nativeAnimalCrop));
    if(unpublishedHome)assert.equal(obsolete,undefined);
    replacement=await replaceRetreatDraw(loaded,{home,clock:{committedThrough:cutAt},worldBoundary:frame.worldBoundary,unpublishedHome},cut,releaseRetreat);
    await untilProduction(loaded,()=>retreat!==obsolete);
    if(obsolete){
     assert.equal(obsolete.committed,false);
     assert.equal(retreat.resources.reference.requestSequence,obsolete.resources.reference.requestSequence);
    }
   }else{
    assert.equal((await advance(loaded)).stepsExecuted,0);
    assert.equal(loaded.snapshot().elapsed,cutAt);
   }
   // Withhold the actual Host receipt after queue.submit. Deliver it to
   // the retired client after attaching the new Draw, before its first draw.
   let lateAck,receipt,settled=false;
   if(loss==='submitted'){
    const port=loaded.producerPort,receive=port.onmessage;
    retreat.packet.presented.then(()=>{settled=true;},()=>{settled=true;});
    port.onmessage=event=>{
     if(event.data.type!=='presented'||event.data.sequence!==retreat.packet.sequence)return receive.call(port,event);
     assert(!receipt);
     receipt=event;
    };
    lateAck=async()=>{
     assert(receipt);
     port.onmessage=receive;
     receive.call(port,receipt);
     await flush();
     assert(settled);
    };
   }
   releaseRetreat();
   await untilProduction(loaded,()=>retreat.committed);
   await loaded.present();
   if(lateAck){
    assert(receipt);
    assert.equal(settled,false);
    assert.equal(loaded.host.inspect().nativeRouteFrame.sequence,receipt.data.sequence);
   }else await retreat.packet.presented;
   const startup=await publishEncounterMotionStartup({cut:encounterMotionStartup(state),runtime:{submit:loaded.command},isCurrent:()=>true,
    client:{inspect:()=>({drawExecution:{consumer:(replacement?.host??loaded.host).inspect()}})}});
   assert.equal(startup.animal.nativeAnimalCrop.endTime,cut.retreat.endTime);
   assert.equal(startup.home.nativeHome.endTime,cut.homeProgram.endTime);
   assert.equal(startup.animal.relativeTime,0);
   assert.equal(startup.home.relativeTime,0);
   const repeat=await loaded.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   assert.deepEqual(repeat.nativeAuthorityCheckpoint.encounter,cut);
   if(!replacement)replacement=await replaceRetreatDraw(loaded,startup,cut,undefined,lateAck);
   assert.equal(loaded.snapshot().elapsed,cutAt);

   await loaded.command({kind:'resume',reason:'loading-reveal'});
   const raidEnd=22.019999999999744;
   const {events}=await play(loaded,raidEnd,{resumedStrike:3});
   await untilProduction(loaded,()=>!!farm);
   const beforeFarm=await loaded.command({kind:'snapshot'});
   assert.equal(beforeFarm.elapsed,raidEnd);
   assert.equal(farm.committed,false);
   releaseFarm();
   await untilProduction(loaded,()=>farm.committed);
   const afterFarm=await loaded.command({kind:'snapshot'});
   assert.equal(afterFarm.elapsed,raidEnd);
   events.push(...(await play(loaded,idleAt,{resumedStrike:3})).events);
   assert.deepEqual(events.filter(e=>['AnimalLogicalHit','WorkerHit','AnimalRetreating','RaidEnded'].includes(e.type))
    .map(e=>[e.type,e.simulationTime]),[
     ...(cut.retreat.departure?[]:[['AnimalRetreating',21.079999999999764]]),
     ['RaidEnded',raidEnd],
    ]);
   await untilProduction(loaded,()=>admitted(loaded,'idle-cycle').length===1);
   const [idle]=admitted(loaded,'idle-cycle');
   await loaded.present();await idle.packet.presented;
   assert.equal(loaded.snapshot().structures[0].hp,540);
   assert.equal(loaded.snapshot().workers[0].status,'idle');
   assert.equal(loaded.snapshot().workers[0].hits,1);
   assert(!loaded.snapshot().raid);
   assert.deepEqual(loaded.faults,[]);
   await loaded.close();loaded=null;replacement.close();replacement=null;
  }
 }finally{releaseHome?.();releaseRetreat?.();releaseFarm?.();await loaded?.close();replacement?.close();await live?.close();}
});

test('Game reference with the same short clip closes the raid and resumes civil life',async t=>{
 const state=structuredClone(historical[1]);
 state.rng=58;
 const {chunkKeys}=state.workerNativeAuthorityCheckpoint;
 delete state.workerNativeAuthorityCheckpoint;
 const w=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:false,emptyBeastPhysics:true});
 try {
  const events=[];
  for(let i=0;i<2000;i++){
   const reply=await w.command({kind:'advance',seconds:.01,steps:1,nightFastForward:false});
   events.push(...reply.events);
   const v=JSON.parse(reply.snapshot);
   if(!v.raid&&v.workers[0].status==='idle')break;
   for(const key of reply.residency?.missing??[])await w.command({kind:'addChunk',key});
  }
  const v=w.snapshot();
  assert(!v.raid);
  assert.equal(v.workers[0].status,'idle');
  assert.equal(v.workers[0].hits,1);
  assert.equal(v.structures[0].hp,540);
  const hits=events.filter(e=>e.type==='AnimalLogicalHit');
  assert.equal(new Set(hits.map(e=>e.attackId)).size,3);
  assert(hits.every(e=>e.targetId===v.structures[0].id));
  const facts=events.filter(e=>['WorkerHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(e.type));
  assert.deepEqual(facts.map(e=>e.type),[...Array(3).fill('AnimalLogicalHit'),'AnimalRetreating','RaidEnded']);
  assert.equal(w.records.length,0);
  t.diagnostic(JSON.stringify({reference:facts.map(e=>[e.type,e.simulationTime]),at:v.elapsed,rng:v.rng}));
 }finally{await w.close();}
});
