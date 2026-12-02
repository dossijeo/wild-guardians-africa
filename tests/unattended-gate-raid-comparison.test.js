import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/guardian/compare-unattended-gate-raid.mjs',import.meta.url));
const common={ok:true,throughRaid:true,revision:'same',fixtureSha256:'same',adapter:{vendor:'nvidia',architecture:'turing'}};
const authorityEpoch='raid/1';
const boundary=effectiveTime=>({authorityEpoch,effectiveTime});
const strike={ref:{kind:27,actorId:8,bodyId:1,worldBoundary:boundary(435),endTime:439},elapsed:435.5,executionEpoch:435};
const retreat={ref:{kind:26,purpose:'retreat',actorId:8,bodyId:1,worldBoundary:boundary(439),endTime:440},elapsed:439,executionEpoch:439};
const drained={kind:'draw-drained',gateEpochs:[authorityEpoch],maxElapsed:441};
const raid={hp:560,crops:['plant-1'],workers:[['worker-1','person-1','home']],gateOpening:0,ledgerUnchanged:true,
 events:[{type:'RaidEnded',simulationTime:440}],draw:[strike,retreat],absence:{actorId:8,elapsed:440}};

for(const [name,overwrite,code,semantic,time,draw] of [
 ['exact match',{},0,true,true,true],
 ['clock mismatch',{events:[{type:'RaidEnded',simulationTime:440.05}]},1,true,false,true],
 ['outcome mismatch',{hp:561},1,false,true,true],
 ['Draw mismatch',{draw:[{...strike,ref:{...strike.ref,bodyId:2}},retreat]},1,true,true,false],
 ['event mismatch',{events:[{type:'RaidSpawned',simulationTime:440}]},1,false,false,true],
 ['first displayed sample differs',{draw:[{...strike,elapsed:436},retreat]},0,true,true,true],
 ['prepared reference differs',{draw:[{...strike,ref:{...strike.ref,worldBoundary:boundary(434)}},retreat]},1,true,true,true],
 ['acquired clock differs',{draw:[{...strike,executionEpoch:435.25},retreat]},1,true,true,true],
])test(`gate raid comparison: ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-gate-compare-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),resumed=join(dir,'resumed.json');
 writeFileSync(control,JSON.stringify({...common,mode:'gate',gate:{drained},raid}));
 writeFileSync(resumed,JSON.stringify({...common,mode:'gate-resume',gate:{continue:{drained}},raid:{...raid,...overwrite}}));
 const result=spawnSync(process.execPath,[script,control,resumed],{encoding:'utf8'});
 assert.equal(result.status,code,result.stderr);
 const comparison=JSON.parse(result.stdout);
 assert.equal(comparison.semanticEqual,semantic);assert.equal(comparison.exactEventTimes,time);
 assert.equal(comparison.drawEqual,draw);
 assert.equal(comparison.boundaryDifference?.index,['prepared reference differs','acquired clock differs'].includes(name)?0:undefined);
});
