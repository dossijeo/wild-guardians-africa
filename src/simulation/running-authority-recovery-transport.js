import {confirmedSnapshotFor,copyPublication} from './confirmed-snapshot-handoff.js';
import {createMainSnapshotDecoder,createMainSnapshotEncoder,createSnapshotPreparationCache} from './main-thread-snapshot-transport.js';

// Keep this encoder at the Window queue's send point. Its base advances only
// for packets the queue sends, including when it coalesces simulation ticks.
export function createRunningAuthorityRecoveryEncoder(cache=createSnapshotPreparationCache()){
 const encoder=createMainSnapshotEncoder(),fragments=new WeakMap();
 function serializeField(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  let encoded=fragments.get(value);
  if(encoded===undefined){encoded=JSON.stringify(value);fragments.set(value,encoded);}
  return encoded;
 }
 return publication=>{
  const recovery=publication.authorityRecovery;
  if(!recovery?.running)return publication;
  const {checkpoint}=recovery,live=confirmedSnapshotFor(publication);
  // The decoder keeps unchanged fields by identity in its immutable state.
  const fields=new Map(checkpoint.snapshot!==undefined||live===undefined?
   cache.prepare(checkpoint.snapshot??publication.snapshot):Object.entries(live).map(([key,value])=>[key,serializeField(value)]));
  fields.set('workerNativeAuthorityCheckpoint',JSON.stringify(checkpoint.nativeAuthorityCheckpoint));
  fields.set('workerRaidWaitBindings',JSON.stringify(checkpoint.raidWaitBindings));
  const {sequence}=publication;
  let snapshot;
  const packet={sequence,get snapshot(){
   return snapshot??='{'+[...fields].map(([key,value])=>JSON.stringify(key)+':'+value).join(',')+'}';
  }};
  const sent=encoder.encode({kind:'publication',publication:packet},{preparedFields:fields}).publication;
  const wire=sent.snapshotDelta===undefined?{snapshot:sent.snapshot}:{snapshotDelta:sent.snapshotDelta};
  return copyPublication(publication,{add:{authorityRecovery:{...recovery,checkpoint:wire}}});
 };
}

export function createRunningAuthorityRecoveryDecoder(){
 const decoder=createMainSnapshotDecoder();
 return {
  decode(recovery,sequence){
   if(!recovery.running)return recovery;
   const packet=decoder.decode({kind:'publication',publication:{...recovery.checkpoint,sequence}}).publication;
   const {workerNativeAuthorityCheckpoint:nativeAuthorityCheckpoint,workerRaidWaitBindings:raidWaitBindings,...game}=confirmedSnapshotFor(packet);
   let snapshot;
   return {...recovery,checkpoint:{nativeAuthorityCheckpoint,raidWaitBindings,get snapshot(){
    return snapshot??=JSON.stringify(game);
   }}};
  },
  dispose:()=>decoder.dispose()
 };
}
