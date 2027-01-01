import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {CharacterLod,prepareCharacterLodAppearance} from './character-lod.js';
import {prepareWorkerMaterials} from './worker-materials.js';
import {releaseActorRig} from './animal-preload.js';

function releaseSkeletons(model){const skeletons=new Set();model.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const skeleton of skeletons)skeleton.dispose();}

// A restored raid may have consumed every spare of a species. Use a temporary
// clone of an active rig where possible, otherwise a temporary pool rig.
export async function supplementCharacterAnimalRigs({animalRigs,activeRigs,species,pool,nextFrame=()=>new Promise(requestAnimationFrame),cancelled=()=>false}){
 const seen=new Set(animalRigs.map(rig=>rig.model.userData.beastSpecies)),owned=[];let released=false;
 const release=()=>{if(released)return;released=true;for(const item of owned){item.rig.model.removeFromParent();if(item.full)releaseActorRig(item.rig);else releaseSkeletons(item.rig.model);}};
 const check=()=>{if(cancelled())throw Error('Character preload cancelled');};
 try{for(const id of species){if(seen.has(id))continue;await nextFrame();check();const active=activeRigs.find(rig=>rig.model.userData.beastSpecies===id);let rig,full=false;if(active)rig={model:clone(active.model)};else{const entry=await pool.warm(id);check();if(!entry)throw Error('Missing animal preload '+id);rig=pool.create(id,entry);full=true;}owned.push({rig,full});seen.add(id);}check();return {rigs:owned.map(item=>item.rig),release};}catch(error){release();throw error;}
}

// Temporary drawable rigs. Geometry and source textures remain owned by Assets;
// LOD materials may be retained independently after the instances are removed.
export async function prepareCharacterPreload({assets,staging,animalRigs,workerLibraries,uniqueAnimals=true,create=fn=>fn(),nextFrame=()=>new Promise(requestAnimationFrame),cancelled=()=>false}){
 const lods=[],workers=[],materials=[];let closed=false;
 const check=()=>{if(cancelled())throw Error('Character preload cancelled');};
 const release=retain=>{if(closed)return;closed=true;for(const lod of lods){if(retain)materials.push(...lod.materials.splice(0));lod.dispose();}for(const model of workers){model.removeFromParent();releaseSkeletons(model);}};
 try{
  const seen=new Set(),actors=[];
  for(const rig of animalRigs){const id=rig.model.userData.beastSpecies;if(uniqueAnimals&&seen.has(id))continue;seen.add(id);actors.push({id,model:rig.model,profile:null});}
  for(const [profile,library] of Object.entries(workerLibraries)){check();await nextFrame();check();const gltf=await assets.model(library.url);check();const model=await create(()=>{const value=clone(gltf.scene);prepareWorkerMaterials(value,profile);value.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;}});staging.add(value);return value;});workers.push(model);actors.push({id:profile,profile,model});}
  for(const actor of actors){check();await nextFrame();check();const template=await assets.model('/content/character-lod/'+actor.id+'.glb');check();const lod=await create(()=>new CharacterLod(actor.model,template.scene,{prepareRoot:root=>prepareCharacterLodAppearance(root,actor.id,actor.profile)}));lod.root.visible=true;lod.root.traverse(o=>{if(o.isMesh)o.frustumCulled=false;});lods.push(lod);}
  check();return {actors:actors.length,lods:lods.length,materials,release};
 }catch(error){release(false);throw error;}
}
