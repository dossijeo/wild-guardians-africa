import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrainPublication} from '../src/simulation/terrain-publication.js';
import {createConfirmedTerrainReceiver} from '../src/rendering/confirmed-terrain-receiver.js';
import {prepareRegionalTerrainRevision} from '../src/rendering/webgpu-temporal-terrain.js';

import {productMudEnabled,productMudPresentation,temporalMudPresentation} from '../src/app/temporal-presentation-options.js';
import {createEarlyWorkerAuthority} from '../src/app/early-worker-authority.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';

function setup(){
 const requests=[],adopted=[],failed=[],released=[];
 const outgoing={postMessage:data=>incoming.onmessage({data}),close(){}};
 const incoming={postMessage:data=>outgoing.onmessage({data}),close(){}};
 const producer=createTerrainPublication({port:outgoing,session:'live',maxPending:3});
 const residency={replace(){assert.fail('bypassed the regional preparer');},
  prepareRevision(payload,revision,epoch,options){
   assert.equal(options.mudPrepared,true);
   assert.equal(options.shoreMask[0],revision%256);
   assert.equal(options.waterBed.revision,revision);
   return {commit(){adopted.push(revision);return true;},abort(){options.mudGeometry.dispose();}};
  }};
 const mudPreparer={prepare(payload,revision,{signal,onBank,onWaterBed}){
  onBank(new Uint8Array([revision%256]));onWaterBed({revision});
  return new Promise((resolve,reject)=>requests.push({revision,signal,finish:()=>resolve({dispose(){released.push(revision);}}),reject}));
 }};
 const view=createConfirmedTerrainReceiver({port:incoming,session:'live',residency,onError:e=>failed.push(e.message),
  prepareLiveRevision:(message,signal)=>prepareRegionalTerrainRevision(message,{}, {residency,signal,mudPreparer})});
 function advance(i){
  assert(producer.stage({authority:'spatial-wasm',cx:0,cz:0,terrain:{positions:new Float32Array([i,0,0]),colors:new Float32Array([1,1,1]),indices:new Uint16Array([0])}},i));
  assert(producer.commit(i));
  view.confirm(i,i);
  assert.equal(producer.blocked(),false);
 }
 return {requests,adopted,failed,released,producer,view,advance};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('a late bank does not throttle terrain commits or replay skipped revisions',async()=>{
 const {requests,adopted,failed,producer,view,advance}=setup();
 try{
  for(let i=1;i<=500;i++)advance(i);
  assert.equal(requests.length,1);assert.equal(view.status().pending,true);
  assert.equal(producer.status().pending,1);assert.equal(view.status().confirmedSequence,500);
  requests[0].finish();await settle();
  assert.deepEqual(requests.map(r=>r.revision),[1,500]);
  requests[1].finish();await settle();
  assert.deepEqual(adopted,[1,500]);assert.deepEqual(failed,[]);
  assert.equal(view.status().pending,false);assert.equal(producer.status().inflight,false);
 }finally{view.dispose();producer.dispose();}
});

test('a replacement checkpoint supersedes a region even after preparation began',async()=>{
 const {requests,adopted,released,failed,producer,view,advance}=setup();
 try{
  advance(1);advance(2);view.checkpoint(2);advance(3);
  requests[0].finish();await settle();
  assert.deepEqual(requests.map(r=>r.revision),[1,3]);assert.deepEqual(released,[1]);
  requests[1].finish();await settle();
  assert.deepEqual(adopted,[3]);assert.deepEqual(failed,[]);
 }finally{view.dispose();producer.dispose();}
});

test('viewer disposal releases a late mesh and observer failure stays local',async()=>{
 for(const error of [false,true]){
  const {requests,released,adopted,failed,producer,view,advance}=setup();
  try{
   advance(1);
   if(error)requests[0].reject(Error('bad bank'));
   else{view.dispose();assert(requests[0].signal.aborted);requests[0].finish();}
   await settle();
   assert.deepEqual(adopted,[]);assert.deepEqual(released,error?[]:[1]);
   assert.deepEqual(failed,error?['bad bank']:[]);
   assert.equal(view.status().closed,true);
   advance(2);assert.equal(producer.status().closed,false);
  }finally{view.dispose();producer.dispose();}
 }
});

test('live mud samples use the regional channel without enabling a historical timeline',async()=>{
 const options={params:new URLSearchParams(),dev:false,backend:'webgpu-worker',biome:'manglares',historicalRecovery:false};
 for(const setting of [undefined,'false','true']){
  assert.equal(temporalMudPresentation({...options,setting}),false);
  assert.equal(temporalMudPresentation({...options,setting,historicalRecovery:true}),setting!=='false');
  assert.equal(productMudPresentation({...options,enabled:productMudEnabled(setting,true)}),setting!=='false');
 }
 const clientOptions={presentation:'none',mudPresentation:true,snapshot:'{}',chunkKeys:[],allowTerrainBootstrap:true};
 const early=createEarlyWorkerAuthority({clientOptions,runtimeOptions:{startupSuspended:true,presentationInputs:false},
  session:'live',initial:{snapshot:'{}',navigationView:{}},onError:assert.fail,adapter:{},runtimeFactory:()=>({})});
 assert.equal(early.liveMud,true);assert.equal(early.temporalOptions,null);
 const sent=[],worker={postMessage(v){sent.push(v);},terminate(){}};
 const create=presentation=>createSimulationAuthorityClient({...clientOptions,presentation,session:'live',workerFactory:()=>worker});
 assert.throws(()=>create('draw'),/requires terrain history/);
 const client=create('none');
 try{assert.equal(sent[0].mudPresentation,true);assert.equal(sent[0].terrainHistory??null,null);}
 finally{client.ready.catch(()=>{});client.dispose();}
});
