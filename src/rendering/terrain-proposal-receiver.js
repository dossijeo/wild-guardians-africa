import {copyNativePlantSuppression,sameNativePlantSuppression} from '../world/native-plant-suppression.js';
import {terrainStopReservation,terrainStopWireProtocol,hasOtherTerrainStopField} from '../simulation/terrain-stop-reservation.js';
import {copyNativeWorldStopEffects} from '../world/native-suspended-body-reference.js';
import {copyNativeWorldBoundary,sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {sameTerrainResourcePayload} from '../world/terrain-resource-payload.js';
import {estimateRetainedBytes} from '../simulation/retained-size.js';
import {copyNativeCenterPlacement,sameNativeCenterPlacement} from '../world/native-center-placement.js';
import {copyNativeVillageFoundation,sameNativeVillageFoundation} from '../world/native-village-foundation.js';

// Uses the real terrain/biome batch preparer and its reservations. No second
// coordinator or persistent scene mutation is allowed during preparation. A
// synchronous command capture restores its render selection before yielding.
export function createTerrainProposalReceiver({port,session,snapshot,prepare,validate,maxHistory,maxHistoryBytes,onChange,onError}){
 let slot=null,closed=false,lastId=0;
 const reply=(kind,item,extra={})=>port.postMessage({kind,session,epoch:item.epoch,id:item.id,sequence:item.sequence,worldBoundary:item.boundary,...extra});
 function cancel(){const item=slot;if(!item)return;slot=null;item.controller.abort();try{item.handle?.abort();}finally{onChange();}}
 function current(item){const base=snapshot();return !closed&&slot===item&&!item.controller.signal.aborted&&base.idle&&base.sequence===item.baseSequence&&base.epoch===item.epoch;}
 function accept(data){
  if(!['terrainProposal','terrainProposalCommit','terrainProposalAbort'].includes(data?.kind))return false;
  if(data.session!==session||!Number.isSafeInteger(data.id)||data.id<1)throw Error('Invalid native terrain proposal');
  const boundary=copyNativeWorldBoundary(data.worldBoundary);if(!boundary)throw Error('Missing native terrain proposal identity');
  if(data.kind!=='terrainProposal'){
   if(data.id>lastId)throw Error('Unknown native terrain proposal');const item=slot;if(!item||item.id!==data.id)return true;
   if(data.sequence!==item.sequence||data.epoch!==item.epoch||!sameNativeWorldBoundary(boundary,item.boundary))throw Error('Native terrain proposal control mismatch');
   if(data.kind==='terrainProposalAbort'){cancel();return true;}
   if(item.phase!=='ready'||!current(item)||item.handle?.valid()!==true)throw Error('Native terrain proposal became stale');
   if(hasOtherTerrainStopField(data,'bindingField',item.stopProtocol))throw Error('Native terrain stop commit has another family');
   if(item.stopTemplate){const binding=item.stopProtocol.codec.copyAttestation(data[item.stopProtocol.bindingField]),actual=copyNativeWorldBoundary(data.committedWorldBoundary);if(!binding.projection||!item.stopProtocol.codec.sameReference(binding.preparedReference,item.stopTemplate)||!sameNativeWorldBoundary(binding.reference.worldBoundary,actual)||estimateRetainedBytes(binding)>item.stopBindingBytes)throw Error('Native terrain final stop differs from its prepared identity or reservation');item.stopBinding=binding;item.committedBoundary=actual;}
   else if(data.committedWorldBoundary!==undefined)throw Error('Native terrain stop cannot upgrade an untyped preparation');
   const center=data.nativeCenterPlacement===undefined?null:copyNativeCenterPlacement(data.nativeCenterPlacement,{committed:true});
   if((item.center||center)&&!sameNativeCenterPlacement(item.center,center))throw Error('Native center commit differs from preparation');
   item.committedCenter=center;
   const plant=data.nativePlantSuppression===undefined?null:copyNativePlantSuppression(data.nativePlantSuppression);
   if((item.plant||plant)&&!sameNativePlantSuppression(item.plant,plant))throw Error('Native plant commit differs from preparation');
   const village=data.nativeVillageFoundation===undefined?null:copyNativeVillageFoundation(data.nativeVillageFoundation);
   if((item.village||village)&&!sameNativeVillageFoundation(item.village,village))throw Error('Native village commit differs from preparation');
   item.phase='armed';onChange();return true;
  }
  if(closed||slot||data.id<=lastId||!prepare)throw Error('Native terrain proposal unavailable');if(data.retainsNativeAssignments!==undefined&&typeof data.retainsNativeAssignments!=='boolean')throw TypeError('Invalid native assignment retention proof');lastId=data.id;
  const item={id:data.id,sequence:data.sequence,baseSequence:data.baseSequence,epoch:data.epoch,boundary,controller:new AbortController(),phase:'preparing',messages:data.messages,charge:data.bytes+256*((data.messages?.length??0)+1)};
  const base=snapshot(),messages=data.messages;
  if(typeof data.epoch!=='string'||!data.epoch||!Number.isSafeInteger(data.sequence)||!base.idle||data.baseSequence!==base.sequence||data.sequence!==base.sequence+1||data.epoch!==base.epoch||!Array.isArray(messages)||!Number.isSafeInteger(data.bytes)||data.bytes<0||messages.length+1>Math.floor(maxHistory/2)||data.bytes+256*(messages.length+1)>Math.floor(maxHistoryBytes/2)){reply('terrainProposalRejected',item,{message:'Native terrain proposal boundary or capacity unavailable'});return true;}
  const stopEffects=data.stopEffects===undefined?null:copyNativeWorldStopEffects(data.stopEffects,boundary);if(data.stopEffects!==undefined&&!stopEffects)throw Error('Missing native route stop effects');if(stopEffects&&stopEffects.retainsNativeAssignments!==data.retainsNativeAssignments)throw Error('Conflicting native stop and retention effects');
  const stopProtocol=terrainStopWireProtocol(data),stopTemplate=stopProtocol?stopProtocol.codec.copyProposal({...stopEffects,kind:stopProtocol.codec.kind,worldBoundary:boundary,nativeStop:data[stopProtocol.wireTemplateField],chunks:[],removed:[],authorizedAutonomy:false,authorizedPassage:false}).nativeStop:null;
  const center=data.nativeCenterPlacement===undefined?null:copyNativeCenterPlacement(data.nativeCenterPlacement);
  if(center&&(stopTemplate||stopEffects?.routeEffects.rows.length||stopEffects?.gateEffects.rows.length||data.retainsNativeAssignments!==true))throw Error('Invalid native center terrain proposal');
  const plant=data.nativePlantSuppression===undefined?null:copyNativePlantSuppression(data.nativePlantSuppression);
  const village=data.nativeVillageFoundation===undefined?null:copyNativeVillageFoundation(data.nativeVillageFoundation);
  if(plant&&(center||stopTemplate||stopEffects?.routeEffects.rows.length||stopEffects?.gateEffects.rows.length||
    data.retainsNativeAssignments!==true||!messages.length||messages.some(m=>m.payload?.removed||
     !Array.isArray(m.payload.instances)||m.payload.instances.some(items=>items.some(entry=>plant.props.includes(entry.id))))))
    throw Error('Native plant suppression differs from canonical terrain');
  if(village&&(center||plant||stopTemplate||stopEffects?.routeEffects.rows.length||stopEffects?.gateEffects.rows.length||
    data.retainsNativeAssignments!==true||!messages.length||messages.some(m=>m.payload?.removed||
     !Array.isArray(m.payload.instances)||m.payload.instances.some(items=>items.some(entry=>village.suppressed.includes(entry.id))))))
    throw Error('Native village suppression differs from canonical terrain');
  item.plant=plant;
  item.village=village;
  if(stopTemplate&&messages.length)throw Error('Native moving stop cannot prepare terrain geometry');
  const reservation=terrainStopReservation(stopTemplate,stopEffects),keys=new Set();let bytes=reservation.bytes+(center?estimateRetainedBytes(center):0)+(plant?estimateRetainedBytes(plant):0)+(village?estimateRetainedBytes(village):0);item.center=center;item.stopTemplate=stopTemplate;item.stopProtocol=stopProtocol;item.stopBindingBytes=reservation.bindingBytes;
  for(const message of messages){const p=message?.payload,key=`${p?.cx},${p?.cz}`;if(message.sequence!==data.sequence||message.epoch!==data.epoch||!Number.isSafeInteger(message.revision)||message.revision<1||p?.capturedAt!==boundary.effectiveTime||keys.has(key))throw Error('Invalid native terrain proposal revision');keys.add(key);validate(p,message.revision,data.epoch);bytes+=estimateRetainedBytes(p);}
  if(bytes!==data.bytes)throw Error('Native terrain proposal byte reservation mismatch');slot=item;
  Promise.resolve().then(()=>current(item)?prepare(messages,{signal:item.controller.signal,proposedWorldBoundary:boundary,retainsNativeAssignments:data.retainsNativeAssignments===true,stopEffects,...(stopTemplate?{[stopProtocol.wireTemplateField]:stopTemplate}:{}),...(center?{nativeCenterPlacement:center}:{}),...(plant?{nativePlantSuppression:plant}:{}),...(village?{nativeVillageFoundation:village}:{})}):null).then(handle=>{
   if(!current(item)){handle?.abort();if(slot===item){cancel();reply('terrainProposalInvalidated',item);}return;}
   item.handle=handle;
   if(!handle||['valid','commit','abort'].some(key=>typeof handle[key]!=='function')||handle.valid()!==true||handle.canonicalPropsUnmasked!==true){throw Error('Native terrain proposal GPU resources unavailable');}
   const prepared=copyNativeWorldBoundary(handle.preparedWorldBoundary??null);if(prepared&&!sameNativeWorldBoundary(prepared,boundary))throw Error('Native terrain prepared commands identity mismatch');
   if(center&&!prepared)throw Error('Native center lacks its prepared world boundary');
   const preparedPlant=handle.nativePlantSuppression===undefined?null:copyNativePlantSuppression(handle.nativePlantSuppression);
   const preparedVillage=handle.nativeVillageFoundation===undefined?null:copyNativeVillageFoundation(handle.nativeVillageFoundation);
   if((village||preparedVillage)&&(!prepared||!sameNativeVillageFoundation(village,preparedVillage)))
    throw Error('Native village lacks its retained foundation proof');
   if((plant||preparedPlant)&&(!prepared||!sameNativePlantSuppression(plant,preparedPlant)))
    throw Error('Native plant lacks its retained suppression proof');
   if(hasOtherTerrainStopField(handle,'preparedTemplateField',stopProtocol)||stopTemplate&&(!prepared||!stopProtocol.codec.sameReference(handle[stopProtocol.preparedTemplateField],stopTemplate)))throw Error('Native terrain lacks its retained stop template');
   item.handle=handle;item.phase='ready';reply('terrainProposalReady',item,{...(prepared?{preparedWorldBoundary:prepared}:{}),...(preparedPlant?{nativePlantSuppression:preparedPlant}:{}),...(preparedVillage?{nativeVillageFoundation:preparedVillage}:{}),...(stopTemplate?{[stopProtocol.preparedTemplateField]:stopTemplate}:{})});onChange();
  }).catch(error=>{if(slot!==item||closed)return;try{cancel();}finally{reply('terrainProposalRejected',item,{message:String(error.message??error)});}}).catch(onError);
  return true;
 }
 return {accept,invalidate(){const item=slot;if(!item||item.phase==='armed')return;cancel();reply('terrainProposalInvalidated',item);},take(messages,{signal,sequence}={}){
  const item=slot;if(!item)return null;
  const source=new Map(item.messages.map(m=>[`${m.payload.cx},${m.payload.cz}`,m]));
  if(item.phase!=='armed'||item.sequence!==sequence||messages.length!==source.size||!messages.every(m=>{const p=source.get(`${m.payload.cx},${m.payload.cz}`);return p&&p.revision===m.revision&&p.epoch===(m.epoch??null)&&sameTerrainResourcePayload(p.payload,m.payload);})||item.handle.valid()!==true)throw Error('Confirmed terrain differs from native GPU preparation');
  for(const message of messages)message.payload=source.get(`${message.payload.cx},${message.payload.cz}`).payload;
  slot=null;const raw=item.handle,abort=()=>raw.abort(),detach=()=>signal?.removeEventListener('abort',abort);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();throw new DOMException('Native terrain proposal cancelled','AbortError');}
  const settlement=item.committedCenter?{nativeCenterPlacement:item.committedCenter}:item.village?{nativeVillageFoundation:item.village}:null;
  onChange();return {canonicalPropsUnmasked:true,nativeWorldBoundary:item.committedBoundary??item.boundary,...settlement,valid:()=>raw.valid(),commit(){try{return item.stopBinding?raw.commit({worldBoundary:item.committedBoundary,[item.stopProtocol.bindingField]:item.stopBinding}):settlement?raw.commit({worldBoundary:item.boundary,...settlement}):raw.commit();}finally{detach();}},abort(){detach();item.controller.abort();return raw.abort();},identityFor(payload){return raw.identityFor?.(source.get(`${payload.cx},${payload.cz}`)?.payload)??null;}};
 },cancel,dispose(){closed=true;cancel();},retainedBytes(){return slot?.charge??0;},status(){return slot?{phase:slot.phase,sequence:slot.sequence,worldBoundary:slot.boundary}:null;}};
}
