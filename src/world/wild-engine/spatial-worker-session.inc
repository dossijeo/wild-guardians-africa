// Host C++ access to the planner. Game code never needs a row width, field
// offset, change sequence, or a borrowed pointer to the spatial registry.
namespace wild::spatial {
WorkerGate::WorkerGate(uint64_t key,int model,double px,double pz,double yaw,double sx,double sz):
    id(key),x(px),z(pz){
  const auto* asset=nativeGateMeshModel(model);
  if(!asset||!id||!(sx>0&&sz>0))throw std::invalid_argument("Invalid gate asset");
  NativeGate gate;
  gate.x=x;gate.z=z;gate.yaw=yaw;gate.sx=sx;gate.sz=sz;
  gate.hx=asset->hx;gate.hz=asset->hz;
  gate.local.assign(asset->policy,asset->policy+2*asset->policyCount);
  prepareGateGeometry(gate);
  trigger=gate.trigger;
  closed=std::move(gate.closed);
  // The full hinge circle is a broad phase only. A worker resting on
  // the other side of a jamb cannot obstruct this quarter turn.
  // Endpoints and the outer tangent intersections enclose each arc,
  // even when the frame has a different scale along each axis.
  constexpr int intervals=6;
  std::vector<std::pair<double,double>> points;
  const auto& hinge=gate.unsupported;
  const double outer=1./std::cos(pi/(4*intervals));
  auto add=[&](const std::vector<double>& polygon,double factor){
    for(size_t i=0;i<polygon.size();i+=2)
      points.emplace_back(hinge.x+(polygon[i]-hinge.x)*factor,hinge.z+(polygon[i+1]-hinge.z)*factor);
  };
  add(closed,1.);
  for(int i=0;i<intervals;++i)add(gateLeaf(gate,(i+.5)/intervals),outer);
  add(gateLeaf(gate,1.),1.);
  swing=gateHull(std::move(points));
}
bool WorkerGate::sweeps(double px,double pz,double radius) const {
  if(std::abs(x-px)>trigger || std::abs(z-pz)>trigger)return false;
  return spatialNativePolygonDistance(swing.data(),int(swing.size()/2),px,pz,px,pz)<=radius+1e-5;
}
void WorkerGate::advance(std::int64_t micros){
  // Read only admitted routes and actual occupants. A held worker keeps the
  // request alive. A dropped or replaced route disappears without a replay.
  struct Demand {WorkerGate& gate;bool approach=false,occupied=false;};
  Demand demand{*this};
  spatialVisitBodiesBox(x-trigger,z-trigger,x+trigger,z+trigger,
    [](uint64_t body,const SpatialBodyView& b,void* context){
      auto& d=*static_cast<Demand*>(context);
      const auto& g=d.gate;
      if(d.approach||!(b.flags&1)||std::hypot(b.x-g.x,b.z-g.z)>g.trigger+1e-6)return;
      if(!d.occupied&&g.sweeps(b.x,b.z,b.r))
        d.occupied=true;
      auto& s=state();
      const auto pos=s.reservedBodies.find(body);
      if(b.kind!=0||pos==s.reservedBodies.end())return;
      const auto& route=s.routeSlots.at(pos->second);
      if(!route.hasExecution)return;
      d.approach=gateRoutePrefixHits(s,route,b.x,b.z,uint32_t(route.executionPose[5]),b.r,g.closed,std::max(4.,g.trigger+1));
    },&demand);
  if(demand.approach)travel=std::min(gateTravelMicros,travel+micros);
  else if(!demand.occupied)travel=std::max<std::int64_t>(0,travel-micros);
}
void WorkerPlan::worker(uint64_t id,uint64_t center,double x,double z,double tieBreak,bool available){
  rows.push_back({1,1,double(id),double(center),x,z,available?1.:0.,0,0,tieBreak});
}
void WorkerPlan::removeWorker(uint64_t id){
  rows.push_back({0,1,double(id)});
}
void WorkerPlan::removeTarget(uint64_t id){
  rows.push_back({0,2,double(id)});
}
void WorkerPlan::removeTask(uint64_t id){
  rows.push_back({0,3,double(id)});
}
void WorkerPlan::crop(uint64_t id,double x,double z,bool active,bool large){
  rows.push_back({1,2,double(id),large?2.:1.,x,z,active?1.:0.});
}
void WorkerPlan::crate(uint64_t id,double x,double z,bool available){
  rows.push_back({1,2,double(id),0,x,z,available?1.:0.,0,0,1});
}
void WorkerPlan::solid(const SolidGoal &goal){
  rows.push_back({1,2,double(goal.id),3,goal.x,goal.z,1,double(goal.depthPercent),goal.yaw,goal.scale});
  rows.push_back({1,4,double(goal.id),3,goal.hp,goal.maxHp,goal.failing?1.:goal.hp==0?2.:0.,double(goal.material),0,0});
}
void WorkerPlan::center(const StructureGoal &goal){
  rows.push_back({1,2,double(goal.id),4,goal.x,goal.z,1,0,goal.yaw,goal.radius});
  rows.push_back({1,4,double(goal.id),4,goal.hp,goal.maxHp,goal.failing?1.:goal.hp==0?2.:0.,0,0,0});
}
void WorkerPlan::repair(uint64_t id,uint64_t center,uint64_t target,double order,double tieBreak){
  rows.push_back({1,3,double(id),double(center),2,0,0,double(target),order,tieBreak});
}
void WorkerPlan::collection(uint64_t id,uint64_t center,uint64_t target,double order,double tieBreak){
  rows.push_back({1,3,double(id),double(center),0,0,0,double(target),order,tieBreak});
}
void WorkerPlan::irrigation(uint64_t id,uint64_t center,uint64_t target,double order,double tieBreak){
  rows.push_back({1,3,double(id),double(center),1,0,0,double(target),order,tieBreak});
}
bool WorkerPlan::apply(){
  static_assert(changeWidth==10);
  for(size_t base=0;base<rows.size();base+=maxChangeBatch){
    const int count=int(std::min<size_t>(maxChangeBatch,rows.size()-base));
    auto out=nav_intent_changes_ptr(count);
    if(!out)return false;
    for(int i=0;i<count;++i){
      const auto& row=rows[base+i];
      out=std::copy(row.begin(),row.end(),out);
    }
    if(nav_intent_apply_changes(nav_intent_last_sequence()+1,count)!=1)return false;
  }
  rows.clear();
  return true;
}
bool WorkerPlan::commit(std::vector<Assignment>& assigned,const std::unordered_map<uint64_t,uint64_t>& owners,
                        const std::vector<WorkerGate>& gates,double radius){
  static_assert(resultWidth==8);
  assigned.clear();
  if(!apply())return false;
  const int count=planTasks(owners,gates,radius);
  if(count<0)return false;
  auto r=nav_intent_results_ptr();
  for(int i=0;i<count;++i,r+=resultWidth)
    if(r[2]==1)assigned.push_back({uint64_t(r[0]),uint64_t(r[1])});
  return nav_intent_commit()==int(assigned.size());
}
void evacuateWorker(uint64_t actor,uint64_t body,double x,double z){
  auto& s=state();
  SpatialBodyView origin;
  if(!spatialReadBody(body,origin)||origin.kind!=0||origin.flags!=1||origin.x!=x||origin.z!=z||
     s.activeIntents.count(actor)||s.reservedBodies.count(body)||s.suspendedBodies.count(body))
    throw std::logic_error("Unconfirmed evacuation origin");
  for(const auto& [other,id]:s.coordinatedFlights)
    if((other==actor)!=(id==body))throw std::logic_error("Conflicting flight owner");
  s.coordinatedFlights[actor]=body;
}
double displaceWorker(uint64_t body,double yaw,double metres,double &x,double &z){
  SpatialBodyView origin;
  if(!spatialReadBody(body,origin)||origin.kind!=0||origin.flags!=1||origin.x!=x||origin.z!=z||
     state().reservedBodies.count(body)||state().suspendedBodies.count(body)||
     !std::isfinite(yaw)||!(metres>0&&metres<=8))throw std::invalid_argument("Invalid impulse origin");
  const auto prior=lazy_selected_context();
  if(spatial_select_nav_profile_index(1)<=0)throw std::logic_error("No walking profile");
  const auto sweep=usesWadingWorkerProof()?spatial_worker_wading_segment_clear:
                   usesInlandWorkerProof()?spatialWorkerFlightSegmentClear:spatial_execution_segment_clear;
  // Prefer a complete impulse, then shorter ones. Every attempt checks the
  // whole segment and the occupied endpoint, including future traffic.
  double moved=0;
  for(double fraction:{1.,.75,.5,.25}){
    for(int angle:{0,1,-1,2,-2,3,-3,4,-4}){
      const double direction=yaw+angle*.39269908169872415;
      const double d=metres*fraction,nx=x+std::sin(direction)*d,nz=z+std::cos(direction)*d;
      if(sweep(x,z,nx,nz,origin.r)!=1||
         spatial_body_segment_clear(double(body),x,z,nx,nz,-1)!=1||
         !spatialIntentBodyCanChange(body,{nx,nz,origin.r,0,1}))continue;
      if(!spatialMoveBodyFromIntent(body,nx,nz))throw std::logic_error("Lost displaced worker");
      x=nx;z=nz;moved=d;break;
    }
    if(moved>0)break;
  }
  spatial_select_nav_profile_index(prior);
  return moved;
}
bool advanceWorkers(double at){
  // The last release automatically closes execution. The engine is the only
  // owner of this transition, including periods with no moving bodies.
  if(state().causalClock) return nav_intent_execution_advance(at)>=0 && nav_intent_clock_commit(1.,0)>=0;
  return nav_intent_route_reservation_count()?nav_intent_execution_advance(at)>=0:nav_intent_set_time(at)==1;
}
// An actor that stops in the middle of a trip can invalidate following
// reservations. Only acknowledge the exact route revoked by this transition.
bool workerRouteInterrupted(std::uint64_t actor,WorkerRoute route){
  const auto& s=state();
  const auto current=s.activeIntents.find(actor);
  if(current==s.activeIntents.end()||current->second.animal||
     (current->second.state!=PlanningState::NeedsPlan&&current->second.state!=PlanningState::WaitingBlocked))return false;
  static_assert(intentChangeWidth==15);
  for(size_t n=s.intentChanges.size();n>=intentChangeWidth;n-=intentChangeWidth){
    const auto* change=s.intentChanges.data()+n-intentChangeWidth;
    if(change[0]==double(actor)&&change[10]==route.session&&change[11]==route.slot&&change[12]==route.generation)
      return change[13]==double(int(IntentEvent::RouteInvalidated));
  }
  return false;
}
bool workerPose(WorkerRoute route,WorkerPose& result){
  if(nav_intent_route_execution(route.session,route.slot,route.generation)!=1)return false;
  const auto p=nav_intent_route_execution_ptr();
  result={p[0],p[1],p[2],p[4],p[9],p[10],p[11],p[14],p[15]==1,p[6]==1,p[16]==0&&p[6]!=1};
  return true;
}
} // namespace wild::spatial
