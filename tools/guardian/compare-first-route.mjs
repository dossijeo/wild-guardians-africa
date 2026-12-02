import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {raidAdmissionTiming} from './first-strike-witness.mjs';

const [control,resumed]=process.argv.slice(2);
if(!control||!resumed)throw Error('Usage: node compare-first-route.mjs <gate.json> <gate-resume.json>');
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
  timing,stages:route.stages,drain,errors:r.errors};
}
const a=read(control,'gate'),b=read(resumed,'gate-resume');
for(const field of ['revision','fixtureSha256','adapter','source'])assert.deepEqual(a[field],b[field],field);
const delta=Object.fromEntries(Object.keys(a.timing).map(k=>[k,b.timing[k]-a.timing[k]]));
for(const k of ['start','end','duration'])delta[`prepared${k[0].toUpperCase()}${k.slice(1)}`]=b.prepared[k]-a.prepared[k];
console.log(JSON.stringify({scope:'First center Route26; not a full raid or cadence test',resumedMinusControl:delta,cases:[a,b]},null,2));
