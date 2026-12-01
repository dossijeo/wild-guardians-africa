import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {planNight} from '../src/simulation/raids.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const gateOf=state=>state.structures.find(s=>s.id==='structure-7');

function nightFixture({closedGate=false}={}){
 const fixture=gunzipSync(readFileSync(new URL('./fixtures/desierto712-enclosure-before-home.json.gz',import.meta.url))).toString();
 const state=deserialize(fixture);
 state.time=299.80;
 state.workers[0].profile='olderFemale';
 if(closedGate)gateOf(state).gateOpen=0;
 planNight(state);
 state.nightPlan.at=323;
 return state;
}

async function open(save,options={}){
 return nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),
  emptyBeastPhysics:true,drawFarmGate:true,...options});
}

async function saveCheckpoint(world,slotId){
 const snapshot=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
 const disk=prepareWorkerCheckpoint(snapshot,{slotId,policy:{nativeAuthority:true},savedAt:0});
 assert.equal(disk.saved,true,disk.reason);
 return disk.state;
}

async function saveCivilHome(initial){
 const civil=await open(serialize(initial));
 try{
  await untilProduction(civil,()=>civil.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  for(let turn=0;turn<40;turn++){
   await civil.present();
   const next=await civil.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true});
   const state=JSON.parse(next.snapshot);
   if(state.time>300&&state.workers[0].nativeRouteAdmission==='native-home')return await saveCheckpoint(civil,state.slotId);
  }
  assert.fail('the civil Home must acquire before making a checkpoint');
 }finally{await civil.close();}
}

async function playNight(world,observe){
 const events=[];
 let current,shared;
 for(let i=0;i<1600;i++){
  let done=false;
  const command=Promise.resolve(world.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true,
   captureClockSegments:true})).finally(()=>{done=true;});
  command.catch(()=>{});
  for(let turn=0;turn<2000&&!done;turn++)await world.present();
  assert(done,'advance must resolve while Draw presents');
  const result=await command;
  assert.equal(result.rejection,undefined);
  await world.present();
  for(const key of result.residency?.missing??[])await world.command({kind:'addChunk',key});
  current=JSON.parse(result.snapshot);
  const frame=world.host.inspect().nativeRouteFrame;
  const home=frame?.bindings.find(binding=>binding.nativeHome&&binding.semantic==='relative');
  const animal=frame?.bindings.find(binding=>binding.nativeAnimalCrop?.kind===26);
  if(home&&animal&&!shared)shared={home,animal};
  await observe?.({current,frame,home,animal});
  events.push(...result.events);
  if(events.some(event=>event.type==='RaidEnded'))break;
 }
 assert.deepEqual(world.faults,[]);
 assert.deepEqual(world.errors,[]);
 assert.equal(current.raid,null);
 assert.equal(current.workers[0].status,'home');
 assert.equal(current.workers[0].hits,0);
 assert.equal(gateOf(current).gateOpen,1);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[580,560]);
 const hits=events.filter(event=>event.type==='AnimalLogicalHit');
 assert.equal(hits.length,2);
 assert.notEqual(hits[0].attackId,hits[1].attackId);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
 assert(shared,'the acquired Home and center approach must draw together');
 assert.equal(shared.animal.nativeAnimalCrop.purpose,'center');
 assert.equal(shared.animal.relativeTime,0);
 assert.notEqual(shared.home.nativeHome.bodyId,shared.animal.nativeAnimalCrop.bodyId);
 return {events,shared};
}

test('a Desert night raid reissues Home from its completed gate crossing and restores the shared flight',{timeout:90000},async()=>{
 const initial=nightFixture();
 const world=await open(serialize(initial));
 const permits=[],invalidated=[];
 const send=world.controlPort.postMessage;
 world.controlPort.postMessage=message=>{
  if(message.type==='RouteInvalidated')invalidated.push(message);
  if(message.type==='IntentClock')permits.push(message);
  send(message);
 };
 let disk,firstEpoch,gatedDraw;
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  const {events,shared}=await playNight(world,async({current,frame,home,animal})=>{
   if(!gatedDraw&&!current.raid&&home&&frame.bindings.some(binding=>binding.nativeGate?.gateId===7))gatedDraw=home;
   if(disk||!current.raid||!home?.nativeHome.sourceRequest.homeFlightSourceSequence||!animal)return;
   disk=await saveCheckpoint(world,initial.slotId);
  });
  const spawn=events.find(event=>event.type==='RaidSpawned'),end=events.find(event=>event.type==='RaidEnded');
  const normal=world.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  const source=shared.home.nativeHome.sourceRequest;
  assert.deepEqual(normal.gates.map(gate=>gate.gateId),[7]);
  assert.equal(source.bodyId,normal.nativeHome.bodyId);
  assert.equal(gatedDraw?.nativeHome.bodyId,source.bodyId);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.equal(source.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert(invalidated.some(message=>message.actorId===source.actorId&&message.sequence===source.requestSequence));
  assert(permits.some(permit=>permit.rate===5&&permit.committedThrough<spawn.simulationTime));
  for(const [event,rate] of [[spawn,1],[end,5]])assert(permits.some(permit=>
   permit.rate===rate&&Math.abs(permit.committedThrough-event.simulationTime)<1e-8));
  assert.equal(world.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  firstEpoch=shared.home.nativeHome.worldBoundary.authorityEpoch;
 }finally{await world.close();}

 assert(disk);
 const {raidFlight}=disk.workerNativeAuthorityCheckpoint;
 assert.deepEqual(raidFlight.gate,{id:'structure-7',opening:1,reservedByHome:false});
 const restored=await open(serialize(disk));
 try{
  const {events,shared}=await playNight(restored);
  assert.notEqual(shared.home.nativeHome.worldBoundary.authorityEpoch,firstEpoch);
  assert.equal(shared.home.nativeHome.worldBoundary.authorityEpoch,shared.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
 }finally{await restored.close();}
});

test('a Desert night raid reissues the occupied open gate crossing from the same Home body',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture());
 // Put the planned spawn at the exact elapsed time when the body crosses the aperture.
 checkpoint.time=checkpoint.nightPlan.at-(255.80-checkpoint.elapsed);

 let held,heldAt,released=false,disk;
 const world=await open(serialize(checkpoint),{onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held)
   return new Promise(release=>{held={record,release};});
 }});
 try{
  const {events,shared}=await playNight(world,async({current,frame,home,animal})=>{
   if(held&&!released){
    heldAt??=current.elapsed;
    const worker=current.workers[0],source=held.record.resources.nativeHome.sourceRequest;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    assert.equal(gateOf(current).gateOpen,1);
    for(const key of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(worker[key],source.pose[key]);
    assert.equal(worker.heading,source.pose.yaw);
    assert.equal(held.record.committed,false);
    if(current.elapsed-heldAt>.2){released=true;held.release();}
   }
   if(!disk&&home?.nativeHome.sourceRequest.raidSpawnSequence&&animal){
    assert(frame.bindings.some(row=>row.nativeGate?.gateId===7));
    disk=await saveCheckpoint(world,current.slotId);
   }
  });
  assert(released&&held.record.committed);
  const spawn=events.find(event=>event.type==='RaidSpawned');
  const normal=world.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  const gate=gateOf(checkpoint),source=shared.home.nativeHome.sourceRequest;
  assert.equal(source.bodyId,normal.nativeHome.bodyId);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.equal(source.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert(Math.abs(source.pose.x-gate.x)<.2&&Math.abs(source.pose.z-gate.z)<source.pose.radius,
   `Birth pose (${source.pose.x}, ${source.pose.z}) must overlap the gate plane (${gate.x}, ${gate.z})`);
  assert.deepEqual(normal.gates.map(row=>row.gateId),[7]);
  assert.deepEqual(held.record.resources.gates.map(row=>row.gateId),[7]);
 }finally{held?.release();await world.close();}

 assert(disk);
 const {raidFlight}=disk.workerNativeAuthorityCheckpoint;
 assert.deepEqual(raidFlight.gate,{id:'structure-7',opening:1});
 const restored=await open(serialize(disk));
 try{
  const {events,shared}=await playNight(restored);
  assert.equal(shared.home.nativeHome.worldBoundary.authorityEpoch,shared.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
 }finally{await restored.close();}
});

test('a Desert night raid keeps the civil opening motor while Home18 waits for READY',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=checkpoint.nightPlan.at-(252.02-checkpoint.elapsed);
 let held,heldAt,released=false,first;
 const opened=[],gateDraws=[];
 const world=await open(serialize(checkpoint),{onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held)
   return new Promise(release=>{held={record,release};});
 }});
 try{
  const {events,shared}=await playNight(world,({current,frame,home})=>{
   const worker=current.workers[0];
   if(!current.raid||worker.nativeRouteAdmission!=='pending-raid-flight-resources')return;
   const opening=gateOf(current).gateOpen;
   if(!first){
    assert(opening>0&&opening<1,'the live motor must be opening at the handoff');
    first={elapsed:current.elapsed,opening,x:worker.x,z:worker.z,phase:worker.walkPhase};
   }
   assert(Math.abs(opening-Math.min(1,first.opening+(current.elapsed-first.elapsed)/.6))<1e-8);
   assert.deepEqual([worker.x,worker.z,worker.walkPhase],[first.x,first.z,first.phase]);
   opened.push(opening);
   const gate=frame?.bindings.find(row=>row.nativeGate?.gateId===7);
   if(gate&&home&&!home.nativeHome.sourceRequest.raidSpawnSequence&&gate.elapsed>=first.elapsed)
    gateDraws.push({sequence:frame.sequence,elapsed:gate.elapsed,age:home.relativeTime,epoch:home.executionEpoch});
   if(held&&!released){
    heldAt??=current.elapsed;
    assert.equal(held.record.committed,false);
    if(current.elapsed-heldAt>.65){released=true;held.release();}
   }
  });
  assert(released&&opened.includes(1));
  assert(held.record.aborted,'the prepared moving-gate rows must expire when their motor interval changes');
  const normal=world.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  const successor=world.records.findLast(row=>row.kind==='home-route'&&row.committed).resources;
  const spawn=events.find(event=>event.type==='RaidSpawned'),source=shared.home.nativeHome.sourceRequest;
  assert.equal(source.bodyId,normal.nativeHome.bodyId);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.deepEqual(successor.gates.map(row=>row.gateId),[7]);
  const openingEnd=first.elapsed+(1-first.opening)*.6;
  const openingDraws=gateDraws.filter(draw=>draw.elapsed<openingEnd);
  assert(new Set(openingDraws.map(draw=>draw.elapsed)).size>=2,'Draw must advance the leaf under pending Home18');
  for(const sample of openingDraws){
   assert.equal(sample.sequence,openingDraws[0].sequence);
   assert.equal(sample.age,floorFloat32(spawn.simulationTime-sample.epoch));
  }
 }finally{held?.release();await world.close();}
});
