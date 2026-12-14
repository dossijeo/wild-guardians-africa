import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {ANIMAL_ACTIONS} from '../simulation/animal-actions-data.js';
import {animalPose,prepareAnimalClips} from './animal-actions.js';
import {openProgressiveWebGpuCharacter} from './webgpu-progressive-character.js';
import {applyConfirmedAnimalPose,validateConfirmedAnimalPose,normalizeConfirmedAnimalPose} from './confirmed-animal-pose.js';
import {sameRecoveredGuardianPose} from '../world/native-guardian-fall-recovery.js';
import {createBakedWalkPresentation} from './webgpu-baked-walk.js';
import {applyAnimalImpact,captureAnimalImpact,restoreAnimalImpact} from './animal-impact.js';
import {BakedBeastFall} from './baked-beast-fall.js';
import {RAGDOLL_LINKS} from '../simulation/beast-ragdoll.js';
import {guardianImpactTime} from '../simulation/guardian-timing.js';
import {createAnatomicSupport} from './webgpu-anatomic-support.js';
import {createActorTerrainSampler,hasResidentActorTerrain} from './webgpu-actor-terrain.js';
import {applyActorExpression} from './actor-expression.js';

// Experimental single confirmed animal, owned entirely by the render Worker.
// This does not implement combat physics or production grounding.
export async function createWebGpuConfirmedAnimal({scene,residency,state,actorId,signal,renderer=null,packageUrl=null,assetBank=null,bakedWalk=null,readInitialBakedWalk=null,loadInitialBakedLocomotion=null,confirmedClock=null,phaseSource=null,resourceRegistry=null,anatomicSupportBank=null,experimentalPoseReconciliation=false,reconcileImpactPose=experimentalPoseReconciliation,clock=()=>performance.now(),getEntity=()=>state.raid?.animals.find(item=>item.id===actorId),getPose=()=>null,getProvisional=()=>null,getProvisionalAnchor=()=>null,getFalls=()=>null,onPhysical=()=>{},onTextured=()=>{},onTextureError=()=>{},configureMaterial=()=>{}}={}){
 if(!scene?.isScene||!residency||!state||typeof actorId!=='string'||!actorId||typeof getEntity!=='function'||signal&&typeof signal.addEventListener!=='function'||confirmedClock!==null&&(!confirmedClock.node?.isNode||!Number.isFinite(confirmedClock.elapsed)))throw TypeError('Invalid confirmed animal');
 const animal=getEntity(),species=animal?.species,spec=animal?.id===actorId&&ANIMAL_ACTIONS.animals[species];if(!spec)throw Error('Confirmed animal unavailable');
 if(signal?.aborted)throw new DOMException('Character load cancelled','AbortError');const manager=new THREE.LoadingManager(),abort=()=>manager.abort();signal?.addEventListener('abort',abort,{once:true});let gltf,progressive,shared;
 try{if(assetBank)shared=await assetBank.acquire(species);else if(packageUrl){progressive=await openProgressiveWebGpuCharacter({renderer,packageUrl,species,signal,onTextured,onError:onTextureError,configureMaterial});gltf=progressive.preview;}else gltf=await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).loadAsync(spec.url);}finally{signal?.removeEventListener('abort',abort);}
 const model=shared?.model??gltf.scene,clips=shared?.clips??prepareAnimalClips(gltf.animations),mixer=new THREE.AnimationMixer(model),root=new THREE.Group(),sampleTerrain=createActorTerrainSampler(residency),resources=new Set(),impactData={model},expressionData={model};let action=null,key=null,closed=false,wasPhysical=false,wasVisualTransition=false,provisionalFall=null,fallToken=null,fallDecisionToken=null,fallDecisionClip=null,reconcile=null,historicalPose=null,nativePickVariant=null;
 if(!progressive&&!shared)model.traverse(object=>{if(!object.isMesh)return;resources.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material]){resources.add(material);for(const value of Object.values(material))if(value?.isTexture)resources.add(value);}});
 let locomotion=null;
 try{const loading=loadInitialBakedLocomotion?.();if(loading)locomotion=await loading;}
 catch(error){shared?.release();progressive?.dispose();for(const resource of resources)resource.dispose();throw error;}
 if(signal?.aborted){shared?.release();progressive?.dispose();for(const resource of resources)resource.dispose();throw new DOMException('Character load cancelled','AbortError');}
 model.scale.setScalar(spec.presentation.scale);root.add(model);scene.add(root);const rest=[],meshRest=[];model.traverse(node=>{if(node===model||node.isBone)rest.push({node,position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone()});if(node.isSkinnedMesh)meshRest.push({node,visible:node.visible});});
 let baked=null,pendingBaked=null,bakedMotion=null,pendingBakedMotion=null,bakedRun=null,pendingRun=null,bakedRunMotion=null,pendingRunMotion=null;const bakedAttacks=new Map(),pendingAttacks=new Map();const walkBake=locomotion?.walk??readInitialBakedWalk?.()??(bakedWalk instanceof Map?bakedWalk.get(species):bakedWalk);if(walkBake?.meta?.species===species){try{baked=createBakedWalkPresentation({model,root,renderer,bake:walkBake,confirmedClock,phaseSource,resourceRegistry});}catch(error){onTextureError(error);}}
 const runBake=locomotion?.run;
 if(runBake?.meta?.species===species&&runBake?.meta?.clip==='Running'){
  try{bakedRun=createBakedWalkPresentation({model,root,renderer,bake:runBake,confirmedClock,phaseSource,resourceRegistry});}
  catch(error){onTextureError(error);}
 }
 let guardianPrelude=null,anatomic=null;if(experimentalPoseReconciliation&&anatomicSupportBank){try{anatomic=createAnatomicSupport({model,root,residency,bank:anatomicSupportBank,radius:spec.presentation.footprint.radius});}catch(error){onTextureError(error);}}
 // QA-only conservative terrain support for a physical presentation. It does
 // not change the authoritative root or collider. Sampling cannot certify
 // obstacles, peers, unloaded chunks or unsampled triangles.
 const supportPoint=new THREE.Vector3(),supportRay=new THREE.Raycaster(),supportOrigin=new THREE.Vector3(),supportDown=new THREE.Vector3(0,-1,0);
 function supportPhysical(){let lift=0;root.updateMatrixWorld(true);model.traverse(mesh=>{if(!mesh.isSkinnedMesh||!mesh.visible)return;const positions=mesh.geometry.getAttribute('position');for(let i=0;i<positions.count;i+=8){mesh.getVertexPosition(i,supportPoint).applyMatrix4(mesh.matrixWorld);const terrainMesh=(residency.getVisible??residency.get).call(residency,Math.floor((supportPoint.x+24)/48),Math.floor((supportPoint.z+24)/48));if(!terrainMesh)continue;terrainMesh.updateWorldMatrix(true,false);supportRay.set(supportOrigin.set(supportPoint.x,1000,supportPoint.z),supportDown);const floor=supportRay.intersectObject(terrainMesh,false)[0]?.point.y;if(Number.isFinite(floor))lift=Math.max(lift,floor+.03-supportPoint.y);}});if(lift>0){const delta=new THREE.Vector3(0,lift,0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()).invert());delta.divide(root.getWorldScale(new THREE.Vector3()));model.position.add(delta);root.updateMatrixWorld(true);}}
 // The physics binding creates up to two toe endpoints for collision fitting.
 // They are not skin joints and need not exist in the visual GLB. All actual
 // rig bones still pass the strict identity/order validation unchanged.
 function visualPose(pose){return normalizeConfirmedAnimalPose(model,pose);}
 function resetRig(){
  action?.stop();key=null;root.quaternion.identity();root.scale.set(1,1,1);
  for(const item of rest){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}
 }
 function update(){
  if(guardianPrelude){
   const entity=getEntity();
   if(!closed&&entity&&entity.status!=='gone'&&state.elapsed===guardianPrelude.at&&!getPose()&&!historicalPose){
    root.visible=true;
    applyConfirmedAnimalPose(root,model,guardianPrelude.visual);
    applyActorExpression(expressionData,entity,'animal',state.elapsed);
    return;
   }
   guardianPrelude=null;resetRig();
  }
  if(closed)return;const pose=historicalPose??getPose(),entity=getEntity();if(!entity||entity.status==='gone'){provisionalFall?.restore();provisionalFall=null;fallToken=null;fallDecisionToken=null;fallDecisionClip=null;reconcile=null;root.visible=false;return;}if(entity.id!==actorId||entity.species!==species)throw Error('Confirmed animal identity or species changed');const elapsed=confirmedClock?.elapsed??state.elapsed,exit=pose?.visualTransition==='recovery-exit',exitImpact=exit?getProvisional(entity,state.elapsed):null,physical=pose&&!(exit&&exitImpact)?pose:null;if(physical&&!exit&&reconcileImpactPose&&!wasPhysical&&(provisionalFall||impactData.impactApplied)){const values=[];model.updateWorldMatrix(true,false);const worldPosition=model.getWorldPosition(new THREE.Vector3()),worldQuaternion=model.getWorldQuaternion(new THREE.Quaternion());model.traverse(node=>{if(node===model||node.isBone)values.push({node,position:node.position.clone(),quaternion:node.quaternion.clone()});});reconcile={at:clock(),values,worldPosition,worldQuaternion,anchored:false};}provisionalFall?.restore();
  root.visible=true;if(physical){provisionalFall=null;fallToken=null;fallDecisionToken=null;fallDecisionClip=null;baked?.disable();bakedRun?.disable();for(const item of bakedAttacks.values())item.candidate.disable();restoreAnimalImpact(impactData);if(!exit)onPhysical();if(physical.actorId!==actorId)throw Error('Confirmed animal pose belongs to another actor');applyConfirmedAnimalPose(root,model,visualPose(physical));if(reconcile){if(!reconcile.anchored){const item=reconcile.values[0],inverseRoot=root.getWorldQuaternion(new THREE.Quaternion()).invert();item.position.copy(root.worldToLocal(reconcile.worldPosition));item.quaternion.copy(inverseRoot.multiply(reconcile.worldQuaternion));reconcile.anchored=true;}const t=THREE.MathUtils.clamp((clock()-reconcile.at)/150,0,1),blend=t*t*(3-2*t);for(const item of reconcile.values){item.node.position.lerpVectors(item.position,item.node.position,blend);item.node.quaternion.slerp(item.quaternion,1-blend);}root.updateMatrixWorld(true);if(t>=1)reconcile=null;}if(experimentalPoseReconciliation&&!exit){if(anatomic)anatomic.apply();else supportPhysical();}applyActorExpression(expressionData,entity,'animal',elapsed);wasPhysical=true;wasVisualTransition=exit;return;}
  reconcile=null;
  if(nativePickVariant?.current()){root.visible=true;return;}
  if(wasPhysical){resetRig();wasPhysical=false;wasVisualTransition=false;}
  const visualAnchor=getProvisionalAnchor();const hasTerrain=hasResidentActorTerrain(residency,visualAnchor?.x??entity.x,visualAnchor?.z??entity.z);root.visible=hasTerrain;
  if(hasTerrain)root.position.set(entity.x,sampleTerrain(entity.x,entity.z),entity.z);else root.position.set(entity.x,root.position.y,entity.z);root.rotation.y=entity.downHeading!==undefined&&(entity.fallRemaining>0||entity.recovery)?entity.downHeading:entity.path?.length?Math.atan2(entity.path[0].x-entity.x,entity.path[0].z-entity.z):entity.heading??0;
  if(visualAnchor){root.position.set(visualAnchor.x,visualAnchor.y,visualAnchor.z);root.rotation.y=visualAnchor.yaw;}
  const motion=animalPose(entity,elapsed),clip=clips.find(item=>item.name===motion.name);if(!clip)throw Error('Missing confirmed animal clip '+motion.name);
  const provisional=exitImpact??getProvisional(entity,state.elapsed);if(!provisional){provisionalFall=null;fallToken=null;fallDecisionToken=null;fallDecisionClip=null;}restoreAnimalImpact(impactData);
  const resting=entity.status==='waiting'&&!entity.path;
  for(const item of bakedAttacks.values())item.candidate.disable();
  const attack=bakedAttacks.get(motion.name)?.candidate;
  if(!provisional&&attack&&entity.status==='attacking'&&!entity.recovery&&!entity.fallRemaining){baked?.disable();bakedRun?.disable();attack.set(motion.time,{advance:true});applyActorExpression(expressionData,entity,'animal',elapsed);return;}
  if(!provisional&&bakedRun&&motion.name==='Running'&&['entering','retreating'].includes(entity.status)&&!entity.recovery&&!entity.fallRemaining){baked?.disable();bakedRun.set(motion.time,{advance:true});applyActorExpression(expressionData,entity,'animal',elapsed);return;}bakedRun?.disable();if(!provisional&&baked&&motion.name==='Walking'&&(entity.status==='walking'||resting)&&!entity.recovery&&!entity.fallRemaining){baked.set(motion.time,{advance:!resting});applyActorExpression(expressionData,entity,'animal',elapsed);return;}baked?.disable();
  if(key!==motion.key){action?.stop();action=mixer.clipAction(clip);action.reset().setLoop(motion.loop?THREE.LoopRepeat:THREE.LoopOnce,motion.loop?Infinity:1).play();action.paused=true;action.clampWhenFinished=true;key=motion.key;}
  action.time=motion.time;mixer.update(0);if(provisional){const hit=provisional.animal.magicImpact,d=hit.direction,h=visualAnchor?.yaw??entity.heading??0,dx=d.x*Math.cos(h)-d.z*Math.sin(h),dz=d.x*Math.sin(h)+d.z*Math.cos(h),axis=Math.abs(dx)>Math.abs(dz)?(dx<0?'left':'side'):(dz<0?'back':'front'),direction=d.y<-.5?({front:'down',back:'downBack',side:'downSide',left:'downLeft'}[axis]):axis,candidate=getFalls()?.get(species+':'+direction);if(fallDecisionToken!==hit.at){fallDecisionToken=hit.at;fallDecisionClip=candidate??null;}const clip=fallDecisionClip;let played=false;
   if(clip){if(!provisionalFall||fallToken!==hit.at){const bones=new Map();model.traverse(o=>{if(o.isBone)bones.set(o.name.replace(/^mixamorig[:_]?/,''),o);});const entries=RAGDOLL_LINKS.map(([name])=>({bone:bones.get(name)}));if(entries.every(e=>e.bone)){root.updateMatrixWorld(true);provisionalFall=new BakedBeastFall({model,entries},clip,{clipPosition:(point,initial)=>{point.x=initial.x;point.z=initial.z;}});fallToken=hit.at;}}if(provisionalFall){const age=Math.max(0,provisional.elapsed-guardianImpactTime(hit));provisionalFall.apply(age);const t=THREE.MathUtils.clamp(age/.8,0,1),blend=t*t*(3-2*t);for(const entry of provisionalFall.entries)if(/(?:Left|Right)(?:Fore)?Arm$/.test(entry.bone.name))entry.bone.quaternion.slerp(entry.rotation,1-blend);model.updateMatrixWorld(true);played=true;}}
   if(!played){captureAnimalImpact(impactData,provisional.animal,provisional.elapsed);applyAnimalImpact(impactData,provisional.animal,provisional.elapsed);}}
  // Provisional impacts have their own presentation clock and do not mutate
  // the confirmed animal. Sample its expression from the same visual impact
  // as the recoil, then return to confirmed state when that impact ends.
  applyActorExpression(expressionData,provisional?.animal??entity,'animal',
    provisional?.elapsed??elapsed);
 }
 try{update();progressive?.start();}catch(error){bakedRun?.dispose();baked?.dispose();scene.remove(root);shared?.release();progressive?.dispose();for(const resource of resources)resource.dispose();throw error;}
 async function installBakedWalk(bake,{pipelineAdmission,signal:admissionSignal,motionBinding=null,isCurrent=()=>true}={}){
  if(closed||baked||pendingBaked)return false;if(typeof isCurrent!=='function'||motionBinding!==null&&(typeof motionBinding.originalMaterial!=='function'||typeof motionBinding.extend!=='function'||typeof pipelineAdmission?.prepareAndPublish!=='function'))throw TypeError('Invalid baked motion admission');if(bake?.meta?.species!==species||typeof pipelineAdmission?.prepare!=='function')throw TypeError('Invalid baked walking admission');if(admissionSignal?.aborted)throw new DOMException('Baked walking cancelled','AbortError');
  // The candidate must use the same authored root transform as an actor
  // created with the bake. Restore the live pose before yielding to a frame.
  const live=rest.map(item=>({node:item.node,position:item.node.position.clone(),quaternion:item.node.quaternion.clone(),scale:item.node.scale.clone()})),liveVisibility=meshRest.map(item=>({node:item.node,visible:item.node.visible}));let candidate;
  try{for(const item of rest){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of meshRest)item.node.visible=item.visible;root.updateWorldMatrix(true,true);candidate=createBakedWalkPresentation({model,root,renderer,bake,confirmedClock,phaseSource,resourceRegistry,...(motionBinding?{sourceMaterial:mesh=>motionBinding.originalMaterial(mesh)}:{})});}
  finally{for(const item of live){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of liveVisibility)item.node.visible=item.visible;root.updateWorldMatrix(true,true);}
  pendingBaked=candidate;
  try{if(motionBinding)pendingBakedMotion=motionBinding.extend(candidate.motionMeshes(),candidate.motionReplicaSources());const publish=()=>{if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked walking cancelled','AbortError');pendingBakedMotion?.activate();baked=candidate;try{update();}catch(error){baked=null;candidate.disable();pendingBakedMotion?.dispose();throw error;}bakedMotion=pendingBakedMotion;pendingBakedMotion=null;pendingBaked=null;};const options={signal:admissionSignal,include:candidate.admissionObjects(),...(pendingBakedMotion?{materialAlternatives:pendingBakedMotion.materialAlternatives()}: {})};if(pendingBakedMotion)await pipelineAdmission.prepareAndPublish(root,options,publish);else if(typeof pipelineAdmission.prepareTicket==='function'){for(;;){const ticket=await pipelineAdmission.prepareTicket(root,options);if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked walking cancelled','AbortError');baked=candidate;try{update();if(ticket.valid()){pendingBaked=null;break;}}catch(error){baked=null;candidate.disable();throw error;}baked=null;candidate.disable();update();}}else if(typeof pipelineAdmission.prepareAndPublish==='function')await pipelineAdmission.prepareAndPublish(root,options,publish);else{await pipelineAdmission.prepare(root,options);publish();}return true;}
  finally{if(pendingBaked===candidate){pendingBaked=null;const binding=pendingBakedMotion;pendingBakedMotion=null;const release=()=>{binding?.dispose();candidate.dispose();};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(root,release);else release();}}
 }
 async function installBakedRun(bake,{pipelineAdmission,signal:admissionSignal,motionBinding=null,isCurrent=()=>true}={}){
  if(closed||bakedRun||pendingRun)return false;if(typeof isCurrent!=='function'||motionBinding!==null&&(typeof motionBinding.originalMaterial!=='function'||typeof motionBinding.extend!=='function'||typeof pipelineAdmission?.prepareAndPublish!=='function'))throw TypeError('Invalid baked running motion admission');if(bake?.meta?.species!==species||bake?.meta?.clip!=='Running'||typeof pipelineAdmission?.prepare!=='function')throw TypeError('Invalid baked running admission');if(admissionSignal?.aborted)throw new DOMException('Baked running cancelled','AbortError');
  // The candidate must use the same authored root transform as an actor
  // created with the bake. Restore the live pose before yielding to a frame.
  const live=rest.map(item=>({node:item.node,position:item.node.position.clone(),quaternion:item.node.quaternion.clone(),scale:item.node.scale.clone()})),liveVisibility=meshRest.map(item=>({node:item.node,visible:item.node.visible}));let candidate;
  try{for(const item of rest){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of meshRest)item.node.visible=item.visible;root.updateWorldMatrix(true,true);candidate=createBakedWalkPresentation({model,root,renderer,bake,confirmedClock,phaseSource,resourceRegistry,...(motionBinding?{sourceMaterial:mesh=>motionBinding.originalMaterial(mesh)}:{})});}
  finally{for(const item of live){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of liveVisibility)item.node.visible=item.visible;root.updateWorldMatrix(true,true);}
  pendingRun=candidate;
  try{if(motionBinding)pendingRunMotion=motionBinding.extend(candidate.motionMeshes(),candidate.motionReplicaSources());const publish=()=>{if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked running cancelled','AbortError');pendingRunMotion?.activate();bakedRun=candidate;try{update();}catch(error){bakedRun=null;candidate.disable();pendingRunMotion?.dispose();throw error;}bakedRunMotion=pendingRunMotion;pendingRunMotion=null;pendingRun=null;};const options={signal:admissionSignal,include:candidate.admissionObjects(),...(pendingRunMotion?{materialAlternatives:pendingRunMotion.materialAlternatives()}: {})};if(pendingRunMotion)await pipelineAdmission.prepareAndPublish(root,options,publish);else if(typeof pipelineAdmission.prepareTicket==='function'){for(;;){const ticket=await pipelineAdmission.prepareTicket(root,options);if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked running cancelled','AbortError');bakedRun=candidate;try{update();if(ticket.valid()){pendingRun=null;break;}}catch(error){bakedRun=null;candidate.disable();throw error;}bakedRun=null;candidate.disable();update();}}else if(typeof pipelineAdmission.prepareAndPublish==='function')await pipelineAdmission.prepareAndPublish(root,options,publish);else{await pipelineAdmission.prepare(root,options);publish();}return true;}
  finally{if(pendingRun===candidate){pendingRun=null;const binding=pendingRunMotion;pendingRunMotion=null;const release=()=>{binding?.dispose();candidate.dispose();};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(root,release);else release();}}
 }
 async function installBakedAttack(bake,{pipelineAdmission,signal:admissionSignal,motionBinding=null,isCurrent=()=>true}={}){
  // This admits a clip into the actor's reusable library. update() below chooses
  // its visibility and phase from the latest confirmed action, never from the
  // attack that originally requested preparation.
  const name=bake?.meta?.clip;if(closed||bakedAttacks.has(name)||pendingAttacks.has(name))return false;if(typeof isCurrent!=='function'||motionBinding!==null&&(typeof motionBinding.originalMaterial!=='function'||typeof motionBinding.extend!=='function'||typeof pipelineAdmission?.prepareAndPublish!=='function'))throw TypeError('Invalid baked attack motion admission');if(bake?.meta?.species!==species||bake?.meta?.playback!=='once'||!['Charged_Upward_Slash','Right_Hand_Sword_Slash','Weapon_Combo','Weapon_Combo_2'].includes(name)||typeof pipelineAdmission?.prepare!=='function')throw TypeError('Invalid baked attack admission');if(admissionSignal?.aborted)throw new DOMException('Baked attack cancelled','AbortError');
  const live=rest.map(item=>({node:item.node,position:item.node.position.clone(),quaternion:item.node.quaternion.clone(),scale:item.node.scale.clone()})),visibility=meshRest.map(item=>({node:item.node,visible:item.node.visible}));let candidate,binding=null;
  try{for(const item of rest){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of meshRest)item.node.visible=item.visible;root.updateWorldMatrix(true,true);candidate=createBakedWalkPresentation({model,root,renderer,bake,confirmedClock,phaseSource,resourceRegistry,...(motionBinding?{sourceMaterial:mesh=>motionBinding.originalMaterial(mesh)}:{})});}
  finally{for(const item of live){item.node.position.copy(item.position);item.node.quaternion.copy(item.quaternion);item.node.scale.copy(item.scale);}for(const item of visibility)item.node.visible=item.visible;root.updateWorldMatrix(true,true);}
  pendingAttacks.set(name,candidate);try{if(motionBinding)binding=motionBinding.extend(candidate.motionMeshes(),candidate.motionReplicaSources());const publish=()=>{if(closed||admissionSignal?.aborted||!isCurrent())throw new DOMException('Baked attack cancelled','AbortError');binding?.activate();bakedAttacks.set(name,{candidate,binding});try{update();}catch(error){bakedAttacks.delete(name);candidate.disable();throw error;}pendingAttacks.delete(name);};const options={signal:admissionSignal,include:candidate.admissionObjects(),...(binding?{materialAlternatives:binding.materialAlternatives()}: {})};if(typeof pipelineAdmission.prepareAndPublish==='function')await pipelineAdmission.prepareAndPublish(root,options,publish);else{await pipelineAdmission.prepare(root,options);publish();}return true;}
  finally{if(pendingAttacks.get(name)===candidate){pendingAttacks.delete(name);const release=()=>{binding?.dispose();candidate.dispose();};if(typeof pipelineAdmission.deferRelease==='function')pipelineAdmission.deferRelease(root,release);else release();}}
 }
 function nativeVariantSourceSafe(){return !closed&&!historicalPose&&!getPose()&&!getProvisional(getEntity(),state.elapsed)&&!guardianPrelude&&!wasPhysical&&!provisionalFall&&!reconcile;}
 function prepareNativeMotionVariant(nextPhaseSource,{clipBakes=[],clip=null}={}){
  if(clip!==null&&!['Walking','Running',...bakedAttacks.keys()].includes(clip))throw Error('Unsupported native locomotion clip');
  const selected=clip==='Walking'?baked:clip==='Running'?bakedRun:clip!==null?bakedAttacks.get(clip)?.candidate:baked?.isEnabled()?baked:bakedRun?.isEnabled()?bakedRun:[...bakedAttacks.values()].find(item=>item.candidate.isEnabled())?.candidate,
   presentations=[baked,bakedRun,...[...bakedAttacks.values()].map(item=>item.candidate)].filter(Boolean),
   visibility=presentations.map(value=>({value,enabled:value.isEnabled()}));
  if(!selected||!nativeVariantSourceSafe())throw Error('Native animal variant unavailable');
  let previous=nativePickVariant;const prepared=selected.prepareMaterialVariant(nextPhaseSource,{clipBakes,allowDisabled:clip!==null}),sourceVisibility=[];model.traverse(node=>{if(node.isMesh)sourceVisibility.push({node,visible:node.visible});});let released=false,active=false;
  const unchanged=()=>nativeVariantSourceSafe()&&visibility.every(item=>item.value.isEnabled()===item.enabled)&&sourceVisibility.every(item=>item.node.visible===item.visible),ownsSelected=()=>[baked,bakedRun,...[...bakedAttacks.values()].map(item=>item.candidate)].includes(selected),
   current=()=>!released&&!closed&&ownsSelected()&&selected.isEnabled()&&nativePickVariant===token;
  const token={materialAlternatives:prepared.materialAlternatives,replicaSources:prepared.replicaSources,valid:()=>!released&&!active&&!closed&&nativePickVariant===previous&&ownsSelected()&&unchanged()&&prepared.valid(),
   activate(){
    if(released||active||closed||nativePickVariant!==previous||!ownsSelected()||!unchanged()||!prepared.valid())throw Error('Native motion variant changed');
    prepared.activate();previous?.hideExtraMeshes();
    for(const value of presentations)if(value!==selected)value.disable();
    if(!selected.isEnabled())selected.set(0,{advance:false});for(const value of presentations)value.hideSources();active=true;nativePickVariant=token;
   },current,
    canReuse:()=>!released&&!closed&&prepared.reusable&&ownsSelected()&&selected.isEnabled(),prepareReuse(){if(released||closed||active||!prepared.reusable||!ownsSelected()||!selected.isEnabled()||nativePickVariant===token)throw Error('Retired native variant unavailable');prepared.prepareReuse();previous=nativePickVariant;for(const item of visibility)item.enabled=item.value.isEnabled();for(const item of sourceVisibility)item.visible=item.node.visible;return true;},
    suspend(){if(released||closed||!active||nativePickVariant===token||!prepared.reusable)throw Error('Native variant is not retired');prepared.rollbackActivation();active=false;previous=null;},
   rollbackActivation(){
    if(released||!active||nativePickVariant!==token||presentations.some(value=>value.isEnabled()!==(value===selected)))throw Error('Native motion activation cannot be rolled back');
    prepared.rollbackActivation();
    for(const item of visibility)if(item.enabled)item.value.restoreVisibility();else item.value.disable();
    previous?.restoreExtraMeshes();for(const item of sourceVisibility)item.node.visible=item.visible;
    if(!unchanged())throw Error('Native motion source changed');nativePickVariant=previous;active=false;
   },hideExtraMeshes:()=>prepared.hideExtraMeshes(),restoreExtraMeshes:()=>prepared.restoreExtraMeshes(),
   deactivate(){if(nativePickVariant===token){prepared.deactivate();nativePickVariant=null;}},
   preparePick:()=>{if(!current())throw Error('Native motion pick unavailable');return prepared.preparePick();},
   dispose(){if(released)return;released=true;if(nativePickVariant===token){prepared.deactivate();nativePickVariant=null;}previous=null;prepared.dispose();}};
  return token;
 }

 function bakedRunningMeshes(){return bakedRun?.motionMeshes()??[];}
 function restoreGuardianPrelude(pose,at){
  if(pose?.active!==false||pose.actorId!==actorId||pose.visualTransition!==undefined||state.elapsed!==at||
     !nativeVariantSourceSafe()||nativePickVariant?.current()||getEntity()?.id!==actorId)
   throw Error('Invalid recovered Guardian pre-impact rig');
  const visual=visualPose({...pose,active:true});
  validateConfirmedAnimalPose(model,visual);
  baked?.disable();bakedRun?.disable();for(const item of bakedAttacks.values())item.candidate.disable();
  restoreAnimalImpact(impactData);
  guardianPrelude={at,pose,visual};
  update();
 }
 function recoveredGuardianPoseCurrent(pose){
  if(closed||!root.visible||historicalPose||provisionalFall||reconcile)return false;
  const prelude=pose?.active===false;
  const owns=prelude?guardianPrelude?.at===state.elapsed&&!getPose()&&sameRecoveredGuardianPose(guardianPrelude.pose,pose):
   wasPhysical&&wasVisualTransition===(pose?.visualTransition==='recovery-exit')&&sameRecoveredGuardianPose(getPose(),pose);
  if(!owns)return false;
  const expected=prelude?guardianPrelude.visual:visualPose(pose),bones=validateConfirmedAnimalPose(model,expected);
  const matches=(node,value)=>[...node.position.toArray(),...node.quaternion.toArray(),...node.scale.toArray()]
    .every((n,i)=>n===value[i]);
  return matches(root,expected.root)&&matches(model,expected.model)&&bones.every((bone,i)=>matches(bone,expected.bones[i].transform));
 }
 function preparePick(){if(nativePickVariant?.current())return nativePickVariant.preparePick();for(const item of bakedAttacks.values())if(item.candidate.isEnabled())return item.candidate.preparePick();return bakedRun?.isEnabled()?bakedRun.preparePick():baked?.isEnabled()?baked.preparePick():()=>{};}
 return {root,update,restoreGuardianPrelude,recoveredGuardianPoseCurrent,bakedRunningMeshes,hasBakedWalking:()=>baked!==null,bakedWalkingReplicaSources:()=>baked?.motionReplicaSources()??null,nativeVariantSourceSafe,prepareNativeMotionVariant,setHistoricalPose(pose){if(closed)throw Error('Animal disposed');validateConfirmedAnimalPose(model,visualPose(pose));historicalPose=pose;update();},clearHistoricalPose(){historicalPose=null;},preparePick,installBakedWalk,installBakedRun,installBakedAttack,admissionObjects:()=>[...(baked?.admissionObjects()??[]),...(bakedRun?.admissionObjects()??[]),...[...bakedAttacks.values()].flatMap(item=>item.candidate.admissionObjects())],...(import.meta.env?.DEV?{auditPoseForQa(){const pose=historicalPose??getPose();if(!pose||!wasPhysical||wasVisualTransition)return null;const normalized=visualPose(pose),bones=validateConfirmedAnimalPose(model,normalized),diff=(node,v)=>{const actual=[...node.position.toArray(),...node.quaternion.toArray(),...node.scale.toArray()];return Math.max(...actual.map((x,i)=>Math.abs(x-v[i])));};return {actorId,historical:historicalPose!==null,expectedBones:normalized.bones.length,visualBones:bones.length,maxError:Math.max(diff(root,normalized.root),diff(model,normalized.model),...bones.map((bone,i)=>diff(bone,normalized.bones[i].transform)))};}}:{}),validatePose(pose){validateConfirmedAnimalPose(model,visualPose(pose));},isPhysical(){return wasPhysical&&!wasVisualTransition;},isBakedWalking(){return baked?.isEnabled()??false;},isBakedRunning(){return bakedRun?.isEnabled()??false;},isBakedAttacking(){return [...bakedAttacks.values()].some(item=>item.candidate.isEnabled());},bakedAttackClip(){for(const [name,item] of bakedAttacks)if(item.candidate.isEnabled())return name;return null;},isProvisionalFalling(){return !!provisionalFall;},isReconciling(){return !!reconcile;},tick(now){progressive?.tick(now);},dispose(){if(closed)return;closed=true;nativePickVariant?.dispose();provisionalFall?.restore();for(const item of bakedAttacks.values()){item.binding?.dispose();item.candidate.dispose();}bakedAttacks.clear();pendingRunMotion?.dispose();pendingRun?.dispose();bakedRunMotion?.dispose();bakedRun?.dispose();pendingBakedMotion?.dispose();pendingBakedMotion=null;pendingBaked?.dispose();pendingBaked=null;bakedMotion?.dispose();bakedMotion=null;baked?.dispose();scene.remove(root);mixer.stopAllAction();mixer.uncacheRoot(model);shared?.release();progressive?.dispose();for(const resource of resources)resource.dispose();}};
}
