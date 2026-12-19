import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Color,Mesh,BoxGeometry,MeshBasicMaterial} from 'three';
import {createWebGpuNativeSky} from '../src/rendering/webgpu-native-sky.js';
import {createWebGpuPipelineAdmission} from '../src/rendering/webgpu-pipeline-admission.js';
import Background from '../node_modules/three/src/renderers/common/Background.js';
import {uniform} from 'three/tsl';
const catalogue={panoramas:[{url:'/assets/day.hdr'},{url:'/assets/night.hdr'}]};
test('Three r180 reuses the real scene background mesh after the color fallback',()=>{
 const scene=new Scene(),candidate=uniform(1),draws=[],renderer={_clearColor:{r:0,g:0,b:0,a:1},backend:{isWebGPUBackend:true},xr:{getEnvironmentBlendMode:()=>null},autoClear:false},background=new Background(renderer,{getBackgroundNode:current=>current.backgroundNode}),context={clearColorValue:{}};scene.background=new Color('red');
 const renderList={unshift(mesh){draws.push(mesh);}};scene.backgroundNode=candidate;background.update(scene,renderList,context);const prepared=draws[0],version=prepared.material.version;scene.backgroundNode=null;background.update(scene,renderList,context);assert.equal(draws.length,1);scene.backgroundNode=candidate;background.update(scene,renderList,context);assert.equal(draws[1],prepared);assert.equal(prepared.material.version,version);candidate.dispose();
});
test('sky publishes its prepared real scene background only after admission',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),fallback=new Color('red'),mesh=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),turn=()=>new Promise(resolve=>setImmediate(resolve));scene.background=fallback;scene.add(mesh);let finish,compiled;
 const renderer={backend:{isWebGPUBackend:true},compileAsync(actual){compiled=actual;assert.equal(actual.name,'panorama-sky');assert.equal(actual.parent,null);assert.equal(mesh.layers.mask,1);return new Promise(resolve=>{finish=resolve;});}},admission=createWebGpuPipelineAdmission({renderer,scene,camera}),fetchImpl=async url=>url.includes('skies.json')?{ok:true,json:async()=>catalogue}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)},prepare=async()=>({image:{width:1,height:1,pixels:new Uint8Array(4)}}),sky=createWebGpuNativeSky({scene,pipelineAdmission:admission,fetchImpl,prepare});
 try{for(let i=0;i<10&&!finish;i++)await turn();assert.ok(finish);assert.equal(scene.backgroundNode??null,null);assert.equal(scene.background,fallback);assert.equal(mesh.layers.mask,1);assert.equal(sky.status().ready,false);finish();assert.equal(await sky.ready,true);assert.equal(scene.getObjectByName('panorama-sky'),compiled);sky.dispose();assert.equal(compiled.parent,null);assert.equal(scene.backgroundNode??null,null);assert.equal(scene.background,fallback);}finally{sky.dispose();admission.dispose();mesh.geometry.dispose();mesh.material.dispose();}
});
test('closing sky during background compilation retains textures until the compile settles',async()=>{
 const registry=createWebGpuResourceRegistry(),scene=new Scene(),camera=new PerspectiveCamera(),textures=new Set(),turn=()=>new Promise(resolve=>setImmediate(resolve));scene.background=new Color('red');let finish,disposed=0;
 const renderer={backend:{isWebGPUBackend:true},compileAsync(actual){actual.material.fragmentNode.traverse(node=>{if(node.isTextureNode&&node.value?.isTexture)textures.add(node.value);});for(const texture of textures)texture.addEventListener('dispose',()=>disposed++);return new Promise(resolve=>{finish=resolve;});}},admission=createWebGpuPipelineAdmission({renderer,scene,camera}),fetchImpl=async url=>url.includes('skies.json')?{ok:true,json:async()=>catalogue}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)},prepare=async()=>({image:{width:1,height:1,pixels:new Uint8Array(4)}}),sky=createWebGpuNativeSky({scene,pipelineAdmission:admission,resourceRegistry:registry,fetchImpl,prepare});
 try{for(let i=0;i<10&&!finish;i++)await turn();assert.ok(finish);assert.equal(textures.size,2);assert.equal(registry.status().owned.filter(item=>item.namespace==='sky-texture').length,2);registry.dispose();sky.dispose();assert.equal(registry.status().owned.length,2);assert.equal(await sky.ready,false);assert.equal(disposed,0);assert.equal(scene.backgroundNode??null,null);finish();await turn();assert.equal(disposed,2);assert.equal(registry.status().owned.length,0);}finally{sky.dispose();admission.dispose();registry.dispose();}
});
test('confirmed time drives sky phase and disposal restores the previous background',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(42,1,.1,500),fetchImpl=async url=>url.includes('skies.json')?{ok:true,json:async()=>catalogue}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)},prepare=async()=>({image:{width:2,height:2,pixels:new Uint8Array(16).fill(128)}}),sky=createWebGpuNativeSky({scene,fetchImpl,prepare});assert.equal(await sky.ready,true);assert.ok(scene.getObjectByName('panorama-sky'));sky.update(camera,{day:1,time:0,elapsed:999});assert.equal(sky.status().night,0);sky.update(camera,{day:1,time:400,elapsed:1000});assert.equal(sky.status().night,1);sky.update(camera,{day:1,time:400,elapsed:2000});assert.equal(sky.status().night,1);sky.dispose();assert.equal(scene.backgroundNode??null,null);assert.equal(sky.status().closed,true);
});
test('cancels sky fetch without reporting an error or installing a background',async()=>{
 const scene=new Scene();let reported=false,signal;const fetchImpl=(_,{signal:s})=>{signal=s;return new Promise((resolve,reject)=>s.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));},sky=createWebGpuNativeSky({scene,fetchImpl,onEnvironment:()=>assert.fail('Environment was cancelled'),onError:()=>{reported=true;}});sky.dispose();assert.equal(await sky.ready,false);assert.equal(await sky.environmentReady,false);assert.equal(signal.aborted,true);assert.equal(reported,false);assert.equal(scene.backgroundNode??null,null);
});
test('failed panorama preparation cancels its peer and never publishes a background',async()=>{
 const scene=new Scene();let reported,peerSignal;const fetchImpl=async url=>url.includes('skies.json')?{ok:true,json:async()=>catalogue}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)},prepare=async(_bytes,index,{signal})=>{if(index===0)throw Error('invalid panorama');peerSignal=signal;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));},sky=createWebGpuNativeSky({scene,fetchImpl,prepare,onError:error=>{reported=error;}});assert.equal(await sky.ready,false);assert.match(reported.message,/invalid panorama/);assert.equal(peerSignal.aborted,true);assert.equal(scene.backgroundNode??null,null);sky.dispose();
});

test('sky forwards prepared reflection pixels without delaying background publication',async()=>{
 const scene=new Scene(),catalogue={panoramas:[{url:'/assets/day.hdr'},{url:'/assets/night.hdr'}]},calls=[],fetchImpl=async url=>url.includes('skies.json')?{ok:true,json:async()=>catalogue}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)},prepare=async(_data,index,options)=>{assert.equal(options.waterSlope,true);return {image:{width:1,height:1,pixels:new Uint8Array(4)},environment:{width:1,height:1,pixels:new Uint8Array([index,0,0,255])},...(index===0?{waterSlope:{width:1,height:1,pixels:new Uint8Array([128,128])}}:{})};};let finish;const sky=createWebGpuNativeSky({scene,fetchImpl,prepare,onEnvironment:(values,slope)=>{calls.push(values);assert.deepEqual(Array.from(slope.pixels),[128,128]);return new Promise(resolve=>finish=resolve);}});
 try{
  const pending=Symbol('pending');
  assert.equal(await sky.ready,true);
  assert.equal(await Promise.race([sky.environmentReady,Promise.resolve(pending)]),pending);
  assert.equal(calls.length,1);assert.deepEqual(calls[0].map(value=>value.pixels[0]),[0,1]);assert.ok(scene.getObjectByName('panorama-sky'));
  finish();assert.equal(await sky.environmentReady,true);
 }finally{sky.dispose();}
});
