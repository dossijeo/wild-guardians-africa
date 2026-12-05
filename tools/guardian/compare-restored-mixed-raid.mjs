import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {firstStrikeTiming,matchesFirstStrikeAdmission} from './first-strike-witness.mjs';

const [control,other,...options]=process.argv.slice(2);
if(!control||!other||options.some(o=>!['--repeat-control','--first-strike'].includes(o))||new Set(options).size!==options.length)
 throw Error('Usage: node compare-restored-mixed-raid.mjs <control.json> <pause.json|control-repeat.json> [--repeat-control] [--first-strike]');
const repeat=options.includes('--repeat-control'),focused=options.includes('--first-strike');

function load(path,policy){
 const bytes=readFileSync(path),r=JSON.parse(bytes),m=r.mixedOpening;
 const f=focused?r.mixedFirstStrike&&{...r.mixedFirstStrike,firstStrike:r.mixedFirstStrike,draws:[r.mixedFirstStrike.draw],events:[]}:r.mixedFinish;
 assert.ok(r.ok&&r.adapter?.vendor==='nvidia'&&f?.policy===policy&&m,`Incomplete mixed raid: ${path}`);
 assert.ok(policy==='pause'?m.paused?.clock.paused&&m.held.length===2:!m.paused&&m.held.length===0,'Missing pause contrast');
 const cut=s=>({elapsed:s.elapsed,opening:s.opening,pose:s.pose,rate:s.clock.rate,
  samples:s.rows.map(row=>row.elapsed),bodies:[s.rows[0].nativeHome.bodyId,s.rows[1].nativeAnimalCrop.bodyId]});
 const epoch=m.resumed.rows[2].nativeGate.worldBoundary.authorityEpoch;
 const {absence}=f,drain=m.drained,retreat=f.draws.at(-1);
 const endDraw=focused?f.firstStrike.draw:absence;
 assert.ok(Number.isFinite(endDraw?.elapsed)&&Number.isSafeInteger(endDraw?.sequence)&&
  (focused?(endDraw.ref.kind===27&&endDraw.ref.purpose==='center'&&endDraw.relativeTime===0&&
   endDraw.ref.bodyId===m.before.rows[1].nativeAnimalCrop.bodyId):
   retreat?.ref.purpose==='retreat'&&retreat.ref.actorId===absence.actorId&&retreat.elapsed<=absence.elapsed)&&
  drain?.kind==='draw-drained'&&drain.gateEpochs.includes(epoch)&&drain.maxSequence>=endDraw.sequence&&drain.maxElapsed>=endDraw.elapsed,
 focused?'Draw drain does not cover the first mixed Strike27':'Draw drain does not cover the mixed raid retirement');
 for(const {ref,executionEpoch,elapsed} of f.draws){
  assert.equal(ref.worldBoundary.authorityEpoch,epoch);
  assert.ok(Number.isFinite(executionEpoch)&&executionEpoch<=elapsed&&elapsed<=endDraw.elapsed,'Invalid mixed raid Draw clock');
 }
 const events=f.events.map(({id,type,targetId,attackId,structureHit,simulationTime})=>{
  assert.ok(Number.isFinite(simulationTime),`Missing ${type} clock`);
  return {id,type,targetId,attackId,hp:structureHit?.hp,simulationTime};
 });
 const draws=f.draws.map(({ref,executionEpoch,elapsed,relativeTime})=>({kind:ref.kind,purpose:ref.purpose,actorId:ref.actorId,bodyId:ref.bodyId,
   targetId:ref.targetId,prepared:ref.worldBoundary.effectiveTime,endTime:ref.endTime,executionEpoch,elapsed,...(focused?{relativeTime}:{})}));
 const strikeFenceDelayMs=f.strikeFenceDelayMs??500;
 let firstStrike=null;
 if(f.firstStrike){
  const strike=f.draws.find(d=>d.ref.kind===27),{draw,stages,fence,timing}=f.firstStrike;
  assert.deepEqual(draw,strike,'First Strike27 must be the submitted stage');
  assert.deepEqual(timing,firstStrikeTiming({draw,stages}));
  const boundary=draw.ref.worldBoundary;
  const matches=n=>['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(k=>n.boundary?.[k]===boundary[k]);
  const marks=['opportunity-request','opportunity-ready','quiescence-ack'].map(stage=>{
   const rows=fence.filter(n=>n.stage===stage&&matches(n));
   assert.ok(rows.length===1&&Number.isFinite(rows[0].at)&&Number.isFinite(rows[0].elapsed),`Invalid Strike27 fence stage: ${stage}`);
   return rows[0];
  });
  const [request,ready,ack]=marks;
  assert.ok(request.at<=ready.at&&ready.at<=ack.at&&request.elapsed<=ready.elapsed&&ready.elapsed<=ack.elapsed,'Strike27 fence marks are out of order');
  const admission=stages.find(n=>matchesFirstStrikeAdmission(draw,n));
  const readyAt=admission.at-timing.readyToResultMs;
  assert.ok(readyAt<=request.at&&ack.at<=admission.at,'Strike27 fence is outside READY → result');
  const injected=r.notes.filter(n=>matches(n)&&['mutation-drained-held','mutation-ack'].includes(n.kind));
  let injectedFenceMs=0;
  if(strikeFenceDelayMs===0)assert.equal(injected.length,0,'Strike27 unexpectedly used the QA delay');
  else{
   const [hold,release]=injected;
   assert.ok(strikeFenceDelayMs===500&&injected.length===2&&hold.kind==='mutation-drained-held'&&release.kind==='mutation-ack'&&
    hold.holdId===release.holdId&&ready.at<=hold.at&&release.at<=ack.at&&release.at-hold.at>=450,'Missing or out-of-fence Strike27 QA delay witness');
   injectedFenceMs=release.at-hold.at;
  }
  firstStrike={timing,fenceElapsed:{request:request.elapsed,ready:ready.elapsed,ack:ack.elapsed},
   readyHandoffMs:request.at-readyAt,opportunityMs:ready.at-request.at,quiescenceMs:ack.at-ready.at,
   ackToResultMs:admission.at-ack.at,injectedFenceMs};
 }
 // Equal requested pacing need not yield equal consumed time. Retain only
 // positive advance boundaries after the shared resume cut through RaidEnded so paused no-ops and the
 // extra time required to observe retirement do not bias the comparison.
 const advances=r.notes?.filter(n=>n.kind==='advance-result')??[];
 let advanceCuts=null;
 if(advances.length){
  const end=focused?endDraw.elapsed:events.find(e=>e.type==='RaidEnded')?.simulationTime;
  assert.ok(Number.isFinite(end),'Missing mixed raid terminal clock');
  let previous=-Infinity;
  advanceCuts=[];
  for(const {elapsed} of advances){
   assert.ok(Number.isFinite(elapsed)&&elapsed>=previous,'Mixed raid authority clock regressed');
   if(elapsed>previous&&elapsed>m.resumed.elapsed)advanceCuts.push(elapsed);
   previous=elapsed;
   if(elapsed>=end)break;
  }
  assert.ok(previous>=end,focused?'Advance trace ends before the first Strike27':'Advance trace ends before RaidEnded');
 }
 return {policy,revision:r.revision,fixtureSha256:r.fixtureSha256,rawSha256:createHash('sha256').update(bytes).digest('hex'),
  adapter:{vendor:r.adapter.vendor,architecture:r.adapter.architecture},before:cut(m.before),resumed:cut(m.resumed),motor:m.motor,
  ...(!focused?{outcome:{hp:f.hp,workers:f.workers,crops:f.crops,ledgerUnchanged:f.ledgerUnchanged},events,absence}:{}),
  draws,drain,advanceCuts,strikeFenceDelayMs,firstStrike};
}

const a=load(control,'control'),b=load(other,repeat?'control':'pause');
assert.notEqual(a.rawSha256,b.rawSha256,'Both inputs contain the same receipt');
for(const key of ['revision','fixtureSha256','adapter','motor','strikeFenceDelayMs'])assert.deepEqual(a[key],b[key],key);
assert.equal(!!a.firstStrike,!!b.firstStrike,'Both runs must use the same Strike27 instrumentation');
const sameCut=equal(a.before,b.before)&&equal(a.resumed,b.resumed);
const stripEvent=({simulationTime,...event})=>event;
const stripDraw=({prepared,endTime,executionEpoch,elapsed,...draw})=>draw;
const sameEvents=!focused&&equal(a.events.map(stripEvent),b.events.map(stripEvent));
const sameDrawStages=equal(a.draws.map(stripDraw),b.draws.map(stripDraw));
const sameOutcome=equal(a.outcome,b.outcome);
const sameEventTimes=sameEvents&&equal(a.events,b.events);
const sameDrawTimes=sameDrawStages&&equal(a.draws,b.draws)&&(focused||a.absence.elapsed===b.absence.elapsed);
const otherLabel=repeat?'repeatControl':'pause';
const cuts=a.advanceCuts&&b.advanceCuts?{control:a.advanceCuts.length,[otherLabel]:b.advanceCuts.length,firstDifference:null}:null;
if(cuts){
 for(let i=0;i<Math.max(cuts.control,cuts[otherLabel]);i++)if(a.advanceCuts[i]!==b.advanceCuts[i]){
  cuts.firstDifference={index:i,control:a.advanceCuts[i]??null,[otherLabel]:b.advanceCuts[i]??null};break;
 }
}
delete a.advanceCuts;delete b.advanceCuts;
const contrast=repeat?'two passes without pause':'no pause vs pause during the opening';
const strikeDelta=a.firstStrike&&Object.fromEntries(['prepared','ready','acquired','firstDraw','prepareToReadySeconds','readyToAcquiredSeconds']
 .map(key=>[key,b.firstStrike.timing[key]-a.firstStrike.timing[key]]));
console.log(JSON.stringify({scope:`Same restored fixture, ${contrast}${focused?' through the first Strike27 only':''}; not live vs restored or a cadence test`,
 sameCut,sameDrawStages,sameDrawTimes,...(!focused?{sameEvents,sameOutcome,sameEventTimes}:{}),advanceCuts:cuts,
 ...(strikeDelta?{firstStrikeOtherMinusControl:strikeDelta}:{}),cases:[a,b]},null,2));
if(!(sameCut&&sameDrawTimes&&(focused||sameOutcome&&sameEventTimes)))process.exitCode=1;
