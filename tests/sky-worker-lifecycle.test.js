import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSkyPixelsAsync,useSkyWorker} from '../src/rendering/prepare-sky-pixels.js';
import {prepareSkyPixels} from '../src/rendering/sky-pixels.js';

test('packaged Windows rendering workers decode panoramas locally while the window and web retain workers',async()=>{
 const scope={Worker:class {},location:new URL('http://tauri.localhost/assets/parent.js')};
 const workerAvailable=useSkyWorker(scope);
 assert.equal(workerAvailable,false);
 assert.equal(useSkyWorker({...scope,location:new URL('https://tauri.localhost/assets/parent.js')}),false);
 assert.equal(useSkyWorker({...scope,document:{}}),true);
 assert.equal(useSkyWorker({...scope,location:new URL('https://example.org/assets/parent.js')}),true);
 assert.equal(useSkyWorker({}),false);
 const catalogue=JSON.parse(readFileSync(new URL('../public/content/skies.json',import.meta.url)));
 for(const [index,entry] of catalogue.panoramas.entries()){
  const bytes=readFileSync(new URL('../public'+entry.url,import.meta.url));
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const result=await prepareSkyPixelsAsync(buffer,index,{workerAvailable,waterSlope:true,
   createWorker:()=>assert.fail('unexpected nested worker')});
  assert.deepEqual(result,prepareSkyPixels(buffer,index,{waterSlope:true}));
 }
});

test('local panorama decode preserves cancellation and propagates invalid HDR errors',async()=>{
 const bad=new ArrayBuffer(8),abort=new AbortController();
 const pending=prepareSkyPixelsAsync(bad,0,{signal:abort.signal,workerAvailable:false});
 abort.abort();
 await assert.rejects(pending,/cancelled/);
 await assert.rejects(prepareSkyPixelsAsync(bad,0,{workerAvailable:false}),/HDR/);
});

test('nested sky errors identify the caller and panorama even for a bare error event',async()=>{
 for(const [event,detail] of [
  [new Event('error'),'Event'],
  [{message:'Syntax error',filename:'https://example.test/assets/sky.js?v=1',lineno:2,colno:54},'Syntax error sky.js:2:54'],
  [{message:'',error:new Error('Load failed')},'Load failed']
 ]){
  let worker,terminated=0;
  const pending=prepareSkyPixelsAsync(new ArrayBuffer(8),1,{workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(){}}});
  worker.onerror(event);
  await assert.rejects(pending,{message:'Sky worker failed [parent=prepare-sky-pixels.js panorama=1] '+detail});
  assert.equal(terminated,1);
 }
});
test('sky decode transfers the input and closes the worker after success',async()=>{
 let worker,terminated=0;const buffer=new ArrayBuffer(8),result={image:{pixels:new Uint8Array(4)},environment:{pixels:new Uint8Array(4)}};
 const pending=prepareSkyPixelsAsync(buffer,1,{workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(message,transfer){assert.equal(message.buffer,buffer);assert.equal(message.index,1);assert.deepEqual(transfer,[buffer]);queueMicrotask(()=>worker.onmessage({data:result}));}}});
 assert.equal(await pending,result);assert.equal(terminated,1);
});
test('sky decode cancellation terminates and ignores late worker results',async()=>{
 const abort=new AbortController();let worker,terminated=0;const pending=prepareSkyPixelsAsync(new ArrayBuffer(8),0,{signal:abort.signal,workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(){}}});
 abort.abort();await assert.rejects(pending,/cancelled/);worker.onmessage({data:{}});assert.equal(terminated,1);
});
test('sky decode reports worker errors and releases worker ownership',async()=>{
 let worker,terminated=0;const pending=prepareSkyPixelsAsync(new ArrayBuffer(8),0,{workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(){queueMicrotask(()=>worker.onmessage({data:{error:'Malformed HDR'}}));}}});await assert.rejects(pending,/Malformed HDR/);assert.equal(terminated,1);
});

test('water slope demand is sent to the auxiliary sky worker',async()=>{
 let message,transfer;const result={image:{},environment:{},waterSlope:{pixels:new Uint8Array([1,2])}},buffer=new ArrayBuffer(8),worker={terminate(){},postMessage(value,list){message=value;transfer=list;queueMicrotask(()=>worker.onmessage({data:result}));}};assert.equal(await prepareSkyPixelsAsync(buffer,0,{workerAvailable:true,waterSlope:true,createWorker:()=>worker}),result);assert.equal(message.waterSlope,true);assert.equal(transfer[0],buffer);
});
test('sky decode rejects an unreadable worker message and closes its worker once',async()=>{
 let worker,terminated=0;const pending=prepareSkyPixelsAsync(new ArrayBuffer(8),0,{workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(){}}});worker.onmessageerror();await assert.rejects(pending,/could not be decoded/);worker.onerror({message:'late error'});assert.equal(terminated,1);
});
test('sky decode rejects malformed worker responses instead of leaving the sky pending',async()=>{
 let worker,terminated=0;const pending=prepareSkyPixelsAsync(new ArrayBuffer(8),0,{workerAvailable:true,createWorker:()=>worker={terminate(){terminated++;},postMessage(){}}});worker.onmessage({data:null});await assert.rejects(pending,/Invalid sky worker response/);assert.equal(terminated,1);
});
