import {int,uniform} from 'three/tsl';
import {nativeAnimalStrikeClipAge} from '../world/native-animal-crop-resource.js';
import {raidStrikeClips} from '../simulation/raids.js';
import {createAnimalCropGpuMotion} from './native-gpu-motion.js';
import {markRemoteAnimalCropNode} from './remote-clock-bindings.js';
import {createNativeStationaryGpuTransform} from './native-stationary-gpu-transform.js';

export function animalProgramClips(ref){
 return ref.kind===26?['Walking','Running']:[raidStrikeClips[ref.clip]];
}

// Both the original roster and a late subscriber use the same GPU transform,
// authored clip phase and picking time, regardless of when a pipeline is ready.
export function createAnimalProgramMotion(ref,support,{anchorPosition=null,anchorYaw=0,resourceRegistry=null,getPickAge,observed=false}={}){
 const actorId='animal-'+ref.actorId,names=animalProgramClips(ref);
 if(ref.kind===26){
  const motion=createAnimalCropGpuMotion({actorId,support,anchorPosition,anchorYaw,resourceRegistry,observed});
  const sampleAt=()=>ref.worldBoundary.effectiveTime+(getPickAge?getPickAge(ref):motion.clockNode.value);
  const phaseSource={clipNames:names,clipNode:motion.runningNode.greaterThan(.5).select(int(1),int(0)),
    resolve:(fallback,clip,duration)=>motion.resolve(fallback,clip,duration),
    sampleClip:()=>names[motion.sample(sampleAt()).running?1:0],
    sampleForClip:(clip,duration)=>motion.sampleForClip(sampleAt(),clip,duration)};
  return {motion,clockNode:motion.clockNode,phaseSource,sampleAt};
 }
 if(ref.kind!==27)throw Error('Unknown animal program');
 const transform=createNativeStationaryGpuTransform({origin:ref,height:support.point.height,heading:ref.yaw,anchorPosition,anchorYaw,heightOffset:0,label:'crop strike'});
 const clockNode=markRemoteAnimalCropNode(uniform(0),ref,observed);
 const node=(ref.restore?clockNode.add(nativeAnimalStrikeClipAge(ref,0)):clockNode).clamp(0,ref.duration);
 const sampleAt=()=>getPickAge?getPickAge(ref):clockNode.value;
 const motion={...transform,actorId,status:()=>({installed:{start:transform.bindingAnchor}})};
 const phaseSource={clipNames:names,clipNode:int(0),resolve:()=>node,sampleClip:()=>names[0],sampleForClip:()=>nativeAnimalStrikeClipAge(ref,sampleAt())};
 return {motion,clockNode,phaseSource,sampleAt};
}
