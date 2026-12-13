import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';
import {nativeShelteredSingleCenterNight,nativeShelteredCropRaid} from '../src/simulation/raids.js';

const pose=animal=>[animal.x,animal.z,animal.heading,animal.motionPhase];
const cases=[
 {biome:'sabana',seed:712,plots:[[7,5],[-6,-7]]},
 {biome:'desierto',seed:712,plots:[[7,5],[-6,-7]]},
 {biome:'gran-rio',seed:712,plots:[[7,5],[-6,-7]]},
 {biome:'volcanes',seed:712,plots:[[7,5],[-6,-7]]},
 {biome:'manglares',seed:123,plots:[[7,5],[-6,-7]]},
 {biome:'gran-canon',seed:712,plots:[[-4,10],[6,4]]},
];

for(const {biome,seed,plots:offsets} of cases)test(`${biome} attacks the selected paid crop before spending the last hit at the center`,{timeout:120000},async t=>{
 const opening=await createSpatialCampaignOpening({seed,biome,culture:'mapungubwe',slotId:'native-sheltered-night-crop'});
 const {state:initial,nav,session}=opening,center=initial.structures[0];
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 nav.setActiveBounds(bounds);
 const navigationView={bounds,eye:nav.raidView.eye,target:nav.raidView.target};
 const chunkKeys=session.core.captureResidentChunks().keys;
 await opening.dispose();
 let ready,release;
 const f=await nativeProductionAuthority(initial,{chunkKeys,navigationView,nativeWorkerLifecycle:true,drawCropCohort:true,
  onReady(record){
   if(record.kind==='animal-crop-route'&&!ready){ready=record;return new Promise(resolve=>release=resolve);}
  }});
 try{
  const plots=[];
  for(const [dx,dz] of offsets){
   const purchase=await f.command({kind:'plant',id:`paid-crop-${dx}`,species:'platano',x:center.x+dx,z:center.z+dz});
   assert.equal(purchase.value,true,purchase.rejection);
   plots.push(purchase.events.find(event=>event.type==='CropPlaced').targetId);
  }
  await f.command({kind:'pause',reason:'hiring'});
  const hire=await f.command({kind:'hire',id:'paid-worker',selection:{youngMale:1}});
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
    assert.equal(nativeShelteredSingleCenterNight(state,animal),true);
    assert(nativeShelteredCropRaid(state,animal));
    const forged={...animal,radius:animal.radius+.01};
    assert(!nativeShelteredCropRaid({...state,raid:{...state.raid,animals:[forged]}},forged));
    assert.equal(nativeShelteredSingleCenterNight({...state,workers:[{...worker,status:'returning'}]},animal),false);
    assert.equal(nativeShelteredSingleCenterNight(state,{...animal}),false);
    await f.command({kind:'pause',reason:'menu'});
    await new Promise(resolve=>setTimeout(resolve,550));
    const paused=await f.command({kind:'advance',seconds:.05,steps:4,nightFastForward:true});
    // Menu pause consumes advance commands without advancing Game.
    const frozen=JSON.parse(paused.snapshot);
    assert(frozen.pauses.includes('menu'));
    assert.equal(frozen.elapsed,state.elapsed);
    assert.deepEqual(paused.events,[]);
    for(const key of ['raid','workers','structures','plants'])assert.deepEqual(frozen[key],state[key]);
    assert.equal(ready.committed,false);
    await f.command({kind:'resume',reason:'menu'});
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
