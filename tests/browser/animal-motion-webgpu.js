import * as T from 'three/webgpu';
import {vec3} from 'three/tsl';
import {createSimulationAuthorityClient} from '../../src/simulation/simulation-authority-client.js';
import {savedNativeAuthorityOptions} from '../../src/simulation/native-authority-checkpoint.js';
import {createAnimalMotionView} from '../../src/rendering/animal-motion-view.js';
import {createAnimalProgramMotion} from '../../src/rendering/animal-program-motion.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createWebGpuTerrainResidency} from '../../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../../src/rendering/confirmed-terrain-support.js';
import url from '../../src/world/wild-engine/spatial-savanna.wasm?url';

// Sample two animation phases on the device while the simulation receives no
// further commands. The renderer is deliberately created after the advance.
export async function auditMotion(snapshot){
 const options=savedNativeAuthorityOptions(snapshot);
 const client=createSimulationAuthorityClient({...options,session:'motion',snapshot,presentation:'none',dynamicPhysics:true});
 const submit=command=>client.submit(command).result;
 const step={kind:'advance',seconds:.1,steps:5,nightFastForward:false};
 await client.ready;
 await submit({kind:'snapshot'});
 const result=await submit(step);
 const {port1,port2}=new MessageChannel();
 client.observeAnimalMotion(port1);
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
 const renderer=new T.WebGPURenderer({canvas:new OffscreenCanvas(8,8),antialias:false});
 await renderer.init();
 if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
 const device=renderer.backend.device;
 const errors=[];
 device.addEventListener('uncapturederror',e=>errors.push(e.error.message));
 const target=new T.RenderTarget(8,8,{type:T.FloatType,depthBuffer:false});
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
 camera.position.z=2;
 const mat=new T.MeshBasicNodeMaterial(),quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);
 scene.add(quad);
 let packet;
 port2.addEventListener('message',({data})=>{packet=data;});
 const view=createAnimalMotionView(port2,{onError:error=>errors.push(String(error)),prepare(program){
  const support=terrain.prepareAnimalCrop(program,{terrainManifest:manifest});
  if(!support?.valid())throw Error('Unconfirmed terrain');
  const gpu=createAnimalProgramMotion(program.reference,support);
  return {...gpu,valid:support.valid,dispose:()=>gpu.motion.dispose()};
 }});
 try{
  for(let i=0;i<500&&!packet&&!errors.length;i++)await new Promise(r=>setTimeout(r,10));
  if(errors.length||packet?.elapsed!==result.elapsed)throw Error('Late subscription failed '+errors);
  const id=kind=>packet.actors.find(a=>a.program?.reference.kind===kind).id;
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

self.onmessage=async({data})=>{
 try{postMessage({result:await auditMotion(data)});}
 catch(error){postMessage({error:error.stack||String(error)});}
};
