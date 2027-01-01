import test from 'node:test';
import assert from 'node:assert/strict';
import {createGardenSmokeTrace,observeLoadingDeviceLoss} from '../src/rendering/worker-loading-device-loss.js';

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
test('garden smoke distinguishes shadow waiters from outstanding compilation only at loss',async()=>{
 for(const disposed of [false,true]){
  const lost=deferred(),errors=[];
  let reads=0;
  const progress={
   started:1,returned:1,plants:4,lighting:{sun:{shadow:{map:null}}},
   renderer:{info:{render:{drawCalls:3,triangles:20}}},
   admission:{status(){
    reads++;
    if(disposed)throw Error('disposed');
    return {closed:false,active:true,queued:2,shadowWaiters:1,inflightCompiles:0,uploads:4,
     get queueHead(){throw Error('do not inspect meshes');}};
   }}
  };
  observeLoadingDeviceLoss({lost:lost.promise},{diagnostics:()=>({size:'1028:720',visibleReady:false,progress}),onError:e=>errors.push(e.message)});
  assert.equal(reads,0);
  progress.firstDraws=7;progress.lostAt=1234567;
  if(disposed)progress.lighting.sun.shadow.map={};
  lost.resolve({reason:'destroyed',message:'Device was destroyed.'});
  await Promise.resolve();
  assert.equal(reads,1);
  assert.equal(errors.length,1);
  assert.match(errors[0],/^WebGPU loading device lost: Device was destroyed\./);
  assert.match(errors[0],/gardenLostAt=1234567/);
  assert.match(errors[0],disposed?/draws=3 triangles=20 shadow=1 admission=\? firstDraws=7\]/:/draws=3 triangles=20 shadow=0 waiters=1 compiling=0 uploads=4 queued=2 active=1 closed=0 firstDraws=7\]/);
  assert.ok(errors[0].length<600);
 }
});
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

test('garden smoke distinguishes a JS destroy call on the lost device from external loss',async()=>{
 for(const explicit of [true,false]){
  const lost=deferred(),errors=[],calls=[];
  class Device extends EventTarget{
   destroy(value){calls.push([this,value]);return value;}
  }
  const device=new Device(),other=new Device();
  device.lost=lost.promise;
  const trace=createGardenSmokeTrace(device);
  assert.equal(other.destroy,Device.prototype.destroy);
  assert.equal(device.destroy.call(other,1),1);
  assert.equal(trace.deviceCalls.destroy,0);
  if(explicit)assert.equal(device.destroy(2),2);
  assert.deepEqual(calls,explicit?[[other,1],[device,2]]:[[other,1]]);
  observeLoadingDeviceLoss(device,{onError:e=>{errors.push(e.message);trace.stop();},
   diagnostics:()=>({progress:{...trace,plants:0}})});
  lost.resolve({reason:'destroyed',message:'Device was destroyed.'});
  await Promise.resolve();
  assert.equal(errors.length,1);
  assert.ok(errors[0].includes('[jsDestroy='+Number(explicit)+' uncaptured=none]'));
  trace.stop();
  assert.equal(Object.hasOwn(device,'destroy'),false);
  assert.equal(device.destroy,Device.prototype.destroy);
  device.dispatchEvent(new Event('uncapturederror'));
  assert.equal(trace.deviceCalls.uncaptured,'none');
 }
});

test('smoke records only the first uncaptured error type, without consuming events or exceptions',()=>{
 class GPUValidationError extends Error{}
 const device=new EventTarget(),failure=Error('original');
 device.destroy=()=>{throw failure;};
 const before=Object.getOwnPropertyDescriptor(device,'destroy');
 const trace=createGardenSmokeTrace(device);
 let count=0;
 device.addEventListener('uncapturederror',()=>count++);
 for(const error of [new GPUValidationError('private detail'),Error('later')]){
  const event=Object.assign(new Event('uncapturederror',{cancelable:true}),{error});
  assert.equal(device.dispatchEvent(event),true);
 }
 assert.equal(count,2);
 assert.throws(()=>device.destroy(),e=>e===failure);
 assert.deepEqual(trace.deviceCalls,{destroy:1,uncaptured:'GPUValidationError'});
 trace.stop();
 assert.deepEqual(Object.getOwnPropertyDescriptor(device,'destroy'),before);
});

test('unavailable instrumentation is distinct from zero and cleanup preserves later handlers',()=>{
 const frozen=Object.freeze({destroy(){}});
 const blocked=createGardenSmokeTrace(frozen);
 assert.deepEqual(blocked.deviceCalls,{destroy:'unavailable',uncaptured:'unavailable'});
 blocked.stop();
 const device={destroy(){}},replacement=()=>{};
 const trace=createGardenSmokeTrace(device);
 device.destroy=replacement;
 trace.stop();
 assert.equal(device.destroy,replacement);
});
