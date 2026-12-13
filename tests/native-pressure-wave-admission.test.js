import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {canAttackCrop} from '../src/simulation/raids.js';
import {targetReservationKey} from '../src/simulation/raid-target-reservations.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const farm=gunzipSync(readFileSync(new URL('./fixtures/raid-pressure-v3-saved-night6.json.gz',import.meta.url))).toString();
const chunkKeys=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
const navigationView={bounds:[-120,-120,120,120],eye:{x:1,z:19},target:{x:0,z:0}};

async function beforeNight(biome,defense,{material='zarzas',points=[[20,5],[23,5]]}={}){
 // Use the farm geometry but let Game compute a new production plan.
 const state=Object.assign(deserialize(farm),{biome,time:299.95,nightPlan:null});
 if(!defense)return state;
 const shop=await nativeProductionAuthority(state,{chunkKeys});
 try{
  const result=await shop.command({kind:'buildWallChain',id:'paid-a6',material,
   points,options:{smooth:false,snap:false,requireComplete:true}});
  assert.equal(result.value,true,result.rejection);
  assert.equal(result.events.filter(e=>e.type==='WallChainBuilt').length,1);
  const purchased=deserialize(result.snapshot);
  assert(Number(purchased.ledger.entries['paid-a6'].n)<0);
  return purchased;
 }finally{await shop.close();}
}

async function pump(run,result){
 if(!(result instanceof Promise))return result;
 let settled=false;
 result.finally(()=>{settled=true;}).catch(()=>{});
 await untilProduction(run,()=>settled);
 return result;
}

async function resumeDefense(disk){
 const state=deserialize(disk),actors=state.raid.animals;
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true});
 const hits=[],gone=[],ended=[];
 try{
  // Acquire committed strikes at the saved clock. New path leases may need
  // a peer to move before the pending crossing can start.
  const acquired=actors.filter(a=>a.status==='attacking');
  assert(acquired.length);
  await untilProduction(run,()=>acquired.every(a=>run.records.some(r=>r.committed&&r.cropBinding?.reference.actorId===Number(a.id.slice(7)))));
  for(const a of acquired){
   const initial=run.records.find(r=>r.committed&&r.cropBinding?.reference.actorId===Number(a.id.slice(7)));
   const {reference}=initial.cropBinding;
   assert.equal(reference.worldBoundary.effectiveTime,state.elapsed);
   assert.equal(reference.kind,27);
   assert.equal('attack-'+initial.cropBinding.attackId,a.attackId);
   const {nativeSubmission}=await pump(run,initial.packet.presented);
   assert.equal(nativeSubmission.elapsed,state.elapsed);
   assert.equal('structure-'+reference.targetId,a.targetId);
  }
  for(let i=0;i<350&&!ended.length;i++){
   const result=await pump(run,run.command({kind:'advance',seconds:.1,steps:8,nightFastForward:false}));
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'));
   ended.push(...result.events.filter(e=>e.type==='RaidEnded'));
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   await run.present();
  }
  assert.equal(ended.length,1);
  assert.deepEqual(gone.sort(),actors.map(a=>a.id).sort());
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  assert.equal(new Set(hits.map(hit=>hit.attackId)).size,hits.length);
  for(const a of acquired)assert.equal(hits.filter(e=>e.attackId===a.attackId&&e.targetId===a.targetId).length,1);
  return hits.map(e=>[e.attackId,e.targetId,e.simulationTime]);
 }finally{await run.close();}
}

async function play(state,native,{hold=false,structures=false}={}){
 let release,held=false;
 const run=await nativeProductionAuthority(state,{chunkKeys,navigationView,
  nativeWorkerLifecycle:native,emptyBeastPhysics:true,drawCropCohort:true,
  onReady:record=>hold&&record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
 const hits=[],gone=[],ended=[];
 let initial,world,disk,prior;
 try{
  for(let i=0;i<440;i++){
   const result=await pump(run,run.command({kind:'advance',seconds:.1,
    steps:i<43?32:initial?8:2,nightFastForward:held&&i%2===0}));
   world=JSON.parse(result.snapshot);
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'));
   ended.push(...result.events.filter(e=>e.type==='RaidEnded'));
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   if(world.raid&&!initial){
    initial=world.raid.animals;
    if(structures)assert(world.structures.some(w=>w.gate&&w.gateOpen===0));
   }
   if(native)for(const animal of world.raid?.animals??[]){
    if(!animal.targetId)continue;
    const target=(structures?world.structures:world.plants).find(p=>p.id===animal.targetId);
    assert(target&&(structures?target.status==='intact':canAttackCrop(world,target)));
    assert.equal(animal.reservation,targetReservationKey(target,animal));
    assert.equal(world.raid.reservations[animal.reservation],animal.id);
   }
   if(native&&structures&&!disk&&world.raid?.animals.some(a=>a.status==='attacking'&&
      world.structures.some(w=>w.kind==='wall'&&w.id===a.targetId))&&world.raid.animals.some(a=>a.status==='walking')){
    const checkpoint=await pump(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
    const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert.equal(saved.saved,true,saved.reason);
    const forged=structuredClone(checkpoint);
    const bad=JSON.parse(forged.snapshot),owner=bad.raid.animals.find(a=>a.status==='attacking');
    bad.raid.reservations[owner.reservation]=bad.raid.animals.find(a=>a!==owner).id;
    forged.snapshot=JSON.stringify(bad);
    assert.throws(()=>prepareWorkerCheckpoint(forged,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1}));
    disk=serialize(saved.state);
    prior=hits.length;
   }
   if(hold&&initial&&!held&&!result.residency.missing.length){
    await untilProduction(run,()=>release);
    await pump(run,run.command({kind:'pause',reason:'pressure-test'}));
    await new Promise(resolve=>setTimeout(resolve,550));
    const paused=await pump(run,run.command({kind:'advance',seconds:.1,steps:4,nightFastForward:true}));
    assert.equal(JSON.parse(paused.snapshot).elapsed,world.elapsed);
    assert.equal(run.records[0].committed,false);
    release();held=true;
    await pump(run,run.command({kind:'resume',reason:'pressure-test'}));
   }
   if(initial&&!world.raid)break;
   assert.deepEqual(run.faults,[]);
   await run.present();
  }
  assert.equal(initial?.length,4);
  assert.equal(ended.length,1,JSON.stringify({actors:world.raid?.animals.map(a=>[a.id,a.status,a.targetId]),
   last:run.authority.nativeIntentProductionStatus()?.last}));
  const quota=initial.reduce((sum,a)=>sum+a.hitsRemaining,0);
  assert.equal(hits.length,quota);
  assert.equal(new Set(hits.map(e=>e.attackId)).size,quota);
  if(!structures)assert.equal(new Set(hits.map(e=>e.targetId)).size,quota);
  if(native){
   assert.equal(held,hold);
   for(const hit of hits){
    const strike=run.records.filter(r=>r.cropBinding?.attackId===Number(hit.attackId.slice(7)));
    assert.equal(strike.length,1);
    const ref=strike[0].cropBinding.reference;
    assert.equal((structures?'structure-':'plant-')+ref.targetId,hit.targetId);
    if(structures)assert.equal(ref.purpose,hit.presentation.target.kind);
   }
   assert.deepEqual(gone.sort(),initial.map(a=>a.id).sort());
   const bodies=new Set();
   for(const animal of initial){
    const records=run.records.filter(r=>r.cropBinding?.reference.actorId===Number(animal.id.slice(7)));
    assert(records.some(r=>r.cropBinding.reference.kind===27));
    assert.equal(records.at(-1).cropBinding.reference.purpose,'retreat');
    const body=records[0].cropBinding.reference.bodyId;
    bodies.add(body);
    for(const record of records){
     const {reference,assignmentSequence}=record.cropBinding;
     assert.equal(reference.bodyId,body);
     const {nativeSubmission}=await pump(run,record.packet.presented);
     assert.equal(nativeSubmission.assignment,assignmentSequence);
     assert.equal(nativeSubmission.elapsed,reference.worldBoundary.effectiveTime);
    }
   }
   assert.equal(bodies.size,initial.length);
   await pump(run,run.drawCropCohort());
   assert.deepEqual(run.host.inspect().nativeRouteFrame.bindings,[]);
   assert.deepEqual(run.faults,[]);
   assert.deepEqual(run.errors,[]);
  }
  // READY changes which later sites are free. Compare the initial choices
  // and damage by species across engines, the exact transcript within one.
  return {disk,prior,effects:{birth:initial.map(a=>[a.species,a.spawn,a.exit,a.targetId,a.hitsRemaining]),
   crops:structures?[]:hits.map(e=>state.plants.find(p=>p.id===e.targetId).species).sort(),
   structures:world.structures.map(s=>[s.id,s.hp])},
   trace:hits.map(e=>[e.attackId,e.targetId,e.simulationTime])};
 }finally{release?.();await run.close();}
}

for(const biome of ['sabana','desierto'])for(const defense of [true,false]){
 test(`sheltered pressure wave in ${biome}, paid defense=${defense}`,async()=>{
  const state=await beforeNight(biome,defense);
  const reference=await play(state,false);
  const actual=await play(state,true);
  assert.deepEqual(actual.effects,reference.effects);
 });
}

test('reserved pressure layout with a paid palisade on the opposite side',async()=>{
 const state=await beforeNight('desierto',true,{material:'empalizada',points:[[21,-7],[24,-7]]});
 assert(state.structures.some(w=>w.kind==='wall'&&w.material==='empalizada'&&!w.gate));
 const reference=await play(state,false);
 const actual=await play(state,true);
 assert.deepEqual(actual.effects,reference.effects);
 assert.deepEqual(await play(state,true),actual);
});

for(const biome of ['desierto','sabana']){
 test('closed defense under pressure in '+biome,async()=>{
  const state=await beforeNight(biome,true,{points:[[1,-7],[17,-7],[17,7],[1,7],[1,-7]]});
  assert.equal(Number(state.ledger.entries['paid-a6'].n),-280);
  assert(state.structures.some(w=>w.gate));
  const actual=await play(state,true,{structures:true});
  const reference=await play(state,false,{structures:true});
  assert.deepEqual(actual.effects.birth,reference.effects.birth);
  assert(actual.effects.birth.some(row=>state.structures.some(w=>w.kind==='wall'&&w.id===row[3])));
  const damage=({effects})=>effects.structures.reduce((n,[id,hp])=>n+state.structures.find(w=>w.id===id).hp-hp,0);
  assert.equal(damage(actual),damage(reference));
  assert(actual.disk);
  const replay=await resumeDefense(actual.disk);
  const remaining=actual.trace.slice(actual.prior);
  assert.deepEqual(replay[0],remaining[0]);
  const destinations=trace=>trace.map(([,target])=>target).sort();
  assert.deepEqual(destinations(replay),destinations(remaining));
  assert.deepEqual(await resumeDefense(actual.disk),replay);
 });
}

test('a blocked preparer, pause and speed changes preserve wave ownership',async()=>{
 const state=await beforeNight('desierto',true);
 assert.deepEqual(await play(state,true,{hold:true}),await play(state,true,{hold:true}));
});
