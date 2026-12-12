import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeAnimalCropAttestation} from './native-animal-crop-resource.js';
import {copyNativeHomeRouteAttestation} from './native-home-route.js';
import {copyNativeHomeArrivalAttestation} from './native-home-arrival.js';
import {copyNativeShieldWorld} from './native-shield-world.js';

// Transport identities for additions prepared by the existing world owner.
// These values issue neither route nor clock permissions.
const dimensions=['x','z','halfX','halfZ','yaw'];
const geometryKeys=[...dimensions,'passMask'];
const shapeKeys=['entityId',...geometryKeys];
const gateKeys=['entityId','modelId','x','z','yaw','sx','sz','mechanismId','opening','openingDirection','openingDegrees','rootMatrix','leafMatrix','proxies'];
const only=(value,keys)=>value&&Object.keys(value).every(key=>keys.includes(key));
const validGeometry=shape=>dimensions.every(key=>Number.isFinite(shape[key])&&Math.fround(shape[key])===shape[key])&&
 shape.halfX>0&&shape.halfZ>0&&shape.halfX<=100&&shape.halfZ<=100;
const copyGeometry=(item,keys)=>Object.freeze(Object.fromEntries(keys.map(key=>[key,item[key]])));
function copyGateProxies(proxies){
 if(!Array.isArray(proxies)||proxies.length!==3)throw TypeError('Invalid native gate proxies');
 return Object.freeze(Array.from(proxies,(shape,index)=>{
  if(!only(shape,geometryKeys)||!validGeometry(shape)||shape.passMask!==(index===2?1:0))throw TypeError('Invalid native gate proxy');
  return copyGeometry(shape,geometryKeys);
 }));
}
export function copyNativeBarrierAdditions(value,{fixedGates=false}={}){
 if(!Array.isArray(value)||!value.length||value.length>256)throw TypeError('Invalid native solid additions');
 const ids=new Set();let solids=false,hasFixedGate=false;
 const additions=value.map(item=>{
  const grouped=fixedGates&&item?.proxies!==undefined;
  if(!only(item,grouped?['entityId','proxies']:shapeKeys)||typeof item.entityId!=='string'||!item.entityId||item.entityId.length>256||ids.has(item.entityId)||
     grouped&&solids||!grouped&&(item.passMask!==0||!validGeometry(item)))throw TypeError('Invalid native solid addition identity or shape');
  ids.add(item.entityId);
  if(grouped){hasFixedGate=true;return Object.freeze({entityId:item.entityId,proxies:copyGateProxies(item.proxies)});}
  solids=true;return copyGeometry(item,shapeKeys);
 });
 if(fixedGates&&!hasFixedGate)throw TypeError('Missing fixed native gate');
 return Object.freeze(additions);
}
function copyPreparedGate(value){
 const matrix=items=>Array.isArray(items)&&items.length===16&&items.every(Number.isFinite);
 const id=typeof value?.entityId==='string'&&/^structure-([1-9][0-9]*)$/.exec(value.entityId);
 if(!only(value,gateKeys)||!id||!Number.isSafeInteger(Number(id[1]))||![1,2,3].includes(value.modelId)||
    ![value.x,value.z,value.yaw,value.sx,value.sz].every(Number.isFinite)||value.sx<=0||value.sz<=0||
    !Number.isSafeInteger(value.mechanismId)||value.mechanismId<1||!Number.isFinite(value.opening)||value.opening<0||value.opening>1||
    value.openingDirection!==undefined&&value.openingDirection!==-1||value.openingDegrees!==undefined&&(!Number.isInteger(value.openingDegrees)||value.openingDegrees<1||value.openingDegrees>=90)||
    !matrix(value.rootMatrix)||!matrix(value.leafMatrix)||value.rootMatrix[12]!==value.x||value.rootMatrix[14]!==value.z||
    !Array.isArray(value.proxies)||value.proxies.length!==3)
  throw TypeError('Invalid prepared native gate');
 const proxies=copyGateProxies(value.proxies);
 return Object.freeze({
  entityId:value.entityId,modelId:value.modelId,x:value.x,z:value.z,yaw:value.yaw,sx:value.sx,sz:value.sz,
  mechanismId:value.mechanismId,opening:value.opening,...(value.openingDirection===-1?{openingDirection:-1}:{}),...(value.openingDegrees!==undefined?{openingDegrees:value.openingDegrees}:{}),
  rootMatrix:Object.freeze([...value.rootMatrix]),leafMatrix:Object.freeze([...value.leafMatrix]),proxies
 });
}
const retainedRouteKeys=['actorId','assignmentSequence','slot','generation','bodyId'];
export function nativeGateRemovalMatchesRoute(owner,proof){
 const reference=proof?.reference,handle=reference?.expectedRouteHandle;
 return !!handle&&reference.actorId===owner.actorId&&reference.bodyId===owner.bodyId&&
  proof.assignmentSequence===owner.assignmentSequence&&handle.slot===owner.slot&&handle.generation===owner.generation;
}
function copyRetainedGateRoutes(value,{actors,bodies,slots}){
 if(!Array.isArray(value)||!value.length||value.length>32768)throw TypeError('Invalid native retained worker list');
 let previous=0;
 return Object.freeze(Array.from(value,item=>{
  if(!only(item,retainedRouteKeys)||retainedRouteKeys.some(key=>!Number.isSafeInteger(item[key])||item[key]<(key==='slot'?0:1))||
     item.actorId<=previous||item.slot>0xffffffff||item.generation>0xffffffff||actors.has(item.actorId)||
     bodies.has(item.bodyId)||slots.has(item.slot))throw TypeError('Invalid native retained worker identity');
  previous=item.actorId;actors.add(item.actorId);bodies.add(item.bodyId);slots.add(item.slot);
  return Object.freeze(Object.fromEntries(retainedRouteKeys.map(key=>[key,item[key]])));
 }));
}
export function copyFixedGateRemoval(value){
 const entityId=value?.entityId;
 if(!only(value,['entityId','nativeIds','proxies'])||!validRemovalOwner(entityId,value.nativeIds))throw TypeError('Invalid fixed gate removal identity');
 return Object.freeze({entityId,nativeIds:Object.freeze([...value.nativeIds]),proxies:copyGateProxies(value.proxies)});
}
export function copySolidWallRemoval(value){
 const {entityId,nativeIds,proxy}=value??{};
 if(!only(value,['entityId','nativeIds','proxy'])||!validRemovalOwner(entityId,nativeIds,1)||
    !only(proxy,geometryKeys)||!validGeometry(proxy)||proxy.passMask!==0)throw TypeError('Invalid native solid wall removal');
 return Object.freeze({entityId,nativeIds:Object.freeze([...nativeIds]),proxy:copyGeometry(proxy,geometryKeys)});
}
function validRemovalOwner(entityId,ids,count=3){
 const id=typeof entityId==='string'&&/^structure-([1-9][0-9]*)$/.exec(entityId);
 return id&&Number.isSafeInteger(Number(id[1]))&&Array.isArray(ids)&&ids.length===count&&
   Array.from(ids).every(value=>Number.isSafeInteger(value)&&value>=1&&value<=2147483647)&&new Set(ids).size===count;
}
function copyPreparedRemoval(value){
 const families=['retainedDeliveries','retainedStrolls','retainedHomes'];
 if(!only(value,['entityId','mechanismId','nativeIds',...families])||!validRemovalOwner(value.entityId,value.nativeIds)||!Number.isSafeInteger(value.mechanismId)||value.mechanismId<1)throw TypeError('Invalid native gate removal identity');
 const claimed={actors:new Set(),bodies:new Set(),slots:new Set()};
 const routes={};
 for(const field of families)if(Object.hasOwn(value,field))routes[field]=copyRetainedGateRoutes(value[field],claimed);
 return Object.freeze({entityId:value.entityId,mechanismId:value.mechanismId,nativeIds:Object.freeze([...value.nativeIds]),...routes});
}
export const nativeBarrierAdditionGates=reference=>reference.gates??(reference.gate?[reference.gate]:[]);
export const nativeBarrierRemovalOwners=reference=>reference.removals??(reference.removal?[reference.removal]:[]);
export const nativeBarrierAdditionOwners=reference=>reference.removal||reference.removals?nativeBarrierRemovalOwners(reference):[
 ...nativeBarrierAdditionGates(reference),...(reference.additions??[])
];
export const nativeBarrierAdditionParts=owners=>owners.flatMap(owner=>owner.proxies??[owner]);
function copyWallCollapse(value,boundary){
 const {at,end,clockSequence,rate=1}=value??{},previous=copyNativeWorldBoundary(value?.previous);
 if(!only(value,['at','end','clockSequence','previous','rate'])||!Number.isFinite(at)||!Number.isFinite(end)||
    ![1,5].includes(rate)||end<=at||end-at>.02*rate+1e-9||!Number.isSafeInteger(clockSequence)||clockSequence<1||
    (boundary.effectiveTime!==at&&boundary.effectiveTime!==end)||
    previous&&(previous.authorityEpoch!==boundary.authorityEpoch||previous.nativeSession!==boundary.nativeSession||
      previous.ticket>=boundary.ticket||previous.effectiveTime>at))throw TypeError('Invalid native solid wall collapse');
 return Object.freeze({at,end,clockSequence,previous,...(rate===1?{}:{rate})});
}
export const isNativeGateRuin=reference=>[11,12,13].includes(reference?.version);
export const gateRuinAnimalRoute=reference=>[11,14].includes(reference?.version)?reference.retreat:[12,15].includes(reference?.version)?reference.approach:null;
export const barrierRuinAnimalMotion=reference=>gateRuinAnimalRoute(reference)??(reference?.version===16?reference.strike:null);
export function copyNativeBarrierAdditionReference(value){
 if(value?.version===15||value?.version===16){
    const strike=value.version===16,key=strike?'strike':'approach';
    if(!only(value,['kind','version','worldBoundary','sourceControlSequence','removal','collapse',key])||
       value.kind!=='native-barrier-addition-reference'||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<1)
      throw TypeError('Invalid solid wall ruin with Palisade approach');
    const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
    if(!worldBoundary)throw TypeError('Missing solid wall ruin boundary');
    const removal=copySolidWallRemoval(value.removal),collapse=copyWallCollapse(value.collapse,worldBoundary);
    const motion=copyNativeAnimalCropAttestation(value[key],strike?27:26),source=motion.reference;
    if(!sameNativeWorldBoundary(collapse.previous,source.worldBoundary)||collapse.rate||
       !(source.purpose==='wall'||!strike&&source.purpose==='gate')||removal.entityId==='structure-'+source.targetId||
       source.endTime<=collapse.end||motion.assignmentSequence>value.sourceControlSequence)
      throw TypeError('Solid wall ruin lost its acquired animal motion');
    return Object.freeze({kind:value.kind,version:value.version,worldBoundary,sourceControlSequence:value.sourceControlSequence,removal,collapse,[key]:motion});
 }
 if(value?.version===14){
  if(!only(value,['kind','version','worldBoundary','sourceControlSequence','removal','collapse','retreat'])||
     value.kind!=='native-barrier-addition-reference'||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<1)
    throw TypeError('Invalid solid wall ruin with Retreat');
  const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
  if(!worldBoundary)throw TypeError('Missing solid wall ruin boundary');
  const removal=copySolidWallRemoval(value.removal),collapse=copyWallCollapse(value.collapse,worldBoundary);
  const retreat=copyNativeAnimalCropAttestation(value.retreat,26),source=retreat.reference;
  if(!sameNativeWorldBoundary(collapse.previous,source.worldBoundary)||collapse.rate||
     source.purpose!=='retreat'||source.endTime<=collapse.end||retreat.assignmentSequence>value.sourceControlSequence)
    throw TypeError('Solid wall ruin lost its acquired Retreat');
  return Object.freeze({kind:value.kind,version:14,worldBoundary,sourceControlSequence:value.sourceControlSequence,removal,collapse,retreat});
 }
 if(value?.version===13){
  if(!only(value,['kind','version','worldBoundary','sourceControlSequence','removal','collapse','finishedStrike','retainedTerrain'])||
     value.kind!=='native-barrier-addition-reference'||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<1)
    throw TypeError('Invalid stationary gate ruin reference');
  const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
  if(!worldBoundary)throw TypeError('Missing stationary gate ruin boundary');
  const removal=copyPreparedRemoval(value.removal),collapse=copyWallCollapse(value.collapse,worldBoundary);
  const finished=value.finishedStrike;
  if(!only(finished,['proof','at'])||!Number.isFinite(finished.at))throw TypeError('Missing finished gate strike');
  const proof=copyNativeAnimalCropAttestation(finished.proof,27),source=proof.reference;
  const previous=collapse.previous,original=source.worldBoundary;
  const retained=value.retainedTerrain===true&&previous&&previous.authorityEpoch===original.authorityEpoch&&
    previous.nativeSession===original.nativeSession&&previous.ticket>original.ticket&&previous.effectiveTime>=original.effectiveTime;
  if(Object.keys(removal).length!==3||!previous||collapse.rate||
     source.purpose!=='gate'||removal.entityId!=='structure-'+source.targetId||
     Object.hasOwn(value,'retainedTerrain')&&!retained||!retained&&!sameNativeWorldBoundary(original,previous)||
     proof.assignmentSequence>=value.sourceControlSequence||finished.at<source.endTime||finished.at>collapse.at)
    throw TypeError('Stationary gate ruin lost its finished strike');
  return Object.freeze({kind:value.kind,version:13,worldBoundary,sourceControlSequence:value.sourceControlSequence,
    removal,collapse,finishedStrike:Object.freeze({proof,at:finished.at}),...(retained?{retainedTerrain:true}:{})});
 }
 if(value?.version===11||value?.version===12){
  const approach=value.version===12,field=approach?'approach':'retreat';
  if(!only(value,['kind','version','worldBoundary','sourceControlSequence','removal','collapse',field,...(approach?['retainedTerrain','retiredHome','home']:[])])||
     value.kind!=='native-barrier-addition-reference'||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<0)
    throw TypeError('Invalid native gate ruin reference');
  const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
  if(!worldBoundary)throw TypeError('Missing native gate ruin boundary');
  const removal=copyPreparedRemoval(value.removal),collapse=copyWallCollapse(value.collapse,worldBoundary);
  const route=copyNativeAnimalCropAttestation(value[field],26);
  const source=route.reference.worldBoundary,prior=collapse.previous;
  const retained=value.retainedTerrain===true&&approach&&prior&&prior.authorityEpoch===source.authorityEpoch&&
    prior.nativeSession===source.nativeSession&&prior.ticket>source.ticket&&prior.effectiveTime>=source.effectiveTime;
  const retiredHome=Object.hasOwn(value,'retiredHome')?copyNativeHomeArrivalAttestation(value.retiredHome):null;
  const home=Object.hasOwn(value,'home')?copyNativeHomeRouteAttestation(value.home):null;
  if(home){
    const worker=home.reference,origin=worker.worldBoundary;
    if(retained||retiredHome||!sameNativeWorldBoundary(source,prior)||!worker.sourceRequest?.raidSpawnSequence||
       worker.actorId===route.reference.actorId||worker.bodyId===route.reference.bodyId||
       origin.authorityEpoch!==source.authorityEpoch||origin.nativeSession!==source.nativeSession||
       origin.ticket>=source.ticket||origin.effectiveTime>source.effectiveTime||
       home.assignmentSequence>=route.assignmentSequence||worker.endTime<=collapse.end||
       home.gateIds.includes(Number(removal.entityId.slice('structure-'.length))))
      throw TypeError('Native gate ruin lost its acquired Home source');
  }
  if(retiredHome){
    const arrival=retiredHome.reference,home=arrival.sourceHome,origin=home.reference.worldBoundary;
    if(retained||!home.reference.sourceRequest?.raidSpawnSequence||home.gateIds.includes(Number(removal.entityId.slice(10)))||
       arrival.bodyId===route.reference.bodyId||arrival.actorId===route.reference.actorId||
       !sameNativeWorldBoundary(prior,arrival.worldBoundary)||source.authorityEpoch!==prior.authorityEpoch||
       source.nativeSession!==prior.nativeSession||origin.ticket>=source.ticket||source.ticket>=prior.ticket||
       origin.effectiveTime>source.effectiveTime||source.effectiveTime>prior.effectiveTime||
       home.assignmentSequence>=route.assignmentSequence||route.assignmentSequence>=retiredHome.retiredSequence||
       retiredHome.retiredSequence>value.sourceControlSequence)
      throw TypeError('Native gate ruin lost its retired Home source');
  }
  const wallApproach=approach&&route.reference.purpose==='wall'&&!home&&!retiredHome&&!retained&&
    removal.entityId!=='structure-'+route.reference.targetId;
  if(Object.hasOwn(value,'retainedTerrain')&&!retained||
     Object.keys(removal).length!==3||!prior||collapse.rate||
     !retained&&!retiredHome&&!sameNativeWorldBoundary(source,prior)||
     !wallApproach&&route.reference.purpose!==(approach?'center':'retreat')||route.reference.endTime<=collapse.end||
     route.assignmentSequence>value.sourceControlSequence)
    throw TypeError('Native gate ruin lost its acquired animal route');
  return Object.freeze({kind:value.kind,version:value.version,worldBoundary,sourceControlSequence:value.sourceControlSequence,
    removal,collapse,[field]:route,...(retained?{retainedTerrain:true}:{}),...(retiredHome?{retiredHome}:{}),...(home?{home}:{})});
 }
 if(value?.version===9||value?.version===10){
  const withShield=value.version===10;
  if(!only(value,['kind','version','worldBoundary','sourceControlSequence','removals','collapse',...(withShield?['shieldExpiry']:[])])||
     value.kind!=='native-barrier-addition-reference'||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<0||
     !Array.isArray(value.removals)||value.removals.length<(withShield?1:2)||value.removals.length>1024)
    throw TypeError('Invalid native solid wall collapse batch');
  const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);
  if(!worldBoundary)throw TypeError('Missing native solid addition boundary');
  const removals=Array.from(value.removals,copySolidWallRemoval);
  if(new Set(removals.map(owner=>owner.entityId)).size!==removals.length||
     new Set(removals.map(owner=>owner.nativeIds[0])).size!==removals.length)
    throw TypeError('Repeated native solid wall collapse owner');
  const shieldExpiry=withShield?copyNativeShieldWorld(value.shieldExpiry,4):null;
  if(shieldExpiry&&shieldExpiry.spell.remaining!==0)throw TypeError('Native wall ruin needs the exact Shield expiry');
  return Object.freeze({kind:value.kind,version:value.version,worldBoundary,sourceControlSequence:value.sourceControlSequence,
    removals:Object.freeze(removals),collapse:copyWallCollapse(value.collapse,worldBoundary),...(withShield?{shieldExpiry}:{})});
 }
 const collapse=value?.version===8,solid=collapse||value?.version===7;
 const removal=value?.version===3||value?.version===6||solid;
 const variant=removal?'removal':value?.version===2?'gate':'additions';
 const batch=value?.version===4,fields=batch?['gates','additions']:collapse?[variant,'collapse']:[variant];
 if(!only(value,['kind','version','worldBoundary','sourceControlSequence',...fields])||value.kind!=='native-barrier-addition-reference'||![1,2,3,4,5,6,7,8].includes(value.version)||!Number.isSafeInteger(value.sourceControlSequence)||value.sourceControlSequence<0)throw TypeError('Invalid native solid addition reference');
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary);if(!worldBoundary)throw TypeError('Missing native solid addition boundary');
 const identity={kind:value.kind,version:value.version,worldBoundary,sourceControlSequence:value.sourceControlSequence};
 if(collapse)return Object.freeze({...identity,removal:copySolidWallRemoval(value.removal),collapse:copyWallCollapse(value.collapse,worldBoundary)});
 if(!batch)return Object.freeze({...identity,[variant]:removal?(solid?copySolidWallRemoval(value.removal):value.version===6?copyFixedGateRemoval(value.removal):copyPreparedRemoval(value.removal)):
   variant==='gate'?copyPreparedGate(value.gate):copyNativeBarrierAdditions(value.additions,{fixedGates:value.version===5})});
 if(!Array.isArray(value.gates)||!value.gates.length||!Array.isArray(value.additions)||value.gates.length+value.additions.length>256)throw TypeError('Invalid native gate addition batch');
 const gates=value.gates.map(copyPreparedGate),additions=value.additions.length?copyNativeBarrierAdditions(value.additions):Object.freeze([]);
 if(new Set([...gates,...additions].map(placement=>placement.entityId)).size!==gates.length+additions.length||
    gates.some((gate,index)=>gate.mechanismId!==gates[0].mechanismId+index))throw TypeError('Repeated or unordered native gate addition owner');
 return Object.freeze({...identity,gates:Object.freeze(gates),additions});
}
export const sameNativeBarrierAdditionReference=(a,b)=>{try{return JSON.stringify(copyNativeBarrierAdditionReference(a))===JSON.stringify(copyNativeBarrierAdditionReference(b));}catch{return false;}};
export function matchesRecoveredGateRuinRetry(held,retry){
 return !!held?.retiredHome&&retry?.worldBoundary?.ticket>held.worldBoundary.ticket&&
   sameNativeBarrierAdditionReference({...held,worldBoundary:retry.worldBoundary},retry);
}
export function nativeBarrierAdditionSuccessor(a,b){
 a=copyNativeBarrierAdditionReference(a);b=copyNativeBarrierAdditionReference(b);const x=a.worldBoundary,y=b.worldBoundary;
 if(a.collapse)return x.effectiveTime===a.collapse.at&&y.effectiveTime===a.collapse.end&&
   sameNativeBarrierAdditionReference({...a,worldBoundary:{...x,effectiveTime:a.collapse.end}},b);
 return a.version===b.version&&a.sourceControlSequence===b.sourceControlSequence&&JSON.stringify(nativeBarrierAdditionOwners(a))===JSON.stringify(nativeBarrierAdditionOwners(b))&&x.authorityEpoch===y.authorityEpoch&&x.nativeSession===y.nativeSession&&y.effectiveTime>=x.effectiveTime&&(y.ticket>x.ticket||sameNativeBarrierAdditionReference(a,b));
}
export function copyNativeBarrierAdditionProposal(value){
 if(!only(value,['kind','version','worldBoundary','nativeBarrierAddition','authorizedAutonomy','authorizedConsequences'])||value.kind!=='native-barrier-addition-proposal'||value.version!==1||value.authorizedAutonomy!==false||value.authorizedConsequences!==false)throw TypeError('Invalid native solid addition proposal');
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary),nativeBarrierAddition=copyNativeBarrierAdditionReference(value.nativeBarrierAddition);
 if(!sameNativeWorldBoundary(worldBoundary,nativeBarrierAddition.worldBoundary)||
    nativeBarrierAddition.collapse&&worldBoundary.effectiveTime!==nativeBarrierAddition.collapse.at)throw TypeError('Native solid addition proposal boundary mismatch');
 return Object.freeze({kind:value.kind,version:1,worldBoundary,nativeBarrierAddition,authorizedAutonomy:false,authorizedConsequences:false});
}
export const nativeBarrierAdditionReferenceFromProposal=value=>copyNativeBarrierAdditionProposal(value).nativeBarrierAddition;
export function copyNativeBarrierAdditionAttestation(value){
 if(!only(value,['kind','version','reference','preparedReference','nativeIds'])||value.kind!=='native-barrier-addition-attestation'||value.version!==1)throw TypeError('Invalid native solid addition attestation');
 const reference=copyNativeBarrierAdditionReference(value.reference),preparedReference=copyNativeBarrierAdditionReference(value.preparedReference),ids=value.nativeIds;
 const removed=nativeBarrierRemovalOwners(reference).flatMap(owner=>owner.nativeIds);
 const count=removed.length||nativeBarrierAdditionParts(nativeBarrierAdditionOwners(reference)).length;
 if(removed.length&&JSON.stringify(ids)!==JSON.stringify(removed))throw TypeError('Native wall removal changed its proxy IDs');
 if(!nativeBarrierAdditionSuccessor(preparedReference,reference)||!Array.isArray(ids)||ids.length!==count||ids.some(id=>!Number.isSafeInteger(id)||id<1||id>2147483647)||new Set(ids).size!==ids.length||
    (reference.version===4||reference.version===5)&&ids.some((id,index)=>id!==ids[0]+index))throw TypeError('Native solid addition differs from its preparation');
 return Object.freeze({kind:value.kind,version:1,reference,preparedReference,nativeIds:Object.freeze([...ids])});
}
export function copyNativeBarrierAdditionResources(value){
 if(!only(value,['version','kind','phase','worldBoundary','nativeSession','ticket','effectiveTime','chunks','removed','nativeBarrierAdditionBinding'])||value.version!==1||value.kind!==2||value.phase!=='committed'||!Array.isArray(value.chunks)||value.chunks.length||!Array.isArray(value.removed)||value.removed.length)throw TypeError('Invalid native solid addition resources');
 const worldBoundary=copyNativeWorldBoundary(value.worldBoundary),nativeBarrierAdditionBinding=copyNativeBarrierAdditionAttestation(value.nativeBarrierAdditionBinding);
 if(!sameNativeWorldBoundary(worldBoundary,nativeBarrierAdditionBinding.reference.worldBoundary)||value.nativeSession!==worldBoundary.nativeSession||value.ticket!==worldBoundary.ticket||value.effectiveTime!==worldBoundary.effectiveTime)throw TypeError('Native solid addition resource boundary mismatch');
 return Object.freeze({version:1,kind:2,phase:'committed',worldBoundary,nativeSession:value.nativeSession,ticket:value.ticket,effectiveTime:value.effectiveTime,chunks:Object.freeze([]),removed:Object.freeze([]),nativeBarrierAdditionBinding});
}
export function nativeBarrierAdditionPresentationMatches(proposal,resources,binding){
 try{const prepared=nativeBarrierAdditionReferenceFromProposal(proposal),actual=copyNativeBarrierAdditionResources(resources).nativeBarrierAdditionBinding,proof=copyNativeBarrierAdditionAttestation(binding);return sameNativeBarrierAdditionReference(prepared,proof.preparedReference)&&JSON.stringify(actual)===JSON.stringify(proof);}catch{return false;}
}
