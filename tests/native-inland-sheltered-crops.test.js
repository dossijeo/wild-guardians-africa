import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';
import {nativeShelteredInlandCropRaid} from '../src/simulation/raids.js';

const pose=animal=>[animal.x,animal.z,animal.heading,animal.motionPhase];

for(const biome of ['gran-rio','volcanes'])test(`${biome} attacks the selected paid crop before spending the last hit at the center`,{timeout:90000},async t=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome,culture:'mapungubwe',slotId:'native-inland-sheltered-crop'});
 const {state:initial,nav,session}=opening,center=initial.structures[0];
 nav.setActiveBounds([-24,-120,216,120]);
 const navigationView={bounds:[-24,-120,216,120],eye:nav.raidView.eye,target:nav.raidView.target};
 const chunkKeys=session.core.captureResidentChunks().keys;
 await opening.dispose();
 let ready,release;
 const f=await nativeProductionAuthority(initial,{chunkKeys,navigationView,nativeWorkerLifecycle:true,drawCropCohort:true,
  onReady(record){
   if(record.kind==='animal-crop-route'&&!ready){ready=record;return new Promise(resolve=>release=resolve);}
  }});
 try{
  const plots=[];
  for(const [dx,dz] of [[7,5],[-6,-7]]){
   const purchase=await f.command({kind:'plant',id:`inland-paid-crop-${dx}`,species:'platano',x:center.x+dx,z:center.z+dz});
   assert.equal(purchase.value,true,purchase.rejection);
   plots.push(purchase.events.find(event=>event.type==='CropPlaced').targetId);
  }
  await f.command({kind:'pause',reason:'hiring'});
  const hire=await f.command({kind:'hire',id:'inland-paid-worker',selection:{youngMale:1}});
  assert(hire.events.some(event=>event.type==='HiringConfirmed'),hire.rejection);
  const paid=f.snapshot().ledger,events=[],drawn=new Map();
  let state=f.snapshot(),checkedBirth=false;
  for(let i=0;i<1800&&!events.some(event=>event.type==='RaidEnded');i++){
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(ready&&!checkedBirth){
    state=f.snapshot();
    const [animal]=state.raid.animals,[worker]=state.workers;
    assert.equal(worker.status,'home');
    assert.equal(state.raid.introCropLimit,1);
    assert.equal(animal.targetId,plots[0]);
    assert.equal(state.raid.reservations[animal.reservation],animal.id);
    assert.equal(ready.resources.reference.targetId,Number(plots[0].slice('plant-'.length)));
    assert.equal(ready.resources.reference.purpose,undefined);
    assert.equal(nativeShelteredInlandCropRaid(state,animal),true);
    assert.equal(nativeShelteredInlandCropRaid({...state,workers:[{...worker,status:'returning'}]},animal),false);
    assert.equal(nativeShelteredInlandCropRaid(state,{...animal}),false);
    const waiting=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    events.push(...waiting.events);
    assert.deepEqual(pose(JSON.parse(waiting.snapshot).raid.animals[0]),pose(animal));
    assert.equal(ready.committed,false);
    assert(state.plants.every(plant=>plant.alive));
    assert.equal(state.structures[0].hp,600);
    release();
    checkedBirth=true;
   }
   const frame=f.host.inspect().nativeRouteFrame;
   const row=frame?.bindings.find(binding=>binding.nativeAnimalCrop&&binding.semantic==='relative');
   if(row&&!drawn.has(frame.worldBoundary.ticket))drawn.set(frame.worldBoundary.ticket,row);
   const reply=await f.command({kind:'advance',seconds:.05,steps:state.time<289?16:state.time<300?4:2,nightFastForward:true});
   state=JSON.parse(reply.snapshot);
   events.push(...reply.events);
   for(const key of reply.residency?.missing??[])await f.command({kind:'addChunk',key});
  }
  assert(checkedBirth);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.deepEqual(hits.map(event=>event.targetId),[plots[0],center.id]);
  assert.equal(new Set(hits.map(event=>event.attackId)).size,2);
  assert.deepEqual(events.filter(event=>event.type==='CropDestroyed').map(event=>event.targetId),[plots[0]]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.deepEqual(state.plants.filter(plant=>plant.alive).map(plant=>plant.id),plots.slice(1));
  assert.equal(state.structures[0].hp,580);
  assert.deepEqual(state.ledger,paid);
  const acquisitions=[...drawn.values()];
  assert.deepEqual(acquisitions.map(row=>[row.nativeAnimalCrop.kind,row.nativeAnimalCrop.purpose]),
   [[26,undefined],[27,undefined],[26,'center'],[27,'center'],[26,'retreat']]);
  assert(acquisitions.every(row=>row.nativeAnimalCrop.bodyId===acquisitions[0].nativeAnimalCrop.bodyId&&row.relativeTime===0));
  assert.deepEqual(f.host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({biome,plots,hits:hits.map(event=>[event.targetId,event.simulationTime]),tickets:[...drawn.keys()]}));
 }finally{release?.();await f.close();}
});
