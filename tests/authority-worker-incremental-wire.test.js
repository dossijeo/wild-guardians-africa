import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {createSimulationAuthority} from '../src/simulation/simulation-authority.js';
import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';

test('actual authority Worker transports incremental WASM states, pauses and checkpoints in order',{timeout:15000},async()=>{
 const snapshot=serialize(deserialize(gunzipSync(readFileSync('tests/fixtures/sabana712-d6-native-multi-reservation.json.gz')).toString())),module=new WebAssembly.Module(readFileSync('src/world/wild-engine/spatial-savanna.wasm')),keys=[];for(let z=-1;z<=2;z++)for(let x=1;x<=3;x++)keys.push(`${x},${z}`);
 const plugin={name:'wasm-url',setup(builder){builder.onResolve({filter:/\.wasm\?url$/},()=>({path:'wasm-url',namespace:'test-url'}));builder.onLoad({filter:/.*/,namespace:'test-url'},()=>({contents:'export default "wild-engine.wasm"',loader:'js'}));}};
 const bundle=await build({entryPoints:[resolve('src/simulation/simulation-authority-worker.js')],bundle:true,write:false,platform:'node',format:'iife',define:{'import.meta.env':'{"DEV":false}'},plugins:[plugin]});
 const shim=`const {parentPort}=require('node:worker_threads');const {readFileSync}=require('node:fs');globalThis.self=globalThis;globalThis.crypto=require('node:crypto').webcrypto;globalThis.fetch=async()=>new Response(readFileSync(${JSON.stringify(resolve('src/world/wild-engine/spatial-savanna.wasm'))}));globalThis.postMessage=value=>parentPort.postMessage(value);globalThis.close=()=>parentPort.close();\n${bundle.outputFiles[0].text}
 let retained;
 parentPort.on('message',async data=>{
  if(data.kind==='command'&&data.command.sequence===8){retained=data;postMessage({kind:'testRetained',ticket:data.advanceDispatchTicket});return;}
  if(data.kind==='testRelease'){
   await self.onmessage({data:retained});
   // Reuse the same sequence on a read to distinguish a canceled advance
   // from one that executed but whose response was merely dropped.
   await self.onmessage({data:{kind:'command',session:retained.session,command:{kind:'snapshot',sequence:8}}});
   postMessage({kind:'testReleased'});return;
  }
  await self.onmessage({data});
 });`;
 const raw=[],reference=createSimulationAuthority(module,snapshot,keys,{compactPausedAcks:true,checkpointRaidWaitsOnly:true,compactPresentationPaths:true,prepareTransportSnapshots:true,observeWorldMotion:true,captureHyenaDiagnostics:false}),fence=createAuthorityDispatchFence();
 let thread,lastAdvanceTicket,retained,released;
 const held=new Promise(resolve=>{retained=resolve;}),done=new Promise(resolve=>{released=resolve;});
 function workerFactory(){
  thread=new Worker(shim,{eval:true});
  const wrapper={postMessage(value,transfer){
   if(value.advanceDispatchTicket!==undefined)lastAdvanceTicket=value.advanceDispatchTicket;
   thread.postMessage(value,transfer);
  },terminate:()=>thread.terminate()};
  thread.on('message',data=>{
   if(data.kind==='testRetained'){retained(data.ticket);return;}
   if(data.kind==='testReleased'){released();return;}
   raw.push(data);
   if(data.sequence!==8)wrapper.onmessage?.({data});
  });
  thread.on('error',error=>wrapper.onerror?.({message:error.message}));return wrapper;
 }
 const client=createSimulationAuthorityClient({session:'s',snapshot,chunkKeys:keys,incrementalPublications:true,compactPausedAcks:true,checkpointRaidWaitsOnly:true,compactPresentationPaths:true,nativeAuthorityCheckpoints:true,observeWorldMotion:true,captureHyenaDiagnostics:false,dispatchFence:fence,workerFactory});
 try{await client.ready;const commands=[{kind:'snapshot'},{kind:'pause',reason:'menu'},{kind:'advance',seconds:.05,nightFastForward:false},{kind:'resume',reason:'menu'},{kind:'advance',seconds:.05,nightFastForward:false,captureClockSegments:true},{kind:'snapshot',nativeAuthorityCheckpoint:true}];for(const [index,command] of commands.entries()){const result=await client.submit(command).result,expected=reference.execute({...command,sequence:index+1});assert.equal(result.sequence,index+1);assert.deepEqual(result.events,expected.events);assert.deepEqual(result.value,expected.value);if(!result.unchanged)assert.equal(result.snapshot,expected.snapshot);if(command.nativeAuthorityCheckpoint)assert.deepEqual(result.nativeAuthorityCheckpoint,expected.nativeAuthorityCheckpoint);if(command.captureClockSegments){const trace={...result.worldMotionTrace};delete trace.terrainManifest;assert.deepEqual(trace,expected.worldMotionTrace);assert.equal(Object.hasOwn(result.worldMotionTrace,'hyenaTickSamples'),false);assert.equal(result.worldMotionTrace.actorTickStates.complete,true);}}
  const wire=raw.filter(item=>item.kind==='result');assert.equal(wire.length,commands.length);assert.equal(typeof wire[0].snapshot,'string');assert.equal(typeof wire.at(-1).snapshot,'string');assert.ok(wire.slice(1,-1).some(item=>item.snapshotDelta),'intermediate wire must include a delta');assert.ok(wire.slice(1,-1).filter(item=>item.snapshotDelta).every(item=>!Object.hasOwn(item,'snapshot')));
  const advance={kind:'advance',seconds:.05,nightFastForward:false};
  const prior=await client.submit(advance).result;
  const ticket=lastAdvanceTicket;
  assert(fence.confirm(ticket));
  const pending=client.submit(advance).result;
  const rejected=assert.rejects(pending,/disposed/);
  assert.equal(await held,lastAdvanceTicket);
  assert.notEqual(lastAdvanceTicket,ticket);
  assert(fence.seal(ticket,{allowUnclaimedAdvance:true}));
  thread.postMessage({kind:'testRelease'});
  await done;
  const late=raw.filter(item=>item.sequence===8);
  assert.equal(late.length,1);
  assert.equal(late[0].kind,'result');
  assert.equal(late[0].elapsed,prior.elapsed);
  assert.equal(late[0].stepsExecuted,undefined);
  client.dispose();await rejected;
 }finally{client.dispose();reference.dispose();}
});
