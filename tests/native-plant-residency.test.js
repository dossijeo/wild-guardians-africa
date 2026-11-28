import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {deserialize} from '../src/persistence/snapshots.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../src/simulation/fresh-worker-bootstrap.js';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createWorkerGameRuntime} from '../src/simulation/worker-game-runtime.js';
import {reconcileNativeWorldResources} from '../src/world/native-world-boundary.js';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';
import {preparedWorldDraw} from './helpers/remote-webgpu-fixture.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
const culture=catalog.find(row=>row.id==='mapungubwe');
const region='5,1',cell={cx:5,cz:1},prop='spatial:3:15:2';
const controlOptions=[
 {name:'a paid touch without a prop stages only the missing region',plain:true},
 {name:'the paid touch stages its exact prop removal after cold residency'},
 {name:'a missing suppression READY leaves the purchase and terrain unchanged',omitProof:true},
 {name:'a different suppression READY on the port cannot pay for the crop',alterProof:'prop'},
 {name:'an altered crop position in READY cannot pay for the crop',alterProof:'crop'}
];
const tick=()=>new Promise(resolve=>setImmediate(resolve));

for(const {name,plain=false,omitProof=false,alterProof=false} of controlOptions)test(name,async()=>{
 const {initial}=await prepareFreshWorkerBootstrapFromOptions(wasm,
  {seed:712,biome:'desierto',culture:culture.id,slotId:'native-plant-residency'},culture);
 assert(!initial.chunkKeys.includes(region));
 let state=deserialize(initial.snapshot);
 const id='cold-native-crop',point=plain?{x:230,z:40}:{x:233.25,z:36};
 const order={kind:'plant',id,species:'platano',...point,nearTouch:true};
 const {port1,port2}=new MessageChannel(),session='native-plant-terrain',epoch='plant-test-epoch';
 if(alterProof){
  const send=port2.postMessage.bind(port2);
  port2.postMessage=(message,transfer)=>{
   if(message.kind==='terrainProposalReady'&&message.nativePlantSuppression){
    const proof=message.nativePlantSuppression;
    message={...message,nativePlantSuppression:alterProof==='crop'?{...proof,crop:{...proof.crop,x:proof.crop.x+.125}}:
     {...proof,props:['spatial:3:15:3']}};
   }
   return send(message,transfer);
  };
 }
 const producer=createTerrainPublication({port:port1,session,epoch,retainRevisions:true});
 const errors=[],wire=[],inputs=[],graphical=[];
 let authority,runtime,held,releaseReady;
 const heldReady=new Promise(resolve=>{releaseReady=resolve;});
 const containsProp=messages=>messages.some(({payload})=>
  payload.instances?.some(slot=>slot.some(row=>row.id===prop)));
 const receiver=createConfirmedTerrainReceiver({port:port2,session,confirmedElapsed:state.elapsed,
  retainRevisions:true,autoBootstrap:true,residency:{replace(){},remove(){}},validateRevision(){},
  onError:error=>errors.push(error),prepareGraphicalBatch:()=>({valid:()=>true,commit:()=>true,abort(){}}),
  async prepareGraphicalProposal(messages,{proposedWorldBoundary,signal,nativePlantSuppression:suppression}){
   const at=proposedWorldBoundary.effectiveTime;
   const packet=await preparedWorldDraw({...authority,clock:{...authority.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},
    proposedWorldBoundary,0,signal);
   packet.presented.catch(()=>{});
   graphical.push({boundary:proposedWorldBoundary,containsProp:containsProp(messages),suppression});
   if(suppression){
    held={packet,boundary:proposedWorldBoundary,revision:authority.authority.farVisualRevision()};
    if(!omitProof&&!alterProof)await heldReady;
   }
   return {canonicalPropsUnmasked:true,preparedWorldBoundary:packet.preparedWorldBoundary,valid:packet.valid,
    ...(suppression&&!omitProof?{nativePlantSuppression:suppression}:{}),
    commit(proof){return packet.commit(proof?.worldBoundary??proposedWorldBoundary);},abort:packet.abort};
  }
 });
 async function until(predicate){
  for(let attempts=0;attempts<1200&&!predicate();attempts++){
   assert.deepEqual([...errors,...authority.errors,...authority.faults],[]);
   await tick();
  }
  assert(predicate(),'Expected the native plant transaction boundary');
 }
 async function settle(promise){
  let settled=false;
  const value=Promise.resolve(promise).finally(()=>{settled=true;});
  value.catch(()=>{});
  for(let attempts=0;attempts<1500&&!settled;attempts++)await authority.present();
  assert(settled,'Native plant preparation did not settle');
  return value;
 }
 async function publish(pending){
  const result=await settle(pending);
  producer.commit(result.sequence);
  await until(()=>receiver.ready(result.sequence));
  if(result.snapshot)state=JSON.parse(result.snapshot);
  receiver.confirm(result.sequence,result.elapsed);
  await authority.present();
  return result;
 }
 const command=value=>publish(authority.command(value));
 async function advanceTo(elapsed){
  while(state.elapsed+1e-8<elapsed){
   assert.deepEqual(state.pauses,[]);
   await command({kind:'advance',seconds:Math.min(.05,elapsed-state.elapsed),nightFastForward:false});
  }
 }
 async function structure(order){
  await settle(authority.authority.prepareNativeStructureCommand(order));
  const result=await settle(authority.structureCommand(order));
  assert.equal(result.value,true,result.rejection);
  await settle(authority.authority.finishNativeStructureCommand(order));
  return publish(result);
 }
 try{
  authority=await nativeProductionAuthority(state,{attach:false,chunkKeys:initial.chunkKeys,
   nativeWorkerLifecycle:true,emptyBeastPhysics:true,getTerrainManifest:producer.manifest,onTerrainChunk:producer.stage,
   prepareNativeTerrainResources:producer.prepareNativeWorldResources});
  producer.commit(0);
  await authority.attach();
  await publish({sequence:1,elapsed:state.elapsed,events:[]});
  await command({kind:'setNavigationView',view:initial.navigationView});
  const intro=await command({kind:'tutorialStart',seen:[]});
  await command({kind:'tutorialCommand',action:'dismiss',automatic:false,messageId:intro.value.presentation.id,
   variant:intro.value.presentation.variant??null});
  await advanceTo(1.3);
  await structure({kind:'placeStructure',id:'center',structure:{kind:'center',x:83.00000011278749,z:2.0645394727125677e-7,yaw:0}});
  await advanceTo(2.5);
  for(const [i,z] of [-7,-10].entries())
   assert.equal((await command({kind:'plant',id:'inner-'+i,species:'platano',x:87,z})).value,true);
  await advanceTo(4.8);
  await structure({kind:'buildWallChain',id:'enclosure',material:'zarzas',capacityLimit:true,
   points:[[84,-5],[90,-5],[90,-13],[84,-13],[84,-5]],options:{smooth:false,snap:false,requireComplete:true}});
  const before=await command({kind:'snapshot',visualTerrain:true,visualRecoveryOnly:true});
  const beforeSuppression=[...state.suppressed],beforeBalance={n:'270',d:'1'};
  const client={ready:Promise.resolve(),submit(request){
   const result=(async()=>{
    const value=await command({...request,visualTerrain:true,visualRecoveryOnly:true});
    wire.push({request,value});
    return value;
   })();
   return {accepted:true,result};
  },dispose(){}};
  const world={createConfirmedReceiver(){
   let sequence=before.sequence;
   return {accept(message,meta){
    assert.equal(message.sequence,++sequence);
    assert.equal(Object.hasOwn(message,'plantPlacementRegions'),false);
    assert.equal(Object.hasOwn(message,'plantTerrainRetry'),false);
    if(meta.presentationInput!==undefined)inputs.push([sequence,meta.presentationInput]);
    return {accepted:true};
   },status(){return {sequence,lastElapsed:state.elapsed};}};
  }};
  runtime=createWorkerGameRuntime({client,world,session,startupSuspended:true});
  await runtime.start();
  const purchase=runtime.submit(order,{presentationInput:17});
  purchase.catch(()=>{});
  if(plain){
   const placed=await purchase;
   assert.equal(placed.value,true);
   const [,probe,residency]=wire.map(({value})=>value);
   assert.deepEqual(wire.map(({request})=>request.kind),['snapshot','plant','addChunk','plant']);
   assert.equal(probe.value,null);
   assert.deepEqual(probe.events,[]);
   assert.deepEqual(JSON.parse(probe.snapshot).ledger.balance,beforeBalance);
   assert.deepEqual(residency.nativeWorldResources.map(row=>[row.kind,row.chunks]),[[6,[cell]]]);
   assert.equal(placed.nativeWorldResources,undefined);
   assert.deepEqual(placed.terrainCheckpoint.nativeWorldBoundary,residency.terrainCheckpoint.nativeWorldBoundary);
   assert.deepEqual(state.suppressed,beforeSuppression);
   assert.deepEqual(state.ledger.balance,{n:'120',d:'1'});
   assert.deepEqual(inputs,[[placed.sequence,17]]);
   assert.equal((await runtime.submit(order)).value,false);
   assert.deepEqual([...errors,...authority.errors,...authority.faults],[]);
   return;
  }
  if(!omitProof&&!alterProof){
   await until(()=>held);
   assert.equal(state.plants.length,2);
   assert.deepEqual(state.ledger.balance,beforeBalance);
   assert.deepEqual(state.suppressed,beforeSuppression);
   assert.deepEqual(inputs,[]);
   assert.equal(producer.status().staged,0);
   for(let i=0;i<3;i++)await authority.present();
   assert.equal(authority.authority.farVisualRevision(),held.revision);
   assert.notDeepEqual(authority.host.inspect().nativeRouteFrame.worldBoundary,held.boundary);
   releaseReady();
  }
  if(omitProof||alterProof){
   await assert.rejects(purchase,/Native plant lacks its retained suppression proof/);
   const residency=wire.at(-1).value;
   assert.equal(residency.nativeWorldResources[0].kind,6);
   await publish(authority.authority.execute({kind:'snapshot',sequence:residency.sequence+1,nativeAuthorityCheckpoint:true}));
   assert.deepEqual(state.ledger.balance,beforeBalance);
   assert.equal(state.ledger.entries[id],undefined);
   assert.deepEqual(state.suppressed,beforeSuppression);
   assert.equal(state.plants.length,2);
   assert.equal(authority.authority.farVisualRevision(),held.revision);
   assert.deepEqual(authority.host.inspect().nativeRouteFrame.worldBoundary,residency.terrainCheckpoint.nativeWorldBoundary);
   assert.deepEqual(inputs,[]);
  }else{
   const placed=await purchase;
   assert.equal(placed.value,true);
   await settle(held.packet.presented);
   const [,probe,residency]=wire.map(({value})=>value);
   assert.deepEqual(wire.map(({request})=>request.kind),['snapshot','plant','addChunk','plant']);
   assert.equal(probe.value,null);
   assert.equal(probe.nativeWorldResources,undefined);
   assert.deepEqual(probe.events,[]);
   assert.deepEqual(JSON.parse(probe.snapshot).ledger.balance,beforeBalance);
   assert.deepEqual(residency.nativeWorldResources.map(row=>[row.kind,row.chunks]),[[6,[cell]]]);
   const [terrain]=placed.nativeWorldResources;
   assert.deepEqual([terrain.kind,terrain.chunks],[9,[cell]]);
   assert.equal(terrain.worldBoundary.ticket,residency.terrainCheckpoint.nativeWorldBoundary.ticket+1);
   assert.deepEqual(reconcileNativeWorldResources({publication:placed,admitted:receiver.admittedBoundary(placed.sequence),
    previous:residency.terrainCheckpoint.nativeWorldBoundary}),held.boundary);
   assert.deepEqual(authority.host.inspect().nativeRouteFrame.worldBoundary,held.boundary);
   assert.deepEqual(state.ledger.balance,{n:'120',d:'1'});
   assert.deepEqual(state.suppressed,[...beforeSuppression,prop]);
   assert.equal(state.plants.length,3);
   assert.deepEqual(placed.events.filter(event=>event.type==='CropPlaced').map(event=>event.commandId),[id]);
   assert.deepEqual(inputs,[[placed.sequence,17]]);
   assert.deepEqual(graphical.find(row=>row.boundary.ticket===terrain.worldBoundary.ticket),{
    boundary:held.boundary,containsProp:false,suppression:{version:1,commandId:id,props:[prop],crop:state.plants.at(-1)}
   });
   assert(graphical.find(row=>row.boundary.ticket===residency.terrainCheckpoint.nativeWorldBoundary.ticket)?.containsProp);
   const duplicate=await runtime.submit(order);
   assert.equal(duplicate.value,false);
   assert.equal(duplicate.nativeWorldResources,undefined);
   const checkpoint=await command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   assert.deepEqual(state.ledger.balance,{n:'120',d:'1'});
   assert.equal(checkpoint.nativeAuthorityCheckpoint.spatialState.removedProps
    .filter(row=>row.group===3&&row.gx===15&&row.gz===2).length,1);
  }
  assert.deepEqual([...errors,...authority.errors,...authority.faults],[]);
 }finally{
  releaseReady();
  runtime?.dispose();
  await authority?.close();
  producer.dispose();
  receiver.dispose();
 }
});
