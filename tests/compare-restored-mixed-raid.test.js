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
