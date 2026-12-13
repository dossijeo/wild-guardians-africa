import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {loadAuthoredCenterTemplates} from '../src/simulation/authored-center-templates.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeAnimalStrikeClipAge} from '../src/world/native-animal-crop-resource.js';
import {workdaySource} from '../src/world/native-shield-workday.js';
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
function qualifiedDraw(f){
 return f.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.kind===26&&row.semantic==='relative');
}
function checkpoint(f){
 return f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
}

for(const variant of ['clear','intersecting','blocked','expired READY','covered','covered-offset','running covered'])test('acquired crop and '+variant+' Shield',async()=>{
 const intersects=variant!=='clear',blocked=variant==='blocked',stale=variant==='expired READY',running=variant==='running covered';
 const covered=running||variant.startsWith('covered');
 let allowShield,allowDetour,allowGeometry;
 const holdShield=new Promise(resolve=>allowShield=resolve),holdDetour=new Promise(resolve=>allowDetour=resolve);
 const holdGeometry=new Promise(resolve=>allowGeometry=resolve);
 let count=0;
  const initial=deserialize(input),manifest={epoch:'crop',chunks:chunkKeys.map(key=>{
   const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
  })};
  const rig=await originalRig(structuredClone(initial),manifest);let preparedStop;
  const f=await nativeProductionAuthority(initial,{chunkKeys,qualifyAnimalCrop:true,qualifyShieldExpiry:true,qualifyRunningShield:running,getTerrainManifest:()=>manifest,
  async onPrepare(r){
   if(r.kind==='animal-crop-route')await rig.prepare(r.resources);
   else if(r.kind==='shield'&&r.resources.routeEffects.rows.length)preparedStop=await rig.prepareStop(r.resources);
  },
  onCommit(r,data){
   if(r.kind==='animal-crop-route')rig.commit(data.nativeAnimalCropRouteBinding,data);
   else if(r.resources.nativeShieldCropStop&&preparedStop){preparedStop.commit(data);preparedStop=null;}
  },
  onReady(row){
   if(running&&row.kind==='shield-geometry')return holdGeometry;
   if(row.resources.kind===3)return holdShield;
   if(row.kind==='animal-crop-route'&&++count===2)return holdDetour;
  }
 });
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='animal-crop-route'&&r.committed));await f.present();
  const old=qualifiedDraw(f).nativeAnimalCrop;
  const a=checkpoint(f);let before=JSON.parse(a.snapshot),animal=before.raid.animals[0];
  rig.update(structuredClone(before));
  const [x,z]=variant==='covered-offset'?[90,5.6]:covered?[90,7.5]:blocked?[91.25,10.55]:intersects?[84,21]:[62,0];
  const command={kind:'castShield',id:'shield-crop-host',x,z};
  let prepareError;
  const prepare=f.authority.prepareNativeStructureCommand(command);prepare.catch(error=>prepareError=error);
  let submit;
  if(running){
   await untilProduction(f,()=>f.records.some(r=>r.kind==='shield-geometry'));
   const advanced=await f.command({kind:'advance',seconds:.05,steps:3,nightFastForward:false});
   before=JSON.parse(advanced.snapshot);
   assert(before.raid.animals[0].motionPhase>animal.motionPhase);
   assert.deepEqual(before.spells,[]);
   assert(!f.records.some(r=>r.kind==='shield'));
   animal=before.raid.animals[0];
   rig.update(structuredClone(before));
   allowGeometry();await settle(f,prepare);
   submit=f.structureCommand(command);submit.catch(()=>{});
  }
  for(let i=0;i<500&&!prepareError&&!f.records.some(r=>r.kind==='shield'&&r.packet);i++)await f.present();
  if(prepareError)throw prepareError;
  const shield=f.records.find(r=>r.kind==='shield'&&r.packet);
  assert(shield);
  assert.equal(shield.committed,false);
  assert.equal(shield.resources.retainsNativeAssignments,!intersects);
  assert.equal(shield.resources.routeEffects.rows.length,intersects?26:0);
  if(running)assert.equal(shield.resources.worldBoundary.effectiveTime,before.elapsed);
  assert.deepEqual(qualifiedDraw(f).nativeAnimalCrop,old);
  if(!running){
   assert.deepEqual(f.snapshot().spells,[]);
   assert.deepEqual(f.snapshot().ledger,before.ledger);
  }
  if(stale){
   const step=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   assert(step.elapsed>shield.resources.effectiveTime);
   allowShield();await settle(f,prepare);
   const denied=await settle(f,Promise.resolve(f.structureCommand(command)));
   assert.equal(denied.value,false);
   assert.match(denied.rejection,/stale/);
   await settle(f,f.authority.finishNativeStructureCommand(command));
   assert.equal(shield.committed,false);
   assert.deepEqual(f.snapshot().spells,[]);
   assert.deepEqual(checkpoint(f).nativeAuthorityCheckpoint.spatialState.polygons,a.nativeAuthorityCheckpoint.spatialState.polygons);
   assert.deepEqual(qualifiedDraw(f).nativeAnimalCrop,old);
   assert.deepEqual(f.faults,[]);
   return;
  }
  allowShield();
  await settle(f,prepare);
  const result=await settle(f,submit??f.structureCommand(command));
  assert.equal(result.value,true);
  await settle(f,f.authority.finishNativeStructureCommand(command));
  await settle(f,shield.packet.presented);
  const first=f.host.inspect().nativeRouteFrame;
  assert.deepEqual(first.worldBoundary,shield.resources.worldBoundary);
  assert.equal(!!qualifiedDraw(f),!intersects);
  const cast=checkpoint(f),after=JSON.parse(cast.snapshot),stopped=after.raid.animals[0];
  const owner=cast.nativeAuthorityCheckpoint.shieldOwners[0];
  assert.equal(cast.nativeAuthorityCheckpoint.shieldOwners.length,1);
  assert.equal(after.spells.length,1);
  assert.equal(after.events.filter(e=>e.type==='SpellActivated'&&e.commandId===command.id).length,1);
  assert.deepEqual(after.ledger,before.ledger);
  assert(after.cooldowns.shield>before.cooldowns.shield);
  for(const field of ['x','z','heading','motionPhase','targetId','hitsRemaining','reservation'])
   assert.equal(stopped[field],animal[field],field);
  assert.equal(owner.spellId,after.spells[0].id);
  if(!intersects){
   assert.deepEqual(qualifiedDraw(f).nativeAnimalCrop,old);
   assert.equal(count,1);
  }else{
   if(blocked){
    assert.equal(count,1);
    let state=after;
    for(let i=0;i<42&&state.spells.length;i++){
     const r=await settle(f,Promise.resolve(f.command({kind:'advance',seconds:.5,steps:1,nightFastForward:false})));
     state=JSON.parse(r.snapshot);
     for(const field of ['x','z','heading','motionPhase','targetId','hitsRemaining','reservation'])
      assert.equal(state.raid.animals[0][field],animal[field],field);
     if(state.spells.length)assert.equal(count,1);
    }
    assert.deepEqual(state.spells,[]);
    assert.equal(checkpoint(f).nativeAuthorityCheckpoint.shieldOwners.length,0);
    await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   }
   for(let i=0;i<500&&!f.records.some(r=>r.kind==='animal-crop-route'&&r!==f.records[0]&&r.packet);i++)await f.present();
   const detour=f.records.filter(r=>r.kind==='animal-crop-route')[1];
   assert(detour?.packet,JSON.stringify({faults:f.faults,production:f.authority.nativeIntentProductionStatus()}));
   assert.equal(detour.committed,false);
   const holdStep=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
   const whileHeld=JSON.parse(holdStep.snapshot).raid.animals[0];
   for(const field of ['x','z','heading','motionPhase','targetId','hitsRemaining','reservation'])
    assert.equal(whileHeld[field],animal[field],field);
   allowDetour();
   await untilProduction(f,()=>detour.committed);
   await settle(f,detour.packet.presented);
   const next=qualifiedDraw(f).nativeAnimalCrop;
   if(covered){
    assert.equal(detour.resources.reference.phase,stopped.motionPhase);
    const rows=detour.resources.rows,last=rows.length-16;
    const end={x:rows[last+1],z:rows[last+2]};
    assert(Math.abs(Math.hypot(end.x-x,end.z-z)-3.15)<2e-6,JSON.stringify(end));
    const successor=f.snapshot().raid.animals[0];
    assert.equal(successor.approachShieldId,owner.spellId);
    assert.equal(Math.fround(successor.approach.x),end.x);
    assert.equal(Math.fround(successor.approach.z),end.z);
    assert(!f.snapshot().events.some(e=>e.type==='AnimalLogicalHit'));
   }
   assert.equal(next.bodyId,old.bodyId);
   assert.equal(next.targetId,old.targetId);
   assert.equal(next.phase,running?stopped.motionPhase:old.phase);
   assert.notEqual(next.generation,old.generation);
   assert(next.worldBoundary.ticket>shield.resources.ticket);
   for(let i=0;i<80;i++){
    const r=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    const p=JSON.parse(r.snapshot).raid.animals[0];
    if(!blocked)assert(Math.hypot(p.x-command.x,p.z-command.z)>3.05);
    assert.equal(p.hitsRemaining,stopped.hitsRemaining);
   }
   assert(f.snapshot().raid.animals[0].motionPhase>stopped.motionPhase);
  }
  assert.deepEqual(f.faults,[]);
 }finally{allowGeometry();allowShield();allowDetour();await f.close();preparedStop?.abort();rig.close();}
});

test('unprepared native raid Shield cannot revoke a drawn approach',async()=>{
 const f=await nativeProductionAuthority(deserialize(input),{chunkKeys,qualifyAnimalCrop:true});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='animal-crop-route'&&r.committed));
  await f.present();
  const command={kind:'castShield',id:'unprepared-native-crop-shield',x:84,z:21};
  const old=qualifiedDraw(f).nativeAnimalCrop,before=checkpoint(f);
  const denied=await f.command(command);
  assert.equal(denied.value,false);
  assert.match(denied.rejection,/preparar la presentación/);
  const after=checkpoint(f);
  assert.deepEqual(after.nativeAuthorityCheckpoint.spatialState,before.nativeAuthorityCheckpoint.spatialState);
  assert.deepEqual(JSON.parse(after.snapshot).spells,[]);
  assert.deepEqual(qualifiedDraw(f).nativeAnimalCrop,old);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

test('ordinary sheltered Sabana rejects an unprepared Shield while keeping its acquired crop approach',async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const f=await nativeProductionAuthority(deserialize(source),{...savedNativeAuthorityOptions(source),nativeWorkerLifecycle:true});
 try{
  let route;
  for(let i=0;i<60&&!route;i++){
   const step=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
   for(const key of step.residency?.missing??[])f.command({kind:'addChunk',key});
   await f.present();
   await f.present();
   route=f.records.find(record=>record.kind==='animal-crop-route'&&record.committed);
  }
  assert.equal(route?.resources.reference.targetId,14);
  await settle(f,route.packet.presented);
  const before=checkpoint(f),snapshot=JSON.parse(before.snapshot);
  const animal=snapshot.raid.animals[0],plant=snapshot.plants.find(plant=>plant.id===animal.targetId);
  const binding=qualifiedDraw(f).nativeAnimalCrop;
  assert.equal(animal.species,'hyena');
  const result=await f.command({kind:'castShield',id:'unprepared-ordinary-crop-shield',x:plant.x,z:plant.z});
  assert.equal(result.value,false);
  assert.match(result.rejection,/preparar la presentación/);
  const after=checkpoint(f),rejected=JSON.parse(after.snapshot);
  assert.deepEqual(after.nativeAuthorityCheckpoint.spatialState,before.nativeAuthorityCheckpoint.spatialState);
  assert.deepEqual(rejected.spells,[]);
  assert.deepEqual(rejected.ledger,snapshot.ledger);
  assert.deepEqual(qualifiedDraw(f).nativeAnimalCrop,binding);
  const next=await f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
  assert(JSON.parse(next.snapshot).raid.animals[0].motionPhase>animal.motionPhase);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();}
});

for(const {label,castAt,offset,kind,purpose,status,terminal=false,pendingKind=null} of [
 {label:'retreat',castAt:988.8,offset:0,kind:26,purpose:'retreat',status:'retreating'},
 {label:'crop strike',castAt:980.8,offset:12,kind:27,purpose:null,status:'attacking'},
 {label:'center approach',castAt:983.8,offset:12,kind:26,purpose:'center',status:'walking'},
 {label:'center strike',castAt:986.8,offset:12,kind:27,purpose:'center',status:'attacking'},
 {label:'pending crop strike',castAt:981.8,offset:12,kind:27,purpose:null,status:'attacking',pendingKind:'animal-crop-strike'},
 {label:'pending center approach',castAt:983.8,offset:12,kind:26,purpose:'center',status:'walking',pendingKind:'animal-crop-route'},
 // Expire at the first Game substep that consumes the strike, after its
 // fractional WASM clip endpoint. The half-step below aligns the approach.
 {label:'completed crop strike cut',castAt:981.8499999996345,offset:12,kind:27,purpose:null,status:'walking',terminal:true},
 {label:'completed center strike cut',castAt:987.9499999996291,offset:12,kind:27,purpose:'center',status:'walking',terminal:true},
])test('Ordinary Shield expiry keeps the acquired '+label+' in a sheltered Sabana raid',async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const initial=deserialize(source),options=savedNativeAuthorityOptions(source);
 const manifest={epoch:'shield-expiry',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);
  return {cx,cz,revision:1};
 })};
 let rig,stop,terminalFrame,pending,releasePending,heldAtExpiry;
 const f=await nativeProductionAuthority(initial,{...options,nativeWorkerLifecycle:true,getTerrainManifest:()=>manifest,
  async onPrepare(record){
   if(record.kind.startsWith('animal-crop-')){
    const snapshot=f.snapshot();
    rig??=await originalRig(snapshot,manifest);
    rig.update(snapshot);
    await rig.prepare(record.resources);
   }else if(record.resources.nativeShieldCropStop||record.resources.nativeShieldCropExpiry?.completionSequence){
    const completed=record.resources.nativeShieldCropExpiry;
    if(completed)await assert.rejects(rig.prepareStop({...record.resources,
     nativeShieldCropExpiry:{...completed,purpose:completed.purpose?undefined:'center'}}),/lacks its admitted animal crop/);
    stop=await rig.prepareStop(record.resources);
   }
  },
  onCommit(record,data){
   if(record.kind.startsWith('animal-crop-'))rig.commit(data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding,data);
   else if(record.resources.nativeShieldCropStop||record.resources.nativeShieldCropExpiry?.completionSequence){stop.commit(data);stop=null;}
  },
  onReady(record){
   if(pendingKind===record.kind&&(record.resources.reference.purpose??null)===purpose&&!pending){
    pending=record;
    return new Promise(resolve=>{releasePending=resolve;});
   }
  },
 });
 async function step(seconds=.05,steps=2){
  const advancing=Promise.resolve(f.command({kind:'advance',seconds,steps,nightFastForward:false}));
  advancing.catch(()=>{});
  if(releasePending&&f.authority.nativeIntentProductionStatus().phase==='quiescing'){
   assert.equal(pending.committed,false);
   assert(!f.records.some(record=>record.resources.kind===4));
   heldAtExpiry=pending.resources.reference;
   releasePending();
   releasePending=null;
  }
  const result=await settle(f,advancing);
  for(const key of result.residency?.missing??[])f.command({kind:'addChunk',key});
  const snapshot=JSON.parse(result.snapshot);
  // Surface holds publication while a native world packet is prepared and adopted.
  const completed=f.records.findLast(record=>record.resources.nativeShieldCropExpiry?.completionSequence);
  if(completed&&!terminalFrame){
   await settle(f,completed.packet.presented);
   terminalFrame=f.host.inspect().nativeRouteFrame;
  }
  rig?.update(snapshot);
  await f.present();
  await f.present();
  const reference=f.records.findLast(record=>record.acquiredReference)?.acquiredReference;
  if(terminal&&reference?.kind===26&&reference.purpose!=='retreat'&&reference.endTime<=snapshot.elapsed&&snapshot.raid?.animals[0].targetId)
   await untilProduction(f,()=>f.records.some(record=>record.acquiredReference?.routeTicket===reference.worldBoundary.ticket));
  return snapshot;
 }
 try{
  let state=initial;
  for(let i=0;i<420&&state.elapsed<castAt-(terminal ? .100001 : 1e-8);i++)state=await step();
  if(terminal&&state.elapsed<castAt)state=await step(castAt-state.elapsed,1);
  const plant=state.plants.find(plant=>plant.id===state.raid.animals[0].targetId);
  const command={kind:'castShield',id:'sheltered-hyena-shield-expiry',x:plant.x+offset,z:plant.z};
  await settle(f,f.authority.prepareNativeStructureCommand(command));
  assert.equal((await settle(f,f.structureCommand(command))).value,true);
  await settle(f,f.authority.finishNativeStructureCommand(command));
  const cast=f.records.find(record=>record.resources.kind===3&&record.committed);
  assert(cast);
  const {polygonId}=checkpoint(f).nativeAuthorityCheckpoint.shieldOwners[0];
  if(terminal)await step(.05,1);
  let removal;
  for(let i=0;i<230&&!removal;i++){
   state=await step();
   removal=f.records.find(record=>record.resources.kind===4&&record.committed);
  }
  const acquired=f.records.findLast(record=>record.acquiredReference&&
   record.acquiredReference.worldBoundary.ticket<removal?.resources.ticket);
  assert(removal&&acquired);
  const animal=state.raid.animals[0];
  assert.equal(animal.status,status);
  assert.equal(acquired.acquiredReference.kind,kind);
  assert.equal(acquired.acquiredReference.purpose??null,purpose);
  if(pendingKind){
   assert(heldAtExpiry);
   assert.equal(acquired,pending);
   const acquiredReference=acquired.acquiredReference;
   assert.equal(heldAtExpiry.requestSequence,acquiredReference.requestSequence);
   assert.deepEqual([heldAtExpiry.bodyId,heldAtExpiry.targetId,heldAtExpiry.x,heldAtExpiry.z,heldAtExpiry.phase],
    [acquiredReference.bodyId,acquiredReference.targetId,acquiredReference.x,acquiredReference.z,acquiredReference.phase]);
  }
  assert.equal(removal.resources.retainsNativeAssignments,true);
  assert.equal(removal.resources.routeEffects.rows.length,0);
  assert.equal(removal.resources.nativeShield.polygonId,polygonId);
  assert(Math.abs(removal.commit.worldBoundary.effectiveTime-cast.commit.worldBoundary.effectiveTime-20)<1e-8);
  assert.deepEqual(state.spells,[]);
  await settle(f,removal.packet.presented);
  const frame=terminal?terminalFrame:f.host.inspect().nativeRouteFrame;
  const draw=frame.bindings.find(row=>row.nativeAnimalCrop?.kind===kind&&row.semantic==='relative');
  assert.deepEqual(frame.worldBoundary,removal.resources.worldBoundary);
  if(terminal){
   assert.equal(draw,undefined);
   const proof=removal.resources.nativeShieldCropExpiry;
   assert.equal(proof.attackId,acquired.cropBinding.attackId);
   assert.equal(proof.purpose??null,purpose);
   assert.equal(proof.bodyId,acquired.acquiredReference.bodyId);
   assert.equal(proof.strikeTicket,acquired.acquiredReference.worldBoundary.ticket);
   const hits=()=>state.events.filter(event=>event.type==='AnimalLogicalHit'&&event.attackId==='attack-'+proof.attackId);
   assert.deepEqual(hits().map(hit=>[hit.targetId,hit.simulationTime]),
    [[(purpose==='center'?'structure-':'plant-')+proof.targetId,removal.commit.worldBoundary.effectiveTime]]);
   state=await step();
   assert.equal(hits().length,1);
  }else{
   assert.deepEqual(draw.nativeAnimalCrop,acquired.cropBinding.preparedReference);
   if(pendingKind)assert(Math.abs(removal.commit.worldBoundary.effectiveTime-acquired.acquiredReference.worldBoundary.effectiveTime)<=.02000001);
   else assert(draw.relativeTime>0);
  }
  if(!terminal&&kind===27){
   assert.equal(animal.attackId,'attack-'+acquired.cropBinding.attackId);
   const impacts=()=>state.events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)&&event.attackId===animal.attackId);
   assert.deepEqual(impacts(),[]);
   for(let i=0;i<30&&!impacts().length;i++)state=await step();
   assert.deepEqual(impacts().map(event=>[event.type,event.targetId,event.presentation.shield]),
    [['AnimalLogicalHit',animal.targetId,null]]);
  }else if(!terminal){
   state=await step();
   assert(state.raid.animals[0].motionPhase>animal.motionPhase);
  }
  assert.deepEqual(f.faults,[]);
 }finally{releasePending?.();await f.close();stop?.abort();rig?.close();}
});

for(const variant of ['held strike','submitted fall','forged revocation','retained approach','resumed approach','pending exit'])test('Shield expiry during a Guardian handoff: '+variant,async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const initial=deserialize(source),options=savedNativeAuthorityOptions(source);
 const manifest={epoch:'guardian-shield-expiry',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);
  return {cx,cz,revision:1};
 })};
 const pendingExit=variant==='pending exit';
 let rig,lastStep,attackSubmitted=false,pending,staleAborted=false,expiryFrame;
 const f=await nativeProductionAuthority(initial,{...options,nativeWorkerLifecycle:true,
  drawCropCohort:true,getTerrainManifest:()=>manifest,
  async onPrepare(record,{signal}={}){
   if(record.kind.startsWith('animal-crop-')){
    const snapshot=f.snapshot();
    rig??=await originalRig(snapshot,manifest);
    rig.update(snapshot);
    await rig.prepare(record.resources,signal);
   }else if(record.resources.kind===4&&variant==='forged revocation'){
    const workday=record.resources.preparedWorkdayShield;
    const proof=workday?.guardian??record.resources.nativeShieldCropExpiry;
    const forged={...proof,revocation:proof.revocation+1};
    if(workday?.guardian)record.resources.preparedWorkdayShield=workdaySource({...workday,guardian:forged});
    else record.resources.nativeShieldCropExpiry=forged;
   }
  },
  onCommit(record,data){
   if(record.kind.startsWith('animal-crop-'))rig.commit(data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding,data);
  },
  onReady(record,{signal}={}){
   if(record.resources.kind===4)
    record.packet.presented.then(()=>{expiryFrame=f.host.inspect().nativeRouteFrame;},()=>{});
   if(pendingExit&&attackSubmitted&&!pending&&record.kind==='animal-crop-route'){
    pending=record;
    return new Promise(resolve=>{
     const aborted=()=>{staleAborted=true;resolve();};
     if(signal.aborted)aborted();else signal.addEventListener('abort',aborted,{once:true});
    });
   }
  }
 });
 async function step(){
  lastStep=await settle(f,Promise.resolve(f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false})));
  for(const key of lastStep.residency?.missing??[])f.command({kind:'addChunk',key});
  const state=JSON.parse(lastStep.snapshot);
  rig?.update(state);
  await f.present();
  await f.present();
  return state;
 }
 async function withAuthoredAssets(callback){
  const previous=globalThis.fetch;
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
  try{return await callback();}finally{globalThis.fetch=previous;}
 }
 try{
  await withAuthoredAssets(async()=>f.authority.enableBeastPhysics(undefined,
   {allowEmpty:true,structureTemplates:await loadAuthoredCenterTemplates(initial)}));
  let state=initial;
  const castAt=pendingExit?981.1:981.8;
  while(state.elapsed<castAt-1e-8)state=await step();
  const crop=state.plants.find(plant=>plant.id===state.raid.animals[0].targetId);
  const shield={kind:'castShield',id:'guardian-fall-shield',x:crop.x+12,z:crop.z};
  await settle(f,f.authority.prepareNativeStructureCommand(shield));
  const cast=await settle(f,f.structureCommand(shield));
  assert.equal(cast.value,true);
  await settle(f,f.authority.finishNativeStructureCommand(shield));
  const {polygonId}=checkpoint(f).nativeAuthorityCheckpoint.shieldOwners[0];
  const due=cast.elapsed+20;
  const resumed=variant==='resumed approach',approach=resumed||pendingExit||variant==='retained approach';
  const lead=resumed?14:pendingExit?8.15:approach?8:.75;
  while(state.elapsed+.1<due-lead)state=await step();
  const animal=state.raid.animals[0],sourceSequence=f.command({kind:'snapshot'}).sequence;
  const attack={kind:'castAttack',id:'guardian-interrupts-shield-strike',targetId:animal.id,x:animal.x,z:animal.z};
  const motion=f.records.findLast(record=>record.kind===(approach?'animal-crop-route':'animal-crop-strike')&&record.committed);
  assert(motion);
  if(approach)assert(motion.acquiredReference.worldBoundary.ticket<f.records.find(record=>record.resources.kind===3).resources.worldBoundary.ticket);
  await withAuthoredAssets(()=>f.authority.prepareBeastAttack({...attack,sequence:sourceSequence+1}));
  attackSubmitted=true;
  const impact=f.command(attack);
  assert.equal(impact.value,true,impact.rejection);
  while(!state.raid.animals[0].magicDown&&state.elapsed<due-.05)state=await step();
  assert.equal(state.raid.animals[0].magicDown.phase,'falling');
  const submitFall=resumed||pendingExit||variant==='submitted fall';
  if(submitFall){
   const {worldBoundary}=f.host.inspect().nativeRouteFrame;
   await settle(f,f.drawCropCohort(state.elapsed,worldBoundary));
  }
  const before=f.host.inspect().nativeRouteFrame;
  assert.equal(before.bindings.some(row=>row.nativeAnimalCrop?.kind===(approach?26:27)),!submitFall);
  const expire=async()=>{
   while(state.spells.length&&state.elapsed<due+.1)state=await step();
  };
  if(variant==='forged revocation'){
   await assert.rejects(expire(),/Invalid retained Shield expiry|Native shield expiry control-failed|Invalid prepared Guardian Shield source/);
   assert(f.records.some(record=>record.resources.kind===4&&!record.committed));
   assert.equal(state.spells.length,1);
   assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.ticket,before.worldBoundary.ticket);
   return;
  }
  await expire();
  assert.deepEqual(state.spells,[]);
  const removal=f.records.find(record=>record.resources.kind===4&&record.committed);
  assert(removal);
  const proof=removal.resources.preparedWorkdayShield?.guardian??removal.resources.nativeShieldCropExpiry;
  assert.equal(removal.resources.nativeShield.polygonId,polygonId);
  assert(Math.abs(removal.commit.worldBoundary.effectiveTime-due)<1e-8);
  await settle(f,removal.packet.presented);
  const frame=expiryFrame;
  assert.deepEqual(frame.worldBoundary,removal.commit.worldBoundary);
  assert.equal(lastStep.physicsPose.actorId,animal.id);
  if(pendingExit){
   assert(pending&&staleAborted);
   assert.equal(pending.committed,false);
   assert.equal(proof,undefined);
   assert.equal(removal.resources.retainsNativeAssignments,true);
   assert.deepEqual(frame.bindings,[]);
   assert.equal(lastStep.physicsPose.visualTransition,'recovery-exit');
   await untilProduction(f,()=>f.records.some(record=>record.kind==='animal-crop-route'&&record.committed&&record!==motion));
   const next=f.records.findLast(record=>record.kind==='animal-crop-route'&&record.committed);
   assert.equal(next.acquiredReference.bodyId,motion.acquiredReference.bodyId);
   assert.equal(next.acquiredReference.requestSequence,pending.resources.reference.requestSequence);
   for(const field of ['targetId','x','z','phase'])
    assert.equal(next.resources.reference[field],pending.resources.reference[field],field);
   assert(next.resources.worldBoundary.ticket>removal.resources.worldBoundary.ticket);
   await settle(f,next.packet.presented);
   assert.equal(qualifiedDraw(f).relativeTime,0);
   assert.equal(state.raid.animals[0].hitsRemaining,animal.hitsRemaining);
  }else if(resumed){
   const route=f.records.findLast(record=>record.kind==='animal-crop-route'&&record.committed);
   assert.equal(route.acquiredReference.purpose,'center');
   assert.equal(route.acquiredReference.bodyId,motion.acquiredReference.bodyId);
   assert.notEqual(route.acquiredReference.generation,motion.acquiredReference.generation);
   assert.equal(proof,undefined);
   assert.equal(removal.resources.retainsNativeAssignments,true);
   assert.equal(removal.resources.routeEffects.rows.length,0);
   assert.equal(lastStep.physicsPose.active,false);
   assert.deepEqual(frame.bindings.find(row=>row.nativeAnimalCrop)?.nativeAnimalCrop,route.cropBinding.preparedReference);
   assert.equal(state.events.filter(event=>event.type==='AnimalLogicalHit'&&event.targetId===crop.id).length,1);
   assert.equal(state.raid.animals[0].hitsRemaining,animal.hitsRemaining-1);
   assert((await step()).raid.animals[0].motionPhase>state.raid.animals[0].motionPhase);
  }else{
   assert.equal(proof.version,2);
   assert.equal(proof.hitAt,impact.elapsed);
   assert.deepEqual(proof.reference,motion.acquiredReference);
   assert.equal(proof.polygonId,polygonId);
   assert.deepEqual(frame.bindings,[]);
   assert.equal(lastStep.physicsPose.active,true);
   if(approach)assert.equal(state.raid.animals[0].magicDown.phase,'recovering');
   assert.equal(state.raid.animals[0].hitsRemaining,animal.hitsRemaining);
   assert.equal(state.plants.find(plant=>plant.id===crop.id).attackHitPoints,crop.attackHitPoints);
  }
  assert.equal(state.events.filter(event=>event.type==='GuardianMagicHit'&&event.targetId===animal.id).length,1);
  assert.deepEqual(f.faults,[]);
 }finally{await f.close();rig?.close();}
});

for(const {biome,variant,fixture,castAt} of [
 {biome:'Gran Rio',variant:'between impacts on the protected crop',fixture:'gran-rio712-shield-before-night',castAt:null},
 ...['away from the crop','approaching the crop border','after a saved protected strike','during a saved protected strike']
  .map(variant=>({biome:'Sabana',variant,fixture:'sabana714-d2-before-hyena-paid-crop-raid',castAt:variant.includes('saved protected strike')?988.8:null})),
 {biome:'Sabana',variant:'after expiry during a saved protected strike',fixture:'sabana714-d2-before-hyena-paid-crop-raid',castAt:988.8},
 ...['approaching the crop border','after a saved protected strike']
  .map(variant=>({biome:'Desert',variant,fixture:'desierto712-d1-paid-gate-before-night',castAt:406})),
 {biome:'Desert',variant:'after expiry during a saved protected strike',fixture:'desierto712-d1-paid-gate-before-night',castAt:403},
])test('an ordinary sheltered '+biome+' raid reloads and expires its Shield '+variant,async()=>{
 const desert=biome==='Desert';
 const covered=variant!=='away from the crop',striking=variant.includes('saved protected strike');
 const alreadyExpired=variant.startsWith('after expiry');
 const expiresBeforeHit=variant.startsWith('during')||alreadyExpired&&!desert;
 const source=gunzipSync(readFileSync(new URL('./fixtures/'+fixture+'.json.gz',import.meta.url))).toString();
 const capture=async (input,options,onReady)=>{
  const manifest={epoch:'shield-checkpoint',chunks:options.chunkKeys.map(key=>{
   const [cx,cz]=key.split(',').map(Number);
   return {cx,cz,revision:1};
  })};
  let rig,stop;
  const f=await nativeProductionAuthority(input,{...options,nativeWorkerLifecycle:true,emptyBeastPhysics:desert&&!input.raid,
   getTerrainManifest:()=>manifest,onReady,
   async onPrepare(record){
    if(record.kind.startsWith('animal-crop-')){
     const observed=f.snapshot();
     rig??=await originalRig(observed,manifest);
     rig.update(observed);
     await rig.prepare(record.resources);
    }else if(record.resources.nativeShieldCropStop){
     assert(covered);
     stop=await rig.prepareStop(record.resources);
    }
   },
   onCommit(record,data){
    if(record.kind.startsWith('animal-crop-'))rig.commit(data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding,data);
    else if(record.resources.nativeShieldCropStop){stop.commit(data);stop=null;}
   },
  });
  if(desert&&!input.raid)f.command({kind:'setNavigationView',view:options.navigationView});
  return {f,async step(seconds=.05,steps=2){
   const advance=await settle(f,Promise.resolve(f.command({kind:'advance',seconds,steps,nightFastForward:desert&&!input.raid})));
   for(const key of advance.residency?.missing??[])f.command({kind:'addChunk',key});
   const observation=JSON.parse(advance.snapshot);
   const retirement=f.records.findLast(record=>record.resources.kind===4&&record.resources.nativeShieldCropStop);
   if(retirement)await settle(f,retirement.packet.presented);
   if(rig)rig.update(desert?f.snapshot():observation);
   await f.present();
   return observation;
  },async close(){await f.close();stop?.abort();rig?.close();}};
 };
 let heldStrike,releaseStrike;
 const initial=deserialize(source),live=await capture(initial,{...savedNativeAuthorityOptions(source),nativeWorkerLifecycle:true},record=>{
  if(expiresBeforeHit&&!heldStrike&&record.kind==='animal-crop-strike'){
   heldStrike=record;
   return new Promise(resolve=>{releaseStrike=resolve;});
  }
 });
 let stored,oldRoute,cast,retiredPolygonId;
 try{
  for(let i=0;i<(desert?950:60)&&!oldRoute;i++){
   await live.step();
   oldRoute=live.f.records.find(row=>row.kind==='animal-crop-route'&&row.committed);
  }
  assert(oldRoute);
  await settle(live.f,oldRoute.packet.presented);
  let state=await live.step();
  for(let i=0;castAt&&i<400&&state.elapsed<(desert?castAt-.100001:castAt-1e-8);i++)state=await live.step();
  if(desert&&state.elapsed<castAt)state=await live.step(castAt-state.elapsed,1);
  const plant=state.plants.find(plant=>plant.id===state.raid.animals[0].targetId);
  const command={kind:'castShield',id:'sheltered-shield-checkpoint',x:plant.x+(covered?0:12),z:plant.z};
  await settle(live.f,live.f.authority.prepareNativeStructureCommand(command));
  const activation=await settle(live.f,live.f.structureCommand(command));
  assert.equal(activation.value,true,activation.rejection);
  await settle(live.f,live.f.authority.finishNativeStructureCommand(command));
  cast=live.f.records.find(row=>row.resources.kind===3&&row.committed);
  assert(cast);
  assert.equal(cast.resources.gateEffects.rows.length,0);
  const firstKind=striking?'animal-crop-strike':'animal-crop-route';
  for(let i=0;i<(striking?220:5);i++){
   state=await live.step();
   if(releaseStrike&&state.spells[0].remaining<=.95){
    releaseStrike();
    releaseStrike=null;
    await untilProduction(live.f,()=>heldStrike.committed);
   }
   const animal=state.raid.animals[0];
   if(striking&&animal.status==='attacking'&&animal.attackRemaining<animal.attackDuration-.15)break;
  }
  if(alreadyExpired){
   for(let i=0;i<20&&state.spells.length;i++)state=await live.step();
   assert.deepEqual(state.spells,[]);
   assert.equal(state.raid.animals[0].status,'attacking');
   const removal=live.f.records.find(row=>row.resources.kind===4&&row.committed);
   await settle(live.f,removal.packet.presented);
   retiredPolygonId=removal.resources.nativeShield.polygonId;
  }
  if(covered)oldRoute=live.f.records.findLast(row=>row.kind===firstKind&&row.committed);
  assert(oldRoute);
  const receipt=checkpoint(live.f);
  stored=prepareWorkerCheckpoint(receipt,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(stored.saved,true);
  assert.equal(stored.state.workerNativeAuthorityCheckpoint.workerLifecycle,1);
  assert.deepEqual(live.f.faults,[]);
 }finally{releaseStrike?.();await live.close();}

 const saved=serialize(stored.state),restored=deserialize(saved),options=savedNativeAuthorityOptions(saved);
 const savedAnimal=restored.raid.animals[0],savedSpell=restored.spells[0];
 const [owner]=options.nativeBootstrap.shieldOwners;
 const expired=restored.workerNativeAuthorityCheckpoint.expiredShieldStrike;
 if(alreadyExpired){
  assert.equal(expired.spell.id,savedAnimal.approachShieldId);
  assert.equal(expired.polygonId,retiredPolygonId);
  assert.equal(owner,undefined);
  for(const changed of [{attackId:expired.attackId+1},{expiredAt:restored.elapsed+1},{polygonId:options.nativeBootstrap.spatialState.polygons[0].id}]){
   const invalid=structuredClone(restored);
   Object.assign(invalid.workerNativeAuthorityCheckpoint.expiredShieldStrike,changed);
   assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/Expired Shield strike|expired Shield strike/);
  }
 }else if(covered){
  const invalid=structuredClone(restored),animal=invalid.raid.animals[0],tip=striking?animal:animal.path.at(-1);
  const dx=animal.approach.x-savedSpell.x,dz=animal.approach.z-savedSpell.z,radius=Math.hypot(dx,dz);
  animal.approach.x+=.15*dx/radius;
  animal.approach.z+=.15*dz/radius;
  tip.x=Math.fround(animal.approach.x);
  tip.z=Math.fround(animal.approach.z);
  await assert.rejects(capture(invalid,savedNativeAuthorityOptions(serialize(invalid))),/Saved native animal request rejected/);
 }
 const reload=await capture(restored,options);
 try{
  if(!alreadyExpired)assert.equal(owner.spellId,savedSpell.id);
  assert.equal(!!savedAnimal.approachShieldId,covered);
  const pendingCheckpoint=checkpoint(reload.f).nativeAuthorityCheckpoint;
  assert.deepEqual(pendingCheckpoint.shieldOwners,alreadyExpired?[]:[owner]);
  if(alreadyExpired)assert.deepEqual(pendingCheckpoint.expiredShieldStrike,expired);
  const acquiredRoute=()=>reload.f.records.find(row=>row.kind==='animal-crop-route'&&row.committed);
  const restoredStrike=()=>reload.f.records.find(row=>row.kind==='animal-crop-strike'&&row.committed);
  const acquired=striking?restoredStrike:acquiredRoute;
  await untilProduction(reload.f,acquired);
  const first=acquired();
  await settle(reload.f,first.packet.presented);
  const ref=first.acquiredReference,old=oldRoute.acquiredReference;
  assert.notEqual(ref.worldBoundary.authorityEpoch,old.worldBoundary.authorityEpoch);
  assert.equal(ref.worldBoundary.effectiveTime,restored.elapsed);
  assert.deepEqual([ref.bodyId,ref.actorId,ref.targetId,ref.x,ref.z,ref.yaw,ref.phase],
   [old.bodyId,old.actorId,old.targetId,savedAnimal.x,savedAnimal.z,savedAnimal.heading,savedAnimal.motionPhase]);
  assert(Math.abs(ref.endTime-old.endTime)<1e-8);
  const firstDraw=reload.f.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.kind===(striking?27:26)&&row.semantic==='relative');
  assert.deepEqual(firstDraw.nativeAnimalCrop,first.cropBinding.preparedReference);
  assert.equal(firstDraw.relativeTime,0);
  let state=await reload.step();
  if(alreadyExpired){
   assert.equal(nativeAnimalStrikeClipAge(ref,firstDraw.relativeTime),Math.fround(savedAnimal.attackDuration-savedAnimal.attackRemaining));
   const outcomes=()=>state.events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)&&event.attackId===savedAnimal.attackId);
   for(let i=0;i<65&&!outcomes().length;i++)state=await reload.step();
   assert.deepEqual(outcomes().map(event=>[event.type,event.targetId,event.reason]),
    [['AnimalLogicalMiss',savedAnimal.targetId,'shield-expired']]);
   assert.equal(state.raid.animals[0].hitsRemaining,savedAnimal.hitsRemaining-1);
   assert.equal(state.plants.find(plant=>plant.id===savedAnimal.targetId).attackHitPoints,
    restored.plants.find(plant=>plant.id===savedAnimal.targetId).attackHitPoints);
   const nextRoute=()=>reload.f.records.find(row=>row.kind==='animal-crop-route'&&row.committed);
   await untilProduction(reload.f,nextRoute);
   assert.equal(nextRoute().acquiredReference.bodyId,ref.bodyId);
   assert.equal(nextRoute().acquiredReference.targetId,ref.targetId);
   const after=checkpoint(reload.f).nativeAuthorityCheckpoint;
   assert.deepEqual(after.shieldOwners,[]);
   assert(!after.spatialState.polygons.some(polygon=>polygon.id===expired.polygonId));
   assert.equal(after.expiredShieldStrike,undefined);
   assert.deepEqual(reload.f.faults,[]);
   return;
  }
  if(striking){
   assert.equal('attack-'+first.cropBinding.attackId,savedAnimal.attackId);
   assert.equal(nativeAnimalStrikeClipAge(ref,firstDraw.relativeTime),Math.fround(savedAnimal.attackDuration-savedAnimal.attackRemaining));
   assert(state.raid.animals[0].attackRemaining<savedAnimal.attackRemaining);
   assert.equal(state.rng,restored.rng);
   assert.equal(savedSpell.remaining<savedAnimal.attackRemaining,expiresBeforeHit);
  }else assert(state.raid.animals[0].motionPhase>savedAnimal.motionPhase);
  assert.equal(state.raid.reservations[savedAnimal.reservation],savedAnimal.id);
  let removal;
  for(let i=0;i<230&&!removal;i++){
   state=await reload.step();
   removal=reload.f.records.find(row=>row.resources.kind===4&&row.committed);
  }
  assert(removal);
  assert.equal(removal.resources.nativeShield.polygonId,owner.polygonId);
  assert(Math.abs(removal.commit.worldBoundary.effectiveTime-cast.commit.worldBoundary.effectiveTime-20)<1e-8);
  assert.deepEqual(state.spells,[]);
  assert.deepEqual(checkpoint(reload.f).nativeAuthorityCheckpoint.shieldOwners,[]);
  if(desert){
   const hits=state.events.filter(event=>event.type==='AnimalLogicalHit'&&event.targetId===savedAnimal.targetId);
   assert.equal(hits.length,2);
   assert(hits.every(hit=>hit.presentation?.shield?.id===savedSpell.id));
   const gate=state.structures.find(s=>s.id==='structure-7');
   assert(gate?.gate);
   assert.deepEqual([gate.gateOpen,gate.hp,gate.status],[0,60,'intact']);
   assert.equal(state.plants.find(plant=>plant.id===savedAnimal.targetId).attackHits,
    restored.plants.find(plant=>plant.id===savedAnimal.targetId).attackHits);
   await settle(reload.f,removal.packet.presented);
   const draw=reload.f.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.purpose==='retreat');
   assert.equal(draw?.nativeAnimalCrop.bodyId,ref.bodyId);
  }else if(striking){
   const impacts=()=>state.events.filter(event=>['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)&&event.attackId===savedAnimal.attackId);
   if(expiresBeforeHit){
    await settle(reload.f,removal.packet.presented);
    const draw=reload.f.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeAnimalCrop?.kind===27&&row.semantic==='relative');
    assert.deepEqual(draw.nativeAnimalCrop,first.cropBinding.preparedReference);
    assert.equal(state.raid.animals[0].hitsRemaining,savedAnimal.hitsRemaining);
    assert.deepEqual(impacts(),[]);
    for(let i=0;i<30&&!impacts().length;i++)state=await reload.step();
    assert.equal(state.raid.animals[0].hitsRemaining,savedAnimal.hitsRemaining-1);
    assert.deepEqual(impacts().map(event=>[event.type,event.targetId,event.reason]),
     [['AnimalLogicalMiss',savedAnimal.targetId,'shield-expired']]);
   }else assert.deepEqual(impacts().map(event=>[event.type,event.targetId,event.presentation?.shield?.id]),
    [['AnimalLogicalHit',savedAnimal.targetId,savedSpell.id]]);
   assert.equal(state.plants.find(plant=>plant.id===savedAnimal.targetId).attackHits,
    restored.plants.find(plant=>plant.id===savedAnimal.targetId).attackHits);
  }else if(variant==='between impacts on the protected crop'){
   const atExpiry=state.raid.animals[0];
   assert.equal(atExpiry.status,'attacking');
   assert.equal(atExpiry.hitsRemaining,savedAnimal.hitsRemaining-1);
   const completed=state.events.filter(e=>e.type==='AnimalLogicalHit'&&e.targetId===savedAnimal.targetId);
   assert.deepEqual(completed.map(hit=>hit.presentation.shield?.id),[savedSpell.id]);
   assert(completed[0].simulationTime<removal.commit.worldBoundary.effectiveTime);
   assert.notEqual(completed[0].attackId,atExpiry.attackId);
   for(let i=0;i<200&&state.raid;i++)state=await reload.step();
   assert(!state.raid);
   const outcomes=state.events.filter(e=>e.type==='AnimalLogicalMiss'||e.type==='AnimalLogicalHit');
   assert.deepEqual(outcomes.map(e=>[e.attackId,e.targetId,e.reason]),[
    [completed[0].attackId,savedAnimal.targetId,undefined],[atExpiry.attackId,savedAnimal.targetId,'shield-expired']]);
   assert.equal(state.plants.find(p=>p.id===savedAnimal.targetId).attackHitPoints,
    restored.plants.find(p=>p.id===savedAnimal.targetId).attackHitPoints);
   assert.equal(state.events.filter(e=>e.type==='AnimalRetreating').length,1);
   assert.equal(state.events.filter(e=>e.type==='RaidEnded').length,1);
   for(const row of reload.f.records.filter(r=>r.cropBinding))assert.equal(row.cropBinding.reference.bodyId,ref.bodyId);
  }else if(covered){
   assert(removal.resources.nativeShieldCropStop?.removal);
   assert.equal(state.raid.animals[0].approachShieldId,null);
   await settle(reload.f,removal.packet.presented);
   const successor=()=>reload.f.records.find(row=>row.kind==='animal-crop-route'&&row!==first&&row.committed);
   await untilProduction(reload.f,successor);
   const after=successor().acquiredReference;
   assert.equal(after.bodyId,ref.bodyId);
   assert.equal(after.targetId,ref.targetId);
   assert.notEqual(after.generation,ref.generation);
  }else assert.deepEqual(qualifiedDraw(reload.f).nativeAnimalCrop,first.cropBinding.preparedReference);
  assert.equal(state.events.filter(event=>event.type==='SpellActivated'&&event.commandId==='sheltered-shield-checkpoint').length,1);
  assert.deepEqual(reload.f.faults,[]);
 }finally{await reload.close();}
});
