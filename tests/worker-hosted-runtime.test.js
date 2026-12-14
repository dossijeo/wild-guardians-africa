import test from 'node:test';
import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {once} from 'node:events';
import {createWorkerHostedRuntime} from '../src/simulation/worker-hosted-runtime.js';
import {resolvePresentationRecoveryOptions} from '../src/simulation/presentation-recovery-options.js';
import {openVisualStream} from '../src/simulation/visual-publication-stream.js';
import {createPresentationRecoveryJournal} from '../src/simulation/presentation-recovery-journal.js';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';
import {createRunningAuthorityRecoveryEncoder} from '../src/simulation/running-authority-recovery-transport.js';

for(const kind of ['snapshot','pause'])test(`hosted ${kind} checkpoint replies keep the restore snapshot out of the confirmed receiver`,async()=>{
 const messages=[],received=[],worker={postMessage:message=>messages.push(message),terminate(){}};
 let sequence=0;
 const receiver={accept(publication){received.push(publication);sequence=publication.sequence;return {accepted:true};},
  acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:0})};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{nativeAuthorityCheckpoints:true},workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  const start=runtime.start();
  send({kind:'publication',publication:{sequence:1,elapsed:0,events:[]}});
  send({kind:'started',sequence:1,status:{}});await start;
  const command=kind==='pause'?{kind,reason:'menu'}:{kind,nativeAuthorityCheckpoint:true};
  const save=runtime.submit(command),request=messages.findLast(message=>message.kind==='command');
  assert.deepEqual(request.command,{...command,nativeAuthorityCheckpoint:true});
  const live=JSON.stringify({raid:{animals:[{path:null}]}});
  const disk=JSON.stringify({raid:{animals:[{path:[{x:1,z:2}]}]}});
  const publication={sequence:2,elapsed:0,events:[],snapshot:live,saveAvailable:true,nativeAuthorityCheckpoint:{version:3}};
  send({kind:'publication',publication});
  send({kind:'commandResult',id:request.id,sequence:2,checkpointSnapshot:disk});
  assert.equal((await save).snapshot,kind==='pause'?live:disk);
  assert.equal(received.at(-1).snapshot,live);
  assert.equal(publication.snapshot,live);
  assert.equal(runtime.takeAuthorityRecoveryCheckpoint(),null);
  send({kind:'failure',message:'authority closed',authorityCut:{sequence:2,elapsed:0}});
  assert.equal(runtime.takeAuthorityRecoveryCheckpoint().snapshot,disk);
  assert.equal(runtime.takeAuthorityRecoveryCheckpoint(),null);
 }finally{runtime.dispose();}
});

for(const boundary of ['absent','later-publication','busy','wrong-time'])test(`authority restart rejects a checkpoint with ${boundary} proof`,async()=>{
 const messages=[],worker={postMessage:message=>messages.push(message),terminate(){}};
 let sequence=0;
 const receiver={accept(publication){sequence=publication.sequence;return {accepted:true};},
  acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:10})};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  const start=runtime.start();
  send({kind:'publication',publication:{sequence:1,elapsed:10,events:[]}});
  send({kind:'started',sequence:1,status:{}});await start;
  const save=runtime.submit({kind:'snapshot',nativeAuthorityCheckpoint:true});
  send({kind:'publication',publication:{sequence:2,elapsed:10,events:[],snapshot:'{}',saveAvailable:true,nativeAuthorityCheckpoint:{version:3}}});
  send({kind:'commandResult',id:messages.at(-1).id,sequence:2});await save;
  if(boundary==='later-publication')send({kind:'publication',publication:{sequence:3,elapsed:10,events:[]}});
  const pending=boundary==='busy'?assert.rejects(runtime.submit({kind:'snapshot'}),/authority closed/):null;
  send({kind:'failure',message:'authority closed',...(boundary==='absent'?{}:{authorityCut:{sequence:2,elapsed:boundary==='wrong-time'?11:10}})});
  if(pending)await pending;
  assert.equal(runtime.takeAuthorityRecoveryCheckpoint(),null);
 }finally{runtime.dispose();}
});

for(const receipt of ['exact','missing','foreign','duplicate','control','wrong-time'])test(`staged authority cut checks ${receipt} discarded command proof`,async()=>{
 const sent=[],worker={postMessage:message=>sent.push(message),terminate(){}};
 let sequence=0;
 const receiver={accept(p){sequence=p.sequence;return {accepted:true};},acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:10})};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{startupSuspended:true},workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  const start=runtime.start();
  send({kind:'publication',publication:{sequence:1,elapsed:9,events:[]}});
  send({kind:'started',sequence:1,status:{}});await start;
  const pending=assert.rejects(receipt==='control'?runtime.activateClock():runtime.submit({kind:'tutorialCommand',action:'update'}),/authority lost/);
  const {id}=sent.at(-1);
  const extra=receipt==='duplicate'?assert.rejects(runtime.submit({kind:'snapshot'}),/authority lost/):null;
  const publication={sequence:2,elapsed:10,pauses:[],events:[],snapshot:'{}',authorityRecovery:{running:true,base:2,checkpoint:{nativeAuthorityCheckpoint:{version:3},raidWaitBindings:[]}}};
  send({kind:'publication',publication:createRunningAuthorityRecoveryEncoder()(publication)});
  send({kind:'failure',message:'authority lost',authorityCut:{sequence:2,elapsed:receipt==='wrong-time'?11:10,
   ...(receipt==='missing'?{}:{discardedCommands:receipt==='duplicate'?[id,id]:[receipt==='foreign'?id+1:id]})}});
  await pending;await extra;
  assert.equal(runtime.takeAuthorityRecoveryCheckpoint()?.sequence,receipt==='exact'?2:undefined);
 }finally{runtime.dispose();}
});

for(const boundary of ['same-source','foreign-source','missing-receipt'])test(`paused authority recovery checks ${boundary} across a confirmed range`,async()=>{
 const worker={postMessage(){},terminate(){}},received=[];
 let sequence=0;
 const receiver={accept(publication){sequence=publication.sequence;received.push(publication);return {accepted:true};},
  acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:10})};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},
  runtimeOptions:{coalescePublications:true},workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  const started=runtime.start();
  const live={elapsed:10,pauses:['menu'],snapshot:'live',events:[]};
  send({kind:'publication',publication:{...live,sequence:1}});
  send({kind:'started',sequence:1,status:{}});await started;
  const checkpoint={snapshot:'restorable',nativeAuthorityCheckpoint:{version:3},raidWaitBindings:[]};
  send({kind:'publication',publication:{...live,sequence:2,authorityRecovery:{base:2,checkpoint}}});
  const authorityRecovery=boundary==='missing-receipt'?{}:{authorityRecovery:{base:boundary==='same-source'?2:1}};
  send({kind:'publication',tick:true,firstSequence:3,publication:{...live,sequence:5,...authorityRecovery}});
  send({kind:'failure',message:'authority closed',authorityCut:{sequence:5,elapsed:10}});
  assert.deepEqual(runtime.takeAuthorityRecoveryCheckpoint(),boundary==='same-source'?
   {...checkpoint,sequence:2,elapsed:10,saveAvailable:true}:null);
  assert(received.every(p=>p.authorityRecovery===undefined&&p.snapshot==='live'));
 }finally{runtime.dispose();}
});

for(const boundary of ['settled','new-admission','unconfirmed','without-isolation','queued-advance','claimed-advance','intervening-mutation','queued-while-paused','queued-with-player-command'])test(`Hosted loss uses only the ${boundary} dispatch cut`,async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'crossOriginIsolated');
 Object.defineProperty(globalThis,'crossOriginIsolated',{value:boundary!=='without-isolation',configurable:true});
 try{
  const sent=[],worker={postMessage(message){sent.push(message);},terminate(){}};
  let sequence=0;
  const receiver={accept(publication){sequence=publication.sequence;return {accepted:true};},
   acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:10})};
  const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',
   clientOptions:{nativeAuthorityCheckpoints:true},workerFactory:()=>worker});
  const send=data=>worker.onmessage({data:{session:'s',...data}});
  try{
   const started=runtime.start();
   const buffer=sent[0].dispatchFence;
   assert.equal(buffer!==undefined,boundary!=='without-isolation');
   const fence=buffer?createAuthorityDispatchFence(buffer):null;
   const ticket=fence?.admit();
   const running=['queued-advance','claimed-advance','intervening-mutation','queued-with-player-command'].includes(boundary);
   const live={elapsed:10,pauses:running?[]:['menu'],snapshot:'live',events:[]};
   send({kind:'publication',publication:{...live,sequence:1}});
   send({kind:'started',sequence:1,status:{}});await started;
   const checkpoint={snapshot:'restorable',nativeAuthorityCheckpoint:{version:3},raidWaitBindings:[]};
   const recovery=running?{running:true,checkpoint:{snapshot:JSON.stringify({workerNativeAuthorityCheckpoint:{version:3},workerRaidWaitBindings:[]})}}:{checkpoint};
   send({kind:'publication',publication:{...live,sequence:2,authorityRecovery:{base:2,...recovery,ticket}}});
   if(fence&&boundary!=='unconfirmed')assert(fence.confirm(ticket));
   if(boundary==='new-admission')assert.notEqual(fence.admit(),ticket);
   const advance=running||boundary==='queued-while-paused'?fence.admitAdvance():null;
   if(boundary==='claimed-advance')assert(fence.claimAdvance(advance));
   if(boundary==='intervening-mutation')assert.notEqual(fence.admit(),advance);
   const playerCommand=boundary==='queued-with-player-command'?
    assert.rejects(runtime.submit({kind:'plant'}),/Hosted disappeared/):null;
   worker.onerror({message:'Hosted disappeared'});
   await playerCommand;
   const recovered=['settled','queued-advance'].includes(boundary);
   assert.deepEqual(runtime.takeAuthorityRecoveryCheckpoint(),recovered?
    {...checkpoint,snapshot:running?'{}':checkpoint.snapshot,sequence:2,elapsed:10,saveAvailable:true}:null);
   if(recovered)assert.throws(()=>fence.admit(),/sealed/);
   if(boundary==='queued-advance')assert.equal(fence.claimAdvance(advance),false);
  }finally{runtime.dispose();}
 }finally{
  if(previous)Object.defineProperty(globalThis,'crossOriginIsolated',previous);
  else delete globalThis.crossOriginIsolated;
 }
});

test('the host forwards the independent resource attachment without publishing state',async()=>{
 const messages=[],worker={postMessage:(message,transfer)=>messages.push({message,transfer}),terminate(){}},receiver={accept:()=>({accepted:true}),acceptUnchanged:()=>({accepted:true}),status:()=>({sequence:1,lastElapsed:0})},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker});
 const start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const port={postMessage(){}},attached=runtime.attachNativeResourcePreparation(port),request=messages.at(-1);assert.equal(request.message.kind,'attachNativeResourcePreparation');assert.deepEqual(request.transfer,[port]);
 worker.onmessage({data:{kind:'nativeResourcePreparationAttached',session:'s',id:request.message.id,version:1}});assert.deepEqual(await attached,{version:1,session:'s'});runtime.dispose();
});

test('running recovery follows delivered sequences through the private delta stream',async()=>{
 const encoder=createRunningAuthorityRecoveryEncoder(),received=[];
 let sequence=0;
 const worker={postMessage(){},terminate(){}};
 const receiver={accept(publication){sequence=publication.sequence;received.push(publication);return {accepted:true};},
  acceptUnchanged(){throw Error('Unexpected unchanged publication');},status:()=>({sequence,lastElapsed:10})};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},
  runtimeOptions:{coalescePublications:true},workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  const start=runtime.start();
  send({kind:'publication',publication:{sequence:1,elapsed:0,events:[]}});
  send({kind:'started',sequence:1,status:{}});await start;
  const padding='live-state'.repeat(5000),metadata={nativeAuthorityCheckpoint:{version:3},raidWaitBindings:[]};
  function packet(sequence){
   const snapshot=JSON.stringify({elapsed:sequence,workers:[{id:'worker-1',x:sequence}],padding});
   return {sequence,elapsed:sequence,pauses:[],events:[],snapshot,
    authorityRecovery:{base:sequence,running:true,checkpoint:metadata}};
  }
  const first=encoder(packet(2));
  assert.equal(typeof first.authorityRecovery.checkpoint.snapshot,'string');
  send({kind:'publication',publication:first});
  const live=packet(4);
  const cold={...JSON.parse(live.snapshot),workers:[{id:'worker-1',x:4,path:[{x:6,z:2}]}]};
  live.authorityRecovery.checkpoint={...metadata,snapshot:JSON.stringify(cold)};
  const last=encoder(live),wire=last.authorityRecovery.checkpoint;
  assert.equal(wire.snapshot,undefined);
  assert.equal(wire.snapshotDelta.baseSequence,2);
  assert(JSON.stringify(wire).length<500);
  send({kind:'publication',tick:true,firstSequence:3,publication:last});
  send({kind:'failure',message:'authority closed',authorityCut:{sequence:4,elapsed:4}});
  const checkpoint=runtime.takeAuthorityRecoveryCheckpoint();
  assert.equal(checkpoint.sequence,4);
  assert.deepEqual(JSON.parse(checkpoint.snapshot),cold);
  assert.deepEqual(JSON.parse(received.at(-1).snapshot),JSON.parse(live.snapshot));
  assert.deepEqual(checkpoint.nativeAuthorityCheckpoint,metadata.nativeAuthorityCheckpoint);
  assert(received.every(p=>p.authorityRecovery===undefined));
 }finally{runtime.dispose();}
});

test('host exposes validated tutorial revisions and rejects stale revisions',async()=>{const worker={postMessage(){},terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(p){this.sequence=p.sequence;return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker}),ready=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[],tutorialGuideRevision:4}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;assert.equal(runtime.status().tutorialGuideRevision,4);worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,elapsed:0,events:[],unchanged:true,tutorialGuideRevision:5}}});assert.equal(runtime.status().tutorialGuideRevision,5);worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:3,elapsed:0,events:[],tutorialGuideRevision:4}}});assert.match(runtime.status().fault,/Invalid tutorial guide revision/);runtime.dispose();});

test('historical presentation rejects partial setup before creating its worker',()=>{let created=0;const receiver={accept(){},acceptUnchanged(){},status(){}},base={confirmedReceiver:receiver,session:'s',clientOptions:{snapshot:'{}',chunkKeys:[]},workerFactory:()=>{created++;return {postMessage(){},terminate(){}};}};assert.throws(()=>createWorkerHostedRuntime({...base,runtimeOptions:{presentationTimeline:true}}),/Incomplete historical/);assert.throws(()=>createWorkerHostedRuntime({...base,clientOptions:{...base.clientOptions,terrainHistory:{maxPending:1}}}),/Incomplete historical/);assert.throws(()=>createWorkerHostedRuntime({...base,clientOptions:{...base.clientOptions,terrainHistory:{maxPending:1}},runtimeOptions:{presentationTimeline:true}}),/Invalid terrain history/);assert.equal(created,0);});
test('temporal terrain loss reaches the owner without killing its authoritative runtime',async()=>{const notices=[],worker={postMessage(){},terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},history={maxPending:4,maxRetainedBytes:4096,maxBatchBytes:2048,maxBatchRevisions:4};const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{terrainHistory:history},runtimeOptions:{presentationTimeline:true,historicalRecovery:true,visualRecovery:{enabled:true,work:true}},onTerrainRecoveryRequired:error=>notices.push(error),workerFactory:()=>worker});const start=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;worker.onmessage({data:{kind:'terrainRecoveryRequired',session:'s',message:'terrain detached'}});assert.equal(notices.length,1);assert.equal(notices[0].code,'historical-terrain-detached');assert.equal(runtime.status().running,true);runtime.dispose();});
import {autosaveConfirmedEvents} from '../src/app/autosave-events.js';

test('generic recovery options are explicit, compatible and fail closed',()=>{
 assert.deepEqual(resolvePresentationRecoveryOptions({}),{enabled:false,concurrent:false,work:false,backpressure:false,compactTicks:false});
 assert.deepEqual(resolvePresentationRecoveryOptions({visualRecovery:{enabled:true,concurrent:true,work:true,backpressure:true}}),{enabled:true,concurrent:true,work:true,backpressure:true,compactTicks:false});
 assert.throws(()=>resolvePresentationRecoveryOptions({visualRecovery:{enabled:true,backpressure:true}}),/configuration/);
 assert.throws(()=>resolvePresentationRecoveryOptions({visualRecovery:{enabled:true,unknown:true}}),/Unknown/);
 assert.throws(()=>resolvePresentationRecoveryOptions({visualRecovery:{enabled:true},qaVisualRecovery:true}),/Conflicting/);
 assert.equal(resolvePresentationRecoveryOptions({qaVisualRecovery:true},{allowQa:false}).enabled,false);
});

test('generic recovery API preserves session, request identity and transferred ports',async()=>{
 const messages=[],worker={postMessage:(message,transfer)=>messages.push({message,transfer}),terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{visualRecovery:{enabled:true,concurrent:true,work:true}},workerFactory:()=>worker});
 await assert.rejects(runtime.start(),/requires terrain and presentation/);const start=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const prepare=runtime.prepareVisualRecovery(),request=messages.at(-1).message;assert.equal(request.kind,'prepareVisualRecovery');worker.onmessage({data:{kind:'visualRecoveryPrepared',session:'s',id:request.id,checkpoint:{sequence:1}}});assert.equal((await prepare).checkpoint.sequence,1);
 const terrainPort={},presentationPort={},recoveryPort={},attach=runtime.attachVisualRecovery({terrainPort,presentationPort,recoveryPort}),call=messages.at(-1);assert.deepEqual(call.transfer,[terrainPort,presentationPort,recoveryPort]);worker.onmessage({data:{kind:'visualRecoveryAttached',session:'s',id:call.message.id,sequence:1}});assert.equal((await attach).sequence,1);
 runtime.finishVisualRecovery();assert.equal(messages.at(-1).message.kind,'finishVisualRecovery');runtime.dispose();
});
test('hosted native control attachment transfers its own port without publishing game state',async()=>{
 const messages=[],worker={postMessage:(message,transfer)=>messages.push({message,transfer}),terminate(){}},
  receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},
   status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({
   confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker});
 const started=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});
 worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await started;
 const port={postMessage(){}},attached=runtime.attachNativeIntentControl(port),request=messages.at(-1);
 assert.equal(request.message.kind,'attachNativeIntentControl');assert.deepEqual(request.transfer,[port]);
 worker.onmessage({data:{kind:'nativeIntentControlAttached',session:'s',id:request.message.id,authorityEpoch:'native/1',sequence:19}});
 assert.deepEqual(await attached,{authorityEpoch:'native/1',sequence:19});
 assert.equal(runtime.status().confirmedSequence,1);runtime.dispose();
});
test('backpressure notification is delivered separately from command results',async()=>{
 const notifications=[],worker={postMessage(){},terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},options={qaVisualRecovery:true,qaVisualRecoveryConcurrent:true,qaVisualWorkRecovery:true,qaVisualBackpressureRecovery:true};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:options,onVisualBackpressure:info=>notifications.push(info),workerFactory:()=>worker}),start=runtime.start();
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 worker.onmessage({data:{kind:'visualBackpressureDetached',session:'s',base:1,through:65,queued:64}});worker.onmessage({data:{kind:'visualBackpressureDetached',session:'s',base:65,through:67,queued:1}});assert.deepEqual(notifications,[{base:1,through:65,queued:64},{base:65,through:67,queued:1}]);assert.equal(runtime.status().running,true);runtime.dispose();
});
test('backpressure recovery requires concurrent work recovery and a notification handler',()=>{
 const receiver={accept(){},acceptUnchanged(){},status(){return {sequence:0,lastElapsed:0};}},base={confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>({postMessage(){},terminate(){}})};
 assert.throws(()=>createWorkerHostedRuntime({...base,runtimeOptions:{qaVisualBackpressureRecovery:true},onVisualBackpressure(){}}),/Invalid visual backpressure/);
 assert.throws(()=>createWorkerHostedRuntime({...base,runtimeOptions:{qaVisualBackpressureRecovery:true,qaVisualRecovery:true,qaVisualRecoveryConcurrent:true,qaVisualWorkRecovery:true}}),/Invalid visual backpressure/);
});
test('memory pressure from the real visual queue reaches the host with one queued publication',async()=>{
 const notifications=[],worker={postMessage(){},terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{visualRecovery:{enabled:true,concurrent:true,work:true,backpressure:true}},onVisualBackpressure:info=>notifications.push(info),workerFactory:()=>worker}),start=runtime.start({terrainPort:{},presentationPort:{}});
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},maxRetainedBytes:4096,highWatermarkBytes:1024,onBackpressureDetach:info=>worker.onmessage({data:{kind:'visualBackpressureDetached',...info}})}),packet=sequence=>({sequence,snapshot:'s'+sequence,events:[{id:'event-'+sequence}],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});stream.publish(packet(2),true);stream.publish({...packet(3),extra:new Uint8Array(1400)},true);
 assert.deepEqual(notifications,[{base:1,through:3,queued:1}]);assert.equal(runtime.status().running,true);assert.equal(stream.status().detached,true);stream.close();journal.dispose();runtime.dispose();
});
test('confirmed state callback runs after reconciliation for every publication',async()=>{const order=[],worker={postMessage(){},terminate(){}},receiver={accept(p){order.push(`state-${p.sequence}`);this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(p){order.push(`state-${p.sequence}`);this.sequence=p.sequence;return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker,onConfirmedState:sequence=>order.push(`confirmed-${sequence}`)}),ready=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,elapsed:0,events:[],unchanged:true}}});assert.deepEqual(order,['state-1','confirmed-1','state-2','confirmed-2']);runtime.dispose();});
test('hosted confirmed boundary queues a checkpoint after reconciliation and before its acknowledgement',async()=>{
 const sent=[],worker={postMessage:value=>sent.push(value),terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}};let runtime,pending,at;
 runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{coalescePublications:true},workerFactory:()=>worker,onConfirmedEvents:events=>autosaveConfirmedEvents(events,()=>{at=receiver.status().sequence;return pending=runtime.submit({kind:'snapshot'});})});const ready=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,events:[{id:'event-1',type:'Dawn'}]}}});const command=sent.find(item=>item.kind==='command');assert.equal(at,2);assert.equal(command.command.kind,'snapshot');assert.ok(sent.indexOf(command)<sent.findIndex(item=>item.kind==='publicationAck'&&item.sequence===2));worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:3,events:[],snapshot:'confirmed'}}});worker.onmessage({data:{kind:'commandResult',session:'s',id:command.id,sequence:3}});assert.equal((await pending).snapshot,'confirmed');runtime.dispose();
});
test('player command and following save enter the same host port without a graphical receipt',async()=>{
 const sent=[],worker={postMessage(message){sent.push(message);},terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(p){this.sequence=p.sequence;return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker}),ready=runtime.start();
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;const action=runtime.submit({kind:'plant',id:'p'}),save=runtime.submit({kind:'snapshot'}),commands=sent.filter(item=>item.kind==='command');assert.deepEqual(commands.map(item=>item.command.kind),['plant','snapshot']);
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,events:[],value:true}}});worker.onmessage({data:{kind:'commandResult',session:'s',id:commands[0].id,sequence:2}});assert.equal((await action).value,true);worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:3,events:[],snapshot:'saved'}}});worker.onmessage({data:{kind:'commandResult',session:'s',id:commands[1].id,sequence:3}});assert.equal((await save).snapshot,'saved');runtime.dispose();
});
test('prepared authority attaches presentation ports only at start and preserves supplied receiver',async()=>{
 const messages=[],worker={postMessage:(value,transfer)=>messages.push({value,transfer}),terminate(){}},terrain={},presentation={};let sequence=0;const receiver={accept(p){sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{snapshot:'x',chunkKeys:[]},workerFactory:()=>worker});const ready=runtime.prepare();assert.equal(messages[0].value.kind,'prepareAuthority');assert.equal(messages[0].transfer,undefined);await assert.rejects(runtime.submit({kind:'snapshot'}),/not running/);worker.onmessage({data:{kind:'authorityPrepared',session:'s'}});await ready;const start=runtime.start({terrainPort:terrain,presentationPort:presentation});assert.deepEqual(messages[1].transfer,[terrain,presentation]);worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;assert.equal(runtime.status().confirmedSequence,1);runtime.dispose();
});
test('disposing during preparation rejects its promise',async()=>{const worker={postMessage(){},terminate(){}},receiver={accept(){},acceptUnchanged(){},status:()=>({sequence:0,lastElapsed:0})},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},workerFactory:()=>worker});const prepared=runtime.prepare(),rejected=assert.rejects(prepared,/disposed/);runtime.dispose();await rejected;});
test('prepared recovery fixes its journal configuration before authority initialization',async()=>{
 const messages=[],worker={postMessage:(message,transfer)=>messages.push({message,transfer}),terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}};
 const runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{snapshot:'{}',chunkKeys:[]},runtimeOptions:{visualRecovery:{enabled:true,concurrent:true,work:true}},workerFactory:()=>worker});
 const prepared=runtime.prepare();assert.deepEqual(messages[0].message.recovery,{enabled:true,concurrent:true,work:true,backpressure:false,compactTicks:false});
 worker.onmessage({data:{kind:'authorityPrepared',session:'s'}});await prepared;await assert.rejects(runtime.start(),/requires terrain and presentation/);
 const terrainPort={},presentationPort={},start=runtime.start({terrainPort,presentationPort});assert.deepEqual(messages[1].transfer,[terrainPort,presentationPort]);
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;runtime.dispose();
});

test('confirmed events are delivered after each reconciliation before ACK without an event backlog',async()=>{
 const messages=[],order=[],worker={postMessage:value=>messages.push(value),terminate(){this.terminated=true;}};let sequence=0;
 const world={createConfirmedReceiver(){return {accept(p){sequence=p.sequence;order.push(`state-${sequence}`);return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerHostedRuntime({world,session:'s',clientOptions:{},runtimeOptions:{coalescePublications:true},workerFactory:()=>worker,onConfirmedEvents:events=>order.push(...events.map(event=>event.id))});
 const start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const events=Array.from({length:205},(_,i)=>({id:`event-${i+1}`,type:'unused'}));worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,elapsed:1,events}}});
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:3,elapsed:2,events:[{id:'event-206',type:'unused'}]}}});
 assert.equal(runtime.confirmedEventDelivery,true);assert.equal(order[1],'state-2');assert.equal(order[2],'event-1');assert.equal(order[206],'event-205');assert.equal(order[207],'state-3');assert.equal(order[208],'event-206');assert.equal(messages.at(-1).sequence,3);runtime.dispose();
});
test('presentation event failure is reported without terminating the authority',async()=>{
 const messages=[],errors=[],worker={postMessage:value=>messages.push(value),terminate(){this.terminated=true;}};let sequence=0;
 const world={createConfirmedReceiver(){return {accept(p){sequence=p.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerHostedRuntime({world,session:'s',clientOptions:{},runtimeOptions:{coalescePublications:true},workerFactory:()=>worker,onConfirmedEvents:()=>{throw Error('presentation');},onViewError:error=>errors.push(error.message)});
 const start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:2,elapsed:1,events:[{id:'event-1'}]}}});assert.deepEqual(errors,['presentation']);assert.equal(runtime.status().fault,null);assert.equal(worker.terminated,undefined);assert.equal(messages.at(-1).sequence,2);runtime.dispose();
});

function setup(runtimeOptions={}){
 const messages=[],worker={postMessage:value=>messages.push(structuredClone(value)),terminate(){this.terminated=true;}},seen=[];let sequence=0,elapsed=0;
 const world={createConfirmedReceiver(){return {accept(packet){seen.push(packet.sequence);sequence=packet.sequence;elapsed=packet.elapsed;return {accepted:true};},acceptUnchanged(packet){sequence=packet.sequence;elapsed=packet.elapsed;return {accepted:true};},status(){return {sequence,lastElapsed:elapsed};}};}};
 const runtime=createWorkerHostedRuntime({world,session:'s',clientOptions:{snapshot:'x',chunkKeys:[],compactViewAcks:runtimeOptions.backgroundViews===true},runtimeOptions,workerFactory:()=>worker});return {runtime,worker,messages,seen};
}
test('hosted runtime publishes before resolving commands and rejects work on disposal',async()=>{
 const {runtime,worker,messages,seen}=setup(),start=runtime.start();assert.equal(messages[0].kind,'initialize');
 worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,saveAvailable:true}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{running:true}}});await start;
 const pause=runtime.submit({kind:'pause',reason:'menu'});assert.equal(messages.at(-1).command.kind,'pause');const id=messages.at(-1).id;
 const publication={sequence:2,elapsed:.05,saveAvailable:false,snapshot:'state',events:[{id:'event-1'}]};worker.onmessage({data:{kind:'publication',session:'s',publication}});assert.equal(runtime.status().saveAvailable,false);worker.onmessage({data:{kind:'commandResult',session:'s',id,sequence:2}});assert.equal(await pause,publication);assert.deepEqual(seen,[1,2]);
 const pending=runtime.submit({kind:'snapshot'}),rejected=assert.rejects(pending,/disposed/);runtime.dispose();await rejected;assert.equal(worker.terminated,true);worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:3,elapsed:.1}}});assert.deepEqual(seen,[1,2]);
});
test('hosted runtime fails pending commands on a wrong session',async()=>{
 const {runtime,worker}=setup(),start=runtime.start(),rejected=assert.rejects(start,/session mismatch/);worker.onmessage({data:{kind:'started',session:'wrong'}});await rejected;assert.equal(runtime.status().running,false);assert.equal(worker.terminated,true);
});
test('hosted runtime reserves bounded space for control commands',async()=>{
 const messages=[],worker={postMessage:value=>messages.push(value),terminate(){}},world={createConfirmedReceiver:()=>({accept:()=>({accepted:true}),status:()=>({sequence:1,lastElapsed:0})})};
 const runtime=createWorkerHostedRuntime({world,session:'s',clientOptions:{},maxPending:1,controlReserve:1,workerFactory:()=>worker}),start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const ordinary=runtime.submit({kind:'plant'}),paused=runtime.submit({kind:'pause',reason:'menu'});await assert.rejects(runtime.submit({kind:'resume',reason:'menu'}),/queue is full/);
 const rejected=[assert.rejects(ordinary,/disposed/),assert.rejects(paused,/disposed/)];runtime.dispose();await Promise.all(rejected);
});
test('hosted runtime rejects startup and command results that precede their publications',async()=>{
 const first=setup(),start=first.runtime.start(),rejectedStart=assert.rejects(start,/start before confirmed publication/);
 first.worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await rejectedStart;assert.equal(first.worker.terminated,true);
 const second=setup(),ready=second.runtime.start();second.worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});second.worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;
 const command=second.runtime.submit({kind:'pause'}),rejected=assert.rejects(command,/command before confirmed publication/),id=second.messages.at(-1).id;
 second.worker.onmessage({data:{kind:'commandResult',session:'s',id,sequence:2}});await rejected;assert.equal(second.worker.terminated,true);
});
test('diagnostic acknowledgements follow successful publication and are disabled otherwise',async()=>{
 const enabled=setup({diagnostics:true}),start=enabled.runtime.start();enabled.worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});
 assert.deepEqual(enabled.messages.at(-1),{kind:'publicationAck',session:'s',sequence:1});assert.deepEqual(enabled.seen,[1]);assert.equal(enabled.runtime.status().reception.count,1);assert.ok(enabled.runtime.status().reception.mean>=0);
 enabled.worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;enabled.runtime.dispose();
 const disabled=setup(),ready=disabled.runtime.start();disabled.worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});assert.equal(disabled.messages.length,1);assert.equal(disabled.runtime.status().reception,undefined);
 disabled.worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await ready;disabled.runtime.dispose();
});
test('folded camera confirmation returns the original unchanged receipt',async()=>{
 const {runtime,worker,messages}=setup({coalescePublications:true,foldViews:true}),start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const result=runtime.submit({kind:'setNavigationView',view:{}}),id=messages.at(-1).id,receipt={session:'s',sequence:3,unchanged:true,events:[],stateSequence:1};worker.onmessage({data:{kind:'publication',session:'s',tick:true,firstSequence:2,publication:{sequence:3,elapsed:.1}}});worker.onmessage({data:{kind:'commandResult',session:'s',id,sequence:3,receipt}});assert.equal(await result,receipt);runtime.dispose();
});
test('background camera updates do not wait for a command result and accept ordered unchanged ranges',async()=>{
 const {runtime,worker,messages}=setup({coalescePublications:true,backgroundViews:true}),start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const view={bounds:[0,1,2,3],eye:{x:1,z:2},target:{x:3,z:4}};assert.equal(runtime.setNavigationView(view),undefined);assert.deepEqual(messages.at(-1),{kind:'view',session:'s',command:{kind:'setNavigationView',view}});
 worker.onmessage({data:{kind:'publication',session:'s',backgroundView:true,firstSequence:2,publication:{sequence:3,elapsed:0,unchanged:true}}});assert.equal(runtime.status().confirmedSequence,3);assert.equal(messages.at(-1).kind,'publicationAck');runtime.dispose();
});
test('posting camera and action isolates later caller mutations and rejects uncloneable payloads',async()=>{
 const {runtime,worker,messages}=setup({coalescePublications:true,backgroundViews:true}),start=runtime.start();worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const view={bounds:[0,1,2,3],eye:{x:1,z:2},target:{x:3,z:4}},command={kind:'plant',position:{x:7,z:8}};runtime.setNavigationView(view);const postedView=messages.at(-1);view.eye.x=99;view.bounds[0]=99;assert.equal(postedView.command.view.eye.x,1);assert.equal(postedView.command.view.bounds[0],0);
 const pending=runtime.submit(command),postedCommand=messages.at(-1);command.position.x=99;assert.equal(postedCommand.command.position.x,7);await assert.rejects(runtime.submit({kind:'plant',value:()=>{}}),/clone/i);assert.equal(runtime.status().fault,null);assert.throws(()=>runtime.setNavigationView({bad:()=>{}}),/clone/i);
 const disposed=assert.rejects(pending,/disposed/);runtime.dispose();await disposed;
});
test('native message channel captures mutable input at post time',async()=>{
 const {port1,port2}=new MessageChannel(),worker={postMessage:value=>port1.postMessage(value),terminate(){port1.close();port2.close();}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status:()=>({sequence,lastElapsed:0})};}};
 const runtime=createWorkerHostedRuntime({world,session:'s',clientOptions:{compactViewAcks:true},runtimeOptions:{coalescePublications:true,backgroundViews:true},workerFactory:()=>worker});const initialized=once(port2,'message'),start=runtime.start();await initialized;worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0}}});await once(port2,'message');worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 const view={eye:{x:3},target:{x:5},bounds:[1,2,3,4]},received=once(port2,'message');runtime.setNavigationView(view);view.eye.x=9;view.bounds[0]=9;const [message]=await received;assert.equal(message.command.view.eye.x,3);assert.equal(message.command.view.bounds[0],1);runtime.dispose();
});

test('hosted recovery forwards the retryable attachment classification',async()=>{
 const messages=[],worker={postMessage:message=>messages.push(message),terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{visualRecovery:{enabled:true,work:true}},workerFactory:()=>worker});
 try{const started=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await started;const pending=runtime.prepareVisualRecovery(),request=messages.at(-1);assert.deepEqual(runtime.status().pendingRecoveryRequests,['prepareVisualRecovery']);worker.onmessage({data:{kind:'visualRecoveryFailed',session:'s',id:request.id,message:'attachment timed out',retryable:true}});await assert.rejects(pending,error=>error.message==='attachment timed out'&&error.retryable===true);assert.equal(runtime.status().pendingRecoveryRequests,undefined);}finally{runtime.dispose();}
});

test('timed out and cancelled recovery requests release their slots and ignore matching late replies',async()=>{
 const messages=[],worker={postMessage:message=>messages.push(message),terminate(){}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{visualRecovery:{enabled:true,work:true}},workerFactory:()=>worker});const start=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 try{const lost=runtime.finishVisualRecoveryConfirmed({timeoutMs:10}),id=messages.at(-1).id;await assert.rejects(lost,/timed out/);assert.equal(runtime.status().pendingRecoveryRequests,undefined);worker.onmessage({data:{kind:'visualRecoveryLost',session:'s',id,sequence:1}});assert.equal(runtime.status().running,true,'a wrong late response cannot terminate the authority');worker.onmessage({data:{kind:'visualRecoveryFinished',session:'s',id,sequence:1}});assert.equal(runtime.status().running,true);const controller=new AbortController(),cancelled=runtime.markVisualLost({timeoutMs:1000,signal:controller.signal}),cancelId=messages.at(-1).id;controller.abort();await assert.rejects(cancelled,{name:'AbortError'});assert.equal(runtime.status().pendingRecoveryRequests,undefined);worker.onmessage({data:{kind:'visualRecoveryFailed',session:'s',id:cancelId,message:'late'}});assert.equal(runtime.status().running,true);const reject=runtime.rejectVisualRecovery({timeoutMs:10});await assert.rejects(reject,/timed out/);assert.equal(runtime.status().pendingRecoveryRequests,undefined);}finally{runtime.dispose();}
});

test('unverified visual separation fences new commands, navigation and speed without killing the authority',async()=>{
 const messages=[],worker={postMessage:message=>messages.push(message),terminate(){this.terminated=true;}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{compactViewAcks:true},runtimeOptions:{backgroundViews:true,coalescePublications:true,visualRecovery:{enabled:true,work:true}},workerFactory:()=>worker});
 const start=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;runtime.blockVisualRecoveryDispatch();const count=messages.length;await assert.rejects(runtime.submit({kind:'pause',reason:'test'}),/commands are blocked/);assert.throws(()=>runtime.setNavigationView({}),/commands are blocked/);assert.throws(()=>runtime.setNightFastForward(true),/commands are blocked/);assert.equal(messages.length,count);assert.equal(runtime.status().visualDispatchBlocked,true);assert.equal(runtime.status().running,true);assert.equal(worker.terminated,undefined);const finish=runtime.finishVisualRecoveryConfirmed({timeoutMs:100});const id=messages.at(-1).id;worker.onmessage({data:{kind:'visualRecoveryFinished',session:'s',id,sequence:1}});await finish;assert.equal(runtime.status().visualDispatchBlocked,true,'ACK alone must not unblock input');await assert.rejects(runtime.submit({kind:'pause',reason:'test'}),/commands are blocked/);const token=runtime.visualRecoveryDispatchToken();assert.equal(runtime.canPublishVisualRecovery(token),true);runtime.publishVisualRecovery(token);assert.equal(runtime.status().visualDispatchBlocked,undefined);runtime.blockVisualRecoveryDispatch();assert.equal(runtime.canPublishVisualRecovery(token),false);assert.throws(()=>runtime.publishVisualRecovery(token),/Stale/);assert.equal(runtime.status().visualDispatchBlocked,true);runtime.dispose();
});

test('a wrong recovery acknowledgement rejects its request without clearing the fence or killing authority',async()=>{
 const messages=[],worker={postMessage:message=>messages.push(message),terminate(){this.terminated=true;}},receiver={accept(p){this.sequence=p.sequence;return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:this.sequence??0,lastElapsed:0};}},runtime=createWorkerHostedRuntime({confirmedReceiver:receiver,session:'s',clientOptions:{},runtimeOptions:{visualRecovery:{enabled:true,work:true}},workerFactory:()=>worker});const start=runtime.start({terrainPort:{},presentationPort:{}});worker.onmessage({data:{kind:'publication',session:'s',publication:{sequence:1,elapsed:0,events:[]}}});worker.onmessage({data:{kind:'started',session:'s',sequence:1,status:{}}});await start;
 try{runtime.blockVisualRecoveryDispatch();const token=runtime.visualRecoveryDispatchToken(),finish=runtime.finishVisualRecoveryConfirmed({timeoutMs:1000}),id=messages.at(-1).id;worker.onmessage({data:{kind:'visualRecoveryLost',session:'s',id,sequence:1}});await assert.rejects(finish,{code:'visual-recovery-indeterminate'});assert.equal(runtime.status().visualDispatchBlocked,true);assert.equal(runtime.status().running,true);assert.equal(worker.terminated,undefined);await assert.rejects(runtime.submit({kind:'pause'}),/commands are blocked/);worker.onmessage({data:{kind:'visualRecoveryFinished',session:'s',id,sequence:1}});assert.equal(runtime.status().running,true);assert.equal(runtime.status().visualDispatchBlocked,true);assert.equal(runtime.canPublishVisualRecovery(token),true);}finally{runtime.dispose();}
});

test('a passive subscription transfers only the port after startup and does not occupy command capacity',async()=>{
 for(const presentation of ['none','draw']){
  const messages=[],worker={postMessage:(data,transfer)=>messages.push({data,transfer}),terminate(){}};
  let sequence=0;
  const receiver={accept(p){sequence=p.sequence;return {accepted:true};},acceptUnchanged(){throw Error('unexpected');},status:()=>({sequence,lastElapsed:0})};
  const runtime=createWorkerHostedRuntime({session:'s',confirmedReceiver:receiver,clientOptions:{presentation},
   maxPending:1,workerFactory:()=>worker});
  const send=data=>worker.onmessage({data:{session:'s',...data}});
  const {port1,port2}=new MessageChannel();
  try{
   assert.throws(()=>runtime.observeSceneMotion(port1),/unavailable/);
   const startup=runtime.start();
   send({kind:'publication',publication:{sequence:1,elapsed:0,events:[]}});
   send({kind:'started',sequence:1,status:{}});
   await startup;
   if(presentation==='draw')assert.throws(()=>runtime.observeSceneMotion(port1),/unavailable/);
   else{
    runtime.observeSceneMotion(port1);
    const {data,transfer}=messages.at(-1);
    assert.deepEqual(data,{session:'s',kind:'observeSceneMotion',port:port1,workers:false});
    assert.equal(transfer.length,1);assert.equal(transfer[0],port1);
   }
   const next=runtime.submit({kind:'setNavigationView'});
   const message=messages.at(-1).data;
   assert.equal(message.kind,'command');
   send({kind:'publication',publication:{sequence:2,elapsed:0,events:[]}});
   send({kind:'commandResult',sequence:2,id:message.id});
   await next;
  }finally{runtime.dispose();port1.close();port2.close();}
 }
});

test('live viewer replacement never takes command capacity or blocks ordinary dispatch',async()=>{
 const messages=[],worker={postMessage:m=>messages.push(m),terminate(){}};
 let sequence=0;
 const receiver={accept(p){sequence=p.sequence;return {accepted:true};},acceptUnchanged(){throw Error('unexpected');},status:()=>({sequence,lastElapsed:0})};
 const runtime=createWorkerHostedRuntime({session:'s',confirmedReceiver:receiver,clientOptions:{presentation:'none'},maxPending:1,workerFactory:()=>worker});
 const send=data=>worker.onmessage({data:{session:'s',...data}});
 try{
  await assert.rejects(runtime.openLiveScene(),/unavailable/);
  const started=runtime.start();
  send({kind:'publication',publication:{sequence:1,elapsed:0,events:[]}});
  send({kind:'started',sequence:1,status:{}});
  await started;
  const attach=runtime.openLiveScene(),request=messages.at(-1);
  assert.equal(request.kind,'openLiveScene');
  await assert.rejects(runtime.openLiveScene(),/unavailable/);
  const next=runtime.submit({kind:'setNavigationView'}),command=messages.at(-1);
  assert.equal(command.kind,'command');
  send({kind:'publication',publication:{sequence:2,elapsed:0,events:[]}});
  send({kind:'commandResult',sequence:2,id:command.id});
  await next;
  send({kind:'liveSceneError',id:request.id,message:'observer refused'});
  await assert.rejects(attach,/observer refused/);
  assert.equal(runtime.status().fault,null);
  const cancelled=runtime.openLiveScene();
  runtime.dispose();
  await assert.rejects(cancelled,/disposed/);
 }finally{runtime.dispose();}
});
