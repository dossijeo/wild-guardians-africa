import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';

const [controlPath,resumedPath]=process.argv.slice(2);
if(!controlPath||!resumedPath)throw Error('Usage: node compare-unattended-gate-raid.mjs <gate.json> <gate-resume.json>');
function load(path,mode){
 const raw=readFileSync(path),report=JSON.parse(raw);
 assert.ok(report.ok&&report.throughRaid&&report.raid,`Incomplete raid: ${path}`);
 assert.equal(report.mode,mode);
 assert.equal(report.adapter?.vendor,'nvidia');
 const drain=mode==='gate'?report.gate?.drained:report.gate?.continue?.drained;
 const {draw,absence}=report.raid;
 const retreat=draw.findLast(row=>row.ref.purpose==='retreat');
 assert.ok(retreat&&absence?.actorId===retreat.ref.actorId,'Missing Draw retreat or matching absence');
 assert.ok(drain?.kind==='draw-drained'&&Number.isFinite(drain.maxElapsed)&&Number.isFinite(absence.elapsed)&&
  drain.maxElapsed>=absence.elapsed,'Draw drain did not cover the retreat absence');
 const epoch=retreat.ref.worldBoundary.authorityEpoch;
 assert.ok(typeof epoch==='string'&&epoch&&drain.gateEpochs?.includes(epoch),'Draw drain did not cover the raid epoch');
 let previous=-Infinity;
 for(const {ref,elapsed,executionEpoch} of draw){
  assert.equal(ref.worldBoundary.authorityEpoch,epoch,'Unexpected Draw authority epoch within the raid');
  assert.ok(Number.isFinite(elapsed)&&previous<=elapsed&&elapsed<=absence.elapsed,'Out-of-order raid Draw clock');
  // Older receipts did not record the actual execution epoch.
  if(executionEpoch!==undefined)assert.ok(Number.isFinite(executionEpoch)&&executionEpoch<=elapsed,'Raid Draw precedes acquired clock');
  previous=elapsed;
 }
 return {report,sha256:createHash('sha256').update(raw).digest('hex')};
}
const a=load(controlPath,'gate'),b=load(resumedPath,'gate-resume');
assert.equal(a.report.revision,b.report.revision);
assert.equal(a.report.fixtureSha256,b.report.fixtureSha256);
assert.equal(a.report.adapter.architecture,b.report.adapter.architecture);

function project({raid}){
 const outcome={hp:raid.hp,crops:raid.crops,workers:raid.workers,gateOpening:raid.gateOpening,ledgerUnchanged:raid.ledgerUnchanged};
 const events=raid.events.map(({type,raidFacts,targetId,species,attackId,simulationTime})=>{
  assert.ok(Number.isFinite(simulationTime),`Missing authority clock: ${type}`);
  return {type,raidId:raidFacts?.id,actors:raidFacts?.actors?.map(({id,species})=>({id,species})),targetId,species,attackId,simulationTime};
 });
 const draw=raid.draw.map(({ref})=>({kind:ref.kind,purpose:ref.purpose,actorId:ref.actorId,bodyId:ref.bodyId,targetId:ref.targetId}));
 const drawClocks=raid.draw.map(({ref,elapsed,executionEpoch})=>({preparedEffectiveTime:ref.worldBoundary.effectiveTime,preparedEndTime:ref.endTime,executionEpoch,firstDrawElapsed:elapsed}));
 return {outcome,events,draw,drawClocks,absentActor:raid.absence.actorId};
}
const control=project(a.report),resumed=project(b.report);
const withoutTiming=({events})=>events.map(({simulationTime,...event})=>event);
const eventsEqual=isDeepStrictEqual(withoutTiming(control),withoutTiming(resumed));
const semanticEqual=eventsEqual&&isDeepStrictEqual(control.outcome,resumed.outcome);
const drawEqual=isDeepStrictEqual(control.draw,resumed.draw)&&control.absentActor===resumed.absentActor;
const firstBoundaryDifference=drawEqual?resumed.drawClocks.findIndex((clock,i)=>
 clock.preparedEffectiveTime!==control.drawClocks[i].preparedEffectiveTime||clock.preparedEndTime!==control.drawClocks[i].preparedEndTime||
 clock.executionEpoch!==control.drawClocks[i].executionEpoch):-1;
const boundaryDifference=firstBoundaryDifference<0?null:{index:firstBoundaryDifference,
 ...resumed.draw[firstBoundaryDifference],control:control.drawClocks[firstBoundaryDifference],resumed:resumed.drawClocks[firstBoundaryDifference]};
const timeDeltas=eventsEqual?resumed.events.map(({type,simulationTime},i)=>({type,seconds:simulationTime-control.events[i].simulationTime})):null;
const exactEventTimes=timeDeltas?.every(({seconds})=>seconds===0)??false;
console.log(JSON.stringify({revision:a.report.revision,fixtureSha256:a.report.fixtureSha256,controlSha256:a.sha256,resumedSha256:b.sha256,
 semanticEqual,eventsEqual,drawEqual,exactEventTimes,timeDeltas,boundaryDifference,control,resumed},null,2));
if(!semanticEqual||!drawEqual||!exactEventTimes||boundaryDifference)process.exitCode=1;
