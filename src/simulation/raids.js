import {publishAnimalGone} from './presentation-lifecycle.js';
import {canyonRaidFormation} from './canyon-raid-formation.js';
import {agriculturalRayClear,resolveAgriculturalImpact,validDamageProfile} from './raid-agricultural-impact.js';
import {liveWaitQueue,occupiedEligibleGroup,enqueueWait,leaveWait,observeWaitProgress,waitEpoch,RAID_WAIT_SECONDS} from './raid-contention.js';
import {raidEntryChunks,includeRaidBounds,raidExitClear} from '../world/raid-entry-residency.js';
import {raidEntryKey} from '../world/raid-entry-data.js';
import {exteriorRaidEntry} from './raid-exterior-entry.js';
import {createCropGrouping} from './crop-components.js';
import {activeCrops} from './active-crops.js';
import {retireFarmHistory} from './retire-farm-history.js';
import {RAID_NOTICE_TEXT} from './raid-notice.js';
import {warmRaidNavigation} from '../world/raid-navigation-warmth.js';
import {centerBoundaryPoint,centerCulture,centerDeliveryPoint,centerFootprint} from '../world/centers.js';
import {footprintDistance,footprintsOverlap} from '../world/footprints.js';
import {BALANCE as B} from './balance.js';
import {nextRandom,randomInt,attraction,threatTier,animalSpec,operational,hitStructure,collapseThreshold,CENTER_COLLAPSE_SECONDS,WALL_COLLAPSE_SECONDS} from './rules.js';
import {createRaidCompositionIndex} from './raid-composition-index.js';
import {hasRaidFootprint,nativePressureWaveMembers,pressureWaveBirth,waveCropContact,waveStructureContact,lostCropSwing,waveEventSequence,cropLossOrigin} from './raid-wave-profile.js';
export {nativePressureWaveMembers};
import {preparePressureNight,nextPressureWave} from './raid-pressure-plan.js';
import {eligiblePendingRaidWavePlan} from '../world/raid-entry-data.js';
import {emit,notice,observeGameEvents,walkTo,rebuildTasks,spellAt,dropCarriedCrate,recoverDisplacedWorkers} from './game.js';
import {contractExpired} from './workforce.js';
import {cancelIdle} from './idle.js';
import {releaseTask,replaceTasks,notifyWorkerPlanningChange} from './tasks.js';
import {rational,compare} from './money.js';
import {updateWorkerEncounters,workerEncounterRange} from './encounters.js';
import {animalExitConnector} from './animal-exit-connectors.js';
import {ANIMAL_ACTIONS} from './animal-actions-data.js';
import {actorBlockers,actorSegmentClear} from './actor-motion.js';
import {activeChunkRegion,validActiveBounds} from '../world/active-region.js';
import {defensiveGroups} from './defensive-groups.js';
import {wallCollisionFrame} from '../world/wall-collision-frame.js';
import {wallDamageReduction} from './blessed-walls.js';
import {isFixedGate,nativeGateModelId} from '../world/gate-passages.js';
import {targetReservationKey,targetReserved,reservedApproachClear,reconcileTargetReservations} from './raid-target-reservations.js';
import {applyCropImpact,cropImpactDamage,CROP_HIT_POINTS} from './crop-impact-health.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),entrySelections=new WeakMap();
const RETREAT_SPEED=3.8;
const APPROACH_SPEED=1.5;
const cropTargetIndexes=new WeakMap();
const raidRegionDecisions=new WeakMap();
const reservationReconciliation=new WeakMap();
const successorWait=new WeakMap();
function confirmCropSuccessor(s,a,nav,successor){
 const request=nav.intentTaskPlanner.nativeAnimalCropState(a.id);
 const subject=nativeCropRouteSubject(s,a,nav.intentTaskPlanner?.nativeRaidFlightMember?.(s,a));
 if(!request||request.mode!==1||request.body!==successor.body||!subject||!nativeCropOwnersMatch(subject,a,request))release(s,a,nav);
}
// A completed strike still owns a stationary body. Use the same lease
// revision and retry period as the ordinary queue without moving that body.
function selectStrikeSuccessor(s,a,nav,source,cropOnly=false){
 const epoch=waitEpoch(s,nav,a),wait=successorWait.get(a);
 if(wait?.epoch===epoch&&wait.attack===a.attackId&&s.elapsed<wait.retryAt)return null;
 const selected=targetFor(s,a,nav,cropOnly);
 // Never turn a failed static search into a permanently occupied approach.
 if(!selected&&source.purpose==='center'&&!occupiedEligibleGroup(s,a,p=>canAttackCrop(s,p)))
   throw Error('Native center strike has no reachable successor or competing reservation');
 if(!selected||selected.unknown){
  successorWait.set(a,{epoch,attack:a.attackId,retryAt:s.elapsed+8});
  return null;
 }
 successorWait.delete(a);
 return selected;
}
const RESERVATION_TARGET_EVENTS=new Set(['CropDestroyed','CropPicked',
  'StructureHit','StructureRuined','WallRemoved']);
function reconcileRaidReservationsOnChange(s,nav){
  // Legacy callers can still replace an animal's target directly without
  // emitting an event. Detect a stale lease, but preserve the reservation
  // object on an unchanged tick. Native intentions use confirmed events.
  const staleLegacyLease=!nav.intentTaskPlanner&&s.raid.animals.some(animal=>
    animal.targetId&&animal.status!=='attacking'&&
    (!animal.reservation||s.raid.reservations[animal.reservation]!==animal.id));
  let entry=reservationReconciliation.get(s);
  if(!entry){
    // A versioned save already contains committed claims in their original
    // insertion order. Rebuilding them on the first post-load tick changes
    // the serialized state even when ownership is identical.
    const restored=s.raid.targetReservationVersion===2&&
      s.raid.animals.every(animal=>{
        if(!animal.targetId||animal.status==='attacking')return true;
        const target=raidTarget(s,animal.targetId);
        return !!target&&animal.reservation===targetReservationKey(target,animal)&&
          s.raid.reservations[animal.reservation]===animal.id;
      });
    entry={raid:restored?s.raid:null,nav:restored?nav:null,
      navVersion:restored?nav.version:null,dirty:!restored};
    observeGameEvents(s,event=>{
      if(RESERVATION_TARGET_EVENTS.has(event.type))entry.dirty=true;
    });
    reservationReconciliation.set(s,entry);
  }
  if(entry.raid===s.raid&&entry.nav===nav&&entry.navVersion===nav.version&&
    !entry.dirty&&!staleLegacyLease&&s.raid.targetReservationVersion===2)return;
  reconcileTargetReservations(s,(state,animal)=>{
    // An approach processed before the collapse still owns its handoff until
    // the animal reaches its next turn in updateRaid.
    if(!nav.intentTaskPlanner?.nativeWaveApproachHeld?.(state,animal))release(state,animal,nav);
  });
  entry.raid=s.raid;entry.nav=nav;entry.navVersion=nav.version;entry.dirty=false;
}
const RAID_REGION_QUERIES_PER_TICK=16,RAID_REGION_RETRY_SECONDS=4;
const NATIVE_UNKNOWN_CAUSES=['source-connector','region-connectivity',
  'crop-sites','route','bounded-local-search'];
const NATIVE_REGION_UNKNOWN_REASONS=[0,1,2,8,10];
function regionDecisionScope(s,nav){
  let scope=raidRegionDecisions.get(nav);
  if(!scope||scope.raid!==s.raid||scope.topology!==nav.version){
    scope={raid:s.raid,topology:nav.version,decisions:new Map(),tick:-1,queries:0};
    raidRegionDecisions.set(nav,scope);
  }
  if(scope.tick!==s.elapsed){scope.tick=s.elapsed;scope.queries=0;}
  return scope;
}
function cropRegionDecision(s,a,nav,group,regionKey,candidates,scope,origin,
  sectors,requestDemand=true){
  const destination=regionKey.startsWith('unknown:')?`${group.id}:${regionKey}`:regionKey;
  const key=`${a.radius}:${origin}:${destination}`;
  const old=scope.decisions.get(key);
  if(old&&old.sectors===sectors){
    if(nav.raidSelectionStats)nav.raidSelectionStats.regionCacheHits=(nav.raidSelectionStats.regionCacheHits??0)+1;
    return old.status;
  }
  if(scope.queries>=RAID_REGION_QUERIES_PER_TICK){
    if(nav.raidSelectionStats)nav.raidSelectionStats.budgetDeferrals=(nav.raidSelectionStats.budgetDeferrals??0)+1;
    return 'unknown';
  }
  scope.queries++;
  if(nav.raidSelectionStats)nav.raidSelectionStats.regionQueries=(nav.raidSelectionStats.regionQueries??0)+1;
  // All members share this graph component. The result is a region decision,
  // not a route to each plant. Missing sectors remain pending across ticks.
  const result=nav.regionConnected(a,candidates[0],a.radius,null,false);
  const status=result===true?'accessible':result===false?'blocked':'unknown';
  if(scope.decisions.size>=2048)scope.decisions.delete(scope.decisions.keys().next().value);
  scope.decisions.set(key,{status,at:s.elapsed,sectors});
  if(status==='unknown'&&requestDemand)
    nav.requestRaidConnectivity?.(a,candidates[0],a.radius);
  return status;
}
function enclosedCropRegion(nav,scope,group,regionKey,candidates,radius,sectors){
  if(!nav.enclosureFor)return null;
  const destination=regionKey.startsWith('unknown:')?`${group.id}:${regionKey}`:regionKey;
  const key=`enclosure:${radius}:${destination}`;
  const previous=scope.decisions.get(key);
  if(previous?.sectors===sectors)return previous.result;
  const stats=nav.raidSelectionStats,started=stats?performance.now():0;
  // Only one native classification per crop region and movement profile.
  // Plants may be non-standable, so try a few representatives of the same
  // group; uncertainty never certifies a wall attack.
  let result={ids:[],status:'unknown'};
  for(const crop of candidates.slice(0,4)){
    const current=nav.enclosureFor(crop,radius);
    if(current.status==='sealed'){result=current;break;}
    if(current.status==='open-frontier')result=current;
  }
  if(stats){
    stats.enclosureClassifications=(stats.enclosureClassifications??0)+1;
    stats.enclosureClassificationMs=(stats.enclosureClassificationMs??0)+performance.now()-started;
  }
  scope.decisions.set(key,{sectors,result});
  return result;
}
function wallSideDecision(nav,scope,a,side,wallId,origin,sectors){
  const key=`wall-side:${a.radius}:${origin}:${wallId}:${side.x.toFixed(2)},${side.z.toFixed(2)}`;
  const old=scope.decisions.get(key);
  if(old?.sectors===sectors)return old.status;
  if(scope.queries>=RAID_REGION_QUERIES_PER_TICK)return null;
  scope.queries++;
  const status=nav.regionConnected(a,side,a.radius,null,false);
  scope.decisions.set(key,{sectors,status});
  return status;
}
function wallRegionPortals(nav,scope,radius,structures,sectors){
  const key=`wall-portals:${radius}`;
  const previous=scope.decisions.get(key);
  if(previous?.sectors===sectors)return previous.graph;
  const stats=nav.raidSelectionStats,started=stats?performance.now():0;
  const graph=new Map(),add=(from,to,wallId,point)=>{
    if(!graph.has(from))graph.set(from,[]);
    graph.get(from).push({to,wallId,point});
  };
  for(const wall of structures){
    if(wall.kind!=='wall'||wall.status==='ruined')continue;
    const frame=wallCollisionFrame(wall),normal={x:Math.sin(frame.yaw),z:Math.cos(frame.yaw)},
      tangent={x:frame.c,z:-frame.s},offset=frame.depth+radius+.6;
    for(const along of [0,-.6,.6]){
      const center={x:frame.x+tangent.x*frame.width*along,
        z:frame.z+tangent.z*frame.width*along};
      const pair=[1,-1].map(sign=>({x:center.x+normal.x*offset*sign,
        z:center.z+normal.z*offset*sign}));
      const regions=pair.map(point=>nav.enclosureFor(point,radius));
      if(regions.some(region=>region.status==='unknown'||!region.ids.length)||
         regions[0].ids.some(id=>regions[1].ids.includes(id)))continue;
      for(const from of regions[0].ids)for(const to of regions[1].ids){
        add(from,to,wall.id,pair[0]);add(to,from,wall.id,pair[1]);
      }
      break;
    }
  }
  if(stats){
    stats.wallPortalBuilds=(stats.wallPortalBuilds??0)+1;
    stats.wallPortalBuildMs=(stats.wallPortalBuildMs??0)+performance.now()-started;
  }
  scope.decisions.set(key,{sectors,graph});
  return graph;
}
function perimeterWallSides(nav,scope,enclosure,origin,radius,structures,sectors){
  const key=`perimeter:${radius}:${enclosure.ids.join('|')}:${origin.ids.join('|')}`;
  const previous=scope.decisions.get(key);
  if(previous?.sectors===sectors)return previous.sides;
  const stats=nav.raidSelectionStats,started=stats?performance.now():0;
  const graph=wallRegionPortals(nav,scope,radius,structures,sectors);
  const distances=new Map(),queue=[];
  for(const id of enclosure.ids){distances.set(id,0);queue.push(id);}
  for(let i=0;i<queue.length;i++){
    const from=queue[i],depth=distances.get(from);
    for(const edge of graph.get(from)??[])if(!distances.has(edge.to)){
      distances.set(edge.to,depth+1);queue.push(edge.to);
    }
  }
  const sides=new Map();
  const best=Math.min(...origin.ids.map(id=>distances.get(id)??Infinity));
  if(Number.isFinite(best))for(const id of origin.ids){
    if(distances.get(id)!==best)continue;
    for(const edge of graph.get(id)??[])
      if(distances.get(edge.to)===best-1)sides.set(edge.wallId,edge.point);
  }
  if(stats){
    stats.perimeterClassifications=(stats.perimeterClassifications??0)+1;
    stats.perimeterClassificationMs=(stats.perimeterClassificationMs??0)+performance.now()-started;
  }
  scope.decisions.set(key,{sectors,sides});
  return sides;
}
function cropTargetGroups(plants){
  const living=activeCrops(plants),cached=cropTargetIndexes.get(plants);
  if(cached&&cached.historyLength===plants.length&&cached.livingLength===living.length)return cached.groups;
  const components=createCropGrouping(plants),seen=new Set(),groups=[];
  for(const p of components.living)if(!seen.has(p.id)){
    const group=components.group(p);group.forEach(crop=>seen.add(crop.id));
    const id=group.map(crop=>crop.id).sort()[0];
    groups.push({id:`crop:${id}`,targets:group,value:group.length*B.crops.find(crop=>crop.id===p.species).base_harvest_value,regions:new Map()});
  }
  groups.sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
  cropTargetIndexes.set(plants,{historyLength:plants.length,livingLength:living.length,groups});
  return groups;
}
export function planNight(s) {
  const prepared=preparePressureNight(s);
  s.nightPlan=prepared.plan;s.raidPressureMemory=prepared.memory;s.rng=prepared.rng;
}
export function planDay(s) {s.dayPlan={at:(115+nextRandom(s)*420)/2.4,done:false};}
export function cameraRaidEntry(s,specs,bounds,nav,view=nav.raidView,maxSearches=2){
  if(!view)return null;
  const dx=view.eye.x-view.target.x,dz=view.eye.z-view.target.z,length=Math.hypot(dx,dz);if(length<1e-6)return null;
  const bx=dx/length,bz=dz/length,spacing=Math.max(...specs.map(v=>v.radius))*2+1.1;
  const [minX,minZ,maxX,maxZ]=bounds;
  const centers=s.structures.filter(operational),walls=s.structures.filter(t=>t.kind==='wall'&&t.hp>0&&t.status!=='collapsing');
  // If the camera looks across disconnected water, try the near farm side.
  // Never perform an unbounded sequence of full A* searches during spawning.
  const focus=centers[0],anchors=[view.eye];
  if(focus)anchors.push(centerBoundaryPoint(focus,Math.atan2(bx,bz),2,s));
  for(const anchor of anchors){
    const points=[],exits=[];let searches=0;
    for(let i=0;i<specs.length;i++){
      const {radius}=specs[i];let chosen=null;
      const candidates=[];
      for(const back of [radius+2,radius+4,radius+6,radius+8,radius+12])for(const shift of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6]){
        const lateral=(i-(specs.length-1)/2+shift)*spacing;
        candidates.push({x:anchor.x+bx*back-bz*lateral,z:anchor.z+bz*back+bx*lateral,distance:back*back+lateral*lateral});
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      for(const candidate of candidates){
        const point={x:candidate.x,z:candidate.z},exit={x:point.x+bx*3,z:point.z+bz*3};
        // A reachable lateral probe can still be far outside the near-arrival
        // area, especially beside a winding canyon river. Keep the
        // original camera/farm distance contract before spending path searches.
        const camera=nav.raidView?.eye??view.eye;
        if(dist(point,camera)>=20&&(!focus||dist(point,focus)>=12))continue;
        if([point,exit].some(p=>p.x-radius<minX||p.x+radius>maxX||p.z-radius<minZ||p.z+radius>maxZ))continue;
        if(!nav.walkable(point.x,point.z,radius,null,false)||!nav.walkable(exit.x,exit.z,radius,null,false))continue;
        if(points.some((p,j)=>dist(p,point)<=specs[j].radius+radius+1))continue;
        if(!raidExitClear(nav,point,exit,radius))continue;
        if(nav.raidSpawnAllowed&&!nav.raidSpawnAllowed(point,radius))continue;
        const targets=[...centers,...walls].sort((a,b)=>dist(a,point)-dist(b,point)).slice(0,2);
        let reachable=!targets.length;
        for(const target of targets){
          const angle=Math.atan2(point.x-target.x,point.z-target.z);
          const approach=target.kind==='center'?centerDeliveryPoint(target,point,s,radius+.5):{x:target.x+Math.sin(angle)*(radius+1.2),z:target.z+Math.cos(angle)*(radius+1.2)};
          if(!nav.walkable(approach.x,approach.z,radius,null,false))continue;
          if(nav.segmentClear?.(point,approach,radius,null,false)){reachable=true;break;}
          if(searches>=maxSearches)continue;searches++;
          try{
            if((nav.approachPath??nav.path).call(nav,point,approach,radius,null,false)){
              reachable=true;break;
            }
          }catch(error){
            // A speculative entrance candidate may need chunks that are not
            // resident yet. Try the next candidate; do not abort the raid tick.
            if(error?.name!=='SpatialChunkUnavailable')throw error;
          }
        }
        if(!reachable)continue;chosen={point,exit};break;
      }
      if(!chosen)break;points.push(chosen.point);exits.push(chosen.exit);
    }
    if(points.length===specs.length)return {entries:points,exits};
  }
  return null;
}
function nearFarmRaidEntry(s,specs,bounds,nav){
  const focus=s.structures.find(operational),view=nav.raidView;
  if(!focus||!view)return null;
  const angle=Math.atan2(view.eye.x-view.target.x,view.eye.z-view.target.z);
  // A dune or river can disconnect the entire rear of the camera. Try clear
  // approaches around the farm before falling back to a distant map edge.
  // These candidates require direct native reachability; no repeated A* here.
  const offsets=[0];for(let i=1;i<8;i++)offsets.push(-i*Math.PI/8,i*Math.PI/8);offsets.push(Math.PI);
  for(const offset of offsets){
    const heading=angle+offset,eye={x:focus.x+Math.sin(heading)*8,z:focus.z+Math.cos(heading)*8};
    const entry=cameraRaidEntry(s,specs,bounds,nav,{eye,target:focus},0);
    if(entry)return entry;
  }
  return null;
}
function baseRaidEntry(s,specs,bounds,preferredSide,nav){
  const focus=s.structures.find(operational)??s.villages[0];
  const inset=Math.max(...specs.map(({radius})=>radius))+.25;
  const [minX,minZ,maxX,maxZ]=bounds;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const nearby=cameraRaidEntry(s,specs,bounds,nav)??nearFarmRaidEntry(s,specs,bounds,nav);
  let entries=nearby?.entries??null,exits=nearby?.exits??null;
  for(let sideTry=0;sideTry<4&&!entries;sideTry++){
    const side=(preferredSide+sideTry)%4;
    const spread=(specs.length-1)*2+2,lo=(side<2?minZ:minX)+inset+spread,hi=(side<2?maxZ:maxX)-inset-spread;
    if(lo>hi)continue;
    const preferred=clamp(side<2?focus.z:focus.x,lo,hi),anchors=[preferred];
    // Cover the entire edge, nearest to the farm first, without repeatedly
    // clamping attempts to the same corner or resampling gameplay randomness.
    for(let offset=2;offset<=Math.max(preferred-lo,hi-preferred);offset+=2){if(preferred+offset<=hi)anchors.push(preferred+offset);if(preferred-offset>=lo)anchors.push(preferred-offset);}
    anchors.push(lo,hi);
    for(const along of new Set(anchors)){
      if(entries)break;
      const points=[],retreats=[];
      for(let i=0;i<specs.length;i++){
        const {radius}=specs[i];let spawn=null;
        for(const adjustment of [0,1,-1,2,-2]){
          const offset=(i-(specs.length-1)/2)*4+adjustment;
          const exit=side<2?
            {x:side?maxX-inset:minX+inset,z:along+offset}:
            {x:along+offset,z:side===3?maxZ-inset:minZ+inset};
          const point={x:exit.x+(side===0?3:side===1?-3:0),z:exit.z+(side===2?3:side===3?-3:0)};
          if(point.x-radius>=minX&&point.x+radius<=maxX&&point.z-radius>=minZ&&point.z+radius<=maxZ&&nav.walkable(point.x,point.z,radius,null,false)&&nav.walkable(exit.x,exit.z,radius,null,false)&&points.every((p,j)=>dist(p,point)>specs[j].radius+radius+1)&&raidExitClear(nav,point,exit,radius)&&(!nav.raidSpawnAllowed||nav.raidSpawnAllowed(point,radius))){
            spawn=point;retreats.push(exit);break;
          }
        }
        if(!spawn)break;points.push(spawn);
      }
      if(points.length===specs.length){entries=points;exits=retreats;}
    }
  }
  return entries?{entries,exits}:null;
}
export function chooseRaidEntry(s,specs,bounds,preferredSide,nav){
  if(!nav.field?.canyon)return exteriorRaidEntry(s,specs,bounds,preferredSide,nav,baseRaidEntry,cameraRaidEntry);
  // Canyon animals follow the river on the farm's bank. Generic edge and
  // camera entries can choose the opposite bank, which cannot reach crops.
  const entry=canyonRaidFormation(s,specs,bounds,nav,reachableApproach);
  if(entry)return entry;
  // One half-chunk search extension lets a complete bank formation straddle
  // the current resident edge. It is not a terrain override or a smaller wave.
  // The existing sparse birth/exit residency demand gates the actual spawn.
  const expanded=bounds.map((value,i)=>value+(i<2?-24:24));
  const view=Object.assign(Object.create(nav),{activeBounds:expanded});
  const bank=canyonRaidFormation(s,specs,expanded,view,reachableApproach);
  return bank?{...bank,selectionBounds:expanded}:null;
}
export function spawnRaid(s,plan,nav,daytime=false) {
  const previous=s.raid,wave=previous&&eligiblePendingRaidWavePlan(s)===plan;
  if(previous&&!wave)return false;if(s.postgame)return;
  let group=plan.group;
  if(daytime&&!group) {
    const value=attraction(s.plants);if(value<10000||nextRandom(s)>=.1)return;
    const budget=randomInt(s,7,10),legal=createRaidCompositionIndex(budget,threatTier(value).unlocked_species);group=legal.at(randomInt(s,0,legal.count-1));plan.group=[...group];
  }
  if(!group?.length)return;
  const focus=s.structures.find(operational)??s.villages[0];
  const specs=group.map(id=>({spec:animalSpec(id),radius:ANIMAL_ACTIONS.animals[id].presentation.footprint.radius}));
  const bounds=validActiveBounds(nav.activeBounds)?[...nav.activeBounds]:activeChunkRegion(focus).bounds;
  const homeSpawnCheck=nav.nightHomeSpawnCheck?.(s,plan);
  const prepared=homeSpawnCheck?null:nav.preparedRaidEntry?.(s,group,bounds);
  if(prepared)warmRaidNavigation(nav,prepared.warmth);
  const preferredSide=randomInt({rng:s.rng},0,3);
  const selectionKey=raidEntryKey(s,nav,group,bounds)??JSON.stringify([s.rng,nav.version,group,bounds,nav.raidView,s.structures.map(t=>[t.id,t.status,t.hp>0])]);
  if(nav.raidEntryDemand?.key!==selectionKey)delete nav.raidEntryDemand;
  let cache=entrySelections.get(nav);if(!cache){cache=new Map();entrySelections.set(nav,cache);}let cached=cache.get(selectionKey);
  if(!prepared&&!cached&&!homeSpawnCheck){cached={key:selectionKey,entry:chooseRaidEntry(s,specs,bounds,preferredSide,nav)};if(cache.size>=4)cache.delete(cache.keys().next().value);cache.set(selectionKey,cached);}
  // A prepared formation proves terrain, not the current positions of civilians.
  // Choose another whole formation only when the intended entrance is occupied.
  const proposed=homeSpawnCheck?null:prepared?prepared.entry:cached.entry;
  // Measure from the edge of each worker, outside frontal striking range.
  const clear=(p,r)=>{
    const range=workerEncounterRange(r);
    return s.workers.every(w=>w.status==='home'||(w.x-p.x)**2+(w.z-p.z)**2>(range+(w.radius??.28))**2);
  };
  const retry=homeSpawnCheck||proposed?.entries.some((p,i)=>!clear(p,specs[i].radius));
  const entry=retry?chooseRaidEntry(s,specs,bounds,preferredSide,Object.assign(Object.create(nav),
    {raidSpawnAllowed:(p,r)=>clear(p,r)&&(!homeSpawnCheck||homeSpawnCheck(p,r))})):proposed;
  if(!entry&&retry)delete nav.raidEntryDemand;
  const entries=entry?.entries,exits=entry?.exits;
  if(!entries){if(nav.raidEntryFailure?.key!==selectionKey){nav.raidEntryFailure={key:selectionKey,version:nav.version,group:[...group],bounds:[...bounds]};if(!s.messages.at(-1)?.text.includes('incursión espera una entrada físicamente exterior'))notice(s,'La incursión espera una entrada físicamente exterior transitable para su grupo completo.');}return false;}
  nav.raidEntryDemand={entry,radii:specs.map(v=>v.radius),key:selectionKey};
  if(nav.raidEntryResident&&!nav.raidEntryResident(entry,specs.map(v=>v.radius)))return false;
  // Recheck the resident terrain for cached or asynchronously selected exits.
  // Never reuse an earlier unknown result as permission to spawn.
  if(nav.raidExitSweep&&entries.some((p,i)=>nav.raidExitSweep(p,exits[i],specs[i].radius)!==1)){
    cache.delete(selectionKey);
    return false;
  }
  const [carrier]=s.workers;
  if(nav.deferCarryRaidSpawn&&!wave&&daytime&&group.length===1&&
     s.workers.length===1&&carrier.nativeRouteAdmission==='native-delivery'&&carrier.crateId){
    // This spawn emits the one drop and the raid notice before RaidSpawned.
    const at=s.elapsed,sequence=s.sequence,raidSpawnSequence=sequence+2,rng=s.rng,nextId=s.nextId;
    const valid=()=>s.elapsed===at&&s.sequence===sequence&&s.rng===rng&&s.nextId===nextId&&
      !s.raid&&s.dayPlan===plan&&!plan.done;
    function previewCrop(){
      const {spec,radius}=specs[0],center=s.structures[0];
      const living=activeCrops(s.plants);
      if(!living.length||plan.actors?.[0]?.damageProfile||
         !operational(center)||carrier.centerId!==center.id)return null;
      const animal={id:`animal-${nextId}`,species:spec.id,...entries[0],radius,status:'entering',hitsRemaining:spec.hit_budget_max};
      const state={...s,raid:{daytime,animals:[animal],reservations:{}}};
      const navPreview={...nav,state,intentTaskPlanner:null,planningObserver:null,raidSelectionStats:null};
      const selection=targetFor(state,animal,navPreview);
      const chosen=selection?.target;
      return chosen?.alive&&living.includes(chosen)&&!chosen.blessing&&!selection.shieldId&&
        selection.approach.path?.length?{animal,selection}:null;
    }
    if(nav.deferCarryRaidSpawn({carrier,at,raidSpawnSequence,valid,previewCrop,commit(){
      if(!valid())throw Error('Deferred Carry raid lost its Game spawn');
      plan.done=commitSpawn();
      const event=s.events.at(-1);
      if(event?.type!=='RaidSpawned'||event.id!=='event-'+raidSpawnSequence||event.simulationTime!==at)
        throw Error('Deferred Carry raid emitted a different spawn');
      return event;
    }}))return false;
  }
  return commitSpawn();

  function commitSpawn(){
    if(entry.selectionBounds)nav.setActiveBounds?.(includeRaidBounds(bounds,raidEntryChunks(entry,specs.map(v=>v.radius))));
    randomInt(s,0,3);delete nav.raidEntryFailure;delete nav.raidEntryDemand;
    const animals=specs.map(({spec,radius},i)=>({id:`animal-${s.nextId++}`,species:spec.id,...entries[i],spawn:{...entries[i]},exit:{...exits[i]},radius,
      hitsRemaining:plan.actors?.[i]?.hits??(plan.introductory&&!daytime?spec.hit_budget_min:randomInt(s,spec.hit_budget_min,spec.hit_budget_max)),...(plan.actors?.[i]?.damageProfile?{damageProfile:structuredClone(plan.actors[i].damageProfile)}:{}),status:'entering',targetId:null,reservation:null,path:null,attackRemaining:0,attackId:null,hitApplied:false}));
    if(wave){previous.animals.push(...animals);previous.waveIndex=plan.index;delete previous.waveOrigin;delete previous.pendingWavePlan;observeWaitProgress(s);}
    else s.raid={id:`raid-${s.day}-${daytime?'day':'night'}`,animals,encounters:[],reservations:{},daytime,...(plan.pressureVersion===1?{waves:structuredClone(plan.waves),waveIndex:0,pressureFacts:structuredClone(plan.pressureFacts)}:{})};
    if(plan.introductory&&!daytime){
      const count=activeCrops(s.plants).filter(p=>p.alive).length;
      s.raid.introPlantCount=count;s.raid.introCropLimit=Math.max(0,Math.min(count-1,Math.ceil(count*.2)));s.raid.introCropsDestroyed=0;
    }
    for(const w of wave?[]:s.workers) {
      cancelIdle(w);
      // A committed return has no task. Its body and program remain owned
      // until the birth replaces the whole set of routes at this clock.
      if(w.taskId||w.nativeRouteAdmission!=='native-home')releaseTask(s,w);
      w.path=null;w.hits=0;
      if(w.crateId)dropCarriedCrate(s,w);
      if(w.status!=='home')w.status='fleeing';
      notifyWorkerPlanningChange(s,w);
    }
    replaceTasks(s,s.tasks.filter(t=>t.kind!=='repair'));
    if(!wave)notice(s,RAID_NOTICE_TEXT,animals[0].id);
    const exposed=activeCrops(s.plants).filter(p=>p.alive);
    emit(s,wave?'RaidWaveSpawned':'RaidSpawned',{raidFacts:{id:s.raid.id,day:s.day,daytime,elapsed:s.elapsed,waveIndex:s.raid.waveIndex??0,pressureFacts:s.raid.pressureFacts??null,exposedLiving:exposed.length,exposedWounded:exposed.filter(p=>(p.attackHits??0)>0).length,actors:animals.map(a=>({id:a.id,species:a.species,hitsRemaining:a.hitsRemaining,...(a.damageProfile?{damageProfile:structuredClone(a.damageProfile)}:{}),spawn:{...a.spawn},exit:{...a.exit}}))}});return true;
  }
}
function release(s,a,nav) {nav?.intentTaskPlanner?.cancelAttackIntent(a.id);if(a.reservation&&s.raid.reservations[a.reservation]===a.id){delete s.raid.reservations[a.reservation];s.raid.waitRevision=((s.raid.waitRevision??0)+1)>>>0;}a.reservation=null;a.targetId=null;a.path=null;a.approach=null;a.approachShieldId=null;}
function publishRetreat(s,a,reason,centerApproachStop=null,encounterStop=null){
  const cropLossWait=a.nativeCropLossWait;
  if(!centerApproachStop&&!cropLossWait&&a.status==='waiting')centerApproachStop=nativeWaveApproachRetirement(s,a);
  leaveWait(s.raid,a);a.status='retreating';delete a.retreatRouteUnknown;delete a.nativeCropLossWait;
  emit(s,'AnimalRetreating',{targetId:a.id,species:a.species,
    hitsRemaining:a.hitsRemaining,reason,...(cropLossWait?{cropLossWait}:{}),...(centerApproachStop?{centerApproachStop}:{}),...(encounterStop?{encounterStop}:{})});
}
function beginRetreat(s,a,nav,reason){
  publishRetreat(s,a,reason);
  const route=nav.intentTaskPlanner?.planRetreatRoute?.(s,a);
  if(route?.status==='found'){
    a.path=route.path;a.destinationId=`exit-${a.id}`;a.pathVersion=nav.version;
  }
}
function requestUnknownRaidTerrain(nav,error,start,end,radius){
  for(const {cx,cz} of error.missing??[])
    nav.requestRaidFrontier?.({x:cx*48,z:cz*48});
  nav.requestRaidConnectivity?.(start,end,radius);
}
export const RETREAT_SEARCH_SECONDS=90;
const pendingRetreats=new WeakMap();
export function finishUnknownRetreat(s,a,nav,reason,since=a.retreatRouteUnknown?.since??s.elapsed){
  emit(s,'AnimalRetreatExitAbandoned',{actorId:a.id,x:a.x,z:a.z,
    elapsed:s.elapsed,reason,hitsRemaining:a.hitsRemaining??0,
    seconds:s.elapsed-since});
  a.status='gone';publishAnimalGone(s,a.id);a.path=null;
  delete a.retreatRouteUnknown;delete a.exitConnectorSearch;
  nav.intentTaskPlanner?.finishRetreatIntent?.(a.id);
}
export function* raidApproachSamples(a,target,state,shield=null){
  const focus=shield??target,r=shield?shield.radius+a.radius+.1:(target.kind==='wall'?1.2:.6)+a.radius;
  const angle=Math.atan2(a.x-focus.x,a.z-focus.z);
  for(const [sample,offset] of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI].entries()){
    yield {id:`approach-${target.id}-${shield?.id??'direct'}-${sample}`,...(!shield&&target.kind==='center'?
      centerBoundaryPoint(target,angle+offset,a.radius+.5,state):{x:focus.x+Math.sin(angle+offset)*r,z:focus.z+Math.cos(angle+offset)*r})};
  }
}
export function reachableApproach(a,target,nav,shield=null,onUnknown=null,regionDecision=null,accept=null){
  // Connectivity is decided by targetFor. These are local service points.
  for(const point of raidApproachSamples(a,target,nav.state,shield)){
    if(nav.state?.raid&&!reservedApproachClear(nav.state,a,point))continue;
    if(nav.state&&!actorSegmentClear(point,point,a,actorBlockers(nav.state,a,false)))continue;
    if(!nav.walkable(point.x,point.z,a.radius,null,false))continue;
    if(target.alive&&!shield&&nav.state&&!agriculturalRayClear(nav.state,nav,point,target,a.radius))continue;
    // The native region graph can prove that this service point is on the
    // opposite side of a barrier. Only ask for a detailed route when the
    // regions might connect; unknown connectivity still gets a full search.
    if(nav.regionConnected){
      const {scope,origin,sectors}=regionDecision??{};
      const destination=scope&&origin&&!origin.startsWith('unknown:')?
        nav.regionFor?.(point,a.radius,null,false)?.key:null;
      const key=destination?`service-region:${a.radius}:${origin}:${destination}`:null;
      let connected=key&&scope.decisions.get(key)?.sectors===sectors?
        scope.decisions.get(key).status:undefined;
      if(connected===undefined){
        connected=nav.regionConnected(a,point,a.radius,null,false);
        if(key&&connected!==null){
          if(scope.decisions.size>=2048)scope.decisions.delete(scope.decisions.keys().next().value);
          scope.decisions.set(key,{sectors,status:connected});
        }
      }
      if(connected===false)continue;
    }
    // A complete 32-cell corridor lets the native search certify enclosed
    // islands once and reuse that proof across nearby crop service points.
    let path;
    try{path=nav.approachPath?nav.approachPath(a,point,a.radius,32):nav.path(a,point,a.radius,null,false,32);}
    catch(error){
      if(error?.name!=='SpatialChunkUnavailable')throw error;
      requestUnknownRaidTerrain(nav,error,a,point,a.radius);
      onUnknown?.();
      continue;
    }
    // Native attack leases certify the swept route after selection. Reject a
    // connector here if the continuous movement predicate disagrees with the
    // discrete route, so one stale or borderline connector cannot abort a raid.
    if(path&&nav.intentTaskPlanner){
      let previous=a;
      for(const next of path){
        if(!nav.segmentClear(previous,next,a.radius,null,false)){
          path=null;break;
        }
        previous=next;
      }
    }
    if(path&&(!accept||accept(point,path)))return {point,path};
  }
  return null;
}
export function canAttackCrop(s,p){
  return p.alive&&(cropImpactDamage(p)<CROP_HIT_POINTS-1||s.raid.introCropLimit===undefined||(s.raid.introCropsDestroyed??0)<s.raid.introCropLimit);
}
export function raidTarget(s,id){
  const eligible=t=>t.id===id&&(!('alive' in t)||canAttackCrop(s,t))&&(!('status' in t)||t.status==='intact');
  // Keep crop-first selection and eligibility without allocating a copy of
  // the complete farm history for every animal and simulation step.
  return activeCrops(s.plants).find(eligible)??s.structures.find(eligible);
}
function attackSiteRejection(s,a,nav,{target,approach:{point}}){
 if(targetReserved(s,a,target))return 'reserved-target';
 if(!reservedApproachClear(s,a,point))return 'reserved-approach';
 if(!actorSegmentClear(point,point,a,actorBlockers(s,a,false)))return 'occupied-approach';
 return nav.walkable(point.x,point.z,a.radius,null,false)?null:'physical-approach';
}
export function targetFor(s,a,nav,nativeCropOnly=false,interruption=null) {
  nav.planningObserver?.({kind:'attackSelection',actorId:a.id,elapsed:s.elapsed});
  const stats=nav.raidSelectionStats;
  const started=stats?performance.now():0;
  if(stats)stats.selections=(stats.selections??0)+1;
  try{
    const protectedFarm=nativeShelteredCropCenterSuccessor(s,a,nav.intentTaskPlanner?.nativeRaidFlightMember?.(s,a));
    const native=protectedFarm?null:nav.intentTaskPlanner?.planAttackCrop?.(s,a,{interruption});
    if(native&&stats){
      stats.nativeCropPlans=(stats.nativeCropPlans??0)+1;
      stats.nativeCropRegionQueries=(stats.nativeCropRegionQueries??0)+
        (native.regionQueries??0);
      stats.nativeCropRouteQueries=(stats.nativeCropRouteQueries??0)+
        (native.routeQueries??0);
      stats.nativeCropResults??={};
      stats.nativeCropResults[native.status]=
        (stats.nativeCropResults[native.status]??0)+1;
      if(native.status==='unknown'){
        stats.nativeUnknownCauses??={};
        const mask=native.diagnostics?.unknownCauseMask??0;
        for(let bit=0;bit<NATIVE_UNKNOWN_CAUSES.length;bit++)if(mask&(1<<bit)){
          const cause=NATIVE_UNKNOWN_CAUSES[bit];
          stats.nativeUnknownCauses[cause]=
            (stats.nativeUnknownCauses[cause]??0)+1;
        }
        for(const reason of NATIVE_REGION_UNKNOWN_REASONS)
          if(mask&(1<<(8+reason))){
          const cause=`region-reason-${reason}`;
          stats.nativeUnknownCauses[cause]=
            (stats.nativeUnknownCauses[cause]??0)+1;
        }
        stats.nativeUnknownDiagnostics??=[];
        if(stats.nativeUnknownDiagnostics.length<16)
          stats.nativeUnknownDiagnostics.push({actorId:a.id,
            day:s.day,time:s.time,frontier:native.frontier,
            ...native.diagnostics});
      }
    }
    if(native?.status==='found'){
      const rejected=canAttackCrop(s,native.target)?attackSiteRejection(s,a,nav,native):'ineligible';
      if(!rejected)
        return {...native,shieldId:null};
      if(interruption)throw Error('Guardian crop successor failed its acquired site check: '+rejected);
      if(stats){
        stats.nativeCropRejections??={};
        stats.nativeCropRejections[rejected]=
          (stats.nativeCropRejections[rejected]??0)+1;
      }
      nav.intentTaskPlanner.cancelAttackIntent(a.id);
    }
    if(native?.status==='unknown'&&native.frontier){
      const queued=nav.requestRaidFrontier?.(native.frontier)??false;
      if(stats){
        stats.nativeFrontierOffers=(stats.nativeFrontierOffers??0)+1;
        if(queued)stats.nativeFrontierQueued=(stats.nativeFrontierQueued??0)+1;
      }
    }
    if(nativeCropOnly)return null;
    let nativeWallStatus='not-requested';
    if(nav.intentTaskPlanner?.nativeWallSelectionEnabled&&
      (native?.status==='blocked'||native?.status==='unknown')){
      const wall=nav.intentTaskPlanner.planAttackWall(s,a);
      nativeWallStatus=wall?.status??'unavailable';
      if(stats&&wall){
        stats.nativeWallPlans=(stats.nativeWallPlans??0)+1;
        stats.nativeWallRouteQueries=(stats.nativeWallRouteQueries??0)+
          (wall.routeQueries??0);
        stats.nativeWallResults??={};
        stats.nativeWallResults[wall.status]=
          (stats.nativeWallResults[wall.status]??0)+1;
      }
      if(wall?.status==='found'){
        const rejected=attackSiteRejection(s,a,nav,wall);
        if(!rejected)return {...wall,shieldId:null};
        nav.intentTaskPlanner.cancelAttackIntent(a.id);
        if(stats){
          stats.nativeWallRejections??={};
          stats.nativeWallRejections[rejected]=
            (stats.nativeWallRejections[rejected]??0)+1;
        }
      }
    }
    // The native crop planner can leave interaction sites unresolved even
    // when the graph certifies that a wall separates the raid from the farm.
    // Ask the existing region/perimeter selector only for physical barriers;
    // do not re-enter its per-crop approach search on an unknown crop region.
    if(native?.status==='unknown'){
      const barrier=targetForImpl(s,a,nav,stats,{structuresOnly:true,
        skipConnectivityDemand:!!native.frontier});
      return barrier?.target?barrier:{unknown:true};
    }
    if(native?.status==='occupied')return {unknown:true,waitReason:'contention'};
    const fallback=targetForImpl(s,a,nav,stats);
    if(stats){
      const reason=native?.status??'unsupported',
        result=fallback?.unknown?'unknown':fallback?.target?.kind??
          (fallback?.target?'crop':'none');
      stats.legacyFallbacks??={};stats.legacyFallbackResults??={};
      stats.legacyFallbacks[reason]=(stats.legacyFallbacks[reason]??0)+1;
      stats.legacyFallbackResults[result]=
        (stats.legacyFallbackResults[result]??0)+1;
      stats.legacyFallbackMatrix??={};
      const key=`${reason}/${nativeWallStatus}`;
      const outcomes=stats.legacyFallbackMatrix[key]??={};
      outcomes[result]=(outcomes[result]??0)+1;
      if(nativeWallStatus==='occupied'&&fallback?.target){
        const samples=stats.occupiedWallFallbackSamples??=[];
        if(samples.length<8)samples.push({day:s.day,time:s.time,
          actorId:a.id,species:a.species,x:a.x,z:a.z,
          targetId:fallback.target.id,targetKind:fallback.target.kind,
          result});
      }
    }
    return fallback;
  }finally{
    if(stats)stats.selectionMs=(stats.selectionMs??0)+performance.now()-started;
    const scope=raidRegionDecisions.get(nav);
    if(stats&&scope){
      stats.maxRegionalQueriesPerTick=Math.max(stats.maxRegionalQueriesPerTick??0,scope.queries);
      stats.decisionCacheEntries=scope.decisions.size;
    }
  }
}
function targetForImpl(s,a,nav,stats,
  {structuresOnly=false,skipConnectivityDemand=false}={}){
  let unknown=false;
  const sealedWallSides=new Map();
  const sealedCropRepresentatives=[];
  const unresolvedCropRepresentatives=[];
  let certifiedSealedCrop=false;
  const scope=nav.spatialSectorRevision?regionDecisionScope(s,nav):null;
  const origin=scope?(nav.regionFor?.(a,a.radius,null,false)?.key??
    `unknown:${a.id}`):null;
  const originEnclosure=scope&&nav.enclosureFor?.(a,a.radius);
  const sectorRevision=scope?nav.spatialSectorRevision(a.radius):0;
  const markUnknown=()=>{unknown=true;};
  const groups=cropTargetGroups(s.plants);
  for(const group of groups){
    if(stats){stats.groups=(stats.groups??0)+1;stats.groupVisits??={};stats.groupVisits[group.id]=(stats.groupVisits[group.id]??0)+1;}
    const profile=String(a.radius),entry=group.regions.get(profile);
    let byRegion=entry?.version===nav.version&&entry?.sectors===sectorRevision?
      entry.byRegion:null;
    if(!byRegion){
      byRegion=new Map();
      for(const p of group.targets){
        const key=nav.regionFor?.(p,a.radius,null,false)?.key??`unknown:${group.id}`;
        if(!byRegion.has(key))byRegion.set(key,[]);
        byRegion.get(key).push(p);
      }
      group.regions.set(profile,{version:nav.version,sectors:sectorRevision,byRegion});
    }
    for(const [regionKey,candidates] of byRegion){
      if(stats)stats.regions=(stats.regions??0)+1;
      // One abstract connectivity query represents all crops in this region.
      const status=scope?cropRegionDecision(s,a,nav,group,regionKey,candidates,
        scope,origin,sectorRevision,!skipConnectivityDemand):
        nav.regionConnected?.(a,candidates[0],a.radius,null,false)===false?'blocked':'accessible';
      if(stats)stats[status]=(stats[status]??0)+1;
      if(status==='unknown'||status==='blocked'){
        const enclosure=scope&&enclosedCropRegion(nav,scope,group,regionKey,
          candidates,a.radius,sectorRevision);
        const definitelyOutside=enclosure?.status==='sealed'&&
          originEnclosure?.status!=='unknown'&&originEnclosure?.ids?.length>0&&
          !originEnclosure.ids.some(id=>enclosure.ids.includes(id));
        if(definitelyOutside){
          certifiedSealedCrop=true;
          if(status==='unknown'){
            const destination=regionKey.startsWith('unknown:')?
              `${group.id}:${regionKey}`:regionKey;
            scope.decisions.set(`${a.radius}:${origin}:${destination}`,
              {status:'blocked',at:s.elapsed,sectors:sectorRevision});
          }
          const perimeter=perimeterWallSides(nav,scope,enclosure,
            originEnclosure,a.radius,s.structures,sectorRevision);
          for(const [id,point] of perimeter)sealedWallSides.set(id,point);
          // The wall-only graph can have no path to a sealed crop when a
          // sampled wall side is unknown. Nominate only walls crossed toward
          // a nearby crop; the native path must still reach the attack side.
          if(!perimeter.size){
            sealedCropRepresentatives.push(...[...candidates]
              .sort((p,q)=>dist(a,p)-dist(a,q)).slice(0,8));
            sealedCropRepresentatives.sort((p,q)=>dist(a,p)-dist(a,q));
            sealedCropRepresentatives.length=Math.min(sealedCropRepresentatives.length,8);
          }
        }else if(status==='unknown'){
          unknown=true;unresolvedCropRepresentatives.push(candidates[0]);
        }
        continue;
      }
      if(structuresOnly)continue;
      const eligible=candidates.filter(p=>canAttackCrop(s,p)&&!targetReserved(s,a,p));
      if(!eligible.length)continue;
      eligible.sort((p,q)=>dist(a,p)-dist(a,q));
      for(const p of eligible){
        if(stats)stats.cropAttempts=(stats.cropAttempts??0)+1;
        const shield=spellAt(s,'shield',p),approach=reachableApproach(a,p,nav,shield,markUnknown,
          scope?{scope,origin,sectors:sectorRevision}:null);
        if(approach)return {target:p,reservation:targetReservationKey(p,a),approach,shieldId:shield?.id??null};
      }
    }
  }
  // Certified enclosures nominate their perimeter; unresolved regions leave
  // only independently reachable nearby structures as alternatives.
  const geometricWallCrops=[...unresolvedCropRepresentatives,...sealedCropRepresentatives];
  const structures=defensiveGroups(s),near=g=>Math.min(...g.targets.map(t=>dist(a,t)));
  structures.sort((p,q)=>groups.length?near(p)-near(q):q.value-p.value||near(p)-near(q)||p.id.localeCompare(q.id));
  for(const group of structures)for(const structure of [...group.targets].sort((p,q)=>dist(a,p)-dist(a,q)||p.id.localeCompare(q.id))) {
    if(targetReserved(s,a,structure))continue;
    if(nav.spatialSectorRevision){
      if(structure.kind==='wall'){
        const nearSide=sealedWallSides.get(structure.id);
        if(!nearSide&&certifiedSealedCrop&&!sealedCropRepresentatives.length)continue;
        if(!nearSide){
          // A missing graph edge or unresolved crop does not certify a wall.
          // The wall must intersect the route toward a crop and its near side
          // must be reachable in the native graph.
          const frame=wallCollisionFrame(structure);
          const local=point=>({x:(point.x-frame.x)*frame.c-(point.z-frame.z)*frame.s,
            z:(point.x-frame.x)*frame.s+(point.z-frame.z)*frame.c});
          const from=local(a),sign=Math.sign(from.z);
          if(!sign)continue;
          let between=false;
          for(const crop of geometricWallCrops){
            const to=local(crop);
            if(from.z*to.z>=0)continue;
            const crossing=from.x+(to.x-from.x)*(-from.z)/(to.z-from.z);
            if(Math.abs(crossing)<=frame.width+a.radius){between=true;break;}
          }
          if(!between)continue;
          const offset=frame.depth+a.radius+.6;
          const side={x:frame.x+Math.sin(frame.yaw)*offset*sign,
            z:frame.z+Math.cos(frame.yaw)*offset*sign};
          const reachable=wallSideDecision(nav,scope,a,side,structure.id,
            origin,sectorRevision);
          if(reachable!==true){if(reachable===null)unknown=true;continue;}
        }
        if(nearSide){
          const reachable=wallSideDecision(nav,scope,a,nearSide,structure.id,
            origin,sectorRevision);
          if(reachable!==true){if(reachable===null)unknown=true;continue;}
        }
      }
    }
    // An unloaded route to the same structure from the same native region is
    // one unresolved question, not one question per moving animal per tick.
    const key=scope?`approach:${a.radius}:${origin}:${structure.id}`:null;
    const old=key&&scope.decisions.get(key);
    if(old?.status==='unknown'&&old.sectors===sectorRevision&&s.elapsed-old.at<RAID_REGION_RETRY_SECONDS){unknown=true;continue;}
    const shield=spellAt(s,'shield',structure);
    let unresolved=false;
    const approach=reachableApproach(a,structure,nav,shield,()=>{unresolved=true;markUnknown();},
      scope?{scope,origin,sectors:sectorRevision}:null);
    if(key&&unresolved&&!approach){
      if(scope.decisions.size>=2048)scope.decisions.delete(scope.decisions.keys().next().value);
      scope.decisions.set(key,{status:'unknown',at:s.elapsed,sectors:sectorRevision});
    }
    if(approach)return {target:structure,reservation:targetReservationKey(structure,a),approach,shieldId:shield?.id??null};
  }
  return unknown?{unknown:true}:null;
}
export function warmRaidApproaches(state,specs,entry,nav){
  if(!entry)return;
  // Preview chooses only which static queries to warm. No preview choice,
  // reservation, motion or damage is copied back into the real simulation.
  const preview={...state,raid:{reservations:{},animals:specs.map(({radius},i)=>({id:`preview-${i}`,...entry.entries[i],radius,status:'entering',hitsRemaining:1}))}};
  const originalState=nav.state;
  try{
    nav.state=preview;
    for(const animal of preview.raid.animals){
      const selected=targetFor(preview,animal,nav);
      if(selected&&!selected.unknown){preview.raid.reservations[selected.reservation]=animal.id;animal.targetId=selected.target.id;animal.approach=selected.approach.point;}
    }
  }finally{nav.state=originalState;}
}
// Interrupt both authoritative intent ownership and the JS approach reservation.
// Recovery must select a fresh route from the displaced physical position.
export function interruptAnimalAttack(s,a,nav) {
 const interrupted=nav?.interruptNativeGuardianMotion?.(s,a);
 if(interrupted&&a.status==='waiting'){leaveWait(s.raid,a);a.status='entering';}
 if(!interrupted&&a.status==='attacking')nav?.intentTaskPlanner?.finishAttackIntent(a.id);
 release(s,a,interrupted?null:nav);a.destinationId=null;a.hitApplied=true;a.attackRemaining=0;
 if(a.status==='attacking')a.status='walking';
 return !!interrupted;
}
export function retreatAnimal(s,a,reason='magic',nav={}) {
 release(s,a,nav);a.hitApplied=true;a.attackRemaining=0;beginRetreat(s,a,nav,reason);
}
const returnFlights=new WeakMap();
export function shiftReturnEvent(state,w){return returnFlights.get(state.raid)?.get(w)?.raidSpawnSequence;}
function shiftOrigin(state,spawn){
 const birth=state.events.findLast(e=>e.type==='RaidSpawned'&&e.raidFacts?.id===state.raid.id);
 // A long wave can outlive the event ring. Only the validated retained
 // origin can stand in for its missing birth.
 return birth?birth.id==='event-'+spawn&&birth.simulationTime<=state.elapsed:pressureWaveBirth(state)?.sequence===spawn;
}
function shiftReturnRow(w){
 const {id,villageId,centerId,profile,x,z,heading,runPhase,walkPhase,carryPhase,runRemaining}=w;
 return {id,villageId,centerId,profile,x,z,heading,runPhase,walkPhase,carryPhase,runRemaining};
}
export function captureShiftReturns(state){
 const workers=state.workers.filter(w=>returningFromShift(state,w));
 if(!workers.length||!state.raid||state.raid.daytime!==false&&!pressureWaveBirth(state))return null;
 const spawn=shiftReturnEvent(state,workers[0]);
 if(!Number.isSafeInteger(spawn)||spawn<1||!shiftOrigin(state,spawn)||
    workers.some(w=>shiftReturnEvent(state,w)!==spawn))return null;
 return {version:1,raid:state.raid.id,at:state.elapsed,spawn,workers:workers.map(shiftReturnRow)};
}
export function declareShiftReturns(state,value,{disk=false}={}){
 const fail=()=>{throw Error('Invalid interrupted Home roster');};
 const active=state.workers.filter(w=>w.status!=='home');
 if(value?.version!==1||!state.raid||state.raid.daytime!==false&&!pressureWaveBirth(state)||state.raid.id!==value.raid||state.elapsed!==value.at||
    !Number.isSafeInteger(value.spawn)||value.spawn<1||!shiftOrigin(state,value.spawn)||
    !Array.isArray(value.workers)||!active.length||value.workers.length!==active.length)fail();
 const roster=new Map(value.workers.map(row=>[row?.id,row]));
 if(roster.size!==active.length)fail();
 for(const w of active){
  const row=roster.get(w.id);
  if(!row||w.status!=='fleeing'||w.incapacitated||w.hits>1||w.recovery||w.fallRemaining||w.raidReturn||w.taskId||w.crateId||w.path!==null||
     (disk?w.nativeRouteAdmission!==undefined:!['native-home','pending-raid-flight-resources'].includes(w.nativeRouteAdmission))||
     !state.villages.some(v=>v.id===w.villageId)||!state.structures.some(c=>c.id===w.centerId&&operational(c))||
     !Object.entries(shiftReturnRow(w)).every(([k,v])=>v===row[k]))fail();
 }
 for(const w of active){
  // A fresh request owns the saved position and phases. Running resumes
  // only once the current body has a valid corridor.
  if(disk){w.nativeRouteAdmission='pending-raid-flight-resources';w.running=false;}
  recordReturnFlight(state.raid,w,{raidSpawnSequence:value.spawn});
 }
 return active;
}

export function recordReturnFlight(raid,worker,request){
 let roster=returnFlights.get(raid);
 if(!roster)returnFlights.set(raid,roster=new Map());
 roster.set(worker,request);
}
// Only a fall owned by this raid's returning roster lacks a resumable checkpoint.
export function waveRecoveryPending(state){
 const roster=returnFlights.get(state.raid);
 if(!roster)return false;
 for(const [worker,flight] of roster){
   if(flight.waveFall&&!flight.waveShelter&&worker.incapacitated&&
      (worker.fallRemaining>0||worker.recovery||worker.recoveryExitRemaining>0))return true;
 }
 return false;
}
export function markWaveWorkerFall(state,worker,source,event){
 const roster=returnFlights.get(state.raid),held=roster?.get(worker);
 if(!held||!source||held.raidSpawnSequence!==source.raidSpawnSequence||
    held.actorId!==undefined&&held.actorId!==source.actorId||held.bodyId!==undefined&&held.bodyId!==source.bodyId||
    event?.type!=='WorkerIncapacitated'||event.targetId!==worker.id||event.simulationTime!==state.elapsed||
    worker.status!=='incapacitated'||!worker.incapacitated||worker.hits!==2||!(worker.fallRemaining>0))return false;
 roster.set(worker,{...held,actorId:source.actorId,bodyId:source.bodyId,waveFall:{hit:event.id,animal:event.animalId,at:event.simulationTime}});return true;
}
export function markWaveWorkerSheltered(state,worker,receipt){
 const roster=returnFlights.get(state.raid),held=roster?.get(worker),arrival=receipt?.reference,source=arrival?.sourceHome?.reference?.sourceRequest;
 if(!held?.waveFall||!source?.waveRecoveredFlight||'event-'+source.flightRecoveryHit!==held.waveFall.hit||
    source.raidSpawnSequence!==held.raidSpawnSequence||source.actorId!==held.actorId||source.bodyId!==held.bodyId||
    arrival.actorId!==source.actorId||arrival.bodyId!==source.bodyId||!Number.isSafeInteger(receipt.retiredSequence)||
    worker.status!=='home'||!worker.incapacitated||worker.hits!==2||worker.nativeRouteAdmission!==undefined)return false;
 roster.set(worker,{...held,waveShelter:{hit:held.waveFall.hit,actorId:source.actorId,bodyId:source.bodyId,
   retiredSequence:receipt.retiredSequence,villageId:worker.villageId}});return true;
}
function returningWaveFall(state,worker,request){
 const fall=request?.waveFall,event=fall&&state.events.find(e=>e.id===fall.hit);
 return !!fall&&event?.type==='WorkerIncapacitated'&&event.targetId===worker.id&&event.animalId===fall.animal&&
   event.simulationTime===fall.at&&fall.at<=state.elapsed&&worker.status==='incapacitated'&&worker.incapacitated&&worker.hits===2&&
   !worker.crateId&&!worker.taskId&&!worker.raidReturn&&['pending-raid-flight-resources','native-home'].includes(worker.nativeRouteAdmission);
}
function shelteredWaveFall(state,worker){
 const held=returnFlights.get(state.raid)?.get(worker),fall=held?.waveFall,proof=held?.waveShelter;
 const village=state.villages.find(v=>v.id===worker.villageId),entry=village?.entry??village;
 return !!fall&&!!proof&&proof.hit===fall.hit&&proof.actorId===held.actorId&&proof.bodyId===held.bodyId&&
   proof.villageId===worker.villageId&&Number.isSafeInteger(proof.retiredSequence)&&fall.at<=state.elapsed&&
   worker.status==='home'&&worker.incapacitated&&worker.hits===2&&entry?.x===worker.x&&entry?.z===worker.z&&
   !worker.nativeRouteAdmission&&!worker.crateId&&!worker.taskId&&!worker.raidReturn;
}
export function returningFromShift(state,worker,source){
 const request=returnFlights.get(state.raid)?.get(worker);
 return !!request&&(!source||source.raidSpawnSequence===request.raidSpawnSequence&&source.actorId===request.actorId&&source.bodyId===request.bodyId)&&
   (worker.status==='fleeing'&&!worker.incapacitated&&!worker.crateId&&!worker.taskId&&!worker.raidReturn&&
   ['pending-raid-flight-resources','native-home'].includes(worker.nativeRouteAdmission)||returningWaveFall(state,worker,request));
}
const shelteredWorker=worker=>worker.status==='home'&&!worker.raidReturn&&!worker.nativeRouteAdmission;
// Home is absent from the physical sweep only once its admission has
// retired. Find participants by that fact, not roster order or geography.
// The ABI for a sheltered gate still requires one registered witness.
export function nativeShelterWitness(state){
 const center=state.structures[0];
 if(center?.kind!=='center')return null;
 let witness=null;
 for(const worker of state.workers){
   if(!shelteredWorker(worker)||worker.centerId!==center.id||worker.hits||worker.incapacitated||
      worker.recovery||worker.fallRemaining)return null;
   if(!witness||worker.id<witness.id)witness=worker;
 }
 return witness;
}
export function nativeRaidFlightWorker(state){
 let flight=null;
 for(const worker of state.workers){
   if(shelteredWorker(worker))continue;
   if(flight)return null;
   flight=worker;
 }
 return flight??(state.workers.length===1?state.workers[0]:null);
}
function nativeIntroductoryLayout(state,animal,allowOpenGate=false){
 const raid=state.raid;
 return raid?.daytime===false&&raid.pressureFacts?.introductory===true&&
   Number.isSafeInteger(raid.introCropLimit)&&raid.animals.length===1&&raid.animals[0]===animal&&
   state.structures[0]?.kind==='center'&&state.structures.slice(1).every(wall=>wall.kind==='wall'&&wall.status==='intact'&&
     (!wall.gate||isFixedGate(wall)||nativeGateModelId(wall.material)&&(wall.gateOpen===0||allowOpenGate&&wall.gateOpen>0&&wall.gateOpen<=1)));
}
function nativeDesertIntroductoryCohort(state,animal){
 return state.biome==='desierto'&&nativeIntroductoryLayout(state,animal)&&state.workers.every(shelteredWorker);
}
function singleRaidOrigin(state,animal){
 const raid=state.raid,center=state.structures[0];
 if(raid?.daytime!==false||raid.animals.length!==1||raid.animals[0]!==animal||!hasRaidFootprint(animal)||
    center?.kind!=='center'||!state.workers.length||
    animal.magicDown||animal.magicImpact||animal.magicStunUntil>state.elapsed)return null;
 const worker=nativeRaidFlightWorker(state)??nativeShelterWitness(state);
 if(!worker||state.workers.some(w=>w.centerId!==center.id||w!==worker&&!shelteredWorker(w)))return null;
 const spawn=state.events.findLast(e=>e.type==='RaidSpawned'&&e.raidFacts?.id===raid.id);
 const actors=spawn?.raidFacts.actors,actor=actors?.length===1&&actors[0];
 if(!actor||actor.id!==animal.id||actor.species!==animal.species||spawn.raidFacts.day!==state.day||
    spawn.raidFacts.daytime!==false||spawn.simulationTime>state.elapsed||
    !Number.isSafeInteger(actor.hitsRemaining)||actor.hitsRemaining<1||
    !Number.isSafeInteger(animal.hitsRemaining)||animal.hitsRemaining<0||animal.hitsRemaining>actor.hitsRemaining)return null;
 return {worker,center,spawn,budget:actor.hitsRemaining};
}
function movingHomeOrigin(state,animal){
 return nativeIntroductoryLayout(state,animal,true)?singleRaidOrigin(state,animal):null;
}
function gateHitPair(state,index,gate){
 const damage=state.events[index],hit=state.events[index+1],target=hit?.presentation?.target,receipt=damage?.structureHit;
 return damage?.type==='StructureHit'&&damage.targetId===gate.id&&receipt?.maxHp===gate.maxHp&&
   receipt.kind==='wall'&&receipt.material===gate.material&&receipt.x===gate.x&&receipt.z===gate.z&&
   hit?.type==='AnimalLogicalHit'&&hit.targetId===gate.id&&hit.simulationTime===damage.simulationTime&&
   /^attack-[1-9]\d*$/.test(hit.attackId)&&hit.presentation?.shield===null&&target?.kind==='wall'&&target.gate===true&&
   ['material','x','z','yaw'].every(key=>target[key]===gate[key])?{damage,hit,receipt}:null;
}
// The causal predecessor is the last damage to this gate, not a calendar
// night. Bind the previous HP to the attacking member of its own raid.
function priorGateDamage(state,gate,hp,before){
 if(!(hp>0&&hp<gate.maxHp))return false;
 const index=state.events.findLastIndex(event=>event.type==='StructureHit'&&event.targetId===gate.id&&event.simulationTime<before);
 const pair=gateHitPair(state,index,gate);
 if(!pair||pair.receipt.hp!==hp||!(pair.receipt.previousHp>hp&&pair.receipt.previousHp<=gate.maxHp))return false;
 const raid=state.events.findLast((event,i)=>i<index&&event.type==='RaidSpawned');
 return !!raid&&raid.simulationTime<=pair.damage.simulationTime&&
   raid.raidFacts?.actors?.some(actor=>actor.id===pair.damage.animalId&&actor.species===pair.hit.species)===true;
}
function breachedOnContact(state,animal,gate,origin){
 return !!origin&&origin.budget>1&&!!gate?.gate&&!isFixedGate(gate)&&gate.status==='intact'&&
   !!nativeGateModelId(gate.material)&&gate.gateOpen===0&&
   gate.hp<=animalStructureDamage(animal)*(1-wallDamageReduction(gate,state))&&
   priorGateDamage(state,gate,gate.hp,origin.spawn.simulationTime);
}
export function nativeDamagedGateTarget(state,animal,gate){
 const origin=movingHomeOrigin(state,animal);
 return !!origin&&animal.hitsRemaining===origin.budget&&breachedOnContact(state,animal,gate,origin);
}
// Validate the spent part of this actor's budget from adjacent physical
// and logical receipts. A duplicate attack cannot fund another successor.
function centerHitsSince(state,animal,center,index,prior){
 const seen=new Set(prior?[prior.attackId]:[]);
 let count=0,last;
 for(let i=index+1;i<state.events.length;i++){
   const damage=state.events[i];
   if(damage.type!=='StructureHit'||damage.animalId!==animal.id)continue;
   const hit=state.events[i+1];
   if(damage.targetId!==center.id||damage.structureHit?.kind!=='center'||damage.simulationTime>state.elapsed||
      hit?.type!=='AnimalLogicalHit'||hit.targetId!==center.id||hit.species!==animal.species||
      hit.presentation?.target?.kind!=='center'||hit.presentation.shield!==null||seen.has(hit.attackId)||
      !/^attack-[1-9]\d*$/.test(hit.attackId)||hit.simulationTime!==damage.simulationTime||
      hit.presentation.elapsed!==damage.simulationTime||prior&&hit.simulationTime<=prior.simulationTime)return null;
   seen.add(hit.attackId);
   count++;last=hit;
 }
 return {count,last};
}
function directCenterSpentHits(state,animal,{center,spawn,budget}){
 if(!operational(center)||animal.hitsRemaining>=budget||
    (animal.targetId?animal.targetId!==center.id:animal.hitsRemaining!==0||animal.reservation))return false;
 const hits=centerHitsSince(state,animal,center,state.events.lastIndexOf(spawn));
 return hits?.count===budget-animal.hitsRemaining&&
   (animal.targetId?state.raid.reservations[animal.reservation]===animal.id:hits.last?.attackId===animal.attackId);
}
export function nativeDamagedGatePresentation(state,animal,reference){
 if(reference.purpose!=='gate'||!animal||animal.id!=='animal-'+reference.actorId||
    animal.targetId!=='structure-'+reference.targetId||!introductoryHomeLayout(state,animal,true))return false;
 const worker=nativeRaidFlightWorker(state);
 const flight=worker?.status==='fleeing'&&['native-home','pending-raid-flight-resources'].includes(worker.nativeRouteAdmission)?worker:null;
 const subject=nativeCropRouteSubject(state,animal,flight,{purpose:'gate',center:reference.centerId});
 if(!subject||subject.center!==state.structures[0]||!nativeDamagedGateTarget(state,animal,subject.target))return false;
 return subject.target.x===reference.targetX&&subject.target.z===reference.targetZ&&
   subject.center.x===reference.centerX&&subject.center.z===reference.centerZ;
}
function introductoryHomeLayout(state,animal,requiresGate=false){
 const origin=movingHomeOrigin(state,animal);
 if(!origin)return false;
 const gates=state.structures.filter(wall=>wall.gate);
 const wounded=gates.filter(wall=>wall.hp!==wall.maxHp);
 const breach=wounded.length===1&&breachedOnContact(state,animal,wounded[0],origin);
 const validHealth=!wounded.length||breach&&(animal.hitsRemaining===origin.budget||directCenterSpentHits(state,animal,origin));
 return (!requiresGate||gates.length>0)&&validHealth;
}
export function nativeFarmFlightUsesBirthCut(state,animal){
 return animal.hitsRemaining===2||animal.hitsRemaining>0&&state.structures.some(wall=>wall.status==='intact'&&isFixedGate(wall));
}
export function nativeDesertShelteredCenterRaid(state,animal){
 return hasRaidFootprint(animal)&&
   (nativeDesertIntroductoryCohort(state,animal)||state.workers.every(shelteredWorker)&&introductoryHomeLayout(state,animal,true));
}
export function nativePendingNightCenterMatches(state,request){
 const [animal]=state.raid?.animals??[],center=state.structures[0];
 return nativeDesertShelteredCenterRaid(state,animal)&&pendingCenterRequestMatches(state,animal,center,request);
}
function pendingCenterRequestMatches(state,animal,center,request){
 return !!request&&request.purpose==='center'&&pendingShelteredApproachMatches(state,animal,center,center,request);
}
function pendingShelteredApproachMatches(state,animal,center,target,request){
 return (
   animal.id==='animal-'+request.actorId&&animal.status==='entering'&&!animal.path&&!animal.attackId&&
   animal.targetId===target.id&&center.id==='structure-'+request.centerId&&target.id==='structure-'+request.targetId&&
   center.x===request.centerX&&center.z===request.centerZ&&target.x===request.targetX&&target.z===request.targetZ&&
   state.raid.reservations[animal.reservation]===animal.id&&animal.radius===request.radius&&
   animal.x===request.x&&animal.z===request.z&&(animal.heading??0)===request.yaw&&(animal.motionPhase??0)===request.phase);
}
export const nativeInlandCenterBiome=biome=>biome==='gran-rio'||biome==='volcanes';
// Home may be replaced at the executed pose. Game proves the roster and
// current terrain objects. Wild Engine proves the lease, motor and sweeps.
export function nativeGateFlightLayout(state,animal){
 const {raid,structures,workers}=state,center=structures[0];
 if(raid?.daytime!==false||raid.animals.length!==1||raid.animals[0]!==animal||!animal||
    !hasRaidFootprint(animal)||
    animal.magicImpact||animal.magicDown||animal.magicStunUntil>state.elapsed||
    center?.kind!=='center'||!workers.length)return false;
 let hasGate=false,active=0;
 for(const worker of workers){
   if(worker.centerId!==center.id||worker.incapacitated||worker.recovery||worker.fallRemaining||worker.raidReturn)return false;
   if(!shelteredWorker(worker)&&(worker.status!=='fleeing'||++active>1))return false;
 }
 for(let i=1;i<structures.length;i++){
   const wall=structures[i];
   if(wall.kind!=='wall'||wall.status!=='intact')return false;
   if(!wall.gate)continue;
   if(!nativeGateModelId(wall.material)||wall.gateOpen!==0&&wall.gateOpen!==1)return false;
   hasGate=true;
 }
 if(!hasGate)return false;
 const spawn=state.events.findLast(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===raid.id);
 return spawn?.raidFacts.day===state.day&&spawn.raidFacts.daytime===false&&spawn.simulationTime<=state.elapsed&&
   spawn.raidFacts.actors?.some(actor=>actor.id===animal.id&&actor.species===animal.species)===true;
}
export function nativeMovingHomeCenterRaid(state,animal=state.raid?.animals?.[0]){
 if(introductoryHomeLayout(state,animal,true))return true;
 if(state.biome==='desierto')return introductoryHomeLayout(state,animal);
 if(nativeGateFlightLayout(state,animal))return true;
 return state.raid?.daytime===false&&(state.biome==='gran-canon'?['warthog','lion','rhino'].includes(animal?.species):
   nativeInlandCenterBiome(state.biome)&&['lion','rhino'].includes(animal?.species));
}
export function nativeSingleCenterNight(state){
 const {raid,structures}=state;
 return raid?.daytime===false&&
   raid.animals.length===1&&hasRaidFootprint(raid.animals[0])&&
   // Only the introductory plan writes a crop cap. The target selector
   // enforces it, not the physical admission of a post-intro body.
   (raid.pressureFacts?.introductory===false?raid.introCropLimit===undefined:
     Number.isSafeInteger(raid.introCropLimit)&&raid.introCropLimit>=0)&&
   structures.length===1&&structures[0].kind==='center';
}
// After the ordinary selector runs, an attackable crop outside the selected
// approach does not invalidate a center target. All civil bodies must be home.
export function nativeShelteredNightCenterTarget(state,animal,target){
 return target===state.structures[0]&&nativeShelteredCropRaid(state,animal);
}
export function nativeShelteredSingleCenterNight(state,animal){
 return nativeSingleCenterNight(state)&&state.raid.animals[0]===animal&&state.workers.every(w=>shelteredWorker(w)||returningFromShift(state,w));
}
export function nativeCarryRaid(state,animal,worker){
 const raid=state.raid;
 if(raid?.daytime!==true||raid.animals.length!==1||raid.animals[0]!==animal||
    !hasRaidFootprint(animal)||!worker||state.workers.length!==1||state.workers[0]!==worker||
    worker.centerId!==state.structures[0]?.id)return false;
 const index=state.events.findLastIndex(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===raid.id);
 const spawn=state.events[index],drop=state.events[index-1];
 return drop?.type==='CrateDropped'&&drop.simulationTime===spawn.simulationTime&&
   spawn.raidFacts.actors?.some(actor=>actor.id===animal.id&&actor.species===animal.species)===true;
}
export function nativeShelteredCarryCrop(state,animal){
 const worker=state.workers[0];
 return !!worker&&shelteredWorker(worker)&&nativeCarryRaid(state,animal,worker);
}
export function nativeMovingHomeCropRaid(state,animal,worker){
 return worker?.status==='fleeing'&&nativeCarryRaid(state,animal,worker)||
   state.biome==='gran-canon'&&nativeSingleCenterNight(state)&&state.raid.animals[0]===animal&&
   animal.species==='warthog'&&state.workers.length===1&&state.workers[0]===worker&&
   worker?.status==='fleeing'&&worker.centerId===state.structures[0].id;
}
function nativeClosedGateIntroductoryNightLayout(state,{damagedPalisades=false}={}){
 const {raid,structures}=state;
 if(raid?.daytime!==false||raid.pressureFacts?.introductory!==true||raid.animals.length!==1)return false;
 const walls=structures.slice(1);
 const gates=walls.filter(wall=>wall.gate);
 return gates.length>0&&gates.every(gate=>nativeGateModelId(gate.material)!==undefined&&gate.gateOpen===0)&&
   walls.every(wall=>wall.kind==='wall'&&wall.status==='intact'&&
     (wall.hp===wall.maxHp||damagedPalisades&&wall.material==='empalizada'));
}
function nativeShelteredClosedGateCenterNight(state){
 const {raid,structures}=state;
 const damagedPalisades=nativeShelteredPalisadeRaid(state,raid?.animals[0]);
 return structures[0]?.kind==='center'&&nativeClosedGateIntroductoryNightLayout(state,{damagedPalisades})&&
   Number.isSafeInteger(raid.introCropLimit)&&hasRaidFootprint(raid.animals[0]);
}
export function nativePendingClosedGateApproachMatches(state,request){
 if(!request||request.restore||!nativeShelteredClosedGateCenterNight(state)||!state.workers.every(shelteredWorker))return false;
 const [animal]=state.raid.animals,[center]=state.structures;
 if(center.status!=='intact')return false;
 if(request.purpose==='center')return pendingCenterRequestMatches(state,animal,center,request);
 if(request.purpose==='wall'){
   const wall=state.structures.find(row=>row.id==='structure-'+request.targetId);
   return nativeShelteredSolidWallTarget(state,animal,wall)&&pendingShelteredApproachMatches(state,animal,center,wall,request);
 }
 const gate=state.structures.find(wall=>wall.id==='structure-'+request.targetId);
 return request.purpose==='gate'&&nativeShelteredPalisadeBirthTarget(state,animal,gate)&&
   pendingShelteredApproachMatches(state,animal,center,gate,request);
}
// The first native crop cohort has one mobile body and only inactive workers.
// A different encounter, protection or reservation requires a new admission.
export function nativeCenterAttackCohort(state,flightWorker=null){
 const [target]=state.structures,animal=state.raid?.animals[0];
 if(flightWorker&&nativeRaidFlightWorker(state)===flightWorker&&(nativeGateFlightLayout(state,animal)||
    introductoryHomeLayout(state,animal,state.biome!=='desierto')))return true;
 if(!flightWorker&&nativeGateFlightLayout(state,animal)&&state.workers.every(shelteredWorker)&&
    (animal.targetId===target.id||state.events.some(event=>event.type==='StructureHit'&&
      event.targetId===target.id&&event.animalId===animal.id)))
   return !activeCrops(state.plants).some(crop=>canAttackCrop(state,crop));
 // Before selection, crops have priority. After selection the target and
 // reservation are checked independently by nativeCropRouteSubject.
 if(!flightWorker&&nativeShelteredCropRaid(state,animal)||
    flightWorker&&state.workers.includes(flightWorker)&&nativeSingleCenterNight(state)&&nativeMovingHomeCenterRaid(state)&&
    state.workers.every(worker=>worker===flightWorker||shelteredWorker(worker)))
   return !activeCrops(state.plants).some(crop=>canAttackCrop(state,crop));
 if(state.biome==='sabana')return state.raid?.daytime===true&&target?.kind==='center'&&
   (state.structures.length===1||!flightWorker&&nativeClosedGateIntroductoryNightLayout(state))&&
   state.workers.length===1&&state.workers.every(worker=>worker===flightWorker||shelteredWorker(worker));
 if(state.biome!=='desierto')return false;
 const gatedRefuge=!flightWorker&&state.workers.every(shelteredWorker)&&introductoryHomeLayout(state,animal,true);
 return (state.workers.length<=1||gatedRefuge)&&state.workers.every(worker=>worker===flightWorker||shelteredWorker(worker))&&
   target?.kind==='center'&&(state.workers.length>0||state.structures.every(structure=>structure.kind==='center'))&&
   !activeCrops(state.plants).length;
}
export function nativeCenterAttackSite(state,target){
 return !!target&&operational(target)&&state.structures.includes(target);
}
function animalStructureDamage(animal){
 return validDamageProfile(animal.damageProfile)?animal.damageProfile.structureDamage:animalSpec(animal.species).structure_hit_damage;
}
export function centerSurvivesStrikes(target,animal,hits){
 return target.hp-animalStructureDamage(animal)*hits>collapseThreshold(target)+1e-9;
}
function centerFootprintGap(a,b){
 if(footprintsOverlap(a,b))return 0;
 return Math.min(...a.map(point=>footprintDistance(b,point.x,point.z)),
   ...b.map(point=>footprintDistance(a,point.x,point.z)));
}
function centerCollapseWalkDistance(animal){
 const clips=ANIMAL_ACTIONS.animals[animal.species].clips;
 // A successor moves at approach speed, then the native strike must reach
 // the end of its clip before Game can apply the hit.
 const shortest=Math.min(...raidStrikeClips.map(name=>clips[name].duration));
 return Math.max(0,CENTER_COLLAPSE_SECONDS+.02-shortest)*APPROACH_SPEED;
}
function nativeCenterCollapseSuccessors(state,animal,target){
 if(state.biome!=='desierto'||state.structures.some(structure=>
   structure.kind==='center'&&structure.status==='collapsing'))return null;
 const centers=state.structures.filter(center=>center!==target&&operational(center));
 const damage=animalStructureDamage(animal);
 const untilCollapse=Math.max(1,Math.ceil((target.hp-collapseThreshold(target)-1e-9)/damage));
 return centers.length&&centers.every(next=>centerSurvivesStrikes(next,animal,animal.hitsRemaining-untilCollapse))?
   centers:null;
}
export function nativeLiveCenterRaidCanArm(state,plan){
 const centers=state.structures.filter(operational);
 if(!centers.length)return false;
 if(state.structures.length===1)return true;
 // Arming the empty clock commits Game to native execution at birth.
 // Cover every possible target until the ordinary selector chooses one.
 const species=plan.group[0],actor=plan.actors?.[0],spec=animalSpec(species);
 const animal={species,damageProfile:actor?.damageProfile,hitsRemaining:actor?.hits??spec.hit_budget_max,
   radius:ANIMAL_ACTIONS.animals[species].presentation.footprint.radius};
 return state.structures.every(center=>center.status==='ruined'||operational(center))&&centers.every(center=>{
  if(centerSurvivesStrikes(center,animal,animal.hitsRemaining))return true;
  // Before spawn no exit has been selected. Every possible route to a
  // successor must leave either its approach or its strike live at the cut.
  if(centerSurvivesStrikes(center,animal,(actor?.hits??spec.hit_budget_min)-1))return false;
  const successors=nativeCenterCollapseSuccessors(state,animal,center);
  if(!successors)return false;
  const hull=centerFootprint(center,state).footprint;
  const clearance=animal.radius+.5,minimum=centerCollapseWalkDistance(animal);
  return successors.every(next=>centerFootprintGap(hull,centerFootprint(next,state).footprint)-2*clearance>minimum);
 });
}
export function nativeLiveCenterAttackSite(state,animal,target,approach=null,nav=null){
 if(!nativeCenterAttackSite(state,target))return false;
 if(!state.structures.some(center=>center!==target&&center.kind==='center')||
    centerSurvivesStrikes(target,animal,animal.hitsRemaining))return true;
 // The collapse needs an approach, strike or retreat that lasts through its substep.
 const exit=animal.exit??animal.spawn;
 if(!approach||!exit)return false;
 if(centerSurvivesStrikes(target,animal,animal.hitsRemaining-1))
  return Math.hypot(Math.fround(approach.x)-Math.fround(exit.x),Math.fround(approach.z)-Math.fround(exit.z))>
    (CENTER_COLLAPSE_SECONDS+.02)*RETREAT_SPEED;
 const centers=nav&&nativeCenterCollapseSuccessors(state,animal,target);
 if(!centers)return false;
 const from={...animal,x:Math.fround(approach.x),z:Math.fround(approach.z)};
 const minimum=centerCollapseWalkDistance(animal),clearance=animal.radius+.5;
 // Game may choose any of these centers when the strike finishes.
 return centers.every(next=>footprintDistance(centerFootprint(next,state).footprint,from.x,from.z)-clearance>minimum)&&
   centers.some(next=>!!reachableApproach(from,next,nav)?.path?.length);
}
export function nativeCenterCollapseSite(state,animal,finishedAt){
 if(!animal?.hitApplied||!animal.attackId)return null;
 const hit=state.events.findLast(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
   event.presentation?.target?.kind==='center'&&event.presentation.shield===null);
 const center=hit&&state.structures.find(item=>item.id===hit.targetId&&item.kind==='center');
 if(hit)return nativeCenterCollapseImpact(state,animal,center,{ruined:center?.status==='ruined'&&
   hit.simulationTime===finishedAt})===hit?center:null;
 // A peer may have invalidated this target during the acquired swing.
 // The spent swing stays finished, even when another center remains.
 if(!Number.isFinite(finishedAt)||!state.raid?.animals.includes(animal))return null;
 return missedCenterSite(state,animal,finishedAt);
}
// The collapsing center retains the impact that started its countdown even
// after the animal acquires a different target and attack id.
export function nativeCenterCollapseImpact(state,animal,center,{ruined=false}={}){
 if(!animal||center?.kind!=='center'||(ruined?center.status!=='ruined'||center.hp!==0:
    center.status!=='collapsing'||!(center.collapseRemaining>0))||
    !state.structures.includes(center))return null;
 const threshold=collapseThreshold(center)+1e-9;
 const index=state.events.findLastIndex(event=>event.type==='StructureHit'&&event.animalId===animal.id&&
   event.targetId===center.id&&event.structureHit?.kind==='center'&&event.structureHit.previousHp>threshold&&
   (ruined||event.structureHit.hp===center.hp)&&event.structureHit.hp<=threshold&&event.structureHit.maxHp===center.maxHp&&
   event.structureHit.x===center.x&&event.structureHit.z===center.z);
 if(index<0)return null;
 const damage=state.events[index],hit=state.events[index+1],pose=hit?.presentation?.animal;
 if(hit?.type!=='AnimalLogicalHit'||hit.targetId!==center.id||hit.species!==animal.species||
    !/^attack-[1-9]\d*$/.test(hit.attackId)||hit.presentation?.target?.kind!=='center'||hit.presentation.shield!==null||
    hit.simulationTime!==damage.simulationTime||hit.presentation.elapsed!==damage.simulationTime||
    !Number.isFinite(pose?.x)||!Number.isFinite(pose?.z)||pose.x!==damage.presentation?.x||pose.z!==damage.presentation?.z||
    !(damage.simulationTime<=state.elapsed))return null;
 const end=damage.simulationTime+CENTER_COLLAPSE_SECONDS;
 if(ruined?!state.events.some(event=>event.type==='StructureRuined'&&event.targetId===center.id&&event.structureKind==='center'&&
    event.presentation?.x===center.x&&event.presentation?.z===center.z&&event.simulationTime>=end-1e-7&&
    event.simulationTime<=Math.min(end+.020000001,state.elapsed)):
    Math.abs(end-state.elapsed-center.collapseRemaining)>1e-7)return null;
 return hit;
}
export function nativeShelteredCenterActor(state,animal){
 const raid=state.raid;
 if(raid?.animals.length!==1||raid.animals[0]!==animal)return false;
 if(state.biome==='desierto'&&!nativeShelteredCropRaid(state,animal)){
  const center=state.structures[0];
  const successor=nativeGateToCenterOwner(state,animal);
  return !!center&&(nativeDesertShelteredCenterRaid(state,animal)||successor?.center===center)&&(animal.targetId===center.id||
   !animal.targetId&&state.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
    event.targetId===center.id&&event.presentation?.target?.kind==='center'));
 }
 if(!nativeCenterAttackCohort(state)){
  const center=state.structures[0];
  return nativeShelteredNightCenterTarget(state,animal,center)&&(animal.targetId===center.id||
   !animal.targetId&&state.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
    event.targetId===center.id&&event.presentation?.target?.kind==='center'));
 }
 if(!raid.daytime)return hasRaidFootprint(animal);
 const center=state.structures[0].id;
 return hasRaidFootprint(animal)&&(animal.targetId===center||state.events?.some(event=>
   event.type==='StructureHit'&&event.animalId===animal.id&&event.targetId===center));
}
// Crop admission is independent of the chosen target. The selector can spend
// its last crop allowance while other plants are still alive. The same test
// applies before acquiring the route and when its strike is reconstructed.
export function nativeShelteredCropRaid(state,animal){
 if(nativeShelteredSingleCenterNight(state,animal)||nativeShelteredCarryCrop(state,animal))return true;
 return hasRaidFootprint(animal)&&
   nativeIntroductoryLayout(state,animal)&&state.workers.every(shelteredWorker);
}
export function nativeShelteredPendingPressureWave(state){
 const next=eligiblePendingRaidWavePlan(state),raid=state.raid;
 return !!next&&nativeShelteredWaveProfile(state)&&(state.structures.some(operational)||nativeRuinedPressureWave(state))&&
   next.index===raid.waveIndex+1&&next.actors.length===raid.waves[next.index]?.length&&
   next.actors.every((entry,i)=>entry.species===raid.waves[next.index][i].species);
}
export function nativeRuinedPressureWave(state){
 const {raid,structures,plants}=state;
 return !!raid&&(raid.waveIndex>0||!!raid.pendingWavePlan)&&structures.some(s=>s.kind==='center')&&
   structures.every(s=>s.status==='ruined'&&s.hp===0)&&activeCrops(plants).length===0;
}
function nativeShelteredWaveProfile(state){
 const {raid,structures,workers}=state;
 // A crop has a reference center. Each structural route owns its actual
 // target. A moving leaf also needs its clock and crossing reservations.
 const sheltered=typeof raid?.daytime==='boolean'&&(raid.waves===undefined?raid.pressureFacts===undefined:
   !raid.daytime&&typeof raid.pressureFacts?.introductory==='boolean')&&
   structures[0]?.kind==='center'&&
   structures.every(s=>s.kind==='center'&&['intact','collapsing','ruined'].includes(s.status)||s.kind==='wall'&&['intact','collapsing','ruined'].includes(s.status)&&
     (!s.gate||isFixedGate(s)||nativeGateModelId(s.material)&&s.gateOpen>=0&&s.gateOpen<=1))&&
   workers.every(w=>shelteredWorker(w)&&(!w.incapacitated||shelteredWaveFall(state,w))||returningFromShift(state,w));
 if(!sheltered)return false;
 // Membership describes the roster. A spell suspends only the struck
 // actor. Its owner is checked separately in nativeCropCohortCurrent.
 return !!nativePressureWaveMembers(raid);
}
function waveBirth(state,animal){
 const birth=pressureWaveBirth(state),source=birth?.members.get(animal.id);
 return source?{spawn:birth.spawn,source}:null;
}
function waveUnspentOrigin(state,animal){
 if(animal.hitApplied!==false||animal.attackId)return null;
 const birth=waveBirth(state,animal);
 return birth?.source.hitsRemaining===animal.hitsRemaining?birth.spawn:null;
}
function waveSpentOrigin(state,animal,before){
 if(!animal.hitApplied||!animal.attackId||!(animal.hitsRemaining>0))return null;
 const birth=waveBirth(state,animal);
 if(!birth||birth.source.hitsRemaining<=animal.hitsRemaining)return null;
 const {cropPrefix:prefix,cropMissPrefix:miss,structurePrefix:structural}=birth.source;
 let crops=prefix?.count??0,spent=crops+(miss?.count??0)+(structural?.count??0);
 let lastAttack,latest=0;
 for(const entry of [prefix,miss?.last,structural?.last]){
   if(!entry)continue;
   if((entry.at??entry.simulationTime)>=before)return null;
   const seq=entry.sequence??waveEventSequence(entry.id);
   if(seq>latest){lastAttack=entry.attackId;latest=seq;}
 }
 for(let i=state.events.indexOf(birth.spawn)+1;i<state.events.length;i++){
   const damage=state.events[i];
   if(damage.simulationTime>=before)break;
   // A swing that outlives its target spends one charge but causes no
   // damage. Older events identify only the actor's still-current swing.
   if(damage.type==='AnimalLogicalMiss'&&damage.reason===undefined&&
      (damage.animalId===animal.id||damage.animalId===undefined&&damage.attackId===animal.attackId)){
     if(damage.cropLoss){
       if(!lostCropSwing(state,animal,damage,birth.spawn))return null;
       lastAttack=damage.attackId;spent++;continue;
     }
     const site=state.structures.find(s=>s.id===damage.targetId&&s.kind==='center');
     if(!site||damage.species!==animal.species||!state.raid.animals.some(hitter=>{
       const impact=nativeCenterCollapseImpact(state,hitter,site,{ruined:site.status==='ruined'});
       return impact&&impact.simulationTime<=damage.simulationTime;
     }))return null;
     lastAttack=damage.attackId;spent++;continue;
   }
   if(waveCropContact(damage)?.animalId===animal.id){
     if(damage.species!==animal.species||animal.agriculturalAttackIds?.[crops++]!==damage.attackId)return null;
     lastAttack=damage.attackId;spent++;continue;
   }
   if(damage.type!=='StructureHit'||damage.animalId!==animal.id||!(damage.structureHit?.hp<damage.structureHit?.previousHp))continue;
   const hit=waveStructureContact(damage,state.events[i+1]);
   if(!hit||hit.species!==animal.species||!state.structures.some(s=>s.id===hit.targetId&&s.kind===hit.kind))return null;
   lastAttack=hit.attackId;spent++;
 }
 return crops===(animal.agriculturalAttackIds?.length??0)&&lastAttack===animal.attackId&&spent===birth.source.hitsRemaining-animal.hitsRemaining?birth.spawn:null;
}
function waveCenterApproach(state,peer,center,impactAt){
 return ['entering','walking'].includes(peer.status)&&peer.targetId===center.id&&
   peer.reservation===targetReservationKey(center,peer)&&
   (!operational(center)||state.raid.reservations[peer.reservation]===peer.id)&&
   !!(waveUnspentOrigin(state,peer)||waveSpentOrigin(state,peer,impactAt));
}
function waveRetreatFact(state,animal,spawn){
 if(!spawn||!['retreating','gone'].includes(animal.status)||animal.targetId||animal.reservation)return null;
 return state.events.findLast(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&
   event.species===animal.species&&event.hitsRemaining===animal.hitsRemaining&&
   (event.reason==='waiting-expired-or-stage-blocked'||event.reason==='no-reachable-unleased-target')&&
   event.simulationTime>=spawn.simulationTime&&event.simulationTime<=state.elapsed)??null;
}
function unspentWaveRetreatFact(state,animal){return waveRetreatFact(state,animal,waveUnspentOrigin(state,animal));}
function unspentWaveWaitAtSpawn(state,animal){
 if(!['entering','waiting'].includes(animal.status)||animal.targetId||animal.reservation||animal.path||
    animal.approach||(animal.motionPhase??0)!==0)return false;
 const spawned=waveUnspentOrigin(state,animal)?.raidFacts.actors.find(actor=>actor?.id===animal.id);
 return !!spawned?.spawn&&animal.x===spawned.spawn.x&&animal.z===spawned.spawn.z&&
   animal.spawn?.x===spawned.spawn.x&&animal.spawn?.z===spawned.spawn.z;
}
function waveCenterStrike(state,animal,center){
 if(animal.targetId!==center.id||animal.approachShieldId||animal.hitsRemaining<=0)return null;
 const key=targetReservationKey(center,animal);
 if(animal.reservation!==null&&(animal.reservation!==key||state.raid.reservations[key]!==animal.id))return null;
 return savedRaidStrike(animal);
}
function waveCenterMiss(state,animal,center,impact){
 if(!animal.hitApplied||!animal.attackId||animal.targetId||animal.reservation)return null;
 const miss=state.events.findLast(event=>event.type==='AnimalLogicalMiss'&&event.attackId===animal.attackId&&
   event.species===animal.species&&event.targetId===center.id&&event.reason===undefined&&
   (event.animalId===undefined||event.animalId===animal.id)&&
   event.simulationTime>=impact.simulationTime&&event.simulationTime<=state.elapsed);
 if(!miss)return null;
 if(animal.status==='walking')return miss;
 return ['retreating','gone'].includes(animal.status)&&state.events.some(event=>event.type==='AnimalRetreating'&&
   event.targetId===animal.id&&event.species===animal.species&&event.reason==='no-reachable-unleased-target'&&
   event.hitsRemaining===animal.hitsRemaining&&event.simulationTime>=miss.simulationTime&&
   event.simulationTime<=state.elapsed)?miss:null;
}
// Find the impact that invalidated this swing, which can belong to a
// different center than the one currently completing its collapse.
function missedCenterSite(state,animal,at){
 if(!animal.hitApplied||!animal.attackId||animal.targetId||animal.reservation)return null;
 const miss=state.events.findLast(e=>e.type==='AnimalLogicalMiss'&&e.attackId===animal.attackId);
 if(!miss||at!==undefined&&miss.simulationTime!==at)return null;
 const site=state.structures.find(s=>s.id===miss.targetId&&s.kind==='center');
 if(!site)return null;
 return state.raid.animals.some(hitter=>{
   const cause=nativeCenterCollapseImpact(state,hitter,site,{ruined:site.status==='ruined'});
   return cause&&waveCenterMiss(state,animal,site,cause)===miss;
 })?site:null;
}
// The original center sets the run-to-walk transition of an issued
// crop route. It is not the attack target or a new lease.
export function waveCropPaceSite(state,request){
 if(!request||request.purpose!==undefined)return null;
 const id=request.centerId??request.center;
 if(!Number.isSafeInteger(id)||id<=0)return null;
 const site=state.structures.find(s=>s.id==='structure-'+id);
 return site?.kind==='center'&&site.x===request.centerX&&site.z===request.centerZ&&
   (operational(site)||site.status==='collapsing'||site.status==='ruined'&&site.hp===0)?site:null;
}
function centerRuinStrikeActor(state,{proof,at},target){
 const {reference:r,attackId}=proof;
 if(r.kind!==27||r.endTime>at||state.elapsed<at||!target||target.x!==r.targetX||target.z!==r.targetZ)return null;
 const center=state.structures.find(s=>s.id==='structure-'+r.centerId);
 if(!center||center.x!==r.centerX||center.z!==r.centerZ||
    (r.purpose==='center'?center!==target||target.id!=='structure-'+r.targetId:
     waveCropPaceSite(state,r)!==center||target.id!=='plant-'+r.targetId||target.alive!==false))return null;
 const animal=state.raid?.animals.find(candidate=>candidate.id==='animal-'+r.actorId);
 if(animal?.status!=='walking'||animal.attackId!=='attack-'+attackId||animal.x!==r.x||animal.z!==r.z||
    animal.radius!==r.radius||animal.heading!==r.yaw||animal.motionPhase!==r.phase||
    animal.targetId||animal.reservation||!animal.hitApplied)return null;
 return animal;
}
export function nativeCenterRuinPriorStrikeMatches(state,row){
 const {reference:r}=row.proof;
 if(r.purpose===undefined){
   const crop=state.plants.find(p=>p.id==='plant-'+r.targetId);
   const animal=centerRuinStrikeActor(state,row,crop);
   if(!animal)return false;
   const hit=state.events.find(e=>e.simulationTime===row.at&&e.attackId===animal.attackId&&
     e.targetId===crop.id&&e.species===animal.species&&['AnimalLogicalHit','AnimalLogicalMiss'].includes(e.type));
   if(hit)return waveCropContact(hit)?.animalId===animal.id||
     hit.type==='AnimalLogicalMiss'&&lostCropSwing(state,animal,hit,pressureWaveBirth(state)?.spawn);
   const source=waveBirth(state,animal)?.source,prefix=source?.cropPrefix,miss=source?.cropMissPrefix?.last;
   return prefix?.attackId===animal.attackId&&prefix.targetId===crop.id&&prefix.at===row.at||
     miss?.attackId===animal.attackId&&miss.targetId===crop.id&&miss.simulationTime===row.at;
 }
 const center=state.structures.find(s=>s.id==='structure-'+r.targetId),animal=centerRuinStrikeActor(state,row,center);
 const impact=animal&&nativeWaveCenterCollapseImpact(state,center);
 if(!impact)return false;
 if(waveCenterMiss(state,animal,center,impact)?.simulationTime===row.at)return true;
 return state.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
   event.targetId===center.id&&event.species===animal.species&&event.simulationTime===row.at&&
   event.presentation?.target?.kind==='center'&&event.presentation.shield===null);
}
export function nativeCenterRuinCompletedStrikeMatches(state,{proof,at}){
 const center=state.structures.find(s=>s.id==='structure-'+proof.reference.targetId),animal=centerRuinStrikeActor(state,{proof,at},center);
 if(!animal||center?.status!=='ruined'||center.hp!==0)return false;
 const impact=nativeWaveCenterCollapseImpact(state,center);
 if(!impact||proof.reference.worldBoundary.effectiveTime>=impact.simulationTime)return false;
 const miss=waveCenterMiss(state,animal,center,impact);
 const ruin=state.events.find(event=>event.type==='StructureRuined'&&event.targetId===center.id&&event.simulationTime===at);
 return !!ruin&&miss?.simulationTime===at&&state.events.indexOf(ruin)<state.events.indexOf(miss);
}
function waveStrikeAfterCollapse(state,animal,committed){
 const center=state.structures.find(s=>s.id===animal.targetId),impact=nativeWaveCenterCollapseImpact(state,center);
 const swing=impact&&waveCenterStrike(state,animal,center);
 return swing&&committed&&swing.attackId===committed.attackId&&swing.duration===committed.duration&&
   swing.clip===committed.clip&&committed.at<impact.simulationTime?center:null;
}
function cropLostDuringStrike(state,targetId,start){
 return state.events.findLast(e=>(e.type==='CropDestroyed'||e.type==='CropPicked')&&
   e.targetId===targetId&&e.simulationTime>=start&&e.simulationTime<=state.elapsed);
}
function waveStrikeAfterCropLoss(state,animal,committed){
 const {attackId,clip,duration,at}=committed??{};
 if(animal.status!=='attacking'||animal.hitApplied!==false||animal.attackId!=='attack-'+attackId||
    animal.animation!==raidStrikeClips[clip]||animal.attackDuration!==duration||
    animal.approachShieldId||!animal.approach||!Number.isFinite(at))return null;
 const target=state.plants.find(plant=>plant.id===animal.targetId&&plant.alive===false);
 return target&&cropLostDuringStrike(state,target.id,at)?target:null;
}
export function nativeWaveApproachRetirement(state,animal){
 if(!state.raid?.animals.includes(animal))return null;
 const birth=waveBirth(state,animal);
 const event=waveRetreatFact(state,animal,birth?.spawn)??(birth&&state.events.findLast(e=>
   e.type==='AnimalTargetUnavailable'&&e.targetId===animal.id&&e.species===animal.species&&
   e.hitsRemaining===animal.hitsRemaining&&e.centerApproachStop&&e.simulationTime>=birth.spawn.simulationTime&&e.simulationTime<=state.elapsed)),
   source=event?.centerApproachStop;
 if(source?.version!==1)return null;
 const center=state.structures.find(s=>s.id===source.center),hitter=state.raid.animals.find(peer=>peer.id===source.hitter),
   impact=nativeCenterCollapseImpact(state,hitter,center,{ruined:center?.status==='ruined'});
 return !!impact&&hitter!==animal&&source.center===center.id&&source.attackId===impact.attackId&&
   (waveUnspentOrigin(state,animal)||waveSpentOrigin(state,animal,impact.simulationTime))&&
   source.at===impact.simulationTime&&source.at<=event.simulationTime&&
   Number.isSafeInteger(source.bodyId)&&source.bodyId>0&&
   (source.pendingRequestSequence===undefined?Number.isSafeInteger(source.assignmentSequence)&&source.assignmentSequence>0:
     source.assignmentSequence===undefined&&Number.isSafeInteger(source.pendingRequestSequence)&&source.pendingRequestSequence>0)&&
   [source.x,source.z,source.yaw,source.phase].every(Number.isFinite)?source:null;
}
export function nativeWaveCollapseHits(state,at,readIntent){
 if(!nativeShelteredWaveProfile(state))return null;
 // Predict damage in the same actor order as Game. Only approaches to the
 // affected polygon need to stop, even if several sites fall on one step.
 let damage,hits;
 for(const [index,animal] of state.raid.animals.entries()){
  if(animal.status!=='attacking'||animal.hitApplied||animal.hitsRemaining<=0||animal.approachShieldId)continue;
  const action=readIntent(animal.id),strike=action?.strike;
  if(action?.mode!==3||action.purpose!=='center'||animal.attackId!=='attack-'+strike?.attackId||
     strike.endTime<=state.elapsed||strike.endTime>at||hits?.has(animal.targetId))continue;
  const center=state.structures.find(s=>s.id===animal.targetId&&operational(s));
  if(!center||center.id!=='structure-'+action.target)continue;
  // Game expires spells before applying the hits of this substep.
  if(spellAt(state,'shield',center)?.remaining>at-state.elapsed+1e-9)continue;
  damage??=new Map();
  const damaged=damage.get(center)??{...center};
  hitStructure(damaged,animalStructureDamage(animal),at,state);
  damage.set(center,damaged);
  if(damaged.status==='collapsing'){
   hits??=new Map();
   hits.set(center.id,{center,index,hitter:animal,attackId:strike.attackId});
  }
 }
 return hits;
}
function finishedCropAtLastSite(state,animal,before){
 if(!state.raid.animals.includes(animal)||!animal.hitApplied||!animal.attackId||animal.targetId||animal.reservation||
    animal.agriculturalAttackIds?.at(-1)!==animal.attackId||
    !['walking','retreating'].includes(animal.status)||state.structures.some(operational)||
    activeCrops(state.plants).some(crop=>canAttackCrop(state,crop)))return false;
 const birth=waveSpentOrigin(state,animal,before);
 return !!birth&&(animal.status==='walking'||!!waveRetreatFact(state,animal,birth));
}
export function nativeWaveCenterCollapseImpact(state,center){
 if(!center||!state.structures.includes(center)||!nativeShelteredWaveProfile(state)||
    !['collapsing','ruined'].includes(center.status))return null;
 for(const animal of state.raid.animals){
  if(!animal.attackId)continue;
  const hit=nativeCenterCollapseImpact(state,animal,center,{ruined:center.status==='ruined'});
  if(hit&&state.structures.some(operational))return hit;
  if(animal.hitApplied&&hit?.attackId===animal.attackId&&
     nativePressureWaveMembers(state.raid).every(peer=>{
       if(peer===animal||peer.status==='gone'||peer.hitsRemaining===0)return true;
       if(waveCenterApproach(state,peer,center,hit.simulationTime)||unspentWaveWaitAtSpawn(state,peer)||
          waveCenterStrike(state,peer,center)||waveCenterMiss(state,peer,center,hit))return true;
       const retreat=unspentWaveRetreatFact(state,peer);
       if(retreat&&!retreat.centerApproachStop)return true;
       if(peer.targetId||peer.reservation)return false;
       const stop=nativeWaveApproachRetirement(state,peer);
       if(stop)return stop.center!==center.id||stop.attackId===hit.attackId&&stop.at===hit.simulationTime;
       return !!missedCenterSite(state,peer)||finishedCropAtLastSite(state,peer,hit.simulationTime);
     }))return hit;
 }
 return null;
}
export function nativeShelteredPressureWave(state){
 return nativeShelteredWaveProfile(state)&&(state.structures.some(operational)||nativeRuinedPressureWave(state)||
   state.structures.some(c=>c.kind==='center'&&!!nativeWaveCenterCollapseImpact(state,c)));
}
export function nativeShelteredWaveCenter(state,target){
 return nativeShelteredWaveProfile(state)&&nativeCenterAttackSite(state,target);
}
export function nativeShelteredCropCenterSuccessor(state,animal,flightWorker=null){
 if(!state.raid||!animal||state.plants?.length&&activeCrops(state.plants).some(plant=>canAttackCrop(state,plant)))return false;
 // A wave can continue to any standing site. The bridge checks the
 // selected target against the native registry before granting its lease.
 const wave=nativeShelteredWaveProfile(state)&&state.raid.animals.includes(animal);
 const supported=wave?state.structures.some(operational):
   !!state.structures[0]&&operational(state.structures[0])&&(flightWorker?nativeMovingHomeCropRaid(state,animal,flightWorker):
     nativeShelteredCropRaid(state,animal)&&(!state.raid.daytime||nativeCenterAttackCohort(state)));
 return supported;
}
export function nativeCenterPresentationActor(state,animal){
 if(nativeGateCenterSuccessor(state,animal))return true;
 if(nativeShelteredCenterActor(state,animal))return true;
 const worker=nativeRaidFlightWorker(state);
 return nativeMovingHomeCenterRaid(state,animal)&&state.raid?.animals[0]===animal&&
   worker?.status==='fleeing'&&['native-home','pending-raid-flight-resources'].includes(worker.nativeRouteAdmission)&&
   nativeCenterAttackCohort(state,worker);
}
export function guardianRetreatWitness(state,animal){
 const impact=animal.magicImpact;
 return animal.status==='retreating'&&animal.magicHealth===0&&impact?.health===0&&Number.isFinite(impact.impactAt)&&impact.point&&animal.hitApplied===true&&
  !animal.targetId&&!animal.reservation&&state.events.some(event=>event.type==='GuardianMagicHit'&&
   event.targetId===animal.id&&event.species===animal.species&&event.simulationTime===impact.at&&event.health===0&&
   event.presentation?.cueAt===impact.impactAt&&['x','y','z'].every(key=>event.presentation[key]===impact.point[key]))&&
  state.events.some(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&event.species===animal.species&&
   event.simulationTime===impact.at&&event.reason==='magic-resilience-exhausted'&&event.hitsRemaining===animal.hitsRemaining);
}
export function nativeRetreatBudgetAllowed(state,animal){
 return animal.hitsRemaining===0||(nativeShelteredCropRaid(state,animal)||
   nativeShelteredPressureWave(state)&&state.raid.animals.includes(animal))&&guardianRetreatWitness(state,animal)||
  (nativeCenterPresentationActor(state,animal)||
   nativeShelteredPressureWave(state)&&state.raid.animals.includes(animal))&&centerCollapseRetreatWitness(state,animal)||
  nativeWaveWaitRetreatWitness(state,animal)||nativeWaveCenterMissRetreat(state,animal)||
  nativeShelteredWaveProfile(state)&&finishedCropAtLastSite(state,animal,state.elapsed);
}
function nativeWaveCenterMissRetreat(state,animal){
 if(!['walking','retreating'].includes(animal.status)||!animal.hitApplied||animal.targetId||animal.reservation||
    !nativeShelteredWaveProfile(state)||!state.raid.animals.includes(animal)||
    state.structures.some(operational)||activeCrops(state.plants).some(crop=>canAttackCrop(state,crop)))return false;
 return !!missedCenterSite(state,animal);
}
function spentCropLossRetreat(state,animal){
 const birth=pressureWaveBirth(state),event=waveRetreatFact(state,animal,birth?.spawn);
 return !!event?.cropLossWait&&!!cropLossOrigin(state,animal,birth,event.simulationTime,event.cropLossWait)&&
   !!waveSpentOrigin(state,animal,event.simulationTime);
}
function encounterWaveRetreatWitness(state,animal){
 const origin=pressureWaveBirth(state)?.members.get(animal.id);
 const retreat=state.events.findLast(e=>e.type==='AnimalRetreating'&&e.targetId===animal.id&&e.reason==='budget-exhausted'&&e.hitsRemaining===0&&e.encounterStop)??origin?.encounterRetreatPrefix;
 const stop=retreat?.encounterStop,hit=stop&&(state.events.find(e=>e.id===stop.hit)??origin?.encounterHitPrefix);
 return !!hit&&['WorkerHit','WorkerIncapacitated'].includes(hit.type)&&hit.animalId===animal.id&&hit.simulationTime===retreat.simulationTime&&
  typeof hit.targetId==='string'&&state.workers.some(w=>w.id===hit.targetId&&(w.hits??0)>0)&&
  Object.keys(stop).length===1&&typeof stop.hit==='string';
}
export function nativeWaveWaitRetreatWitness(state,animal){
 return animal?.status==='retreating'&&!animal.targetId&&!animal.reservation&&state.raid?.animals.includes(animal)&&
   !!(unspentWaveRetreatFact(state,animal)||nativeWaveApproachRetirement(state,animal)||spentCropLossRetreat(state,animal)||encounterWaveRetreatWitness(state,animal))&&nativeShelteredPressureWave(state);
}
function centerCollapseRetreatWitness(state,animal){
 if(!animal.hitApplied||!animal.attackId||animal.targetId||animal.reservation||animal.hitsRemaining<=0)return false;
 const retreating=animal.status==='retreating';
 if(!retreating&&(state.structures.some(operational)||animal.status!=='walking'||
   state.biome!=='desierto'&&activeCrops(state.plants).length))return false;
 const hit=state.events.findLast(e=>e.type==='AnimalLogicalHit'&&e.attackId===animal.attackId);
 const center=hit&&state.structures.find(s=>s.id===hit.targetId);
 if(!center||nativeCenterCollapseImpact(state,animal,center,{ruined:retreating&&center.status==='ruined'})!==hit)return false;
 // Once the raid has decided to leave, later crop or center changes cannot give it a new target.
 return !retreating||state.events.some(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&
   event.reason==='no-reachable-unleased-target'&&event.hitsRemaining===animal.hitsRemaining&&event.simulationTime>=hit.simulationTime);
}
export function nativeWaveRetreatStop(state,animal,reference,assignmentSequence){
 if(reference?.kind!==26||reference.purpose!=='retreat'||animal.status!=='retreating'||
    animal.targetId||animal.reservation||!Number.isSafeInteger(assignmentSequence)||assignmentSequence<=0)return null;
 const fact=state.events.findLast(event=>event.type==='AnimalRetreatRouteStopped'&&event.targetId===animal.id&&
   event.species===animal.species&&event.simulationTime<=state.elapsed&&
   event.retreatStop?.assignmentSequence===assignmentSequence);
 const stop=fact?.retreatStop;
 return stop?.version===1&&stop.actorId===reference.actorId&&stop.bodyId===reference.bodyId&&
   stop.slot===reference.slot&&stop.generation===reference.generation&&stop.exitX===reference.targetX&&stop.exitZ===reference.targetZ&&
   stop.at===fact.simulationTime&&stop.at>=reference.worldBoundary.effectiveTime&&stop.at<reference.endTime?stop:null;
}
export function nativeWaveCropLossRetirement(state,animal,reference){
 if(reference?.kind!==26||reference.purpose||animal.id!=='animal-'+reference.actorId||
    !['entering','walking','waiting','retreating'].includes(animal.status)||
    animal.radius!==reference.radius||!Number.isFinite(animal.motionPhase)||animal.motionPhase<reference.phase)return null;
 const targetId='plant-'+reference.targetId;
 if(animal.targetId===targetId||animal.reservation==='crop:'+targetId||
    !state.plants.some(crop=>crop.id===targetId&&crop.alive===false&&crop.x===reference.targetX&&crop.z===reference.targetZ))return null;
 return state.events.findLast(event=>(event.type==='CropDestroyed'||event.type==='CropPicked')&&event.targetId===targetId&&
   event.simulationTime>=reference.worldBoundary.effectiveTime&&event.simulationTime<=state.elapsed)??null;
}
export function nativeWaveCropReservationRetirement(state,animal,reference){
 const retreat=reference?.purpose==='retreat';
 if(reference?.kind!==26||reference.purpose&&!retreat&&!['center','gate','wall'].includes(reference.purpose)||reference.shieldPolygon||animal.id!=='animal-'+reference.actorId)return null;
 if(retreat&&(reference.targetId||reference.centerId))return null;
 const boundary=reference.worldBoundary;
 return state.events.findLast(event=>{
   const stop=event.cropReservationStop;
   return event.type===(retreat?'AnimalRetreatRouteStopped':'AnimalCropRouteStopped')&&event.targetId===animal.id&&event.species===animal.species&&
     (!retreat||stop?.targetX===reference.targetX&&stop?.targetZ===reference.targetZ)&&
     event.simulationTime>=boundary.effectiveTime&&event.simulationTime<reference.endTime&&event.simulationTime<=state.elapsed&&
     stop?.bodyId===reference.bodyId&&stop.targetId===reference.targetId&&stop.radius===reference.radius&&
     stop.purpose===(retreat?undefined:reference.purpose)&&
     stop.handle?.authorityEpoch===boundary.authorityEpoch&&stop.handle.session===boundary.nativeSession&&
     stop.handle.slot===reference.slot&&stop.handle.generation===reference.generation;
 })??null;
}
export function nativeFarmBirthRetreatAtOrigin(state,animal,reference){
 const [worker]=state.workers;
 if(reference.kind!==26||reference.purpose!=='retreat'||state.elapsed!==reference.worldBoundary.effectiveTime||
    state.biome!=='desierto'||state.raid?.daytime!==true||state.raid.animals.length!==1||
    state.workers.length!==1||worker?.nativeRouteAdmission!=='native-home'||worker.status!=='fleeing'||worker.hits!==1||
    animal.species!=='warthog'||animal.status!=='walking'||animal.hitsRemaining!==0||animal.targetId||animal.reservation||
    !animal.hitApplied||animal.attackRemaining!==0||animal.x!==reference.x||animal.z!==reference.z||
    animal.heading!==reference.yaw||animal.motionPhase!==reference.phase)return false;
 return state.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
   event.targetId===worker.centerId&&event.species===animal.species&&event.simulationTime===state.elapsed&&event.presentation?.shield===null);
}

export function nativeAnimalCropPublicationMatches(state,{reference,attackId,assignmentSequence}){
 const animal=state.raid?.animals.find(candidate=>candidate.id==='animal-'+reference.actorId);
 const wave=state.raid?.animals.length>1;
 if(animal&&wave&&reference.kind===27&&reference.purpose==='center'&&!state.structures.some(s=>s.id==='structure-'+reference.targetId&&operational(s))){
   const {worldBoundary:{effectiveTime:at},clip,duration}=reference;
   const center=waveStrikeAfterCollapse(state,animal,{attackId,clip,duration,at});
   return !!center&&center.id==='structure-'+reference.targetId&&reference.targetId===reference.centerId&&
     center.x===reference.targetX&&center.z===reference.targetZ&&center.x===reference.centerX&&center.z===reference.centerZ&&
     state.elapsed<reference.endTime&&animal.radius===reference.radius&&
     animal.x===reference.x&&animal.z===reference.z&&animal.heading===reference.yaw&&animal.motionPhase===reference.phase;
 }
 if(!animal||(wave?!nativeShelteredPressureWave(state)||reference.purpose==='center'&&!nativeShelteredWaveCenter(state,
   state.structures.find(s=>s.id==='structure-'+reference.targetId)):
   !hasRaidFootprint(animal)))return false;
 if(wave&&reference.purpose===undefined&&!waveCropPaceSite(state,reference))return false;
 if(nativeWaveCropReservationRetirement(state,animal,reference))return false;
 if(reference.purpose==='retreat')return (animal.status==='retreating'||nativeFarmBirthRetreatAtOrigin(state,animal,reference))&&
  !animal.targetId&&nativeRetreatBudgetAllowed(state,animal)&&
  (animal.exit??animal.spawn)?.x===reference.targetX&&(animal.exit??animal.spawn)?.z===reference.targetZ&&
  !nativeWaveRetreatStop(state,animal,reference,assignmentSequence);
 const targetId=(reference.purpose==='center'||reference.purpose==='gate'||reference.purpose==='wall'?'structure-':'plant-')+reference.targetId;
 if(reference.purpose==='wall'&&!state.structures.some(target=>target.id===targetId&&target.kind==='wall'&&!target.gate&&target.status==='intact'))return false;
 if(reference.purpose==='gate'&&!state.structures.some(target=>target.id===targetId&&target.gate&&target.kind==='wall'&&target.status==='intact'))return false;
 if(!reference.purpose&&!state.plants?.some(plant=>plant.id===targetId&&plant.alive)){
   if(!wave||reference.kind!==27||reference.shieldPolygon||state.elapsed>=reference.endTime)return false;
   const {worldBoundary:{effectiveTime:at},clip,duration}=reference;
   const target=waveStrikeAfterCropLoss(state,animal,{attackId,clip,duration,at});
   return !!target&&target.id===targetId&&target.x===reference.targetX&&target.z===reference.targetZ&&
     animal.radius===reference.radius&&animal.x===reference.x&&animal.z===reference.z&&
     animal.heading===reference.yaw&&animal.motionPhase===reference.phase;
 }
 return animal.targetId===targetId&&(reference.kind===26?['entering','walking'].includes(animal.status):
  animal.status==='attacking'&&animal.attackId==='attack-'+attackId);
}
function shelteredBarrierActor(state,animal){
 const raid=state.raid;
 // This route owns one animal body. A larger roster is fine if it
 // contributes no live civil route. The native sweep certifies its radius.
 return raid?.daytime===false&&raid.animals.length===1&&raid.animals[0]===animal&&
   hasRaidFootprint(animal)&&!animal.magicImpact&&!animal.magicDown&&!(animal.magicStunUntil>state.elapsed)&&
   !!nativeShelterWitness(state);
}
const closedPalisade=wall=>wall?.kind==='wall'&&wall.gate&&wall.status==='intact'&&wall.material==='empalizada'&&wall.gateOpen===0;
export function nativeShelteredPalisadeRaid(state,animal){
 if(!shelteredBarrierActor(state,animal))return false;
 return state.structures.some(closedPalisade);
}
export function nativeShelteredPalisadeBirthTarget(state,animal,target){
 return nativeShelteredPalisadeRaid(state,animal)&&nativeShelteredClosedGateCenterNight(state)&&
   closedPalisade(target)&&state.structures.includes(target)&&animal.hitsRemaining>0;
}
function intactBarrierSite(state,animal,target){
 return target?.kind==='wall'&&target.status==='intact'&&state.structures.includes(target)&&
   centerSurvivesStrikes(target,animal,0);
}
export function nativeWaveBarrierPurpose(state,animal,target){
 if(!intactBarrierSite(state,animal,target)||!nativeShelteredPressureWave(state)||!state.raid.animals.includes(animal))return null;
 if(!target.gate)return 'wall';
 return nativeGateModelId(target.material)&&(target.gateOpen===0||animal.targetId===target.id&&target.gateOpen===1)?'gate':null;
}
export function nativeShelteredSolidWallTarget(state,animal,target){
 if(!intactBarrierSite(state,animal,target)||target.gate)return false;
 if(nativeShelteredPressureWave(state)&&state.raid.animals.includes(animal))return true;
 return target.material==='empalizada'&&state.workers.every(shelteredWorker)&&
   (nativeShelteredPalisadeRaid(state,animal)||nativePalisadeGateImpact(state,animal)!==null);
}
export function nativePalisadeApproachAfterSolidWall(state,animal){
 const target=state.structures.find(s=>s.id===animal?.targetId&&s.kind==='wall'&&s.material==='empalizada'&&s.status==='intact'&&
   (s.gate?s.gateOpen===0:nativeShelteredSolidWallTarget(state,animal,s)));
 if(!target||animal.status!=='walking'||!(animal.hitsRemaining>0)||animal.reservation!=='structure:'+target.id||
    state.raid?.reservations?.[animal.reservation]!==animal.id)return null;
 const index=state.events.findLastIndex(e=>e.type==='AnimalLogicalHit'&&e.attackId===animal.attackId);
 const hit=state.events[index],damage=state.events[index-1],wall=hit&&state.structures.find(s=>s.id===hit.targetId);
 if(wall?.status!=='collapsing')return null;
 if(!target.gate&&nativePalisadeGateImpact(state,animal)?.hit===hit)return {wall,target,hit};
 return nativeShelteredSolidWallCollapseHit(state,animal,wall,hit,damage)?{wall,target,hit}:null;
}
export function nativeNeighborStrikeAfterSolidWall(state,animal,wall){
 const site=shelteredGateStrikeSubject(state,animal);
 if(!site||site.purpose!=='wall'||site.target===wall||animal.hitsRemaining!==1||wall?.status!=='collapsing')return false;
 const index=state.events.findLastIndex(event=>event.type==='AnimalLogicalHit'&&event.targetId===wall.id);
 const hit=state.events[index],damage=state.events[index-1];
 if(!hit)return false;
 const predecessor={...animal,attackId:hit.attackId,hitApplied:true};
 return nativeShelteredSolidWallCollapseHit({...state,raid:{...state.raid,animals:[predecessor]}},predecessor,wall,hit,damage);
}
export function nativeShelteredSolidWallCollapseHit(state,animal,wall,hit,damage){
 return (nativeShelteredPalisadeRaid(state,animal)||nativePalisadeGateImpact(state,animal)!==null)&&
   wall?.gate===false&&palisadeCollapseHit(state,animal,wall,hit,damage);
}
function palisadeCollapseHit(state,animal,wall,hit,damage){
 if(!state.workers.every(shelteredWorker)||wall?.kind!=='wall'||
    wall.material!=='empalizada'||!animal.hitApplied||!Number.isInteger(animal.hitsRemaining)||animal.hitsRemaining<0||
    hit?.type!=='AnimalLogicalHit'||hit.attackId!==animal.attackId||hit.targetId!==wall.id||
    hit.species!==animal.species||hit.simulationTime>state.elapsed||
    hit.presentation?.target?.kind!=='wall'||hit.presentation.target.gate!==wall.gate||hit.presentation.shield!==null||
    damage?.type!=='StructureHit'||damage.targetId!==wall.id||damage.animalId!==animal.id||
    damage.simulationTime!==hit.simulationTime||damage.structureHit?.kind!=='wall'||
    damage.structureHit.material!==wall.material||damage.structureHit.maxHp!==wall.maxHp||
    !(damage.structureHit.previousHp>collapseThreshold(wall)+1e-9&&
      damage.structureHit.hp>=0&&damage.structureHit.hp<=collapseThreshold(wall)+1e-9))return false;
 if(wall.status==='collapsing')return wall.hp===damage.structureHit.hp&&wall.collapseRemaining>0;
 return wall.status==='ruined'&&wall.hp===0&&state.events.some(event=>event.type==='StructureRuined'&&
   event.targetId===wall.id&&event.simulationTime>hit.simulationTime&&event.simulationTime<=state.elapsed);
}
function collapsedGateImpact(state,animal,terminal){
 if(!shelteredBarrierActor(state,animal)||terminal&&(!animal.hitApplied||animal.hitsRemaining!==0))return null;
 const spawn=state.events.findLast(e=>e.type==='RaidSpawned');
 if(spawn?.raidFacts?.id!==state.raid.id||!spawn.raidFacts.actors.some(row=>row.id===animal.id&&row.species===animal.species))return null;
 const index=state.events.findLastIndex((event,i)=>event.type==='AnimalLogicalHit'&&event.presentation?.target?.gate&&
   event.simulationTime>=spawn.simulationTime&&state.events[i-1]?.animalId===animal.id);
 const hit=state.events[index];
 if(!hit)return null;
 const gate=state.structures.find(s=>s.id===hit.targetId);
 if(!gate?.gate||gate.gateOpen!==0)return null;
 const last=animal.attackId===hit.attackId;
 if(terminal&&!last)return null;
 if(!terminal&&(animal.hitsRemaining===0?last:!last&&!animal.targetId))return null;
 const source=terminal?animal:{...animal,attackId:hit.attackId,hitApplied:true};
 return palisadeCollapseHit(state,source,gate,hit,state.events[index-1])?{gate,hit}:null;
}
export function nativePalisadeTerminalGate(state,animal){
 return collapsedGateImpact(state,animal,true)?.gate??null;
}
export function nativePalisadeGateImpact(state,animal){
 return collapsedGateImpact(state,animal,false);
}
function shelteredGateRaidWorker(state,animal,terminalGate=null){
 const raid=state.raid,worker=nativeShelterWitness(state);
 if((!singleRaidOrigin(state,animal)&&!terminalGate&&!nativeGateFlightLayout(state,animal)&&!nativeShelteredPalisadeRaid(state,animal)&&!nativePalisadeGateImpact(state,animal))||
    raid?.daytime!==false||raid.animals.length!==1||raid.animals[0]!==animal||
    !(animal?.radius>0)||animal.radius!==ANIMAL_ACTIONS.animals[animal.species]?.presentation.footprint.radius||!worker||animal.magicImpact)return null;
 const spawn=state.events.findLast(e=>e.type==='RaidSpawned');
 if(spawn?.raidFacts?.id!==raid.id||!spawn.raidFacts.actors.some(row=>row.id===animal.id&&row.species===animal.species))return null;
 return {worker,spawn};
}
function shelteredGateTarget(state,animal){
 const owner=shelteredGateRaidWorker(state,animal);
 if(!owner)return null;
 const {worker}=owner;
 const center=state.structures.find(s=>s.id===worker.centerId);
 const target=raidTarget(state,animal.targetId);
 const purpose=nativeShelteredSolidWallTarget(state,animal,target)?'wall':'gate';
 const subject=center&&nativeCropRouteSubject(state,animal,null,{purpose,center:Number(center.id.slice(10))});
 if(purpose==='wall')return subject?{...subject,worker}:null;
 return subject&&(subject.target.gateOpen===0||subject.target.gateOpen===1)&&
   (animal.hitsRemaining===1||centerSurvivesStrikes(subject.target,animal,animal.hitsRemaining-1)||
    shelteredGateCenterSuccessorCanStart(state,animal,center,subject.target))?{...subject,worker}:null;
}
function shelteredGatePeers(state,center,gate){
 return state.structures.every(s=>s===center||s===gate||s.kind==='wall'&&s.gate&&
   s.status==='intact'&&s.hp>0&&[0,1].includes(s.gateOpen));
}
function shelteredGateCenterSuccessorCanStart(state,animal,center,gate){
 if(!shelteredGatePeers(state,center,gate)||animal.hitsRemaining!==2||!centerSurvivesStrikes(center,animal,1)||
    gate.hp>animalStructureDamage(animal)*(1-wallDamageReduction(gate,state))||
    activeCrops(state.plants).some(plant=>canAttackCrop(state,plant)))return false;
 // This gate cut retains an approach. Every candidate at the center must
 // still be out of reach from the gate's attack pose at the ruin substep.
 const point=animal.approach,clearance=animal.radius+.5;
 return Number.isFinite(point?.x)&&Number.isFinite(point?.z)&&
   footprintDistance(centerFootprint(center,state).footprint,point.x,point.z)-clearance>
     (WALL_COLLAPSE_SECONDS+.02)*APPROACH_SPEED;
}
function nativeGateToCenterOwner(state,animal){
 const owner=shelteredGateRaidWorker(state,animal);
 if(!owner||animal.hitsRemaining<0||animal.hitsRemaining>1||
    animal.magicDown||(animal.magicStunUntil??0)>state.elapsed)return null;
 const center=state.structures.find(s=>s.id===owner.worker.centerId);
 const index=state.events.findLastIndex(event=>event.type==='StructureHit'&&event.animalId===animal.id&&
   event.structureHit.hp===0&&event.simulationTime>=owner.spawn.simulationTime);
 const damage=state.events[index],hit=state.events[index+1];
 const gate=state.structures.find(s=>s.id===damage?.targetId);
 if(!operational(center)||gate?.kind!=='wall'||!gate.gate||
    !['collapsing','ruined'].includes(gate.status)||gate.hp!==0||!shelteredGatePeers(state,center,gate))return null;
 return damage&&hit?.type==='AnimalLogicalHit'&&hit.targetId===gate.id&&hit.species===animal.species&&
   hit.presentation?.target?.gate===true&&hit.presentation.shield===null&&hit.simulationTime===damage.simulationTime?
   {center,gate,hit}:null;
}
export function nativeGateCenterSuccessor(state,animal,{allowUnboundHome=false}={}){
 if(!state?.raid||!animal||!state.structures.some(w=>w.gate&&w.hp===0))return null;
 const origin=singleRaidOrigin(state,animal);
 if(!origin||!['walking','attacking','retreating'].includes(animal.status))return null;
 const {worker,center,spawn,budget}=origin;
 const home=nativeRaidFlightWorker(state)===worker&&
   (worker.nativeRouteAdmission==='native-home'||allowUnboundHome&&worker.status==='fleeing'&&
     [undefined,'pending-raid-flight-resources'].includes(worker.nativeRouteAdmission));
 if(!home&&!shelteredWorker(worker)||!operational(center)||budget<2)return null;
 // This handoff starts with a single finishing hit on a previously
 // damaged gate. Later center strikes consume the remaining quota.
 const start=state.events.lastIndexOf(spawn);
 let index=start+1;
 while(index<state.events.length){
   const event=state.events[index];
   if(event.type==='StructureHit'&&event.animalId===animal.id)break;
   index++;
 }
 if(index===state.events.length)return null;
 const gate=state.structures.find(wall=>wall.id===state.events[index]?.targetId);
 const lethal=gate&&gateHitPair(state,index,gate);
 if(!lethal||lethal.receipt.hp!==0||lethal.hit.species!==animal.species||lethal.hit.simulationTime>state.elapsed||
    !gate.gate||isFixedGate(gate)||!nativeGateModelId(gate.material)||gate.hp!==0||gate.gateOpen!==0||
    lethal.receipt.previousHp>animalStructureDamage(animal)*(1-wallDamageReduction(gate,state))||
    !priorGateDamage(state,gate,lethal.receipt.previousHp,spawn.simulationTime))return null;
 const hits=centerHitsSince(state,animal,center,index,lethal.hit);
 const ruin=gate.status==='ruined'&&Math.abs(gate.collapseRemaining)<=1e-9&&state.events.find(event=>
   event.type==='StructureRuined'&&event.targetId===gate.id&&event.simulationTime>lethal.hit.simulationTime&&event.simulationTime<=state.elapsed);
 if(!ruin&&(gate.status!=='collapsing'||gate.collapseRemaining<=0||!animal.hitApplied||animal.attackId!==lethal.hit.attackId))return null;
 if(!hits||animal.hitsRemaining!==budget-1-hits.count||!ruin&&hits.count)return null;
 if(animal.targetId?animal.targetId!==center.id||animal.reservation!==targetReservationKey(center,animal)||
    state.raid.reservations[animal.reservation]!==animal.id:animal.reservation||
    (animal.status!=='walking'&&!(animal.status==='retreating'&&animal.hitsRemaining===0)))return null;
 return {center,gate,hit:lethal.hit,worker,remainingAfterGate:budget-1};
}
// A completed strike is evidence for the same body, never another owner.
// Route admission and recovery must agree with the acquired hit and the
// *current* reservation. The wire validator checks ticket and generation.
export function nativeFinishedStrikeSuccessorMatches(state,wave){
 const request=wave?.pending?.[0],finished=wave?.strikeSuccessor,proof=finished?.proof,ref=proof?.reference;
 const raid=state.raid,animal=raid?.animals.find(a=>a.id==='animal-'+request?.actorId);
 if(!animal||!ref||!request||raid.id!==wave.raidId||state.elapsed!==wave.at||!animal.hitApplied||
    animal.path!==null||animal.attackId!=='attack-'+proof.attackId||ref.actorId!==request.actorId||
    animal.heading!==request.yaw||animal.motionPhase!==request.phase||
    !['x','z','radius'].every(key=>animal[key]===request[key])||!state.workers.every(shelteredWorker))return false;
 const hit=state.events.findLast(e=>e.type==='AnimalLogicalHit'&&e.attackId===animal.attackId);
 if(!hit||hit.simulationTime!==finished.at||hit.targetId!=='structure-'+ref.targetId||hit.presentation?.shield!==null)return false;
 const source=state.structures.find(s=>s.id===hit.targetId),center=state.structures[0];
 if(!source||source.x!==ref.targetX||source.z!==ref.targetZ)return false;
 if(source.kind==='wall'){
   const site=nativePalisadeApproachAfterSolidWall(state,animal);
   if(!site||site.wall!==source||site.hit!==hit||ref.purpose!==(source.gate?'gate':'wall')||
      request.purpose!==(site.target.gate?'gate':'wall'))return false;
 }else{
   const site=nativeGateCenterSuccessor(state,animal);
   if(!site||site.gate.status!=='ruined'||site.center!==source||ref.purpose!=='center')return false;
   if(!animal.hitsRemaining){
     const exit=animal.exit??animal.spawn;
     return request.purpose==='retreat'&&animal.status==='retreating'&&!animal.targetId&&!animal.reservation&&
       exit?.x===request.targetX&&exit?.z===request.targetZ;
   }
   if(request.purpose!=='center'||animal.targetId!==site.center.id)return false;
 }
 const target=state.structures.find(s=>s.id===animal.targetId);
 return animal.status==='walking'&&animal.hitsRemaining>0&&target?.id==='structure-'+request.targetId&&
   target.x===request.targetX&&target.z===request.targetZ&&center.id==='structure-'+request.centerId&&
   center.x===request.centerX&&center.z===request.centerZ&&raid.reservations[animal.reservation]===animal.id;
}
export function nativeGateCollapseSuccessor(state,animal){
 const live=nativeGateCenterSuccessor(state,animal);
 if(live?.gate.status==='collapsing')return live;
 const palisade=state&&nativePalisadeGateImpact(state,animal);
 const next=palisade&&nativePalisadeApproachAfterSolidWall(state,animal);
 if(next&&next.wall===palisade.gate)return {...palisade,target:next.target,center:state.structures[0],worker:nativeShelterWitness(state)};
 const site=nativeGateToCenterOwner(state,animal);
 return animal?.hitsRemaining===1&&site?.gate.status==='collapsing'&&site.gate.collapseRemaining>0?site:null;
}
export function shelteredGateCenterApproachSubject(state,animal,{allowCollapsing=false}={}){
 const successor=nativeGateCenterSuccessor(state,animal);
 const site=successor??nativeGateToCenterOwner(state,animal);
 if(!site||successor&&(!shelteredWorker(site.worker)||!shelteredGatePeers(state,site.center,site.gate))||
    animal.status!=='walking'||animal.hitsRemaining!==(successor?.remainingAfterGate??1)||!animal.hitApplied||animal.attackId!==site.hit.attackId)return null;
 const {gate,hit}=site;
 const ruined=state.events.some(event=>event.type==='StructureRuined'&&event.targetId===gate.id&&event.simulationTime>=hit.simulationTime);
 if(gate.status==='ruined'?!ruined:!allowCollapsing||ruined||gate.status!=='collapsing'||
    !(gate.collapseRemaining>0&&gate.collapseRemaining<=WALL_COLLAPSE_SECONDS)||
    ![0,1].includes(gate.gateOpen))return null;
 const route=nativeCropRouteSubject(state,animal);
 return route?.purpose==='center'&&route.target===site.center?{...route,gate}:null;
}
export function shelteredGateApproachSubject(state,animal){
 if(!['entering','walking'].includes(animal?.status))return null;
 const entering=animal.status==='entering';
 if(!Number.isFinite(entering?(animal.heading??0):animal.heading)||
    !Number.isFinite(entering?(animal.motionPhase??0):animal.motionPhase))return null;
 return shelteredGateTarget(state,animal);
}
export function shelteredGateStrikeSubject(state,animal){
 const saved=animal&&savedRaidStrike(animal);
 if(!saved||saved.attackId>=state.sequence||!Number.isFinite(animal.heading)||!Number.isFinite(animal.motionPhase)||
    animal.x!==Math.fround(animal.approach?.x)||animal.z!==Math.fround(animal.approach?.z)||
    state.events.some(event=>event.attackId===animal.attackId&&['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)))return null;
 const subject=shelteredGateTarget(state,animal);
 return subject?{...subject,saved}:null;
}
export function shelteredGateRetreatSubject(state,animal,{allowCollapsing=false}={}){
 const terminalGate=nativePalisadeTerminalGate(state,animal);
 const owner=shelteredGateRaidWorker(state,animal,terminalGate);
 if(!owner||animal.status!=='retreating'||animal.targetId||animal.reservation||!animal.hitApplied||
    animal.hitsRemaining!==0||animal.magicDown||(animal.magicStunUntil??0)>state.elapsed||
    !Number.isFinite(animal.heading)||!Number.isFinite(animal.motionPhase))return null;
 const {worker,spawn}=owner;
 const index=state.events.findLastIndex(e=>e.type==='AnimalLogicalHit'&&e.attackId===animal.attackId&&
   e.species===animal.species&&e.presentation?.target?.kind==='wall'&&
   e.presentation.shield===null&&e.simulationTime>=spawn.simulationTime&&e.simulationTime<=state.elapsed);
 const hit=state.events[index],damage=state.events[index-1],target=hit&&state.structures.find(s=>s.id===hit.targetId);
 const collapsing=allowCollapsing&&target?.status==='collapsing'&&target.hp===0&&target.collapseRemaining>0;
 if(!target||hit.presentation.target.gate!==target.gate)return null;
 const terminal=target===terminalGate||nativeShelteredSolidWallCollapseHit(state,animal,target,hit,damage);
 if(!terminal&&(!target||target.kind!=='wall'||(target.gate?!nativeGateModelId(target.material)||(target.status!=='intact'&&!collapsing)||
     (target.gateOpen!==0&&target.gateOpen!==1):!nativeShelteredSolidWallTarget(state,animal,target))||
    damage?.type!=='StructureHit'||damage.targetId!==target.id||damage.animalId!==animal.id||
    damage.simulationTime!==hit.simulationTime||damage.structureHit.hp!==target.hp))return null;
 const center=state.structures.find(s=>s.id===worker.centerId),exit=animal.exit??animal.spawn;
 return operational(center)&&Number.isFinite(exit?.x)&&Number.isFinite(exit?.z)?{worker,target,center,exit}:null;
}
export function nativeProtectedCropCheckpoint(state,animal){
 if(!animal||(!['entering','walking'].includes(animal.status)&&!savedRaidStrike(animal))||
    !Number.isFinite(animal.approach?.x)||!Number.isFinite(animal.approach?.z)||!animal.approachShieldId)return null;
 const shield=state.spells.find(s=>s.id===animal.approachShieldId&&s.kind==='shield'&&s.remaining>0);
 if(!shield)return null;
 const subject=nativeCropRouteSubject(state,animal,null,null,shield);
 return subject?{...subject,shield}:null;
}

export function nativeCropRouteSubject(state,animal,flightWorker=null,native=null,checkpointShield=null){
 const raid=state.raid;
 if(!animal?.targetId)return null;
 const wave=!flightWorker&&nativeShelteredPressureWave(state)&&raid.animals.includes(animal);
 if(!wave&&(raid?.animals.length!==1||raid.animals[0]!==animal))return null;
 // The acquired animation can still finish against its original center.
 // Only intact targets below qualify for the selection of a new action.
 if(wave&&native?.mode===3&&native.purpose==='center'&&!state.structures.some(s=>s.id==='structure-'+native.target&&operational(s))){
   const center=waveStrikeAfterCollapse(state,animal,native.strike);
   return center?{target:center,center,purpose:'center'}:null;
 }
 const target=raidTarget(state,animal.targetId);
 if(target?.kind==='center'&&(!native||native.purpose==='center')){
   const gate=nativeGateCenterSuccessor(state,animal,{allowUnboundHome:!!flightWorker});
   if(gate?.center===target&&!animal.approachShieldId&&animal.approach&&
      (flightWorker?flightWorker===gate.worker:shelteredWorker(gate.worker))&&
      (!native||native.target===Number(target.id.slice(10))&&native.center===native.target))
     return {target,center:target,purpose:'center'};
 }
 const waveBarrier=wave&&nativeWaveBarrierPurpose(state,animal,target);
 const barrierPurpose=native?.purpose??(!native&&waveBarrier);
 if(barrierPurpose==='gate'||barrierPurpose==='wall'){
   const center=native?state.structures.find(s=>s.id==='structure-'+native.center):state.structures[0];
   const validSite=wave?barrierPurpose===waveBarrier:
     barrierPurpose==='wall'?nativeShelteredSolidWallTarget(state,animal,target):
     target?.kind==='wall'&&target.gate&&target.status==='intact'&&
       (introductoryHomeLayout(state,animal,true)||nativeGateFlightLayout(state,animal)||nativeShelteredPalisadeRaid(state,animal));
   if(!validSite||
      !operational(center)||!animal.approach||animal.approachShieldId||
      animal.magicDown||(animal.magicStunUntil??0)>state.elapsed||animal.hitsRemaining<=0||
      !state.workers.every(w=>w===flightWorker||shelteredWorker(w)||returningFromShift(state,w))||
      animal.reservation!==targetReservationKey(target,animal)||raid.reservations[animal.reservation]!==animal.id)return null;
   return {target,center,purpose:barrierPurpose};
 }
 const pace=wave&&native&&waveCropPaceSite(state,native);
 // A Shield contact describes the spell, not an acquired corridor.
 // Validate the site of a supplied route. For a contact without a
 // route, use the same operational center as the target selector.
 if(wave&&native&&native.purpose===undefined&&!pace&&
    (native.center!==undefined||native.centerId!==undefined||!native.shieldContact))return null;
 if(!target&&pace&&native.mode===3&&!native.shieldPolygon){
   const lost=waveStrikeAfterCropLoss(state,animal,native.strike);
   if(lost)return {target:lost,center:pace};
 }
 const centerAttack=target?.kind==='center'&&(wave?nativeShelteredWaveCenter(state,target):nativeCenterAttackCohort(state,flightWorker)||
  !flightWorker&&nativeShelteredCenterActor(state,animal));
 const cropAttack=!centerAttack&&operational(state.structures[0])&&
   (flightWorker?nativeMovingHomeCropRaid(state,animal,flightWorker):
    nativeShelteredCropRaid(state,animal));
 const daytime=state.biome==='sabana'&&raid.daytime===true;
 if((!wave&&!daytime&&!centerAttack&&!cropAttack)||
    !hasRaidFootprint(animal)||
    !state.workers.every(w=>w===flightWorker||shelteredWorker(w)||returningFromShift(state,w))||
    !animal.approach||animal.magicDown||(animal.magicStunUntil??0)>state.elapsed||
    animal.hitsRemaining<=0)return null;
 if((centerAttack?!nativeCenterAttackSite(state,target):!target?.alive)||animal.reservation!==targetReservationKey(target,animal)||
    raid.reservations[animal.reservation]!==animal.id)return null;
 // A shield can cover the target without touching
 // the reserved stance. Damage is decided at impact.
 const shield=spellAt(state,'shield',target),contact=native?.shieldContact??checkpointShield;
 const clearDirect=shield&&!animal.approachShieldId&&!contact&&!native?.shieldPolygon&&
   Math.hypot(animal.approach.x-shield.x,animal.approach.z-shield.z)>=shield.radius+animal.radius;
 const pendingRemoval=!shield&&contact&&state.spells.some(spell=>spell.kind==='shield'&&spell.id===contact.id&&spell.remaining<=1e-9&&
   spell.x===contact.x&&spell.z===contact.z&&spell.radius===contact.radius&&Math.hypot(spell.x-target.x,spell.z-target.z)<=spell.radius);
 const expiredStrike=!shield&&!centerAttack&&!flightWorker&&native?.shieldPolygon>0&&contact&&animal.approachShieldId===contact.id&&
   animal.status==='attacking'&&animal.attackId==='attack-'+(native.mode===3?native.strike.attackId:native.restore?.attackId)&&
   (native.mode===3&&pendingRemoval||[3,5].includes(native.mode)&&native.shieldExpired&&!state.spells.some(s=>s.id===contact.id));
 const expiringApproach=pendingRemoval&&!centerAttack&&!flightWorker&&[1,2].includes(native?.mode)&&
   native.shieldPolygon>0&&animal.approachShieldId===contact.id;
 if(!clearDirect&&(shield||animal.approachShieldId)&&!expiredStrike&&!expiringApproach){
   if(centerAttack||flightWorker||!contact||shield?.id!==contact.id||shield.x!==contact.x||shield.z!==contact.z||
      shield.radius!==contact.radius||(checkpointShield?shield!==checkpointShield||animal.approachShieldId!==shield.id:
       native.mode!==4&&(!native.shieldPolygon||animal.approachShieldId!==shield.id)))return null;
 }
 return centerAttack?{target,center:target,purpose:'center'}:{target,center:pace||state.structures.find(operational)||target};
}
export function nativeRetreatSubject(state,animal,flightWorker=null,native=null){
 if(!flightWorker&&(!native||native.retreat)){
   const subject=shelteredGateRetreatSubject(state,animal);
   if(subject&&(!subject.target.gate||subject.target.status!=='intact')&&
      (!native||subject.exit.x===native.targetX&&subject.exit.z===native.targetZ))return subject.exit;
 }
 if(!flightWorker&&animal?.status==='retreating'&&animal.hitApplied&&animal.hitsRemaining===0&&
    !animal.targetId&&!animal.reservation&&nativeGateCenterSuccessor(state,animal)?.gate.status==='ruined'&&
    state.events.some(event=>event.type==='AnimalRetreating'&&event.targetId===animal.id&&event.hitsRemaining===0)){
   const exit=animal.exit??animal.spawn;
   if(Number.isFinite(exit?.x)&&Number.isFinite(exit?.z))return exit;
 }
 if(native?.gateScoped&&native.retreat&&(nativeIntroductoryLayout(state,animal,true)||nativeGateFlightLayout(state,animal)||nativeShelteredPalisadeRaid(state,animal))&&
    state.raid?.animals.length===1&&state.raid.animals[0]===animal&&animal.status==='retreating'&&
    !animal.targetId&&!animal.reservation&&!animal.magicDown&&(animal.magicStunUntil??0)<=state.elapsed&&
    animal.hitApplied&&animal.hitsRemaining===0&&state.workers.every(w=>w.status==='home'&&!w.nativeRouteAdmission&&!w.raidReturn)){
   const exit=animal.exit??animal.spawn;
   return exit?.x===native.targetX&&exit?.z===native.targetZ?exit:null;
 }
 const peer=flightWorker?.nativeRouteAdmission==='native-home'?flightWorker:null;
 return retreatSubject(state,animal,peer);
}

export function savedMovingHomeFlightRetreat(state,animal,worker){
 if(!nativeCenterAttackCohort(state,worker)||nativeRaidFlightWorker(state)!==worker||worker?.status!==(worker?.incapacitated?'incapacitated':'fleeing')||
    ![undefined,'pending-raid-flight-resources','native-home'].includes(worker.nativeRouteAdmission)||
    !animal.attackId)return null;
 const at=state.events.findLastIndex(event=>event.type==='AnimalLogicalHit'&&event.targetId===worker.centerId&&
   event.attackId===animal.attackId&&event.species===animal.species&&event.presentation?.target?.kind==='center'&&
   event.presentation.shield===null&&event.simulationTime<=state.elapsed);
 const damage=state.events[at-1],hit=state.events[at];
 if(damage?.type!=='StructureHit'||damage.targetId!==worker.centerId||damage.animalId!==animal.id||damage.simulationTime!==hit.simulationTime)return null;
 return retreatSubject(state,animal,worker);
}

function retreatSubject(state,animal,peer){
 const wave=!peer&&nativeShelteredPressureWave(state)&&state.raid.animals.includes(animal);
 const unspent=wave&&!animal.hitApplied&&nativeWaveWaitRetreatWitness(state,animal);
 const shelteredCrop=!peer&&nativeShelteredCropRaid(state,animal);
 if(!animal||(!wave&&state.biome!=='sabana'&&!shelteredCrop&&!nativeCenterAttackCohort(state,peer)&&!nativeShelteredCenterActor(state,animal))||
    !wave&&(state.raid?.animals.length!==1||state.raid.animals[0]!==animal||
      !hasRaidFootprint(animal))||animal.status!=='retreating'||
    !unspent&&(!animal.hitApplied||!(nativeRetreatBudgetAllowed(state,animal)||
      peer&&nativeCenterAttackCohort(state,peer)&&centerCollapseRetreatWitness(state,animal)))||
    animal.targetId||animal.reservation||animal.magicDown||
    (animal.magicStunUntil??0)>state.elapsed||
    !state.workers.every(w=>w===peer||returningFromShift(state,w)||w.status==='home'&&!w.raidReturn&&!w.nativeRouteAdmission))return null;
 const exit=animal.exit??animal.spawn;
 return Number.isFinite(exit?.x)&&Number.isFinite(exit?.z)?exit:null;
}

function nativeRetreatOwnersMatch(state,animal,native,planner){
 const worker=planner?.nativeRaidFlightMember?.(state,animal);
 const exit=nativeRetreatSubject(state,animal,worker,native)??(native.mode===1&&worker?.nativeRouteAdmission==='pending-raid-flight-resources'?
   savedMovingHomeFlightRetreat(state,animal,worker):null)??planner?.encounterRetreatOwner?.(state,animal,native)?.exit;
 return native.retreat&&!!exit&&animal.id==='animal-'+native.actor&&
   (!native.previousStrike||animal.attackId==='attack-'+native.previousStrike.attackId)&&
   animal.radius===native.radius&&exit.x===native.targetX&&exit.z===native.targetZ;
}
export function nativeCropCohortCurrent(state,planner,interrupted){
 const current=animal=>interrupted?.(state,animal)||
   !animal?.magicDown&&!(animal?.magicStunUntil>state.elapsed)&&nativeCropActorCurrent(state,animal,planner);
 if(state.raid?.animals.length>1)return (state.raid.pendingWavePlan?nativeShelteredPendingPressureWave(state):nativeShelteredPressureWave(state))&&state.raid.animals.every(animal=>animal.status==='gone'?
   !planner?.nativeAnimalCropState?.(animal.id):current(animal));
 return current(state.raid?.animals[0]);
}
function nativeCropActorCurrent(state,animal,planner){
 if(animal&&(planner?.nativeAnimalWaveWait?.(state,animal)||planner?.nativeWaveApproachHeld?.(state,animal)))return true;
 const native=animal&&planner?.nativeAnimalCropState?.(animal.id);
 const subject=animal&&nativeCropRouteSubject(state,animal,planner?.nativeRaidFlightMember?.(state,animal),native);
 if((!native||!subject||subject.purpose==='center')&&animal?.hitApplied&&(nativeRetreatBudgetAllowed(state,animal)?
    planner?.nativeFinishedAnimalRetreat?.(state,animal):planner?.nativeFinishedAnimalCrop?.(state,animal)))return true;

 if(!native&&planner?.encounterRetreatOwner?.(state,animal,null))return true;
 if(native?.retreat&&animal?.status==='walking'&&planner?.encounterRetreatOwner?.(state,animal,native)?.early)
  return native.executedThrough===state.elapsed&&animal.x===native.x&&animal.z===native.z&&animal.motionPhase===native.phase;
 if(!subject&&animal?.status!=='retreating')return false;
 if(native?.retreat)return native.executedThrough===state.elapsed&&nativeRetreatOwnersMatch(state,animal,native,planner)&&
   animal.x===native.x&&animal.z===native.z&&animal.motionPhase===native.phase;
 return !!subject&&!!native&&native.executedThrough===state.elapsed&&nativeCropOwnersMatch(subject,animal,native)&&
   animal.x===native.x&&animal.z===native.z&&(animal.motionPhase??0)===native.phase;
}
export function nativeCropOwnersMatch({target,center,purpose},animal,native){
 return purpose===native.purpose&&animal.id==='animal-'+native.actor&&target.id===(purpose?'structure-':'plant-')+native.target&&
   target.x===native.targetX&&target.z===native.targetZ&&center.id===(center===target&&purpose!=='center'?'plant-':'structure-')+native.center&&
   center.x===native.centerX&&center.z===native.centerZ&&animal.radius===native.radius;
}
export const raidStrikeClips=Object.freeze(['Right_Hand_Sword_Slash','Charged_Upward_Slash','Weapon_Combo','Weapon_Combo_2']);
export function savedRaidStrike(animal){
 const match=/^attack-([1-9]\d*)$/.exec(animal.attackId??''),attackId=match?Number(match[1]):0;
 const clip=raidStrikeClips.indexOf(animal.animation),duration=animal.attackDuration,remaining=animal.attackRemaining;
 if(animal.status!=='attacking'||animal.hitApplied!==false||!Number.isSafeInteger(attackId)||attackId<=0||
    clip<0||duration!==ANIMAL_ACTIONS.animals[animal.species]?.clips[animal.animation]?.duration||
    !Number.isFinite(remaining)||!(remaining>0&&remaining<=duration))return null;
 return {attackId,clip,duration,remaining};
}
function raidStrikeClip(roll){return roll<.45?0:roll<.75?1:roll<.9?2:3;}

// Resource selection can read the persisted RNG, but only acquisition consumes
// a draw, allocates the attack id, and starts the ordinary gameplay action.
export function previewRaidStrike(state,animal){
 const index=raidStrikeClip(nextRandom({rng:state.rng})),animation=raidStrikeClips[index];
 return {index,animation,duration:ANIMAL_ACTIONS.animals[animal.species].clips[animation].duration};
}
function startRaidStrike(state,animal,markActive){
 animal.status='attacking';animal.hitApplied=false;animal.attackId=`attack-${state.sequence++}`;
 markActive?.();animal.animation=raidStrikeClips[raidStrikeClip(nextRandom(state))];
 animal.attackDuration=ANIMAL_ACTIONS.animals[animal.species].clips[animal.animation].duration;
 animal.attackRemaining=animal.attackDuration;
}
export function projectAcquiredRaidStrike(state,animal,proof){
 const target=raidTarget(state,animal.targetId);
 const structure=proof?.purpose==='center'||proof?.purpose==='gate'||proof?.purpose==='wall';
 if(!target||!proof||(structure?(proof.purpose==='center'?target.kind!=='center':target.kind!=='wall'||Boolean(target.gate)!==(proof.purpose==='gate'))||target.status!=='intact'||
    Math.fround(animal.approach?.x)!==proof.x||Math.fround(animal.approach?.z)!==proof.z:!target.alive)||
    animal.targetId!==(structure?'structure-':'plant-')+proof.target||animal.id!=='animal-'+proof.actor||
    state.raid?.reservations[animal.reservation]!==animal.id||animal.hitsRemaining<=0||
    animal.x!==proof.x||animal.z!==proof.z||target.x!==proof.targetX||target.z!==proof.targetZ)
  throw Error('Native crop strike has another actor, crop or terminal pose');
 if(animal.status==='attacking'){
  if(animal.attackId!==`attack-${proof.attackId}`||animal.animation!==raidStrikeClips[proof.clip]||animal.attackDuration!==proof.duration)
   throw Error('Native crop strike cannot replace an active game strike');
  return;
 }
 const clip=previewRaidStrike(state,animal);
 if(!['walking','entering'].includes(animal.status)||state.pauses.length||state.sequence!==proof.attackId||state.elapsed!==proof.at||
    clip.index!==proof.clip||clip.duration!==proof.duration)throw Error('Stale native crop strike acquisition');
 animal.heading=proof.yaw;startRaidStrike(state,animal);
}

export function assignRaidTarget(s,a,selected,nav){
  const target=selected.target;
  delete a.nativeCropLossWait;
  a.targetId=target.id;a.reservation=selected.reservation;s.raid.reservations[a.reservation]=a.id;
  s.raid.waitRevision=((s.raid.waitRevision??0)+1)>>>0;
  a.approach=selected.approach.point;a.approachShieldId=selected.shieldId;
  a.path=selected.approach.path;a.destinationId=a.approach.id;a.pathVersion=nav.version;
  return target;
}
export function updateRaid(s,dt,nav) {
  if(!s.raid)return;
  // Resolve confirmed crop and barrier changes before the next attack
  // intention; a target destroyed by the previous step cannot be selected
  // from a stale native group snapshot.
  nav.intentTaskPlanner?.flushWorldEvents?.();
  const tactical=new Set(nav.intentTaskPlanner?.drainTacticalReconsiderations?.()??[]);
  if(tactical.size)for(const animal of s.raid.animals)
    if(tactical.has(animal.id)&&animal.status!=='attacking'&&animal.targetId)
      release(s,animal,nav);
  reconcileRaidReservationsOnChange(s,nav);
  const encounterEventStart=s.sequence;
  updateWorkerEncounters(s,nav);
  if(s.sequence!==encounterEventStart)nav.intentTaskPlanner?.queueWaveWorkerFalls?.(s,encounterEventStart);
  nav.dynamicBodies?.sync(s);
  observeWaitProgress(s);liveWaitQueue(s.raid);
  for(const a of s.raid.animals) {
    try {
    if(a.status==='gone')continue;
    if(a.magicDown){if(s.elapsed<a.magicDown.until)continue;delete a.magicDown;}
    if((a.magicStunUntil??0)>s.elapsed)continue;
    if(nav.resumeNativeGuardianImpact?.(s,a))continue;
    if(nav.nativeFarmBirthContact?.approach(s,a))continue;
    const centerApproachStop=nav.intentTaskPlanner?.claimNativeWaveApproach?.(s,a);
    if(centerApproachStop){
      release(s,a);
      if(s.structures.some(operational)){
        emit(s,'AnimalTargetUnavailable',{targetId:a.id,species:a.species,hitsRemaining:a.hitsRemaining,centerApproachStop});
        enqueueWait(s,a);
        continue;
      }
      emit(s,'AnimalTargetUnavailable',{targetId:a.id,species:a.species,hitsRemaining:a.hitsRemaining});
      publishRetreat(s,a,'no-reachable-unleased-target',centerApproachStop);
      continue;
    }
    if(nav.intentTaskPlanner?.hasRetreatEncounter?.(s,a)){
      if(a.targetId||a.reservation)release(s,a);
      publishRetreat(s,a,'budget-exhausted');
      nav.intentTaskPlanner.applyRetreatEncounter(s,a);
    }
    const crop=nav.intentTaskPlanner?.nativeAnimalCropState?.(a.id);
    // Do not release a body twice in the same logical step. A world
    // change can already own this finished swing, regardless of its next target.
    if(!crop&&a.hitApplied&&nav.intentTaskPlanner?.strikeInWorldChange?.(a))continue;
    const successor=!crop&&a.hitApplied&&a.hitsRemaining>0?nav.intentTaskPlanner?.nativeFinishedAnimalCrop?.(s,a):null;
    if(successor?.shieldPolygon){
      if(!nav.intentTaskPlanner.requestNativeProtectedSuccessor(s,a,successor,nav))throw Error('Native protected strike lost its finished source');
      continue;
    }
    if(successor?.purpose){
      const selected=successor.collapsed?selectStrikeSuccessor(s,a,nav,successor):null;
      if(successor.collapsed&&!selected)continue;
      if(selected?.native&&selected.target.alive){
        assignRaidTarget(s,a,selected,nav);
        confirmCropSuccessor(s,a,nav,successor);
        continue;
      }
      const next=nav.intentTaskPlanner.requestNativeStrikeSuccessor(s,a,successor,selected,nav);
      if(next==='busy')continue;
      if(!next)throw Error('Native strike lost its successor');
      if(selected)assignRaidTarget(s,a,{...selected,approach:{point:selected.approach.point,path:null}},nav);
      continue;
    }
    if(successor&&nativeShelteredCropCenterSuccessor(s,a,nav.intentTaskPlanner?.nativeRaidFlightMember?.(s,a))){
      const selected=selectStrikeSuccessor(s,a,nav,successor);
      if(!selected)continue;
      const next=nav.intentTaskPlanner.requestNativeCenterAfterCrop(s,a,successor,selected,nav);
      if(next==='busy')continue;
      if(!next)throw Error('Native crop strike lost its center successor');
      leaveWait(s.raid,a);
      assignRaidTarget(s,a,{...selected,approach:{point:selected.approach.point,path:null}},nav);
      continue;
    }
    const leaving=!crop&&a.hitApplied&&nav.intentTaskPlanner?.nativeFinishedAnimalRetreat?.(s,a);
    if(leaving){
      const exit=a.exit??a.spawn,prior=a.retreatRouteUnknown;
      const sectors=nav.spatialSectorRevision?.(a.radius,false)??0;
      if(prior&&s.elapsed<prior.retryAt&&prior.sectors===sectors&&prior.topology===nav.version&&prior.exitX===exit?.x&&prior.exitZ===exit?.z)continue;
      const result=nav.intentTaskPlanner.requestNativeRetreat(s,a);
      if(result==='busy')continue;
      if(result==='unknown'||result==='blocked'){
        const since=prior?.since??s.elapsed;
        if(s.elapsed-since>=RETREAT_SEARCH_SECONDS){
          nav.intentTaskPlanner.abandonNativeRetreat(a,leaving);
          finishUnknownRetreat(s,a,nav,'post-strike-exit-search-exhausted',since);
          continue;
        }
        a.retreatRouteUnknown={sectors,topology:nav.version,exitX:exit.x,exitZ:exit.z,since,retryAt:s.elapsed+1};
        if(result==='unknown')nav.requestRaidConnectivity?.(a,exit,a.radius);
        continue;
      }
      if(result!=='pending')throw Error('Native retreat has no terminal source');
      if(a.hitsRemaining>0)emit(s,'AnimalTargetUnavailable',{targetId:a.id,species:a.species,hitsRemaining:a.hitsRemaining});
      publishRetreat(s,a,a.hitsRemaining>0?'no-reachable-unleased-target':'budget-exhausted');
      continue;
    }

    if(!crop&&nav.intentTaskPlanner?.encounterRetreatOwner?.(s,a,null)){
      if(a.targetId||a.reservation)release(s,a);
      const exit=a.exit??a.spawn,prior=a.retreatRouteUnknown,sectors=nav.spatialSectorRevision?.(a.radius,false)??0;
      if(prior&&prior.sectors===sectors&&prior.topology===nav.version&&prior.exitX===exit.x&&prior.exitZ===exit.z)continue;
      const result=nav.intentTaskPlanner.requestEncounterRetreat(s,a);
      if(result==='blocked'||result==='unknown'){
        a.retreatRouteUnknown={sectors,topology:nav.version,exitX:exit.x,exitZ:exit.z};
        if(result==='unknown')nav.requestRaidConnectivity?.(a,exit,a.radius);
        continue;
      }
      if(result!=='pending')throw Error('Encounter retreat lost its current body');
      continue;
    }
    if(crop?.retreat){
      if(nav.nativeFarmBirthContact?.beginRetreat(s,a,crop,dt))publishRetreat(s,a,'budget-exhausted');
      if(!nativeRetreatOwnersMatch(s,a,crop,nav.intentTaskPlanner)||crop.executedThrough!==s.elapsed)throw Error('Native retreat changed its exit or actor');
      if(crop.mode===1){
        if(a.x!==crop.x||a.z!==crop.z||a.motionPhase!==crop.phase)throw Error('Pending retreat moved before acquisition');
        // A clear path on the terrain can still be occupied by another
        // retreating body. Bound the reservation wait just like path search.
        const wait=pendingRetreats.get(a);
        if(wait?.request!==crop.requestSequence)pendingRetreats.set(a,{request:crop.requestSequence,since:s.elapsed});
        else if(s.elapsed-wait.since>=RETREAT_SEARCH_SECONDS){
          nav.intentTaskPlanner.abandonNativeRetreat(a,crop);
          finishUnknownRetreat(s,a,nav,'exit-reservation-timeout',wait.since);
        }
      }else{
        a.x=crop.x;a.z=crop.z;a.heading=crop.yaw;a.motionPhase=crop.phase;
        if(crop.arrived){
          if(!nav.intentTaskPlanner.finishNativeRetreat(a,crop))throw Error('Native retreat lacks its arrived body');
          a.status='gone';publishAnimalGone(s,a.id);
        }
      }
      continue;
    }
    if(!crop&&a.status==='retreating'&&nav.intentTaskPlanner?.nativeAnimalWaveWait?.(s,a)){
      const exit=a.exit??a.spawn,prior=a.retreatRouteUnknown,sectors=nav.spatialSectorRevision?.(a.radius,false)??0;
      if(prior?.sectors===sectors&&prior.topology===nav.version)continue;
      const result=nav.intentTaskPlanner.requestNativeWaveWaitRetreat(s,a);
      if(result==='busy')continue;
      if(result==='unknown'||result==='blocked'){
        a.retreatRouteUnknown={sectors,topology:nav.version,exitX:exit.x,exitZ:exit.z};
        if(result==='unknown')nav.requestRaidConnectivity?.(a,exit,a.radius);
        continue;
      }
      if(result!=='pending')throw Error('Native wave waiting body lost its retreat source');
      delete a.retreatRouteUnknown;
      nav.noteNativeWaveCorridor?.(a);
      continue;
    }
    if(crop){
      const source=nativeCropRouteSubject(s,a,nav.intentTaskPlanner?.nativeRaidFlightMember?.(s,a),crop);
      if(!source&&a.hitsRemaining===0){
        const stop=nav.intentTaskPlanner?.queueEncounterWaveRetreat?.(s,a,crop);
        if(stop){Object.assign(a,{x:crop.x,z:crop.z,heading:crop.yaw,motionPhase:crop.phase});release(s,a);publishRetreat(s,a,'budget-exhausted',null,stop);continue;}
      }
      if(!source||!nativeCropOwnersMatch(source,a,crop)||crop.executedThrough!==s.elapsed)
        throw Error('Native crop action lost the current game source');
      if(crop.mode===4){
        // A stopped request can precede its body's first heading/phase sample.
        const entering=a.status==='entering';
        if(a.x!==crop.x||a.z!==crop.z||(entering?a.heading??0:a.heading)!==crop.yaw||
           (entering?a.motionPhase??0:a.motionPhase)!==crop.phase)
          throw Error('Shield crop moved while stopped');
        nav.intentTaskPlanner.replanNativeShieldCrop(a.id,nav);
        continue;
      }
      if(crop.mode===5){
        const saved=savedRaidStrike(a),restore=crop.restore;
        if(!saved||!Object.keys(saved).every(key=>saved[key]===restore[key])||
           a.x!==crop.x||a.z!==crop.z||a.heading!==crop.yaw||a.motionPhase!==crop.phase)
          throw Error('Pending restored strike lost its saved action');
        continue;
      }
      if(crop.mode!==3){
        if(!['entering','walking'].includes(a.status))throw Error('Native crop route has another semantic action');
        if(crop.mode===1){
          if(a.x!==crop.x||a.z!==crop.z||(a.motionPhase??0)!==crop.phase)throw Error('Pending crop route moved before acquisition');
        }else{
          a.x=crop.x;a.z=crop.z;a.heading=crop.yaw;a.motionPhase=crop.phase;
          if(!crop.running)a.status='walking';
        }
        continue;
      }
      if(a.status!=='attacking'||a.attackId!=='attack-'+crop.strike.attackId||
         a.animation!==raidStrikeClips[crop.strike.clip]||a.attackDuration!==crop.strike.duration)
        throw Error('Native crop strike lacks its acquired game action');
    }
    if(a.status==='attacking'){
      a.attackDuration??=ANIMAL_ACTIONS.animals[a.species].clips[a.animation].duration;
      a.attackRemaining=crop?Math.max(0,crop.strike.endTime-s.elapsed):Math.max(0,a.attackRemaining-dt);
      if(crop?s.elapsed<crop.strike.endTime:a.attackRemaining>1e-9)continue;
      const target=raidTarget(s,a.targetId);
      if(!a.hitApplied&&a.hitsRemaining>0){
        a.hitApplied=true;a.hitsRemaining--;observeWaitProgress(s);
        const shield=target?spellAt(s,'shield',target):null;
        const expiredBorder=!!a.approachShieldId&&a.approachShieldId!==shield?.id;
        // A committed border animation stays at that border. Losing the barrier
        // does not turn it into a ranged hit on the protected target.
        if(target&&!expiredBorder){
          let agriculturalImpact=null;
          if('alive' in target&&a.damageProfile)agriculturalImpact=resolveAgriculturalImpact(s,a,target,nav);
          const legacyCropOccluded='alive' in target&&!a.damageProfile&&!shield&&
            !agriculturalRayClear(s,nav,a,target,a.radius);
          if(!shield){
            if('alive' in target){
              if(agriculturalImpact){
                for(const hit of agriculturalImpact.hits){emit(s,'CropHit',{...hit,hits:hit.after,presentation:{elapsed:s.elapsed}});if(hit.destroyed){emit(s,'CropDestroyed',{targetId:hit.targetId,attackId:a.attackId,animalId:a.id});}}
              }else if(!legacyCropOccluded){
                const hit=applyCropImpact(s,target,1);
                if(hit){emit(s,'CropHit',{targetId:target.id,...hit,hits:hit.after,presentation:{elapsed:s.elapsed}});if(hit.destroyed)emit(s,'CropDestroyed',{targetId:target.id});}
              }
            }
            else {
              const paceSite=target.kind==='center'&&s.structures.find(operational)===target;
              const previousHp=target.hp;hitStructure(target,animalStructureDamage(a),s.elapsed,s);
              // Capture outstanding crop leases on the hit itself. Later
              // selections, even in this step, use the surviving center.
              const leases=paceSite&&!operational(target)&&nativePressureWaveMembers(s.raid)?
                s.raid.animals.filter(b=>b.hitsRemaining>0&&b.targetId?.startsWith('plant-')&&b.approach&&
                  s.raid.reservations[b.reservation]===b.id).map(b=>({actor:b.id,target:b.targetId,quota:b.hitsRemaining})):null;
              const hitIds=s.raid.attackedStructureIds??=[],firstHitThisRaid=target.hp<previousHp&&!hitIds.includes(target.id);
              if(firstHitThisRaid){hitIds.push(target.id);s.raid.attackedStructureIds=hitIds;}
              emit(s,'StructureHit',{animalId:a.id,targetId:target.id,presentation:{elapsed:s.elapsed,x:a.x,z:a.z},structureHit:{kind:target.kind,...(target.kind==='wall'?{material:target.material}:{}),x:target.x,z:target.z,previousHp,hp:target.hp,maxHp:target.maxHp,
                criticalThreshold:collapseThreshold(target)*2,firstHitThisRaid,...(leases?.length?{leases}:{})}});
            }
          }
          // A presentation snapshot is a fact about this completed hit, never
          // another damage command. It survives target movement, raid end/save.
          emit(s,(agriculturalImpact?.blocked||legacyCropOccluded)&&!shield?'AnimalLogicalMiss':'AnimalLogicalHit',{attackId:a.attackId,targetId:target.id,species:a.species,...(legacyCropOccluded?{reason:'occluded'}:{}),...(agriculturalImpact?{agriculturalImpact}:{}),presentation:{version:1,elapsed:s.elapsed,...(agriculturalImpact?{agriculturalImpact}:{}),
            animal:{x:a.x,z:a.z,heading:a.heading},target:{x:target.x,z:target.z,kind:target.kind,...(target.kind==='center'?{culture:centerCulture(target,s),yaw:target.yaw??0}:{}),...(target.kind==='wall'?{material:target.material,gate:target.gate,yaw:target.yaw,baseScaleX:target.baseScaleX}:{})},
            shield:shield?{id:shield.id,x:shield.x,z:shield.z,radius:shield.radius}:null}});
        }else{
          const loss=!target&&!expiredBorder&&crop&&crop.purpose===undefined&&nativePressureWaveMembers(s.raid)&&cropLostDuringStrike(s,a.targetId,crop.strike.at);
          emit(s,'AnimalLogicalMiss',{attackId:a.attackId,targetId:a.targetId,species:a.species,
            ...(crop?.purpose==='center'||loss?{animalId:a.id}:{}),
            ...(loss?{cropLoss:{id:loss.id,at:loss.simulationTime,start:crop.strike.at}}:{}),
            ...(expiredBorder?{reason:'shield-expired'}:{})});
        }
      }
      const reconsider=nav.intentTaskPlanner?.finishAttackIntent(a.id);
      a.status='walking';a.path=null;
      if(reconsider>0||!target||target.alive===false||crop&&a.hitsRemaining===0||
        target.status&&target.status!=='intact')release(s,a,nav);
      else if(nav.intentTaskPlanner&&a.approach){
        if(dist(a,a.approach)>.1)release(s,a,nav);
        else {
          // The next strike is a new action at the same validated position.
          // Keep an empty movement path instead of asking for another route.
          a.path=[];a.destinationId=a.approach.id;a.pathVersion=nav.version;
        }
      }
      for(const {animal,stop} of nav.intentTaskPlanner?.flushNativeWaveCollapse?.(s,a,nav.version)??[])
        emit(s,'AnimalRetreatRouteStopped',{targetId:animal.id,species:animal.species,retreatStop:stop});
      // Peripheral damage can take a peer's crop before that peer's turn.
      // Resolve the confirmed cut at the same time as the loss.
      const lostCrops=crop?.mode===3?nav.intentTaskPlanner.flushNativeWaveCropLoss?.(s,nav.version):null;
      for(const {actorId,waveCropLoss} of lostCrops??[]){
        const peer=s.raid.animals.find(animal=>animal.id==='animal-'+actorId);
        if(!peer||nav.intentTaskPlanner.nativeAnimalWaveWait(s,peer)?.at!==waveCropLoss.at)
          throw Error('Confirmed crop loss has no waiting body');
        emit(s,'AnimalTargetUnavailable',{targetId:peer.id,species:peer.species,hitsRemaining:peer.hitsRemaining});
        enqueueWait(s,peer,'contention');
        peer.raidWait.epoch=waitEpoch(s,nav,peer);
        peer.raidWait.retryAt=s.elapsed+8;
      }
      nav.nativeFarmBirthContact?.planRetreat(s,a,crop);
      // Finish the committed animation before spending another hit or retreating.
      continue;
    }
    if(a.hitsRemaining<=0&&a.status!=='retreating'){
      release(s,a,nav);beginRetreat(s,a,nav,'budget-exhausted');
    }
    if(a.status==='retreating') {
      const native=nav.intentTaskPlanner?.retreatRouteActive?.(a.id)??false;
      const exit={...(a.exit??a.spawn),id:`exit-${a.id}`};
      const pending=a.retreatRouteUnknown,
        sectors=nav.spatialSectorRevision?.(a.radius,false)??0;
      if(pending&&s.elapsed<pending.retryAt&&
        nav.version===pending.topology&&sectors===pending.sectors){
        if(pending.physicalFallback){
          const route=animalExitConnector(a,exit,nav);
          if(route){
            a.path=route;a.destinationId=exit.id;a.pathVersion=nav.version;
            delete a.retreatRouteUnknown;
          }else{
            if(a.exitConnectorSearch?.exhausted&&s.elapsed-pending.since>=RETREAT_SEARCH_SECONDS)
              finishUnknownRetreat(s,a,nav,'unknown-route-bounded-search-exhausted');
            continue;
          }
        }else{
          if(s.elapsed-pending.since>=1500)
            finishUnknownRetreat(s,a,nav,'unknown-residency-timeout');
          continue;
        }
      }
      try{
        if(walkTo(s,a,exit,dt,nav,
          {speed:RETREAT_SPEED,worker:false,expandRoute:true,routeVia:a.spawn,
            externallyPlanned:native})){
          a.status='gone';publishAnimalGone(s,a.id);nav.intentTaskPlanner?.finishRetreatIntent?.(a.id);
        }else if(native&&!a.path)nav.intentTaskPlanner?.finishRetreatIntent?.(a.id);
        delete a.retreatRouteUnknown;
      }catch(error){
        if(error?.name!=='SpatialChunkUnavailable')throw error;
        // Missing terrain is pending, not a blocked exit. Ask the existing
        // raid residency service to load it before retrying the same retreat.
        requestUnknownRaidTerrain(nav,error,a,exit,a.radius);
        const previous=a.retreatRouteUnknown,
          stable=previous?.topology===nav.version&&previous.sectors===sectors;
        if(!stable)delete a.exitConnectorSearch;
        const physicalFallback=!error.missing?.length&&
          error.details?.routeReason==='native-graph'&&
          error.details?.startRegions?.unknown===false&&
          error.details?.endRegions?.unknown===false;
        a.retreatRouteUnknown={retryAt:s.elapsed+1,topology:nav.version,
          sectors,since:stable?previous.since:s.elapsed,physicalFallback};
      }
      continue;
    }
    if(a.hitsRemaining<=0)continue;
    let target=raidTarget(s,a.targetId);
    if(!target) {
      const waveWait=nav.intentTaskPlanner?.nativeAnimalWaveWait?.(s,a);
      if(a.status==='waiting'&&waveWait?.at===s.elapsed)continue;
      if(!successor&&a.status!=='waiting')release(s,a,nav);
      // Search independent targets before staging. Each waiting actor retries
      // its own bounded search; an unreachable queue head cannot block peers.
      if(a.status==='waiting'){
        const wait=a.raidWait,progress=s.raid.waitProgress;
        if(s.elapsed-Math.max(wait.since,progress?.at??wait.since)>=RAID_WAIT_SECONDS||!nav.walkable(a.spawn.x,a.spawn.z,a.radius,null,false)){
          if(waveWait)publishRetreat(s,a,'waiting-expired-or-stage-blocked');
          else beginRetreat(s,a,nav,'waiting-expired-or-stage-blocked');
          continue;
        }
        if(!waveWait&&dist(a,a.spawn)>.08&&(a.path||s.elapsed>=wait.moveRetryAt)){
          try{
            walkTo(s,a,{...a.spawn,id:'wait-'+a.id},dt,nav,{speed:1.5,worker:false});
            if(!a.path)wait.moveRetryAt=s.elapsed+1;
          }catch(error){
            if(error?.name!=='SpatialChunkUnavailable')throw error;
            // Staging is optional while the requested sectors load; keep the
            // waiting animal and its remaining attack budget unchanged.
            requestUnknownRaidTerrain(nav,error,a,a.spawn,a.radius);
            a.path=null;wait.moveRetryAt=s.elapsed+1;
            continue;
          }
        }
        const epoch=waitEpoch(s,nav,a);
        if(wait.epoch===epoch&&s.elapsed<wait.retryAt)continue;
        wait.epoch=epoch;wait.retryAt=s.elapsed+8;
      }
      const selected=successor?selectStrikeSuccessor(s,a,nav,successor,true):
        waveWait?.at===s.elapsed&&!nativeRuinedPressureWave(s)?{unknown:true,waitReason:'contention'}:targetFor(s,a,nav);
      if(successor&&!selected)continue;
      if(!selected||selected.unknown){
        emit(s,'AnimalTargetUnavailable',{targetId:a.id,species:a.species,hitsRemaining:a.hitsRemaining});
        if(selected?.unknown){
          enqueueWait(s,a,selected.waitReason??'unknown');
          a.raidWait.epoch=waitEpoch(s,nav,a);
          a.raidWait.retryAt=s.elapsed+8;
        }
        else if(occupiedEligibleGroup(s,a,p=>canAttackCrop(s,p)))
          enqueueWait(s,a,'contention');
        else if(waveWait)publishRetreat(s,a,'no-reachable-unleased-target');
        else beginRetreat(s,a,nav,'no-reachable-unleased-target');
        continue;
      }
      if(waveWait){
        const accepted=selected.target.kind==='center'||selected.target.kind==='wall'?
          nav.intentTaskPlanner.requestNativeWaveStructure(s,a,selected,nav):
          nav.intentTaskPlanner.acceptNativeAnimalWaveWaitCrop(a,selected);
        if(accepted==='busy'){if(a.raidWait)a.raidWait.epoch=null;continue;}
        if(!accepted)throw Error('Native wave waiting body has no prepared target request');
        selected.approach={point:selected.approach.point,path:null};
      }
      if(a.status==='waiting')a.status='entering';leaveWait(s.raid,a);
      target=assignRaidTarget(s,a,selected,nav);
      if(waveWait){nav.noteNativeWaveCorridor?.(a);continue;}
      if(successor){
        confirmCropSuccessor(s,a,nav,successor);
        continue;
      }
      if(!selected.native)nav.intentTaskPlanner?.registerAttackIntent(s,a,target,a.path??[]);
    }
    // A confirmed topological event may leave the same native attack target
    // pending while sectors resolve. Ordinary travel ticks do not replace its
    // lease or run the old per-crop approach search.
    const shield=spellAt(s,'shield',target);
    const approachChanged=!a.approach||a.approachShieldId!==(shield?.id??null);
    // A new shield can invalidate the old crop route while creating a valid
    // interaction point at its border. Re-evaluate that point before parking
    // an otherwise pending native route until the shield expires.
    if(nav.intentTaskPlanner?.attackRoutePending?.(a.id)&&!approachChanged){
      const retry=nav.intentTaskPlanner.retryPendingAttackRoute?.(s,a,nav.version);
      if(retry==='expired'){
        release(s,a,nav);
        beginRetreat(s,a,nav,'unknown-attack-route-timeout');
        continue;
      }
      if(retry==='reconsider'){
        // Only the leased interaction point was proved unreachable. Another
        // side of this crop, a different crop, or a wall may still be valid.
        release(s,a,nav);
        a.status='walking';
        continue;
      }
      if(retry!=='found')continue;
    }
    const legacyApproachBlocked=!nav.intentTaskPlanner&&a.approach&&
      (!reservedApproachClear(s,a,a.approach)||
       !actorSegmentClear(a.approach,a.approach,a,actorBlockers(s,a,false)));
    if(approachChanged||legacyApproachBlocked) {
      const approach=reachableApproach(a,target,nav,shield);
      if(!approach){emit(s,'AnimalRouteUnavailable',{targetId:a.id,species:a.species,phase:'approach'});release(s,a,nav);a.status='walking';continue;}
      a.approach=approach.point;a.approachShieldId=shield?.id??null;
      a.path=approach.path;a.destinationId=a.approach.id;a.pathVersion=nav.version;
      nav.intentTaskPlanner?.registerAttackIntent(s,a,target,a.path??[]);
    }
    if(a.status!=='attacking') {
      if(walkTo(s,a,a.approach,dt,nav,{speed:a.status==='entering'?3.8:APPROACH_SPEED,
        worker:false,externallyPlanned:!!nav.intentTaskPlanner})) {
        if(nav.intentTaskPlanner&&(!reservedApproachClear(s,a,a.approach)||
          !actorSegmentClear(a.approach,a.approach,a,actorBlockers(s,a,false))))
          continue;
        a.heading=Math.atan2(target.x-a.x,target.z-a.z);
        // A previous committed strike releases its native lease at the damage
        // frame. Renew it only when this next strike actually begins.
        nav.intentTaskPlanner?.registerAttackIntent(s,a,target,[]);
        startRaidStrike(s,a,()=>nav.intentTaskPlanner?.markAttackActive(a.id));
      } else if(!a.path){
        emit(s,'AnimalRouteUnavailable',{targetId:a.id,species:a.species,phase:'travel'});
        release(s,a,nav);
        if(nav.intentTaskPlanner){
          enqueueWait(s,a);
          a.raidWait.epoch=waitEpoch(s,nav,a);
          a.raidWait.retryAt=s.elapsed+8;
        }
        else a.status='walking';
      }
      else if(dist(a,s.structures.find(operational)??target)<25)a.status='walking';
    }
    } finally {nav.dynamicBodies?.update(a,1);}
  }
  if(s.raid.animals.every(a=>a.status==='gone')) {
    const pending=s.raid.pendingWavePlan??nextPressureWave(s.raid,s.time);
    if(pending){s.raid.pendingWavePlan=pending;return;}
    nav.intentTaskPlanner?.retireRaidActors?.(s.raid.animals);
    const endedRaid=s.raid;
    s.raid=null;nav.setState(s);emit(s,'RaidEnded');
    const endEvent=s.events.at(-1);
    if(!s.structures.some(operational)&&compare(s.ledger.balance,rational(B.work_center.cost))<0){s.result='defeat';notice(s,'Cayó el último centro; faltan monedas para que otro nazca.');emit(s,'GameOver');retireFarmHistory(s);return;}
    for(const w of s.workers) {
      if(w.incapacitated||contractExpired(w,s)||s.time>=PROFILES_END(w.profile))continue;
      const center=s.structures.find(c=>c.id===w.centerId&&operational(c));
      if(center){
        w.status='arriving';w.raidReturn=true;w.path=null;
        nav.nativeFarmBirthContact?.finishCivilReturn(s,w,endedRaid,endEvent);
      }
      else {w.displacedDay=s.day;w.status='returning';w.path=null;}
      notifyWorkerPlanningChange(s,w);
    }
    nav.intentTaskPlanner?.returnFromRaidRefuge?.(s,endedRaid,endEvent);
    recoverDisplacedWorkers(s);
    rebuildTasks(s);
  }
}
const PROFILES_END=id=>id.endsWith('Male')?250:300;
