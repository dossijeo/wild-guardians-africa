// A passive viewer can receive a program before the meshes under its path.
// Observe admissions locally. An unavailable surface never holds Game or
// prevents admission of unrelated meshes, rigs, or the next publication.
export function createObservedTerrainSupport(residency,terrain){
 const pending=new Set();
 let scheduled=false;
 function manifest(){
  const groups=new Map();
  residency.forEachVisibleGround((mesh,key)=>{
   const [cx,cz]=key.split(',').map(Number),row=residency.revisionAt(cx,cz);
   if(!row||residency.getVisible(cx,cz)!==mesh)return;
   if(!groups.has(row.epoch))groups.set(row.epoch,{epoch:row.epoch,chunks:[]});
   groups.get(row.epoch).chunks.push({cx,cz,revision:row.revision});
  });
  return groups;
 }
 function waitFor(signal,probe){
  return new Promise((resolve,reject)=>{
   function finish(error,support){
    pending.delete(tryPrepare);
    signal.removeEventListener('abort',cancel);
    if(error)reject(error);else resolve(support);
   }
   function cancel(){finish(new DOMException('Motion retired','AbortError'));}
   function tryPrepare(groups,error){
    if(error)return finish(error);
    try{
     if(signal.aborted)return cancel();
     const result=probe(groups);
     if(result)finish(null,result);
    }catch(error){finish(error);}
   }
   if(signal.aborted)return cancel();
   pending.add(tryPrepare);
   signal.addEventListener('abort',cancel,{once:true});
   published();
  });
 }
 function published(){
  if(scheduled||!pending.size)return;
  scheduled=true;
  queueMicrotask(()=>{
   scheduled=false;
   if(!pending.size)return;
   let groups;
   try{groups=manifest();}catch(error){
    for(const retry of pending)retry(null,error);
    return;
   }
   for(const retry of pending)retry(groups);
  });
 }
 function prepareTerrain(packet,signal,ready=null){
  return waitFor(signal,groups=>{
   if(ready&&!ready())return;
   if(packet?.reference?.kind==='worker-cycle')return terrain.prepareNativeIdleCycle(packet.binding.reference);
   if(packet?.reference?.kind==='worker-action')return terrain.prepareNativeTaskAction(packet.binding.reference);
   for(const terrainManifest of groups.values()){
    const support=packet?.reference?.kind==='worker-route'?
     terrain.prepareNativeRoute(packet.route,{terrainManifest}):terrain.prepareAnimalCrop(packet,{terrainManifest});
    if(support?.valid())return support;
   }
  });
 }
 return {waitFor,prepareTerrain,published};
}
