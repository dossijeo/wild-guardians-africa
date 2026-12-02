import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/guardian/compare-first-route.mjs',import.meta.url));
function capture(mode,{wait=1,start=10,targetId=2,fixtureSha256='fixture',maxElapsed=20,packetDelay=0,invalidPhase=false,missingDispatch=false,clockSource,routeFenceDelayMs,lateReceipt=false,earlyAck=false}={}){
 const preparedBoundary={version:1,authorityEpoch:mode,nativeSession:1,ticket:2,effectiveTime:start};
 const acquired=start+wait+.25,boundary={...preparedBoundary,ticket:3,effectiveTime:acquired};
 const row=(stage,elapsed,at,fields={})=>({stage,elapsed,at,actorId:'animal-28',requestSequence:2,...fields});
 const drained={gateEpochs:[mode],maxElapsed};
 const notes=[{kind:'step-requested',id:1,at:10},{kind:'step-received',session:mode,id:1,at:20},
  {kind:'step-captured',session:mode,steps:1,at:25},{kind:'advance-dispatch',session:mode,sequence:6,steps:1,at:30},
  {kind:'advance-result',session:mode,sequence:missingDispatch?7:6,at:1100},
  {kind:'runtime-result-received',session:mode,sequence:6,command:'advance',at:1110},
  {kind:'runtime-dispatch-state',session:mode,reason:'host-guard',head:'steps',queuedSteps:1,at:1111},
  {kind:'host-dispatch-guard',session:mode,command:'advance',reason:'presentation',at:1111},
  {kind:'host-dispatch-guard',session:'retired',command:'advance',reason:'terrain',at:1200},
   ...(earlyAck?[]:[{kind:'visual-pressure',session:mode,reason:'candidate-pressure',candidateSequence:4,at:1105}]),
  {kind:'visual-pressure',session:'retired',reason:'journal-saturation',at:1200},
  {kind:'visual-pressure',session:mode,reason:null,at:1450},
  {kind:'checkpoint-flow',session:mode,stage:'hold-start',sequence:3,at:900},
  {kind:'checkpoint-flow',session:mode,stage:'surface-receipt',sequence:4,at:lateReceipt?1458:950},
  {kind:'checkpoint-flow',session:mode,stage:'hold-release',sequence:3,at:1455},
  {kind:'checkpoint-flow',session:'retired',stage:'host-ack',sequence:4,at:1460},
  {kind:'checkpoint-flow',session:mode,stage:'surface-commit',sequence:4,at:1460},
   {kind:'checkpoint-flow',session:mode,stage:'surface-ack',sequence:4,at:earlyAck?1459:1490},
  {kind:'checkpoint-flow',session:mode,stage:'host-ack',sequence:4,at:1510}];
  return {mode,ok:true,revision:'same',fixtureSha256,clockSource,routeFenceDelayMs,adapter:{vendor:'nvidia',architecture:'turing'},
  notes,
  gate:mode==='gate'?{drained}:{continue:{drained}},firstRoute:{
   draw:{ref:{kind:26,purpose:'center',actorId:28,bodyId:1,targetId,requestSequence:2,worldBoundary:preparedBoundary,endTime:start+40},executionEpoch:acquired,elapsed:acquired},
   stages:[row('dispatch',start,0),row('prepare',start,1,{boundary:preparedBoundary}),row('ready',start+wait,1000,{boundary:preparedBoundary}),
    row('admission-result',acquired,1500,{status:'committed',boundary,preparedBoundary})],
   phases:[['route-surface','surface-entry',5],['route-surface','publication-ready',15],
    ['route-surface','participants-ready',100],['route-surface','packet-ready',900+packetDelay],
    ['route-fence','opportunity-request',1005],['route-fence','opportunity-ready',1105],['route-fence','quiescence-ack',1495]]
    .map(([kind,stage,at])=>({kind,stage,at,boundary:invalidPhase&&stage==='packet-ready'?boundary:preparedBoundary})),
  }};
}

for(const [name,options,error] of [
 ['preserves a hold when pressure precedes receipt',{wait:1.5,start:9.75,packetDelay:30,lateReceipt:true},null],
 ['rejects a different fixture',{fixtureSha256:'other'},/fixtureSha256/],
  ['rejects different clock sources',{clockSource:'hosted-50ms-per-100ms'},/clockSource/],
  ['rejects different Route26 fence delays',{routeFenceDelayMs:0},/routeFenceDelayMs/],
 ['rejects a different route source',{targetId:9},/source/],
 ['rejects a drain from before the witnessed frame',{maxElapsed:10},/drain does not cover/],
 ['rejects a phase from another boundary',{invalidPhase:true},/phase: packet-ready/],
 ['rejects reversed wall-clock marks',{packetDelay:-850},/Out-of-order Route26 phase/],
  ['rejects a result with no matching dispatch',{missingDispatch:true},/result without Hosted dispatch/],
  ['rejects an ACK before adoption even without candidate pressure',{earlyAck:true},/Out-of-order checkpoint 4: surface-ack/],
])test(`Route26 comparison ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-route-compare-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),resumed=join(dir,'resumed.json');
 writeFileSync(control,JSON.stringify(capture('gate')));
 writeFileSync(resumed,JSON.stringify(capture('gate-resume',options)));
 const result=spawnSync(process.execPath,[script,control,resumed],{encoding:'utf8'});
 if(error){assert.equal(result.status,1);assert.match(result.stderr,error);return;}
 assert.equal(result.status,0,result.stderr);
 const {resumedMinusControl,phaseWallMsDelta,cases}=JSON.parse(result.stdout);
 assert.equal(resumedMinusControl.prepareToReadySeconds,.5);
 assert.equal(resumedMinusControl.readyToAcquiredSeconds,0);
 assert.equal(resumedMinusControl.preparedStart,-.25);
 assert.equal(resumedMinusControl.preparedEnd,-.25);
 assert.equal(resumedMinusControl.preparedDuration,0);
 assert.equal(resumedMinusControl.acquired,.25);
 assert.deepEqual(phaseWallMsDelta,{publication:0,participants:0,packet:30,readyHandoff:-30,opportunity:0,quiescence:0});
 const pressure={lastObservedAtStart:null,changes:[
  {kind:'visual-pressure',session:'gate-resume',reason:'candidate-pressure',candidateSequence:4,at:1105},
  {kind:'visual-pressure',session:'gate-resume',reason:null,at:1450}]};
 assert.deepEqual(cases[1].stepFlow,{session:'gate-resume',
  prepareToReady:{requested:1,received:1,captured:1,dispatched:1,results:0,wallMs:999},
  readyToResult:{requested:0,received:0,captured:0,dispatched:0,results:1,wallMs:500},
  longestBetweenAdvances:{afterSequence:6,wallMs:400,endedBy:'admission-result',stepsCaptured:0},
  decisionTrace:{checkpointFlow:[{candidateSequence:4,blockedAt:1105,
    stages:[['surface-receipt',1458],['surface-commit',1460],['surface-ack',1490],['host-ack',1510]]
     .map(([stage,at])=>({kind:'checkpoint-flow',session:'gate-resume',stage,sequence:4,at})),
    holdAtStart:{kind:'checkpoint-flow',session:'gate-resume',stage:'hold-start',sequence:3,at:900},
    holdChanges:[{kind:'checkpoint-flow',session:'gate-resume',stage:'hold-release',sequence:3,at:1455}]}],
   prepareToReady:{queuedStateTransitions:{},guardTransitions:{},visualPressure:{lastObservedAtStart:null,changes:[]}},
   readyToResult:{queuedStateTransitions:{'host-guard:steps:-':1},guardTransitions:{'presentation:advance':1},visualPressure:pressure},
   longestGap:{resultToHostedMs:10,queuedStateTransitions:{'host-guard:steps:-':1},guardTransitions:{'presentation:advance':1},visualPressure:pressure}}});
 });

for(const outcome of ['valid','missing mark','wrong boundary','changed publication','reversed mark','mixed tracing'])test(`Route26 packet breakdown: ${outcome}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-route-packet-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 function withPacket(report,variant){
  if(variant==='mixed tracing')return report;
  const {phases}=report.firstRoute,boundary=report.firstRoute.draw.ref.worldBoundary;
  for(const row of phases)row.sequence=18;
  const marks=[['tickets-ready',200],['previous-frame-settled',300],['scene-recorded',400],['packet-await',500]];
  for(const [stage,at] of marks){
   if(stage==='scene-recorded'&&variant==='missing mark')continue;
   phases.push({kind:'route-packet-stage',stage,at:stage==='packet-await'&&variant==='reversed mark'?350:at,
    boundary:stage==='scene-recorded'&&variant==='wrong boundary'?{...boundary,ticket:9}:boundary,
    sequence:stage==='scene-recorded'&&variant==='changed publication'?19:18});
  }
  return report;
 }
 const control=join(dir,'control.json'),resume=join(dir,'resume.json');
 writeFileSync(control,JSON.stringify(withPacket(capture('gate'),'valid')));
 writeFileSync(resume,JSON.stringify(withPacket(capture('gate-resume'),outcome)));
 const result=spawnSync(process.execPath,[script,control,resume],{encoding:'utf8'});
 if(outcome==='valid'){
  assert.equal(result.status,0,result.stderr);
  const {cases}=JSON.parse(result.stdout),{packet,wallMs}=cases[1].phases;
  assert.deepEqual(packet.wallMs,{pipelineTickets:100,previousFrame:100,recordScene:100,encodeAndEnqueue:100,packetReceiptWait:400});
  assert.equal(Object.values(packet.wallMs).reduce((a,b)=>a+b,0),wallMs.packet);
 }else{
  assert.equal(result.status,1);
  assert.match(result.stderr,{'missing mark':/phase: scene-recorded/,'wrong boundary':/phase: scene-recorded/,
   'changed publication':/changed its retained publication/,'reversed mark':/Out-of-order Route26 phase: packet-await/,
   'mixed tracing':/same packet instrumentation/}[outcome]);
 }
});
