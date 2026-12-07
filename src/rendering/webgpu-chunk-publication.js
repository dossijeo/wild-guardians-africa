// Reject known synchronous object-tree observers on the affected groups and
// scene. This does not certify resource disposal, custom callbacks, later
// subscriptions or objects omitted by an owner; the batch remains opt-in.
function assertNoSynchronousObservers(scene,parts){
 const seen=new Set(),visit=object=>{if(seen.has(object))return;seen.add(object);for(const type of ['added','removed','childadded','childremoved'])if(object._listeners?.[type]?.length)throw Error(`Chunk batch has synchronous ${type} observer`);};
 visit(scene);for(const part of parts){const roots=part.eventRoots();if(!Array.isArray(roots)||roots.some(root=>!root?.isObject3D)||!roots.includes(part.object))throw TypeError('Invalid chunk batch event roots');for(const root of roots){root.traverse(visit);for(let parent=root.parent;parent;parent=parent.parent)visit(parent);}}
}

// Coordinate the visible terrain and props of one confirmed chunk revision.
// The authority and transport acknowledgement never wait for this service.
export function createChunkPublicationCoordinator({admission,onError=()=>{},bootstrapTerrain=false}={}){
 if(typeof admission?.prepareManyAndPublish!=='function'||typeof onError!=='function'||typeof bootstrapTerrain!=='boolean')throw TypeError('Invalid chunk publication coordinator');
 const entries=new Map(),published=new Map(),latestOrders=new Map(),reservations=new Map();let closed=false,nextOrder=0;
 const takePreparedDependent=Symbol('takePreparedDependent');
 const identity=(key,epoch,revision,order)=>JSON.stringify([key,epoch,revision,order]);
 function cancelRun(entry){if(entry.run){entry.run.abort();entry.run=null;}}
 function remove(entry,side,participant){if(entry[side]!==participant)return;entry[side]=null;participant.signal.removeEventListener('abort',participant.aborted);cancelRun(entry);if(!entry.terrain&&!entry.biome)entries.delete(entry.id);else start(entry);}
 function start(entry){
  if(closed||entry.run)return;const prior=published.get(entry.key),committed=prior?.epoch===entry.epoch&&prior.revision===entry.revision;
  // A first terrain revision can be drawn before props exist. This lets the
  // ordinary world frame initialize the shadow target without ghost draws.
  // Replacements must still wait for both sides and publish together.
  const bootstrap=bootstrapTerrain&&!prior&&!!entry.terrain;
  const parts=committed&&(!entry.explicit||prior.order===entry.order)?[entry.terrain,entry.biome].filter(Boolean):bootstrap?[entry.terrain]:[entry.terrain,entry.biome];if(parts.some(part=>!part)||!parts.length)return;
  const controller=new AbortController();entry.run=controller;
  const current=()=>!closed&&entry.run===controller&&!controller.signal.aborted&&parts.every(part=>entry[part.side]===part&&!part.signal.aborted);
  const validOrder=()=>{if(!entry.explicit)return true;const highest=latestOrders.get(entry.key),latest=published.get(entry.key);return highest?.order===entry.order||entry.visibleRefresh&&latest?.explicit===true&&latest.order===entry.order&&latest.epoch===entry.epoch&&latest.revision===entry.revision;};
  Promise.resolve().then(()=>admission.prepareManyAndPublish(parts.map(part=>({object:part.object,options:{signal:controller.signal}})),()=>{
   if(!current())return;const latest=published.get(entry.key);if(!validOrder()||latest&&(entry.explicit?latest.explicit&&latest.order>entry.order:latest.epoch===entry.epoch?latest.revision>entry.revision:latest.order>entry.order))throw Error('Stale chunk publication');const attached=[],finalizing=[],notifications=[];try{for(const part of parts){attached.push(part);part.attach();if(!current())throw new DOMException('Chunk publication cancelled','AbortError');if(!validOrder())throw Error('Stale chunk publication');}for(const part of parts){finalizing.push(part);notifications.push(part.finalize());if(!current())throw new DOMException('Chunk publication cancelled','AbortError');if(!validOrder())throw Error('Stale chunk publication');}}catch(error){for(const part of finalizing.reverse())try{part.rollbackFinalized?.();}catch(failure){try{onError(failure);}catch{}}for(const part of attached.reverse())try{part.rollback();}catch(failure){try{onError(failure);}catch{}}throw error;}
   published.set(entry.key,{epoch:entry.epoch,revision:entry.revision,order:entry.order,explicit:entry.explicit});
   for(const part of parts){entry[part.side]=null;part.signal.removeEventListener('abort',part.aborted);}entry.run=null;if(!entry.terrain&&!entry.biome)entries.delete(entry.id);
   for(const notify of notifications)if(typeof notify==='function')try{notify();}catch(error){try{onError(error);}catch{}}
   if(entries.get(entry.id)===entry)start(entry);
  })).then(()=>{if(entry.run===controller){entry.run=null;start(entry);}},error=>{if(entry.run!==controller||controller.signal.aborted||closed)return;entry.run=null;for(const part of parts)if(entry[part.side]===part){entry[part.side]=null;part.signal.removeEventListener('abort',part.aborted);try{part.onError(error);}catch(failure){try{onError(failure);}catch{}}}if(!entry.terrain&&!entry.biome)entries.delete(entry.id);else start(entry);});
 }
 function offer({key,revision,epoch=null,publicationOrder=undefined,side,object,signal,attach,rollback,finalize,rollbackFinalized=null,onError:failed}){
  if(closed)throw Error('Chunk publication coordinator closed');if(typeof key!=='string'||!key||!Number.isSafeInteger(revision)||revision<1||epoch!==null&&(typeof epoch!=='string'||!epoch)||publicationOrder!==undefined&&(!Number.isSafeInteger(publicationOrder)||publicationOrder<1)||!['terrain','biome'].includes(side)||!object?.isObject3D||!signal||typeof signal.addEventListener!=='function'||[attach,rollback,finalize,failed].some(fn=>typeof fn!=='function')||rollbackFinalized!==null&&typeof rollbackFinalized!=='function')throw TypeError('Invalid chunk publication participant');
  reservations.get(key)?.abort();
  if(signal.aborted)return ()=>{};const prior=published.get(key),explicit=publicationOrder!==undefined,seen=latestOrders.get(key),base=JSON.stringify([epoch,revision]),visibleRefresh=explicit&&side==='biome'&&prior?.explicit===true&&prior.order===publicationOrder&&prior.epoch===epoch&&prior.revision===revision;if(explicit&&seen&&(publicationOrder<seen.order||publicationOrder===seen.order&&base!==seen.base)&&!visibleRefresh)throw Error('Stale chunk publication');if(!explicit&&seen)throw Error('Missing chunk publication order');if(explicit&&(!seen||publicationOrder>seen.order))latestOrders.set(key,{order:publicationOrder,base});if(!explicit&&prior?.epoch===epoch&&revision<prior.revision)throw Error('Stale chunk publication');const existing=explicit?null:[...entries.values()].find(item=>!item.explicit&&item.key===key&&item.epoch===epoch&&item.revision===revision),order=explicit?publicationOrder:existing?.order??(prior?.epoch===epoch&&prior.revision===revision?prior.order:++nextOrder),id=identity(key,epoch,revision,order);let entry=entries.get(id);if(!entry){entry={id,key,epoch,revision,order,explicit,visibleRefresh,terrain:null,biome:null,run:null};entries.set(id,entry);}if(entry[side])throw Error('Duplicate chunk publication participant');
  const participant={side,object,signal,attach,rollback,finalize,rollbackFinalized,onError:failed};participant.aborted=()=>remove(entry,side,participant);entry[side]=participant;signal.addEventListener('abort',participant.aborted,{once:true});if(signal.aborted)participant.aborted();else start(entry);return ()=>remove(entry,side,participant);
 }
 // Compile all members while their chunks are reserved; commit remains a
 // synchronous operation so no render or unrelated task observes a prefix.
 // Owners must provide genuinely reversible activation and finalization.
 async function prepareBatch(parts,{signal,scene,requireShadowTarget=false,dependents=[],groupDetached=false,retainedDependentBatch=null}={}){
  if(closed||typeof admission.prepareTicket!=='function'||!scene?.isScene||!Array.isArray(parts)||!parts.length&&(!Array.isArray(dependents)||!dependents.length)||typeof requireShadowTarget!=='boolean'||signal!==undefined&&(typeof signal?.addEventListener!=='function'||typeof signal?.removeEventListener!=='function'))throw TypeError('Invalid chunk batch preparation');
  const groups=new Map();for(const part of parts){if(typeof part?.key!=='string'||!part.key||!Number.isSafeInteger(part.revision)||part.revision<1||part.epoch!==null&&(typeof part.epoch!=='string'||!part.epoch)||!Number.isSafeInteger(part.publicationOrder)||part.publicationOrder<1||!['terrain','biome'].includes(part.side)||!part.object?.isObject3D||!part.signal||typeof part.signal.addEventListener!=='function'||['activate','attach','rollback','finalize','rollbackFinalized','cancel','eventRoots'].some(name=>typeof part[name]!=='function'))throw TypeError('Invalid chunk batch participant');let group=groups.get(part.key);if(!group){group={epoch:part.epoch,revision:part.revision,order:part.publicationOrder,sides:new Set()};groups.set(part.key,group);}if(group.epoch!==part.epoch||group.revision!==part.revision||group.order!==part.publicationOrder||group.sides.has(part.side))throw Error('Conflicting chunk batch participants');group.sides.add(part.side);}
  for(const [key,group] of groups){const previous=published.get(key),seen=latestOrders.get(key);if(group.sides.size!==2||reservations.has(key)||[...entries.values()].some(entry=>entry.key===key)||seen&&group.order<=seen.order||previous?.explicit&&group.order<=previous.order)throw Error('Chunk batch unavailable');}
  // Dependent owners share admission and the reversible phases, but do not
  // invent another terrain/biome revision or participate in chunk ordering.
  if(!Array.isArray(dependents)||new Set(dependents).size!==dependents.length||dependents.some(part=>parts.includes(part)||!part?.object?.isObject3D||!part.signal||typeof part.signal.addEventListener!=='function'||['valid','activate','attach','rollback','finalize','rollbackFinalized','cancel','eventRoots'].some(name=>typeof part[name]!=='function')))throw TypeError('Invalid chunk batch dependents');
  parts=[...parts,...dependents];const ownersCurrent=()=>parts.every(part=>part.valid===undefined||part.valid()===true);
  const controller=new AbortController(),listeners=[],reservationKeys=groups.size?[...groups.keys()]:[controller];let active=true,committing=false;const release=()=>{for(const [target,listener] of listeners)target.removeEventListener('abort',listener);for(const key of reservationKeys)if(reservations.get(key)===controller)reservations.delete(key);};const cancel=()=>{if(!active)return;if(committing){controller.abort();return;}active=false;controller.abort();release();for(const part of [...parts].reverse())try{part.cancel();}catch(error){try{onError(error);}catch{}}};controller.signal.addEventListener('abort',cancel,{once:true});
  for(const key of reservationKeys)reservations.set(key,controller);for(const target of [signal,...parts.map(part=>part.signal)].filter(Boolean)){const listener=()=>cancel();listeners.push([target,listener]);target.addEventListener('abort',listener,{once:true});if(target.aborted){cancel();throw new DOMException('Chunk batch cancelled','AbortError');}}
  // Recovery has no draw loop yet. Give every real terrain receiver in the
  // batch the opportunity to build its shadow node before the first caster;
  // these are the same objects that must be admitted, not extra warmups.
  const preparationOrder=requireShadowTarget?[...parts.filter(part=>part.side==='terrain'),...parts.filter(part=>part.side!=='terrain')]:parts;
  const retiresOnly=(part,selection)=>part.retirementOnly===true&&dependents.includes(part)&&
   Array.isArray(selection?.show)&&selection.show.length===0&&Array.isArray(selection.hide)&&
   selection.hide.length===1&&selection.hide[0]===part.object&&
   (selection.placements===undefined||Array.isArray(selection.placements)&&selection.placements.length===0);
  try{const requests=[];for(const part of preparationOrder){
   const roots=part.eventRoots();
   if(part.retirementOnly===true){
    if(!retiresOnly(part,part.presentation?.())||!roots.includes(part.object))throw TypeError('Invalid chunk retirement participant');
    continue;
   }
   const objects=part.preparationObjects?.()??[part.object];
   if(!Array.isArray(objects)||!objects.length||!objects.includes(part.object)||new Set(objects).size!==objects.length||objects.some(object=>!object?.isObject3D||!roots.includes(object)))throw TypeError('Invalid chunk batch preparation roots');
   for(const object of objects)requests.push({part,object});
  }
   // This batch is required to publish a confirmed terrain boundary or a
   // requested native mutation. Use the existing bounded visible class;
   // unrelated ordinary preparation retains its FIFO and fairness turns.
   const tickets=[];
   const detached=groupDetached&&!dependents.length&&typeof admission.prepareDetachedWorldTicket==='function'&&
    requests.length===parts.length&&requests.every(({part,object})=>object===part.object&&object.isGroup&&object.parent===null&&
     object.visible&&!part.include?.length&&!part.materialAlternatives?.length&&!part.capturePresentation);
   const retained=retainedDependentBatch?.[takePreparedDependent]?.(dependents,scene,requireShadowTarget);
   if(retainedDependentBatch&&!retained)throw Error('Prepared dependent batch unavailable');
   let batchTicket=null;
   if(detached){
    assertNoSynchronousObservers(scene,parts);
    batchTicket=await admission.prepareDetachedWorldTicket(requests.map(({object})=>object),{signal:controller.signal,requireShadowTarget});
   }else for(const {part,object} of requests){
    if(!active||controller.signal.aborted)throw new DOMException('Chunk batch cancelled','AbortError');
    const admitted=part===retained?.part?retained.tickets.get(object):null;
    if(part===retained?.part&&!admitted)throw Error('Prepared dependent roots changed');
    tickets.push(admitted??await admission.prepareTicket(object,{signal:controller.signal,priority:'visible',include:part.include??[],
     ...(part.hideOnPublish?{hideOnPublish:part.hideOnPublish}:{}),...(part.materialAlternatives?{materialAlternatives:part.materialAlternatives}:{}),
     ...(requireShadowTarget?{requireShadowTarget:true}:{})}));
   }
   const ticketsValid=(afterAttach=false)=>batchTicket?
    (afterAttach?batchTicket.validAfterAttach():batchTicket.valid()):tickets.every((ticket,index)=>afterAttach?
     (ticket.validAfterAttach?.({materialsPublished:!!requests[index].part.materialAlternatives?.length})??ticket.valid()):ticket?.valid?.()===true);
   const valid=()=>active&&!closed&&!controller.signal.aborted&&ownersCurrent()&&ticketsValid();
   if(!valid())throw Error('Chunk batch admission became stale');
   // Select prepared objects for one synchronous recording, then restore the
   // exact live graph. Logical ownership and the batch reservation stay intact.
   function capturePresentation(record){
    if(typeof record!=='function'||committing||!valid())throw Error('Chunk presentation capture unavailable');
    assertNoSynchronousObservers(scene,parts);
    const shown=new Set(),hidden=new Set(),allowed=new Set(),placements=new Map();
    for(const part of parts){
     for(const root of part.eventRoots())root.traverse(object=>allowed.add(object));
     const selection=part.presentation?.();
     if(!selection||!Array.isArray(selection.show)||!Array.isArray(selection.hide))throw Error('Chunk owner has no prepared presentation');
     if(part.retirementOnly===true&&!retiresOnly(part,selection))throw Error('Chunk retirement changed its presentation');
     for(const object of selection.show)shown.add(object);
     for(const object of selection.hide)hidden.add(object);
     for(const placement of selection.placements??[]){if(!placement?.object?.isObject3D||!Array.isArray(placement.position)||placement.position.length!==3||!placement.position.every(Number.isFinite)||placements.has(placement.object))throw Error('Invalid prepared chunk placement');placements.set(placement.object,placement.position.slice());}
    }
    if([...shown,...hidden,...placements.keys()].some(object=>!object?.isObject3D||!allowed.has(object))||[...shown].some(object=>hidden.has(object)))throw Error('Conflicting prepared chunk presentation');
    const attached=[],visibility=new Map([...shown,...hidden].map(object=>[object,object.visible])),positions=new Map([...placements.keys()].map(object=>[object,object.position.clone()]));let result,failure;
    committing=true;
    try{
     for(const object of shown){if(object.parent===null){attached.push(object);scene.add(object);}object.visible=true;}
     for(const object of hidden)object.visible=false;
     for(const [object,position] of placements){object.position.fromArray(position);object.updateWorldMatrix(true,true);}
     if([...shown].some(object=>{let root=object;while(root.parent)root=root.parent;return root!==scene;}))throw Error('Prepared chunk presentation is detached from its scene');
     let capture=record;for(const part of parts)if(typeof part.capturePresentation==='function'){
      const next=capture,ticket=tickets[requests.findIndex(request=>request.part===part&&request.object===part.object)];
      capture=()=>part.capturePresentation(next,ticket);
     }
     result=capture();if(result&&typeof result.then==='function')throw Error('Chunk presentation capture must be synchronous');
     if([...placements].some(([object,position])=>!object.position.toArray().every((value,index)=>value===position[index])))throw Error('Prepared placement changed while recording');
    }catch(error){failure=error;}
    finally{for(const [object,position] of positions)object.position.copy(position);for(const [object,visible] of visibility)object.visible=visible;for(const object of attached.reverse())object.removeFromParent();for(const object of positions.keys())object.updateWorldMatrix(true,true);committing=false;}
    if(failure||!valid()){cancel();throw failure??Error('Chunk presentation changed while recording');}return result;
   }
   return {valid,capturePresentation,[takePreparedDependent](next,ownerScene,shadowTarget){
    if(groups.size||parts.length!==1||!dependents.length||batchTicket||!tickets.length||committing||
       !next.includes(parts[0])||ownerScene!==scene||shadowTarget!==requireShadowTarget||!valid())return null;
    active=false;release();
    return {part:parts[0],tickets:new Map(requests.map(({object},index)=>[object,tickets[index]]))};
   },commit(){
    if(committing||!valid()){cancel();throw Error('Chunk batch admission became stale');}
    const attached=[],finalizing=[],notifications=[];
    const assertCurrent=()=>{if(closed||controller.signal.aborted)throw Error('Chunk batch admission became stale');};
    const assertValid=(afterAttach=false)=>{
     assertCurrent();
     if(!ownersCurrent()||!ticketsValid(afterAttach)||afterAttach&&parts.some(part=>part.retirementOnly===true&&part.object.visible))
      throw Error('Chunk batch admission became stale');
    };
    committing=true;try{
     assertNoSynchronousObservers(scene,parts);
     // These opt-in owner phases must be synchronous and reversible, without
     // rendering, notification or retirement. Validate the complete read set at each
     // phase boundary instead of rescanning every subtree after every member.
     // Cancellation/disposal still stops the very next member immediately.
     for(const part of parts){if(part.activate()===false)throw Error('Chunk batch activation rejected');assertCurrent();}
     assertValid();
     for(const part of parts){attached.push(part);part.attach();assertCurrent();}
     assertValid(true);
     for(const part of parts){finalizing.push(part);const result=part.finalize();if(!result||typeof result.retire!=='function'||typeof result.notify!=='function')throw TypeError('Invalid chunk batch finalization');notifications.push(result);assertCurrent();}
     assertValid(true);
     for(const [key,group] of groups){published.set(key,{epoch:group.epoch,revision:group.revision,order:group.order,explicit:true});latestOrders.set(key,{order:group.order,base:JSON.stringify([group.epoch,group.revision])});}
     committing=false;active=false;release();
     for(const result of notifications)try{result.retire();}catch(error){try{onError(error);}catch{}}
     for(const result of notifications)try{result.notify();}catch(error){try{onError(error);}catch{}}
     return true;
    }catch(error){for(const part of finalizing.reverse())try{part.rollbackFinalized();}catch(failure){try{onError(failure);}catch{}}for(const part of attached.reverse())try{part.rollback();}catch(failure){try{onError(failure);}catch{}}committing=false;cancel();throw error;}
   },abort:cancel};
  }catch(error){cancel();throw error;}
 }
 // The owners must also retire their own participants. This method only
 // drops the shared transaction and never treats normal eviction as failure.
 function forget(key){if(typeof key!=='string'||!key)throw TypeError('Invalid chunk identity');if(closed)return;reservations.get(key)?.abort();for(const entry of [...entries.values()])if(entry.key===key){cancelRun(entry);for(const part of [entry.terrain,entry.biome])if(part)part.signal.removeEventListener('abort',part.aborted);entries.delete(entry.id);}published.delete(key);latestOrders.delete(key);}
 return {offer,prepareBatch,forget,dispose(){if(closed)return;closed=true;for(const reservation of new Set(reservations.values()))reservation.abort();reservations.clear();for(const entry of entries.values()){cancelRun(entry);for(const part of [entry.terrain,entry.biome])if(part)part.signal.removeEventListener('abort',part.aborted);}entries.clear();published.clear();latestOrders.clear();}};
}
