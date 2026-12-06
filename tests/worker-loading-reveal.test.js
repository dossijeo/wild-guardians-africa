import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {playWorkerLoadingReveal,runPausedWorkerLoadingReveal} from '../src/app/worker-loading-reveal.js';
import {createConfirmedCameraTerrain} from '../src/app/confirmed-camera-terrain.js';
import {createWebGpuAutoRecovery} from '../src/app/webgpu-auto-recovery.js';

function fixture(){const camera=new PerspectiveCamera(),controls={target:new Vector3(0,0,0),enabled:true};camera.position.set(4,7,12);camera.lookAt(controls.target);let time=0,ready=false,draws=0;const events=[],client={status:()=>({phase:'running',backend:'WebGPU'}),hasCurrentFrame:()=>ready},view={client,sync(){events.push(['sync',controls.target.clone()]);ready=false;}},world={camera,controls,webGpuWorld:view,cinematic:false,disposed:false};return {world,events,nextFrame:async()=>{time+=100;draws++;ready=true;return time;},get draws(){return draws;}};}

test('Worker reveal waits for sky frame before removing overlay and restores the exact camera',async()=>{const f=fixture(),eye=f.world.camera.position.clone(),target=f.world.controls.target.clone();let skyAt=0;await playWorkerLoadingReveal({world:f.world,nextFrame:f.nextFrame,hidden:()=>false,sceneReady:()=>f.draws>=5,onSky:()=>{skyAt=f.draws;assert.ok(f.world.controls.target.y>eye.y);assert.equal(f.world.controls.enabled,false);},reducedMotion:true});assert.ok(skyAt>=3);assert.ok(f.draws>=8);assert.deepEqual(f.world.camera.position.toArray(),eye.toArray());assert.deepEqual(f.world.controls.target.toArray(),target.toArray());assert.equal(f.world.controls.enabled,true);assert.equal(f.world.cinematic,false);});

test('reveal cancellation restores camera without exposing the loading screen',async()=>{const f=fixture(),target=f.world.controls.target.clone(),abort=new AbortController();let sky=false;const nextFrame=async()=>{abort.abort();return 100;};await assert.rejects(playWorkerLoadingReveal({world:f.world,signal:abort.signal,nextFrame,hidden:()=>false,onSky:()=>{sky=true;}}),{name:'AbortError'});assert.equal(sky,false);assert.deepEqual(f.world.controls.target.toArray(),target.toArray());assert.equal(f.world.controls.enabled,true);});

test('reveal fails safely when Worker terrain never becomes available',async()=>{const f=fixture();let sky=false;await assert.rejects(playWorkerLoadingReveal({world:f.world,nextFrame:f.nextFrame,hidden:()=>false,sceneReady:()=>false,timeoutMs:200,onSky:()=>{sky=true;}}),/terrain/);assert.equal(sky,true);assert.equal(f.world.controls.enabled,true);assert.equal(f.world.cinematic,false);});

test('reveal resumes its own pause after success or failure',async()=>{for(const failing of [false,true]){const commands=[],runtime={async submit(command){commands.push(command);return {};}};const run=runPausedWorkerLoadingReveal({runtime,isCurrent:()=>true,play:async()=>{if(failing)throw Error('render failed');}});if(failing)await assert.rejects(run,/render failed/);else await run;assert.deepEqual(commands,[{kind:'pause',reason:'loading-reveal'},{kind:'resume',reason:'loading-reveal'}]);}});
test('loading arms the Worker clock only after the reveal and its confirmed resume',async()=>{
 for(const failure of [null,'reveal failed','resume rejected','world replaced']){
  let current=true;
  const calls=[];
  const runtime={
   async submit({kind,reason}){
    calls.push(kind);
    assert.equal(reason,'loading-reveal');
    if(kind==='resume'){
     if(failure==='resume rejected')return {rejection:failure};
     if(failure==='world replaced')current=false;
    }
    return {};
   },
   async activateClock(){calls.push('activate');},
  };
  const run=runPausedWorkerLoadingReveal({runtime,isCurrent:()=>current,activateClock:true,async play(){
   calls.push('reveal');
   if(failure==='reveal failed')throw Error(failure);
  }});
  if(failure==='world replaced')await assert.rejects(run,{name:'AbortError'});
  else if(failure)await assert.rejects(run,{message:failure});
  else await run;
  assert.deepEqual(calls,failure?['pause','reveal','resume']:['pause','reveal','resume','activate']);
 }
});
test('reveal cannot resume or render a replaced world after the pause receipt arrives',async()=>{let finish,current=true,played=false;const commands=[],runtime={submit(command){commands.push(command);return new Promise(resolve=>{finish=resolve;});}};const pending=runPausedWorkerLoadingReveal({runtime,isCurrent:()=>current,play:()=>{played=true;}});current=false;finish({});await assert.rejects(pending,{name:'AbortError'});assert.equal(played,false);assert.equal(commands.length,1);});
test('a rejected authority pause cannot begin the reveal',async()=>{let played=false;const commands=[],runtime={async submit(command){commands.push(command);return {rejection:'pause denied'};}};await assert.rejects(runPausedWorkerLoadingReveal({runtime,isCurrent:()=>true,play:()=>{played=true;}}),/pause denied/);assert.equal(played,false);assert.equal(commands.length,1);});
test('reveal preserves existing independent simulation pauses',async()=>{const reasons=new Set(['hidden','menu']),runtime={async submit(command){if(command.kind==='pause')reasons.add(command.reason);else reasons.delete(command.reason);return {};}};await runPausedWorkerLoadingReveal({runtime,isCurrent:()=>true,play:async()=>assert.deepEqual([...reasons],['hidden','menu','loading-reveal'])});assert.deepEqual([...reasons],['hidden','menu']);});
test('a paused reveal waits until the published terrain sequence is confirmed',async()=>{const f=fixture(),terrain=createConfirmedCameraTerrain(),commands=[],runtime={async submit(command){commands.push(command.kind);return {};}};let frames=0,sky=false;const next=async()=>{const t=await f.nextFrame();frames++;if(frames===4)terrain.ingest({epoch:'e',sequence:2,revision:1,cx:0,cz:0,heights:new Float32Array(49*49)});if(frames===8)terrain.confirm(2);return t;};try{await runPausedWorkerLoadingReveal({runtime,isCurrent:()=>true,play:()=>playWorkerLoadingReveal({world:f.world,nextFrame:next,hidden:()=>false,reducedMotion:true,onSky:()=>{sky=true;},sceneReady:()=>{try{return Number.isFinite(terrain.surface(0,0));}catch{return false;}}})});assert.equal(sky,true);assert.ok(frames>=8);assert.deepEqual(commands,['pause','resume']);}finally{terrain.dispose();}});

test('resource preparation has a separate deadline from camera acknowledgement',async()=>{
 const f=fixture();await playWorkerLoadingReveal({world:f.world,nextFrame:f.nextFrame,hidden:()=>false,reducedMotion:true,timeoutMs:200,terrainTimeoutMs:2000,sceneReady:()=>f.draws>=12});assert.ok(f.draws>=12);assert.equal(f.world.cinematic,false);
 const stalled=fixture();await assert.rejects(playWorkerLoadingReveal({world:stalled.world,nextFrame:stalled.nextFrame,hidden:()=>false,timeoutMs:200,terrainTimeoutMs:400,sceneReady:()=>false}),/terrain/);assert.equal(stalled.world.controls.enabled,true);
});

test('loading reveal keeps its pause across Draw loss and finishes on the replacement',async()=>{
 const f=fixture(),replacement=fixture(),original=f.world.webGpuWorld,commands=[];
 const eye=f.world.camera.position.toArray(),target=f.world.controls.target.toArray();
 let acknowledge,notifyMark,sky=0;
 const marked=new Promise(resolve=>{notifyMark=resolve;});
 const release=new Promise(resolve=>{acknowledge=resolve;});
 f.world.autoGpuRecovery=createWebGpuAutoRecovery({isCurrent:()=>true,markLost:async()=>{
  notifyMark();await release;
 },recover:async()=>{f.world.webGpuWorld=replacement.world.webGpuWorld;}});
 const runtime={async submit(command){commands.push(command.kind);return {};}};
 const pending=runPausedWorkerLoadingReveal({runtime,isCurrent:()=>true,play:()=>playWorkerLoadingReveal({
  world:f.world,onSky:()=>{sky++;},hidden:()=>false,reducedMotion:true,nextFrame:()=>{
   if(f.world.webGpuWorld===original&&sky){
    f.world.webGpuWorld=null;
    assert.equal(f.world.autoGpuRecovery.trigger(Error('WebGPU device lost: test')),true);
   }
   return f.world.webGpuWorld===original?f.nextFrame():replacement.nextFrame();
  }
 })});
 await marked;
 assert.deepEqual(commands,['pause']);
 acknowledge();
 await pending;
 assert.deepEqual(commands,['pause','resume']);
 assert.equal(sky,1);
 assert.equal(f.world.webGpuWorld,replacement.world.webGpuWorld);
 assert.ok(replacement.draws>=8);
 assert.deepEqual(f.world.camera.position.toArray(),eye);
 assert.deepEqual(f.world.controls.target.toArray(),target);
 assert.equal(f.world.controls.enabled,true);
});

test('loading reveal does not restart after its owner is abandoned during replacement',async()=>{
 const f=fixture(),replacement=fixture(),abort=new AbortController();
 let acknowledge,notifyMark,sky=0;
 const marked=new Promise(resolve=>{notifyMark=resolve;});
 const pending=new Promise(resolve=>{acknowledge=resolve;});
 f.world.autoGpuRecovery=createWebGpuAutoRecovery({isCurrent:()=>!abort.signal.aborted,markLost:async()=>{
  notifyMark();await pending;
 },recover:async()=>{f.world.webGpuWorld=replacement.world.webGpuWorld;}});
 const reveal=playWorkerLoadingReveal({world:f.world,signal:abort.signal,hidden:()=>false,onSky:()=>{sky++;},nextFrame:()=>{
  f.world.webGpuWorld=null;
  assert.equal(f.world.autoGpuRecovery.trigger(Error('WebGPU device lost: test')),true);
  return f.nextFrame();
 }});
 await marked;
 abort.abort();
 acknowledge();
 await assert.rejects(reveal,{name:'AbortError'});
 assert.equal(sky,0);
 assert.equal(replacement.draws,0);
 assert.equal(f.world.controls.enabled,true);
});
