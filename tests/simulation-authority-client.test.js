import test from 'node:test';import assert from 'node:assert/strict';import {createSimulationAuthorityClient} from '../src/simulation/simulation-authority-client.js';import {createMainSnapshotEncoder} from '../src/simulation/main-thread-snapshot-transport.js';
import {createWorkerGameRuntime} from '../src/simulation/worker-game-runtime.js';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';
import {createAuthorityResultSlot} from '../src/simulation/authority-result-slot.js';
function fixture(capacity=2,options={}){const sent=[],worker={postMessage:m=>sent.push(m),terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',capacity,...options,workerFactory:()=>worker});return {client,worker,sent,receive:data=>worker.onmessage({data})};}

test('ordinary Shield can omit preparation without retaining a structure hold',async()=>{
 const f=fixture(2,{nativeWorkerLifecycle:true}),command={kind:'castShield',id:'cast',x:0,z:0};
 try{
  f.receive({kind:'ready',session:'s'});await f.client.ready;
  assert.equal(f.client.preparesNativeShield,true);
  const respond=extra=>f.receive({kind:'nativeStructurePrepared',session:'s',id:f.sent.at(-1).id,version:1,...extra});
  const skipped=f.client.prepareNativeStructureCommand(command);
  respond({shieldPreparationSkipped:true});
  assert.deepEqual(await skipped,{version:1,shieldPreparationSkipped:true});
  await assert.rejects(f.client.finishNativeStructureCommand(command),/unavailable/);
  const prepared=f.client.prepareNativeStructureCommand(command);respond({});
  assert.deepEqual(await prepared,{version:1});
  const finish=f.client.finishNativeStructureCommand(command);
  f.receive({kind:'nativeStructureFinished',session:'s',id:f.sent.at(-1).id,version:1});
  assert.deepEqual(await finish,{version:1});
 }finally{f.client.dispose();}
});

test('a concurrent resource attachment or native producer invalidates a settled command ticket',async()=>{
 const dispatchFence=createAuthorityDispatchFence(),f=fixture(4,{dispatchFence});
 const authority=createAuthorityDispatchFence(f.sent[0].dispatchFence);
 f.receive({kind:'ready',session:'s'});await f.client.ready;
 const step=()=>f.client.submit({kind:'advance',seconds:.05,nightFastForward:true});
 const result=sequence=>f.receive({kind:'result',session:'s',sequence,authorityRecovery:{base:1}});
 try{
  const first=step();
  const attachment=f.client.attachNativeResourcePreparation({postMessage(){},close(){}});
  result(1);
  const firstTicket=(await first.result).hostedDispatchTicket;
  assert.equal(f.client.mutationIdle(),false);
  assert.equal(dispatchFence.confirm(firstTicket),false);
  f.receive({kind:'nativeResourcePreparationAttached',session:'s',version:1});await attachment;
  const second=step();authority.admit();result(2);
  assert.equal(dispatchFence.confirm((await second.result).hostedDispatchTicket),false);
  const third=step();result(3);
  const ticket=(await third.result).hostedDispatchTicket;
  assert.equal(f.client.mutationIdle(),true);
  assert(dispatchFence.confirm(ticket));
  assert(dispatchFence.seal(ticket));
  assert.throws(()=>authority.admit(),/sealed/);
  const denied=step();
  await assert.rejects(denied.result,/sealed/);
  assert.equal(f.sent.filter(row=>row.kind==='command').length,3);
 }finally{f.client.dispose();}
});

function mockClock(t){
 const savedPerformance=globalThis.performance,timers=new Map();
 let now=0,id=0;
 globalThis.performance={now:()=>now};
 t.mock.method(globalThis,'setTimeout',(callback,delay)=>{timers.set(++id,{callback,at:now+delay});return id;});
 t.mock.method(globalThis,'clearTimeout',timer=>timers.delete(timer));
 return {reach(at){now=at;for(const [timer,item] of [...timers])if(item.at<=at){timers.delete(timer);item.callback();}},
  restore(){globalThis.performance=savedPerformance;}};
}

test('a posted advance that never arrives retains the original Worker error at the supervision deadline',async t=>{
 const {reach,restore}=mockClock(t),failures=[];
 const fence=createAuthorityDispatchFence(),f=fixture(2,{dispatchFence:fence,superviseWorker:true,
  onTerminalFailure:(error,detail)=>failures.push([error.message,detail])});
 try{
  f.receive({kind:'ready',session:'s'});await f.client.ready;
  const pending=f.client.submit({kind:'advance',seconds:.05});
  const rejected=assert.rejects(pending.result,/Authority vanished after its send/);
  const {advanceDispatchTicket:ticket}=f.sent.at(-1);
  assert(fence.claimAdvance(ticket));assert(fence.markAdvancePosted(ticket));
  f.worker.onerror({message:'Authority vanished after its send',preventDefault(){}});
  const later=assert.rejects(f.client.submit({kind:'snapshot'}).result,/Authority vanished after its send/);
  reach(2000);reach(21999);
  assert.deepEqual(failures,[]);
  assert.equal(f.sent.some(message=>message.kind==='authorityProbe'),false);
  reach(22000);await Promise.all([rejected,later]);
  assert.deepEqual(failures,[['Authority vanished after its send',{lostWorker:true}]]);
  assert.equal(f.sent.filter(message=>message.kind==='command').length,1);
  assert.equal(f.worker.terminated,true);
 }finally{f.client.dispose();restore();}
});

test('silent authority loss consumes a complete shared result without its signal',async t=>{
 const {reach,restore}=mockClock(t),failures=[];
 const fence=createAuthorityDispatchFence(),f=fixture(2,{dispatchFence:fence,superviseWorker:true,incrementalPublications:true,
  nativeAuthorityCheckpoints:true,runningAuthorityRecovery:true,onTerminalFailure:(error,detail)=>failures.push([error.message,detail])});
 try{
  f.receive({kind:'ready',session:'s'});await f.client.ready;
  const first=f.client.submit({kind:'snapshot'});
  f.receive({kind:'result',session:'s',sequence:1,snapshot:'{}'});await first.result;
  const pending=f.client.submit({kind:'advance',seconds:.05});
  const {advanceDispatchTicket:ticket}=f.sent.at(-1),slot=createAuthorityResultSlot(f.sent[0].authorityResultSlot);
  assert(fence.claimAdvance(ticket));
  assert(slot.write(ticket,{kind:'result',session:'s',sequence:2,elapsed:.05,terrainChanged:false,
   authorityRecovery:{running:true,base:2},snapshotDelta:{version:1,baseSequence:1,changed:[],removed:[]}}));
  reach(2000);reach(22000);
  assert.deepEqual(failures,[]);
  const received=await pending.result;
  assert.equal(received.sequence,2);
  assert.equal(received.snapshot,'{}');
  f.client.settleTerminalAdvance(ticket,received);
  assert.deepEqual(failures,[['Simulation authority stopped responding',{
   lostWorker:true,completedAdvance:{ticket,sequence:2,elapsed:.05,staged:true}}]]);
  assert.equal(f.worker.terminated,true);
 }finally{f.client.dispose();restore();}
});

test('resource attachment bypasses the in-flight command without reserving a game sequence',async()=>{
 const f=fixture(4);f.receive({kind:'ready',session:'s'});await f.client.ready;
 const first=f.client.submit({kind:'snapshot'}),port={postMessage(){},close(){}},attachment=f.client.attachNativeResourcePreparation(port),second=f.client.submit({kind:'pause',reason:'fixture'});
 assert.equal(f.sent.at(-1).kind,'attachNativeResourcePreparation');assert.equal(f.client.status().inflight,1);
 f.receive({kind:'result',session:'s',sequence:1});await first.result;assert.equal(f.sent.at(-1).command.sequence,2);
 f.receive({kind:'nativeResourcePreparationAttached',session:'s',version:1});assert.deepEqual(await attachment,{version:1,session:'s'});
 f.receive({kind:'result',session:'s',sequence:2});await second.result;assert.equal(f.client.status().next,3);f.client.dispose();
});

test('resource attachment failure and disposal settle the separate RPC without hiding command results',async()=>{
 const f=fixture();f.receive({kind:'ready',session:'s'});await f.client.ready;const port={postMessage(){},close(){this.closed=true;}};
 const first=f.client.attachNativeResourcePreparation(port);f.receive({kind:'nativeResourcePreparationAttachError',session:'s',message:'unavailable'});await assert.rejects(first,/unavailable/);assert.equal(f.client.status().state,'ready');
 const next=f.client.attachNativeResourcePreparation(port),rejected=assert.rejects(next,/disposed/);f.client.dispose();await rejected;assert(port.closed);
});
test('native control attachment runs between commands without consuming a game sequence',async()=>{
 const f=fixture(4);f.receive({kind:'ready',session:'s'});await f.client.ready;
 const first=f.client.submit({kind:'snapshot'}),second=f.client.submit({kind:'pause',reason:'fixture'});
 const port={postMessage(){},close(){}},attached=f.client.attachNativeIntentControl(port);
 assert.equal(f.sent.at(-1).command.sequence,1);
 f.receive({kind:'result',session:'s',sequence:1});await first.result;
 assert.equal(f.sent.at(-1).kind,'attachNativeIntentControl');
 assert.equal(f.sent.filter(message=>message.kind==='command').length,1);
 f.receive({kind:'nativeIntentControlAttached',session:'s',authorityEpoch:'native/1',sequence:19});
 assert.deepEqual(await attached,{authorityEpoch:'native/1',sequence:19});
 assert.equal(f.sent.at(-1).command.sequence,2);
 f.receive({kind:'result',session:'s',sequence:2});await second.result;
 assert.equal(f.client.status().next,3);f.client.dispose();
});

test('authority loss after claiming an advance but before publishing its slot stamp cannot recover a partial result',async t=>{
 const {reach,restore}=mockClock(t),failures=[];
 const fence=createAuthorityDispatchFence(),f=fixture(2,{dispatchFence:fence,superviseWorker:true,incrementalPublications:true,
  nativeAuthorityCheckpoints:true,runningAuthorityRecovery:true,onTerminalFailure:(error,detail)=>failures.push([error.message,detail])});
 try{
  f.receive({kind:'ready',session:'s'});await f.client.ready;
  const first=f.client.submit({kind:'snapshot'});
  f.receive({kind:'result',session:'s',sequence:1,snapshot:'{}'});await first.result;
  const pending=f.client.submit({kind:'advance',seconds:.05});
  const rejected=assert.rejects(pending.result,/stopped responding/);
  const {advanceDispatchTicket:ticket}=f.sent.at(-1),buffer=f.sent[0].authorityResultSlot;
  assert(fence.claimAdvance(ticket));
  // Simulate a payload and length already copied, but no atomic publication.
  const bytes=new TextEncoder().encode('{"kind":"result","session":"s","sequence":2,"authorityRecovery":{"running":true,"base":2},"terrainChanged":false,"snapshotDelta":{"version":1,"baseSequence":1,"changed":[],"removed":[]}}');
  new Uint8Array(buffer,8).set(bytes);Atomics.store(new Int32Array(buffer,0,2),1,bytes.length);
  reach(2000);reach(22000);await rejected;
  assert.deepEqual(failures,[['Simulation authority stopped responding',{lostWorker:true}]]);
  assert.equal(f.worker.terminated,true);
 }finally{f.client.dispose();restore();}
});
test('native control can attach while terrain blocks simulation, and disposal rejects its pending RPC',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){this.terminated=true;}},
  client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},
   terrainHistory:{maxPending:4,maxRetainedBytes:4096,maxBatchBytes:2048,maxBatchRevisions:4},workerFactory:()=>worker});
 worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 worker.onmessage({data:{kind:'terrainPressure',session:'s',blocked:true}});
 const port={postMessage(){},close(){this.closed=true;}},attachment=client.attachNativeIntentControl(port),
  command=client.submit({kind:'snapshot'}),settled=Promise.allSettled([attachment,command.result]);
 assert.equal(sent.at(-1).kind,'attachNativeIntentControl');
 client.dispose();assert.deepEqual((await settled).map(item=>item.status),['rejected','rejected']);
 assert.equal(port.closed,true);assert.equal(worker.terminated,true);
});
test('the authority client validates stationary wave recovery and its replacement world boundary',async()=>{
 const cropWave={version:1,raidId:'raid-38-night',at:80,pending:[],finished:[],
  intermission:{nextWaveIndex:1,lastActorId:'animal-14'}};
 const waitingWave={version:1,raidId:cropWave.raidId,at:80,pending:[],finished:[],waitingBirthAt:78,
  waiting:{raidSpawnSequence:20,centerId:2,centerX:1,centerZ:2,bodies:[
   {actorId:14,bodyId:3,x:10,z:4,radius:1.55,yaw:0,phase:0,exitX:12,exitZ:4,at:78,since:78,quota:7}
  ]}};
 const committed={version:1,authorityEpoch:'native/1',nativeSession:1,ticket:20,effectiveTime:79};
 for(const {enabled=true,cut=null,wave=cropWave,error} of [
  {},{cut:committed},{cut:{...committed,authorityEpoch:'foreign/1'},error:/Invalid replacement world cut/},
  {wave:{...cropWave,intermission:undefined},error:/Invalid replacement world cut/},
  {wave:{...cropWave,pending:[{}]},error:/Invalid held crop wave/},
  {enabled:false,error:/Intermission recovery is unavailable/i},
  {wave:waitingWave},{wave:waitingWave,cut:committed},
  {wave:waitingWave,cut:{...committed,effectiveTime:81},error:/Invalid held crop wave/},
  {wave:waitingWave,cut:{},error:/Invalid native world resource boundary/},
  {wave:{...waitingWave,waiting:undefined},error:/Invalid held crop wave/},
  {wave:waitingWave,enabled:false,error:/Waiting crop wave recovery is unavailable/},
 ]){
  const f=fixture(2,{nativeWorkerLifecycle:enabled});
  try{
   f.receive({kind:'ready',session:'s'});await f.client.ready;
   const publication=f.client.submit({kind:'snapshot'});
   f.receive({kind:'result',session:'s',sequence:1});await publication.result;
   const attached=f.client.attachNativeIntentControl({postMessage(){}},{recoveryHold:30});
   f.receive({kind:'nativeIntentControlAttached',session:'s',authorityEpoch:'native/1',sequence:12,
    recoveredWorkerRoute:{version:2,holdId:30,publicationSequence:1,terrainManifest:{chunks:[]},worldBoundary:cut,members:[],cropWave:wave}});
   if(error)await assert.rejects(attached,error);
   else{
    const result=(await attached).recoveredWorkerRoute;
    assert.deepEqual(result.worldBoundary,cut);
    assert.deepEqual(result.cropWave,wave);
    assert.deepEqual(result.members,[]);
   }
  }finally{f.client.dispose();}
 }
});
test('authority client forwards the product diagnostic selection without changing defaults',()=>{for(const [option,expected] of [[undefined,undefined],[false,false],[true,undefined]]){const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',...(option===undefined?{}:{captureHyenaDiagnostics:option}),workerFactory:()=>worker});client.ready.catch(()=>{});assert.equal(sent[0].captureHyenaDiagnostics,expected);client.dispose();}assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',captureHyenaDiagnostics:'false'}),/Invalid/);});
test('world observation is sent only when explicitly requested',()=>{const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',observeWorldMotion:true,workerFactory:()=>worker});assert.equal(sent[0].observeWorldMotion,true);client.ready.catch(()=>{});client.dispose();const standard=fixture();assert.equal(standard.sent[0].observeWorldMotion,undefined);standard.client.ready.catch(()=>{});standard.client.dispose();assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',observeWorldMotion:'yes',workerFactory:()=>worker}),/authority client/);});
test('historical event capture is opt-in and forwarded to the authority worker',()=>{const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',captureHistoricalEvents:true,workerFactory:()=>worker});client.ready.catch(()=>{});assert.equal(sent[0].captureHistoricalEvents,true);client.dispose();const standard=fixture();standard.client.ready.catch(()=>{});assert.equal(standard.sent[0].captureHistoricalEvents,undefined);standard.client.dispose();assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',captureHistoricalEvents:'yes',workerFactory:()=>worker}),/authority client/);});
test('historical terrain inspection and reattachment preserve authority ordering',async()=>{
 const sent=[],worker={postMessage:(message,transfer)=>sent.push({message,transfer}),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory:{maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},onTerrainJournal:()=>{},workerFactory:()=>worker}),handoff={epoch:'e',lastSequence:1,chunks:[{cx:0,cz:0,revision:1}]};
 worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;const inspect=client.inspectTerrainRecoveryHandoff(1),pending=client.submit({kind:'snapshot'});assert.equal(sent.at(-1).message.kind,'inspectTerrainRecoveryHandoff');worker.onmessage({data:{kind:'terrainRecoveryHandoff',session:'s',handoff}});assert.deepEqual(await inspect,handoff);assert.equal(sent.at(-1).message.kind,'command');worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await pending.result;
 const port={},switching=client.reattachTerrain(port,{historicalHandoff:handoff});assert.deepEqual(sent.at(-1).message.historicalHandoff,handoff);worker.onmessage({data:{kind:'terrainReattachError',session:'s',message:'boundary changed'}});await assert.rejects(switching,/boundary changed/);assert.equal(client.status().state,'ready');const retry=client.reattachTerrain(port,{historicalHandoff:handoff});worker.onmessage({data:{kind:'terrainReattached',session:'s'}});await retry;client.dispose();
});
test('recoverable terrain failure holds queued commands until a replacement channel is negotiated',async()=>{
 const sent=[],failures=[],worker={postMessage:m=>sent.push(m),terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory:{maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},onTerrainJournal:()=>{},recoverHistoricalTerrainFailures:true,onTerrainFailure:error=>failures.push(error.message),workerFactory:()=>worker});worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;worker.onmessage({data:{kind:'terrainHistoryFailure',session:'s',message:'channel lost'}});assert.deepEqual(failures,['channel lost']);assert.equal(client.terrainBlocked(),true);assert.equal(worker.terminated,undefined);const queued=client.submit({kind:'snapshot'}),inspection=client.inspectTerrainRecoveryHandoff(0);assert.equal(sent.at(-1).kind,'inspectTerrainRecoveryHandoff');const handoff={epoch:'e',lastSequence:0,chunks:[]};worker.onmessage({data:{kind:'terrainRecoveryHandoff',session:'s',handoff}});await inspection;const attached=client.reattachTerrain({},{historicalHandoff:handoff});worker.onmessage({data:{kind:'terrainReattached',session:'s'}});await attached;assert.equal(sent.at(-1).kind,'reattachTerrain');worker.onmessage({data:{kind:'terrainPressure',session:'s',blocked:false}});assert.equal(sent.at(-1).kind,'command');worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await queued.result;client.dispose();
});
test('terrain failure during an active authority command remains fatal',async()=>{
 const worker={postMessage(){},terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory:{maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},onTerrainJournal:()=>{},recoverHistoricalTerrainFailures:true,onTerrainFailure:()=>{},workerFactory:()=>worker});worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;const active=client.submit({kind:'snapshot'}),rejected=assert.rejects(active.result,/failed during command/);worker.onmessage({data:{kind:'terrainHistoryFailure',session:'s',message:'failed during command'}});await rejected;assert.equal(worker.terminated,true);
});
test('historical terrain pressure preserves queued command order without blocking the caller',async()=>{const sent=[],pressure=[],worker={postMessage:m=>sent.push(m),terminate(){this.terminated=true;}},terrainHistory={maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory,onTerrainPressure:blocked=>pressure.push(blocked),workerFactory:()=>worker});assert.deepEqual(sent[0].terrainHistory,terrainHistory);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;worker.onmessage({data:{kind:'terrainPressure',session:'s',blocked:true}});const a=client.submit({kind:'snapshot'}),b=client.submit({kind:'pause'});assert.equal(client.terrainBlocked(),true);assert.equal(sent.filter(x=>x.kind==='command').length,0);worker.onmessage({data:{kind:'terrainPressure',session:'s',blocked:false}});assert.deepEqual(pressure,[true,false]);assert.equal(sent.at(-1).command.sequence,1);worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await a.result;assert.equal(sent.at(-1).command.sequence,2);worker.onmessage({data:{kind:'result',session:'s',sequence:2}});await b.result;client.dispose();});
test('historical terrain transport failure rejects current and queued commands permanently',async()=>{const worker={postMessage(){},terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory:{maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},workerFactory:()=>worker});worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;const a=client.submit({kind:'snapshot'}),b=client.submit({kind:'pause'}),results=Promise.allSettled([a.result,b.result]);worker.onmessage({data:{kind:'terrainHistoryFailure',session:'s',message:'capacity exceeded'}});assert.deepEqual((await results).map(x=>x.status),['rejected','rejected']);assert.equal(client.submit({kind:'snapshot'}).reason,'failed');assert.equal(worker.terminated,true);});
test('historical terrain may be journalled before the matching confirmed result',async()=>{const sent=[],seen=[],worker={postMessage:m=>sent.push(m),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',terrainPort:{},terrainHistory:{maxPending:16,maxRetainedBytes:4096,maxBatchBytes:4096,maxBatchRevisions:8},onTerrainJournal:(sequence,chunks)=>seen.push([sequence,chunks[0].cx]),workerFactory:()=>worker});assert.equal(sent[0].qaTerrainJournal,true);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;const request=client.submit({kind:'snapshot'});worker.onmessage({data:{kind:'terrainJournal',session:'s',sequence:1,chunks:[{cx:4}]}});worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await request.result;assert.deepEqual(seen,[[1,4]]);client.dispose();});
test('authority client negotiates incremental results and preserves ordered checkpoints',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',incrementalPublications:true,workerFactory:()=>worker}),encoder=createMainSnapshotEncoder();assert.equal(sent[0].incrementalPublications,true);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 const state=n=>JSON.stringify({elapsed:n,padding:'x'.repeat(500)}),receive=(n,value,events=[],forceFull=false)=>{const publication={kind:'result',session:'s',sequence:n,snapshot:state(value),events};const encoded=encoder.encode({kind:'publication',publication},{forceFull}).publication;worker.onmessage({data:structuredClone(encoded)});return encoded;};
 const first=client.submit({kind:'snapshot'});receive(1,1);assert.deepEqual(JSON.parse((await first.result).snapshot),JSON.parse(state(1)));
 const next=client.submit({kind:'advance',seconds:.1});const wire=receive(2,2,[{id:'event-2'}]);assert.ok(wire.snapshotDelta);const result=await next.result;assert.deepEqual(JSON.parse(result.snapshot),JSON.parse(state(2)));assert.deepEqual(result.events,[{id:'event-2'}]);
 const view=client.submit({kind:'setNavigationView'}),unchanged={kind:'result',session:'s',sequence:3,unchanged:true,events:[]};worker.onmessage({data:encoder.encode({kind:'publication',publication:unchanged}).publication});assert.equal((await view.result).unchanged,true);
 const checkpoint=client.submit({kind:'snapshot'}),checkpointWire=receive(4,3,[],true);assert.equal(checkpointWire.snapshot,state(3));assert.equal((await checkpoint.result).snapshot,state(3));const later=client.submit({kind:'advance',seconds:.1}),laterWire=receive(5,4);assert.equal(laterWire.snapshotDelta.baseSequence,4);assert.deepEqual(JSON.parse((await later.result).snapshot),JSON.parse(state(4)));client.dispose();
 assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',incrementalPublications:'yes',workerFactory:()=>worker}),/Invalid authority client/);
});
test('invalid incremental authority response fails pending commands without advancing',async()=>{
 const worker={postMessage(){},terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',incrementalPublications:true,workerFactory:()=>worker});worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 const first=client.submit({kind:'snapshot'}),second=client.submit({kind:'snapshot'}),results=Promise.allSettled([first.result,second.result]);worker.onmessage({data:{kind:'result',session:'s',sequence:1,snapshotDelta:{version:1,baseSequence:0,changed:[],removed:[]}}});assert.deepEqual((await results).map(result=>result.status),['rejected','rejected']);assert.equal(worker.terminated,true);assert.equal(client.status().state,'failed');
});
test('prepared authority permits one initial terrain bootstrap without enabling recovery',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',allowTerrainBootstrap:true,workerFactory:()=>worker});
 assert.equal(sent[0].allowTerrainBootstrap,true);assert.equal(sent[0].qaTerrainJournal,undefined);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 await assert.rejects(client.reattachTerrain({}),/Only initial terrain bootstrap/);
 const pending=client.reattachTerrain({},{bootstrap:true});assert.equal(sent.at(-1).bootstrap,true);worker.onmessage({data:{kind:'terrainReattached',session:'s'}});await pending;
 await assert.rejects(client.reattachTerrain({},{bootstrap:true}),/Only initial terrain bootstrap/);client.dispose();
});
test('journalled authority permits ordered terrain reattachment without QA mode',async()=>{
 const sent=[],worker={postMessage:(message,transfer)=>sent.push({message,transfer}),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',onTerrainJournal:()=>{},workerFactory:()=>worker});
 worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 const port={},pending=client.reattachTerrain(port);assert.equal(sent.at(-1).message.kind,'reattachTerrain');assert.deepEqual(sent.at(-1).transfer,[port]);
 const command=client.submit({kind:'snapshot'});assert.equal(sent.at(-1).message.kind,'reattachTerrain');
 worker.onmessage({data:{kind:'terrainReattached',session:'s'}});await pending;assert.equal(sent.at(-1).message.kind,'command');
 worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await command.result;client.dispose();
});
test('disposing during terrain reattachment rejects both the switch and queued commands',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){this.terminated=true;}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',onTerrainJournal:()=>{},workerFactory:()=>worker});
 worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 const switching=client.reattachTerrain({}),command=client.submit({kind:'snapshot'});
 const results=Promise.allSettled([switching,command.result]);client.dispose();
 const settled=await results;assert.deepEqual(settled.map(result=>result.status),['rejected','rejected']);
 assert.match(settled[0].reason.message,/disposed/);assert.match(settled[1].reason.message,/disposed/);
 assert.equal(sent.filter(message=>message.kind==='command').length,0);assert.equal(worker.terminated,true);
});
test('shared rigs remain opt in to the authority worker',()=>{const sent=[],worker={postMessage:m=>sent.push(m),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',shareSpeciesRigs:true,workerFactory:()=>worker});assert.equal(sent[0].shareSpeciesRigs,true);client.ready.catch(()=>{});client.dispose();const usual=fixture();assert.equal(usual.sent[0].shareSpeciesRigs,undefined);usual.client.ready.catch(()=>{});usual.client.dispose();});
test('authoritative guardian placement can be enabled without QA mode',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',guardianPlacement:true,workerFactory:()=>worker});
 assert.equal(sent[0].guardianPlacement,true);assert.equal(sent[0].qaGuardianOrigin,undefined);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;
 const context={epoch:'epoch',publication:{sequence:3},camera:{position:[1,2,3]}},command=client.submit({kind:'castAttack',id:'a',x:1,z:2,targetId:'beast',guardianContext:context});context.publication.sequence=99;
 assert.equal(sent.at(-1).command.guardianContext.publication.sequence,3);worker.onmessage({data:{kind:'result',session:'s',sequence:1,value:true}});await command.result;client.dispose();
});
test('commands queue in order and reject capacity without consuming a sequence',async()=>{const f=fixture(),a=f.client.submit({kind:'pause',reason:'test'}),b=f.client.submit({kind:'snapshot'});assert.equal(f.client.submit({kind:'snapshot'}).reason,'capacity');assert.equal(f.sent.length,1);f.receive({kind:'ready',session:'s'});await f.client.ready;assert.equal(f.sent[1].command.sequence,1);f.receive({kind:'result',session:'s',sequence:1});await a.result;assert.equal(f.sent[2].command.sequence,2);f.receive({kind:'result',session:'s',sequence:2});await b.result;assert.equal(f.client.status().next,3);f.client.dispose();});
test('wrong session or out-of-order responses fail all pending commands',async()=>{const f=fixture();f.receive({kind:'ready',session:'s'});await f.client.ready;const a=f.client.submit({kind:'snapshot'}),b=f.client.submit({kind:'snapshot'}),rejected=Promise.allSettled([a.result,b.result]);f.receive({kind:'result',session:'wrong',sequence:1});assert.deepEqual((await rejected).map(x=>x.status),['rejected','rejected']);assert.equal(f.client.status().state,'failed');assert.equal(f.worker.terminated,true);assert.equal(f.client.submit({kind:'snapshot'}).reason,'failed');});
test('queued commands capture their values at admission',async()=>{const f=fixture(),command={kind:'castShield',id:'shield',x:1,z:2,selection:{origin:{x:3,y:4,z:5}}},a=f.client.submit(command);command.selection.origin.x=99;command.x=77;f.receive({kind:'ready',session:'s'});await f.client.ready;assert.equal(f.sent[1].command.x,1);assert.equal(f.sent[1].command.selection.origin.x,3);f.receive({kind:'result',session:'s',sequence:1});await a.result;f.client.dispose();});

test('worker command error terminates authority and cannot publish another journal',async()=>{
 const f=fixture();f.receive({kind:'ready',session:'s'});await f.client.ready;
 const first=f.client.submit({kind:'advance',seconds:.1,nightFastForward:false}),next=f.client.submit({kind:'snapshot'}),results=Promise.allSettled([first.result,next.result]);
 f.receive({kind:'error',session:'s',sequence:1,message:'command failed after partial work'});
 assert.deepEqual((await results).map(r=>r.status),['rejected','rejected']);assert.equal(f.worker.terminated,true);assert.equal(f.client.submit({kind:'snapshot'}).reason,'failed');
 assert.equal(f.sent.filter(m=>m.kind==='command').length,1);
});
test('Hosted dispatch reports a native authority failure between commands',async()=>{
 const f=fixture(),failures=[];
 const world={createConfirmedReceiver:()=>({accept:()=>({accepted:true}),status:()=>({sequence:1,lastElapsed:0})})};
 const runtime=createWorkerGameRuntime({client:f.client,world,session:'s',now:()=>0,schedule:()=>1,cancel(){},
  onError:error=>failures.push(error)});
 try{
  const started=runtime.start();
  f.receive({kind:'ready',session:'s'});
  await new Promise(resolve=>setImmediate(resolve));
  f.receive({kind:'result',session:'s',sequence:1,residency:{missing:[]},events:[]});
  await started;
  assert.equal(f.client.status().inflight,null);
  f.receive({kind:'nativeIntentControlFailure',session:'s',message:'Native mutation fence timed out'});
  await assert.rejects(runtime.submit({kind:'snapshot'}),{message:'Native mutation fence timed out'});
  assert.deepEqual(failures.map(error=>error.message),['Native mutation fence timed out']);
  assert.equal(runtime.status().running,false);
  assert.equal(f.sent.filter(message=>message.kind==='command').length,1);
 }finally{runtime.dispose();}
});
test('terrain journal is delivered before its matching command result',async()=>{
 const sent=[],seen=[],worker={postMessage:m=>sent.push(m),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',onTerrainJournal:(sequence,chunks)=>seen.push({sequence,chunks}),workerFactory:()=>worker});
 worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;const request=client.submit({kind:'snapshot'});worker.onmessage({data:{kind:'terrainJournal',session:'s',sequence:1,chunks:[{cx:0,cz:0}]}});worker.onmessage({data:{kind:'result',session:'s',sequence:1}});await request.result;assert.deepEqual(seen,[{sequence:1,chunks:[{cx:0,cz:0}]}]);client.dispose();
});

test('authored center templates are forwarded only when explicitly enabled',()=>{
 const defaults=fixture();assert.equal(defaults.sent[0].authoredCenterTemplates,undefined);defaults.client.ready.catch(()=>{});defaults.client.dispose();
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'authored',authoredCenterTemplates:true,workerFactory:()=>worker});assert.equal(sent[0].authoredCenterTemplates,true);client.ready.catch(()=>{});client.dispose();
});

test('native checkpoint permission is explicit and independent of diagnostic mode',()=>{
 const defaults=fixture();assert.equal(defaults.sent[0].nativeAuthorityCheckpoints,undefined);defaults.client.ready.catch(()=>{});defaults.client.dispose();
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'native',nativeAuthorityCheckpoints:true,workerFactory:()=>worker});assert.equal(sent[0].nativeAuthorityCheckpoints,true);client.ready.catch(()=>{});client.dispose();
 assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'native',nativeAuthorityCheckpoints:'yes',workerFactory:()=>worker}),/Invalid authority client/);
});
test('checkpoint-only raid wait capture is sent explicitly to the authority',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',checkpointRaidWaitsOnly:true,workerFactory:()=>worker});
 assert.equal(sent[0].checkpointRaidWaitsOnly,true);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;client.dispose();
});
test('compact presentation paths are explicitly negotiated with the authority',async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}},client=createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',compactPresentationPaths:true,workerFactory:()=>worker});assert.equal(sent[0].compactPresentationPaths,true);worker.onmessage({data:{kind:'ready',session:'s'}});await client.ready;client.dispose();assert.throws(()=>createSimulationAuthorityClient({snapshot:'{}',chunkKeys:[],session:'s',compactPresentationPaths:'yes',workerFactory:()=>worker}),/Invalid authority client/);
});
