// Included in the existing intent authority namespace. Reservations reference
// its pinned RouteSlots and sector subscribers; there is no second planner,
// trajectory scheduler or body registry. A body without a certified executing
// trajectory keeps its current physical disc occupied.
struct ReservationPath {
  const RouteSlot* route=nullptr;
  double x=0,z=0;
};
std::pair<double,double> reservationPosition(const ReservationPath& path,double at){
  if(!path.route)return {path.x,path.z};
  const auto pose=sampleRouteTiming(*path.route,at);return {pose[0],pose[1]};
}
void reservationKnots(const ReservationPath& path,double now,std::vector<double>& times){
  if(!path.route)return;
  const auto& route=*path.route;
  if(route.startTime>now)times.push_back(route.startTime);
  for(const auto& hold:route.holds){if(hold.from>now)times.push_back(hold.from);if(hold.until>now)times.push_back(hold.until);}
  for(double distance:route.distances){
    const double at=routeTimeAtDistance(route,distance);
    if(at>now)times.push_back(at);
  }
  // A budget exhaustion can change speed in the middle of a geometric edge.
  const double change=routeTimeAtDistance(route,route.runDistance);
  if(route.runDistance>0&&change>now)times.push_back(change);
}
// Relative motion is affine on the union of both native timetables' knots.
// Solve minimum separation on each interval analytically, including the held
// destination for unbounded time. This is not time/distance sampling.
bool reservationConflict(const ReservationPath& a,const ReservationPath& b,
    double radius,double now,double& at){
  std::vector<double> times{now};reservationKnots(a,now,times);reservationKnots(b,now,times);
  std::sort(times.begin(),times.end());times.erase(std::unique(times.begin(),times.end()),times.end());
  auto pa=reservationPosition(a,now),pb=reservationPosition(b,now);
  for(size_t i=0;i<times.size();i++){
    const double x=pa.first-pb.first,z=pa.second-pb.second,
      scale=std::max({1.0,std::abs(pa.first),std::abs(pa.second),std::abs(pb.first),std::abs(pb.second)}),
      // Conservative rounding enclosure, including exact tangency. Overlap
      // escape is not an ordinary reservation: existing exceptional guards stay.
      required=radius+1e-7+64*std::numeric_limits<double>::epsilon()*scale;
    if(std::hypot(x,z)<=required){at=times[i];return true;}
    if(i+1==times.size())break;
    const auto qa=reservationPosition(a,times[i+1]),qb=reservationPosition(b,times[i+1]);
    const double dx=(qa.first-pa.first)-(qb.first-pb.first),
      dz=(qa.second-pa.second)-(qb.second-pb.second),length=std::hypot(dx,dz);
    if(length>0){
      const double ux=dx/length,uz=dz/length,projection=-(x*ux+z*uz),
        closest=std::clamp(projection,0.0,length),
        separation=std::hypot(x+ux*closest,z+uz*closest);
      if(separation<=required){
        const double perpendicular=std::hypot(x+ux*projection,z+uz*projection),
          inset=std::sqrt(std::max(0.0,(required-perpendicular)*(required+perpendicular))),
          entry=(projection-inset)/length,
          fraction=std::isfinite(entry)?std::clamp(entry,0.0,1.0):0;
        at=times[i]+(times[i+1]-times[i])*fraction;return true;
      }
    }
    pa=qa;pb=qb;
  }
  return false;
}
bool reservationParticipates(const SpatialBodyView& a,const SpatialBodyView& b){
  return (a.flags&1)&&(b.flags&1)&&
    (spatialBodiesParticipate(a,b)||spatialBodiesParticipate(b,a));
}
void reservationWitness(IntentState& s,int reason,uint64_t body,uint64_t actor,
    double at,uint32_t slot=0,uint32_t generation=0){
  auto& out=s.reservationResult;
  if(!out[0]||at<out[3]||at==out[3]&&
     std::make_pair(body,reason)<std::make_pair(uint64_t(out[1]),int(out[0])))
    out={double(reason),double(body),double(actor),at,double(slot),double(generation)};
}
std::set<uint64_t> reservationCandidates(const IntentState& s,const ActiveIntent& intent){
  std::set<uint64_t> actors;
  for(const auto& [x,z]:intent.routeSectors)for(int profile=0;profile<6;profile++){
    const auto found=s.routeSubscribers.find({profile,x,z});
    if(found!=s.routeSubscribers.end())actors.insert(found->second.begin(),found->second.end());
  }
  return actors;
}
std::set<uint64_t> reservationBoxCandidates(const IntentState& s,
    double worldMinX,double worldMinZ,double worldMaxX,double worldMaxZ){
  std::set<uint64_t> actors;if(s.reservedBodies.empty())return actors;
  const double size=lazy_sector_size(),
    minX=std::floor(worldMinX/size),maxX=std::floor(worldMaxX/size),
    minZ=std::floor(worldMinZ/size),maxZ=std::floor(worldMaxZ/size);
  if(size<=0||!std::isfinite(minX)||!std::isfinite(maxX)||!std::isfinite(minZ)||!std::isfinite(maxZ)||
     minX<std::numeric_limits<int>::min()||maxX>std::numeric_limits<int>::max()||
     minZ<std::numeric_limits<int>::min()||maxZ>std::numeric_limits<int>::max()||
     (maxX-minX+1)*(maxZ-minZ+1)>4096){
    // Huge exceptional bodies cannot overflow a cell range or hide a route.
    for(const auto& [id,slot]:s.reservedBodies)actors.insert(s.routeSlots[slot].actor);
    return actors;
  }
  for(int64_t x=int64_t(minX);x<=int64_t(maxX);x++)
    for(int64_t z=int64_t(minZ);z<=int64_t(maxZ);z++)for(int profile=0;profile<6;profile++){
      const auto found=s.routeSubscribers.find({profile,int(x),int(z)});
      if(found!=s.routeSubscribers.end())actors.insert(found->second.begin(),found->second.end());
    }
  return actors;
}
std::set<uint64_t> reservationBodyCandidates(const IntentState& s,const SpatialBodyView& body){
  return reservationBoxCandidates(s,body.x-body.r,body.z-body.r,body.x+body.r,body.z+body.r);
}
bool reserveRouteClear(IntentState& s,const ActiveIntent& intent,RouteSlot& route,
    uint64_t body,const SpatialBodyView& physical,bool suffix=false,const NativeTaskActionBinding* transferFrom=nullptr,const NativeTaskSettlementBinding* stationaryFrom=nullptr,const NativeHomeResourceRequest* homeRequestFrom=nullptr,const NativeInitialIdleBodyBinding* initialIdleBodyFrom=nullptr,const NativeIdleCycleBinding* idleCycleFrom=nullptr,const NativeWorkerPoseResourceRequest* heldIdlePoseFrom=nullptr,const NativeFarmArrivalRouteBinding* heldFarmFrom=nullptr){
  if(const auto action=nativeTaskActionForBody(s,body);action){
    const bool task=transferFrom&&action->actionBinding.get()==transferFrom&&nativeTaskActionBodyCurrent(s,*action)&&action->actor==route.actor&&s.effectiveTime>=transferFrom->actual[16];
    const bool stationary=stationaryFrom&&action->settlementBinding.get()==stationaryFrom&&nativeSettlementBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool home=homeRequestFrom&&action->homeRequest.get()==homeRequestFrom&&nativeHomeRequestBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool initial=initialIdleBodyFrom&&action->initialIdleBodyBinding.get()==initialIdleBodyFrom&&nativeInitialIdleBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool cycle=idleCycleFrom&&action->idleCycle&&action->idleCycle->binding.get()==idleCycleFrom&&nativeIdleCycleBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool heldIdle=heldIdlePoseFrom&&action->heldIdleTaskSource.get()==heldIdlePoseFrom&&nativeHeldIdleTaskBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool restoredIdle=heldIdlePoseFrom&&action->strollRequest.get()==heldIdlePoseFrom&&nativeIdleStrollRequestBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool farmArrival=heldIdlePoseFrom&&action->farmArrivalRequest.get()==heldIdlePoseFrom&&nativeFarmArrivalRequestBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool heldFarm=heldFarmFrom&&action->slot<s.routeSlots.size()&&s.routeSlots[action->slot].farmArrivalBinding.get()==heldFarmFrom&&nativeHeldFarmArrivalBodyCurrent(s,*action)&&action->actor==route.actor;
    const bool restoredDelivery=action==&intent&&action->actor==route.actor&&route.motionFlags==8&&restoredDeliveryBodyCurrent(s,*action);
    if(!task&&!stationary&&!home&&!initial&&!cycle&&!heldIdle&&!restoredIdle&&!farmArrival&&!heldFarm&&!restoredDelivery)return false;
  }
  route.homeClearances.clear();
  const ReservationPath path{&route};
  double minX=route.originX,maxX=route.originX,minZ=route.originZ,maxZ=route.originZ;
  for(size_t i=0;i<route.points.size();i+=2){
    minX=std::min(minX,double(route.points[i]));maxX=std::max(maxX,double(route.points[i]));
    minZ=std::min(minZ,double(route.points[i+1]));maxZ=std::max(maxZ,double(route.points[i+1]));
  }
  // A suspended intent has no live route subscriptions. Query the SAME inverse
  // index from its candidate suffix, without publishing speculative subscribers.
  const auto actors=suffix?reservationBoxCandidates(s,minX-route.radius,minZ-route.radius,maxX+route.radius,maxZ+route.radius):
    reservationCandidates(s,intent);
  std::set<uint64_t> movingBodies;
  for(uint64_t actor:actors){
    if(actor==route.actor)continue;
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)continue;
    const auto& other=s.routeSlots[found->second.slot];
    if(!other.reserved)continue;
    const auto& encounter=route.centerEncounter;
    if(encounter&&encounter->animal==route.actor&&encounter->animalBody==body&&encounter->worker==other.actor&&
       encounter->workerBody==other.reservationBody&&encounter->homeSlot==found->second.slot&&
       encounter->homeAssignment==found->second.assignmentSequence&&encounter->homeGeneration==other.generation)continue;
    SpatialBodyView b;
    if(!spatialReadBody(other.reservationBody,b)||!reservationParticipates(physical,b))continue;
    s.reservationPairs++;double at;
    const bool conflict=reservationConflict(path,{&other},route.radius+other.radius,s.effectiveTime,at);
    // A Home owner scheduled for retirement within the next native tick
    // occupies its full path through arrival. Never discount a crossing,
    // a parked actor, or a stale binding. The first possible later contact
    // becomes a hard deadline checked before any physical write.
    const bool directHome=route.coordinatedWorker&&other.coordinatedWorker&&found->second.home;
    if(route.retireOnArrival&&intent.home&&other.retireOnArrival&&(other.homeBinding||directHome)&&
       !route.distances.empty()&&!other.distances.empty()&&other.hasExecution&&!other.executionPose[6]&&
       s.executionEnabled&&s.executionWorldStamp==executionWorldStamp()&&
       executionBindingCoherent(s,other.reservationBody,found->second.slot)){
      const auto pose=sampleRouteTiming(other,s.effectiveTime);
      const double end=std::min(routeTimeAtDistance(other,other.distances.back()),
        routeTimeAtDistance(route,route.distances.back()));
      // Game consumes at most 0.1 logical seconds per tick, including 5x.
      constexpr double retirementWindow=.1;
      if(b.x==pose[0]&&b.z==pose[1]&&pose[16]>0&&(!conflict||at>end+retirementWindow)){
        if(conflict)route.homeClearances.push_back({other.reservationBody,found->second.assignmentSequence,at});
        movingBodies.insert(other.reservationBody);
        continue;
      }
    }
    if(conflict)reservationWitness(s,2,other.reservationBody,other.actor,at,found->second.slot,other.generation);
    // A checked pair of acquired timetables already includes the peer
    // at the current instant and at its held destination. If the peer stops,
    // drainStoppedReservations checks the new stationary disc before the next
    // execution step.
    const bool animals=route.animalAttackSweep&&physical.kind==1&&b.kind==1&&other.animalRouteBinding;
    const bool workers=route.coordinatedWorker&&other.coordinatedWorker&&physical.kind==0&&b.kind==0;
    // Once checked as a moving pair, do not also park the fleeing worker
    // on the animal's return lane (or the animal on the worker's lane).
    const bool flight=(route.animalAttackSweep&&other.coordinatedWorker&&s.coordinatedFlights.count(other.actor))||
                      (route.coordinatedWorker&&other.animalRouteBinding&&s.coordinatedFlights.count(route.actor));
    if(s.executionEnabled&&(animals||workers||flight)&&other.hasExecution&&!other.executionPose[6]&&
       // An executing route is certified by the current world, including
       // checked mutations since admission. The original stamp can predate
       // a footprint removal and would also count this moving peer as fixed.
       s.executionWorldStamp==executionWorldStamp()&&
       executionBindingCoherent(s,other.reservationBody,found->second.slot)){
      const auto pose=sampleRouteTiming(other,s.effectiveTime);
      if(b.x==pose[0]&&b.z==pose[1]&&pose[16]>0)movingBodies.insert(other.reservationBody);
    }
  }
  // The pending members of a validated cold cut have no execution slot
  // yet. Only that same cohort can use their joint clearance proof.
  if(!s.restoringRoutes.empty()&&route.animalAttackSweep){
    const auto source=s.restoringRoutes.find(body);
    if(source!=s.restoringRoutes.end()&&source->second==intent.animalRouteRequest){
      for(const auto& [id,q]:s.restoringRoutes){
        const auto peer=s.activeIntents.find(q->actor);
        if(peer==s.activeIntents.end()||peer->second.animalRouteRequest!=q||q->at!=s.effectiveTime)return false;
        movingBodies.insert(id);
      }
    }
  }
  struct Query {
    IntentState& s;
    const RouteSlot& route;
    uint64_t body;
    const SpatialBodyView& physical;
    const std::set<uint64_t>& movingBodies;
    const NativeHomeResourceRequest* homeRequest;
    bool zeroHome;
  };
  // This route changes no position: the owned body's actual native pose
  // already equals its own Home endpoint. Existing stationary overlaps are not
  // introduced by admission, and other moving routes are still checked above.
  const bool zeroHome=homeRequestFrom&&
    intent.homeRequest.get()==homeRequestFrom&&
    nativeHomeRequestBodyCurrent(s,intent)&&homeRequestFrom->body==body&&
    route.actor==intent.actor&&route.originX==homeRequestFrom->homeX&&route.originZ==homeRequestFrom->homeZ&&
    physical.x==route.originX&&physical.z==route.originZ&&!route.distances.empty()&&
    route.distances.back()==0&&route.points.size()>=2&&
    route.points[route.points.size()-2]==float(homeRequestFrom->homeX)&&route.points.back()==float(homeRequestFrom->homeZ);
  Query query{s,route,body,physical,movingBodies,homeRequestFrom,zeroHome};
  spatialVisitBodiesBox(minX-route.radius,minZ-route.radius,maxX+route.radius,maxZ+route.radius,
    [](uint64_t id,const SpatialBodyView& b,void* context){
      auto& q=*static_cast<Query*>(context);
      if(id==q.body||q.movingBodies.count(id)||!reservationParticipates(q.physical,b))return;
      if(farmBirthApproachFallDeadline(q.s,q.route,id)>q.s.effectiveTime)return;
      if(farmBirthStationaryDeadline(q.s,q.route,id)>q.s.effectiveTime)return;
      if(farmBirthFlightRouteClear(q.s,q.route,q.homeRequest,id))return;
      if(q.zeroHome)return;
      const auto& encounter=q.route.centerEncounter;
      if(encounter&&encounter->animal==q.route.actor&&encounter->animalBody==q.body&&encounter->workerBody==id){
        const auto peer=q.s.reservedBodies.find(id);
        if(peer!=q.s.reservedBodies.end()&&peer->second==encounter->homeSlot&&
           q.s.routeSlots[peer->second].generation==encounter->homeGeneration)return;
      }
      q.s.reservationBodyChecks++;double at;
      if(reservationConflict({&q.route},{nullptr,b.x,b.z},q.route.radius+b.r,q.s.effectiveTime,at))
        reservationWitness(q.s,1,id,0,at);
    },&query);
  return !s.reservationResult[0];
}
bool reservationBodyCanChange(IntentState& s,uint64_t id,const SpatialBodyView& proposed){
  if(s.reservedBodies.empty()&&s.suspendedBodies.empty())return true;
  SpatialBodyView before;
  if(spatialReadBody(id,before)&&before.x==proposed.x&&before.z==proposed.z&&
     before.r==proposed.r&&before.kind==proposed.kind&&before.flags==proposed.flags)return true;
  s.reservationResult.fill(0);
  const auto held=s.suspendedBodies.find(id);
  if(held!=s.suspendedBodies.end()){
    const auto& route=s.routeSlots[held->second];
    reservationWitness(s,3,id,route.actor,s.effectiveTime,held->second,route.generation);return false;
  }
  const auto own=s.reservedBodies.find(id);
  if(own!=s.reservedBodies.end()){
    const auto& route=s.routeSlots[own->second];
    reservationWitness(s,3,id,route.actor,s.effectiveTime,own->second,route.generation);
    return false; // No silent detour, speed, radius or participation change.
  }
  for(uint64_t actor:reservationBodyCandidates(s,proposed)){
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)continue;
    const auto& route=s.routeSlots[found->second.slot];if(!route.reserved)continue;
    s.reservationMutationCandidates++;SpatialBodyView physical;
    if(!spatialReadBody(route.reservationBody,physical)||!reservationParticipates(physical,proposed))continue;
    double at;
    if(reservationConflict({&route},{nullptr,proposed.x,proposed.z},
        route.radius+proposed.r,s.effectiveTime,at))
      reservationWitness(s,1,id,actor,at,found->second.slot,route.generation);
  }
  return !s.reservationResult[0];
}
void reservationBodyRemoving(IntentState& s,uint64_t id){
  const auto found=s.reservedBodies.find(id),held=s.suspendedBodies.find(id);
  if(found==s.reservedBodies.end()&&held==s.suspendedBodies.end())return;
  const auto actor=s.routeSlots[found!=s.reservedBodies.end()?found->second:held->second].actor;
  s.removingBodies.insert(id);
  releaseIntent(s,actor,PlanningState::Cancelled);s.activeIntents.erase(actor);
  s.removingBodies.erase(id);
}
// A moving body's cancellation changes its future from a trajectory to a held
// disc. Retire precisely the conflicting reservations, then process their held
// discs too. This work is event-driven, deterministic and iterative (no recursive
// chain of stops). Task/target leases survive; only their routes need replanning.
// Shared read-only conflict visitor for actual stops and proposal projection.
// The caller owns transition/event writes; geometry and timetable tests stay here.
template<class Excluded,class Visit> void visitStoppedReservationConflicts(
    const IntentState& s,uint64_t id,Excluded excluded,Visit visit){
  SpatialBodyView stopped;if(!spatialReadBody(id,stopped))return;
  for(uint64_t actor:reservationBodyCandidates(s,stopped)){
    if(excluded(actor))continue;
    const auto found=s.activeIntents.find(actor);
    if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)continue;
    const auto& intent=found->second;const auto& route=s.routeSlots[intent.slot];
    if(!route.reserved||route.reservationBody==id)continue;
    SpatialBodyView other;
    if(!spatialReadBody(route.reservationBody,other)||!reservationParticipates(other,stopped))continue;
    double at;
    if(reservationConflict({&route},{nullptr,stopped.x,stopped.z},route.radius+stopped.r,s.effectiveTime,at))visit(actor,at);
  }
}
void drainStoppedReservations(IntentState& s,const std::set<uint64_t>* stoppedTasks){
  if(s.drainingStops)return;
  s.drainingStops=true;
  while(!s.stoppedGateRouteActors.empty()||!s.stoppedReservationBodies.empty()){
    if(!s.stoppedGateRouteActors.empty()){
      const uint64_t actor=*s.stoppedGateRouteActors.begin();s.stoppedGateRouteActors.erase(actor);
      const auto found=s.activeIntents.find(actor);
      if(found!=s.activeIntents.end()&&found->second.state==PlanningState::RouteActive){
        auto& intent=found->second;stopRouteForEvent(s,intent,stoppedTasks&&stoppedTasks->count(actor));
        s.invalidations++;s.executionStopInvalidations++;emitIntentChange(s,intent);
      }
      continue;
    }
    const uint64_t id=*s.stoppedReservationBodies.begin();s.stoppedReservationBodies.erase(id);

    visitStoppedReservationConflicts(s,id,[&](uint64_t actor){
      const auto& impact=s.homeEncounterImpact;
      if(!impact||!impact->consumed||impact->workerBody!=id||impact->animal!=actor)return false;
      const auto found=s.activeIntents.find(actor);
      return found!=s.activeIntents.end()&&found->second.slot==impact->animalSlot&&found->second.generation==impact->animalGeneration&&
        found->second.assignmentSequence==impact->animalAssignment&&executionBindingCoherent(s,impact->animalBody,impact->animalSlot);
    },[&](uint64_t actor,double at){
      auto& intent=s.activeIntents.at(actor);const auto& route=s.routeSlots[intent.slot];
      reservationWitness(s,1,id,actor,at,intent.slot,route.generation);
      const auto blocker=std::find_if(s.animalWaveWaits.begin(),s.animalWaveWaits.end(),[&](const auto& row){
        return row.second.body==id&&row.second.collapseAt==s.effectiveTime;
      });
      // A collapse owns its own release event. Other stationary obstacles
      // revoke only the corridor, never the existing destination.
      if((!intent.retreat||blocker==s.animalWaveWaits.end())&&requestStoppedWaveRoute(s,intent)){
        s.invalidations++;s.executionStopInvalidations++;
        return;
      }
      if(blocker!=s.animalWaveWaits.end()&&intent.animal&&intent.retreat&&route.animalRouteBinding&&route.hasExecution&&
         !route.executionPose[6]&&executionBindingCoherent(s,route.reservationBody,intent.slot)&&
         liveAnimalWaveBody(s,actor,route.reservationBody)&&liveAnimalWaveBody(s,blocker->first,id)){
        const auto& source=*route.animalRouteBinding->source;
        const auto& pose=route.executionPose;
        const IntentState::WaveRetreatStop stop{blocker->first,id,intent.assignmentSequence,intent.slot,intent.generation,at};
        if(s.animalWaveWaits.emplace(actor,IntentState::AnimalWaveWait{route.reservationBody,blocker->second.event,s.effectiveTime,
             pose[0],pose[1],source.radius,pose[4],pose[3],source.targetX,source.targetZ,s.effectiveTime,stop}).second){
          releaseIntent(s,actor,PlanningState::Cancelled);
          s.activeIntents.erase(actor);
          s.executionStopInvalidations++;
          return;
        }
      }
      if(replaceConflictedFlightHome(s,intent)){
        s.invalidations++;s.executionStopInvalidations++;
        return;
      }
      stopRouteForEvent(s,intent,stoppedTasks&&stoppedTasks->count(actor));
      s.invalidations++;s.executionStopInvalidations++;emitIntentChange(s,intent);
    });
  }
  s.drainingStops=false;
  if(s.executionEnabled&&s.reservedBodies.empty()){s.executionEnabled=false;s.residencyPinRevision++;}
}
