import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/guardian/compare-unattended-gate-raid.mjs',import.meta.url));
const common={ok:true,throughRaid:true,revision:'same',fixtureSha256:'same',adapter:{vendor:'nvidia',architecture:'turing'}};
const strike={ref:{kind:27,actorId:8,worldBoundary:{effectiveTime:435},endTime:439},elapsed:435.5};
const raid={hp:560,crops:['plant-1'],workers:[['worker-1','person-1','home']],gateOpening:0,ledgerUnchanged:true,
 events:[{type:'RaidEnded',simulationTime:440}],draw:[strike],absence:{actorId:8}};

for(const [name,overwrite,code,semantic,time,draw] of [
 ['exact match',{},0,true,true,true],
 ['clock mismatch',{events:[{type:'RaidEnded',simulationTime:440.05}]},1,true,false,true],
 ['outcome mismatch',{hp:561},1,false,true,true],
 ['Draw mismatch',{absence:{actorId:9}},1,true,true,false],
 ['event mismatch',{events:[{type:'RaidSpawned',simulationTime:440}]},1,false,false,true],
 ['first displayed sample differs',{draw:[{...strike,elapsed:436}]},0,true,true,true],
 ['prepared reference differs',{draw:[{...strike,ref:{...strike.ref,worldBoundary:{effectiveTime:434}}}]},1,true,true,true],
 ['acquired clock differs',{draw:[{...strike,executionEpoch:436}]},1,true,true,true],
])test(`gate raid comparison: ${name}`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'wg-gate-compare-'));
 t.after(()=>rmSync(dir,{recursive:true}));
 const control=join(dir,'control.json'),resumed=join(dir,'resumed.json');
 writeFileSync(control,JSON.stringify({...common,mode:'gate',gate:{drained:true},raid}));
 writeFileSync(resumed,JSON.stringify({...common,mode:'gate-resume',gate:{continue:{drained:true}},raid:{...raid,...overwrite}}));
 const result=spawnSync(process.execPath,[script,control,resumed],{encoding:'utf8'});
 assert.equal(result.status,code,result.stderr);
 const comparison=JSON.parse(result.stdout);
 assert.equal(comparison.semanticEqual,semantic);assert.equal(comparison.exactEventTimes,time);
 assert.equal(comparison.drawEqual,draw);
 assert.equal(comparison.boundaryDifference?.index,['prepared reference differs','acquired clock differs'].includes(name)?0:undefined);
});
