import * as THREE from 'three';
import {LoadingPlants} from './loading-plants.js';
import {createLoadingPlantRegion} from './loading-plant-region.js';
import {LoadingOrbit} from './loading-orbit.js';
import {skyNight} from './sky.js';

function gardenSize(surface){
 const rect=surface.getBoundingClientRect();
 const ratio=Math.min(2,Math.max(1,globalThis.devicePixelRatio||1));
 return {
  width:Math.max(1,Math.round((rect.width||surface.width||1)*ratio)),
  height:Math.max(1,Math.round((rect.height||surface.height||1)*ratio))
 };
}

// The loading garden owns its presentation only; it never mutates game state.
export class WorkerLoadingDiorama {
 constructor(world,{workerFactory=()=>new Worker(new URL('./worker-loading-diorama-render.js',import.meta.url),{type:'module'}),doc=document,reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false}={}){
  this.world=world;this.plants=new LoadingPlants();this.orbit=new LoadingOrbit({reducedMotion});this.camera=new THREE.PerspectiveCamera(40,1,.1,80);this.focus=new THREE.Vector3(0,1.15,0);this.ray=new THREE.Raycaster();this.cursor=new THREE.Vector2();this.abort=new AbortController();this.interactive=false;this.prepared=true;this.disposed=false;this.ready=false;this.pending=false;this.queued=null;this.night=0;this.visibleReady=new Promise((resolve,reject)=>{this.resolveVisible=resolve;this.rejectVisible=reject;});this.visibleReady.catch(()=>{});
  this.plants.validPosition=createLoadingPlantRegion(this.plants.radius);
  const canvas=this.canvas=doc.createElement('canvas');canvas.className='worker-loading-diorama';canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';const worker=this.worker=workerFactory();
  const fail=error=>{if(this.disposed||this.failure)return;this.failure=error;this.rejectVisible(error);if(typeof this.world.onError==='function')this.world.onError(error);};
  worker.onmessage=({data})=>{if(this.disposed)return;if(data?.kind==='ready'){this.ready=true;this.flush();}else if(data?.kind==='visible-ready')this.resolveVisible();else if(data?.kind==='frame'){this.pending=false;this.flush();}else if(data?.kind==='error')fail(Error(data.message));};
  worker.onerror=event=>fail(Error(event.message||'Loading renderer failed'));
  // Three allocates its color buffer during init. Transfer the intended
  // drawing size so the first frame doesn't immediately replace that buffer.
  const {width,height}=gardenSize(world.canvas);
  canvas.width=width;canvas.height=height;
  const offscreen=canvas.transferControlToOffscreen();worker.postMessage({kind:'initialize',canvas:offscreen,desktopSmoke:globalThis.__desktopSmokeStarted===true},[offscreen]);let down=null;
  world.canvas.addEventListener('pointerdown',event=>{if(this.interactive&&event.button===0){this.pointerType=event.pointerType==='touch'?'touch':'mouse';down={x:event.clientX,y:event.clientY,id:event.pointerId};this.orbit.beginInteraction();world.canvas.setPointerCapture?.(event.pointerId);event.preventDefault();}},{signal:this.abort.signal});
  world.canvas.addEventListener('pointerup',event=>{if(!down||event.pointerId!==down.id)return;const start=down;down=null;this.orbit.endInteraction();if(this.interactive&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<12)this.plantAt(event.clientX,event.clientY);},{signal:this.abort.signal});
  for(const type of ['pointercancel','lostpointercapture'])world.canvas.addEventListener(type,()=>{down=null;this.orbit.endInteraction();},{signal:this.abort.signal});
 }
 show(state){this.state=state;this.night=skyNight({day:state?.day??1,time:state?.time??0});this.interactive=true;this.world.controls.enabled=false;}
 plantAt(x,y){const r=this.world.canvas.getBoundingClientRect();if(!r.width||!r.height)return null;this.cursor.set((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2);this.camera.updateMatrixWorld();this.ray.setFromCamera(this.cursor,this.camera);const point=new THREE.Vector3();if(!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-.09),point))return null;const plant=this.plants.plantNearby(point.x,point.z);this.plantingBlocked=!plant;if(plant)this.onPlant?.(plant);return plant;}
 render(dt,progress,{ready=false}={}){if(this.disposed)return;if(this.failure)throw this.failure;const host=this.world.canvas.parentElement;if(host&&this.canvas.parentElement!==host)host.append(this.canvas);const {width,height}=gardenSize(this.world.canvas);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();const portrait=this.camera.aspect<.8,distance=portrait?1.65:1,heightScale=portrait?1.45:1,angle=this.orbit.step(dt),sin=Math.sin(angle),cos=Math.cos(angle);this.camera.position.set((4.8*cos+6.4*sin)*distance,3.1*heightScale,(6.4*cos-4.8*sin)*distance);this.camera.lookAt(this.focus);this.camera.updateMatrixWorld();this.plants.update(dt,progress,{ready});this.queued={kind:'frame',width,height,camera:{position:this.camera.position.toArray(),quaternion:this.camera.quaternion.toArray(),fov:this.camera.fov},plants:this.plants.plants.map(plant=>({...plant})),elapsed:this.plants.time,reducedMotion:this.orbit.reducedMotion,biome:this.state?.biome??'sabana',day:this.state?.day??1,time:this.state?.time??0};this.flush();}
 flush(){if(!this.ready||this.pending||!this.queued||this.disposed)return;const frame=this.queued;this.queued=null;this.pending=true;this.worker.postMessage(frame);}
 stopPlanting(){this.interactive=false;this.plants.stopPlanting();this.orbit.stop();}
 dispose(){if(this.disposed)return;this.disposed=true;this.interactive=false;this.rejectVisible(new DOMException('Loading diorama cancelled','AbortError'));this.abort.abort();this.worker.terminate();this.canvas.remove();this.queued=null;}
}
