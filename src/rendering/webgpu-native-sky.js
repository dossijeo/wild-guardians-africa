import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {positionGeometry,acos,atan,cameraProjectionMatrixInverse,cameraWorldMatrix,clamp,dot,exp,exp2,float,floor,fract,length,max,min,mix,normalize,pow,screenUV,sin,smoothstep,step,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {assetUrl} from './asset-url.js';
import {prepareSkyPixelsAsync} from './prepare-sky-pixels.js';
import {approvedDaySkyUv} from './webgpu-sky-atmosphere.js';
import {skyNight} from './sky.js';

let nextSkyResourceOwner=0;

// Draw can replay a prepared frame from a newer camera position. A world-space
// background sphere would stay at the old eye. Only the panorama direction
// depends on the live camera, never the coverage of the sky.
function panoramaMesh(color){
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
 const material=new MeshBasicNodeMaterial({depthWrite:false,depthTest:false,toneMapped:false,fog:false});
 material.allowOverride=false;
 material.vertexNode=vec4(positionGeometry.xy,1,1);
 material.fragmentNode=color;
 const mesh=new THREE.Mesh(geometry,material);
 mesh.name='panorama-sky';mesh.userData.panoramaSky=true;
 mesh.frustumCulled=false;mesh.renderOrder=-2000;
 return mesh;
}

// Same RGBE panoramas and sky recipe as NativeSky. Background preparation is
// asynchronous, cancellable and owned by the presentation Worker. A single
// node material mixes the endpoints from the confirmed simulation clock.
export function createWebGpuNativeSky({scene,pipelineAdmission=null,resourceRegistry=null,onError=()=>{},onEnvironment=null,fetchImpl=globalThis.fetch,prepare=prepareSkyPixelsAsync}={}){
 if(resourceRegistry!==null&&typeof resourceRegistry?.adopt!=='function'||typeof document!=='undefined'||!scene?.isScene||pipelineAdmission!==null&&(typeof pipelineAdmission?.prepareAndPublish!=='function'||typeof pipelineAdmission?.deferCompilations!=='function')||typeof onError!=='function'||onEnvironment!==null&&typeof onEnvironment!=='function'||typeof fetchImpl!=='function'||typeof prepare!=='function')throw TypeError('Invalid WebGPU sky');
 const resourceOwner=++nextSkyResourceOwner,leases=new Map();let nextTexture=0;
 // Camera basis and lens are evaluated from the same remote GPU uniforms as
 // the world; a stalled preparation worker cannot freeze the sky orientation.
 const abort=new AbortController(),textures=[],forward=cameraWorldMatrix.element(2).xyz.negate(),right=cameraWorldMatrix.element(0).xyz,up=cameraWorldMatrix.element(1).xyz,viewScale=vec2(cameraProjectionMatrixInverse.element(0).x,cameraProjectionMatrixInverse.element(1).y),night=uniform(0),fallback=scene.backgroundNode;let closed=false,installed=null,pending=null,failure=null;
 function releaseMesh(){
  const mesh=installed??pending;
  if(!mesh)return;
  installed=pending=null;
  mesh.removeFromParent();
  const free=()=>{mesh.geometry.dispose();mesh.material.dispose();};
  if(pipelineAdmission)pipelineAdmission.deferCompilations(free);else free();
 }
 let finishEnvironment;
 const environmentReady=onEnvironment?new Promise(resolve=>{finishEnvironment=resolve;}):null;
 const check=()=>{if(closed||abort.signal.aborted)throw new DOMException('Sky disposed','AbortError');};
 function releaseTextures(){const owned=textures.splice(0);if(!owned.length)return;const release=()=>{for(const tex of owned){const lease=leases.get(tex);if(lease){leases.delete(tex);lease.release();}else tex.dispose();}};if(pipelineAdmission)pipelineAdmission.deferCompilations(release);else release();}
 const read=async url=>{const response=await fetchImpl(assetUrl(url),{signal:abort.signal});if(!response.ok)throw Error('Sky resource unavailable: '+response.status);return response;};
 const hash=p=>{let q=fract(vec3(p.x,p.y,p.x).mul(vec3(.1031,.1030,.0973)));q=q.add(dot(q,q.yzx.add(19.19)));return fract(q.x.add(q.y).mul(q.z));};
 function stars(uv,scale,threshold){const p=uv.mul(scale),cell=floor(p),f=fract(p).sub(.5),h=hash(cell),on=step(float(threshold),h),shift=vec2(hash(cell.add(17.3)),hash(cell.add(43.7))).sub(.5).mul(.34),d=length(f.sub(shift).mul(vec2(1,.82))),core=float(1).sub(smoothstep(float(0),float(.16),d)),glow=float(1).sub(smoothstep(float(0),float(.36),d)).mul(.45);return on.mul(core.add(glow)).mul(pow(max(float(0),h.sub(threshold).div(1-threshold)),3));}
 function hdr(tex,width,height,uv){const size=vec2(width,height),q=uv.mul(size).sub(.5),p=floor(q),f=fract(q);const get=(x,y)=>{const u=fract(p.x.add(x+.5).div(width)),v=clamp(p.y.add(y+.5).div(height),.5/height,1-.5/height),sample=texture(tex,vec2(u,v));return sample.rgb.mul(exp2(sample.a.mul(255).sub(128))).mul(255/256).mul(step(float(1/255),sample.a));};return mix(mix(get(0,0),get(1,0),f.x),mix(get(0,1),get(1,1),f.x),f.y);}
 function endpoint(tex,w,h,uv,elevation,exposure,saturation,isNight){
  const sampleUv=isNight?uv:approvedDaySkyUv(uv);
  const raw=hdr(tex,w,h,sampleUv),color=pow(max(vec3(0),vec3(1).sub(exp(max(raw,vec3(0)).mul(-exposure)))),vec3(1/2.2)),l=dot(color,vec3(.2126,.7152,.0722));let base=mix(vec3(l),color,saturation);if(isNight){base=base.mul(vec3(.66,.80,1.05));const mask=float(1).sub(smoothstep(float(.58),float(.94),uv.y)),twinkle=sin(uv.x.mul(1731).add(uv.y.mul(947)).mul(2*Math.PI)).mul(.08).add(.92),spark=stars(uv.add(vec2(.07,0)),vec2(420,210),.9885).add(stars(uv.mul(vec2(1.07,1.21)).add(13.7),vec2(760,380),.9952).mul(1.15));base=base.add(vec3(.58,.70,1).mul(spark).mul(mask).mul(twinkle));}else{
   // Match the approved WebGL atmosphere after saturation and before blending endpoints.
   const altitude=smoothstep(-.03,.45,elevation);
   const cloud=smoothstep(.62,.84,min(base.r,base.g)).mul(float(1).sub(smoothstep(.035,.16,base.b.sub(base.r))));
   const clearSky=mix(vec3(.66,.76,.83),vec3(.22,.48,.78),altitude);
   base=mix(base,clearSky,altitude.mul(.40).add(.35).mul(float(1).sub(cloud)));
   base=mix(base,base.mul(vec3(1.04,1.02,.98)),cloud.mul(.65));
   const horizon=float(1).sub(smoothstep(.02,.32,max(elevation,0)));
   const haze=vec3(.70,.88,1.06).mul(dot(base,vec3(.2126,.7152,.0722)));
   base=mix(base,haze,horizon.mul(.55).mul(float(1).sub(cloud)));
  }
  return clamp(base,vec3(0),vec3(1));}
 const ready=(async()=>{try{const catalogue=await (await read('/content/skies.json')).json();check();if(!Array.isArray(catalogue.panoramas)||catalogue.panoramas.length!==2)throw Error('Invalid sky catalogue');const payloads=await Promise.all(catalogue.panoramas.map(async(p,i)=>prepare(await (await read(p.url)).arrayBuffer(),i,{signal:abort.signal,waterSlope:onEnvironment!==null})));check();for(const {image} of payloads){if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||!(image.pixels instanceof Uint8Array)||image.pixels.length!==image.width*image.height*4)throw Error('Invalid decoded sky');const tex=new THREE.DataTexture(image.pixels,image.width,image.height,THREE.RGBAFormat,THREE.UnsignedByteType);tex.minFilter=tex.magFilter=THREE.NearestFilter;tex.wrapS=THREE.RepeatWrapping;tex.wrapT=THREE.ClampToEdgeWrapping;tex.flipY=false;tex.unpackAlignment=1;tex.needsUpdate=true;if(resourceRegistry){let lease;try{lease=resourceRegistry.adopt({namespace:'sky-texture',key:`${resourceOwner}:${++nextTexture}`,bytes:image.pixels.byteLength,dispose:()=>tex.dispose()});leases.set(tex,lease);}catch(error){if(lease)lease.release();else tex.dispose();throw error;}}textures.push(tex);}
  if(onEnvironment)Promise.resolve().then(()=>{check();return onEnvironment(payloads.map(payload=>payload.environment),payloads[0].waterSlope);})
   .then(()=>finishEnvironment(true),error=>{finishEnvironment(false);if(!closed&&!abort.signal.aborted)onError(error);});
  const xy=vec2(screenUV.x.mul(2).sub(1),float(1).sub(screenUV.y.mul(2))),ray=normalize(forward.add(right.mul(xy.x).mul(viewScale.x)).add(up.mul(xy.y).mul(viewScale.y))),uv=vec2(atan(ray.z,ray.x).div(2*Math.PI).add(.5),acos(clamp(ray.y,-1,1)).div(Math.PI)),day=endpoint(textures[0],payloads[0].image.width,payloads[0].image.height,uv,ray.y,1.33,1.28,false),dark=endpoint(textures[1],payloads[1].image.width,payloads[1].image.height,uv,ray.y,.62,1.10,true),candidate=vec4(mix(day,dark,night),1);
  pending=panoramaMesh(candidate);
  const publish=()=>{check();if(scene.backgroundNode!==fallback)throw Error('Sky background ownership changed');for(const tex of textures)leases.get(tex)?.commit();scene.add(pending);installed=pending;pending=null;};
  if(pipelineAdmission)await pipelineAdmission.prepareAndPublish(pending,{signal:abort.signal,shadowPass:false},publish);else publish();return true;
 }catch(error){const report=!closed&&!abort.signal.aborted;abort.abort();finishEnvironment?.(false);releaseMesh();releaseTextures();if(report){failure=String(error?.message??error);onError(error);}return false;}})();
 return {ready,environmentReady,update(camera,state){if(closed)throw Error('Sky disposed');if(!camera?.isPerspectiveCamera||!state)throw TypeError('Invalid sky camera or state');night.value=skyNight(state);},status(){return {closed,ready:!!installed,night:night.value,failure};},dispose(){if(closed)return;closed=true;abort.abort();finishEnvironment?.(false);releaseMesh();releaseTextures();}};
}
