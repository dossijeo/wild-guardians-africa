import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/guardian/compare-restored-mixed-raid.mjs',import.meta.url));
function capture(policy){
 const worldBoundary={authorityEpoch:policy,effectiveTime:10};
 const rows=[{nativeHome:{bodyId:1},elapsed:10},{nativeAnimalCrop:{bodyId:2},elapsed:10},
  {nativeGate:{worldBoundary},elapsed:10}];
 const before={elapsed:10,opening:.4,pose:[2,4],clock:{rate:1},rows};
 const paused={...before,clock:{rate:1,paused:true}};
 return {ok:true,revision:'same',fixtureSha256:'fixture',adapter:{vendor:'nvidia',architecture:'turing'},
  notes:[10,10.05,10.1,...(policy==='pause'?[10.1]:[]),21,22].map(elapsed=>({kind:'advance-result',elapsed})),
  mixedOpening:{motor:{start:9.76,end:10.36},before,resumed:{...before,elapsed:10.05},
   paused:policy==='pause'?paused:null,held:policy==='pause'?[paused,paused]:[],
   drained:{kind:'draw-drained',gateEpochs:[policy],maxElapsed:22,maxSequence:200}},
  mixedFinish:{policy,hp:560,workers:[],crops:[],ledgerUnchanged:true,absence:{actorId:28,elapsed:21,sequence:199},
   events:[{id:'event-22',type:'RaidEnded',simulationTime:21}],
   draws:[{ref:{kind:26,purpose:'retreat',actorId:28,bodyId:2,worldBoundary,endTime:21},executionEpoch:11,elapsed:11}]}};
}

for(const [name,change,key,error] of [
 ['same evidence',()=>{},null,null],
 ['different cut',p=>{p.mixedOpening.resumed.opening=.6;},'sameCut',null],
 ['event drift',p=>{p.mixedFinish.events[0].simulationTime-=.05;},'sameEventTimes',null],
 ['Draw drift',p=>{p.mixedFinish.draws[0].executionEpoch-=.05;},'sameDrawTimes',null],
 ['truncated advance trace',p=>{p.notes=p.notes.slice(0,3);},null,/ends before RaidEnded/],
 ['no terminal Draw',p=>{p.mixedOpening.drained.maxSequence=198;},null,/does not cover/],
 ['different save',p=>{p.fixtureSha256='other';},null,/fixtureSha256/],
])test(`restored mixed raid comparison: ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-mixed-compare-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),paused=join(dir,'pause.json'),p=capture('pause');change(p);
 writeFileSync(control,JSON.stringify(capture('control')));writeFileSync(paused,JSON.stringify(p));
 const run=spawnSync(process.execPath,[script,control,paused],{encoding:'utf8'});
 assert.equal(run.status,key||error?1:0,run.stderr);
 if(error){assert.match(run.stderr,error);return;}
 const result=JSON.parse(run.stdout);
 assert.equal(result.sameOutcome,true);
 if(key)assert.equal(result[key],false);
 else assert.ok(result.sameCut&&result.sameEventTimes&&result.sameDrawTimes);
 assert.deepEqual(result.advanceCuts,{control:2,pause:2,firstDifference:null});
});

test('reports differing consumed cuts without inferring different requested inputs',t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-mixed-cuts-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),paused=join(dir,'pause.json'),p=capture('pause');
 p.notes.splice(4,0,{kind:'advance-result',elapsed:10.2});
 writeFileSync(control,JSON.stringify(capture('control')));writeFileSync(paused,JSON.stringify(p));
 const run=spawnSync(process.execPath,[script,control,paused],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);
 assert.deepEqual(JSON.parse(run.stdout).advanceCuts,{control:2,pause:3,firstDifference:{index:1,control:21,pause:10.2}});
});

test('compares distinct control receipts without weakening the default pause contrast',t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-mixed-repeat-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const a=join(dir,'a.json'),b=join(dir,'b.json'),p=capture('control');
 writeFileSync(a,JSON.stringify(p));writeFileSync(b,JSON.stringify(p));
 const run=(...args)=>spawnSync(process.execPath,[script,a,b,...args],{encoding:'utf8'});
 assert.match(run('--repeat-control').stderr,/same receipt/);
 p.mixedOpening.drained.maxSequence++;
 writeFileSync(b,JSON.stringify(p));
 assert.match(run().stderr,/Incomplete mixed raid/);
 const result=run('--repeat-control');
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(JSON.parse(result.stdout).advanceCuts,{control:2,repeatControl:2,firstDifference:null});
});

for(const injectDelay of [false,true])test(`checks the Strike27 fence delay witness (${injectDelay?'held':'unheld'})`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-mixed-strike-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const a=join(dir,'control.json'),b=join(dir,'pause.json');
 function traced(policy){
  const r=capture(policy),f=r.mixedFinish;
  const boundary={version:1,authorityEpoch:policy,nativeSession:1,ticket:1,effectiveTime:10};
  const draw={ref:{kind:27,purpose:'center',actorId:28,bodyId:2,requestSequence:3,worldBoundary:boundary,endTime:11},executionEpoch:10.5,elapsed:10.5};
  const stage=(name,at,elapsed,extra={})=>({stage:name,at,elapsed,actorId:'animal-28',requestSequence:3,...extra});
  f.draws.unshift(draw);
  f.strikeFenceDelayMs=injectDelay?500:0;
  f.firstStrike={draw,stages:[stage('dispatch',0,10),stage('prepare',1,10,{boundary}),stage('ready',21,10.25,{boundary}),
   stage('admission-result',611,10.5,{preparedBoundary:boundary,boundary:{...boundary,ticket:2,effectiveTime:10.5},status:'committed'})],
   fence:[['opportunity-request',22,10.25],['opportunity-ready',30,10.25],['quiescence-ack',610,10.5]]
    .map(([stage,at,elapsed])=>({stage,at,elapsed,boundary})),
   timing:{dispatch:10,prepared:10,ready:10.25,acquired:10.5,firstDraw:10.5,prepareToReadySeconds:.25,readyToAcquiredSeconds:.25,
    prepareToReadyMs:20,readyToResultMs:590}};
  if(injectDelay)r.notes.push({kind:'mutation-drained-held',boundary,holdId:1,at:50},{kind:'mutation-ack',boundary,holdId:1,at:550});
  return r;
 }
 const p=traced('pause');
 writeFileSync(a,JSON.stringify(traced('control')));writeFileSync(b,JSON.stringify(p));
 const compare=()=>spawnSync(process.execPath,[script,a,b],{encoding:'utf8'});
 const valid=compare();assert.equal(valid.status,0,valid.stderr);
 const receipt=JSON.parse(valid.stdout);
 const timing=receipt.cases[1].firstStrike;
 assert.equal(timing.injectedFenceMs,injectDelay?500:0);
 assert.deepEqual(timing.fenceElapsed,{request:10.25,ready:10.25,ack:10.5});
 assert.equal(timing.readyHandoffMs+timing.opportunityMs+timing.quiescenceMs+timing.ackToResultMs,timing.timing.readyToResultMs);
 assert.equal(receipt.firstStrikeOtherMinusControl.readyToAcquiredSeconds,0);
 const request=p.mixedFinish.firstStrike.fence[0];
 request.at=20;writeFileSync(b,JSON.stringify(p));
 assert.match(compare().stderr,/outside READY/);
 request.at=22;
 if(injectDelay)p.notes.pop();
 else p.notes.push({kind:'mutation-drained-held',boundary:p.mixedFinish.firstStrike.draw.ref.worldBoundary});
 writeFileSync(b,JSON.stringify(p));
  const invalid=compare();assert.equal(invalid.status,1);assert.match(invalid.stderr,/Strike27 .*QA delay|Strike27 QA delay/);
  function focused(policy){
   const r=traced(policy),{policy:tag,strikeFenceDelayMs,firstStrike}=r.mixedFinish;
   firstStrike.draw.sequence=197;
   firstStrike.draw.relativeTime=0;
   firstStrike.draw.elapsed=10.55;
   firstStrike.timing.firstDraw=10.55;
   r.mixedFirstStrike={policy:tag,strikeFenceDelayMs,...firstStrike};
   delete r.mixedFinish;
   return r;
  }
  const focus=focused('pause');
  writeFileSync(a,JSON.stringify(focused('control')));writeFileSync(b,JSON.stringify(focus));
  assert.match(compare().stderr,/Incomplete mixed raid/);
  const compareFocused=()=>spawnSync(process.execPath,[script,a,b,'--first-strike'],{encoding:'utf8'});
  const focusedResult=compareFocused();assert.equal(focusedResult.status,0,focusedResult.stderr);
  const projection=JSON.parse(focusedResult.stdout);
  assert.equal('sameOutcome' in projection,false);assert.equal(projection.sameDrawTimes,true);
  assert.equal(projection.cases[1].draws[0].relativeTime,0);
  focus.mixedFirstStrike.draw.relativeTime=.05;
  writeFileSync(b,JSON.stringify(focus));assert.match(compareFocused().stderr,/does not cover the first mixed Strike27/);
  focus.mixedFirstStrike.draw.relativeTime=0;
  focus.mixedOpening.drained.maxSequence=196;
  writeFileSync(b,JSON.stringify(focus));assert.match(compareFocused().stderr,/does not cover the first mixed Strike27/);
});
