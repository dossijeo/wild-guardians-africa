import * as T from 'three/webgpu';
import {createGateCurve} from '../../src/rendering/native-gate-gpu-binding.js';
import {createNativeGpuMotion} from '../../src/rendering/native-gpu-motion.js';
import {sampleNativeGateOpening} from '../../src/world/native-gate-presentation.js';
import {vec3} from 'three/tsl';
import {createSimulationAuthorityClient} from '../../src/simulation/simulation-authority-client.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {createSceneMotionView} from '../../src/rendering/scene-motion-view.js';
import {createAnimalProgramMotion} from '../../src/rendering/animal-program-motion.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createWebGpuTerrainResidency} from '../../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../../src/rendering/confirmed-terrain-support.js';
import url from '../../src/world/wild-engine/spatial-savanna.wasm?url';

// Sample two animation phases on the device while the simulation receives no
// further commands. The renderer is deliberately created after the advance.
export async function auditMotion(snapshot,rig=false,port){
 const options=savedNativeAuthorityOptions(snapshot);
 const client=createSimulationAuthorityClient({...options,session:'motion',snapshot,presentation:'none',dynamicPhysics:true});
 const submit=command=>client.submit(command).result;
 const step={kind:'advance',seconds:.1,steps:5,nightFastForward:false};
 await client.ready;
 await submit({kind:'snapshot'});
 const workerRoute=rig==='worker';
 const result=await submit(workerRoute?{...step,steps:1}:step);
 const {port1,port2}=new MessageChannel();
 client.observeSceneMotion(port1,{workers:workerRoute});
 const wasm=await WebAssembly.compile(await (await fetch(url)).arrayBuffer());
 const world=createSpatialGameSession(wasm,JSON.parse(snapshot),{loaded:()=>new Map(),onData(){}});
 const ground=new T.Scene(),material=new T.MeshBasicMaterial({side:T.DoubleSide});
 const residency=createWebGpuTerrainResidency({scene:ground,material,waterMaterial:material});
 const manifest={epoch:'native',chunks:[]};
 for(const key of options.chunkKeys){
  const [cx,cz]=key.split(',').map(Number);
  if(world.core.selectChunk(cx,cz)<0)world.core.addChunk(cx,cz);
  residency.replace(world.core.chunkPayload(),1,manifest.epoch);
  manifest.chunks.push({cx,cz,revision:1});
 }
 const terrain=createConfirmedTerrainSupport({residency});
 const errors=[];
 const remote=port?await openDraw(port,errors):null;
 const renderer=new T.WebGPURenderer({canvas:new OffscreenCanvas(256,256),antialias:false,
    ...(remote?{device:remote.device,context:remote.context}:{})});
 await renderer.init();
 if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
 const device=renderer.backend.device;
 const hooks=[];
 if(remote){
  renderer.setSize(256,256,false);
  renderer.outputColorSpace=T.LinearSRGBColorSpace;
  const {installRemoteClockBindings}=await import('../../src/rendering/remote-clock-bindings.js');
  const {installRemoteTexturePreparation}=await import('../../src/rendering/remote-texture-preparation.js');
  const {installWebGpuTextureBindingInitialization}=await import('../../src/rendering/webgpu-texture-binding-initialization.js');
  hooks.push(installRemoteTexturePreparation(renderer,remote),installWebGpuTextureBindingInitialization(renderer),
   installRemoteClockBindings(renderer,remote));
 }else device.addEventListener('uncapturederror',e=>errors.push(e.error.message));
 if(rig&&!workerRoute){
  try{return await auditRig({remote,cold:rig==='cold'||!!remote,ground,world,submit,step,renderer,terrain,manifest,residency,errors,snapshot,port2});}
  finally{client.dispose();terrain.dispose();residency.dispose();material.dispose();world.dispose();for(const hook of hooks)hook.dispose();renderer.dispose();remote?.dispose();}
 }
 const target=new T.RenderTarget(8,8,{type:T.FloatType,depthBuffer:false});
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
 camera.position.z=2;
 const mat=new T.MeshBasicNodeMaterial(),quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);
 scene.add(quad);
 let packet;
 port2.addEventListener('message',({data})=>{packet=data;});
 const view=createSceneMotionView(port2,{onError:error=>errors.push(String(error)),prepare(program){
  if(workerRoute){
   const support=terrain.prepareNativeRoute(program.route,{terrainManifest:manifest});
   if(!support?.valid())throw Error('Missing corridor');
   const motion=createNativeGpuMotion({actorId:'worker-'+program.reference.actorId,support,observed:true});
   return {motion,valid:support.valid,dispose:()=>motion.dispose()};
  }
  const support=terrain.prepareAnimalCrop(program,{terrainManifest:manifest});
  if(!support?.valid())throw Error('Unconfirmed terrain');
  const gpu=createAnimalProgramMotion(program.reference,support);
  return {...gpu,valid:support.valid,dispose:()=>gpu.motion.dispose()};
 }});
 try{
  for(let i=0;i<500&&!packet&&!errors.length;i++)await new Promise(r=>setTimeout(r,10));
  if(errors.length||packet?.elapsed!==result.elapsed)throw Error('Late subscription failed '+errors);
  const id=kind=>packet.actors.find(a=>a.program?.reference.kind===kind).id;
  if(workerRoute){
   const worker=id('worker-route'),first=packet;
   const [gate]=first.actors.find(a=>a.id===worker).program.route.gates;
   const {motion}=view.sample(worker,first.anchorMs).resource;
   const {opening}=createGateCurve(gate,motion.timeNode);
   mat.colorNode=vec3(motion.walkPhaseNode,motion.currentSpeedNode,opening);
   renderer.setRenderTarget(target);
   const samples=[];
   for(const ms of [0,200,600,1800,3000]){
    const {age,elapsed}=view.sample(worker,first.anchorMs+ms),pose=motion.sample(elapsed);
    motion.clockNode.value=age;
    const expected=[pose.walkPhase,pose.currentSpeed,sampleNativeGateOpening(gate,elapsed)];
    renderer.render(scene,camera);
    const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,8,8);
    const actual=Array.from(new Float32Array(pixels.buffer,pixels.byteOffset,3));
    if(!actual.every((v,i)=>Math.abs(v-expected[i])<.0001))throw Error(JSON.stringify({expected,actual,errors}));
    samples.push({ms,expected,actual});
   }
   if(packet!==first||samples[0].actual[2]>=samples[1].actual[2]||samples[0].actual[0]===samples.at(-1).actual[0]||errors.length)
    throw Error('Stationary worker, gate or extra publication '+JSON.stringify({samples,errors}));
   const status=view.status();
   view.close();
   const after=await submit({...step,steps:30});
   const state=JSON.parse(after.snapshot),actor=state.workers.find(a=>a.id===worker),last=samples.at(-1).actual;
   if(Math.abs(actor.walkPhase-last[0])>.0001||Math.abs(state.structures.find(s=>s.id===gate.entityId).gateOpen-last[2])>.0001)
    throw Error('Shader differs from worker or gate in Game');
   return {vendor:device.adapterInfo?.vendor,architecture:device.adapterInfo?.architecture,status,worker,gate:gate.entityId,
    fields:['walkPhase','currentSpeed','opening'],samples,elapsed:after.elapsed,errors};
  }
  const route=id(26),strike=id(27);
  const samples=[];
  const walk=view.sample(route,packet.anchorMs).resource;
  const hit=view.sample(strike,packet.anchorMs).resource;
  mat.colorNode=vec3(walk.motion.phaseNode,hit.phaseSource.resolve(),walk.motion.runningNode);
  renderer.setRenderTarget(target);
  for(const ms of [0,100]){
   const at=packet.anchorMs+ms;
   const move=view.sample(route,at),attack=view.sample(strike,at);
   walk.clockNode.value=move.age;
   hit.clockNode.value=attack.age;
   const expected=[walk.phaseSource.sampleForClip(walk.phaseSource.sampleClip()),attack.clipAge,Number(walk.phaseSource.sampleClip()==='Running')];
   renderer.render(scene,camera);
   const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,8,8);
   const actual=Array.from(new Float32Array(pixels.buffer,pixels.byteOffset,3));
   if(!actual.every((v,i)=>Math.abs(v-expected[i])<.0001))throw Error(JSON.stringify({expected,actual,errors}));
   samples.push({ms,expected,actual});
  }
  if([0,1].some(i=>samples[0].actual[i]===samples[1].actual[i]))throw Error('Frozen program');
  if(errors.length)throw Error(errors.join(', '));
  const status=view.status();
  view.close();
  const events=[];
  for(let i=0;i<120&&!events.some(e=>e.type==='RaidEnded');i++)
   events.push(...(await submit({...step,steps:8})).events);
  const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
  if(hits!==8||events.filter(e=>e.type==='RaidEnded').length!==1)throw Error('Incomplete raid');
  return {vendor:device.adapterInfo?.vendor,architecture:device.adapterInfo?.architecture,status,route,strike,samples,hits,errors};
 }finally{
  view.close();client.dispose();quad.geometry.dispose();mat.dispose();target.dispose();renderer.dispose();
  terrain.dispose();residency.dispose();material.dispose();world.dispose();
 }
}

async function auditRig({remote,cold,ground,world,submit,step,renderer,terrain,manifest,residency,errors,snapshot,port2}){
 const [{createWebGpuAnimalRoster},{createWebGpuAnimalBank},{createWebGpuPipelineAdmission},banks,{createWebGpuBeastStyle}]=await Promise.all([
  import('../../src/rendering/webgpu-animal-roster.js'),import('../../src/rendering/webgpu-animal-bank.js'),
  import('../../src/rendering/webgpu-pipeline-admission.js'),import('../../src/rendering/baked-walk-catalog.js'),import('../../src/rendering/webgpu-beast-toon.js')]);
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,2,-2,.05,30);
 const sun=new T.DirectionalLight(0xfff0cc,1.3);
 sun.position.set(6,9,3);
 scene.add(sun,new T.HemisphereLight(0xe4f6ff,0xd4be9e,1.5));
 const target=new T.RenderTarget(256,256);
 renderer.setClearColor(0,0);
 if(!remote)renderer.setRenderTarget(target);
 const state=JSON.parse(snapshot);
 const style=createWebGpuBeastStyle({renderer,light:sun});
 style.update(state);
 const fail=e=>errors.push(String(e?.stack??e));
 const packages=Object.fromEntries(state.raid.animals.map(a=>[a.species,'/content/character-preview/'+a.species+'/package.json']));
 const assets=createWebGpuAnimalBank({renderer,packages,materialStyle:style,onTextureError:fail});
 const admission=createWebGpuPipelineAdmission({scene,camera,renderer,onFatal:fail});
 const bank=banks.createBakedWalkBank({renderer,privateUpload:true});
 const animalRunBank=banks.createBakedWalkBank({renderer,load:banks.loadBakedAnimalRunAsset,privateUpload:true});
 const animalAttackBank=banks.createBakedAnimalAttackBank({renderer});
 const packets=[];
 port2.addEventListener('message',({data})=>packets.push(data));
 let release,loads=0;
 const stalled=new Promise(resolve=>{release=resolve;});
 const roster=createWebGpuAnimalRoster({scene,residency,state,renderer,pipelineAdmission:admission,
  assetBank:{...assets,async acquire(species){loads++;await stalled;return assets.acquire(species);}},
  bakedWalkBank:bank,bakedRunBank:animalRunBank,bakedAttackBank:animalAttackBank,onError:fail,onBakedWalkError:(_,e)=>fail(e),
  motionFeed:{port:port2,prepareTerrain:p=>terrain.prepareAnimalCrop(p,{terrainManifest:manifest})}});
 async function until(fn){
  for(let i=0;i<3500;i++){
   if(errors.length)throw Error(errors.join(', '));
   if(fn())return;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error('No observed rig '+JSON.stringify({loads,status:roster.status(),packets:packets.length}));
 }
 try{
  await until(()=>loads>0);
  const a=packets[0];
  const route=a.actors.find(p=>p.program?.reference.kind===26);
  const strike=a.actors.find(p=>p.program?.reference.kind===27);
  const moved=await submit({...step,steps:1});
  if(!(moved.elapsed>a.elapsed)||roster.status().ready!==0)throw Error('Slow rig held the clock');
  const pause=await submit({kind:'pause',reason:'menu'});
  await until(()=>packets.at(-1)?.sequence===pause.sequence);
  let groundPixels=null;
  if(!cold){
   // The world renders while actors are still unavailable.
   camera.position.set(route.x,15,route.z+2);
   camera.lookAt(route.x,0,route.z);
   renderer.render(ground,camera);
   const base=await renderer.readRenderTargetPixelsAsync(target,0,0,256,256);
   groundPixels=base.reduce((n,v,i)=>n+Number(i%4===3&&v>127),0);
   if(!groundPixels||roster.status().ready!==0)throw Error('World did not render independently');
  }
  release();
  await until(()=>a.actors.every(row=>!row.ticket||roster.observedMotion(row.id)));
  if(remote)return await remoteRig({remote,roster,scene,camera,renderer,submit,step,route,strike,packets,until,errors});
  const paused=packets.at(-1);
  const actorIds=[route.id,strike.id];
  const frames=[];
  async function draw(id,at){
   const actor=roster.get(id);
   roster.tick(at-performance.timeOrigin);
   const p=actor.root.position;
   camera.position.set(p.x+5,p.y+2,p.z+5);
   camera.lookAt(p.x,p.y+.6,p.z);
   camera.updateMatrixWorld(true);
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
   const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,256,256);
   const coverage=pixels.reduce((n,v,i)=>n+Number(i%4===3&&v>127),0);
   if(coverage<100||!actor.root.visible)throw Error('Empty frame '+id+' '+coverage);
   const undo=actor.preparePick(),ray=new T.Raycaster();
   let picked=0,overlap=0;
   try{
    const meshes=[];
    actor.root.traverseVisible(node=>{if(node.isMesh)meshes.push(node);});
    for(let y=8;y<256;y+=16)for(let x=8;x<256;x+=16){
     ray.setFromCamera(new T.Vector2((x+.5)/128-1,1-(y+.5)/128),camera);
     if(ray.intersectObjects(meshes,false).length){picked++;if(pixels[(y*256+x)*4+3]>127)overlap++;}
    }
   }finally{undo();}
   if(!picked||overlap<picked*.95)throw Error('Pick mismatch '+JSON.stringify({id,picked,overlap,coverage}));
   return {pixels,coverage,picked,overlap};
  }
  const original=roster.get(strike.id).root;
  if(cold&&renderer.info.calls!==0)throw Error('Renderer was not cold');
  const pausedFrames=[];
  for(const id of actorIds)pausedFrames.push(await draw(id,paused.anchorMs));
  const resumed=await submit({kind:'resume',reason:'menu'});
  await until(()=>packets.at(-1)?.sequence===resumed.sequence);
  const anchor=packets.at(-1).anchorMs;
  for(const [i,id] of actorIds.entries()){
   const first=await draw(id,anchor);
   const second=await draw(id,anchor+100);
   const delta=(x,y)=>x.pixels.reduce((n,v,j)=>n+Number(j%4===3&&Math.abs(v-y.pixels[j])>64),0);
   const still=delta(first,pausedFrames[i]),moving=delta(first,second);
   if(still>8||moving<10)throw Error('Invalid silhouette '+JSON.stringify({id,still,moving}));
   frames.push({id,kind:roster.observedMotion(id).kind,species:a.actors.find(p=>p.id===id).species,coverage:first.coverage,still,moving,picks:[first.picked,first.overlap,second.picked,second.overlap]});
  }
  // Replace only the render mesh, without advancing or resending the program.
  const mesh=manifest.chunks.find(c=>c.cx===Math.floor((route.x+24)/48)&&c.cz===Math.floor((route.z+24)/48));
  world.core.selectChunk(mesh.cx,mesh.cz);
  residency.replace(world.core.chunkPayload(),++mesh.revision,manifest.epoch);
  const old=roster.get(route.id).root,received=packets.length;
  roster.tick(anchor-performance.timeOrigin);
  if(roster.observedMotion(route.id))throw Error('Stale ground retained');
  await until(()=>roster.observedMotion(route.id)?.worldBoundary.ticket===route.ticket);
  if(roster.get(route.id).root!==old||packets.length!==received)throw Error('Ground replacement required a new rig or packet');
  const rebound=await draw(route.id,anchor);
  if(rebound.coverage!==frames[0].coverage)throw Error('Pose lost on equivalent terrain');
  const events=[];
  for(let i=0;i<12&&!events.some(e=>e.type==='AnimalLogicalHit');i++)events.push(...(await submit(step)).events);
  await until(()=>!roster.observedMotion(strike.id)||roster.observedMotion(strike.id).worldBoundary.ticket!==strike.ticket);
  const stopped=await submit({kind:'pause',reason:'menu'});
  await until(()=>packets.at(-1)?.sequence===stopped.sequence);
  const next=packets.at(-1).actors.find(p=>p.id===strike.id);
  if(!next?.ticket||next.ticket===strike.ticket)throw Error('No successor '+JSON.stringify(next));
  await until(()=>roster.observedMotion(next.id)?.worldBoundary.ticket===next.ticket);
  if(roster.get(next.id).root!==original||next.bodyId!==strike.bodyId)throw Error('Lost original rig');
  const successorFrame=await draw(next.id,packets.at(-1).anchorMs);
  const successor={id:next.id,previous:strike.ticket,current:next.ticket,kind:roster.observedMotion(next.id).kind,
   body:next.bodyId,picked:successorFrame.picked,overlap:successorFrame.overlap,coverage:successorFrame.coverage};
  await submit({kind:'resume',reason:'menu'});
  for(let i=0;i<120&&!events.some(e=>e.type==='RaidEnded');i++)events.push(...(await submit({...step,steps:8})).events);
  await until(()=>roster.status().count===0);
  const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
  if(loads!==a.actors.length||hits!==8||events.filter(e=>e.type==='RaidEnded').length!==1)throw Error('Incomplete raid or duplicate rig');
  await renderer.backend.device.queue.onSubmittedWorkDone();
  if(errors.length)throw Error(errors.join(', '));
  return {vendor:renderer.backend.device.adapterInfo?.vendor,loads,groundPixels,frames,rebound:rebound.coverage,successor,hits,packets:packets.length,elapsedAtLoad:paused.elapsed,errors};
 }finally{
  release();roster.dispose();banks.closeBakedWalkResources({bank,animalRunBank,animalAttackBank,admission});
  style.dispose();target.dispose();
 }
}

let capture;
self.onmessage=async({data})=>{
 if(data.pixels){capture(data.pixels);return;}
 try{postMessage({result:await auditMotion(data.snapshot,data.rig,data.port)});}
 catch(error){postMessage({error:error.stack||String(error)});}
};

// Real Draw worker, normal RAF. Read the canvas on the page without
// republishing a frame or issuing any simulation commands during replay.
async function openDraw(port,errors){
 const {createRemoteWebGpu}=await import('../../src/rendering/remote-webgpu-client.js');
 return createRemoteWebGpu({port,onError:e=>errors.push(String(e.stack??e))});
}
async function remoteRig({remote,roster,scene,camera,renderer,submit,step,route,strike,packets,until,errors}){
 const screen=()=>new Promise(resolve=>{capture=resolve;postMessage({capture:true});});
 const stats=async()=>{
  const {consumer:c}=await remote.inspectAsync();
  if(c.failed||c.gpuErrors||errors.length)throw Error('Draw failure '+JSON.stringify(errors));
  return {vendor:c.adapterInfo?.vendor,bindings:c.clockBindings,...c.frameTime};
 };
 const frame=async()=>{
  roster.tick(performance.now());
  remote.beginFrame({clock:roster.observedClock()});
  renderer.render(scene,camera);
  await remote.endFrame();
 };
 const change=async kind=>{
  const result=await submit({kind,reason:'menu'});
  await until(()=>packets.at(-1)?.sequence===result.sequence);
  return result.elapsed;
 };
 // Progressive textures can refine color between submissions. Compare
 // the silhouette for the pose, and all channels for a paused replay.
 const diff=(a,b)=>a.reduce((n,x,i)=>n+Number(Math.abs(x-b[i])>32),0);
 const samples=[];
 for(const actor of [route,strike]){
  const p=roster.get(actor.id).root.position;
  camera.position.set(p.x+5,p.y+2,p.z+5);
  camera.lookAt(p.x,p.y+.6,p.z);
  camera.updateMatrixWorld(true);
  await frame();
  const base=await screen();
  await change('resume');
  const sent=packets.length;
  await frame();
  const running=await screen(),before=await stats();
  await new Promise(resolve=>setTimeout(resolve,135));
  const moving=await screen();
  const after=await stats();
  if(packets.length!==sent||before.generation!==after.generation||after.revision<=before.revision||
     after.elapsed<=before.elapsed||after.bindings<2)throw Error('Missing autonomous replay '+JSON.stringify({before,after}));
  const at=await change('pause');
  await frame();
  const back=await screen(),paused=await stats();
  const still=await screen();
  const silhouette=(a,b)=>a.reduce((n,x,i)=>n+Number(i%4===3&&Math.abs(x-b[i])>32),0);
  const sample={id:actor.id,coverage:base.reduce((n,x,i)=>n+Number(i%4===3&&x>127),0),movingAlpha:silhouette(running,moving),restoredAlpha:silhouette(base,back),before,after,paused,changed:diff(running,moving),colorDeltaAfterPause:diff(base,back),held:diff(back,still)};
  if(paused.elapsed!==at||at>=after.elapsed||sample.coverage<50||sample.coverage===65536||sample.movingAlpha<10||sample.restoredAlpha>8||sample.held>16)
   throw Error('Invalid visual correction '+JSON.stringify(sample));
  samples.push(sample);
 }
 const count=packets.length;
 roster.dispose();
 await submit({kind:'resume',reason:'menu'});
 const events=[];
 for(let i=0;i<120&&!events.some(e=>e.type==='RaidEnded');i++)events.push(...(await submit({...step,steps:8})).events);
 const hits=events.filter(e=>e.type==='AnimalLogicalHit').length;
 if(hits!==8||events.filter(e=>e.type==='RaidEnded').length!==1||errors.length)throw Error('Raid did not finish cleanly '+JSON.stringify(errors));
 return {samples,hits,count,errors};
}
