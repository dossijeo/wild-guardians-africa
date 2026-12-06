import {createWebGpuResourceRegistry} from './webgpu-resource-registry.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {prepareWorkerClips} from './worker-clips.js';
import {prepareWorkerMaterials} from './worker-materials.js';
import {decodeRecoveryClips} from './recovery-clips.js';
import {openProgressiveWebGpuCharacter} from './webgpu-progressive-character.js';
import {nativeCrate} from './worker-actions.js';

// One original rig and animation library per worker profile; each actor owns
// only its skeleton and mixer. Nothing here modifies simulation state.
export function createWebGpuWorkerBank({renderer,loadAsset=null,onSelectableChange=()=>{},maxIdleBytes=0,idleBudget=null,characterData=null,resourceRegistry=null,decorateMaterial=null}={}){
 if(characterData!==null&&typeof characterData?.open!=='function'||typeof onSelectableChange!=='function'||!renderer?.backend?.isWebGPUBackend||loadAsset!==null&&typeof loadAsset!=='function')throw TypeError('Invalid worker bank');
 let metadata=null,textureFailure=null;
 async function getMetadata(signal){if(!metadata){const pending=(async()=>{const options={signal},[actions,meta,bytes]=await Promise.all([fetch('/content/worker-actions.json',options),fetch('/content/guardian/worker-recovery/recovery.json',options),fetch('/content/guardian/worker-recovery/recovery.bin',options)]);if(!actions.ok||!meta.ok||!bytes.ok)throw Error('Worker animation libraries unavailable');return {libraries:await actions.json(),recovery:decodeRecoveryClips(await meta.json(),await bytes.arrayBuffer())};})();metadata=pending;pending.catch(()=>{if(metadata===pending)metadata=null;});}return metadata;}
 async function load(profile,signal){if(loadAsset)return loadAsset(profile,signal);const {libraries,recovery}=await getMetadata(signal),library=libraries[profile],recoveryClip=recovery.get(profile);if(!library||!recoveryClip)throw Error('Missing worker library '+profile);let textured=false;const progressive=await openProgressiveWebGpuCharacter({renderer,...(characterData?{openStream:(url,options)=>characterData.open(url,options)}:{}),shareCompatibleMaterials:true,onSelectableChange,onTextured:()=>{textured=true;},packageUrl:`/content/character-preview/${profile}/package.json`,species:profile,signal:signal,onError:error=>{textureFailure=String(error?.message??error);}}),gltf=progressive.preview;try{prepareWorkerMaterials(gltf.scene,profile);
   if(decorateMaterial)gltf.scene.traverse(mesh=>{
    if(!mesh.isMesh)return;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])decorateMaterial(material);
   });
   progressive.start();return {scene:gltf.scene,clips:[...prepareWorkerClips(gltf.animations),recoveryClip],library,get textured(){return textured;},get retentionReady(){return textured;},tick:now=>progressive.tick(now),dispose:()=>progressive.dispose()};}catch(error){progressive.dispose();throw error;}}
 const registry=resourceRegistry??createWebGpuResourceRegistry({maxIdleBytes,idleBudget}),bank=registry.createBank({namespace:'worker',load,validate:asset=>asset?.scene?.isObject3D&&Array.isArray(asset.clips)&&!!asset.library&&typeof asset.dispose==='function'});
 async function acquire(profile,crate=false){const lease=await bank.acquire(profile),asset=lease.asset;let model;try{model=crate?nativeCrate({scene:asset.scene}):clone(asset.scene);model.traverse(object=>{if(object.isMesh)object.castShadow=object.receiveShadow=true;});}catch(error){lease.release();throw error;}let released=false;return {model,...(!crate?{clips:asset.clips,library:asset.library}:{}),release(){if(released)return;released=true;if(!crate){const skeletons=new Set();model.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const skeleton of skeletons)skeleton.dispose();}lease.release();}};}
 return {acquire:profile=>acquire(profile),acquireCrate:profile=>acquire(profile,true),tick(now){bank.forEachReady(asset=>asset.tick?.(now));},status(){const value=bank.status();return {closed:value.closed,idle:value.idle,textureFailure,profiles:value.entries.map(item=>({profile:item.key,ready:item.ready,textured:item.textured,refs:item.refs,pending:item.pending}))};},dispose(){bank.dispose();}};
}
