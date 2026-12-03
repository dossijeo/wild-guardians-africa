import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {pendingGateDrawSample} from '../src/world/native-gate-motion-resources.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush,pair} from './helpers/remote-webgpu-fixture.js';
import {readClientAssignment} from './helpers/native-center-ruin-recovery.js';

const saved=gunzipSync(readFileSync(new URL('./fixtures/manglares712-civil-farm-palisade.json.gz',import.meta.url))).toString();
const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
const initial=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true}).initial;
const terrainManifest={epoch:'native-mangrove-gate-close',chunks:initial.chunkKeys.map(key=>{
 const [cx,cz]=key.split(',').map(Number);
 return {cx,cz,revision:1};
})};
const advance=(world,steps=1)=>world.command({kind:'advance',seconds:.05,steps,nightFastForward:false});
const opening=state=>state.structures.find(s=>s.id==='structure-5').gateOpen;
const pose=({x,z,heading,runPhase,walkPhase,carryPhase,runRemaining})=>[x,z,heading,runPhase,walkPhase,carryPhase,runRemaining];

for(const phase of ['READY','GO','motion'])test(`a civil gate retains the Idle cycle when Draw retires at ${phase}`,{timeout:30000},async()=>{
 let abandoned,retry,release,settled,command,replacement,before;
 const world=await nativeProductionAuthority(deserialize(initial.snapshot),{...initial,drawFarmGate:true,getTerrainManifest:()=>terrainManifest,
  onReady(record,{signal}){
   if(record.kind!=='gate-motion')return;
   if(abandoned){retry=record;return;}
   abandoned=record;
   return new Promise(resolve=>{release=resolve;signal.addEventListener('abort',resolve,{once:true});});
  }});
 const settle=async pending=>{
  let done=false;Promise.resolve(pending).finally(()=>{done=true;}).catch(()=>{});
  await untilProduction(world,()=>done,{publish:false});
  return pending;
 };
 try{
  await untilProduction(world,()=>world.records.some(r=>r.kind==='farm-arrival'&&r.committed));
  let idleAt;
  for(let i=0;i<500&&!abandoned;i++){
   before=world.snapshot();
   if(before.workers[0].nativeRouteAdmission==='native-idle')idleAt??=before.elapsed;
   if(idleAt!==undefined&&before.elapsed>idleAt+1)break;
   settled=false;command=advance(world,2);
   Promise.resolve(command).finally(()=>{settled=true;}).catch(()=>{});
   await untilProduction(world,()=>settled||!!abandoned,{publish:false});
   if(!abandoned)await command;
  }
  assert(abandoned,'the open gate must close once the same worker is stationary');
  const idle=abandoned.resources.retainedIdleCycle;
  assert(idle);
  const {reference:ref}=idle;
  const at=abandoned.resources.worldBoundary.effectiveTime;
  assert.equal(abandoned.committed,false);
  const committed=phase!=='READY';
  if(committed){
   release();
   for(let i=0;i<1500&&!abandoned.committed;i++){
    await new Promise(resolve=>setImmediate(resolve));await world.host.idle();
   }
   assert(abandoned.committed);
  }
  if(phase==='motion'){
   await settle(command);
   for(let i=0;i<5;i++)await settle(advance(world));
   before=world.snapshot();
  }
  const heldAt=before.elapsed;
  assert.equal(before.workers[0].nativeRouteAdmission,'native-idle');
  assert(phase==='motion'?heldAt>at&&opening(before)>0&&opening(before)<1:heldAt===at&&opening(before)===1);
  const claim=()=>world.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:30});
  const hold=committed?claim():null;hold?.catch(()=>{});
  const notifyLost=world.gpu.device.destroy.bind(world.gpu.device);
  let destructionRequested=false;
  world.gpu.device.destroy=()=>{destructionRequested=true;};
  world.client.device.destroy();
  await flush();
  try{
   assert(destructionRequested);
   const submissions=world.gpu.canvasSubmissions.length;
   world.host.present();
   assert.equal(world.gpu.canvasSubmissions.length,submissions);
  }finally{
   world.gpu.device.destroy=notifyLost;
   notifyLost();
  }
  world.retireResourceEndpoint();
  if(!committed)await untilProduction(world,()=>world.authority.nativeIntentControlStatus().current?.drained===true,{publish:false});
  const receipt=await (hold??claim()),result=await command;
  const held=phase==='motion'?abandoned.resources.worldBoundary:result.gateMotionRecoveryCut.worldBoundary;
  if(phase!=='motion')await assert.rejects(abandoned.packet.presented);
  const retired=await world.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:30});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await world.authority.terminalWorkerRoute();
  assert.deepEqual(route,{version:2,[committed?'gateMotion':'pendingGateMotion']:true,members:[{kind:21,actorId:7}]});
  const [authorityPort,drawPort]=pair();
  replacement=await fixture({capabilities:{nativeIdleCycleVersion:1,width:20,height:10,format:'rgba8unorm'}},
    {intentControl:{port:drawPort,session:'production-control',recoveryHold:30},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:source}=await world.authority.attachHeldWorkerRoute(authorityPort,'production-control',30,receipt,route);
  const decoded=await readClientAssignment(source,{nativeWorkerLifecycle:true});
  assert.deepEqual(decoded.members[0].execution.binding,idle);
  const corrupt=structuredClone(source),corruptMotor=corrupt.gateMotion??corrupt.pendingGateMotion.proposal;
  corruptMotor.retainedIdleCycle.cycleSequence++;
  await assert.rejects(readClientAssignment(corrupt,{nativeWorkerLifecycle:true}),/stationary Idle cycle/);
  const clockGroup=(epoch,extra)=>{
   const {client}=replacement,buffer=client.device.createBuffer({size:16,usage:72});
   client.device.queue.writeBuffer(buffer,0,new Float32Array(4));
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,...extra});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  };
  const idleGroup=clockGroup(ref.worldBoundary.effectiveTime,{nativeIdleCycle:ref});
  const gateGroups=source.gateMotion?.gates.map(gate=>clockGroup(gate.startTime,{
   resourceEnd:nativeClockResourceEnd(gate.startTime,gate.endTime),nativeGate:{gateId:gate.gateId,worldBoundary:held}
  }))??[];
  const pendingGate=source.pendingGateMotion?pendingGateDrawSample(source.pendingGateMotion):null;
  const clock={version:1,epoch:0,elapsed:heldAt,safeUntil:heldAt,anchorAbsoluteMs:0,paused:true,segments:[]};
  const frame=async(groups,sample)=>{
   const sent=replacement.frame(0,{nativeWorldBoundary:held,clock,...(sample?{recoveredPendingGateMotion:sample}:{})},
    groups.length?groups:[replacement.group]);
   sent.catch(()=>{});await flush();await replacement.host.idle();replacement.host.present();return sent;
  };
  await assert.rejects(frame(gateGroups,pendingGate),/bound worker clock|prepared programs/);
  await assert.rejects(frame([idleGroup]),/bound worker clock|prepared programs/);
  await assert.rejects(world.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
  const first=await frame([idleGroup,...gateGroups],pendingGate);
  const proof=await world.authority.checkHeldDraw(30,receipt,route);
  assert.equal(proof.frameSequence,first.sequence);
  assert.equal(proof.elapsed,heldAt);
  assert.equal(proof.members[0].nativeIdleCycle.bodyId,ref.bodyId);
  assert.equal(proof.members[0].relativeTime,floorFloat32(heldAt-ref.worldBoundary.effectiveTime));
  if(committed)assert(Math.abs(proof.gateMotorSamples[0].gateElapsed-heldAt)<1e-6);
  else assert.deepEqual(proof.pendingGateMotion,pendingGate);
  await world.attachRecoveredResources(replacement,{gateIdleGroup:idleGroup});
  assert.equal(world.authority.resumeNativeIntentProduction(receipt),true);
  for(let i=0;i<16;i++)await settle(advance(world));
  const after=world.snapshot();
  assert.equal(opening(after),0);
  assert.deepEqual(pose(after.workers[0]),pose(before.workers[0]));
  assert.equal(after.workers[0].nativeRouteAdmission,'native-idle');
  if(committed)assert.equal(retry,undefined);
  else assert(retry.committed&&retry.resources.worldBoundary.ticket>abandoned.resources.worldBoundary.ticket);
  assert.deepEqual(world.faults,[]);
 }finally{
  release?.();await world.close();
  if(replacement){replacement.client.dispose();await replacement.host.dispose();}
 }
});
