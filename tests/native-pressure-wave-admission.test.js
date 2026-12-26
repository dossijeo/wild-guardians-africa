import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {emit} from '../src/simulation/game.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {matchesNativeWaveWait,savedNativeWaveBirth} from '../src/simulation/native-crop-wave-checkpoint.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';
import {transact,rational} from '../src/simulation/money.js';
import {nativeWaveCropReservationRetirement,nativeWaveApproachRetirement,waveCropPaceSite,nativeAnimalCropPublicationMatches,canAttackCrop,planNight,nativeShelteredPressureWave,nativeWaveCenterCollapseImpact,nativeRetreatSubject,nativeWaveWaitRetreatWitness,nativeShelteredCropCenterSuccessor,nativeCenterRuinPriorStrikeMatches} from '../src/simulation/raids.js';
import {waveCropPaceCuts} from '../src/simulation/raid-wave-profile.js';
import {targetReservationKey} from '../src/simulation/raid-target-reservations.js';
import {centerSource,centerRuinAnimalOwners,verifiesCenter} from '../src/world/native-center-ruin-source.js';
import {createWorkerGameRuntime} from '../src/simulation/worker-game-runtime.js';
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

function riverbankWave(){
 const state=deserialize(gunzipSync(readFileSync(new URL('./fixtures/savanna-pressure-wait.json.gz',import.meta.url))).toString());
 delete state.workerNativeAuthorityCheckpoint;
 return state;
}

test('the river contour intersects the swept animal disc, not its bounding corners',()=>{
 const state=riverbankWave(),loaded=new Map();
 const module=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM??
   new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
 const session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:data=>loaded.set([data.cx,data.cz].join(','),data)});
 session.actorSectorRevision({worker:false,species:'warthog'});
 const w=session.core.wasm,r=ANIMAL_ACTIONS.animals.warthog.presentation.footprint.radius;
 const clear=(a,b=a)=>w.spatial_animal_attack_segment_clear(...a,...b,r);
 const spawn=[-21.9,17.1],exit=[-21.9,20.1];
 assert(w.spatial_fluid_level_anywhere(-23,16)>0);
 assert(Math.hypot(spawn[0]+23,spawn[1]-16)>r);
 assert.equal(clear(spawn),1);
 assert.equal(clear(spawn,exit),1);
 assert.equal(clear(exit,spawn),1);
 // Both endpoints are clear, but the flank crosses a submerged triangle.
 const a=[-21.9,17],b=[-21.3,15.75],wet=[-22.635,16];
 assert(w.spatial_fluid_level_anywhere(...wet)>0);
 assert(Math.hypot(a[0]+.4*(b[0]-a[0])-wet[0],a[1]+.4*(b[1]-a[1])-wet[1])<r);
 assert.equal(clear(a),1);
 assert.equal(clear(b),1);
 assert.equal(clear(a,b),0);
 assert.equal(clear(b,a),0);
 assert.equal(clear([-22.2,17.1]),0);
 assert.equal(clear(spawn,[-21.9,40.1]),-1);
 session.actorSectorRevision({worker:false,species:'hyena'});
 const waterExit=[-22.768838354206828,18.101933598375616];
 assert(w.spatial_fluid_level_anywhere(-23.6267,17.8331)>0);
 assert.equal(w.spatial_animal_attack_segment_clear(...waterExit,...waterExit,
   ANIMAL_ACTIONS.animals.hyena.presentation.footprint.radius),0);
});

for(const side of [7,6])test('a riverbank wave exits after both centers fall, view '+side,async()=>{
 const state=riverbankWave(),angle=side*Math.PI/8;
 const picks=state.plants.filter(p=>Math.hypot(p.x-8,p.z+4)>5).sort((a,b)=>b.x-a.x||b.z-a.z).slice(0,3);
 for(const p of picks)p.alive=true;
 const chunks=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
 const view={bounds:[-120,-120,120,120],eye:{x:19*Math.cos(angle),z:19*Math.sin(angle)},target:{x:0,z:0}};
 const run=await nativeProductionAuthority(state,{chunkKeys:[...chunks,'1,3','2,3','3,3','4,3'],navigationView:view,
  nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true});
 const events=[],gone=[];
 try{
  let remainder=0;
  for(let i=0;i<800;i++){
   const result=await pump(run,run.dispatch({kind:'advance',seconds:remainder||.1,steps:remainder?1:8,nightFastForward:false}));
   remainder=result.centerMotionPublication?.remainingSeconds??0;
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   events.push(...result.events);
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   if(result.events.some(e=>e.type==='RaidEnded'))break;
   await run.present();
   await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
  }
  const actors=events.find(e=>e.type==='RaidSpawned').raidFacts.actors;
  assert.equal(actors.length,11);
  assert(!actors.some(a=>a.exit.x===-22.768838354206828&&a.exit.z===18.101933598375616));
  const stops=events.filter(e=>e.cropReservationStop?.purpose==='center');
  assert(stops.length>0);
  for(const event of stops){
   const stop=event.cropReservationStop,animal=actors.find(a=>a.id===event.targetId);
   const grants=run.records.filter(r=>r.committed&&'animal-'+r.cropBinding?.reference.actorId===animal.id)
    .map(r=>r.cropBinding.reference);
   const i=grants.findIndex(r=>r.slot===stop.handle.slot&&r.generation===stop.handle.generation);
   assert(i>=0);
   const prior=grants[i],next=grants[i+1],at={elapsed:event.simulationTime,events:[event]};
   assert.equal(nativeWaveCropReservationRetirement(at,animal,prior),event);
   for(const bad of [{purpose:undefined},{generation:prior.generation+1},{bodyId:prior.bodyId+1}])
    assert.equal(nativeWaveCropReservationRetirement(at,animal,{...prior,...bad}),null);
   assert(next.worldBoundary.effectiveTime>=event.simulationTime);
   for(const k of ['bodyId','purpose','targetId','x','z','yaw','phase'])assert.equal(next[k],stop[k]);
  }
  const bank=actors.find(a=>a.spawn.x===-21.9&&a.spawn.z===17.1);
  assert(bank);
  assert.deepEqual(bank.exit,{x:-21.9,z:20.1});
  const routes=run.records.filter(r=>r.committed&&'animal-'+r.cropBinding?.reference.actorId===bank.id)
    .map(r=>r.cropBinding.reference);
  const end=routes.at(-1);
  assert.equal(end.purpose,'retreat');
  assert.deepEqual([end.targetX,end.targetZ],[bank.exit.x,bank.exit.z]);
  assert(routes.every(r=>r.bodyId===end.bodyId));
  assert.equal(events.filter(e=>e.type==='StructureRuined').length,2);
  assert.deepEqual(gone.sort(),actors.map(a=>a.id).sort());
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
 }finally{await run.close();}
});

async function pump(run,result){
 if(!(result instanceof Promise))return result;
 let settled=false;
 result.finally(()=>{settled=true;}).catch(()=>{});
 // Do not publish a second command while an advance owns the FIFO.
 await untilProduction(run,()=>settled,{publish:false});
 return result;
}

async function finishPreparation(run){
 await run.present();
 await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
}

function impactTrace(run,hits){
 return hits.map(e=>{
  const strike=run.records.find(r=>r.cropBinding?.attackId===Number(e.attackId.slice(7)));
  assert(strike);
  return [e.attackId,strike.cropBinding.reference.actorId,e.targetId,e.simulationTime];
 });
}

async function resumeDefense(disk,wait,{partial=true}={}){
 const state=deserialize(disk),actors=state.raid.animals;
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true});
 const hits=[],gone=[],ended=[];
 try{
  const checkpoint=state.workerNativeAuthorityCheckpoint.cropWave;
  assert.equal(checkpoint.version,4);
  const acquired=checkpoint.acquired;
  assert(acquired.length&&acquired.length<=actors.length);
  if(partial){
   assert(acquired.length<actors.length);
   assert(actors.some(a=>a.status==='attacking'));
  }
  await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===acquired.length);
  const restored=run.records.filter(r=>r.committed&&r.cropBinding);
  assert.deepEqual(restored.map(r=>'animal-'+r.cropBinding.reference.actorId),acquired);
  for(const initial of restored){
   const {reference}=initial.cropBinding,a=actors.find(a=>a.id==='animal-'+reference.actorId);
   assert.equal(reference.worldBoundary.effectiveTime,state.elapsed);
   assert.equal(reference.kind,a.status==='attacking'?27:26);
   if(reference.kind===27)assert.equal('attack-'+initial.cropBinding.attackId,a.attackId);
   const {nativeSubmission}=await pump(run,initial.packet.presented);
   assert.equal(nativeSubmission.elapsed,state.elapsed);
   if(reference.purpose==='retreat')assert.equal(a.status,'retreating');
   else assert.equal('structure-'+reference.targetId,a.targetId);
  }
  for(let i=0;i<350&&!ended.length;i++){
   if(wait)await finishPreparation(run);
   const result=await pump(run,run.dispatch({kind:'advance',seconds:.1,steps:8,nightFastForward:false}));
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
  for(const a of actors.filter(a=>a.status==='attacking'))assert.equal(hits.filter(e=>e.attackId===a.attackId&&e.targetId===a.targetId).length,1);
  return impactTrace(run,hits);
 }finally{await run.close();}
}

test('wave origin survives public event rotation and resumes the same defense',async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/savanna712-pressure-centers.json.gz',import.meta.url))).toString();
 const state=deserialize(disk),origin=savedNativeWaveBirth(state);
 assert(origin&&!state.raid.waveOrigin);
 const invalid=[
  (e,s)=>{e.id='event-'+s.sequence;},
  (e,s)=>{e.simulationTime=s.elapsed+1;},
  e=>{e.raidFacts.waveIndex++;},e=>{e.raidFacts.id+='-wrong';},
  e=>{e.raidFacts.actors.reverse();},e=>{e.raidFacts.actors[0].id=e.raidFacts.actors[1].id;},
  e=>{e.raidFacts.actors[0].spawn.x+=.1;},e=>{e.raidFacts.actors[0].exit.z+=.1;},
  e=>{e.raidFacts.actors[0].hitsRemaining++;},e=>{e.raidFacts.actors[0].damageProfile.structureDamage++;}
 ];
 for(const mutate of invalid){
  const copy=structuredClone(state);
  mutate(copy.events.find(e=>e.id===origin.spawn.id),copy);
  assert.equal(savedNativeWaveBirth(copy),null);
 }
 for(let i=0;i<215;i++)emit(state,'QaRotation');
 assert.equal(state.events.length,200);
 assert(!state.events.some(e=>e.id===origin.spawn.id));
 const rotated=serialize(state),again=savedNativeWaveBirth(deserialize(rotated));
 assert.equal(again.sequence,origin.sequence);
 assert.equal(again.at,origin.at);
 assert.deepEqual(again.members,origin.members);
 for(const mutate of [...invalid,(e,s)=>{s.events.unshift(origin.spawn);}]){
  const copy=structuredClone(state);
  mutate(copy.raid.waveOrigin,copy);
  assert.equal(savedNativeWaveBirth(copy),null);
  assert.throws(()=>serialize(copy),/Invalid retained wave origin/);
 }
 // Synthetic events advance the global id sequence. Actors, targets and
 // effective times must still match, with no replay of the acquired hit.
 const replay=async data=>(await resumeDefense(data,false,{partial:false})).map(row=>row.slice(1));
 assert.deepEqual(await replay(rotated),await replay(disk));
});

async function queuedDefense(disk,maxBatchSteps){
 const state=deserialize(disk);
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true});
 let now=0,seen=run.authority.nativeIntentProductionStatus().publicationSequence,elapsed=state.elapsed,executed=0,dispatches=0,demands=0,largest=0;
 const hits=[],gone=[],ended=[];
 const client={ready:Promise.resolve(),dispose(){},submit(command){
  return {accepted:true,result:(async()=>{
   const result=await pump(run,run.dispatch(command));
   if(command.kind==='advance'){
    const steps=result.stepsExecuted??1;
    executed+=steps;
    dispatches++;
    largest=Math.max(largest,steps);
    if(result.motionDemand){
     demands++;
     assert(steps>0&&steps<command.steps);
     assert.equal(result.motionDemand.at,result.elapsed);
    }
   }
   await run.present();
   return result;
  })()};
 }};
 const world={createConfirmedReceiver(){return {
  status:()=>({sequence:seen,lastElapsed:elapsed}),
  accept(result){
   assert.equal(result.motionDemand,undefined);
   assert.equal(result.sequence,seen+1);
   seen=result.sequence;elapsed=result.elapsed;
   hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'));
   ended.push(...result.events.filter(e=>e.type==='RaidEnded'));
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   return {accepted:true};
  }
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'wave',maxBatchSteps,stepSeconds:.05,nightFastForward:false,
  now:()=>now,schedule:()=>1,cancel(){}});
 try{
  await runtime.start();
  now=40000;
  const paused=await runtime.submit({kind:'pause',reason:'menu'});
  assert.equal(executed,800);
  assert(Math.abs(paused.elapsed-state.elapsed-40)<1e-8);
  assert.equal(runtime.status().pendingSteps,0);
  assert.equal(ended.length,1);
  assert.equal(hits.length,9);
  assert.deepEqual(gone.sort(),state.raid.animals.map(a=>a.id).sort());
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  if(maxBatchSteps>1){
   assert(demands>0);
   assert(dispatches<executed);
   assert.equal(largest,maxBatchSteps);
  }
  const go=run.records.filter(r=>r.cropBinding).map(({cropBinding:{reference:r}})=>
   [r.actorId,r.kind,r.requestSequence,r.targetId,r.worldBoundary.effectiveTime]);
  return {dispatches,demands,trace:{go,hits:impactTrace(run,hits),ended:ended[0].simulationTime}};
 }finally{runtime.dispose();await run.close();}
}

test('the FIFO keeps wave admissions, hits and the queued pause identical across batch sizes',async t=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desert-pressure-wall-strike.json.gz',import.meta.url))).toString();
 let reference;
 for(const steps of [1,2,7,16]){
  const {trace,dispatches,demands}=await queuedDefense(disk,steps);
  reference??=trace;
  t.diagnostic(JSON.stringify({steps,dispatches,demands,grants:trace.go.length,ended:trace.ended}));
  assert.deepEqual(trace,reference);
 }
});

test('a saved center collapse retains both kinds of crop leases until the attacker can move again',()=>{
 const raw=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/pressure-center-crop-handoff.json.gz',import.meta.url))));
 const saved=centerSource(raw.source),owners=centerRuinAnimalOwners(saved);
 for(const kind of [26,27])assert(owners.some(row=>row.reference.kind===kind&&!row.reference.purpose));
 const prior=saved.finishedStrikes.find(row=>row.proof.reference.purpose==='center').proof;
 assert.deepEqual(prior,raw.prior);
 assert.equal(raw.next.reference.bodyId,prior.reference.bodyId);
 assert.equal(raw.next.reference.actorId,prior.reference.actorId);
 assert.equal(raw.next.reference.kind,26);
 assert(!raw.next.reference.purpose);
 assert(raw.next.assignmentSequence>prior.assignmentSequence&&raw.next.reference.worldBoundary.effectiveTime>saved.end);
 const terminal=raw.source.finishedStrikes.find(row=>!row.proof.reference.purpose).proof;
 for(const ref of [terminal.reference,terminal.preparedReference])ref.centerX+=1;
 assert.throws(()=>centerSource(raw.source));
});

function checkRemoval(record){
 const source=record.resources.nativeCenterRuin;
 assert(record.committed);
 assert(verifiesCenter(source,record.commit.worldBoundary,record.commit.nativeCenterRuin));
 const owners=centerRuinAnimalOwners(source);
 const requests=source.pendingRoutes??[];
 assert.equal(owners.length+requests.length+(source.finishedStrikes?.length??0),3);
 const waiting=requests.find(q=>q.purpose==='center');
 if(waiting){
  const retained=owners.find(q=>q.reference.purpose==='center').reference;
  assert.equal(waiting.targetId,retained.targetId);
  assert.notEqual('structure-'+waiting.targetId,source.center);
  assert(!owners.some(q=>q.reference.actorId===waiting.actorId));
  const other=changes=>({...source,pendingRoutes:requests.map(q=>q===waiting?{...q,...changes}:q)});
  const id=Number(source.center.slice(10));
  assert.throws(()=>centerSource(other({targetId:id,centerId:id})),/Invalid center removal/);
  assert.throws(()=>centerSource(other({targetZ:waiting.targetZ+1,centerZ:waiting.centerZ+1})),/Invalid center removal/);
  assert.throws(()=>centerSource(other({bodyId:retained.bodyId})),/Invalid center removal/);
  assert.equal(verifiesCenter(other({phase:waiting.phase+1}),record.commit.worldBoundary,record.commit.nativeCenterRuin),false);
 }
 if(!source.strikePeers)return;
 const [approach]=source.approachPeers;
 const [strike]=source.strikePeers;
 assert.equal(approach.reference.targetId,strike.reference.targetId);
 assert.notEqual('structure-'+approach.reference.targetId,source.center);
 // Change both copies together to test identity across actors, not just
 // equality between the prepared and acquired reference on a single rig.
 for(const change of [
  {actorId:strike.reference.actorId},
  {bodyId:strike.reference.bodyId},
  {slot:strike.reference.slot},
  {targetX:strike.reference.targetX+1,centerX:strike.reference.centerX+1},
  {targetId:Number(source.center.slice(10)),centerId:Number(source.center.slice(10))}
 ]){
  const copy=structuredClone(source),[peer]=copy.approachPeers;
  Object.assign(peer.reference,change);
  Object.assign(peer.preparedReference,change);
  assert.throws(()=>centerSource(copy),/center removal/);
 }
 assert.equal(verifiesCenter({...source,approachPeers:undefined},record.commit.worldBoundary,record.commit.nativeCenterRuin),false);
}

async function play(state,native,{hold=false,structures=false,wait=false,gateCuts=null,centerCuts=null,view=navigationView,chunks=chunkKeys,centerCut=false,exhaustedSites=false,source=state.workerNativeAuthorityCheckpoint}={}){
 let release,held=false;
 const run=await nativeProductionAuthority(state,{chunkKeys:source?.chunkKeys??chunks,navigationView:source?.navigationView??view,
  ...(source&&native?savedNativeAuthorityOptions(serialize(state)):{}),
  nativeWorkerLifecycle:native,emptyBeastPhysics:true,drawCropCohort:true,drawFarmGate:!!source,
  onReady:record=>hold&&record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
 const hits=[],gone=[],ended=[],damage=[],departures=[];
 let initial,world,disk,prior;
 try{
  // Bound logical time. A batch that publishes a new request can end
  // after a single step, even when the caller supplied 32 steps.
  const limit=state.elapsed+350;
  for(let i=0;i<3500&&(!world||world.elapsed<limit);i++){
   if(wait&&disk)await finishPreparation(run);
   const result=await pump(run,run.dispatch({kind:'advance',seconds:.1,
    steps:i<43?32:initial?8:2,nightFastForward:held&&i%2===0}));
   world=JSON.parse(result.snapshot);
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   hits.push(...result.events.filter(e=>e.type==='AnimalLogicalHit'));
   ended.push(...result.events.filter(e=>e.type==='RaidEnded'));
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   if(exhaustedSites)departures.push(...result.events.filter(e=>e.type==='AnimalRetreating'));
   if(structures)damage.push(...result.events.filter(e=>e.type==='StructureHit'));
   if(world.raid&&!initial){
    initial=world.raid.animals;
    if(structures&&!centerCut)assert(world.structures.some(w=>w.gate&&w.gateOpen===0));
   }
   if(native)for(const animal of world.raid?.animals??[]){
    if(!animal.targetId)continue;
    const target=world.structures.find(p=>p.id===animal.targetId)??world.plants.find(p=>p.id===animal.targetId);
    assert(target&&('status' in target?structures&&target.status==='intact':canAttackCrop(world,target)));
    assert.equal(animal.reservation,targetReservationKey(target,animal));
    assert.equal(world.raid.reservations[animal.reservation],animal.id);
   }
   if(native&&gateCuts&&world.raid){
    const leaf=world.structures.find(s=>s.gate);
    const owner=world.raid.animals.find(a=>a.targetId===leaf.id);
    if(owner&&['walking','attacking'].includes(owner.status)&&!gateCuts.has(owner.status)&&
       run.records.some(r=>r.committed&&r.cropBinding?.reference.purpose==='gate'&&
         r.cropBinding.reference.kind===(owner.status==='attacking'?27:26))){
     const checkpoint=await pump(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
     const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
     assert.equal(saved.saved,true,saved.reason);
     assert(saved.state.workerNativeAuthorityCheckpoint.cropWave.acquired.includes(owner.id));
     gateCuts.set(owner.status,{disk:serialize(saved.state),prior:hits.length});
    }
   }
   if(native&&structures&&!gateCuts&&!disk&&world.raid?.animals.some(a=>a.status==='attacking'&&
      world.structures.some(w=>w.kind===(centerCut?'center':'wall')&&w.id===a.targetId))&&world.raid.animals.some(a=>a.status==='walking')){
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
   if(native&&centerCut&&result.events.some(e=>e.type==='StructureRuined')){
    const record=run.records.findLast(r=>r.kind==='center-ruin');
    await pump(run,record.packet.presented);
    checkRemoval(record);
   }
   if(hold&&initial&&!held&&!result.residency.missing.length){
    await untilProduction(run,()=>release);
    await pump(run,run.command({kind:'pause',reason:'pressure-test'}));
    await new Promise(resolve=>setTimeout(resolve,550));
    const paused=await pump(run,run.dispatch({kind:'advance',seconds:.1,steps:4,nightFastForward:true}));
    assert.equal(JSON.parse(paused.snapshot).elapsed,world.elapsed);
    assert.equal(run.records[0].committed,false);
    release();held=true;
    await pump(run,run.command({kind:'resume',reason:'pressure-test'}));
   }
   if(initial&&!world.raid)break;
   assert.deepEqual(run.faults,[]);
   await run.present();
   if(native&&centerCuts&&world.raid&&world.raid.animals.every(a=>a.targetId||a.status==='retreating')){
    const fallen=world.structures.find(s=>s.kind==='center'&&s.status!=='intact');
    if(fallen&&!centerCuts.has(fallen.status)){
     const snapshot=await pump(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
     const cut=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
     assert.equal(cut.saved,true,cut.reason);
     centerCuts.set(fallen.status,{disk:serialize(cut.state),prior:hits.length});
    }
   }
  }
  assert.equal(initial?.length,state.nightPlan?.actors.length??4);
  assert.equal(ended.length,1,JSON.stringify({actors:world.raid?.animals.map(a=>[a.id,a.status,a.targetId]),
   last:run.authority.nativeIntentProductionStatus()?.last}));
  const quota=initial.reduce((sum,a)=>sum+a.hitsRemaining,0);
  if(exhaustedSites){
   assert.equal(hits.length,2);
   assert.equal(departures.length,initial.length);
   for(const animal of initial){
    const unspent=departures.find(e=>e.targetId===animal.id).hitsRemaining;
    assert.equal(unspent+damage.filter(e=>e.animalId===animal.id).length,animal.hitsRemaining);
   }
   assert(world.structures.every(s=>s.status==='ruined'));
  }else assert.equal(hits.length,quota);
  assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
  if(!structures)assert.equal(new Set(hits.map(e=>e.targetId)).size,quota);
  if(native){
   assert.equal(held,hold);
   for(const hit of hits){
    const strike=run.records.filter(r=>r.cropBinding?.attackId===Number(hit.attackId.slice(7)));
    assert.equal(strike.length,1);
    const ref=strike[0].cropBinding.reference;
    assert.equal((ref.purpose?'structure-':'plant-')+ref.targetId,hit.targetId);
    if(ref.purpose){
     assert(structures);
     const target=state.structures.find(s=>s.id===hit.targetId);
     assert.equal(hit.presentation.target.kind,target.kind);
     assert.equal(ref.purpose,target.gate?'gate':target.kind);
    }
   }
   assert.deepEqual(gone.sort(),initial.map(a=>a.id).sort());
   const bodies=new Set();
   for(const animal of initial){
    const records=run.records.filter(r=>r.cropBinding?.reference.actorId===Number(animal.id.slice(7)));
    if(!exhaustedSites||damage.some(e=>e.animalId===animal.id))assert(records.some(r=>r.cropBinding.reference.kind===27));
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
  // Compare initial choices and damage across engines, exact traces within one.
  const waiting=exhaustedSites&&native?run.records.flatMap(r=>r.resources?.nativeCenterRuin?.pendingRoutes??[]):[];
  for(const request of waiting.filter(q=>q.purpose==='center')){
   // The request can acquire its route as soon as the corridor clears.
   // The next collapse must stop that assignment, not the old pending request.
   const grants=run.records.filter(r=>r.committed&&r.cropBinding?.reference.actorId===request.actorId&&
    r.cropBinding.reference.requestSequence>=request.requestSequence);
   const [acquired,retreat]=grants,next=acquired.cropBinding.reference;
   for(const k of ['requestSequence','bodyId','purpose','targetId','x','z','yaw','phase'])assert.equal(next[k],request[k]);
   const stop=departures.find(e=>e.targetId==='animal-'+request.actorId).centerApproachStop;
   assert.equal(stop.assignmentSequence,acquired.cropBinding.assignmentSequence);
   assert.equal(stop.bodyId,next.bodyId);
   assert.equal(stop.center,'structure-'+next.targetId);
   assert.equal(stop.at,hits.at(-1).simulationTime);
   assert.equal(stop.attackId,hits.at(-1).attackId);
   assert(next.worldBoundary.effectiveTime<stop.at);
   assert.equal(retreat.cropBinding.reference.purpose,'retreat');
   for(const k of ['bodyId','x','z','phase'])assert.equal(retreat.cropBinding.reference[k],stop[k]);
  }
  return {disk,prior,waiting,effects:{birth:initial.map(a=>[a.species,a.spawn,a.exit,a.targetId,a.hitsRemaining]),
   crops:structures?[]:hits.map(e=>state.plants.find(p=>p.id===e.targetId).species).sort(),
   ...(structures?{targets:initial.map(a=>[a.id,damage.filter(e=>e.animalId===a.id).map(e=>e.targetId)])}:{}),
   structures:world.structures.map(s=>[s.id,s.hp])},
   trace:native?impactTrace(run,hits):null};
 }finally{release?.();await run.close();}
}

for(const biome of ['sabana','desierto','gran-rio','volcanes','manglares','gran-canon']){
 test('a regional animal roster can approach the center without a Home in '+biome,async()=>{
  const state=await beforeNight(biome,false);
  for(const p of state.plants)p.alive=false;
  const options={structures:true,centerCut:true};
  if(biome==='gran-canon'){
   // The valley of the authored canyon lies outside the farm's default chunk ring.
   const canyon=deserialize(gunzipSync(readFileSync(new URL('./fixtures/native-canyon-pre-rhino-home.json.gz',import.meta.url))).toString());
   state.structures[0]={...canyon.structures[0],hp:canyon.structures[0].maxHp};
   const {chunkKeys,navigationView}=canyon.workerNativeAuthorityCheckpoint;
   options.view=navigationView;
   options.chunks=chunkKeys;
  }
  planNight(state);
  const reference=await play(state,false,options);
  const actual=await play(state,true,options);
  assert.deepEqual(actual.effects,reference.effects);
  assert(actual.effects.birth.length>1);
  assert(actual.trace.every(row=>row[2]===state.structures[0].id));
  if(actual.disk)assert.deepEqual(await resumeDefense(actual.disk,false,{partial:false}),actual.trace.slice(actual.prior));
 });
}
test('a regional animal roster with a sheltered worker and paid barriers retains the same center strikes',async()=>{
 const state=deserialize(gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-direct-palisade-before-night.json.gz',import.meta.url))).toString());
 for(const p of state.plants)p.alive=false;
 while(state.day<6){state.day++;state.nightPlan=null;planNight(state);}
 assert.equal(state.workers.length,1);
 assert.equal(state.workers[0].status,'home');
 const reference=deserialize(serialize(state));
 delete reference.workerNativeAuthorityCheckpoint;
 const expected=await play(reference,false,{structures:true,centerCut:true,source:state.workerNativeAuthorityCheckpoint});
 const actual=await play(state,true,{structures:true,centerCut:true});
 assert.deepEqual(actual.effects,expected.effects);
 assert.equal(actual.trace.length,8);
 assert(actual.trace.every(row=>row[2]===state.structures[0].id));
 const fixture=gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-pressure-center-strike.json.gz',import.meta.url)));
 assert.deepEqual(JSON.parse(actual.disk),JSON.parse(fixture));
 assert.deepEqual(await resumeDefense(actual.disk,false,{partial:false}),actual.trace.slice(actual.prior));
});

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

test('waiting for each admission or relying on the FIFO produces identical impacts after Continue',async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/desert-pressure-wall-strike.json.gz',import.meta.url))).toString();
 const settled=await resumeDefense(disk,true);
 assert.equal(settled.length,9);
 assert.deepEqual(await resumeDefense(disk,false),settled);
});

for(const biome of ['desierto','sabana'])for(const wait of [false,true]){
 test('closed defense under pressure in '+biome+(wait?' with preparation settled':''),async()=>{
  const state=await beforeNight(biome,true,{points:[[1,-7],[17,-7],[17,7],[1,7],[1,-7]]});
  assert.equal(Number(state.ledger.entries['paid-a6'].n),-280);
  assert(state.structures.some(w=>w.gate));
  const actual=await play(state,true,{structures:true,wait});
  const reference=await play(state,false,{structures:true});
  assert.deepEqual(actual.effects.birth,reference.effects.birth);
  assert(actual.effects.birth.some(row=>state.structures.some(w=>w.kind==='wall'&&w.id===row[3])));
  // Equal total damage can hide an actor abandoning its arrived wall site.
  const quota=actual.effects.birth.reduce((sum,row)=>sum+row[4],0);
  assert.equal(actual.effects.targets.flatMap(([,ids])=>ids).length,quota);
  assert.deepEqual(actual.effects.targets,reference.effects.targets);
  assert.deepEqual(actual.effects.structures,reference.effects.structures);
  assert(actual.disk);
  const saved=deserialize(actual.disk),wave=saved.workerNativeAuthorityCheckpoint.cropWave;
  const strike=wave.actors.find(a=>a.mode==='strike');
  for(const change of [
   w=>w.acquired.push(w.acquired[0]),
   w=>w.acquired.splice(w.acquired.indexOf(strike.id),1),
   w=>{w.acquired[0]='animal-999999';},
   w=>{w.version=1;},
  ]){
   const forged=structuredClone(saved);
   change(forged.workerNativeAuthorityCheckpoint.cropWave);
   assert.throws(()=>savedNativeAuthorityOptions(serialize(forged)),/acquired wave|another source/);
  }
  const remaining=actual.trace.slice(actual.prior);
  assert.deepEqual(await resumeDefense(actual.disk,wait),remaining);
  assert.deepEqual(await resumeDefense(actual.disk,!wait),remaining);
 });
}

test('one pressure wave admits the closed leaf and adjoining walls, including cold approaches and strikes',async()=>{
 const state=deserialize(gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-direct-palisade-before-night.json.gz',import.meta.url))).toString());
 assert.equal(Number(state.ledger.entries['river-plantation-north-palisade'].n),-20);
 // Keep the paid geometry and native roster. Advance only the calendar.
 while(state.day<6){state.day++;state.nightPlan=null;planNight(state);}
 const reference=deserialize(serialize(state));
 delete reference.workerNativeAuthorityCheckpoint;
 const expected=await play(reference,false,{structures:true,source:state.workerNativeAuthorityCheckpoint});
 const gateCuts=new Map(),actual=await play(state,true,{structures:true,gateCuts});
 assert.deepEqual(actual.effects,expected.effects);
 const gate=state.structures.find(w=>w.gate);
 assert.equal(actual.trace.filter(row=>row[2]===gate.id).length,3);
 assert.equal(new Set(actual.trace.map(row=>row[2])).size,4);
 assert.deepEqual([...gateCuts.keys()],['walking','attacking']);
 for(const {disk,prior} of gateCuts.values()){
  for(const forge of [
   s=>{s.structures.find(w=>w.gate).gateOpen=.5;},
   s=>{
    const owner=s.raid.animals.find(a=>a.targetId===gate.id);
    s.raid.reservations[owner.reservation]=s.raid.animals.find(a=>a!==owner).id;
   }
  ]){
   const bad=deserialize(disk);
   forge(bad);
   assert.throws(()=>savedNativeAuthorityOptions(serialize(bad)),/another source/);
  }
  // A selected leaf can open while a worker returns. Only the native
  // reconstruction can tell whether this save supports that pose.
  // Neither a forged opening nor changed geometry may acquire a ticket.
  for(const [forge,rejection] of [
   [leaf=>{leaf.gateOpen=1;},/Native saved crop wave body census rejected/],
   [leaf=>{leaf.material='zarzas';},/bootstrap reconstruction mismatch/],
   [leaf=>{leaf.x+=.1;},/bootstrap reconstruction mismatch/]
  ]){
   const bad=deserialize(disk),commits=[];
   forge(bad.structures.find(w=>w.gate));
   const options=savedNativeAuthorityOptions(serialize(bad));
   await assert.rejects(async()=>{
    const run=await nativeProductionAuthority(bad,{...options,drawCropCohort:true,emptyBeastPhysics:true,onCommit:r=>commits.push(r)});
    await run.close();
   },rejection);
   assert.deepEqual(commits,[]);
  }
  assert.deepEqual(await resumeDefense(disk,false,{partial:false}),actual.trace.slice(prior));
 }
});

test('a stopped animal waits through one ruin and retargets alongside the peer whose swing missed',async()=>{
 const field=await beforeNight('sabana',false);
 while(field.day<100){field.day++;field.nightPlan=null;planNight(field);}
 assert.deepEqual(field.nightPlan.waves.map(row=>row.length),[11]);
 field.time=0;
 transact(field.ledger,'qa-capital',rational(3000));
 // Start after the pressure plan, with no remaining stock and one damaged site.
 for(const p of field.plants)p.alive=false;
 const shop=await nativeProductionAuthority(field,{chunkKeys,navigationView});
 let state;
 try{
  const buy=await shop.command({kind:'placeStructure',id:'second',structure:{kind:'center',x:8,z:-4,yaw:0}});
  assert.equal(buy.value,true,buy.rejection);
  state=deserialize(buy.snapshot);
  assert.equal(Number(state.ledger.entries.second.n),-800);
 }finally{await shop.close();}
 const [first,second]=state.structures;
 first.hp=140;state.time=state.nightPlan.at-.01;
 const run=await nativeProductionAuthority(state,{chunkKeys:[...chunkKeys,'1,3','2,3','3,3','4,3'],navigationView,
   nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true});
 const events=[];
 let world,waiter,retargeted,waitingWorld;
 try{
  const snapshot=await pump(run,run.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
  const cut=prepareWorkerCheckpoint(snapshot,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
  assert.equal(cut.saved,true,cut.reason);
  const fixture=gunzipSync(readFileSync(new URL('./fixtures/savanna-pressure-wait.json.gz',import.meta.url)));
  assert.deepEqual(JSON.parse(serialize(cut.state)),JSON.parse(fixture));
  for(let i=0;i<1200;i++){
   const result=await pump(run,run.dispatch({kind:'advance',seconds:.1,steps:8,nightFastForward:false}));
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   events.push(...result.events);
   world=JSON.parse(result.snapshot);
   if(result.events.some(e=>e.type==='RaidEnded'))break;
   await finishPreparation(run);
   const peer=world.raid?.animals.find(a=>a.id==='animal-70');
   if(peer?.status==='waiting'){waiter=peer;waitingWorld=world;}
   if(peer?.targetId===second.id&&!retargeted)retargeted=peer;
  }
  assert.deepEqual(run.faults,[]);assert.deepEqual(run.errors,[]);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(events.filter(e=>e.type==='StructureRuined').map(e=>e.targetId),[first.id,second.id]);
  const ruins=run.records.filter(r=>r.kind==='center-ruin'&&r.committed);
  assert.equal(ruins.length,2);
  const source=ruins[0].resources.nativeCenterRuin;
  const [pose]=source.waiting.bodies;
  assert.equal(pose.actorId,70);
  assert.equal(pose.quota,4);
  assert.equal(pose.since,waiter.raidWait.since);
  assert(pose.at<pose.since);
  assert(matchesNativeWaveWait(waitingWorld,source.waiting));
  assert.equal(pose.loss.at,pose.at);
  for(const delta of [{bodyId:pose.bodyId+1},{actorId:pose.actorId+1},{quota:pose.quota+1},
     {at:pose.since},{loss:{...pose.loss,eventSequence:pose.loss.eventSequence+1}},{x:pose.x+.25}]){
   const altered=structuredClone(source.waiting);
   Object.assign(altered.bodies[0],delta);
   assert.equal(matchesNativeWaveWait(waitingWorld,altered),false,JSON.stringify(delta));
  }
  assert.equal(retargeted.hitsRemaining,pose.quota);
  assert.equal(retargeted.reservation,targetReservationKey(second,retargeted));
  assert.equal(centerRuinAnimalOwners(source).length+source.waiting.bodies.length+source.pendingRoutes.length,11);
  const miss=events.find(e=>e.type==='AnimalLogicalMiss'&&e.targetId===first.id&&e.animalId==='animal-66');
  assert(miss);
  assert(source.pendingRoutes.some(q=>q.actorId===66&&'structure-'+q.targetId===second.id));
  const births=events.find(e=>e.type==='RaidSpawned').raidFacts.actors;
  const exits=events.filter(e=>e.type==='AnimalRetreating');
  assert.deepEqual(exits.map(e=>e.targetId).sort(),births.map(a=>a.id).sort());
  const attempts=events.filter(e=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(e.type));
  assert.equal(new Set(attempts.map(e=>e.attackId)).size,attempts.length);
  assert.equal(attempts.length+exits.reduce((n,e)=>n+e.hitsRemaining,0),births.reduce((n,a)=>n+a.hitsRemaining,0));
  for(const forged of [{bodyId:source.pendingRoutes[0].bodyId},{since:pose.at-1},{quota:0}]){
   const copy=structuredClone(source);
   Object.assign(copy.waiting.bodies[0],forged);
   assert.throws(()=>centerSource(copy),/waiting body/);
  }
  assert.equal(verifiesCenter({...source,waiting:undefined},ruins[0].commit.worldBoundary,ruins[0].commit.nativeCenterRuin),false);
 }finally{await run.close();}
});

for(const [x,z,angle,crops,damaged] of [[-6,6,7,0],[-6,6,null,1],[8,-4,3.75,0],[8,-4,3.75,0,1],[8,-4,3.75,0,0],[8,-4,0,0,1],[8,-4,3.75,0,'both'],[8,-4,7,0,'both']]){
test('pressure across two centers with a paid settlement at '+[x,z]+' and stock '+crops+
 (damaged===undefined?'':' losing center '+damaged+' angle '+angle),async()=>{
 const farmState=await beforeNight('sabana',false);
 transact(farmState.ledger,'qa-capital',rational(3000));
 // Synthetic stock, ordinary purchase, selection, spawn, damage and departure.
 for(const p of farmState.plants.slice(crops))p.alive=false;
 const shop=await nativeProductionAuthority(farmState,{chunkKeys,navigationView});
 let state;
 try{
  const buy=await shop.command({kind:'placeStructure',id:'second',structure:{kind:'center',x,z,yaw:0}});
  assert.equal(buy.value,true,buy.rejection);
  state=deserialize(buy.snapshot);
  assert.equal(Number(state.ledger.entries.second.n),-800);
 }finally{await shop.close();}
 // Pre-existing damage at birth, just above the collapse threshold.
 const exhaustedSites=damaged==='both';
 if(exhaustedSites)for(const center of state.structures)center.hp=140;
 else if(damaged!==undefined)state.structures[damaged].hp=140;
 planNight(state);
 const view=angle===null?navigationView:{...navigationView,eye:{x:19*Math.cos(angle*Math.PI/8),z:19*Math.sin(angle*Math.PI/8)}};
 const centerCuts=!exhaustedSites&&damaged!==undefined&&angle===3.75?new Map():null;
 const options={structures:true,centerCut:true,view,centerCuts,exhaustedSites};
 const expected=await play(state,false,options);
 const actual=await play(state,true,options);
 if(exhaustedSites){
  assert.deepEqual(actual.effects.birth,expected.effects.birth);
  assert.deepEqual(actual.effects.structures,expected.effects.structures);
  assert.deepEqual(actual.trace.map(row=>row[2]),state.structures.map(s=>s.id));
  if(angle===7){
   assert.deepEqual(actual.waiting.filter(q=>q.purpose==='center').map(q=>q.actorId),[64]);
   assert.deepEqual(actual.trace.map(row=>row[1]),[64,65]);
   assert.deepEqual(expected.effects.targets.flatMap(([,ids])=>ids).sort(),state.structures.map(s=>s.id).sort());
  }else assert.deepEqual(actual.effects.targets,expected.effects.targets);
  return;
 }
 assert.deepEqual(actual.effects,expected.effects);
 const [first,second]=state.structures;
 assert.equal(actual.trace.length,7);
 if(crops){
  const [,actor,target]=actual.trace[0];
  assert.equal(target,state.plants[0].id);
  assert(actual.trace.some(row=>row[1]===actor&&row[2]===second.id));
 }else{
  assert.deepEqual(new Set(actual.trace.map(row=>row[2])),new Set([first.id,second.id]));
  assert(actual.disk);
  if(damaged!==undefined){
   if(angle===0){
    assert(actual.effects.birth.every(row=>row[3]===second.id));
   }else{
    const browser=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/savanna712-pressure-centers.json.gz',import.meta.url))));
    browser.structures[damaged].hp=140;
    assert.deepEqual(JSON.parse(actual.disk),browser);
   }
   const fallen=state.structures[damaged].id,survivor=state.structures[1-damaged].id;
   const hitter=actual.trace.find(([,id,target])=>target===fallen)[1];
   assert.deepEqual(actual.trace.filter(([,id])=>id===hitter).map(row=>row[2]),
     expected.effects.targets.find(([id])=>id==='animal-'+hitter)[1]);
   assert(actual.trace.some(([,id,target])=>id===hitter&&target===survivor));
   assert.equal(actual.effects.structures[damaged][1],0);
   if(centerCuts){
    assert.deepEqual([...centerCuts.keys()],['collapsing','ruined']);
    for(const {disk,prior} of centerCuts.values()){
     assert.deepEqual(await resumeDefense(disk,false,{partial:false}),actual.trace.slice(prior));
    }
    if(damaged===0){
     for(const [phase,{disk}] of centerCuts){
      const fixture=gunzipSync(readFileSync(new URL('./fixtures/savanna712-pressure-'+phase+'.json.gz',import.meta.url)));
      // These shipping checkpoints predate the separate pose timestamp.
      // Exercise the old bytes as well as today's checkpoint and require
      // the new pose to be exactly the substep before the public stop.
      const legacy=JSON.parse(fixture),stop=legacy.events.find(e=>e.centerApproachStop).centerApproachStop;
      assert(!('poseAt' in stop));
      assert.deepEqual(await resumeDefense(fixture.toString(),false,{partial:false}),actual.trace.slice(centerCuts.get(phase).prior));
      stop.poseAt=stop.at-.02;
      assert.deepEqual(JSON.parse(disk),legacy);
     }
     const cut=deserialize(centerCuts.get('collapsing').disk);
     const wave=cut.workerNativeAuthorityCheckpoint.cropWave;
     assert.equal(wave.nextPending,'animal-65');
     const cold=await nativeProductionAuthority(deserialize(centerCuts.get('collapsing').disk),{
      ...savedNativeAuthorityOptions(centerCuts.get('collapsing').disk),drawCropCohort:true,emptyBeastPhysics:true});
     try{
      const snapshot=await pump(cold,cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}));
      const again=prepareWorkerCheckpoint(snapshot,{slotId:cut.slotId,policy:{nativeAuthority:true},savedAt:1});
      assert.equal(again.saved,true,again.reason);
      assert.deepEqual(again.state.workerNativeAuthorityCheckpoint.cropWave,wave);
     }finally{await cold.close();}
     for(const id of [wave.acquired[0],'animal-999999']){
      wave.nextPending=id;
      assert.throws(()=>savedNativeAuthorityOptions(serialize(cut)),/pending wave turn/);
     }
     const ruins=deserialize(centerCuts.get('ruined').disk);
     const order=ruins.workerNativeAuthorityCheckpoint.cropWave.acquired;
     assert.equal(order.length,3);
     // A straight path to the SAME endpoint passes the static sweep but
     // hits a peer in motion. It must not replace the leased corridor.
     const forged=structuredClone(ruins);
     const peer=forged.raid.animals.find(a=>a.id==='animal-65');
     peer.path=[{x:Math.fround(peer.approach.x),z:Math.fround(peer.approach.z)}];
     await assert.rejects(async()=>{
      const run=await nativeProductionAuthority(forged,{...savedNativeAuthorityOptions(serialize(forged)),
       drawCropCohort:true,emptyBeastPhysics:true});
      await run.close();
     },/Native saved wave route clearance rejected: -4/);
     order.reverse();
     assert.deepEqual(await resumeDefense(serialize(ruins),false,{partial:false}),
       actual.trace.slice(centerCuts.get('ruined').prior));
    }
   }
  }else if(x===8){
   const cut=deserialize(actual.disk);
   const fromDisk=deserialize(gunzipSync(readFileSync(new URL('./fixtures/savanna712-pressure-centers.json.gz',import.meta.url))).toString());
   const wave=s=>s.workerNativeAuthorityCheckpoint.cropWave;
   assert.deepEqual(wave(cut),wave(fromDisk));
   assert.equal(wave(cut).acquired.length,3);
   assert.deepEqual(cut.raid.animals,fromDisk.raid.animals);
  }
  const bad=deserialize(actual.disk);
  bad.structures[1].x+=.1;
  await assert.rejects(async()=>{
   const run=await nativeProductionAuthority(bad,{...savedNativeAuthorityOptions(serialize(bad)),drawCropCohort:true,emptyBeastPhysics:true});
   await run.close();
  },/Non-shield polygon differs from Game/);
  assert.deepEqual(await resumeDefense(actual.disk,false,{partial:false}),actual.trace.slice(actual.prior));
 }
});
}

test('a blocked preparer, pause and speed changes preserve wave ownership',async()=>{
 const state=await beforeNight('desierto',true);
 assert.deepEqual(await play(state,true,{hold:true}),await play(state,true,{hold:true}));
});

async function largePressureField(){
 const seed=gunzipSync(readFileSync(new URL('./fixtures/sabana712-d18-farm-rhino-wave.json.gz',import.meta.url))).toString();
 const state=Object.assign(deserialize(seed),{time:0,nightPlan:null});
 // Fixture capital and calendar only. Purchases, pressure history, rolls,
 // spawn, target selection, leases and playback are production paths.
 transact(state.ledger,'qa-field-capital',rational(3000));
 const chunkKeys=Array.from({length:25},(_,i)=>[i%5,Math.floor(i/5)-2].join(','));
 const shop=await nativeProductionAuthority(state,{chunkKeys,navigationView});
 let field;
 try{
  let paid=0;
  for(const z of [8,12,16,20,24,-8,-12,-16,-20,-24])for(const x of [18,22,26,30,34,38,42,46,50]){
   if(paid===20)break;
   const p=await shop.command({kind:'plant',id:'a6-tree-'+x+'-'+z,species:'platano',x,z});
   if(p.value===true)paid++;
  }
  assert.equal(paid,20);
  field=shop.snapshot();
 }finally{await shop.close();}
 while(field.day<100){
  field.day++;field.nightPlan=null;planNight(field);
  if(field.nightPlan.group.filter(id=>id==='rhino').length>=2)break;
 }
 assert.deepEqual(field.nightPlan.waves.map(w=>w.length),[16,10]);
 field.time=field.nightPlan.at-.01;
 return {field,chunkKeys};
}

test('pressure may assign several bodies of the largest species without changing their footprints',async()=>{
 const {field,chunkKeys}=await largePressureField();
 const run=await nativeProductionAuthority(field,{chunkKeys,navigationView,nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true});
 const declarations=[],send=run.controlPort.postMessage;
 run.controlPort.postMessage=message=>{if(message.cropWaveBirth)declarations.push(message.cropWaveBirth);send(message);};
 try{
  const routes=new Map();
  let rhinos;
  for(let i=0;i<60&&routes.size<2;i++){
   const result=await pump(run,run.dispatch({kind:'advance',seconds:.05,steps:2,nightFastForward:false}));
   for(const key of result.residency.missing)await run.command({kind:'addChunk',key});
   const born=result.events.find(e=>e.type==='RaidSpawned');
   if(born)rhinos=born.raidFacts.actors.filter(a=>a.species==='rhino');
   await run.present();
   for(const actor of rhinos??[]){
    const id=Number(actor.id.slice(7));
    const route=run.records.find(r=>r.committed&&r.cropBinding?.reference.actorId===id);
    if(route&&!routes.has(id)){
     const {nativeSubmission}=await pump(run,route.packet.presented);
     assert.equal(nativeSubmission.assignment,route.cropBinding.assignmentSequence);
     routes.set(id,route.cropBinding.reference);
    }
   }
  }
  assert.equal(declarations.length,1);
  assert.equal(rhinos.length,2);
  assert.equal(routes.size,2);
  const owners=[...declarations[0].requests,...(declarations[0].waiting??[])];
  assert.equal(owners.length,16);
  assert.equal(new Set(owners.map(row=>row.bodyId)).size,16);
  for(const actor of rhinos){
   const id=Number(actor.id.slice(7)),owner=owners.find(q=>q.actorId===id),route=routes.get(id);
   assert.deepEqual([owner.x,owner.z,owner.radius],[actor.spawn.x,actor.spawn.z,ANIMAL_ACTIONS.animals.rhino.presentation.footprint.radius]);
   assert.deepEqual([route.kind,route.bodyId,route.radius],[26,owner.bodyId,owner.radius]);
  }
  const live=run.snapshot();
  assert(nativeShelteredPressureWave(live));
  live.raid.animals.find(a=>a.species==='rhino').radius-=.01;
  assert.equal(nativeShelteredPressureWave(live),false);
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
 }finally{await run.close();}
});

test('the last center can fall while a peer keeps a crop lease and another animal leaves',()=>{
 for(const phase of ['collapsing','ruined']){
  const state=deserialize(gunzipSync(readFileSync(new URL('./fixtures/pressure-leases-'+phase+'.json.gz',import.meta.url))).toString());
  // Isolate the last-site rule using the recorded collapse and wave.
  const [center,other]=state.structures;
  Object.assign(other,{status:'ruined',hp:0});
  const leaving=state.raid.animals.find(a=>a.status==='retreating'&&a.hitsRemaining===0);
  const peer=state.raid.animals.find(a=>a.targetId?.startsWith('plant-')&&state.raid.reservations[a.reservation]===a.id);
  assert(leaving&&peer);
  const impact=nativeWaveCenterCollapseImpact(state,center);
  assert(impact);
  assert(nativeShelteredPressureWave(state));
  assert.deepEqual(nativeRetreatSubject(state,leaving),leaving.exit??leaving.spawn);
  assert.equal(state.raid.reservations[peer.reservation],peer.id);
  impact.targetId=other.id;
  assert.equal(nativeWaveCenterCollapseImpact(state,center),null);
  assert.equal(nativeShelteredPressureWave(state),false);
 }
});

// Real saves on either side of the collapse. Replaying a different set of
// routes must not change the stored lease or spend an attack twice.
for(const phase of ['collapsing','ruined'])test('crop leases restored with their original site '+phase,async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/pressure-leases-'+phase+'.json.gz',import.meta.url))).toString();
 const state=deserialize(disk),wave=state.workerNativeAuthorityCheckpoint.cropWave;
 assert.equal(wave.version,6);
 assert.equal(state.structures[0].status,phase);
 const budget=state.raid.animals.reduce((sum,a)=>sum+a.hitsRemaining,0)+
   state.raid.waves.slice(state.raid.waveIndex+1).flat().reduce((sum,a)=>sum+a.hits,0);
 const index=wave.actors.findIndex(a=>a.pace?.centerId===2&&wave.acquired.includes(a.id));
 assert(index>=0&&wave.actors.filter(a=>a.pace).length>1);
 const second=state.structures[1];
 const wrong=deserialize(disk),changed=wrong.workerNativeAuthorityCheckpoint.cropWave.actors[index];
 Object.assign(changed.pace,{centerId:Number(second.id.slice(10)),centerX:second.x,centerZ:second.z});
 const changedApproach=wrong.raid.animals.find(a=>a.id===changed.id).approach;
 assert.equal(changedApproach.paceSite,undefined);
 assert.throws(()=>savedNativeAuthorityOptions(serialize(wrong)),/another source/);
 changedApproach.paceSite=second.id;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(wrong)),/another source/);
 const expired=deserialize(disk),claims=waveCropPaceCuts(expired);
 assert.equal(claims.get(changed.id),'structure-2');
 for(let i=0;i<201;i++)emit(expired,'Diagnostic');
 assert(!expired.events.some(e=>e.structureHit?.leases));
 assert.deepEqual(waveCropPaceCuts(expired),claims);
 const member=expired.raid.waveOrigin.raidFacts.actors.find(a=>a.id===changed.id);
 member.paceLoss.sequence=expired.sequence;
 assert.equal(waveCropPaceCuts(expired),null);
 const legacy=deserialize(disk);
 const loss=legacy.events.find(e=>e.structureHit?.leases);
 assert(loss.structureHit.leases.some(l=>l.actor===changed.id&&l.target===changed.pace.targetId));
 delete loss.structureHit.leases;
 for(const row of wave.actors)if(row.pace?.centerId===2)
   legacy.raid.animals.find(a=>a.id===row.id).approach.paceSite='structure-2';
 legacy.workerNativeAuthorityCheckpoint.cropWave.version=5;
 assert.doesNotThrow(()=>savedNativeAuthorityOptions(serialize(legacy)));
 for(const patch of [null,{centerId:Number(second.id.slice(10)),centerX:second.x,centerZ:second.z},{centerX:0},{targetId:'plant-1'},{centerId:0}]){
  const copy=deserialize(disk),row=copy.workerNativeAuthorityCheckpoint.cropWave.actors[index];
  if(patch)Object.assign(row.pace,patch);else delete row.pace;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(copy)),/pacing site|another source/);
 }
 const restored=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),emptyBeastPhysics:true,drawCropCohort:true});
 try{
  await untilProduction(restored,()=>restored.records.filter(r=>r.committed&&r.cropBinding).length===wave.acquired.length);
  const owners=restored.records.filter(r=>r.committed&&r.cropBinding).map(r=>r.cropBinding.reference);
  assert.deepEqual(owners.map(r=>'animal-'+r.actorId),wave.acquired);
  for(const owner of owners){
   const {pace}=wave.actors.find(row=>row.id==='animal-'+owner.actorId);
   if(pace)assert.deepEqual([owner.centerId,owner.centerX,owner.centerZ,'plant-'+owner.targetId],
    [pace.centerId,pace.centerX,pace.centerZ,pace.targetId]);
  }
  const actual=[];
  let remainder=0;
  for(let n=0;n<1500&&!actual.some(e=>e.type==='RaidEnded');n++){
   const result=await pump(restored,restored.dispatch({kind:'advance',seconds:remainder||.1,steps:remainder?1:8,nightFastForward:false}));
   remainder=result.centerMotionPublication?.remainingSeconds??0;
   assert.deepEqual(result.residency.missing,[]);
   actual.push(...result.events);
   await restored.present();
   await untilProduction(restored,()=>restored.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
  }
  assert.equal(actual.filter(e=>e.type==='RaidEnded').length,1);
  const hits=actual.filter(e=>e.type==='AnimalLogicalHit'||e.type==='AnimalLogicalMiss');
  assert(hits.length>0);
  assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
  assert.equal(hits.length+actual.filter(e=>e.type==='AnimalRetreating').reduce((n,e)=>n+e.hitsRemaining,0),budget);
  assert.equal(actual.filter(e=>e.type==='StructureRuined'&&e.targetId===state.structures[0].id).length,phase==='collapsing'?1:0);
  assert.deepEqual(restored.errors,[]);
  assert.deepEqual(restored.faults,[]);
 }finally{await restored.close();}
});

test('a stopped retreat is replanned from its current body when the way becomes blocked',async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/pressure-before-retreat-stop.json.gz',import.meta.url))).toString();
 const state=deserialize(disk),run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(disk),emptyBeastPhysics:true,drawCropCohort:true});
 try{
  await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===state.workerNativeAuthorityCheckpoint.cropWave.acquired.length);
  let blocked=null;
  for(let n=0;n<50;n++){
   const result=await pump(run,run.dispatch({kind:'advance',seconds:.8,steps:1,nightFastForward:false}));
   const stop=result.events.find(e=>e.type==='AnimalRetreatRouteStopped');
   const animals=JSON.parse(result.snapshot).raid?.animals;
   await run.present();
   await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
   if(blocked){
    const actor=animals?.find(a=>a.id===blocked.id);
    if(!actor||actor.status==='gone'||actor.status==='retreating'&&Math.hypot(actor.x-blocked.x,actor.z-blocked.z)>.1){
     assert.deepEqual(run.faults,[]);
     assert.deepEqual(run.errors,[]);
     return;
    }
   }else if(stop){
    const actor=animals.find(a=>a.id===stop.targetId),exit=actor.exit??actor.spawn;
    assert.deepEqual([stop.cropReservationStop.targetX,stop.cropReservationStop.targetZ],[exit.x,exit.z]);
    assert.equal(actor.status,'retreating');
    blocked=actor;
   }
  }
  assert.fail('Expected a blocked retreat followed by departure');
 }finally{await run.close();}
});

// Fixed W105 snapshots preserve the rare invalidation and corruption cases
// even when a new path no longer causes the same animals to meet.
function pressureCut(key){
 return JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/pressure-cut-'+key+'.json.gz',import.meta.url))));
}

test('a structural hit remains counted after its event leaves the journal',()=>{
 const {state:s,event,animalId}=pressureCut('approach');
 const animal=s.raid.animals.find(a=>a.id===animalId);
 assert.equal(event.targetId,animal.id);
 const source=savedNativeWaveBirth(s).members.get(animal.id),proof=source.structurePrefix;
 assert(proof&&animal.agriculturalAttackIds?.length);
 assert(nativeWaveApproachRetirement(s,animal));
 assert.notEqual(proof.last.targetId,event.centerApproachStop.center);
 assert.equal(source.hitsRemaining-animal.hitsRemaining,proof.count+animal.agriculturalAttackIds.length);
 const last=proof.last;
 for(const [object,patch] of [[proof,{count:0}],[proof,{count:proof.count+1}],[last,{sequence:s.sequence}],
  [last,{targetId:event.centerApproachStop.center}],[last,{x:last.x+1}],[last,{actor:'animal-0'}],
  [last,{attackId:animal.agriculturalAttackIds[0]}],[last,{hp:last.previousHp}]]){
  const backup={...object};
  Object.assign(object,patch);
  assert(!nativeWaveApproachRetirement(s,animal));
  Object.assign(object,backup);
 }
 assert(nativeWaveApproachRetirement(s,animal));
});

test('a waiting body retains its last crop debit after the journal rotates',()=>{
 const {state:s,event,animalId}=pressureCut('wait');
 const animal=s.raid.animals.find(a=>a.id===animalId);
 assert.equal(event.targetId,animal.id);
 assert(nativeWaveWaitRetreatWitness(s,animal));
 const source=savedNativeWaveBirth(s).members.get(animal.id);
 assert(source.cropPrefix?.count>0);
 assert.equal(source.cropPrefix.attackId,animal.agriculturalAttackIds[source.cropPrefix.count-1]);
 const fact=s.events.find(e=>e.id===event.id);
 for(const [object,patch] of [[fact.cropLossWait,{quota:0}],[fact.cropLossWait,{eventId:'event-1'}],
  [fact.cropLossWait,{at:s.elapsed+1}],[source.cropPrefix,{attackId:'attack-1'}],
  [source.cropPrefix,{count:source.hitsRemaining+1}],[source.cropPrefix,{sequence:s.sequence}]]){
  const backup={...object};
  Object.assign(object,patch);
  assert.equal(nativeWaveWaitRetreatWitness(s,animal),false);
  Object.assign(object,backup);
 }
 assert(nativeWaveWaitRetreatWitness(s,animal));
});

test('a lost crop must belong to the same retiring actor',()=>{
 const {state:s,event,animalId}=pressureCut('nearby');
 const animal=s.raid.animals.find(a=>a.id===animalId);
 assert.equal(event.targetId,animal.id);
 const miss=s.events.find(e=>e.cropLoss&&e.animalId===animal.id);
 assert(miss);
 assert(nativeWaveApproachRetirement(s,animal));
 const old=miss.cropLoss.id;
 for(const id of ['event-1',miss.id]){
  miss.cropLoss.id=id;
  assert(!nativeWaveApproachRetirement(s,animal));
 }
 miss.cropLoss.id=old;
 assert(nativeWaveApproachRetirement(s,animal));
 // Rotate the journal through the miss, retaining the later damage.
 for(let n=0;n<200&&s.events.includes(miss);n++)emit(s,'Diagnostic');
 assert(!s.events.includes(miss));
 assert(nativeWaveApproachRetirement(s,animal));
 const prefix=savedNativeWaveBirth(s).members.get(animal.id).cropMissPrefix;
 assert.equal(prefix.last.attackId,miss.attackId);
 prefix.last.cropLoss.id='event-1';
 assert.equal(savedNativeWaveBirth(s),null);
});

for(const [seconds,steps,ruins,retainLost,stock=0,secondHp,nearby,reversed] of [[.1,8,true,false,75,140,false,true],[.1,8,true,false,75,null,true],[.1,8,true,false,75,140],[.1,8,true,false,75],[.1,8,true,true,75],[.8,1],[.1,8],[.1,10],[.1,8,true],[.1,8,true,true]])
test(reversed?'a structural hit outside the journal still counts after a crop and a second collapse':nearby?'a crop route keeps its pacing circle when that center falls and the next strike uses the surviving site':secondHp?'a center falls during leased crop routes and its attacker can return to a crop':stock&&retainLost?'a revoked strike clock cannot return alongside the same waiting body':stock?'a mixed wave transfers spent attackers from crops to two sites and leaves once':retainLost?'a revoked approach clock cannot stay active through a center ruin':ruins?'a lost approach and spent strikes keep their bodies through two ruins and the following wave':`a folded approach past a stationary peer releases the last crop and drains both waves (${steps} steps of ${seconds}s)`,async t=>{
 let {field,chunkKeys}=await largePressureField();
 if(ruins){
  chunkKeys=[...chunkKeys,'3,3','4,3'];
  field.time=0;
  transact(field.ledger,'qa-second-capital',rational(3000));
  // Vary stock after the pressure roll. Keep the actual crops alive during
  // placement so the purchase and all following routes use the same world.
  const selected=new Set(field.plants.filter(p=>p.alive&&(nearby||Math.hypot(p.x-47,p.z+8)>12)).slice(0,stock));
  assert.equal(selected.size,stock);
  for(const p of field.plants)if(!selected.has(p))p.alive=false;
  const shop=await nativeProductionAuthority(field,{chunkKeys,navigationView});
  try{
   const buy=await shop.command({kind:'placeStructure',id:'second',structure:{kind:'center',x:nearby?83:47,z:nearby?15:-8,yaw:0}});
   assert.equal(buy.value,true,buy.rejection);
   field=deserialize(buy.snapshot);
   assert.equal(Number(field.ledger.entries.second.n),-800);
  }finally{await shop.close();}
  if(secondHp)field.structures[1].hp=secondHp;
  field.structures[0].hp=140;field.time=field.nightPlan.at-.01;
  if(reversed)field.structures.reverse();
 }
 // Include the second wave's spawn sectors up front. No terrain update or
 // extra snapshot should be needed to make a pending reservation progress.
 let stale;
 const run=await nativeProductionAuthority(field,{chunkKeys:[...chunkKeys,'1,3','2,3'],navigationView,
  nativeWorkerLifecycle:true,emptyBeastPhysics:true,drawCropCohort:true,
  onPrepare(record){
   if(!retainLost||record.kind!=='center-ruin')return;
   const waiting=record.resources.nativeCenterRuin.waiting.bodies.filter(row=>row.loss);
   const prior=run.records.findLast(r=>r.committed&&r.cropBinding?.reference.kind===(stock?27:26)&&
     waiting.some(row=>row.actorId===r.cropBinding.reference.actorId&&row.bodyId===r.cropBinding.reference.bodyId));
   assert(prior?.cropGroup);
   record.extraAnimalClock=prior.cropGroup;
   stale=record;
  }});
 const waves=[],gone=[],ended=[],impacts=[],retreats=[],stops=[];
 try{
  let advances=0,executed=0,remainder=0,mixedHit=false,survivingSite=false;
  while(executed*seconds<800&&!ended.length){
   const interval=remainder||seconds,count=remainder?1:steps;
   const advance=run.dispatch({kind:'advance',seconds:interval,steps:count,nightFastForward:false});
   if(retainLost&&advance instanceof Promise){
    let settled=false;
    advance.then(()=>{settled=true;},()=>{settled=true;});
    await untilProduction(run,()=>settled||run.errors.length,{publish:false});
    if(run.errors.length){
     assert(stale&&!stale.committed);
     assert.match(String(run.errors[0]),/Center ruin lacks its acquired wave retreat clocks/);
     return;
    }
   }
   const result=await pump(run,advance);
   const cut=result.centerMotionPublication;
   remainder=cut?.remainingSeconds??0;
   if(cut){
    if((nearby||reversed)&&cut.kind!==4){
     const owner=run.records.find(r=>r.committed&&r.cropBinding?.reference.worldBoundary.ticket===cut.worldBoundary?.ticket)?.cropBinding;
     assert(owner&&owner.reference.actorId===cut.actorId&&owner.reference.kind===cut.kind&&
       [26,27].includes(cut.kind)&&owner.reference.worldBoundary.effectiveTime===cut.worldBoundary.effectiveTime&&
       cut.worldBoundary.effectiveTime<=result.elapsed&&(cut.kind!==27||owner.attackId===cut.attackId),JSON.stringify(cut));
    }else assert(ruins&&cut.kind===4&&cut.worldBoundary.effectiveTime===result.elapsed,JSON.stringify(cut));
    assert(remainder>=0&&(remainder<interval||(nearby||reversed)&&cut.kind!==4&&remainder===interval),JSON.stringify(cut));
   }
   assert(result.stepsExecuted>=(remainder?0:1)&&result.stepsExecuted<=count-(remainder?1:0));
   advances++;executed+=result.stepsExecuted;
   assert.deepEqual(result.residency.missing,[]);
   for(const event of result.events){
    if(event.type==='RaidSpawned'||event.type==='RaidWaveSpawned')waves.push(event.raidFacts.actors);
    if(event.type==='AnimalLogicalHit'||event.type==='AnimalLogicalMiss')impacts.push(event);
    if(event.type==='AnimalRetreating')retreats.push(event);
    if(event.type==='AnimalRetreatRouteStopped')stops.push(event);
    if(stock&&event.type==='StructureHit'&&!mixedHit){
     const s=JSON.parse(result.snapshot);
     mixedHit=s.plants.some(p=>canAttackCrop(s,p))&&s.raid.animals.some(a=>a.id===event.animalId&&a.agriculturalAttackIds?.length);
    }
    if(!reversed&&secondHp&&event.type==='StructureRuined'&&!survivingSite){
     const s=JSON.parse(result.snapshot);
     assert.equal(event.targetId,s.structures[1].id);
     assert.equal(s.structures[0].status,'intact');
     const source=run.records.find(row=>row.kind==='center-ruin').resources.nativeCenterRuin;
     const prior=source.finishedStrikes.filter(row=>!row.proof.reference.purpose);
     assert(prior.length>0);
     for(const row of prior){
      assert(nativeCenterRuinPriorStrikeMatches(s,row));
      assert.equal(nativeCenterRuinPriorStrikeMatches(s,{...row,at:row.at-.02}),false);
      const {proof}=row;
      assert.equal(nativeCenterRuinPriorStrikeMatches(s,{...row,proof:{...proof,attackId:proof.attackId+1}}),false);
      assert.equal(nativeCenterRuinPriorStrikeMatches(s,{...row,proof:{...proof,reference:{...proof.reference,targetX:proof.reference.targetX+.2}}}),false);
     }
     survivingSite=true;
    }
    if(reversed&&event.type==='StructureHit'&&!survivingSite){
     const s=JSON.parse(result.snapshot);
     const actor=s.raid.animals.find(a=>a.id===event.animalId);
     const damage=s.events.find(e=>e.id===event.id);
     const hit=s.events[s.events.indexOf(damage)+1];
     assert.equal(hit.type,'AnimalLogicalHit');
     for(let n=0;n<200&&s.events.includes(damage);n++)emit(s,'Diagnostic');
     assert.equal(s.events[0],hit);
     const proof=savedNativeWaveBirth(s).members.get(actor.id).structurePrefix;
     assert.equal(proof.last.attackId,hit.attackId);
     hit.targetId='structure-0';
     assert.equal(savedNativeWaveBirth(s),null);
     hit.targetId=event.targetId;
     emit(s,'Diagnostic');
     assert.equal(savedNativeWaveBirth(s).members.get(actor.id).structurePrefix.count,1);
     survivingSite=true;
    }
    if(!reversed&&stock&&event.type==='StructureRuined'&&!survivingSite){
     const s=JSON.parse(result.snapshot);
     if(s.structures[0].status==='ruined'&&s.structures[1].status==='intact'){
      if(nearby){
       const source=run.records.find(row=>row.kind==='center-ruin').resources.nativeCenterRuin;
       const owners=centerRuinAnimalOwners(source).filter(p=>p.reference.purpose===undefined);
       assert(owners.some(o=>o.reference.kind===26&&waveCropPaceSite(s,o.reference)===s.structures[0]));
       for(const owner of owners){
        const site=waveCropPaceSite(s,owner.reference);
        assert(site);
        assert(nativeAnimalCropPublicationMatches(s,owner));
        for(const patch of [{centerX:site.x+1},{centerZ:site.z+1},{centerId:0}])
         assert.equal(nativeAnimalCropPublicationMatches(s,{...owner,reference:{...owner.reference,...patch}}),false);
       }
      }else assert(nativeShelteredCropCenterSuccessor(s,s.raid.animals.find(a=>a.status!=='gone')));
      survivingSite=true;
     }
    }
    if(event.type==='RaidEnded')ended.push(event);
   }
   gone.push(...result.presentationJournal.filter(e=>e.kind==='animalGone').map(e=>e.actorId));
   await run.present();
   await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
  }
  t.diagnostic(JSON.stringify({steps,seconds,advances,executed,hits:impacts.length,stops:stops.length,ended:ended[0]?.simulationTime}));
  assert.deepEqual(waves.map(w=>w.length),[16,10]);
  assert.equal(ended.length,1,JSON.stringify({gone:gone.length,impacts:impacts.length,last:run.authority.nativeIntentProductionStatus().last}));
  assert(!retainLost,'Host accepted a revoked clock');
  const actors=waves.flat(),ids=actors.map(a=>a.id).sort();
  assert.deepEqual(gone.sort(),ids);
  if(ruins){
   const falls=run.records.filter(row=>row.kind==='center-ruin'&&row.committed);
   assert.equal(falls.length,2);
   const source=falls[0].resources.nativeCenterRuin;
   if(reversed){
    assert(survivingSite);
   }else if(secondHp){
    assert(mixedHit&&survivingSite);
    // The attacker can leave as soon as the center is lost, even before
    // the rubble settles. Check its next assignment on the same body.
    const prior=run.records.findLast(row=>row.committed&&row.cropBinding?.reference.kind===27&&
      row.cropBinding.reference.purpose==='center'&&'structure-'+row.cropBinding.reference.targetId===field.structures[1].id)?.cropBinding;
    assert(prior);
    const next=run.records.find(row=>row.committed&&row.cropBinding?.reference.actorId===prior.reference.actorId&&
      row.cropBinding.assignmentSequence>prior.assignmentSequence);
    assert(next?.cropBinding);
    const ref=next.cropBinding.reference;
    assert.deepEqual([ref.kind,ref.purpose,ref.bodyId],[26,undefined,prior.reference.bodyId]);
    assert(field.plants.some(p=>p.id==='plant-'+ref.targetId));
    assert(ref.worldBoundary.effectiveTime>=prior.reference.endTime-1e-8);
    const forged=structuredClone(source);
    const terminal=forged.finishedStrikes.find(row=>!row.proof.reference.purpose).proof;
    for(const r of [terminal.reference,terminal.preparedReference])r.centerX+=1;
    assert.throws(()=>centerSource(forged));
   }else if(nearby){
    assert(survivingSite);
    assert(run.records.some(row=>row.committed&&row.cropBinding?.reference.kind===27&&
      !row.cropBinding.reference.purpose&&row.cropBinding.reference.worldBoundary.effectiveTime>source.end&&
      waveCropPaceSite(field,row.cropBinding.reference)===field.structures[1]));
   }else if(stock){
    assert(mixedHit&&survivingSite,JSON.stringify({mixedHit,survivingSite}));
    assert(source.waiting.bodies.some(row=>row.loss));
    assert(retreats.some(e=>e.centerApproachStop&&e.centerApproachStop.at<e.simulationTime));
   }else{
    assert(source.waiting.bodies.some(row=>row.phase>0&&row.loss&&row.at<row.since));
    assert(source.finishedStrikes.length>0);
    assert(source.pendingRoutes.length>0);
   }
   for(const a of waves[1]){
    const exit=retreats.find(e=>e.targetId===a.id);
    assert.equal(exit.reason,'no-reachable-unleased-target');
    assert.equal(exit.hitsRemaining,a.hitsRemaining);
   }
  }
  // The saved obstruction above exercises revocation independently of route choice.
  for(const event of stops){
   const owner=actors.find(a=>a.id===event.targetId),exit=owner.exit??owner.spawn;
   assert.deepEqual([event.cropReservationStop.targetX,event.cropReservationStop.targetZ],[exit.x,exit.z]);
  }
  assert.deepEqual(retreats.map(e=>e.targetId).sort(),ids);
  assert.equal(new Set(impacts.map(e=>e.attackId)).size,impacts.length);
  assert.equal(impacts.length+retreats.reduce((n,e)=>n+e.hitsRemaining,0),actors.reduce((n,a)=>n+a.hitsRemaining,0));
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
 }finally{await run.close();}
});
