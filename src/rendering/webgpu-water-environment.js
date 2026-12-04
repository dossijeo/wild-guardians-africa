import * as THREE from 'three';
import {smoothstep,texture,uniform} from 'three/tsl';
import {skyNight} from './sky.js';
import {prepareWebGpuTexture,releaseAfterWebGpuWork} from './webgpu-texture-upload.js';

let nextWaterResourceOwner=0;

// Stable texture bindings for the shared water graph. Sky pixels are prepared
// in its existing worker, then uploaded before their bindings are published.
export function createWebGpuWaterEnvironment({renderer,clockNode=uniform(0),openingElapsed=clockNode.value,admission=null,resourceRegistry=null,slopeRequired=false,deferredPublication=false,onError=()=>{}}={}){
 if(resourceRegistry!==null&&typeof resourceRegistry?.adopt!=='function'||!renderer?.backend?.isWebGPUBackend||!clockNode?.isNode||!Number.isFinite(clockNode.value)||!Number.isFinite(openingElapsed)||openingElapsed<0||typeof slopeRequired!=='boolean'||typeof deferredPublication!=='boolean'||typeof onError!=='function')throw TypeError('Invalid water environment');
 const waterSettled=uniform(0);
 const resourceOwner=++nextWaterResourceOwner,leases=new Map();let nextTexture=0;
 const abort=new AbortController(),owned=new Set(),night=uniform(0),light=uniform(new THREE.Vector3(-30,55,25).normalize()),ready=uniform(0),readyTime=uniform(0),blend=ready.mul(smoothstep(0,.5,clockNode.sub(readyTime)));let closed=false,pending=0,installed=false,installing=false,currentAdmission=admission,resident=null,proposed=null;
 function releaseTexture(tex){const lease=leases.get(tex);if(lease){leases.delete(tex);lease.release();}else tex.dispose();}
 function make(image,slope=false){const tex=new THREE.DataTexture(image.pixels,image.width,image.height,slope?THREE.RGFormat:THREE.RGBAFormat,THREE.UnsignedByteType);tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.wrapS=THREE.RepeatWrapping;tex.wrapT=slope?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;tex.flipY=false;tex.generateMipmaps=true;tex.needsUpdate=true;if(resourceRegistry)try{leases.set(tex,resourceRegistry.adopt({namespace:'water-environment-texture',key:`${resourceOwner}:${++nextTexture}`,bytes:image.pixels.byteLength,dispose:()=>tex.dispose()}));}catch(error){tex.dispose();throw error;}return tex;}
 const placeholder=(slope=false)=>{const tex=make({pixels:new Uint8Array(slope?[128,128]:[64,64,64,255]),width:1,height:1},slope);owned.add(tex);leases.get(tex)?.commit();return tex;};
 const day=texture(placeholder()),dark=texture(placeholder()),slope=texture(placeholder(true));
 function activate(readyAt,settled=false){
  day.value=resident[0];dark.value=resident[1];if(resident[2])slope.value=resident[2];
  readyTime.value=readyAt;waterSettled.value=Number(settled);ready.value=1;proposed=null;
 }
 function proposeActivation(sequence,elapsed,publicationPaused=false){
  if(!deferredPublication||closed||!installed||ready.value===1||proposed)return null;
  if(!Number.isSafeInteger(sequence)||sequence<1||!Number.isFinite(elapsed)||elapsed<0)throw TypeError('Invalid water environment publication');
  // Compare publication times before quantization. The shader clock can be one float32 step earlier.
  const settled=slopeRequired&&publicationPaused===true&&elapsed===openingElapsed;
  proposed=Object.freeze({version:1,sequence,readyAt:Math.fround(elapsed),...(settled?{waterSettled:true}:{})});
  return proposed;
 }
 function confirmActivation(record){
  if(closed||!proposed||record?.version!==1||record.sequence!==proposed.sequence||record.readyAt!==proposed.readyAt||record.waterSettled!==proposed.waterSettled)
   throw Error('Invalid water environment acknowledgement');
  activate(proposed.readyAt,proposed.waterSettled);
 }
 async function install(images,slopePixels=null){
  if(closed||installed||installing||!Array.isArray(images)||images.length!==2)throw Error('Invalid water environment installation');
  if(slopeRequired&&!slopePixels)throw TypeError('Missing water slope pixels');
  installing=true;const staged=[];try{for(const [image,isSlope] of [...images.map(image=>[image,false]),...(slopePixels?[[slopePixels,true]]:[])]){if(!image||!Number.isInteger(image.width)||image.width<1||!Number.isInteger(image.height)||image.height<1||!(image.pixels instanceof Uint8Array)||image.pixels.length!==image.width*image.height*(isSlope?2:4))throw TypeError('Invalid environment pixels');const tex=make(image,isSlope);pending++;try{await prepareWebGpuTexture({renderer,texture:tex,signal:abort.signal,release:()=>releaseTexture(tex)});}finally{pending--;}staged.push(tex);if(closed)throw new DOMException('Water environment closed','AbortError');}
   for(const tex of staged)leases.get(tex)?.commit();for(const tex of staged)owned.add(tex);resident=staged;installed=true;if(!deferredPublication)activate(clockNode.value);
  }catch(error){for(const tex of staged)releaseTexture(tex);throw error;}finally{installing=false;}
 }
 function exportRecoveryCheckpoint(){
  if(closed)throw Error('Water environment disposed');
  return ready.value===1?{version:1,readyAt:readyTime.value,...(waterSettled.value?{waterSettled:true}:{})}:null;
 }
 async function restoreRecoveryCheckpoint(checkpoint,{elapsed,ready:uploadReady,signal}={}){
  if(closed||checkpoint?.version!==1||checkpoint.waterSettled!==undefined&&(checkpoint.waterSettled!==true||!slopeRequired)||!Number.isFinite(elapsed)||elapsed<0||
     !Number.isFinite(checkpoint.readyAt)||checkpoint.readyAt<0||checkpoint.readyAt>Math.fround(elapsed))
   throw TypeError('Invalid water environment checkpoint');
  signal?.throwIfAborted();
  if(!installed){
   let onAbort;
   try{
    const cancelled=signal?new Promise((_,reject)=>{
     onAbort=()=>reject(signal.reason);signal.addEventListener('abort',onAbort,{once:true});
    }):null;
    const result=cancelled?await Promise.race([uploadReady,cancelled]):await uploadReady;
    if(result!==true||!installed||closed)throw Error('Recovered water environment has no uploaded textures');
   }finally{if(onAbort)signal.removeEventListener('abort',onAbort);}
  }
  signal?.throwIfAborted();
  if(deferredPublication&&ready.value===1&&(readyTime.value!==checkpoint.readyAt||Boolean(waterSettled.value)!==(checkpoint.waterSettled===true)))throw Error('Recovered water environment activation changed');
  activate(checkpoint.readyAt,checkpoint.waterSettled);
 }
 return {day,dark,slope,night,light,blend,waterBlend:blend.max(waterSettled),reflectionReady:ready,install,proposeActivation,confirmActivation,resetPendingActivation(){proposed=null;},exportRecoveryCheckpoint,restoreRecoveryCheckpoint,setAdmission(value){if(closed||currentAdmission||typeof value?.deferCompilations!=='function')throw Error('Invalid water admission');currentAdmission=value;},update(state,sun){if(closed)return;if(!state||!sun?.isDirectionalLight)throw TypeError('Invalid water lighting');night.value=skyNight(state);light.value.copy(sun.position).sub(sun.target.position).normalize();},status(){return {closed,installed,pending};},dispose(){if(closed)return;closed=true;abort.abort();const items=[...owned];owned.clear();releaseAfterWebGpuWork({renderer,admission:currentAdmission,uploadsPending:true,release:()=>items.forEach(releaseTexture),onError});}};
}
