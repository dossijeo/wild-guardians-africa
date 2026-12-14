import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test,{describe} from 'node:test';
import {civilHomeStartup,publishCivilHomeStartup} from '../src/app/webgpu-native-startup.js';
import {nativeRaidFlightWorker,nativeShelterWitness} from '../src/simulation/raids.js';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {hitStructure} from '../src/simulation/rules.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {copyNativeBarrierAdditionAttestation} from '../src/world/native-barrier-addition.js';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {sweptFootprintDistance} from '../src/world/footprints.js';
import {gateFrameFootprints} from '../src/world/gate-passages.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';
import {settleReplacementFrame} from './helpers/native-center-ruin-recovery.js';

const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
const preNight=gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-direct-palisade-before-night.json.gz',import.meta.url))).toString();
const initialContinueView={bounds:[-24,-120,216,120],eye:{x:92.54427161156724,z:17.470671997662542},target:{x:83,z:0}};

for(const steps of [1,16,32])test(`A returning worker and a sheltered peer share an open gate raid (${steps} steps)`,async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-returning-peer.json.gz',import.meta.url))).toString();
 const start=deserialize(disk),{initial}=prepareSavedWorkerCheckpoint(disk,catalog,{normalizeForStart:true});
 const cut=civilHomeStartup(start);
 assert.equal(cut?.actorId,20);
 assert.deepEqual(civilHomeStartup({...start,workers:[...start.workers].reverse()}),cut);
 assert.equal(civilHomeStartup({...start,workers:start.workers.map(w=>({...w,status:'returning'}))}),null);
 const world=await nativeProductionAuthority(deserialize(initial.snapshot),{
  ...initial,drawFarmGate:true,drawAllFarmActors:true,drawCropCohort:true,
 });
 const events=[];
 async function command(input){
  let done=false;
  const task=Promise.resolve(world.command(input)).finally(()=>{done=true;});
  task.catch(()=>{});
  await untilProduction(world,()=>done,{publish:false});
  const result=await task;
  assert.equal(result.rejection,undefined);
  assert.deepEqual(result.residency?.missing??[],[]);
  events.push(...result.events);
  return result;
 }
 try{
  const first=await publishCivilHomeStartup({cut,isCurrent:()=>true,runtime:{submit:command},
   client:{async inspect(){await world.present();return {drawExecution:{consumer:world.host.inspect()}};}}});
  assert.equal(first.home.nativeHome.actorId,20);
  assert.equal(first.home.relativeTime,0);
  const [center]=start.structures,radians=85*Math.PI/180;
  await command({kind:'setNavigationView',view:{...initialContinueView,
   eye:{x:center.x+20*Math.cos(radians),z:center.z+20*Math.sin(radians)}}});
  let shared;
  for(let turn=0;turn<950/steps&&!events.some(e=>e.type==='RaidEnded');turn++){
   const result=await command({kind:'advance',seconds:.1,steps,nightFastForward:true});
   const state=JSON.parse(result.snapshot);
   if(state.workers[1].status==='fleeing'&&state.raid?.animals[0].status==='walking')shared=state;
  }
  assert(shared);
  assert.equal(shared.workers[0].status,'home');
  assert.equal(shared.structures.find(s=>s.gate).gateOpen,1);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.deepEqual(events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
   [['structure-5',100],['structure-5',80]]);
  const acquired=world.records.filter(r=>r.committed&&r.acquiredReference);
  assert.deepEqual(acquired.map(({acquiredReference:r})=>[r.kind,r.purpose,r.bodyId]),
   [[26,'gate',2],[27,'gate',2],[26,'gate',2],[27,'gate',2],[26,'retreat',2]]);
  assert.notEqual(first.home.nativeHome.bodyId,acquired[0].acquiredReference.bodyId);
  assert.equal(new Set(acquired.filter(r=>r.cropBinding.attackId).map(r=>r.cropBinding.attackId)).size,2);
  assert.deepEqual(world.snapshot().workers.map(w=>w.status),['home','home']);
  assert.deepEqual([...world.errors,...world.faults],[]);
 }finally{await world.close();}
});

async function recoverApproach(f,record,snapshot){
 const age=floorFloat32(snapshot.elapsed-record.acquiredReference.worldBoundary.effectiveTime);
 assert(age>0);
 const holdId=30,ref=record.acquiredReference,{port1,port2}=new MessageChannel();
 let draw,attached=false;
 try{
  f.gpu.device.destroy();
  f.retireResourceEndpoint();
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:holdId});
  const closed=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:holdId});
  assert(closed.terminal&&closed.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute({lossHoldId:holdId});
  assert.deepEqual(route,{kind:26,actorId:ref.actorId});
  draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1}},{
   intentControl:{port:port2,session:'production-control',recoveryHold:holdId},
  });
  const {recoveredWorkerRoute:{execution}}=await f.authority.attachHeldWorkerRoute(port1,'production-control',holdId,hold,route);
  assert.deepEqual(execution.binding.reference,ref);
  assert.equal(execution.executedThrough,snapshot.elapsed);
  const animal=snapshot.raid.animals[0],epoch=ref.worldBoundary.effectiveTime;
  assert.deepEqual([execution.x,execution.z,execution.yaw,execution.phase],[animal.x,animal.z,animal.heading,animal.motionPhase]);
  draw.client.registerClockBinding(draw.buffer,{byteOffset:0,semantic:'relative',epoch,
   resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),nativeAnimalCrop:ref});
  await assert.rejects(f.authority.checkHeldDraw(holdId,hold,route),/Missing submitted/);
  const frame=draw.frame(0,{nativeWorldBoundary:ref.worldBoundary,
   clock:{...f.clock,elapsed:snapshot.elapsed,safeUntil:snapshot.elapsed,paused:true,segments:[]}});
  frame.catch(()=>{});
  await flush();await draw.host.idle();draw.host.present();await frame;
  assert.equal((await f.authority.checkHeldDraw(holdId,hold,route)).relativeTime,age);
  await f.attachRecoveredResources(draw,{cropGroups:[{ref,group:draw.group}]});
  attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
 }finally{
  if(!attached){draw?.client.dispose();await draw?.host.dispose();port1.close();port2.close();}
 }
 return ()=>{port1.close();port2.close();};
}

async function recoverPendingPalisade(f,pending){
 const loss={forLostDraw:true,lossHoldId:30}, {port1,port2}=new MessageChannel();
 let draw,attached=false;
 try{
  f.gpu.device.destroy();f.retireResourceEndpoint();
  const hold=await f.authority.quiesceNativeIntentProduction(loss);
  const drained=await f.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
  assert(drained.terminal&&drained.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute(loss);
  assert.deepEqual(route,{version:2,cropWave:'raid-1-night',members:[]});
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/has not submitted/);
  draw=await drawFixture({capabilities:{nativeAnimalCropVersion:1,nativeBarrierAdditionVersion:1,nativeBarrierAdditionClockVersion:1}},{
   intentControl:{port:port2,session:'production-control',recoveryHold:loss.lossHoldId},
  });
  const {recoveredWorkerRoute:{cropWave,worldBoundary}}=await f.authority.attachHeldWorkerRoute(port1,'production-control',loss.lossHoldId,hold,route);
  const [request]=cropWave.pending,{proof}=cropWave.strikeSuccessor;
  assert.equal(pending.resources.reference.worldBoundary.effectiveTime,cropWave.at);
  assert.deepEqual([request.purpose,request.targetId,proof.reference.targetId,request.bodyId],['gate',5,6,1]);
  assert.equal(request.previousStrike.attackId,proof.attackId);
  assert.deepEqual(worldBoundary,proof.reference.worldBoundary);
  for(const forged of [{...request,actorId:request.actorId+1},{...request,bodyId:2},{...request,targetId:6},
   {...request,previousStrike:{...request.previousStrike,ticket:worldBoundary.ticket-1}}])
   assert.throws(()=>copyNativeRecoveryGroup({version:2,members:[],cropWave:{...cropWave,pending:[forged]}},worldBoundary),/differs/);
  await assert.rejects(f.authority.checkHeldDraw(loss.lossHoldId,hold,route),/Missing submitted/);
  const clock={...f.clock,elapsed:cropWave.at,safeUntil:cropWave.at,paused:true,segments:[]};
  const shown=await settleReplacementFrame(draw,draw.frame(0,{nativeWorldBoundary:worldBoundary,recoveredStationaryCropWave:cropWave,clock},[]));
  if(shown instanceof Error)throw shown;
  const witness=await f.authority.checkHeldDraw(loss.lossHoldId,hold,route);
  assert.equal(witness.elapsed,cropWave.at);
  assert.deepEqual(witness.stationaryCropWave,cropWave);
  await f.attachRecoveredResources(draw,{cropGroups:[]});
  assert(f.authority.resumeNativeIntentProduction(hold));
  attached=true;
 }finally{
  if(!attached){draw?.client.dispose();await draw?.host.dispose();port1.close();port2.close();}
 }
 return ()=>{port1.close();port2.close();};
}

async function play(disk,{savePhases=false,purpose='gate',lethal=false,firstHitRuin=false,losePendingPalisade=false,
 neighborView=null,view=neighborView,targetHp=lethal?0:purpose==='center'?560:purpose==='gate'?80:160}={}){
 const initialState=deserialize(disk),{initial}=prepareSavedWorkerCheckpoint(disk,catalog,{normalizeForStart:true});
 let heldPalisade;
 const authority=await nativeProductionAuthority(deserialize(initial.snapshot),{
  ...initial,drawFarmGate:true,drawCropCohort:lethal,onCommit(record,data){record.commit=data;},
  onPrepare(record,{signal}){
   if(!losePendingPalisade||heldPalisade||record.kind!=='animal-crop-route'||record.resources.reference.purpose!=='gate')return;
   heldPalisade=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  },
 });
 const events=[],saves=new Map();
 let closeReplacementPorts;
 try{
  if(view||(savePhases||losePendingPalisade)&&purpose==='wall')
   await authority.command({kind:'setNavigationView',view:view??initialContinueView});
  const terminalGate=purpose==='gate'&&lethal;
  const steps=(neighborView||terminalGate)&&savePhases?2:16;
  for(let turn=0;turn<65*16/steps&&!events.some(e=>e.type==='RaidEnded');turn++){
   let completed=false;
   const operation=Promise.resolve(authority.command({kind:'advance',seconds:.1,steps,nightFastForward:true}))
    .finally(()=>{completed=true;});
   operation.catch(()=>{});
   await untilProduction(authority,()=>completed||heldPalisade&&!closeReplacementPorts,{publish:false});
   if(heldPalisade&&!closeReplacementPorts)closeReplacementPorts=await recoverPendingPalisade(authority,heldPalisade);
   const result=await operation;
   assert.equal(result.rejection,undefined);
   assert.deepEqual(result.residency?.missing??[],[]);
   events.push(...result.events);
   if(savePhases){
    const snapshot=JSON.parse(result.snapshot),animal=snapshot.raid?.animals[0],phase=animal?.status;
    const attackingGate=firstHitRuin&&phase==='walking'&&snapshot.structures.some(wall=>wall.id===animal.targetId&&wall.gate);
    const neighborStrike=neighborView&&phase==='attacking'&&animal.targetId==='structure-7';
    const key=attackingGate||neighborStrike?snapshot.structures.find(wall=>wall.id==='structure-6').status:
      terminalGate&&phase==='retreating'?snapshot.structures.find(wall=>wall.gate).status:phase;
    if(['walking','attacking','retreating'].includes(phase)&&!saves.has(key)&&
       (attackingGate||neighborStrike||phase==='retreating'||animal.hitsRemaining===2)){
     const receipt=authority.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
     const saved=prepareWorkerCheckpoint(receipt,{slotId:initialState.slotId,policy:{nativeAuthority:true},savedAt:1});
     if(saved.saved&&(!attackingGate||saved.state.workerNativeAuthorityCheckpoint?.workerLifecycle===1)){
      saves.set(key,serialize(saved.state));
      const approach=!lethal&&phase==='walking'&&!closeReplacementPorts&&authority.records.find(r=>r.kind==='animal-crop-route'&&r.committed);
      if(approach)closeReplacementPorts=await recoverApproach(authority,approach,snapshot);
     }
    }
   }
  }
  const final=authority.snapshot(),gate=final.structures.find(wall=>wall.gate);
  assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
  assert.equal(final.raid,null);
  if(losePendingPalisade){
   assert(heldPalisade&&closeReplacementPorts&&!heldPalisade.committed);
   const prepared=heldPalisade.resources.reference;
   const acquired=authority.records.find(row=>row.cropBinding?.reference.purpose==='gate'&&row.cropBinding.reference.kind===26)?.cropBinding.reference;
   assert(acquired,'Expected the replacement to acquire the cancelled approach');
   assert.deepEqual([acquired.requestSequence,acquired.bodyId,acquired.worldBoundary.effectiveTime],
    [prepared.requestSequence,prepared.bodyId,prepared.worldBoundary.effectiveTime]);
   assert(acquired.worldBoundary.ticket>prepared.worldBoundary.ticket);
  }
  assert.equal(gate.gateOpen,0);
  const targetId=purpose==='center'?initialState.structures[0].id:purpose==='gate'?gate.id:'structure-6';
  const wall=final.structures.find(s=>s.id===targetId);
  assert.equal(wall.hp,targetHp);
  const successorId=neighborView?'structure-7':firstHitRuin?gate.id:null;
  const peers=rows=>rows.filter(s=>s.id!==targetId&&s.id!==successorId);
  assert.deepEqual(peers(final.structures),peers(initialState.structures));
  if(neighborView)assert.equal(final.structures.find(s=>s.id===successorId).hp,180);
  else if(firstHitRuin)assert.equal(gate.hp,100);
  assert.deepEqual(final.ledger,initialState.ledger);
  assert.deepEqual(final.workers.map(w=>[w.id,w.status]),initialState.workers.map(w=>[w.id,'home']));
  assert.deepEqual(authority.faults,[]);
  assert.equal(authority.authority.nativeIntentProductionStatus().phase,'idle');
  const records=authority.records.filter(record=>record.committed&&record.acquiredReference);
  const collapse=authority.records.filter(record=>record.committed&&record.commit?.nativeBarrierAdditionBinding?.reference.collapse);
  if(lethal&&initialState.structures.find(s=>s.id===targetId).status!=='ruined'){
   assert.equal(wall.status,'ruined');
   assert.equal(collapse.length,1);
   const [record]=collapse,{nativeBarrierAdditionBinding:proof}=record.commit;
   const [ruined]=events.filter(e=>e.type==='StructureRuined');
   assert.equal(events.filter(e=>e.type==='StructureRuined').length,1);
   assert.deepEqual([ruined.targetId,ruined.simulationTime],[targetId,proof.reference.collapse.end]);
   if(terminalGate)assert.equal(new Set(proof.nativeIds).size,3);
   else assert.deepEqual(proof.nativeIds,[4]);
   assert.equal(proof.preparedReference.worldBoundary.effectiveTime,proof.reference.collapse.at);
   const retained=records.find(r=>neighborView?r.acquiredReference.kind===27&&r.acquiredReference.targetId===7:
    r.acquiredReference.kind===26&&r.acquiredReference.purpose===(firstHitRuin?'gate':'retreat')).cropBinding;
   const field=neighborView?'strike':firstHitRuin?'approach':'retreat';
   assert.deepEqual(proof.reference[field],retained);
   assert.equal(retained.reference.bodyId,1);
   assert(retained.reference.endTime>ruined.simulationTime);
   const foreign=structuredClone(proof);
   const foreignRoute=foreign.reference[field];
   foreignRoute.reference.bodyId++;
   foreignRoute.preparedReference.bodyId++;
   assert.throws(()=>copyNativeBarrierAdditionAttestation(foreign),/differs from its preparation/);
  }
  const footprints=gateFrameFootprints(gate,0);
  for(const record of records.filter(row=>row.kind==='animal-crop-route')){
   const {rows,rowWidth,radius,gates}=record.resources;
   assert.deepEqual(gates,[]);
   for(let i=rowWidth;i<rows.length;i+=rowWidth){
    const from={x:rows[i-rowWidth+1],z:rows[i-rowWidth+2]},to={x:rows[i+1],z:rows[i+2]};
    assert(footprints.every(part=>sweptFootprintDistance(from,to,part)>=radius));
   }
  }
  let presented=false;
  const firstDraws=Promise.all([...records,...collapse].map(record=>record.packet.presented)).finally(()=>{presented=true;});
  firstDraws.catch(()=>{});
  await untilProduction(authority,()=>presented,{publish:false});
  assert((await firstDraws).every(draw=>draw.type==='presented'));
  return {events,references:records.map(record=>record.acquiredReference),saves,recovered:!!closeReplacementPorts};
 }finally{await authority.close();closeReplacementPorts?.();}
}

for(const purpose of ['gate','wall'])test(`the first Great River warthog strikes the paid Palisade ${purpose} and restores approach, strike and retreat`,async()=>{
 const opening=deserialize(preNight),target=opening.structures.find(wall=>purpose==='gate'?wall.gate:wall.id==='structure-6');
 const live=await play(preNight,{savePhases:true,purpose});
 assert(live.recovered);
 assert.equal(live.events.filter(e=>e.type==='RaidSpawned').length,1);
 const hits=live.events.filter(e=>e.type==='StructureHit');
 assert.deepEqual(hits.map(e=>[e.animalId,e.targetId,e.structureHit.previousHp,e.structureHit.hp]),
  [['animal-22',target.id,target.hp,target.hp-20],['animal-22',target.id,target.hp-20,target.hp-40]]);
 const strikes=live.events.filter(e=>e.type==='AnimalLogicalHit');
 assert.deepEqual(strikes.map(e=>[e.targetId,e.presentation.target.gate,e.presentation.shield]),
  [[target.id,purpose==='gate',null],[target.id,purpose==='gate',null]]);
 assert.equal(new Set(strikes.map(e=>e.attackId)).size,2);
 const targetId=Number(target.id.slice(10));
 assert.deepEqual(live.references.map(r=>[r.kind,r.purpose,r.bodyId,r.targetId]),
  [[26,purpose,1,targetId],[27,purpose,1,targetId],[26,purpose,1,targetId],[27,purpose,1,targetId],[26,'retreat',1,null]]);
 for(const [phase,kind] of [['walking',26],['attacking',27],['retreating',26]]){
  assert(live.saves.has(phase),`Expected a safe ${phase} checkpoint`);
  const disk=live.saves.get(phase),saved=deserialize(disk),animal=saved.raid.animals[0];
  const restored=await play(disk,{purpose}),[first]=restored.references;
  assert.deepEqual([first.kind,first.purpose,first.bodyId,first.x,first.z,first.phase],
   [kind,phase==='retreating'?'retreat':purpose,1,animal.x,animal.z,animal.motionPhase]);
  if(kind===27){
   assert.equal('attack-'+first.restore.attackId,animal.attackId);
   assert.equal(first.restore.requestedAt,saved.elapsed);
  }
  assert.deepEqual(restored.events.filter(e=>e.type==='StructureHit').map(e=>[e.targetId,e.structureHit.hp]),
   hits.slice(2-animal.hitsRemaining).map(e=>[e.targetId,e.structureHit.hp]));
 }
});

test('the last Great River Palisade hit removes only its fixed barrier during the acquired Retreat',async()=>{
 const state=deserialize(preNight),wall=state.structures.find(row=>row.id==='structure-6');
 assert(hitStructure(wall,120,state.elapsed,state));
 const options={savePhases:true,purpose:'wall',lethal:true};
 const live=await play(serialize(state),options);
 assert.deepEqual(live.events.filter(e=>e.type==='StructureHit').map(e=>[e.structureHit.previousHp,e.structureHit.hp]),
  [[80,60],[60,40]]);
 const disk=live.saves.get('retreating');
 assert(disk,'Expected a checkpoint with the wall still collapsing');
 const saved=deserialize(disk);
 assert.equal(saved.structures.find(row=>row.id===wall.id).status,'collapsing');
 const restored=await play(disk,{purpose:'wall',lethal:true});
 assert.equal(restored.events.filter(e=>e.type==='StructureHit').length,0);
 const liveRuin=live.events.find(e=>e.type==='StructureRuined');
 const restoredRuin=restored.events.find(e=>e.type==='StructureRuined');
 assert.equal(restoredRuin.targetId,liveRuin.targetId);
 assert(Math.abs(restoredRuin.simulationTime-liveRuin.simulationTime)<.020000001);
});

const paidPair=gunzipSync(readFileSync(new URL('./fixtures/gran-rio712-two-sheltered.json.gz',import.meta.url))).toString();
test('a shelter witness survives roster order but not a pending route or shared worker',()=>{
 const state=deserialize(paidPair);
 const [first,peer]=state.workers;
 const paid=state.events.find(e=>e.type==='HiringConfirmed');
 assert.deepEqual([paid.count,paid.cost],[2,80]);
 assert.equal(nativeShelterWitness(state),first);
 assert.equal(nativeRaidFlightWorker(state),null);
 state.workers.reverse();
 assert.equal(nativeShelterWitness(state),first);
 peer.nativeRouteAdmission='pending-home-resources';
 assert.equal(nativeShelterWitness(state),null);
 assert.equal(nativeRaidFlightWorker(state),peer);
 first.raidReturn=true;
 assert.equal(nativeRaidFlightWorker(state),null);
});

for(const disk of [preNight,paidPair])describe('Barrier transitions with '+deserialize(disk).workers.length+' sheltered',()=>{
const preNight=disk;
test('a Great River fixed wall can fall while the same warthog approaches the closed Palisade gate',async()=>{
 const state=deserialize(preNight),wall=state.structures.find(row=>row.id==='structure-6');
 assert(hitStructure(wall,140,state.elapsed,state));
 const options={purpose:'wall',lethal:true,firstHitRuin:true};
 const live=await play(serialize(state),{...options,savePhases:true});
 const facts=events=>events.filter(e=>e.type==='StructureHit'||e.type==='StructureRuined')
   .map(e=>[e.type,e.targetId,e.structureHit?.hp??null]);
 assert.deepEqual(facts(live.events),[
  ['StructureHit','structure-6',40],['StructureRuined','structure-6',null],['StructureHit','structure-5',100]
 ]);
 for(const phase of ['collapsing','ruined']){
  const disk=live.saves.get(phase);
  assert(disk,`Expected a native gate approach checkpoint with the wall ${phase}`);
  const saved=deserialize(disk),animal=saved.raid.animals[0];
  const resumed=await play(disk,options),[first]=resumed.references;
  assert.deepEqual([first.kind,first.purpose,first.targetId,first.bodyId,first.x,first.z,first.phase],
   [26,'gate',5,1,animal.x,animal.z,animal.motionPhase]);
  assert.deepEqual(facts(resumed.events),facts(live.events).slice(phase==='collapsing'?1:2));
 }
});

test('a Great River Palisade successor keeps the finished wall strike when Draw is lost before READY',async()=>{
 const state=deserialize(preNight),wall=state.structures.find(row=>row.id==='structure-6');
 assert(hitStructure(wall,140,state.elapsed,state));
 await play(serialize(state),{purpose:'wall',lethal:true,firstHitRuin:true,losePendingPalisade:true});
});

test('a Great River wall ruins while Draw retains the strike on the next wall',async()=>{
 const state=deserialize(preNight),wall=state.structures.find(row=>row.id==='structure-6');
 assert(hitStructure(wall,140,state.elapsed,state));
 const neighborView={...initialContinueView,eye:{x:96.38261212717717,z:14.862896509547884}};
 const facts=events=>events.filter(event=>event.type==='StructureHit'||event.type==='StructureRuined')
  .map(event=>[event.type,event.targetId,event.structureHit?.hp??null]);
 const {events,saves}=await play(serialize(state),{purpose:'wall',lethal:true,neighborView,savePhases:true});
 assert.deepEqual(facts(events),[['StructureHit','structure-6',40],['StructureRuined','structure-6',null],['StructureHit','structure-7',180]]);
 for(const phase of ['collapsing','ruined']){
  const disk=saves.get(phase);
  assert(disk,`Expected a neighboring strike checkpoint while the first wall is ${phase}`);
  const saved=deserialize(disk),animal=saved.raid.animals[0];
  const resumed=await play(disk,{purpose:'wall',lethal:true,neighborView});
  const [strike]=resumed.references;
  assert.deepEqual([strike.kind,strike.purpose,strike.targetId,strike.bodyId,strike.x,strike.z,strike.phase,
   strike.worldBoundary.effectiveTime,strike.restore.attackId],
  [27,'wall',7,1,animal.x,animal.z,animal.motionPhase,saved.elapsed,Number(animal.attackId.slice('attack-'.length))]);
  assert.deepEqual(facts(resumed.events),facts(events).slice(phase==='collapsing'?1:2));
 }
});

function damagedPalisadeEnclosure(bearing,gateHp=120){
 const state=deserialize(preNight),[center]=state.structures;
 for(const wall of state.structures.filter(item=>item.kind==='wall'&&!item.gate)){
  assert(hitStructure(wall,wall.hp-60,state.elapsed,state));
  assert.equal(wall.status,'intact');
 }
 const gate=state.structures.find(item=>item.gate);
 if(gate.hp!==gateHp)assert(hitStructure(gate,gate.hp-gateHp,state.elapsed,state));
 assert.equal(gate.status,'intact');
 const radians=bearing*Math.PI/180,view={...initialContinueView,
  eye:{x:center.x+20*Math.cos(radians),z:center.z+20*Math.sin(radians)}};
 return {disk:serialize(state),view,center};
}

test('damaged standing Palisades preserve a direct center attack in Great River',async()=>{
 const {disk,view,center}=damagedPalisadeEnclosure(185);
 const {events,references}=await play(disk,{purpose:'center',view});
 assert.deepEqual(events.filter(event=>event.type==='StructureHit')
  .map(event=>[event.targetId,event.structureHit.hp]),[[center.id,580],[center.id,560]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,0);
 assert.deepEqual(references.map(ref=>[ref.kind,ref.purpose,ref.targetId,ref.bodyId]),
  [[26,'center',2,1],[27,'center',2,1],[26,'center',2,1],[27,'center',2,1],[26,'retreat',null,1]]);
});

for(const hp of [120,80])test(`Great River retries the attack on a ${hp} HP gate from a continuously clear service point`,async()=>{
 const {disk,view}=damagedPalisadeEnclosure(85,hp);
 const {events,references}=await play(disk,{view,targetHp:hp-40});
 assert.deepEqual(events.filter(event=>event.type==='StructureHit')
  .map(event=>[event.targetId,event.structureHit.hp]),[['structure-5',hp-20],['structure-5',hp-40]]);
 assert.equal(events.filter(event=>event.type==='StructureRuined').length,0);
 assert.deepEqual(references.map(ref=>[ref.kind,ref.purpose,ref.targetId,ref.bodyId]),
  [[26,'gate',5,1],[27,'gate',5,1],[26,'gate',5,1],[27,'gate',5,1],[26,'retreat',null,1]]);
 const [approach,strike]=references;
 assert.equal(strike.routeTicket,approach.worldBoundary.ticket);
 const gate=deserialize(disk).structures.find(s=>s.gate);
 for(const hit of references.filter(ref=>ref.kind===27)){
  assert.deepEqual([hit.targetX,hit.targetZ],[gate.x,gate.z]);
  // Any clear contact on the wall's service circle is legal.
  assert(Math.abs(Math.hypot(hit.x-gate.x,hit.z-gate.z)-(hit.radius+1.2))<.00002);
 }
});

test('Great River retains Retreat through the terminal Palisade gate ruin and reload',async()=>{
 const {disk,view}=damagedPalisadeEnclosure(85,60);
 const facts=events=>events.filter(event=>event.type==='StructureHit'||event.type==='StructureRuined')
  .map(event=>[event.type,event.targetId,event.structureHit?.hp??null]);
 const live=await play(disk,{view,lethal:true,savePhases:true});
 assert.deepEqual(facts(live.events),[['StructureHit','structure-5',40],['StructureHit','structure-5',20],['StructureRuined','structure-5',null]]);
 for(const phase of ['collapsing','ruined']){
  const checkpoint=live.saves.get(phase);
  assert(checkpoint,`Expected a saved retreat with the gate ${phase}`);
  const saved=deserialize(checkpoint),animal=saved.raid.animals[0];
  const resumed=await play(checkpoint,{view,lethal:true}),[retreat]=resumed.references;
  assert.deepEqual([retreat.kind,retreat.purpose,retreat.bodyId,retreat.x,retreat.z,retreat.phase,retreat.worldBoundary.effectiveTime],
   [26,'retreat',1,animal.x,animal.z,animal.motionPhase,saved.elapsed]);
  assert.deepEqual(facts(resumed.events),facts(live.events).slice(phase==='collapsing'?2:3));
 }
});

test('Great River keeps the next fixed-wall approach through an early Palisade gate ruin and reload',async()=>{
 const {disk,view}=damagedPalisadeEnclosure(85,40);
 const facts=events=>events.filter(event=>['StructureHit','StructureRuined'].includes(event.type))
   .map(event=>[event.type,event.targetId,event.structureHit?.hp??null]);
 const neighbors=['structure-6','structure-16'];
 async function run(source,capture){
  const {initial}=prepareSavedWorkerCheckpoint(source,catalog,{normalizeForStart:true});
  const state=deserialize(initial.snapshot),authority=await nativeProductionAuthority(state,{
   ...initial,drawFarmGate:true,drawCropCohort:true,onCommit(record,data){record.commit=data;},
  });
  const events=[],saves=new Map();
  try{
   await authority.command({kind:'setNavigationView',view});
   if(state.raid)await untilProduction(authority,()=>authority.records.some(record=>record.committed&&record.acquiredReference),{publish:false});
   for(let turn=0;turn<520&&!events.some(e=>e.type==='RaidEnded');turn++){
    let completed=false;
    const advance=Promise.resolve(authority.command({kind:'advance',seconds:.1,steps:capture?2:16,nightFastForward:true}))
      .finally(()=>{completed=true;});
    advance.catch(()=>{});
    await untilProduction(authority,()=>completed,{publish:false});
    const result=await advance;
    assert.equal(result.rejection,undefined);
    events.push(...result.events);
    if(!capture)continue;
    const snapshot=JSON.parse(result.snapshot),animal=snapshot.raid?.animals[0];
    const gate=snapshot.structures.find(wall=>wall.gate);
    if(animal?.status!=='walking'||!neighbors.includes(animal.targetId)||saves.has(gate.status))continue;
    const checkpoint=authority.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const saved=prepareWorkerCheckpoint(checkpoint,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:1});
    if(saved.saved&&saved.state.workerNativeAuthorityCheckpoint?.workerLifecycle===1)saves.set(gate.status,serialize(saved.state));
   }
   assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
   assert.deepEqual(authority.faults,[]);
   const records=authority.records.filter(record=>record.committed);
   let presented=false;
   const draws=Promise.all(records.map(record=>record.packet.presented)).finally(()=>{presented=true;});
   draws.catch(()=>{});
   await untilProduction(authority,()=>presented,{publish:false});
   assert((await draws).every(draw=>draw.type==='presented'));
   return {events,records,saves};
  }finally{await authority.close();}
 }
 const live=await run(disk,true);
 const next=facts(live.events)[2]?.[1];
 assert(neighbors.includes(next));
 const wallId=Number(next.slice('structure-'.length));
 const expected=[['StructureHit','structure-5',20],['StructureRuined','structure-5',null],
   ['StructureHit',next,40],['StructureRuined',next,null]];
 assert.deepEqual(facts(live.events),expected);
 const approach=live.records.find(row=>row.acquiredReference?.kind===26&&row.acquiredReference.targetId===wallId).cropBinding;
 const removed=live.records.find(row=>row.commit?.nativeBarrierAdditionBinding?.reference.version===12).commit.nativeBarrierAdditionBinding;
 assert.deepEqual(removed.reference.approach,approach);
 assert.deepEqual(removed.nativeIds,[1,2,3]);
 assert(approach.reference.endTime>removed.reference.collapse.end);
 for(const phase of ['collapsing','ruined']){
  const checkpoint=live.saves.get(phase);
  assert(checkpoint,`Expected a saved fixed-wall approach with the gate ${phase}`);
  const saved=deserialize(checkpoint),animal=saved.raid.animals[0];
  const resumed=await run(checkpoint,false),route=resumed.records.find(row=>row.acquiredReference).acquiredReference;
  assert.deepEqual([route.kind,route.purpose,route.targetId,route.bodyId,route.x,route.z,route.phase,route.worldBoundary.effectiveTime],
   [26,'wall',wallId,1,animal.x,animal.z,animal.motionPhase,saved.elapsed]);
  assert.deepEqual(facts(resumed.events),expected.slice(phase==='collapsing'?1:2));
 }
});
});
