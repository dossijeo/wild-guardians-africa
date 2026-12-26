import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize,validateSnapshot} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {planNight} from '../src/simulation/raids.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush,pair,preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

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

async function submitPendingOpening(world,replacement,hold,route,flight,{adversarial=false}={}){
 const [gate]=flight.openingGates;
 const clock={version:1,epoch:0,elapsed:flight.at,safeUntil:flight.at,anchorAbsoluteMs:0,paused:true,segments:[]};
 const metadata={clock,nativeWorldBoundary:flight.worldBoundary??null,recoveredPendingFlight:flight};
 const proof={...metadata,recoveredFlightGateWitness:[{gateId:gate.gateId,id:replacement.buffer.__remoteGpuId,offset:0}]};
 async function present(value,settings,groups){
  const packet=replacement.frame(value,settings,groups);
  await flush();await replacement.host.idle();replacement.host.present();await packet;
 }
 const check=()=>world.authority.checkHeldDraw(30,hold,route);
 if(adversarial){
  const other=replacement.client.device.createBuffer({size:16,usage:72});
  const unused=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer:other}}]});
  await present(gate.opening,metadata);
  await assert.rejects(check(),/Missing submitted worker route/);
  await present(0,proof);
  await assert.rejects(check(),/Missing submitted worker route/);
  await present(gate.opening,proof,[unused]);
  await assert.rejects(check(),/Missing submitted worker route/);
  await present(gate.opening,proof);
  await check();
  await present(gate.opening,metadata);
  await assert.rejects(check(),/Missing submitted worker route/);
 }
 await present(gate.opening,proof);
 const observed=await check();
 assert.deepEqual(observed.flightGateOpenings,[{gateId:gate.gateId,opening:Math.fround(gate.opening)}]);
 assert.deepEqual(observed.worldBoundary,flight.worldBoundary??null);
}

async function recoverPendingOpening(disk){
 let held,replacement;
 const world=await open(serialize(disk),{onReady(record,{signal}){
  if(record.kind==='home-route'&&!held){
   held=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Preparation cancelled','AbortError')),{once:true}));
  }
 }});
 try{
  await untilProduction(world,()=>held?.packet);
  const command={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  const advance=world.command(command);
  advance.catch(()=>{});
  world.gpu.device.destroy();world.retireResourceEndpoint();
  const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const cut=await advance;
  assert.equal(cut.elapsed,disk.elapsed);
  assert.equal(cut.stepsExecuted,0);
  assert.deepEqual(cut.pendingFlightRecoveryCut,{version:1,holdId:30,pendingAt:disk.elapsed,worldBoundary:null,remainingSeconds:.05});
  const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(retired.terminal&&retired.callbacksSettled);
  await assert.rejects(held.packet.presented);
  assert.equal(held.committed,false);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,pendingFlight:true,members:[]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
    {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  const flight=source.pendingFlight,[gate]=flight.openingGates;
  assert.equal(flight.at,disk.elapsed);
  assert.equal(gate.gateId,7);
  assert.equal(gate.opening,gateOf(disk).gateOpen);
  await submitPendingOpening(world,replacement,hold,route,flight,{adversarial:true});
  await world.attachRecoveredResources(replacement);
  assert(world.authority.resumeNativeIntentProduction(hold));
  await untilProduction(world,()=>world.records.some(row=>row.kind==='home-route'&&row.committed));
  const resumed=world.records.find(row=>row.kind==='home-route'&&row.committed);
  assert.notEqual(resumed.resources.worldBoundary.ticket,held.resources.worldBoundary.ticket);
  assert.deepEqual(resumed.resources.gates[0].rows,held.resources.gates[0].rows);
  assert.equal(world.snapshot().elapsed,disk.elapsed);
  const acquired=await world.command(command);
  assert.equal(acquired.elapsed,disk.elapsed);
  assert.equal(acquired.stepsExecuted,0);
  assert.equal(acquired.centerMotionPublication.kind,18);
  assert.equal(acquired.centerMotionPublication.remainingSeconds,.05);
  await world.present();
  const progressed=await world.command(command);
  assert.equal(progressed.stepsExecuted,2);
  assert(Math.abs(progressed.elapsed-disk.elapsed-.1)<1e-9);
 }finally{await world.close();replacement?.client.dispose();await replacement?.host.dispose();}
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

async function advanceDrawing(world,command,publish){
 let done=false;
 const pending=Promise.resolve(world.command(command)).finally(()=>{done=true;});
 pending.catch(()=>{});
 for(let turn=0;turn<2000&&!done;turn++)await world.present();
 assert(done,'advance must resolve while Draw presents');
 const result=await pending;
 assert.equal(result.rejection,undefined);
 await publish?.(result);
 await world.present();
 for(const key of result.residency?.missing??[]){
  const added=await world.command({kind:'addChunk',key});
  await publish?.(added);
 }
 return result;
}

for(const {name,view,gate,sharedStrike} of [
 {name:'saved camera'},
 {name:'Continue camera',view:{bounds:[-24,-120,216,120],eye:{x:81.54427161156724,z:17.470671997662546},target:{x:72,z:0}}},
 {name:'gate target',gate:true,view:{bounds:[-24,-72,216,168],eye:{x:65,z:13},target:{x:72,z:0}}},
 {name:'gate strike before Home19',gate:true,sharedStrike:true,view:{bounds:[-24,-72,216,168],eye:{x:70,z:8},target:{x:72,z:0}}}
])test(`a Desert raid takes over a restored Home after its last gate crossing (${name})`, {timeout:30000}, async()=>{
 const saved=gunzipSync(readFileSync(new URL('./fixtures/desierto709-dune-home-before-raid.json.gz',import.meta.url))).toString();
 const state=deserialize(saved),{port1,port2}=new MessageChannel(),session='desert-dune-home',errors=[];
 const producer=createTerrainPublication({port:port1,session,epoch:session,retainRevisions:true});
 let world;
 const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:state.elapsed,retainRevisions:true,
  autoBootstrap:true,residency:{replace(){},remove(){}},onError:error=>errors.push(String(error)),validateRevision(){},
  prepareGraphicalBatch:async()=>({valid:()=>true,commit:()=>true,abort(){}}),
  async prepareGraphicalProposal(_messages,{signal,proposedWorldBoundary}){
   const time=proposedWorldBoundary.effectiveTime;
   const packet=await preparedWorldDraw({...world,clock:{...world.clock,elapsed:time,safeUntil:time,paused:true,segments:[]}},proposedWorldBoundary,0,signal);
   packet.presented.catch(()=>{});
   return {canonicalPropsUnmasked:true,preparedWorldBoundary:packet.preparedWorldBoundary,
    valid:packet.valid,commit:proof=>packet.commit(proof?.worldBoundary??proposedWorldBoundary),abort:packet.abort};
  }});
 try{
  world=await open(saved,{attach:false,onTerrainChunk:(chunk,at)=>producer.stage(chunk,at),
   getTerrainManifest:producer.manifest,prepareNativeTerrainResources:producer.prepareNativeWorldResources});
  const publish=async({sequence,elapsed})=>{
   producer.commit(sequence);
   await untilProduction(world,()=>receiver.ready(sequence),{publish:false});
   receiver.confirm(sequence,elapsed);
  };
  producer.commit(0);
  await world.attach();
  await publish({sequence:1,elapsed:state.elapsed});
  const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
  await untilProduction(world,()=>world.records.some(row=>row.kind==='home-route'&&row.committed));
  const original=world.records.find(row=>row.kind==='home-route').resources;
  assert.deepEqual(original.gates,[]);
  if(view)await publish(await world.command({kind:'setNavigationView',view}));
  let joint,sharedAttack,firstGateDamage,spawn,ended;
  const damage=[];
  for(let turn=0;turn<1200&&!ended;turn++){
   const next=await advanceDrawing(world,step,publish);
   const born=next.events.find(event=>event.type==='RaidSpawned');
   if(born){
    if(name==='Continue camera')assert.notDeepEqual(born.raidFacts.actors[0].spawn,{x:70.36397803178758,z:6.528047877989894},'the Continue camera cannot put the animal on the civil corridor');
    assert(!next.residency.missing.includes('5,-1'),'a discarded crop search cannot precede the selected center approach');
    spawn=born;
   }
   ended=next.events.find(event=>event.type==='RaidEnded');
   const hits=next.events.filter(event=>event.type==='StructureHit');
   if(sharedStrike&&!firstGateDamage&&hits.length)firstGateDamage=JSON.parse(next.snapshot);
   damage.push(...hits);
   const frame=world.host.inspect().nativeRouteFrame;
   const home=frame?.bindings.find(row=>row.nativeHome?.sourceRequest.homeFlightSourceSequence);
   const animal=frame?.bindings.find(row=>row.nativeAnimalCrop);
   if(home&&animal){
    joint??={home,animal};
    if(animal.nativeAnimalCrop.kind===27)sharedAttack??={home,animal};
   }
  }
  assert(spawn&&joint&&ended);
  assert.equal(joint.home.nativeHome.bodyId,original.nativeHome.bodyId);
  assert.notEqual(joint.animal.nativeAnimalCrop.bodyId,original.nativeHome.bodyId);
  assert.equal(joint.home.nativeHome.sourceRequest.raidSpawnSequence,Number(spawn.id.slice(6)));
  assert.equal(joint.animal.relativeTime,0);
  assert.equal(joint.animal.nativeAnimalCrop.purpose,gate?'gate':'center');
  if(gate){
   const home=joint.home.nativeHome;
   assert(joint.home.relativeTime>0&&joint.home.relativeTime<home.endTime-home.worldBoundary.effectiveTime);
   assert.equal(joint.animal.nativeAnimalCrop.targetId,5);
  }
  if(sharedStrike){
   assert(sharedAttack,'Draw must present the acquired first strike alongside Home18');
   assert.equal(sharedAttack.animal.relativeTime,0);
   assert.equal(sharedAttack.animal.nativeAnimalCrop.targetId,5);
   assert.equal(sharedAttack.home.nativeHome.bodyId,joint.home.nativeHome.bodyId);
   const arrival=world.records.find(row=>row.kind==='home-arrival'&&row.committed);
   assert(arrival&&damage[0].simulationTime<arrival.resources.worldBoundary.effectiveTime);
   assert(damage[1].simulationTime>arrival.resources.worldBoundary.effectiveTime);
   assert.equal(firstGateDamage.workers[0].nativeRouteAdmission,'native-home');
   assert.doesNotThrow(()=>validateSnapshot(firstGateDamage,{livePhysics:true}));
   assert.throws(()=>serialize(firstGateDamage),/Solicitud de recursos nativa inválida/);
   const forged=structuredClone(firstGateDamage);
   forged.events.findLast(event=>event.type==='StructureHit').animalId='animal-999';
   assert.throws(()=>validateSnapshot(forged,{livePhysics:true}),/Solicitud de recursos nativa inválida/);
  }
  assert.deepEqual(damage.map(row=>[row.targetId,row.structureHit.hp]),gate?[['structure-5',40],['structure-5',20]]:[['structure-2',580],['structure-2',560]]);
  assert.deepEqual(world.snapshot().structures.filter(row=>row.gate).map(row=>row.hp),gate?[20,60]:[60,60]);
  assert.equal(world.snapshot().workers[0].status,'home');
  assert.deepEqual(world.snapshot().ledger,state.ledger);
  assert.deepEqual([...world.errors,...world.faults,...errors],[]);
 }finally{await world?.close();producer.dispose();receiver.dispose();}
});

async function recoverNightClosing(world,state,closing,{gateFirst}){
 const expectedWorld=world.host.inspect().nativeRouteFrame.worldBoundary,at=state.elapsed;
 const actor=state.raid.animals[0],member={kind:26,actorId:Number(actor.id.split('-').at(-1))};
 world.gpu.device.destroy();world.retireResourceEndpoint();
 const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
 const callbacks=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
 assert(callbacks.terminal&&callbacks.callbacksSettled);
 const route=await world.authority.terminalWorkerRoute();
 assert.deepEqual(route,{version:2,gateMotion:true,members:[member]});
 const [authorityPort,drawPort]=pair();
 const replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
   {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
 try{
  await assert.rejects(world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,member),
    /Expected current native recovery assignments/);
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  assert.deepEqual(source.worldBoundary,expectedWorld);
  const [{execution}]=source.members,{reference:ref}=execution.binding,{gateMotion}=source;
  assert.equal(execution.executedThrough,at);
  assert.deepEqual([execution.x,execution.z,execution.phase],[actor.x,actor.z,actor.motionPhase]);
  assert.equal(gateMotion.heldAt,at);
  const [gate]=gateMotion.gates;
  assert.deepEqual(gate.worldBoundary,closing.resources.worldBoundary);
  assert.equal(gate.worldBoundary.ticket<ref.worldBoundary.ticket,gateFirst);
  const epoch=ref.worldBoundary.effectiveTime;
  replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,semantic:'relative',epoch,
    nativeAnimalCrop:ref,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
  const buffer=replacement.client.device.createBuffer({size:16,usage:72});
  replacement.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
  const gateRef={gateId:gate.gateId,worldBoundary:gate.worldBoundary};
  replacement.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:gate.startTime,
    nativeGate:gateRef,resourceEnd:nativeClockResourceEnd(gate.startTime,gate.endTime)});
  const leaf=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  const metadata={nativeWorldBoundary:expectedWorld,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  async function present(groups){
   const packet=replacement.frame(0,metadata,groups);
   packet.catch(()=>{});
   await flush();await replacement.host.idle();replacement.host.present();return await packet;
  }
  const check=()=>world.authority.checkHeldDraw(30,hold,route);
  await assert.rejects(present([replacement.group]),/bound worker clock/);
  await assert.rejects(check(),/Missing submitted worker route/);
  await present([replacement.group,leaf]);
  const proof=await check();
  assert.equal(proof.elapsed,at);
  assert.deepEqual(proof.worldBoundary,expectedWorld);
  assert.equal(proof.members[0].nativeAnimalCrop.bodyId,ref.bodyId);
  assert.equal(proof.members[0].relativeTime,floorFloat32(at-epoch));
  assert.deepEqual(proof.gateMotorSamples,[{nativeGate:gateRef,gateElapsed:gate.startTime+floorFloat32(at-gate.startTime)}]);
  await world.attachRecoveredResources(replacement,{cropGroups:[{ref,group:replacement.group}]});
  assert(world.authority.resumeNativeIntentProduction(hold));
  return replacement;
 }catch(error){replacement.client.dispose();await replacement.host.dispose();throw error;}
}

async function playNight(world,observe,shared,verifyGate=current=>assert.equal(gateOf(current).gateOpen,1)){
 const events=[];
 let current;
 for(let i=0;i<1600;i++){
  const result=await advanceDrawing(world,{kind:'advance',seconds:.05,steps:1,nightFastForward:true,captureClockSegments:true});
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
 verifyGate(current);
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

test('a Desert gate leaves its open crossing available when the Idle worker is about to go Home',{timeout:30000},async()=>{
 const world=await open(serialize(nightFixture()));
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  await advanceDrawing(world,step);
  await untilProduction(world,()=>world.records.some(row=>row.kind==='idle-cycle'&&row.committed));
  const before=world.snapshot();
  assert.equal(before.workers[0].nativeRouteAdmission,'native-idle');
  assert(before.time>299.4&&before.time<300);
  assert.equal(gateOf(before).gateOpen,1);

  const next=await advanceDrawing(world,step);
  assert.equal(next.stepsExecuted,1);
  assert.equal(gateOf(JSON.parse(next.snapshot)).gateOpen,1);
  assert(!world.records.some(row=>row.kind==='gate-motion'));

  for(let turn=0;turn<20&&!world.records.some(row=>row.kind==='home-route'&&row.committed);turn++)await advanceDrawing(world,step);
  const home=world.records.find(row=>row.kind==='home-route'&&row.committed);
  assert(home);
  assert.deepEqual(home.resources.gates.map(gate=>gate.gateId),[7]);
  assert.equal(home.resources.nativeHome.bodyId,world.records.find(row=>row.kind==='idle-cycle').resources.nativeIdleCycle.bodyId);
  assert.deepEqual(world.faults,[]);
  assert.deepEqual(world.errors,[]);
 }finally{await world.close();}
});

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
 const consequences=events=>events.filter(e=>['StructureHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(e.type))
  .map(e=>({type:e.type,targetId:e.targetId,attackId:e.attackId,hp:e.structureHit?.hp,at:e.simulationTime}));
 let disk,firstEpoch,gatedDraw,liveConsequences;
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
  liveConsequences=consequences(events);
 }finally{await world.close();}

 assert(disk);
 const {raidFlight}=disk.workerNativeAuthorityCheckpoint;
 assert.deepEqual(raidFlight.gate,{id:'structure-7',opening:1,reservedByHome:false});
 const restored=await open(serialize(disk));
 try{
  // Publish the restored Home and animal bindings without issuing an advance.
  await untilProduction(restored,()=>restored.records.some(r=>r.cropBinding?.reference.kind===26));
  assert.equal(restored.snapshot().elapsed,disk.elapsed);
  await restored.present();
  const frame=restored.host.inspect().nativeRouteFrame;
  const home=frame?.bindings.find(row=>row.nativeHome&&row.semantic==='relative');
  const animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.semantic==='relative');
  assert(home&&animal);
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert.equal(home.executionEpoch,disk.elapsed);assert.equal(animal.executionEpoch,disk.elapsed);
  assert.equal(home.relativeTime,0);assert.equal(animal.relativeTime,0);
  const {events,shared}=await playNight(restored,undefined,{home,animal});
  assert.notEqual(shared.home.nativeHome.worldBoundary.authorityEpoch,firstEpoch);
  assert.equal(shared.home.nativeHome.worldBoundary.authorityEpoch,shared.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
  const restoredConsequences=consequences(events);
  const withoutTime=({at,...facts})=>facts;
  assert.deepEqual(restoredConsequences.map(withoutTime),liveConsequences.map(withoutTime));
  const approach=owner=>owner.records.find(r=>r.cropBinding?.reference.purpose==='center').cropBinding.reference;
  const liveRoute=approach(world),restoredRoute=approach(restored);
   const restoredStart=restoredRoute.worldBoundary.effectiveTime;
  assert.equal(restoredStart,disk.elapsed);
  assert(Math.abs((restoredRoute.endTime-restoredStart)-(liveRoute.endTime-disk.elapsed))<1e-9,
   'The restored approach must preserve the remaining duration at the cut');
  for(const [i,event] of restoredConsequences.entries()){
   assert.equal(event.at,liveConsequences[i].at,`${event.type} must preserve its time after zero-step readmission`);
  }
 }finally{await restored.close();}
});

for(const {name,birthAt,beforeCrossing} of [
 {name:'occupied open gate crossing',birthAt:255.80,beforeCrossing:false},
 {name:'future open gate crossing',birthAt:251.85,beforeCrossing:true}
])test('a Desert night raid reissues the '+name+' from the same Home body',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture());
 // Put the planned spawn at a reproducible point in the acquired corridor.
 checkpoint.time=checkpoint.nightPlan.at-(birthAt-checkpoint.elapsed);

 let held,heldAt,released=false,disk;
 const world=await open(serialize(checkpoint),{onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held){
   assert(Math.abs(record.resources.nativeHome.sourceRequest.requestedAt-birthAt)<1e-8,
    'The raid must reissue Home at the selected point in the open gate corridor');
   return new Promise(release=>{held={record,release};});
  }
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
  if(beforeCrossing)assert(source.pose.z<gate.z-source.pose.radius);
  else assert(Math.abs(source.pose.x-gate.x)<.2&&Math.abs(source.pose.z-gate.z)<source.pose.radius,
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

test('a Desert night raid and a cold reload retain the gate crossing with a second paid worker at home',{timeout:120000},async()=>{
 const name='./fixtures/desierto712-d1-two-paid-workers-gate-crossing.json.gz';
 const initial=deserialize(gunzipSync(readFileSync(new URL(name,import.meta.url))).toString());
 // Keep the paid roster, gate and live route from play. Move only the night
 // plan's clock to put RaidSpawned inside that crossing.
 initial.time=322.99;
 initial.nightPlan.at=323;
 const [crossing,refuge]=initial.workers;
 initial.workers.reverse();
 assert.equal(crossing.nativeRouteAdmission,'native-home');
 assert.equal(refuge.status,'home');
 const gate=gateOf(initial);
 const onRefuge=(current,frame)=>{
  const peer=current.workers.find(worker=>worker.id===refuge.id);
  for(const key of ['status','personId','contractDay','centerId','villageId','x','z','heading','walkPhase','runPhase','carryPhase','runRemaining'])
   assert.equal(peer[key],refuge[key],`Refuged worker changed ${key}`);
  assert(!peer.nativeRouteAdmission&&!peer.raidReturn&&!peer.hits&&!peer.path?.length);
  assert(!frame?.bindings.some(row=>row.nativeHome?.actorId===Number(refuge.id.slice(7))));
 };
 const settle=async world=>{
  if(world.authority.nativeIntentProductionStatus().active)
   await untilProduction(world,()=>!world.authority.nativeIntentProductionStatus().active);
 };
 const facts=events=>events.filter(event=>['StructureHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(event.type))
  .map(({type,targetId,attackId,structureHit,simulationTime})=>({type,targetId,attackId,hp:structureHit?.hp,at:simulationTime}));
 let disk,first,consequences;
 const world=await open(serialize(initial));
 try{
  const {events,shared}=await playNight(world,async({current,frame,home,animal})=>{
   onRefuge(current,frame);
   if(!disk&&home?.nativeHome.sourceRequest.raidSpawnSequence&&animal){
    assert(frame.bindings.some(row=>row.nativeGate?.gateId===7));
    disk=await saveCheckpoint(world,initial.slotId);
   }
   await settle(world);
  });
  assert(disk);
  const civil=world.records.find(row=>row.kind==='home-route'&&row.committed&&!row.resources.nativeHome.sourceRequest.raidSpawnSequence);
  const spawn=events.find(event=>event.type==='RaidSpawned'),source=shared.home.nativeHome.sourceRequest;
  assert.equal(`worker-${source.actorId}`,crossing.id);
  assert.equal(source.bodyId,civil.resources.nativeHome.bodyId);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert(Math.hypot(source.pose.x-gate.x,source.pose.z-gate.z)<source.pose.radius);
  assert.equal(shared.animal.nativeAnimalCrop.purpose,'center');
  assert.equal(world.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  assert(world.snapshot().workers.every(worker=>worker.status==='home'&&!worker.hits));
  assert.deepEqual(world.snapshot().ledger,initial.ledger);
  first=shared.home.nativeHome.worldBoundary;
  consequences=facts(events);
 }finally{await world.close();}

 const fake=structuredClone(disk);
 fake.workers.find(worker=>worker.id===refuge.id).x+=.25;
 await assert.rejects(open(serialize(fake)),/Native raid flight rejected its saved Home corridor: -4/);

 const restored=await open(serialize(disk));
 try{
  await untilProduction(restored,()=>restored.records.some(row=>row.cropBinding?.reference.kind===26));
  const current=restored.snapshot();
  await restored.present();
  const frame=restored.host.inspect().nativeRouteFrame;
  onRefuge(current,frame);
  const home=frame?.bindings.find(row=>row.nativeHome?.actorId===disk.workerNativeAuthorityCheckpoint.raidFlight.actorId&&row.semantic==='relative');
  const animal=frame?.bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.semantic==='relative');
  assert(home&&animal);
  assert.equal(current.elapsed,disk.elapsed);
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert(frame.bindings.some(row=>row.nativeGate?.gateId===7));
  assert.notEqual(home.nativeHome.worldBoundary.authorityEpoch,first.authorityEpoch);
  for(const row of [home,animal]){
   assert.equal(row.executionEpoch,disk.elapsed);
   assert.equal(row.relativeTime,0);
  }
  const {events}=await playNight(restored,async({current,frame})=>{
   onRefuge(current,frame);
   await settle(restored);
  },{home,animal});
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
  assert.deepEqual(facts(events),consequences);
  assert(restored.snapshot().workers.every(worker=>worker.status==='home'&&!worker.hits));
  assert.deepEqual(restored.snapshot().ledger,initial.ledger);
 }finally{await restored.close();}
});

test('a Desert night raid reissues Home through a fixed passage and restores both bodies',{timeout:90000},async()=>{
 const initial=nightFixture();
 const previousGate=gateOf(initial);
 let fixedGate,held,disk,pendingDisk,live,ordinaryHome;
 const world=await open(serialize(initial),{onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held)
   return new Promise(release=>{held={record,release,at:null,released:false};});
 },onCommit(record,data){
  if(record.kind==='home-route'&&!record.resources.nativeHome.sourceRequest.raidSpawnSequence)
   ordinaryHome=data.nativeHomeRouteBinding;
 }});
 const verifyGate=current=>{
  assert.equal(gateOf(current),undefined);
  const gate=current.structures.find(s=>s.id===fixedGate.id);
  assert.equal(gate?.material,'piedra');
  assert.equal(gate.hp,fixedGate.maxHp);
  assert.equal(gate.gateOpen,undefined);
 };
 const effects=events=>events.filter(e=>['StructureHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(e.type))
  .map(e=>[e.type,e.targetId,e.attackId,e.structureHit?.hp,e.simulationTime]);
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  const settle=async pending=>{
   const promise=Promise.resolve(pending);let done=false;
   promise.then(()=>done=true,()=>done=true);
   await untilProduction(world,()=>done,{publish:false});
   return promise;
  };
  for(const command of [
   {kind:'removeWall',id:'fixed-night-remove',targetId:previousGate.id},
   {kind:'placeStructure',id:'fixed-night-buy',structure:{kind:'wall',gate:true,material:'piedra',x:previousGate.x,z:previousGate.z,yaw:previousGate.yaw}},
  ]){
   await settle(world.authority.prepareNativeStructureCommand(command));
   const result=await settle(world.structureCommand(command));
   assert.equal(result.value,true,result.rejection);
   await settle(world.authority.finishNativeStructureCommand(command));
  }
  fixedGate=world.snapshot().structures.find(s=>s.gate);
  const {events,shared}=await playNight(world,async({current,frame,home,animal})=>{
   assert(!frame?.bindings.some(row=>row.nativeGate));
   if(held&&!held.released){
    held.at??=current.elapsed;
    const worker=current.workers[0],source=held.record.resources.nativeHome.sourceRequest;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    for(const key of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(worker[key],source.pose[key]);
    assert.equal(worker.heading,source.pose.yaw);
    assert.equal(held.record.committed,false);
    assert.equal(home?.nativeHome.bodyId,source.bodyId);
    assert.equal(home.nativeHome.sourceRequest.raidSpawnSequence,undefined);
    assert.equal(frame.clockElapsed,source.requestedAt);
    assert.equal(home.relativeTime,floorFloat32(source.requestedAt-home.executionEpoch));
    pendingDisk??=await saveCheckpoint(world,initial.slotId);
    if(current.elapsed-held.at>=.09){held.released=true;held.release();}
   }
   if(!disk&&animal?.relativeTime>0&&home?.nativeHome.sourceRequest.homeFlightSourceSequence)
    disk=await saveCheckpoint(world,initial.slotId);
  },undefined,verifyGate);
  assert(held?.released&&held.record.committed);
  const transfer=shared.home.nativeHome.sourceRequest,spawn=events.find(e=>e.type==='RaidSpawned');
  assert.equal(transfer.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert.equal(transfer.requestedAt,spawn.simulationTime);
  assert.equal(transfer.bodyId,ordinaryHome.reference.bodyId);
  assert.equal(transfer.homeFlightSourceSequence,ordinaryHome.assignmentSequence);
  assert.deepEqual(ordinaryHome.gateIds,[]);
  assert.deepEqual(held.record.resources.gates,[]);
  assert.equal(world.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  live=effects(events);
 }finally{held?.release();await world.close();}

 const {raidFlight,wallOwners}=disk.workerNativeAuthorityCheckpoint;
 assert(raidFlight.homePath.length);
 assert.equal(raidFlight.gate,undefined);
 assert.equal(raidFlight.gates,undefined);
 assert.equal(wallOwners.find(row=>row.entityId===fixedGate.id)?.ids.length,3);
 const pending=pendingDisk.workerNativeAuthorityCheckpoint.raidFlight;
 assert.equal(pending.homePending,true);
 assert.equal(pending.homePath,undefined);
 assert.equal(pending.homeOpening,undefined);
 assert.equal(pending.spawnSequence,raidFlight.spawnSequence);
 assert.deepEqual(pendingDisk.workerNativeAuthorityCheckpoint.wallOwners,wallOwners);
 for(const saved of [disk,pendingDisk]){
  let reopened;
  const restored=await open(serialize(saved),{onReady(record){
   if(saved===pendingDisk&&record.kind==='home-route'&&!reopened)
    return new Promise(release=>{reopened={record,release};});
  }});
  try{
   if(saved===pendingDisk){
    await untilProduction(restored,()=>!!reopened);
    const savedAgain=await saveCheckpoint(restored,initial.slotId);
    assert.equal(reopened.record.committed,false);
    assert.deepEqual(savedAgain.workerNativeAuthorityCheckpoint.raidFlight,pending);
    assert.deepEqual(savedAgain.workerNativeAuthorityCheckpoint.wallOwners,wallOwners);
    reopened.release();
   }
   await untilProduction(restored,()=>restored.records.some(row=>row.cropBinding?.reference.kind===26));
   await restored.present();
   const frame=restored.host.inspect().nativeRouteFrame;
   assert.equal(frame.clockElapsed,saved.elapsed);
   const home=frame.bindings.find(row=>row.nativeHome),animal=frame.bindings.find(row=>row.nativeAnimalCrop);
   assert.equal(home.relativeTime,0);
   assert.equal(animal.relativeTime,0);
   assert(!frame.bindings.some(row=>row.nativeGate));
   const {events}=await playNight(restored,undefined,{home,animal},verifyGate);
   assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
   if(saved===disk)assert.deepEqual(effects(events),live);
   else assert.deepEqual(effects(events).map(effect=>effect.slice(0,4)),live.map(effect=>effect.slice(0,4)));
  }finally{reopened?.release();await restored.close();}
 }
});

test('a Desert opening gate and civil Home keep their programs when night speed changes before a raid',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 // Leave room for one fast step between the start of the leaf and the night raid.
 checkpoint.time=checkpoint.nightPlan.at-(252.27-checkpoint.elapsed);
 const world=await open(serialize(checkpoint));
 const step=nightFastForward=>advanceDrawing(world,{kind:'advance',seconds:.05,steps:1,nightFastForward,captureClockSegments:true});
 function drawnOpening(){
  const {nativeRouteFrame:frame,nativeCausalClock:clock}=world.host.inspect();
  const home=frame?.bindings.find(row=>row.nativeHome&&row.semantic==='relative');
  const gate=frame?.bindings.find(row=>row.nativeGate?.gateId===7);
  return home&&gate?{clock,home,gate}:null;
 }
 try{
  let slow;
  for(let turn=0;turn<40&&!slow;turn++){
   const result=await step(false),state=JSON.parse(result.snapshot);
   assert(!state.raid,`the raid starts before the first slow opening draw at ${state.elapsed}`);
   const opening=gateOf(state).gateOpen,draw=drawnOpening();
   if(opening>0&&opening<1&&draw&&Math.abs(draw.gate.elapsed-state.elapsed)<1e-6)
    slow={...draw,at:state.elapsed,opening};
  }
  assert(slow,'Draw must present the opening leaf beside civil Home at ×1');
  assert.equal(slow.clock.rate,1);
  const result=await step(true),state=JSON.parse(result.snapshot),fast=drawnOpening();
  assert(!state.raid,`the fast step at ${state.elapsed} must precede the raid`);
  assert(fast,'Draw must retain the opening leaf and civil Home at ×5');
  assert.equal(fast.clock.rate,5);
  assert.equal(result.stepsExecuted,1);
  assert.equal(result.clockSegments.complete,true);
  assert(result.clockSegments.segments.length>0);
  assert(result.clockSegments.segments.every(segment=>segment.rate===5));
  assert(Math.abs(state.elapsed-slow.at-.25)<1e-8);
  assert(Math.abs(gateOf(state).gateOpen-slow.opening-.25/.6)<1e-8);
  assert.deepEqual(fast.gate.nativeGate,slow.gate.nativeGate);
  assert(Math.abs(fast.gate.elapsed-slow.gate.elapsed-.25)<1e-6);
  assert.deepEqual(fast.home.nativeHome,slow.home.nativeHome);
  assert.equal(fast.home.executionEpoch,slow.home.executionEpoch);
  assert(Math.abs(fast.home.relativeTime-slow.home.relativeTime-.25)<1e-6);
  let inherited;
  const {events,shared}=await playNight(world,({current})=>{
   if(inherited||!current.raid||gateOf(current).gateOpen>=1)return;
   const draw=drawnOpening();
   if(draw?.clock.rate===1&&draw.gate.elapsed>fast.gate.elapsed)inherited=draw;
  });
  const spawn=events.find(event=>event.type==='RaidSpawned');
  assert(spawn&&inherited,'the opening motor must submit again at ×1 during the raid');
  assert.deepEqual(inherited.gate.nativeGate,slow.gate.nativeGate);
  assert(inherited.gate.elapsed>spawn.simulationTime);
  assert.deepEqual(inherited.home.nativeHome,slow.home.nativeHome);
  assert.equal(inherited.home.relativeTime,floorFloat32(spawn.simulationTime-slow.home.executionEpoch));
  assert.equal(shared.home.nativeHome.bodyId,slow.home.nativeHome.bodyId);
  assert.equal(shared.home.nativeHome.sourceRequest.requestedAt,spawn.simulationTime);
  assert.equal(world.host.inspect().nativeCausalClock.rate,5);
 }finally{await world.close();}
});

test('a Desert night raid keeps the civil opening motor while Home18 waits for READY and reloads that cut',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=checkpoint.nightPlan.at-(252.02-checkpoint.elapsed);
 let held,heldAt,released=false,first,disk,liveHits;
 const opened=[],gateDraws=[],retainedHomeFlights=[];
 const world=await open(serialize(checkpoint),{onRetainedHomeFlight:source=>retainedHomeFlights.push(source),onReady(record){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held)
   return new Promise(release=>{held={record,release};});
 }});
 try{
  const {events,shared}=await playNight(world,async({current,frame,home})=>{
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
   if(!disk&&held&&opening>first.opening&&opening<1)disk=await saveCheckpoint(world,current.slotId);
   if(held&&!released){
    heldAt??=current.elapsed;
    assert.equal(held.record.committed,false);
    if(current.elapsed-heldAt>.65){
     assert.equal(retainedHomeFlights.length,1,'Draw must acknowledge the retained image before the successor is ready');
     released=true;held.release();
    }
   }
  });
  assert(released&&opened.includes(1));
  assert(held.record.aborted,'the prepared moving-gate rows must expire when their motor interval changes');
  const normal=world.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  const successor=world.records.findLast(row=>row.kind==='home-route'&&row.committed).resources;
  const spawn=events.find(event=>event.type==='RaidSpawned'),source=shared.home.nativeHome.sourceRequest;
  assert.equal(retainedHomeFlights.length,1);
  assert.deepEqual(retainedHomeFlights[0].preparedReference,normal.nativeHome);
  assert.deepEqual(retainedHomeFlights[0].gateIds,[7]);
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
  liveHits=events.filter(event=>event.type==='AnimalLogicalHit').map(({attackId,targetId})=>({attackId,targetId}));
 }finally{held?.release();await world.close();}
 assert(disk,'the public checkpoint must be taken before the inherited gate finishes opening');
 const marker=disk.workerNativeAuthorityCheckpoint.raidFlight;
 const [motor]=marker.homeOpening.motors;
 const opening=gateOf(disk).gateOpen;
 assert.equal(marker.version,4);
 assert.equal(marker.homePending,true);
 assert.equal(marker.homePath,undefined);
 assert.equal(marker.homeOpening.waiting,false);
 assert.deepEqual(marker.gates,[{id:'structure-7',opening,reservedByHome:false}]);
 assert.equal(motor.gateId,7);
 assert(motor.end>disk.elapsed);
 for(const key of ['gateId','end']){
  const invalid=structuredClone(disk);
  invalid.workerNativeAuthorityCheckpoint.raidFlight.homeOpening.motors[0][key]+=key==='gateId'?1:.05;
  assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/Invalid saved Home gate opening/);
 }
 const lateMotor=structuredClone(disk);
 const altered=lateMotor.workerNativeAuthorityCheckpoint.raidFlight.homeOpening.motors[0];
 altered.start=(marker.at+disk.events.findLast(event=>event.type==='RaidSpawned').simulationTime)/2;
 altered.from=opening-(marker.at-altered.start)/.6;
 altered.end=altered.start+(1-altered.from)*.6;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(lateMotor)),/differs from the saved cohort/);
 const control=await replay(false),paused=await replay(true);
 assert.deepEqual(paused,control,'Pausing the inherited opening must not change the fixed-step restored raid');
 await recoverPendingOpening(disk);

 async function replay(pauseDuringOpening){
 let coldReady,openingCut;
 const restored=await open(serialize(disk),{onReady(record){
  if(record.kind==='home-route'&&!coldReady)return new Promise(release=>{coldReady={record,release};});
 }});
 try{
  await untilProduction(restored,()=>coldReady?.record.packet);
  const template=coldReady.record.resources.gates.find(gate=>gate.gateId===7);
  assert(template,'the replacement Home must prepare the same gate');
  assert.equal(template.rows[1],opening);
  assert(Math.abs(template.rows[2]-motor.end)<1e-9);
  const paused=restored.snapshot();
  assert.equal(paused.elapsed,disk.elapsed);
  assert.equal(gateOf(paused).gateOpen,opening);
  const resaved=await saveCheckpoint(restored,disk.slotId);
  assert.deepEqual(resaved.workerNativeAuthorityCheckpoint.raidFlight,marker);
  let published=false;
  const boundary=restored.command({kind:'advance',seconds:.05,steps:2,nightFastForward:true}).then(result=>{
   published=true;
   return result;
  });
  boundary.catch(()=>{});
  for(let i=0;i<5;i++)await restored.present();
  assert.equal(published,false);
  assert.equal(coldReady.record.committed,false);
  coldReady.release();
  for(let i=0;i<2000&&!published;i++)await restored.present();
  assert(published,'Home must publish its acquired boundary before consuming steps');
  const acquired=await boundary;
  assert.equal(acquired.stepsExecuted,0);
  assert.equal(acquired.elapsed,disk.elapsed);
  assert.equal(acquired.centerMotionPublication.kind,18);
  assert.equal(acquired.centerMotionPublication.remainingSeconds,.05);
  assert.equal(acquired.centerMotionPublication.worldBoundary.effectiveTime,disk.elapsed);
   let observedOpening=false;
   const step={kind:'advance',seconds:.05,steps:1,nightFastForward:true};
   const drawCut=()=>{
    const {nativeRouteFrame:frame,nativeCausalClock:clock}=restored.host.inspect();
    const bindings=frame.bindings;
    return {clock,at:frame.clockElapsed,rows:[bindings.find(row=>row.nativeHome&&row.semantic==='relative'),
     bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.nativeAnimalCrop.purpose==='center'&&row.semantic==='relative'),
     bindings.find(row=>row.nativeGate?.gateId===motor.gateId&&row.semantic==='relative')]};
   };
   const pose=s=>{
    const [w]=s.workers,[a]=s.raid.animals;
    return [w.x,w.z,w.heading,w.walkPhase,w.runPhase,a.x,a.z,a.heading,a.motionPhase,gateOf(s).gateOpen];
   };
   const {events,shared}=await playNight(restored,async({current,frame,home,animal})=>{
    if(current.elapsed>disk.elapsed&&current.elapsed<motor.end){
     assert(Math.abs(gateOf(current).gateOpen-(opening+(current.elapsed-disk.elapsed)/.6))<1e-9);
     if(home&&frame.bindings.some(row=>row.nativeGate?.gateId===7))observedOpening=true;
    }
    if(openingCut||!home?.nativeHome.sourceRequest.raidSpawnSequence||!animal||current.elapsed+.05>=motor.end)return;
    const before=drawCut(),at=current.elapsed;
    assert(before.rows.every(Boolean));assert.equal(before.at,at);
    assert(before.rows.every(row=>row.elapsed<=at));
    assert(gateOf(current).gateOpen>0&&gateOf(current).gateOpen<1);
    if(pauseDuringOpening){
     await restored.command({kind:'pause',reason:'mixed-opening-proof'});
     for(let i=0;i<2;i++){
      const held=JSON.parse((await advanceDrawing(restored,step)).snapshot),draw=drawCut();
      assert.equal(held.elapsed,at);assert.deepEqual(pose(held),pose(current));
      assert(draw.clock.paused);assert.equal(draw.clock.committedThrough,at);assert.equal(draw.at,at);
      assert.deepEqual(draw.rows,before.rows);
     }
     await restored.command({kind:'resume',reason:'mixed-opening-proof'});
    }
    const resumed=JSON.parse((await advanceDrawing(restored,step)).snapshot),draw=drawCut();
    assert(Math.abs(resumed.elapsed-at-.05)<1e-9);
    assert(!draw.clock.paused);assert.equal(draw.clock.rate,1);
    assert.equal(draw.at,resumed.elapsed);assert.equal(draw.clock.committedThrough,draw.at);
    for(const [i,key] of ['nativeHome','nativeAnimalCrop','nativeGate'].entries()){
     assert.deepEqual(draw.rows[i][key],before.rows[i][key]);assert(draw.rows[i].elapsed>before.rows[i].elapsed);
     assert(draw.rows[i].elapsed<=draw.at);
    }
    assert(Math.abs(gateOf(resumed).gateOpen-gateOf(current).gateOpen-.05/.6)<1e-9);
    openingCut={cut:[at,pose(current),before.rows.map(row=>row.elapsed)],
     resumed:[resumed.elapsed,pose(resumed),draw.rows.map(row=>row.elapsed)]};
   });
   assert(observedOpening);
   assert(openingCut,'Home18 and Route26 must share Draw before the inherited leaf finishes opening');
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
  assert.deepEqual(events.filter(event=>event.type==='AnimalLogicalHit').map(({attackId,targetId})=>({attackId,targetId})),liveHits);
  assert.notEqual(shared.home.nativeHome.worldBoundary.authorityEpoch,held.record.resources.worldBoundary.authorityEpoch);
  const terminalEvents=events.filter(e=>['StructureHit','AnimalLogicalHit','AnimalRetreating','RaidEnded'].includes(e.type))
   .map(e=>[e.type,e.simulationTime,e.attackId,e.targetId,e.structureHit?.hp]);
  const animalAdmissions=restored.records.filter(row=>row.committed&&row.kind.startsWith('animal-crop-'))
   .map(row=>{const {reference:r}=row.cropBinding;
    return [r.kind,r.purpose,r.actorId,r.bodyId,r.targetId,r.worldBoundary.effectiveTime,r.endTime];});
  assert.deepEqual(animalAdmissions.map(([kind])=>kind),[26,27,26,27,26]);
  return {...openingCut,terminalEvents,animalAdmissions};
 }finally{coldReady?.release();await restored.close();}
 }
});

test('live Draw loss before flight Home18 GO preserves the acquired world and inherited motor',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=checkpoint.nightPlan.at-(252.02-checkpoint.elapsed);
 let held,replacement;
 const world=await open(serialize(checkpoint),{onReady(record,{signal}){
  if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest.raidSpawnSequence&&!held){
   held=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Preparation cancelled','AbortError')),{once:true}));
  }
 }});
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='home-route'&&row.committed));
  const command={kind:'advance',seconds:.05,steps:2,nightFastForward:false};
  let state;
  for(let turn=0;turn<50&&!held?.packet;turn++){
   await world.present();
   state=JSON.parse((await world.command(command)).snapshot);
   await world.present();
  }
  assert(held?.packet,'the raid Home READY must be retained');
  const opening=gateOf(state).gateOpen,worker=state.workers[0],at=state.elapsed;
  assert(worker.status==='fleeing'&&opening>0&&opening<1);
  const previous=world.host.inspect().nativeRouteFrame.worldBoundary;
  assert(previous.ticket<held.resources.worldBoundary.ticket);
  world.gpu.device.destroy();world.retireResourceEndpoint();
  const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const callbacks=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(callbacks.terminal&&callbacks.callbacksSettled);
  await assert.rejects(held.packet.presented);
  assert.equal(held.committed,false);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,pendingFlight:true,members:[]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
    {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:{pendingFlight:flight}}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  assert.equal(flight.at,at);
  assert.deepEqual(flight.worldBoundary,previous);
  assert.equal(flight.openingGates[0].opening,opening);
  await submitPendingOpening(world,replacement,hold,route,flight);
  await world.attachRecoveredResources(replacement);
  assert(world.authority.resumeNativeIntentProduction(hold));
  await untilProduction(world,()=>world.records.some(row=>row.kind==='home-route'&&row.committed&&row.resources.nativeHome.sourceRequest.raidSpawnSequence));
  const resumed=world.records.findLast(row=>row.kind==='home-route'&&row.committed);
  assert.equal(resumed.resources.nativeHome.sourceRequest.bodyId,held.resources.nativeHome.sourceRequest.bodyId);
  assert.deepEqual(resumed.resources.nativeHome.sourceRequest.pose,held.resources.nativeHome.sourceRequest.pose);
  assert(resumed.resources.worldBoundary.ticket>held.resources.worldBoundary.ticket);
  assert.deepEqual(resumed.resources.gates[0].rows,held.resources.gates[0].rows);
  const acquired=await world.command(command);
  assert.equal(acquired.centerMotionPublication.kind,18);
  assert.equal(acquired.stepsExecuted,0);
  assert.equal(acquired.elapsed,at);
  await playNight({...world,host:replacement.host});
 }finally{await world.close();replacement?.client.dispose();await replacement?.host.dispose();}
});

async function beforeNightClosing(step,beyondGate){
 let checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=321.5;
 checkpoint.nightPlan.at=346.25;
 if(beyondGate){
  const approach=await open(serialize(checkpoint));
  try{
   for(let turn=0;turn<520;turn++){
    const result=await advanceDrawing(approach,step),state=JSON.parse(result.snapshot);
    if(state.time<345.65-1e-8)continue;
    assert.equal(state.workers[0].nativeRouteAdmission,'native-home');
    assert.equal(gateOf(state).gateOpen,1);
    checkpoint=await saveCheckpoint(approach,state.slotId);
    break;
   }
   assert(checkpoint.time>=345.65-1e-8);
  }finally{await approach.close();}
 }
 return checkpoint;
}

for(const {beyondGate,loss} of [
 {beyondGate:false,loss:false},{beyondGate:true,loss:false},{beyondGate:false,loss:true},{beyondGate:true,loss:true}
])test(`a Desert night batch publishes an arrived Home before spawning the raid (${beyondGate?'reloaded beyond the gate':'crosses the gate'}, ${loss?'Draw loss':'delayed READY'})`,{timeout:90000},async()=>{
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 const checkpoint=await beforeNightClosing(step,beyondGate);
 let arrival,replacement;
 const world=await open(serialize(checkpoint),{onReady(record,{signal}){
  if(record.kind==='home-arrival'&&!arrival)return new Promise((release,reject)=>{
   arrival={record,release};
   signal.addEventListener('abort',()=>reject(new DOMException('Draw retired','AbortError')),{once:true});
  });
 }});
 try{
  let endpoint;
  for(let turn=0;turn<520&&!endpoint;turn++){
   const result=await advanceDrawing(world,step);
   if(result.centerMotionPublication?.phase==='endpoint')endpoint=result;
  }
  assert(endpoint,'publish the native refuge endpoint before preparing its retirement');
  const expectedSpawn=checkpoint.elapsed+checkpoint.nightPlan.at-checkpoint.time;
  assert(endpoint.elapsed<expectedSpawn,`${endpoint.elapsed} before ${expectedSpawn}`);
  const atEndpoint=JSON.parse(endpoint.snapshot);
  assert.equal(atEndpoint.raid,null);
  assert.equal(atEndpoint.workers[0].nativeRouteAdmission,'native-home');
  await untilProduction(world,()=>arrival?.record.packet);
  assert.equal(arrival.record.resources.nativeHomeArrival.sourceHome.gateIds.length,beyondGate?0:1);
  assert.equal(arrival.record.committed,false);
  const command={...step,steps:12};
  let settled=false;
  let delayed=Promise.resolve(world.command(command)).finally(()=>{settled=true;});
  delayed.catch(()=>{});
  for(let turn=0;turn<10;turn++)await world.present();
  assert.equal(settled,false);
  assert.equal(world.authority.nativeIntentProductionStatus().publicationSequence,endpoint.sequence);
  if(loss){
   const requestHold=()=>world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
   const beforeRetirement=beyondGate?requestHold():null;
   if(beforeRetirement){
    let quiesced=false;
    beforeRetirement.then(()=>{quiesced=true;}).catch(()=>{});
    await world.present();
    assert.equal(quiesced,false);
   }
   world.gpu.device.destroy();world.retireResourceEndpoint();
   const hold=await (beforeRetirement??requestHold());
   const interrupted=await delayed;
   const {sourceHome,bodyId,actorId}=arrival.record.resources.nativeHomeArrival;
   assert.equal(interrupted.stepsExecuted,0);
   assert.deepEqual(interrupted.events,[]);
   assert.equal(interrupted.snapshot,endpoint.snapshot);
   assert.deepEqual(interrupted.nightHomeRecoveryCut,{version:1,holdId:30,pendingAt:endpoint.elapsed,
    worldBoundary:sourceHome.reference.worldBoundary,remainingSeconds:.05});
   assert.equal(arrival.record.committed,false);
   await assert.rejects(arrival.record.packet.presented);
   const route=await world.authority.terminalWorkerRoute();
   assert.deepEqual(route,{kind:18,actorId,nightHomeAt:endpoint.elapsed});
   const [authorityPort,drawPort]=pair();
   replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeHomeArrivalVersion:1,nativeAnimalCropVersion:1}},
    {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
   await assert.rejects(world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,{kind:18,actorId}),
    /Expected current native recovery assignments/);
   const {recoveredWorkerRoute:{execution,resources,nightHomeAt}}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
   assert.equal(nightHomeAt,endpoint.elapsed);
   assert.deepEqual(execution.binding,sourceHome);
   assert.equal(execution.bodyId,bodyId);
   const ref=sourceHome.reference,epoch=ref.worldBoundary.effectiveTime,end=nativeClockResourceEnd(epoch,ref.endTime);
   const clock={version:1,epoch:0,elapsed:nightHomeAt,safeUntil:nightHomeAt,anchorAbsoluteMs:0,paused:true,segments:[]};
   await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
   assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted/);
   replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,semantic:'relative',epoch,resourceEnd:end,nativeHome:ref});
   const gateGroups=resources.presentation.gates.map(gate=>{
    const buffer=replacement.client.device.createBuffer({size:16,usage:72});
    replacement.client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
    replacement.client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,resourceEnd:end,
     nativeGate:{gateId:gate.gateId,worldBoundary:ref.worldBoundary}});
    return replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
   });
   async function submit(groups){
    const frame=replacement.frame(0,{nativeWorldBoundary:ref.worldBoundary,clock},groups);
    frame.catch(()=>{});
    await flush();await replacement.host.idle();replacement.host.present();return await frame;
   }
   if(gateGroups.length){
    await assert.rejects(submit([replacement.group]),/Replacement requires its bound worker clock/);
    await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted worker route/);
   }
   await submit([replacement.group,...gateGroups]);
   const proof=await world.authority.checkHeldDraw(30,hold,route);
   assert.equal(proof.elapsed,nightHomeAt);
   assert.equal(proof.relativeTime,floorFloat32(end-epoch));
   assert.deepEqual(proof.nativeHome,ref);
   await world.attachRecoveredResources(replacement,{homeGateGroups:gateGroups});
   assert(world.authority.resumeNativeIntentProduction(hold));
   delayed=Promise.resolve(advanceDrawing(world,command));
  }else{
   arrival.release();
   await untilProduction(world,()=>settled);
  }
  const retired=await delayed;
  const proof=retired.centerMotionPublication.retirement;
  assert.equal(retired.stepsExecuted,0);
  assert.equal(retired.elapsed,endpoint.elapsed);
  assert.equal(retired.centerMotionPublication.phase,'retired');
  assert.equal(retired.centerMotionPublication.remainingSeconds,command.seconds);
  assert.deepEqual(retired.centerMotionPublication.worldBoundary,proof.reference.worldBoundary);
  assert.equal(proof.reference.bodyId,arrival.record.resources.nativeHomeArrival.bodyId);
  if(loss)assert(proof.reference.worldBoundary.ticket>arrival.record.resources.worldBoundary.ticket);
  assert.equal(JSON.parse(retired.snapshot).workers[0].status,'home');
  await world.present();
  const replay=await advanceDrawing(world,command);
  const [spawn]=replay.events.filter(event=>event.type==='RaidSpawned');
  assert(spawn);
  assert(Math.abs(spawn.simulationTime-expectedSpawn)<1e-8);
  assert.equal(replay.stepsExecuted,command.steps);
  assert(Math.abs(replay.elapsed-(endpoint.elapsed+command.steps*command.seconds))<1e-8);
  assert.equal(JSON.parse(replay.snapshot).workers[0].status,'home');
  const closing=world.records.find(record=>record.kind==='gate-motion'&&record.committed);
  assert(closing&&closing.resources.worldBoundary.effectiveTime===endpoint.elapsed);
  await untilProduction(world,()=>world.records.some(record=>record.kind==='animal-crop-route'&&record.committed));
  const next=await advanceDrawing(world,step);
  assert.equal(next.events.filter(event=>event.type==='RaidSpawned').length,0);
  assert.deepEqual(world.faults,[]);
  assert.deepEqual(world.errors,[]);
 }finally{arrival?.release();await world.close();}
});

for(const beyondGate of [false,true])test(`Draw loss after Home19 preserves the open leaf before its closing GO (${beyondGate?'reloaded beyond the gate':'crosses the gate'})`,{timeout:90000},async()=>{
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 const checkpoint=await beforeNightClosing(step,beyondGate);
 const world=await open(serialize(checkpoint));
 let replacement;
 try{
  let arrived;
  for(let turn=0;turn<520&&!arrived;turn++){
   const result=await advanceDrawing(world,step);
   if(result.centerMotionPublication?.phase==='retired')arrived=result;
  }
  assert(arrived);
  const at=arrived.elapsed,{retirement:source}=arrived.centerMotionPublication;
  const state=JSON.parse(arrived.snapshot),boundary=source.reference.worldBoundary;
  assert.equal(state.workers[0].status,'home');
  assert.equal(gateOf(state).gateOpen,1);
  assert.equal(source.reference.sourceHome.gateIds.length,beyondGate?0:1);
  await untilProduction(world,()=>world.records.some(row=>row.kind==='home-arrival'&&row.committed)&&
   world.host.inspect().nativeRouteFrame?.worldBoundary?.ticket===boundary.ticket);
  assert(!world.records.some(row=>row.kind==='gate-motion'));
  const previous=world.host.inspect().nativeRouteFrame;
  assert.equal(previous.clockElapsed,at);
  assert(!previous.bindings.some(row=>row.nativeHome));

  world.gpu.device.destroy();world.retireResourceEndpoint();
  const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const callbacks=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(callbacks.terminal&&callbacks.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,refuge:true,refugeGates:true,members:[]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
   {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  await assert.rejects(world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,{version:2,refuge:true,members:[]}),
   /Expected current native recovery assignments/);
  const {recoveredWorkerRoute:recovered}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  assert.deepEqual(recovered.refuge,source);
  assert.deepEqual(recovered.worldBoundary,boundary);
  const [gate]=recovered.refugeGates;
  assert.equal(gate.gateId,7);
  assert.equal(gate.opening,1);
  const metadata={nativeWorldBoundary:boundary,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  const settings={...metadata,recoveredRefugeGateWitness:[{gateId:7,id:replacement.buffer.__remoteGpuId,offset:0}]};
  const other=replacement.client.device.createBuffer({size:16,usage:72});
  const unused=replacement.client.device.createBindGroup({entries:[{binding:0,resource:{buffer:other}}]});
  async function submit(value,frame=metadata,groups){
   const packet=replacement.frame(value,frame,groups);
   packet.catch(()=>{});
   await flush();await replacement.host.idle();replacement.host.present();return await packet;
  }
  const check=()=>world.authority.checkHeldDraw(30,hold,route);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held gated refuge/);
  await assert.rejects(submit(1),/Replacement requires its bound worker clock/);
  await submit(0,settings);
  await assert.rejects(check(),/Missing submitted worker route/);
  await submit(1,settings,[unused]);
  await assert.rejects(check(),/Missing submitted worker route/);
  await submit(1,settings);
  const shown=await check();
  assert.deepEqual(shown.refugeGateOpenings,[{gateId:7,opening:1}]);
  assert.deepEqual(shown.refuge,source);
  await submit(0,settings);
  await assert.rejects(check(),/Missing submitted worker route/);
  await submit(1,settings);
  await check();
  await world.attachRecoveredResources(replacement);
  assert(world.authority.resumeNativeIntentProduction(hold));
  const command={...step,steps:12};
  const replay=await advanceDrawing(world,command);
  const [spawn]=replay.events.filter(event=>event.type==='RaidSpawned');
  assert(spawn);
  assert(Math.abs(spawn.simulationTime-(checkpoint.elapsed+checkpoint.nightPlan.at-checkpoint.time))<1e-8);
  assert.equal(replay.stepsExecuted,command.steps);
  assert(Math.abs(replay.elapsed-(at+.6))<1e-8);
  assert.equal(JSON.parse(replay.snapshot).workers[0].status,'home');
  const closing=world.records.find(row=>row.kind==='gate-motion'&&row.committed);
  assert.equal(closing.resources.worldBoundary.effectiveTime,at);
  assert.equal(world.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  await untilProduction(world,()=>world.records.some(row=>row.kind==='animal-crop-route'&&row.committed));
  const next=await advanceDrawing(world,step);
  assert(!next.events.some(event=>event.type==='RaidSpawned'));
  assert.deepEqual(world.faults,[]);
  assert.deepEqual(replacement.errors,[]);
 }finally{await world.close();replacement?.client.dispose();await replacement?.host.dispose();}
});

for(const settled of [false,true])test(`Draw loss after the submitted night closing recovers the ${settled?'settled':'moving'} leaf before RaidSpawned`,{timeout:90000},async()=>{
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 const checkpoint=await beforeNightClosing(step,true);
 if(settled)checkpoint.nightPlan.at+=.8;
 const world=await open(serialize(checkpoint));
 let replacement;
 try{
  let motor,result;
  for(let turn=0;turn<40;turn++){
   result=await advanceDrawing(world,step);
   motor=world.records.find(row=>row.kind==='gate-motion'&&row.committed);
   if(motor&&result.elapsed>motor.resources.worldBoundary.effectiveTime&&
      (!settled||result.elapsed>=motor.resources.gates[0].endTime))break;
  }
  const {worldBoundary:boundary,gates:[gate]}=motor.resources,at=result.elapsed;
  const state=JSON.parse(result.snapshot);
  assert.equal(state.raid,null);
  assert.equal(state.workers[0].status,'home');
  assert(at>gate.startTime);
  if(settled)assert.equal(gateOf(state).gateOpen,0);
  else assert(gateOf(state).gateOpen>0&&gateOf(state).gateOpen<1);
  await motor.packet.presented;
  assert.deepEqual(world.host.inspect().nativeRouteFrame.worldBoundary,boundary);
  world.gpu.device.destroy();world.retireResourceEndpoint();
  const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  await assert.rejects(world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:31}),/already has a recovery hold/);
  const callbacks=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(callbacks.terminal&&callbacks.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,gateMotion:true,members:[]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
   {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,hold,route);
  assert.deepEqual(source.worldBoundary,boundary);
  assert.equal(source.gateMotion.heldAt,at);
  assert.deepEqual(source.gateMotion.gates,motor.resources.gates);
  assert.deepEqual(source.members,[]);
  assert.throws(()=>world.authority.resumeNativeIntentProduction(hold),/Replacement has not submitted the held gate motion source/);
  const {client}=replacement,buffer=client.device.createBuffer({size:16,usage:72});
  client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
  const end=nativeClockResourceEnd(gate.startTime,gate.endTime),gateRef={gateId:gate.gateId,worldBoundary:boundary};
  client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch:gate.startTime,resourceEnd:end,nativeGate:gateRef});
  const group=client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  const submit=async groups=>{
   const sent=replacement.frame(0,{nativeWorldBoundary:boundary,
    clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}},groups);
   sent.catch(()=>{});await flush();await replacement.host.idle();replacement.host.present();return sent;
  };
  await assert.rejects(submit([replacement.group]),/bound worker clock/);
  await assert.rejects(world.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  await submit([group]);
  const proof=await world.authority.checkHeldDraw(30,hold,route);
  assert.deepEqual(proof.gateMotorSamples,[{nativeGate:gateRef,gateElapsed:gate.startTime+floorFloat32(Math.min(at,end)-gate.startTime)}]);
  await world.attachRecoveredResources(replacement);
  assert(world.authority.resumeNativeIntentProduction(hold));
  const spawns=[];
  for(let turn=0;turn<25&&!spawns.length;turn++){
   const next=await advanceDrawing(world,step);
   spawns.push(...next.events.filter(row=>row.type==='RaidSpawned'));
  }
  assert.equal(spawns.length,1);
  assert(Math.abs(spawns[0].simulationTime-(checkpoint.elapsed+checkpoint.nightPlan.at-checkpoint.time))<1e-8);
  assert.equal(world.records.filter(row=>row.kind==='gate-motion'&&row.committed).length,1);
  assert.deepEqual(world.faults,[]);
  assert.deepEqual(replacement.errors,[]);
 }finally{await world.close();replacement?.client.dispose();await replacement?.host.dispose();}
});

test('holding Route26 READY retimes its acquired corridor without changing its duration',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=321.5;
 checkpoint.nightPlan.at=346.25;
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 async function approach(extraSteps){
  let ready,release;
  const world=await open(serialize(checkpoint),{onReady(record){
   if(record.kind==='animal-crop-route'&&record.resources.reference.purpose==='center'&&!ready){
    ready=record;return new Promise(resolve=>{release=resolve;});
   }
  }});
  try{
   for(let i=0;i<1500&&!ready;i++)await advanceDrawing(world,step);
   assert(ready,'the center route must reach the controlled READY');
   const prepared=ready.resources.reference;
   for(let i=0;i<extraSteps;i++){
    const result=await advanceDrawing(world,step);
    assert.equal(ready.committed,false);
    assert(!result.events.some(event=>event.type==='AnimalLogicalHit'));
   }
   release();
   await untilProduction(world,()=>ready.committed);
   assert.deepEqual(world.faults,[]);
   const acquired=ready.acquiredReference;
   return {prepared:prepared.worldBoundary.effectiveTime,preparedEnd:prepared.endTime,
    acquired:acquired.worldBoundary.effectiveTime,acquiredEnd:acquired.endTime,
    actor:acquired.actorId,body:acquired.bodyId,target:acquired.targetId};
  }finally{release?.();await world.close();}
 }
 const control=await approach(0),held=await approach(20);
 for(const key of ['prepared','preparedEnd','actor','body','target'])assert.equal(held[key],control[key],key);
 for(const key of ['acquired','acquiredEnd'])assert.ok(Math.abs(held[key]-control[key]-1)<1e-8,JSON.stringify({control,held}));
});

test('holding the first Strike27 READY can move its acquired clock without a reload',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=321.5;
 checkpoint.nightPlan.at=346.25;
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 async function strike(extraSteps){
  let ready,release;
  const world=await open(serialize(checkpoint),{onReady(record){
   if(record.kind==='animal-crop-strike'&&!ready){
    ready=record;return new Promise(resolve=>{release=resolve;});
   }
  }});
  try{
   for(let i=0;i<1500&&!ready;i++)await advanceDrawing(world,step);
   assert(ready,'first strike must reach the controlled READY');
   const prepared=ready.resources.worldBoundary.effectiveTime;
   const before=world.snapshot().elapsed;
   for(let i=0;i<extraSteps;i++){
    const result=await advanceDrawing(world,step);
    assert.equal(ready.committed,false);
    assert(!result.events.some(event=>event.type==='AnimalLogicalHit'));
   }
   const releasedAt=world.snapshot().elapsed;
   release();
   await untilProduction(world,()=>ready.committed);
   const acquired=ready.acquiredReference.worldBoundary.effectiveTime;
   let hit;
   for(let i=0;i<200&&!hit;i++){
    const result=await advanceDrawing(world,step);
    hit=result.events.find(event=>event.type==='AnimalLogicalHit');
   }
   assert(hit,'the acquired strike must produce a logical impact');
   assert.deepEqual(world.faults,[]);
   return {prepared,before,releasedAt,acquired,impact:hit.simulationTime,target:hit.targetId};
  }finally{release?.();await world.close();}
 }
 const control=await strike(0),held=await strike(20);
 assert.equal(control.prepared,held.prepared);
 assert.equal(control.before,held.before);
 assert(Math.abs(held.releasedAt-control.releasedAt-1)<1e-8);
 assert(Math.abs(held.acquired-control.acquired-1)<1e-8,JSON.stringify({control,held}));
 assert.equal(held.target,control.target);
 assert(Math.abs(held.impact-control.impact-1)<1e-8,JSON.stringify({control,held}));
});

test('a public Desert night checkpoint and terminal Draw loss continue the closing motor acquired before RaidSpawned',{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=321.5;
 checkpoint.nightPlan.at=346.25;
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 let birthRoute,disk,liveHits,liveReplacement;
 const live=await open(serialize(checkpoint),{onReady(record){
  if(record.kind==='animal-crop-route'&&!birthRoute)
   return new Promise(release=>{birthRoute={record,release};});
 }});
 async function finish(world){
  const hits=[];
  for(let turn=0;turn<1500;turn++){
   const result=await advanceDrawing(world,step);
   hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit').map(({attackId,targetId,simulationTime})=>({attackId,targetId,simulationTime})));
   if(!result.events.some(event=>event.type==='RaidEnded'))continue;
   const state=JSON.parse(result.snapshot);
   assert.deepEqual(world.errors,[]);
   assert.deepEqual(world.faults,[]);
   assert.equal(state.structures[0].hp,560);
   assert.equal(gateOf(state).gateOpen,0);
   assert.equal(state.workers[0].status,'home');
   return hits;
  }
  assert.fail('raid must end after two hits to the center');
 }
 try{
  let spawn;
  for(let turn=0;turn<560&&!spawn;turn++){
   const result=await advanceDrawing(live,step);
   spawn=result.events.find(event=>event.type==='RaidSpawned');
  }
  assert(spawn);
  await untilProduction(live,()=>birthRoute?.record.packet);
  const gate=gateOf(live.snapshot()),closing=live.records.find(record=>record.kind==='gate-motion'&&record.committed);
  assert(gate.gateOpen>0&&gate.gateOpen<1);
  assert.equal(birthRoute.record.committed,false);
  const pending=live.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const pendingDisk=prepareWorkerCheckpoint(pending,{slotId:checkpoint.slotId,policy:{nativeAuthority:true},savedAt:0});
  if(pendingDisk.saved)assert.equal(pendingDisk.state.workerNativeAuthorityCheckpoint.nightGateClosing?.spawnId,spawn.id);
  birthRoute.release();
  await untilProduction(live,()=>birthRoute.record.committed);
  await advanceDrawing(live,step);
  disk=await saveCheckpoint(live,checkpoint.slotId);
  const cut=disk.workerNativeAuthorityCheckpoint.nightGateClosing;
  assert.equal(cut.spawnId,spawn.id);
  assert.equal(cut.at,disk.elapsed);
  assert.deepEqual(cut.gates,[{id:'structure-7',opening:gateOf(disk).gateOpen}]);
  const rows=closing.resources.gates[0].rows;
  assert.deepEqual(cut.motors,[{id:'structure-7',from:rows[1],target:rows[3],start:rows[0],end:rows[2]}]);
  assert(rows[0]<spawn.simulationTime&&disk.elapsed<rows[2]);
  liveReplacement=await recoverNightClosing(live,disk,closing,{gateFirst:true});
  liveHits=await finish({...live,errors:liveReplacement.errors});
 }finally{birthRoute?.release();await live.close();liveReplacement?.client.dispose();await liveReplacement?.host.dispose();}

 const cut=disk.workerNativeAuthorityCheckpoint.nightGateClosing;
 for(const key of ['spawnId','animalId']){
  const invalid=structuredClone(disk);
  invalid.workerNativeAuthorityCheckpoint.nightGateClosing[key]=key==='spawnId'?'event-1':'animal-1';
  assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/differs from the saved raid/);
 }
 const damaged=structuredClone(disk);
 damaged.workerNativeAuthorityCheckpoint.nightGateClosing.motors[0].end+=.05;
 assert.throws(()=>savedNativeAuthorityOptions(serialize(damaged)),/Invalid saved refuge gate motors/);
 let motorReady,coldReplacement;
 const cold=await open(serialize(disk),{onReady(record){
  if(record.kind==='gate-motion'&&!motorReady)return new Promise(release=>{motorReady={record,release};});
 }});
 try{
  const origin=await advanceDrawing(cold,step);
  assert.equal(origin.centerMotionPublication.kind,26);
  assert.equal(origin.elapsed,disk.elapsed);
  const pending=Promise.resolve(cold.command(step));
  pending.catch(()=>{});
  await untilProduction(cold,()=>motorReady?.record.packet);
  assert.equal(motorReady.record.committed,false);
  const [motor]=motorReady.record.resources.gates;
  assert.equal(motor.rows[0],disk.elapsed);
  assert.equal(motor.rows[1],cut.gates[0].opening);
  assert(Math.abs(motor.endTime-cut.motors[0].end)<1e-9);
  motorReady.release();
  await untilProduction(cold,()=>motorReady.record.committed&&cold.host.inspect().nativeRouteFrame?.worldBoundary?.ticket===motorReady.record.resources.worldBoundary.ticket);
  const frame=cold.host.inspect().nativeRouteFrame;
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert(frame.bindings.some(row=>row.nativeGate?.gateId===7));
  assert(frame.bindings.some(row=>row.nativeAnimalCrop?.purpose==='center'));
  const advanced=await pending;
  assert(Math.abs(advanced.elapsed-disk.elapsed-.05)<1e-9);
  coldReplacement=await recoverNightClosing(cold,JSON.parse(advanced.snapshot),motorReady.record,{gateFirst:false});
  const hits=await finish({...cold,errors:coldReplacement.errors});
  assert.deepEqual(hits.map(hit=>[hit.attackId,hit.targetId]),liveHits.map(hit=>[hit.attackId,hit.targetId]));
  assert(hits.every((hit,i)=>Math.abs(hit.simulationTime-liveHits[i].simulationTime)<1e-9));
 }finally{motorReady?.release();await cold.close();coldReplacement?.client.dispose();await coldReplacement?.host.dispose();}
});

for(const alreadyClosed of [false,true])test(`terminal Draw loss cancels an unacquired night approach (${alreadyClosed?'motor ended during preparation':'motor still closing'})`,{timeout:90000},async()=>{
 const checkpoint=await saveCivilHome(nightFixture({closedGate:true}));
 checkpoint.time=321.5;
 checkpoint.nightPlan.at=346.25;
 const step={kind:'advance',seconds:.05,steps:1,nightFastForward:false};
 const offers=[];
 let replacement;
 const world=await open(serialize(checkpoint),{onReady(record){
  if(record.kind==='animal-crop-route'&&offers.length<2)
   return new Promise(release=>offers.push({record,release}));
 }});
 try{
  let spawn;
  for(let turn=0;turn<560&&!spawn;turn++){
   const result=await advanceDrawing(world,step);
   spawn=result.events.find(event=>event.type==='RaidSpawned');
  }
  assert(spawn);
  await untilProduction(world,()=>offers[0]?.record.packet);
  const [old]=offers;
  const closing=world.records.find(record=>record.kind==='gate-motion'&&record.committed).resources;
  if(alreadyClosed){
   for(let i=0;i<30&&world.snapshot().elapsed<closing.gates[0].endTime+.04;i++)await advanceDrawing(world,step);
   assert(world.snapshot().elapsed>closing.gates[0].endTime);
  }
  const state=world.snapshot(),at=state.elapsed,[animal]=state.raid.animals;
  const opening=gateOf(state).gateOpen,oldRef=old.record.resources.reference;
  assert(alreadyClosed?opening===0:opening>0&&opening<1);
  assert.equal(animal.path,null);
  assert.equal(old.record.committed,false);
  world.gpu.device.destroy();world.retireResourceEndpoint();old.release();
  const hold=await world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:42});
  const settled=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:42});
  assert(settled.terminal&&settled.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,gateMotion:true,members:[]});
  await assert.rejects(old.record.packet.presented);
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
    {intentControl:{port:drawPort,session:'production-control',recoveryHold:42},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  await assert.rejects(world.authority.attachHeldWorkerRoute(authorityPort,'production-control',42,hold,{kind:26,actorId:oldRef.actorId}),
   /Expected current native recovery assignments/);
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',42,hold,route);
  assert.deepEqual(source.members,[]);
  assert.deepEqual(source.worldBoundary,closing.worldBoundary);
  assert.equal(source.gateMotion.heldAt,at);
  assert.equal(source.gateMotion.pendingAt,spawn.simulationTime);
  const request=source.gateMotion.pendingApproach,[gate]=source.gateMotion.gates;
  assert.throws(()=>copyNativeRecoveryGroup({...source,gateMotion:{...source.gateMotion,pendingAt:gate.endTime}},source.worldBoundary),
   /differ from their pending night approach/);
  assert.deepEqual([request.actorId,request.bodyId,request.requestSequence],[oldRef.actorId,oldRef.bodyId,oldRef.requestSequence]);
  assert.deepEqual([request.x,request.z,request.yaw,request.phase],[animal.x,animal.z,animal.heading??0,animal.motionPhase??0]);
  const gateRef={gateId:gate.gateId,worldBoundary:gate.worldBoundary};
  replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,semantic:'relative',epoch:gate.startTime,
   nativeGate:gateRef,resourceEnd:nativeClockResourceEnd(gate.startTime,gate.endTime)});
  const metadata={nativeWorldBoundary:source.worldBoundary,clock:{version:1,epoch:0,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}};
  async function present(proof){
   const packet=replacement.frame(0,{...metadata,...(proof?{recoveredPendingNightApproach:proof}:{})});
   packet.catch(()=>{});
   await flush();await replacement.host.idle();replacement.host.present();return await packet;
  }
  await assert.rejects(present({...request,requestSequence:request.requestSequence+1}),/bound worker clock/);
  await assert.rejects(present(null),/bound worker clock/);
  await assert.rejects(world.authority.checkHeldDraw(42,hold,route),/Missing submitted worker route/);
  await present(request);
  const drawing=await world.authority.checkHeldDraw(42,hold,route);
  assert.deepEqual(drawing.members,[]);
  assert.deepEqual(drawing.pendingNightApproach,request);
  const sampleTime=Math.min(at,nativeClockResourceEnd(gate.startTime,gate.endTime));
  assert.deepEqual(drawing.gateMotorSamples,[{nativeGate:gateRef,gateElapsed:gate.startTime+floorFloat32(sampleTime-gate.startTime)}]);
  await world.attachRecoveredResources(replacement);
  assert(world.authority.resumeNativeIntentProduction(hold));
  await untilProduction(world,()=>offers[1]?.record.packet);
  const reoffered=offers[1].record.resources.reference;
  assert(reoffered.worldBoundary.ticket>oldRef.worldBoundary.ticket);
  assert.deepEqual([reoffered.bodyId,reoffered.requestSequence],[oldRef.bodyId,oldRef.requestSequence]);
  assert.deepEqual(world.snapshot().raid.animals[0],animal);
  assert.equal(gateOf(world.snapshot()).gateOpen,opening);
  offers[1].release();
  await untilProduction(world,()=>offers[1].record.committed);
  const renewed=offers[1].record.cropBinding.reference;
  assert.equal(renewed.bodyId,oldRef.bodyId);
  assert.equal(old.record.committed,false);
  const hits=[];
  for(let turn=0;turn<1500;turn++){
   const result=await advanceDrawing(world,step);
   hits.push(...result.events.filter(event=>event.type==='AnimalLogicalHit'));
   if(!result.events.some(event=>event.type==='RaidEnded'))continue;
   const final=JSON.parse(result.snapshot);
   assert.equal(final.structures[0].hp,560);
   assert.equal(gateOf(final).gateOpen,0);
   assert.deepEqual(hits.map(hit=>hit.targetId),[animal.targetId,animal.targetId]);
   assert.equal(new Set(hits.map(hit=>hit.attackId)).size,2);
   assert.deepEqual(world.faults,[]);
   assert.deepEqual(replacement.errors,[]);
   return;
  }
  assert.fail('raid must end after two hits to the center');
 }finally{for(const offer of offers)offer.release();await world.close();replacement?.client.dispose();await replacement?.host.dispose();}
});
