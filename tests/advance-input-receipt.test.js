import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {newGame,addClockTime} from '../src/simulation/game.js';
import {serialize} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';

const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const chunks=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
const step={kind:'advance',seconds:.15,steps:1,nightFastForward:false};
function open(snapshot,initial={chunkKeys:chunks,nativeWorkerLifecycle:true}){
 const {chunkKeys,...opts}=initial,authority=createSimulationAuthority(wasm,snapshot,chunkKeys,{...opts,presentation:'none'});let sequence=0;
 return {authority,dispatch:q=>executeWithDrawClock(authority,{...q,sequence:++sequence}),close:()=>authority.dispose()};
}
const near=(actual,expected)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const villages=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/sabana712-day2-farm-before-raid.json.gz',import.meta.url)))).villages;
const state=()=>{const game=newGame({biome:'sabana',culture:'mapungubwe',seed:712,slotId:'receipt-regression'});game.villages=structuredClone(villages);return game;};

test('authority acknowledges only requested committed input, including a real pause',async()=>{
 const session=open(serialize(state()));try{
  const legacy=await session.dispatch(step);assert.equal(Object.hasOwn(legacy,'inputSecondsConsumed'),false);
  const ordinary=await session.dispatch({...step,captureInputConsumption:true});assert.equal(ordinary.sequence,2);near(ordinary.inputSecondsConsumed,.15);
  await session.dispatch({kind:'pause',reason:'menu'});
  const paused=await session.dispatch({...step,captureInputConsumption:true});assert.equal(paused.sequence,4);assert.equal(paused.inputSecondsConsumed,0);assert(paused.pauses.includes('menu'));
  await session.dispatch({kind:'resume',reason:'menu'});
  const resumed=await session.dispatch({...step,captureInputConsumption:true});assert.equal(resumed.sequence,6);near(resumed.inputSecondsConsumed,.15);
 }finally{session.close()}
});

test('advance cut by dawn reports only the input before hiring pause',async()=>{
 const game=state();game.time=599.95;game.nightPlan={done:true,group:[]};game.dayPlan=null;
 const session=open(serialize(game));try{
  const result=await session.dispatch({...step,captureInputConsumption:true});assert.equal(result.sequence,1);near(result.inputSecondsConsumed,.05);assert(result.pauses.includes('hiring'));
  const unchanged=await session.dispatch({...step,captureInputConsumption:true});assert.equal(unchanged.inputSecondsConsumed,0);assert(unchanged.pauses.includes('hiring'));
 }finally{session.close()}
});

test('checkpoint is reopened in a new real authority before another acknowledged advance',async()=>{
 const game=state(),session=open(serialize(game));let snapshot;
 try{
  const advance=await session.dispatch({...step,captureInputConsumption:true});near(advance.inputSecondsConsumed,.15);
  const cut=await session.dispatch({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
  const saved=prepareWorkerCheckpoint(cut,{slotId:game.slotId,policy:{nativeAuthority:true},savedAt:1});assert.equal(saved.saved,true);assert(saved.state.workerNativeAuthorityCheckpoint);snapshot=JSON.stringify(saved.state);
 }finally{session.close()}
 const restored=open(snapshot,savedNativeAuthorityOptions(snapshot));try{
  const result=await restored.dispatch({...step,captureInputConsumption:true});
  assert.equal(result.sequence,1);near(result.inputSecondsConsumed,.15);
 }finally{restored.close()}
});


test('an unsupported multi-step request has no receipt and is not retried',async()=>{
 const session=open(serialize(state()));try{
  const result=await session.dispatch({...step,steps:2,captureInputConsumption:true});
  assert.equal(result.sequence,1);assert.equal(Object.hasOwn(result,'inputSecondsConsumed'),false);
  // Its state may already have changed. The caller must not infer zero or retry.
 }finally{session.close()}
});

test('completed input intervals remain exact across a long varied sequence',async()=>{
 const session=open(serialize(state()));try{
  const amounts=[.15,.14,.13,.11,.09,.07,.03,.021,.119];
  for(let i=0;i<240;i++){
   const seconds=i<120?.15:amounts[(i-120)%amounts.length],result=await session.dispatch({...step,seconds,captureInputConsumption:true});
   assert.equal(result.sequence,i+1);assert.equal(result.inputSecondsConsumed,seconds,`full step ${i}, ${seconds}`);
   assert.deepEqual(result.pauses,[]);
  }
 }finally{session.close()}
});


test('a real sub-nanosecond tail is not rounded into a complete request',async()=>{
 const session=open(serialize(state()));try{
  const requested=.1400000005,result=await session.dispatch({...step,seconds:requested,captureInputConsumption:true});
  assert(Number.isFinite(result.inputSecondsConsumed));assert(result.inputSecondsConsumed<requested);
  assert(requested-result.inputSecondsConsumed>1e-10);
 }finally{session.close()}
});

test('legacy and requested receipt produce identical confirmed gameplay',async()=>{
 const snapshot=serialize(state()),legacy=open(snapshot),tracked=open(snapshot);try{
  for(let i=0;i<20;i++){
   const a=await legacy.dispatch(step),b=await tracked.dispatch({...step,captureInputConsumption:true});
   assert.equal(Object.hasOwn(a,'inputSecondsConsumed'),false);assert.equal(b.inputSecondsConsumed,.15);
   assert.deepEqual(JSON.parse(a.snapshot),JSON.parse(b.snapshot));assert.deepEqual(a.events,b.events);
  }
 }finally{legacy.close();tracked.close()}
});

test('integer packet subtraction retains real sub-microsecond cuts',()=>{
 let left=.14;
 for(let i=0;i<7;i++)left=addClockTime(left,-.02);
 assert.equal(left,0);
 assert.equal(addClockTime(.14,.02),.16);
 const real=.1400000000372529;
 assert.equal(addClockTime(real,-.14),real-.14);
 assert.equal(addClockTime(.14,-.139999),.000001);
});
