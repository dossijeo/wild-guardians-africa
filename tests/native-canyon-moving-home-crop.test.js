import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {canyonOpening} from './helpers/native-canyon-opening.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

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

 let releaseCivilHome,settled=false;
 const openingCold=await nativeProductionAuthority(prebirth,{...savedNativeAuthorityOptions(serialize(prebirth)),onReady(record){
  if(record.kind==='home-route'&&!releaseCivilHome)return new Promise(resolve=>releaseCivilHome=resolve);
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
 }finally{releaseCivilHome?.();await openingCold.close();}

 const saved=disk.state;
 const cold=await nativeProductionAuthority(saved,savedNativeAuthorityOptions(serialize(saved)));
 try{
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='animal-crop-strike'&&row.committed));
  const current=cold.snapshot(),{home,animal}=bindings(cold.host.inspect().nativeRouteFrame);
  assert(home&&animal);
  assert.deepEqual(workerPose(current.workers[0]),workerPose(saved.workers[0]));
  assert.deepEqual(animalPose(current.raid.animals[0]),animalPose(saved.raid.animals[0]));
  assert.equal(current.raid.animals[0].attackId,saved.raid.animals[0].attackId);
  assert.equal(animal.relativeTime,0);
  assert.notEqual(animal.nativeAnimalCrop.worldBoundary.authorityEpoch,sharedStrike.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  const observed=[];
  for(let i=0;i<350&&!observed.some(event=>event.type==='RaidEnded');i++){
   await cold.present();
   const reply=await cold.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   observed.push(...reply.events);
  }
  assert.deepEqual(observed.filter(event=>event.type==='AnimalLogicalHit').map(event=>event.targetId),[saved.plants[0].id,center.id]);
  assert.equal(observed.filter(event=>event.type==='RaidEnded').length,1);
  assert.deepEqual(cold.faults,[]);
 }finally{await cold.close();}
});
