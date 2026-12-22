import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';
const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const snapshot=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d1-two-paid-workers-before-home.json.gz',import.meta.url))).toString();
test('committed civil Home continuation confirms the full input',async()=>{
 const {chunkKeys,...opts}=savedNativeAuthorityOptions(snapshot),authority=createSimulationAuthority(wasm,snapshot,chunkKeys,{...opts,nativeWorkerLifecycle:true,presentation:'none'});let sequence=0,carry=0,unknown=false,arrived=false,sent=0;
 const original=globalThis.fetch;try{
  globalThis.fetch=async name=>new Response(readFileSync(new URL('../public'+name,import.meta.url)));
  await authority.enableBeastPhysics(undefined,{allowEmpty:true});
  for(let i=1;i<=400;i++){
   const budget=.15+carry,seconds=Math.min(.15,budget);carry=budget-seconds;
   const result=await executeWithDrawClock(authority,{kind:'advance',sequence:++sequence,seconds,steps:1,nightFastForward:false,captureInputConsumption:true});++sent;
   if(!Object.hasOwn(result,'inputSecondsConsumed')){assert.fail('unexpected uncertified input at '+i);}
   assert(Number.isFinite(result.inputSecondsConsumed)&&result.inputSecondsConsumed>=0&&result.inputSecondsConsumed<=seconds);
   if(result.inputSecondsConsumed<seconds){assert.equal(result.inputStopReason,'loop-residue');carry+=seconds-result.inputSecondsConsumed;}
   const current=JSON.parse(result.liveSnapshot??result.snapshot),worker=current.workers.find(w=>w.id==='worker-8');
   if(worker?.status==='home'){arrived=true;assert.equal(i,294);assert.equal(result.inputSecondsConsumed,.15);break;}
   assert(!current.pauses.length&&!current.result&&!current.raid,'unexpected real boundary');
  }
  assert(arrived);assert(!unknown);assert.equal(sent,294);
 }finally{globalThis.fetch=original;authority.dispose()}
});
