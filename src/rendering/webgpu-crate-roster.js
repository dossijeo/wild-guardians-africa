import {Group} from 'three';
import {createActorTerrainSampler} from './webgpu-actor-terrain.js';
import {createSettlementHeightSampler} from './webgpu-settlement-height.js';
import {createPreparedTerrainPlacement} from './webgpu-terrain-placement.js';
import {attachNativeSourcePresentation} from './native-source-presentation.js';
import {copyNativeTaskRouteStopAttestation,copyNativeTaskRouteStopReference,sameNativeTaskRouteStopReference} from '../world/native-task-route-stop.js';
import {copyNativeTaskConsequenceAttestation,copyNativeTaskConsequenceReference,nativeTaskConsequenceAttestationCovers,nativeTaskConsequenceSuccessor,nativeTaskCratePickupMatches} from '../world/native-task-consequence.js';

// Loose crates belong to confirmed presentation. Carried crates remain part
// of the worker rig; delivered history has no visual object.
export function createWebGpuCrateRoster({scene,residency,state,assetBank,pipelineAdmission=null,onError=()=>{},onSelectableChange=()=>{}}={}){
 if(!scene?.isScene||typeof residency?.get!=='function'||!state||typeof assetBank?.acquireCrate!=='function'||pipelineAdmission!==null&&typeof pipelineAdmission.prepare!=='function'||typeof onError!=='function'||typeof onSelectableChange!=='function')throw TypeError('Invalid crate roster');
 const entries=new Map();let closed=false;
 function remove(id,entry){onSelectableChange();entries.delete(id);entry.controller.abort();const root=entry.root??entry.pendingRoot,lease=entry.lease;entry.lease=null;entry.pendingRoot=null;root?.removeFromParent();if(lease){if(root&&typeof pipelineAdmission?.deferRelease==='function')pipelineAdmission.deferRelease(root,()=>lease.release());else lease.release();}}
 function update(entry,crate){if(!entry.root)return;const mesh=(residency.getVisible??residency.get).call(residency,Math.floor((crate.x+24)/48),Math.floor((crate.z+24)/48));const y=mesh?entry.surface(crate.x,crate.z)+.025:entry.root.position.y;if(entry.root.visible!==!!mesh||entry.root.position.x!==crate.x||entry.root.position.y!==y||entry.root.position.z!==crate.z)onSelectableChange();entry.root.visible=!!mesh;if(mesh)entry.root.position.set(crate.x,y,crate.z);}
 function sync(){if(closed)return;const desired=new Map();for(const crate of state.crates??[]){if(crate.delivered||crate.carrierId)continue;if(typeof crate.id!=='string'||!crate.id||!Number.isFinite(crate.x)||!Number.isFinite(crate.z)||desired.has(crate.id))throw TypeError('Invalid confirmed crate');desired.set(crate.id,crate);}
  for(const [id,entry] of entries){const crate=desired.get(id);
   if(entry.pendingDrop){
    if(entry.pendingDrop.carried())continue;
    if(entry.pendingDrop.adopted&&entry.pendingDrop.matchesDrop(crate)){entry.pendingDrop=null;continue;}
    const adopted=entry.pendingDrop.adopted;remove(id,entry);
    if(adopted)throw Error('Confirmed Carry flight lost its prepared crate');
    continue;
   }
   if(!crate||(crate.profile??'olderMale')!==entry.profile)remove(id,entry);
  }
  for(const [id,crate] of desired){let entry=entries.get(id);if(entry){update(entry,crate);continue;}entry={profile:crate.profile??'olderMale',root:null,pendingRoot:null,lease:null,controller:new AbortController(),surface:createActorTerrainSampler(residency)};entries.set(id,entry);entry.ready=Promise.resolve().then(()=>assetBank.acquireCrate(entry.profile)).then(async lease=>{if(closed||entries.get(id)!==entry){lease.release();return;}entry.lease=lease;const root=new Group();entry.pendingRoot=root;root.visible=false;root.userData.entityId=id;root.add(lease.model);const publish=()=>{if(closed||entries.get(id)!==entry)return;entry.pendingRoot=null;entry.root=root;scene.add(root);onSelectableChange();const current=(state.crates??[]).find(c=>c.id===id);if(current&&!current.delivered&&!current.carrierId)update(entry,current);else remove(id,entry);};if(pipelineAdmission){const options={signal:entry.controller.signal};if(typeof pipelineAdmission.prepareAndPublish==='function')await pipelineAdmission.prepareAndPublish(root,options,publish);else{await pipelineAdmission.prepare(root,options);publish();}}else publish();}).catch(error=>{if(closed||entries.get(id)!==entry)return;remove(id,entry);onError(error);});}
 }
 async function prepareRecoveredDrop(crateId,signal){
  if(closed||signal?.aborted)throw new DOMException('Recovered crate preparation cancelled','AbortError');
  const id='crate-'+crateId,entry=entries.get(id),crate=state.crates.find(row=>row.id===id);
  if(!entry?.ready||!crate||crate.carrierId||crate.delivered)throw Error('Recovered stop lacks its loose crate');
  let abort;
  const cancelled=new Promise((resolve,reject)=>{
   abort=()=>reject(new DOMException('Recovered crate preparation cancelled','AbortError'));
   signal?.addEventListener('abort',abort,{once:true});
  });
  try{await Promise.race([entry.ready,cancelled]);}
  finally{signal?.removeEventListener('abort',abort);}
  const current=()=>!closed&&!signal?.aborted&&entries.get(id)===entry&&state.crates.includes(crate)&&!crate.carrierId&&
    !crate.delivered&&entry.root?.visible&&entry.root.position.x===crate.x&&entry.root.position.z===crate.z;
  if(!current())throw Error('Recovered loose crate is not resident at the stopped pose');
  return current;
 }
 async function prepareNativeTaskConsequence(value,{signal}={}){
  let reference=copyNativeTaskConsequenceReference(value);
  const id=`crate-${reference.crateId}`;
  await prepareRecoveredDrop(reference.crateId,signal);
  const entry=entries.get(id),root=entry?.root;
  const matches=()=>{
   const crate=state.crates.find(item=>item.id===id);
   return nativeTaskCratePickupMatches(reference,crate)&&root.position.x===crate.x&&root.position.z===crate.z&&
     entry.profile===(crate.profile??'olderMale');
  };
  if(!root?.visible||!matches())throw Error('Native pickup lacks its confirmed loose crate');
  let active=true,activated=false,finalized=false;
  const valid=()=>active&&!closed&&!signal?.aborted&&entries.get(id)===entry&&root.parent===scene&&root.visible===!activated&&matches();
  function rollback(){if(!activated)return;root.visible=true;activated=false;}
  function validateCommit(data){
   const proof=copyNativeTaskConsequenceAttestation(data?.nativeTaskConsequenceBinding);
   if(!valid()||!activated||!nativeTaskConsequenceAttestationCovers(proof,reference))
    throw Error('Native pickup differs from its committed crate');
  }
  const participant={requests:[],valid,validateCommit,rollback,
   retargetNativeTaskConsequence(value){
    const next=copyNativeTaskConsequenceReference(value);
    if(!valid()||activated||finalized||!nativeTaskConsequenceSuccessor(reference,next))return false;
    reference=next;return true;
   },
   activate(){
    if(!valid()||activated)throw Error('Native pickup cannot hide its loose crate');
    root.visible=false;activated=true;
   },
   finalize(data){validateCommit(data);finalized=true;},
   retire(){
    if(!active||!finalized)return false;
    active=false;
    if(entries.get(id)===entry)remove(id,entry);
    return true;
   },
   cancel(){
    if(!active||finalized)return false;
    rollback();active=false;return true;
   }
  };
  return attachNativeSourcePresentation(participant,()=>activated);
 }
 function prepareTerrainSupport(view){
  const previous=createSettlementHeightSampler(residency),next=createSettlementHeightSampler(view),parts=[];
  try{for(const entity of state.crates??[]){
   if(entity.delivered||entity.carrierId||!view.changedKeys.has(`${Math.floor((entity.x+24)/48)},${Math.floor((entity.z+24)/48)}`))continue;
   const previousHeight=previous(entity.x,entity.z),nextHeight=next(entity.x,entity.z);if(previousHeight===nextHeight)continue;
   const entry=entries.get(entity.id);if(closed||!entry?.root)throw Error('Crate terrain resources unavailable');const stamp=JSON.stringify(entity);
   parts.push(createPreparedTerrainPlacement({object:entry.root,entity,previousHeight,nextHeight,signal:entry.controller.signal,isCurrent:()=>!closed&&entries.get(entity.id)===entry&&state.crates.includes(entity)&&JSON.stringify(entity)===stamp}));
  }return parts;}catch(error){for(const part of parts.reverse())part.cancel();throw error;}
 }
 async function prepareCarryFlightDrop(view,{template,stopEffects,signal}){
  const stop=copyNativeTaskRouteStopReference(template);
  if(!stop.carryFlight||view.changedKeys.size)throw Error('Carry flight crate requires its unchanged terrain cut');
  const id='crate-'+stop.carryFlight.crateId,workerId='worker-'+stop.sourceRoute.actorId;
  const owner=stop.routes.findIndex(row=>row.nativeRoute.actorId===stop.sourceRoute.actorId);
  const [x,z]=stopEffects.routeEffects.rows.slice(owner*26+8,owner*26+10);
  const crate=()=>state.crates?.find(value=>value.id===id);
  const profile=crate()?.profile??'olderMale';
  const sameCrate=value=>!!value&&!value.delivered&&(value.profile??'olderMale')===profile;
  const carried=()=>{
   const value=crate(),worker=state.workers?.find(item=>item.id===workerId);
   return sameCrate(value)&&value.carrierId===workerId&&worker?.nativeRouteAdmission==='native-delivery'&&worker.crateId===id;
  };
  const matchesDrop=value=>sameCrate(value)&&!value.carrierId&&value.x===x&&value.z===z;
  if(closed||signal?.aborted||!carried()||entries.has(id)||![x,z].every(Number.isFinite))
   throw Error('Carry flight crate lacks its confirmed carrier');
  const cx=Math.floor((x+24)/48),cz=Math.floor((z+24)/48),mesh=view.get(cx,cz),surface=createActorTerrainSampler(residency);
  if(!mesh)throw Error('Carry flight crate lacks terrain support');
  const height=createActorTerrainSampler(view)(x,z);
  const controller=new AbortController(),pendingDrop={carried,matchesDrop,adopted:false};
  const entry={profile,root:null,pendingRoot:null,lease:null,controller,surface,pendingDrop};
  entries.set(id,entry);
  let attached=false,accepted=false,finalized=false;
  const current=()=>!closed&&!controller.signal.aborted&&entries.get(id)===entry&&view.get(cx,cz)===mesh&&
   (carried()||accepted&&matchesDrop(crate()));
  const detach=()=>signal?.removeEventListener('abort',cancel);
  function cancel(){
   if(entries.get(id)!==entry||pendingDrop.adopted)return false;
   detach();remove(id,entry);return true;
  }
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   const lease=await assetBank.acquireCrate(profile);
   if(!current()){lease.release();throw new DOMException('Carry flight crate cancelled','AbortError');}
   entry.lease=lease;
   const root=new Group();
   entry.pendingRoot=root;root.userData.entityId=id;root.visible=false;root.position.set(x,height+.025,z);root.add(lease.model);
   const valid=()=>current()&&root.parent===(attached?scene:null)&&root.visible===attached;
   function rollback(){if(!attached)return;root.removeFromParent();root.visible=false;attached=false;}
   return {object:root,include:[root],signal:controller.signal,valid,cancel,eventRoots:()=>[root],presentation:()=>({show:[root],hide:[]}),
    acceptNativeStopBinding(value){
     const proof=copyNativeTaskRouteStopAttestation(value),rows=proof.projection?.routeEffects.rows;
     if(accepted||!valid()||!sameNativeTaskRouteStopReference(stop,proof.preparedReference)||
        rows?.[owner*26+8]!==x||rows?.[owner*26+9]!==z)throw Error('Carry flight crate differs from the committed stop');
     accepted=true;
    },
    activate:()=>accepted&&valid(),
    attach(){if(!accepted||!valid()||attached)throw Error('Carry flight crate unavailable');scene.add(root);root.visible=true;attached=true;},
    rollback,
    finalize(){
     if(!valid()||!attached||finalized)throw Error('Carry flight crate not attached');
     finalized=true;
     return {retire(){detach();pendingDrop.adopted=true;entry.root=root;entry.pendingRoot=null;},notify(){onSelectableChange();}};
    },
    rollbackFinalized(){finalized=false;}
   };
  }catch(error){cancel();throw error;}
 }
 return {sync,prepareTerrainSupport,prepareCarryFlightDrop,prepareRecoveredDrop,prepareNativeTaskConsequence,syncConfirmed(changedKeys){if(changedKeys==null||changedKeys.has('crates'))sync();},status(){let ready=0;for(const entry of entries.values())if(entry.root?.visible)ready++;return {closed,count:entries.size,ready,pending:entries.size-ready};},dispose(){if(closed)return;closed=true;for(const [id,entry] of entries)remove(id,entry);}};
}
