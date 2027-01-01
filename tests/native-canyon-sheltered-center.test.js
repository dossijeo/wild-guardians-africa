import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {nativeCenterAttackCohort,nativeShelteredCenterActor,nativeShelteredNightCenterTarget} from '../src/simulation/raids.js';
import {canyonOpening} from './helpers/native-canyon-opening.js';

const pose=actor=>[actor.x,actor.z,actor.heading,actor.runPhase,actor.walkPhase,actor.carryPhase,actor.runRemaining];

// Keep both layouts. The exposed eastern plot is reachable before the center,
// while the two western plots leave the center as the first target.
for(const [title,offsets,cropFirst] of [
 ['the first Canyon raid admits the center selected around two living paid crops',[[-6,-7],[-7,-5]],false],
 ['the first Canyon raid exhausts its crop quota then strikes the center',[[6,4],[-6,-7]],true]
])test(title,{timeout:90000},async t=>{
 const opening=await canyonOpening('native-first-night-paid-crops');
 const {state:initial,center,chunkKeys,navigationView}=opening;
 let ready,release;
 const drawn=new Map(),events=[];
 const f=await nativeProductionAuthority(initial,{chunkKeys,navigationView,nativeWorkerLifecycle:true,drawCropCohort:true,
  onReady(record){
   if(record.kind==='animal-crop-route'&&!ready){ready=record;return new Promise(resolve=>release=resolve);}
  }});
 try{
  const plots=[];
  for(const [dx,dz] of offsets){
   const purchase=await f.command({kind:'plant',id:`initial-platano-${dx}-${dz}`,species:'platano',x:center.x+dx,z:center.z+dz});
   assert.equal(purchase.value,true,purchase.rejection);
   plots.push(purchase.events.find(event=>event.type==='CropPlaced').targetId);
  }
  await f.command({kind:'pause',reason:'hiring'});
  const hire=await f.command({kind:'hire',id:'paid-young-male',selection:{youngMale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'),hire.rejection);
  const paid=f.snapshot().ledger;
  let state=f.snapshot(),checkedBirth=false;
  for(let i=0;i<1800&&!events.some(event=>event.type==='RaidEnded');i++){
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(ready&&!checkedBirth){
    state=f.snapshot();
    const [animal]=state.raid.animals,[worker]=state.workers,site=state.structures[0];
    assert.equal(worker.status,'home');
    assert.equal(animal.targetId,cropFirst?plots[0]:center.id);
    assert(state.plants.every(plant=>plant.alive));
    assert.equal(state.raid.introCropLimit,1);
    assert.equal(nativeCenterAttackCohort(state),false);
    assert.equal(nativeShelteredCenterActor(state,animal),!cropFirst);
    assert.equal(nativeShelteredNightCenterTarget(state,animal,state.plants[0]),false);
    assert.equal(nativeShelteredNightCenterTarget({...state,workers:[{...worker,status:'returning'}]},animal,site),false);
    const before=pose(animal);
    const waiting=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    events.push(...waiting.events);
    assert.deepEqual(pose(JSON.parse(waiting.snapshot).raid.animals[0]),before);
    assert.equal(ready.committed,false);
    release();
    checkedBirth=true;
   }
   const draw=f.host.inspect().nativeRouteFrame;
   const binding=draw?.bindings.find(row=>row.nativeAnimalCrop&&row.semantic==='relative');
   if(binding&&!drawn.has(draw.worldBoundary.ticket))drawn.set(draw.worldBoundary.ticket,binding);
   const reply=await f.command({kind:'advance',seconds:.05,steps:state.time<289?16:state.time<300?4:2,nightFastForward:true});
   state=JSON.parse(reply.snapshot);
   events.push(...reply.events);
   for(const key of reply.residency?.missing??[])await f.command({kind:'addChunk',key});
  }
  assert(checkedBirth);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.deepEqual(hits.map(event=>event.targetId),[cropFirst?plots[0]:center.id,center.id]);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,2);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.deepEqual(state.plants.filter(plant=>plant.alive).map(plant=>plant.id),cropFirst?[plots[1]]:plots);
  assert.equal(state.structures[0].hp,cropFirst?580:560);
  assert.deepEqual(state.ledger,paid);
  const acquisitions=[...drawn.values()];
  const first=cropFirst?undefined:'center';
  assert.deepEqual(acquisitions.map(row=>row.nativeAnimalCrop.purpose),[first,first,'center','center','retreat']);
  if(cropFirst){
   assert.deepEqual(acquisitions.slice(0,2).map(row=>row.nativeAnimalCrop.kind),[26,27]);
   assert(acquisitions.slice(0,2).every(row=>'plant-'+row.nativeAnimalCrop.targetId===plots[0]));
  }
  assert(acquisitions.every(row=>row.nativeAnimalCrop.bodyId===acquisitions[0].nativeAnimalCrop.bodyId&&row.relativeTime===0));
  assert.deepEqual(f.host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({plots,hits:hits.map(event=>[event.targetId,event.simulationTime]),tickets:[...drawn.keys()]}));
 }finally{release?.();await f.close();}
});
