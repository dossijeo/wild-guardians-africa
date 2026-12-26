import {loadWorkerPhysicsRig} from 'game/src/simulation/worker-physics-rig.js';
import {applyConfirmedAnimalPose} from 'game/src/rendering/confirmed-animal-pose.js';
export {workerPose} from 'game/src/rendering/worker-actions.js';
export {animalPose} from 'game/src/rendering/animal-actions.js';
export {decodeCharacterPreview} from 'game/src/rendering/decode-character-preview.js';

// The physics authority returns local bone transforms. Evaluate the original
// hierarchy once per active animal, retaining just one scratch rig per species.
// The SDL vertex shader applies the WGA bind matrix and world translation.
const rigs=new Map();
export async function confirmedPalettes(reply,s){
 const result=[];
 for(const pose of reply.physicsPoses??(reply.physicsPose?[reply.physicsPose]:[])){
  if(!pose.active)continue;
  const a=s.raid?.animals.find(v=>v.id===pose.actorId);
  if(!a||a.status==='gone')continue;
  if(!rigs.has(a.species)){
   const model=await loadWorkerPhysicsRig(a.species);
   const root=new model.constructor();
   let skeleton;
   root.add(model);
   model.traverse(node=>{
    if(node.isSkinnedMesh)skeleton??=node.skeleton;
   });
   if(!skeleton)throw Error('Missing animal skeleton');
   rigs.set(a.species,{root,model,skeleton});
  }
  const {root,model,skeleton}=rigs.get(a.species);
  // Use the web client's validation and normalization for auxiliary physics bones.
  applyConfirmedAnimalPose(root,model,{...pose,root:[0,0,0,...pose.root.slice(3)]});
  skeleton.update();
  result.push([a.id,...pose.root.slice(0,3),Array.from(skeleton.boneMatrices)]);
 }
 return result;
}
