import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {newGame} from '../src/simulation/game.js';
import {serialize} from '../src/persistence/snapshots.js';
import {createConfirmedHudReceiver} from '../src/simulation/confirmed-hud-receiver.js';
import {readFileSync} from 'node:fs';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {freshNativeAuthorityOptions} from '../src/simulation/fresh-native-authority.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';

test('real host publishes ordinary HUD changes without snapshots and retains explicit save snapshots',async()=>{
 const state=newGame({seed:900}),initial=serialize(state),saved={self:globalThis.self,postMessage:globalThis.postMessage,close:globalThis.close,harness:globalThis.__hudOnlyHostHarness},messages=[],visual=[],seen=[];let count=0;
 globalThis.self={};globalThis.postMessage=value=>messages.push(value);globalThis.close=()=>{};globalThis.__hudOnlyHostHarness={client:options=>({ready:Promise.resolve(),submit(command){const sequence=++count;if(sequence>1)state.time=sequence;return {accepted:true,sequence,result:Promise.resolve({kind:'result',session:options.session,sequence,snapshot:serialize(state),elapsed:state.elapsed,pauses:[...state.pauses],events:[],physicsPose:null,residency:{missing:[]},saveAvailable:true,terrainChanged:false,value:command.kind})};},dispose(){},status(){return {state:'ready'};}})};
 const plugin={name:'hud-authority',setup(builder){builder.onResolve({filter:/simulation-authority-client\.js$/},()=>({path:'authority',namespace:'hud'}));builder.onLoad({filter:/.*/,namespace:'hud'},()=>({contents:'export const createSimulationAuthorityClient = options => globalThis.__hudOnlyHostHarness.client(options);',loader:'js'}));}};
 const flush=()=>new Promise(resolve=>setImmediate(resolve)),send=data=>self.onmessage({data}),presentation={postMessage(value){visual.push(value);if(value.kind==='publication')queueMicrotask(()=>this.onmessage?.({data:{kind:'publicationAck',session:'s',sequence:value.publication.sequence}}));},start(){},close(){}};
 try{const bundle=await build({entryPoints:[resolve('src/simulation/worker-runtime-host.js')],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":false}'},plugins:[plugin]});await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64')+'#hud-only');
  await send({kind:'initialize',session:'s',clientOptions:{snapshot:initial,chunkKeys:[]},presentationPort:presentation,runtimeOptions:{startupSuspended:true,coalescePublications:true,mainThreadProjection:true,hudEntityDeltas:true,mainThreadHudOnly:true}});await flush();
  const receiver=createConfirmedHudReceiver({session:'s',initialState:state,onPublication:(view,envelope)=>seen.push([view.sequence,envelope.publication.sequence])}),first=messages.find(value=>value.kind==='publication');assert.equal(typeof first.publication.snapshot,'string');receiver.accept(first);await send({kind:'publicationAck',session:'s',sequence:1});await flush();
  await send({kind:'command',session:'s',id:1,command:{kind:'pause'}});await flush();const ordinary=messages.find(value=>value.kind==='publication'&&value.publication.sequence===2);assert.ok(ordinary);assert.equal(Object.hasOwn(ordinary.publication,'snapshot'),false);receiver.accept(ordinary);await send({kind:'publicationAck',session:'s',sequence:2});await flush();
  await send({kind:'command',session:'s',id:2,command:{kind:'snapshot'}});await flush();const save=messages.find(value=>value.kind==='publication'&&value.publication.sequence===3);assert.equal(typeof save.publication.snapshot,'string');receiver.accept(save);await send({kind:'publicationAck',session:'s',sequence:3});assert.deepEqual(seen,[[1,1],[2,2],[3,3]]);assert.ok(visual.some(value=>value.publication?.sequence===2&&(typeof value.publication.snapshot==='string'||value.publication.snapshotDelta)));receiver.dispose();
 }finally{try{await send({kind:'dispose',session:'s'});}catch{}globalThis.self=saved.self;globalThis.postMessage=saved.postMessage;globalThis.close=saved.close;globalThis.__hudOnlyHostHarness=saved.harness;}
});

test('real WASM authority retains decisions, events and saves through the HUD-only host',async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome:'sabana',culture:'suajili',slotId:'hud-native'}),initial=newGame({seed:712,biome:'sabana',culture:'suajili',slotId:'hud-native'});initial.villages=structuredClone(opening.state.villages);initial.suppressed=structuredClone(opening.state.suppressed);const site=opening.start.site.center,opts=freshNativeAuthorityOptions(initial,opening.nav,opening.session,{eye:{x:site.x,z:site.z},target:site,quality:'media'}),snapshot=serialize(initial),module=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm')),keys=opts.chunkKeys;
 const authority=createSimulationAuthority(module,snapshot,keys,opts),reference=createSimulationAuthority(module,snapshot,keys,opts),saved={self:globalThis.self,postMessage:globalThis.postMessage,close:globalThis.close,harness:globalThis.__hudNativeHost},messages=[],visual=[],expected=[],observed=[];let count=0;
 globalThis.self={};globalThis.postMessage=value=>messages.push(value);globalThis.close=()=>{};globalThis.__hudNativeHost={client:options=>({ready:Promise.resolve(),submit(command){const sequence=++count,actual=authority.execute({...command,sequence}),baseline=reference.execute({...command,nativeAuthorityCheckpoint:false,sequence});expected.push(baseline);return {accepted:true,sequence,result:Promise.resolve({...actual,session:options.session})};},dispose(){},status(){return {state:'ready'};}})};
 const plugin={name:'real-hud-authority',setup(builder){builder.onResolve({filter:/simulation-authority-client\.js$/},()=>({path:'authority',namespace:'native-hud'}));builder.onLoad({filter:/.*/,namespace:'native-hud'},()=>({contents:'export const createSimulationAuthorityClient = options => globalThis.__hudNativeHost.client(options);',loader:'js'}));}};
 const flush=()=>new Promise(resolve=>setImmediate(resolve)),send=data=>self.onmessage({data}),presentation={postMessage(value){visual.push(value);if(value.kind==='publication')queueMicrotask(()=>this.onmessage?.({data:{kind:'publicationAck',session:'s',sequence:value.publication.sequence}}));},start(){},close(){}};
 try{const bundle=await build({entryPoints:[resolve('src/simulation/worker-runtime-host.js')],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":false}'},plugins:[plugin]});await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64')+'#native-hud');await send({kind:'initialize',session:'s',clientOptions:{snapshot,chunkKeys:keys},presentationPort:presentation,runtimeOptions:{startupSuspended:true,coalescePublications:true,mainThreadProjection:true,hudEntityDeltas:true,mainThreadHudOnly:true}});await flush();
  const receiver=createConfirmedHudReceiver({session:'s',initialState:JSON.parse(snapshot),onPublication:(view,envelope)=>observed.push(...envelope.publication.events)}),first=messages.find(value=>value.kind==='publication');receiver.accept(first);await send({kind:'publicationAck',session:'s',sequence:1});await flush();
  const menuPause={kind:'pause',reason:'menu',nativeAuthorityCheckpoint:true};
  const commands=[menuPause,menuPause,{kind:'resume',reason:'menu'},
   {kind:'placeStructure',id:'fresh-center',structure:{kind:'center',x:61.04902548888943,z:17.16776320490579,yaw:0}},{kind:'snapshot'}];
  for(const [index,command] of commands.entries()){
   const sequence=index+2;
   await send({kind:'command',session:'s',id:sequence,command});await flush();
   const actual=messages.find(value=>value.kind==='publication'&&value.publication.sequence===sequence);
   assert.ok(actual);receiver.accept(actual);
   const reference=expected[sequence-1];
   assert.deepEqual(actual.publication.events,reference.events);
   assert.deepEqual(actual.publication.settlements,reference.settlements);
   assert.deepEqual(actual.publication.value,reference.value);
   if(command.kind==='snapshot')assert.equal(actual.publication.snapshot,reference.snapshot);
   else assert.equal(Object.hasOwn(actual.publication,'snapshot'),false);
   await send({kind:'publicationAck',session:'s',sequence});await flush();
   const receipt=messages.find(value=>value.kind==='commandResult'&&value.id===sequence);
   if(index===0){
    assert.equal(receipt.checkpointSnapshot,reference.snapshot);
    const restored=prepareWorkerCheckpoint({...actual.publication,snapshot:receipt.checkpointSnapshot},
     {slotId:'hud-native',policy:{nativeAuthority:true,physics:false},savedAt:1});
    assert.equal(restored.saved,true);
    assert.equal(restored.sequence,sequence);
    assert.deepEqual(restored.state.pauses,['menu']);
    assert.equal(observed.length,0);
   }else assert.equal(receipt.checkpointSnapshot,undefined);
  }
  assert.equal(expected[4].value,true);assert.ok(expected[4].events.some(event=>event.type==='PlacementCommitted'));assert.deepEqual(observed,expected.flatMap(item=>item.events));assert.equal(visual.filter(value=>value.kind==='publication').length,6);receiver.dispose();
 }finally{try{await send({kind:'dispose',session:'s'});}catch{}authority.dispose();reference.dispose();opening.dispose();globalThis.self=saved.self;globalThis.postMessage=saved.postMessage;globalThis.close=saved.close;globalThis.__hudNativeHost=saved.harness;}
});
