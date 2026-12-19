import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

test('pause and resume before the revoked preparation settles reissue the live request without a device loss',async()=>{
 const disk=gunzipSync(readFileSync(new URL('./fixtures/savanna-pressure-wait.json.gz',import.meta.url))).toString();
 let release;
 const run=await nativeProductionAuthority(JSON.parse(disk),{...savedNativeAuthorityOptions(disk),drawCropCohort:true,emptyBeastPhysics:true,
  onReady:record=>record===run.records[0]?new Promise(resolve=>{release=resolve;}):undefined});
 try{
  const advance=()=>run.dispatch({kind:'advance',seconds:.1,steps:1,nightFastForward:false});
  const first=await advance();
  await untilProduction(run,()=>release,{publish:false});
  const original=run.records[0];
  const paused=run.command({kind:'pause',reason:'menu'});
  const resumed=run.command({kind:'resume',reason:'menu'});
  const move=advance();
  assert(move instanceof Promise);
  release();
  let done=false;
  move.then(()=>{done=true;},()=>{done=true;});
  await untilProduction(run,()=>done,{publish:false});
  const result=await move;
  assert.equal((await paused).elapsed,first.elapsed);
  assert.equal((await resumed).elapsed,first.elapsed);
  assert(Math.abs(result.elapsed-first.elapsed-.1)<1e-8);
  assert.equal(original.committed,false);
  const retry=run.records[1];
  assert(retry.committed);
  const a=original.resources.reference,b=retry.resources.reference;
  for(const key of ['actorId','bodyId','requestSequence','targetId'])assert.equal(a[key],b[key]);
  assert.equal(b.worldBoundary.effectiveTime,first.elapsed);
  assert.deepEqual(run.errors,[]);
  assert.deepEqual(run.faults,[]);
 }finally{release?.();await run.close();}
});
