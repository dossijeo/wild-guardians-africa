import test from 'node:test';
import assert from 'node:assert/strict';
import {gardenFrameRelease,gardenFirstFrame} from '../src/rendering/worker-loading-frame-release.js';
import {WorkerLoadingDiorama} from '../src/rendering/worker-loading-diorama.js';
import {Vector3} from 'three';
import {LoadingPlants} from '../src/rendering/loading-plants.js';
import {createLoadingPlantRegion} from '../src/rendering/loading-plant-region.js';

function fixture(){const events=new Map(),messages=[],host={append(node){node.parentElement=this;}},world={controls:{enabled:true},canvas:{width:800,height:600,parentElement:host,getBoundingClientRect:()=>({left:0,top:0,width:800,height:600}),addEventListener(type,fn){events.set(type,fn);}},onError:error=>{throw error;}},canvas={style:{},parentElement:null,transferControlToOffscreen(){return {width:this.width,height:this.height};},remove(){this.removed=true;}},worker={postMessage(data){messages.push(data);},terminate(){this.closed=true;}},diorama=new WorkerLoadingDiorama(world,{doc:{createElement:()=>canvas},workerFactory:()=>worker,reducedMotion:true});return {world,canvas,worker,messages,events,diorama};}
test('garden canvas is sized before transfer and follows later layout changes',()=>{
 const f=fixture();
 try{
  const init=f.messages[0];
  assert.equal(init.kind,'initialize');
  assert.deepEqual(init.canvas,{width:800,height:600});
  f.worker.onmessage({data:{kind:'ready'}});
  f.diorama.render(.1,.2);
  assert.equal(f.messages[1].width,init.canvas.width);
  assert.equal(f.messages[1].height,init.canvas.height);
  f.world.canvas.getBoundingClientRect=()=>({width:390,height:844});
  f.diorama.render(.1,.3);
  f.worker.onmessage({data:{kind:'frame'}});
  assert.equal(f.messages[2].width,390);
  assert.equal(f.messages[2].height,844);
  assert.equal(f.canvas.width,800);
 }finally{f.diorama.dispose();}
});
test('loading worker coalesces frames and stops after disposal',()=>{const f=fixture();f.diorama.show({biome:'sabana',day:1,time:0});f.diorama.render(.1,.2);f.diorama.render(.1,.4);assert.equal(f.messages.length,1);f.worker.onmessage({data:{kind:'ready'}});assert.equal(f.messages.length,2);assert.equal(f.messages[1].plants.length,4);f.diorama.render(.1,.6);f.diorama.render(.1,.8);assert.equal(f.messages.length,2);f.worker.onmessage({data:{kind:'frame'}});assert.equal(f.messages.length,3);assert.ok(f.messages[2].plants[0].growth>f.messages[1].plants[0].growth);f.diorama.dispose();assert.equal(f.worker.closed,true);assert.equal(f.canvas.removed,true);f.worker.onmessage({data:{kind:'frame'}});assert.equal(f.messages.length,3);});
test('loading frames carry the reduced-motion preference to the render worker',()=>{const f=fixture();f.diorama.show({});f.diorama.render(.1,.2);f.worker.onmessage({data:{kind:'ready'}});assert.equal(f.messages[1].reducedMotion,true);f.diorama.dispose();});
test('planting uses the loading camera and is disabled when the transition begins',()=>{const f=fixture();f.diorama.show({});f.diorama.render(.1,.5);const added=f.diorama.plantAt(400,300);assert.ok(added);assert.equal(f.diorama.plants.plants.length,5);f.diorama.stopPlanting();assert.equal(f.diorama.plantAt(400,300),null);f.diorama.dispose();});
test('a gesture at the edge uses the approved loading garden planting region',()=>{
 const {diorama}=fixture();
 try {
  diorama.show({});
  diorama.render(.1,.5);
  const reference=new LoadingPlants();
  reference.validPosition=createLoadingPlantRegion(reference.radius);
  const point=new Vector3(3,.09,0).project(diorama.camera);
  assert.ok(Math.abs(point.x)<1&&Math.abs(point.y)<1);
  const result=diorama.plantAt((point.x+1)*400,(1-point.y)*300);
  const expected=reference.plantNearby(3,0);
  assert.equal(expected,null);
  assert.equal(result,expected);
  assert.equal(diorama.plantingBlocked,true);
  assert.deepEqual(diorama.plants.plants.slice(0,4).map(p=>[p.x,p.z]),reference.plants.slice(0,4).map(p=>[p.x,p.z]));
 } finally { diorama.dispose(); }
});
test('a failure before the game installs its error handler is reported on the next frame',()=>{const f=fixture();delete f.world.onError;f.worker.onerror({message:'device failed'});assert.throws(()=>f.diorama.render(.1,.5),/device failed/);f.diorama.dispose();});
test('readiness requires the worker visible-ready acknowledgement and cancellation rejects pending work',async()=>{const f=fixture();let resolved=false;f.diorama.visibleReady.then(()=>{resolved=true;});f.worker.onmessage({data:{kind:'ready'}});await Promise.resolve();assert.equal(resolved,false);f.worker.onmessage({data:{kind:'visible-ready'}});await f.diorama.visibleReady;assert.equal(resolved,true);f.diorama.dispose();const other=fixture();const pending=other.diorama.visibleReady;other.diorama.dispose();await assert.rejects(pending,{name:'AbortError'});});
test('a device-loss message rejects pending visibility and reaches the loading error handler only once',async()=>{const f=fixture(),errors=[];f.world.onError=error=>errors.push(error.message);const pending=f.diorama.visibleReady;f.worker.onmessage({data:{kind:'error',message:'WebGPU loading device lost: adapter removed'}});await assert.rejects(pending,/adapter removed/);f.worker.onmessage({data:{kind:'error',message:'secondary failure'}});assert.deepEqual(errors,['WebGPU loading device lost: adapter removed']);assert.throws(()=>f.diorama.render(.1,.5),/adapter removed/);f.diorama.dispose();});

test('fallback garden waits for each incomplete frame while the client keeps the latest input',async()=>{
 const f=fixture(),queue=[];
 const release=gardenFrameRelease({adapterInfo:{isFallbackAdapter:true},queue:{
  onSubmittedWorkDone(){return new Promise(resolve=>queue.push(resolve));}
 }},()=>f.worker.onmessage({data:{kind:'frame'}}));
 try{
  f.diorama.show({biome:'sabana',day:1,time:0});
  f.worker.onmessage({data:{kind:'ready'}});
  f.diorama.render(.1,.1);release(false);
  for(let i=0;i<5;i++)f.diorama.render(.1,.2+i*.1);
  assert.equal(f.messages.length,2);
  queue[0]();await Promise.resolve();
  assert.equal(f.messages.length,3);
  assert.ok(f.messages[2].elapsed>f.messages[1].elapsed+.3);
  release(false);
  f.diorama.render(.1,.8);
  assert.equal(f.messages.length,3);
  queue[1]();await Promise.resolve();
  assert.equal(f.messages.length,4);
  release(true);
  f.diorama.render(.1,.9);
  assert.equal(f.messages.length,5);
  queue[2]();await Promise.resolve();
  assert.equal(f.messages.length,5);
 }finally{f.diorama.dispose();}
});
test('a rejected bootstrap submission cannot strand the frame gate',async()=>{
 let count=0;
 const release=gardenFrameRelease({adapterInfo:{isFallbackAdapter:true},queue:{
  onSubmittedWorkDone(){return Promise.reject(Error('device lost'));}
 }},()=>count++);
 release(false);
 assert.equal(count,0);
 await Promise.resolve();
 assert.equal(count,1);
});
test('a visible fallback garden coalesces behind two outstanding frames and keeps the latest input',async()=>{
 const f=fixture(),queue=[],observed=[];
 const device={adapterInfo:{isFallbackAdapter:true},queue:{onSubmittedWorkDone(){
  let resolve;const promise=new Promise(done=>{resolve=done;});
  queue.push({promise,resolve});return promise;
 }}};
 const release=gardenFrameRelease(device,()=>f.worker.onmessage({data:{kind:'frame'}}),{
  rendered(work){observed.push(work);}
 });
 f.diorama.show({biome:'sabana',day:1,time:0});
 f.worker.onmessage({data:{kind:'ready'}});
 f.diorama.render(.1,.1);release();
 f.diorama.render(.1,.2);release();
 for(let i=0;i<5;i++)f.diorama.render(.1,.3+i*.1);
 assert.equal(f.messages.length,3); // Initialize and the two submitted frames.
 assert.equal(queue.length,2);
 assert.deepEqual(observed,queue.map(item=>item.promise));
 queue[0].resolve();await Promise.resolve();
 assert.equal(f.messages.length,4);
 assert.ok(f.messages[3].elapsed>f.messages[2].elapsed+.3);
 release();
 f.diorama.render(.1,.9);
 assert.equal(f.messages.length,4);
 f.diorama.dispose();
 queue[1].resolve();queue[2].resolve();await Promise.resolve();
 assert.equal(f.messages.length,4);
});
test('only software gardens give the soil a bounded head start before drawing',async()=>{
 const fallback={adapterInfo:{isFallbackAdapter:true}};
 let publish;
 const soil=new Promise(resolve=>{publish=resolve;});
 for(const device of [{},{adapterInfo:{isFallbackAdapter:false}},{get adapterInfo(){throw Error('gone');}}]){
  assert.equal(gardenFirstFrame(device,soil),null);
 }
 let result;
 const first=gardenFirstFrame(fallback,soil).then(reason=>{result=reason;});
 await Promise.resolve();
 assert.equal(result,undefined);
 publish();
 await first;
 assert.equal(result,'soil');
 // A missing texture must not starve the shadow targets created at draw.
 assert.equal(await gardenFirstFrame(fallback,new Promise(()=>{})),'timeout');
 await assert.rejects(gardenFirstFrame(fallback,Promise.reject(Error('soil failed'))),/soil failed/);
});
test('hardware garden never probes the queue to acknowledge frames',()=>{
 for(const device of [{},{adapterInfo:{isFallbackAdapter:false}},{get adapterInfo(){throw Error('gone');}}]){
  let count=0;
  const release=gardenFrameRelease(device,()=>count++);
  for(let i=0;i<8;i++)release();
  assert.equal(count,8);
 }
});
test('a settled first frame releases immediately and rejected work does not stall the client',async()=>{
 let count=0,fail;
 const device={adapterInfo:{isFallbackAdapter:true},queue:{onSubmittedWorkDone(){
  return count===1?new Promise((_,reject)=>{fail=reject;}):Promise.resolve();
 }}};
 const release=gardenFrameRelease(device,()=>count++);
 release();await Promise.resolve();
 release();assert.equal(count,2);
 release();assert.equal(count,2);
 fail(Error('lost'));await Promise.resolve();
 assert.equal(count,3);
});
