import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {raidAdmissionTiming} from './first-strike-witness.mjs';

const [control,resumed]=process.argv.slice(2);
if(!control||!resumed)throw Error('Usage: node compare-first-route.mjs <gate.json> <gate-resume.json>');
function readPhases(route){
 if(route.phases===undefined)return undefined;
 const prepared=route.draw.ref.worldBoundary;
 const mark=(kind,stage)=>{
  const rows=route.phases.filter(row=>row.kind===kind&&row.stage===stage&&
   ['version','authorityEpoch','nativeSession','ticket','effectiveTime'].every(key=>row.boundary?.[key]===prepared[key]));
  assert.ok(rows.length===1&&Number.isFinite(rows[0].at),`Expected one Route26 phase: ${stage}`);
  return rows[0];
 };
 const surface=['surface-entry','publication-ready','participants-ready','packet-ready'].map(stage=>mark('route-surface',stage));
 const fence=['opportunity-request','opportunity-ready','quiescence-ack'].map(stage=>mark('route-fence',stage));
 const wallMs=(from,to)=>{
  assert.ok(to.at>=from.at,`Out-of-order Route26 phase: ${to.stage}`);
  return to.at-from.at;
 };
 return {surface,fence,wallMs:{publication:wallMs(surface[0],surface[1]),
  participants:wallMs(surface[1],surface[2]),packet:wallMs(surface[2],surface[3]),
  readyHandoff:wallMs(surface[3],fence[0]),opportunity:wallMs(fence[0],fence[1]),quiescence:wallMs(fence[1],fence[2])}};
}
function read(path,mode){
 const raw=readFileSync(path),r=JSON.parse(raw),route=r.firstRoute;
 assert.ok(r.ok&&r.mode===mode&&route&&r.adapter?.vendor==='nvidia',`Incomplete Route26 audit: ${path}`);
 const ref=route.draw.ref,drain=mode==='gate'?r.gate?.drained:r.gate?.continue?.drained;
 assert.equal(ref.purpose,'center');
 assert.ok(drain?.gateEpochs.includes(ref.worldBoundary.authorityEpoch),'The Route26 Draw cohort did not drain');
 const timing=raidAdmissionTiming(route,26);
 assert.ok(drain.maxElapsed>=timing.firstDraw,'The drain does not cover the first Route26 frame');
 return {mode,revision:r.revision,fixtureSha256:r.fixtureSha256,rawSha256:createHash('sha256').update(raw).digest('hex'),
  adapter:{vendor:r.adapter.vendor,architecture:r.adapter.architecture},
  source:{actor:ref.actorId,body:ref.bodyId,target:ref.targetId,center:ref.centerId,x:ref.x,z:ref.z,targetX:ref.targetX,targetZ:ref.targetZ},
  prepared:{start:ref.worldBoundary.effectiveTime,end:ref.endTime,duration:ref.endTime-ref.worldBoundary.effectiveTime},
  timing,stages:route.stages,phases:readPhases(route),drain,errors:r.errors};
}
const a=read(control,'gate'),b=read(resumed,'gate-resume');
for(const field of ['revision','fixtureSha256','adapter','source'])assert.deepEqual(a[field],b[field],field);
const delta=Object.fromEntries(Object.keys(a.timing).map(k=>[k,b.timing[k]-a.timing[k]]));
for(const k of ['start','end','duration'])delta[`prepared${k[0].toUpperCase()}${k.slice(1)}`]=b.prepared[k]-a.prepared[k];
assert.equal(!!a.phases,!!b.phases,'Both runs must use the same phase instrumentation');
const phaseWallMsDelta=a.phases&&Object.fromEntries(Object.keys(a.phases.wallMs).map(k=>[k,b.phases.wallMs[k]-a.phases.wallMs[k]]));
console.log(JSON.stringify({scope:'First center Route26; not a full raid or cadence test',resumedMinusControl:delta,phaseWallMsDelta,cases:[a,b]},null,2));
