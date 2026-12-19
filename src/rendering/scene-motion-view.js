import {copyNativeAnimalCropProposal,nativeAnimalStrikeClipAge} from '../world/native-animal-crop-resource.js';
import {stationaryWorkerProgram} from '../world/native-worker-stationary-program.js';
import {evaluateRemoteClock} from './remote-presentation-clock.js';
import {copyNativeGatePresentation} from '../world/native-gate-presentation.js';
import {copyNativeRoutePresentation} from '../world/native-route-presentation.js';
import {sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {floorFloat32} from './float32-time.js';

function copyProgram(program){
 const r=program.reference;
 if(r.kind==='worker-action'||r.kind==='worker-cycle'){
  const programCopy=stationaryWorkerProgram(program.binding),ref=programCopy.reference;
  if(r.kind!==ref.kind||r.actorId!==ref.actorId||r.bodyId!==ref.bodyId||r.endTime!==ref.endTime||
     !sameNativeWorldBoundary(r.worldBoundary,ref.worldBoundary)||!sameNativeWorldBoundary(program.worldBoundary,ref.worldBoundary))
   throw Error('Invalid stationary worker program');
  return programCopy;
 }
 if(r.kind!=='worker-route')return copyNativeAnimalCropProposal(program,r.kind);
 const route=copyNativeRoutePresentation(program.route);
 if(route.motionMode!=='worker'||route.nativeRoute.actorId!==r.actorId||route.endTime!==r.endTime||
    !sameNativeWorldBoundary(route.worldBoundary,r.worldBoundary)||
    !sameNativeWorldBoundary(route.worldBoundary,program.worldBoundary)||route.startTime!==route.worldBoundary.effectiveTime)
  throw Error('Invalid worker motion program');
 const reference=Object.freeze({kind:r.kind,actorId:r.actorId,bodyId:r.bodyId,
  worldBoundary:route.worldBoundary,endTime:route.endTime});
 return Object.freeze({reference,worldBoundary:route.worldBoundary,route});
}

// A single subscription feeds both rosters. Only the renderer owns the
// asynchronous rig and gate resources. Both share the same sampled instant.
export function createRosterMotionView(feed,{prepare,onRoster,onError}){
 let attachments=[];
 const view=createSceneMotionView(feed.port,{onError,
  onRoster(poses,elapsed){
   attachments=poses.filter(p=>p.reference&&typeof p.reference.kind==='string').map(p=>p.id);
   onRoster(poses.filter(p=>p.id.startsWith('animal-')),elapsed);
   // A new snapshot can make a previously missing rig or gate resident.
   for(const id of attachments)view.refresh(id,true);
  },
  async prepare(packet,signal,pose){
   if(typeof packet.reference.kind!=='string')return prepare(packet,signal);
   const load=packet.gate?feed.prepareGate:feed.prepareWorker;
   const getPickTime=()=>view.sample(pose.id)?.elapsed??packet.worldBoundary.effectiveTime;
   // Replacing a local owner during compilation cancels that attempt,
   // not the live ticket. Recheck once, even when paused. Further attempts
   // require a new publication, never a loop on the frame clock.
   try{return await load(packet,signal,pose,getPickTime);}
   catch(error){
    if(signal.aborted||error.name!=='AbortError')throw error;
    return load(packet,signal,view.sample(pose.id).pose,getPickTime);
   }
  }
 });
 return {...view,tickAttachments(now){
  for(const id of attachments){
   const sample=view.sample(id,now);
   if(sample?.resource)sample.resource.clockNode.value=sample.age;
   else view.refresh(id);
  }
 }};
}

// The consumer acknowledges a decoded roster, never a pipeline or a frame.
// Each immutable program can outlive several clock anchors. A superseded
// preparation cannot become visible, even if its loader ignores cancellation.
export function createSceneMotionView(port,{prepare,onError=console.error,onChange=()=>{},onRoster=null}){
 let actors=new Map(),serial=0,sequence=-1,elapsed=-1,closed=false,clock=null;
 function retire(slot){
  slot.controller.abort();
  slot.resource?.dispose?.();
  slot.resource=null;
 }
 function close(){
  if(closed)return;
  closed=true;
  port.onmessage=port.onmessageerror=null;
  try{port.postMessage({kind:'motionDetached'});}catch{}
  port.close();
  for(const {slot} of actors.values())if(slot)retire(slot);
  actors.clear();clock=null;
  onRoster?.([],elapsed);
 }
 function fail(error){close();onError(error);}
 async function load(slot){
  const {signal}=slot.controller;
  try{
   const resource=await prepare(slot.program,signal,slot.pose);
   if(signal.aborted){resource?.dispose?.();return;}
   if(!resource)throw Error('Missing motion resource');
   slot.resource=resource;
   onChange();
  }catch(error){if(!signal.aborted){slot.failed=true;onError(error);}}
 }
 function receive(packet){
  if(packet?.kind==='motionClosed'){close();return;}
  if(packet?.kind==='motionError')throw Error(packet.message);
  if(packet?.kind!=='sceneMotion'||packet.version!==1||packet.serial!==serial+1||
    !Number.isSafeInteger(packet.sequence)||packet.sequence<sequence||!Number.isFinite(packet.elapsed)||
    packet.elapsed<0||packet.elapsed<elapsed||typeof packet.paused!=='boolean'||!Number.isFinite(packet.anchorMs)||
    !Number.isFinite(packet.rate)||packet.rate<=0||!Array.isArray(packet.actors))
   throw Error('Invalid motion publication');
  let end=packet.elapsed;
  const next=new Map(),bodies=new Set(),pending=[];
  for(const {program,ticket,...pose} of packet.actors){
   const {id,bodyId}=pose;
   if(typeof id!=='string'||!id||next.has(id)||!Number.isSafeInteger(bodyId)||bodyId<1||bodies.has(bodyId)||
      ![pose.x,pose.z,pose.yaw,pose.phase].every(Number.isFinite))throw Error('Invalid motion body');
   bodies.add(bodyId);
   let slot=null;
   if(ticket!==null){
    if(program){
     slot={pose,program:copyProgram(program),controller:new AbortController(),resource:null};
     pending.push(slot);
    }else slot=actors.get(id)?.slot;
    const r=slot?.program.reference;
    if(!program&&actors.get(id)?.pose.species!==pose.species)throw Error('Motion program changed species');
    if(!program&&actors.get(id)?.pose.profile!==pose.profile)throw Error('Motion program changed worker profile');
    if(!r||id!==(typeof r.kind==='string'?'worker-':'animal-')+r.actorId||bodyId!==r.bodyId||ticket!==r.worldBoundary.ticket||
       packet.elapsed<r.worldBoundary.effectiveTime||packet.elapsed>=r.endTime)
     throw Error('Missing or obsolete scene motion program');
    end=Math.max(end,r.endTime);
   }else if(program)throw Error('Unbound scene motion program');
   next.set(id,{pose,slot});
  }
  for(const {id,ticket,gate} of packet.gates??[]){
   if(next.has(id))throw Error('Duplicate motion owner');
   let slot=actors.get(id)?.slot;
   const pose={id};
   if(gate){
    const value=copyNativeGatePresentation(gate,gate);
    if(!value.worldBoundary)throw Error('Gate motion has no world origin');
    const reference=Object.freeze({kind:'gate',worldBoundary:value.worldBoundary,endTime:value.endTime});
    slot={pose,program:Object.freeze({reference,worldBoundary:value.worldBoundary,gate:value}),controller:new AbortController(),resource:null};
    pending.push(slot);
   }
   const motor=slot?.program.gate;
   if(!motor||motor.entityId!==id||motor.worldBoundary.ticket!==ticket||packet.elapsed<motor.startTime||packet.elapsed>=motor.endTime)
    throw Error('Missing or obsolete gate program');
   next.set(id,{pose,slot});
   end=Math.max(end,motor.endTime);
  }
  // One anchor for the entire draw. Each uniform clamps to its own
  // program end, so the first impact cannot freeze a longer walk.
  const segments=end>packet.elapsed&&!packet.paused?[Object.freeze({start:packet.elapsed,end,
   rate:packet.rate,realDuration:(end-packet.elapsed)/packet.rate})]:[];
  const anchor=Object.freeze({version:1,observed:true,sequence:packet.serial,epoch:0,
   elapsed:packet.elapsed,anchorAbsoluteMs:packet.anchorMs,safeUntil:packet.paused?packet.elapsed:end,
   paused:packet.paused,segments:Object.freeze(segments)});
  evaluateRemoteClock(anchor,packet.anchorMs);
  for(const [id,{slot}] of actors)if(slot&&next.get(id)?.slot!==slot)retire(slot);
  actors=next;clock=anchor;serial=packet.serial;sequence=packet.sequence;elapsed=packet.elapsed;
  port.postMessage({kind:'motionReceived',serial});
  if(onRoster)onRoster(Array.from(actors.values(),row=>({...row.pose,reference:row.slot?.program.reference})),elapsed);
  for(const slot of pending)load(slot);
  onChange();
 }
 port.onmessage=({data})=>{try{receive(data);}catch(error){fail(error);}};
 port.onmessageerror=()=>fail(Error('Motion publication unreadable'));
 return {close,clock:()=>clock,status:()=>{
   let requestedPrograms=0;
   for(const row of actors.values())if(row.slot)requestedPrograms++;
   return {closed,serial,sequence,elapsed,count:actors.size,requestedPrograms};
  },
  // Terrain can be replaced without a new authority message. Retire that
  // material immediately. A failed load retries only on explicit resync.
  refresh(id,retry=false){
   const row=actors.get(id),slot=row?.slot;
   if(!slot||!(slot.failed&&retry||slot.resource?.valid?.()===false)||slot.resource?.readyToRetry?.()===false)return false;
   retire(slot);
   row.slot={pose:row.pose,program:slot.program,controller:new AbortController(),resource:null};
   load(row.slot);
   return true;
  },
  sample(id,absoluteNow=performance.timeOrigin+performance.now()){
   const row=actors.get(id);
   if(!row)return null;
   const {pose,slot}=row;
   if(!slot?.resource||slot.resource.valid?.()===false)return {pose,elapsed};
   const ref=slot.program.reference;
   const at=Math.min(ref.endTime,evaluateRemoteClock(clock,absoluteNow)),age=floorFloat32(at-ref.worldBoundary.effectiveTime);
   return {pose,elapsed:at,resource:slot.resource,reference:ref,age,
     ...(ref.kind===27?{clipAge:nativeAnimalStrikeClipAge(ref,age)}:{})};
  }};
}
