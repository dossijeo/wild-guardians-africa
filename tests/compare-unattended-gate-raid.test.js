import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/guardian/compare-unattended-gate-raid.mjs',import.meta.url));
function capture(mode){
 const authorityEpoch=mode+'/1';
 const draw=['center','retreat'].map((purpose,i)=>({ref:{kind:26,purpose,actorId:28,bodyId:1,targetId:i?null:2,
  worldBoundary:{authorityEpoch,effectiveTime:i+10},endTime:i+12},elapsed:i+10,executionEpoch:i+10}));
 const drained={kind:'draw-drained',gateEpochs:[authorityEpoch],maxElapsed:14};
 return {ok:true,throughRaid:true,mode,revision:'revision',fixtureSha256:'fixture',adapter:{vendor:'nvidia'},
  gate:mode==='gate'?{drained}:{continue:{drained}},raid:{hp:560,events:[],draw,absence:{actorId:28,elapsed:13}}};
}
for(const [name,change,error] of [
 ['accepts terminal proof',()=>{},null],
 ['rejects a drain before absence',r=>{r.gate.continue.drained.maxElapsed=12;},/drain did not cover the retreat absence/],
 ['rejects a retired drain',r=>{r.gate.continue.drained.gateEpochs=['retired'];},/drain did not cover the raid epoch/],
 ['rejects a different epoch in Draw',r=>{r.raid.draw[0].ref.worldBoundary.authorityEpoch='retired';},/Unexpected Draw authority epoch/],
 ['rejects drawing before acquisition',r=>{r.raid.draw[0].executionEpoch=11;},/precedes acquired clock/],
 ['rejects reversed Draw clocks',r=>{r.raid.draw[0].elapsed=12;},/Out-of-order raid Draw clock/],
])test(`full-raid comparison ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-raid-compare-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),resume=join(dir,'resume.json'),report=capture('gate-resume');
 change(report);
 writeFileSync(control,JSON.stringify(capture('gate')));
 writeFileSync(resume,JSON.stringify(report));
 const result=spawnSync(process.execPath,[script,control,resume],{encoding:'utf8'});
 if(error){assert.equal(result.status,1);assert.match(result.stderr,error);}
 else{assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).drawEqual,true);}
});
