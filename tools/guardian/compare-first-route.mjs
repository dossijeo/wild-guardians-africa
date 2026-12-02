import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {matchesRaidAdmission,raidAdmissionTiming} from './first-strike-witness.mjs';

const [control,resumed]=process.argv.slice(2);
if(!control||!resumed)throw Error('Usage: node compare-first-route.mjs <gate.json> <gate-resume.json>');
function readPhases(route){
 if(route.phases===undefined)return undefined;
 const prepared=route.draw.ref.worldBoundary;
 const mark=(kind,stage)=>{
  const rows=route.phases.filter(row=>row.kind===kind&&row.stage===stage&&
   ['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(key=>row.boundary?.[key]===prepared[key]));
  assert.ok(rows.length===1&&Number.isFinite(rows[0].at),`Expected one Route26 phase: ${stage}`);
  return rows[0];
 };
 const surface=['surface-entry','publication-ready','participants-ready','packet-ready'].map(stage=>mark('route-surface',stage));
 const fence=['opportunity-request','opportunity-ready','quiescence-ack'].map(stage=>mark('route-fence',stage));
  const wallMs=(from,to)=>{
  assert.ok(to.at>=from.at,`Out-of-order Route26 phase: ${to.stage}`);
  return to.at-from.at;
  };
  let packet;
  if(route.phases.some(row=>row.kind==='route-packet-stage')){
   const marks=['tickets-ready','previous-frame-settled','scene-recorded','packet-await'].map(stage=>mark('route-packet-stage',stage));
   assert.ok(Number.isSafeInteger(surface[2].sequence)&&surface[2].sequence>=0&&
    marks.every(row=>row.sequence===surface[2].sequence)&&surface[2].sequence===surface[3].sequence,
    'Route26 packet changed its retained publication');
   const ends=[...marks,surface[3]],starts=[surface[2],...marks];
   const names=['pipelineTickets','previousFrame','recordScene','encodeAndEnqueue','packetReceiptWait'];
   packet={marks,wallMs:Object.fromEntries(names.map((name,i)=>[name,wallMs(starts[i],ends[i])]))};
  }
  return {surface,fence,...(packet?{packet}:{}),wallMs:{publication:wallMs(surface[0],surface[1]),
  participants:wallMs(surface[1],surface[2]),packet:wallMs(surface[2],surface[3]),
  readyHandoff:wallMs(surface[3],fence[0]),opportunity:wallMs(fence[0],fence[1]),quiescence:wallMs(fence[1],fence[2])}};
}
function readStepFlow(notes,route){
 const sends=notes.filter(n=>n.kind==='step-requested');
 if(!sends.length)return undefined;
 const committed=route.stages.find(n=>matchesRaidAdmission(route.draw,n,26));
 const matchesPrepared=n=>n.actorId===committed.actorId&&n.requestSequence===committed.requestSequence&&
  ['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(key=>n.boundary?.[key]===committed.preparedBoundary[key]);
 const ready=route.stages.findLast(n=>n.stage==='ready'&&n.at<=committed.at&&matchesPrepared(n));
 const prepare=route.stages.findLast(n=>n.stage==='prepare'&&n.at<=ready.at&&matchesPrepared(n));
 const inWindow=(n,from,to)=>n.at>from.at&&n.at<=to.at;
 const sessions=new Set(notes.filter(n=>n.kind==='advance-dispatch'&&inWindow(n,prepare,committed)).map(n=>n.session));
 assert.equal(sessions.size,1,'Expected one Hosted session for the timed Route26');
 const [session]=sessions,byId=new Map(sends.map(n=>[n.id,n]));
 assert.equal(byId.size,sends.length,'Duplicate QA step ID');
 const received=notes.filter(n=>n.kind==='step-received'&&n.session===session);
 assert.equal(new Set(received.map(n=>n.id)).size,received.length,'Duplicate Hosted step receipt');
 const native=notes.filter(n=>n.kind==='advance-dispatch'&&n.session===session),bySequence=new Map(native.map(n=>[n.sequence,n]));
 assert.equal(bySequence.size,native.length,'Duplicate native advance sequence');
 const captured=notes.filter(n=>n.kind==='step-captured'&&n.session===session);
 const resultRows=notes.filter(n=>n.kind==='advance-result'&&n.session===session);
 // Measure only after the authority emitted a result. This is not proof
 // that Hosted had already processed it or that its queue was dispatchable.
 const posts=native.toSorted((a,b)=>a.at-b.at);
 let longestBetweenAdvances=null,longestGap=null;
 for(const result of resultRows.filter(n=>inWindow(n,prepare,committed))){
  const next=posts.find(n=>n.sequence>result.sequence&&n.at>=result.at);
  const end=Math.min(next?.at??Infinity,committed.at),wallMs=end-result.at;
  if(wallMs<=(longestBetweenAdvances?.wallMs??0))continue;
  longestGap={result,end};
  longestBetweenAdvances={afterSequence:result.sequence,wallMs,endedBy:end===next?.at?'dispatch':'admission-result',
   stepsCaptured:captured.filter(n=>n.at>result.at&&n.at<=end).reduce((sum,n)=>sum+n.steps,0)};
 }
 const window=(from,to)=>{
  const arrivals=received.filter(n=>inWindow(n,from,to));
  assert.ok(arrivals.every(n=>byId.has(n.id)),'Hosted receipt without a QA step request');
  const rows=kind=>notes.filter(n=>n.kind===kind&&n.session===session&&inWindow(n,from,to));
  const results=rows('advance-result');
  assert.ok(results.every(n=>bySequence.has(n.sequence)),'Authority result without Hosted dispatch');
  const sumSteps=items=>items.reduce((sum,n)=>sum+n.steps,0);
  return {requested:sends.filter(n=>inWindow(n,from,to)).length,received:arrivals.length,
   captured:sumSteps(rows('step-captured')),dispatched:sumSteps(rows('advance-dispatch')),
   results:results.length,wallMs:to.at-from.at};
 };
 const runtimeStates=notes.filter(n=>n.kind==='runtime-dispatch-state'&&n.session===session);
 let decisionTrace;
 if(runtimeStates.length){
  const fences=notes.filter(n=>n.kind==='host-dispatch-guard'&&n.session===session);
  const pressure=notes.filter(n=>n.kind==='visual-pressure'&&n.session===session).toSorted((a,b)=>a.at-b.at);
  const receipts=notes.filter(n=>n.kind==='runtime-result-received'&&n.session===session&&n.command==='advance');
  const summarize=(from,to)=>{
   const counts=Object.create(null),guards=Object.create(null);
   for(const n of runtimeStates.filter(n=>inWindow(n,from,to)&&n.queuedSteps>0)){
    const key=`${n.reason}:${n.head??'-'}:${n.active??'-'}`;
    counts[key]=(counts[key]??0)+1;
   }
   for(const n of fences.filter(n=>inWindow(n,from,to)&&n.reason!=='eligible')){
    const key=`${n.reason}:${n.command}`;guards[key]=(guards[key]??0)+1;
   }
   return {queuedStateTransitions:counts,guardTransitions:guards,...(pressure.length?{
    visualPressure:{lastObservedAtStart:pressure.findLast(n=>n.at<=from.at)??null,
     changes:pressure.filter(n=>inWindow(n,from,to))},
   }:{})};
  };
  const hostedReceipt=longestGap&&receipts.find(n=>n.sequence===longestGap.result.sequence);
  const checkpointRows=notes.filter(n=>n.kind==='checkpoint-flow'&&n.session===session);
  // A shorter hold can avoid pressure entirely. Audit adoption order for
  // every observed checkpoint, not only those that blocked the sender.
  const checkpointStages=['surface-receipt','surface-commit','surface-ack','host-ack'];
  const lifecycles=new Map();
  for(const n of checkpointRows){
   if(!checkpointStages.includes(n.stage))continue;
   if(!lifecycles.has(n.sequence))lifecycles.set(n.sequence,new Map());
   const stages=lifecycles.get(n.sequence);
   assert.ok(!stages.has(n.stage),`Duplicate checkpoint stage ${n.sequence}: ${n.stage}`);
   stages.set(n.stage,n.at);
  }
  for(const [sequence,stages] of lifecycles){
   let previous=-Infinity;
   for(const stage of checkpointStages){
    if(!stages.has(stage))continue; // A trace can stop before the ACK arrives.
    const at=stages.get(stage);
    assert.ok(Number.isFinite(at)&&at>=previous,`Out-of-order checkpoint ${sequence}: ${stage}`);
    previous=at;
   }
  }
  const checkpointFlow=checkpointRows.length?pressure.filter(n=>n.reason==='candidate-pressure'&&inWindow(n,prepare,committed)).map(block=>{
   const stages=checkpointRows.filter(n=>n.sequence===block.candidateSequence&&!n.stage.startsWith('hold-')).toSorted((a,b)=>a.at-b.at);
   const receipt=stages.find(n=>n.stage==='surface-receipt');
   // Holds name the last adopted sequence, not necessarily the candidate.
   const holds=checkpointRows.filter(n=>n.stage.startsWith('hold-')).toSorted((a,b)=>a.at-b.at);
   // Pressure can start while the candidate is still in the sender's queue.
   const from=Math.min(receipt?.at??block.at,block.at);
   const end=stages.find(n=>n.stage==='host-ack')?.at??Math.max(committed.at,receipt?.at??block.at);
   return {candidateSequence:block.candidateSequence,blockedAt:block.at,stages,
    holdAtStart:holds.findLast(n=>n.at<=from)??null,holdChanges:holds.filter(n=>n.at>from&&n.at<=end)};
  }):undefined;
  decisionTrace={prepareToReady:summarize(prepare,ready),readyToResult:summarize(ready,committed),
   checkpointFlow,
   longestGap:longestGap?{
    resultToHostedMs:hostedReceipt?hostedReceipt.at-longestGap.result.at:null,
    ...summarize(longestGap.result,{at:longestGap.end}),
   }:null};
 }
 // Separate counts at each boundary: a step can cross a window or belong to a batch.
 return {session,prepareToReady:window(prepare,ready),readyToResult:window(ready,committed),longestBetweenAdvances,...(decisionTrace?{decisionTrace}:{})};
}
function read(path,mode){
 const raw=readFileSync(path),r=JSON.parse(raw),route=r.firstRoute;
 assert.ok(r.ok&&r.mode===mode&&route&&r.adapter?.vendor==='nvidia',`Incomplete Route26 audit: ${path}`);
 const ref=route.draw.ref,drain=mode==='gate'?r.gate?.drained:r.gate?.continue?.drained;
 assert.equal(ref.purpose,'center');
 assert.ok(drain?.gateEpochs.includes(ref.worldBoundary.authorityEpoch),'The Route26 Draw cohort did not drain');
 const timing=raidAdmissionTiming(route,26);
 assert.ok(drain.maxElapsed>=timing.firstDraw,'The drain does not cover the first Route26 frame');
 return {mode,revision:r.revision,fixtureSha256:r.fixtureSha256,rawSha256:createHash('sha256').update(raw).digest('hex'),clockSource:r.clockSource??'page-polling',
  adapter:{vendor:r.adapter.vendor,architecture:r.adapter.architecture},routeFenceDelayMs:r.routeFenceDelayMs??500,
  source:{actor:ref.actorId,body:ref.bodyId,target:ref.targetId,center:ref.centerId,x:ref.x,z:ref.z,targetX:ref.targetX,targetZ:ref.targetZ},
  prepared:{start:ref.worldBoundary.effectiveTime,end:ref.endTime,duration:ref.endTime-ref.worldBoundary.effectiveTime},
  timing,stages:route.stages,phases:readPhases(route),stepFlow:readStepFlow(r.notes??[],route),drain,errors:r.errors};
}
const a=read(control,'gate'),b=read(resumed,'gate-resume');
for(const field of ['revision','fixtureSha256','adapter','source','clockSource','routeFenceDelayMs'])assert.deepEqual(a[field],b[field],field);
const delta=Object.fromEntries(Object.keys(a.timing).map(k=>[k,b.timing[k]-a.timing[k]]));
for(const k of ['start','end','duration'])delta[`prepared${k[0].toUpperCase()}${k.slice(1)}`]=b.prepared[k]-a.prepared[k];
assert.equal(!!a.phases,!!b.phases,'Both runs must use the same phase instrumentation');
assert.equal(!!a.phases?.packet,!!b.phases?.packet,'Both runs must use the same packet instrumentation');
assert.equal(!!a.stepFlow,!!b.stepFlow,'Both runs must use the same clock instrumentation');
assert.equal(!!a.stepFlow?.decisionTrace,!!b.stepFlow?.decisionTrace,'Both runs must use the same dispatch instrumentation');
const phaseWallMsDelta=a.phases&&Object.fromEntries(Object.keys(a.phases.wallMs).map(k=>[k,b.phases.wallMs[k]-a.phases.wallMs[k]]));
console.log(JSON.stringify({scope:'First center Route26; not a full raid or cadence test',resumedMinusControl:delta,phaseWallMsDelta,cases:[a,b]},null,2));
