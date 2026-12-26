struct GateSweepAnswer {bool clear=true;int reason=0;double from=0,to=0;};
// Construction and read-only route queries use the fixed obstacle at the
// requested endpoint. Runtime passage is admitted by gate holds and occupancy.
GateSweepAnswer gateSweepPair(IntentState& s,const NativeGate& gate,const ReservationPath& path,double radius,double begin,double end){
  s.gateSweepPairs++;
  if(!std::isfinite(radius)||radius<0)return {false,2,begin,end};
  const auto leaf=gateCollisionLeaf(gate,end);
  const auto initial=reservationPosition(path,begin);double x=initial.first,z=initial.second;
  auto segment=[&](double nx,double nz){
    s.gateSweepEvaluations++;
    const bool clear=spatialNativePolygonDistance(leaf.data(),int(leaf.size()/2),x,z,nx,nz)>radius+1e-7;
    x=nx;z=nz;return clear;
  };
  if(!segment(x,z))return {false,1,begin,end};
  if(path.route){
    const auto& route=*path.route;
    for(size_t i=0;i<route.distances.size();i++){
      const double at=routeTimeAtDistance(route,route.distances[i]);
      if(at<=begin)continue;
      if(at>end)break;
      if(!segment(route.points[2*i],route.points[2*i+1]))return {false,1,begin,end};
    }
    const auto to=reservationPosition(path,end);
    if(!segment(to.first,to.second))return {false,1,begin,end};
  }
  return {};
}
bool gateSweepBodies(IntentState& s,const NativeGate& proposal,const RouteSlot* replacement=nullptr,uint64_t replacementBody=0,const std::set<uint64_t>* inspectedStops=nullptr){
  std::set<uint64_t> bodies;
  if(replacement)bodies.insert(replacementBody);
  const auto& bounds=proposal.unsupported;
  spatialVisitBodiesBox(bounds.minX,bounds.minZ,bounds.maxX,bounds.maxZ,
    [](uint64_t id,const SpatialBodyView& body,void* opaque){if(body.flags&1)static_cast<std::set<uint64_t>*>(opaque)->insert(id);},&bodies);
  for(uint64_t actor:reservationBoxCandidates(s,bounds.minX,bounds.minZ,bounds.maxX,bounds.maxZ)){
    const auto found=s.activeIntents.find(actor);if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive)continue;
    const auto& route=s.routeSlots[found->second.slot];if(route.reserved)bodies.insert(route.reservationBody);
  }
  for(uint64_t id:bodies){SpatialBodyView body;if(!spatialReadBody(id,body)||!(body.flags&1))continue;
    ReservationPath path{nullptr,body.x,body.z};const auto found=s.reservedBodies.find(id);
    if(found!=s.reservedBodies.end())path.route=&s.routeSlots[found->second];
    if(replacement&&id==replacementBody)path.route=replacement;
    // Read-only construction impact inspection: the exact native stop set is
    // tested at its current physical pose. Every other reservation retains its
    // full trajectory. Actual admission never supplies this inspection set.
    if(path.route&&inspectedStops&&inspectedStops->count(path.route->actor))path.route=nullptr;
    if(!path.route&&(std::abs(body.x-bounds.x)>bounds.circleRadius+body.r+1e-6||
       std::abs(body.z-bounds.z)>bounds.circleRadius+body.r+1e-6))continue;
    const double finish=std::max({s.effectiveTime,gateMotionEnd(proposal),
      path.route?routeTimeAtDistance(*path.route,path.route->distances.back()):s.effectiveTime});
    const auto answer=gateSweepPair(s,proposal,path,body.r,s.effectiveTime,finish);
    if(!answer.clear){s.gateSweepResult={double(proposal.id),double(id),answer.from,answer.to,double(answer.reason),0};return false;}
  }
  return true;
}
bool gateMotionBodyCanChange(IntentState& s,const SpatialBodyView& body){
  if(!(body.flags&1))return true;
  for(const auto& [id,gate]:s.gates){
    if(!gate.bodySweepCertified)continue;
    const auto& b=gate.unsupported;
    if(std::abs(body.x-b.x)>b.circleRadius+body.r+1e-6||std::abs(body.z-b.z)>b.circleRadius+body.r+1e-6)continue;
    // Only the aperture has gameplay collision. The motor angle is visual.
    if(gateOpening(gate,s.effectiveTime)!=1&&
       spatialNativePolygonDistance(gate.closed.data(),int(gate.closed.size()/2),body.x,body.z,body.x,body.z)<=body.r)return false;
  }
  return true;
}
