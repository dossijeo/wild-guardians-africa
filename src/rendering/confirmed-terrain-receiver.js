import {createTerrainHistoryReceiver} from './terrain-history-receiver.js';
import {validateTerrainResourceRemoval} from '../world/terrain-resource-removal.js';
// Terrain arrives on a channel independent of confirmed game publications.
// Never expose a chunk from a sequence the presentation has not confirmed.
// Retirement needs an explicit consumer for the other graphical owners. A
// terrain-only deletion must not leave biome, contact or camera resources live.
export function createConfirmedTerrainReceiver({port,session,residency,confirmedSequence=0,confirmedElapsed=null,onError=()=>{},onApplied=()=>{},onRemoved=null,onSelectableChange=null,retainRevisions=false,maxHistory=1024,maxHistoryBytes=268435456,autoBootstrap=false,allowReplay=false,allowRetainedReplay=false,onReady=()=>{},validateRevision=null,prepareBatchRevision=null,prepareGraphicalBatch=null,prepareGraphicalProposal=null,prepareLiveRevision=null}={}){
 if(!port||typeof port.postMessage!=='function'||typeof session!=='string'||!session||typeof residency?.replace!=='function'||!Number.isSafeInteger(confirmedSequence)||confirmedSequence<0||confirmedElapsed!==null&&(!Number.isFinite(confirmedElapsed)||confirmedElapsed<0)||typeof onApplied!=='function'||onRemoved!==null&&typeof onRemoved!=='function'||onSelectableChange!==null&&typeof onSelectableChange!=='function'||typeof retainRevisions!=='boolean'||!Number.isSafeInteger(maxHistory)||maxHistory<1||!Number.isSafeInteger(maxHistoryBytes)||maxHistoryBytes<1||typeof onReady!=='function'||retainRevisions&&typeof validateRevision!=='function')throw TypeError('Invalid confirmed terrain receiver');
 if(typeof autoBootstrap!=='boolean'||autoBootstrap&&(!retainRevisions||confirmedSequence!==0||confirmedElapsed===null))throw TypeError('Invalid terrain bootstrap');
 if(typeof allowReplay!=='boolean'||allowReplay&&(!retainRevisions||autoBootstrap||!prepareGraphicalBatch))throw TypeError('Invalid terrain replay');
 if(typeof allowRetainedReplay!=='boolean'||allowRetainedReplay&&(!retainRevisions||!prepareGraphicalBatch))throw TypeError('Invalid retained terrain replay');
 if(prepareBatchRevision!==null&&(!retainRevisions||typeof prepareBatchRevision!=='function'))throw TypeError('Invalid terrain batch preparation');
 if(prepareGraphicalBatch!==null&&(!retainRevisions||prepareBatchRevision!==null||typeof prepareGraphicalBatch!=='function'))throw TypeError('Invalid graphical batch preparation');
 if(prepareGraphicalProposal!==null&&(!prepareGraphicalBatch||typeof prepareGraphicalProposal!=='function'))throw TypeError('Invalid graphical proposal preparation');
 if(prepareLiveRevision!==null&&(retainRevisions||typeof prepareLiveRevision!=='function'))throw TypeError('Invalid live terrain preparation');
 if(retainRevisions)return createTerrainHistoryReceiver({port,session,residency,confirmedSequence,confirmedElapsed,onError,onApplied,onRemoved,onSelectableChange,onReady,maxHistory,maxHistoryBytes,autoBootstrap,allowReplay,allowRetainedReplay,validateRevision,prepareBatchRevision,prepareGraphicalBatch,prepareGraphicalProposal});
 let closed=false,lastId=0,pending=null,preparing=null,checkpointSequence=-1,channelEpoch=undefined,generation=0;
 function fail(error){if(closed)return;closed=true;pending=null;preparing?.abort();try{port.close();}catch{}try{onError(error instanceof Error?error:Error(String(error)));}catch{}}
 // Only the visual mailbox waits for a prepared region. Its producer can
 // continue committing newer revisions and replaces queued copies by key.
 async function pump(){
  if(closed||preparing||!pending||pending.sequence>confirmedSequence)return;
  const message=pending,{payload,sequence,revision,id}=message,epoch=message.epoch??null;
  pending=null;
  try{
   const at=payload?.capturedAt;
   if(at!==undefined&&confirmedElapsed!==null&&at>confirmedElapsed)throw Error('Terrain capture is ahead of confirmed time');
   if(sequence>checkpointSequence){
    const removed=payload?.removed!==undefined;
    let accepted;
    if(removed){
     validateTerrainResourceRemoval(payload);
     if(typeof residency.remove!=='function'||!onRemoved)throw Error('Graphical terrain retirement unavailable');
     accepted=residency.remove(payload.cx,payload.cz,revision,epoch);
    }else if(prepareLiveRevision){
     preparing=new AbortController();
     const token=await prepareLiveRevision(message,preparing.signal);
     if(closed||sequence<=checkpointSequence){
      token.abort();
      if(closed)return;
      accepted=false;
     }else{
      try{accepted=token.commit();}catch(error){token.abort();throw error;}
     }
    }else accepted=residency.replace(payload,revision,epoch);
    if(accepted!==false){
     generation++;
     (removed?onRemoved:onApplied)(payload,revision,{sequence,epoch,...(at===undefined?{}:{capturedAt:at})});
     onSelectableChange?.();
    }
   }
   preparing=null;
   port.postMessage({kind:'terrainAck',session,id});
  }catch(error){fail(error);}
 }
 port.onmessage=({data})=>{if(closed)return;try{if(data?.kind==='terrainFailure'&&data.session===session)throw Error(data.message||'Terrain producer failed');if(data?.kind!=='terrain'||data.session!==session||data.epoch!==undefined&&(typeof data.epoch!=='string'||!data.epoch)||!Number.isSafeInteger(data.id)||data.id!==lastId+1||!Number.isSafeInteger(data.sequence)||data.sequence<0||!Number.isSafeInteger(data.revision)||data.revision<1||data.payload?.capturedAt!==undefined&&(!Number.isFinite(data.payload.capturedAt)||data.payload.capturedAt<0)||pending||preparing)throw Error('Invalid terrain publication');if(channelEpoch===undefined)channelEpoch=data.epoch??null;else if(channelEpoch!==(data.epoch??null))throw Error('Terrain epoch changed on channel');lastId=data.id;pending=data;pump();}catch(error){fail(error);}};
 port.onmessageerror=()=>fail(Error('Terrain publication transfer failed'));port.start?.();
 return {revisionGeneration(){return generation;},matchesManifest(manifest){return !closed&&typeof residency.matchesManifest==='function'&&residency.matchesManifest(manifest);},checkpoint(sequence){if(closed||!Number.isSafeInteger(sequence)||sequence!==confirmedSequence)throw Error('Invalid terrain checkpoint boundary');checkpointSequence=sequence;generation++;pump();},confirm(sequence,elapsed=undefined){if(closed)return;if(!Number.isSafeInteger(sequence)||sequence<confirmedSequence||elapsed!==undefined&&(!Number.isFinite(elapsed)||elapsed<0||confirmedElapsed!==null&&elapsed<confirmedElapsed))throw TypeError('Terrain confirmation out of order');confirmedSequence=sequence;if(elapsed!==undefined)confirmedElapsed=elapsed;pump();},dispose(){if(closed)return;closed=true;pending=null;preparing?.abort();port.close();},status(){return {closed,confirmedSequence,pending:pending!==null||!closed&&preparing!==null,presentationPending:typeof residency.visualReady==='function'&&!residency.visualReady(),lastId};}};
}
