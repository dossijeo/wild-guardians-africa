import {usesWorldTextures,worldTexture} from './webgpu-world-texture.js';
import * as THREE from 'three';
import {uniform} from 'three/tsl';
import {assetUrl} from './asset-url.js';
import {createWebGpuGrassMaterial} from './webgpu-grass-material.js';
import {createWebGpuMangroveMaterial} from './webgpu-mangrove-leaf-material.js';
import {createWebGpuFernLod,createWebGpuFernLodMaterials} from './webgpu-mangrove-fern-lod.js';
import {prepareMangroveLeaves} from './mangrove-leaf-cover.js';
import {fernClumpGeometryData} from './mangrove-fern-geometry.js';
import {globalNightLight} from './global-visual-lighting.js';
import {prepareWebGpuTexture,releaseAfterWebGpuWork} from './webgpu-texture-upload.js';
import {packWebGpuStaticVertexLayout} from './webgpu-static-vertex-layout.js';
import {grassChunkFromConfirmedPayload} from './grass-terrain-sampling.js';
import {generateGrassTile} from './grass-tile-generation.js';
import {indexConfirmedGrassWater,nearGrassWater,appendGrassAssetWater} from './grass-water.js';
import {indexGrassObstacles} from './grass-obstacles.js';
import {spatialStateObstacles} from '../world/wild-engine/spatial-state-obstacles.js';

export function grassPresentationTrackedKeys(buildingContacts,grassActive){
 if(typeof buildingContacts!=='boolean'||typeof grassActive!=='boolean')throw TypeError('Invalid grass change tracking');
 return ['suppressed','crates','plants','structures',...(buildingContacts||grassActive?['villages','culture']:[])];
}

// Optional migration owner. All reads originate in the currently visible
// terrain and confirmed state; no simulation or navigation queries run here.
export function createWebGpuGrassOwner({scene,camera,residency,biome,state,ground,clock,admission,quality='media',fetchImpl=globalThis.fetch,onError=()=>{},fern=false,renderer=null,imageLoader=null,initiallySuspended=false,requireTerrainRevision=false,reuseOnResume=true,generationQueue=null}){
 if(!scene?.isScene||!camera?.isCamera||typeof residency?.getVisible!=='function'||!state||!['sabana','gran-rio','manglares'].includes(biome)||typeof ground?.acquireGrassResources!=='function'||!clock?.isNode||typeof admission?.prepareAndPublish!=='function'||typeof fetchImpl!=='function'||typeof onError!=='function'||typeof initiallySuspended!=='boolean'||typeof requireTerrainRevision!=='boolean'||typeof reuseOnResume!=='boolean'||generationQueue!==null&&(typeof generationQueue.submit!=='function'||typeof generationQueue.cancel!=='function'||typeof generationQueue.dispose!=='function')||(initiallySuspended||requireTerrainRevision)&&(typeof residency.forEachVisibleGround!=='function'||typeof residency.revisionAt!=='function')||typeof fern!=='boolean'||fern&&biome!=='manglares'||fern&&(!renderer?.backend?.isWebGPUBackend||typeof renderer.initTexture!=='function'||typeof renderer.backend.device?.queue?.onSubmittedWorkDone!=='function')||imageLoader!==null&&typeof imageLoader!=='function')throw TypeError('Invalid WebGPU grass owner');
 const controller=new AbortController(),chunks=new Map(),visible=new Map(),pending=new Map(),generating=new Map(),keys=new Set(),dirty=new Set(),removedDirty=new Set(),lease=ground.acquireGrassResources(),river=biome==='gran-rio',mangrove=biome==='manglares',spacing=uniform(1),far=uniform(48),wind=uniform(fern?.25:8),cameraEye=uniform(camera.position.clone()),fernAssets=[],drawingBufferSize=new THREE.Vector2();let closed=false,source=null,material=null,fernLodMaterials=null,lastFernView=null,generation=0,obstacles=new Map(),lastCamera=null,currentQuality=quality,obstacleStamp=null,fernReleased=false,suspended=initiallySuspended,occupancyGeneration=0;
 // Compare occupied footprints, not growth, watering, health or work progress.
 function occupancySnapshot(){const objects=spatialStateObstacles(state),plants=state.plants??[],stamp=JSON.stringify([objects.map(o=>[o.kind,o.x,o.z,o.radius,o.footprint]),plants.filter(p=>p.alive!==false).map(p=>[p.x,p.z])]);return {objects,plants,stamp};}
 function report(error){if(!closed)onError(error);}
 function dirtyNeighbors(key){const [cx,cz]=key.split(',').map(Number);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)dirty.add(`${cx+dx},${cz+dz}`);}
 function release(record){if(!record||record.released)return;record.released=true;record.controller.abort();record.group.removeFromParent();const free=()=>{for(const mesh of record.group.children)mesh.geometry.dispose();};if(typeof admission.deferRelease==='function')admission.deferRelease(record.group,free);else free();}
 function retire(key){if(generating.delete(key))generationQueue?.cancel(key);const p=pending.get(key);pending.delete(key);release(p);const old=visible.get(key);visible.delete(key);release(old);}
 function qualityValues(){const low=['baja','muy_baja'].includes(currentQuality),step=mangrove?(fern?(low?.75:.65):(low?.6:.5)):(low?.5:.4);spacing.value=mangrove?1:step/.4;far.value=low?40:48;return step;}
 function sourcePayload(key){const [cx,cz]=key.split(',').map(Number),mesh=residency.getVisible(cx,cz);if(!mesh)return null;const positions=mesh.geometry?.getAttribute('position')?.array,groundMask=mesh.userData?.riverGrassMask??mesh.userData?.checkpointGroundMask;if(!(positions instanceof Float32Array)||!(groundMask instanceof Uint8Array))return null;const fluid=mesh.parent?.children?.find(item=>item.userData?.nativeFluid==='chunk'),water=fluid?.geometry?.getAttribute('position')?.array??new Float32Array();return {authority:'spatial-wasm',cx,cz,terrain:{positions},groundMask,water,sourceMesh:mesh};}
 function refreshChunk(key){const payload=sourcePayload(key);if(!payload){chunks.delete(key);retire(key);return;}const chunk=grassChunkFromConfirmedPayload(payload),water=indexConfirmedGrassWater(payload,fern?1:river?.85:.6);const revision=requireTerrainRevision?residency.revisionAt(payload.cx,payload.cz):null;Object.assign(chunk,water,{sourceMesh:payload.sourceMesh,sourceRevision:revision?{epoch:revision.epoch,revision:revision.revision}:null});scene.traverseVisible(object=>{if(object?.userData?.nativeFluid==='asset'&&object.userData.spatialChunk===key)appendGrassAssetWater(chunk.water,object,payload.cx,payload.cz);});chunk.waterSignature=JSON.stringify([chunk.water,[...chunk.waterTriangles]]);chunks.set(key,chunk);}
 function geometry(items,packed=null){const g=new THREE.InstancedBufferGeometry(),data=source.refined;for(const [name,size] of [['position',3],['normal',3],['flatPosition',3],['bladeRoot',3],['flatNormal',3],['uv',2]])g.setAttribute(name,new THREE.Float32BufferAttribute(data[name],size));if(fern)for(const [name,size] of [['cardUv',2],['frondAngle',1],['frondSlope',1]])g.setAttribute(name,new THREE.Float32BufferAttribute(data[name],size));g.setIndex(data.index);packWebGpuStaticVertexLayout(g);const count=packed?.count??items.length,anchors=packed?.anchors??new Float32Array(count*4),values=packed?.values??new Float32Array(count*4),slopes=packed?.slopes??new Float32Array(count*2);if(!packed)items.forEach((p,i)=>{anchors.set(p.slice(0,4),i*4);values.set(p.slice(4,8),i*4);slopes.set(p.slice(8,10),i*2);});g.setAttribute('coverageAnchor',new THREE.InstancedBufferAttribute(anchors,4));g.setAttribute('coverageData',new THREE.InstancedBufferAttribute(values,4));g.setAttribute('coverageSlope',new THREE.InstancedBufferAttribute(slopes,2));g.instanceCount=count;return g;}
 function wanted(chunk){const dx=Math.max(0,Math.abs(camera.position.x-chunk.cx*48)-24),dz=Math.max(0,Math.abs(camera.position.z-chunk.cz*48)-24);return currentQuality!=='muy_baja'&&Math.hypot(dx,dz)<far.value+12;}
 function terrainDependencies(key){
  const [cx,cz]=key.split(',').map(Number),deps=[];
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
   const x=cx+dx,z=cz+dz,mesh=residency.getVisible(x,z),revision=mesh&&requireTerrainRevision?residency.revisionAt(x,z):null;
   if(mesh&&requireTerrainRevision&&(chunks.get(`${x},${z}`)?.sourceMesh!==mesh||!revision||!Number.isSafeInteger(revision.revision)||revision.revision<1||typeof revision.epoch!=='string'||!revision.epoch))return null;
   deps.push({x,z,mesh,epoch:revision?.epoch??null,revision:revision?.revision??null});
  }
  return deps;
 }
 function dependenciesMatch(deps){return deps.every(dep=>{const mesh=residency.getVisible(dep.x,dep.z);if(mesh!==dep.mesh)return false;if(!mesh||!requireTerrainRevision)return true;const revision=residency.revisionAt(dep.x,dep.z);return revision?.epoch===dep.epoch&&revision?.revision===dep.revision;});}
 function fernViewportHeight(){
  return renderer.getDrawingBufferSize?.(drawingBufferSize)?.y??renderer.domElement?.height??1;
 }
 function updateFernLod(){
  if(!fern||closed||suspended)return;
  const matrix=camera.matrixWorldInverse.elements,height=fernViewportHeight(),low=['baja','muy_baja'].includes(currentQuality);
  const view=[matrix[2],matrix[6],matrix[10],matrix[14],camera.projectionMatrix.elements[5],height,low,...scene.position];
  if(lastFernView?.every((value,i)=>value===view[i]))return;
  lastFernView=view;
  for(const record of visible.values())if(record.group.visible)record.fernLod.update(camera,scene.position,height,low);
 }
 function publishGeometry(key,g,dependencies,occupancy){
  const mesh=new THREE.Mesh(g,material),group=new THREE.Group(),fernLod=fern?createWebGpuFernLod(mesh,fernLodMaterials):null;
  const candidate={group,fernLod,controller:new AbortController(),released:false,revision:++generation,dependencies,
   occupancyStamp:obstacleStamp,quality:currentQuality,resumeEligible:false};
  mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=fern;group.visible=false;group.add(mesh);
  if(fernLod)group.add(...fernLod.meshes);
  pending.set(key,candidate);
  Promise.resolve().then(()=>admission.prepareAndPublish(group,{signal:candidate.controller.signal,include:group.children,
   ...(generationQueue?{priority:'visible'}:{})},()=>{
   if(closed||suspended||occupancy!==occupancyGeneration||!dependenciesMatch(dependencies)||pending.get(key)!==candidate||candidate.controller.signal.aborted){
    if(pending.get(key)===candidate)pending.delete(key);release(candidate);return;
   }
   const old=visible.get(key);
   if(fernLod)fernLod.update(camera,scene.position,fernViewportHeight(),['baja','muy_baja'].includes(currentQuality));
   scene.add(group);group.visible=true;visible.set(key,candidate);pending.delete(key);release(old);
  })).catch(error=>{
   const cancelled=candidate.controller.signal.aborted;
   if(pending.get(key)===candidate)pending.delete(key);release(candidate);if(!cancelled)report(error);
  });
 }
 function build(key){if(closed||suspended||!source||!material)return;const dependencies=terrainDependencies(key);if(!dependencies)return;const occupancy=occupancyGeneration;const chunk=chunks.get(key);if(chunk&&(!dependencies[4].mesh||dependencies[4].mesh!==chunk.sourceMesh))return;if(!chunk||!wanted(chunk)){retire(key);return;}const prev=pending.get(key);if(prev){pending.delete(key);release(prev);}if(generating.delete(key))generationQueue.cancel(key);const step=qualityValues(),edgePadding=fern?1:river?.85:.6;
  if(generationQueue){
   // Only clone the chunk and its immediate water neighbours; Three.js meshes
   // remain owned by the graphical worker and are used solely for validation.
   const local=new Map(),identity=new Map();for(const dep of dependencies){const id=dep.x+','+dep.z,c=chunks.get(id);if(c){identity.set(id,c);const {sourceMesh,...data}=c;local.set(id,data);}else identity.set(id,null);}
   const token={},qualityAtStart=currentQuality;generating.set(key,token);
   Promise.resolve().then(()=>generating.get(key)===token?generationQueue.submit(key,{key,chunks:local,blockers:obstacles,spacing:step,seed:Number(state.seed)>>>0,river,mangrove,fern,edgePadding}):null).then(data=>{
    if(generating.get(key)!==token)return;
    if(closed||suspended||occupancy!==occupancyGeneration||qualityAtStart!==currentQuality||!keys.has(key)||!wanted(chunk)||!dependenciesMatch(dependencies)||[...identity].some(([id,c])=>(chunks.get(id)??null)!==c)){generating.delete(key);return;}
    if(!data||!Number.isSafeInteger(data.count)||data.count<0||!(data.anchors instanceof Float32Array)||data.anchors.length!==data.count*4||!(data.values instanceof Float32Array)||data.values.length!==data.count*4||!(data.slopes instanceof Float32Array)||data.slopes.length!==data.count*2)throw Error('Invalid grass worker result');
    if(!data.count){generating.delete(key);retire(key);return;}const generatedGeometry=geometry(null,data);generating.delete(key);publishGeometry(key,generatedGeometry,dependencies,occupancy);
   }).catch(error=>{if(closed||!generationQueue||generating.get(key)!==token)return;const failed=generationQueue;generationQueue=null;generating.clear();failed.dispose();report(error);setTimeout(()=>{if(!closed&&!suspended)refreshAll();},0);});return;
  }
  const items=[],stats={candidates:0,masked:0};for(let tx=chunk.cx*6-3;tx<chunk.cx*6+3;tx++)for(let tz=chunk.cz*6-3;tz<chunk.cz*6+3;tz++)items.push(...generateGrassTile(chunk,tx,tz,{spacing:step,seed:Number(state.seed)>>>0,varied:false,river,mangrove,fern,edgePadding,blockers:obstacles,nearWater:(c,x,z)=>nearGrassWater(chunks,c,x,z,edgePadding),stats}).items);if(!items.length){retire(key);return;}publishGeometry(key,geometry(items),dependencies,occupancy);
 }
 function refreshAll(){if(closed||suspended)return;for(const key of keys)refreshChunk(key);for(const key of keys)build(key);}
 function refreshNeighbors(key){if(suspended)return;const [cx,cz]=key.split(',').map(Number);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const id=`${cx+dx},${cz+dz}`;if(keys.has(id)){const prior=visible.get(id);if(prior)prior.group.visible=false;build(id);}}}
 function releaseFern(){if(fernReleased)return;fernReleased=true;for(const asset of fernAssets){asset.texture.dispose();asset.image.close?.();}fernAssets.length=0;}
 async function fernTexture(directory,kind,srgb){
  const url=assetUrl('/assets/visual-lab/'+directory+'/'+kind+'.png');let image;
  let texture;
  if(usesWorldTextures(renderer)){texture=await worldTexture(renderer,url,controller.signal,srgb);image=texture.image;}
  else if(imageLoader)image=await imageLoader(url,{signal:controller.signal});else{const response=await fetchImpl(url,{signal:controller.signal});if(!response.ok)throw Error('Fern texture unavailable');image=await createImageBitmap(await response.blob(),{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});}
  if(closed||controller.signal.aborted){image.close?.();throw new DOMException('Fern texture cancelled','AbortError');}
  if(!texture){texture=new THREE.Texture(image);texture.flipY=true;texture.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.needsUpdate=true;}
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  await prepareWebGpuTexture({renderer,texture,signal:controller.signal,privateUpload:true,release(){texture.dispose();image.close?.();}});
  if(closed||controller.signal.aborted){releaseAfterWebGpuWork({renderer,admission,uploadsPending:true,release(){texture.dispose();image.close?.();}});throw new DOMException('Fern texture cancelled','AbortError');}
  fernAssets.push({texture,image});return texture;
 }
 const ready=(async()=>{
  let modules,leafAtlas=null,leafNormal=null;
  if(fern){
   const data=fernClumpGeometryData();for(const name of ['position','flatPosition','bladeRoot'])for(let i=0;i<data[name].length;i+=3){data[name][i]*=1.35;data[name][i+1]*=1.6;data[name][i+2]*=1.35;}modules={refined:data};
   leafAtlas=await fernTexture('holly-fern-frond-20261023','color',true);
   leafNormal=await fernTexture('holly-fern-frond-20261023','normal',false);
   const day=await fernTexture('holly-fern-lod-20261023','fern-day',true);
   const nightMap=await fernTexture('holly-fern-lod-20261023','fern-night',true);
   const shadowMap=await fernTexture('holly-fern-lod-20261023','shadow-solar',false);
   if(closed)return;
   fernLodMaterials=createWebGpuFernLodMaterials({day,nightMap,shadowMap,night:lease.night,far,cameraEye});
  }else{
   const response=await fetchImpl(assetUrl(mangrove?'/assets/visual-lab/mangrove-leaf-fill-20261021/modules.json':'/assets/visual-lab/continuous-grass/modules.json'),{signal:controller.signal});if(!response.ok)throw Error('Grass geometry unavailable');const raw=await response.json();if(closed)return;modules=mangrove?prepareMangroveLeaves(raw):raw;
  }
  if(closed)return;
  for(const data of Object.values(modules)){if(!Array.isArray(data.position)||!Array.isArray(data.normal)||!Array.isArray(data.uv)||!Array.isArray(data.flatPosition)||!Array.isArray(data.bladeRoot)||!Array.isArray(data.index))throw Error('Invalid authored grass geometry');if(!mangrove){data.flatNormal=[];for(let i=0;i<data.uv.length/2;i++){const leaf=Math.round(data.uv[i*2+1]*12);data.flatNormal.push(...(leaf<8?modules.light.normal.slice(leaf*9,leaf*9+3):data.normal.slice(i*3,i*3+3)));}}}
  const nightLight=fern||!mangrove?uniform(globalNightLight(true,biome)):lease.nightLight;
  const bindings={...lease,clock,spacing,far,wind,nightLight};
  source=modules;material=mangrove?createWebGpuMangroveMaterial({...bindings,fern,leafAtlas,leafNormal,...(fern?{cameraEye,screenLod:true}:{})}):createWebGpuGrassMaterial({...bindings,river,outputColorSpace:renderer?.outputColorSpace});qualityValues();refreshAll();
 })().catch(error=>{if(fern&&!closed)releaseAfterWebGpuWork({renderer,admission,uploadsPending:true,release:releaseFern,onError:report});report(error);});
 return {ready,occupancyChanged:()=>occupancySnapshot().stamp!==obstacleStamp,suspend(){if(closed||suspended)return false;suspended=true;occupancyGeneration++;for(const key of generating.keys())generationQueue.cancel(key);generating.clear();for(const record of pending.values())release(record);pending.clear();for(const record of visible.values()){record.resumeEligible=record.group.visible;record.group.visible=false;}return true;},resume(){if(closed||!suspended)return false;
  const restored=[];residency.forEachVisibleGround((_mesh,key)=>restored.push(key));const retained=new Set(restored);
  // Without authoritative terrain revisions, a mesh can change in place
  // without its identity changing. Keep the original conservative rebuild.
  if(!reuseOnResume||!requireTerrainRevision){for(const key of new Set([...visible.keys(),...pending.keys()]))if(!retained.has(key))retire(key);keys.clear();chunks.clear();dirty.clear();removedDirty.clear();for(const key of restored)keys.add(key);obstacleStamp=null;suspended=false;this.syncState();return true;}
  for(const key of keys)if(!retained.has(key)){removedDirty.add(key);dirtyNeighbors(key);chunks.delete(key);retire(key);}
  for(const key of restored){const chunk=chunks.get(key),[cx,cz]=key.split(',').map(Number),mesh=residency.getVisible(cx,cz),revision=mesh&&requireTerrainRevision?residency.revisionAt(cx,cz):null;if(!chunk||chunk.sourceMesh!==mesh||requireTerrainRevision&&(chunk.sourceRevision?.epoch!==revision?.epoch||chunk.sourceRevision?.revision!==revision?.revision))dirtyNeighbors(key);}
  keys.clear();for(const key of restored)keys.add(key);suspended=false;
  const snapshot=occupancySnapshot();if(snapshot.stamp!==obstacleStamp){obstacleStamp=snapshot.stamp;occupancyGeneration++;obstacles=indexGrassObstacles(snapshot.objects,snapshot.plants,fern?1:river?.85:.6);dirty.clear();removedDirty.clear();if(source)refreshAll();return true;}
  if(source){const affected=new Set(),markAffected=key=>{const [cx,cz]=key.split(',').map(Number);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)affected.add(`${cx+dx},${cz+dz}`);};for(const key of removedDirty)markAffected(key);for(const key of dirty){if(!keys.has(key))continue;const before=chunks.get(key);refreshChunk(key);const after=chunks.get(key);if(!requireTerrainRevision||!before||!after||before.sourceMesh!==after.sourceMesh||before.sourceRevision?.epoch!==after.sourceRevision?.epoch||before.sourceRevision?.revision!==after.sourceRevision?.revision||before.waterSignature!==after.waterSignature)markAffected(key);}for(const key of keys){const record=visible.get(key),chunk=chunks.get(key);if(record&&record.resumeEligible&&!affected.has(key)&&record.occupancyStamp===obstacleStamp&&record.quality===currentQuality&&chunk&&wanted(chunk)&&dependenciesMatch(record.dependencies))record.group.visible=true;else build(key);}}
  lastFernView=null;
  dirty.clear();removedDirty.clear();return true;},syncChunk(key){if(closed)return;keys.add(key);if(suspended){dirtyNeighbors(key);return;}if(source){refreshChunk(key);refreshNeighbors(key);}},removeChunk(key){if(closed)return;keys.delete(key);chunks.delete(key);retire(key);if(suspended){removedDirty.add(key);dirtyNeighbors(key);}else if(source)refreshNeighbors(key);},syncState(){if(closed||suspended)return;const {objects,plants,stamp}=occupancySnapshot();if(stamp===obstacleStamp)return;obstacleStamp=stamp;occupancyGeneration++;obstacles=indexGrassObstacles(objects,plants,fern?1:river?.85:.6);for(const record of visible.values())record.group.visible=false;if(source)refreshAll();},
  updateCamera(){
   if(closed)return;cameraEye.value.copy(camera.position);if(suspended)return;
   const next=`${Math.floor((camera.position.x+24)/48)},${Math.floor((camera.position.z+24)/48)}`;
   if(next!==lastCamera){
    lastCamera=next;
    if(source)for(const key of keys){
     const chunk=chunks.get(key);
     if(chunk&&!wanted(chunk))retire(key);
     else if(chunk&&!visible.has(key)&&!pending.has(key)&&!generating.has(key))build(key);
    }
   }
  },
  updateFernLod,
  setQuality(value){if(closed||currentQuality===value)return;currentQuality=value;qualityValues();if(source)refreshAll();},
  status:()=>({closed,suspended,generation,chunks:chunks.size,visible:[...visible.values()].filter(record=>record.group.visible).length,retained:visible.size,pending:pending.size,generating:generating.size,generationBackend:generationQueue?'worker':'local',generationQueue:generationQueue?.status?.()??null}),
  dispose(){
   if(closed)return;closed=true;controller.abort();for(const key of generating.keys())generationQueue.cancel(key);generating.clear();generationQueue?.dispose();
   for(const key of new Set([...visible.keys(),...pending.keys()]))retire(key);
   chunks.clear();keys.clear();dirty.clear();removedDirty.clear();
   const free=()=>{
    material?.dispose();fernLodMaterials?.crown.dispose();fernLodMaterials?.shadow.dispose();releaseFern();lease.release();
   };
   if(fern)releaseAfterWebGpuWork({renderer,admission,uploadsPending:true,release:free,onError:report});
   else if(typeof admission.deferCompilations==='function')admission.deferCompilations(free);else free();
  }};
}
