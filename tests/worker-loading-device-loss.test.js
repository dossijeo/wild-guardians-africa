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
