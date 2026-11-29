import {createConfirmedTimelinePump} from '../src/rendering/confirmed-timeline-pump.js';
import {copyNativeAnimalCropProposal} from '../src/world/native-animal-crop-resource.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {confirmedAnimalPoses} from '../src/rendering/confirmed-animal-poses.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';

for(const posture of ['entering','walking'])test(`Guardian impact hands an acquired ${posture} approach through Rapier and back to the same native body`,async()=>{
 const source=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d2-before-hyena-paid-crop-raid.json.gz',import.meta.url))).toString();
 const options=savedNativeAuthorityOptions(source);
 const manifest={epoch:'sheltered-guardian-impact',chunks:options.chunkKeys.map(key=>{
  const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:1};
 })};
 const events=new Map(),requests=new Map(),acquired=[];
 let state=deserialize(source),rig,replacementRequested=false,poses=new Map(),sequence=-1;
 const surface=surfaceControl({
  getRig:()=>rig,getBoundary:()=>f.host.inspect().nativeRouteFrame.worldBoundary,
  async prepare(resources){
   const request=requests.get(resources.worldBoundary.ticket);
   request.prepared={at:state.elapsed,sequence,poses};
   rig??=await originalRig(state,manifest,{contention:'post-strike',onNativeCropApproachInterrupted:surface.interrupt});
   await rig.prepare(resources);
  },
  readiness(){replacementRequested=true;}
 });
 const f=await nativeProductionAuthority(state,{...options,emptyBeastPhysics:true,getTerrainManifest:()=>manifest,
  onPrepare(record,opts){
   requests.set(record.resources.worldBoundary.ticket,{at:state.elapsed,poses,minSequence:record.minSequence,reference:record.resources.reference});
   return surface.prepare(record.resources,record.resources.reference.kind,opts);
  },
  onCommit(_record,data){
   const proof=data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding;
   rig.commit(proof,data);
   acquired.push(proof);
  }
 });
 function publish(reply){
  state=JSON.parse(reply.snapshot);
  sequence=reply.sequence;
  for(const event of reply.events)events.set(event.id,event);
  poses=confirmedAnimalPoses(reply,state);
  rig?.setPoses(poses);
  rig?.update(structuredClone(state));
  surface.publish(sequence);
 }
 async function advance(){
  const reply=await f.command({kind:'advance',seconds:.025,steps:2,nightFastForward:false});
  for(const key of reply.residency?.missing??[])f.command({kind:'addChunk',key});
  publish(reply);
  await f.present();
  return reply;
 }
 const clock=()=>({...f.clock,elapsed:state.elapsed,safeUntil:state.elapsed,paused:true,segments:[]});
 let outstanding;
 try{
  for(let step=0;step<500;step++){
   await advance();
   if(f.host.inspect().nativeRouteFrame?.bindings[0]?.relativeTime>.35&&
      state.raid?.animals[0].status===posture)break;
  }
  assert.equal(acquired.length,1);
  const [first]=acquired,animal=state.raid.animals[0],record=f.records.find(entry=>entry.committed),
   {worldBoundary}=first.reference,budget=animal.hitsRemaining;
  const balance=structuredClone(state.ledger.balance);
  assert.equal(first.reference.kind,26);assert.equal(animal.species,'hyena');
  assert.equal(animal.status,posture);
  assert.equal(animal.targetId,'plant-14');
  outstanding=f.frame(0,{nativeWorldBoundary:worldBoundary,clock:clock()},[record.cropGroup]);
  const obsolete=assert.rejects(outstanding,{code:'remote-frame-native-route-obsolete'});
  obsolete.catch(()=>{});
  for(let tick=0;tick<100&&f.host.inspect().pendingSequence===null;tick++)await new Promise(resolve=>setImmediate(resolve));
  assert.notEqual(f.host.inspect().pendingSequence,null);
  const command={kind:'castAttack',id:'paid-hyena-native-guardian',x:animal.x,z:animal.z,targetId:animal.id};
  const checkpoint=f.command({kind:'snapshot'}),previousFetch=globalThis.fetch;
  try{
   globalThis.fetch=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
   await f.authority.prepareBeastAttack({...command,sequence:checkpoint.sequence+1});
  }finally{globalThis.fetch=previousFetch;}
  const hit=f.command(command);publish(hit);
  assert.equal(hit.value,true);
  assert.equal(hit.saveAvailable,false);
  assert.deepEqual(hit.events.map(event=>event.type),['GuardianMagicHit','SpellActivated']);
  assert.equal(state.raid.animals[0].targetId,null);
  assert.equal(state.raid.animals[0].hitsRemaining,budget);
  assert.equal(state.raid.animals[0].magicHealth,28);
  assert.deepEqual(state.ledger.balance,balance);
  assert.equal(rig.nativeCropLease(),null);
  assert.equal(surface.revision(),2);
  assert.equal(replacementRequested,true);
  await f.present();await obsolete;await f.client.whenFrameSettled();
  assert.equal(f.host.inspect().pendingSequence,null);
  const next=f.frame(0,{nativeWorldBoundary:worldBoundary,clock:clock()});
  await f.present();await next;
  assert.deepEqual(f.host.inspect().nativeRouteFrame.bindings,[]);
  const repeated=f.command(command);publish(repeated);
  assert.equal(repeated.value,false);assert.deepEqual(repeated.events,[]);
  assert.equal(state.commandIds.filter(id=>id===command.id).length,1);
  let ragdoll=false,checkedPending=false;
  for(let step=0;step<2200&&state.raid;step++){
   await advance();
   if(poses.get(animal.id)?.active&&poses.get(animal.id).visualTransition!=='recovery-exit')ragdoll=true;
   if(surface.waiting()){
    assert.equal(poses.get(animal.id)?.visualTransition,'recovery-exit');
    if(!checkedPending){
     const {reference}=Array.from(requests.values()).at(-1);
     assert.equal(rig.guardianRecoveryExitPending(reference),true);
     assert.equal(rig.guardianRecoveryExitPending({...reference,bodyId:reference.bodyId+1}),false);
     assert.equal(rig.guardianRecoveryExitPending({...reference,targetId:reference.targetId+1}),false);
     assert.equal(rig.guardianRecoveryExitPending({...reference,yaw:reference.yaw+.1}),false);
     checkedPending=true;
    }
   }
  }
  assert.equal(ragdoll,true);
  assert.equal(checkedPending,true);
  const successor=acquired[1].reference,request=requests.get(acquired[1].preparedReference.worldBoundary.ticket);
  assert.equal(successor.bodyId,first.reference.bodyId);
  assert.equal(successor.actorId,first.reference.actorId);
  assert.notEqual(successor.generation,first.reference.generation);
  const program=f.records.find(entry=>entry.resources.reference===request.reference).resources;
  assert.equal(program.rows[14],posture==='entering'?1:0);
  if(posture==='walking')for(let i=14;i<program.rows.length;i+=16)assert.equal(program.rows[i],0);
  assert.equal(request.poses.get(animal.id).visualTransition,'recovery-exit');
  assert.equal(request.prepared.poses.has(animal.id),false);
  assert(request.prepared.at>request.at);
  assert(request.prepared.sequence>=request.minSequence);
  assert.equal(state.raid,null);
  assert.deepEqual(acquired.map(proof=>proof.reference.kind),[26,26,27,26,27,26,27,26]);
  assert(acquired.every(proof=>proof.reference.bodyId===first.reference.bodyId));
  const types=[...events.values()].map(event=>event.type);
  assert.equal(types.filter(type=>type==='GuardianMagicHit').length,1);
  assert.equal(types.filter(type=>type==='AnimalLogicalHit').length,budget);
  assert.equal(types.filter(type=>type==='RaidEnded').length,1);
  assert.deepEqual(f.faults,[]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{outstanding?.catch(()=>{});surface.close();rig?.close();await f.close();}
});
function surfaceControl({getRig,getBoundary,prepare,readiness}){
 const source=readFileSync(new URL('../src/rendering/webgpu-world-surface.js',import.meta.url),'utf8');
 const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
 let sequence=-1;
 const stream={status:()=>({sequence}),nextTimelineBoundary(){},advanceNextTimelineBoundary(){},
  lastConfirmedClockSegments(){},timelineStatus(){}};
 const timelinePump=createConfirmedTimelinePump({stream});
 const control=new Function('stream','timelinePump','getRig','getBoundary','copyNativeAnimalCropProposal',
  'sameNativeWorldBoundary','prepareNativeResources','onPresentationReady',`
   let closed=false,nativeRouteResourceRevision=1,nativeRouteRejected=false;
   let roster=null,preparedNativeWorldBoundary=null;
   ${slice('const nativePublicationWaiters=', 'const nativeFrameState=')}
   ${slice('function onNativeCropApproachInterrupted(', 'function retainRejectedNativeFrame(')}
   ${slice('async function prepareAnimalCropResources(', 'const prepareNativeAnimalCropRouteResources=')}
   return {
    interrupt(reference){preparedNativeWorldBoundary=getBoundary();onNativeCropApproachInterrupted(reference);},
    publish(){roster=getRig();wakeNativePublications();},
    prepare:prepareAnimalCropResources,
    revision:()=>nativeRouteResourceRevision,
    waiting:()=>nativePublicationWaiters.size,
    close(){closed=true;wakeNativePublications(new Error('Surface closed'));}
   };
  `)(stream,timelinePump,getRig,getBoundary,copyNativeAnimalCropProposal,sameNativeWorldBoundary,prepare,readiness);
 return {...control,publish(newSequence){
  if(!Number.isSafeInteger(newSequence)||newSequence<sequence)throw Error('Invalid applied publication sequence '+newSequence);
  sequence=newSequence;control.publish();
 }};
}
