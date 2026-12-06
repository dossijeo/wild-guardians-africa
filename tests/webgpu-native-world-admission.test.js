import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Scene} from 'three';
import {prepareNativeWorldFrameBoundary} from '../src/rendering/webgpu-native-world-admission.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';

const worldBoundary={version:1,authorityEpoch:'native/1',nativeSession:1,ticket:2,effectiveTime:10};
function fixture(){let time=0,ready=true,current=true,issued=0;const f={
 options:{worldBoundary:{...worldBoundary},scene:new Scene(),admission:{prepareTicket:async()=>{issued++;return {valid:()=>true};}},isReady:()=>ready,assertCurrent(){if(!current)throw Error('Owner changed');},now:()=>time,timeoutMs:20,nextTask:async()=>{time++;}},
 set ready(value){ready=value;},set current(value){current=value;},set time(value){time=value;},get issued(){return issued;}};return f;}

test('native world admission waits for existing owners, then prepares their actual scene',async()=>{
 const f=fixture();f.ready=false;let turns=0,calls=0;f.options.nextTask=async()=>{if(++turns>=2)f.ready=true;};
 f.options.admission.prepareTicket=async(scene,options)=>{calls++;assert.equal(f.options.isReady(),true);assert.equal(scene,f.options.scene);assert.equal(options.requireShadowTarget,true);return {valid:()=>true};};
 const prepared=await prepareNativeWorldFrameBoundary(f.options);assert.equal(calls,1);assert.deepEqual(prepared.worldBoundary,worldBoundary);assert.equal(prepared.valid(),true);f.time=99;assert.equal(prepared.valid(),true,'a readiness deadline is not a clock permit or resource expiry');
 f.current=false;assert.equal(prepared.valid(),false);
});

test('stale structural tickets cause another admission, without publishing the stale identity',async()=>{
 const f=fixture();let issued=0;f.options.admission.prepareTicket=async()=>{const valid=++issued>1;return {valid:()=>valid};};
 const prepared=await prepareNativeWorldFrameBoundary(f.options);assert.equal(issued,2);assert.equal(prepared.valid(),true);
});

test('checkpoint scene admission takes the next native turn without interrupting an active compile',async()=>{
 const f=fixture(),scene=f.options.scene,started=[];
 const active=new Group(),background=new Group();
 let finishActive;
 const renderer={backend:{isWebGPUBackend:true},compileAsync(object){
  started.push(object);
  if(object===active)return new Promise(resolve=>{finishActive=resolve;});
 }};
 const admission=createWebGpuPipelineAdmission({scene,camera:new PerspectiveCamera(),renderer,includeShadowPass:false});
 f.options.admission=admission;
 f.options.nextTask=()=>new Promise(resolve=>setImmediate(resolve));
 const compiling=admission.prepare(active);
 try{
  await f.options.nextTask();
  assert.deepEqual(started.map(object=>object.id),[active.id]);
  const queued=admission.prepare(background,{priority:'visible'});
  const recovered=prepareNativeWorldFrameBoundary(f.options);
  const completed=Promise.all([recovered,compiling,queued]);
  void completed.catch(()=>{});
  await f.options.nextTask();
  assert.deepEqual(started.map(object=>object.id),[active.id],'the checkpoint cannot interrupt a driver compile');
  finishActive();
  const [ticket]=await completed;
  assert.deepEqual(started.map(object=>object.id),[active.id,scene.id,background.id]);
  assert.equal(ticket.valid(),true);
 }finally{finishActive?.();admission.dispose();}
});

test('timing out a scene ticket cancels only its own job and releases priority',async()=>{
 const f=fixture(),controller=new AbortController();
 f.options.signal=controller.signal;
 let held=false,ticketSignal;
 f.options.admission.prioritizeNativeDependency=(scene,signal)=>{
  assert.equal(scene,f.options.scene);held=true;ticketSignal=signal;
  return ()=>{held=false;};
 };
 f.options.admission.prepareTicket=(_scene,{signal})=>{
  assert.equal(signal,ticketSignal);
  assert.equal(held,true);
  return new Promise(()=>{});
 };
 await assert.rejects(prepareNativeWorldFrameBoundary(f.options),/did not become ready/);
 assert.equal(ticketSignal.aborted,true);
 assert.equal(controller.signal.aborted,false);
 assert.equal(held,false);
});

test('dependency timeout, source change and cancellation remain responsive with unresolved driver work',async()=>{
 const waiting=fixture();waiting.ready=false;await assert.rejects(prepareNativeWorldFrameBoundary(waiting.options),/did not become ready/);assert.equal(waiting.issued,0);
 const changed=fixture();changed.options.admission.prepareTicket=()=>new Promise(()=>{});changed.options.nextTask=async()=>{changed.current=false;};await assert.rejects(prepareNativeWorldFrameBoundary(changed.options),/Owner changed/);
 const cancelled=fixture(),controller=new AbortController();cancelled.options.signal=controller.signal;cancelled.options.admission.prepareTicket=()=>new Promise(()=>{});cancelled.options.nextTask=async()=>controller.abort();await assert.rejects(prepareNativeWorldFrameBoundary(cancelled.options),{name:'AbortError'});
});

test('driver failure and malformed admission tickets are never converted into readiness',async()=>{
 const f=fixture(),failure=Error('GPU compilation failed');f.options.admission.prepareTicket=async()=>{throw failure;};await assert.rejects(prepareNativeWorldFrameBoundary(f.options),e=>e===failure);
 f.options.admission.prepareTicket=async()=>({});await assert.rejects(prepareNativeWorldFrameBoundary(f.options),/lacks a resource ticket/);
});

test('admitted identities are owned copies and lose validity when their dependencies change',async()=>{
 const f=fixture(),prepared=await prepareNativeWorldFrameBoundary(f.options);f.options.worldBoundary.ticket=99;assert.equal(prepared.worldBoundary.ticket,2);assert(Object.isFrozen(prepared.worldBoundary));f.ready=false;assert.equal(prepared.valid(),false);
});

test('a pending flight can admit a real scene with zero acquired world tickets',async()=>{
 const f=fixture();
 await assert.rejects(prepareNativeWorldFrameBoundary({...f.options,worldBoundary:null}),/Invalid native world frame/);
 await assert.rejects(prepareNativeWorldFrameBoundary({...f.options,unacquiredFlight:true}),/Invalid native world frame/);
 const prepared=await prepareNativeWorldFrameBoundary({...f.options,worldBoundary:null,unacquiredFlight:true});
 assert.equal(f.issued,1);
 assert.equal(prepared.worldBoundary,null);
 assert.equal(prepared.valid(),true);
 f.current=false;
 assert.equal(prepared.valid(),false);
});
