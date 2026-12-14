import {mergePresentationWorkerHeadings} from './presentation-worker-headings.js';
import {estimateRetainedBytes} from './retained-size.js';
import {confirmedSnapshotFor,copyPublication} from './confirmed-snapshot-handoff.js';

// Quiet ticks may be absorbed into the next tick, including an eventful one,
// if their active pose owners match. Existing events remain at their state.
export function physicsOwners(p){
 if(Object.hasOwn(p,'physicsOwnerSummary')){
  if(Object.hasOwn(p,'physicsPose')||Object.hasOwn(p,'physicsPoses')||typeof p.physicsOwnerSummary!=='string')return null;
  if(p.physicsOwnerSummary==='')return '';
  try{const ids=JSON.parse(p.physicsOwnerSummary);return Array.isArray(ids)&&ids.every((id,index)=>typeof id==='string'&&id.length>0&&(!index||ids[index-1]<id))&&JSON.stringify(ids)===p.physicsOwnerSummary?(ids.length?p.physicsOwnerSummary:''):null;}catch{return null;}
 }
 if(p.physicsPose===null&&!p.physicsPoses)return '';
 const poses=p.physicsPoses??[p.physicsPose];if(!Array.isArray(poses)||!poses.length||!p.physicsPose||poses[0]?.actorId!==p.physicsPose.actorId||poses[0]?.active!==p.physicsPose.active)return null;
 const seen=new Set(),active=[];for(const pose of poses){if(!pose||typeof pose.actorId!=='string'||!pose.actorId||typeof pose.active!=='boolean'||seen.has(pose.actorId))return null;seen.add(pose.actorId);if(pose.active)active.push(pose.actorId);}return active.length?JSON.stringify(active.sort()):'';
}
// The diagnostic path stream may be folded only when its boundaries match;
// preserving an event does not permit silently losing intervening segments.
function mergedMotion(a,b){
 if(!a&&!b)return undefined;if(!a||!b||a.actorId!==b.actorId||a.end.at!==b.start.at||a.end.x!==b.start.x||a.end.z!==b.start.z||!Array.isArray(a.segments)||!Array.isArray(b.segments)||a.segments.length+b.segments.length>4096)return null;
 let peers;if(a.peers!==undefined||b.peers!==undefined){if(!Array.isArray(a.peers)||!Array.isArray(b.peers)||a.rosterChanged||b.rosterChanged||a.peers.length!==b.peers.length)return null;let count=a.segments.length+b.segments.length;peers=[];for(let i=0;i<a.peers.length;i++){const left=a.peers[i],right=b.peers[i];if(left.radius!==right.radius||left.endStatus!==right.startStatus)return null;const merged=mergedMotion(left,right);if(!merged)return null;count+=merged.segments.length;if(count>4096)return null;peers.push({...merged,radius:left.radius,startStatus:left.startStatus,endStatus:right.endStatus});}}
 return {actorId:a.actorId,start:a.start,end:b.end,segments:[...a.segments,...b.segments],continuous:a.continuous&&b.continuous,timed:a.timed===true&&b.timed===true,...(peers?{peers,rosterChanged:false}:{})};
}
// The live viewer can reconcile a whole batch at its last state. Command
// replies already go to Main independently. Keep the original event times
// and order, including retirements without a corresponding Game event.
// Never cross an input receipt, checkpoint, motion proof or unknown field.
const liveFields=new Set([
 'kind','session','sequence','value','stepsExecuted','elapsed','pauses','residency','saveAvailable','snapshot',
 'physicsPose','physicsPoses','events','presentationJournalVersion','presentationJournal','settlements',
 'terrainChanged','presentationWorkerHeadings','presentationPaths','raidWaitBindings','tutorialGuideRevision',
 'farVisualRevision','pausedQuiescent','rejection'
]);
function canFoldLiveState(p){
 return (p.kind===undefined||p.kind==='result')&&Object.hasOwn(p,'snapshot')&&
  Object.keys(p).every(key=>liveFields.has(key))&&Number.isFinite(p.elapsed)&&physicsOwners(p)!==null&&
  (p.presentationPaths===undefined||p.presentationPaths==='head-v1')&&
  (p.presentationWorkerHeadings===undefined||Array.isArray(p.presentationWorkerHeadings)&&
   p.presentationWorkerHeadings.every(item=>item?.add===undefined&&item?.yaw!==null))&&
  Array.isArray(p.events)&&(!p.events.length||p.presentationJournalVersion===2)&&
  (p.presentationJournalVersion===undefined||p.presentationJournalVersion===2)&&
  (p.presentationJournalVersion===undefined&&p.presentationJournal===undefined||Array.isArray(p.presentationJournal))&&
  (p.settlements===undefined||Array.isArray(p.settlements));
}
function mergeLiveState(a,b){
 if(a.sequence+1!==b.sequence||a.session!==b.session||a.elapsed>b.elapsed||!canFoldLiveState(a)||!canFoldLiveState(b))return null;
 // Bound recopying during a long burst. More facts start another batch
 // under the same retained-byte and fact limits as ordinary delivery.
 if(a.events.length+(a.presentationJournal?.length??0)+(a.settlements?.length??0)>=512)return null;
 const add={};
 for(const key of ['events','presentationJournal','settlements']){
  if(a[key]?.length)add[key]=a[key].concat(b[key]??[]);
 }
 if(a.presentationJournalVersion===2)add.presentationJournalVersion=2;
 if(a.terrainChanged)add.terrainChanged=true;
 if(a.presentationWorkerHeadings?.length)add.presentationWorkerHeadings=mergePresentationWorkerHeadings(a.presentationWorkerHeadings,b.presentationWorkerHeadings);
 return Object.keys(add).length?copyPublication(b,{omit:Object.keys(add),add}):b;
}
export function createHostPublicationQueue({session,send,liveScene=false,quietSeconds=0,diagnostics=false,foldViews=false,coalesce=true,receiptAcknowledgements=false,prepareState=null,prepareSend=null,maxQueued=256,maxSnapshotChars=134217728,maxEventFacts=65536,maxRetainedBytes=536870912}){
 if(typeof liveScene!=='boolean'||liveScene&&!coalesce)throw TypeError('Invalid live scene queue');
 if(!Number.isFinite(quietSeconds)||quietSeconds<0||quietSeconds>0&&!coalesce)throw TypeError('Invalid quiet publication interval');
 if(typeof session!=='string'||!session||typeof send!=='function'||typeof diagnostics!=='boolean'||typeof foldViews!=='boolean'||typeof coalesce!=='boolean'||typeof receiptAcknowledgements!=='boolean'||receiptAcknowledgements&&coalesce||prepareState!==null&&typeof prepareState!=='function'||prepareSend!==null&&typeof prepareSend!=='function'||![maxQueued,maxSnapshotChars,maxEventFacts,maxRetainedBytes].every(value=>Number.isSafeInteger(value)&&value>0))throw TypeError('Invalid publication queue');
 const queue=[],received=[],sentItems=[],prepared=new WeakMap(),queuedBySource=Object.create(null),weights=new WeakMap();let receiptWindow=null,windowBytes=0,lastReceived=0,peakQueuedBySource={},inFlight=0,lastSent=0,acknowledged=0,coalesced=0,foldedViewCount=0,queuedPublications=0,eventfulPublications=0,tickPublications=0,unchangedPublications=0,snapshotChars=0,eventFacts=0,retainedBytes=0,peakSnapshotChars=0,peakEventfulPublications=0,peakQueuedPublications=0,peakQueuedMessages=0;
 function weight(item){if(!item)return {chars:0,facts:0,bytes:0};let size=weights.get(item);if(!size){const publication=item.kind==='publication'?item.publication:null,state=publication&&prepareState&&Object.getOwnPropertyDescriptor(publication,'snapshot')?.get?confirmedSnapshotFor(publication):undefined;let chars=0,bytes;if(state!==undefined){const fields=prepareState(state);chars=2+Math.max(0,fields.size-1);for(const [key,value] of fields){if(typeof key!=='string'||typeof value!=='string')throw TypeError('Invalid prepared snapshot');chars+=JSON.stringify(key).length+1+value.length;}const without=copyPublication(publication,{omit:['snapshot']});bytes=estimateRetainedBytes({...item,publication:without})+estimateRetainedBytes(state)+chars*2+16;}else{chars=publication&&typeof publication.snapshot==='string'?publication.snapshot.length:0;bytes=estimateRetainedBytes(item);}size={chars,facts:publication?(Array.isArray(publication.events)?publication.events.length:0)+(Array.isArray(publication.presentationJournal)?publication.presentationJournal.length:0)+(Array.isArray(publication.settlements)?publication.settlements.length:0):0,bytes};weights.set(item,size);}return size;}
 function ensureCapacity(item,replaced=null){const add=weight(item),old=weight(replaced);if(queue.length+(receiptAcknowledgements?received.length+sentItems.length:0)+(replaced?0:1)>maxQueued||snapshotChars-old.chars+add.chars>maxSnapshotChars||eventFacts-old.facts+add.facts>maxEventFacts||retainedBytes-old.bytes+add.bytes>maxRetainedBytes)throw Error('Host publication capacity exceeded');}
 function account(item,sign){const size=weight(item);retainedBytes+=sign*size.bytes;if(item.kind!=='publication')return;snapshotChars+=sign*size.chars;eventFacts+=sign*size.facts;if(!diagnostics)return;queuedPublications+=sign;eventfulPublications+=sign*(item.publication.events?.length>0?1:0);tickPublications+=sign*(item.tick?1:0);unchangedPublications+=sign*(item.publication.unchanged===true?1:0);const source=item.sourceKind??'unknown';queuedBySource[source]=(queuedBySource[source]??0)+sign;if(!queuedBySource[source])delete queuedBySource[source];peakSnapshotChars=Math.max(peakSnapshotChars,snapshotChars);peakEventfulPublications=Math.max(peakEventfulPublications,eventfulPublications);if(queuedPublications>peakQueuedPublications){peakQueuedPublications=queuedPublications;peakQueuedBySource={...queuedBySource};}peakQueuedMessages=Math.max(peakQueuedMessages,queue.length);}
 // Receipt releases the wire cursor, application ACK releases receiver credit.
 // A staged head is encoded once: advancing a delta encoder twice corrupts its base.
 // Only the most recent quiet tick may wait. A command, event, invalidation
 // or non-mergeable successor drains its predecessor immediately in order.
 // This only paces the outgoing copy. It never schedules a simulation step.
 const urgentLive=new WeakSet();
 let previousCut=null;
 function sent(p){
  if(quietSeconds)previousCut={elapsed:p.elapsed,saveAvailable:p.saveAvailable,
   tutorialGuideRevision:p.tutorialGuideRevision,tutorialUpdate:p.tutorialUpdate,farVisualRevision:p.farVisualRevision};
 }
 function defer(item){
  if(!quietSeconds||!previousCut||urgentLive.has(item)||!item.tick||!replaceable(item))return false;
  const p=item.publication;
  return !p.pauses?.length&&!p.authorityRecovery&&physicsOwners(p)===''&&p.saveAvailable===previousCut.saveAvailable&&
   sameGuide(previousCut,p)&&p.elapsed>=previousCut.elapsed&&p.elapsed-previousCut.elapsed<quietSeconds;
 }
 function drain(){
  if(inFlight&&!receiptWindow)return;
  while(queue.length){
   const item=queue[0];
   if(item.kind!=='publication'){queue.shift();account(item,-1);send({...item,session});continue;}
   if(queue.length===1&&defer(item))return;
   if(receiptWindow&&sentItems.length+received.length>=receiptWindow.maxPublications)return;
   let packet=prepared.get(item);
   if(!packet){const {sourceKind,...wire}=item;packet=prepareSend?prepareSend({...wire,session}):{message:{...wire,session},bytes:0};if(!packet||!Number.isSafeInteger(packet.bytes)||packet.bytes<0)throw TypeError('Invalid prepared publication');
    if(receiptWindow){if(packet.bytes>receiptWindow.maxBytes)throw Error('Presentation timeline publication exceeds capacity');const size=weight(item),extra=estimateRetainedBytes(packet);if(retainedBytes+extra>maxRetainedBytes)throw Error('Host publication capacity exceeded');size.bytes+=extra;retainedBytes+=extra;}
    prepared.set(item,packet);
   }
   if(receiptWindow&&packet.bytes>receiptWindow.maxBytes-windowBytes)return;
   queue.shift();if(!receiptAcknowledgements)account(item,-1);
   if(receiptAcknowledgements)sentItems.push(item);
   inFlight=receiptAcknowledgements?sentItems[0].publication.sequence:item.publication.sequence;lastSent=item.publication.sequence;
   if(receiptWindow)windowBytes+=packet.bytes;
   sent(item.publication);send(packet.message);if(!receiptWindow)return;
  }
 }
 // A recovery checkpoint needs its exact sequence ACK; never fold it away.
 const terrainStable=publication=>publication.terrainChanged===undefined||publication.terrainChanged===false;
 const headingStable=publication=>publication.presentationWorkerHeadings===undefined||Array.isArray(publication.presentationWorkerHeadings)&&publication.presentationWorkerHeadings.every(item=>item?.add===undefined&&item?.yaw!==null);
 const knownEnvelope=publication=>publication.kind===undefined||publication.kind==='result';
 const eligible=item=>item.kind==='publication'&&item.tick&&knownEnvelope(item.publication)&&!item.publication.terrainCheckpoint&&item.publication.worldMotionTrace===undefined&&(item.publication.presentationPaths===undefined||item.publication.presentationPaths==='head-v1')&&headingStable(item.publication)&&terrainStable(item.publication)&&item.publication.unchanged!==true&&Array.isArray(item.publication.events)&&physicsOwners(item.publication)!==null;
 // An invalidation is an ordered boundary even when no gameplay event was
 // emitted. Absorbing it would let a consumer retain an obsolete trajectory.
 const quietKeys=new Set(['kind','session','sequence','value','stepsExecuted','residency','physicsPose','physicsPoses','physicsOwnerSummary','elapsed','pauses','events','presentationJournal','presentationJournalVersion','presentationWorkerHeadings','raidWaitBindings','saveAvailable','snapshot','terrainChanged','motionTrace','motionInvalidation','presentationPaths','hudProjection','tutorialGuideRevision','tutorialUpdate','farVisualRevision','authorityRecovery']);
 const backgroundKeys=new Set(['kind','session','sequence','value','unchanged','slotId','stateSequence','elapsed','pauses','events','residency','saveAvailable','terrainChanged','tutorialGuideRevision','tutorialUpdate','farVisualRevision']);
 const foldViewKeys=new Set([...backgroundKeys,'pausedAdvance','stepsExecuted']);
 const replaceable=item=>eligible(item)&&(!item.publication.authorityRecovery?.checkpoint||item.publication.authorityRecovery.running===true)&&item.publication.events.length===0&&!(item.publication.presentationJournal?.length)&&!item.publication.motionInvalidation&&Object.keys(item.publication).every(key=>quietKeys.has(key));
 // Folding a subsequent unchanged receipt retains this entire publication,
 // including event and invalidation boundaries. Unlike replacing a tick with
 // a later state, it does not move those facts to a different simulation time.
 const foldableState=item=>eligible(item)&&!item.publication.authorityRecovery&&(item.publication.presentationJournal===undefined||Array.isArray(item.publication.presentationJournal))&&Object.keys(item.publication).every(key=>quietKeys.has(key));
 const background=item=>item?.kind==='publication'&&item.backgroundView===true&&knownEnvelope(item.publication)&&item.publication.unchanged===true&&Object.keys(item.publication).every(key=>backgroundKeys.has(key))&&terrainStable(item.publication)&&Array.isArray(item.publication.events)&&item.publication.events.length===0;
 const sameGuide=(a,b)=>a?.tutorialGuideRevision===b?.tutorialGuideRevision&&JSON.stringify(a?.tutorialUpdate)===JSON.stringify(b?.tutorialUpdate)&&a?.farVisualRevision===b?.farVisualRevision;
 const sameState=(a,b)=>a.slotId===b.slotId&&a.stateSequence===b.stateSequence&&a.elapsed===b.elapsed&&a.saveAvailable===b.saveAvailable&&JSON.stringify(a.pauses)===JSON.stringify(b.pauses)&&sameGuide(a,b);
 return {
  publication(publication,tick,{backgroundView=false,sourceKind,skipWorkCheckpoint=false}={}){if(typeof skipWorkCheckpoint!=='boolean'||skipWorkCheckpoint&&!publication.terrainCheckpoint)throw TypeError('Invalid checkpoint preparation option');let item={kind:'publication',publication,tick,backgroundView,firstSequence:publication.sequence,...(skipWorkCheckpoint?{skipWorkCheckpoint:true}:{}),...(diagnostics&&typeof sourceKind==='string'?{sourceKind}:{})};
   // A directly sent publication is no longer retained in this queue, so it
   // needs neither a retained-size traversal nor queue capacity admission.
   if(!receiptAcknowledgements&&!inFlight&&!queue.length&&!defer(item)){sent(publication);inFlight=publication.sequence;lastSent=inFlight;const {sourceKind,...wire}=item;send({...wire,session});return false;}
   const previous=queue.at(-1);let folded=false;
   if(liveScene&&inFlight&&previous?.kind==='publication'){
    const latest=mergeLiveState(previous.publication,publication);
    if(latest){
     // Mark this as a coalesced state for the receiver. A pending
     // command or invalidation still bypasses the quiet-tick delay.
     const urgent=!previous.tick||!tick||urgentLive.has(previous);
     item={...item,firstSequence:previous.firstSequence,publication:latest,tick:true};
     if(urgent)urgentLive.add(item);
     ensureCapacity(item,previous);
     account(previous,-1);queue[queue.length-1]=item;coalesced++;account(item,1);
     return false;
    }
   }
   if(coalesce&&previous&&background(previous)&&previous.publication.sequence+1===publication.sequence&&(background(item)&&sameState(previous.publication,publication)||eligible(item)&&sameGuide(previous.publication,publication))){item.firstSequence=previous.firstSequence;ensureCapacity(item,previous);account(previous,-1);queue[queue.length-1]=item;coalesced++;account(item,1);drain();return false;}
   if(coalesce&&foldViews&&knownEnvelope(publication)&&publication.unchanged===true&&Array.isArray(publication.events)&&publication.events.length===0&&Object.keys(publication).every(key=>foldViewKeys.has(key))&&terrainStable(publication)&&previous&&foldableState(previous)&&sameGuide(previous.publication,publication)&&previous.publication.sequence+1===publication.sequence&&previous.publication.elapsed===publication.elapsed&&JSON.stringify(previous.publication.pauses)===JSON.stringify(publication.pauses)&&previous.publication.saveAvailable===publication.saveAvailable){const snapshot=confirmedSnapshotFor(previous.publication)??JSON.parse(previous.publication.snapshot);if(snapshot.slotId===publication.slotId&&snapshot.sequence===publication.stateSequence&&snapshot.elapsed===publication.elapsed){item={kind:'publication',publication:copyPublication(previous.publication,{add:{sequence:publication.sequence,...(previous.publication.hudProjection?{hudProjection:{...previous.publication.hudProjection,sequence:publication.sequence}}:{})}}),tick:true,firstSequence:previous.firstSequence,...(diagnostics&&typeof sourceKind==='string'?{sourceKind}:{})};folded=true;}}
   const motion=previous?mergedMotion(previous.publication?.motionTrace,item.publication.motionTrace):undefined;
   if(coalesce&&(folded||motion!==null&&eligible(item)&&previous&&replaceable(previous)&&sameGuide(previous.publication,item.publication)&&physicsOwners(item.publication)===physicsOwners(previous.publication)&&previous.publication.sequence+1===publication.sequence)){if(!folded){const before=previous.publication.presentationWorkerHeadings,after=item.publication.presentationWorkerHeadings;if(before!==undefined||after!==undefined)item.publication=copyPublication(item.publication,{add:{presentationWorkerHeadings:mergePresentationWorkerHeadings(before===undefined?[]:before,after===undefined?[]:after)}});if(motion)item.publication=copyPublication(item.publication,{add:{motionTrace:motion}});}item.firstSequence=previous.firstSequence;ensureCapacity(item,previous);if(folded)foldedViewCount++;account(previous,-1);queue[queue.length-1]=item;coalesced++;}else{ensureCapacity(item);queue.push(item);}account(item,1);drain();return folded;},
  message(message){if(!inFlight&&!queue.length){send({...message,session});return;}ensureCapacity(message);queue.push(message);account(message,1);if(diagnostics)peakQueuedMessages=Math.max(peakQueuedMessages,queue.length);drain();},
  configureReceiptWindow({maxPublications,maxBytes}){if(!receiptAcknowledgements||!prepareSend||receiptWindow||lastSent||queue.length||![maxPublications,maxBytes].every(n=>Number.isSafeInteger(n)&&n>0))throw TypeError('Invalid receipt window');receiptWindow={maxPublications:Math.min(maxPublications,maxQueued),maxBytes};},
  receipt(sequence){if(!receiptAcknowledgements||!Number.isSafeInteger(sequence)||sequence!==inFlight||sequence<=lastReceived||!sentItems.length)throw Error('Invalid publication receipt');lastReceived=sequence;received.push(sentItems.shift());inFlight=sentItems[0]?.publication.sequence??0;drain();},
  ack(sequence){if(receiptAcknowledgements){if(!Number.isSafeInteger(sequence)||!received.length||sequence!==received[0].publication.sequence||sequence<=acknowledged)throw Error('Invalid publication application acknowledgement');acknowledged=sequence;const item=received.shift();if(receiptWindow)windowBytes-=prepared.get(item).bytes;account(item,-1);prepared.delete(item);drain();return item.publication.elapsed;}if(!Number.isSafeInteger(sequence)||sequence!==inFlight||sequence<=acknowledged||sequence>lastSent)throw Error('Invalid publication acknowledgement');acknowledged=sequence;inFlight=0;drain();},
  status(){return {inFlight,queued:queue.length+(receiptAcknowledgements?received.length+Math.max(0,sentItems.length-1):0),...(receiptAcknowledgements?{received:received.length,lastReceived,...(receiptWindow?{window:{...receiptWindow,publications:received.length+sentItems.length,bytes:windowBytes},inFlightCount:sentItems.length}:{})}:{}),coalesced,acknowledged,foldedViewCount,capacity:{queued:maxQueued,snapshotChars:maxSnapshotChars,eventFacts:maxEventFacts,bytes:maxRetainedBytes},retained:{snapshotChars,eventFacts,bytes:retainedBytes},...(diagnostics?{queuedPublications,eventfulPublications,tickPublications,unchangedPublications,queuedBySource:{...queuedBySource},peakQueuedBySource:{...peakQueuedBySource},snapshotChars,peakSnapshotChars,peakEventfulPublications,peakQueuedPublications,peakQueuedMessages}:{})};}
 };
}
