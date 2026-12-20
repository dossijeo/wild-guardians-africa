import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {max,min,positionLocal,smoothstep,texture,uv,vec2,vec3,vec4} from 'three/tsl';
import {prepareWebGpuTexture,releaseAfterWebGpuUploads} from './webgpu-texture-upload.js';

// Both blur passes run at half resolution on unorm targets, as in AwakeningGlow.
// Extraction happens after filtering the input at the horizontal pass's texels.
const taps=[[0,.227027],[1.384615,.316216],[-1.384615,.316216],[3.230769,.070270],[-3.230769,.070270]];

function blur(source,step,extract){
 const coord=uv().flipY(),map=texture(source);
 let sum=vec3(0);
 for(const [distance,weight] of taps){
  const c=map.sample(coord.add(step.mul(distance))).rgb;
  const mask=extract?smoothstep(.02,.35,min(c.g,c.b).sub(c.r)):null;
  const value=extract?vec3(.015,1,.68).mul(mask).mul(max(c.g,c.b)):c;
  sum=sum.add(value.mul(weight));
 }
 return sum;
}

export function createWebGpuBlessingGlow({renderer,admission,signal,onError=()=>{},prepareTexture=prepareWebGpuTexture,now=()=>performance.now()}={}){
 if(!renderer?.backend?.isWebGPUBackend||typeof renderer.getDrawingBufferSize!=='function'||typeof renderer.render!=='function'||typeof renderer.copyFramebufferToTexture!=='function'||typeof renderer.getRenderTarget!=='function'||typeof renderer.setRenderTarget!=='function'||typeof admission?.prepareTicket!=='function'||typeof onError!=='function'||typeof prepareTexture!=='function'||typeof now!=='function')throw TypeError('Invalid blessing glow');
 const size=new THREE.Vector2();let closed=false,active=null,pending=null,generation=0,retryAt=0;
 function release(item){
  if(!item||item.released)return;
  item.released=true;
  item.controller.abort();
  const done=()=>{
   const dispose=resource=>{try{resource?.dispose();}catch(error){onError(error);}};
   for(const pass of item.passes){
    pass.scene.remove(pass.mesh);
    dispose(pass.mesh.material);
    dispose(pass.target);
   }
   dispose(item.geometry);
   if(!item.textureDisposed){item.textureDisposed=true;dispose(item.capture);}
  };
  // Register before renderer teardown. Admission already waits for compilation
  // and submitted work, so a separate fence could outlive Three's node cache.
  if(admission.deferCompilations)admission.deferCompilations(done);
  else void Promise.resolve().then(()=>releaseAfterWebGpuUploads(renderer,done)).catch(onError);
 }
 function make(width,height){
  const capture=new THREE.FramebufferTexture(width,height);
  capture.minFilter=capture.magFilter=THREE.LinearFilter;capture.generateMipmaps=false;capture.needsUpdate=true;
  const half=()=>new THREE.RenderTarget(Math.max(1,width>>1),Math.max(1,height>>1),{
   type:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
   depthBuffer:false,stencilBuffer:false,generateMipmaps:false,samples:0
  });
  const a=half(),b=half(),geometry=new THREE.PlaneGeometry(2,2),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  function pass(rgb,target){
   const material=new MeshBasicNodeMaterial({transparent:!target,blending:target?THREE.NoBlending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,toneMapped:false});
   material.vertexNode=vec4(positionLocal.xy,0,1);material.outputNode=vec4(rgb,1);
   const mesh=new THREE.Mesh(geometry,material),scene=new THREE.Scene();
   mesh.frustumCulled=false;scene.add(mesh);return {scene,mesh,target};
  }
  const horizontal=pass(blur(capture,vec2(3/width,0),true),a);
  const vertical=pass(blur(a.texture,vec2(0,3/height),false),b);
  const composite=pass(texture(b.texture,uv().flipY()).rgb.mul(1.5),null);
  // Three can only copy the canvas from inside a live pass. Submit that
  // pass before either filter samples the copy on the remote device.
  const snapshot=pass(vec3(0),null);
  snapshot.mesh.material.colorWrite=false;
  snapshot.mesh.material.blending=THREE.NoBlending;
  snapshot.mesh.material.vertexNode=vec4(2,2,0,1);
  const item={width,height,capture,geometry,camera,passes:[horizontal,vertical,composite,snapshot],
   snapshot,filters:[horizontal,vertical],composite,controller:new AbortController(),
   ticket:null,released:false,textureDisposed:false,drawing:false};
  snapshot.mesh.onBeforeRender=current=>{
   if(!item.drawing||item.released)return;
   if(current!==renderer||current.getRenderTarget()!==null)throw Error('Blessing glow capture escaped its draw context');
   current.copyFramebufferToTexture(capture);
  };
  return item;
 }
 function start(width,height){const id=++generation;if(pending)release(pending);const item=make(width,height);pending=item;const cancelled=()=>closed||pending!==item||generation!==id||item.controller.signal.aborted||signal?.aborted;// Resource ordering cannot certify an open draw packet. The existing Surface
 // render/endFrame boundary is synchronous; no capture is queued here.
 void Promise.resolve().then(async()=>{try{if(cancelled())return;await prepareTexture({renderer,texture:item.capture,signal:item.controller.signal,release:()=>{if(!item.textureDisposed){item.textureDisposed=true;item.capture.dispose();}}});if(cancelled())return;const tickets=[];
   for(const pass of item.passes){
    tickets.push(await admission.prepareTicket(pass.mesh,{signal:item.controller.signal,passCamera:item.camera,targetScene:pass.scene,shadowPass:false,...(pass.target?{target:pass.target}:{})}));
    if(cancelled())return;
   }
   const valid=()=>tickets.every(ticket=>ticket?.valid?.());
   if(!valid())throw Error('Blessing glow admission became stale');
   item.ticket={valid};const old=active;active=item;pending=null;release(old);}catch(error){if(!cancelled()){retryAt=now()+1000;try{onError(error);}catch{}}}finally{if(pending===item){pending=null;release(item);}}});}
 function render(){if(closed||signal?.aborted||renderer.getRenderTarget()!==null)return false;renderer.getDrawingBufferSize(size);const width=size.x,height=size.y;if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)return false;const valid=active&&active.width===width&&active.height===height&&active.ticket?.valid?.();if(!valid&&!pending&&now()>=retryAt)start(width,height);else if(pending&&(pending.width!==width||pending.height!==height))start(width,height);if(!valid)return false;const item=active;
  const auto=renderer.autoClear,face=renderer.getActiveCubeFace?.(),mip=renderer.getActiveMipmapLevel?.(),mrt=renderer.getMRT?.();
  try{
   renderer.autoClear=false;
   item.drawing=true;
   renderer.render(item.snapshot.scene,item.camera);
   item.drawing=false;
   renderer.setMRT?.(null);
   for(const filter of item.filters){
    renderer.setRenderTarget(filter.target);
    renderer.render(filter.scene,item.camera);
   }
   renderer.setRenderTarget(null,face,mip);
   if(mrt!==undefined)renderer.setMRT(mrt);
   renderer.render(item.composite.scene,item.camera);
   return true;
  }finally{
   item.drawing=false;
   renderer.setRenderTarget(null,face,mip);
   if(mrt!==undefined)renderer.setMRT(mrt);
   renderer.autoClear=auto;
  }
 }
 function dispose(){if(closed)return;closed=true;signal?.removeEventListener('abort',dispose);generation++;release(pending);pending=null;release(active);active=null;}signal?.addEventListener('abort',dispose,{once:true});if(signal?.aborted)dispose();return {render,status(){return {closed,ready:!!active?.ticket?.valid?.(),pending:!!pending,width:active?.width??null,height:active?.height??null};},dispose};
}
