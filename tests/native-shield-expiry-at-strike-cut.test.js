import {workdayShieldCompletedStrike} from '../src/world/native-shield-workday.js';
import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';

const input=gunzipSync(readFileSync('tests/fixtures/sabana712-d1-native-active-raid.json.gz')).toString();
const {chunkKeys}=JSON.parse(readFileSync('docs/guardian/performance/native-ordinary-attack-crops-20261121.json'));

async function settle(f,promise){
 let settled=false;
 promise.finally(()=>settled=true).catch(()=>{});
 for(let i=0;i<500&&!settled;i++)await f.present();
 assert(settled);
 return promise;
}
for(const loseDraw of [false,true])test(loseDraw?
 'Shield expiry replays a protected strike from before READY when it finishes in the same substep':
 'Shield expiry prepares the stationary body before the protected strike finishes in the same substep',async()=>{
 const initial=deserialize(input),manifest={epoch:'crop',chunks:chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 let rig=await originalRig(structuredClone(initial),manifest);
 let stop,held,release,removal,releaseRemoval,retry,lossRecovery,replacement,attached;
 const loss={forLostDraw:true,lossHoldId:30};
 const expiry=(record)=>workdayShieldCompletedStrike(record.resources.preparedWorkdayShield);
 const routes=[],strikes=[];
 const f=await nativeProductionAuthority(initial,{chunkKeys,qualifyAnimalCrop:true,qualifyShieldExpiry:true,getTerrainManifest:()=>manifest,
  async onPrepare(record){
   if(record.kind.startsWith('animal-crop-'))await rig.prepare(record.resources);
   else if(record.resources.nativeShieldCropStop||expiry(record)){
    const proof=expiry(record);
    stop=await rig.prepareStop(proof?{...record.resources,nativeShieldCropExpiry:proof}:record.resources);
   }
  },
  onCommit(record,data){
   if(record.kind.startsWith('animal-crop-')){
    const proof=data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding;
    rig.commit(proof,data);(proof.reference.kind===26?routes:strikes).push(proof);
   }else if(record.resources.nativeShieldCropStop||expiry(record)){
    const proof=workdayShieldCompletedStrike(data.acquiredWorkdayShield?.prepared);
    stop.commit(proof?{...data,resources:{...data.resources,nativeShieldCropExpiry:proof}}:data);stop=null;
   }
  },
  onReady(record){
   if(record.kind==='animal-crop-strike'&&!held){
    held=record;return new Promise(resolve=>{release=resolve;});
   }
   if(expiry(record)){
    if(removal){retry=record;return;}
    removal=record;
    if(loseDraw){
     f.gpu.device.destroy();f.retireResourceEndpoint();
     lossRecovery=f.authority.quiesceNativeIntentProduction(loss).then(async hold=>{
      const retired=await f.authority.flushNativeResourcePreparation({...loss,allowRetired:true});
      assert(retired.terminal&&retired.callbacksSettled);
      return hold;
     });
     lossRecovery.catch(()=>{});
    }
    return new Promise(resolve=>{releaseRemoval=resolve;});
   }
  }
 });
 try{
  await untilProduction(f,()=>routes.length===1);
  await f.present();rig.update(structuredClone(f.snapshot()));
  const command={kind:'castShield',id:'shield-expiry-strike-same-substep',x:90,z:7.5};
  await settle(f,f.authority.prepareNativeStructureCommand(command));
  assert.equal((await settle(f,f.structureCommand(command))).value,true);
  await settle(f,f.authority.finishNativeStructureCommand(command));
  await untilProduction(f,()=>routes.length===2);
  let state=f.snapshot();const due=state.elapsed+state.spells[0].remaining;
  const advance=seconds=>f.command({kind:'advance',seconds,steps:1,nightFastForward:false});
  const observe=async op=>{
   const result=op.then?await settle(f,op):op;
   state=JSON.parse(result.snapshot);rig.update(structuredClone(state));await f.present();
   return result;
  };
  const step=seconds=>observe(advance(seconds));
  for(let i=0;i<360&&state.elapsed<routes[1].reference.endTime;i++)await step(.05);
  await untilProduction(f,()=>!!held);
  const acquire=due-held.resources.reference.duration-.005;
  assert(acquire>state.elapsed);
  await step(acquire-state.elapsed);
  release();await untilProduction(f,()=>strikes.length===1);
  await settle(f,held.packet.presented);
  assert(Math.abs(strikes[0].reference.endTime-due+.005)<1e-8);
  while(due-state.elapsed-.01>.25)await step(.25);
  await step(due-state.elapsed-.01);
  assert.equal(state.raid.animals[0].status,'attacking');
  const expected=strikes[0].reference,visible=f.host.inspect().nativeRouteFrame,before=state;
  assert(visible.bindings.some(binding=>binding.nativeAnimalCrop?.kind===27));
  const crossing=advance(.03);crossing.catch(()=>{});
  await untilProduction(f,()=>!!releaseRemoval);
  const reservation=removal.resources.preparedWorkdayShield;
  const proof=expiry(removal);
  assert.equal(removal.committed,false);
  assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.ticket,visible.worldBoundary.ticket);
  assert(!proof.requestSequence&&proof.completionSequence>0);
  assert.equal(proof.strikeTicket,expected.worldBoundary.ticket);
  assert.equal(proof.attackId,strikes[0].attackId);
  for(const k of ['bodyId','targetId','x','z','yaw','phase'])assert.equal(proof[k],expected[k],k);
  assert(Math.abs(proof.worldBoundary.effectiveTime-due)<1e-8);
  releaseRemoval();
  let crossed,committed=removal;
  if(loseDraw){
   const {cut}=await recover(crossing,before,expected,reservation);
   crossed=await settle(f,advance(cut.substepRemainingSeconds??cut.remainingSeconds));
   committed=retry;
   assert.notEqual(retry.resources.ticket,reservation.boundary.ticket);
   assert.equal(expiry(retry).worldBoundary.effectiveTime,proof.worldBoundary.effectiveTime);
  }else crossed=await settle(f,crossing);
  await settle(f,committed.packet.presented);
  await untilProduction(f,()=>committed.committed&&!stop);
  await observe(crossed);
  const frame=(replacement??f).host.inspect().nativeRouteFrame;
  assert.equal(frame.worldBoundary.ticket,committed.resources.ticket);
  assert.deepEqual(frame.bindings,[]);
  assert.equal(state.spells.length,0);
  assert.equal(state.elapsed,proof.worldBoundary.effectiveTime);
  assert(Math.abs(crossed.centerMotionPublication.remainingSeconds+state.elapsed-before.elapsed-.03)<1e-8);
  const hitFacts=crossed.events.filter(e=>['AnimalLogicalMiss','AnimalLogicalHit','CropHit'].includes(e.type));
  assert.deepEqual(hitFacts.map(e=>[e.type,e.reason,e.attackId,e.simulationTime]),
   [['AnimalLogicalMiss','shield-expired','attack-'+proof.attackId,proof.worldBoundary.effectiveTime]]);
  assert.equal(state.raid.animals[0].hitsRemaining,1);
  assert.equal(state.raid.animals[0].reservation,before.raid.animals[0].reservation);
  assert.deepEqual(state.ledger,before.ledger);
  await step(crossed.centerMotionPublication.remainingSeconds);
  await untilProduction(f,()=>routes.length===3);
  const successor=routes[2].reference;
  for(const k of ['bodyId','targetId','x','z','yaw','phase'])assert.equal(successor[k],proof[k],k);
  assert(successor.endTime>successor.worldBoundary.effectiveTime);
  const checkpoint=f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
  assert.deepEqual(checkpoint.nativeAuthorityCheckpoint.shieldOwners,[]);
  assert.deepEqual(f.faults,[]);
 }finally{
  release?.();releaseRemoval?.();await f.close();stop?.abort();rig.close();
  if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
 }

 async function recover(crossing,before,expected,reservation){
  const interrupted=await settle(f,crossing),hold=await lossRecovery;
  const cut=interrupted.pendingRuinRecoveryCut;
  assert.equal(cut.holdId,loss.lossHoldId);
  assert.deepEqual(cut.worldBoundary,reservation.previous);
  const retained=JSON.parse(interrupted.snapshot);
  assert.deepEqual(retained.raid.animals[0],before.raid.animals[0]);
  assert.equal(retained.elapsed,before.elapsed);
  assert.deepEqual(retained.spells,before.spells);
  assert.deepEqual(interrupted.events.filter(event=>event.attackId===strikes[0].attackId),[]);
  assert.equal(removal.committed,false);
  assert(removal.aborted);
  assert.throws(()=>f.authority.resumeNativeIntentProduction(hold),/Interrupted advance still owns native production/);
  const route=await f.authority.terminalWorkerRoute(loss);
  assert.deepEqual(route,{kind:27,actorId:expected.actorId});
  const {port1,port2}=new MessageChannel();
  replacement=await fixture({capabilities:{nativeAnimalCropVersion:1}},
    {intentControl:{port:port2,session:'production-control',recoveryHold:loss.lossHoldId},absoluteNow:()=>Number.MAX_SAFE_INTEGER});
  const {recoveredWorkerRoute:member}=await f.authority.attachHeldWorkerRoute(port1,'production-control',loss.lossHoldId,hold,route);
  const {resources,execution}=member;
  assert.deepEqual(execution.binding.reference,expected);
  assert.deepEqual(resources.worldBoundary,reservation.previous);
  stop?.abort();stop=null;
  rig.close();
  rig=await originalRig(structuredClone(retained),manifest);
  assert((await rig.recover({resources,execution,terrainManifest:member.terrainManifest})).some(n=>n>0));
  replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch:expected.worldBoundary.effectiveTime,
   semantic:'relative',nativeAnimalCrop:expected,resourceEnd:expected.endTime});
  await assert.rejects(f.authority.checkHeldDraw(loss.lossHoldId,hold,route),/Missing submitted/);
  const submitted=replacement.frame(0,{nativeWorldBoundary:reservation.previous,
   clock:{...f.clock,elapsed:retained.elapsed,safeUntil:retained.elapsed,paused:true,segments:[]}});
  submitted.catch(()=>{});
  await flush();await replacement.host.idle();replacement.host.present();await submitted;
  const witness=await f.authority.checkHeldDraw(loss.lossHoldId,hold,route);
  assert.equal(witness.relativeTime,floorFloat32(retained.elapsed-expected.worldBoundary.effectiveTime));
  const pick=captureNativeRoutePickFrame(replacement.host.inspect());
  rig.presented(pick.getAnimalCropAge(expected));
  await f.attachRecoveredResources(replacement,{cropGroups:[{ref:expected,group:replacement.group}]});
  attached=true;
  assert.equal(f.authority.resumeNativeIntentProduction(hold),true);
  return {cut};
 }
});
