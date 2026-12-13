import {copyNativeWorldBoundary,sameNativeWorldBoundary} from './native-world-boundary.js';
import {copyNativeAnimalCropAttestation,copyPendingAnimalCrop,consistentWaveCenters,copyAnimalWaveWaiters} from './native-animal-crop-resource.js';
import {copyNativeHomeRouteAttestation} from './native-home-route.js';
import {copyNativeHomeArrivalAttestation} from './native-home-arrival.js';
import {CENTER_GEOMETRIES} from './center-geometries.js';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const footprintLengths=new Set(Object.values(CENTER_GEOMETRIES).map(({hull})=>hull.length*2));
const precedes=(a,b)=>a.authorityEpoch===b.authorityEpoch&&a.nativeSession===b.nativeSession&&a.ticket<b.ticket&&a.effectiveTime<=b.effectiveTime;
const copyArray=(a,n,valid)=>{
 if(!Array.isArray(a)||a.length!==n||!a.every(valid))throw Error('Invalid center removal evidence');
 return Object.freeze([...a]);
};
export function centerSource(s){
 const fields=['retreat','approach','strike'].filter(key=>s?.[key]!==undefined);
 const [field]=fields;
 const peers=s?.retreatPeers,wave=peers!==undefined,strikePeers=s?.strikePeers,approachPeers=s?.approachPeers;
 const pending=s?.pendingRoutes,finished=s?.finishedStrikes;
 const stationary=!fields.length&&wave&&peers?.length===0&&strikePeers===undefined&&approachPeers===undefined&&
   (pending?.length>0||finished?.length>0||s?.waiting?.bodies?.length>0);
 if(fields.length!==1&&!stationary)throw Error('Invalid center removal source');
 if(approachPeers!==undefined&&(!wave||!Array.isArray(approachPeers)||!approachPeers.length||approachPeers.length>=64))
   throw Error('Invalid center removal approach cohort');
 const peerLimit=64-fields.length-(approachPeers?.length??0);
 const approaches=approachPeers===undefined?null:Object.freeze(approachPeers.map(peer=>copyNativeAnimalCropAttestation(peer,26)));
 const boundary=copyNativeWorldBoundary(s?.boundary),previous=copyNativeWorldBoundary(s?.previous),
  route=field?copyNativeAnimalCropAttestation(s[field],field==='strike'?27:26):null;
 if(wave&&(!boundary||!previous||!Array.isArray(peers)||peers.length>peerLimit||s.home!==undefined||
    s.refuge!==undefined||s.retainedGateIds!==undefined))throw Error('Invalid center removal retreat cohort');
 if(strikePeers!==undefined&&(!wave||!Array.isArray(strikePeers)||!strikePeers.length||strikePeers.length+peers.length>peerLimit))
   throw Error('Invalid center removal strike cohort');
 if(pending!==undefined&&(!wave||!Array.isArray(pending)||!pending.length||pending.length+peers.length+(strikePeers?.length??0)>peerLimit))
   throw Error('Invalid center removal pending route cohort');
 if(finished!==undefined&&(!wave||!Array.isArray(finished)||!finished.length||finished.length+(pending?.length??0)+peers.length+(strikePeers?.length??0)>peerLimit))
   throw Error('Invalid center removal finished strike cohort');
 const retreats=wave&&Object.freeze(peers.map(peer=>copyNativeAnimalCropAttestation(peer,26)));
 const strikes=strikePeers===undefined?null:Object.freeze(strikePeers.map(peer=>copyNativeAnimalCropAttestation(peer,27)));
 const requests=pending===undefined?null:Object.freeze(pending.map(copyPendingAnimalCrop));
 const terminal=finished===undefined?null:Object.freeze(finished.map(value=>Object.freeze({
   proof:copyNativeAnimalCropAttestation(value?.proof,27),at:value?.at})));
 if(s.waiting!==undefined&&!wave)throw Error('Unexpected waiting bodies outside center removal wave');
 let waiting;
 const gateIds=s.retainedGateIds;
 const retained=gateIds!==undefined;
 if(retained&&(!Array.isArray(gateIds)||!gateIds.length||gateIds.length>1024||
    !gateIds.every((id,i)=>nat(id)&&id>0&&(!i||gateIds[i-1]<id))))throw Error('Invalid center removal gate owners');
 const home=s.home===undefined?null:copyNativeHomeRouteAttestation(s.home);
 if(home){
   const h=home.reference,r=route.reference;
   // A gate-free Home keeps its final sample until its Home19 retires the body.
   if(retained||!h.sourceRequest?.raidSpawnSequence||h.actorId===r.actorId||h.bodyId===r.bodyId||
      !precedes(h.worldBoundary,r.worldBoundary)||home.assignmentSequence>=route.assignmentSequence||
      home.gateIds.length&&s.end>h.endTime)
     throw Error('Invalid center removal Home owner');
 }
 const refuge=s.refuge===undefined?null:copyNativeHomeArrivalAttestation(s.refuge);
 if(refuge){
   const arrival=refuge.reference,h=arrival.sourceHome,r=route.reference;
   if(home||retained||field!=='retreat'||h.gateIds.length||!h.reference.sourceRequest?.raidSpawnSequence||
      arrival.actorId===r.actorId||arrival.bodyId===r.bodyId||!sameNativeWorldBoundary(previous,arrival.worldBoundary)||
      !precedes(h.reference.worldBoundary,r.worldBoundary)||!precedes(r.worldBoundary,arrival.worldBoundary)||
      h.assignmentSequence>=route.assignmentSequence||route.assignmentSequence>=refuge.retiredSequence||refuge.retiredSequence!==s.intent)
     throw Error('Invalid center removal Home arrival');
 }
 if(wave){
   const crop=r=>r.purpose===undefined&&'structure-'+r.centerId!==s.center;
   const surviving=r=>r.purpose==='center'?'structure-'+r.targetId!==s.center:crop(r);
   const travel=field==='retreat'?[route,...retreats]:retreats;
   const swings=field==='strike'?[route,...(strikes??[])]:strikes??[];
   const incoming=field==='approach'?[route,...(approaches??[])]:approaches??[];
   const owners=[...travel,...incoming,...swings],slots=owners.map(owner=>owner.reference.slot).filter(Number.isSafeInteger);
   if(['actorId','bodyId'].some(key=>new Set(owners.map(owner=>owner.reference[key])).size!==owners.length)||
      new Set(slots).size!==slots.length||new Set(owners.map(owner=>owner.assignmentSequence)).size!==owners.length||
      new Set(swings.map(owner=>owner.attackId)).size!==swings.length)
     throw Error(swings.length?'Duplicate center removal wave owner':'Duplicate center removal retreat owner');
   const ordered=group=>group.every((owner,i)=>!i||owner.reference.actorId>group[i-1].reference.actorId);
   if(!ordered(travel)||!ordered(swings)||!ordered(incoming)||
      !consistentWaveCenters([...incoming,...swings].map(owner=>owner.reference).concat(requests??[],(terminal??[]).map(row=>row.proof.reference)))||
      incoming.some(({reference})=>!surviving(reference))||
      travel.some(owner=>owner.reference.purpose!=='retreat'||owner.reference.endTime<=boundary.effectiveTime)||
      swings.some(({reference})=>reference.purpose!=='center'&&!crop(reference)||reference.endTime<=boundary.effectiveTime)||
      owners.some(owner=>owner.assignmentSequence>s.intent||
        !(sameNativeWorldBoundary(owner.reference.worldBoundary,previous)||precedes(owner.reference.worldBoundary,previous))))
     throw Error('Invalid center removal wave owner');
   if(s.waiting!==undefined){
     const existing=[...owners.map(owner=>owner.reference),...(requests??[]),...(terminal??[]).map(row=>row.proof.reference)];
     waiting=copyAnimalWaveWaiters(s.waiting,existing,boundary.effectiveTime,{recovery:true});
     if(waiting.bodies.some((row,i)=>i&&row.actorId<=waiting.bodies[i-1].actorId))throw Error('Unordered center removal waiting bodies');
   }
   const actors=new Set(owners.map(owner=>owner.reference.actorId));
   const bodies=new Set(owners.map(owner=>owner.reference.bodyId));
   const sequences=new Set(owners.map(owner=>owner.assignmentSequence));
   if(requests){
     for(const [i,request] of requests.entries()){
       if(request.purpose!=='retreat'&&!surviving(request)||
          request.restore||request.restoredWorkerImpact||request.authorityEpoch!==boundary.authorityEpoch||request.nativeSession!==boundary.nativeSession||
          request.requestSequence>s.intent||(i>0&&request.actorId<=requests[i-1].actorId)||
          actors.has(request.actorId)||bodies.has(request.bodyId)||sequences.has(request.requestSequence))
         throw Error('Invalid center removal pending route owner');
       actors.add(request.actorId);bodies.add(request.bodyId);sequences.add(request.requestSequence);
     }
   }
   const attacks=new Set(swings.map(owner=>owner.attackId));
   for(const [i,{proof,at}] of (terminal??[]).entries()){
     const {reference:r,assignmentSequence,attackId}=proof;
     if(!crop(r)&&(r.purpose!=='center'||'structure-'+r.targetId!==s.center||r.targetId!==r.centerId)||
        !Number.isFinite(at)||at<r.endTime||at>boundary.effectiveTime||assignmentSequence>=s.intent||
        !(sameNativeWorldBoundary(r.worldBoundary,previous)||precedes(r.worldBoundary,previous))||
        (i>0&&r.actorId<=terminal[i-1].proof.reference.actorId)||actors.has(r.actorId)||bodies.has(r.bodyId)||
        sequences.has(assignmentSequence)||attacks.has(attackId))throw Error('Invalid center removal finished strike owner');
     actors.add(r.actorId);bodies.add(r.bodyId);sequences.add(assignmentSequence);attacks.add(attackId);
   }
 }
 if(!boundary||!previous||!precedes(previous,boundary)||
   (!wave&&!refuge&&(retained?!precedes(route.reference.worldBoundary,previous):!sameNativeWorldBoundary(route.reference.worldBoundary,previous)))||
   route&&(!wave||field==='retreat')&&route.reference.purpose!==(field==='retreat'?'retreat':'center')||!wave&&field!=='retreat'&&'structure-'+route.reference.targetId===s.center||
   !nat(s.initialClock)||!nat(s.intent)||!wave&&!refuge&&route.assignmentSequence!==s.intent||
   !/^structure-[1-9]\d*$/.test(s.center)||!nat(s.polygon)||!s.polygon||
   !Number.isFinite(s.end)||s.end<=boundary.effectiveTime||s.end>boundary.effectiveTime+.020000001||
   !wave&&field!=='approach'&&s.end>=route.reference.endTime)throw Error('Invalid center removal source');
 const footprintLength=s.footprint?.length;
 if(!footprintLengths.has(footprintLength))throw Error('Invalid center removal evidence');
 return Object.freeze({boundary,previous,...(route?{[field]:route}:{}),...(wave?{retreatPeers:retreats}:{}),...(approaches?{approachPeers:approaches}:{}),...(strikes?{strikePeers:strikes}:{}),...(requests?{pendingRoutes:requests}:{}),...(terminal?{finishedStrikes:terminal}:{}),...(waiting?{waiting}:{}),...(home?{home}:{}),...(refuge?{refuge}:{}),...(retained?{retainedGateIds:Object.freeze([...gateIds])}:{}),initialClock:s.initialClock,intent:s.intent,
   center:s.center,polygon:s.polygon,end:s.end,revisions:copyArray(s.revisions,3,nat),
   footprint:copyArray(s.footprint,footprintLength,x=>Number.isFinite(x)&&x===Math.fround(x))});
}
export const centerRuinAnimalOwners=source=>{
 const primary=source.retreat??source.approach??source.strike;
 return [...(primary?[primary]:[]),...(source.retreatPeers??[]),...(source.approachPeers??[]),...(source.strikePeers??[])];
};
export const centerRuinRetirements=source=>source?.retreatPeers?
  centerRuinAnimalOwners(source).filter(({reference})=>reference.kind===26&&reference.purpose==='retreat'&&reference.endTime<=source.end):[];
// A completed strike drops its clock and keeps its stationary body.
export const centerRuinStrikeCompletions=source=>source?.retreatPeers?
  centerRuinAnimalOwners(source).filter(({reference})=>reference.kind===27&&reference.endTime<=source.end):[];
export const centerRuinClockRevocations=source=>[...centerRuinRetirements(source),...centerRuinStrikeCompletions(source)];
export function sameCenter(a,b){return !!a&&!!b&&JSON.stringify(centerSource(a))===JSON.stringify(centerSource(b));}
export function verifiesCenter(s,boundary,proof){
 if(!s||!proof||!sameCenter(s,proof.prepared)||!sameNativeWorldBoundary(boundary,proof.acquired)||
    !sameNativeWorldBoundary({...s.boundary,effectiveTime:s.end},boundary)||proof.polygon!==s.polygon||
    proof.center!==s.center||proof.status!=='ruined'||!Array.isArray(proof.revisions))return false;
 return proof.revisions.length===3&&proof.revisions[0]===s.revisions[0]&&proof.revisions[1]===s.revisions[1]+1&&proof.revisions[2]===s.revisions[2];
}

export function matchesCenterRuinCommit(source,{resources,worldBoundary,nativeCenterRuin}={}){
 return verifiesCenter(source,worldBoundary,nativeCenterRuin)&&resources?.version===1&&resources.kind===4&&
  resources.phase==='committed'&&resources.nativeSession===worldBoundary.nativeSession&&
  resources.ticket===worldBoundary.ticket&&resources.effectiveTime===worldBoundary.effectiveTime&&
  Array.isArray(resources.chunks)&&resources.chunks.length===0&&Array.isArray(resources.removed)&&resources.removed.length===0&&
  verifiesCenter(source,worldBoundary,resources.nativeCenterRuin);
}

export function matchesCenterRuinSubmission(receipt,sequence,boundary){
 return !!boundary&&Number.isSafeInteger(sequence)&&sequence>0&&receipt?.version===1&&receipt.sequence===sequence&&receipt.elapsed===boundary.effectiveTime&&
  sameNativeWorldBoundary(receipt.worldBoundary,boundary);
}
