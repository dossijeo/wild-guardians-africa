import {usesWorldTextures,worldTexture} from './webgpu-world-texture.js';
import {BackSide,Color,Mesh,SRGBColorSpace,Texture} from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {attribute,cameraPosition,clamp,color,exp,mix,positionLocal,sRGBTransferOETF,texture,vec2,vec3,vec4} from 'three/tsl';
import {CANYON_FOCUS_ORBIT} from '../world/terrain-camera-pose.js';
import {assetUrl} from './asset-url.js';
import {FAR_GROUND_FOG} from './far-vegetation-profile.js';
import {createMountainArcGeometry} from './mountain-arcs.js';
import {mountainBackdropProfile} from './mountain-backdrop-profile.js';
import {prepareWebGpuTexture} from './webgpu-texture-upload.js';

const fogDay=new Color(FAR_GROUND_FOG.fogDayColor),fogNight=new Color(FAR_GROUND_FOG.fogNightColor);
const orbitOffset=CANYON_FOCUS_ORBIT.distance*Math.sin(CANYON_FOCUS_ORBIT.phi);

function mountainMaterial(atlas,night,site,biome){
 const material=new MeshBasicNodeMaterial({side:BackSide,depthWrite:false,toneMapped:false});
 const center=site.center??site;
 // The village's original center and opening orbit keep the atlas stable when
 // a newly created Surface resumes with the camera already moved elsewhere.
 const anchor=vec2(center.x,center.z+(biome==='canyons'?orbitOffset:0));
 const eye=cameraPosition.xz;
 const e=exp(clamp(eye.sub(anchor).mul(.002),-20,20));
 const origin=eye.sub(e.sub(1).div(e.add(1)).mul(30));
 material.positionNode=positionLocal.add(vec3(origin.x,0,origin.y));
 const sample=texture(atlas),tint=mix(vec3(1),vec3(.187675676,.302022472,.661818182),night);
 const height=attribute('backdropHeight','float').oneMinus();
 const haze=mix(biome==='savanna'?.24:.48,1,height.mul(height));
 material.maskNode=sample.a.greaterThanEqual(.35);
 material.outputNode=vec4(sRGBTransferOETF(mix(sample.rgb.mul(tint),mix(color(fogDay),color(fogNight),night),haze)),1);
 return material;
}

export function createWebGpuMountainBackdrop({biome,scene,renderer,admission,seed,site,altitude,night,wake,onError,
 fetchImpl=globalThis.fetch,decode=blob=>createImageBitmap(blob,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'})}){
 const abort=new AbortController();
 let mesh=null,releaseAtlas=null,visible=false,closed=false;
 function retire(){
  const item=mesh,freeAtlas=releaseAtlas;
  mesh=null;releaseAtlas=null;visible=false;
  if(!item){freeAtlas?.();return;}
  item.removeFromParent();
  admission.deferRelease(item,()=>{item.geometry.dispose();item.material.dispose();freeAtlas();});
 }
 const ready=(async()=>{
  try{
   const profile=mountainBackdropProfile(biome,seed);
   let atlas,bitmap;
   if(usesWorldTextures(renderer)){atlas=await worldTexture(renderer,profile.atlas,abort.signal,true);bitmap=atlas.image;}
   else{const response=await fetchImpl(assetUrl(profile.atlas),{signal:abort.signal});
   if(!response.ok)throw Error('Mountain backdrop atlas unavailable');
   bitmap=await decode(await response.blob());atlas=new Texture(bitmap);}
   if(abort.signal.aborted||bitmap.width!==profile.dimensions[0]||bitmap.height!==profile.dimensions[1]){
    bitmap.close?.();abort.signal.throwIfAborted();throw Error('Invalid Mountain backdrop atlas dimensions');
   }
   atlas.colorSpace=SRGBColorSpace;atlas.flipY=false;atlas.needsUpdate=true;
   const release=()=>{atlas.dispose();bitmap.close?.();};
   await prepareWebGpuTexture({renderer,texture:atlas,signal:abort.signal,release,privateUpload:true});
   releaseAtlas=release;abort.signal.throwIfAborted();
   const geometry=createMountainArcGeometry(430,profile.arcLayout);
   mesh=new Mesh(geometry,mountainMaterial(atlas,night,site,biome));
   mesh.name='biome-2d-backdrop';mesh.position.y=altitude;mesh.frustumCulled=false;mesh.renderOrder=-1000;
   await admission.prepareAndPublish(mesh,{signal:abort.signal,shadowPass:false},()=>{
    abort.signal.throwIfAborted();scene.add(mesh);visible=true;wake();
   });
   return visible;
  }catch(error){retire();if(!closed)onError(error);return false;}
 })();
 return {ready,get visible(){return visible;},dispose(){if(closed)return;closed=true;abort.abort();retire();}};
}
