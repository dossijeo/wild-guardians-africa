import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkerBeastPhysics} from '../src/simulation/worker-beast-physics.js';
import {encodePhysicsCheckpoint,decodePhysicsCheckpoint} from '../src/simulation/physics-checkpoint-codec.js';

test('loading a falling animal grounds it without repeating the hit or restoring the solver',async t=>{
 const oldFetch=globalThis.fetch;
 globalThis.fetch=async path=>new Response(await readFile(new URL('../public'+path,import.meta.url)));
 t.after(()=>{globalThis.fetch=oldFetch;});
 const nav={actorSurface:()=>0,field:{surface:()=>0},segmentClear:()=>true};
 const animal={id:'animal-1',species:'hyena',x:20,z:30,status:'walking',hitsRemaining:2,heading:0,radius:.7,magicHealth:28};
 const state={elapsed:10,structures:[],plants:[],workers:[],raid:{animals:[animal],reservations:{}}};
 const first=await createWorkerBeastPhysics(state,nav,{actorId:animal.id});
 let saved,checkpoint;
 try{
  animal.magicImpact={at:10,point:{x:20,y:1,z:30},ground:0,impactAt:10,direction:{x:1,y:-.2,z:.2},intensity:1};
  first.manager.step(state,.02);
  state.elapsed+=.02;
  first.manager.step(state,.02);
  assert.equal(animal.magicDown.phase,'falling');
  saved=structuredClone(state);
  const bytes=encodePhysicsCheckpoint(first.checkpointFall());
  assert(bytes.length<512);
  checkpoint=decodePhysicsCheckpoint(bytes);
 }finally{first.dispose();}
 const restored=saved.raid.animals[0],{x,z}=restored;
 assert(!checkpoint.fall.solver);
 const stale=structuredClone(checkpoint);
 stale.fall.entries[0].at--;
 await assert.rejects(createWorkerBeastPhysics(structuredClone(saved),nav,{checkpoint:stale}),/grounded beast source/);
 const legacy={...checkpoint,fall:{version:1,seen:[[animal.id,10]],entries:[{id:animal.id}],solver:{world:new Uint8Array([0])}}};
 const old=await createWorkerBeastPhysics(structuredClone(saved),nav,{checkpoint:decodePhysicsCheckpoint(encodePhysicsCheckpoint(legacy))});
 try{assert(old.poses()[0].active);assert.equal(old.manager.solver,null);}finally{old.dispose();}
 const second=await createWorkerBeastPhysics(saved,nav,{checkpoint});
 try{
  assert.equal(second.manager.solver,null);
  assert.equal(restored.magicDown.phase,'recovering');
  assert.equal(second.manager.seen.get(restored.id),10);
  assert.deepEqual([restored.x,restored.z],[x,z]);
  assert(second.poses()[0].active);
  assert(second.manager.baked.entries.get(restored.id).recovery);
  saved.elapsed+=.1;
  second.manager.step(saved,.1);
  const resumed=await createWorkerBeastPhysics(structuredClone(saved),nav,{checkpoint:second.checkpointFall()});
  try{
   const restoredEntry=resumed.manager.baked.entries.get(restored.id);
   assert.equal(restoredEntry.animal.heading,restored.heading);
   assert(Math.abs(restoredEntry.recoveryAge-.1)<1e-6);
  }finally{resumed.dispose();}
  for(let i=0;i<350&&restored.magicDown;i++){
   saved.elapsed+=.02;
   second.manager.step(saved,.02);
   assert.equal(second.manager.solver,null);
  }
  assert(!restored.magicDown);
  assert.deepEqual([restored.magicHealth,restored.hitsRemaining],[28,2]);
 }finally{second.dispose();}
});
