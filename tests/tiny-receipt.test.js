import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {newGame,canCertifyLoopResidue} from '../src/simulation/game.js';
import {serialize} from '../src/persistence/snapshots.js';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';
const wasm=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const villages=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/sabana712-day2-farm-before-raid.json.gz',import.meta.url)))).villages;
const chunks=Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2].join(','));
test('positive sub-nanosecond input is not a valid loop-residue receipt',async()=>{
 const game=newGame({biome:'sabana',culture:'mapungubwe',seed:712,slotId:'tiny-receipt'});game.villages=structuredClone(villages);
 assert(canCertifyLoopResidue(game),'fixture must qualify for residue');
 const snapshot=serialize(game),a=createSimulationAuthority(wasm,snapshot,chunks,{nativeWorkerLifecycle:true,presentation:'none'}),
  legacy=createSimulationAuthority(wasm,snapshot,chunks,{nativeWorkerLifecycle:true,presentation:'none'});
 try{
  const command={kind:'advance',sequence:1,seconds:1e-10,steps:1,nightFastForward:false,captureInputConsumption:true};
  const r=await executeWithDrawClock(a,command);
  assert.equal(r.inputSecondsConsumed,0);
  assert(!Object.hasOwn(r,'inputStopReason'));
  const prior=await executeWithDrawClock(legacy,{...command,captureInputConsumption:false});
  assert(!Object.hasOwn(prior,'inputSecondsConsumed')&&!Object.hasOwn(prior,'inputStopReason'));
  assert.deepEqual(JSON.parse(prior.snapshot),JSON.parse(r.snapshot));assert.deepEqual(prior.events,r.events);
 }finally{a.dispose();legacy.dispose();}
});
test('reports whether an internal spell remainder was falsely credited',async()=>{
 const game=newGame({biome:'sabana',culture:'mapungubwe',seed:712,slotId:'tick-residue'});game.villages=structuredClone(villages);
 game.spells.push({id:`spell-${game.nextId++}`,kind:'growth',remaining:.0199999995,x:0,z:0,radius:2});
 const a=createSimulationAuthority(wasm,serialize(game),chunks,{nativeWorkerLifecycle:true,presentation:'none'});
 try{
  const command={kind:'advance',sequence:1,seconds:.04,steps:1,nightFastForward:false,captureInputConsumption:true};
  const r=await executeWithDrawClock(a,command);
  console.log('INTERNAL_TAIL',JSON.stringify({requested:command.seconds,consumed:r.inputSecondsConsumed,elapsed:r.elapsed,reason:r.inputStopReason??null}));
  assert(r.elapsed<.04 && .04-r.elapsed>1e-10,'fixture must contain an actual internal shortfall');
  assert(r.inputSecondsConsumed<.04 && Math.abs(r.inputSecondsConsumed-r.elapsed)<1e-14);
 }finally{a.dispose();}
});
