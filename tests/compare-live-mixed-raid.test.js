import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const script=fileURLToPath(new URL('../tools/guardian/compare-live-mixed-raid.mjs',import.meta.url));
const workerPose={x:11,z:4,yaw:1,walkPhase:2,runPhase:3,carryPhase:0,runRemaining:7};
const animalPose={x:13,z:8,yaw:2,phase:1,targetId:'structure-2'};
const checkpoint=JSON.stringify({elapsed:10,workerNativeAuthorityCheckpoint:{raidFlight:{version:1,at:10,actorId:21,animalId:28,
 spawnSequence:6,homePath:[{x:8,z:4}],gate:{id:'structure-7',opening:1},workerPose,animalPose}}});
const fixtureSha256=createHash('sha256').update(checkpoint).digest('hex');

function capture(reload){
 const cut=10,epoch=reload?'reload/1':'live/1';
 const draw=[[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']].map(([kind,purpose],i)=>{
  const at=i?cut+i:reload?cut:cut-.5;
  const prepared=at-.25,end=i?at+.5:11;
  return {ref:{kind,purpose,actorId:28,bodyId:reload?3:2,targetId:purpose==='center'?2:null,
   worldBoundary:{authorityEpoch:epoch,effectiveTime:prepared},endTime:end-.25},
   executionEpoch:at,elapsed:at,relativeTime:0};
 });
 const drained={kind:'draw-drained',gateEpochs:[epoch],maxSequence:500,maxElapsed:25};
 const events=[{type:'AnimalLogicalHit',attackId:'attack-1',simulationTime:12},{type:'AnimalLogicalHit',attackId:'attack-2',simulationTime:14},
  {type:'RaidEnded',simulationTime:20}];
 return {ok:true,revision:'same',fixtureSha256,adapter:{vendor:'nvidia',architecture:'turing'},notes:[],
  raid:{hp:560,ledgerUnchanged:true,draw,events,absence:{actorId:28,elapsed:20,sequence:497}},
  ...(reload?{ordinaryMixedBoot:{startup:{clock:{committedThrough:cut,authorityEpoch:epoch},at:100,
    home:{nativeHome:{actorId:21,sourceRequest:{raidSpawnSequence:6,pose:{...workerPose}}},executionEpoch:cut,relativeTime:0},
    animal:{nativeAnimalCrop:{...animalPose,...draw[0].ref},executionEpoch:cut,relativeTime:0}},
   advanced:{elapsed:10.05,at:105},drained}}:{liveMixedCut:{elapsed:cut,fixtureSha256,animal:draw[0],drained}})};
}

for(const [name,change,field,error] of [
 ['compares only the shared suffix',()=>{},null,null],
 ['separates impact timing from consequences',r=>{r.raid.events[0].simulationTime+=.05;},'sameEventTimes',null],
 ['rejects an unrelated checkpoint',r=>{r.fixtureSha256='b'.repeat(64);},null,/did not use the checkpoint/],
 ['rejects an early advance',r=>{r.notes.push({kind:'advance-result',at:99});},null,/before drawing/],
 ['rejects a nonzero origin',r=>{r.ordinaryMixedBoot.startup.animal.relativeTime=.05;},null,/0\.05 !== 0/],
 ['rejects a shifted animal origin',r=>{r.ordinaryMixedBoot.startup.animal.nativeAnimalCrop.x+=.05;},null,/Route26 origin differs from disk/],
 ['rejects a changed worker phase',r=>{r.ordinaryMixedBoot.startup.home.nativeHome.sourceRequest.pose.runPhase++;},null,/Home18 origin differs from disk/],
 ['rejects changed checkpoint bytes',()=>{},null,/Checkpoint bytes differ/],
 ['requires the drain to cover absence',r=>{r.ordinaryMixedBoot.drained.maxSequence=496;},null,/does not cover/],
 ['rejects unmatched terminal gate policies',r=>{
  r.raid.gateOpening=0;r.raid.terminalGate={opening:0,elapsed:21,submission:{kind:'gate-submitted',receipt:{
   worldBoundary:{authorityEpoch:'reload/1'},gateIds:[7],sequence:498,elapsed:20}}};
 },null,/Different terminal observation policies/],
])test(`continuous and restored raid: ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-live-mixed-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const live=join(dir,'live.json'),reload=join(dir,'reload.json'),save=join(dir,'cut.save.json'),restored=capture(true);change(restored);
 writeFileSync(live,JSON.stringify(capture(false)));writeFileSync(reload,JSON.stringify(restored));
 writeFileSync(save,checkpoint+(name==='rejects changed checkpoint bytes'?'\n':''));
 const result=spawnSync(process.execPath,[script,live,reload,save],{encoding:'utf8'});
 assert.equal(result.status,field||error?1:0,result.stderr);
 if(error){assert.match(result.stderr,error);return;}
 const receipt=JSON.parse(result.stdout);
 assert.ok(receipt.sameOutcome&&receipt.sameEvents&&receipt.sameDrawStages&&receipt.sameDrawTimes);
 assert.equal(receipt.verifiedSavedOrigins,true);
 assert.equal(receipt.sameEventTimes,!field);
 assert.deepEqual(receipt.remainingApproach,{live:1,reload:1,reloadMinusLive:0});
 assert.equal(receipt.firstTimingDifference.acquisition,null);
 assert.equal(receipt.firstTimingDifference.event?.index,field?0:undefined);
});
