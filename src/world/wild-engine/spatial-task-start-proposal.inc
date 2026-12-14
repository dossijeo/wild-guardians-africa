// First assignment from a genuine task resource request. Uses the SAME timing,
// gate, body and reservation proof as other native motion, without publishing it.
static bool taskStartBodyCurrent(IntentState& s,const PendingNativeMotionDraft& draft){
  const auto route=pendingTaskRoute(s.session,draft.slot,draft.generation,draft.header[21]);
  if(!route||route->actor!=draft.route.actor)return false;
  const auto& intent=s.activeIntents.at(route->actor);const auto worker=s.workers.find(route->actor);SpatialBodyView body;
  return double(intent.task)==draft.taskIdentity[0]&&double(intent.target)==draft.taskIdentity[1]&&
    worker!=s.workers.end()&&gateBody(worker->second,body)&&worker->second.body==draft.body&&
    (body.flags&1)&&!(body.flags&2)&&!(draft.route.motionFlags&32)&&body.r==draft.route.radius&&
    body.x==draft.route.originX&&body.z==draft.route.originZ&&worker->second.x==body.x&&worker->second.z==body.z&&
    !s.reservedBodies.count(draft.body)&&!s.suspendedBodies.count(draft.body)&&intent.settlementBinding==draft.stationarySource&&(!draft.stationarySource||nativeSettlementBodyCurrent(s,intent))&&
    intent.initialIdleBodyBinding==draft.initialIdleBodySource&&(!draft.initialIdleBodySource||nativeInitialIdleBodyCurrent(s,intent))&&
    intent.idleCycle==draft.idleCycleSource&&(!draft.idleCycleSource||nativeIdleCycleBodyCurrent(s,intent))&&
    intent.heldIdleTaskSource==draft.heldIdleTaskSource&&(!draft.heldIdleTaskSource||nativeHeldIdleTaskBodyCurrent(s,intent));
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_version(){return 1;}
static bool readStationaryWorkerBlocker(const IntentState& s,uint64_t blockerId,
    const SpatialBodyView& worker,SpatialBodyView& blocker){
  return blockerId&&!s.reservedBodies.count(blockerId)&&!s.suspendedBodies.count(blockerId)&&
    spatialReadBody(blockerId,blocker)&&blocker.kind==0&&reservationParticipates(worker,blocker);
}
static bool workerEndpointOverlaps(const RouteSlot& route,double radius,const SpatialBodyView& blocker){
  return !route.points.empty()&&
    std::hypot(route.points[route.points.size()-2]-blocker.x,route.points.back()-blocker.z)<=radius+blocker.r;
}
extern "C++" {
template<class Proof>
static bool detourStationaryWorker(PendingNativeMotionDraft& draft,const SpatialBodyView& body,
    const SpatialBodyView& blocker,int profile,double conflict,Proof prove){
  const auto& original=draft.route.points;
  if(original.empty())return false;
  const int previous=lazy_selected_context();
  const double radius=body.r;
  // Rejoin the current route just beyond the stationary disc. Keep the
  // destination and gate sequence, and certify the whole new timetable.
  const auto& distances=draft.route.distances;
  const double hit=sampleRouteTiming(draft.route,conflict)[2],reach=2*(radius+blocker.r);
  const size_t first=std::upper_bound(distances.begin(),distances.end(),hit-reach)-distances.begin(),
    join=std::lower_bound(distances.begin(),distances.end(),hit+reach)-distances.begin();
  const double x=first?original[first*2-2]:body.x,z=first?original[first*2-1]:body.z;
  for(size_t i=join;i<distances.size()&&i-join<4;i++){
    const double goalX=original[i*2],goalZ=original[i*2+1];
    if(std::hypot(goalX-x,goalZ-z)>8)break;
    if(previous!=profile)spatial_select_nav_profile_index(profile);
    const int count=spatialBodyDetourFrom(draft.body,x,z,goalX,goalZ,-1);
    if(previous!=profile)spatial_select_nav_profile_index(previous);
    if(count<=0||first+size_t(count)+distances.size()-i-1>4096)continue;
    const auto* points=spatial_bodies_result_ptr();
    RouteSlot candidate;candidate.points.assign(original.begin(),original.begin()+first*2);
    candidate.points.insert(candidate.points.end(),points,points+size_t(count)*2);
    candidate.points.insert(candidate.points.end(),original.begin()+i*2+2,original.end());
    std::map<uint64_t,NativeGate> gates;std::vector<GateCrossingBoundary> boundaries;uint32_t topology;
    if(prove(candidate,gates,boundaries,topology)!=1||candidate.gateReservations!=draft.route.gateReservations)continue;
    draft.route=std::move(candidate);draft.gates=std::move(gates);draft.boundaries=std::move(boundaries);draft.topology=topology;
    return true;
  }
  return false;
}
}
// Only a previously witnessed endpoint conflict can put this request to sleep.
// A reservation on the blocker wakes proof immediately, before it moves.
EMSCRIPTEN_KEEPALIVE int nav_task_start_endpoint_waiting(double actor,double bodyId){
  const auto& s=state();
  if(!integer(actor)||!integer(bodyId))return 0;
  const auto intent=s.activeIntents.find(uint64_t(actor));
  if(intent==s.activeIntents.end())return 0;
  const auto route=currentTaskResourceRoute(s,intent->second);
  if(!route||!route->taskEndpointBlocker||route->taskEndpointBlocker==uint64_t(bodyId))return 0;
  const auto worker=s.workers.find(uint64_t(actor));SpatialBodyView body,blocker;
  return worker!=s.workers.end()&&worker->second.body==uint64_t(bodyId)&&gateBody(worker->second,body)&&
    body.x==route->originX&&body.z==route->originZ&&
    readStationaryWorkerBlocker(s,route->taskEndpointBlocker,body,blocker)&&workerEndpointOverlaps(*route,body.r,blocker);
}
static int stageNativeTaskStartProposal(double session,double slot,double generation,double requestSequence,
    double bodyId,double radius,int flags,double runBudget,const std::array<double,3>& phaseSeed){
  auto& s=state();if(s.barrierProposal.pending||s.worldMutationPreview)return -4;
  for(double phase:phaseSeed)if(!std::isfinite(phase)||phase<0)return -1;
  if(!integer(bodyId))return -1;
  const auto source=pendingTaskRoute(session,slot,generation,requestSequence);if(!source)return -1;
  if(!gateStaticProofCurrent(s)||s.executionEnabled&&s.executionWorldStamp!=executionWorldStamp())return -2;
  const auto& intent=s.activeIntents.at(source->actor);const auto worker=s.workers.find(source->actor);SpatialBodyView body;
  if(worker==s.workers.end()||!gateBody(worker->second,body)||worker->second.body!=uint64_t(bodyId)||
     !(body.flags&1)||(body.flags&2)||(flags&32)||body.r!=radius||body.x!=source->originX||body.z!=source->originZ||
     worker->second.x!=body.x||worker->second.z!=body.z||
     s.reservedBodies.count(uint64_t(bodyId))||s.suspendedBodies.count(uint64_t(bodyId)))return -3;
  if(intent.settlementBinding){const auto& h=intent.settlementBinding->actual.header;if(!nativeSettlementBodyCurrent(s,intent)||phaseSeed!=std::array<double,3>{h[13],h[14],h[15]})return -3;}
  if(intent.initialIdleBodyBinding){const auto& r=*intent.initialIdleBodyBinding->source;if(!nativeInitialIdleBodyCurrent(s,intent)||phaseSeed!=std::array<double,3>{r.runPhase,r.walkPhase,r.carryPhase}||runBudget!=r.runRemaining)return -3;}
  if(intent.idleCycle){const auto& q=intent.idleCycle->binding->source;if(!nativeIdleCycleBodyCurrent(s,intent)||phaseSeed!=std::array<double,3>{q.runPhase,q.walkPhase,q.carryPhase}||runBudget!=q.runRemaining)return -3;}
  if(intent.heldIdleTaskSource){const auto& q=*intent.heldIdleTaskSource;if(!nativeHeldIdleTaskBodyCurrent(s,intent)||phaseSeed!=std::array<double,3>{q.runPhase,q.walkPhase,q.carryPhase}||runBudget!=q.runRemaining)return -3;}
  if(intent.restoredWaitingTaskMotion){const auto& q=*intent.restoredWaitingTaskMotion;if(phaseSeed!=std::array<double,3>{q[1],q[2],q[3]}||runBudget!=q[4])return -3;}
  PendingNativeMotionDraft draft;draft.slot=uint32_t(slot);draft.generation=uint32_t(generation);draft.body=uint64_t(bodyId);
  auto& pending=s.routeSlots[draft.slot];
  auto& endpointBlocker=pending.taskEndpointBlocker;
  endpointBlocker=0;
  pending.taskGateWait.reset();
  const auto markEgress=[&](uint64_t id,uint64_t blockerId,const SpatialBodyView& blocker){
    const auto found=s.gates.find(id);
    if(found==s.gates.end()||source->points.size()<2)return false;
    const auto& gate=found->second;
    const double from=gateSide(gate,body.x,body.z);
    if(!gate.mesh||gate.status!=0||!gate.crossings.empty()||gateMotionPending(gate,s.effectiveTime)||
       from*gateSide(gate,source->points[source->points.size()-2],source->points.back())>=0||
       from*gateSide(gate,blocker.x,blocker.z)>=0||clearOfGateEnvelope(gate,blocker.x,blocker.z,blocker.r))return false;
    pending.taskGateWait=TaskGateWait{blockerId,id,gate.mechanism,blocker.x,blocker.z,gateOpening(gate,s.effectiveTime)};
    return true;
  };
  draft.taskIdentity={double(intent.task),double(intent.target)};draft.taskPhaseSeed=phaseSeed;draft.stationarySource=intent.settlementBinding;draft.initialIdleBodySource=intent.initialIdleBodyBinding;draft.idleCycleSource=intent.idleCycle;draft.heldIdleTaskSource=intent.heldIdleTaskSource;draft.route.points=source->points;
  const int previous=lazy_selected_context();
  const auto selectProfile=[&](int profile){if(lazy_selected_context()!=profile)spatial_select_nav_profile_index(profile);};
  const bool savannaWorker=usesInlandWorkerProof();
  const auto prove=[&](RouteSlot& route,std::map<uint64_t,NativeGate>& gates,
      std::vector<GateCrossingBoundary>& boundaries,uint32_t& topology){
    s.gateSweepResult.fill(0);
    selectProfile(intent.profile);
    const int timing=prepareRouteTiming(route,source->actor,body.x,body.z,s.effectiveTime,radius,2,flags,runBudget,true,false,savannaWorker);
    topology=lazy_route_revision();selectProfile(previous);
    recordTimingResult(s,timing);if(timing!=1)return -7;
    for(size_t i=0;i<phaseSeed.size();i++)route.motionOffset[i+2]=phaseSeed[i];
    if(intent.restoredWaitingTaskMotion){
      route.originYaw=(*intent.restoredWaitingTaskMotion)[0];
      route.preserveOriginYaw=true;
    }
    s.reservationResult.fill(0);gates=s.gates;
    return proveGateRouteAdmission(s,intent,route,draft.body,body,gates,boundaries,false,nullptr,draft.stationarySource.get(),nullptr,draft.initialIdleBodySource.get(),draft.idleCycleSource?draft.idleCycleSource->binding.get():nullptr,draft.heldIdleTaskSource.get());
  };
  int result=prove(draft.route,draft.gates,draft.boundaries,draft.topology);
  const auto initialSweep=s.gateSweepResult;
  if(result==-7&&initialSweep[0]&&initialSweep[4]==1&&initialSweep[1]!=bodyId){
    const auto blockerId=uint64_t(initialSweep[1]);SpatialBodyView blocker;
    if(readStationaryWorkerBlocker(s,blockerId,body,blocker))markEgress(uint64_t(initialSweep[0]),blockerId,blocker);
  }
  if(result==0&&s.reservationResult[0]==1){
    const auto witness=s.reservationResult;
    const auto staticWitness=s.gateStaticResult;
    const int rejection=s.timingRejection;
    const auto blockerId=uint64_t(witness[1]);
    SpatialBodyView blocker;
    const bool stationary=readStationaryWorkerBlocker(s,blockerId,body,blocker);
    if(stationary&&workerEndpointOverlaps(draft.route,radius,blocker))endpointBlocker=blockerId;
    if(stationary&&!endpointBlocker&&detourStationaryWorker(draft,body,blocker,intent.profile,witness[3],prove))result=1;
    s.gateStaticResult=staticWitness;
    if(result!=1){
      s.reservationResult=witness;s.gateSweepResult=initialSweep;s.timingRejection=rejection;
      if(stationary)for(uint64_t id:draft.route.gateReservations)if(markEgress(id,blockerId,blocker))break;
    }
  }
  // A provisional route has no actor lease on one particular side of the
  // target. Try its other legal work sites before waiting for a peer to
  // move. Every candidate must independently pass the full physical proof.
  if((result==0&&s.reservationResult[0]==1)||(result==-7&&s.timingRejection==1)){
    const auto task=s.tasks.find(intent.task);
    const auto target=s.targets.find(intent.target);
    if(task!=s.tasks.end()&&target!=s.targets.end()&&task->second.assigned==intent.actor&&
       target->second.active&&task->second.target==intent.target){
      const auto sites=servicePoints(worker->second,target->second,task->second.kind);
      const auto witness=s.reservationResult;
      const auto staticWitness=s.gateStaticResult;
      const int rejection=s.timingRejection;
      for(int i=0;i<sites.count;i++){
        const auto& site=sites.values[size_t(i)];
        const float x=float(site.x),z=float(site.z);
        if(source->points.size()>=2&&source->points[source->points.size()-2]==x&&source->points.back()==z)continue;
        selectProfile(intent.profile);
        const int count=spatial_world_route_cached(float(body.x),float(body.z),x,z);
        RouteSlot candidate;
        if(count>0&&count<=4096){
          const auto* path=spatial_world_route_ptr();
          candidate.points.assign(path,path+count*2);
        }
        selectProfile(previous);
        if(candidate.points.empty())continue;
        std::map<uint64_t,NativeGate> gates;std::vector<GateCrossingBoundary> boundaries;uint32_t topology;
        if(prove(candidate,gates,boundaries,topology)!=1||candidate.gateReservations!=draft.route.gateReservations)continue;
        draft.route=std::move(candidate);draft.gates=std::move(gates);draft.boundaries=std::move(boundaries);draft.topology=topology;
        endpointBlocker=0;pending.taskGateWait.reset();result=1;break;
      }
      if(result!=1){
        s.reservationResult=witness;s.gateStaticResult=staticWitness;s.gateSweepResult=initialSweep;s.timingRejection=rejection;
      }
    }
  }
  if(result!=1)return result;
  const int staged=stageWorldMutationBoundary(nullptr,0);if(staged!=1)return staged;
  auto& p=s.barrierProposal;p.kind=14;captureNativeMotionRows(draft);const auto& route=draft.route;
  draft.header={1,double(route.actor),double(draft.body),double(draft.generation),double(nextGateRouteGeneration(draft.generation)),double(route.profile),double(route.motionFlags),route.radius,
    route.originX,route.originZ,route.startTime,routeTimeAtDistance(route,route.distances.back()),route.distances.back(),route.speed,route.runDistance,route.runSpeed,route.runBudget,double(route.timingMode),
    double(route.points.size()/2),double(draft.rows.size()/16),double(draft.slot),double(intent.resourceRequestSequence),intent.resourceRequestedAt,double(p.intents)};
  p.start=std::move(draft);return 1;
}
// Preserve the original raw ABI; callers with existing worker state use phases.
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_stage(double session,double slot,double generation,double requestSequence,
    double bodyId,double radius,int flags,double runBudget){
  return stageNativeTaskStartProposal(session,slot,generation,requestSequence,bodyId,radius,flags,runBudget,{});
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_phase_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_stage_with_phases(double session,double slot,double generation,double requestSequence,
    double bodyId,double radius,int flags,double runBudget,double runPhase,double walkPhase,double carryPhase){
  return stageNativeTaskStartProposal(session,slot,generation,requestSequence,bodyId,radius,flags,runBudget,{runPhase,walkPhase,carryPhase});
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_snapshot(double session,double ticket){
  const auto& p=state().barrierProposal;if(!p.start||p.kind!=14)return -1;
  return takeWorldMutationBoundary(session,ticket,double(p.intents),p.at,double(p.clock),14);
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_start_proposal_header_ptr(){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==14&&p.start?p.start->header.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_start_proposal_task_ptr(){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==14&&p.start?p.start->taskIdentity.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_points(double session,double ticket){
  const int valid=nav_task_start_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.start->route.points.size()/2):valid;
}
EMSCRIPTEN_KEEPALIVE const float* nav_task_start_proposal_points_ptr(){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==14&&p.start?p.start->route.points.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_rows(double session,double ticket){
  const int valid=nav_task_start_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.start->rows.size()/16):valid;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_start_proposal_rows_ptr(){
  const auto& p=state().barrierProposal;return p.pending&&p.kind==14&&p.start?p.start->rows.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_gates(double session,double ticket){
  const int valid=nav_task_start_proposal_snapshot(session,ticket);if(valid!=1)return valid;
  auto& s=state();s.gateResult.clear();for(uint64_t id:s.barrierProposal.start->route.gateReservations)s.gateResult.push_back(double(id));return int(s.gateResult.size());
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_gate(double session,double ticket,double gateId){
  const int valid=nav_task_start_proposal_snapshot(session,ticket);if(valid!=1)return valid;
  auto& s=state();s.gateResult.clear();if(!integer(gateId))return -1;const auto& draft=*s.barrierProposal.start;const uint64_t id=uint64_t(gateId);
  if(std::find(draft.route.gateReservations.begin(),draft.route.gateReservations.end(),id)==draft.route.gateReservations.end())return -1;
  const auto found=draft.gates.find(id);if(found==draft.gates.end()||!found->second.mesh)return -2;
  return captureNativeGateRouteCurve(s,draft.route,found->second);
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_cancel(double session,double ticket){
  const auto& p=state().barrierProposal;if(p.kind!=14||!p.start)return 0;return nav_intent_barrier_proposal_cancel(session,ticket);
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_commit(double session,double ticket,double sequence,double time,double clockSequence){
  auto& s=state();if(!s.barrierProposal.start)return -1;
  const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,14);if(valid!=1)return valid;
  // Worker/body binding can change without a physical mutation counter. Check
  // that exact source again before making the unpublished candidate executable.
  if(!taskStartBodyCurrent(s,*s.barrierProposal.start)){clearWorldMutationProposal(s.barrierProposal);return -2;}
  auto draft=std::move(*s.barrierProposal.start);clearWorldMutationProposal(s.barrierProposal);
  auto& intent=s.activeIntents.at(draft.route.actor);intent.topology=draft.topology;
  publishGateRouteAdmission(s,intent,draft.slot,draft.route,draft.body,draft.gates,draft.boundaries);
  intent.restoredWaitingTaskMotion.reset();
  nav_intent_route_timing(session,double(draft.slot),double(s.routeSlots[draft.slot].generation));return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_revalidate(double session,double ticket){
  auto& s=state();auto& p=s.barrierProposal;
  if(!p.pending||p.kind!=14||!p.start||session!=double(p.session)||ticket!=double(p.ticket))return -1;
  auto old=std::move(*p.start);clearWorldMutationProposal(p);
  const int result=stageNativeTaskStartProposal(session,old.slot,old.generation,old.header[21],double(old.body),old.route.radius,old.route.motionFlags,old.route.runBudget,old.taskPhaseSeed);
  if(result!=1)return result;
  auto& next=*s.barrierProposal.start;
  if(old.stationarySource!=next.stationarySource||old.initialIdleBodySource!=next.initialIdleBodySource||old.idleCycleSource!=next.idleCycleSource||old.heldIdleTaskSource!=next.heldIdleTaskSource||
     old.route.preserveOriginYaw!=next.route.preserveOriginYaw||old.route.originYaw!=next.route.originYaw){clearWorldMutationProposal(s.barrierProposal);return -2;}
  next.previousStart=NativeTaskStartOrigin{old.header,old.taskIdentity,uint64_t(ticket)};
  next.timeTranslation={2,ticket,double(s.barrierProposal.ticket),old.header[10],old.header[11],next.header[10],next.header[11],
    sameNativeMotionDraft(old,next)?1.:0.,sameNativeMotionGates(s,old,next)?1.:0.,
    sameNativeMotionDraft(old,next,true)?1.:0.,sameNativeMotionGates(s,old,next,true)?1.:0.};
  return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_start_proposal_time_translation_ptr(double session,double ticket){
  const auto& p=state().barrierProposal;
  return p.pending&&p.kind==14&&p.start&&session==double(p.session)&&ticket==double(p.ticket)&&p.start->timeTranslation[0]==2?p.start->timeTranslation.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_binding_version(){return 1;}
// Bind only a CURRENT native draft or the exact previous draft whose resource
// projection was proved compatible. The embedding supplies its retained ticket.
EMSCRIPTEN_KEEPALIVE int nav_task_start_proposal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){
  auto& s=state();const auto& p=s.barrierProposal;
  if(!p.pending||p.kind!=14||!p.start||!integer(preparedTicket))return -1;
  const auto& draft=*p.start;auto binding=std::make_shared<NativeTaskStartBinding>();
  binding->actual={draft.header,draft.taskIdentity,p.ticket};
  if(preparedTicket==double(p.ticket))binding->prepared=binding->actual;
  else if(draft.previousStart&&preparedTicket==double(draft.previousStart->ticket)&&draft.timeTranslation[9]==1&&draft.timeTranslation[10]==1)binding->prepared=*draft.previousStart;
  else return -9;
  const uint64_t actor=draft.route.actor;
  const int result=nav_task_start_proposal_commit(session,ticket,sequence,time,clockSequence);if(result!=1)return result;
  const auto& intent=s.activeIntents.at(actor);binding->assignmentSequence=intent.assignmentSequence;
  s.routeSlots[intent.slot].startBinding=std::move(binding);
  spatialRecordMotionResourceBoundary(session,ticket,time,14);return 1;
}
static const NativeTaskStartBinding* currentTaskStartBinding(double actor){
  auto& s=state();if(!integer(actor))return nullptr;const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end()||found->second.state!=PlanningState::RouteActive||found->second.slot>=s.routeSlots.size())return nullptr;
  const auto& intent=found->second;const auto& route=s.routeSlots[intent.slot];const auto& binding=route.startBinding;
  return route.active&&!route.pendingResources&&!route.suspended&&route.reserved&&binding&&
    route.generation==intent.generation&&double(route.generation)==binding->actual.header[4]&&
    route.reservationBody==uint64_t(binding->actual.header[2])&&route.startTime==binding->actual.header[10]&&
    binding->assignmentSequence==intent.assignmentSequence?binding.get():nullptr;
}
EMSCRIPTEN_KEEPALIVE double nav_task_start_origin_yaw(double actor,double ticket){
  const auto& s=state();const auto& p=s.barrierProposal;
  const RouteSlot* route=nullptr;
  if(ticket==0&&currentTaskStartBinding(actor))route=&s.routeSlots[s.activeIntents.at(uint64_t(actor)).slot];
  else if(p.pending&&p.kind==14&&p.start&&ticket==double(p.ticket)&&actor==double(p.start->route.actor))
    route=&p.start->route;
  return route&&route->preserveOriginYaw?route->originYaw:std::numeric_limits<double>::quiet_NaN();
}
EMSCRIPTEN_KEEPALIVE int nav_task_start_binding_snapshot(double actor){
  auto& s=state();s.startBindingResult.clear();const auto binding=currentTaskStartBinding(actor);if(!binding)return 0;
  s.startBindingResult={1,double(binding->assignmentSequence),double(binding->prepared.ticket),double(binding->actual.ticket)};
  s.startBindingResult.insert(s.startBindingResult.end(),binding->prepared.header.begin(),binding->prepared.header.end());
  s.startBindingResult.insert(s.startBindingResult.end(),binding->actual.header.begin(),binding->actual.header.end());
  s.startBindingResult.insert(s.startBindingResult.end(),binding->actual.taskIdentity.begin(),binding->actual.taskIdentity.end());return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_start_binding_snapshot_ptr(){return state().startBindingResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_task_start_binding_gates(double actor){
  auto& s=state();s.gateResult.clear();if(!currentTaskStartBinding(actor))return -1;
  const auto& route=s.routeSlots[s.activeIntents.at(uint64_t(actor)).slot];
  for(uint64_t id:route.gateReservations)s.gateResult.push_back(double(id));return int(s.gateResult.size());
}
