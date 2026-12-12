// Admission at an intent event. The route stays in its existing slot and each
// gate stores only references/intervals into that slot. No per-tick gate planner.
uint32_t nextGateRouteGeneration(uint32_t generation){const uint32_t next=generation+2;return next?next:1;}
bool gateRouteBindingsCoherent(const IntentState& s,const RouteSlot& route,uint32_t slot){
  if(route.gateReservations.empty())return false;
  for(uint64_t id:route.gateReservations){const auto found=s.gates.find(id);
    if(found==s.gates.end()||!found->second.mesh||found->second.status!=0)return false;
    const auto lease=found->second.crossings.find(route.actor);
    if(lease==found->second.crossings.end()||lease->second.body!=route.reservationBody||
       lease->second.slot!=slot||lease->second.generation!=route.generation||found->second.target!=1)return false;
  }
  return true;
}
// An Idle route can leave a stationary gate on the side where its body
// already stands. Its entire swept disc must clear the fixed mechanism, and
// its endpoint must also be clear of the full motor envelope.
bool gateStationaryEgressClear(const IntentState& s,const NativeGate& gate,double x,double z,
    const std::vector<float>& points,const SpatialBodyView& body){
  if(!gate.mesh||!gate.defined||gate.status!=0||!gate.staticSweepCertified||!gateStaticProofCurrent(s)||
     !gate.crossings.empty()||gateMotionPending(gate,s.effectiveTime)||points.size()<2||
     clearOfGateEnvelope(gate,x,z,body.r)||!clearOfGateEnvelope(gate,points[points.size()-2],points.back(),body.r))return false;
  const double side=gateSide(gate,x,z),direction=side<0?-1:1;
  if(std::abs(side)<=body.r+.001)return false;
  const auto& envelope=gate.unsupported;
  for(size_t i=0;i<points.size();i+=2){
    const double nx=points[i],nz=points[i+1];
    if(direction*gateSide(gate,nx,nz)<=body.r+.001)return false;
    double range[2];
    const int hit=spatialNativeGateCircleRange(x,z,nx,nz,envelope.x,envelope.z,envelope.circleRadius+body.r+.001,range);
    if(hit<0)return false;
    int mask;
    if(hit&&gateMechanismSegment(gate,body,x+(nx-x)*range[0],z+(nz-z)*range[0],
       x+(nx-x)*range[1],z+(nz-z)*range[1],mask)!=1)return false;
    x=nx;z=nz;
  }
  return true;
}
// A route inside the broad envelope may clear both the mounted frame and
// every leaf angle. Prove that before allowing it without a motor reservation.
bool gateRouteClearsMechanism(IntentState& s,const NativeGate& gate,const RouteSlot& route){
  const auto& bounds=gate.unsupported;
  std::array<std::vector<double>,3> fixed;
  for(size_t i=0;i<fixed.size();i++)fixed[i]=gatePartWorld(gate,gate.fullParts[i],false,s.effectiveTime);
  const double speed=gateLeafSpeedBound(gate)*nativeGateMoveSeconds;
  double x=route.originX,z=route.originZ;
  for(size_t i=0;i<route.points.size();i+=2){
    const double nx=route.points[i],nz=route.points[i+1];double range[2];
    const int hit=spatialNativeGateCircleRange(x,z,nx,nz,bounds.x,bounds.z,bounds.circleRadius+route.radius+.001,range);
    if(hit<0)return false;
    if(hit){
      const double scale=std::max({std::abs(gate.x),std::abs(gate.z),std::abs(x),std::abs(z),std::abs(nx),std::abs(nz)}),
        radius=route.radius+gateStaticError(gate,scale);
      for(const auto& part:fixed)if(!part.empty()&&
        spatialNativePolygonDistance(part.data(),int(part.size()/2),x,z,nx,nz)<=radius)return false;
      s.gateSweepPairs++;
      const auto clearance=gateSweepIntervals({},0,1,speed,[&](double opening){
        const auto leaf=gatePartWorld(gate,gate.physicalLeaf,true,s.effectiveTime,opening);
        s.gateSweepEvaluations++;
        return spatialNativePolygonDistance(leaf.data(),int(leaf.size()/2),x,z,nx,nz)-radius;
      });
      if(!clearance.clear)return false;
    }
    x=nx;z=nz;
  }
  return true;
}
int compileGateCrossings(IntentState& s,RouteSlot& candidate,std::map<uint64_t,NativeGate>& proposed,
    std::vector<GateCrossingBoundary>& boundaries,bool requireGate=true,const SpatialBodyView* idleEgress=nullptr){
  for(const auto& [id,gate]:proposed){
    if(gate.status==2)continue;
    bool relevant=false;double x=candidate.originX,z=candidate.originZ,before=0,last=0;
    for(size_t i=0;i<candidate.points.size();i+=2){
      const double nx=candidate.points[i],nz=candidate.points[i+1],span=candidate.distances[i/2]-before;double range[2];
      const auto& b=gate.unsupported;
      const int hit=spatialNativeGateCircleRange(x,z,nx,nz,b.x,b.z,b.circleRadius+candidate.radius+.001,range);
      if(hit<0)return -2;
      if(hit){relevant=true;last=std::max(last,before+span*range[1]);}
      before=candidate.distances[i/2];x=nx;z=nz;
    }
    if(!relevant)continue;
    if(!gate.mesh||!gate.defined||gate.status!=0||!gate.staticSweepCertified||gate.crossings.size()>=4096)return -2;
    // The acquired route still participates in gateSweepBodies if a later
    // motor proposal tries to change this gate while the worker is leaving.
    if(idleEgress&&gateStationaryEgressClear(s,gate,candidate.originX,candidate.originZ,candidate.points,*idleEgress))continue;
    std::vector<GateRouteRange> nearby,closed,swing;
    if(gateRouteRanges(s,gate,candidate,nearby,closed,swing)!=1)return -2;
    const double ahead=std::max(4.0,gate.trigger+1),crossing=gateFirstActivation(s,candidate,nearby,closed,gate.closed,ahead),
      swept=gateFirstActivation(s,candidate,nearby,swing,gate.swing,ahead);
    if(crossing<0&&swept<0){
      if(gateRouteClearsMechanism(s,gate,candidate))continue;
      return -2;
    }
    const double distance=crossing<0?swept:swept<0?crossing:std::min(crossing,swept);
    last=std::max(last,distance);
    boundaries.push_back({id,distance,last});
  }
  if(requireGate&&boundaries.empty()||boundaries.size()>4096)return -2;
  std::sort(boundaries.begin(),boundaries.end(),[](const auto& a,const auto& b){
    return a.distance!=b.distance?a.distance<b.distance:a.gate<b.gate;
  });
  for(const auto& boundary:boundaries){auto& gate=proposed.at(boundary.gate);
    // Existing opening promises are immutable. Keep an already-authorized close
    // until activation ETA, then reverse continuously at its predicted pose.
    if(gate.crossings.empty()&&gate.target!=1){
      const double activation=!candidate.holds.empty()&&candidate.holds.back().distance==boundary.distance?
        candidate.holds.back().from:routeTimeAtDistance(candidate,boundary.distance);
      const double at=std::max(s.effectiveTime,activation),opening=gateOpening(gate,at),current=gateOpening(gate,s.effectiveTime);
      gate.precedingMotor=at>s.effectiveTime&&current!=gate.target;
      gate.precedingFrom=gate.from;gate.precedingTarget=gate.target;gate.precedingAt=gate.at;
      gate.from=opening;gate.target=1;gate.at=at;
    }
    if(gate.target!=1)return -2;
    if(appendRouteGateHold(candidate,boundary.gate,boundary.distance,gateMotionEnd(gate))<0)return -2;
    gate.requested=true;candidate.gateReservations.push_back(boundary.gate);
  }
  return routeTimingRepresentable(candidate);
}
int gateCrossingFixedClear(const NativeGate& gate,const RouteSlot& route,const SpatialBodyView& physical){
  // Restrict the terrain/body-height query to this gate's native dependency
  // region; distant route edges need not fit a gate-sized terrain query.
  const auto& b=gate.unsupported;double x=route.originX,z=route.originZ;
  for(size_t i=0;i<route.points.size();i+=2){const double nx=route.points[i],nz=route.points[i+1];double range[2];
    const int hit=spatialNativeGateCircleRange(x,z,nx,nz,b.x,b.z,b.circleRadius+route.radius+.001,range);
    if(hit<0)return -2;
    if(hit){int mask;const int clear=gateMechanismSegment(gate,physical,x+(nx-x)*range[0],z+(nz-z)*range[0],
        x+(nx-x)*range[1],z+(nz-z)*range[1],mask,7);
      if(clear!=1)return clear;
    }
    x=nx;z=nz;
  }
  return 1;
}
int proveGateRouteAdmission(IntentState& s,const ActiveIntent& intent,RouteSlot& candidate,
    uint64_t bodyId,const SpatialBodyView& body,std::map<uint64_t,NativeGate>& proposed,
    std::vector<GateCrossingBoundary>& boundaries,bool requireGate=true,const NativeTaskActionBinding* transferFrom=nullptr,const NativeTaskSettlementBinding* stationaryFrom=nullptr,const NativeHomeResourceRequest* homeRequestFrom=nullptr,const NativeInitialIdleBodyBinding* initialIdleBodyFrom=nullptr,const NativeIdleCycleBinding* idleCycleFrom=nullptr,const NativeWorkerPoseResourceRequest* heldIdlePoseFrom=nullptr,const NativeFarmArrivalRouteBinding* heldFarmFrom=nullptr,bool idleEgress=false){
  int result=compileGateCrossings(s,candidate,proposed,boundaries,requireGate,idleEgress?&body:nullptr);
  if(result==1)for(uint64_t id:candidate.gateReservations){
    result=gateCrossingFixedClear(proposed.at(id),candidate,body);if(result!=1)break;
    if(!gateSweepBodies(s,proposed.at(id),&candidate,bodyId)){result=0;break;}
  }
  recordTimingResult(s,result);if(result!=1)return -7;
  s.reservationChecks++;
  if(!reserveRouteClear(s,intent,candidate,bodyId,body,!requireGate,transferFrom,stationaryFrom,homeRequestFrom,initialIdleBodyFrom,idleCycleFrom,heldIdlePoseFrom,heldFarmFrom))return 0;
  const int objects=gateSweepStaticObjects(s,proposed,true);return objects==1?1:objects;
}
void publishGateRouteAdmission(IntentState& s,ActiveIntent& intent,uint32_t slot,RouteSlot& candidate,
    uint64_t bodyId,std::map<uint64_t,NativeGate>& proposed,const std::vector<GateCrossingBoundary>& boundaries){
  auto& old=s.routeSlots[slot];
  candidate.active=true;candidate.generation=nextGateRouteGeneration(old.generation);
  candidate.gateCandidate=false;candidate.gateAdmitted=!boundaries.empty();candidate.resumable=true;
  candidate.reserved=true;candidate.reservationBody=bodyId;
  std::vector<uint64_t> predecessorGates;
  if(intent.slot<s.routeSlots.size()){
    const auto& predecessor=s.routeSlots[intent.slot];
    if(predecessor.active&&predecessor.generation==intent.generation)predecessorGates=predecessor.gateReservations;
  }
  releaseRoute(s,intent,false,&candidate.gateReservations);
  // The staged motors predate retirement of the previous route. Keep its
  // release for gates the successor does not reserve, including any freeze.
  for(uint64_t id:predecessorGates){
    if(std::find(candidate.gateReservations.begin(),candidate.gateReservations.end(),id)!=candidate.gateReservations.end())continue;
    if(const auto live=s.gates.find(id);live!=s.gates.end())proposed.at(id)=live->second;
  }
  for(const auto& boundary:boundaries){auto& gate=proposed.at(boundary.gate);
    gate.bodySweepCertified=gate.staticSweepCertified=true;
    gate.crossings=s.gates.at(boundary.gate).crossings;
    gate.crossings.emplace(candidate.actor,GateCrossingReservation{bodyId,slot,candidate.generation,
      routeTimeAtDistance(candidate,boundary.distance),routeTimeAtDistance(candidate,boundary.last)});
  }
  old=std::move(candidate);
  s.reservedBodies.emplace(bodyId,slot);s.residencyPinRevision++;
  intent.slot=slot;intent.generation=old.generation;intent.state=PlanningState::RouteActive;
  intent.routeStartX=float(old.originX);intent.routeStartZ=float(old.originZ);intent.routeCursor=0;
  intent.timingMode=2;intent.timingRadius=old.radius;intent.motionFlags=old.motionFlags;intent.runBudget=old.runBudget;
  cancelGateMotionProposal(s);publishGateMotion(s,proposed);
  if(s.executionEnabled){s.executionEvaluations++;projectExecutedPose(s,old,sampleRouteTiming(old,s.effectiveTime));}
  emitIntentChange(s,intent);
}
bool gateCrossingReleaseStopsOthers(const NativeGate& gate,const RouteSlot& route,double now){
  const auto lease=gate.crossings.find(route.actor);
  return lease!=gate.crossings.end()&&lease->second.generation==route.generation&&
    (gateOpening(gate,now)!=gate.target||gateMotionPending(gate,now));
}
// Terminal17/19 carry no projected motor changes. Use the very same predicate
// as release, at both preparation and commit, including a future pending motor.
bool gateCrossingReleaseRetainsMotors(const IntentState& s,const RouteSlot& route){
  for(uint64_t id:route.gateReservations){const auto found=s.gates.find(id);
    if(found==s.gates.end()||gateCrossingReleaseStopsOthers(found->second,route,s.effectiveTime))return false;
  }
  return true;
}
void releaseGateCrossings(IntentState& s,const RouteSlot& route,bool keepGateMotor,const std::vector<uint64_t>* retainedMotors){
  if(route.gateReservations.empty())return;
  cancelGateMotionProposal(s);
  for(uint64_t id:route.gateReservations){const auto found=s.gates.find(id);if(found==s.gates.end())continue;
    auto& gate=found->second;const auto lease=gate.crossings.find(route.actor);
    if(lease==gate.crossings.end()||lease->second.generation!=route.generation)continue;
    const bool retained=retainedMotors&&std::find(retainedMotors->begin(),retainedMotors->end(),id)!=retainedMotors->end();
    const bool freeze=!keepGateMotor&&!retained&&gateCrossingReleaseStopsOthers(gate,route,s.effectiveTime);
    gate.crossings.erase(lease);
    const double current=gateOpening(gate,s.effectiveTime);
    // A stopped body must not inherit the motor proof for its former moving
    // trajectory. Freezing is a subset of the certified motion and cannot sweep
    // over it. Revoke other promises affected by this clock change iteratively.
    if(freeze){
      gate.from=gate.target=current;gate.at=s.effectiveTime;gate.precedingMotor=false;
      for(const auto& [actor,crossing]:gate.crossings)s.stoppedGateRouteActors.insert(actor);
    }
  }
  s.residencyPinRevision++;
}
