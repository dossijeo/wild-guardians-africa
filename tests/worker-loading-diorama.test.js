import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkerLoadingDiorama} from '../src/rendering/worker-loading-diorama.js';
import {Vector3} from 'three';
import {LoadingPlants} from '../src/rendering/loading-plants.js';
import {createLoadingPlantRegion} from '../src/rendering/loading-plant-region.js';

function fixture(){const events=new Map(),messages=[],host={append(node){node.parentElement=this;}},world={controls:{enabled:true},canvas:{width:800,height:600,parentElement:host,getBoundingClientRect:()=>({left:0,top:0,width:800,height:600}),addEventListener(type,fn){events.set(type,fn);}},onError:error=>{throw error;}},canvas={style:{},parentElement:null,transferControlToOffscreen:()=>({}),remove(){this.removed=true;}},worker={postMessage(data){messages.push(data);},terminate(){this.closed=true;}},diorama=new WorkerLoadingDiorama(world,{doc:{createElement:()=>canvas},workerFactory:()=>worker,reducedMotion:true});return {world,canvas,worker,messages,events,diorama};}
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
