import test from 'node:test';
import assert from 'node:assert/strict';
import {observeLoadingDeviceLoss} from '../src/rendering/worker-loading-device-loss.js';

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
