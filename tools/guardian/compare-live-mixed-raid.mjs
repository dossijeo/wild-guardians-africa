import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from '../../src/world/native-world-boundary.js';
import {firstStrikePipelineTiming,firstStrikePreparation,firstStrikeTiming} from './first-strike-witness.mjs';

const [livePath,reloadPath,checkpointPath]=process.argv.slice(2);
if(!livePath||!reloadPath||!checkpointPath)throw Error('Usage: node compare-live-mixed-raid.mjs <live.json> <reload.json> <captured.save.json>');
const read=path=>{
 const bytes=readFileSync(path),r=JSON.parse(bytes);
 assert.ok(r.ok&&r.adapter?.vendor==='nvidia'&&r.raid,`Incomplete physical raid: ${path}`);
 return {...r,rawSha256:createHash('sha256').update(bytes).digest('hex')};
};
const live=read(livePath),reload=read(reloadPath),cut=live.liveMixedCut,boot=reload.ordinaryMixedBoot;
assert.ok(cut&&boot,'Expected a live capture and ordinary restoration');
assert.equal(live.revision,reload.revision,'Different revisions');
assert.equal(live.adapter.architecture,reload.adapter.architecture,'Different adapters');
assert.match(cut.fixtureSha256,/^[a-f0-9]{64}$/);
assert.equal(cut.fixtureSha256,reload.fixtureSha256,'Reload did not use the checkpoint captured in the live run');
const bytes=readFileSync(checkpointPath);
assert.equal(createHash('sha256').update(bytes).digest('hex'),cut.fixtureSha256,'Checkpoint bytes differ from the captured cut');
const saved=JSON.parse(bytes),flight=saved.workerNativeAuthorityCheckpoint?.raidFlight;
assert.ok(flight?.version===1&&flight.homePath?.length&&flight.gate?.opening===1&&!flight.strike&&!flight.retreat,
 'Expected an acquired flight through a settled open gate');
assert.equal(saved.elapsed,cut.elapsed);assert.equal(flight.at,cut.elapsed);
const {startup,advanced}=boot,origin=cut.animal;
assert.ok(Number.isFinite(cut.elapsed)&&origin.ref.kind===26&&origin.ref.purpose==='center'&&
 origin.executionEpoch<=origin.elapsed&&origin.elapsed<=cut.elapsed,'Live Draw did not cover the captured approach');
assert.equal(startup.clock.committedThrough,cut.elapsed);
assert.equal(startup.animal.nativeAnimalCrop.actorId,origin.ref.actorId);
assert.equal(startup.animal.nativeAnimalCrop.targetId,origin.ref.targetId);
const home=startup.home.nativeHome,animal=startup.animal.nativeAnimalCrop;
assert.equal(home.actorId,flight.actorId);assert.equal(animal.actorId,flight.animalId);
assert.equal(home.sourceRequest?.raidSpawnSequence,flight.spawnSequence);
const pose=(value,keys)=>keys.map(key=>{assert.ok(Number.isFinite(value?.[key]),`Missing saved origin field: ${key}`);return value[key];});
const workerKeys=['x','z','yaw','walkPhase','runPhase','carryPhase','runRemaining'];
const animalKeys=['x','z','yaw','phase'];
assert.deepEqual(pose(home.sourceRequest.pose,workerKeys),pose(flight.workerPose,workerKeys),'Restored Home18 origin differs from disk');
assert.deepEqual(pose(animal,animalKeys),pose(flight.animalPose,animalKeys),'Restored Route26 origin differs from disk');
assert.equal(`structure-${animal.targetId}`,flight.animalPose.targetId);
for(const {executionEpoch,relativeTime} of [startup.home,startup.animal]){
 assert.equal(executionEpoch,cut.elapsed);assert.equal(relativeTime,0);
}
assert.ok(advanced.elapsed>cut.elapsed&&advanced.at>=startup.at&&
 !reload.notes.some(n=>n.kind==='advance-result'&&n.at<startup.at),'Reload advanced before drawing its saved origins');

function project(r,drain){
 const {raid}=r,{draw,absence}=raid,first=draw[0]?.ref,epoch=first?.worldBoundary.authorityEpoch;
 assert.ok(raid.ledgerUnchanged&&typeof epoch==='string'&&first.actorId===origin.ref.actorId&&
  draw.at(-1)?.ref.purpose==='retreat'&&absence?.actorId===first.actorId&&
  Number.isSafeInteger(absence.sequence)&&Number.isFinite(absence.elapsed)&&
  drain?.kind==='draw-drained'&&drain.gateEpochs.includes(epoch)&&drain.maxSequence>=absence.sequence&&
  drain.maxElapsed>=absence.elapsed,'Draw drain does not cover the original animal retirement');
 assert.deepEqual(draw.map(({ref})=>[ref.kind,ref.purpose]),[[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
 if(raid.terminalGate){
  const {submission,elapsed,opening}=raid.terminalGate,receipt=submission?.receipt;
  assert.ok(submission?.kind==='gate-submitted'&&receipt?.worldBoundary.authorityEpoch===epoch&&
   receipt.gateIds.includes(Number(flight.gate.id.split('-').at(-1)))&&receipt.sequence>=absence.sequence&&
   receipt.elapsed>=absence.elapsed&&elapsed>=receipt.elapsed+.6-1e-9&&opening===0&&raid.gateOpening===0&&
   drain.maxSequence>=receipt.sequence&&drain.maxElapsed>=elapsed,'Invalid confirmed terminal gate cut');
 }
 const stages=draw.map(({ref,executionEpoch,elapsed,relativeTime})=>{
  assert.ok(ref.actorId===first.actorId&&ref.bodyId===first.bodyId&&ref.worldBoundary.authorityEpoch===epoch&&
   relativeTime===0&&Number.isFinite(executionEpoch)&&executionEpoch<=elapsed&&elapsed<=absence.elapsed,
  'Unexpected acquired Draw sample');
  return {kind:ref.kind,purpose:ref.purpose,targetId:ref.targetId,executionEpoch,elapsed};
 });
 const events=raid.events.filter(e=>e.type!=='RaidSpawned').map(({type,targetId,attackId,simulationTime})=>{
  assert.ok(Number.isFinite(simulationTime)&&simulationTime>=cut.elapsed,'Unexpected event before the comparison cut');
  return {type,targetId,attackId,simulationTime};
 });
 assert.equal(events.filter(e=>e.type==='AnimalLogicalHit').length,2);
 assert.equal(events.filter(e=>e.type==='RaidEnded').length,1);
 return {rawSha256:r.rawSha256,outcome:{hp:raid.hp,workers:raid.workers,crops:raid.crops,gateOpening:raid.gateOpening},events,stages,absence,drain,
  ...(raid.terminalGate?{terminalGate:raid.terminalGate}:{})};
}

const a=project(live,cut.drained),b=project(reload,boot.drained);
assert.equal(!!a.terminalGate,!!b.terminalGate,'Different terminal observation policies');
assert.notEqual(live.raid.draw[0].ref.worldBoundary.authorityEpoch,startup.clock.authorityEpoch,'Reload must use a new authority');
assert.equal(reload.raid.draw[0].ref.worldBoundary.authorityEpoch,startup.clock.authorityEpoch);
assert.equal(a.stages[0].executionEpoch,origin.executionEpoch);
assert.equal(b.stages[0].executionEpoch,cut.elapsed);
const sameOutcome=equal(a.outcome,b.outcome);
const sameEvents=equal(a.events.map(({simulationTime,...e})=>e),b.events.map(({simulationTime,...e})=>e));
const sameEventTypesAndTargets=equal(a.events.map(({type,targetId})=>[type,targetId]),b.events.map(({type,targetId})=>[type,targetId]));
const sameDrawStages=equal(a.stages.map(({executionEpoch,elapsed,...s})=>s),b.stages.map(({executionEpoch,elapsed,...s})=>s));
const sameEventTimes=sameEvents&&equal(a.events,b.events);
// The first live approach started before the checkpoint by design.
const sameDrawTimes=sameDrawStages&&equal(a.stages.slice(1),b.stages.slice(1))&&a.absence.elapsed===b.absence.elapsed;
function approachRemainingAtCut(r){
 const {ref,executionEpoch}=r.raid.draw[0];
 // Draw keeps the prepared template even when acquisition retimes the route.
 const duration=ref.endTime-ref.worldBoundary.effectiveTime;
 const remaining=executionEpoch-cut.elapsed+duration;
 assert.ok(Number.isFinite(remaining)&&remaining>0,'Comparison cut is outside the acquired approach');
 return remaining;
}
const remainingApproach={live:approachRemainingAtCut(live),reload:approachRemainingAtCut(reload)};
remainingApproach.reloadMinusLive=remainingApproach.reload-remainingApproach.live;

function measureFirstStrike(report,remaining){
 const trace=report.raid.firstStrike,draw=report.raid.draw.find(row=>row.ref.kind===27);
 assert.deepEqual(trace.draw,draw,'Strike27 trace identifies a different Draw submission');
 const boundary=copyNativeWorldBoundary(draw.ref.worldBoundary);
 const timing=firstStrikeTiming({draw,stages:trace.stages});
 const matching=row=>sameNativeWorldBoundary(row.boundary,boundary);
 const stage=name=>trace.fence.find(row=>row.stage===name&&matching(row));
 const request=stage('opportunity-request'),ready=stage('opportunity-ready'),ack=stage('quiescence-ack');
 const hold=report.notes.find(row=>row.kind==='mutation-drained-held'&&matching(row));
 const release=report.notes.find(row=>row.kind==='mutation-ack'&&row.holdId===hold?.holdId&&matching(row));
 assert.ok([request,ready,hold,release,ack].every(row=>Number.isFinite(row?.at))&&
  request.at<=ready.at&&ready.at<=hold.at&&hold.at<=release.at&&release.at<=ack.at,'Missing or out-of-order Strike27 fence');
 const approachProgramEnd=cut.elapsed+remaining;
 const preparation=trace.surface&&firstStrikePreparation({draw,stages:trace.stages,surface:trace.surface});
 if(preparation)assert.deepEqual(preparation.wallMilliseconds,trace.preparationWallMilliseconds,'Strike27 preparation total differs from its stage marks');
 if(trace.pipelines)assert.ok(preparation,'Strike27 pipeline marks require their Surface bounds');
 const pipelines=trace.pipelines&&firstStrikePipelineTiming({draw,surface:preparation.marks,pipelines:trace.pipelines});
 return {
  clock:{approachProgramEnd,dispatch:timing.dispatch,prepared:timing.prepared,ready:timing.ready,acquired:timing.acquired,firstDraw:timing.firstDraw},
  simulationSeconds:{programEndToDispatch:timing.dispatch-approachProgramEnd,dispatchToPrepare:timing.prepared-timing.dispatch,
   prepareToReady:timing.prepareToReadySeconds,readyToAcquire:timing.readyToAcquiredSeconds,acquireToDraw:timing.firstDraw-timing.acquired},
  wallMilliseconds:{prepareToReady:timing.prepareToReadyMs,readyToResult:timing.readyToResultMs,
   drawOpportunity:ready.at-request.at,quiescence:ack.at-ready.at,injectedFence:release.at-hold.at},
  ...(preparation?{preparationWallMilliseconds:preparation.wallMilliseconds}:{}),
  ...(pipelines?{pipelines}:{}),
 };
}
assert.equal(!!live.raid.firstStrike,!!reload.raid.firstStrike,'Different Strike27 trace policies');
let firstStrikeAdmission;
if(live.raid.firstStrike){
 const left=measureFirstStrike(live,remainingApproach.live),right=measureFirstStrike(reload,remainingApproach.reload);
 const differences=(a,b)=>Object.fromEntries(Object.keys(a).map(key=>[key,b[key]-a[key]]));
 assert.equal(!!left.preparationWallMilliseconds,!!right.preparationWallMilliseconds,'Different Strike27 Surface trace policies');
 assert.equal(!!left.pipelines,!!right.pipelines,'Different Strike27 pipeline trace policies');
 firstStrikeAdmission={live:left,reload:right,reloadMinusLive:{clock:differences(left.clock,right.clock),
  simulationSeconds:differences(left.simulationSeconds,right.simulationSeconds),wallMilliseconds:differences(left.wallMilliseconds,right.wallMilliseconds),
  ...(left.preparationWallMilliseconds?{preparationWallMilliseconds:differences(left.preparationWallMilliseconds,right.preparationWallMilliseconds)}:{}),
  ...(left.pipelines?{pipelineWallMilliseconds:differences(left.pipelines.wallMilliseconds,right.pipelines.wallMilliseconds)}:{})}};
}
const firstClockDifference=(rows,next,key,offset=0)=>{
 const index=rows.findIndex((row,i)=>i>=offset&&row[key]!==next[i][key]);
 return index<0?null:{index,live:rows[index][key],reload:next[index][key],reloadMinusLive:next[index][key]-rows[index][key]};
};
const firstTimingDifference={
 acquisition:sameDrawStages?firstClockDifference(a.stages,b.stages,'executionEpoch',1):null,
 submittedFrame:sameDrawStages?firstClockDifference(a.stages,b.stages,'elapsed',1):null,
 event:sameEventTypesAndTargets?firstClockDifference(a.events,b.events,'simulationTime'):null,
};
function gameSequence({raid}){
 const {events,messages,sequence}=raid.allocations;
 const numberOf=(id,prefix)=>{
  assert.ok(typeof id==='string'&&id.startsWith(prefix),`Invalid ${prefix} allocation`);
  const suffix=id.slice(prefix.length),number=Number(suffix);
  assert.ok(Number.isSafeInteger(number)&&number>0&&String(number)===suffix,`Invalid ${prefix} allocation`);
  return number;
 };
 const hits=raid.events.filter(e=>e.type==='AnimalLogicalHit');
 const strikes=raid.draw.filter(row=>row.ref.kind===27);
 const start=numberOf(hits[0].attackId,'attack-'),end=numberOf(raid.events.find(e=>e.type==='RaidEnded').id,'event-');
 assert.ok(Number.isSafeInteger(sequence)&&sequence>end&&strikes.length===hits.length&&end>start,'Invalid raid sequence bounds');
 const rows=hits.map(({attackId,targetId,simulationTime},i)=>{
  const at=strikes[i].executionEpoch;
  assert.ok(at<=simulationTime&&simulationTime<(strikes[i+1]?.executionEpoch??Infinity),'Impact is outside its Strike27 interval');
  return {number:numberOf(attackId,'attack-'),kind:'attack',targetId,at};
 });
 for(const {id,type,simulationTime,attackId,targetId,messageId,structureHit} of events){
  rows.push({number:numberOf(id,'event-'),kind:'event',type,at:simulationTime,
   ...(attackId?{attackId}:{}),...(targetId?{targetId}:{}),...(messageId?{messageId}:{}),...(structureHit?{hp:structureHit.hp}:{})});
 }
 for(const {id,target,category} of messages)rows.push({number:numberOf(id,'message-'),kind:'message',target,category});
 rows.sort((left,right)=>left.number-right.number);
 const gaps=[];
 let next=start;
 for(const row of rows){
  assert.ok(row.number>=next&&row.number<=end,'Duplicate or out-of-range Game allocation');
  if(row.number>next)gaps.push([next,row.number-1]);
  next=row.number+1;
 }
 if(next<=end)gaps.push([next,end]);
 for(const event of [...hits,raid.events.find(e=>e.type==='RaidEnded')]){
  assert(events.some(e=>e.id===event.id&&e.type===event.type&&e.attackId===event.attackId&&
   e.targetId===event.targetId&&e.simulationTime===event.simulationTime),
   'Game allocations do not contain the observed raid fact');
 }
 return {start,end,rows,gaps};
}
assert.equal(!!live.raid.allocations,!!reload.raid.allocations,'Different Game allocation trace policies');
const gameSequences=live.raid.allocations&&{live:gameSequence(live),reload:gameSequence(reload)};
console.log(JSON.stringify({scope:'Continuous authority vs restoration of its captured checkpoint; ordinary Hosted pacing after capture',revision:live.revision,
 liveStartupPacing:cut.startupPacing??'ordinary',terminalObservation:a.terminalGate?'confirmed gate closure':'animal absence observed; gate may still be closing',
 fixtureSha256:cut.fixtureSha256,cutElapsed:cut.elapsed,verifiedSavedOrigins:true,sameOutcome,sameEvents,sameEventTypesAndTargets,sameDrawStages,sameEventTimes,sameDrawTimes,
 remainingApproach,firstTimingDifference,...(firstStrikeAdmission?{firstStrikeAdmission}:{}),...(gameSequences?{gameSequences}:{}),live:a,reload:b},null,2));
if(!(sameOutcome&&sameEventTimes&&sameDrawTimes))process.exitCode=1;
