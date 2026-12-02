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
 ['event drift',p=>{p.mixedFinish.events[0].simulationTime+=.05;},'sameEventTimes',null],
 ['Draw drift',p=>{p.mixedFinish.draws[0].executionEpoch-=.05;},'sameDrawTimes',null],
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
});
