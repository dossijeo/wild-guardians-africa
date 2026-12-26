import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';
import {createAuthorityResultSlot} from '../src/simulation/authority-result-slot.js';

test('a timed-out graphical attachment cannot reconnect after a newer retry',async()=>{
 const saved={self:globalThis.self,postMessage:globalThis.postMessage,close:globalThis.close,setTimeout:globalThis.setTimeout,harness:globalThis.__wgRecoveryHarness},messages=[],attempts=[],timers=[];let seq=0,reattachPending=false;
 const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
 globalThis.self={};globalThis.postMessage=m=>messages.push(m);globalThis.close=()=>{};globalThis.setTimeout=(fn,ms,...args)=>ms===10000?(timers.push(fn),{mock:true}):saved.setTimeout(fn,ms,...args);
 globalThis.__wgRecoveryHarness={client:options=>({ready:Promise.resolve(),submit(command){const n=++seq,publication={kind:'result',session:options.session,sequence:n,snapshot:'{}',elapsed:0,pauses:[],events:[],physicsPose:null,residency:{missing:[]},saveAvailable:true,terrainChanged:false,...(command.visualTerrain?{terrainCheckpoint:{sequence:n,recoveryOnly:true,chunks:[]}}:{})};return {accepted:true,sequence:n,result:Promise.resolve(publication)};},reattachTerrain(){if(reattachPending)return Promise.reject(Error('Terrain reattachment requires idle authority'));reattachPending=true;const pending=deferred();attempts.push(pending);return pending.promise.finally(()=>{reattachPending=false;});},dispose(){},status(){return {state:'ready',inflight:null,queued:0};}})};
 const makeBundle=()=>build({entryPoints:[resolve('src/simulation/worker-runtime-host.js')],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":false}'},plugins:[{name:'fake-authority',setup(plugin){plugin.onResolve({filter:/simulation-authority-client\.js$/},()=>({path:'authority',namespace:'mock'}));plugin.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const createSimulationAuthorityClient = options => globalThis.__wgRecoveryHarness.client(options);',loader:'js'}));}}]});
 const flush=()=>new Promise(resolve=>setImmediate(resolve)),send=data=>globalThis.self.onmessage({data}),presentation=()=>({sent:[],postMessage(m){this.sent.push(m);if(m.kind==='publication')queueMicrotask(()=>this.onmessage?.({data:{kind:'publicationAck',session:'s',sequence:m.publication.sequence,...(m.publication.terrainCheckpoint&&!m.skipWorkCheckpoint?{workCheckpoint:{version:1,sequence:m.publication.sequence,effects:[]}}:{})}}));},start(){},close(){this.closed=true;}}),replay=()=>({sent:[],postMessage(m){this.sent.push(m);queueMicrotask(()=>this.onmessage?.({data:{kind:'recoveryAck',session:'s',id:m.id,sequence:m.sequence,phase:m.kind.slice(8).toLowerCase()}}));},start(){},close(){}});
 try{
  const bundle=await makeBundle();await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
  const initialPresentation=presentation();await send({kind:'initialize',session:'s',clientOptions:{snapshot:'{}',chunkKeys:[]},terrainPort:{},presentationPort:initialPresentation,runtimeOptions:{startupSuspended:true,presentationInputs:true,visualRecovery:{enabled:true,concurrent:true,work:true}}});await flush();assert.ok(messages.some(m=>m.kind==='started'));
  const command={kind:'castAttack',id:'attack-1',guardianContext:{}};initialPresentation.onmessage({data:{kind:'presentationInput',session:'s',id:1,command}});await flush();assert.ok(initialPresentation.sent.some(m=>m.publication?.presentationInput===1));
  await send({kind:'prepareVisualRecovery',session:'s',id:1});assert.equal(messages.at(-1).kind,'visualRecoveryPrepared');
  const oldReplay=replay(),oldAttach=send({kind:'attachVisualRecovery',session:'s',id:2,terrainPort:{},presentationPort:presentation(),recoveryPort:oldReplay});await flush();assert.equal(attempts.length,1);timers.at(-1)();assert.equal(messages.at(-1).kind,'visualRecoveryFailed');const retry=send({kind:'prepareVisualRecovery',session:'s',id:3});await flush();assert.equal(messages.some(m=>m.id===3),false);await send({kind:'prepareVisualRecovery',session:'s',id:4});assert.equal(messages.at(-1).kind,'visualRecoveryFailed');assert.match(messages.at(-1).message,/retry unavailable/);timers.at(-1)();await retry;assert.ok(messages.some(m=>m.kind==='visualRecoveryFailed'&&m.id===3&&/still pending/.test(m.message)));const retryAfter=send({kind:'prepareVisualRecovery',session:'s',id:5});await flush();assert.equal(messages.some(m=>m.id===5),false);attempts[0].resolve();await oldAttach;await retryAfter;await flush();assert.equal(oldReplay.sent.length,0);assert.ok(messages.some(m=>m.kind==='visualRecoveryPrepared'&&m.id===5));const nextReplay=replay(),replacement=presentation(),newAttach=send({kind:'attachVisualRecovery',session:'s',id:6,terrainPort:{},presentationPort:replacement,recoveryPort:nextReplay});await flush();assert.equal(attempts.length,2);const failuresBefore=messages.filter(m=>m.kind==='visualRecoveryFailed').length;timers[0]();assert.equal(messages.filter(m=>m.kind==='visualRecoveryFailed').length,failuresBefore);attempts[1].resolve();await newAttach;await flush();assert.equal(nextReplay.sent[0].kind,'recoveryCheckpoint');assert.ok(messages.some(m=>m.kind==='visualRecoveryAttached'&&m.id===6));assert.equal(messages.filter(m=>m.kind==='visualRecoveryAttached'&&m.id===2).length,0);
  await send({kind:'finishVisualRecovery',session:'s'});replacement.onmessage({data:{kind:'presentationInput',session:'s',id:1,command:{...command,id:'attack-2'}}});await flush();assert.ok(replacement.sent.some(m=>m.publication?.presentationInput===1),'replacement receives its own first local ID');assert.equal(replacement.sent.some(m=>m.kind==='presentationInputFailure'),false);
 }finally{try{await send({kind:'dispose',session:'s'});}catch{}globalThis.self=saved.self;globalThis.postMessage=saved.postMessage;globalThis.close=saved.close;globalThis.setTimeout=saved.setTimeout;globalThis.__wgRecoveryHarness=saved.harness;}
});

test('Hosted publishes the exact running cut when its authority fails before claiming the next advance',async()=>{
 const saved={self:globalThis.self,postMessage:globalThis.postMessage,close:globalThis.close,Worker:globalThis.Worker};
 const childUrl={name:'nested-worker-url',setup(plugin){plugin.onLoad({filter:/simulation-authority-client\.js$/},async({path})=>({
  contents:(await readFile(path,'utf8')).replace("new URL('./simulation-authority-worker.js',import.meta.url)","new URL('file:///test/simulation-authority-worker.js')"),resolveDir:resolve('src/simulation')
 }));}};
 const bundle=await build({entryPoints:[resolve('src/simulation/worker-runtime-host.js')],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":false}'},plugins:[childUrl]});
 const source='data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64');
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  for(const order of ['queued','claimed','native-mutation','without-isolation','protocol-error','queued-publication','wrong-publication-ack','posted-result','posted-result-mutation','staged-result','staged-result-mutation','staged-signal','staged-unwritten']){
   const messages=[],advances=[],fence=order==='without-isolation'?null:createAuthorityDispatchFence();
   const delayedPublication=order==='queued-publication'||order==='wrong-publication-ack';
   const postedResult=order.startsWith('posted-result');
   const stagedResult=order.startsWith('staged-');
   const session='authority-'+order;
   let child,now=0,wake,resultSlot;
   globalThis.self={};globalThis.postMessage=message=>messages.push(message);globalThis.close=()=>{};
   function result(sequence,elapsed,recovery){return {kind:'result',session,sequence,elapsed,pauses:[],events:[],snapshot:'{}',
    physicsPose:null,residency:{missing:[]},saveAvailable:true,terrainChanged:false,...(recovery?{authorityRecovery:recovery}:{})};}
   globalThis.Worker=class {
    constructor(){child=this;}
    postMessage(data){
     if(data.kind==='initialize'){
      if(stagedResult)resultSlot=createAuthorityResultSlot(data.authorityResultSlot);
      queueMicrotask(()=>this.onmessage({data:{kind:'ready',session}}));
     }
     if(data.kind==='command'&&data.command.kind==='snapshot')queueMicrotask(()=>this.onmessage({data:result(data.command.sequence,0)}));
     if(data.command?.kind==='advance')advances.push(data);
    }
    terminate(){this.terminated=true;}
   };
   await import(source+'#'+order);
   const send=data=>self.onmessage({data:{...data,session}});
   try{
    await send({kind:'initialize',clientOptions:{snapshot:'{}',chunkKeys:[],nativeAuthorityCheckpoints:true,incrementalPublications:stagedResult},
     ...(fence?{dispatchFence:fence.buffer}:{}),runtimeOptions:{startupSuspended:true,coalescePublications:delayedPublication,now:()=>now,schedule:fn=>{wake=fn;return 0;},cancel(){}}});
    if(delayedPublication)await send({kind:'publicationAck',sequence:1});
    assert.equal(messages.at(-1).kind,'started',messages.at(-1).message?.split('\n')[0]);
    await send({kind:'activateClock',id:1});
    now=50;wake();
    assert.equal(advances.length,1);
    if(fence)assert(fence.claimAdvance(advances[0].advanceDispatchTicket));
    const checkpoint={nativeAuthorityCheckpoint:{version:3},raidWaitBindings:[]};
    child.onmessage({data:result(2,.05,{base:2,running:true,checkpoint})});
    await flush();
    assert.equal(messages.at(-1).publication.sequence,2);
    now=100;wake();
    assert.equal(advances.length,2);
    if(delayedPublication){
     assert(fence.claimAdvance(advances[1].advanceDispatchTicket));
     child.onmessage({data:{...result(3,.1,{base:3,running:true,checkpoint}),events:[{id:'event-3',type:'CropPicked',simulationTime:.1}]}});
     await flush();
     assert.equal(messages.at(-1).publication.sequence,2);
     now=155;wake();
     assert.equal(advances.length,3);
    }
    if(order==='claimed'||postedResult||stagedResult)assert(fence.claimAdvance(advances[1].advanceDispatchTicket));
    if(postedResult)assert(fence.markAdvancePosted(advances[1].advanceDispatchTicket));
    if(stagedResult&&order!=='staged-unwritten'){
     const {snapshot,...wire}=result(3,.1,{base:3,running:true,checkpoint});
     const ticket=advances[1].advanceDispatchTicket;
     assert(resultSlot.write(ticket,{...wire,snapshotDelta:{version:1,baseSequence:2,changed:[],removed:[]}}));
     if(order==='staged-signal'){
      fence.admit();
      child.onmessage({data:{kind:'stagedResult',session,sequence:3,ticket}});
      await flush();
      assert.equal(messages.at(-1).publication.sequence,3);
      assert.equal(advances.length,2);
      continue;
     }
     now=200;wake();
     assert.equal(advances.length,2);
     if(order==='staged-result-mutation')fence.admit();
    }
    if(order==='native-mutation')fence.admit();
    if(order==='protocol-error')child.onmessage({data:{kind:'error',session,message:'Lost nested authority'}});
    else{
     let canceled=false;
     child.onerror({message:'Lost nested authority',preventDefault(){canceled=true;}});
     assert.equal(canceled,true);
    }
    await flush();
    if(postedResult){
     assert.equal(messages.some(message=>message.kind==='failure'),false);
     assert.equal(child.terminated,undefined);
     now=200;wake();
     assert.equal(advances.length,2);
     if(order==='posted-result-mutation')fence.admit();
     child.onmessage({data:result(3,.1,{base:3,running:true,checkpoint})});
     await flush();
     assert.equal(messages.filter(message=>message.publication).at(-1).publication.sequence,order==='posted-result'?3:2);
     assert.equal(advances.length,2);
    }
    if(delayedPublication){
     assert.equal(messages.some(message=>message.kind==='failure'),false);
     await self.onmessage({data:{kind:'publicationAck',session:'foreign',sequence:2}});
     assert.equal(messages.at(-1).publication.sequence,2);
     if(order==='queued-publication'){
      await send({kind:'publicationAck',sequence:2});
      assert.equal(messages.at(-1).publication.sequence,3);
      assert.deepEqual(messages.at(-1).publication.events,[{id:'event-3',type:'CropPicked',simulationTime:.1}]);
      assert.equal(messages.some(message=>message.kind==='failure'),false);
     }
     await send({kind:'publicationAck',sequence:3});
    }
    const failures=messages.filter(message=>message.kind==='failure');
    assert.equal(failures.length,1,order);
    assert.match(failures[0].message,/Lost nested authority/);
    const expected=order==='queued'?{sequence:2,elapsed:.05}:
     ['queued-publication','posted-result','staged-result'].includes(order)?{sequence:3,elapsed:.1}:undefined;
    assert.deepEqual(failures[0].authorityCut,expected,order);
    assert.equal(child.terminated,true);
    if(order==='queued')assert.equal(fence.claimAdvance(advances[1].advanceDispatchTicket),false);
   }finally{await send({kind:'dispose'});}
  }
 }finally{Object.assign(globalThis,saved);}
});
