import test from 'node:test';
import assert from 'node:assert/strict';
import {createGardenSmokeTrace,observeLoadingDeviceLoss} from '../src/rendering/worker-loading-device-loss.js';

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
test('loss of the loading WebGPU device reports failure and intentional disposal does not',async()=>{
 const first=deferred(),errors=[];observeLoadingDeviceLoss({lost:first.promise},{onError:error=>errors.push(error.message)});first.resolve({reason:'unknown',message:'adapter removed'});await Promise.resolve();assert.deepEqual(errors,['WebGPU loading device lost: adapter removed']);
 const second=deferred(),stop=observeLoadingDeviceLoss({lost:second.promise},{onError:error=>errors.push(error.message)});stop();second.resolve({reason:'destroyed'});await Promise.resolve();assert.equal(errors.length,1);
 const third=deferred();let closed=false;observeLoadingDeviceLoss({lost:third.promise},{isClosed:()=>closed,onError:error=>errors.push(error.message)});closed=true;third.resolve({reason:'destroyed'});await Promise.resolve();assert.equal(errors.length,1);
});
test('active garden loss retains the original error and samples only its own device in smoke mode',async()=>{
 const errors=[],lost=deferred();let reads=0,size='';
 const device={lost:lost.promise,get adapterInfo(){reads++;return {vendor:'google',architecture:'swiftshader',isFallbackAdapter:true};}};
 observeLoadingDeviceLoss(device,{onError:e=>errors.push(e.message),diagnostics:()=>({size,visibleReady:false})});
 assert.equal(reads,0);
 size='1280:800';
 lost.resolve({reason:'destroyed',message:'Device was destroyed.'});
 await Promise.resolve();
 assert.equal(reads,1);
 assert.deepEqual(errors,['WebGPU loading device lost: Device was destroyed. [garden reason=destroyed size=1280:800 visible=false] [adapter=google/swiftshader fallback=true]']);
});
test('missing adapter information cannot swallow the loss or change normal play',async()=>{
 for(const smoke of [true,false]){
  let reads=0;const errors=[];
  const device={lost:Promise.reject(Error('connection closed')),get adapterInfo(){reads++;throw Error('unavailable');}};
  observeLoadingDeviceLoss(device,{onError:e=>errors.push(e.message),diagnostics:smoke?()=>({size:'',visibleReady:false}):undefined});
  await Promise.resolve();
  assert.equal(reads,Number(smoke));
  assert.deepEqual(errors,['WebGPU loading device lost: connection closed'+(smoke?' [garden reason=unknown size=before-frame visible=false]':'')]);
 }
});

test('garden smoke distinguishes render returns and layer readiness at loss without polling',async()=>{
 const lost=deferred(),errors=[];
 let reads=0;
 const layer=ready=>({status(){reads++;return {ready};}});
 const progress={started:0,returned:0,plants:4,sky:layer(true),backdrop:layer(false),
  mist:{status(){throw Error('disposed');}},roster:{status:()=>({plants:2})}};
 observeLoadingDeviceLoss({lost:lost.promise,get adapterInfo(){throw Error('removed');}},{
  diagnostics:()=>({size:'1028:720',visibleReady:false,progress}),
  onError:e=>errors.push(e.message)
 });
 assert.equal(reads,0);
 progress.started=3;
 progress.returned=2;
 progress.ground={visible:true};
 lost.resolve({reason:'destroyed',message:'Device was destroyed.'});
 await Promise.resolve();
 assert.equal(reads,2);
 assert.deepEqual(errors,['WebGPU loading device lost: Device was destroyed. [garden reason=destroyed size=1028:720 visible=false] [renderCalls=3 returned=2 ground=1 sky=1 backdrop=0 mist=? sparkles=? plants=2/4]']);
});

test('garden loss before the first frame preserves missing layers and the adapter',async()=>{
 const errors=[];
 observeLoadingDeviceLoss({lost:Promise.resolve({reason:'unknown'}),adapterInfo:{vendor:'google',architecture:'swiftshader',isFallbackAdapter:true}},{
  diagnostics:()=>({size:'',visibleReady:false,progress:{started:0,returned:0,plants:0}}),
  onError:e=>errors.push(e.message)
 });
 await Promise.resolve();
 assert.deepEqual(errors,['WebGPU loading device lost: unknown [garden reason=unknown size=before-frame visible=false] [renderCalls=0 returned=0 ground=? sky=? backdrop=? mist=? sparkles=? plants=?/0] [adapter=google/swiftshader fallback=true]']);
});

test('garden smoke bounds queue probes and freezes their observed order at loss',async()=>{
 const lost=deferred(),first=deferred(),last=deferred(),errors=[];
 let calls=0;
 const device={lost:lost.promise,queue:{onSubmittedWorkDone(){
  switch(++calls){
   case 1:return first.promise;
   case 2:return Promise.reject(Error('device lost'));
   case 3:throw Error('queue unavailable');
   default:return last.promise;
  }
 }}};
 const trace=createGardenSmokeTrace(device);
 observeLoadingDeviceLoss(device,{onError:e=>errors.push(e.message),
  diagnostics:()=>({size:'1028:720',visibleReady:false,progress:{...trace,plants:4}})});
 trace.resized('800:600');
 trace.soilPhase='texture';
 for(let i=0;i<8;i++){
  if(i===1)trace.resized('1028:720');
  trace.started++;
  trace.rendered();
 }
 assert.equal(calls,4);
 first.resolve();
 lost.resolve({reason:'destroyed'});
 last.resolve();
 await Promise.resolve();
 assert.equal(errors.length,1);
 assert.match(errors[0],/lost: destroyed .*size=1028:720 visible=false.*renderCalls=8 returned=8.*resizes=2 first=800:600 soil=texture queue=resolved,rejected,unavailable,pending\]$/);
 assert.equal(trace.queue[3],'resolved');
});

test('garden smoke can report a missing queue without dropping the device error',async()=>{
 const device={lost:Promise.resolve({reason:'unknown',message:'original reason'})};
 const trace=createGardenSmokeTrace(device),errors=[];
 trace.started++;
 trace.rendered();
 observeLoadingDeviceLoss(device,{onError:e=>errors.push(e.message),
  diagnostics:()=>({size:'640:360',visibleReady:false,progress:{...trace,plants:0}})});
 await Promise.resolve();
 assert.match(errors[0],/^WebGPU loading device lost: original reason .*queue=unavailable\]$/);
});
