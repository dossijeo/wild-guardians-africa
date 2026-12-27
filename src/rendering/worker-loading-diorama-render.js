import {gardenFirstFrame,gardenFrameRelease} from './worker-loading-frame-release.js';
import {worldSurfaceMap} from './webgpu-world-texture.js';
import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {uniform} from 'three/tsl';
import {assetUrl} from './asset-url.js';
import {createWebGpuCropRoster} from './webgpu-crop-roster.js';
import {createWebGpuNativeSky} from './webgpu-native-sky.js';
import {createWebGpuPipelineAdmission} from './webgpu-pipeline-admission.js';
import {createWebGpuLoadingBackdrop} from './webgpu-loading-backdrop.js';
import {createWebGpuLoadingMist} from './webgpu-loading-mist.js';
import {createWebGpuLoadingSparkles} from './webgpu-loading-sparkles.js';
import {createWebGpuLoadingSoil} from './webgpu-loading-soil.js';
import {encodeLoadingMaterial} from './webgpu-loading-output.js';
import {createWebGpuLoadingFocus} from './webgpu-loading-focus.js';
import {createWebGpuLoadingContact} from './webgpu-loading-contact.js';
import {createWebGpuLoadingDiffuse} from './webgpu-loading-diffuse.js';
import {createWebGpuLoadingLighting} from './webgpu-loading-lighting.js';
import {biomeShadowCutout} from './webgpu-biome-shadow-cutout.js';
import {createWebGpuLoadingToon} from './webgpu-loading-toon.js';
import {createWebGpuWaterEnvironment} from './webgpu-water-environment.js';
import {createGardenSmokeTrace,observeLoadingDeviceLoss} from './worker-loading-device-loss.js';

let renderer,scene,camera,ground,roster,sky,backdrop,mist,sparkles,admission,soil,bitmap,focus,contact,diffuse,lighting,toon,environment,environmentClock,stopLossObserver,closed=false,failed=false,lastSize='',visibleReady=false;
const state={plants:[],elapsed:0,day:1,time:0,biome:'sabana'};
let smokeTrace,releaseFrame,firstFrame;
function error(error){if(!closed&&!failed){failed=true;smokeTrace?.stop();postMessage({kind:'error',message:String(error?.message??error)});}}
const soilAbort=new AbortController();
async function prepareGround(){
 const options={signal:soilAbort.signal};
 if(smokeTrace)smokeTrace.soilPhase='catalogue';
 const response=await fetch(assetUrl('/content/ground-materials.json'),options);
 if(!response.ok)throw Error('Loading soil catalogue unavailable');
 const catalogue=await response.json();
 if(smokeTrace)smokeTrace.soilPhase='texture';
 soil=await worldSurfaceMap(renderer,catalogue.canyons.base,soilAbort.signal,{fetchImpl:fetch});
 if(closed){soil.dispose();soil.image.close?.();return;}
 bitmap=soil.image;
 soil.wrapS=soil.wrapT=THREE.RepeatWrapping;
 soil.flipY=false;
 soil.needsUpdate=true;
 const material=createWebGpuLoadingSoil(soil);
 contact.configure(diffuse.configure(focus.configure(material),{ground:true}));
 encodeLoadingMaterial(material);
 ground=new THREE.Mesh(new THREE.PlaneGeometry(15,15,32,32),material);
 ground.rotation.x=-Math.PI/2;
 ground.position.y=.09;
 ground.receiveShadow=true;
 ground.visible=false;
 ground.updateMatrixWorld(true);
 scene.add(ground);
 if(smokeTrace)smokeTrace.soilPhase='admission';
 await admission.prepareAndPublish(ground,{shadowPass:false},()=>{if(!closed)ground.visible=true;});
 if(smokeTrace)smokeTrace.soilPhase='returned';
}
async function initialize(canvas,desktopSmoke){
 lastSize=canvas.width+':'+canvas.height;
 renderer=new WebGPURenderer({canvas,antialias:false});
 // Match the display-space blend of the raw WebGL sky and mist with the lit layers.
 renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
 await renderer.init();if(closed){renderer.dispose();return;}if(!renderer.backend?.isWebGPUBackend)throw Error('WebGPU loading renderer unavailable');
 if(desktopSmoke===true){
  smokeTrace=createGardenSmokeTrace(renderer.backend.device);
  smokeTrace.firstSize=lastSize;
 }
 releaseFrame=gardenFrameRelease(renderer.backend.device,()=>{
  if(!closed&&!failed)postMessage({kind:'frame'});
 },smokeTrace);
 stopLossObserver=observeLoadingDeviceLoss(renderer.backend.device,{
  isClosed:()=>closed,onError:error,
  diagnostics:smokeTrace?()=>({size:lastSize,visibleReady,progress:{
   ...smokeTrace,lostAt:globalThis.performance&&Math.round(performance.timeOrigin+performance.now()),ground,sky,backdrop,mist,sparkles,roster,plants:state.plants.length,renderer,lighting,admission
  }}):undefined
 });
 scene=new THREE.Scene();scene.background=new THREE.Color('#b8c4bf');camera=new THREE.PerspectiveCamera(40,1,.1,80);lighting=createWebGpuLoadingLighting({scene,renderer,camera,onError:error});lighting.update(state);
 environmentClock=uniform(0);environment=createWebGpuWaterEnvironment({renderer,clockNode:environmentClock,onError:error});focus=createWebGpuLoadingFocus({camera});contact=createWebGpuLoadingContact();diffuse=createWebGpuLoadingDiffuse({camera,visibility:lighting.visibility});toon=createWebGpuLoadingToon({light:lighting.sun,visibility:lighting.visibility,environment});
 admission=createWebGpuPipelineAdmission({renderer,scene,camera,onFatal:error,includeShadowPass:true});environment.setAdmission(admission);sky=createWebGpuNativeSky({scene,pipelineAdmission:admission,onError:error,onEnvironment:images=>environment.install(images)});
 mist=createWebGpuLoadingMist({scene,camera,admission,onError:error});
 sparkles=createWebGpuLoadingSparkles({scene,admission,onError:error});
 backdrop=createWebGpuLoadingBackdrop({scene,camera,renderer,admission,onError:error});
 // Maize is rooted at garden height zero. The visible soil covers its base at y=.09.
 roster=createWebGpuCropRoster({scene,state,sampleGroundHeight:()=>0,renderer,pipelineAdmission:admission,decorateMaterial:material=>{diffuse.configure(focus.configure(material,{base:material.transparent?null:toon.node}));encodeLoadingMaterial(material);if(material.alphaTest>0&&material.map&&!material.alphaMap&&!material.maskNode&&!material.alphaTestNode&&!material.castShadowNode)material.castShadowNode=biomeShadowCutout(material.map).node;},onError:error});
 void roster.prepare().catch(error);
 firstFrame=gardenFirstFrame(renderer.backend.device,prepareGround().catch(error));
 postMessage({kind:'ready'});
}
async function draw(data){
 if(!renderer||closed||failed)return;
 const size=data.width+':'+data.height;
 if(size!==lastSize){
  renderer.setSize(data.width,data.height,false);
  lastSize=size;
  if(smokeTrace)smokeTrace.resized(size);
 }
 camera.aspect=data.width/data.height;camera.fov=data.camera.fov;camera.position.fromArray(data.camera.position);camera.quaternion.fromArray(data.camera.quaternion);camera.updateProjectionMatrix();camera.updateMatrixWorld();state.elapsed=data.elapsed;environmentClock.value=data.elapsed;state.biome=data.biome;state.day=data.day;state.time=data.time;state.plants=data.plants.map(plant=>({...plant,alive:true}));contact.sync(state.plants);focus.update(state);diffuse.update(state);lighting.update(state);toon.update(state);sky.update(camera,state);backdrop.update(state);mist.update(state);sparkles.update(state,data.elapsed,data.reducedMotion===true);roster.sync();
 if(firstFrame){
  // The host coalesces newer input until this frame is acknowledged.
  const reason=await firstFrame;
  firstFrame=null;
  if(closed||failed)return;
  if(smokeTrace)smokeTrace.firstFrame=reason;
 }
 if(smokeTrace)smokeTrace.started++;
 renderer.render(scene,camera);
 // The animation loop may reset these counters before device.lost runs.
 if(smokeTrace?.started===1)smokeTrace.firstDraws=renderer.info?.render?.drawCalls;
 admission.notifyShadowTargets();
 if(!visibleReady&&ground?.visible&&sky.status().ready&&backdrop.status().ready&&mist.status().ready&&sparkles.status().ready&&roster.status().plants>=state.plants.length&&state.plants.length>0){visibleReady=true;postMessage({kind:'visible-ready'});}
 releaseFrame(visibleReady);
}
self.onmessage=({data})=>{if(data?.kind==='initialize'){initialize(data.canvas,data.desktopSmoke).catch(error);return;}if(data?.kind==='frame')Promise.resolve().then(()=>draw(data)).catch(error);else if(data?.kind==='dispose'){closed=true;soilAbort.abort();stopLossObserver?.();smokeTrace?.stop();roster?.dispose();sky?.dispose();environment?.dispose();backdrop?.dispose();mist?.dispose();sparkles?.dispose();admission?.dispose();lighting?.dispose();soil?.dispose();bitmap?.close?.();ground?.geometry.dispose();ground?.material.dispose();renderer?.dispose();close();}};
