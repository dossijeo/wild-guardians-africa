import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const disk=name=>gunzipSync(readFileSync(new URL('./fixtures/'+name+'.json.gz',import.meta.url))).toString();
const step={kind:'advance',seconds:.1,steps:1,nightFastForward:false};

async function simulation(snapshot){
 const {chunkKeys,...options}=savedNativeAuthorityOptions(snapshot);
 const authority=createSimulationAuthority(wasm,snapshot,chunkKeys,{...options,presentation:'none'});
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url)));
  await authority.enableBeastPhysics(undefined,{allowEmpty:true});
 }catch(error){authority.dispose();throw error;}
 finally{globalThis.fetch=original;}
 let sequence=0;
 return {authority,dispatch:command=>executeWithDrawClock(authority,{...command,sequence:++sequence})};
}

test('simulation without Draw runs whole batches through two ruins with no presentation or terrain publisher',async t=>{
 const solo=await simulation(disk('savanna-pressure-wait'));
 t.after(()=>solo.authority.dispose());
 await assert.rejects(solo.authority.attachNativeIntentControl(),/attachment unavailable/);
 await assert.rejects(solo.authority.attachNativeResourcePreparation(),/attachment unavailable/);
 await solo.dispatch({kind:'snapshot'});
 const first=JSON.parse((await solo.dispatch(step)).snapshot);
 assert.equal(first.raid.animals.length,11);
 const second=JSON.parse((await solo.dispatch(step)).snapshot);
 assert(second.elapsed>first.elapsed);
 assert(second.raid.animals.some(a=>a.x!==first.raid.animals.find(b=>b.id===a.id).x));
 const ruins=new Set(),departures=new Set();
 const batch={...step,steps:8};
 let ended=false;
 for(let i=0;i<150&&!ended;i++){
  const result=await solo.dispatch(batch);
  assert.equal(result.stepsExecuted,batch.steps);
  assert.equal(result.motionDemand,undefined);
  for(const event of result.events){
   const set=event.type==='StructureRuined'?ruins:event.type==='AnimalRetreating'?departures:null;
   if(set){
    assert(!set.has(event.targetId));
    set.add(event.targetId);
   }
   if(event.type==='RaidEnded')ended=true;
  }
 }
 assert(ended);
 assert.deepEqual(ruins,new Set(first.structures.filter(s=>s.kind==='center').map(s=>s.id)));
 assert.equal(ruins.size,2);
 assert.deepEqual(departures,new Set(first.raid.animals.map(a=>a.id)));
 assert.equal(solo.authority.nativeIntentProductionStatus().fault,null);
});

async function playWave(dispatch,state){
 const quota=new Map(state.raid.animals.map(a=>[a.id,a.hitsRemaining]));
 const attacks=new Set(),departures=new Set();
 const site=state.structures[0];
 let hp=site.hp,ends=0,previous=state.elapsed;
 for(let i=0;i<500;i++){
  const result=await dispatch(step);
  assert(result.elapsed>=previous);
  previous=result.elapsed;
  assert.deepEqual(result.residency.missing,[]);
  for(const event of result.events){
   if(event.type==='StructureHit'){
    const actor=state.raid.animals.find(a=>a.id===event.animalId);
    assert.equal(event.targetId,site.id);
    assert(!departures.has(actor.id));
    assert(quota.get(actor.id)>0);
    quota.set(actor.id,quota.get(actor.id)-1);
    hp-=actor.damageProfile.structureDamage;
    assert.equal(event.structureHit.hp,hp);
   }else if(event.type==='AnimalLogicalHit'){
    assert(!attacks.has(event.attackId));
    attacks.add(event.attackId);
   }else if(event.type==='AnimalRetreating'){
    assert.equal(quota.get(event.targetId),0);
    assert(!departures.has(event.targetId));
    departures.add(event.targetId);
   }else if(event.type==='RaidEnded')ends++;
  }
  if(ends){
   assert.equal(ends,1);
   const after=JSON.parse(result.snapshot);
   assert(!after.raid);
   assert.equal(after.structures.find(s=>s.id===site.id).hp,hp);
   assert.equal(departures.size,quota.size);
   assert.equal(attacks.size,state.raid.animals.reduce((n,a)=>n+a.hitsRemaining,0));
   assert(attacks.has(state.raid.animals.find(a=>a.attackId).attackId));
   return;
  }
 }
 assert.fail('Wave did not finish');
}

for(const mode of ['none','draw'])test('saved mixed wave spends each remaining charge once and retires all owners ('+mode+')',async t=>{
 const snapshot=disk('gran-rio712-pressure-center-strike'),state=JSON.parse(snapshot);
 if(mode==='none'){
  const solo=await simulation(snapshot);
  t.after(()=>solo.authority.dispose());
  await solo.dispatch({kind:'snapshot'});
  await playWave(async command=>{
   const result=await solo.dispatch(command);
   assert.equal(result.stepsExecuted,1);
   assert.equal(solo.authority.nativeIntentProductionStatus().fault,null);
   return result;
  },state);
  return;
 }
 const run=await nativeProductionAuthority(state,{...savedNativeAuthorityOptions(snapshot),drawCropCohort:true,emptyBeastPhysics:true});
 t.after(()=>run.close());
 const expected=state.workerNativeAuthorityCheckpoint.cropWave.acquired.length;
 await untilProduction(run,()=>run.records.filter(r=>r.committed&&r.cropBinding).length===expected);
 await playWave(async command=>{
  const response=run.dispatch(command);
  if(response instanceof Promise){
   let settled=false;
   response.finally(()=>{settled=true;}).catch(()=>{});
   await untilProduction(run,()=>settled,{publish:false});
  }
  const result=await response;
  await run.present();
  await untilProduction(run,()=>run.authority.nativeIntentProductionStatus().phase==='idle',{publish:false});
  assert.deepEqual(run.faults,[]);
  assert.deepEqual(run.errors,[]);
  return result;
 },state);
});

test('production Worker restores and finishes a wave from commands alone, with no Draw channels',async t=>{
 const {build}=await import('esbuild');
 const {Worker}=await import('node:worker_threads');
 const {createSimulationAuthorityClient}=await import('../src/simulation/simulation-authority-client.js');
 const plugin={name:'wasm-url',setup(builder){
  builder.onResolve({filter:/\.wasm\?url$/},()=>({path:'wasm-url',namespace:'test-url'}));
  builder.onLoad({filter:/.*/,namespace:'test-url'},()=>({contents:'export default "wild-engine.wasm"',loader:'js'}));
 }};
 const bundle=await build({entryPoints:['src/simulation/simulation-authority-worker.js'],bundle:true,write:false,platform:'node',format:'iife',define:{'import.meta.env':'{"DEV":false}', 'import.meta.url':'"file:///simulation-authority-worker.js"'},plugins:[plugin]});
 const shim=`const {parentPort}=require('node:worker_threads');const {readFileSync}=require('node:fs');
 globalThis.self=globalThis;
 globalThis.fetch=async path=>new Response(readFileSync(path==='wild-engine.wasm'?'src/world/wild-engine/spatial-savanna.wasm':'public'+path));
 globalThis.postMessage=value=>parentPort.postMessage(value);
 globalThis.close=()=>parentPort.close();
 ${bundle.outputFiles[0].text}
 parentPort.on('message',data=>self.onmessage({data}));`;
 function workerFactory(){
  const thread=new Worker(shim,{eval:true});
  const wrapper={postMessage:(data,transfer)=>thread.postMessage(data,transfer),terminate:()=>thread.terminate()};
  thread.on('message',data=>wrapper.onmessage?.({data}));
  thread.on('error',error=>wrapper.onerror?.({message:error.message}));
  return wrapper;
 }
 const snapshot=disk('gran-rio712-pressure-center-strike');
 const client=createSimulationAuthorityClient({...savedNativeAuthorityOptions(snapshot),session:'no-renderer',snapshot,workerFactory,presentation:'none',dynamicPhysics:true});
 t.after(()=>client.dispose());
 await client.ready;
 const submit=command=>client.submit(command).result;
 const start=await submit({kind:'snapshot'});
 await submit({kind:'pause',reason:'menu'});
 assert.equal((await submit(step)).elapsed,start.elapsed);
 await submit({kind:'resume',reason:'menu'});
 await playWave(submit,JSON.parse(snapshot));
});
