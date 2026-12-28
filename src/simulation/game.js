import {retainWaveEvidence} from './raid-wave-profile.js';
import {nativeCropCohortCurrent} from './raids.js';
import {advanceWorkerRecovery,prepareWorkerRecovery,applyWorkerRecovery,RECOVERY_EXIT_SECONDS,workerRecoveryExitRemaining} from './worker-recovery.js';
import {flightRecoveryHomeCurrent} from './worker-recovery.js';
import {returningFromShift} from './raids.js';
import {nativeHomeWorkerStatus,nativeHomeHealthMatches} from '../world/native-home-request-reference.js';
import {nativeEntityNumericId} from '../world/native-entity-id.js';
import {copyNativeTaskConsequenceAttestation,nativeConsequenceCratePlantMatches} from '../world/native-task-consequence.js';
import {copyNativeFarmArrivalRouteAttestation,copyNativeFarmArrivalHeldExecution} from '../world/native-farm-arrival-route.js';
import {nativeFarmArrivalState,nativeFarmArrivalHeldState,nativeFarmArrivalBoundState} from '../world/native-farm-arrival-state.js';
import {copyNativeHomeRouteAttestation,nativeHomeRouteSource} from '../world/native-home-route.js';
import {copyNativeTaskSettlementAttestation} from '../world/native-task-settlement.js';
import {notifySettlement} from './settlement-observers.js';
import {dispatchLocalGameEvent} from './game-event-observers.js';
export {observeGameEvents,observePresentationGameEvents,notifyConfirmedPresentationEvent} from './game-event-observers.js';
import {firstCenterWithinVillage} from '../tutorial/center-placement.js';
import {GUARDIAN_ATTACK_TIMING} from './guardian-timing.js';
import {attackTarget,attackTargetAvailable,attackGestureActive,applyGuardianAttack} from './guardian-combat.js';
import {commitAgriculturalPower,growthPowerStep,settleMultiplyPower,previewMultiplyPowerSettlement} from './agricultural-power.js';
import {awakeningState,recordAgriculturalCare,recordAwakeningEvent,evaluateAwakeningDay,startAwakeningDay} from './awakenings.js';
import {AWAKENINGS} from './awakening-config.js';
import {blessingTarget,previewBlessing,loseBlessing,blessingPresentationSource} from './blessings.js';
import {blessingInfluence,invalidateBlessingInfluence} from './blessing-influence.js';
import {cropImpactDamage,CROP_HIT_POINTS} from './crop-impact-health.js';
export {previewBlessing} from './blessings.js';
import {activeRaidEntryPlan} from '../world/raid-entry-data.js';
import {animalExitConnector} from './animal-exit-connectors.js';
import {animalNativeExitBridgePending} from './animal-native-exit-bridge.js';
import {workerReturnRoute,workerReturnRoutePending} from './worker-return-route.js';
import {workerFractionalConnector,workerFractionalConnectorPending} from '../world/worker-fractional-connector.js';
import {SpatialChunkUnavailable} from '../world/wild-engine/spatial-navigation-movement.js';
import {workerRiskClearance} from './worker-route-clearance.js';
import {resolveFluidPlacement} from '../world/fluid-placement.js';
import {ensurePurchaseBudget,HIRING_RESERVE} from './budget.js';
import {ensureBoundaryGates} from '../world/boundary-gates.js';
import {gatePortalPoints,isActiveGateMechanism} from '../world/gate-passages.js';
import {wallCollisionBounds} from '../world/wall-collision-frame.js';
import {containsPoint,footprintDistance} from '../world/footprints.js';
import {centerCulture,centerFootprint,centerServicePoint,centerDeliveryPoint,matchesCenterDeliveryPoint} from '../world/centers.js';
import {actorBlockers,actorSegmentClear,prepareActorMotion,createWorkerBodyIndex} from './actor-motion.js';
import {animalRouteClearance} from './animal-route-clearance.js';
import {animalSlopeRecoveryPath} from './animal-slope-recovery.js';
import {BALANCE as B} from './balance.js';
import {wallVisualAt,recordWallPresentation} from './structure-presentation.js';
import {rational,rationalNumber,add,multiply,negate,transact,compare,numberOf} from './money.js';
import {PROFILES,allocateWorkers,hiringCost,distributeProfiles,contractExpired} from './workforce.js';
import {spellUnlocked,permission,operational,isIntactRepairTarget,isRuinedSolidRepairTarget,cropSpec,wallSpec,structureHealth,dawnMinimum,nextRandom,randomInt,villageCost,hitStructure} from './rules.js';
import {createPlant,advancePlant,waterPlant,isMature,contiguousGroup} from './crops.js';
import {activeCrops,cropBecameInactive} from './active-crops.js';
import {activeCrates,crateBecameInactive} from './active-crates.js';
import {retireFarmHistory} from './retire-farm-history.js';
import {harvestMicroLoss,previewHarvestMicroLoss} from '../microevents/economy.js';
import {workerEntityLookup} from './worker-entity-lookup.js';
import {enqueue,taskEnqueuer,reserveTasks,releaseTask,replaceTasks,
  notifyWorkerPlanningChange,notifyWorkerPlanningRoster,taskPlanningRevision} from './tasks.js';
import {planNight,updateRaid,spawnRaid,planDay} from './raids.js';
import {wallStroke,wallLayout,wallStrokeLine,gateScale} from '../world/wall-layout.js';
import {selectEvent,applyEvent} from './events.js';
import {villageLayout,findVillageEntry,nearestVillageRoute} from '../world/villages.js';
import {LOCOMOTION as L} from './locomotion-calibration.js';
import {dailyRunMetres,urgentWork,moveWorker,movePath,movePathWithGates,pathMotionClock} from './locomotion.js';
import {workerSlopeRecoveryPath} from '../world/worker-slope-recovery.js';
import {animalWallOverlapRecovery,workerWallOverlapRecoveryPath} from '../world/worker-wall-overlap-recovery.js';
import {createUrgencyPass} from './work-urgency.js';
import {repairRoute,wateringRoute,canWaterFrom} from '../world/work-points.js';
import {updateIdle,cancelIdle,createIdleState,farmIdleAnchor} from './idle.js';
import {copyNativeInitialIdleState} from '../world/native-initial-idle-request-reference.js';
import {nativeInitialIdleActionSource} from '../world/native-initial-idle-body.js';
import {advanceGateLeaves,waitForGate} from './gates.js';

// A failed plan is a waiting state, not a request to repeat the same search
// on every movement tick. Kept outside saves: a restored actor gets one fresh
// attempt, then waits for topology/residency or a bounded dynamic retry.
const routePlanWaits=new WeakMap();
// Dependency stamps are session-local; restored actors take the normal route
// planning path until this navigator has observed their current route.
const activeRouteStamps=new WeakMap();
const ROUTE_RETRY_SECONDS=8;
const routeEpoch=(nav,actor,destination,worker)=>{
  const sectors=nav.spatialSectorRevision?.(actor.radius??.28,worker)??0;
  return `${destination.id}:${destination.x}:${destination.z}:${nav.version}:${sectors}:${worker?'worker':actor.species??'animal'}`;
};
const taskPlanWaits=new WeakMap();
const preparedWallQuotes=new WeakMap();

export const BIOMES=['sabana','gran-rio','manglares','volcanes','gran-canon','desierto'];
export const CULTURES=['mapungubwe','saheliana','suajili','musgum','etiope'];
export function newGame({biome='sabana',culture='mapungubwe',seed=Date.now(),slotId=crypto.randomUUID()}={}) {
  if(!BIOMES.includes(biome)||!CULTURES.includes(culture))throw new Error('Combinación desconocida');
  return {saveVersion:1,terrainVersion:'4.1.10.3',slotId,seed:String(seed),rng:(Number(seed)>>>0)||918271,biome,culture,day:1,time:0,elapsed:0,completedNights:0,cinematicSeenAct:0,postgame:false,result:null,
    initialPreparation:true,ledger:{balance:rational(B.initial_money),entries:{}},nextId:2,sequence:1,structures:[],plants:[],workers:[],people:[],crates:[],spells:[],tasks:[],villages:[{id:'village-1',culture,x:0,z:0,buildings:[]}],suppressed:[],
    pauses:[],hiringPaidDay:null,hiringSelection:{olderMale:0,olderFemale:0,youngMale:0,youngFemale:0},raid:null,nightPlan:null,dayPlan:null,eventPlan:null,
    cooldowns:{shield:0,growth:0,multiply:0,attack:0},tutorial:{step:'intro',seen:[]},messages:[],commandIds:[],events:[]};
}
export const pause=(s,reason)=>{if(!s.pauses.includes(reason))s.pauses.push(reason);};
export const resume=(s,reason)=>{s.pauses=s.pauses.filter(r=>r!==reason);};
export function emit(s,type,detail={}) {
  const wallLoss=type==='StructureRuined'?loseBlessing(s,s.structures.find(p=>p.id===detail.targetId)??{}):null;
  // Occupancy consumers need the committed crop location even if a later state has removed it.
  const crop=['CropPlaced','CropPicked','CropDestroyed'].includes(type)?s.plants.find(p=>p.id===(detail.targetId??detail.cropId)):null;
  const presentation=crop&&Number.isFinite(crop.x)&&Number.isFinite(crop.z)?{...detail.presentation,x:crop.x,z:crop.z}:detail.presentation;
  const event={id:`event-${s.sequence++}`,type,...detail,...(Number.isFinite(s.elapsed)?{simulationTime:s.elapsed}:{}),...(presentation?{presentation}:{})};
  if(s.awakenings?.enabled!==false)recordAwakeningEvent(s,event);
  s.events.push(event);if(s.events.length>200)retainWaveEvidence(s.raid,s.events.shift(),s.events[0]);
  dispatchLocalGameEvent(s,event);
  if(wallLoss){
    emit(s,'BlessingDestroyed',wallLoss);
    notice(s,'Una muralla mágica ha caído. Su protección se ha perdido.',wallLoss.targetId,{category:'awakening-lost',location:wallLoss.presentation});
  }
  if(type==='CropHit'&&event.blessingDestroyed){
    emit(s,'BlessingDestroyed',event.blessingDestroyed);
    notice(s,'Una fuente mágica ha sido destruida. Sus cultivos pierden la influencia.',event.targetId,{category:'awakening-lost',location:event.blessingDestroyed.presentation});
  }else if((type==='CropHit'&&!event.destroyed)||type==='StructureHit'){
    const target=type==='CropHit'?s.plants.find(p=>p.id===event.targetId):s.structures.find(p=>p.id===event.targetId&&p.status==='intact');
    if(target?.blessing&&target.blessing.threatDay!==s.day){
      target.blessing.threatDay=s.day;emit(s,'BlessingThreatened',{targetId:target.id,presentation:{x:target.x,z:target.z}});
      notice(s,target.species?'Una fuente mágica está bajo ataque. ¡Protégela!':'Una muralla mágica está bajo ataque. ¡Protégela!',target.id,{category:'awakening-threat',location:target});
    }
  }
}
export function notice(s,text,target=null,metadata=null) {
  s.messages.push({id:`message-${s.sequence++}`,text,target,
    ...(metadata?.category?{category:metadata.category}:{}),
    ...(metadata?.location?{location:{x:metadata.location.x,z:metadata.location.z}}:{})});
  if(s.messages.length>8)s.messages.shift();
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const profile=w=>PROFILES.find(p=>p.id===w.profile);
const nearest=(list,point)=>[...list].sort((a,b)=>dist(a,point)-dist(b,point)||a.id.localeCompare(b.id))[0];
function enqueueLooseCrates(s) {
  const centers=s.structures.filter(operational);
  for(const crate of activeCrates(s.crates)) {
    if(crate.carrierId)continue;
    const center=nearest(centers,crate);if(center)enqueue(s,center.id,'crate',crate.id);
  }
}
export function commit(s,id,action,operation) {
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return false;
  if(!permission(s,action))throw new Error('Esta acción no está disponible ahora');
  operation();s.commandIds.push(id);return true;
}
export function previewCenter(s,{x,z,yaw=0},nav) {
  const candidates=[],cultures=new Map();let failure=null,buildable=false;
  const living=activeCrops(s.plants);
  const villages=[...s.villages].sort((a,b)=>dist(a,{x,z})-dist(b,{x,z})||a.id.localeCompare(b.id));
  for(const village of villages){
    const culture=village.culture??s.culture;
    if(!cultures.has(culture)){
      const resolved=resolveFluidPlacement(nav,(px,pz)=>[centerFootprint({kind:'center',x:px,z:pz,yaw,culture},s)],x,z,footprint=>living.some(p=>p.alive&&footprintDistance(footprint.footprint,p.x,p.z)<.4)?{valid:false,reason:'Un cultivo ocupa este terreno'}:null);
      const footprint=resolved.shapes[0],candidate={kind:'center',x:resolved.x,z:resolved.z,yaw,culture};
      const check=resolved.checks[0];
      cultures.set(culture,{candidate,footprint,check});
    }
    const {candidate,footprint,check}=cultures.get(culture);
    if(!firstCenterWithinVillage(s,candidate)){failure='Construye el primer centro cerca del poblado';continue;}
    if(!check.valid){failure??=check.reason;continue;}buildable=true;
    const departure=centerServicePoint(candidate,s,.8),entry=village.entry??village;
    const inspect=routes=>{
      // A route snapped out of a new footprint is not a valid departure:
      // workers must still be able to stand at the actual village entry.
      let routeLength;
      if(nav.withCenterPreview){
        if(routes.walkable(entry.x,entry.z,.28,null,true)!==true)return;
        const reach=routes.reachCost?
          (start,end)=>routes.reachCost(start,end):
          (start,end)=>({status:routes.reachable(start,end),cost:null});
        const outbound=reach(entry,departure),inbound=reach(departure,entry);
        if(outbound.status!=='found'||inbound.status!=='found')return;
        // The same native overlay search already traversed the accessible
        // cells. Its cost avoids assigning a center through a long detour
        // merely because that village is closer in a straight line.
        routeLength=Number.isFinite(inbound.cost)?inbound.cost:dist(departure,entry);
      }else{
        const outbound=routes.path(entry,departure,.28,null,true),
          inbound=outbound&&routes.path(departure,entry,.28,null,true);
        if(!inbound)return;
        routeLength=inbound.reduce((length,p,i)=>
          length+dist(p,i?inbound[i-1]:departure),0);
      }
      candidates.push({...candidate,footprint,suppress:check.suppress??[],villageId:village.id,routeLength,valid:true,cost:B.work_center.cost});
    };
    if(nav.withCenterPreview)nav.withCenterPreview(footprint,check.suppress??[],inspect);
    else inspect(nav.forBuildingPlacement?.(footprint,check.suppress??[])??nav);
  }
  candidates.sort((a,b)=>a.routeLength-b.routeLength||a.villageId.localeCompare(b.villageId));
  return candidates[0]??{valid:false,cost:B.work_center.cost,reason:buildable?'El centro no tiene un camino válido al poblado':failure??'El centro no tiene un camino válido al poblado'};
}
export class StructurePlacementError extends Error {}
export function prepareStructurePlacement(s,{kind='center',material='zarzas',gate=false,x,z,yaw=0},nav) {
  if(kind==='wall'&&!permission(s,'wall'))throw new StructurePlacementError('Esta acción no está disponible ahora');
  const draft=kind==='center'?previewCenter(s,{x,z,yaw},nav):null;
  const village=draft?s.villages.find(v=>v.id===draft.villageId):nearest(s.villages,{x,z}),culture=draft?.culture??village?.culture??s.culture;
  if(draft?.valid){x=draft.x;z=draft.z;}
  const candidate={kind,x,z,yaw,culture};
  const check=draft??(nav.wallPlacement?.({...candidate,material,gate})??nav.placement(x,z,.8));
  if(!check.valid){if(kind==='wall')return false;throw new StructurePlacementError(check.reason);}
  if(kind!=='center'&&kind!=='wall')throw new StructurePlacementError('Construcción desconocida');
  const cost=kind==='center'?B.work_center.cost:wallSpec(material).cost;
  const maxHp=structureHealth(kind,material,gate),entity={id:`structure-${s.nextId}`,created:s.sequence,kind,material,gate,x,z,yaw,...(kind==='center'?{culture}:{}),maxHp,hp:maxHp,status:'intact',villageId:village?.id,cost,collapseRemaining:0};
  if(kind==='wall'&&!gate){
    const gatePlan=planNewWallGates(s,[entity],nav,[],()=>false);
    // An edit that seals a playable room must leave a traversable entrance.
    if(gatePlan.unhostedWorker||gatePlan.unhosted&&!gatePlan.length)return false;
    for(const update of gatePlan)Object.assign(entity,update);
  }
  const suppression=entity.autoGate?nav.wallPlacement(entity).suppress??[]:check.suppress??[];
  return {kind,x,z,entity,suppression,cost};
}
export function placeStructure(s,id,options,nav) {
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return false;
  const plan=prepareStructurePlacement(s,options,nav);if(!plan)return false;
  return commitStructurePlacement(s,id,plan,nav);
}
export function commitStructurePlacement(s,id,plan,nav) {
  const {kind,x,z,entity,suppression,cost}=plan;
  return commit(s,id,kind==='center'?'center':'wall',()=>{
    // The authority validates the placement before entering its commit boundary.
    if(entity.id!==`structure-${s.nextId}`||entity.created!==s.sequence)throw new StructurePlacementError('La cotización de la construcción ha caducado');
    ensurePurchaseBudget(s,cost);transact(s.ledger,id,rational(-cost));
    const replaced=kind==='wall'?replaceCoincidentRuins(s,[entity]):[];
    s.nextId++;s.sequence++;s.structures.push(entity);
    s.suppressed.push(...suppression);nav.setState(s);
    for(const ruin of replaced)emit(s,'WallRemoved',{
      targetId:ruin.id,refund:0,replacedBy:entity.id,presentation:{x:ruin.x,z:ruin.z}});
    emit(s,'PlacementCommitted',{commandId:id,kind,targetId:s.structures.at(-1).id,presentation:{x,z}});
    if(kind==='center'){recoverDisplacedWorkers(s);enqueueLooseCrates(s);}
    if(kind==='center'&&s.tutorial.step==='center')s.tutorial.step='plant';
  });
}
export function wallCapacity(s,material){return Math.max(0,Math.floor((numberOf(s.ledger.balance)-HIRING_RESERVE)/wallSpec(material).cost));}
export function coincidentRuins(s,pieces){
  return s.structures.filter(old=>old.kind==='wall'&&old.status==='ruined'&&
    pieces.some(piece=>Math.hypot(old.x-piece.x,old.z-piece.z)<.35&&
      Math.abs(Math.sin((old.yaw??0)-(piece.yaw??0)))<.18));
}
function replaceCoincidentRuins(s,pieces){
  const ruins=coincidentRuins(s,pieces);
  if(!ruins.length)return [];
  const ids=new Set(ruins.map(ruin=>ruin.id));
  const tasks=new Set(s.tasks.filter(task=>ids.has(task.targetId))
    .map(task=>task.id));
  for(const worker of s.workers.filter(item=>tasks.has(item.taskId))){
    releaseTask(s,worker);worker.path=null;worker.status='idle';
    notifyWorkerPlanningChange(s,worker);
  }
  replaceTasks(s,s.tasks.filter(task=>!ids.has(task.targetId)));
  s.structures=s.structures.filter(item=>!ids.has(item.id));
  return ruins;
}
export function affordableWallStroke(s,material,points){
  const maxPieces=wallCapacity(s,material),all=wallStroke(points,s.structures),slots=all.slice(0,maxPieces);
  return {slots,points:maxPieces?(all.length<=maxPieces?points:wallStrokeLine(slots)):[],maxPieces};
}
export function wallRefund(target){
  if(target.kind!=='wall'||target.hp<=0||target.status==='ruined'||target.status==='collapsing')return rational(0);
  // Native automatic gates can have fractional HP after proportional conversion.
  const health=rationalNumber(Math.min(target.hp,target.maxHp)),maximum=rationalNumber(target.maxHp);
  const amount=multiply(rational(target.cost),BigInt(health.n)*BigInt(maximum.d),BigInt(health.d)*BigInt(maximum.n));
  return rational((BigInt(amount.n)+BigInt(amount.d)-1n)/BigInt(amount.d));
}
// A previously valid path remains valid after building a wall when each of its
// physical segments misses the wall's expanded collision bounds. This broad
// phase may request an unnecessary full proof, but never certifies a route
// close to a new barrier. Removed props and opened gates cannot block it.
function routeClearOfNewWalls(start,route,end,walls){
  if(!Array.isArray(route))return false;
  const points=[start,...route,end];
  for(const wall of walls){
    const [minX,minZ,maxX,maxZ]=wallCollisionBounds(wall,.30);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(![a?.x,a?.z,b?.x,b?.z].every(Number.isFinite))return false;
      if(Math.max(a.x,b.x)>=minX&&Math.min(a.x,b.x)<=maxX&&
         Math.max(a.z,b.z)>=minZ&&Math.min(a.z,b.z)<=maxZ)return false;
    }
  }
  return true;
}
function planNewWallGates(s,newPieces,nav,blockedPieces,cropOverlap){
  if(!newPieces.length)return [];
  const living=activeCrops(s.plants);
  const newIds=new Set(newPieces.map(p=>p.created));
  const wallSettings=Object.fromEntries(B.walls.map(w=>[w.id,w.hp]));
  let layout=wallLayout([...s.structures,...newPieces],wallSettings);
  const originals=new Map([...s.structures,...newPieces].map(p=>[p.created,p]));
  const gateMounts=new Map();
  const suppressedForGates=new Set(nav.suppressed);
  for(const piece of newPieces)for(const id of nav.wallPlacement(piece).suppress??[])suppressedForGates.add(id);
  const overlayUnavailable=Symbol('local wall overlay unavailable');
  let localOverlay=null;
  const canHostCandidate=p=>{
    const original=originals.get(p.id);if(!original)return false;
    const candidate={...original,gate:true},check=nav.wallPlacement(candidate);
    if(!check.valid||cropOverlap(candidate))return false;
    if(nav.certifyWallGate){
      const mount=nav.certifyWallGate(candidate,newPieces);
      if(!mount)return false;
      Object.assign(candidate,mount);gateMounts.set(p.id,mount);
    }
    const points=gatePortalPoints(candidate);if(points.length!==2)return false;
    if(nav.wallWorkerReachability){
      const overlay=localOverlay??nav.wallLocalOverlay?.(newPieces,
        [...suppressedForGates,...check.suppress??[]]);
      return overlay?.gateClear(candidate,points)===true;
    }
    if(nav.withWallPreview){
      if(localOverlay){
        if((check.suppress??[]).some(id=>!nav.suppressed.has(id)))throw overlayUnavailable;
        const clear=localOverlay.gateClear(candidate,points);
        if(clear===null)throw overlayUnavailable;
        return clear;
      }
      const local=nav.gateOverlayClear?.(candidate,points,check.suppress??[]);
      if(local!==null&&local!==undefined)return local;
      const proposed=newPieces.map(piece=>piece.created===p.id?candidate:piece);
      return nav.withWallPreview(proposed,[...suppressedForGates,...check.suppress??[]],draft=>
        points.every(point=>draft.walkable(point.x,point.z,.28,null,true))&&
        draft.segmentClear(points[0],points[1],.28,null,true));
    }
    const draft=nav.forBuildingPlacement(candidate);
    draft.obstacles=[...nav.obstacles.filter(o=>o.kind!=='wall'),...layout.pieces.filter(q=>originals.get(q.id)?.status!=='ruined').map(q=>({...originals.get(q.id),gate:q.id===p.id||q.kind==='gate'}))];
    draft.suppressed=new Set([...suppressedForGates,...check.suppress??[]]);
    return points.every(point=>draft.walkable(point.x,point.z,.28,null,true))&&draft.segmentClear(points[0],points[1],.28,null,true);
  };
  const interior=nav.withWallPreview?null:nav.forBuildingPlacement(newPieces[0]??s.structures[0]);
  if(interior){interior.obstacles=[...nav.obstacles.filter(o=>o.kind!=='wall'),...[...s.structures,...newPieces].filter(p=>p.kind==='wall'&&p.status!=='ruined')];interior.suppressed=suppressedForGates;}
  const omitted=blockedPieces.map(piece=>{const h=piece.baseScaleX*2.18/2,dx=Math.cos(piece.yaw)*h,dz=-Math.sin(piece.yaw)*h;return [[piece.x-dx,piece.z-dz],[piece.x+dx,piece.z+dz]];});
  const cropsByCenter=new Map();
  for(const crop of living)if(crop.alive){
    const plants=cropsByCenter.get(crop.centerId)??[];plants.push(crop);cropsByCenter.set(crop.centerId,plants);
  }
  const targets=s.structures.filter(operational).map(center=>{
    const plants=cropsByCenter.get(center.id)??[];
    return plants.length?{x:plants.reduce((sum,q)=>sum+q.x,0)/plants.length,z:plants.reduce((sum,q)=>sum+q.z,0)/plants.length}:centerServicePoint(center,s,.8);
  }),scores=new Map();
  const rank=(p,face)=>{
    if(face.ids.some(id=>id>0&&!newIds.has(id)))return -p.id;
    // Rank plausible doors geometrically; the native read-only overlay below
    // certifies actual worker access before the quote can be purchased.
    if(!scores.has(p.id))scores.set(p.id,Math.min(...targets.flatMap(target=>
      s.villages.map(v=>dist(v.entry??v,p)+dist(p,target)))));
    return scores.get(p.id);
  };
  let unhosted=false,unhostedWorker=false;
  const ensure=isFree=>ensureBoundaryGates(layout,nav,canHostCandidate,isFree,omitted,rank,p=>newIds.has(p.id),face=>{
    unhosted=true;
    const polygon=face.polygon.map(([x,z])=>({x,z}));
    if(s.workers.some(w=>w.status!=='home'&&containsPoint(polygon,w.x,w.z)))unhostedWorker=true;
  });
  if(nav.wallWorkerReachability){
    localOverlay=nav.wallLocalOverlay?.(newPieces,[...suppressedForGates]);
    if(!localOverlay)unhostedWorker=true;
    else{
      try{
        ensure((x,z)=>{
          const clear=localOverlay.walkable(x,z);
          if(clear===null)throw overlayUnavailable;
          return clear;
        });
      }catch(error){
        if(error!==overlayUnavailable)throw error;
        unhostedWorker=true;
      }
      localOverlay=null;
    }
  }else if(nav.withWallPreview){
    localOverlay=nav.wallLocalOverlay?.(newPieces,[...suppressedForGates]);
    let localComplete=false;
    if(localOverlay){
      try{
        ensure((x,z)=>{
          const clear=localOverlay.walkable(x,z);
          if(clear===null)throw overlayUnavailable;
          return clear;
        });
        localComplete=true;
      }catch(error){
        if(error!==overlayUnavailable)throw error;
        // Discard temporary gate choices before the full-preview fallback.
        layout=wallLayout([...s.structures,...newPieces],wallSettings);
        unhosted=false;unhostedWorker=false;
      }
      localOverlay=null;
    }
    if(!localComplete){
      nav.withWallPreview(newPieces,[...suppressedForGates],draft=>
        ensure((x,z)=>draft.walkable(x,z,.28,null,true)));
    }
  }else ensure((x,z)=>interior.walkable(x,z,.28,null,true));
  const converted=layout.pieces.filter(p=>newIds.has(p.id)&&p.autoGate&&!s.structures.some(e=>e.id===p.entityId&&e.autoGate));
  const updates=converted.map(p=>({id:p.entityId,gate:true,autoGate:true,maxHp:p.maxHp,hp:p.hp,...gateMounts.get(p.id)})).filter(update=>{const piece=[...s.structures,...newPieces].find(p=>p.id===update.id),candidate={...piece,...update};return nav.wallPlacement(candidate).valid&&!cropOverlap(candidate);});
  if(nav.wallWorkerReachability){
    // One shared native connectivity query per village and direction replaces
    // the old route-before/route-after loop over every worker and center.
    // A positive answer is a physical certificate; unknown never proves a
    // blocked route or an available escape.
    const witnesses=s.villages.map(village=>({
      entry:village.entry??village,
      centers:s.structures.filter(center=>operational(center)&&
        center.villageId===village.id).map(center=>centerServicePoint(center,s,.8)),
      // A fleeing worker with no route is already in recovery. Treating an
      // inconclusive pre-existing return as an access lost by this proposal
      // can prevent every legal wall purchase, even when the worker is
      // outside the proposed enclosure. Active routes are still protected.
      workers:s.workers.filter(worker=>worker.status!=='home'&&
        worker.villageId===village.id&&
        !(worker.status==='fleeing'&&!worker.path))
    }));
    const obligations=[];
    let unresolvedAccess=false;
    for(const {entry,centers,workers} of witnesses){
      // Legacy/synthetic layouts can place a service center over the village
      // entry itself. No worker route can start or end on that blocked point.
      if(!nav.walkable(entry.x,entry.z,.28,null,true))continue;
      for(const [targets,reverse] of [[centers,false],[workers,true]]){
        if(!targets.length)continue;
        const before=nav.wallWorkerReachability(entry,targets,[],[],reverse);
        if(!before){unresolvedAccess=true;continue;}
        const required=[];
        for(let i=0;i<targets.length;i++){
          if(before[i]==='found')required.push(targets[i]);
          else if(before[i]==='unknown'&&
            nav.walkable(targets[i].x,targets[i].z,.28,null,true))
            unresolvedAccess=true;
        }
        if(required.length)obligations.push({entry,targets:required,reverse});
      }
    }
    const proposed=()=>newPieces.map(piece=>({...piece,...updates.find(u=>u.id===piece.id)}));
    const preservesAccess=()=>!unresolvedAccess&&obligations.every(
      ({entry,targets,reverse})=>{
        const after=nav.wallWorkerReachability(entry,targets,proposed(),
          [...suppressedForGates],reverse);
        return after?.every(value=>value==='found')===true;
      });
    if(!unhostedWorker&&!preservesAccess()){
      let restored=false;
      for(const piece of newPieces){
        if(piece.gate||updates.some(u=>u.id===piece.id))continue;
        const candidate={...piece,gate:true,autoGate:true,
          maxHp:layout.settings.hp[piece.material]*.6,
          hp:piece.hp/piece.maxHp*layout.settings.hp[piece.material]*.6};
        if(!nav.wallPlacement(candidate).valid||cropOverlap(candidate)||
          !canHostCandidate(layout.pieces.find(p=>p.id===piece.created)))continue;
        updates.push({id:piece.id,gate:true,autoGate:true,
          maxHp:candidate.maxHp,hp:candidate.hp});
        if(preservesAccess()){restored=true;break;}
        updates.pop();
      }
      if(!restored)unhostedWorker=true;
    }
  }else if(nav.withWallPreview){
    // A single new module can close a passage against rocks, buildings or a
    // canyon edge without completing a wall-only face. Preserve existing
    // worker/center routes for every paid stroke, including gradual edits.
    const witnesses=[];
    for(const center of s.structures.filter(operational)){
      const village=s.villages.find(v=>v.id===center.villageId);
      if(village)witnesses.push([village.entry??village,centerServicePoint(center,s,.8)]);
    }
    for(const worker of s.workers.filter(w=>w.status!=='home')){
      const village=s.villages.find(v=>v.id===worker.villageId);
      if(village)witnesses.push([worker,village.entry??village]);
    }
    const known=(routes,a,b)=>{
      try{return routes.path(a,b,.28,null,true);}
      catch(error){if(error.name==='SpatialChunkUnavailable')return null;throw error;}
    };
    const reachable=witnesses.map(([a,b])=>({a,b,route:known(nav,a,b)}))
      .filter(({route})=>Array.isArray(route));
    const proposed=()=>newPieces.map(piece=>({...piece,...updates.find(u=>u.id===piece.id)}));
    const preserved=()=>{
      const walls=proposed();
      const affected=reachable.filter(({a,b,route})=>
        !routeClearOfNewWalls(a,route,b,walls));
      if(!affected.length)return true;
      return nav.withWallPreview(walls,[...suppressedForGates],draft=>
        affected.every(({a,b})=>Boolean(known(draft,a,b))),true);
    };
    if(reachable.length&&!preserved()){
      let routesPreserved=false;
      for(const piece of newPieces){
        if(piece.gate||updates.some(u=>u.id===piece.id))continue;
        const candidate={...piece,gate:true,autoGate:true,
          maxHp:layout.settings.hp[piece.material]*.6,
          hp:piece.hp/piece.maxHp*layout.settings.hp[piece.material]*.6};
        if(!nav.wallPlacement(candidate).valid||cropOverlap(candidate)||
          !canHostCandidate(layout.pieces.find(p=>p.id===piece.created)))continue;
        const update={id:piece.id,gate:true,autoGate:true,maxHp:candidate.maxHp,hp:candidate.hp};
        updates.push(update);
        if(preserved()){routesPreserved=true;break;}
        updates.pop();
      }
      // Every failed candidate was rolled back to the already-failed plan.
      // Rechecking that same plan would rebuild its draft and repeat routes.
      if(!routesPreserved)unhostedWorker=true;
    }
  }
  return Object.assign(updates,{unhosted,unhostedWorker});
}
// Geometry/price quote is read-only and may describe a future purchase. Actual
// preview/build still enforce available cash and the native hiring reserve.
export function quoteWallChain(s,material,points,nav,options={}) {
  if(!permission(s,'wall'))throw new Error('Esta acción no está disponible ahora');
  // A multi-arc enclosure is one atomic quote: gate selection must see every
  // proposed module before deciding whether the combined boundary is closed.
  const strokes=Array.isArray(points[0]?.[0])?points:[points];
  const spec=wallSpec(material),strokeSlots=strokes.map(stroke=>
    wallStroke(stroke,s.structures,{...options,maxPieces:Infinity}));
  const sampled=strokeSlots.flat();
  const slots=strokes.length===1?sampled:[];
  if(strokes.length>1)for(const slot of sampled)if(!slots.some(other=>
    Math.hypot(other.x-slot.x,other.z-slot.z)<.35&&
    Math.abs(Math.sin(other.angle-slot.angle))<.18))slots.push(slot);
  const living=activeCrops(s.plants);
  const cropOverlap=piece=>{const c=Math.cos(piece.yaw),sn=Math.sin(piece.yaw),scale=piece.gate?(piece.material==='reforzado'?1.6:['adobe','piedra'].includes(piece.material)?1.4:1):1;return living.some(p=>p.alive&&Math.abs((p.x-piece.x)*c-(p.z-piece.z)*sn)<1.09*(piece.baseScaleX??1)*scale+.4&&Math.abs((p.x-piece.x)*sn+(p.z-piece.z)*c)<.22*scale+.4);};
  const blockedPieces=[],blockedCrops=[];
  const newPieces=slots.map(slot=>({kind:'wall',material,gate:false,baseScaleX:slot.scaleX,x:slot.x,z:slot.z,yaw:-slot.angle,maxHp:spec.hp,hp:spec.hp,status:'intact',cost:spec.cost,collapseRemaining:0,villageId:nearest(s.villages,{x:slot.x,z:slot.z})?.id})).filter(piece=>{if(!nav.wallPlacement(piece).valid){blockedPieces.push(piece);return false;}if(cropOverlap(piece)){blockedCrops.push(piece);return false;}return true;}).slice(0,Math.max(0,Math.floor(options.maxPieces??Infinity)));
  newPieces.forEach((piece,i)=>Object.assign(piece,{id:`structure-${s.nextId+i}`,created:s.sequence+i}));
  const gatePlan=planNewWallGates(s,newPieces,nav,blockedPieces,cropOverlap);
  if(gatePlan.unhostedWorker||gatePlan.unhosted&&!gatePlan.length){
    // Enclosure planning needs an atomic closure. A missing worker gate
    // cannot be repaired by recursively trimming one wall at a time, and
    // the resulting partial quote would be rejected by its physical proof.
    if(options.requireComplete){
      const error=new Error('A complete wall quote would isolate workers');
      error.name='IncompleteWallQuote';throw error;
    }
    // The closing module remains unbuilt; the player can later edit the
    // stroke without trapping a worker in a room that has no usable door.
    return quoteWallChain(s,material,points,nav,{...options,
      _requestedMaxPieces:options._requestedMaxPieces??options.maxPieces??Infinity,
      maxPieces:newPieces.length-1});
  }
  const updates=gatePlan;
  for(const piece of newPieces){const update=updates.find(p=>p.id===piece.id);if(update)Object.assign(piece,update);}
  const checks=[...newPieces,...updates.filter(p=>!newPieces.some(e=>e.id===p.id)).map(p=>({...s.structures.find(e=>e.id===p.id),...p}))],suppressed=new Set();
  for(const piece of checks){
    const check=nav.wallPlacement(piece);
    for(const key of check.suppress??[])suppressed.add(key);
  }
  const cost=spec.cost*newPieces.length;
  const plan={pieces:newPieces,previewPieces:checks,updates,suppressed:[...suppressed],cost,gates:updates.length,
    repairableRuins:coincidentRuins(s,newPieces).map(ruin=>ruin.id),
    expectedSlots:slots,strokeSlots,strokeClosed:strokes.map(stroke=>
      stroke.length>=3&&Math.hypot(stroke[0][0]-stroke.at(-1)[0],
        stroke[0][1]-stroke.at(-1)[1])<1e-6),blockedPieces,blockedCrops};
  preparedWallQuotes.set(plan,{state:s,nav,material,points:JSON.stringify(points),
    smooth:options.smooth??true,snap:options.snap??true,
    maxPieces:options._requestedMaxPieces??options.maxPieces??Infinity,
    sequence:s.sequence,nextId:s.nextId,
    elapsed:s.elapsed,version:nav.version,structureCount:s.structures.length,
    plantCount:s.plants.length,workerCount:s.workers.length,
    quote:structuredClone(plan)});
  return plan;
}
export function previewWallChain(s,material,points,nav,options={}) {
  const plan=quoteWallChain(s,material,points,nav,options);
  if(compare(s.ledger.balance,rational(plan.cost))<0)throw new Error('No hay monedas suficientes para todo el trazado');
  return plan;
}
export function buildWallChain(s,id,material,points,nav,options={}) {
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return false;
  const prepared=preparedWallQuotes.get(options.preparedPlan);
  let plan;
  if(options.preparedPlan){
    if(!prepared||!Number.isFinite(nav.version)||prepared.state!==s||prepared.nav!==nav||
      prepared.material!==material||prepared.points!==JSON.stringify(points)||
      prepared.smooth!==(options.smooth??true)||
      prepared.snap!==(options.snap??true)||
      prepared.maxPieces!==(options.maxPieces??Infinity)||
      prepared.sequence!==s.sequence||prepared.nextId!==s.nextId||
      prepared.elapsed!==s.elapsed||prepared.version!==nav.version||
      prepared.structureCount!==s.structures.length||
      prepared.plantCount!==s.plants.length||
      prepared.workerCount!==s.workers.length)
      throw Error('La cotización de la muralla ha caducado');
    plan=prepared.quote;
    if(compare(s.ledger.balance,rational(plan.cost))<0)
      throw Error('No hay monedas suficientes para todo el trazado');
    preparedWallQuotes.delete(options.preparedPlan);
  }else plan=previewWallChain(s,material,points,nav,options);
  const newPieces=plan.pieces;
  if(!newPieces.length)return false;
  return commit(s,id,'wall',()=>{
    ensurePurchaseBudget(s,plan.cost);transact(s.ledger,id,rational(-plan.cost));
    const replaced=replaceCoincidentRuins(s,newPieces);
    for(const update of plan.updates){const existing=s.structures.find(e=>e.id===update.id);if(existing)Object.assign(existing,update);}
    s.structures.push(...newPieces);s.nextId+=newPieces.length;s.sequence+=newPieces.length;s.suppressed.push(...plan.suppressed.filter(key=>!s.suppressed.includes(key)));nav.setState(s);
    for(const ruin of replaced)emit(s,'WallRemoved',{
      targetId:ruin.id,refund:0,replacedBy:newPieces.find(piece=>
        Math.hypot(ruin.x-piece.x,ruin.z-piece.z)<.35)?.id,presentation:{x:ruin.x,z:ruin.z}});
    emit(s,'WallChainBuilt',{commandId:id,material,count:newPieces.length,gates:plan.gates,targetId:newPieces[0].id,presentation:{x:newPieces[0].x,z:newPieces[0].z,points:newPieces.map(({x,z})=>({x,z})),targetIds:newPieces.map(piece=>piece.id)}});
  });
}
export function removeWall(s,id,targetId,nav) {
  return commit(s,id,'wall',()=>{
    const target=s.structures.find(e=>e.id===targetId&&e.kind==='wall');if(!target)throw new Error('No existe esa defensa');
    const tasks=new Set(s.tasks.filter(t=>t.targetId===targetId).map(t=>t.id));
    for(const worker of s.workers.filter(w=>tasks.has(w.taskId))){releaseTask(s,worker);worker.path=null;worker.status='idle';notifyWorkerPlanningChange(s,worker);}
    replaceTasks(s,s.tasks.filter(t=>t.targetId!==targetId));s.structures=s.structures.filter(e=>e.id!==targetId);nav.setState(s);
    const refund=wallRefund(target);transact(s.ledger,id,refund);
    const blessingLoss=loseBlessing(s,target,{removed:true});
    if(blessingLoss){emit(s,'BlessingRemoved',blessingLoss);notice(s,'Has retirado una muralla mágica. Su Despertar se ha perdido.',targetId,{category:'awakening-lost',location:blessingLoss.presentation});}
    // Removal opens the graph: never call ensureAutomaticGates here or on reload.
    emit(s,'WallRemoved',{targetId,refund:numberOf(refund),presentation:{x:target.x,z:target.z}});
  });
}
export class PlantPlacementError extends Error {}
export function validatePlant(s,x,z,nav) {
  const check=nav.placement(x,z,.4);
  if(!check.valid)throw new PlantPlacementError(check.reason);
  if(activeCrops(s.plants).some(p=>p.alive&&dist(p,{x,z})<1.1))throw new PlantPlacementError('Necesitas separar las plantas');
  const center=nearest(s.structures.filter(operational),{x,z});
  return {check,center};
}
export function validatePlantPurchase(s,species){ensurePurchaseBudget(s,cropSpec(species).plant_cost);}
export function projectNewPlant(s,species,x,z,centerId){
  const crop=createPlant('plant-'+s.nextId,species,x,z,centerId);
  if(spellAt(s,'multiply',crop))crop.multiplyHarvest=true;
  return crop;
}
export function plant(s,id,species,x,z,nav) {
  const {check,center}=validatePlant(s,x,z,nav);
  return commit(s,id,'plant',()=>{
    validatePlantPurchase(s,species);transact(s.ledger,id,rational(-cropSpec(species).plant_cost));
    const p=projectNewPlant(s,species,x,z,center.id);s.nextId++;
    s.plants.push(p);enqueue(s,center.id,'initial',p.id);
    const removedProps=check.suppress??[];s.suppressed.push(...removedProps);
    if(nav.syncCropPlacement)nav.syncCropPlacement(s,removedProps);else nav.setState(s);
    emit(s,'CropPlaced',{commandId:id,targetId:p.id});
    if(s.tutorial.step==='plant')s.tutorial.step='hire';
  });
}
export function validateHarvest(s,plantId) {
  const living=activeCrops(s.plants),p=living.find(p=>p.id===plantId&&isMature(p));if(!p)throw new Error('Este cultivo todavía no está maduro');
  return {living,plant:p};
}
export function harvest(s,id,plantId) {
  const {living,plant:p}=validateHarvest(s,plantId);
  return commit(s,id,'harvest',()=>{
    const group=contiguousGroup(living,p).filter(isMature);
    group.sort((a,b)=>{
      const ca=s.structures.find(c=>c.id===a.centerId),cb=s.structures.find(c=>c.id===b.centerId);
      return (ca?dist(a,ca):Infinity)-(cb?dist(b,cb):Infinity)||a.id.localeCompare(b.id);
    });
    for(const target of group){target.harvestRequested=true;enqueue(s,target.centerId,'harvest',target.id);}
    emit(s,'HarvestRequested',{targetId:p.id,count:group.length});
  });
}
export function bless(s,id,targetId){
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return false;
  return commit(s,id,'awakening',()=>{
    const draft=previewBlessing(s,targetId);
    if(!draft.valid)throw Error(draft.reason);
    const a=awakeningState(s);
    if(a.enabled===false||a.progress<AWAKENINGS.maximum)throw Error('El Despertar todavía está recargando.');
    const target=blessingTarget(s,targetId),wound=target.species?cropImpactDamage(target)/CROP_HIT_POINTS:0;
    const blessing={version:1,ordinal:a.total+1,day:s.day,at:s.elapsed};
    // Validate every fallible domain condition before consuming the charge.
    target.blessing=blessing;
    if(target.species){
      target.harvestRequested=false;target.multiplyHarvest=false;delete target.multiplyPower;
      target.attackHitPoints=AWAKENINGS.plantHitPoints;
      target.attackHits=wound*AWAKENINGS.plantHitPoints;
      for(const worker of s.workers.filter(w=>s.tasks.some(t=>t.targetId===targetId&&t.id===w.taskId))){
        releaseTask(s,worker);worker.path=null;worker.status='idle';notifyWorkerPlanningChange(s,worker);
      }
      replaceTasks(s,s.tasks.filter(t=>t.targetId!==targetId));
      for(const spell of s.spells.filter(a=>a.targetPlantId===targetId))emit(s,'AgriculturalSpellEnded',{
        spellId:spell.id,kind:spell.kind,targetPlantId:targetId,growthSecondsAdded:spell.growthSecondsAdded??0,remainingSeconds:Math.max(0,spell.remaining)});
      s.spells=s.spells.filter(a=>a.targetPlantId!==targetId);
    }
    a.total++;a.progress=0;invalidateBlessingInfluence(s);
    emit(s,'BlessingApplied',{commandId:id,targetId,kind:target.species?'plant':target.kind,blessing,
      presentation:{x:target.x,z:target.z,elapsed:s.elapsed,source:blessingPresentationSource(target)}});
    notice(s,target.species?'La planta ha despertado: es una fuente permanente de fertilidad.':'La muralla ha despertado: protege esta sección y sus conexiones.',targetId,{category:'awakening-applied',location:target});
  });
}
function addHiredWorker(s,profileId,centerId,usedPeople){
  const center=s.structures.find(c=>c.id===centerId),village=s.villages.find(v=>v.id===center?.villageId)??s.villages[0];
  let person=s.people.find(p=>p.profile===profileId&&!usedPeople.has(p.id));
  if(!person){person={id:`person-${s.nextId++}`,profile:profileId,recoveryUntil:0};s.people.push(person);}usedPeople.add(person.id);
  const entry=village.entry??village;
  // Own the newborn's presentation defaults before its first planning notice.
  // Restored and already admitted workers keep their own heading and phases.
  s.workers.push({id:`worker-${s.nextId++}`,personId:person.id,profile:profileId,contractDay:s.day,centerId:centerId??null,villageId:village.id,x:entry.x,z:entry.z,heading:0,runPhase:0,walkPhase:0,carryPhase:0,status:center?'arriving':'waiting',taskId:null,crateId:null,path:null,hits:0,incapacitated:false,recovering:s.day<=person.recoveryUntil,runRemaining:dailyRunMetres(),actionRemaining:0});
  notifyWorkerPlanningChange(s,s.workers.at(-1));
}
export function validateHireAdditional(s,id,selection,centerId){
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return {skip:true};
  if(s.result||s.raid||s.hiringPaidDay!==s.day||s.time>=300||s.pauses.some(p=>!['menu','tutorial-action'].includes(p)))throw new Error('La contratación adicional no está disponible ahora');
  if(!s.structures.some(c=>c.id===centerId&&operational(c)))throw new Error('El centro de trabajo no está disponible');
  const cost=hiringCost(selection,{time:s.time}),total=Object.values(selection).reduce((n,c)=>n+c,0);
  if(!total)return {skip:true};
  if(compare(s.ledger.balance,rational(cost))<0)throw new Error('Fondos insuficientes');
  return {cost,total};
}
export function hireAdditional(s,id,selection,centerId){
  const checked=validateHireAdditional(s,id,selection,centerId);if(checked.skip)return false;const {cost,total}=checked;
  transact(s.ledger,id,rational(-cost));
  const usedPeople=new Set(s.workers.map(w=>w.personId));
  for(const p of PROFILES)for(let i=0;i<(selection[p.id]??0);i++)addHiredWorker(s,p.id,centerId,usedPeople);
  for(const p of PROFILES)s.hiringSelection[p.id]=(s.hiringSelection[p.id]??0)+(selection[p.id]??0);
  s.commandIds.push(id);emit(s,'HiringConfirmed',{count:total,additional:true,centerId,cost});return true;
}
export function validateHire(s,id,selection){
  if(s.hiringPaidDay===s.day)return {skip:true};
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return {skip:true};
  if(!s.pauses.includes('hiring'))throw new Error('La contratación no está abierta');
  const cost=hiringCost(selection);if(compare(s.ledger.balance,rational(cost))<0)throw new Error('Fondos insuficientes');return {cost};
}
export function hire(s,id,selection) {
  const checked=validateHire(s,id,selection);if(checked.skip)return false;const {cost}=checked;transact(s.ledger,id,rational(-cost));
  const living=activeCrops(s.plants);
  const centers=s.structures.filter(operational).map(c=>({...c,plants:living.filter(p=>p.alive&&!p.blessing&&p.centerId===c.id).length}));
  const total=Object.values(selection).reduce((a,b)=>a+b,0),quotas=allocateWorkers(centers,total),assigned=distributeProfiles(quotas,selection);
  for(const w of s.workers)w.contractDay??=s.hiringPaidDay??s.day-1;
  const previousWorkers=s.workers;
  s.workers=s.workers.filter(w=>contractExpired(w,s)&&w.status!=='home');
  notifyWorkerPlanningRoster(s,previousWorkers,s.workers);
  for(const worker of s.workers)notifyWorkerPlanningChange(s,worker);
  const usedPeople=new Set(s.workers.map(w=>w.personId));
  const add=(profileId,centerId)=>{
    addHiredWorker(s,profileId,centerId,usedPeople);
  };
  for(const [centerId,profiles] of Object.entries(assigned))for(const p of profiles)add(p,centerId);
  if(!centers.length)for(const p of PROFILES)for(let i=0;i<(selection[p.id]??0);i++)add(p.id,null);
  s.commandIds.push(id);s.hiringSelection={...selection};s.hiringPaidDay=s.day;s.initialPreparation=false;resume(s,'hiring');rebuildTasks(s);planDay(s);
  if(s.tutorial.step==='hire')s.tutorial.step='observe';emit(s,'HiringConfirmed',{count:total,cost});
}
export function openInitialHiring(s) {if(s.structures.some(operational)&&activeCrops(s.plants).some(p=>p.alive)&&s.hiringPaidDay!==s.day)pause(s,'hiring');}
function queueMatureHarvest(s,p,queue) {
  if(!isMature(p))return;
  if(!p.harvestRequested){p.harvestRequested=true;emit(s,'HarvestRequested',{targetId:p.id,count:1,automatic:true});}
  if(!s.raid&&s.structures.some(c=>c.id===p.centerId&&operational(c))){if(queue)queue(p.centerId,'harvest',p.id);else enqueue(s,p.centerId,'harvest',p.id);}
}
export function rebuildTasks(s) {
  const committed=new Set(s.workers.filter(w=>contractExpired(w,s)&&w.status==='acting').map(w=>w.taskId));
  replaceTasks(s,s.tasks.filter(t=>committed.has(t.id)));
  for(const w of s.workers){
    cancelIdle(w);
    if(committed.has(w.taskId)&&s.tasks.some(t=>t.id===w.taskId&&t.workerId===w.id))continue;
    const previousTask=w.taskId,previousStatus=w.status;
    w.taskId=null;w.taskApproach=null;if(['walking','acting'].includes(w.status))w.status='idle';
    if(previousTask!==w.taskId||previousStatus!==w.status)notifyWorkerPlanningChange(s,w);
  }
  for(const p of activeCrops(s.plants)) {
    if(!p.alive||p.blessing)continue;
    if(!s.structures.some(c=>c.id===p.centerId&&operational(c)))continue;
    if(p.water[0].status==='due')enqueue(s,p.centerId,'initial',p.id);
    else if(p.water.some(w=>w.status==='due'))enqueue(s,p.centerId,'water',p.id);
    queueMatureHarvest(s,p);
  }
  enqueueLooseCrates(s);
}
// Destruction is the only intraday reassignment exception. Quotas describe
// vacancies; workers of surviving centers keep their existing assignments.
export function recoverDisplacedWorkers(s) {
  if(s.raid)return;
  const living=activeCrops(s.plants);
  const available=w=>!w.incapacitated&&!contractExpired(w,s)&&s.time<profile(w).end;
  for(const w of s.workers){
    const lost=w.centerId&&!s.structures.some(c=>c.id===w.centerId&&operational(c));
    if(lost&&available(w))w.displacedDay??=s.day;
  }
  for(const village of s.villages){
    const centers=s.structures.filter(c=>operational(c)&&c.villageId===village.id)
      .map(c=>({...c,plants:living.filter(p=>p.alive&&!p.blessing&&p.centerId===c.id).length}));
    const pool=s.workers.filter(w=>w.villageId===village.id&&available(w)&&
      (w.displacedDay===s.day||!w.centerId&&w.status==='waiting'));
    if(!pool.length||!centers.length)continue;
    const staff=s.workers.filter(w=>w.villageId===village.id&&available(w)&&!pool.includes(w)&&centers.some(c=>c.id===w.centerId));
    const quotas=allocateWorkers(centers,staff.length+pool.length);
    const counts=Object.fromEntries(centers.map(c=>[c.id,staff.filter(w=>w.centerId===c.id).length]));
    for(const w of pool){
      const destination=[...centers].filter(c=>counts[c.id]<quotas[c.id])
        .sort((a,b)=>(quotas[b.id]-counts[b.id])-(quotas[a.id]-counts[a.id])||a.created-b.created||a.id.localeCompare(b.id))[0];
      if(!destination)continue;
      cancelIdle(w);releaseTask(s,w);w.centerId=destination.id;w.status='arriving';w.raidReturn=true;w.path=null;
      notifyWorkerPlanningChange(s,w);
      delete w.displacedDay;counts[destination.id]++;
      emit(s,'WorkerReassigned',{targetId:w.id,centerId:destination.id});
    }
  }
}
export function repairCost(target) {
  if(target.status==='ruined')return rational(target.cost);
  const maximum=rationalNumber(target.maxHp),damage=add(maximum,negate(rationalNumber(target.hp)));
  return multiply(rational(target.cost),BigInt(damage.n)*BigInt(maximum.d),BigInt(damage.d)*BigInt(maximum.n));
}
export function dropCarriedCrate(s,worker){
  const crate=activeCrates(s.crates).find(c=>c.id===worker.crateId);
  worker.crateId=null;
  if(!crate)return;
  crate.carrierId=null;crate.x=worker.x;crate.z=worker.z;emit(s,'CrateDropped',{targetId:crate.id,presentation:{x:crate.x,z:crate.z}});
  if(!s.raid){const center=nearest(s.structures.filter(operational),crate);if(center)enqueue(s,center.id,'crate',crate.id);}
}
export function validateRepair(s,targetId) {
  const target=s.structures.find(c=>c.id===targetId);if(!target||target.hp===target.maxHp)throw new Error('No necesita reparación');
  if(compare(s.ledger.balance,repairCost(target))<0)throw new Error('Fondos insuficientes');
  ensurePurchaseBudget(s,repairCost(target));
  return target;
}
export function requestRepair(s,id,targetId) {
  const target=validateRepair(s,targetId);
  return commit(s,id,'repair',()=>{
    const center=nearest(s.structures.filter(operational),target);enqueue(s,center.id,'repair',targetId);emit(s,'RepairRequested',{targetId});
  });
}
export const spellRadius=id=>({shield:1.95,growth:.65,multiply:.65,attack:.8})[id]; // Agricultural radius is visual only; gameplay uses the plant identity.
const agriculturalSpellIndex=new WeakMap();
export function spellAt(s,id,p) {
  if(!s.spells.length)return undefined;
  let index=agriculturalSpellIndex.get(s);
  if(!index||index.source!==s.spells||index.length!==s.spells.length){
    index={source:s.spells,length:s.spells.length,targets:new Map(),areas:[]};
    for(const a of s.spells)if(a.targetPlantId!==undefined){
      if(!index.targets.has(a.kind))index.targets.set(a.kind,new Map());
      index.targets.get(a.kind).set(a.targetPlantId,a);
    }else index.areas.push(a);
    agriculturalSpellIndex.set(s,index);
  }
  const a=index.targets.get(id)?.get(p.id);
  return a?.remaining>0?a:index.areas.find(a=>a.kind===id&&a.remaining>0&&dist(a,p)<=a.radius);
}
function markMultiplyTargets(s,area){
  for(const p of activeCrops(s.plants))if(p.alive&&!p.blessing&&(area.targetPlantId!==undefined?p.id===area.targetPlantId:dist(area,p)<=area.radius))p.multiplyHarvest=true;
  area.exposureApplied=true;
}
export function previewSpell(s,kind,x,z,nav,targetPlantId) {
  const draft={kind,x,z,radius:spellRadius(kind),valid:false,reason:null};
  try {
    validateSpell(s,kind,x,z,nav,targetPlantId);draft.valid=true;
  } catch(error) {draft.reason=error.message;}
  return draft;
}
function agriculturalTarget(s,kind,x,z,targetPlantId){
  if(kind==='shield'||kind==='attack')return null;
  const p=activeCrops(s.plants).find(p=>p.alive&&(targetPlantId!==undefined?p.id===targetPlantId:p.x===x&&p.z===z));
  if(!p||p.x!==x||p.z!==z)throw new Error('Selecciona una planta para aplicar esta magia');
  if(p.blessing)throw new Error('Esta planta ya es una fuente mágica permanente');
  if(kind==='growth'&&isMature(p))throw new Error('Esta planta ya está madura');
  return p;
}
function validateSpell(s,kind,x,z,nav,targetPlantId) {
  const spec=B.spells.find(p=>p.id===kind);if(!spec)throw new Error('Magia desconocida');
  if(!spellUnlocked(s,kind))throw new Error('El Espíritu todavía no ha revelado esta magia');
  if(kind==='shield'&&s.cooldowns.shield>0)throw new Error('La magia está recargando');
  if(kind==='attack'&&attackGestureActive(s))throw new Error('El guardián está terminando el ataque');
  if(!Number.isFinite(x)||!Number.isFinite(z))throw new Error('Ubicación mágica inválida');
  const radius=spellRadius(kind);
  if(kind==='attack'){const animal=attackTarget(s,targetPlantId)??(targetPlantId==null?s.raid?.animals.find(a=>attackTargetAvailable(s,a)&&Math.hypot(a.x-x,a.z-z)<=a.radius):null);if(!animal)throw new Error('Selecciona una bestia activa que esté de pie');if(!permission(s,kind))throw new Error('Esta acción no está disponible ahora');return {spec,plant:null,animal};}
  const target=agriculturalTarget(s,kind,x,z,targetPlantId);
  if(s.spells.some(a=>a.remaining>0&&(target?
    a.targetPlantId!==undefined?a.targetPlantId===target.id||dist(a,target)<1e-6:dist(a,target)<=a.radius:
    a.targetPlantId!==undefined?dist(a,{x,z})<=radius:dist(a,{x,z})<a.radius+radius)))throw new Error('Las áreas mágicas no pueden solaparse');
  if(kind==='shield'&&s.raid?.animals.some(a=>a.status!=='gone'&&dist(a,{x,z})<radius+a.radius))throw new Error('El Escudo solapa un animal');
  if(!permission(s,kind))throw new Error('Esta acción no está disponible ahora');
  return {spec};
}
export function cast(s,id,kind,x,z,nav,selection) {
  const {targetId:targetPlantId,origin:requestedOrigin=null,contact=null}=typeof selection==='object'&&selection!==null?selection:{targetId:selection};
  let origin=requestedOrigin;
  if(s.commandIds.includes(id)||Object.hasOwn(s.ledger.entries,id))return false;
  const {spec,animal}=validateSpell(s,kind,x,z,nav,targetPlantId),radius=spellRadius(kind);
  const target=agriculturalTarget(s,kind,x,z,targetPlantId);
  if(typeof origin==='function'){try{origin=origin();}catch{origin=null;}}
  for(const p of [origin,contact])if(p&&![p.x,p.y,p.z].every(Number.isFinite))throw new Error('Impacto mágico inválido');
  return commit(s,id,kind,()=>{
    if(kind==='attack'){s.cooldowns.attack=0;s.guardianAttackStartedAt=s.elapsed;const impact=applyGuardianAttack(s,animal,{nav,origin,ground:nav.field?.surface?.(animal.x,animal.z)??0,contact:contact??{x:animal.x,y:(nav.field?.surface?.(animal.x,animal.z)??0)+animal.radius,z:animal.z}});emit(s,'SpellActivated',{commandId:id,kind,x:animal.x,z:animal.z,targetId:animal.id,presentation:{elapsed:s.elapsed,cueAt:s.elapsed+GUARDIAN_ATTACK_TIMING.release,origin:impact.origin,contact:impact.point}});return;}
    const area={id:`spell-${s.nextId++}`,kind,x,z,radius,remaining:spec.duration_seconds};
    if(target)area.targetPlantId=target.id;
    if(target){area.power=commitAgriculturalPower(s,target,kind,cropSpec(target.species).base_harvest_value);if(kind==='multiply'){target.multiplyHarvest=true;area.exposureApplied=true;}}
    s.spells.push(area);s.cooldowns[kind]=kind==='shield'?spec.cooldown_seconds:0;
    if(kind==='shield')nav.setState(s);
    emit(s,'SpellActivated',{commandId:id,spellId:area.id,simulationDay:s.day,kind,x,z,targetPlantId:target?.id,benefited:area.power?.benefited??false,power:area.power??null,duration:spec.duration_seconds,targetId:target?.id??null,presentation:{elapsed:s.elapsed,origin,contact:contact??{x,y:nav.field?.surface?.(x,z)??0,z}}});
  });
}
function retainRouteAfterWallChange(w,destination,nav){
  const stamp=activeRouteStamps.get(w);
  if(w.path&&w.pathVersion===nav.version&&nav.routeStamp&&
    nav.ownsRoute?.(w.path)===true&&
    (stamp?.path!==w.path||stamp?.nav!==nav||stamp?.version!==nav.version))
    activeRouteStamps.set(w,{path:w.path,nav,version:nav.version,
      spatial:nav.routeStamp()});
  if(w.path&&w.pathVersion!==nav.version&&!w.wallEscape&&
    w.destinationId===destination.id&&stamp?.path===w.path&&
    stamp.nav===nav&&stamp.version===w.pathVersion&&
    nav.routeUnaffectedByWalls?.(stamp.spatial,[w,...w.path],w.radius??.28)){
    w.pathVersion=nav.version;
    activeRouteStamps.set(w,{path:w.path,nav,version:nav.version,
      spatial:nav.routeStamp()});
  }
}
export function walkTo(s,w,destination,dt,nav,{speed=L.walkMetresPerSecond,ignore=null,worker=true,motion=null,expandRoute=false,routeVia=null,externallyPlanned=false}={}) {
  const previous={x:w.x,z:w.z};
  if(worker)w.running=false;
  if(w.exitRouteRecovery&&
    (w.exitRouteRecovery.destinationId!==destination.id||w.exitRouteRecovery.version!==nav.version))
    delete w.exitRouteRecovery;
  const abandonExhaustedExit=()=>{
    const exhausted=w.exitConnectorSearch?.exhausted===true,
      timedOut=w.exitRouteRecovery&&s.elapsed-w.exitRouteRecovery.startedAt>=
        (w.exitRouteRecovery.reason==='no-exit-progress'?300:1500);
    if(worker||!expandRoute||w.status!=='retreating'||
      (!exhausted&&!timedOut)||animalNativeExitBridgePending(w,destination,nav))return false;
    emit(s,'AnimalRetreatExitAbandoned',{actorId:w.id,x:w.x,z:w.z,elapsed:s.elapsed,
      reason:exhausted?'bounded-search-exhausted':'recovery-timeout',
      hitsRemaining:w.hitsRemaining??0,
      seconds:s.elapsed-(w.exitRouteRecovery?.startedAt??s.elapsed)});
    delete w.exitConnectorSearch;delete w.exitRouteRecovery;w.path=null;
    return true;
  };
  const recoverExitRoute=reason=>{
    // Keep one recovery episode across connector attempts. A newly proposed
    // route can fail at the same static edge on the next tick; resetting the
    // deadline there would allow an exhausted raid to run indefinitely.
    if(w.exitRouteRecovery?.destinationId===destination.id&&
      w.exitRouteRecovery.version===nav.version)return;
    w.exitRouteRecovery={destinationId:destination.id,version:nav.version,
      startedAt:s.elapsed,x:w.x,z:w.z,reason};
    emit(s,'AnimalExitRouteRecovery',{actorId:w.id,x:w.x,z:w.z,
      exitId:destination.id,reason});
  };
  if(w.exitRouteRecovery&&!w.path&&abandonExhaustedExit())return true;
  if(w.mobileRecoveryDestinationId!==destination.id||
    w.mobileRecoveryVersion!==nav.version){
    w.mobileRecoveryDestinationId=destination.id;
    w.mobileRecoveryVersion=nav.version;
    w.mobileRecoveryAttempts=0;
    w.mobileProgressDistance=dist(w,destination);
    w.mobileProgressAt=s.elapsed;
    delete w.retreatStaticRouteFailure;
  }
  if(!Number.isFinite(w.mobileProgressDistance)||!Number.isFinite(w.mobileProgressAt)){
    w.mobileProgressDistance=dist(w,destination);
    w.mobileProgressAt=s.elapsed;
  }
  retainRouteAfterWallChange(w,destination,nav);
  if(w.wallEscape&&w.pathVersion!==nav.version)delete w.wallEscape;
  // An intention-owned route is reconsidered only at a confirmed navigation
  // event boundary. Movement must not silently invoke the legacy planner.
  if(externallyPlanned&&(!w.path||w.destinationId!==destination.id||
    w.pathVersion!==nav.version))return false;
  if(!w.path||w.destinationId!==destination.id||w.pathVersion!==nav.version) {
    const epoch=routeEpoch(nav,w,destination,worker);
    const wait=routePlanWaits.get(w);
    const pendingSearch=!!w.exitRouteRecovery||!!w.exitConnectorSearch&&!w.exitConnectorSearch.exhausted||
      !worker&&expandRoute&&animalNativeExitBridgePending(w,destination,nav)||
      worker&&(workerReturnRoutePending(nav,w)||workerFractionalConnectorPending(nav,w));
    if(!nav.forcePlanningPoll&&!pendingSearch&&!w.path&&wait?.epoch===epoch&&s.elapsed<wait.retryAt){
      nav.planningObserver?.({kind:'routeDeferred',actorId:w.id,elapsed:s.elapsed,destinationId:destination.id});
      return abandonExhaustedExit();
    }
    if(w.exitRouteRecovery){
      nav.planningObserver?.({kind:'routeRecoveryStep',actorId:w.id,
        elapsed:s.elapsed,destinationId:destination.id});
      // A prior connector may have failed at a fractional landing even when
      // the current position has a valid route around it. Retry the native
      // planner once per recovery episode, then use the bounded physical
      // connector if that route is unavailable or rejected again.
      if(!w.exitRouteRecovery.normalRetryDone){
        w.path=nav.path?.(w,destination,w.radius??.28,ignore,worker)??null;
        w.exitRouteRecovery.normalRetryDone=true;
      }
      if(!w.path)w.path=animalExitConnector(w,destination,nav);
      if(!w.path)return abandonExhaustedExit();
    }else{
      nav.planningObserver?.({kind:worker&&pendingSearch?'routeRecoveryStep':'routeRefresh',
        actorId:w.id,elapsed:s.elapsed,destinationId:destination.id});
      if(!worker&&expandRoute&&w.status==='retreating'&&
        nav.walkable?.(destination.x,destination.z,w.radius??.28,ignore,false)&&
        nav.segmentClear?.(w,destination,w.radius??.28,ignore,false)){
        // The confirmed straight exit is already a complete route. A grid
        // waypoint can be less usable than this continuous swept segment.
        w.path=[{x:destination.x,z:destination.z}];
      }else w.path=worker&&nav.workerPath?nav.workerPath(w,destination,w.radius??.28,ignore):nav.path(w,destination,w.radius??.28,ignore,worker);
    }
    w.destinationId=destination.id;
    // The local search corridor is not a physical enclosure. Exhausted animals
    // can need a wider detour to reach the same exit they entered through.
    if(!w.path&&expandRoute)for(const margin of [32,64]){w.path=nav.path(w,destination,w.radius??.28,ignore,worker,margin);if(w.path)break;}
    // A fractional exit can connect through the validated entry corridor even
    // when none of its adjacent grid cells connect to the farm component.
    if(!w.path&&routeVia&&nav.segmentClear?.(routeVia,destination,w.radius??.28,ignore,worker)){
      for(const margin of [16,32,64]){w.path=nav.path(w,routeVia,w.radius??.28,ignore,worker,margin);if(w.path)break;}
      if(w.path)w.path.push({x:destination.x,z:destination.z});
    }
    if(!w.path&&expandRoute&&!worker){
      w.path=nav.propOverlapExitPath?.(w,destination,w.radius??.28,ignore,worker)??null;
      if(!w.path)w.path=animalExitConnector(w,destination,nav);
      if(!w.path)w.path=animalSlopeRecoveryPath(nav,w,destination,w.radius??.28);
      if(!w.path){
        const recovery=animalWallOverlapRecovery(nav,w,destination,w.radius??.28);
        if(recovery){w.path=recovery.path;w.wallEscape={exit:recovery.exit,
          wallIds:recovery.wallIds};
          emit(s,'AnimalWallOverlapRecovery',{actorId:w.id,x:w.x,z:w.z,
            wallIds:recovery.wallIds});}
      }
    }
    if(!w.path&&worker&&!ignore&&['fleeing','returning','incapacitated'].includes(w.status)){
      w.path=workerWallOverlapRecoveryPath(nav,w,destination,w.radius??.28);
      if(!w.path)w.path=workerSlopeRecoveryPath(nav,w,destination,w.radius??.28);
      if(!w.path)w.path=workerFractionalConnector(nav,w,destination,w.radius??.28);
      if(!w.path)w.path=workerReturnRoute(nav,w,destination,w.radius??.28);
    }
    w.pathVersion=nav.version;
    if(w.path&&nav.routeStamp)activeRouteStamps.set(w,
      {path:w.path,nav,version:nav.version,spatial:nav.routeStamp()});
    else activeRouteStamps.delete(w);
    if(!w.path){routePlanWaits.set(w,{epoch,retryAt:s.elapsed+ROUTE_RETRY_SECONDS});return abandonExhaustedExit();}
  }
  if(worker&&waitForGate(w,s.structures))return false;
  if(!worker&&w.wallEscape){
    const {exit,wallIds}=w.wallEscape,remaining=dist(w,exit);
    if(remaining>1e-8){
      const metres=movePath(w,Math.min(speed*dt,remaining),
        (a,b)=>nav.wallOverlapMotionClear(a,b,w.radius??.28,wallIds,false),pathMotionClock(w,s.elapsed-dt,s.elapsed,speed));
      w.motionPhase=(w.motionPhase??0)+metres/speed;
      if(metres>1e-8){w.heading=Math.atan2(w.x-previous.x,w.z-previous.z);
        w.dynamicStallSeconds=0;}
    }
    if(dist(w,exit)<=1e-7){delete w.wallEscape;
      if(w.path?.length&&dist(w,w.path[0])<=1e-7)w.path.shift();}
    return w.path?.length===0;
  }
  // The ordinary local avoidance remains first. Only after stationary time
  // or prolonged movement without destination progress, and only when a short
  // static step is valid but occupied by another moving body, temporarily
  // ignore mobile collisions. Static terrain,
  // barriers and the live gate leaf remain authoritative throughout.
  const next=w.path[0],distanceToNext=next?dist(w,next):0;
  if(!worker&&expandRoute&&next&&s.elapsed-w.mobileProgressAt>=12&&
    nav.segmentClear?.(w,next,w.radius??.28,ignore,false)===false){
    w.path=null;
    recoverExitRoute('stale-static-connector');
    return false;
  }
  const probe=next&&distanceToNext>1e-8?{
    x:w.x+(next.x-w.x)*Math.min(.5,distanceToNext)/distanceToNext,
    z:w.z+(next.z-w.z)*Math.min(.5,distanceToNext)/distanceToNext}:null;
  const stationarySeconds=w.dynamicStallSeconds??0,
    destinationStallSeconds=s.elapsed-w.mobileProgressAt;
  if((stationarySeconds>=3||destinationStallSeconds>=12)&&
    (w.mobileRecoveryAttempts??0)<2&&probe){
    const blockers=actorBlockers(s,w,worker);
    const staticClear=worker?nav.workerMotionClear?.(w,probe,w.radius??.28):
      nav.segmentClear?.(w,probe,w.radius??.28,ignore,false);
    // An animal can phase around a mobile body occupying its destination;
    // attack initiation still checks approach occupancy, and movement below
    // continues to validate every static segment.
    if(staticClear&&(!worker||
      actorSegmentClear(destination,destination,w,blockers))&&
      !actorSegmentClear(w,probe,w,blockers)){
      w.mobilePhaseRemaining=3;w.dynamicStallSeconds=0;
      w.mobileRecoveryAttempts=(w.mobileRecoveryAttempts??0)+1;
      w.mobileProgressDistance=dist(w,destination);
      w.mobileProgressAt=s.elapsed;
      nav.motionObserver?.({kind:'mobileCollisionRecovery',actorId:w.id,
        status:w.status,elapsed:s.elapsed,
        trigger:stationarySeconds>=3?'stationary':'destination-stall',
        stationarySeconds,destinationStallSeconds,
        blockingIds:blockers.filter(body=>!actorSegmentClear(w,probe,w,[body]))
          .map(body=>body.id)});
      emit(s,'ActorMobileCollisionRecovery',{actorId:w.id,
        x:w.x,z:w.z,elapsed:s.elapsed,duration:3});
    }
  }
  const phased=(w.mobilePhaseRemaining??0)>0;
  let motionMark=nav.tickProfile?performance.now():0;
  const dynamicClear=phased?
    (worker?(a,b)=>nav.workerMotionClear?.(a,b,w.radius??.28)??
      nav.segmentClear?.(a,b,w.radius??.28,ignore,true)??false:null):
    prepareActorMotion(s,w,nav,worker);
  if(nav.tickProfile){nav.tickProfile.prepareMotion+=performance.now()-motionMark;motionMark=performance.now();}
  const routeClearance=worker?workerRiskClearance(w,nav,{radius:w.radius??.28,ignore},dynamicClear):animalRouteClearance(w,nav,{radius:w.radius??.28,ignore,escapeProps:expandRoute},dynamicClear);
  const clear=routeClearance?.clear??dynamicClear;
  const motionClock=pathMotionClock(w,s.elapsed-dt,s.elapsed,speed);
  if(motion)moveWorker(w,dt,{...motion,gates:worker?s.structures:[],clear,clock:motionClock});else {
    const metres=worker?movePathWithGates(w,speed*dt,s.structures,clear,motionClock):movePath(w,speed*dt,clear,motionClock);w.motionPhase=(w.motionPhase??0)+metres/speed;
  }
  if(nav.tickProfile)nav.tickProfile.moveMotion+=performance.now()-motionMark;
  if(dist(previous,w)>1e-9)w.heading=Math.atan2(w.x-previous.x,w.z-previous.z);
  if(phased)w.mobilePhaseRemaining=Math.max(0,w.mobilePhaseRemaining-dt);
  if(dist(previous,w)>1e-8||!w.path?.length)w.dynamicStallSeconds=0;
  else w.dynamicStallSeconds=Math.min(3,(w.dynamicStallSeconds??0)+dt);
  const remaining=dist(w,destination);
  if(remaining<=w.mobileProgressDistance-.75){
    w.mobileProgressDistance=remaining;
    w.mobileProgressAt=s.elapsed;
    delete w.retreatStaticRouteFailure;
  }
  if(w.exitRouteRecovery&&Number.isFinite(w.exitRouteRecovery.x)&&
    dist(w,w.exitRouteRecovery)>=.75)delete w.exitRouteRecovery;
  if(routeClearance?.blocked()){
    const failed=routeClearance.blockedSegment?.();
    if(failed)nav.rejectRouteSegment?.(failed.start,failed.end,w.radius??.28,worker);
    w.path=null;
    if(!worker&&expandRoute&&w.status==='retreating'){
      const prior=w.retreatStaticRouteFailure,
        repeated=prior?.destinationId===destination.id&&
          prior.version===nav.version&&Math.hypot(w.x-prior.x,w.z-prior.z)<.1;
      w.retreatStaticRouteFailure={destinationId:destination.id,
        version:nav.version,x:w.x,z:w.z,count:repeated?
          Math.min(3,prior.count+1):1};
      // An invalid route that alternates between two near-identical points
      // can move a few centimetres forever. Only repeated *static* rejection
      // without destination progress invokes the bounded exit recovery.
      if(w.retreatStaticRouteFailure.count>=2&&
        s.elapsed-w.mobileProgressAt>=12)recoverExitRoute('no-exit-progress');
    }
    const epoch=routeEpoch(nav,w,destination,worker);
    const previousWait=routePlanWaits.get(w);
    // Retry once at the next movement boundary. If the same physical route
    // fails again without a topology/residency change, do not replan per tick.
    if(!worker&&expandRoute&&previousWait?.epoch===epoch){
      recoverExitRoute('repeated-static-connector');
    }
    routePlanWaits.set(w,{epoch,retryAt:previousWait?.epoch===epoch?
      s.elapsed+ROUTE_RETRY_SECONDS:s.elapsed});
    return false;
  }
  routePlanWaits.delete(w);
  const arrived=w.path.length===0;
  if(arrived)delete w.exitRouteRecovery;
  return arrived;
}
// A ruined wall regains collision when repaired. Check that this topological
// change does not seal workers or a center away from its village. Candidate
// gates are previewed against the same native wall mirror used by movement;
// no payment or confirmed intention changes during these synchronous probes.
function nativeRepairAccess(s,target,nav){
  const probe=(reason,detail={})=>globalThis.__wildRepairAccessProbe?.(
    {day:s.day,time:s.time,targetId:target.id,reason,...detail});
  if(!nav.wallWorkerReachability){probe('batch-unavailable');return null;}
  const obligations=[];
  for(const village of s.villages){
    const entry=village.entry??village;
    const targets=[...s.structures.filter(center=>operational(center)&&
      center.villageId===village.id).map(center=>centerServicePoint(center,s,.8)),
      ...s.workers.filter(worker=>worker.status!=='home'&&
        worker.villageId===village.id)];
    if(!targets.length)continue;
    const before=nav.wallWorkerReachability(entry,targets,[],[],true);
    if(!before){probe('batch-inconclusive',{villageId:village.id});return null;}
    const required=[];
    for(let i=0;i<targets.length;i++){
      if(before[i]==='found'){required.push(targets[i]);continue;}
      // Only inconclusive witnesses need an ordinary route. A known blocked
      // worker was already isolated before this repair and is not a new loss.
      const physical=nav.workerPhysicalRoute(targets[i],entry);
      if(physical.status==='unknown'){
        probe('witness-unknown',{villageId:village.id,witnessId:targets[i].id});
        return null;
      }
      if(physical.status==='found')required.push(targets[i]);
    }
    if(required.length)obligations.push({entry,targets:required});
  }
  if(!obligations.length)return {status:'safe',updates:[]};
  const repaired={...target,status:'intact',hp:target.maxHp};
  if(nav.wallLocalOverlay){
    const before=nav.wallLocalOverlay([],[]),wall=nav.wallLocalOverlay([repaired],[]);
    const gate=nav.wallLocalOverlay([{...repaired,gate:true,autoGate:true}],[]);
    if(before&&wall&&gate){
      let wallBlocks=false,gateBlocks=false;
      for(const {targets} of obligations)for(const point of targets){
        if(before.walkable(point.x,point.z)!==true)continue;
        wallBlocks ||= wall.walkable(point.x,point.z)===false;
        gateBlocks ||= gate.walkable(point.x,point.z)===false;
      }
      // Changing a different wall cannot make an occupied position inside
      // this repaired wall or its own gate physically valid. Defer repair.
      if(wallBlocks&&gateBlocks)return {status:'blocked',updates:[]};
    }
  }
  const repairedAccess=obligations.map(({entry,targets})=>
    nav.wallWorkerReachability(entry,targets,[repaired],[],true));
  if(repairedAccess.every(statuses=>statuses?.every(status=>status==='found')===true))
    return {status:'safe',updates:[]};
  // A worker at this existing gate can lack a certified connector while the
  // gate is provisionally restored. Another gate cannot resolve that local
  // uncertainty, so leave the repair pending until movement or residency
  // changes. Unknown is not evidence of a physical blockage.
  const nearGateUnknown=target.gate&&repairedAccess.every(statuses=>
    statuses?.every(status=>status==='found'||status==='unknown')===true)&&
    obligations.some(({targets},i)=>repairedAccess[i].some((status,j)=>
      status==='unknown'&&s.workers.includes(targets[j])&&
      dist(targets[j],target)<=(target.baseScaleX??1)*gateScale(target.material)+.4));
  if(nearGateUnknown)return {status:'unknown',updates:[]};
  const reaches=(proposed,removed=[])=>obligations.every(({entry,targets})=>
    nav.wallWorkerReachability(entry,targets,proposed,[],true,removed)
      ?.every(status=>status==='found')===true);
  const living=activeCrops(s.plants);
  const candidates=s.structures.filter(piece=>piece.kind==='wall'&&!piece.gate&&
    (piece.status==='intact'&&piece.hp>0||piece.id===target.id));
  candidates.sort((a,b)=>dist(a,target)-dist(b,target)||a.created-b.created);
  for(const wall of candidates){
    const scale=gateScale(wall.material),c=Math.cos(wall.yaw??0),
      sn=Math.sin(wall.yaw??0);
    if(living.some(plant=>Math.abs((plant.x-wall.x)*c-
      (plant.z-wall.z)*sn)<1.09*(wall.baseScaleX??1)*scale+.4&&
      Math.abs((plant.x-wall.x)*sn+(plant.z-wall.z)*c)<.22*scale+.4))
      continue;
    const base=wall.id===target.id?repaired:wall,maxHp=base.maxHp*.6;
    const gate={...base,gate:true,autoGate:true,maxHp,
      hp:base.hp/base.maxHp*maxHp};
    const proposed=wall.id===target.id?[gate]:[repaired,gate];
    if(reaches(proposed,wall.id===target.id?[]:[wall.id]))
      return {status:'safe',updates:wall.id===target.id?[gate]:[repaired,gate]};
  }
  probe('no-gate-restores-access',{obligations:obligations.length,
    candidateWalls:candidates.length});
  return null;
}
export function planRepairAccess(s,target,nav){
  if(target.kind!=='wall'||target.status!=='ruined'||
    !nav.withWallStatePreview||!nav.workerPhysicalRoute)
    return {status:'safe',updates:[]};
  const native=nativeRepairAccess(s,target,nav);
  if(native)return native;
  const villages=new Map(s.villages.map(v=>[v.id,v]));
  const witnesses=[];
  for(const center of s.structures.filter(operational)){
    const village=villages.get(center.villageId);
    if(village)witnesses.push([centerServicePoint(center,s,.8),village.entry??village]);
  }
  for(const worker of s.workers)if(worker.status!=='home'){
    const village=villages.get(worker.villageId);
    if(village)witnesses.push([worker,village.entry??village]);
  }
  const routes=witnesses.map(([from,to])=>nav.workerPhysicalRoute(from,to));
  if(routes.some(route=>route.status==='unknown'))return {status:'unknown',updates:[]};
  const connected=witnesses.filter((_,index)=>routes[index].status==='found');
  if(!connected.length)return {status:'safe',updates:[]};
  const repaired={...target,status:'intact',hp:target.maxHp};
  const byId=new Map([[target.id,repaired]]);
  const structures=()=>s.structures.map(piece=>byId.get(piece.id)??piece);
  const groups=new Map();
  for(let i=0;i<connected.length;i++){
    const [from,to]=connected[i];
    if(!groups.has(to))groups.set(to,{targets:[],indices:[]});
    const group=groups.get(to);
    group.targets.push(from);group.indices.push(i);
  }
  const checks=()=>nav.withWallStatePreview(structures(),({route,reachBatch})=>{
    if(!reachBatch)return connected.map(([from,to])=>route(from,to).status);
    const statuses=new Array(connected.length);
    for(const [entry,{targets,indices}] of groups){
      // Reverse reachability asks every worker/center to reach its village.
      // The overlay graph and hypothetical wall state are shared by the batch.
      for(let offset=0;offset<targets.length;offset+=256){
        const batch=reachBatch(entry,targets.slice(offset,offset+256),true);
        for(let i=0;i<Math.min(256,targets.length-offset);i++)
          statuses[indices[offset+i]]=batch?.[i]??'unknown';
      }
    }
    return statuses;
  });
  let statuses=checks();
  if(statuses.every(status=>status==='found'))return {status:'safe',updates:[]};
  const living=activeCrops(s.plants),points=routes.flatMap(route=>
    route.status==='found'?route.points:[]);
  const candidates=s.structures.filter(piece=>piece.kind==='wall'&&
    !piece.gate&&(piece.status==='intact'&&piece.hp>0||piece.id===target.id));
  const scores=new Map(candidates.map(wall=>{
    let minimum=Infinity;
    for(const point of points)minimum=Math.min(minimum,dist(point,wall));
    return [wall.id,minimum];
  }));
  candidates.sort((a,b)=>{
    return scores.get(a.id)-scores.get(b.id)||a.created-b.created;
  });
  const used=new Set();
  while(statuses.some(status=>status!=='found')){
    let best=null,bestStatuses=null,bestFound=statuses.filter(x=>x==='found').length;
    for(const original of candidates){
      if(used.has(original.id))continue;
      const wall=byId.get(original.id)??original;
      const scale=gateScale(wall.material),c=Math.cos(wall.yaw??0),
        sn=Math.sin(wall.yaw??0);
      if(living.some(plant=>Math.abs((plant.x-wall.x)*c-
        (plant.z-wall.z)*sn)<1.09*(wall.baseScaleX??1)*scale+.4&&
        Math.abs((plant.x-wall.x)*sn+(plant.z-wall.z)*c)<.22*scale+.4))
        continue;
      const maxHp=wall.maxHp*.6;
      const gate={...wall,gate:true,autoGate:true,maxHp,
        hp:wall.hp/wall.maxHp*maxHp};
      byId.set(wall.id,gate);
      const trial=checks(),found=trial.filter(x=>x==='found').length;
      byId.delete(wall.id);
      if(original.id===target.id)byId.set(target.id,repaired);
      if(found>bestFound){best=gate;bestStatuses=trial;bestFound=found;
        if(found===connected.length)break;}
    }
    if(!best)return {status:statuses.includes('unknown')?'unknown':'blocked',updates:[]};
    byId.set(best.id,best);used.add(best.id);statuses=bestStatuses;
  }
  return {status:'safe',updates:[...byId.values()]};
}
// Semantic consequence data only, never an action/effect permission. The same
// rules serve ordinary completion and future native resource preparation.
function freezeConsequenceData(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freezeConsequenceData(child);Object.freeze(value);}return value;}
export function prepareCrateDeliveryConsequence(s,w,crate,center){
  if(!w||!crate||!center||w.status!=='carrying'||w.crateId!==crate.id||crate.delivered||crate.carrierId!==w.id||w.centerId!==center.id||center.kind!=='center'||!operational(center)||Object.hasOwn(s.ledger.entries,`deliver:${crate.id}`))return null;
  const power=previewMultiplyPowerSettlement(s,crate),ended=contractExpired(w,s)||s.time>=profile(w).end,
    tutorialComplete=['observe','harvest'].includes(s.tutorial.step),village=ended?s.villages.find(v=>v.id===w.villageId):null,home=village?.entry??village;
  return freezeConsequenceData({kind:'crate-delivery-consequence-preview',version:1,authorizedConsequences:false,
    workerId:w.id,crateId:crate.id,centerId:center.id,species:crate.species,sourcePlantId:crate.sourcePlantId,
    center:{x:center.x,z:center.z,yaw:center.yaw,status:center.status},baseValue:rational(crate.value.n,crate.value.d),
    multiplySettlement:power,income:add(crate.value,power.extraIncome),status:ended?'returning':'idle',...(home?{home:{villageId:nativeEntityNumericId(village.id),x:home.x,z:home.z}}:{}),
    tutorial:{harvestCompleted:true,step:tutorialComplete?'done':s.tutorial.step,completedEvent:tutorialComplete&&!s.tutorial.basicSkipped}});
}
export function crateDeliveryConsequenceCurrent(s,w,crate,center,preview){
  if(preview?.kind!=='crate-delivery-consequence-preview'||preview.version!==1||preview.authorizedConsequences!==false)return false;
  const current=prepareCrateDeliveryConsequence(s,w,crate,center);return current!==null&&JSON.stringify(current)===JSON.stringify(preview);
}
// This projects the stationary owner already committed by Wild Engine. The
// immutable preview and a caller's JSON cannot authorize a delivery themselves.
export function projectNativeCrateDeliveryConsequence(s,w,preview,native){
  const execution=native?.nativeSettledWorkerExecution?.(w.id),binding=execution&&copyNativeTaskSettlementAttestation(execution.binding),r=binding?.reference,
    crate=s.crates.find(c=>c.id===w.crateId),center=s.structures.find(c=>c.id===w.centerId),id=nativeEntityNumericId;
  if(!execution||!r||!crate||!center||!['idle','returning'].includes(preview?.status)||JSON.stringify(preview.home)!==JSON.stringify(r.home)||w.nativeRouteAdmission!=='native-delivery'||w.status!=='carrying'||w.taskId||
    execution.executedThrough!==s.elapsed||r.worldBoundary.effectiveTime!==s.elapsed||r.actorId!==id(w.id)||r.crateId!==id(crate.id)||r.centerId!==id(center.id)||
    execution.actorId!==r.actorId||execution.bodyId!==r.bodyId||execution.crateId!==r.crateId||execution.centerId!==r.centerId||execution.x!==w.x||execution.z!==w.z||
    !crateDeliveryConsequenceCurrent(s,w,crate,center,preview))throw Error('Native delivery settlement is not the committed game boundary');
  const extraIncome=settleMultiplyPower(s,crate);let notification=null;
  // Capture this one notification at its existing owner; dispatch it only
  // after the rest of the source result is coherent. This adds no event queue.
  if(!transact(s.ledger,`deliver:${crate.id}`,add(crate.value,extraIncome),{notify:(ledger,transactionId,delta)=>{notification={ledger,transactionId,delta};}}))throw Error('Native delivery was already credited');
  crate.multiplyIncome=extraIncome;crate.delivered=true;crate.carrierId=null;crateBecameInactive(s.crates);
  Object.assign(w,{x:execution.x,z:execution.z,heading:execution.yaw,runPhase:execution.runPhase,walkPhase:execution.walkPhase,carryPhase:execution.carryPhase,runRemaining:execution.runRemaining,crateId:null,deliveryApproach:null,status:preview.status,path:null,running:false,gateWaiting:false});delete w.nativeDelivery;delete w.nativeRouteAdmission;
  s.tutorial.harvestCompleted=true;s.tutorial.step=preview.tutorial.step;
  if(notification)notifySettlement(notification.ledger,notification.transactionId,notification.delta);
  notifyWorkerPlanningChange(s,w);emit(s,'CrateDelivered',{workerId:w.id,targetId:crate.id,species:crate.species,multiplyIncome:crate.multiplyIncome});
  if(preview.tutorial.completedEvent)emit(s,'TutorialCompleted',{workerId:w.id,targetId:crate.id});
  return crate;
}
// Read only the owning native Home execution. The route is task-free, and
// reaching its end keeps the body/returning status until prepared retirement.
export function projectNativeHomeRouteExecution(s,w,native){
  const execution=native?.nativeHomeRouteExecution?.(w.id);
  if(!execution){
    if(!['pending-home-resources','pending-raid-flight-resources'].includes(w.nativeRouteAdmission))return null;
    const request=native?.nativeHomeRequestReference?.(w.id)??native?.nativeHomeDeclarationReference?.(w.id),home=request?.home,village=home&&s.villages.find(v=>nativeEntityNumericId(v.id)===home.villageId),entry=village?.entry??village,p=request?.pose;
    if(!request||!s.workers.includes(w)||w.nativeRouteAdmission!==(request.raidSpawnSequence?'pending-raid-flight-resources':'pending-home-resources')||
      w.status!==nativeHomeWorkerStatus(request,w)||w.taskId||w.crateId||w.path!==null||
      (request.recoveryHit?!w.incapacitated||w.hits!==2||w.recoveryExitRemaining!==(request.recoveryExit??RECOVERY_EXIT_SECONDS):request.flightRecoveryHit?!flightRecoveryHomeCurrent(s,w,request,0):!nativeHomeHealthMatches(request,w)||w.recoveryExitRemaining)||
      !request.incapacitated&&(w.recovery||w.fallRemaining)||w.raidReturn||w.running!==false||w.gateWaiting!==false||w.heading!==p.yaw||request.requestedAt>s.elapsed||nativeEntityNumericId(w.villageId)!==home.villageId||entry?.x!==home.x||entry?.z!==home.z||!['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(k=>w[k]===p[k]))throw Error('Pending Home has no current native semantic body');
    return Object.freeze({kind:'native-home-awaiting-resources',version:1,sourceRequest:request,authorizedAutonomy:false});
  }
  const binding=copyNativeHomeRouteAttestation(execution.binding),r=binding.reference,source=nativeHomeRouteSource(r),home=source.home,village=s.villages.find(v=>nativeEntityNumericId(v.id)===home.villageId),entry=village?.entry??village,crate=r.sourceSettlement&&s.crates.find(c=>nativeEntityNumericId(c.id)===source.crateId);
  if(!s.workers.includes(w)||w.status!==nativeHomeWorkerStatus(source,w)||
    !nativeHomeHealthMatches(source,w)||(!source.recoveryHit&&!source.flightRecoveryHit&&w.recoveryExitRemaining)||
    w.recovery||w.fallRemaining||w.raidReturn||w.taskId||w.crateId||w.nativeRouteAdmission!==undefined&&!['native-home',source.raidSpawnSequence?'pending-raid-flight-resources':'pending-home-resources'].includes(w.nativeRouteAdmission)||execution.actorId!==nativeEntityNumericId(w.id)||execution.bodyId!==r.bodyId||execution.executedThrough!==s.elapsed||execution.villageId!==home.villageId||nativeEntityNumericId(w.villageId)!==home.villageId||entry?.x!==home.x||entry?.z!==home.z||r.sourceSettlement&&(!crate?.delivered||crate.carrierId))throw Error('Native Home projection is not the executed game boundary');
  const changed=w.nativeRouteAdmission!=='native-home';Object.assign(w,{x:execution.x,z:execution.z,heading:execution.yaw,runPhase:execution.runPhase,walkPhase:execution.walkPhase,carryPhase:execution.carryPhase,runRemaining:execution.runRemaining,running:execution.running,gateWaiting:!execution.arrived&&execution.currentSpeed===0,path:null,nativeRouteAdmission:'native-home'});
  if(source.recoveryHit||source.flightRecoveryHit)w.recoveryExitRemaining=workerRecoveryExitRemaining(s.elapsed-r.worldBoundary.effectiveTime,source.recoveryExit);
  if(changed)notifyWorkerPlanningChange(s,w);return execution;
}
// Semantic mirror of the current native cache. It does not execute a route,
// advance time, choose another path or turn physical arrival into Idle/Task.
function projectNativeHeldFarmArrival(s,w,value){
  const held=copyNativeFarmArrivalHeldExecution(value),r=held.sourceReference,q=r.sourceRequest,first=w.nativeRouteAdmission==='pending-farm-arrival-resources',already=w.nativeRouteAdmission==='native-farm-arrival-held';
  if(!first&&!already&&w.nativeRouteAdmission!=='native-farm-arrival')throw Error('Native held farm arrival projection requires its semantic marker');
  const semantic=first?nativeFarmArrivalState(s,w,{canonical:true}):already?nativeFarmArrivalHeldState(s,w):nativeFarmArrivalBoundState(s,w);
  if(held.actorId!==nativeEntityNumericId(w.id)||held.bodyId!==r.bodyId||held.executedThrough!==s.elapsed||q.centerId!==semantic.centerId||q.workerProfile!==w.profile||q.requestedAt>s.elapsed||w.radius!==undefined&&w.radius!==held.pose.radius||Object.keys(semantic.goal).some(k=>semantic.goal[k]!==q.goal[k])||first&&Object.keys(semantic.pose).some(k=>semantic.pose[k]!==q.pose[k])||already&&Object.keys(semantic.pose).some(k=>semantic.pose[k]!==held.pose[k]))throw Error('Native held farm arrival projection is not the executed game boundary');
  const p=held.pose;Object.assign(w,{x:p.x,z:p.z,heading:p.yaw,runPhase:p.runPhase,walkPhase:p.walkPhase,carryPhase:p.carryPhase,runRemaining:p.runRemaining,running:false,gateWaiting:false,path:null,destinationId:null,idleState:null,nativeRouteAdmission:'native-farm-arrival-held'});
  if(!already)notifyWorkerPlanningChange(s,w);return held;
}
export function projectNativeFarmArrivalRouteExecution(s,w,native){
  const execution=native?.nativeFarmArrivalRouteExecution?.(w.id);
  if(!execution){
    const held=native?.nativeFarmArrivalHeldExecution?.(w.id);if(held)return projectNativeHeldFarmArrival(s,w,held);
    if(w.nativeRouteAdmission==='native-farm-arrival-held')throw Error('Held farm arrival has no current native physical source');
    if(w.nativeRouteAdmission!=='pending-farm-arrival-resources')return null;
    const source=native?.nativeFarmArrivalRequestReference?.(w.id)??native?.nativeFarmArrivalDeclarationReference?.(w.id),semantic=nativeFarmArrivalState(s,w,{canonical:true});
    if(!source||source.refugeSequence!==w.nativeRefugeSequence||source.actorId!==nativeEntityNumericId(w.id)||source.centerId!==semantic.centerId||source.workerProfile!==w.profile||source.requestedAt>s.elapsed||Object.keys(semantic.pose).some(k=>source.pose[k]!==semantic.pose[k])||Object.keys(semantic.goal).some(k=>source.goal[k]!==semantic.goal[k]))throw Error('Pending farm arrival has no current native semantic source');
    return Object.freeze({kind:'native-farm-arrival-awaiting-resources',version:1,...(source.kind==='native-farm-arrival-request-reference'?{sourceRequest:source}:{declaration:source}),authorizedAutonomy:false});
  }
  if(!['pending-farm-arrival-resources','native-farm-arrival','native-farm-arrival-held'].includes(w.nativeRouteAdmission))throw Error('Native farm arrival projection requires its semantic marker');
  const binding=copyNativeFarmArrivalRouteAttestation(execution.binding),r=binding.reference,source=r.sourceRequest,first=w.nativeRouteAdmission==='pending-farm-arrival-resources',continuing=w.nativeRouteAdmission==='native-farm-arrival-held',semantic=first?nativeFarmArrivalState(s,w,{canonical:true}):continuing?nativeFarmArrivalHeldState(s,w):nativeFarmArrivalBoundState(s,w),h=execution.nativeRoute?.routeHandle;
  if(source.version===2){
    const completed=execution.arrived&&!first&&!continuing&&w.raidReturn===false&&w.nativeRefugeSequence===undefined;
    if(!completed&&(w.raidReturn!==true||source.refugeSequence!==w.nativeRefugeSequence))throw Error('Civil Farm lost its Home retirement');
  }else if(w.raidReturn||w.nativeRefugeSequence!==undefined)throw Error('Ordinary Farm cannot acquire a refuge return');
  if(execution.actorId!==nativeEntityNumericId(w.id)||execution.actorId!==r.actorId||execution.bodyId!==r.bodyId||execution.centerId!==semantic.centerId||source.centerId!==semantic.centerId||source.workerProfile!==w.profile||source.requestedAt>s.elapsed||execution.executedThrough!==s.elapsed||!['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining','currentSpeed'].every(k=>Number.isFinite(execution[k]))||['runPhase','walkPhase','carryPhase','runRemaining','currentSpeed'].some(k=>execution[k]<0)||typeof execution.running!=='boolean'||typeof execution.arrived!=='boolean'||w.radius!==undefined&&w.radius!==source.pose.radius||Object.keys(semantic.goal).some(k=>source.goal[k]!==semantic.goal[k])||
    first&&(r.sourceHeld!==undefined||Object.keys(semantic.pose).some(k=>source.pose[k]!==semantic.pose[k]))||continuing&&(!r.sourceHeld||Object.keys(semantic.pose).some(k=>r.sourceHeld.pose[k]!==semantic.pose[k]))||execution.nativeRoute?.actorId!==r.actorId||execution.nativeRoute.assignmentSequence!==binding.assignmentSequence||!h||['authorityEpoch','session','slot','generation'].some(k=>h[k]!==r.expectedRouteHandle[k])||execution.destination.x!==r.destination.x||execution.destination.z!==r.destination.z||execution.goal.x!==source.goal.x||execution.goal.z!==source.goal.z)throw Error('Native farm arrival projection is not the executed game boundary');
  Object.assign(w,{x:execution.x,z:execution.z,heading:execution.yaw,runPhase:execution.runPhase,walkPhase:execution.walkPhase,carryPhase:execution.carryPhase,runRemaining:execution.runRemaining,running:execution.running,gateWaiting:!execution.arrived&&execution.currentSpeed===0,path:null,destinationId:null,idleState:null,nativeRouteAdmission:'native-farm-arrival'});
  const returned=execution.arrived&&w.raidReturn===true&&w.nativeRefugeSequence!==undefined;
  if(returned){w.raidReturn=false;delete w.nativeRefugeSequence;}
  if(first||continuing||returned)notifyWorkerPlanningChange(s,w);return execution;
}
export function prepareHarvestConsequence(s,w,t,target){
  if(!w||!t||!target||t.kind!=='harvest'||w.taskId!==t.id||t.workerId!==w.id||t.targetId!==target.id||w.crateId||!isMature(target)||!target.harvestRequested)return null;
  let value=rational(cropSpec(target.species).base_harvest_value);
  if(profile(w).male)value=multiply(value,6,5);
  if(!target.multiplyPower&&(target.multiplyHarvest||spellAt(s,'multiply',target)))value=multiply(value,2);
  if(target.harvestBonus)value=multiply(value,100+target.harvestBonus,100);
  const influence=blessingInfluence(s,target),passive=influence.harvestPercent?
    {blessingBonus:rational(Math.floor(cropSpec(target.species).base_harvest_value*influence.harvestPercent/100)),
      blessingPercent:influence.harvestPercent,blessingSourceIds:[...influence.sourceIds]}:{};
  if(passive.blessingBonus)value=add(value,passive.blessingBonus);
  const microLoss=previewHarvestMicroLoss(s,target,value),crate={id:`crate-${s.nextId}`,sourcePlantId:target.id,species:target.species,x:w.x,z:w.z,value:microLoss.value,...passive,
    multiplyPower:target.multiplyPower?structuredClone(target.multiplyPower):null,profile:w.profile,carrierId:w.id,delivered:false,centerId:w.centerId};
  // Every nested object here is owned by this preview; never freeze live state.
  return freezeConsequenceData({kind:'harvest-consequence-preview',version:1,workerId:w.id,taskId:t.id,targetId:target.id,nextId:s.nextId,
    baseValue:value,microLoss,crate,authorizedConsequences:false});
}
export function harvestConsequenceCurrent(s,w,t,target,preview){
  if(preview?.kind!=='harvest-consequence-preview'||preview.version!==1||preview.authorizedConsequences!==false)return false;
  const current=prepareHarvestConsequence(s,w,t,target);
  // Compare this small semantic result, not a game snapshot or a tick/pose
  // sequence: unrelated actors must not force resource preparation to restart.
  return current!==null&&JSON.stringify(current)===JSON.stringify(preview);
}
// Project a result already committed by the native owner. The getter is the
// owning bridge, not a caller-provided JSON attestation or an effects grant.
export function projectNativeHarvestConsequence(s,w,preview,native){
  const execution=native?.nativeDeliveryExecution?.(w.id),binding=execution&&copyNativeTaskConsequenceAttestation(execution.binding),reference=binding?.reference,request=reference?.sourceAction.reference.request,
    task=s.tasks.find(t=>t.id===w.taskId),target=s.plants.find(p=>p.id===task?.targetId),center=s.structures.find(c=>c.id===w.centerId),id=nativeEntityNumericId;
  if(!execution||!reference||!task||!target||!center||!operational(center)||w.nativeRouteAdmission!=='native-action'||w.status!=='acting'||
    execution.executedThrough!==s.elapsed||execution.actorId!==id(w.id)||execution.crateId!==preview?.nextId||execution.centerId!==id(center.id)||
    execution.sourceTaskId!==id(task.id)||execution.sourceTargetId!==id(target.id)||reference.actorId!==id(w.id)||reference.crateId!==preview.nextId||reference.centerId!==id(center.id)||
    request.taskId!==id(task.id)||request.targetId!==id(target.id)||execution.bodyId!==reference.bodyId||execution.nativeRoute.assignmentSequence!==binding.assignmentSequence||
    !matchesCenterDeliveryPoint(reference.destination,centerDeliveryPoint(center,target,s),center,s)||
    s.elapsed!==reference.worldBoundary.effectiveTime||execution.x!==w.x||execution.z!==w.z||!harvestConsequenceCurrent(s,w,task,target,preview))throw Error('Native harvest consequence is not the committed game boundary');
  let loss=null;const value=harvestMicroLoss(s,target,preview.baseValue,detail=>{loss=detail;}),crate={...preview.crate,value,multiplyPower:target.multiplyPower??null,...(preview.crate.blessingSourceIds?{blessingSourceIds:[...preview.crate.blessingSourceIds]}:{})};
  // Publish a coherent source state before any listener can run or allocate IDs.
  s.nextId++;target.alive=false;target.harvestRequested=false;target.multiplyHarvest=false;delete target.multiplyPower;cropBecameInactive(s.plants);s.crates.push(crate);
  adoptNativeDelivery(s,w,task,crate,center,execution,reference);
  if(loss)emit(s,'MicroeventHarvestLossApplied',loss);
  emit(s,'CropPicked',{workerId:w.id,targetId:target.id,crateId:crate.id});
  return crate;
}
function adoptNativeDelivery(s,w,task,crate,center,execution,reference,pickupOrigin){
  Object.assign(w,{x:execution.x,z:execution.z,heading:execution.yaw,runPhase:execution.runPhase,walkPhase:execution.walkPhase,carryPhase:execution.carryPhase,runRemaining:execution.runRemaining,taskId:null,taskApproach:null,crateId:crate.id,status:'carrying',path:[],running:execution.running,gateWaiting:!execution.arrived&&execution.currentSpeed===0,nativeRouteAdmission:'native-delivery',nativeDelivery:{version:1,crateId:crate.id,centerId:center.id,...(pickupOrigin?{pickupOrigin}:{})},deliveryApproach:{...reference.destination,crateId:crate.id,centerId:center.id},actionRemaining:0});
  delete w.nativeTaskAction;
  replaceTasks(s,s.tasks.filter(t=>t!==task));notifyWorkerPlanningChange(s,w);
}
export function prepareNativeCratePickup(s,w,source){
  const action=source?.reference,request=action?.request;
  if(request?.actionKind!=='crate'||!w||s.elapsed<action.endTime||w.status!=='acting'||
     w.nativeRouteAdmission!=='native-action'||w.actionRemaining!==0||!w.taskId||w.crateId||
     w.incapacitated||w.recovery||w.recoveryExitRemaining||w.fallRemaining||w.raidReturn||
     w.x!==action.origin.x||w.z!==action.origin.z||w.heading!==request.heading)return null;
  const task=s.tasks.find(t=>t.id===w.taskId),crate=s.crates.find(c=>c.id===task?.targetId),center=s.structures.find(c=>c.id===w.centerId);
  if(task?.kind!=='crate'||task.workerId!==w.id||nativeEntityNumericId(task.id)!==request.taskId||
     !crate||nativeEntityNumericId(crate.id)!==request.targetId||crate.carrierId||crate.delivered||
     Math.fround(crate.x)!==w.x||Math.fround(crate.z)!==w.z||
     !center||!operational(center)||Object.hasOwn(s.ledger.entries,`deliver:${crate.id}`))return null;
  const plant=crate.sourcePlantId&&s.plants.find(p=>p.id===crate.sourcePlantId);
  if(crate.sourcePlantId!==undefined&&(!plant||plant.alive||plant.species!==crate.species))return null;
  const origin={x:crate.x,z:crate.z};
  return {task,crate,center,origin,sourcePlantId:crate.sourcePlantId,destination:centerDeliveryPoint(center,plant??origin,s)};
}
export function projectNativeCratePickup(s,w,native){
  const execution=native.nativeDeliveryExecution(w.id),binding=execution&&copyNativeTaskConsequenceAttestation(execution.binding),reference=binding?.reference;
  const pickup=prepareNativeCratePickup(s,w,reference?.sourceAction);
  if(!pickup||execution.executedThrough!==s.elapsed||reference.worldBoundary.effectiveTime!==s.elapsed||
     execution.actorId!==nativeEntityNumericId(w.id)||execution.bodyId!==reference.bodyId||
     execution.sourceTaskId!==nativeEntityNumericId(pickup.task.id)||execution.sourceTargetId!==reference.crateId||
     reference.crateId!==nativeEntityNumericId(pickup.crate.id)||reference.centerId!==nativeEntityNumericId(pickup.center.id)||
     !nativeConsequenceCratePlantMatches(reference,pickup.crate)||
     !matchesCenterDeliveryPoint(reference.destination,pickup.destination,pickup.center,s)||
     execution.x!==w.x||execution.z!==w.z)throw Error('Native crate pickup is not the committed game boundary');
  const {task,crate,center,origin}=pickup;
  Object.assign(crate,{carrierId:w.id,centerId:center.id,x:w.x,z:w.z});
  adoptNativeDelivery(s,w,task,crate,center,execution,reference,crate.sourcePlantId===undefined?origin:undefined);
}
export function prepareNativeStationaryTaskConsequence(s,w,source,nav,{ruinedWall=false}={}){
  const action=source?.reference,request=action?.request,id=nativeEntityNumericId;
  if(!w||!nav||!request||!['initial','water','repair'].includes(request.actionKind)||s.elapsed<action.endTime||
    w.nativeRouteAdmission!=='native-action'||w.status!=='acting'||!w.taskId||w.crateId||w.incapacitated||w.recovery||w.raidReturn||
    id(w.taskId)!==request.taskId||w.x!==action.origin.x||w.z!==action.origin.z||w.heading!==request.heading)return null;
  const task=s.tasks.find(t=>t.id===w.taskId),repair=request.actionKind==='repair';
  const target=(repair?s.structures:s.plants).find(item=>item.id===task?.targetId),center=s.structures.find(c=>c.id===w.centerId);
  if(!task||task.workerId!==w.id||task.kind!==request.actionKind||!target||id(target.id)!==request.targetId||!center||!operational(center))return null;
  if(repair?!(isIntactRepairTarget(target)||ruinedWall&&isRuinedSolidRepairTarget(target)):!target.alive||target.blessing)return null;
  const idleState=copyNativeInitialIdleState({...createIdleState(w,idleFarmAnchor(s,w,center),s.seed),approachRetry:0});
  if(repair)return {task,target,idleState,reachable:true,hp:target.hp,maxHp:target.maxHp,cost:target.cost};
  return {task,target,idleState,reachable:canWaterFrom({x:w.x,z:w.z,radius:action.radius},target,nav),due:target.water.find(slot=>slot.status==='due')??null};
}
export function projectNativeStationaryTaskConsequence(s,w,nav,native){
  const binding=native.nativeInitialIdleBodyBinding(w.id),reference=binding?.reference,source=nativeInitialIdleActionSource(reference);
  const plan=source&&prepareNativeStationaryTaskConsequence(s,w,source,nav);
  if(!plan||s.elapsed!==reference.worldBoundary.effectiveTime||nativeEntityNumericId(w.id)!==reference.actorId||
    (plan.task.kind==='repair'&&(plan.target.kind==='wall')!==!!reference.wallRepairSource)||
    JSON.stringify(plan.idleState)!==JSON.stringify(reference.sourceRequest.idleState))throw Error('Native stationary task consequence is not the committed game boundary');
  const {task,target,reachable,idleState}=plan;
  const repair=task.kind==='repair',watered=!repair&&reachable&&waterPlant(target);
  if(!reachable)releaseTask(s,w);
  Object.assign(w,{status:'idle',path:null,taskId:null,taskApproach:null,destinationId:null,idleState:{...idleState},nativeRouteAdmission:'native-idle',actionRemaining:0});
  delete w.nativeTaskAction;
  if(reachable)replaceTasks(s,s.tasks.filter(candidate=>candidate!==task));
  notifyWorkerPlanningChange(s,w);
  if(repair&&target.hp<target.maxHp)completeRepairTask(s,w,task,target,nav,true);
  if(watered)emit(s,'WaterSatisfied',{workerId:w.id,targetId:target.id});
}
export function prepareNativeRuinedWallRepair(s,w,source,nav){
 const plan=prepareNativeStationaryTaskConsequence(s,w,source,nav,{ruinedWall:true});
 if(!plan||plan.task.kind!=='repair'||!isRuinedSolidRepairTarget(plan.target)||plan.target.blessing)return null;
 try{validateRepair(s,plan.target.id);const access=planRepairAccess(s,plan.target,nav);if(access.status!=='safe'||access.updates.length)return null;return {...plan,access};}catch(error){if(error.code==='hiring-reserve'||error.message==='Fondos insuficientes'||error.name==='SpatialChunkUnavailable')return null;throw error;}
}
export function projectNativeRuinedWallRepair(s,w,plan,nav){
 if(!plan||!s.tasks.includes(plan.task)||!s.structures.includes(plan.target)||w.taskId!==plan.task.id||plan.target.status!=='ruined'||plan.target.hp!==0)throw Error('Native Repair lost its validated consequence');
 completeRepairTask(s,w,plan.task,plan.target,nav,false,plan.access);
 return plan.target.status==='intact'&&plan.target.hp===plan.target.maxHp&&Object.hasOwn(s.ledger.entries,`repair:${plan.task.id}`);
}
function completeRepairTask(s,w,t,target,nav,retainStructureGeometry=false,preparedAccess=null){
  try {
    const access=preparedAccess??planRepairAccess(s,target,nav);
    if(access.status!=='safe')throw new Error(access.status==='unknown'?
      'La reparación espera información del terreno para conservar el acceso.':
      'La reparación cerraría el acceso de los trabajadores sin una puerta válida.');
    ensurePurchaseBudget(s,repairCost(target));
    const paymentId=`repair:${t.id}`,previousHp=target.hp,previousStatus=target.status;
    if(transact(s.ledger,paymentId,negate(repairCost(target)))){
      const visual=target.kind==='wall'?wallVisualAt(target,s.elapsed):null;
      delete target.wallPresentation;target.hp=target.maxHp;target.status='intact';target.collapseRemaining=0;
      for(const update of access.updates){
        const piece=s.structures.find(item=>item.id===update.id);
        if(piece)Object.assign(piece,update);
      }
      if(visual!==null)recordWallPresentation(target,visual,s.elapsed);
      if(!retainStructureGeometry){
        if(target.kind==='center'&&nav.syncCenterRepair)nav.syncCenterRepair(s,target,previousStatus);else nav.setState(s);
      }
      // Read the settled ledger debit: proportional repair prices may be
      // fractional before transact rounds the actual payment to whole coins.
      emit(s,'RepairApplied',{workerId:w.id,targetId:target.id,
        repair:{taskId:t.id,paymentId,paidCoins:-numberOf(s.ledger.entries[paymentId]),previousHp,previousStatus,restoredHp:target.hp,maxHp:target.maxHp},
        presentation:{elapsed:s.elapsed,x:w.x,z:w.z,yaw:w.heading??0,structure:{x:target.x,z:target.z}}});
      if(target.kind==='center'){recoverDisplacedWorkers(s);enqueueLooseCrates(s);}
    }
  }
  catch(error){
    if(error.code==='hiring-reserve')
      notice(s,'La reparación se canceló: fondos insuficientes al llegar.',target.id);
    else if(error.message?.startsWith('La reparación'))notice(s,error.message,target.id);
    else throw error;
  }
}
function completeTask(s,w,t,target,nav) {
  // Native arrival/action resources authorize their phase, not its effects.
  // Consequences need their own prepared resource boundary before any writes.
  if(w.nativeRouteAdmission!==undefined)throw Error('Native task consequences require prepared resources');
  if(t.kind==='initial'||t.kind==='water') {
    if(!canWaterFrom(w,target,nav)){releaseTask(s,w);w.status='idle';w.path=null;notifyWorkerPlanningChange(s,w);return;}
    if(target.alive&&!target.blessing){waterPlant(target);emit(s,'WaterSatisfied',{workerId:w.id,targetId:target.id});}
  } else if(t.kind==='harvest') {
    const consequence=prepareHarvestConsequence(s,w,t,target);
    if(consequence) {
      const value=harvestMicroLoss(s,target,consequence.baseValue,detail=>emit(s,'MicroeventHarvestLossApplied',detail));
      target.alive=false;target.harvestRequested=false;target.multiplyHarvest=false;
      cropBecameInactive(s.plants);
      // Preserve the existing observable event order: a loss listener may have
      // changed IDs or actor state. The ordinary path allocates only now.
      const crate={...consequence.crate,id:`crate-${s.nextId++}`,sourcePlantId:target.id,species:target.species,x:w.x,z:w.z,value,profile:w.profile,carrierId:w.id,centerId:w.centerId,multiplyPower:target.multiplyPower??null,...(consequence.crate.blessingSourceIds?{blessingSourceIds:[...consequence.crate.blessingSourceIds]}:{})};delete target.multiplyPower;s.crates.push(crate);w.crateId=crate.id;w.status='carrying';w.path=null;emit(s,'CropPicked',{workerId:w.id,targetId:target.id,crateId:crate.id});
    }
  } else if(t.kind==='crate') {target.carrierId=w.id;w.crateId=target.id;target.centerId=w.centerId;w.status='carrying';w.path=null;}
  else if(t.kind==='repair')completeRepairTask(s,w,t,target,nav);
  nav.intentTaskPlanner?.finishAction(w.id);
  replaceTasks(s,s.tasks.filter(task=>task.id!==t.id));w.taskId=null;w.taskApproach=null;if(w.status!=='carrying')w.status='idle';w.path=null;
  notifyWorkerPlanningChange(s,w);
}
export function idleFarmAnchor(s,worker,center,livingCandidates=null){
  let live=null,liveDistance=Infinity;
  // The worker pass supplies one shared living subset. Recheck object life as
  // earlier workers can harvest during that same pass. Historical crops never
  // choose an idle destination or trigger a scan of the save's crop history.
  const candidates=livingCandidates??activeCrops(s.plants);
  for(const plant of candidates){
    if(plant.centerId!==worker.centerId||!plant.alive)continue;
    const distance=dist(plant,worker);
    if(distance<liveDistance||distance===liveDistance&&plant.id.localeCompare(live.id)<0){live=plant;liveDistance=distance;}
  }
  return farmIdleAnchor(s,center,live);
}
function taskRouteWhenKnown(compute){
  try{return compute();}
  catch(error){
    if(error instanceof SpatialChunkUnavailable)return undefined;
    throw error;
  }
}
const taskCandidateWaits=new WeakMap();
function reserveAvailableTasks(s,nav){
  if(s.raid||s.time>=300)return;
  if(nav.intentTaskPlanner){
    const planner=nav.intentTaskPlanner;
    if(!planner.hasPendingAt(s.elapsed))return;
    planner.flushWorldEvents();planner.flushTaskEvents();
    planner.reconcileWorkerRoutes(s,{navVersion:nav.version});
    const plan=planner.planIfNeeded(s.elapsed);
    if(plan!==null){
      planner.commitTaskBatchToState(s,plan,{navVersion:nav.version,...(planner.nativeGameExecutionState?.()===1||s.workers.some(w=>w.nativeRouteAdmission==='pending-farm-arrival-resources'||w.nativeRouteAdmission==='pending-idle-resources'||w.nativeRouteAdmission==='pending-stroll-resources')?{pendingResources:true}:{})});
      planner.reconcileWorkerRoutes(s,{navVersion:nav.version});
    }
    return;
  }
  const idle=s.workers.filter(w=>w.status==='idle'&&!w.taskId&&!w.incapacitated&&!contractExpired(w,s))
    .map(w=>`${w.id}:${w.centerId}`).join('|');
  const sectors=nav.spatialSectorRevision?.(.28,true)??0;
  const wait=taskPlanWaits.get(s);
  const taskRevision=taskPlanningRevision(s);
  const wakes=[];
  if(!wait)wakes.push('initial');
  else{
    if(wait.tasks!==s.tasks||wait.length!==s.tasks.length)wakes.push('queue');
    if(wait.taskRevision!==taskRevision)wakes.push('lease');
    if(wait.idle!==idle)wakes.push('idle-workers');
    if(wait.topology!==nav.version)wakes.push('topology');
    if(wait.sectors!==sectors)wakes.push('sector-residency');
    if(s.elapsed>=wait.retryAt)wakes.push('bounded-retry');
  }
  if(!nav.forcePlanningPoll&&!wakes.length){
    nav.planningObserver?.({kind:'taskDeferred',actorId:null,elapsed:s.elapsed});
    return;
  }
  nav.planningObserver?.({kind:'taskWake',actorId:null,elapsed:s.elapsed,reasons:wakes});
  nav.planningObserver?.({kind:'taskPass',actorId:null,elapsed:s.elapsed});
  let deferred=taskCandidateWaits.get(s);
  if(!deferred){deferred=new Map();taskCandidateWaits.set(s,deferred);}
  if(deferred.size>Math.max(128,s.tasks.length*2)){
    const active=new Set(s.tasks.map(t=>t.id));
    for(const id of deferred.keys())if(!active.has(id))deferred.delete(id);
  }
  reserveTasks(s,(w,t,target)=>{
    if(s.time>=profile(w).end)return false;
    let byWorker=deferred.get(t.id);
    const previous=byWorker?.get(w.id);
    if(!nav.forcePlanningPoll&&!nav.forceTaskCandidatePoll&&previous&&previous.topology===nav.version&&
      previous.sectors===sectors&&previous.kind===t.kind&&
      previous.targetX===target.x&&previous.targetZ===target.z&&
      Math.hypot(previous.workerX-w.x,previous.workerZ-w.z)<.5&&
      s.elapsed<previous.retryAt){
      nav.planningObserver?.({kind:'taskCandidateDeferred',actorId:w.id,elapsed:s.elapsed,taskId:t.id});
      // The prior failed point is waiting for an event, not a fresh proof that
      // the task is currently blocked at this worker's moving position.
      return null;
    }
    nav.planningObserver?.({kind:'taskCandidate',actorId:w.id,elapsed:s.elapsed,taskId:t.id});
    const route=taskRouteWhenKnown(()=>t.kind==='repair'?repairRoute(w,target,nav):
      t.kind==='initial'||t.kind==='water'?wateringRoute(w,target,nav):
        (nav.workerPath?nav.workerPath(w,target,.28,null):nav.path(w,target,.28,null,true)));
    nav.planningObserver?.({kind:'taskCandidateResult',actorId:w.id,elapsed:s.elapsed,
      taskId:t.id,outcome:route===undefined?'unknown':route?'found':'blocked'});
    if(route)byWorker?.delete(w.id);
    else{
      if(!byWorker){byWorker=new Map();deferred.set(t.id,byWorker);}
      byWorker.set(w.id,{topology:nav.version,sectors,kind:t.kind,
        targetX:target.x,targetZ:target.z,workerX:w.x,workerZ:w.z,
        retryAt:s.elapsed+ROUTE_RETRY_SECONDS});
    }
    return route===undefined?null:route;
  },(w,t,target,route)=>{
    if(nav.forceRouteRebuild)return;
    const interaction=t.kind==='repair'||t.kind==='initial'||t.kind==='water';
    const destination=interaction?route.destination:target;
    w.path=interaction?route.path:route;
    if(interaction)w.taskApproach={taskId:t.id,destination};
    w.destinationId=destination.id;
    w.pathVersion=nav.version;
  });
  taskPlanWaits.set(s,{tasks:s.tasks,length:s.tasks.length,
    taskRevision:taskPlanningRevision(s),
    idle:s.workers.filter(w=>w.status==='idle'&&!w.taskId&&!w.incapacitated&&!contractExpired(w,s))
      .map(w=>`${w.id}:${w.centerId}`).join('|'),
    topology:nav.version,sectors,retryAt:s.elapsed+ROUTE_RETRY_SECONDS});
}
function reconcileNativeIntents(s,nav){
  if(nav.intentTaskPlanner?.needsReconciliation(nav.version)){
    nav.intentTaskPlanner.flushWorldEvents();
    nav.intentTaskPlanner.flushTaskEvents();
    nav.intentTaskPlanner.reconcileNavigationRevision(s,nav.version);
    nav.intentTaskPlanner.reconcileWorkerRoutes(s,{navVersion:nav.version});
  }
}
function nativeCompletedFarmArrival(worker,planner){
  if(worker.nativeRouteAdmission!=='native-farm-arrival')return null;
  const execution=planner?.nativeFarmArrivalRouteExecution?.(worker.id);
  return execution?.arrived===true&&execution.running===false&&execution.currentSpeed===0&&execution.executedThrough>=execution.binding.reference.endTime?execution:null;
}
function expireNativeWorkerContracts(s,nav){
  const planner=nav.intentTaskPlanner;
  for(const w of s.workers)if(contractExpired(w,s)||s.time>=profile(w).end){
    if(w.status==='arriving'&&w.nativeRouteAdmission==='pending-farm-arrival-resources')planner.requestNativeFarmHome(s,w);
    else if(w.status==='arriving'&&w.nativeRouteAdmission==='native-farm-arrival'&&!nativeCompletedFarmArrival(w,planner)){if(!planner.projectNativeFarmArrivalExecution(s,w))throw Error('Expired Farm has no current native body');if(planner.nativeWorkerTaskEligible?.(w.id))notifyWorkerPlanningChange(s,w);}
    else if(w.status==='arriving'&&(w.nativeRouteAdmission==='native-farm-arrival-held'||nativeCompletedFarmArrival(w,planner)))planner.requestNativeFarmHome(s,w);
    else if(w.status==='waiting-task'&&w.nativeRouteAdmission==='pending-resources')planner.requestNativePendingTaskHome?.(s,w);
    else if(w.status==='walking'&&w.nativeRouteAdmission==='native-task'&&planner.nativeTaskReplanWaiting?.(w.id))planner.requestNativeBlockedTaskHome(s,w);
    else if(w.status==='idle'&&(w.nativeRouteAdmission==='pending-idle-resources'||w.nativeRouteAdmission==='pending-stroll-resources'||planner.nativeInitialIdleBodyState?.(w.id)||planner.nativeIdleCycleExecution?.(w.id)||planner.nativeIdleStrollHeldExecution?.(w.id)||planner.nativeIdleStrollExecution?.(w.id)?.arrived||planner.nativeSettledWorkerExecution?.(w.id)))planner.requestNativeIdleHome(s,w);
  }
}
function nativeReturnBoundarySupported(state,w,planner){
  const settled=planner.nativeSettledWorkerExecution?.(w.id);
  return w.incapacitated&&(planner.encounterRecoveryCurrent?.(state,w)||!!planner.projectEncounterHome?.(state,w))||
    w.status==='home'&&planner.nativeWorkerHomeInactive?.(w.id)||
    !!planner.nativeHomeRouteExecution?.(w.id)||
    w.nativeRouteAdmission==='pending-raid-flight-resources'&&
      (returningFromShift(state,w)||planner.nativeRaidFlightMember?.(state,state.raid?.animals[0])===w)&&
      planner.nativeHomeRequestReference?.(w.id)?.version===2||
    w.status==='waiting-task'&&w.nativeRouteAdmission==='pending-resources'&&!!planner.nativePendingTaskHomeSource?.(state,w)||
    w.status==='walking'&&w.nativeRouteAdmission==='native-task'&&!!planner.nativeTaskReturnSource?.(w.id)||
    w.status==='acting'&&w.nativeRouteAdmission==='native-action'&&!!planner.nativeTaskActionExecution?.(w.id)||
    w.status==='carrying'&&w.nativeRouteAdmission==='native-delivery'&&!!planner.nativeDeliveryExecution?.(w.id)||
    w.status==='carrying'&&w.nativeRouteAdmission==='pending-delivery-resources'&&!!planner.restoredDeliveryRequestReference?.(w.id)||
    w.status==='arriving'&&!w.taskId&&w.nativeRouteAdmission==='pending-farm-arrival-resources'&&!!(planner.nativeFarmArrivalRequestReference?.(w.id)??planner.nativeFarmArrivalDeclarationReference?.(w.id))||
    w.nativeRouteAdmission==='native-farm-arrival-held'&&w.status==='arriving'&&!w.taskId&&!!planner.nativeFarmArrivalHeldExecution?.(w.id)||
    w.status==='arriving'&&!w.taskId&&w.nativeRouteAdmission==='native-farm-arrival'&&!!planner.nativeFarmArrivalRouteExecution?.(w.id)||
    w.nativeRouteAdmission==='pending-home-resources'&&!!(planner.nativeHomeRequestReference?.(w.id)??planner.nativeHomeDeclarationReference?.(w.id))||
    w.nativeRouteAdmission==='pending-idle-resources'&&w.status==='idle'&&!w.taskId&&!!planner.nativeInitialIdleRequestReference?.(w.id)||
    w.nativeRouteAdmission==='pending-stroll-resources'&&w.status==='idle'&&!w.taskId&&!!planner.nativeIdleStrollRequestReference?.(w.id)||
    w.nativeRouteAdmission==='native-idle-stroll'&&w.status==='idle'&&!w.taskId&&!!(planner.nativeIdleStrollHeldExecution?.(w.id)??(typeof planner.nativeIdleStrollStopRequest==='function'&&planner.nativeIdleStrollExecution?.(w.id)))||
    w.nativeRouteAdmission==='native-idle'&&w.status==='idle'&&!w.taskId&&!!(planner.nativeInitialIdleBodyState?.(w.id)||planner.nativeIdleCycleExecution?.(w.id))||
    !!settled&&(settled.binding.reference.home&&w.status==='returning'||w.status==='idle'&&!w.taskId&&!w.nativeRouteAdmission);
}
// A worker's clearance disc has entered the village doorway once its center
// is within one body radius of the entry. Requiring the exact point can trap
// the first person in a queue: the final centimeter would overlap the person
// behind them, even though the terrain and doorway are open.
export function workerAtVillageEntry(worker,entry,nav){
  const radius=worker.radius??.28;
  if(dist(worker,entry)>radius+1e-9)return false;
  return nav.workerMotionClear?.(worker,entry,radius)??
    nav.segmentClear?.(worker,entry,radius,null,true)??false;
}
const taskActionDuration=(kind,speed)=>(kind==='initial'?7.2:kind==='water'?3.4:kind==='harvest'?3.6:kind==='repair'?3.8:1)/speed;

export function advanceWorkerFarmArrival(s,w,center,dt,nav,{urgent=false,workerProfile=null}={}){
  let mark=workerProfile?performance.now():0;
  const arrival={...center,...centerServicePoint(center,s,.8),id:`arrival-${center.id}`};
  if(workerProfile){workerProfile.arrivalPoint+=performance.now()-mark;mark=performance.now();}
  const reached=walkTo(s,w,arrival,dt,nav,{motion:{urgent}});
  if(workerProfile){workerProfile.arrivalWalk+=performance.now()-mark;mark=performance.now();}
  // Several paid workers share one authored center entrance. Reaching its
  // clear approach zone is sufficient when a coworker occupies the exact point.
  const nearEntrance=w.path?.length>0&&w.destinationId===arrival.id&&
    w.pathVersion===nav.version&&dist(w,arrival)<=2&&
    (nav.segmentClear?.(w,arrival,w.radius??.28,null,true)??false);
  if(workerProfile)workerProfile.arrivalEntrance+=performance.now()-mark;
  return reached||nearEntrance;
}

function updateWorkers(s,dt,nav) {
  let civilArrival=null;
  nav.dynamicBodies?.sync(s);
  const reserve=()=>{if(!nav.tickProfile)return reserveAvailableTasks(s,nav);const started=performance.now();try{return reserveAvailableTasks(s,nav);}finally{nav.tickProfile.reservations+=performance.now()-started;}};
  reconcileNativeIntents(s,nav);
  // Task removals/rebuilds replace the array; enqueues change its length.
  // Unchanged queues can reuse their index while reservation fields stay live.
  const findPlant=workerEntityLookup(()=>s.plants,{reuse:true,appendOnly:true}),findCrate=workerEntityLookup(()=>s.crates,{reuse:true,appendOnly:true}),findTask=workerEntityLookup(()=>s.tasks,{reuse:true});
  let idlePlants;
  let idleBodies;
  let walkingCandidates;
  // One ambient walker is cheaper with a scan, even in a large paid crew.
  // Count only when an idle call actually occurs; the threshold avoids bucket
  // construction when there are too few queries to amortize it.
  const bodyIndex=()=>{
    if(s.workers.length<96)return null;
    walkingCandidates??=s.workers.reduce((n,w)=>n+Number(w.idleState?.mode==='walk'&&
      (w.status==='idle'||w.status==='waiting')),0);
    return walkingCandidates>=Math.max(48,Math.ceil(s.workers.length/4))?
      (idleBodies??=createWorkerBodyIndex(s.workers)):null;
  };
  const newArrivals=[];
  const nativeTasks=!!nav.intentTaskPlanner;
  const nativeExecutionActive=nav.intentTaskPlanner?.nativeGameExecutionState?.()===1;
  if(!s.raid&&s.time<300)for(const w of s.workers){
    if(w.status!=='arriving'||w.raidReturn||w.incapacitated||w.fallRemaining>0||w.recovery||contractExpired(w,s)||s.time>=profile(w).end)continue;
    if(!s.structures.some(c=>c.id===w.centerId&&operational(c)))continue;
    if(!nativeTasks)w.status='idle';
    newArrivals.push(w);
  }
  // New contracts reserve from their actual village position before any idle
  // motion. Returning raid survivors retain the existing arrival sequence.
  if(newArrivals.length){
    reserve();
    if(!nativeTasks)for(const w of newArrivals)if(!w.taskId)w.status='arriving';
  }
  // Small crews retain direct queries; amortize bookkeeping only in large farms.
  const urgency=s.workers.length>=64?createUrgencyPass(s):null;
  for(const w of s.workers) {
    const workerProfile=nav.tickProfile,workerStatus=workerProfile?w.status:null,workerStart=workerProfile?performance.now():0;
    try {

      const planner=nav.intentTaskPlanner;
      // A returning worker keeps its reserved body while down. The ordinary
      // return route takes over when the in-place rise has finished.
      const stationary=w.incapacitated&&w.nativeRouteAdmission==='pending-raid-flight-resources'&&returningFromShift(s,w);
      const ownedRecovery=!stationary&&planner?.encounterRecoveryCurrent?.(s,w);
      const preparedRecovery=ownedRecovery?prepareWorkerRecovery(w,dt,nav):null;
      if(preparedRecovery?.destination&&!nav.nativeFarmBirthContact?.finishGetUp(s,w,preparedRecovery))
        planner.finishEncounterRecovery(s,w,preparedRecovery);
      const woundedHome=w.incapacitated&&['pending-home-resources','native-home'].includes(w.nativeRouteAdmission)||
        w.recoveryExitRemaining>0&&['pending-raid-flight-resources','native-home'].includes(w.nativeRouteAdmission)&&planner?.nativeHomeRequestReference?.(w.id)?.flightRecoveryHit;
      if(!woundedHome&&(ownedRecovery?applyWorkerRecovery(w,preparedRecovery):advanceWorkerRecovery(w,dt,nav,stationary))){
        if(preparedRecovery?.destination&&!nav.nativeFarmBirthContact?.requestHome(s,w))planner.requestEncounterHome?.(s,w);
        if(!w.fallRemaining&&!w.recovery){
          if(stationary)delete w.recoveryExitRemaining;
          notifyWorkerPlanningChange(s,w);
        }
        continue;
      }
      const p=profile(w),center=s.structures.find(c=>c.id===w.centerId),village=s.villages.find(v=>v.id===w.villageId);
      // Physical initialization may precede the first causal clock. A saved
      // Home still waits for admission and must never enter the legacy mover.
      if(w.nativeRouteAdmission==='pending-farm-arrival-resources'){const held=nav.intentTaskPlanner?.projectNativeFarmArrivalRequest(s,w)??nav.intentTaskPlanner?.projectNativeFarmArrivalDeclaration(s,w);if(!held)throw Error('Pending farm arrival has no current native source');continue;}
      if(w.nativeRouteAdmission==='native-farm-arrival-held'){if(!nativeExecutionActive||!nav.intentTaskPlanner?.projectNativeFarmArrivalExecution(s,w))throw Error('Held farm arrival has no current native body');continue;}
      if(w.nativeRouteAdmission==='native-farm-arrival'){if(!nativeExecutionActive||!nav.intentTaskPlanner.projectNativeFarmArrivalExecution(s,w))throw Error('Farm arrival requires its actual native body');continue;}
      if(w.nativeRouteAdmission==='pending-stroll-resources'){const held=nativeExecutionActive?nav.intentTaskPlanner?.projectNativeIdleStrollRequest?.(s,w):nav.intentTaskPlanner?.projectNativeIdleStrollDeclaration?.(s,w);if(!held)throw Error('Pending restored stroll has no current native source');continue;}
      if(w.nativeRouteAdmission==='native-idle-stroll'){if(!nativeExecutionActive||!nav.intentTaskPlanner?.projectNativeIdleStroll?.(s,w))throw Error('Native restored stroll has no current native body');continue;}
      if(w.nativeRouteAdmission==='pending-idle-resources'){const held=nativeExecutionActive?nav.intentTaskPlanner?.projectNativeInitialIdleRequest(s,w):nav.intentTaskPlanner?.projectNativeInitialIdleDeclaration(s,w);if(!held)throw Error('Pending initial Idle has no current native source');continue;}
      if(w.nativeRouteAdmission==='native-idle'){if(!nativeExecutionActive||!(nav.intentTaskPlanner?.projectNativeIdleCycle?.(s,w)||nav.intentTaskPlanner?.projectNativeInitialIdleBody(s,w)))throw Error('Native initial Idle has no current body owner');continue;}
      if(nav.intentTaskPlanner?.projectRaidFlightStop?.(s,w))continue;
      if(w.nativeRouteAdmission==='pending-home-resources'||w.nativeRouteAdmission==='pending-raid-flight-resources'&&(returningFromShift(s,w)||nav.intentTaskPlanner?.nativeRaidFlightMember?.(s,s.raid?.animals[0])===w)){if(nativeExecutionActive&&!nav.intentTaskPlanner?.projectNativeHomeExecution(s,w))throw Error('Pending Home has no current native source');continue;}
      if(nativeExecutionActive&&w.nativeRouteAdmission==='native-home'){
        const execution=nav.intentTaskPlanner?.projectNativeHomeExecution(s,w);
        if(!execution)throw Error('Native Home has no current execution projection');
        if(execution.arrived&&!w.recoveryExitRemaining&&(!s.raid&&w.status==='returning'||returningFromShift(s,w)))civilArrival=w;
        continue;
      }
      if(nativeExecutionActive&&w.status==='returning'&&nav.intentTaskPlanner?.nativeSettledWorkerExecution?.(w.id)?.binding.reference.home){if(!nav.intentTaskPlanner.projectNativeSettledWorkerExecution(s,w))throw Error('Native pending Home has no current execution projection');continue;}
      if(['fleeing','returning','incapacitated'].includes(w.status)) {
        const home={...(village.entry??village),id:`home-${village.id}`};
        if(nav.intentTaskPlanner&&workerAtVillageEntry(w,home,nav)){
          nav.intentTaskPlanner?.finishHomeIntent?.(w.id);
          // Complete the remaining sub-radius step as part of entering the
          // building. The worker ceases to be a dynamic obstacle immediately.
          w.x=home.x;w.z=home.z;w.path=[];w.status='home';
          notifyWorkerPlanningChange(s,w);
          continue;
        }
        const nativeHome=nav.intentTaskPlanner?.planHomeRoute?.(s,w,home,nav.version);
        if(nativeHome?.status==='found'){
          w.path=nativeHome.path;w.destinationId=home.id;
          w.pathVersion=nav.version;
        }else if(nav.intentTaskPlanner?.homeRouteActive?.(w.id)&&w.path)
          w.pathVersion=nav.version;
        const native=nav.intentTaskPlanner?.homeRouteActive?.(w.id)??false;
        const reached=walkTo(s,w,home,dt,nav,{
          motion:{flight:w.incapacitated||w.status==='fleeing',slow:w.incapacitated},
          externallyPlanned:native});
        if(reached){
          nav.intentTaskPlanner?.finishHomeIntent?.(w.id);
          w.status='home';notifyWorkerPlanningChange(s,w);
        }else if(native&&!w.path)nav.intentTaskPlanner?.finishHomeIntent?.(w.id);
        continue;
      }
      if(w.status==='home')continue;
      if(w.status==='waiting'&&!center&&!s.raid&&!contractExpired(w,s)&&s.time<p.end){updateIdle(w,{...(village.entry??village),id:village.id},dt,nav,s.seed,s.structures,s,bodyIndex);continue;}
      if(w.status!=='idle')cancelIdle(w);
      if(!center||!operational(center)) {if(center&&!contractExpired(w,s)&&s.time<p.end)w.displacedDay??=s.day;cancelIdle(w);releaseTask(s,w);if(w.crateId)dropCarriedCrate(s,w);w.status='returning';w.path=null;notifyWorkerPlanningChange(s,w);continue;}
      const ended=contractExpired(w,s)||s.time>=p.end;
      if(nativeExecutionActive&&nav.intentTaskPlanner?.nativeSettledWorkerExecution?.(w.id)){
        if(ended)throw Error('Native idle contract transition requires prepared Home resources');if(!nav.intentTaskPlanner.projectNativeSettledWorkerExecution(s,w))throw Error('Native idle has no current execution projection');continue;
      }
      if(ended&&w.nativeRouteAdmission==='native-task'){
        if(!nativeExecutionActive||!nav.intentTaskPlanner?.nativeTaskReturnSource?.(w.id))throw Error('Expired Task lost its executed source');
        const execution=nav.intentTaskPlanner.projectNativeTaskExecution(s,w);
        if(!execution)throw Error('Expired Task lost its executed projection');
        if(execution.arrived)nav.intentTaskPlanner.requestNativeCompletedTaskHome(s,w);
        continue;
      }
      if(ended&&nativeExecutionActive&&w.nativeRouteAdmission==='pending-resources'&&
         nav.intentTaskPlanner.nativePendingTaskHomeSource?.(s,w)?.waitingHome)continue;
      if(ended&&!['acting','carrying'].includes(w.status)) {cancelIdle(w);releaseTask(s,w);w.status='returning';w.path=null;notifyWorkerPlanningChange(s,w);continue;}
      if(w.status==='arriving') {
        const urgent=!w.raidReturn&&(urgency?urgency.urgent(w):urgentWork(s,w));
        if(advanceWorkerFarmArrival(s,w,center,dt,nav,{urgent,workerProfile})){
          w.path=null;w.destinationId=null;w.status='idle';w.raidReturn=false;
          notifyWorkerPlanningChange(s,w);
        }
        continue;
      }
      if(w.status==='carrying') {
        if(w.nativeRouteAdmission==='pending-delivery-resources'){
          if(!nativeExecutionActive||!nav.intentTaskPlanner.restoredDeliveryRequestReference(w.id))throw Error('Native delivery lost its pending restore request');
          continue;
        }
        if(w.nativeRouteAdmission==='native-delivery'){if(!nativeExecutionActive||!nav.intentTaskPlanner.projectNativeDeliveryExecution(s,w))throw Error('Native delivery has no current execution projection');continue;}
        const crate=findCrate(w.crateId);
        if(!crate){w.crateId=null;w.status='idle';notifyWorkerPlanningChange(s,w);continue;}
        if(w.deliveryApproach?.crateId!==crate.id||w.deliveryApproach?.centerId!==center.id||!Number.isFinite(w.deliveryApproach?.x)||!Number.isFinite(w.deliveryApproach?.z)){
          const source=findPlant(crate.sourcePlantId)??crate;
          w.deliveryApproach={...centerDeliveryPoint(center,source,s),crateId:crate.id,centerId:center.id};w.path=null;
        }
        const delivered=walkTo(s,w,{...w.deliveryApproach,id:`delivery-${center.id}-${crate.id}`},dt,nav,{motion:{carrying:true}});
        crate.x=w.x;crate.z=w.z;
        if(delivered) {
          const extraIncome=settleMultiplyPower(s,crate);transact(s.ledger,`deliver:${crate.id}`,add(crate.value,extraIncome));crate.multiplyIncome=extraIncome;crate.delivered=true;crateBecameInactive(s.crates);crate.carrierId=null;w.crateId=null;w.deliveryApproach=null;w.status=ended?'returning':'idle';w.path=null;notifyWorkerPlanningChange(s,w);emit(s,'CrateDelivered',{workerId:w.id,targetId:crate.id,species:crate.species,multiplyIncome:crate.multiplyIncome});
          s.tutorial.harvestCompleted=true;
          if(s.tutorial.step==='observe'||s.tutorial.step==='harvest'){s.tutorial.step='done';if(!s.tutorial.basicSkipped)emit(s,'TutorialCompleted',{workerId:w.id,targetId:crate.id});}
        }
        continue;
      }
      const t=findTask(w.taskId);
      if(!t) {
        if(w.status!=='idle'){w.status='idle';notifyWorkerPlanningChange(s,w);}
        if(s.tasks.some(task=>task.centerId===w.centerId&&!task.workerId))cancelIdle(w);
        else {idlePlants??=activeCrops(s.plants);updateIdle(w,idleFarmAnchor(s,w,center,idlePlants),dt,nav,s.seed,s.structures,s,bodyIndex);}
        continue;
      }
      const target=findPlant(t.targetId)??findCrate(t.targetId)??s.structures.find(e=>e.id===t.targetId);
      if(!target || ('alive' in target&&(!target.alive||target.blessing))) {replaceTasks(s,s.tasks.filter(q=>q.id!==t.id));w.taskId=null;w.status='idle';w.path=null;notifyWorkerPlanningChange(s,w);continue;}
      if(nativeExecutionActive){
        const action=nav.intentTaskPlanner.projectNativeTaskActionExecution(s,w);
        if(action){
          // Completion is a native fact, not an effects/resource grant. Keep
          // the body and task while consequences await their admission.
          continue;
        }
        if(w.status==='acting'||w.nativeRouteAdmission==='native-action')throw Error('Native task has no current action projection');
      }
      if(w.status==='walking') {
        const executed=nativeExecutionActive?nav.intentTaskPlanner.projectNativeTaskExecution(s,w):null;
        if(executed){
          if(executed.arrived){
            const heading=t.kind==='initial'||t.kind==='water'?Math.atan2(target.x-w.x,target.z-w.z):w.heading;
            if(!nav.intentTaskPlanner.requestNativeTaskActionResources(w.id,{kind:t.kind,duration:t.kind==='repair'?0:taskActionDuration(t.kind,p.speed),heading}))throw Error('Native task arrival could not request its action resources');
          }
          // An executed arrival still owns its body. Resource preparation must
          // precede action admission and the existing task consequences.
          continue;
        }
        if(nativeExecutionActive)throw Error('Native task has no current execution projection');
        let destination=target;
        if(t.kind==='repair'){
          if(w.taskApproach?.taskId!==t.id||w.path===null){
            if(nativeTasks){
              nav.intentTaskPlanner.requestReroute(s,w);
              w.status='waiting-task';notifyWorkerPlanningChange(s,w);continue;
            }
            nav.planningObserver?.({kind:'assignedRouteRebuild',actorId:w.id,elapsed:s.elapsed,taskId:t.id});
            const route=taskRouteWhenKnown(()=>repairRoute(w,target,nav));
            if(!route){releaseTask(s,w);w.status='idle';notifyWorkerPlanningChange(s,w);continue;}
            w.taskApproach={taskId:t.id,destination:route.destination};w.path=route.path;w.destinationId=route.destination.id;w.pathVersion=nav.version;
          }
          destination=w.taskApproach.destination;
        }else if(t.kind==='initial'||t.kind==='water'){
          if(w.taskApproach?.taskId===t.id&&w.path&&
            w.pathVersion!==nav.version)
            retainRouteAfterWallChange(w,w.taskApproach.destination,nav);
          if(w.taskApproach?.taskId!==t.id||w.path===null||w.pathVersion!==nav.version){
            if(nativeTasks&&w.pathVersion!==nav.version&&w.path)continue;
            if(nativeTasks){
              nav.intentTaskPlanner.requestReroute(s,w);
              w.status='waiting-task';notifyWorkerPlanningChange(s,w);continue;
            }
            nav.planningObserver?.({kind:'assignedRouteRebuild',actorId:w.id,elapsed:s.elapsed,taskId:t.id});
            const route=taskRouteWhenKnown(()=>wateringRoute(w,target,nav));
            if(!route){releaseTask(s,w);w.status='idle';notifyWorkerPlanningChange(s,w);continue;}
            w.taskApproach={taskId:t.id,destination:route.destination};w.path=route.path;w.destinationId=route.destination.id;w.pathVersion=nav.version;
          }
          destination=w.taskApproach.destination;
        }
        if(walkTo(s,w,destination,dt,nav,{externallyPlanned:nativeTasks,
          motion:{urgent:(urgency?urgency.urgent(w):urgentWork(s,w))}})) {
          if(t.kind==='repair'){completeTask(s,w,t,target,nav);urgency?.invalidate();continue;}
          if(t.kind==='initial'||t.kind==='water')w.heading=Math.atan2(target.x-w.x,target.z-w.z);
          w.status='acting';w.actionRemaining=taskActionDuration(t.kind,p.speed);
          nav.intentTaskPlanner?.markActionActive(w.id);
          notifyWorkerPlanningChange(s,w);
        }else if(w.path===null){
          if(nativeTasks){
            nav.intentTaskPlanner.requestReroute(s,w);
            w.status='waiting-task';notifyWorkerPlanningChange(s,w);
          }
          else {releaseTask(s,w);w.status='idle';notifyWorkerPlanningChange(s,w);}
        }
      } else if(w.status==='acting') {
        if(t.kind==='repair'){completeTask(s,w,t,target,nav);urgency?.invalidate();continue;}
        w.actionRemaining-=dt;if(w.actionRemaining<=0)completeTask(s,w,t,target,nav);
      }
    } finally {urgency?.changed(w);idleBodies?.update(w);nav.dynamicBodies?.update(w,0);if(workerProfile)workerProfile.byStatus[workerStatus]=(workerProfile.byStatus[workerStatus]??0)+performance.now()-workerStart;}
  }
  reserve();
  return civilArrival;
}
function closeNight(s) {
  if(s.awakenings?.enabled!==false)evaluateAwakeningDay(s,{emit:(type,detail)=>emit(s,type,detail),notice:(text,metadata)=>notice(s,text,null,metadata)});
  s.completedNights++;s.time=0;s.day++;
  if(s.awakenings?.enabled!==false)startAwakeningDay(s);
  retireFarmHistory(s);
  s.tutorial.shownToday={day:s.day,ids:[]};
  const previousWorkers=s.workers;
  s.workers=s.workers.filter(w=>w.status!=='home');
  notifyWorkerPlanningRoster(s,previousWorkers,s.workers);
  for(const w of s.workers){
    w.contractDay??=s.day-1;w.runRemaining=dailyRunMetres();w.running=false;
    w.recovering=s.day<=(s.people.find(p=>p.id===w.personId)?.recoveryUntil??0);
    if(!['acting','carrying','fleeing','returning','incapacitated'].includes(w.status)){releaseTask(s,w);w.status='returning';w.path=null;notifyWorkerPlanningChange(s,w);}
    else notifyWorkerPlanningChange(s,w);
  }
  applyEvent(s);s.eventPlan=null;s.nightPlan=null;
  if(compare(s.ledger.balance,rational(dawnMinimum(s)))<0){s.result='defeat';notice(s,'El sol vuelve, pero el poblado no puede costear otra jornada.');emit(s,'GameOver');return;}
  if(s.completedNights>=100&&!s.postgame){s.result='victory';emit(s,'CampaignWon');return;}
  for(const plant of activeCrops(s.plants))if(plant.alive)plant.centerId=nearest(s.structures.filter(operational),plant)?.id??null;
  s.hiringPaidDay=null;rebuildTasks(s);pause(s,'hiring');emit(s,'Dawn',{completedNights:s.completedNights,result:s.result??null});
}
export function continuePostgame(s) {if(s.result!=='victory')return;s.result=null;s.postgame=true;s.nightPlan=null;s.dayPlan=null;pause(s,'hiring');emit(s,'PostgameStarted');}
export function previewVillage(s,culture,x,z,payload,nav) {
  if(!CULTURES.includes(culture))throw new Error('Cultura desconocida');
  if(culture!==s.culture)throw new Error('El nuevo poblado debe conservar la cultura de la partida');
  const resolved=resolveFluidPlacement(nav,(px,pz)=>villageLayout(payload,px,pz),x,z),buildings=resolved.shapes,checks=resolved.checks;
  x=resolved.x;z=resolved.z;
  const entry=checks.every(c=>c.valid)?findVillageEntry(nav,buildings,x,z):null;
  return {culture,x,z,buildings,entry,cost:villageCost(s.villages.length+1),valid:checks.every(c=>c.valid)&&!!entry,suppress:[...new Set(checks.flatMap(c=>c.suppress??[]))],reason:checks.find(c=>!c.valid)?.reason??(!entry?'El poblado no tiene una salida transitable':undefined)};
}
export function foundVillage(s,id,culture,x,z,payload,nav,{preparedCenters=null,preparedSite=null}={}) {
  return commit(s,id,'village',()=>{
    // Replayed commands must stop before validating their already occupied site.
    // New confirmations still revalidate the complete layout before charging.
    const preview=preparedSite?{...preparedSite,valid:true,cost:villageCost(s.villages.length+1)}:
      previewVillage(s,culture,x,z,payload,nav);
    if(!preview.valid)throw new Error(preview.reason);x=preview.x;z=preview.z;
    const centers=s.structures.filter(operational);
    if(preparedCenters!==null&&(!Array.isArray(preparedCenters)||preparedCenters.length!==centers.length||preparedCenters.some((p,i)=>!p||p.id!==centers[i].id||typeof p.villageId!=='string'&&p.villageId!==null||typeof p.culture!=='string'&&p.culture!==null)))throw Error('Invalid prepared village centers');
    ensurePurchaseBudget(s,preview.cost);transact(s.ledger,id,rational(-preview.cost));s.villages.push({id:`village-${s.nextId++}`,culture,x,z,buildings:preview.buildings,entry:preview.entry});s.suppressed.push(...preview.suppress);
    nav.setState(s);
    if(preparedCenters!==null){for(let i=0;i<centers.length;i++){const center=centers[i],prepared=preparedCenters[i];if(prepared.culture!==null)center.culture=prepared.culture;if(prepared.villageId!==null)center.villageId=prepared.villageId;}}
    else for(const center of centers) {
      const departure=centerServicePoint(center,s);
      const nearestRoute=nearestVillageRoute(nav,departure,s.villages);
      if(nearestRoute){center.culture??=centerCulture(center,s);center.villageId=nearestRoute.v.id;}
    }
    emit(s,'VillageFounded',{culture,x,z,targetId:s.villages.at(-1).id,presentation:{x,z}});
  });
}
export function nightEntryPending(s){const plan=activeRaidEntryPlan(s);return !s.result&&!!plan?.group?.length&&!plan.done&&s.time>=plan.at;}
function clockBoundaries(s){
  return [250,300,600,...(s.dayPlan&&!s.dayPlan.done?[s.dayPlan.at]:[]),...(s.nightPlan&&!s.nightPlan.done?[s.nightPlan.at]:[])].filter(Number.isFinite);
}
function firstSpellExpiry(spells,bound=Infinity,except=null){
  return spells.reduce((first,spell)=>
    spell!==except&&spell.remaining>1e-9?Math.min(first,spell.remaining):first,bound);
}
function prepareClockEvents(s,nav){
  const wave=s.raid?.pendingWavePlan;
  if(wave&&!wave.done&&s.time>=wave.at)spawnRaid(s,wave,nav);
  if(s.time>=300 && !s.nightPlan){planNight(s);selectEvent(s);emit(s,'NightStarted');}
  if(s.dayPlan&&!s.dayPlan.done&&s.time>=s.dayPlan.at){s.dayPlan.done=s.postgame||spawnRaid(s,s.dayPlan,nav,true)!==false;}
  if(s.nightPlan&&!s.nightPlan.done&&s.time>=s.nightPlan.at&&(!s.dayPlan||activeRaidEntryPlan(s)!==s.dayPlan)){s.nightPlan.done=!s.nightPlan.group?.length||spawnRaid(s,s.nightPlan,nav)!==false;}
}
// Use integer microseconds for canonical session packets and calendar steps.
// Older saves and exact spatial endpoints can lie between two ticks.
// Preserve those cuts verbatim: rounding a partial receipt can lose a pause.
export function addClockTime(value,delta){
  const before=Math.round(value*1e6),change=Math.round(delta*1e6);
  if(before/1e6===value&&change/1e6===delta&&Number.isSafeInteger(before+change))
    return (before+change)/1e6;
  return value+delta;
}

export function tick(s,seconds,nav,{clockRate=1,expiringShield=null,centerRuin=null,solidWallRuin=null,nightHomeEndpoint=null,onInputCommitted=null,onInputBudgetComplete=null,onInputBudgetIncomplete=null}={}) {
  if(!Number.isFinite(seconds)||seconds<0)throw new Error('Paso temporal inválido');
  if(!Number.isFinite(clockRate)||clockRate<=0||clockRate>1000000)throw TypeError('Invalid native game clock rate');
  if(seconds>1e-9&&!s.pauses.length&&!s.result&&!nav.intentTaskPlanner&&s.workers.some(worker=>worker.nativeRouteAdmission!==undefined))throw Error('Native task state requires resource admission before legacy movement');
  let left=seconds,inputGrowthEnded=false;
  while(left>1e-9 && !s.pauses.length && !s.result) {
    for(const worker of s.workers){
      if(worker.nativeRouteAdmission==='pending-farm-arrival-resources'){if(!nav.intentTaskPlanner?.projectNativeFarmArrivalDeclaration?.(s,worker))throw Error('Pending farm arrival has no current native declaration');}
      if(worker.nativeRouteAdmission==='pending-stroll-resources'&&!(nav.intentTaskPlanner?.projectNativeIdleStrollDeclaration?.(s,worker)||nav.intentTaskPlanner?.projectNativeIdleStroll?.(s,worker)))throw Error('Pending restored stroll has no current native declaration');
      if(worker.nativeRouteAdmission==='pending-idle-resources'&&!nav.intentTaskPlanner?.projectNativeInitialIdleDeclaration(s,worker)&&!nav.intentTaskPlanner?.projectNativeInitialIdleBody?.(s,worker))throw Error('Pending initial Idle has no current native declaration');
      if(worker.nativeRouteAdmission==='native-idle'&&!(nav.intentTaskPlanner?.projectNativeIdleCycle?.(s,worker)||nav.intentTaskPlanner?.projectNativeInitialIdleBody?.(s,worker)))throw Error('Native initial Idle has no current body owner');
      if(worker.nativeRouteAdmission==='native-idle-stroll'&&!nav.intentTaskPlanner?.projectNativeIdleStroll?.(s,worker))throw Error('Native Idle stroll has no current body owner');
      if(worker.nativeRouteAdmission==='native-farm-arrival'&&!nav.intentTaskPlanner?.projectNativeFarmArrivalExecution(s,worker))throw Error('Farm arrival has no current native body owner');
      if(worker.nativeRouteAdmission==='native-farm-arrival-held'&&!nav.intentTaskPlanner?.projectNativeFarmArrivalExecution(s,worker))throw Error('Held farm arrival has no current native body owner');
    }
    let nativeExecution=nav.intentTaskPlanner?.nativeGameExecutionState?.()??0;
    if(nativeExecution<0)throw Error('Native game execution still requires projection for this intention class');
    if(nativeExecution!==0||s.workers.some(w=>w.nativeRouteAdmission==='pending-farm-arrival-resources'||w.nativeRouteAdmission==='pending-idle-resources'||w.nativeRouteAdmission==='pending-stroll-resources')){
      // Commands received since the last step revoke/replace at the current
      // boundary, before the old timetable can move a body for another step.
      expireNativeWorkerContracts(s,nav);if(nativeExecution!==0){reconcileNativeIntents(s,nav);nav.intentTaskPlanner.flushTaskEvents();}
      nativeExecution=nav.intentTaskPlanner.nativeGameExecutionState();
    }
    if(nativeExecution<0)throw Error('Native game execution still requires projection for this intention class');
    if(nativeExecution===1&&(nav.dynamicBodies||s.raid&&!nativeCropCohortCurrent(s,nav.intentTaskPlanner,nav.nativeGuardianImpactCurrent)||s.workers.some(w=>
      !(w.incapacitated&&returningFromShift(s,w))&&!nav.intentTaskPlanner.encounterRecoveryCurrent?.(s,w)&&!nav.intentTaskPlanner.projectEncounterHome?.(s,w)&&!(w.status==='home'&&nav.intentTaskPlanner.nativeWorkerHomeInactive?.(w.id))&&(!(nav.intentTaskPlanner.projectRaidFlightStop?.(s,w))&&!((['native-home','pending-home-resources'].includes(w.nativeRouteAdmission)||w.nativeRouteAdmission==='pending-raid-flight-resources'&&(returningFromShift(s,w)||nav.intentTaskPlanner.nativeRaidFlightMember?.(s,s.raid?.animals[0])===w))&&nav.intentTaskPlanner.projectNativeHomeExecution(s,w))&&!(w.nativeRouteAdmission==='native-delivery'&&nav.intentTaskPlanner.projectNativeDeliveryExecution(s,w))&&!(w.nativeRouteAdmission==='pending-delivery-resources'&&nav.intentTaskPlanner.restoredDeliveryRequestReference(w.id))&&!(w.nativeRouteAdmission==='pending-farm-arrival-resources'&&(nav.intentTaskPlanner.projectNativeFarmArrivalRequest(s,w)||nav.intentTaskPlanner.projectNativeFarmArrivalDeclaration(s,w)))&&!(w.nativeRouteAdmission==='native-farm-arrival-held'&&nav.intentTaskPlanner.projectNativeFarmArrivalExecution(s,w))&&!(w.nativeRouteAdmission==='native-farm-arrival'&&nav.intentTaskPlanner.projectNativeFarmArrivalExecution(s,w))&&!(w.nativeRouteAdmission==='pending-idle-resources'&&nav.intentTaskPlanner.projectNativeInitialIdleRequest(s,w))&&!(w.nativeRouteAdmission==='pending-stroll-resources'&&nav.intentTaskPlanner.projectNativeIdleStrollRequest(s,w))&&!(w.nativeRouteAdmission==='native-idle-stroll'&&nav.intentTaskPlanner.projectNativeIdleStroll(s,w))&&!(nav.intentTaskPlanner.nativeIdleCycleExecution?.(w.id)&&nav.intentTaskPlanner.projectNativeIdleCycle(s,w))&&!(nav.intentTaskPlanner.nativeInitialIdleBodyState?.(w.id)&&nav.intentTaskPlanner.projectNativeInitialIdleBody(s,w))&&!(nav.intentTaskPlanner.nativeSettledWorkerExecution?.(w.id)&&nav.intentTaskPlanner.projectNativeSettledWorkerExecution(s,w))&&(!w.taskId||!['walking','waiting-task','acting'].includes(w.status)||w.status==='acting'&&(w.nativeRouteAdmission!=='native-action'||!nav.intentTaskPlanner.nativeTaskActionExecution(w.id))||w.crateId)||w.raidReturn&&!(w.nativeRefugeSequence&&['pending-farm-arrival-resources','native-farm-arrival'].includes(w.nativeRouteAdmission))||w.incapacitated||w.recovery||w.fallRemaining>0||contractExpired(w,s)&&!nav.intentTaskPlanner.nativeTaskReturnSource?.(w.id)&&!(w.status==='carrying'&&((w.nativeRouteAdmission==='native-delivery'&&nav.intentTaskPlanner.nativeDeliveryExecution(w.id))||(w.nativeRouteAdmission==='pending-delivery-resources'&&nav.intentTaskPlanner.restoredDeliveryRequestReference(w.id))))&&!(w.nativeRouteAdmission==='native-farm-arrival'&&nav.intentTaskPlanner.nativeFarmArrivalRouteExecution?.(w.id))&&!(w.nativeRouteAdmission==='native-idle-stroll'&&typeof nav.intentTaskPlanner.nativeIdleStrollStopRequest==='function'&&nav.intentTaskPlanner.nativeIdleStrollExecution?.(w.id))&&!nav.intentTaskPlanner.nativeSettledWorkerExecution?.(w.id)?.binding.reference.home&&!nav.intentTaskPlanner.nativeHomeRouteExecution?.(w.id)&&!(w.nativeRouteAdmission==='pending-home-resources'&&(nav.intentTaskPlanner.nativeHomeRequestReference?.(w.id)||nav.intentTaskPlanner.nativeHomeDeclarationReference?.(w.id)))))||s.structures.some(isActiveGateMechanism)&&!nav.projectNativeGateLeaves))throw Error('Native task game cohort contains an unsupported mover');
    prepareClockEvents(s,nav);
    // Version-1 saves can contain an active area without exposure bookkeeping.
    // Mark once on restoration; static plants need no per-frame exposure scan.
    for(const area of s.spells)if(area.kind==='multiply'&&area.remaining>0&&!area.exposureApplied)markMultiplyTargets(s,area);
    const previousTime=s.time;
    const clockEdges=clockBoundaries(s);
    const boundaries=clockEdges.filter(t=>t>s.time+1e-9).map(t=>t-s.time);
    const step=Math.min(left,.1,...boundaries,firstSpellExpiry(s.spells));left=addClockTime(left,-step);
    inputGrowthEnded=!!onInputBudgetIncomplete&&s.spells.length===1&&
      s.spells[0].kind==='growth'&&s.spells[0].remaining>0&&s.spells[0].remaining===step;
    const unroundedTime=Math.min(600,addClockTime(s.time,step)),nextTime=clockEdges.find(boundary=>Math.abs(unroundedTime-boundary)<1e-9)??unroundedTime;
    if(s.workers.some(w=>(nativeExecution===1||w.nativeRouteAdmission==='pending-farm-arrival-resources')&&nextTime>=profile(w).end&&!nativeReturnBoundarySupported(s,w,nav.intentTaskPlanner)))throw Error('Native task game cohort reached an unsupported return boundary');

    const arrival=addClockTime(s.elapsed,step);
    if(nativeExecution===1){
      nav.nativeFarmBirthContact?.prepare(s,arrival);
      nav.intentTaskPlanner.prepareHomeEncounterImpact?.(s,arrival,nav);
      nav.intentTaskPlanner.prepareCenterEncounterStep?.(s,arrival);
      nav.intentTaskPlanner.prepareEncounterExhaustion?.(s,arrival,nav);
      nav.intentTaskPlanner.advanceNativeGameExecution(arrival,{rate:clockRate});
    }
    s.elapsed=arrival;
    s.time=nextTime;
    if(nativeExecution===1||s.workers.some(w=>w.nativeRouteAdmission==='pending-farm-arrival-resources'||w.nativeRouteAdmission==='pending-idle-resources'||w.nativeRouteAdmission==='pending-stroll-resources'))expireNativeWorkerContracts(s,nav);
    for(const kind of Object.keys(s.cooldowns)) {
      if(kind!=='shield'&&kind!=='attack'){s.cooldowns[kind]=0;continue;}
      const remaining=addClockTime(s.cooldowns[kind],-step);
      s.cooldowns[kind]=remaining>1e-9?remaining:0;
    }
    for(const structure of s.structures)if(structure.status==='collapsing') {
      structure.collapseRemaining-=step;if(structure.collapseRemaining<=1e-9){if(structure===centerRuin?.center)centerRuin.consume();if(solidWallRuin?.walls.has(structure))solidWallRuin.consume(structure);structure.status='ruined';structure.hp=0;nav.setState(s);emit(s,'StructureRuined',{targetId:structure.id,structureKind:structure.kind,presentation:{x:structure.x,z:structure.z}});}
    }
    if(previousTime<300) {
      const growthStep=s.spells.some(spell=>spell.kind==='growth'&&spell.remaining>0)?growthPowerStep(s):null;
      const flushGrowth=()=>growthStep?.flush();
      const enqueueCrop=taskEnqueuer(s,flushGrowth);
      try{for(const p of activeCrops(s.plants)) {
        if(!p.alive||p.blessing)continue;
          const before=isMature(p),previousGrowth=p.growth,growthSpell=spellAt(s,'growth',p),extra=advancePlant(p,step,growthSpell?.power?growthSpell.power.intensity:!!growthSpell,blessingInfluence(s,p));
          if(!before&&s.awakenings?.enabled!==false)recordAgriculturalCare(s,p,step,Math.min(step,Math.max(0,p.growth-previousGrowth)));
        if(growthSpell&&extra>0){growthSpell.growthSecondsAdded=(growthSpell.growthSecondsAdded??0)+extra;growthStep?.consume(growthSpell,extra);}
        if(!before&&isMature(p)){flushGrowth();emit(s,'CropMatured',{targetId:p.id});if(s.tutorial.step==='observe')s.tutorial.step='harvest';}
        if(!p.harvestRequested&&isMature(p)){flushGrowth();queueMatureHarvest(s,p,enqueueCrop);}
        if(p.alive&&p.water.some(w=>w.status==='due')&&p.centerId&&s.structures.some(c=>c.id===p.centerId&&operational(c)))enqueueCrop(p.centerId,p.water[0].status==='due'?'initial':'water',p.id);
      }}finally{flushGrowth();}
    }
    const shieldsBefore=s.spells.filter(a=>a.kind==='shield').length;
    for(const spell of s.spells)spell.remaining=Math.max(0,spell.remaining-step);
    for(const a of s.spells)if(a.remaining<=1e-9&&a.targetPlantId!==undefined)emit(s,'AgriculturalSpellEnded',{spellId:a.id,kind:a.kind,targetPlantId:a.targetPlantId,growthSecondsAdded:a.growthSecondsAdded??0,remainingSeconds:0});
    // The qualified civil advance retains this exact polygon owner until GO.
    // Shield gameplay still observes its natural remaining time of zero.
    if(expiringShield&&expiringShield.remaining<=1e-9)expiringShield.remaining=0;
    s.spells=s.spells.filter(a=>a.remaining>1e-9||a===expiringShield);
    if(s.spells.filter(a=>a.kind==='shield').length!==shieldsBefore)nav.setState(s);
    if(nav.projectNativeGateLeaves)nav.projectNativeGateLeaves();else advanceGateLeaves(s,step);
    // A restored or event-invalidated animal route must be published before
    // the raid controller attempts physical movement in this interval.
    const tickProfile=nav.tickProfile;let tickMark=tickProfile?performance.now():0;
    reconcileNativeIntents(s,nav);
    if(tickProfile){tickProfile.intents+=performance.now()-tickMark;tickMark=performance.now();}
    nav.beastPhysics?.step(s,step);
    if(tickProfile){tickProfile.physics+=performance.now()-tickMark;tickMark=performance.now();}
    updateRaid(s,step,nav);
    // A retreat can end on this substep, before the next physics step.
    nav.beastPhysics?.retireDeparted?.(s);
    nav.nativeFarmBirthContact?.verify(s);
    nav.intentTaskPlanner?.verifyEncounterBoundary?.(s);
    if(tickProfile){tickProfile.raid+=performance.now()-tickMark;tickMark=performance.now();}
    const arrived=updateWorkers(s,step,nav);
    if(tickProfile)tickProfile.workers+=performance.now()-tickMark;
    // Birth follows the end of this interval. If a native refuge arrival
    // needs publication, the next advance handles birth at the same clock.
    const home=nightHomeEndpoint?.(arrived);
    if(!home){
      prepareClockEvents(s,nav);
      if(s.time>=600 && !s.raid && !s.result && (!s.nightPlan?.group?.length||s.nightPlan.done))closeNight(s);
    }
    if(nativeExecution===1&&!['committed','unchanged'].includes(nav.intentTaskPlanner.commitNativeCausalClock({rate:clockRate,paused:!!s.pauses.length||!!s.result}).status))throw Error('Native task step could not commit its causal boundary');
    onInputCommitted?.(step/clockRate);
    if(home){
      if(left>0)onInputBudgetIncomplete?.(left/clockRate,false);
      return {nightHome:home,remainingSeconds:left};
    }
  }
  if(left===0)onInputBudgetComplete?.();
  else onInputBudgetIncomplete?.(left/clockRate,
    inputGrowthEnded&&left<=1e-9&&!s.pauses.length&&!s.result&&!s.raid);
}
// Fail closed around game transitions whose clock continuity is not certified here.
export function canCertifyLoopResidue(s){
  return !s.pauses.length&&!s.result&&!s.raid&&!s.spells.length&&
    s.structures.every(item=>item.status!=='collapsing'&&!item.gate)&&
    (!s.dayPlan||s.dayPlan.done)&&(!s.nightPlan||s.nightPlan.done);
}
export function advanceReal(s,seconds,nav,options={}) {
  options.onInputAdvanceEnter?.();
  const {nightFastForward=true,onTick=null,onClockSegment=null,expireShield=null,prepareCenterRuin=null,nightHomeEndpoint=null}=options;
  if(onClockSegment!==null&&typeof onClockSegment!=='function')throw TypeError('Invalid simulation clock observer');
  let left=seconds,substepTail=0,inputContinuous=!!options.onInputLoopResidue&&canCertifyLoopResidue(s);
  const workersSheltered=()=>s.workers.length>0&&s.workers.every(worker=>
    worker.status==='home'&&nav.intentTaskPlanner?.nativeWorkerHomeInactive?.(worker.id));
  const nativeShelteredCut=()=>!s.raid&&options.allowShelteredWorldCut?.()===true&&workersSheltered();
  const shelteredDawnAt=(sheltered,calendar)=>sheltered&&calendar.length===1&&calendar[0]===600&&
    (!s.nightPlan?.group?.length||s.nightPlan.done);
  const finishCarryRaid=()=>{
    const pending=options.finishCarryRaid?.();
    return pending?.then(cut=>cut?{carryRaidRecoveryCut:cut,remainingSeconds:left}:
      left>1e-9?advanceReal(s,left,nav,options):undefined);
  };
  function encounterSpawn(){
    const boundary=options.publishEncounterSpawn?.();
    return boundary&&Promise.resolve({centerMotionPublication:boundary,remainingSeconds:left>1e-9?left:0});
  }
  while(left>1e-9 && !s.pauses.length&&!s.result) {
    const retirement=options.settleHomeBeforeCenterSuccessor?.();
    if(retirement)return retirement.then(()=>advanceReal(s,left,nav,options));
    prepareClockEvents(s,nav);
    const spawnCut=finishCarryRaid()??encounterSpawn();
    if(spawnCut)return spawnCut;
    const speed=nightFastForward&&s.time>=300&&!s.raid?5:1;
    const untilBoundary=Math.min(...clockBoundaries(s).filter(t=>t>s.time+1e-9).map(t=>(t-s.time)/speed));
    const remainingBeforeSubstep=left,continuedSubstep=substepTail>1e-9;
    const naturalBudget=Math.min(left,continuedSubstep?substepTail:.02,untilBoundary);
    const strikeEndpoint=options.centerStrikeEndpoint?.();
    const strikeBudget=strikeEndpoint?(strikeEndpoint.at-s.elapsed)/speed:Infinity;
    const budget=Math.min(naturalBudget,strikeBudget>1e-9?strikeBudget:Infinity),span=budget*speed;
    const sheltered=nativeShelteredCut();
    // Reserve mutations against the very same spell boundary that tick uses.
    const step=sheltered?firstSpellExpiry(s.spells,span):span;
    const real=step===span?budget:step/speed;
    substepTail=addClockTime(budget,-real);
    left=addClockTime(left,-real);
    const start=onClockSegment?s.elapsed:0;
    const pendingRuin=result=>({...result,remainingSeconds:remainingBeforeSubstep,
      ...(continuedSubstep&&budget<remainingBeforeSubstep-1e-9?{pendingRuinRecovery:{
        ...result.pendingRuinRecovery,substepRemainingSeconds:budget}}:{})});
    if(expireShield||options.prepareSolidWallRuin){
      const shield=s.spells.find(spell=>spell.kind==='shield'&&spell.remaining-step<=1e-9);
      if(shield){
        const prefix=Math.min(step,shield.remaining);
        const calendar=clockBoundaries(s).filter(edge=>edge>s.time&&edge<=s.time+prefix+1e-9);
        const crossesCalendar=calendar.length>0;
        const endOfWorkday=speed===1&&calendar.length===1&&calendar[0]===250;
        const shelteredWorkdayEnd=endOfWorkday&&workersSheltered();
        const dueCollapse=item=>item.status==='collapsing'&&item.collapseRemaining-prefix<=1e-9;
        const eligibleWall=item=>item.kind==='wall'&&!item.gate&&dueCollapse(item);
        const workdayEnd=endOfWorkday&&!s.structures.some(dueCollapse);
        const shelteredDawn=shelteredDawnAt(sheltered,calendar);
        const shelteredWallCalendar=(shelteredWorkdayEnd||shelteredDawn)&&
          s.structures.every(item=>!dueCollapse(item)||eligibleWall(item));
        const shelteredCut=sheltered&&(!crossesCalendar||shelteredWorkdayEnd||shelteredDawn)&&!s.structures.some(dueCollapse);
        // Only a fully consumed, single shield cut with no further asynchronous
        // handoff may issue an input receipt. Count the actual tick budgets.
        let expiryTicks=0,expiryComplete=true;
        const expiryTick=(duration,extra)=>{
          if(!options.onInputShieldComplete||extra?.solidWallRuin){
            options.onInputUntracked?.();
            expiryComplete=false;
            return tick(s,duration,nav,{clockRate:speed,...extra});
          }
          ++expiryTicks;
          let spent=false;
          const stopped=tick(s,duration,nav,{clockRate:speed,...extra,
            onInputCommitted:options.onInputCommitted,
            onInputBudgetComplete:()=>{spent=true;},
            onInputBudgetIncomplete:options.onInputIncomplete});
          if(!spent||stopped)expiryComplete=false;
        };
        const reachExpiry=(solidWallRuin,allowPreparedCalendarCut=false)=>{
          const safeCalendar=allowPreparedCalendarCut&&(workdayEnd||shelteredDawn&&shelteredCut)||
            (shelteredWorkdayEnd&&workdayEnd||solidWallRuin&&shelteredWallCalendar)&&workersSheltered();
          if(!(prefix>0)||crossesCalendar&&!safeCalendar)
            throw Error('Native shield expiry coincides with another simulation boundary');
          expiryTick(prefix,{expiringShield:shield,solidWallRuin});
        };
        const walls=(speed===1||sheltered)&&prefix>0&&options.prepareSolidWallRuin&&(!crossesCalendar||shelteredWallCalendar)&&
          firstSpellExpiry(s.spells,Infinity,shield)>=prefix-1e-9?
          s.structures.filter(eligibleWall):[];
        const joint=walls.length&&options.prepareSolidWallRuin(walls,prefix,
          consume=>reachExpiry({walls:new Set(walls),consume}),shield,speed);
        const expiry=joint||expireShield?.(shield,allowPreparedCalendarCut=>reachExpiry(null,allowPreparedCalendarCut),
          {crossesCalendar,workdayEnd,shelteredWorkdayEnd,shelteredCut,shelteredDawn,end:s.elapsed+prefix,duration:prefix,rate:speed});
        if(expiry)return expiry.then(result=>{
          if(result?.pendingRuinRecovery)return pendingRuin(result);
          if(joint||result?.phase==='shield-expiry'){
            if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
            if(onTick)onTick();
            const tail=substepTail+(step-prefix)/speed,remaining=left+(step-prefix)/speed;
            return {centerMotionPublication:result,remainingSeconds:remaining>1e-9?remaining:0,
              ...(tail>1e-9?{substepTailSeconds:tail}:{})};
          }
          if(step>prefix)expiryTick(step-prefix);
          if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
          if(onTick)onTick();
          const continuation=finishCarryRaid()??(left>1e-9?advanceReal(s,left,nav,options):undefined);
          if(!continuation&&expiryComplete&&expiryTicks===(step>prefix?2:1)){
            if(left===0)options.onInputComplete?.();
            options.onInputShieldComplete?.(left>1e-9);
          }
          return continuation;
        });
      }
    }

    const encounterDraft=options.prepareEncounterDraft?.(step);
    if(encounterDraft)return encounterDraft.then(async preparation=>{
      if(preparation.publication)return {centerMotionPublication:preparation.publication,remainingSeconds:remainingBeforeSubstep};
      let retired;
      try{
        options.onInputUntracked?.();
        tick(s,step,nav,{clockRate:speed});
        retired=await preparation.finish();
      }catch(error){preparation.abort();throw error;}
      if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
      if(onTick)onTick();
      if(retired)return {remainingSeconds:left};
      return finishCarryRaid()??(left>1e-9?advanceReal(s,left,nav,options):undefined);
    });
    if(options.prepareSolidWallRuin&&(speed===1||sheltered)){
      const ending=s.structures.filter(item=>item.status==='collapsing'&&item.collapseRemaining-step<=1e-9);
      const walls=options.prepareGateRuin&&speed===1&&ending.length===1&&ending[0].kind==='wall'&&ending[0].gate?
        ending:ending.filter(item=>item.kind==='wall'&&!item.gate);
      const calendar=speed!==1&&walls.length?clockBoundaries(s).filter(edge=>edge>s.time&&edge<=s.time+step+1e-9):null;
      if(walls.length&&(speed===1||walls.length===ending.length&&(!calendar?.length||shelteredDawnAt(sheltered,calendar)))&&
         !s.spells.some(spell=>(!sheltered||spell.kind==='shield')&&spell.remaining>1e-9&&spell.remaining<=step)){
        const pending=options.prepareSolidWallRuin(walls,step,
          consume=>{
            options.onInputUntracked?.();
            return tick(s,step,nav,{clockRate:speed,solidWallRuin:{walls:new Set(walls),consume}});
          },null,speed);
        if(pending)return pending.then(result=>{
          if(result?.pendingRuinRecovery)return pendingRuin(result);
          if(result?.kind===26||result?.kind===19)return {centerMotionPublication:result,remainingSeconds:remainingBeforeSubstep,
            ...(continuedSubstep&&budget<remainingBeforeSubstep-1e-9?{substepTailSeconds:budget}:{})};
          if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
          if(onTick)onTick();
          if(!result)return finishCarryRaid()??(left>1e-9?advanceReal(s,left,nav,options):undefined);
          return {centerMotionPublication:result,remainingSeconds:left>1e-9?left:0,
            ...(substepTail>1e-9?{substepTailSeconds:substepTail}:{})};
        });
      }
    }
    if(prepareCenterRuin){
      const center=s.structures.find(item=>item.kind==='center'&&item.status==='collapsing'&&item.collapseRemaining-step<=1e-9);
      if(center)return prepareCenterRuin(center,step,consume=>{
        options.onInputUntracked?.();
        return tick(s,step,nav,{clockRate:speed,centerRuin:{center,consume}});
      }).then(prelude=>{
        if(prelude?.pendingRuinRecovery)return {...prelude,remainingSeconds:remainingBeforeSubstep};
        if(prelude&&prelude.kind!==4)return {centerMotionPublication:prelude,remainingSeconds:remainingBeforeSubstep};
        if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
        if(onTick)onTick();
        if(prelude)return {centerMotionPublication:prelude,remainingSeconds:left>1e-9?left:0};
        return finishCarryRaid()??(left>1e-9?advanceReal(s,left,nav,options):undefined);
      });
    }
    let inputTickComplete=false;
    const stopped=tick(s,step,nav,{
      clockRate:speed,nightHomeEndpoint,
      ...(options.onInputCommitted?{
        onInputCommitted:options.onInputCommitted,
        onInputBudgetComplete:()=>{inputTickComplete=true;},
        onInputBudgetIncomplete:options.onInputIncomplete
      }:{})
    });
    if(options.onInputCommitted&&(!inputTickComplete||stopped))inputContinuous=false;
    if(options.onInputComplete&&inputTickComplete&&!stopped&&left===0)options.onInputComplete();
    if(onClockSegment&&s.elapsed>start)onClockSegment({start,end:s.elapsed,realDuration:(s.elapsed-start)/speed,rate:speed});
    if(onTick)onTick();
    if(stopped){
      const remainingSeconds=left+stopped.remainingSeconds/speed;
      if(options.retireCivilHome){
        const stamp=options.onInputCivilHomeComplete?{elapsed:s.elapsed,time:s.time,day:s.day}:null;
        return options.retireCivilHome(stopped.nightHome).then(()=>{
          const eligible=stamp!==null&&stopped.remainingSeconds===0&&remainingSeconds>1e-9&&
            !s.pauses.length&&!s.result&&!s.raid&&s.elapsed===stamp.elapsed&&s.time===stamp.time&&s.day===stamp.day;
          const continuation=remainingSeconds>1e-9?advanceReal(s,remainingSeconds,nav,options):undefined;
          if(eligible&&!continuation&&!s.pauses.length&&!s.result&&!s.raid)
            options.onInputCivilHomeComplete?.({workerId:stopped.nightHome.id,remainingSeconds});
          return continuation;
        });
      }
      return Promise.resolve({nightHome:stopped.nightHome,remainingSeconds});
    }
    const farmReturn=nav.nativeFarmBirthContact?.pendingCivilReturn(s);
    if(farmReturn)return Promise.resolve({centerMotionPublication:farmReturn,remainingSeconds:left>1e-9?left:0});
    const farmMotion=options.publishFarmBirthMotion?.();
    if(farmMotion)return Promise.resolve({centerMotionPublication:farmMotion,remainingSeconds:left>1e-9?left:0});
    if(strikeBudget>1e-9&&strikeBudget<=naturalBudget&&step===span&&
       options.centerStrikeEndpoint?.()?.arrived===true){
      const tail=naturalBudget-budget;
      return Promise.resolve({centerMotionPublication:strikeEndpoint.publication,remainingSeconds:left>1e-9?left:0,
        ...(tail>1e-9?{substepTailSeconds:tail}:{})});
    }
    const successor=options.centerStrikeSuccessor?.();
    if(successor)return Promise.resolve({centerMotionPublication:successor.publication,remainingSeconds:left>1e-9?left:0});
    const stopCut=finishCarryRaid()??encounterSpawn();
    if(stopCut)return stopCut;
  }
  if(options.onInputLoopResidue&&inputContinuous&&left>0&&left<=1e-9&&canCertifyLoopResidue(s))options.onInputLoopResidue(left);
}
export function clockLabel(s) {
  const minutes=(425+Math.min(600,s.time)*2.4)%1440;
  return `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(Math.floor(minutes%60)).padStart(2,'0')}`;
}
