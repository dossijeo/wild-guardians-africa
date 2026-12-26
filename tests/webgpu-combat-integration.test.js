import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {actorTickState} from '../src/simulation/worker-actor-tick-states.js';
import {createWebGpuAgricultureVfx} from '../src/rendering/webgpu-agriculture-vfx.js';
import {createConfirmedPresentationClock} from '../src/rendering/confirmed-presentation-clock.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function assets(){const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap,catalogue=JSON.parse(readFileSync('public/content/vfx.json'));globalThis.fetch=async()=>({ok:true,json:async()=>catalogue,blob:async()=>new Blob(['x'])});globalThis.createImageBitmap=async()=>({width:4096,height:2048,close(){}});return ()=>{globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;};}
function fixture(){const animal={id:'a',species:'warthog',status:'attacking',hitsRemaining:1,hitApplied:false,attackId:'strike',attackDuration:2,attackRemaining:.5,targetId:'p',x:-1,z:0,heading:0},state={elapsed:1,time:330,workers:[],tasks:[],plants:[{id:'p',alive:true,x:0,z:0}],structures:[],spells:[],events:[],raid:{animals:[animal]}},preview={start:1,end:1.1,trace:{actorTickStates:{complete:true,actors:[{actorId:'a',samples:[actorTickState(animal,1),actorTickState({...animal,attackRemaining:.4},1.1)]}]}}};return {animal,state,preview};}

test('combat waits for upload and admission, then plays without CPU geometry updates and rolls back',async()=>{
 const restore=assets(),{state,preview}=fixture(),scene=new THREE.Scene(),floor={},camera=new THREE.PerspectiveCamera(),clock=createConfirmedPresentationClock(1),support={valid:()=>true},fences=[],admissions=[],errors=[];let controlled=false,wakes=0,revision=1;
 camera.position.set(3,4,7);camera.lookAt(0,0,0);
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>controlled?new Promise(resolve=>fences.push(resolve)):Promise.resolve()}}},initTexture(){}},vfx=createWebGpuAgricultureVfx({scene,state,residency:{get:()=>floor,getVisible:()=>floor,surface:()=>0,revisionAt:(cx,cz)=>({cx,cz,epoch:1,revision})},includeCombat:true,confirmedClock:clock,remoteGpu:true,renderer,pipelineAdmission:{prepare:()=>new Promise(resolve=>admissions.push(resolve))},onError:error=>errors.push(error),onWorkCheckpointReady:()=>wakes++});
 try{await vfx.prepareAssets();vfx.sync();controlled=true;vfx.prepare(camera);await turn();const pending=vfx.prepareHistoricalMotion(preview,support);assert.equal(pending.preparationPending,true);assert.equal(pending.ok,false);assert.equal(vfx.status().cameraAutonomous,true,'camera can move while combat admission is pending');assert.equal(vfx.status().combatResources.gpu,0);const before=vfx.status().active[0].time;
  fences.splice(0).forEach(resolve=>resolve());admissions.splice(0).forEach(resolve=>resolve());await turn();vfx.prepare(camera);await turn();admissions.splice(0).forEach(resolve=>resolve());await turn();vfx.prepare(camera);
  const prepared=vfx.prepareHistoricalMotion(preview,support);assert.equal(prepared.remoteAutonomous,true,JSON.stringify({prepared,status:vfx.status(),errors:errors.map(String)}));assert.ok(wakes>0);assert.equal(vfx.startHistoricalMotion(preview,support,prepared.token),true);
  const resources=[];scene.traverse(object=>{if(object._wgCombatSamples)resources.push([object,object._wgCombatSamples,object._wgCombatSamples.version,object.geometry.getAttribute('position').data?.version??object.geometry.getAttribute('position').version,object._wgCombatPhase,object._wgCombatElapsed,object._wgCombatRate]);});assert.equal(resources.length,2);
  for(const elapsed of [1.02,1.05,1.09]){clock.commit(elapsed);assert.equal(vfx.prepare(camera),true);assert.equal(vfx.status().active[0].time,before);for(const [mesh,texture,version,bufferVersion,phase,start,rate] of resources){assert.equal(mesh._wgCombatSamples,texture);assert.equal(texture.version,version);assert.equal(mesh.geometry.getAttribute('position').data?.version??mesh.geometry.getAttribute('position').version,bufferVersion);assert.equal(mesh._wgCombatPhase,phase);assert.equal(mesh._wgCombatElapsed,start);assert.equal(mesh._wgCombatRate,rate);}}
  revision++;assert.equal(vfx.historicalMotionCurrent(preview),false);vfx.cancelHistoricalMotion();assert.equal(vfx.status().active[0].time,before);assert.deepEqual(errors,[]);
 }finally{fences.splice(0).forEach(resolve=>resolve());admissions.splice(0).forEach(resolve=>resolve());await turn();vfx.dispose();clock.dispose();restore();}
});

test('confirmed hit tails remain autonomous after the animal and target disappear, and finish at their original phase',async()=>{
 const restore=assets(),{state}=fixture(),event={id:'event-1',type:'AnimalLogicalHit',attackId:'strike',species:'warthog',targetId:'p',presentation:{version:1,elapsed:.9,animal:{x:-1,z:0,heading:0},target:{kind:'crop',x:0,z:0}}};state.raid=null;state.plants=[];state.events=[event];const initial=JSON.stringify(state),scene=new THREE.Scene(),floor={},camera=new THREE.PerspectiveCamera(),clock=createConfirmedPresentationClock(1),support={valid:()=>true},preview={start:1,end:1.1,trace:{actorTickStates:{complete:true,actors:[]}}},vfx=createWebGpuAgricultureVfx({scene,state,residency:{get:()=>floor,getVisible:()=>floor,surface:()=>0,revisionAt:(cx,cz)=>({cx,cz,epoch:1,revision:1})},includeCombat:true,confirmedClock:clock,remoteGpu:true});camera.position.set(3,4,7);camera.lookAt(0,0,0);
 try{await vfx.prepareAssets();vfx.sync();vfx.prepare(camera);const before=vfx.status().active[0].time,prepared=vfx.prepareHistoricalMotion(preview,support);assert.equal(prepared.remoteAutonomous,true,JSON.stringify(prepared));assert.equal(vfx.startHistoricalMotion(preview,support,prepared.token),true);clock.commit(1.05);assert.equal(vfx.prepare(camera),true);assert.equal(vfx.status().active[0].time,before);clock.commit(1.1);assert.equal(vfx.finishHistoricalMotion(preview),true);assert.ok(Math.abs(vfx.status().active[0].time-before-.1)<1e-8);assert.equal(JSON.stringify(state),initial);}finally{vfx.dispose();clock.dispose();restore();}
});

test('combat upload failure wakes the owner and does not leave an indefinite preparation wait',async()=>{
 const restore=assets(),{state,preview}=fixture(),scene=new THREE.Scene(),floor={},clock=createConfirmedPresentationClock(1),camera=new THREE.PerspectiveCamera(),errors=[];let fail=false,wakes=0;
 const renderer={backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>fail?Promise.reject(Error('device upload rejected')):Promise.resolve()}}},initTexture(){}},vfx=createWebGpuAgricultureVfx({scene,state,residency:{get:()=>floor,getVisible:()=>floor,surface:()=>0},includeCombat:true,confirmedClock:clock,remoteGpu:true,renderer,onError:error=>errors.push(error),onWorkCheckpointReady:()=>wakes++});
 try{await vfx.prepareAssets();vfx.sync();fail=true;vfx.prepare(camera);const pending=vfx.prepareHistoricalMotion(preview,{valid:()=>true});assert.equal(pending.preparationPending,true);const before=wakes;await turn();assert.ok(wakes>before);assert.equal(errors.length,1);const fallback=vfx.prepareHistoricalMotion(preview,{valid:()=>true});assert.notEqual(fallback.preparationPending,true);assert.equal(fallback.remoteAutonomous,false);}finally{vfx.dispose();clock.dispose();restore();}
});

test('only combat using camera-aware sprite and geometry graphs follows Draw',async()=>{
 const restore=assets();
 try{for(const remoteGpu of [false,true]){
  const {state}=fixture(),scene=new THREE.Scene(),floor={},camera=new THREE.PerspectiveCamera(),clock=createConfirmedPresentationClock(1);
  const vfx=createWebGpuAgricultureVfx({scene,state,residency:{get:()=>floor,getVisible:()=>floor,surface:()=>0},includeCombat:true,confirmedClock:clock,remoteGpu});
  try {
   await vfx.prepareAssets();vfx.sync();vfx.prepare(camera);
   assert.ok(vfx.status().active.some(e=>e.family==='combat'&&e.visible));
   assert.equal(vfx.status().cameraAutonomous,remoteGpu);
   if(remoteGpu){
    const graphs=[];scene.traverse(o=>{if(o._wgCombatSamples)graphs.push(o)});
    assert.equal(graphs.length,2);
    for(const o of graphs){
     const tex=o._wgCombatSamples;o._wgCombatSamples=null;
     assert.equal(vfx.status().cameraAutonomous,false);
     o._wgCombatSamples=tex;
     assert.equal(vfx.status().cameraAutonomous,true);
    }
   }
  }finally{vfx.dispose();clock.dispose();}
 }}finally{restore()}
});
