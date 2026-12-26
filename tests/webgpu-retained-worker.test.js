import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {MessageChannel} from 'node:worker_threads';

let generation=0;
const cp=(sequence=2)=>({sequence,presentationCheckpoint:{version:1,sequence,elapsed:10},workCheckpoint:{version:1,sequence,elapsed:10,effects:[]}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('failed retained Worker drains its original authority endpoint before rebind',async()=>{
 const f=await fixture(),channel=new MessageChannel(),events=[];channel.port1.on('message',m=>events.push(m));
 try{
  await f.send({kind:'attachNativeResourcePreparation',session:'s',port:channel.port2});await until(()=>events.length);
  f.error(Object.assign(Error('obsolete frame'),{code:'remote-frame-native-mutation-obsolete'}));
  channel.port1.postMessage({kind:'flushNativeResources',session:'s',id:1});await until(()=>events.some(m=>m.kind==='nativeResourcesFlushed'||m.kind==='nativeResourcesClosed'));
  assert.equal(events.at(-1).kind,'nativeResourcesFlushed');assert.deepEqual(f.counts(),{created:1,disposed:0});assert.equal(f.calls.includes('prepareResource'),false);
  const p=f.ports(3);await f.send(p.message);assert.equal(f.messages.at(-1).kind,'recovery-rebound');await replayCheckpoint(f,p);await f.send({kind:'recovery-live',recoveryId:3});await f.draw();assert.equal(f.messages.filter(m=>m.kind==='rendered-frame').at(-1).recoveryId,3);
 }finally{channel.port1.close();channel.port2.close();await f.dispose();}
});

test('failed retained Worker also drains its original client receiver, without admitting preparation',async()=>{
 const f=await fixture();try{f.error(Object.assign(Error('obsolete route'),{code:'remote-frame-native-route-obsolete'}));await f.send({kind:'flushNativeResources',id:1});assert.equal(f.messages.at(-1).kind,'nativeResourcesFlushed');await f.send({kind:'prepareNativeGateResources',id:2,resources:{kind:1}});assert.equal(f.calls.includes('prepareResource'),false);await until(()=>f.counts().disposed===1);}finally{await f.dispose();}
});

for(const matching of [true,false])test(`Strike27 adoption ${matching?'resolves the matching':'preserves an unrelated'} ordinary frame watchdog`,async t=>{
 const f=await fixture();
 t.mock.timers.enable({apis:['setTimeout']});
 const route={version:1,authorityEpoch:'fixture',nativeSession:1,ticket:60,effectiveTime:424.55};
 const strike={kind:27,routeTicket:matching?60:59,worldBoundary:{...route,ticket:62,effectiveTime:426.40}};
 const obsolete=Object.assign(Error('Ordinary frame yielded to the native strike from an arrived route'),{
  code:'remote-frame-native-route-obsolete',resourcePreparationsRetained:true,cropHandoff:true,
 });
 let present;
 try{
  f.surface.retainRejectedNativeFrame=error=>error===obsolete;
  f.surface.remoteFrameMetadata=()=>({nativeWorldBoundary:route});
  f.drawGate(Promise.reject(obsolete));
  await f.draw();
  f.adoptStrike(strike);
  f.surface.remoteFrameMetadata=()=>({nativeWorldBoundary:strike.worldBoundary});
  const submitted=new Promise(resolve=>{present=resolve;});
  f.drawGate(submitted);
  const nextDraw=f.draw();
  t.mock.timers.tick(10000);
  const failed=f.messages.some(message=>message.kind==='failure');
  present();
  await nextDraw;
  assert.equal(failed,!matching);
  assert.equal(f.messages.some(message=>message.kind==='firstFrame'),matching);
 }finally{present?.();await f.dispose();}
});

for(const mismatch of [null,'source','request','ticket','retained-before','retained-after','retained-unrelated'])test(`Home flight watchdog (${mismatch??'exact successor'})`,async t=>{
 const f=await fixture();
 t.mock.timers.enable({apis:['setTimeout']});
 const world={version:1,authorityEpoch:'fixture',nativeSession:1,ticket:6,effectiveTime:907};
 const request={kind:'native-home-request-reference',version:1,actorId:12,bodyId:1,bodyFlags:1,profile:1,authorityEpoch:'fixture',nativeSession:1,
  home:{villageId:1,x:60,z:0},pose:{x:90,z:3,yaw:0,radius:.28,walkPhase:0,runPhase:0,carryPhase:0,runRemaining:10},requestSequence:4,requestedAt:900};
 const previous={actorId:12,bodyId:1,sourceRequest:request,expectedRouteHandle:{authorityEpoch:'fixture',session:1,slot:0,generation:5},
  worldBoundary:world,sourceControlSequence:4,endTime:941};
 const newHome={sourceRequest:{...request,version:2,requestSequence:6,raidSpawnSequence:32,
  homeFlightSourceSequence:mismatch==='request'?4:5,requestedAt:926},
  worldBoundary:{...world,ticket:mismatch==='ticket'?6:20,effectiveTime:938}};
 const obsolete=Object.assign(Error('Civil Home was revoked'),{code:'remote-frame-native-route-obsolete',resourcePreparationsRetained:true,
  obsoleteHome:mismatch==='source'?{...previous,expectedRouteHandle:{...previous.expectedRouteHandle,generation:4}}:previous});
 const replaySource=mismatch==='retained-unrelated'?{...previous,expectedRouteHandle:{...previous.expectedRouteHandle,generation:4}}:previous;
 try{
  f.surface.retainRejectedNativeFrame=error=>error===obsolete;
  f.surface.remoteFrameMetadata=()=>({nativeWorldBoundary:world});
  f.drawGate(Promise.reject(obsolete));
  if(mismatch==='retained-before')f.replayHomeFlight({reference:replaySource,assignmentSequence:5});
  await f.draw();
  t.mock.timers.tick(9950);
  assert.equal(f.messages.some(message=>message.kind==='failure'),false);
  if(mismatch==='retained-after'||mismatch==='retained-unrelated')f.replayHomeFlight({reference:replaySource,assignmentSequence:5});
  else if(mismatch!=='retained-before')f.presentHomeFlight({reference:previous,assignmentSequence:5},newHome);
  t.mock.timers.tick(100);
  assert.equal(f.messages.some(message=>message.kind==='failure'),['source','request','ticket','retained-unrelated'].includes(mismatch));
 }finally{await f.dispose();}
});

for(const error of [Error('WebGPU device lost: destroyed'),Error('unrelated terminal failure')])test('terminal Worker cannot acknowledge resource drain: '+error.message,async()=>{
 const f=await fixture();try{f.error(error);await until(()=>f.counts().disposed===1);const start=f.messages.length;await f.send({kind:'flushNativeResources',id:1});assert.equal(f.messages.slice(start).some(m=>m.kind==='nativeResourcesFlushed'),false);assert.equal(f.counts().created,1);}finally{await f.dispose();}
});
async function until(predicate){const end=Date.now()+2000;while(!predicate()){if(Date.now()>end)throw Error('Retained Worker fixture timed out');await flush();}}
async function fixture(){
 const saved={self:globalThis.self,postMessage:globalThis.postMessage,close:globalThis.close,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,harness:globalThis.__retainedWorker},messages=[],calls=[],frames=new Map();let nextFrame=0,options,gpuOptions,healthGate=null,drawGate=null,checkpointGate=null,resourceGate=null,disposed=0,created=0,sequence=2;
 globalThis.self={};globalThis.postMessage=m=>messages.push(m);globalThis.close=()=>{};globalThis.requestAnimationFrame=fn=>{frames.set(++nextFrame,fn);return nextFrame;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const health={failed:false,pendingFrame:null,openFrame:null,consumer:{failed:false,gpuErrors:0}},gpu={canvas:{},setCameraMailbox(){},inspect:()=>health,whenFrameSettled:async()=>{calls.push('settleFrame');if(drawGate)await drawGate;},inspectAsync:async()=>{calls.push('health');if(healthGate)await healthGate;return health;},beginFrame(){calls.push('beginFrame');},endFrame:async()=>{calls.push('endFrame');if(drawGate)await drawGate;},cancelFrame(){calls.push('cancelFrame');}},surface={setQuality(){},setCamera(){},resize(){},stream:{status:()=>({sequence})},terrain:{revisionGeneration:()=>1},selectableGeneration:1,nativeGuardianPickReference:()=>null,nativeFrameReadiness:'ready',timelinePump:{advance:()=>0,status:()=>({})},render:()=>true,remoteFrameMetadata:()=>({}),rebindTimelineRecovery({terrainPort,presentationPort}){calls.push(['rebind',terrainPort,presentationPort]);return cp(sequence);},restoreTimelineCheckpoint:async(checkpoint,opts)=>{calls.push(['checkpoint',checkpoint.sequence,opts.retainCurrent]);if(checkpointGate)await checkpointGate;return true;},applyTimelineRecoveryBoundary:async boundary=>{sequence=boundary.sequence;calls.push(['boundary',sequence]);return true;},finishTimelineRecovery(){calls.push('finish');return true;},prepareNativeGateResources:async()=>{calls.push('prepareResource');if(resourceGate)await resourceGate;return {preparedWorldBoundary:{version:1,authorityEpoch:'fixture',nativeSession:1,ticket:1,effectiveTime:10},commit:()=>true,abort(){calls.push('abortResource');}};},dispose(){disposed++;}};
 globalThis.__retainedWorker={surface,gpu(value){gpuOptions=value;return gpu;},create(value){created++;options=value;return surface;}};
 const plugin={name:'retained-worker-owners',setup(p){p.onResolve({filter:/webgpu-world-surface\.js$/},()=>({path:'surface',namespace:'retained'}));p.onResolve({filter:/remote-webgpu-client\.js$/},()=>({path:'gpu',namespace:'retained'}));p.onLoad({filter:/.*/,namespace:'retained'},args=>({contents:args.path==='surface'?'export const createWebGpuWorldSurface=async options=>globalThis.__retainedWorker.create(options);':'export const createRemoteWebGpu=async options=>globalThis.__retainedWorker.gpu(options);',loader:'js'}));}};
 const built=await build({entryPoints:[resolve('src/rendering/webgpu-world-worker.js')],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":false}'},plugins:[plugin]});await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64')+'#retained-worker-'+generation++);const handler=self.onmessage,send=data=>handler({data});
 await send({kind:'initialize',session:'s',remoteGpuPort:{},presentationRecovery:true,presentationWorkRecovery:true,presentationInputs:true});assert.ok(messages.some(m=>m.kind==='ready'));
 const channels=[];function ports(id){const terrain=new MessageChannel(),presentation=new MessageChannel(),recovery=new MessageChannel();channels.push(terrain,presentation,recovery);return {message:{kind:'recovery-rebind',session:'s',id,terrainPort:terrain.port2,presentationPort:presentation.port2,recoveryPort:recovery.port2},recovery:recovery.port1,terrain,presentation};}
 return {send,messages,calls,surface,health,ports,error:e=>options.onError(e),adoptStrike:reference=>options.onNativeStrikeAdopted?.(reference),presentHomeFlight:(source,reference)=>options.onNativeHomeFlightPresented?.(source,reference),replayHomeFlight:source=>gpuOptions.onRetainedHomeFlight?.(source),healthGate:value=>{healthGate=value;},drawGate:value=>{drawGate=value;},checkpointGate:value=>{checkpointGate=value;},resourceGate:value=>{resourceGate=value;},counts:()=>({created,disposed}),async draw(){const entry=frames.entries().next().value;assert.ok(entry,'draw is scheduled');frames.delete(entry[0]);await entry[1]();},async dispose(){try{await send({kind:'dispose'});}finally{for(const c of channels){c.port1.close();c.port2.close();}globalThis.self=saved.self;globalThis.postMessage=saved.postMessage;globalThis.close=saved.close;globalThis.requestAnimationFrame=saved.requestAnimationFrame;globalThis.cancelAnimationFrame=saved.cancelAnimationFrame;globalThis.__retainedWorker=saved.harness;}}};
}
async function replayCheckpoint(f,p,{wait=true}={}){
 const wire=[];p.recovery.on('message',m=>wire.push(m));p.recovery.postMessage({kind:'recoveryCheckpoint',session:'s',id:1,sequence:2,retainCurrent:true,checkpoint:cp()});if(wait)await until(()=>wire.length);return wire;
}

test('production Worker retains Surface/endpoint owners, awaits replay ACK and emits a fresh same-sequence GPU-completed frame',async()=>{
 const f=await fixture(),endpoint=new MessageChannel(),events=[];endpoint.port1.on('message',m=>events.push(m));let releaseHealth,releaseCheckpoint;
 try{await f.send({kind:'attachNativeResourcePreparation',session:'s',port:endpoint.port2});await until(()=>events.length);await f.draw();const before=f.messages.length,p=f.ports(17);f.healthGate(new Promise(resolve=>{releaseHealth=resolve;}));const rebinding=f.send(p.message);await until(()=>f.calls.includes('health'));assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='rebind'),false);assert.equal(f.messages.slice(before).some(m=>m.kind==='recovery-rebound'),false);releaseHealth();await rebinding;assert.equal(f.messages.at(-1).kind,'recovery-rebound');assert.deepEqual(f.messages.at(-1).retainedCheckpoint,cp());assert.deepEqual(f.counts(),{created:1,disposed:0});
  f.checkpointGate(new Promise(resolve=>{releaseCheckpoint=resolve;}));const wire=await replayCheckpoint(f,p,{wait:false});await until(()=>f.calls.some(c=>Array.isArray(c)&&c[0]==='checkpoint'));assert.deepEqual(wire,[]);releaseCheckpoint();await until(()=>wire.length);assert.equal(wire[0].kind,'recoveryAck');assert.equal(wire[0].sequence,2);assert.equal(wire[0].phase,'checkpoint');await f.send({kind:'recovery-live',recoveryId:17});assert.deepEqual(f.messages.at(-1),{kind:'recoveryLive',recoveryId:17});const live=f.messages.length;await f.draw();assert.equal(f.messages.slice(live).find(m=>m.kind==='rendered-frame').recoveryId,17);assert.equal(f.messages.slice(live).find(m=>m.kind==='firstFrame').recoveryId,17);assert.equal(f.calls.filter(c=>c==='endFrame').length,2);
  endpoint.port1.postMessage({kind:'prepareNativeGateResources',session:'s',id:1,resources:{kind:1,worldBoundary:{version:1,authorityEpoch:'fixture',nativeSession:1,ticket:1,effectiveTime:10}}});await until(()=>events.some(m=>m.kind==='nativeGateResourcesResult'));assert.equal(events.filter(m=>m.kind==='nativeResourcesReady').length,1);endpoint.port1.postMessage({kind:'abortNativeGateResources',session:'s',id:1});await flush();assert.deepEqual(f.counts(),{created:1,disposed:0});
 }finally{releaseHealth?.();releaseCheckpoint?.();endpoint.port1.close();endpoint.port2.close();await f.dispose();}
});

test('a healthy in-flight frame settles before rebind without replacing its owner or publishing an old witness',async()=>{
 const f=await fixture();let releaseDraw;try{f.drawGate(new Promise(resolve=>{releaseDraw=()=>{f.health.pendingFrame=null;resolve();};}));const oldDraw=f.draw();await until(()=>f.calls.includes('endFrame'));f.health.pendingFrame=33;const p=f.ports(9),rebinding=f.send(p.message);await until(()=>f.calls.includes('settleFrame'));assert.equal(f.calls.includes('health'),false,'GPU health must be read after the prior submission settles');assert.equal(f.messages.some(m=>m.kind==='recovery-rebound'),false);const before=f.messages.length;releaseDraw();await oldDraw;await rebinding;assert.equal(f.messages.slice(before).some(m=>m.kind==='rendered-frame'||m.kind==='firstFrame'),false,'the drained old frame is not a recovery witness');assert.equal(f.messages.at(-1).kind,'recovery-rebound');assert.deepEqual(f.counts(),{created:1,disposed:0});await replayCheckpoint(f,p);await f.send({kind:'recovery-live',recoveryId:9});f.drawGate(null);const live=f.messages.length;await f.draw();const notices=f.messages.slice(live);assert.equal(notices.find(m=>m.kind==='rendered-frame').recoveryId,9);assert.equal(notices.find(m=>m.kind==='firstFrame').recoveryId,9);}finally{releaseDraw?.();await f.dispose();}
});

test('retainable failure keeps direct resource endpoint usable after replay but real device loss cannot be revived',async()=>{
 const f=await fixture(),endpoint=new MessageChannel(),events=[];endpoint.port1.on('message',m=>events.push(m));try{await f.send({kind:'attachNativeResourcePreparation',session:'s',port:endpoint.port2});await until(()=>events.length);f.error(Object.assign(Error('old recording'),{code:'remote-frame-native-mutation-obsolete'}));assert.equal(f.counts().disposed,0);assert.equal(events.some(m=>m.kind==='nativeResourcesClosed'),false);const p=f.ports(11);await f.send(p.message);assert.equal(f.messages.at(-1).kind,'recovery-rebound');await replayCheckpoint(f,p);await f.send({kind:'recovery-live',recoveryId:11});await f.draw();f.error(Object.assign(Error('obsolete again'),{code:'remote-frame-native-route-obsolete'}));assert.equal(f.counts().disposed,0);f.error(Error('WebGPU device lost: destroyed'));await until(()=>f.counts().disposed===1);await f.send(f.ports(12).message);assert.equal(f.messages.at(-1).kind,'recovery-rebind-error');assert.equal(f.counts().created,1);}finally{endpoint.port1.close();endpoint.port2.close();await f.dispose();}
});

for(const [name,mutate] of [['consumer failure',h=>{h.consumer.failed=true;}],['GPU errors',h=>{h.consumer.gpuErrors=1;}],['open frame',h=>{h.openFrame=4;}],['pending frame',h=>{h.pendingFrame=4;}]])test(`retained Worker refuses ${name} before rebind`,async()=>{
 const f=await fixture();try{mutate(f.health);await f.send(f.ports(1).message);assert.equal(f.messages.at(-1).kind,'recovery-rebind-error');assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='rebind'),false);assert.equal(f.messages.some(m=>m.kind==='recoveryLive'),false);}finally{await f.dispose();}
});

test('a pending resource preparation is never bypassed by retained transport replacement',async()=>{
 const f=await fixture();let release;try{f.resourceGate(new Promise(resolve=>{release=resolve;}));const preparing=f.send({kind:'prepareNativeGateResources',id:1,resources:{kind:1,worldBoundary:{version:1,authorityEpoch:'fixture',nativeSession:1,ticket:1,effectiveTime:10}}});await until(()=>f.calls.includes('prepareResource'));await f.send(f.ports(8).message);assert.equal(f.messages.at(-1).kind,'recovery-rebind-error');assert.equal(f.calls.includes('health'),false);assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='rebind'),false);release();await preparing;await f.send({kind:'abortNativeGateResources',id:1});}finally{release?.();await f.dispose();}
});

test('retained rebind refuses an aborted preparation until its late callback actually settles',async()=>{
 const f=await fixture();let release;try{f.resourceGate(new Promise(resolve=>{release=resolve;}));const preparing=f.send({kind:'prepareNativeGateResources',id:1,resources:{kind:1,worldBoundary:{version:1,authorityEpoch:'fixture',nativeSession:1,ticket:1,effectiveTime:10}}});await until(()=>f.calls.includes('prepareResource'));
  await f.send({kind:'abortNativeGateResources',id:1});await f.send(f.ports(8).message);assert.equal(f.messages.at(-1).kind,'recovery-rebind-error');assert.equal(f.calls.includes('health'),false);assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='rebind'),false);
  release();await preparing;await f.send(f.ports(9).message);assert.equal(f.messages.at(-1).kind,'recovery-rebound');assert.deepEqual(f.counts(),{created:1,disposed:0});
 }finally{release?.();await f.dispose();}
});

test('incorrect recovery identity cannot finish replay or mint a live-frame witness',async()=>{
 const f=await fixture();try{const p=f.ports(3);await f.send(p.message);await replayCheckpoint(f,p);await f.send({kind:'recovery-live',recoveryId:2});assert.equal(f.calls.includes('finish'),false);assert.equal(f.messages.some(m=>m.kind==='recoveryLive'),false);assert.equal(f.messages.some(m=>m.kind==='rendered-frame'&&m.recoveryId===3),false);}finally{await f.dispose();}
});

test('a closed resource endpoint remains a rebind blocker until its cancelled callback actually finishes',async()=>{
 const f=await fixture(),channel=new MessageChannel(),events=[];let release;channel.port1.on('message',m=>events.push(m));try{f.resourceGate(new Promise(resolve=>{release=resolve;}));await f.send({kind:'attachNativeResourcePreparation',session:'s',port:channel.port2});await until(()=>events.some(m=>m.kind==='nativeResourcesReady'));channel.port1.postMessage({kind:'prepareNativeGateResources',session:'s',id:1,resources:{kind:1,worldBoundary:{version:1,authorityEpoch:'fixture',nativeSession:1,ticket:1,effectiveTime:10}}});await until(()=>f.calls.includes('prepareResource'));channel.port1.postMessage({kind:'nativeResourcesClose',session:'s'});await until(()=>events.some(m=>m.kind==='nativeResourcesClosed'));await f.send(f.ports(8).message);assert.equal(f.messages.at(-1).kind,'recovery-rebind-error');assert.equal(f.calls.includes('health'),false);release();await until(()=>f.calls.includes('abortResource'));await flush();await f.send(f.ports(9).message);assert.equal(f.messages.at(-1).kind,'recovery-rebound');assert.deepEqual(f.counts(),{created:1,disposed:0});}finally{release?.();channel.port1.close();channel.port2.close();await f.dispose();}
});
