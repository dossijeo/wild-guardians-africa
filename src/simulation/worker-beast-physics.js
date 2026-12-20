import {Group,AnimationMixer} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {BeastCombatPhysics,beastPhysicsRuntime} from '../rendering/beast-combat-physics.js';
import {loadRecoveryClips} from '../rendering/recovery-clips.js';
import {prepareAnimalModel,animalGroundSamples,applyAnimalPose} from '../rendering/animal-actions.js';
import {restoreAnimalImpact,captureAnimalImpact,applyAnimalImpact} from '../rendering/animal-impact.js';
import {supportAnimalOnTerrain} from '../rendering/animal-terrain-support.js';
import {loadWorkerPhysicsRig} from './worker-physics-rig.js';
import {loadWorkerPhysicsGlb} from './worker-physics-glb.js';
import {createWorkerPhysicsRigBank} from './worker-physics-rig-bank.js';
import {loadWorkerPhysicsClips} from './worker-physics-clips.js';
import {guardianImpactTime} from './guardian-timing.js';
import {createWorkerStructureObjects} from './worker-structure-geometry.js';
import {BakedBeastFallbacks,loadBakedFalls} from '../rendering/baked-beast-fallbacks.js';
import {snapshotWorkerRapierPoses} from './worker-physics-pose-snapshot.js';

function retainStandingFootprint(nav,animal,start){
 if(animal.x===start.x&&animal.z===start.z)return;
 const {x,z}=animal;
 const clearTo=point=>nav.tryGuardianLanding(animal,start,point);
 if(clearTo({x,z}))return;
 // Constrain the logical root to the clear prefix of this physics step.
 // The Rapier links keep their solved transforms for the falling rig.
 let safe=start,clear=0,blocked=1;
 for(let i=0;i<8;i++){
  const fraction=(clear+blocked)/2;
  const point={x:start.x+(x-start.x)*fraction,z:start.z+(z-start.z)*fraction};
  if(clearTo(point)){safe=point;clear=fraction;}
  else blocked=fraction;
 }
 animal.x=safe.x;animal.z=safe.z;
}

// Experimental registry; the shared Rapier world retains its existing capacity.
// Unknown bodies and missing obstacle data fail closed.
export async function createWorkerBeastPhysics(game,nav,{actorId,actorIds=actorId===undefined?[]:[actorId],structureTemplates=null,allowEmpty=false,checkpoint=null,shareSpeciesClips=false,shareSpeciesRigs=false,shareAdmissionSource=false}={}){
 if(checkpoint!==null){if(checkpoint.version!==1||!Array.isArray(checkpoint.actorIds)||!checkpoint.fall)throw Error('Invalid Worker physics checkpoint');actorIds=checkpoint.actorIds;}
 if(!Array.isArray(actorIds)||(!allowEmpty&&!actorIds.length)||new Set(actorIds).size!==actorIds.length)throw Error('Worker physics requires distinct initial animals');
 // Before the impact marker there is no Rapier body yet. Reconstruct the
 // required rigs from the checkpoint so the ordinary impact starts once.
 const pending=(game.raid?.animals??[]).filter(a=>a.magicImpact&&game.elapsed<guardianImpactTime(a.magicImpact));actorIds=[...new Set([...actorIds,...pending.map(a=>a.id)])];
 const animals=actorIds.map(id=>game.raid?.animals.find(a=>a.id===id));
 const checkpointIds=new Set(checkpoint?.fall?.entries?.map(e=>e.id)??[]);
 if(animals.some(a=>!a||!['hyena','lion','warthog','buffalo','rhino'].includes(a.species))||(game.raid?.animals??[]).some(a=>!checkpointIds.has(a.id)&&(a.magicDown||a.magicImpact&&game.elapsed>=guardianImpactTime(a.magicImpact)&&game.elapsed-guardianImpactTime(a.magicImpact)<.5)))throw Error('Worker physics requires supported animals without an active impact');
 const speciesClips=new Map(),rigBank=shareSpeciesRigs?createWorkerPhysicsRigBank():null;
 function clipsFor(species,glb=null){if(!shareSpeciesClips)return loadWorkerPhysicsClips(species,glb);let promise=speciesClips.get(species);if(!promise){promise=loadWorkerPhysicsClips(species,glb).catch(error=>{speciesClips.delete(species);throw error;});speciesClips.set(species,promise);}return promise;}
 // These rigs need the height of every authored support sample. Cache
 // only the bone rows within one pose, never terrain or a previous frame.
 function createRig(model,mixer,clips){
  return {model,mixer,clips,cachedSkinning:2,groundSamples:animalGroundSamples(model)};
 }
 async function loadAnimal(animal){if(!rigBank){const glb=shareAdmissionSource?await loadWorkerPhysicsGlb(animal.species):null,[modelResult,clipResult]=await Promise.allSettled([loadWorkerPhysicsRig(animal.species,glb),clipsFor(animal.species,glb)]);if(modelResult.status==='rejected')throw modelResult.reason;const model=modelResult.value;try{if(clipResult.status==='rejected')throw clipResult.reason;prepareAnimalModel(model,animal.species);const root=new Group();root.add(model);return {animal,root,rig:createRig(model,new AnimationMixer(model),clipResult.value)};}catch(error){try{releaseEntries([{rig:{model}}]);}catch{}throw error;}}const lease=await rigBank.acquire(animal.species),model=lease.model;try{const clips=await clipsFor(animal.species);prepareAnimalModel(model,animal.species);const root=new Group();root.add(model);return {animal,root,release:lease.release,rig:createRig(model,new AnimationMixer(model),clips)};}catch(error){try{lease.release();}catch{}throw error;}}
 function releaseEntries(entries){const resources=new Set();let failure=null;const attempt=fn=>{try{fn();}catch(error){failure??=error;}};for(const {rig,release} of entries)if(release)attempt(release);else rig.model.traverse(o=>{if(o.isSkinnedMesh){resources.add(o.geometry);resources.add(o.skeleton);for(const material of Array.isArray(o.material)?o.material:[o.material])resources.add(material);}});for(const resource of resources)if(resource)attempt(()=>resource.dispose());if(failure)throw failure;}
 const pendingLoads=[beastPhysicsRuntime(),loadRecoveryClips(),loadBakedFalls(),...animals.map(loadAnimal)];let results;
 const settled=await Promise.allSettled(pendingLoads),failure=settled.find(item=>item.status==='rejected');if(failure){try{releaseEntries(settled.slice(3).filter(item=>item.status==='fulfilled').map(item=>item.value));}catch{}try{rigBank?.dispose();}catch{}throw failure.reason;}results=settled.map(item=>item.value);
 const [R,recoveries,falls,...loaded]=results;
 const ids=new Set(actorIds),world={state:game,nav,objects:new Map(loaded.map(x=>[x.animal.id,x.root])),mixers:new Map(loaded.map(x=>[x.animal.id,x.rig])),onError:error=>{throw error;}};
 let structures=null,manager=null,loadedReleased=false;
 function releaseLoaded(){if(loadedReleased)return;loadedReleased=true;try{releaseEntries(loaded);}finally{rigBank?.dispose();}}
 try{
 structures=structureTemplates===null?null:createWorkerStructureObjects(game,nav,structureTemplates);
 manager=new BeastCombatPhysics(world,R);manager.recoveryClips=recoveries;manager.baked=new BakedBeastFallbacks(world,falls,recoveries);
 if(checkpoint&&structures){for(const animal of animals)structures.sync(animal);for(const [id,object] of structures.objects)world.objects.set(id,object);}
 if(checkpoint){
  for(const {animal,root,rig} of loaded)if(animal.magicDown)sampleBaseRig(animal,root,rig,game.elapsed);
  manager.restoreFall(checkpoint.fall);
 }
 let disposed=false,admitting=false;
 async function admit(id){
  if(disposed||admitting)throw Error('Worker physics admission unavailable');if(ids.has(id))return false;
  const animal=game.raid?.animals.find(a=>a.id===id);if(!animal||!['hyena','lion','warthog','buffalo','rhino'].includes(animal.species)||animal.magicDown||animal.magicImpact&&game.elapsed-guardianImpactTime(animal.magicImpact)<.5)throw Error('Cannot admit worker physics animal');
  admitting=true;try{const entry=await loadAnimal(animal);if(disposed){try{releaseEntries([entry]);}catch{}throw Error('Worker physics disposed during admission');}loaded.push(entry);ids.add(id);world.objects.set(id,entry.root);world.mixers.set(id,entry.rig);return true;}finally{admitting=false;}
 }
 function assertEnvironment(targetId=null){
  for(const {animal} of loaded){
   const hit=animal.magicImpact;if(targetId!==animal.id&&!manager.entries.has(animal.id)&&!manager.baked.has(animal.id)&&!(hit&&game.elapsed-guardianImpactTime(hit)<.5))continue;
   if(structures)structures.sync(animal);
   else if(game.structures.some(s=>s.status==='intact'&&s.kind!=='wall'&&Math.hypot(s.x-animal.x,s.z-animal.z)<=10))throw Error('Worker physics lacks nearby structure geometry');
  }
  if(structures)for(const [id,object] of structures.objects)world.objects.set(id,object);
  if((game.raid?.animals??[]).some(a=>!ids.has(a.id)&&(a.magicDown||a.magicImpact&&game.elapsed-guardianImpactTime(a.magicImpact)<.5)))throw Error('Worker physics lacks another active ragdoll');
 }
 let lastCompletedStep=null,completedSteps=0;const rawStep=manager.step.bind(manager);manager.step=(state,dt)=>{
  lastCompletedStep=null;
  if((state.raid?.animals??[]).some(a=>!ids.has(a.id)&&(a.magicDown||a.magicImpact&&state.elapsed-guardianImpactTime(a.magicImpact)<.5)))throw Error('Worker physics lacks another active ragdoll');
  if(loaded.some(({animal})=>{const hit=animal.magicImpact;return manager.entries.has(animal.id)||manager.baked.has(animal.id)||hit&&state.elapsed>=guardianImpactTime(hit)&&state.elapsed-guardianImpactTime(hit)<.5;}))assertEnvironment();
  let departed=false;
  for(const {animal,root,rig} of loaded)if(animal.status!=='gone'&&state.raid?.animals.includes(animal)){
   manager.before(animal.id);sampleBaseRig(animal,root,rig,state.elapsed);manager.render(animal.id);if(!animal.magicDown)supportAnimalOnTerrain(rig,(x,z)=>nav.actorSurface(x,z));
  }else departed=true;
  // A falling rig keeps a standing footprint for the next navigation
  // request. Each admitted impact owns its own native body.
  const footprints=[];
  for(const {animal} of loaded)if(nav.nativeGuardianImpactCurrent?.(state,animal))
   footprints.push({animal,x:animal.x,z:animal.z});
  const result=rawStep(state,dt);
  // A standalone physics step can also observe a raid already replaced
  // between steps. Let the solver release its entries before the rigs.
  if(departed)manager.retireDeparted(state);
  for(const start of footprints)retainStandingFootprint(nav,start.animal,start);
  lastCompletedStep=state.elapsed;completedSteps++;return result;
 };
 manager.retireDeparted=state=>{
  // Physics releases active falls and baked recoveries in step(). Retire
  // their admission only afterwards, once the actor has left the raid.
  // Never treat a registered rig from a previous wave as a live body.
  for(let i=loaded.length-1;i>=0;i--){
   const entry=loaded[i],id=entry.animal.id;
   // A wave keeps its departed rows until its last member leaves. The
   // row is history once the actor is gone, not an owner of a rig.
   if(entry.animal.status!=='gone'&&state.raid?.animals.includes(entry.animal))continue;
   if(manager.entries.has(id)||manager.baked.has(id))throw Error('Retired animal still owns physics');
   entry.rig.recoveryExit?.restore();
   delete entry.rig.recoveryExit;
   world.objects.delete(id);world.mixers.delete(id);ids.delete(id);
   loaded.splice(i,1);
   releaseEntries([entry]);
  }
 };
 function sampleBaseRig(animal,root,rig,at){
  restoreAnimalImpact(rig);captureAnimalImpact(rig,animal,at);
  root.position.set(animal.x,nav.actorSurface(animal.x,animal.z),animal.z);
  applyAnimalPose(rig,animal,at);if(!animal.magicDown)applyAnimalImpact(rig,animal,at);
  root.rotation.y=animal.heading??0;
  if(animal.downHeading!==undefined&&(animal.fallRemaining>0||animal.recovery))root.rotation.y=animal.downHeading;
  else if(animal.path?.length){const next=animal.path[0];root.rotation.y=Math.atan2(next.x-animal.x,next.z-animal.z);}
  root.updateMatrixWorld(true);
 }
 function snapshotPose(actorId,root,model,active,transition){
  const transform=node=>[...node.position.toArray(),...node.quaternion.toArray(),...node.scale.toArray()],bones=[];
  model.traverse(node=>{if(node.isBone)bones.push({name:node.name,transform:transform(node)});});
  return {actorId,root:transform(root),model:transform(model),bones,active,...(transition?{visualTransition:'recovery-exit'}:{})};
 }
 function pendingImpactPose(actorId){
  const source=loaded.find(({animal})=>animal.id===actorId),animal=source?.animal,at=game.elapsed;
  if(!animal||!game.raid?.animals.includes(animal)||animal.magicDown||source.rig.recoveryExit||
     manager.entries.has(actorId)||manager.baked.has(actorId)||!animal.magicImpact||
     !(at>=animal.magicImpact.at&&at<guardianImpactTime(animal.magicImpact)))return null;
  // A newly admitted live rig need not have been sampled yet. Use its clips
  // and skeleton without changing the mixer or pose that Rapier will consume.
  const model=clone(source.rig.model),root=new Group(),mixer=new AnimationMixer(model),skeletons=new Set();root.add(model);
  model.traverse(node=>{if(node.isSkinnedMesh)skeletons.add(node.skeleton);});
  try{
   const rig=createRig(model,mixer,source.rig.clips);
   sampleBaseRig(animal,root,rig,at);supportAnimalOnTerrain(rig,(x,z)=>nav.actorSurface(x,z));
   return snapshotPose(actorId,root,model,false,false);
  }finally{mixer.stopAllAction();mixer.uncacheRoot(model);for(const skeleton of skeletons)skeleton.dispose();}
 }
 function poses({activeOnly=false}={}){const result=[];for(const {animal,root,rig} of loaded){
  const actorId=animal.id,model=rig.model,physical=manager.entries.has(actorId)||manager.baked.has(actorId);let transition=!physical&&!!rig.recoveryExit;if(activeOnly&&!physical&&!transition)continue;if(physical||transition){manager.before(actorId);root.position.set(animal.x,nav.actorSurface(animal.x,animal.z),animal.z);root.updateMatrixWorld(true);manager.render(actorId);root.updateMatrixWorld(true);transition=!physical&&!!rig.recoveryExit;if(activeOnly&&!physical&&!transition)continue;}result.push(snapshotPose(actorId,root,model,physical||transition,transition));
 }return result;}
 function hasActorActivity(animal){
  const entry=loaded.find(item=>item.animal===animal);
  return !entry||manager.entries.has(animal.id)||manager.baked.has(animal.id)||!!entry.rig.recoveryExit||
   !!animal.magicDown||!!animal.recovery||animal.magicStunUntil>game.elapsed||
   (!!animal.magicImpact&&game.elapsed<guardianImpactTime(animal.magicImpact));
 }
 return {get actorId(){return loaded[0]?.animal.id;},get actorIds(){return [...ids];},supports:id=>ids.has(id),admit,manager,hasActorActivity,hasVisualTransition:()=>loaded.some(({animal,rig})=>game.raid?.animals?.includes(animal)&&!!rig.recoveryExit),assertEnvironment,checkpointFall(){if(!manager.canCheckpointFall())return null;const fall=manager.checkpointFall();return {version:1,actorIds:fall.entries.map(row=>row.id),fall};},pose:()=>poses()[0],poses,pendingImpactPose,postStepPoses(){if(disposed)throw Error('Worker physics disposed');if(lastCompletedStep!==game.elapsed)return {version:1,at:game.elapsed,step:completedSteps,complete:false,reason:'no-completed-physics-step',poses:[]};return {...snapshotWorkerRapierPoses({game,nav,manager,loaded,at:lastCompletedStep}),step:completedSteps};},dispose(){if(disposed)return;disposed=true;try{manager.dispose();}finally{try{structures?.dispose();}finally{releaseLoaded();}}}};
 }catch(error){try{manager?.dispose();}catch{}try{structures?.dispose();}catch{}try{releaseLoaded();}catch{}throw error;}
}
