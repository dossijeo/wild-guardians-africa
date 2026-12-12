import {worldArtOutput} from './webgpu-world-art.js';
import {cloneWebGpuNodeMaterial} from './webgpu-clone-node-material.js';
import {packWebGpuStaticVertexLayout} from './webgpu-static-vertex-layout.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial,MeshStandardNodeMaterial} from 'three/webgpu';
import {installAssetWaterEdgeDistance,nativeAssetWater} from './water-geometry.js';
import {createWebGpuLavaMaterial,lavaClock,lavaWorldSeed} from './webgpu-lava-material.js';
import {chunkClipOpacity,cloneChunkAttribute,cloneChunkGeometry,installChunkClipBounds} from './webgpu-chunk-clip.js';
import {nativeAssetClipRequired} from './asset-clip.js';
import {Fn,attribute,normalLocal,positionLocal,vec3} from 'three/tsl';
import {biomeShadowCutout} from './webgpu-biome-shadow-cutout.js';
import {biomeSurfaceRecipe} from './webgpu-material-graph-catalog.js';
import {BIOME_IDS} from '../world/biome-ids.js';
import {assetUrl} from './asset-url.js';
import {nearTreeGeometry,nearTreeLodBins,removeReviewedTreeTriangles} from './near-tree-textures.js';
import {configureWebGpuNearTree,setNearTreeInstanceBounds} from './webgpu-near-tree-material.js';
import {describeSurface} from './surface-source.js';
import {activeChunkRegion} from '../world/active-region.js';
import {farVegetationProfile} from './far-vegetation-profile.js';
import {SLOTS} from '../world/terrain.js';
import {validateTerrainResourceRemoval} from '../world/terrain-resource-removal.js';
import {createPreparsedBc7Texture} from './preparsed-bc7-loader.js';

let nextBiomeResourceOwner=0;
// Three's WebGPU transparent list projects the geometry sphere. WebGL projects
// the InstancedMesh sphere. Express this pool batch about the same sort center,
// translating the instance matrices back so every world-space vertex stays put.
function centerPoolForSorting(mesh,cx,cz){
  mesh.position.set(cx*48,0,cz*48);
  mesh.computeBoundingSphere();
  if(!mesh.count)return;
  const center=mesh.boundingSphere.center,localCenter=mesh.geometry.boundingSphere.center;
  const shift=new THREE.Vector3().subVectors(center,localCenter);
  mesh.position.add(shift);
  const elements=mesh.instanceMatrix.array;
  for(let i=0;i<mesh.count;i++){
    const translation=i*16+12;
    elements[translation]-=shift.x;
    elements[translation+1]-=shift.y;
    elements[translation+2]-=shift.z;
  }
  center.copy(localCenter);
}
const shoreScaleFor=item=>Math.min(Math.abs(item.sx),Math.abs(item.sz));
function usableLodCount(lods){const missing=lods.findIndex(lod=>!lod?.position||!lod?.normal||!lod?.uv||!lod?.index);return Math.max(1,missing<0?lods.length:missing);}

// The graphical owner can share one manifest between terrain and biome props.
export async function loadWebGpuBiomePack(biome,{signal,fetchImpl=globalThis.fetch}={}){
 if(!BIOME_IDS[biome]||typeof fetchImpl!=='function')throw TypeError('Invalid biome manifest request');
 const response=await fetchImpl(assetUrl(`/content/biome-${BIOME_IDS[biome]}.json`),{signal});if(!response.ok)throw Error(`Biome asset ${response.status}`);
 const pack=await response.json();if(pack?.biomeId!==BIOME_IDS[biome])throw Error('Biome manifest identity mismatch');return pack;
}

// Worker-owned visual instances from the same confirmed Wild Engine chunk
// payload used by the game. Navigation and suppression remain authoritative.
// Slot 19 includes its authored fluid. World-space chunk bounds prevent
// duplicate edges, and lava consumes the confirmed presentation clock.
export function createWebGpuBiomeProps({scene,state,pipelineAdmission=null,resourceRegistry=null,coordinator=null,onError=()=>{},worldArt=null,worldShadow=null,instanceContract='native',shareCompatibleMaterials=instanceContract==='attributes',experimentalShadowCutout=false,onCameraTreeChunk=null,onGroundContactChange=null,onSelectableChange=null,initialSlots=null,confirmedClock=null,biomePack=null,fluidMaterial=null,imageLoader=null,byteLoader=null,nativeBc7=false,bc7Loader=null,demandDriven=false,initialLodEye=null,quality='media',visualReadmissionSnapshotBytes=0}={}){
 if(resourceRegistry!==null&&typeof resourceRegistry?.adopt!=='function'||!scene?.isScene||!state||!BIOME_IDS[state.biome]||pipelineAdmission!==null&&typeof pipelineAdmission.prepare!=='function'||typeof onError!=='function'||typeof shareCompatibleMaterials!=='boolean'||typeof experimentalShadowCutout!=='boolean'||onCameraTreeChunk!==null&&typeof onCameraTreeChunk!=='function'||onGroundContactChange!==null&&typeof onGroundContactChange!=='function'||onSelectableChange!==null&&typeof onSelectableChange!=='function'||!['native','attributes'].includes(instanceContract))throw TypeError('Invalid biome props');
 if(!Number.isSafeInteger(visualReadmissionSnapshotBytes)||visualReadmissionSnapshotBytes<0||visualReadmissionSnapshotBytes>16*1024*1024)throw TypeError('Invalid biome visual readmission budget');
 if(confirmedClock!==null&&!confirmedClock.node?.isNode)throw TypeError('Invalid biome clock');
 if(fluidMaterial!==null&&!fluidMaterial.isMaterial)throw TypeError('Invalid biome fluid material');
 if(imageLoader!==null&&typeof imageLoader!=='function')throw TypeError('Invalid biome image loader');
 if(byteLoader!==null&&typeof byteLoader!=='function')throw TypeError('Invalid biome binary loader');
 if(typeof nativeBc7!=='boolean'||bc7Loader!==null&&typeof bc7Loader!=='function'||nativeBc7&&!bc7Loader)throw TypeError('Invalid biome BC7 loader');
 if(typeof demandDriven!=='boolean'||demandDriven&&initialSlots!==null||initialLodEye!==null&&typeof initialLodEye!=='function')throw TypeError('Invalid biome demand profile');
 if(coordinator!==null&&(!pipelineAdmission||typeof coordinator?.offer!=='function'))throw TypeError('Invalid biome publication coordinator');
 if(biomePack!==null&&biomePack?.biomeId!==BIOME_IDS[state.biome])throw TypeError('Invalid shared biome manifest');
 const fluidClock=confirmedClock?.node??lavaClock(state.elapsed??0),slotCount=20;
 if(initialSlots!==null&&(!Array.isArray(initialSlots)||initialSlots.some(slot=>!Number.isInteger(slot)||slot<0||slot>=slotCount)||new Set(initialSlots).size!==initialSlots.length))throw TypeError('Invalid initial biome slots');
 const controller=new AbortController(),chunks=new Map(),versions=new Map(),prepared=new Set(),nonresidentSources=new Set(),resources=new Set(),bitmaps=new Set(),materials=new Map(),propChunks=new Map(),visiblePropChunks=new Map(),farInvalidators=new Set(),farPublishListeners=new Set(),nearFallbacks=new Set();let closed=false,prototypes=null,suppressionKey='',suppressionSnapshot=new Set(state.suppressed??[]),failure=null,loadFailure=null,confirmedSequence=0,treeGroups=null,loadAdditional=null,loadLodSource=null,initialized=false,scheduleNear=()=>{},nearRetry=null;const treeVersions=new Map();let lodEye=null,lodRefreshQueued=false;
 // Snapshot only when explicitly enabled. Count retained UTF-16 bytes across
 // resident chunks; a chunk without evidence is never readmitted in place.
 function captureInstances(instances,key){if(!visualReadmissionSnapshotBytes)return null;let used=0;for(const [other,entry] of chunks)if(other!==key&&entry.sourceInstancesSnapshot!==null&&entry.sourceInstancesSnapshot!==undefined)used+=entry.sourceInstancesSnapshot.length*2;const value=JSON.stringify(instances);return used+value.length*2<=visualReadmissionSnapshotBytes?value:null;}
 function invalidateFar(record,reason){for(const listener of [...farInvalidators])listener({cx:record.cx,cz:record.cz,reason});}
 function notifyFarPublished(record){for(const listener of [...farPublishListeners])listener({cx:record.cx,cz:record.cz});}
 const ensure=()=>{if(closed)throw new DOMException('Biome props disposed','AbortError');};
 const resourceOwner=++nextBiomeResourceOwner,resourceLeases=new Map(),meshLeases=new WeakMap(),meshSources=new WeakMap(),disposedMeshes=new WeakSet();let nextResource=0;
 const track=(value,dispose,kind)=>{if(!resourceRegistry||resourceLeases.has(value))return;let lease;try{lease=resourceRegistry.adopt({namespace:'biome-source',key:`${resourceOwner}:${kind}:${++nextResource}`,dispose});lease.commit();resourceLeases.set(value,lease);}catch(error){if(lease)lease.release();else dispose();throw error;}};
 const own=resource=>{if(closed){resource.dispose();throw new DOMException('Biome props disposed','AbortError');}if(!resources.has(resource)){track(resource,()=>resource.dispose(),'resource');resources.add(resource);}return resource;};
 const ownBitmap=bitmap=>{if(!bitmaps.has(bitmap)){track(bitmap,()=>bitmap.close(),'bitmap');bitmaps.add(bitmap);}return bitmap;};
 const load=async url=>{const response=await fetch(assetUrl(url),{signal:controller.signal});if(!response.ok)throw Error(`Biome asset ${response.status}: ${url}`);return response;};
 const bytes=async url=>{const buffer=byteLoader?await byteLoader(assetUrl(url),{signal:controller.signal}):await (await load(url)).arrayBuffer();if(!(buffer instanceof ArrayBuffer))throw TypeError('Invalid biome binary');return buffer;};
 async function image(url,color){const bitmap=imageLoader?await imageLoader(assetUrl(url),{signal:controller.signal}):await createImageBitmap(await (await load(url)).blob());if(closed){bitmap.close();ensure();}ownBitmap(bitmap);const texture=own(new THREE.Texture(bitmap));texture.flipY=false;texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.needsUpdate=true;return texture;}
 const artOutput=worldArt&&instanceContract==='attributes'?worldArtOutput(state.biome,worldArt,worldShadow,{props:true}):null;
 const positionNode=instanceContract==='attributes'?Fn(()=>{const offset=attribute('wgOffset','vec3'),scale=attribute('wgScale','vec3'),rotation=attribute('wgRotation','vec2'),rotate=p=>vec3(rotation.x.mul(p.x).add(rotation.y.mul(p.z)),p.y,rotation.x.mul(p.z).sub(rotation.y.mul(p.x)));normalLocal.assign(rotate(normalLocal.div(scale)));return rotate(positionLocal.mul(scale)).add(offset);})():null;
 function detachMesh(mesh){const parent=mesh.parent;mesh.removeFromParent();if(parent?.userData.wgBiomeGroup&&!parent.children.length)parent.removeFromParent();}
 function disposeMeshData(mesh){if(mesh.isInstancedMesh){mesh.dispose();if(mesh.geometry.userData.ownsChunkClip)mesh.geometry.dispose();}else{mesh.userData.disposePickProxy?.();mesh.geometry.dispose();}}
 // Range changes affect display and ray occlusion only. Keep the resident
 // mesh and all resource/preparation witnesses intact between draws.
 const decorations=new Set();
 const outsideView=new Set();
 let decorationRegion=null,decorationProfile=null;
 function distantDecorations(eye,quality){
  if(decorationProfile?.quality!==quality){
   decorationProfile={quality,range:farVegetationProfile({biome:BIOME_IDS[state.biome],quality}).visualRange};
  }
  const region=activeChunkRegion(eye,quality,decorationProfile.range);
  if(decorationRegion?.cx!==region.cx||decorationRegion.cz!==region.cz||decorationRegion.range!==region.range){
   outsideView.clear();
   for(const mesh of decorations){
    if(Math.abs(mesh.position.x/48-region.cx)>region.range||Math.abs(mesh.position.z/48-region.cz)>region.range)outsideView.add(mesh);
   }
   decorationRegion=region;
  }
  return outsideView;
 }
 function registerMesh(mesh){
  const slot=mesh.userData.nativePropSlot;
  if(treeGroups[slot]!==0&&!nativeAssetClipRequired(slot,state.biome)){
   decorations.add(mesh);decorationRegion=null;
  }
  if(!resourceRegistry)return;let bytes=0;const arrays=mesh.isInstancedMesh?[mesh.instanceMatrix,...Object.values(mesh.geometry.attributes).filter(value=>value.isInstancedBufferAttribute)]:Object.values(mesh.geometry.attributes);const seen=new Set();for(const attr of arrays){const buffer=attr?.array?.buffer??attr?.data?.array?.buffer;if(buffer&&!seen.has(buffer)){seen.add(buffer);bytes+=buffer.byteLength;}}try{meshLeases.set(mesh,resourceRegistry.adopt({namespace:'biome-batch',key:`${resourceOwner}:${++nextResource}`,bytes,dispose:()=>disposeMeshData(mesh)}));}catch(error){decorations.delete(mesh);disposeMeshData(mesh);throw error;}}
 function disposeMesh(mesh){if(disposedMeshes.has(mesh))return;disposedMeshes.add(mesh);decorations.delete(mesh);outsideView.delete(mesh);detachMesh(mesh);const lease=meshLeases.get(mesh);if(lease){meshLeases.delete(mesh);lease.release();}else disposeMeshData(mesh);}
 let checkpointAdmission=null;
 function prioritizeCheckpointPart(part){
  if(!checkpointAdmission||!part)return;
  pipelineAdmission.prioritizeNativeDependency(part.group,AbortSignal.any([checkpointAdmission,part.controller.signal]));
 }
 function prioritizeCheckpointAdmission(signal){
  if(closed||!pipelineAdmission?.prioritizeNativeDependency)return ()=>{};
  if(checkpointAdmission)throw Error('Biome checkpoint admission is already active');
  const controller=new AbortController();
  const claim=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  checkpointAdmission=claim;
  for(const record of chunks.values()){
   prioritizeCheckpointPart(record.pending);
   prioritizeCheckpointPart(record.visibleExtra);
  }
  return ()=>{if(checkpointAdmission===claim)checkpointAdmission=null;controller.abort();};
 }
 function retireMesh(mesh){detachMesh(mesh);if(typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(mesh,()=>disposeMesh(mesh));else disposeMesh(mesh);}
 function cancelPending(record){const pending=record.pending;if(!pending)return;record.pending=null;pending.group.removeFromParent();pending.controller.abort();pending.withdraw?.();const release=()=>{for(const mesh of pending.meshes)disposeMesh(mesh);};if(typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(pending.group,release);else release();}
 function cancelVisibleExtra(record){const pending=record.visibleExtra;if(!pending)return;record.visibleExtra=null;pending.group.removeFromParent();pending.controller.abort();pending.withdraw?.();const release=()=>{for(const mesh of pending.meshes)disposeMesh(mesh);};if(typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(pending.group,release);else release();}
 function clearMeshes(record){for(const mesh of record.meshes)retireMesh(mesh);record.meshes=[];onSelectableChange?.();}
 function clear(record){cancelPending(record);cancelVisibleExtra(record);clearMeshes(record);}
 // Three's Mesh.raycast does not inspect InstancedBufferGeometry instances.
 // Construct the exact CPU picker lazily; it is never submitted to the GPU.
 function installInstanceRaycast(mesh,source,items,cx,cz){let proxy=null,current=items;const reset=()=>{proxy?.dispose();proxy=null;};mesh.raycast=(raycaster,hits)=>{if(!proxy){proxy=new THREE.InstancedMesh(source,mesh.material,current.length);const transform=new THREE.Object3D();for(let i=0;i<current.length;i++){const p=current[i];transform.position.set(p.x-cx*48,p.y,p.z-cz*48);transform.rotation.y=p.yaw;transform.scale.set(p.sx,p.sy,p.sz);transform.updateMatrix();proxy.setMatrixAt(i,transform.matrix);}}proxy.matrixWorld.copy(mesh.matrixWorld);const start=hits.length;proxy.raycast(raycaster,hits);for(let i=start;i<hits.length;i++)hits[i].object=mesh;};mesh.userData.setPickInstances=next=>{current=next;reset();};mesh.userData.disposePickProxy=reset;}
 function publishTrees(record,removed){if(!onCameraTreeChunk||!prototypes||!record.epoch)return;const key=`${record.cx},${record.cz}`,revision=(treeVersions.get(key)??0)+1,slots=[];let complete=true;for(let slot=0;slot<slotCount;slot++){if(treeGroups[slot]!==0)continue;const geometry=prototypes[slot]?.geometry;const wanted=record.instances[slot].filter(item=>!removed.has(item.id)),represented=record.represented?.[slot],instances=(represented??record.instances[slot]).filter(item=>!removed.has(item.id));if(represented&&instances.length!==wanted.length)complete=false;if(!geometry){if(wanted.length)complete=false;continue;}if(!geometry.boundingBox)geometry.computeBoundingBox();const bounds=geometry.boundingBox;slots.push({slot,min:bounds.min.toArray(),max:bounds.max.toArray(),instances});}onCameraTreeChunk({cx:record.cx,cz:record.cz,epoch:record.epoch,sequence:Math.max(record.sequence,confirmedSequence),revision,sourceRevision:record.sourceRevision,complete,slots});treeVersions.set(key,revision);}
 // Visible batches may belong to an older terrain revision while their
 // replacement is prepared. Keep their own instance data and update only
 // their per-chunk buffers; the source geometry/materials remain shared.
 function applyMeshMask(mesh,record,removed){const all=mesh.userData.wgVisibleItems;if(!all)return false;const items=all.filter(item=>!removed.has(item.id)),near=mesh.geometry.getAttribute('wgNearBounds'),nearBounds=mesh.userData.wgNearSourceBounds;if(near&&nearBounds){const fade=mesh.geometry.getAttribute('wgNearStart');items.forEach((item,index)=>{setNearTreeInstanceBounds(near,index,item,nearBounds,record.cx,record.cz);if(fade)fade.setX(index,record.nearFadeStarts?.get(item.id)??0);});near.needsUpdate=true;if(fade)fade.needsUpdate=true;}const shoreScale=mesh.geometry.getAttribute('wgShoreScale');
 if(shoreScale){items.forEach((item,index)=>shoreScale.setX(index,shoreScaleFor(item)));shoreScale.needsUpdate=true;}
 if(mesh.isInstancedMesh){const transform=new THREE.Object3D();for(let i=0;i<items.length;i++){const p=items[i];transform.position.set(p.x-record.cx*48,p.y,p.z-record.cz*48);transform.rotation.y=p.yaw;transform.scale.set(p.sx,p.sy,p.sz);transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);}mesh.count=items.length;mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;if(shoreScale)centerPoolForSorting(mesh,record.cx,record.cz);}else{const offset=mesh.geometry.getAttribute('wgOffset'),scale=mesh.geometry.getAttribute('wgScale'),rotation=mesh.geometry.getAttribute('wgRotation');for(let i=0;i<items.length;i++){const p=items[i];offset.setXYZ(i,p.x-record.cx*48,p.y,p.z-record.cz*48);scale.setXYZ(i,p.sx,p.sy,p.sz);rotation.setXY(i,Math.cos(p.yaw),Math.sin(p.yaw));}offset.needsUpdate=scale.needsUpdate=rotation.needsUpdate=true;mesh.geometry.instanceCount=items.length;mesh.userData.setPickInstances?.(items);}const source=meshSources.get(mesh);if(source)source.mask=JSON.stringify(items);return true;}
 function maskVisible(record,removed){let changed=false;for(const mesh of record.meshes)changed=applyMeshMask(mesh,record,removed)||changed;if(record.visibleSnapshot){const snapshot=record.visibleSnapshot;snapshot.incomplete=snapshot.instances.some((items,slot)=>{const represented=new Set(snapshot.represented[slot].map(item=>item.id));return items.some(item=>!removed.has(item.id)&&!snapshot.culled?.[slot]?.has(item.id)&&!represented.has(item.id));});publishTrees(snapshot,removed);changed=true;}if(changed)onSelectableChange?.();}
 function decorationLod(slot){
  const group=treeGroups?.[slot];
  const water=prototypes?.[slot]?.water;
  if(slot===19&&state.biome==='sabana'&&water)return true;
  return group>=2&&group<=4&&!nativeAssetClipRequired(slot,state.biome)&&!water;
 }
 function lodGroups(slot,all){
  const proto=prototypes?.[slot];
  if(!proto||!all.length)return [];
  const eye=lodEye??initialLodEye?.()??null;
  if(eye!==null&&(!Array.isArray(eye)||eye.length!==3||!eye.every(Number.isFinite)))throw TypeError('Invalid initial biome LOD camera');
  const group=treeGroups[slot];
  const usesLod=group===0||group===1||decorationLod(slot);
  if(!eye||!usesLod||proto.lodCount<2)return [{level:0,items:all}];
  const bounds=proto.geometry.boundingBox,size=bounds.getSize(new THREE.Vector3());
  const descriptor={size:size.toArray(),centerY:(bounds.min.y+bounds.max.y)/2,role:proto.role,nearTextureDistance:proto.nearDistance??0};
  const bins=nearTreeLodBins(all,descriptor,group,eye,quality,proto.lodCount+(proto.nearDistance?1:0));
  return bins.map((ids,index)=>({level:proto.nearDistance?index:index+1,items:ids.map(id=>all[id])})).filter(bin=>bin.items.length);
 }
 function setQuality(value){
  if(quality===value)return;
  quality=value;
  scheduleLodRefresh();
 }
 function lodKey(record,removed){if(!prototypes)return '';const parts=[];for(let slot=0;slot<slotCount;slot++){const all=record.instances[slot].filter(item=>!removed.has(item.id));for(const group of lodGroups(slot,all))parts.push([slot,group.level,group.items.map(item=>item.id)]);}return JSON.stringify(parts);}
 function lodPrototype(slot,level){const proto=prototypes[slot];if(!level)return proto;if(!proto.nearDistance)proto.originalMaterial=proto.material;if(!proto.originalMaterial){const material=own(proto.material.isNodeMaterial?cloneWebGpuNodeMaterial(proto.material):proto.material.clone());material.map=proto.originalMaps.baseColor??null;material.normalMap=proto.originalMaps.normal??null;material.roughnessMap=material.metalnessMap=proto.originalMaps.metallicRoughness??null;material.colorNode=null;material.roughnessNode=null;material.metalnessNode=null;if(material.castShadowNode)material.castShadowNode=biomeShadowCutout(material.map,{clip:nativeAssetClipRequired(slot,state.biome)}).node;material.needsUpdate=true;proto.originalMaterial=material;}const geometry=level===1?proto.originalGeometry:loadLodSource(slot,level-1).geometry;return {...proto,geometry,material:proto.originalMaterial,nearBounds:null,water:null};}
 function scheduleLodRefresh(){if(closed||lodRefreshQueued||!lodEye)return;lodRefreshQueued=true;queueMicrotask(()=>{lodRefreshQueued=false;if(closed||!lodEye||!prototypes)return;const removed=suppressed();for(const record of chunks.values()){if(record.visibleExtra)continue;const key=lodKey(record,removed);if(record.pending){if(!record.pending.lodOnly||record.pending.lodKey===key)continue;cancelPending(record);}if(key!==record.lodKey)rebuild(record,removed,null,null,true);}});}
 function updateCamera(camera){if(closed)return;if(!camera?.isCamera||![camera.position.x,camera.position.y,camera.position.z].every(Number.isFinite))throw TypeError('Invalid biome LOD camera');const eye=camera.position.toArray();if(lodEye&&eye.every((value,index)=>value===lodEye[index]))return;lodEye=eye;scheduleLodRefresh();scheduleNear();}
 function buildAssetWaterMesh(record,slot,base,items,dummy){
  // The pool surface keeps its authored population when the solid bed changes LOD.
  const {geometry:prototype,material}=base.water;
  const geometry=installChunkClipBounds(cloneChunkGeometry(prototype),record.cx,record.cz,items.length);
  const water=new THREE.InstancedMesh(geometry,material,items.length);
  if(geometry.hasAttribute('qaEdgeDistance'))
   geometry.setAttribute('wgShoreScale',new THREE.InstancedBufferAttribute(Float32Array.from(items,shoreScaleFor),1));
  for(let i=0;i<items.length;i++){
   const p=items[i];
   dummy.position.set(p.x-record.cx*48,p.y,p.z-record.cz*48);dummy.rotation.y=p.yaw;dummy.scale.set(p.sx,p.sy,p.sz);dummy.updateMatrix();
   water.setMatrixAt(i,dummy.matrix);
  }
  water.instanceMatrix.needsUpdate=true;
  water.position.set(record.cx*48,0,record.cz*48);
  if(!coordinator&&geometry.hasAttribute('wgShoreScale'))centerPoolForSorting(water,record.cx,record.cz);
  water.receiveShadow=true;
  water.userData.nativeFluid='asset';water.userData.nativePropSlot=slot;water.userData.spatialChunk=record.cx+','+record.cz;
  if(coordinator)water.userData.wgVisibleItems=items;
  registerMesh(water);
  meshSources.set(water,{prototype:base,level:null,items:JSON.stringify(items),geometry,material,
   baseGeometry:base.geometry,baseMaterial:base.material,waterGeometry:prototype,waterMaterial:material,
   castShadow:water.castShadow,receiveShadow:water.receiveShadow});
  return water;
 }
 function buildMeshes(record,suppressed,onlySlots){
  const next=[],dummy=new THREE.Object3D();
  next.lodKey=lodKey(record,suppressed);
  try{
   for(let slot=0;slot<slotCount;slot++){
    if(onlySlots&&!onlySlots.has(slot))continue;
    const base=prototypes[slot],all=coordinator?record.instances[slot]:record.instances[slot].filter(p=>!suppressed.has(p.id));
    if(!base||!all.length)continue;
    const clipped=nativeAssetClipRequired(slot,state.biome);
    for(const {level,items} of lodGroups(slot,all)){
     const proto=lodPrototype(slot,level);
     let mesh;
     if(instanceContract==='native'){
      const geometry=clipped||proto.nearBounds?cloneChunkGeometry(proto.geometry):proto.geometry;
      if(clipped)installChunkClipBounds(geometry,record.cx,record.cz,items.length);
      mesh=new THREE.InstancedMesh(geometry,proto.material,items.length);
      for(let i=0;i<items.length;i++){
       const p=items[i];
       dummy.position.set(p.x-record.cx*48,p.y,p.z-record.cz*48);dummy.rotation.y=p.yaw;dummy.scale.set(p.sx,p.sy,p.sz);dummy.updateMatrix();
       mesh.setMatrixAt(i,dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
     }else{
      const geometry=new THREE.InstancedBufferGeometry();
      for(const [name,value] of Object.entries(proto.geometry.attributes))geometry.setAttribute(name,cloneChunkAttribute(value));
      geometry.setIndex(proto.geometry.index?cloneChunkAttribute(proto.geometry.index):null);
      const offsets=new Float32Array(items.length*3),scales=new Float32Array(items.length*3),rotations=new Float32Array(items.length*2);
      const bounds=new THREE.Box3(),box=new THREE.Box3();
      for(let i=0;i<items.length;i++){
       const p=items[i];
       offsets.set([p.x-record.cx*48,p.y,p.z-record.cz*48],3*i);
       scales.set([p.sx,p.sy,p.sz],3*i);rotations.set([Math.cos(p.yaw),Math.sin(p.yaw)],2*i);
       dummy.position.set(offsets[3*i],p.y,offsets[3*i+2]);dummy.rotation.y=p.yaw;dummy.scale.set(p.sx,p.sy,p.sz);dummy.updateMatrix();
       bounds.union(box.copy(proto.geometry.boundingBox).applyMatrix4(dummy.matrix));
      }
      geometry.setAttribute('wgOffset',new THREE.InstancedBufferAttribute(offsets,3));
      geometry.setAttribute('wgScale',new THREE.InstancedBufferAttribute(scales,3));
      geometry.setAttribute('wgRotation',new THREE.InstancedBufferAttribute(rotations,2));
      if(clipped)installChunkClipBounds(geometry,record.cx,record.cz,items.length);
      geometry.instanceCount=items.length;geometry.boundingBox=bounds;geometry.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
      mesh=new THREE.Mesh(geometry,proto.material);
      installInstanceRaycast(mesh,proto.geometry,items,record.cx,record.cz);
     }
     if(proto.nearBounds){
      const near=new THREE.InstancedBufferAttribute(new Float32Array(items.length*4),4);
      items.forEach((item,index)=>setNearTreeInstanceBounds(near,index,item,proto.nearBounds,record.cx,record.cz));
      mesh.geometry.setAttribute('wgNearBounds',near);
      const starts=new THREE.InstancedBufferAttribute(new Float32Array(items.length),1);
      items.forEach((item,index)=>starts.setX(index,record.nearFadeStarts?.get(item.id)??0));
      mesh.geometry.setAttribute('wgNearStart',starts);mesh.userData.wgNearSourceBounds=proto.nearBounds;
      if(instanceContract!=='native')packWebGpuStaticVertexLayout(mesh.geometry);
     }
     mesh.position.set(record.cx*48,0,record.cz*48);mesh.receiveShadow=true;mesh.castShadow=true;
     if(base.artBounds)Object.assign(mesh.userData,base.artBounds);
     mesh.userData.nativePropSlot=slot;mesh.userData.wgVisibleItems=items;mesh.userData.spatialChunk=`${record.cx},${record.cz}`;
     registerMesh(mesh);
     meshSources.set(mesh,{prototype:base,level,items:JSON.stringify(items),geometry:mesh.geometry,material:mesh.material,
      baseGeometry:base.geometry,baseMaterial:base.material,waterGeometry:base.water?.geometry,waterMaterial:base.water?.material,
      castShadow:mesh.castShadow,receiveShadow:mesh.receiveShadow});
     next.push(mesh);
    }
    if(base.water)next.push(buildAssetWaterMesh(record,slot,base,all,dummy));
   }
  }
  catch(error){for(const mesh of next)disposeMesh(mesh);throw error;}
  if(coordinator)for(const mesh of next)applyMeshMask(mesh,record,suppressed);
  return next;
 }
 // A model needed only by the still-visible older revision must be admitted
 // separately; replacing record.pending would cancel the incoming revision.
 function requestVisibleExtra(record,removed){
  const snapshot=record.visibleSnapshot;if(!coordinator||closed||!snapshot||record.visibleExtra||record.publicationEpoch===snapshot.publicationEpoch&&record.publicationRevision===snapshot.publicationRevision&&record.publicationOrder===snapshot.publicationOrder)return;
  const slots=new Set();for(let slot=0;slot<slotCount;slot++){if(!prototypes?.[slot])continue;const represented=new Set(snapshot.represented[slot].map(item=>item.id));if(snapshot.instances[slot].some(item=>!removed.has(item.id)&&!snapshot.culled?.[slot]?.has(item.id)&&!represented.has(item.id)))slots.add(slot);}if(!slots.size)return;
  const meshes=buildMeshes(snapshot,removed,slots),group=new THREE.Group(),controller=new AbortController(),pending={meshes,group,controller};group.userData.wgBiomeGroup=true;for(const mesh of meshes)group.add(mesh);record.visibleExtra=pending;prioritizeCheckpointPart(pending);
  const key=`${record.cx},${record.cz}`,current=()=>!closed&&chunks.get(key)===record&&record.visibleSnapshot===snapshot&&record.visibleExtra===pending&&!controller.signal.aborted;
  const rollback=()=>{if(group.parent===scene)group.removeFromParent();};
  const failed=error=>{if(!current())return;cancelVisibleExtra(record);failure=String(error?.message??error);onError(error);};
  try{const withdraw=coordinator.offer({key,revision:snapshot.publicationRevision,epoch:snapshot.publicationEpoch,...(snapshot.publicationOrder===undefined?{}:{publicationOrder:snapshot.publicationOrder}),side:'biome',object:group,signal:controller.signal,attach(){try{if(!current())throw new DOMException('Visible biome restoration cancelled','AbortError');if(meshes.length)scene.add(group);if(!current())throw new DOMException('Visible biome restoration cancelled','AbortError');}catch(error){rollback();throw error;}},rollback,finalize(){if(!current())throw new DOMException('Visible biome restoration cancelled','AbortError');record.visibleExtra=null;for(const mesh of meshes)meshLeases.get(mesh)?.commit();record.meshes.push(...meshes);for(const slot of slots)snapshot.represented[slot]=[];for(const mesh of record.meshes)if(slots.has(mesh.userData.nativePropSlot)&&!mesh.userData.nativeFluid&&mesh.userData.wgVisibleItems)snapshot.represented[mesh.userData.nativePropSlot].push(...mesh.userData.wgVisibleItems);return ()=>{const owner=chunks.get(key);if(!closed&&owner?.visibleSnapshot===snapshot){maskVisible(owner,suppressed());notifyFarPublished(owner);}};},onError:failed});if(typeof withdraw!=='function')throw TypeError('Invalid biome coordinator withdrawal');if(current())pending.withdraw=withdraw;else withdraw();}catch(error){failed(error);}
 }
 // A fade starts only after the replacement has been admitted. Previously unseen
 // instances use the already loaded texture immediately; rebuilt instances retain
 // their original start time, including across LOD and suppression updates.
 function publishNearFades(record,next,old){
  const starts=record.nearFadeStarts??=new Map(),original=new Set();
  for(const mesh of old)if(!mesh.geometry.getAttribute('wgNearStart'))for(const item of mesh.userData.wgVisibleItems??[])original.add(item.id);
  const now=Math.fround(fluidClock.value),removed=suppressed(),paused=!!state.pauses?.length;
  for(const mesh of next){
   const fade=mesh.geometry.getAttribute('wgNearStart');if(!fade)continue;
   const visible=(mesh.userData.wgVisibleItems??[]).filter(item=>!removed.has(item.id));
   for(const [index,item] of visible.entries()){
    if(!starts.has(item.id)){
     // The camera can approach while paused. Publish the admitted detail at its
     // distance weight when the simulation cannot advance a new texture fade.
     const start=original.has(item.id)&&!paused?now:now-.35;
     starts.set(item.id,Math.fround(start));
    }
    fade.setX(index,starts.get(item.id));
   }
   fade.needsUpdate=true;
  }
 }
 function finalizeBiomeMeshes(record,removed,onlySlots,next,split=false,sourceSequence=record.sequence,sourceOrder=record.publicationOrder,retained=new Set()){const hadPrior=record.meshes.length>0,old=onlySlots?[]:record.meshes.filter(mesh=>!retained.has(mesh));record.meshes=onlySlots?[...record.meshes,...next]:next;if(!onlySlots||!hadPrior)record.lodKey=next.lodKey;if(coordinator){cancelVisibleExtra(record);const key=`${record.cx},${record.cz}`,represented=Array.from({length:slotCount},()=>[]);indexProps(visiblePropChunks,key,record.visibleSnapshot?.instances,false);for(const mesh of record.meshes)if(!mesh.userData.nativeFluid&&mesh.userData.wgVisibleItems)represented[mesh.userData.nativePropSlot].push(...mesh.userData.wgVisibleItems);const culled=record.instances.map((items,slot)=>{if(!prototypes?.[slot]||(treeGroups[slot]!==1&&!decorationLod(slot)))return new Set();const visible=new Set(lodGroups(slot,items).flatMap(group=>group.items.map(item=>item.id)));return new Set(items.filter(item=>!visible.has(item.id)).map(item=>item.id));});record.visibleSnapshot={cx:record.cx,cz:record.cz,instances:record.instances,represented,culled,nearFadeStarts:record.nearFadeStarts,epoch:record.epoch,publicationEpoch:record.publicationEpoch,publicationRevision:record.publicationRevision,publicationOrder:record.publicationOrder,sequence:record.sequence,sourceRevision:record.sourceRevision,incomplete:false};indexProps(visiblePropChunks,key,record.visibleSnapshot.instances,true);}let retired=false,notified=false;const errors=[];const retire=()=>{if(retired)return;publishNearFades(record,next.filter(mesh=>!retained.has(mesh)),old);if(!onlySlots&&record.nearFadeStarts?.size){const live=new Set(record.instances.flatMap(items=>items.map(item=>item.id)));for(const id of record.nearFadeStarts.keys())if(!live.has(id))record.nearFadeStarts.delete(id);}for(const mesh of next)if(!retained.has(mesh))meshLeases.get(mesh)?.commit();retired=true;for(const mesh of old)try{retireMesh(mesh);}catch(error){errors.push(error);}};const notify=()=>{if(notified)return;notified=true;if(!closed&&chunks.get(`${record.cx},${record.cz}`)===record){try{publishTrees(record,removed);onGroundContactChange?.({kind:'replace',sequence:sourceSequence,epoch:record.epoch,revision:record.sourceRevision,...(sourceOrder===undefined?{}:{publicationOrder:sourceOrder}),payload:{cx:record.cx,cz:record.cz,instances:record.instances.map((items,slot)=>prototypes?.[slot]?items.filter(item=>!removed.has(item.id)):[]),radii:prototypes.map(proto=>{const box=proto?.originalGeometry?.boundingBox;return box?Math.max(box.max.x-box.min.x,box.max.z-box.min.z)*.5:null;})}});}catch(error){errors.push(error);}try{onSelectableChange?.();notifyFarPublished(record);}catch(error){errors.push(error);}scheduleLodRefresh();scheduleNear();}for(const error of errors){failure=String(error?.message??error);try{onError(error);}catch{}}};return split?{retire,notify}:()=>{retire();notify();};}
 function staleFirstLod(record,pending,next){if(record.meshes.length||next.lodKey===lodKey(record,suppressed()))return false;cancelPending(record);queueMicrotask(()=>{if(!closed&&chunks.get(`${record.cx},${record.cz}`)===record&&!record.pending)rebuild(record,suppressed());});return true;}
 function rebuild(record,suppressed,onlySlots=null,staged=null,lodOnly=false){
  if(!prototypes||closed)return;invalidateFar(record,lodOnly?'camera':'rebuild');const hadPending=!!record.pending;cancelPending(record);if(hadPending||coordinator)onlySlots=null;if(coordinator&&record.instances.some((items,slot)=>!prototypes[slot]&&items.some(item=>!suppressed.has(item.id))))return;if(coordinator)record.coordinatorBuilt=true;const next=staged?.next??buildMeshes(record,suppressed,onlySlots),group=staged?.group??(pipelineAdmission?new THREE.Group():null);if(staged)staged.consumed=true;else if(group){group.userData.wgBiomeGroup=true;for(const mesh of next)group.add(mesh);}
  // Keep the old revision intact until every incoming mesh can be attached.
  // Notifications are delayed until ownership of the pending set is cleared:
  // a callback may synchronously trigger another rebuild or close the owner.
  function rollback(){if(group){if(group.parent===scene)group.removeFromParent();}else for(const mesh of next)if(mesh.parent===scene)mesh.removeFromParent();}
  function attach(){const assertCurrent=()=>{if(coordinator&&(closed||record.pending!==pending||request.signal.aborted))throw new DOMException('Biome publication cancelled','AbortError');};try{if(group){assertCurrent();if(next.length)scene.add(group);assertCurrent();}else for(const mesh of next){assertCurrent();scene.add(mesh);assertCurrent();}}catch(error){rollback();throw error;}}
  const sourceSequence=Math.max(record.sequence,confirmedSequence),sourceOrder=record.publicationOrder;const finalize=()=>finalizeBiomeMeshes(record,suppressed,onlySlots,next,false,sourceSequence,sourceOrder);
  if(!coordinator&&(!pipelineAdmission||!next.length)){try{attach();}catch(error){for(const mesh of next)disposeMesh(mesh);throw error;}finalize()();return;}
  const request=new AbortController(),pending={controller:request,meshes:next,group,lodOnly,lodKey:next.lodKey};record.pending=pending;prioritizeCheckpointPart(pending);
  if(coordinator){const key=`${record.cx},${record.cz}`,current=()=>!closed&&record.pending===pending&&!request.signal.aborted,failed=error=>{if(!current())return;cancelPending(record);failure=String(error?.message??error);onError(error);};let finalized=null;try{const withdraw=coordinator.offer({key,revision:record.publicationRevision,epoch:record.publicationEpoch,...(record.publicationOrder===undefined?{}:{publicationOrder:record.publicationOrder}),side:'biome',object:group,signal:request.signal,attach(){if(!current()||staleFirstLod(record,pending,next))throw new DOMException('Biome publication cancelled','AbortError');attach();},rollback,finalize(){if(!current())throw new DOMException('Biome publication cancelled','AbortError');finalized={meshes:record.meshes,snapshot:record.visibleSnapshot,lodKey:record.lodKey};record.pending=null;return finalize();},rollbackFinalized(){if(!finalized)return;if(closed||chunks.get(key)!==record||record.pending)throw Error('Biome ownership changed during rollback');const previous=finalized;finalized=null;indexProps(visiblePropChunks,key,record.visibleSnapshot?.instances,false);record.meshes=previous.meshes;record.visibleSnapshot=previous.snapshot;record.lodKey=previous.lodKey;indexProps(visiblePropChunks,key,record.visibleSnapshot?.instances,true);if(!request.signal.aborted)record.pending=pending;else{const release=()=>{for(const mesh of next)disposeMesh(mesh);};if(typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(group,release);else release();}},onError:failed});if(typeof withdraw!=='function')throw TypeError('Invalid biome coordinator withdrawal');if(current())pending.withdraw=withdraw;else withdraw();}catch(error){failed(error);}return;}
  const publish=()=>{if(closed||record.pending!==pending||request.signal.aborted||staleFirstLod(record,pending,next))return;attach();record.pending=null;finalize()();};
  Promise.resolve().then(()=>typeof pipelineAdmission.prepareAndPublish==='function'?pipelineAdmission.prepareAndPublish(group,{signal:request.signal},publish):Promise.resolve(pipelineAdmission.prepare(group,{signal:request.signal})).then(publish)).catch(error=>{if(closed||record.pending!==pending||request.signal.aborted)return;cancelPending(record);failure=String(error?.message??error);onError(error);});
 }
 function suppressed(){return new Set(state.suppressed??[]);}
 function indexProps(index,key,instances,add){for(const list of instances??[])for(const item of list){let owners=index.get(item.id);if(add){if(!owners)index.set(item.id,owners=new Set());owners.add(key);}else if(owners){owners.delete(key);if(!owners.size)index.delete(item.id);}}}
 function demandedSlots(){const result=new Set(),removed=suppressed();for(const entry of chunks.values())for(let slot=0;slot<slotCount;slot++)if(entry.instances[slot].some(item=>!removed.has(item.id))||coordinator&&entry.visibleSnapshot?.instances[slot].some(item=>!removed.has(item.id)))result.add(slot);return [...result];}
 function slotDemanded(slot){const removed=suppressed();for(const entry of chunks.values())if(entry.instances[slot].some(item=>!removed.has(item.id))||coordinator&&entry.visibleSnapshot?.instances[slot].some(item=>!removed.has(item.id)))return true;return false;}
 function sync(sequence=confirmedSequence,{suppressionChanged=true}={}){if(closed)return;if(!Number.isSafeInteger(sequence)||sequence<confirmedSequence||typeof suppressionChanged!=='boolean')throw Error('Invalid biome sequence');confirmedSequence=sequence;if(!confirmedClock&&Number.isFinite(state.elapsed)&&state.elapsed>=0)fluidClock.value=state.elapsed;if(!suppressionChanged&&suppressionKey!=='')return;const key=JSON.stringify(state.suppressed??[]);if(key===suppressionKey)return;suppressionKey=key;const removed=suppressed(),affected=new Set();for(const id of suppressionSnapshot)if(!removed.has(id))for(const index of [propChunks,visiblePropChunks])for(const chunk of index.get(id)??[])affected.add(chunk);for(const id of removed)if(!suppressionSnapshot.has(id))for(const index of [propChunks,visiblePropChunks])for(const chunk of index.get(id)??[])affected.add(chunk);suppressionSnapshot=removed;if(prototypes)for(const chunk of affected){const entry=chunks.get(chunk);if(entry){invalidateFar(entry,'suppression');if(coordinator){cancelVisibleExtra(entry);maskVisible(entry,removed);}rebuild(entry,removed);if(coordinator)requestVisibleExtra(entry,removed);}}if((demandDriven||coordinator)&&affected.size)scheduleDemand();}
 const ready=(async()=>{
  const pack=biomePack??await (await load(`/content/biome-${BIOME_IDS[state.biome]}.json`)).json();ensure();const buffer=await bytes(pack.binary.url);ensure();
  const cache=new Map(),remember=(map,key,load)=>{if(!map.has(key)){const promise=Promise.resolve().then(load);map.set(key,promise);promise.catch(()=>{if(map.get(key)===promise)map.delete(key);});}return map.get(key);},loadTexture=(url,color)=>remember(cache,url+':'+color,()=>image(url,color));
  function nearTexture(url,color,native){
   if(!nativeBc7||!color||!native||native.source!==url||typeof native.url!=='string'||!native.url||!/^[a-f0-9]{64}$/.test(native.sha256??'')||!Number.isSafeInteger(native.width)||native.width<1||!Number.isSafeInteger(native.height)||native.height<1)return loadTexture(url,color);
   const key='native-bc7:'+native.url+':'+native.sha256;return remember(cache,key,async()=>{try{
    const data=await bc7Loader(assetUrl(native.url),{signal:controller.signal,sha256:native.sha256});ensure();
    const count=Math.floor(Math.log2(Math.max(native.width,native.height)))+1;
    if(data.width!==native.width||data.height!==native.height||data.colorSpace!==THREE.SRGBColorSpace||data.minFilter!==THREE.LinearMipmapLinearFilter||data.magFilter!==THREE.LinearFilter||data.generateMipmaps!==false||!Array.isArray(data.mipmaps)||data.mipmaps.length!==count||data.mipmaps.some((mip,index)=>{const w=Math.max(1,Math.floor(native.width/2**index)),h=Math.max(1,Math.floor(native.height/2**index));return mip.width!==w||mip.height!==h||mip.length!==Math.ceil(w/4)*Math.ceil(h/4)*16;}))throw Error('Invalid biome BC7 texture layout');
    const texture=createPreparsedBc7Texture(data);texture.flipY=false;return own(texture);
   }catch(error){if(closed||controller.signal.aborted)throw error;return loadTexture(url,color);}});
  }
  async function textureSet(entries){return Object.fromEntries(await Promise.all(entries.map(async t=>[t.role,await loadTexture(t.base64.url,t.role==='baseColor')])));}
  const sets=new Map(),getSet=index=>remember(sets,index===undefined?'base':index,()=>textureSet(index===undefined?pack.textures:pack.textureSets[index]));const types={'<f4':Float32Array,'<u2':Uint16Array,'<u4':Uint32Array},attribute=desc=>new types[desc.type](buffer,desc.offset,desc.count);
  // Source geometries are requested only by a future visible LOD batch. They
  // belong to this provider and are not admission certificates: the actual
  // batch and its original-texture material must still be admitted together.
  const lodSources=new Map();loadLodSource=(slot,level)=>{ensure();if(!Number.isInteger(slot)||slot<0||slot>=slotCount||!Number.isInteger(level)||level<1||level>=pack.assets[slot]?.lods?.length)throw TypeError('Invalid biome LOD source');const key=slot+':'+level,old=lodSources.get(key);if(old)return old;const asset=pack.assets[slot],lod=asset.lods[level],geometry=new THREE.BufferGeometry();try{geometry.setAttribute('position',new THREE.BufferAttribute(attribute(lod.position),3));geometry.setAttribute('normal',new THREE.BufferAttribute(attribute(lod.normal),3));geometry.setAttribute('uv',new THREE.BufferAttribute(attribute(lod.uv),2));geometry.setIndex(new THREE.BufferAttribute(attribute(lod.index),1));geometry.computeBoundingBox();geometry.computeBoundingSphere();removeReviewedTreeTriangles(geometry,asset.geometryCleanup?.removedTriangles?.[level]);}catch(error){geometry.dispose();throw error;}own(geometry);const result=Object.freeze({slot,level,geometry,textureSet:asset.textureSet??null,group:pack.profile?.assetGroups?.[slot]??SLOTS[slot].g});lodSources.set(key,result);return result;};
  if(initialSlots===null&&!demandDriven)await Promise.all([getSet(undefined),...(pack.textureSets??[]).map((_,index)=>getSet(index))]);ensure();
  treeGroups=pack.assets.map((asset,slot)=>pack.profile?.assetGroups?.[slot]??SLOTS[slot].g);prototypes=Array(slotCount).fill(null);
  // Request enhanced maps only after the original 3D batch is visible, and
  // only while at least one represented tree enters its authored near range.
  // These downloads run independently of the queue that loads other slots.
  const nearBusy=new Set(),nearAttempts=new Map(),nearWaiting=new Set();
  function nearVisible(slot){const proto=prototypes?.[slot],distance=pack.assets[slot]?.nearTextures?.distance;if(!proto||!Number.isFinite(distance)||distance<=0)return false;const eye=lodEye??initialLodEye?.()??null;if(eye!==null&&(!Array.isArray(eye)||eye.length!==3||!eye.every(Number.isFinite)))throw TypeError('Invalid initial biome LOD camera');const bounds=proto.originalGeometry.boundingBox,size=bounds.getSize(new THREE.Vector3()),centerY=(bounds.min.y+bounds.max.y)/2,removed=suppressed();for(const record of chunks.values())for(const mesh of record.meshes){if(mesh.userData.nativePropSlot!==slot||mesh.userData.nativeFluid||!mesh.visible)continue;for(const p of mesh.userData.wgVisibleItems??[]){if(removed.has(p.id))continue;if(!eye)return true;const radius=Math.max(size.x*p.sx,size.z*p.sz)*.25;if(Math.max(0,Math.hypot(p.x-eye[0],p.y+centerY*p.sy-eye[1],p.z-eye[2])-radius)<distance)return true;}}return false;}
  scheduleNear=()=>{if(closed||!initialized)return;for(const slot of nearFallbacks){if(nearBusy.has(slot)||nearWaiting.has(slot)||(nearAttempts.get(slot)??0)>=2||!nearVisible(slot))continue;nearBusy.add(slot);nearAttempts.set(slot,(nearAttempts.get(slot)??0)+1);Promise.resolve().then(()=>loadAdditional([slot],{upgrade:true})).then(()=>{if(!closed&&nearFallbacks.has(slot)&&!nearVisible(slot))nearAttempts.delete(slot);},error=>{if(closed||controller.signal.aborted)return;onError(error);if((nearAttempts.get(slot)??0)<2){nearWaiting.add(slot);if(nearRetry===null)nearRetry=setTimeout(()=>{nearRetry=null;nearWaiting.clear();scheduleNear();},250);}}).finally(()=>{nearBusy.delete(slot);});}};
  // Chunks can arrive before the catalogue. Publish their empty or incomplete
  // tree metadata now, even if no visible slot ever needs to be loaded.
  if(onCameraTreeChunk&&!coordinator){const removed=suppressed();for(const entry of chunks.values())publishTrees(entry,removed);}
  loadAdditional=async (slots,{upgrade=false}={})=>{const pending=slots.filter(slot=>upgrade?nearFallbacks.has(slot):!prototypes[slot]),next=[],inputs=await Promise.all(pending.map(async slot=>{const asset=pack.assets[slot],maps={...await getSet(asset.textureSet)},originalMaps={...maps};let nearData=null;if(asset.nearTextures){if(upgrade)nearData=await Promise.all([bytes(asset.nearTextures.cornerUV),Promise.all(Object.entries(asset.nearTextures.textures).map(async([role,url])=>[role,await nearTexture(url,role==='baseColor',asset.nearTextures.nativeTextures?.[role])]))]);else nearFallbacks.add(slot);}return {slot,asset,maps,originalMaps,nearData};}));ensure();for(const {slot,asset,maps,originalMaps,nearData} of inputs){if(upgrade&&!nearVisible(slot))continue;
   const lod=asset.lods[0],factor=pack.material.baseColorFactor??[1,1,1,1],geometry=own(new THREE.BufferGeometry());geometry.setAttribute('position',new THREE.BufferAttribute(attribute(lod.position),3));geometry.setAttribute('normal',new THREE.BufferAttribute(attribute(lod.normal),3));geometry.setAttribute('uv',new THREE.BufferAttribute(attribute(lod.uv),2));geometry.setIndex(new THREE.BufferAttribute(attribute(lod.index),1));geometry.computeBoundingBox();geometry.computeBoundingSphere();let selected=geometry;
   if(nearData){const [uv,entries]=nearData;selected=own(nearTreeGeometry(geometry,new Float32Array(uv)));for(const [role,near] of entries){const copy=own(near.clone());copy.channel=1;copy.needsUpdate=true;maps[role]=copy;}}
   removeReviewedTreeTriangles(selected,asset.geometryCleanup?.removedTriangles?.[0]);if(selected!==geometry)removeReviewedTreeTriangles(geometry,asset.geometryCleanup?.removedTriangles?.[0]);
   const surface=describeSurface({...asset,name:asset.name??'',group:pack.profile?.assetGroups?.[slot]??SLOTS[slot].g},0,pack.biomeId??BIOME_IDS[state.biome]);
   // The whole material is shared only when bindings and every configured
   // surface value are identical; each chunk still owns its instance buffer.
   // Near-tree texture clones keep their distinct channel and bindings.
   const key=JSON.stringify([maps.baseColor?.id??null,maps.normal?.id??null,maps.metallicRoughness?.id??null,surface.params[0],surface.params[1],factor,asset.doubleSidedFoliage?THREE.DoubleSide:THREE.FrontSide,pack.material.normalScale??.6,nativeAssetClipRequired(slot,state.biome)]);let material=shareCompatibleMaterials?materials.get(key):null;
   if(!material){const clipped=nativeAssetClipRequired(slot,state.biome),shadowCutout=clipped||!!maps.baseColor,nearBlend=!!nearData&&!!asset.nearTextures.textures.baseColor,recipe=biomeSurfaceRecipe({instanceContract,clip:clipped,shadowCutout,nearBlend,side:asset.doubleSidedFoliage?THREE.DoubleSide:THREE.FrontSide,map:maps.baseColor??null,normalMap:maps.normal??null,roughnessMap:maps.metallicRoughness??null}),Material=recipe.structural.nodeMaterial?MeshStandardNodeMaterial:THREE.MeshStandardMaterial;material=own(new Material({map:maps.baseColor,normalMap:maps.normal,roughnessMap:maps.metallicRoughness,metalnessMap:maps.metallicRoughness,roughness:surface.params[0],metalness:surface.params[1],...recipe.structural.state,opacity:factor[3]}));if(positionNode)material.positionNode=positionNode;if(artOutput)material.outputNode=artOutput;if(clipped)material.opacityNode=chunkClipOpacity;if(shadowCutout)material.castShadowNode=biomeShadowCutout(maps.baseColor??null,{clip:clipped}).node;material.color.fromArray(factor);material.normalScale.setScalar(pack.material.normalScale??.6);if(nearBlend)configureWebGpuNearTree(material,{originalColor:originalMaps.baseColor,originalPacked:originalMaps.metallicRoughness??null,nearPacked:maps.metallicRoughness??null,blendStart:asset.nearTextures.blendStart,blendEnd:asset.nearTextures.blendEnd,instanceData:true,fadeClock:fluidClock});if(shareCompatibleMaterials)materials.set(key,material);}let water=null;if(slot===19&&asset.water){const waterGeometry=own(nativeAssetWater(asset));
   const assetShore=!fluidMaterial&&state.biome==='volcanes';
   if(assetShore)installAssetWaterEdgeDistance(waterGeometry);
   const color=pack.profile?.colors?.water??'#366f75',waterMaterial=fluidMaterial??own(state.biome==='volcanes'?createWebGpuLavaMaterial({color,seed:lavaWorldSeed(state.seed),clockNode:fluidClock,assetShore}):new MeshBasicNodeMaterial({color,side:THREE.DoubleSide,alphaTest:.35,toneMapped:false}));if(!fluidMaterial&&!assetShore)waterMaterial.opacityNode=chunkClipOpacity;water={geometry:waterGeometry,material:waterMaterial};}const bounds=geometry.boundingBox,size=bounds.getSize(new THREE.Vector3()),group=pack.profile?.assetGroups?.[slot]??SLOTS[slot].g;
   const artBounds=artOutput?{artMinCrown:new THREE.Vector4(bounds.min.x,bounds.min.y,bounds.min.z,group===0?.68:.43),artSizeLeaf:new THREE.Vector4(size.x,size.y,size.z,surface.params[2]),artWetGlow:new THREE.Vector2(surface.params[3],pack.material.volcanicGlow??0)}:null;
   next.push([slot,{artBounds,geometry:selected,originalGeometry:geometry,originalMaps,material,water,lodCount:usableLodCount(asset.lods),role:asset.role,nearDistance:nearData&&asset.nearTextures.textures.baseColor?asset.nearTextures.distance:null,nearBounds:nearData&&asset.nearTextures.textures.baseColor?selected.boundingBox:null}]);
  }
  ensure();for(const [slot,prototype] of next){prototypes[slot]=prototype;if(upgrade)nearFallbacks.delete(slot);}if(next.length){const removed=suppressed(),added=new Set(next.map(([slot])=>slot));for(const entry of chunks.values()){if([...added].some(slot=>entry.instances[slot].some(item=>!removed.has(item.id))))rebuild(entry,removed,upgrade?null:added);if(coordinator&&[...added].some(slot=>entry.visibleSnapshot?.instances[slot].some(item=>!removed.has(item.id))))requestVisibleExtra(entry,removed);}}return true;};
  await loadAdditional(initialSlots??(demandDriven?[]:Array.from({length:slotCount},(_,slot)=>slot)));if(coordinator){const removed=suppressed();for(const entry of chunks.values())if(!entry.pending&&!entry.coordinatorBuilt)rebuild(entry,removed);}initialized=true;scheduleNear();return true;
 })().catch(error=>{if(!closed){failure=String(error?.message??error);onError(error);}return false;});
 let loadQueue=ready;function recoverLoad(task){loadQueue=task.then(value=>{loadFailure=null;return value;},error=>{if(!closed){loadFailure=String(error?.message??error);onError(error);}return initialized;});return task;}function requestSlots(slots){if(!Array.isArray(slots)||slots.some(slot=>!Number.isInteger(slot)||slot<0||slot>=slotCount))return Promise.reject(TypeError('Invalid biome slots'));const requested=[...new Set(slots)];const task=loadQueue.then(ok=>{if(!ok)throw Error(failure??loadFailure??'Biome props unavailable');ensure();return loadAdditional(requested);});return recoverLoad(task);}
 // A transient texture/network failure must not leave an unchanged visible
 // chunk permanently empty. Retry once off the render loop; further attempts
 // require a new world change or an explicit request, avoiding a retry storm.
 let demandQueued=false,demandRetry=null,demandRetried=false;function scheduleDemand(){if(closed||demandQueued)return;demandQueued=true;const task=loadQueue.then(async ok=>{demandQueued=false;if(!ok)throw Error(failure??loadFailure??'Biome props unavailable');ensure();for(const slot of demandedSlots()){if(slotDemanded(slot))await loadAdditional([slot]);}return true;});recoverLoad(task);void task.then(()=>{demandRetried=false;if(demandRetry!==null){clearTimeout(demandRetry);demandRetry=null;}},()=>{if(!closed&&initialized&&!demandRetried&&demandRetry===null){demandRetried=true;demandRetry=setTimeout(()=>{demandRetry=null;scheduleDemand();},250);}});}
 function revisionInput(payload,revision,metadata,options={},readmission=false){const {publicationEpoch=metadata?.epoch??null,publicationRevision=revision,publicationOrder}=options;if(publicationOrder!==undefined&&(!Number.isSafeInteger(publicationOrder)||publicationOrder<1))throw TypeError('Invalid biome publication order');if(!Number.isSafeInteger(publicationRevision)||publicationRevision<1)throw TypeError('Invalid biome publication revision');if(publicationEpoch!==null&&(typeof publicationEpoch!=='string'||!publicationEpoch))throw TypeError('Invalid biome publication epoch');if(closed)throw Error('Biome props disposed');if(!payload?.instances){if(coordinator)throw TypeError('Coordinated biome instances unavailable');return null;}const key=`${payload.cx},${payload.cz}`,previous=versions.get(key);if(readmission&&revision!==previous)return null;if(previous!==undefined&&revision<=previous){const base=chunks.get(key);if(!readmission||revision!==previous||!base||base.epoch!==metadata?.epoch||!Number.isSafeInteger(metadata?.sequence)||metadata.sequence!==base.sequence)return null;if(base.sourceInstancesSnapshot===null||base.sourceInstancesSnapshot===undefined)throw Error('Biome readmission evidence unavailable');if(base.sourceInstancesSnapshot!==JSON.stringify(base.instances)||base.sourceInstancesSnapshot!==JSON.stringify(payload.instances))throw Error('Biome readmission payload changed');}if(!Array.isArray(payload.instances)||payload.instances.length!==20||payload.instances.some(list=>!Array.isArray(list)||list.some(item=>typeof item?.id!=='string')))throw TypeError('Invalid biome instances');return {key,publicationEpoch,publicationRevision,publicationOrder};}
 function applyRevision(payload,revision,metadata,input,staged=null){const {key,publicationEpoch,publicationRevision,publicationOrder}=input,old=chunks.get(key);if(old){invalidateFar(old,'revision');cancelPending(old);cancelVisibleExtra(old);indexProps(propChunks,key,old.instances,false);}const entry={cx:payload.cx,cz:payload.cz,instances:payload.instances,sourceInstancesSnapshot:captureInstances(payload.instances,key),meshes:old?.meshes??[],visibleSnapshot:old?.visibleSnapshot??null,nearFadeStarts:old?.nearFadeStarts??new Map(),pending:null,epoch:metadata?.epoch??null,publicationEpoch,publicationRevision,publicationOrder,sequence:metadata?.sequence??confirmedSequence,sourceRevision:revision};if(old){old.meshes=[];old.sourceInstancesSnapshot=null;}chunks.set(key,entry);indexProps(propChunks,key,entry.instances,true);versions.set(key,revision);if(prototypes){const removed=suppressed();rebuild(entry,removed,null,staged);if(coordinator)requestVisibleExtra(entry,removed);}if(demandDriven||coordinator&&entry.visibleSnapshot?.incomplete)scheduleDemand();}
 // The payload and instance buffers belong exclusively to this token until
 // consumed. Preparation allocates CPU-side meshes but does not publish or
 // certify GPU admission, and commit is not a multi-chunk transaction.
 function retainableMesh(mesh){
  const source=meshSources.get(mesh),prototype=prototypes?.[mesh.userData.nativePropSlot];
  return !!source&&source.prototype===prototype&&source.baseGeometry===prototype?.geometry&&source.baseMaterial===prototype?.material&&source.waterGeometry===prototype?.water?.geometry&&source.waterMaterial===prototype?.water?.material&&mesh.geometry===source.geometry&&mesh.material===source.material&&mesh.castShadow===source.castShadow&&mesh.receiveShadow===source.receiveShadow&&mesh.visible&&mesh.layers.mask===1;
 }
 function retainedSlots(base,instances,epoch,removed){
  const slots=new Set();
  if(!base||base.epoch!==epoch||base.pending||base.visibleExtra||!base.visibleSnapshot||base.visibleSnapshot.incomplete||base.visibleSnapshot.sourceRevision!==base.sourceRevision)return slots;
  for(let slot=0;slot<slotCount;slot++){
   if(JSON.stringify(base.instances[slot])!==JSON.stringify(instances[slot]))continue;
   const meshes=base.meshes.filter(mesh=>mesh.userData.nativePropSlot===slot),groups=lodGroups(slot,instances[slot]);
   if(prototypes[slot]?.water&&instances[slot].length)groups.push({level:null,items:instances[slot]});
   if(meshes.length!==groups.length)continue;
   const retained=groups.every(({level,items})=>{
    const stamp=JSON.stringify(items),mask=JSON.stringify(items.filter(item=>!removed.has(item.id)));
    const [mesh,...duplicates]=meshes.filter(mesh=>{
     const source=meshSources.get(mesh);
     return source?.prototype===prototypes[slot]&&source.level===level&&source.items===stamp;
    });
    const parent=mesh?.parent;
    return !!mesh&&!duplicates.length&&meshSources.get(mesh).mask===mask&&parent?.parent===scene&&
      parent.visible&&parent.layers.mask===1&&parent.children.every(retainableMesh);
   });
   if(retained)slots.add(slot);
  }
  return slots;
 }
 function prepareRevision(payload,revision,metadata=null,options={},readmission=false){const input=revisionInput(payload,revision,metadata,options,readmission);if(!input||!coordinator||!prototypes)return null;if(options.suppressed!==undefined&&(!Array.isArray(options.suppressed)||options.suppressed.some(id=>typeof id!=='string')))throw TypeError('Invalid prepared biome suppression');const removed=options.suppressed===undefined?suppressed():new Set(options.suppressed);if(payload.instances.some((items,slot)=>!prototypes[slot]&&items.some(item=>!removed.has(item.id))))return null;
  const {key,publicationEpoch,publicationRevision,publicationOrder}=input,base=chunks.get(key),baseVersion=versions.get(key),slots=prototypes.slice(),instances=payload.instances,cx=payload.cx,cz=payload.cz,record={cx,cz,instances,nearFadeStarts:base?.nearFadeStarts??new Map()},retaining=options.retainUnchangedSlots===true&&!readmission?retainedSlots(base,instances,metadata?.epoch??null,removed):new Set(),retained=new Set((base?.meshes??[]).filter(mesh=>retaining.has(mesh.userData.nativePropSlot))),fresh=buildMeshes(record,removed,retaining.size?new Set(Array.from({length:slotCount},(_,slot)=>slot).filter(slot=>!retaining.has(slot))):null),next=Object.assign([...fresh,...retained],{lodKey:fresh.lodKey}),group=new THREE.Group(),stage={next,group,consumed:false},readmissionInstances=readmission?base.sourceInstancesSnapshot:null;group.userData.wgBiomeGroup=true;for(const mesh of fresh)group.add(mesh);const retainedParents=[...new Set([...retained].map(mesh=>mesh.parent))],baseStamp=retained.size?JSON.stringify(base.instances):null,nextStamp=retained.size?JSON.stringify(instances):null;let phase='prepared',entry=null,external=null;
  // Prepared meshes retain their source geometry/materials in this owner. A later
  // near-texture upgrade does not invalidate them; refresh their LOD after commit.
  const release=()=>{const dispose=()=>{for(const mesh of fresh)disposeMesh(mesh);};if(external&&typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(group,dispose);else dispose();},valid=()=>!closed&&payload.cx===cx&&payload.cz===cz&&payload.instances===instances&&(!retained.size||JSON.stringify(base.instances)===baseStamp&&JSON.stringify(instances)===nextStamp&&[...retained].every(mesh=>base.meshes.includes(mesh)&&mesh.parent&&retainedParents.includes(mesh.parent)))&&(!readmission||JSON.stringify(payload.instances)===readmissionInstances&&base?.sourceInstancesSnapshot===readmissionInstances&&JSON.stringify(base?.instances)===readmissionInstances)&&prototypes&&JSON.stringify([...suppressed()].sort())===JSON.stringify([...removed].sort());
  const token={object:group,
   applyLogical(){if(phase!=='prepared')throw Error('Biome preparation is not ready');if(!valid()||chunks.get(key)!==base||versions.get(key)!==baseVersion){token.abort();throw Error('Biome preparation is stale');}if(base)invalidateFar(base,'revision');entry={cx,cz,instances,sourceInstancesSnapshot:readmission?base.sourceInstancesSnapshot:captureInstances(instances,key),meshes:base?.meshes??[],visibleSnapshot:base?.visibleSnapshot??null,nearFadeStarts:base?.nearFadeStarts??new Map(),pending:null,epoch:metadata?.epoch??null,publicationEpoch,publicationRevision,publicationOrder,sequence:metadata?.sequence??confirmedSequence,sourceRevision:revision};if(base)indexProps(propChunks,key,base.instances,false);chunks.set(key,entry);indexProps(propChunks,key,instances,true);versions.set(key,revision);phase='logical';return true;},
   rollbackLogical(){if(phase!=='logical')throw Error('Biome preparation is not logically applied');if(chunks.get(key)!==entry||versions.get(key)!==revision)throw Error('Biome logical rollback is stale');indexProps(propChunks,key,instances,false);if(base){chunks.set(key,base);indexProps(propChunks,key,base.instances,true);}else chunks.delete(key);if(baseVersion===undefined)versions.delete(key);else versions.set(key,baseVersion);entry=null;phase='prepared';return true;},
   publish(){if(external||retained.size)throw Error('Biome preparation belongs to a batch');if(phase!=='logical')throw Error('Biome preparation is not logically applied');if(!valid()||chunks.get(key)!==entry||versions.get(key)!==revision){token.abort();throw Error('Biome preparation is stale');}phase='published';prepared.delete(token);try{if(base){cancelPending(base);cancelVisibleExtra(base);base.meshes=[];base.sourceInstancesSnapshot=null;}rebuild(entry,removed,null,stage);requestVisibleExtra(entry,removed);if(demandDriven||entry.visibleSnapshot?.incomplete)scheduleDemand();}catch(error){if(!stage.consumed)release();throw error;}},
   abort(){if(phase==='published'||phase==='aborted')return false;if(phase==='finalized')throw Error('Biome batch must roll back finalization first');if(phase==='logical'){if(external&&entry?.pending===external.pending)entry.pending=null;token.rollbackLogical();}phase='aborted';prepared.delete(token);external?.controller.abort();release();return true;},
   participant(){if(phase!=='prepared'||external)throw Error('Biome batch participant unavailable');if(!Number.isSafeInteger(publicationOrder)||publicationOrder<1)throw Error('Biome batch requires publication order');if(base?.pending||base?.visibleExtra)throw Error('Biome batch has an existing pending revision');const controller=new AbortController(),pending={controller,meshes:next,group},batch={controller,pending,finalized:null};external=batch;
    const current=()=>!closed&&phase==='logical'&&chunks.get(key)===entry&&versions.get(key)===revision&&entry.pending===pending&&!controller.signal.aborted;
    const participant={key,epoch:publicationEpoch,revision:publicationRevision,publicationOrder,side:'biome',object:group,signal:controller.signal,preparationObjects(){return [group,...retainedParents];},eventRoots(){return [...new Set([group,...(base?.meshes??[]).map(mesh=>mesh.parent&&mesh.parent!==scene?mesh.parent:mesh)])];},
     presentation(){return {show:[group],hide:(base?.meshes??[]).filter(mesh=>!retained.has(mesh))};},
     activate(){if(phase!=='prepared'||base?.pending||base?.visibleExtra)throw Error('Biome batch activation is stale');token.applyLogical();entry.pending=pending;return true;},
     attach(){if(!current())throw new DOMException('Biome batch cancelled','AbortError');try{scene.add(group);if(!current())throw new DOMException('Biome batch cancelled','AbortError');}catch(error){if(group.parent===scene)group.removeFromParent();throw error;}},
     rollback(){if(group.parent===scene)group.removeFromParent();},
     finalize(){if(!current())throw new DOMException('Biome batch cancelled','AbortError');batch.finalized={meshes:entry.meshes,snapshot:entry.visibleSnapshot,lodKey:entry.lodKey};entry.pending=null;phase='finalized';let effects;try{effects=finalizeBiomeMeshes(entry,removed,null,next,true,entry.sequence,publicationOrder,retained);}catch(error){participant.rollbackFinalized();throw error;}return {retire(){if(phase!=='finalized')return;phase='published';prepared.delete(token);if(base){base.meshes=[];base.sourceInstancesSnapshot=null;}effects.retire();if(retained.size&&!group.children.length)group.removeFromParent();if(prototypes.some((item,index)=>item!==slots[index]&&next.some(mesh=>mesh.userData.nativePropSlot===index)))entry.lodKey=null;},notify(){if(phase!=='published')return;effects.notify();if(demandDriven||entry.visibleSnapshot?.incomplete)scheduleDemand();}};},
     rollbackFinalized(){if(!batch.finalized)return;if(closed||chunks.get(key)!==entry||entry.pending)throw Error('Biome ownership changed during rollback');const previous=batch.finalized;batch.finalized=null;indexProps(visiblePropChunks,key,entry.visibleSnapshot?.instances,false);entry.meshes=previous.meshes;entry.visibleSnapshot=previous.snapshot;entry.lodKey=previous.lodKey;indexProps(visiblePropChunks,key,entry.visibleSnapshot?.instances,true);entry.pending=pending;phase='logical';},
     cancel(){return token.abort();}
    };return participant;
   },
   commit(){if(external||retained.size)throw Error('Biome preparation belongs to a batch');if(phase==='published'||phase==='aborted')throw Error('Biome preparation already consumed');token.applyLogical();return token.publish();}
  };prepared.add(token);return token;
 }
 function prepareRemoval(payload,revision,metadata,{publicationEpoch=metadata?.epoch??null,publicationRevision=revision,publicationOrder}={}){
  validateTerrainResourceRemoval(payload);const {cx,cz,capturedAt}=payload,key=`${cx},${cz}`,epoch=metadata?.epoch??null,sequence=metadata?.sequence;
  if(closed)throw Error('Biome props disposed');
  if(!Number.isSafeInteger(revision)||revision<1||!Number.isSafeInteger(sequence)||sequence<0||epoch!==null&&(typeof epoch!=='string'||!epoch)||
     publicationEpoch!==null&&(typeof publicationEpoch!=='string'||!publicationEpoch)||!Number.isSafeInteger(publicationRevision)||publicationRevision<1||!Number.isSafeInteger(publicationOrder)||publicationOrder<1)
   throw TypeError('Invalid prepared biome removal');
  if(!coordinator||!prototypes)throw Error('Prepared biome removal requires coordinated admission');
  const base=chunks.get(key),baseVersion=versions.get(key);if(baseVersion!==undefined&&revision<=baseVersion)return null;
  const group=new THREE.Group(),controller=new AbortController();let phase='prepared',leased=false;
  const current=()=>!closed&&!controller.signal.aborted&&payload.cx===cx&&payload.cz===cz&&payload.capturedAt===capturedAt&&payload.removed===true&&!base?.pending&&!base?.visibleExtra;
  const restoreLogical=()=>{if(chunks.has(key)||versions.get(key)!==revision)throw Error('Biome removal rollback is stale');if(base){chunks.set(key,base);indexProps(propChunks,key,base.instances,true);}if(baseVersion===undefined)versions.delete(key);else versions.set(key,baseVersion);phase='prepared';};
  const token={object:group,abort(){if(phase==='published'||phase==='aborted')return false;if(phase==='finalized')throw Error('Biome removal must roll back finalization first');if(phase==='logical')restoreLogical();phase='aborted';prepared.delete(token);controller.abort();group.removeFromParent();return true;},participant(){
   if(phase!=='prepared'||leased)throw Error('Biome removal participant unavailable');leased=true;
   return {key,epoch:publicationEpoch,revision:publicationRevision,publicationOrder,side:'biome',object:group,signal:controller.signal,
    eventRoots(){return [...new Set([group,...(base?.meshes??[]).map(mesh=>mesh.parent&&mesh.parent!==scene?mesh.parent:mesh)])];},
    presentation(){return {show:[group],hide:base?.meshes??[]};},
    activate(){if(phase!=='prepared'||!current()||chunks.get(key)!==base||versions.get(key)!==baseVersion)throw Error('Prepared biome removal is stale');validateTerrainResourceRemoval(payload);
     if(base){invalidateFar(base,'remove');indexProps(propChunks,key,base.instances,false);}chunks.delete(key);versions.set(key,revision);phase='logical';return true;},
    attach(){if(phase!=='logical'||!current()||chunks.has(key)||versions.get(key)!==revision)throw Error('Biome removal is stale');scene.add(group);},
    rollback(){group.removeFromParent();},
    finalize(){if(phase!=='logical'||!current()||chunks.has(key)||versions.get(key)!==revision)throw Error('Biome removal is stale');if(base)indexProps(visiblePropChunks,key,base.visibleSnapshot?.instances,false);phase='finalized';return {
     retire(){phase='published';prepared.delete(token);group.removeFromParent();if(base){const meshes=base.meshes;base.meshes=[];base.sourceInstancesSnapshot=null;const errors=[];for(const mesh of meshes)try{retireMesh(mesh);}catch(error){errors.push(error);}for(const error of errors){failure=String(error?.message??error);try{onError(error);}catch{}}}},
     notify(){const tombstone={cx,cz,instances:Array.from({length:slotCount},()=>[]),epoch,sequence,sourceRevision:revision};
      const errors=[];try{publishTrees(tombstone,new Set());}catch(error){errors.push(error);}try{onGroundContactChange?.({kind:'remove',cx,cz,sequence,epoch,revision,publicationOrder});}catch(error){errors.push(error);}try{onSelectableChange?.();}catch(error){errors.push(error);}for(const error of errors){failure=String(error?.message??error);try{onError(error);}catch{}}
     }};},
    rollbackFinalized(){if(phase!=='finalized')return;if(closed||chunks.has(key)||versions.get(key)!==revision)throw Error('Biome removal rollback is stale');if(base)indexProps(visiblePropChunks,key,base.visibleSnapshot?.instances,true);phase='logical';},
    cancel(){return token.abort();}
   };
  }};prepared.add(token);return token;
 }
 function replace(payload,revision,metadata=null,options={}){const input=revisionInput(payload,revision,metadata,options);if(!input)return;const token=prepareRevision(payload,revision,metadata,options);if(token)return token.commit();applyRevision(payload,revision,metadata,input);}
 function remove(cx,cz,revision,metadata=null){if(metadata!==null&&(!Number.isSafeInteger(metadata?.sequence)||metadata.sequence<0||metadata.epoch!==null&&(typeof metadata.epoch!=='string'||!metadata.epoch)))throw TypeError('Invalid biome removal metadata');if(closed)throw Error('Biome props disposed');if(!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||!Number.isSafeInteger(revision)||revision<1)throw TypeError('Invalid biome removal');const key=`${cx},${cz}`,previous=versions.get(key);if(previous!==undefined&&revision<=previous)return false;versions.set(key,revision);const old=chunks.get(key);if(!old)return true;invalidateFar(old,'remove');chunks.delete(key);indexProps(propChunks,key,old.instances,false);indexProps(visiblePropChunks,key,old.visibleSnapshot?.instances,false);cancelPending(old);cancelVisibleExtra(old);const meshes=old.meshes;old.meshes=[];const errors=[];for(const mesh of meshes)try{retireMesh(mesh);}catch(error){errors.push(error);}const tombstone={...old,instances:Array.from({length:slotCount},()=>[]),sourceRevision:revision,epoch:metadata?metadata.epoch:old.epoch,sequence:metadata?metadata.sequence:old.sequence};try{publishTrees(tombstone,new Set());onGroundContactChange?.({kind:'remove',cx,cz,sequence:metadata?metadata.sequence:Math.max(old.sequence,confirmedSequence),epoch:tombstone.epoch,revision,...(old.publicationOrder===undefined?{}:{publicationOrder:old.publicationOrder})});}catch(error){errors.push(error);}try{onSelectableChange?.();}catch(error){errors.push(error);}for(const error of errors){failure=String(error?.message??error);try{onError(error);}catch{}}return true;}
 // A nonresident query is not a simulation body. Prepare real biome geometry
 // as an invisible fallback so the regional owner can publish it together
 // with its impostor and retain 3D when the camera approaches. The caller
 // must retire this lease only after a replacement is visible or the region
 // is no longer needed.
 async function prepareNonresidentFarSources({cx,cz,sequence,instances,slots=[0,1,2,3]}={}, {signal=null,isCurrent=()=>true}={}){
  if(closed||!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||!Number.isSafeInteger(sequence)||sequence<0||!Array.isArray(instances)||instances.length!==slotCount||instances.some(value=>!Array.isArray(value))||!Array.isArray(slots)||!slots.length||slots.some(slot=>!Number.isInteger(slot)||slot<0||slot>=slotCount)||new Set(slots).size!==slots.length||typeof isCurrent!=='function'||signal!==null&&(typeof signal.addEventListener!=='function'||typeof signal.removeEventListener!=='function'))throw TypeError('Invalid nonresident far sources');
  if(!pipelineAdmission||typeof pipelineAdmission.prepare!=='function')throw Error('Nonresident far admission unavailable');
  const key=`${cx},${cz}`,selected=new Set(slots),ids=new Set();for(let slot=0;slot<slotCount;slot++)for(const item of instances[slot]){if(!selected.has(slot)||item?.slot!==slot||typeof item.id!=='string'||!item.id||ids.has(item.id)||![item.x,item.y,item.z,item.yaw,item.sx??item.scale,item.sy??item.scale,item.sz??item.scale].every(Number.isFinite)||Math.min(item.sx??item.scale,item.sy??item.scale,item.sz??item.scale)<=0||Math.floor((item.x+24)/48)!==cx||Math.floor((item.z+24)/48)!==cz)throw TypeError('Invalid nonresident far instance');ids.add(item.id);}
  if(signal?.aborted||chunks.has(key)||isCurrent()!==true)return null;
  const hasSuppressed=()=>{const removed=suppressed();return [...ids].some(id=>removed.has(id));},valid=()=>!closed&&!signal?.aborted&&!chunks.has(key)&&!hasSuppressed()&&isCurrent()===true;if(!valid())return null;
  await requestSlots(slots);if(!valid())return null;if(slots.some(slot=>treeGroups?.[slot]!==0))throw TypeError('Nonresident far slot is not a tree');
  const localAbort=new AbortController(),abort=()=>localAbort.abort(),record={cx,cz,instances},meshes=buildMeshes(record,suppressed(),selected),group=new THREE.Group();group.userData.wgBiomeGroup=true;group.visible=false;for(const mesh of meshes)group.add(mesh);scene.add(group);
  let disposed=false;const lease={entries:meshes.filter(mesh=>!mesh.userData.nativeFluid).map(source=>({source,items:source.userData.wgVisibleItems,slot:source.userData.nativePropSlot})),isCurrent:()=>!disposed&&valid(),show(){if(!this.isCurrent())return false;group.visible=true;return true;},hide(){if(!disposed)group.visible=false;},setSuppressed(ids){if(disposed||!Array.isArray(ids)||ids.some(id=>typeof id!=='string'))throw TypeError('Invalid nonresident suppression');const removed=new Set(ids);for(const mesh of meshes)applyMeshMask(mesh,record,removed);},dispose(){if(disposed)return;disposed=true;localAbort.abort();group.removeFromParent();nonresidentSources.delete(lease);const release=()=>{for(const mesh of meshes)disposeMesh(mesh);};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(group,release);else release();}};nonresidentSources.add(lease);
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();try{if(meshes.length)await pipelineAdmission.prepare(group,{signal:localAbort.signal,include:meshes});if(!lease.isCurrent()){lease.dispose();return null;}for(const mesh of meshes)meshLeases.get(mesh)?.commit();return lease;}catch(error){lease.dispose();if(localAbort.signal.aborted||signal?.aborted||closed)return null;throw error;}finally{signal?.removeEventListener('abort',abort);}
 }
 function residentFarCoverageReady(cx,cz,slots=[0,1,2,3]){
  if(closed||!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||!Array.isArray(slots)||slots.some(slot=>!Number.isInteger(slot)||slot<0||slot>=slotCount)||new Set(slots).size!==slots.length)throw TypeError('Invalid resident far coverage');
  const record=chunks.get(`${cx},${cz}`),snapshot=coordinator?record?.visibleSnapshot:record;if(!record||!snapshot||snapshot.incomplete||record.pending||record.visibleExtra)return false;const removed=suppressed();
  for(const slot of slots){const wanted=snapshot.instances[slot].filter(item=>!removed.has(item.id)),seen=[];for(const mesh of record.meshes){if(mesh.userData.nativePropSlot!==slot||mesh.userData.nativeFluid)continue;let node=mesh;while(node&&node!==scene){if(!node.visible)return false;node=node.parent;}if(node!==scene||!mesh.userData.wgVisibleItems)return false;seen.push(...mesh.userData.wgVisibleItems.filter(item=>!removed.has(item.id)));}const byId=new Map(seen.map(item=>[item.id,item]));if(byId.size!==seen.length||seen.length!==wanted.length||wanted.some(item=>{const found=byId.get(item.id);return !found||!['x','y','z','yaw'].every(name=>found[name]===item[name])||!['sx','sy','sz'].every(name=>(found[name]??found.scale)===(item[name]??item.scale));}))return false;}
  return true;
 }
 // The regional query is not itself a visibility certificate. Give the far
 // owner only complete, resident batches whose identities and transforms
 // match the currently visible revision; it must still admit the whole swap.
 function farChunkSources({cx,cz,sequence,instances,slots=[0,1,2,3]}={}, {isCurrent:externalCurrent=null}={}){
  if(closed||!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz)||!Number.isSafeInteger(sequence)||sequence<0||!Array.isArray(instances)||instances.length!==slotCount||instances.some(value=>!Array.isArray(value))||!Array.isArray(slots)||slots.some(slot=>!Number.isInteger(slot)||slot<0||slot>=slotCount)||new Set(slots).size!==slots.length||externalCurrent!==null&&typeof externalCurrent!=='function')throw TypeError('Invalid far chunk sources');
  const validRevision=()=>externalCurrent?externalCurrent()===true:sequence===confirmedSequence,key=`${cx},${cz}`,record=chunks.get(key),snapshot=coordinator?record?.visibleSnapshot:record;if(!record||!snapshot||snapshot.incomplete||record.pending||record.visibleExtra||!validRevision())return 'deferred';
  const removed=suppressed(),stamp=JSON.stringify([...removed].sort()),same=(a,b)=>a?.id===b?.id&&['x','y','z','yaw'].every(name=>a[name]===b[name])&&['sx','sy','sz'].every(name=>(a[name]??a.scale)===(b[name]??b.scale)),entries=[];
  for(const slot of slots){const wanted=snapshot.instances[slot].filter(item=>!removed.has(item.id)),remote=instances[slot],byId=new Map(remote.map(item=>[item?.id,item]));if(byId.size!==remote.length||wanted.length!==remote.length||wanted.some(item=>!same(item,byId.get(item.id))))return 'deferred';
   const meshes=record.meshes.filter(mesh=>mesh.userData.nativePropSlot===slot&&!mesh.userData.nativeFluid),represented=[];for(const source of meshes){const items=source.userData.wgVisibleItems?.filter(item=>!removed.has(item.id));if(!items||!source.parent||!source.material?.isNodeMaterial||Array.isArray(source.material))return 'deferred';represented.push(...items);if(items.length)entries.push({source,items,slot});}
   if(represented.length!==wanted.length||new Set(represented.map(item=>item.id)).size!==wanted.length||represented.some(item=>!same(item,byId.get(item.id))))return 'deferred';
  }
  const parents=entries.map(entry=>entry.source.parent),resident=parent=>{let node=parent;while(node&&node!==scene){if(!node.visible)return false;node=node.parent;}return node===scene;};if(parents.some(parent=>!resident(parent)))return 'deferred';
  const isCurrent=()=>!closed&&chunks.get(key)===record&&!record.pending&&!record.visibleExtra&&validRevision()&&JSON.stringify([...suppressed()].sort())===stamp&&parents.every(resident)&&entries.every((entry,index)=>entry.source.parent===parents[index]);
  return {entries,isCurrent};
 }
 function matchesRetainedCheckpoint(payload,metadata,removed){
  const key=`${payload?.cx},${payload?.cz}`,record=chunks.get(key);
  if(!record||versions.get(key)!==metadata?.revision||record.epoch!==metadata?.epoch||!Array.isArray(removed)||removed.some(id=>typeof id!=='string')||JSON.stringify(record.instances)!==JSON.stringify(payload.instances))return false;
  return retainedSlots(record,payload.instances,metadata.epoch,new Set(removed)).size===slotCount;
 }
 function captureCheckpointState(){
  if(closed||!initialized||failure||loadFailure)throw Error('Retained biome checkpoint is unavailable');
  const attributes=node=>{
   const geometry=node.geometry,list=Object.keys(geometry?.attributes??{}).map(key=>()=>geometry.attributes[key]);
   if(geometry)list.push(()=>geometry.index);if(node.isInstancedMesh)list.push(()=>node.instanceMatrix,()=>node.instanceColor);
   return list.map(get=>{const value=get();return {get,value,array:value?.array,version:value?.version};});
  };
  const records=[];
  for(const [key,record] of chunks){
   const [cx,cz]=key.split(',').map(Number),epoch=record.epoch,revision=versions.get(key),meshes=record.meshes.slice();
   if(record.pending||record.visibleExtra||typeof epoch!=='string'||!epoch||!Number.isSafeInteger(revision)||revision<1)throw Error('Retained biome checkpoint lacks an admitted owner');
   const nodes=[...new Set(meshes.flatMap(mesh=>[mesh,mesh.parent]).filter(node=>node&&node!==scene))].map(node=>({node,parent:node.parent,position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone(),visible:node.visible,layers:node.layers.mask,geometry:node.geometry,material:node.material,materialVersions:(Array.isArray(node.material)?node.material:[node.material]).map(material=>material?.version),attributeCount:Object.keys(node.geometry?.attributes??{}).length,attributes:attributes(node),count:node.count}));
   const valid=()=>!closed&&chunks.get(key)===record&&versions.get(key)===revision&&record.epoch===epoch&&!record.pending&&!record.visibleExtra&&record.meshes.length===meshes.length&&record.meshes.every((mesh,i)=>mesh===meshes[i])&&nodes.every(row=>row.node.parent===row.parent&&row.node.position.equals(row.position)&&row.node.quaternion.equals(row.quaternion)&&row.node.scale.equals(row.scale)&&row.node.visible===row.visible&&row.node.layers.mask===row.layers&&row.node.geometry===row.geometry&&row.node.material===row.material&&row.node.count===row.count&&Object.keys(row.node.geometry?.attributes??{}).length===row.attributeCount&&(Array.isArray(row.node.material)?row.node.material:[row.node.material]).length===row.materialVersions.length&&(Array.isArray(row.node.material)?row.node.material:[row.node.material]).every((material,i)=>material?.version===row.materialVersions[i])&&row.attributes.every(attribute=>{const value=attribute.get();return value===attribute.value&&value?.array===attribute.array&&value?.version===attribute.version;}));
   records.push(Object.freeze({cx,cz,epoch,revision,valid}));
  }
  return Object.freeze({chunks:Object.freeze(records),valid:()=>!closed&&chunks.size===records.length&&records.every(chunk=>chunk.valid())});
 }
 return {captureCheckpointState,matchesRetainedCheckpoint,prioritizeCheckpointAdmission,ready,requestSlots,updateCamera,setQuality,distantDecorations,farChunkSources,prepareNonresidentFarSources,residentFarCoverageReady,onFarPublished(listener){if(closed||typeof listener!=='function')throw TypeError('Invalid far publication listener');farPublishListeners.add(listener);return ()=>farPublishListeners.delete(listener);},onFarInvalidate(listener){if(closed||typeof listener!=='function')throw TypeError('Invalid far invalidation listener');farInvalidators.add(listener);return ()=>farInvalidators.delete(listener);},async requestLodSource(slot,level){const loaded=await ready;ensure();if(!loaded||!loadLodSource)throw Error('Biome LOD source unavailable');return loadLodSource(slot,level);},replace,prepareRevision,prepareRemoval,canReadmitVisualLocal({cx,cz,epoch,revision}={}){if(closed||!Number.isSafeInteger(cx)||!Number.isSafeInteger(cz))return false;const key=`${cx},${cz}`,record=chunks.get(key);return !!record&&!record.pending&&!record.visibleExtra&&record.epoch===epoch&&versions.get(key)===revision&&typeof record.sourceInstancesSnapshot==='string'&&record.sourceInstancesSnapshot===JSON.stringify(record.instances);},prepareVisualReadmission(payload,revision,metadata,options={}){return prepareRevision(payload,revision,metadata,options,true);},remove,matchesCheckpoint(payload,metadata){const key=`${payload?.cx},${payload?.cz}`,record=chunks.get(key);return !!record&&versions.get(key)===metadata?.revision&&record.epoch===metadata?.epoch&&JSON.stringify(record.instances)===JSON.stringify(payload.instances);},restoreCheckpoint(payload,metadata=null,{publicationEpoch=metadata?.epoch??null,publicationRevision,publicationOrder}={}){const key=`${payload.cx},${payload.cz}`,old=versions.get(key)??0;if(metadata){replace(payload,metadata.revision,metadata,{publicationEpoch,publicationRevision,publicationOrder});return;}replace(payload,old+1,null,{publicationEpoch,publicationRevision,publicationOrder});versions.set(key,old);},sync,status(){return {ready:initialized,selectableReady:initialized&&!failure&&!loadFailure&&demandedSlots().every(slot=>!!prototypes?.[slot])&&[...chunks.values()].every(entry=>!entry.pending&&!entry.visibleSnapshot?.incomplete),loadedSlots:prototypes?.filter(Boolean).length??0,chunks:chunks.size,meshes:[...chunks.values()].reduce((n,e)=>n+e.meshes.length,0),materials:prototypes?new Set(prototypes.filter(Boolean).map(p=>p.material)).size:0,sharedMaterials:shareCompatibleMaterials,instanceContract,failure:failure??loadFailure};},dispose(){if(closed)return;if(nearRetry!==null){clearTimeout(nearRetry);nearRetry=null;}if(demandRetry!==null){clearTimeout(demandRetry);demandRetry=null;}for(const lease of [...nonresidentSources])lease.dispose();for(const entry of chunks.values())invalidateFar(entry,'dispose');farInvalidators.clear();farPublishListeners.clear();for(const token of prepared)token.abort();closed=true;controller.abort();for(const entry of chunks.values())clear(entry);chunks.clear();versions.clear();propChunks.clear();visiblePropChunks.clear();materials.clear();const owned=[...resources],images=[...bitmaps],leases=new Map(resourceLeases);resources.clear();bitmaps.clear();resourceLeases.clear();const release=()=>{for(const resource of owned){const lease=leases.get(resource);if(lease)lease.release();else resource.dispose();}for(const bitmap of images){const lease=leases.get(bitmap);if(lease)lease.release();else bitmap.close();}};if(typeof pipelineAdmission?.deferCompilations==='function')pipelineAdmission.deferCompilations(release);else release();}};
}
