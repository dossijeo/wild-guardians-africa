import {createTerrainProposalPublication} from './terrain-proposal-publication.js';
import {estimateRetainedBytes} from './retained-size.js';
import {copyTerrainResourcePayload} from '../world/terrain-resource-payload.js';
import {NATIVE_VILLAGE_FOUNDATION} from '../world/native-village-foundation.js';
// Confirmed terrain changes for a presentation Worker. The authority retains
// its own chunk arrays; only the copied rendering buffers are transferred.
// Historical transport negotiates a bounded window of complete boundaries.
// The legacy latest-state transport sends one message and coalesces per chunk.
export function createTerrainPublication({port,session,epoch=null,initialState=null,maxPending=512,maxRetainedBytes=268435456,maxBatchBytes=268435456,maxBatchRevisions=1024,onPressure=null,onCommitted=null,onDetached=null,retainRevisions=false}={}){
 if(!port||typeof port.postMessage!=='function'||typeof session!=='string'||!session||epoch!==null&&(typeof epoch!=='string'||!epoch)||!Number.isSafeInteger(maxPending)||maxPending<1||!Number.isSafeInteger(maxRetainedBytes)||maxRetainedBytes<1||!Number.isSafeInteger(maxBatchBytes)||maxBatchBytes<1||!Number.isSafeInteger(maxBatchRevisions)||maxBatchRevisions<1||onPressure!==null&&typeof onPressure!=='function'||onCommitted!==null&&typeof onCommitted!=='function'||onDetached!==null&&(typeof onDetached!=='function'||!retainRevisions||!onCommitted)||typeof retainRevisions!=='boolean')throw TypeError('Invalid terrain publication');
 const pending=new Map(),history=[],sentBatches=[],staged=new Map(),stagedSizes=new Map(),revisions=new Map(),captureTimes=new Map(),removedKeys=new Set();let windowSlots=0,windowBytes=0,pumping=false,retainedBytes=0,inflight=null,serial=0,closed=false,detached=false,failure=null,failedHandoff=null,lastSequence=-1,manifestCache=null,lastBlocked=false,negotiated=null;
 const proposalIdle=()=>!closed&&!detached&&!history.length&&!inflight&&!sentBatches.length&&!staged.size;
 const proposals=createTerrainProposalPublication({port,session,epoch,snapshot:()=>({sequence:lastSequence,idle:proposalIdle(),revision:(cx,cz)=>revisions.get(`${cx},${cz}`)??0}),staged:()=>[...staged.values()],limits:()=>({bytes:Math.min(maxRetainedBytes,maxBatchBytes,negotiated?.bytes??0),count:Math.min(maxPending-2,maxBatchRevisions,negotiated?.count??0)}),available:()=>retainRevisions&&negotiated?.terrainProposals===1});
 let proposalCredit=null;
 async function prepareNativeWorldResources(options){
  if((options?.resources?.nativeCenterPlacement!==undefined||[6,9,NATIVE_VILLAGE_FOUNDATION].includes(options?.resources?.kind))&&!proposalIdle()){
   const {signal}=options,sequence=lastSequence;
   if(!retainRevisions||closed||detached||staged.size||proposalCredit)throw Error('Native terrain proposal credit unavailable');
   await new Promise((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);proposalCredit=null;};
    const cancel=()=>{cleanup();reject(new DOMException('Native terrain proposal credit cancelled','AbortError'));};
    const timer=setTimeout(()=>{cleanup();reject(Error('Native terrain proposal credit timed out'));},10000);
    proposalCredit=()=>{
     if(closed||detached||lastSequence!==sequence){cleanup();reject(Error('Native terrain proposal boundary changed'));return;}
     if(proposalIdle()){cleanup();resolve();}
    };
    signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
   });
  }
  return proposals.prepare(options);
 }
 function blocked(){return closed||detached||retainRevisions&&(!negotiated||history.length+staged.size>=Math.max(1,Math.floor(maxPending*.75))||retainedBytes>=Math.max(1,Math.floor(maxRetainedBytes*.75)));}
 function pressure(){proposalCredit?.();const next=blocked();if(next!==lastBlocked||closed&&failure){lastBlocked=next;onPressure?.(next,closed?failure:null);}}
 if(initialState!==null){if(!initialState||epoch===null||initialState.epoch!==epoch||!Number.isSafeInteger(initialState.lastSequence)||initialState.lastSequence<0||!Array.isArray(initialState.chunks))throw TypeError('Invalid terrain handoff');for(const chunk of initialState.chunks){if(!Number.isSafeInteger(chunk?.cx)||!Number.isSafeInteger(chunk?.cz)||!Number.isSafeInteger(chunk?.revision)||chunk.revision<1||chunk.capturedAt!==undefined&&(!Number.isFinite(chunk.capturedAt)||chunk.capturedAt<0))throw TypeError('Invalid terrain handoff chunk');if(chunk.removed!==undefined&&chunk.removed!==true)throw TypeError('Invalid terrain handoff removal');const key=chunk.cx+','+chunk.cz;if(revisions.has(key))throw TypeError('Duplicate terrain handoff chunk');revisions.set(key,chunk.revision);if(chunk.removed)removedKeys.add(key);if(chunk.capturedAt!==undefined)captureTimes.set(key,chunk.capturedAt);}lastSequence=initialState.lastSequence;}
 function release(){proposalCredit?.();proposals.dispose();sentBatches.length=0;windowSlots=windowBytes=0;pending.clear();history.length=0;staged.clear();stagedSizes.clear();retainedBytes=0;revisions.clear();captureTimes.clear();removedKeys.clear();manifestCache=null;inflight=null;onCommitted=null;port.onmessage=null;port.onmessageerror=null;}
 function fail(error){if(closed)return;failure=error instanceof Error?error:Error(String(error));if(retainRevisions&&epoch!==null&&lastSequence>=0&&!staged.size)failedHandoff=handoffState();closed=true;release();try{pressure();}catch{}try{port.postMessage({kind:'terrainFailure',session,message:failure.message});}catch{}try{port.close();}catch{}}
 // A broken graphics port does not invalidate a journalled simulation tick.
 // Keep authority revisions, discard only delivery buffers and stop admitting
 // further commands until the host has frozen and reattached the consumer.
 function detach(error){if(closed||detached)return;if(!onDetached||epoch===null||lastSequence<0){fail(error);return;}detached=true;proposals.dispose();for(const entry of history)retainedBytes-=entry.bytes??0;history.length=0;sentBatches.length=0;windowSlots=windowBytes=0;inflight=null;port.onmessage=null;port.onmessageerror=null;try{port.close();}catch{}try{pressure();onDetached(error instanceof Error?error:Error(String(error)));}catch(failure){fail(failure);}}
 // Atomic frames remove per-message round trips. Receiver credits cover
 // complete batches, including empty boundaries, until their logical commit.
 function pumpBatches(){
  if(pumping)return;pumping=true;
  try{while(history.length&&!closed&&!detached){
   const begin=history[0];if(!begin.begin)throw Error('Terrain batch head missing');const slots=begin.count+1,charge=begin.totalBytes+256*slots;
   if(slots>negotiated.count-windowSlots||charge>negotiated.bytes-windowBytes)return;
   const entries=history.splice(0,begin.count+2),end=entries.at(-1);if(!end?.end||end.sequence!==begin.sequence)throw Error('Incomplete terrain batch frame');
   const messages=[],transfer=[];
   for(const entry of entries){const header={session,...(epoch===null?{}:{epoch}),id:++serial,sequence:entry.sequence};retainedBytes-=entry.bytes??0;
    if(entry.begin)messages.push({kind:'terrainBatchBegin',...header,bytes:entry.totalBytes,count:entry.count});
    else if(entry.end)messages.push({kind:'terrainBatchEnd',...header});
    else{const payload=entry.payload;messages.push({kind:'terrain',...header,revision:entry.revision,payload});if(!payload.removed)transfer.push(payload.terrain.positions.buffer,payload.terrain.colors.buffer,payload.terrain.indices.buffer);if(payload.water)transfer.push(payload.water.buffer);if(payload.groundMask)transfer.push(payload.groundMask.buffer);if(payload.waterBed)transfer.push(payload.waterBed.bytes.buffer);if(payload.waterShore)transfer.push(payload.waterShore.buffer);if(payload.mudInputs)transfer.push(payload.mudInputs.heights.buffer);}
   }
   sentBatches.push({id:serial,slots,charge,received:false});windowSlots+=slots;windowBytes+=charge;inflight=sentBatches.find(batch=>!batch.received)??null;
   port.postMessage({kind:'terrainBatch',session,id:serial,messages},transfer);
  }}catch(error){detach(error);}finally{pumping=false;}
 }
 function pump(){
  if(retainRevisions&&negotiated?.batchWindow){if(!closed&&!detached)pumpBatches();return;}
  if(closed||detached||inflight||retainRevisions&&!negotiated||!(retainRevisions?history.length:pending.size))return;
  let key,entry;if(retainRevisions){entry=history.shift();key=entry.key;retainedBytes-=entry.bytes??0;}else{[key,entry]=pending.entries().next().value;pending.delete(key);}inflight={id:++serial,key};
  try{if(entry.begin){port.postMessage({kind:'terrainBatchBegin',session,...(epoch===null?{}:{epoch}),id:inflight.id,sequence:entry.sequence,bytes:entry.totalBytes,count:entry.count});return;}if(entry.end){port.postMessage({kind:'terrainBatchEnd',session,...(epoch===null?{}:{epoch}),id:inflight.id,sequence:entry.sequence});return;}const {payload,sequence,revision}=entry;const transfer=payload.removed?[]:[payload.terrain.positions.buffer,payload.terrain.colors.buffer,payload.terrain.indices.buffer];if(payload.water)transfer.push(payload.water.buffer);if(payload.groundMask)transfer.push(payload.groundMask.buffer);if(payload.waterBed)transfer.push(payload.waterBed.bytes.buffer);if(payload.waterShore)transfer.push(payload.waterShore.buffer);if(payload.mudInputs)transfer.push(payload.mudInputs.heights.buffer);port.postMessage({kind:'terrain',session,...(epoch===null?{}:{epoch}),id:inflight.id,sequence,revision,payload},transfer);}catch(error){detach(error);}
 }
 function stage(data,capturedAt=undefined){
  if(closed)return false;
  const payload=copyTerrainResourcePayload(data,capturedAt);proposals.onStage(payload);
  const key=`${data.cx},${data.cz}`;if(!staged.has(key)&&(retainRevisions?staged.size+history.length>=maxPending:!pending.has(key)&&staged.size+pending.size>=maxPending)){fail(Error('Terrain publication capacity exceeded'));return false;}
  if(retainRevisions){const bytes=estimateRetainedBytes(payload),previous=stagedSizes.get(key)??0;if(bytes>maxRetainedBytes-(retainedBytes-previous)){fail(Error('Terrain history byte capacity exceeded'));return false;}retainedBytes+=bytes-previous;stagedSizes.set(key,bytes);}staged.set(key,payload);pressure();return true;
 }
 function commit(sequence){
  if(closed)return false;if(!Number.isSafeInteger(sequence)||sequence<=lastSequence)throw TypeError('Invalid confirmed terrain sequence');
  if(retainRevisions&&!detached&&history.length+staged.size+2>maxPending){fail(Error('Terrain history capacity exceeded'));return false;}
  const batchBytes=retainRevisions?[...stagedSizes.values()].reduce((a,b)=>a+b,0):0,batchCharge=batchBytes+256*(staged.size+1);if(retainRevisions&&(!Number.isSafeInteger(batchCharge)||batchCharge>Math.min(maxBatchBytes,negotiated?.bytes??Infinity)||staged.size+1>Math.min(maxBatchRevisions,negotiated?.count??Infinity))){fail(Error('Terrain history batch exceeds receiver capacity'));return false;}
  proposals.beforePublication(sequence);
  if(onCommitted&&staged.size)onCommitted(sequence,[...staged.values()],epoch===null?null:{epoch,chunks:[...staged.keys()].map(key=>{const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision:(revisions.get(key)??0)+1,...(staged.get(key).removed?{removed:true}:{})};})});
  if(staged.size)manifestCache=null;
  if(retainRevisions&&!detached)history.push({begin:true,sequence,count:staged.size,totalBytes:batchBytes});
  for(const [key,payload] of staged){const revision=(revisions.get(key)??0)+1;revisions.set(key,revision);if(payload.removed)removedKeys.add(key);else removedKeys.delete(key);if(payload.capturedAt===undefined)captureTimes.delete(key);else captureTimes.set(key,payload.capturedAt);if(retainRevisions){if(detached)retainedBytes-=stagedSizes.get(key);else history.push({key,payload,sequence,revision,bytes:stagedSizes.get(key)});}else pending.set(key,{payload,sequence,revision});}staged.clear();stagedSizes.clear();if(retainRevisions&&!detached)history.push({end:true,sequence});lastSequence=sequence;pump();pressure();return !closed;
 }
 function discard(){proposals.cancel();if(retainRevisions)for(const bytes of stagedSizes.values())retainedBytes-=bytes;staged.clear();stagedSizes.clear();pressure();}
 port.onmessage=({data})=>{if(closed||detached)return;try{if(proposals.accept(data))return;}catch(error){fail(error);return;}if(retainRevisions&&data?.kind==='terrainHelloAck'&&!negotiated){if(data.session!==session||data.epoch!==(epoch??null)||data.version!==1||!Number.isSafeInteger(data.maxHistoryBytes)||data.maxHistoryBytes<1||!Number.isSafeInteger(data.maxHistory)||data.maxHistory<1){fail(Error('Invalid terrain history negotiation'));return;}if(data.batchWindow!==undefined&&data.batchWindow!==1){fail(Error('Invalid terrain batch window'));return;}negotiated={bytes:data.maxHistoryBytes,count:data.maxHistory,batchWindow:data.batchWindow===1,terrainProposals:data.terrainProposals===1?1:0};if(history.some(entry=>entry.begin&&(entry.totalBytes+256*(entry.count+1)>negotiated.bytes||entry.count+1>negotiated.count))){fail(Error('Terrain history batch exceeds negotiated capacity'));return;}pump();pressure();return;}if(negotiated?.batchWindow){const batch=data?.kind==='terrainAck'?sentBatches.find(item=>!item.received):sentBatches[0];if(data?.session!==session||!batch||data.id!==batch.id||data.kind!=='terrainAck'&&(data.kind!=='terrainCredit'||!batch.received)){fail(Error('Invalid terrain batch acknowledgement'));return;}if(data.kind==='terrainAck')batch.received=true;else{sentBatches.shift();windowSlots-=batch.slots;windowBytes-=batch.charge;}inflight=sentBatches.find(item=>!item.received)??null;if(data.kind==='terrainCredit')pump();pressure();return;}if(data?.kind!=='terrainAck'||data.session!==session||!inflight||data.id!==inflight.id){fail(Error('Invalid terrain acknowledgement'));return;}inflight=null;pump();pressure();};
 port.onmessageerror=()=>detach(Error('Terrain acknowledgement failed'));port.start?.();if(retainRevisions){try{port.postMessage({kind:'terrainHello',session,epoch:epoch??null,version:1});pressure();}catch(error){fail(error);}}
 function handoffState(){return {epoch,lastSequence,chunks:[...revisions].map(([key,revision])=>{const [cx,cz]=key.split(',').map(Number),capturedAt=captureTimes.get(key);return {cx,cz,revision,...(removedKeys.has(key)?{removed:true}:{}),...(capturedAt===undefined?{}:{capturedAt})};})};}
 return {stage,commit,discard,fail,blocked,prepareNativeWorldResources,handoff(){if(closed||epoch===null||lastSequence<0||staged.size||retainRevisions)throw Error('Terrain publication cannot hand off');return handoffState();},recoveryHandoff(through){if(!retainRevisions||epoch===null||!Number.isSafeInteger(through)||through<0||through!==lastSequence||closed&&!failedHandoff||!closed&&staged.size)throw Error('Terrain recovery boundary unavailable');return closed?structuredClone(failedHandoff):handoffState();},manifest(){if(closed||epoch===null||!revisions.size)return null;return manifestCache??(manifestCache={epoch,chunks:[...revisions].filter(([key])=>!removedKeys.has(key)).map(([key,revision])=>{const [cx,cz]=key.split(',').map(Number);return {cx,cz,revision};})});},dispose(){if(closed){failedHandoff=null;return;}closed=true;release();port.close();},status(){return {closed,...(onDetached?{detached}:{}),failure:failure?.message??null,inflight:!!inflight,pending:retainRevisions?history.length:pending.size,staged:staged.size,...(retainRevisions?{retainedBytes,maxRetainedBytes,...(negotiated?.batchWindow?{window:{slots:windowSlots,bytes:windowBytes,batches:sentBatches.length}}:{})}:{})};}};
}
