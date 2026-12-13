import {copyNativeAnimalCropAttestation,copyNativeAnimalCropReference,sameNativeAnimalCropReference} from './native-animal-crop-resource.js';
import {nativeBarrierAdditionReferenceFromProposal,sameNativeBarrierAdditionReference,copyNativeBarrierAdditionAttestation} from './native-barrier-addition.js';
import {nativeFarmArrivalStopCodec,nativeIdleStrollStopCodec,nativeTaskRouteStopCodec} from './native-worker-route-stop-codec.js';
import {nativeIdleCycleReferenceFromProposal,sameNativeIdleCycleReference} from './native-idle-cycle.js';
import {nativeIdleStrollReferenceFromProposal,sameNativeIdleStrollReference} from './native-idle-stroll.js';
import {nativeHomeArrivalReferenceFromProposal,sameNativeHomeArrivalReference,copyNativeHomeArrivalAttestation} from './native-home-arrival.js';
import {nativeResumeReferenceFromProposal,sameNativeResumeReference} from './native-resume-reference.js';
import {nativeTaskStartReferenceFromProposal,sameNativeTaskStartReference} from './native-task-start-reference.js';
import {nativeTaskActionActor,nativeTaskActionReferenceFromProposal,sameNativeTaskActionReference} from './native-task-action-presentation.js';
import {nativeTaskConsequenceReferenceFromProposal,sameNativeTaskConsequenceReference} from './native-task-consequence.js';
import {nativeTaskSettlementReferenceFromProposal,sameNativeTaskSettlementReference} from './native-task-settlement.js';

import {nativeFarmArrivalRouteReferenceFromProposal,sameNativeFarmArrivalRouteReference} from './native-farm-arrival-route.js';
import {nativeHomeRouteReferenceFromProposal,sameNativeHomeRouteReference} from './native-home-route.js';
import {nativeInitialIdleBodyReferenceFromProposal,sameNativeInitialIdleBodyReference} from './native-initial-idle-body.js';

// Transport/resource identities only. Compatibility is reported by the current
// native revalidation; none of these profiles can issue an execution permission.
const routeCompatible=translation=>translation.sameFloat32Motion&&translation.sameFloat32Gates;
function projectedStopProfile(codec,name,{templateField,bindingField,releaseField,versionField}){
  return Object.freeze({
    proposalKind:codec.kind,templateField,bindingField,releaseField,projectedStop:true,
    reference:codec.referenceFromProposal,sameReference:codec.sameReference,compatible:translation=>translation.sameResourceOwners===true,
    receiptCompatible:(receipt,prepared)=>receipt[versionField]===1&&codec.sameReference(receipt[templateField],prepared),
    attest(native,reference,preparedReference,protocol){
      const fact=protocol.binding(reference,preparedReference);
      if(!fact?.projection||!codec.sameReference(fact.reference,reference)||!codec.sameReference(fact.preparedReference,preparedReference))throw Error(`Native ${name} stop final association unavailable`);
      return fact;
    }
  });
}
function cropProfile(kind,suffix,releaseField){
 const templateField='preparedAnimalCrop'+suffix+'Template',bindingField='nativeAnimalCrop'+suffix+'Binding',versionField='nativeAnimalCrop'+suffix+'Version';
 return Object.freeze({supportsSimulationOnly:true,proposalKind:kind===26?'native-animal-crop-route-proposal':'native-animal-crop-strike-proposal',templateField,bindingField,releaseField,
   reference:value=>copyNativeAnimalCropReference(value.reference,kind),sameReference:sameNativeAnimalCropReference,
   compatible:translation=>translation.compatible===true,
   receiptCompatible:(receipt,prepared)=>receipt[versionField]===1&&sameNativeAnimalCropReference(receipt[templateField],prepared),
   attest(native,reference,prepared,protocol){const fact=copyNativeAnimalCropAttestation(protocol.binding(),kind);
     if(!sameNativeAnimalCropReference(fact.reference,reference)||!sameNativeAnimalCropReference(fact.preparedReference,prepared))throw Error('Crop acquisition differs from its native resource');
     return fact;}
 });
}
const profiles=Object.freeze({
 'animal-crop-route':cropProfile(26,'Route','nativeAnimalCropRoutes'),
 'animal-crop-strike':cropProfile(27,'Strike','nativeAnimalCropStrikes'),
  'barrier-addition':Object.freeze({
    proposalKind:'native-barrier-addition-proposal',templateField:'preparedBarrierAdditionTemplate',bindingField:'nativeBarrierAdditionBinding',releaseField:'nativeBarrierAdditions',
    reference:nativeBarrierAdditionReferenceFromProposal,sameReference:sameNativeBarrierAdditionReference,compatible:translation=>translation.sameResourceOwners===true,
    receiptCompatible:(receipt,prepared)=>receipt.nativeBarrierAdditionVersion===1&&sameNativeBarrierAdditionReference(receipt.preparedBarrierAdditionTemplate,prepared),
    attest(native,reference,preparedReference,protocol){const fact=copyNativeBarrierAdditionAttestation(protocol.binding());if(!sameNativeBarrierAdditionReference(fact.reference,reference)||!sameNativeBarrierAdditionReference(fact.preparedReference,preparedReference))throw Error('Native solid addition final association unavailable');return fact;}
  }),
  'task-route-stop':projectedStopProfile(nativeTaskRouteStopCodec,'task route',{
    templateField:'preparedTaskRouteStopTemplate',bindingField:'nativeTaskRouteStopBinding',releaseField:'nativeTaskRouteStops',versionField:'nativeTaskRouteStopVersion'
  }),
  'farm-arrival-stop':projectedStopProfile(nativeFarmArrivalStopCodec,'farm arrival',{
    templateField:'preparedFarmArrivalStopTemplate',bindingField:'nativeFarmArrivalStopBinding',releaseField:'nativeFarmArrivalStops',versionField:'nativeFarmArrivalStopVersion'
  }),
  'idle-stroll-stop':projectedStopProfile(nativeIdleStrollStopCodec,'moving',{
    templateField:'preparedIdleStrollStopTemplate',bindingField:'nativeIdleStrollStopBinding',releaseField:'nativeStrollStops',versionField:'nativeIdleStrollStopVersion'
  }),
  'idle-stroll':Object.freeze({
    proposalKind:'native-idle-stroll-proposal',templateField:'preparedIdleStrollTemplate',bindingField:'nativeIdleStrollBinding',releaseField:'nativeStrolls',
    reference:nativeIdleStrollReferenceFromProposal,sameReference:sameNativeIdleStrollReference,compatible:translation=>translation.sameRelativeProgram&&translation.sameRelativeGateProgram,
    receiptCompatible:(receipt,prepared)=>receipt.nativeIdleStrollVersion===1&&sameNativeIdleStrollReference(receipt.preparedIdleStrollTemplate,prepared),
    attest(native,reference,preparedReference){const actual=issuedRoute(native,reference),fact=native.nativeIdleStrollBinding(reference.actorId);if(!fact||!sameNativeIdleStrollReference(fact.reference,reference)||!sameNativeIdleStrollReference(fact.preparedReference,preparedReference)||fact.assignmentSequence!==actual.assignmentSequence)throw Error('Native Idle stroll resource association unavailable');return fact;}
  }),
  'idle-cycle':Object.freeze({
    proposalKind:'native-idle-cycle-proposal',templateField:'preparedIdleCycleTemplate',bindingField:'nativeIdleCycleBinding',releaseField:'nativeIdleCycles',
    reference:nativeIdleCycleReferenceFromProposal,sameReference:sameNativeIdleCycleReference,compatible:translation=>translation.compatible===true,
    receiptCompatible:(receipt,prepared)=>receipt.nativeIdleCycleVersion===1&&sameNativeIdleCycleReference(receipt.preparedIdleCycleTemplate,prepared),
    attest(native,reference,preparedReference){const fact=native.nativeIdleCycleBinding(reference.actorId);if(!fact||!sameNativeIdleCycleReference(fact.reference,reference)||!sameNativeIdleCycleReference(fact.preparedReference,preparedReference))throw Error('Native Idle cycle association unavailable');return fact;}
  }),
  'initial-idle-body':Object.freeze({
    proposalKind:'native-initial-idle-body-proposal',templateField:'preparedInitialIdleBodyTemplate',bindingField:'nativeInitialIdleBodyBinding',releaseField:'nativeInitialIdleBodies',
    reference:nativeInitialIdleBodyReferenceFromProposal,sameReference:sameNativeInitialIdleBodyReference,compatible:translation=>translation.compatible===true,
    receiptCompatible:(receipt,prepared)=>receipt.nativeInitialIdleBodyVersion===1&&sameNativeInitialIdleBodyReference(receipt.preparedInitialIdleBodyTemplate,prepared),
    attest(native,reference,preparedReference){const fact=native.nativeInitialIdleBodyBinding(reference.actorId);if(!fact||!sameNativeInitialIdleBodyReference(fact.reference,reference)||!sameNativeInitialIdleBodyReference(fact.preparedReference,preparedReference))throw Error('Native initial Idle body association unavailable');return fact;}
  }),
  'home-arrival':Object.freeze({
    proposalKind:'native-home-arrival-proposal',templateField:'preparedHomeArrivalTemplate',bindingField:'nativeHomeArrivalBinding',releaseField:'nativeHomeArrivals',
    reference:nativeHomeArrivalReferenceFromProposal,sameReference:sameNativeHomeArrivalReference,compatible:translation=>translation.sameSourceState,
    receiptCompatible:(receipt,prepared)=>receipt.nativeHomeArrivalVersion===1&&sameNativeHomeArrivalReference(receipt.preparedHomeArrivalTemplate,prepared),
    attest(native,reference,preparedReference,protocol){const fact=copyNativeHomeArrivalAttestation(protocol.binding());if(!sameNativeHomeArrivalReference(fact.reference,reference)||!sameNativeHomeArrivalReference(fact.preparedReference,preparedReference))throw Error('Native Home arrival receipt unavailable');return fact;}
  }),
  'farm-arrival':Object.freeze({
    proposalKind:'native-farm-arrival-route-proposal',templateField:'preparedFarmArrivalTemplate',bindingField:'nativeFarmArrivalBinding',releaseField:'nativeFarmArrivals',
    reference:nativeFarmArrivalRouteReferenceFromProposal,sameReference:sameNativeFarmArrivalRouteReference,compatible:routeCompatible,
    receiptCompatible:(receipt,prepared)=>receipt.nativeFarmArrivalVersion===1&&sameNativeFarmArrivalRouteReference(receipt.preparedFarmArrivalTemplate,prepared),
    attest(native,reference,preparedReference){const actual=issuedRoute(native,reference,{publicationCut:true}),fact=native.nativeFarmArrivalRouteBinding(reference.actorId);if(!fact||!sameNativeFarmArrivalRouteReference(fact.reference,reference)||!sameNativeFarmArrivalRouteReference(fact.preparedReference,preparedReference)||fact.assignmentSequence!==actual.assignmentSequence)throw Error('Native farm arrival resource association unavailable');return fact;}
  }),
  'home-route':Object.freeze({
    proposalKind:'native-home-route-proposal',templateField:'preparedHomeRouteTemplate',bindingField:'nativeHomeRouteBinding',releaseField:'nativeHomes',
    reference:nativeHomeRouteReferenceFromProposal,sameReference:sameNativeHomeRouteReference,
    compatible:translation=>translation.sameFloat32Motion&&(translation.sameFloat32Gates||translation.absoluteGateClock===true),
    receiptCompatible:(receipt,prepared)=>receipt.nativeHomeRouteVersion===1&&sameNativeHomeRouteReference(receipt.preparedHomeRouteTemplate,prepared),
    attest(native,reference,preparedReference){
      const fact=native.nativeHomeRouteBinding(reference.actorId);
      if(!fact||!sameNativeHomeRouteReference(fact.reference,reference)||!sameNativeHomeRouteReference(fact.preparedReference,preparedReference)||
         fact.assignmentSequence!==issuedRoute(native,reference,{publicationCut:true,homeBinding:fact}).assignmentSequence)
        throw Error('Native Home resource association unavailable');
      return fact;
    }
  }),
  'task-settlement':Object.freeze({
    proposalKind:'native-task-settlement-proposal',templateField:'preparedTaskSettlementTemplate',bindingField:'nativeTaskSettlementBinding',releaseField:'nativeSettlements',
    reference:nativeTaskSettlementReferenceFromProposal,sameReference:sameNativeTaskSettlementReference,
    compatible:translation=>translation.sameSourceState,
    receiptCompatible:(receipt,prepared)=>receipt.nativeTaskSettlementVersion===1&&sameNativeTaskSettlementReference(receipt.preparedTaskSettlementTemplate,prepared),
    attest(native,reference,preparedReference){const fact=native.nativeTaskSettlementBinding(reference.actorId);if(!fact||!sameNativeTaskSettlementReference(fact.reference,reference)||!sameNativeTaskSettlementReference(fact.preparedReference,preparedReference))throw Error('Native settlement resource association unavailable');return fact;}
  }),
  'task-consequence':Object.freeze({
    proposalKind:'native-task-consequence-proposal',
    templateField:'preparedTaskConsequenceTemplate',bindingField:'nativeTaskConsequenceBinding',releaseField:'nativeConsequences',
    reference:nativeTaskConsequenceReferenceFromProposal,sameReference:sameNativeTaskConsequenceReference,
    compatible:routeCompatible,
    receiptCompatible(receipt,preparedReference){return receipt.nativeTaskConsequenceVersion===1&&sameNativeTaskConsequenceReference(receipt.preparedTaskConsequenceTemplate,preparedReference);},
    attest(native,reference,preparedReference){
      const actual=issuedRoute(native,reference),fact=native.nativeTaskConsequenceBinding(reference.actorId);
      if(!fact||!sameNativeTaskConsequenceReference(fact.reference,reference)||
        !sameNativeTaskConsequenceReference(fact.preparedReference,preparedReference)||fact.assignmentSequence!==actual.assignmentSequence)
        throw Error('Native consequence resource association unavailable');
      return fact;
    }
  }),
  resume:Object.freeze({
    proposalKind:'native-route-resume-proposal',
    templateField:'preparedResumeTemplate',bindingField:'nativeResumeBinding',releaseField:'nativeResumedRoutes',
    reference:nativeResumeReferenceFromProposal,sameReference:sameNativeResumeReference,
    compatible:routeCompatible,
    attest(native,reference,preparedReference,protocol){
      const actual=issuedRoute(native,reference);
      return Object.freeze({reference,assignmentSequence:actual.assignmentSequence,
        ...(preparedReference?{preparedReference,projectionVersion:1,gateIds:protocol.gateIds()}:{})});
    }
  }),
  'task-start':Object.freeze({
    proposalKind:'native-task-start-proposal',
    templateField:'preparedTaskStartTemplate',bindingField:'nativeTaskStartBinding',releaseField:'nativeStartedRoutes',
    reference:nativeTaskStartReferenceFromProposal,sameReference:sameNativeTaskStartReference,
    receiptCompatible:(receipt,prepared)=>receipt.nativeTaskStartVersion===1&&sameNativeTaskStartReference(receipt.preparedTaskStartTemplate,prepared),
    compatible:routeCompatible,
    attest(native,reference,preparedReference){
      const actual=issuedRoute(native,reference),fact=native.nativeTaskStartBinding(reference.actorId);
      if(!fact||!sameNativeTaskStartReference(fact.reference,reference)||
        !sameNativeTaskStartReference(fact.preparedReference,preparedReference)||fact.assignmentSequence!==actual.assignmentSequence)
        throw Error('Native first-task resource association unavailable');
      return fact;
    }
  }),
  'task-action':Object.freeze({
    proposalKind:'native-task-action-proposal',
    templateField:'preparedTaskActionTemplate',bindingField:'nativeTaskActionBinding',releaseField:'nativeActions',
    reference:nativeTaskActionReferenceFromProposal,sameReference:sameNativeTaskActionReference,
    compatible:translation=>translation.sameSourceState,
    attest(native,reference,preparedReference){
      const fact=native.nativeTaskActionBinding(nativeTaskActionActor(reference.request));
      if(!fact||!sameNativeTaskActionReference(fact.reference,reference)||
        !sameNativeTaskActionReference(fact.preparedReference,preparedReference))
        throw Error('Native action resource association unavailable');
      return fact;
    }
  })
});

function issuedRoute(native,reference,{publicationCut=false,homeBinding=null}={}){
  const actual=native.nativeRouteTiming(reference.expectedRouteHandle,homeBinding);
  if(!actual||actual.actorId!==reference.actorId||(publicationCut?(actual.publicationStartTime??actual.startTime):actual.startTime)!==reference.worldBoundary.effectiveTime||
    actual.endTime!==reference.endTime||actual.assignmentSequence<=reference.sourceControlSequence||
    native.nativeSuspendedGateRoute(reference.actorId)!==null)
    throw Error('Committed native resume differs from its proposed assignment');
  return actual;
}

export function nativeResourceAdmissionProfile(kind='resume'){
  if(!Object.hasOwn(profiles,kind))throw TypeError('Unsupported native admission motion');
  return profiles[kind];
}
