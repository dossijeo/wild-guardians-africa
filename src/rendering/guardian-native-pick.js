import {nativeAnimalCropSuccessor,sameNativeAnimalCropReference} from '../world/native-animal-crop-resource.js';
import {sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {captureNativeRoutePickFrame} from './native-route-pick-frame.js';
import {assertPickFrame} from './verified-camera-pick.js';

export function guardianFrameTokenMatches(a,b){
 return !!a&&!!b&&a.sequence===b.sequence&&a.terrainGeneration===b.terrainGeneration&&
  a.selectableGeneration===b.selectableGeneration&&a.cameraVersion===b.cameraVersion&&
  (a.viewportVersion??0)===(b.viewportVersion??0);
}

function staleGuardianPick(condition){
 const error=Error('Stale WebGPU pick');error.details={condition};throw error;
}

// Resolve the ray against an ordinary packet that actually submitted. The
// original token authorizes its camera, terrain and acquired animal only.
export function pickSubmittedGuardian({surface,source,rendered,submission,cameraVersion,viewportVersion,coordinate}){
 const token=rendered.token,old=source.token,reference=source.reference;
 const witness=submission.guardianPointerFrame,original=submission.guardianPointerOriginal;
 if(token.cameraVersion!==old.cameraVersion||(token.viewportVersion??0)!==(old.viewportVersion??0)||
    token.terrainGeneration!==old.terrainGeneration||token.sequence<old.sequence)staleGuardianPick('view');
 if(!sameNativeAnimalCropReference(reference,rendered.reference)||
    !sameNativeAnimalCropReference(reference,surface.nativeGuardianPickReference()))staleGuardianPick('animal');
 if(!witness||!original||original.sequence!==source.transportSequence||witness.sequence!==submission.sequence||
    original.cameraVersion!==old.cameraVersion||(original.viewportVersion??0)!==(old.viewportVersion??0)||
    witness.cameraVersion!==token.cameraVersion||(witness.viewportVersion??0)!==(token.viewportVersion??0)||
    !sameNativeWorldBoundary(source.worldBoundary,rendered.worldBoundary)||
    !sameNativeWorldBoundary(original.worldBoundary,source.worldBoundary)||
    !sameNativeWorldBoundary(witness.worldBoundary,rendered.worldBoundary))staleGuardianPick('submission');
 const containsAnimal=sample=>sample.bindings?.some(binding=>binding.nativeAnimalCrop&&
  nativeAnimalCropSuccessor(reference,binding.nativeAnimalCrop)&&binding.executionEpoch===reference.worldBoundary.effectiveTime);
 if(!containsAnimal(original)||!containsAnimal(witness))staleGuardianPick('binding');
 assertPickFrame(surface,token,{cameraVersion,viewportVersion});
 const frame=captureNativeRoutePickFrame({nativeRouteFrame:original});
 const result=surface.withSubmittedPickTime(frame,()=>{
  const picked=surface.pick(coordinate);
  if(picked.incomplete||picked.sequence!==token.sequence||picked.entityId!=='animal-'+reference.actorId)
   staleGuardianPick(picked.incomplete?'incomplete':picked.sequence!==token.sequence?'sequence':'other-target');
  const guardianContext=surface.guardianContext();
  if(!guardianContext)throw Error('Guardian context unavailable');
  return {...picked,guardianContext,guardianSubmittedFrame:token};
 });
 return result;
}
