import {copyNativeTaskActionAttestation} from './native-task-action-attestation.js';
import {nativeTaskActionActor} from './native-task-action-presentation.js';
import {copyNativeIdleCycleAttestation} from './native-idle-cycle.js';

// A stationary program is already complete at native commit. The admission
// for a restored task carries its elapsed portion in request.initialElapsed.
// Only the remaining interval belongs to this particular clock anchor.
export function stationaryWorkerProgram(source){
 const cycle=source.kind==='native-idle-cycle-attestation';
 const binding=cycle?copyNativeIdleCycleAttestation(source):copyNativeTaskActionAttestation(source);
 const r=binding.reference,worldBoundary=r.worldBoundary;
 const reference=Object.freeze({
  kind:cycle?'worker-cycle':'worker-action',
  actorId:cycle?r.actorId:nativeTaskActionActor(r.request),
  bodyId:cycle?r.bodyId:r.request.bodyId,
  worldBoundary,
  endTime:cycle?worldBoundary.effectiveTime+r.duration:r.endTime
 });
 return Object.freeze({reference,worldBoundary,binding});
}
