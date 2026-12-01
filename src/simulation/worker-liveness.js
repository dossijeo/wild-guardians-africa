// Ordinary replies already prove that the authority can service its port.
// Only send a probe when the worker channel has been quiet.
const PROBE_IDLE_MS=2000;
const PROBE_TIMEOUT_MS=20000;

export function watchWorkerLiveness({sendProbe,onFailure,workerName,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}){
 let timer=null,closed=false,lastActivity=now(),nextProbe=1,pending=null;

 function dispose(){
  if(closed)return;
  closed=true;
  if(timer!==null)cancel(timer);
  timer=null;
 }
 function fail(error){
  dispose();
  onFailure(error);
 }
 function scheduleCheck(){
  const at=now();
  const due=pending===null?lastActivity+PROBE_IDLE_MS:Math.max(lastActivity,pending.sentAt)+PROBE_TIMEOUT_MS;
  timer=schedule(()=>inspect(due),Math.max(0,due-at));
 }
 function inspect(expectedAt){
  if(closed)return;
  timer=null;
  const at=now();
  if(pending!==null&&at-expectedAt>=PROBE_IDLE_MS){
   // The local loop stalled. Give a reply queued during suspension time
   // to reach this owner before treating the remote worker as lost.
   pending.sentAt=at;
  }
  if(pending!==null){
   if(at>=Math.max(lastActivity,pending.sentAt)+PROBE_TIMEOUT_MS){
    fail(Error(workerName+' stopped responding'));
    return;
   }
  }else if(at>=lastActivity+PROBE_IDLE_MS){
   const id=nextProbe++;
   pending={id,sentAt:at};
   try{sendProbe(id);}catch(error){fail(error);return;}
  }
  if(!closed&&timer===null)scheduleCheck();
 }
 function observe(){lastActivity=now();}
 function acknowledge(id){
  if(closed||pending===null||pending.id!==id)return false;
  pending=null;
  observe();
  if(timer!==null)cancel(timer);
  scheduleCheck();
  return true;
 }

 scheduleCheck();
 return {observe,acknowledge,dispose};
}
