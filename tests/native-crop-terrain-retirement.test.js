import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {reconcileNativeWorldResources} from '../src/world/native-world-boundary.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';
import {originalRig} from './helpers/native-animal-crop-rig.js';
import {flush} from './helpers/remote-webgpu-fixture.js';
import {nativeFrameReadiness} from '../src/rendering/webgpu-frame-recovery.js';
import {sameNativeAnimalCropReference} from '../src/world/native-animal-crop-resource.js';
import {sameNativeWorldBoundary} from '../src/world/native-world-boundary.js';

test('an acquired Rhino strike retires after a streamed region with its same-world replacement',async()=>{
 const input=new URL('./fixtures/desierto712-d5-enclosed-rhino-live-crops-before-raid.json.gz',import.meta.url);
 const raw=gunzipSync(readFileSync(input)).toString(),initial=deserialize(raw),saved=savedNativeAuthorityOptions(raw);
 const key='5,1',coord=[5,1];
 const kind=27;
 assert(!saved.chunkKeys.includes(key));
 const {port1,port2}=new MessageChannel(),session='rhino-adding-region',epoch='rhino-terrain',errors=[];
 const producer=createTerrainPublication({port:port1,session,epoch,retainRevisions:true});
 let f,rig,recordedRoute,packet,holdReady,received,surface,retired,releaseSuccessor;
 const readyHeld=new Promise(resolve=>{holdReady=resolve;});
 const successorHeld=new Promise(resolve=>{releaseSuccessor=resolve;});
 const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:initial.elapsed,retainRevisions:true,autoBootstrap:true,
  residency:{replace(){},remove(){}},onError:error=>errors.push(String(error)),validateRevision(){},
  prepareGraphicalBatch:async()=>({valid:()=>true,commit:()=>true,abort(){}}),
  async prepareGraphicalProposal(messages,{signal,proposedWorldBoundary,retainsNativeAssignments}){
   assert.equal(retainsNativeAssignments,true);
   assert.deepEqual(messages.map(({payload})=>[payload.cx,payload.cz]),[coord]);
   const at=proposedWorldBoundary.effectiveTime;
   f.client.beginFrame({nativeWorldBoundary:proposedWorldBoundary});
   const encoder=f.client.device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:[{
    view:f.client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'
   }]});
   pass.setPipeline(f.pipeline);pass.setBindGroup(0,recordedRoute.cropGroup);pass.draw(3);pass.end();f.client.device.queue.submit([encoder.finish()]);
   packet=await f.client.prepareNativeWorldFrame({nativeWorldBoundary:proposedWorldBoundary,
    clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},{signal});
   packet.presented.catch(()=>{});received=proposedWorldBoundary;
   await readyHeld;
   return {canonicalPropsUnmasked:true,preparedWorldBoundary:packet.preparedWorldBoundary,
    valid:packet.valid,commit:()=>packet.commit(proposedWorldBoundary),abort:packet.abort};
  }
 });
 const yieldTask=()=>new Promise(resolve=>setImmediate(resolve));
 async function until(predicate,{limit=1000}={}){
  for(let i=0;i<limit;i++){
   if(predicate())return;
   assert.deepEqual([...errors,...f.faults,...f.errors],[]);
   await f.present();await yieldTask();
  }
  throw Error('Timed out at boundary');
 }
 async function apply(publication){
  producer.commit(publication.sequence);
  await until(()=>receiver.ready(publication.sequence));
  receiver.confirm(publication.sequence,publication.elapsed);
 }
 function surfaceWithResidency(publication,admitted,previous,roster){
  const source=readFileSync(new URL('../src/rendering/webgpu-world-surface.js',import.meta.url),'utf8');
  const start=source.indexOf('const nativeFrameState=');
  const hooks=source.slice(start,source.indexOf('if(state&&pipelineAdmission)',start));
  return new Function('publication','admitted','previous','roster','nativeFrameReadiness','sameNativeWorldBoundary','sameNativeAnimalCropReference','reconcileNativeWorldResources',`
    let required=admitted.nativeWorldBoundary;
    const remoteGpu={requiredNativeWorldBoundary:()=>required},temporal=true,recoveringPublication=false;
    const terrain={status:()=>({}),admittedBoundary:()=>admitted};
    let closed=false,preparedNativeWorldBoundary=previous,retainedCropWorld=null,nativeGateProposal=null;
    let nativeResumeTarget=null,nativeRejectedFrame=null,nativeRouteRejected=false,nativeRoutePreparations=0,nativeRouteResourceRevision=1;
    let timelineRecovering=false,wakes=0;
    const onPresentationReady=()=>wakes++,nativeShieldWorldKind=()=>false,acquiredDirectWorldPublication=()=>false;
    ${hooks}
    acceptPreparedNativeTerrain(publication);
    return {reject:retainRejectedNativeFrame,retire:onNativeCropStrikeRetired,readiness:nativeDrawReadiness,
     arriveHome(captured,boundary){retainCropAtHomeArrival(captured,boundary);preparedNativeWorldBoundary=required=boundary;},
     wakes:()=>wakes,revision:()=>nativeRouteResourceRevision};
   `)(publication,admitted,previous,roster,nativeFrameReadiness,sameNativeWorldBoundary,sameNativeAnimalCropReference,reconcileNativeWorldResources);
 }
 try{
  f=await nativeProductionAuthority(initial,{...saved,attach:false,emptyBeastPhysics:true,
   getTerrainManifest:()=>producer.manifest(),prepareNativeTerrainResources:producer.prepareNativeWorldResources,
   onTerrainChunk:producer.stage,
   async onPrepare(record){
    if(recordedRoute)await successorHeld;
    await flush();
    const source=f.snapshot();
    rig??=await originalRig(structuredClone(source),producer.manifest(),{onNativeCropStrikeRetired(ref){retired=ref;surface?.retire(ref);}});
    rig.update(structuredClone(source));
    await rig.prepare(record.resources);
   },
   onCommit(record,receipt){
    const proof=receipt.nativeAnimalCropRouteBinding??receipt.nativeAnimalCropStrikeBinding;
    rig.commit(proof,receipt);
    if(!recordedRoute&&proof.reference.kind===kind)recordedRoute={...record,proof};
   }
  });
  await apply({sequence:0,elapsed:initial.elapsed});
  await f.attach();await apply({sequence:1,elapsed:initial.elapsed});
  for(let i=0;i<1600&&!recordedRoute;i++){
   const publication=await f.command({kind:'advance',seconds:.05,steps:4,nightFastForward:true});
   await apply(publication);
   const state=JSON.parse(publication.snapshot);
   if(rig)rig.update(structuredClone(state));
   await f.present();
  }
  assert(recordedRoute);
  const reference=recordedRoute.proof.reference;
  assert.deepEqual([reference.kind,reference.purpose],[kind,'center']);
  await until(()=>f.host.inspect().nativeRouteFrame?.bindings.some(binding=>binding.nativeAnimalCrop?.kind===kind));
  const oldDraw=f.host.inspect().nativeRouteFrame;
  const before=f.command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true});await apply(before);
  let result,failure;
  const pending=f.command({kind:'addChunk',key,visualTerrain:true,visualRecoveryOnly:true});
  pending.then(value=>{result=value;},error=>{failure=error;});
  await until(()=>received||result||failure);
  assert.ifError(failure);assert.equal(result,undefined);
  assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,oldDraw.worldBoundary);
  assert.equal(producer.manifest().chunks.some(row=>row.cx===5&&row.cz===1),false);
  holdReady();await until(()=>result||failure);
  assert.ifError(failure);
  assert.equal(result.elapsed,before.elapsed);
  assert.equal(result.terrainCheckpoint.chunks.length,before.terrainCheckpoint.chunks.length+1);
  assert.equal(result.nativeWorldResources[0].kind,6);
  assert.deepEqual(result.terrainCheckpoint.nativeWorldBoundary,received);
  const beforeActor=JSON.parse(before.snapshot).raid.animals[0],afterActor=JSON.parse(result.snapshot).raid.animals[0];
  assert.deepEqual(afterActor,beforeActor);
  await apply(result);await f.present();await packet.presented;
  const admitted=receiver.admittedBoundary(result.sequence);
  assert.deepEqual(reconcileNativeWorldResources({publication:result,admitted,previous:oldDraw.worldBoundary}),received);
  const newDraw=f.host.inspect().nativeRouteFrame;
  assert.deepEqual(newDraw.worldBoundary,received);
  const routeOf=frame=>frame.bindings.find(row=>row.nativeAnimalCrop?.kind===kind);
  assert.deepEqual(routeOf(newDraw).nativeAnimalCrop,routeOf(oldDraw).nativeAnimalCrop);
  const advance=await f.command({kind:'advance',seconds:.05,nightFastForward:true});await apply(advance);

  surface=surfaceWithResidency(result,admitted,oldDraw.worldBoundary,rig);
  const wrongSource=surfaceWithResidency(result,admitted,oldDraw.worldBoundary,{nativeCropReference:()=>null});
  const homeArrival={...received,ticket:received.ticket+2,effectiveTime:advance.elapsed};
  const sameCapture=surfaceWithResidency(result,admitted,oldDraw.worldBoundary,rig);
  const foreignCapture=surfaceWithResidency(result,admitted,oldDraw.worldBoundary,rig);
  sameCapture.arriveHome(reference,homeArrival);
  foreignCapture.arriveHome({...reference,generation:reference.generation+1},homeArrival);
  const revision=surface.revision();
  let hit,obsolete;
  for(let i=0;i<Math.ceil((reference.endTime-advance.elapsed)/.05)+8&&!hit;i++){
   const next=await f.command({kind:'advance',seconds:.05,nightFastForward:false});
   await apply(next);
   if(next.events.some(item=>item.type==='AnimalLogicalHit'))hit=next;
   else rig.update(JSON.parse(next.snapshot));
  }
  assert(hit);
  const hits=hit.events.filter(item=>item.type==='AnimalLogicalHit');
  assert.deepEqual(hits.map(event=>event.attackId),['attack-'+recordedRoute.proof.attackId]);
  const metadata={nativeWorldBoundary:received,clock:{...f.clock,elapsed:hit.elapsed,safeUntil:hit.elapsed,paused:true,segments:[]}};
  f.frame(1,metadata,[recordedRoute.cropGroup]).catch(error=>{obsolete=error;});
  await until(()=>obsolete);
  assert.equal(obsolete.code,'remote-frame-native-route-obsolete');
  assert.equal(obsolete.resourcePreparationsRetained,true);
  assert(surface.reject(obsolete,{nativeRouteResourceRevision:revision}));
  assert(wrongSource.reject(obsolete,{nativeRouteResourceRevision:wrongSource.revision()}));
  assert.equal(surface.readiness(),'waiting');
  surface.retire({...reference,generation:reference.generation+1});
  assert.equal(surface.readiness(),'waiting');
  rig.update(JSON.parse(hit.snapshot));
  assert(sameNativeAnimalCropReference(retired,reference));
  assert.equal(surface.readiness(),'ready');
  assert.equal(surface.wakes(),1);
  wrongSource.retire(reference);
  assert.equal(wrongSource.readiness(),'waiting');
  assert.equal(wrongSource.wakes(),0);
  assert(sameCapture.reject(obsolete,{nativeRouteResourceRevision:revision}));
  assert(foreignCapture.reject(obsolete,{nativeRouteResourceRevision:revision}));
  assert.equal(sameCapture.readiness(),'waiting');
  sameCapture.retire(reference);
  foreignCapture.retire(reference);
  assert.equal(sameCapture.readiness(),'ready');
  assert.equal(sameCapture.wakes(),1);
  assert(sameCapture.reject(obsolete,{nativeRouteResourceRevision:revision}));
  assert.equal(sameCapture.readiness(),'ready');
  assert.equal(foreignCapture.readiness(),'waiting');
  assert.equal(foreignCapture.wakes(),0);
  surface.retire(reference);
  assert.equal(surface.wakes(),1);
  assert(surface.reject(obsolete,{nativeRouteResourceRevision:revision}));
  assert.equal(surface.readiness(),'ready');
  let replacement,drawError;
  f.frame(2,metadata).then(value=>{replacement=value;},error=>{drawError=error;});
  await until(()=>replacement||drawError);
  assert.ifError(drawError);
  const replacementFrame=f.host.inspect().nativeRouteFrame;
  assert(replacementFrame.sequence>newDraw.sequence);
  assert.deepEqual(replacementFrame.worldBoundary,received);
  assert.equal(replacementFrame.bindings.some(binding=>binding.nativeAnimalCrop),false);
  assert.deepEqual([...f.errors,...f.faults,...errors],[]);
 }finally{holdReady();await f?.close();releaseSuccessor();rig?.close();producer.dispose();receiver.dispose();}
});
