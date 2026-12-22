import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const snapshot=gunzipSync(readFileSync(new URL('./fixtures/sabana714-d1-two-paid-workers-before-home.json.gz',import.meta.url))).toString();

test('confirmed civil Home and growth residue retain the input budget through ten later advances',async()=>{
 const {chunkKeys,...opts}=savedNativeAuthorityOptions(snapshot);
 const tracked=createSimulationAuthority(wasm,snapshot,chunkKeys,{...opts,nativeWorkerLifecycle:true,presentation:'none'});
 const legacy=createSimulationAuthority(wasm,snapshot,chunkKeys,{...opts,nativeWorkerLifecycle:true,presentation:'none'});
 const priorFetch=globalThis.fetch;
 globalThis.fetch=async name=>new Response(readFileSync(new URL('../public'+name,import.meta.url)));
 let sequence=0,carry=0,state=JSON.parse(snapshot);
 const view=r=>({snapshot:JSON.parse(r.liveSnapshot??r.snapshot),events:r.events,pauses:r.pauses});
 async function both(command){
  const seq=++sequence;
  const a=await executeWithDrawClock(tracked,{...command,sequence:seq,...(command.kind==='advance'?{captureInputConsumption:true}:{})});
  const b=await executeWithDrawClock(legacy,{...command,sequence:seq});
  assert.equal(a.sequence,seq);assert.equal(b.sequence,seq);
  assert(!Object.hasOwn(b,'inputSecondsConsumed')&&!Object.hasOwn(b,'inputStopReason'));
  assert.deepEqual(view(a),view(b),`confirmed state/events/pauses at ${seq}`);state=view(a).snapshot;
  if(command.kind==='advance'){
   // Absence is uncertain: fail here and never send that request again.
   assert(Object.hasOwn(a,'inputSecondsConsumed'),`unconfirmed input at ${seq}`);
   const consumed=a.inputSecondsConsumed;
   assert(Number.isFinite(consumed)&&consumed>=0&&consumed<=command.seconds);
   const debt=command.seconds-consumed;carry+=debt;
   if(debt>0)assert.equal(a.inputStopReason,'loop-residue',`uncertified partial at ${seq}`);
   else assert(!Object.hasOwn(a,'inputStopReason'));
   assert.deepEqual(state.pauses,[]);assert.equal(state.result,null);assert.equal(state.raid,null);
  }
  return a;
 }
 const advance=seconds=>both({kind:'advance',seconds,steps:1,nightFastForward:false});
 try{
  await tracked.enableBeastPhysics(undefined,{allowEmpty:true});await legacy.enableBeastPhysics(undefined,{allowEmpty:true});
  for(let i=0;i<93;i++)await advance(.15);
  await advance(.04000000025);
  const cast=await both({kind:'castAgricultural',id:'review-growth-1',spell:'growth',x:87,z:-7,selection:{targetId:'plant-3'}});
  assert.equal(cast.value,true);
  const spell=state.spells.find(x=>x.kind==='growth'&&x.targetPlantId==='plant-3');assert(spell);
  for(let i=0;i<199;i++)await advance(.15);
  await advance(.13000000025);
  const prior=state.spells.find(x=>x.id===spell.id);assert(prior);
  assert(prior.remaining>0&&prior.remaining<.02&&.02-prior.remaining<=1e-9);
  assert(state.workers.some(w=>w.id==='worker-8'&&w.status==='returning'&&w.nativeRouteAdmission==='native-home'));
  const before=state.elapsed,target=await advance(.08),used=target.inputSecondsConsumed;
  assert(used>0&&used<.08);assert.equal(target.inputStopReason,'loop-residue');
  assert(state.workers.some(w=>w.id==='worker-8'&&w.status==='home'));
  assert(!state.spells.some(x=>x.id===spell.id));
  assert(target.events.some(e=>e.type==='AgriculturalSpellEnded'));
  // Diagnostic witness only: elapsed never supplies a receipt or next request.
  assert(Math.abs((.08-used)-(.08-(state.elapsed-before)))<1e-12);
  const startingDebt=carry;let grants=0,confirmed=0;const ids=new Set();
  for(let i=0;i<10;i++){
   const debt=carry,grant=i===9?.041:.04,request=grant+debt;
   assert(request>0&&request<=.15);carry=0;grants+=grant;
   const result=await advance(request);assert(!ids.has(result.sequence));ids.add(result.sequence);
   confirmed+=result.inputSecondsConsumed;
   assert(Math.abs(startingDebt+grants-confirmed-carry)<1e-13,`debt conservation ${i+1}`);
  }
  assert.equal(ids.size,10);assert.equal(carry,0,'final 0.041 request clears the carried residue');
  assert(Math.abs(startingDebt+grants-confirmed)<1e-13);
  console.log('CONTINUATION_EVIDENCE',JSON.stringify({sequence,initialDebt:startingDebt,grants,confirmed,finalDebt:carry,followups:ids.size}));
 }finally{globalThis.fetch=priorFetch;tracked.dispose();legacy.dispose();}
});
