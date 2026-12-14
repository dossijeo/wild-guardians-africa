// Genuine route-only Home from a settled returning worker or a fresh semantic
// request. Both retain the same body until the complete candidate is admitted.
// A fresh request does not fabricate a task, settlement, suspension or resume.
static bool homeRouteSourceCurrent(const IntentState& s,const PendingNativeMotionDraft& d){
 const auto found=s.activeIntents.find(d.route.actor);
 if(found==s.activeIntents.end()||!found->second.home)return false;
 const auto& intent=found->second;const auto source=homeRouteSourceView(d.stationarySource.get(),d.homeRequestSource.get());
 return source.village&&source.sequence==uint64_t(d.header[21])&&
  (d.homeRequestSource?intent.homeRequest==d.homeRequestSource&&nativeHomeRequestBodyCurrent(s,intent):intent.settlementBinding==d.stationarySource&&nativeSettlementBodyCurrent(s,intent));
}
static bool separatedFlightRoutes(const ReservationPath&,const ReservationPath&,double);
static bool coldRecoveredFlightHome(const NativeHomeResourceRequest& source){
 return source.flightRecoveryHit&&source.restoredRaidFlight;
}
static const NativeAnimalStrike* farmBirthFlightStrike(const IntentState& s,const NativeHomeResourceRequest* source){
 const auto& birth=s.farmBirthContact;
 if(!source||!birth||birth->flightHome.get()!=source||s.effectiveTime!=source->at)return nullptr;
 if(!birth->restoredHome&&(!birth->rootExit||!birth->rootExit->consumed||source->at!=birth->rootExit->at))return nullptr;
 const auto worker=s.activeIntents.find(source->actor);
 if(worker==s.activeIntents.end()||worker->second.homeRequest.get()!=source||!nativeHomeRequestBodyCurrent(s,worker->second))return nullptr;
 const auto [attack,ticket]=farmBirthHomeStrikeIdentity(*birth);
 return attack?farmBirthGetUpStrike(s,*birth,attack,ticket,s.effectiveTime):nullptr;
}
namespace {
bool farmBirthFlightRouteClear(const IntentState& s,const RouteSlot& route,const NativeHomeResourceRequest* source,uint64_t blocker){
 const auto& birth=s.farmBirthContact;
 if(!birth||blocker!=birth->animalBody||!source||birth->flightHome.get()!=source||route.actor!=source->actor||
    route.radius!=source->radius||
    route.motionFlags!=homeMotionFlags(source)||route.hasExecution||!route.gateReservations.empty()||route.distances.empty())return false;
 const auto* strike=farmBirthFlightStrike(s,source);
 if(!strike)return false;
 const auto at=sampleRouteTiming(route,source->at);
 if(birth->restoredHome?route.startTime!=birth->restoredHome->at||at[0]!=source->x||at[1]!=source->z:
    route.startTime!=source->at||route.originX!=source->x||route.originZ!=source->z)return false;
 // The confirmed strike owns the only body that may overlap this departure.
 // The worker must be clear when that strike ends and throughout the suffix.
 double contact;
 return !reservationConflict({&route},{nullptr,strike->header[11],strike->header[12]},
   route.radius+birth->animalRadius,strike->header[16],contact);
}
}
static const RouteSlot* recoveredFlightHomePeer(const IntentState& s,const NativeHomeResourceRequest& source){
 const auto& q=s.homeEncounterImpact;
 if(!q){
  const auto* worker=restoredFlightMember(s,source);
  return worker?restoredFlightApproachRoute(s,*worker):nullptr;
 }
 if(!q->consumed||!q->recovered||q->spawn!=source.raidSpawnSequence||q->worker!=source.actor||
    q->workerBody!=source.body||q->hit!=source.flightRecoveryHit||q->resultX!=source.x||q->resultZ!=source.z)return nullptr;
 return recoveredFlightApproach(s,*q);
}
static bool proveColdRetreatHome(const IntentState&,PendingNativeMotionDraft&);
static bool coldRetreatHomeCurrent(const IntentState&,const PendingNativeMotionDraft&);
static bool proveRecoveredFlightHome(const IntentState& s,PendingNativeMotionDraft& draft){
 const auto& source=*draft.homeRequestSource;
 if(!draft.route.gateReservations.empty())return false;
 if(const auto& birth=s.farmBirthContact;birth&&birth->flightHome.get()==&source){
  if(birth->restoredRetreat)return proveColdRetreatHome(s,draft);
  const auto* strike=farmBirthFlightStrike(s,&source);
  if(!strike)return false;
  if(!farmBirthFlightRouteClear(s,draft.route,&source,birth->animalBody))return false;
  draft.centerFlight={strike->source(),s.effectiveTime};return true;
 }
 const auto* approach=recoveredFlightHomePeer(s,source);
 if(!approach)return false;
 RouteSlot suffix;
 const auto current=reservationPosition({approach},s.effectiveTime);
 suffix.originX=current.first;suffix.originZ=current.second;
 for(size_t i=0;i<approach->distances.size();i++){
  if(routeTimeAtDistance(*approach,approach->distances[i])<=s.effectiveTime)continue;
  suffix.points.push_back(approach->points[i*2]);suffix.points.push_back(approach->points[i*2+1]);
 }
 // Game excludes incapacitated workers from further attacks. Keep physical clearance.
 const double gap=source.incapacitated?source.radius:std::max(1.1,source.radius);
 if(!separatedFlightRoutes({&draft.route},{&suffix},approach->radius+gap))return false;
 draft.centerFlight={approach->animalRouteBinding->source,s.effectiveTime};return true;
}
static constexpr size_t homeOpeningWidth=4;
static bool validHomeOpeningWidth(size_t count){
 return count&&count<=1024*homeOpeningWidth&&count%homeOpeningWidth==0;
}
static bool restoreHomeOpeningDraft(const IntentState& s,PendingNativeMotionDraft& draft,const std::vector<double>& input){
 const auto& request=draft.homeRequestSource;
 if(!request||!request->restoredRaidFlight||request->restoredHomePath.empty()||request->at!=s.effectiveTime||
    !validHomeOpeningWidth(input.size())||!gateStaticProofCurrent(s))return false;
 std::unordered_set<uint64_t> seen;
 for(size_t i=0;i<input.size();i+=homeOpeningWidth){
  const double id=input[i],from=input[i+1],start=input[i+2],end=input[i+3];
  const bool scheduled=start>=s.effectiveTime;
  if(!integer(id)||!std::isfinite(from)||from<0||from>=1||!std::isfinite(start)||start<0||
     (scheduled&&from!=0)||!std::isfinite(end)||end<=s.effectiveTime||!seen.insert(uint64_t(id)).second)return false;
  const auto found=s.gates.find(uint64_t(id));
  if(found==s.gates.end()||!found->second.mesh||!found->second.defined||found->second.status!=0||
     !found->second.staticSweepCertified||!found->second.crossings.empty()||
     gateMotionPending(found->second,s.effectiveTime))return false;
  auto& gate=draft.gates.at(uint64_t(id));
  gate.from=from;gate.target=1;gate.at=start;gate.precedingMotor=false;
  const auto opening=gateOpening(gate,s.effectiveTime);
  if(gateMotionEnd(gate)!=end||(scheduled?opening!=0:opening<=from||opening>=1)||
     opening!=gateOpening(found->second,s.effectiveTime))return false;
 }
 return true;
}
// Verify the original program in the active world before recreating any
// resources. The saved pose is a sample of the program at this authority's
// clock; only the renderer's rows may start at the cut.
static int proveFarmBirthHomeProgram(const IntentState& s,const RestoredEncounterWorker& worker,
    uint64_t animalBody,double homeX,double homeZ,double getUpEnd,double strikeEnd,
    const FarmBirthSavedHomeProgram& saved,RouteSlot& route){
 if(spatial_world_biome()!=1||!s.gates.empty()||spatial_body_count()!=2||
    worker.body==animalBody||!coordinate(homeX)||!coordinate(homeZ)||
    !coordinate(saved.x)||!coordinate(saved.z)||!std::isfinite(saved.yaw)||
    !std::isfinite(saved.at)||saved.at<getUpEnd||saved.at-getUpEnd>.020000001||
    saved.at>s.effectiveTime||s.effectiveTime>strikeEnd||strikeEnd>=saved.end||
    !std::isfinite(saved.end)||!std::isfinite(saved.runPhase)||saved.runPhase<0||
    !std::isfinite(saved.walkPhase)||saved.walkPhase<0||
    !std::isfinite(saved.carryPhase)||saved.carryPhase<0||
    !std::isfinite(saved.runRemaining)||saved.runRemaining<0||
    saved.points.empty()||saved.points.size()%2||saved.points.size()>8192||
    !std::all_of(saved.points.begin(),saved.points.end(),[](float n){return coordinate(n);})||
    saved.points[saved.points.size()-2]!=float(homeX)||saved.points.back()!=float(homeZ))
  return -1;

 SpatialBodyView person,animal;
 if(!spatialReadBody(worker.body,person)||person.kind!=0||person.flags!=1||
    person.x!=worker.x||person.z!=worker.z||
    !spatialReadBody(animalBody,animal)||animal.kind!=1||animal.flags!=1)
  return -2;

 const int previous=lazy_selected_context();
 if(previous!=1)spatial_select_nav_profile_index(1);
 const int count=spatial_world_route_cached(float(saved.x),float(saved.z),float(homeX),float(homeZ));
 int status=-3;
 if(count>0&&size_t(count)*2==saved.points.size()&&
    std::equal(saved.points.begin(),saved.points.end(),spatial_world_route_ptr())){
  route.points=saved.points;
  status=prepareRouteTiming(route,worker.actor,saved.x,saved.z,saved.at,person.r,2,2,saved.runRemaining,true,false,true);
 }
 if(previous!=1)spatial_select_nav_profile_index(previous);
 if(status!=1)return status;

 route.originYaw=saved.yaw;route.preserveOriginYaw=true;
 route.motionOffset[2]=saved.runPhase;route.motionOffset[3]=saved.walkPhase;route.motionOffset[4]=saved.carryPhase;
 const auto pose=sampleRouteTiming(route,s.effectiveTime);
 if(routeTimeAtDistance(route,route.distances.back())!=saved.end||pose[6]!=0||
    pose[0]!=worker.x||pose[1]!=worker.z||pose[4]!=worker.yaw||
    pose[9]!=worker.runPhase||pose[10]!=worker.walkPhase||pose[11]!=worker.carryPhase||
    pose[14]!=worker.runRemaining)return -4;

 double contact;
 if(reservationConflict({&route},{nullptr,animal.x,animal.z},person.r+animal.r,strikeEnd,contact))
  return -5;
 return 1;
}

static int proveFarmBirthSavedHome(const IntentState& s,const RestoredEncounterWorker& worker,
    uint64_t animalBody,double homeX,double homeZ,double getUpEnd,double strikeEnd,
    const FarmBirthSavedHomeProgram& saved,RouteSlot& route){
 if(s.effectiveTime>=strikeEnd)return -1;
 return proveFarmBirthHomeProgram(s,worker,animalBody,homeX,homeZ,getUpEnd,strikeEnd,saved,route);
}
static int stageHomeRoute(double actor,double session,double sourceSequence,const std::vector<double>* openingCut=nullptr,bool retireOnArrival=false){
 auto& s=state();if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(!integer(actor)||session!=double(s.session)||!integer(sourceSequence))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));
 if(found==s.activeIntents.end()||!found->second.home||!(found->second.homeRequest?nativeHomeRequestBodyCurrent(s,found->second):nativeSettlementBodyCurrent(s,found->second)))return -2;
 PendingNativeMotionDraft d;d.homeRequestSource=found->second.homeRequest;if(!d.homeRequestSource)d.stationarySource=found->second.settlementBinding;
 const auto h=homeRouteSourceView(d.stationarySource.get(),d.homeRequestSource.get());if(!h.village||double(h.sequence)!=sourceSequence)return -2;
 d.body=h.body;d.slot=uint32_t(s.routeSlots.size());
 for(uint32_t i=0;i<s.routeSlots.size();i++)if(!s.routeSlots[i].active){d.slot=i;break;}
 d.generation=d.slot<s.routeSlots.size()?s.routeSlots[d.slot].generation:0;
 const int previous=lazy_selected_context();if(previous!=h.profile)spatial_select_nav_profile_index(h.profile);
 const auto& birth=s.farmBirthContact;
 const auto* saved=birth&&birth->restoredHome&&birth->flightHome==d.homeRequestSource?&*birth->restoredHome:nullptr;
 int result=1;
 if(saved){
  const auto* strike=farmBirthFlightStrike(s,d.homeRequestSource.get());
  const RestoredEncounterWorker worker{h.body?uint64_t(actor):0,h.body,birth->hit,h.x,h.z,h.yaw,h.runPhase,h.walkPhase,h.carryPhase,h.runRemaining,true};
  result=birth->restoredRetreat?proveFarmBirthHomeProgram(s,worker,birth->animalBody,h.homeX,h.homeZ,birth->getUpEnd,s.effectiveTime,*saved,d.route):
    strike?proveFarmBirthSavedHome(s,worker,birth->animalBody,h.homeX,h.homeZ,birth->getUpEnd,strike->header[16],*saved,d.route):-2;
 }else if(d.homeRequestSource&&!d.homeRequestSource->restoredHomePath.empty())
  d.route.points=d.homeRequestSource->restoredHomePath;
 else{
  const int count=spatial_world_route_cached(float(h.x),float(h.z),float(h.homeX),float(h.homeZ));
  result=count<0?-6:count==0?0:1;
  if(result==1){const float* points=spatial_world_route_ptr();d.route.points.assign(points,points+size_t(count)*2);}
 }
 if(result==1&&(d.route.points[d.route.points.size()-2]!=float(h.homeX)||d.route.points.back()!=float(h.homeZ)))result=0;
 const auto prepareHome=[&](RouteSlot& route){
  const int flags=homeMotionFlags(d.homeRequestSource.get());
  const int timing=prepareRouteTiming(route,uint64_t(actor),h.x,h.z,s.effectiveTime,h.radius,2,
    flags,h.runRemaining,true,false,flags!=0||usesInlandWorkerProof());
  if(timing==1){route.originYaw=h.yaw;route.preserveOriginYaw=true;
    route.motionOffset[2]=h.runPhase;route.motionOffset[3]=h.walkPhase;route.motionOffset[4]=h.carryPhase;
    route.retireOnArrival=retireOnArrival;}
  return timing;
 };
 if(result==1&&!saved)result=prepareHome(d.route);
 d.topology=lazy_route_revision();if(previous!=h.profile)spatial_select_nav_profile_index(previous);
 if(result!=1)return result;
 SpatialBodyView body;if(!spatialReadBody(d.body,body))return -3;
 if(d.homeRequestSource&&d.homeRequestSource->recoveryHit&&!s.gates.empty()){
  if(s.gates.size()!=1||!s.homeEncounterImpact||!gateStaticProofCurrent(s))return -2;
  const auto& gate=s.gates.begin()->second;
  if(!gate.mesh||gate.mesh->id!=1||gate.status!=0||!gate.defined||!gate.crossings.empty()||
     gateMotionPending(gate,s.effectiveTime)||gateOpening(gate,s.effectiveTime)!=gate.target)return -2;
  const auto& envelope=gate.unsupported;
  double x=h.x,z=h.z;
  for(size_t i=0;i<d.route.points.size();i+=2){
   double range[2];
   const double nx=d.route.points[i],nz=d.route.points[i+1];
   if(spatialNativeGateCircleRange(x,z,nx,nz,envelope.x,envelope.z,envelope.circleRadius+h.radius+.001,range)!=0)return -2;
   x=nx;z=nz;
  }
 }
 s.reservationResult.fill(0);d.gates=s.gates;
 if(openingCut&&!restoreHomeOpeningDraft(s,d,*openingCut))return -2;
 d.route.retireOnArrival=retireOnArrival;
 const auto admit=[&](RouteSlot& route,std::map<uint64_t,NativeGate>& gates,std::vector<GateCrossingBoundary>& boundaries){
  return proveGateRouteAdmission(s,found->second,route,d.body,body,gates,boundaries,false,nullptr,d.stationarySource.get(),d.homeRequestSource.get());
 };
 result=admit(d.route,d.gates,d.boundaries);
 if(result==0&&s.reservationResult[0]==1&&!openingCut&&!saved){
  const auto witness=s.reservationResult;
  const auto sweep=s.gateSweepResult;
  const auto stat=s.gateStaticResult;
  const auto rejection=s.timingRejection;
  SpatialBodyView blocker;
  const auto prove=[&](RouteSlot& route,std::map<uint64_t,NativeGate>& gates,
                       std::vector<GateCrossingBoundary>& boundaries,uint32_t& topology){
   if(previous!=h.profile)spatial_select_nav_profile_index(h.profile);
   const int timing=prepareHome(route);
   topology=lazy_route_revision();
   if(previous!=h.profile)spatial_select_nav_profile_index(previous);
   if(timing!=1)return timing;
   gates=s.gates;s.reservationResult.fill(0);s.gateSweepResult.fill(0);
   return admit(route,gates,boundaries);
  };
  if(readStationaryWorkerBlocker(s,uint64_t(witness[1]),body,blocker)&&!workerEndpointOverlaps(d.route,h.radius,blocker)&&
     detourStationaryWorker(d,body,blocker,h.profile,witness[3],prove))result=1;
  s.gateStaticResult=stat;
  if(result!=1){s.reservationResult=witness;s.gateSweepResult=sweep;s.timingRejection=rejection;}
 }
 if(result!=1)return result;
 if(openingCut){
  for(size_t i=0;i<openingCut->size();i+=homeOpeningWidth){
   const auto id=uint64_t((*openingCut)[i]);
   if(std::find(d.route.gateReservations.begin(),d.route.gateReservations.end(),id)==d.route.gateReservations.end())return -2;
   const double start=(*openingCut)[i+2],end=(*openingCut)[i+3];
   if(start>=s.effectiveTime){
    const auto& gate=d.gates.at(id);
    const auto crossing=std::find_if(d.boundaries.begin(),d.boundaries.end(),[&](const auto& boundary){return boundary.gate==id;});
    if(gate.from!=0||gate.target!=1||gate.at!=start||gateMotionEnd(gate)!=end||
       crossing==d.boundaries.end()||routeTimeAtDistance(d.route,crossing->distance)<end)return -2;
   }
  }
  d.homeOpeningCut=*openingCut;
 }
 if(d.homeRequestSource&&d.homeRequestSource->flightRecoveryHit){
  if(coldRecoveredFlightHome(*d.homeRequestSource)){
   if(s.gates.size()!=1||!d.route.gateReservations.empty()||!gateStaticProofCurrent(s))return -2;
   const auto& gate=s.gates.begin()->second;
   if(!gate.mesh||gate.mesh->id!=1||gate.status!=0||!gate.defined||gate.target!=1||
      !gate.crossings.empty()||gateMotionPending(gate,s.effectiveTime)||gateOpening(gate,s.effectiveTime)!=1)return -2;
  }else if(!proveRecoveredFlightHome(s,d))return 0;
 }
 result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;p.kind=18;captureNativeMotionRows(d,saved?std::optional<double>{p.at}:std::nullopt);const auto& route=d.route;
 const auto cut=saved?sampleRouteTiming(route,p.at):std::array<double,18>{};
 const double remaining=route.distances.back()-cut[2];
 d.header={1,actor,double(d.body),double(d.generation),double(nextGateRouteGeneration(d.generation)),double(route.profile),double(route.motionFlags),route.radius,
  saved?h.x:route.originX,saved?h.z:route.originZ,saved?p.at:route.startTime,routeTimeAtDistance(route,route.distances.back()),remaining,route.speed,saved?remaining:route.runDistance,route.runSpeed,route.runBudget,double(route.timingMode),
  double(route.points.size()/2)-cut[5],double(d.rows.size()/16),double(d.slot),sourceSequence,h.at,double(p.intents)};
 p.home=std::move(d);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_stage(double actor,double session,double settlementSequence,int retireOnArrival){return stageHomeRoute(actor,session,settlementSequence,nullptr,retireOnArrival==1);}
EMSCRIPTEN_KEEPALIVE double* nav_home_opening_input_ptr(int count){
 if(count<0||!validHomeOpeningWidth(size_t(count)))return nullptr;
 auto& input=state().gateInput;input.resize(size_t(count));return input.data();
}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_stage_restored_opening(double actor,double session,double sourceSequence){
 return stageHomeRoute(actor,session,sourceSequence,&state().gateInput);
}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_snapshot(double session,double ticket){const auto& p=state().barrierProposal;if(!p.pending||p.kind!=18||!p.home)return -1;return takeWorldMutationBoundary(session,ticket,double(p.intents),p.at,double(p.clock),18);}
EMSCRIPTEN_KEEPALIVE const double* nav_home_route_proposal_header_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==18&&p.home?p.home->header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_points(double session,double ticket){const int valid=nav_home_route_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.home->header[18]):valid;}
EMSCRIPTEN_KEEPALIVE const float* nav_home_route_proposal_points_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==18&&p.home?p.home->route.points.data()+p.home->route.points.size()-size_t(p.home->header[18])*2:nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_rows(double session,double ticket){const int valid=nav_home_route_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.home->rows.size()/16):valid;}
EMSCRIPTEN_KEEPALIVE const double* nav_home_route_proposal_rows_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==18&&p.home?p.home->rows.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_gates(double session,double ticket){const int valid=nav_home_route_proposal_snapshot(session,ticket);if(valid!=1)return valid;auto& s=state();s.gateResult.clear();for(uint64_t id:s.barrierProposal.home->route.gateReservations)s.gateResult.push_back(double(id));return int(s.gateResult.size());}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_gate(double session,double ticket,double gateId){
 const int valid=nav_home_route_proposal_snapshot(session,ticket);if(valid!=1)return valid;auto& s=state();const auto& d=*s.barrierProposal.home;
 if(!integer(gateId)||std::find(d.route.gateReservations.begin(),d.route.gateReservations.end(),uint64_t(gateId))==d.route.gateReservations.end())return -1;
 const auto gate=d.gates.find(uint64_t(gateId));if(gate==d.gates.end()||!gate->second.mesh)return -2;s.gateResult.clear();return captureNativeGateRouteCurve(s,d.route,gate->second);
}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_cancel(double session,double ticket){auto& p=state().barrierProposal;if(!p.pending||p.kind!=18||session!=double(p.session)||ticket!=double(p.ticket))return 0;clearWorldMutationProposal(p);return 1;}
// Moving Home may inherit a scheduled opening. Rebuilding the route shifts
// the relative knot offsets without changing that motor. The prepared gate
// program is usable at its original epoch only if the physical schedule,
// gate identity and geometry are unchanged through the replacement route.
static bool sameAbsoluteHomeOpening(const PendingNativeMotionDraft& old,const PendingNativeMotionDraft& next){
 if(!next.homeRequestSource||!next.homeRequestSource->homeFlightSourceSequence||
    old.route.gateReservations.empty()||old.route.gateReservations!=next.route.gateReservations||
    next.header[10]<old.header[10])return false;
 for(uint64_t id:old.route.gateReservations){
  const auto a=old.gates.find(id),b=next.gates.find(id);
  if(a==old.gates.end()||b==next.gates.end())return false;
  const auto& g=a->second;const auto& h=b->second;
  if(!g.mesh||g.mesh!=h.mesh||g.mechanism!=h.mechanism||g.status!=0||h.status!=0||
     g.hx!=h.hx||g.hz!=h.hz||g.openingDirection!=h.openingDirection||g.openingDegrees!=h.openingDegrees||
     gateRootMatrix(g)!=gateRootMatrix(h)||g.target!=1||
     std::tie(g.from,g.target,g.at,g.precedingMotor,g.precedingFrom,g.precedingTarget,g.precedingAt)!=
     std::tie(h.from,h.target,h.at,h.precedingMotor,h.precedingFrom,h.precedingTarget,h.precedingAt)||
     (next.header[11]>old.header[11]&&gateMotionPending(g,old.header[11])))return false;
 }
 return true;
}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_revalidate(double session,double ticket){
 auto& s=state();auto& p=s.barrierProposal;if(!p.pending||p.kind!=18||!p.home||session!=double(p.session)||ticket!=double(p.ticket))return -1;
 auto old=std::move(*p.home);clearWorldMutationProposal(p);
 const auto* openingCut=old.homeOpeningCut.empty()?nullptr:&old.homeOpeningCut;
 const int result=stageHomeRoute(old.header[1],session,old.header[21],openingCut,old.route.retireOnArrival);if(result!=1)return result;
 auto& next=*p.home;next.previousHome=NativeHomeRouteOrigin{old.header,uint64_t(ticket)};
 const bool same=old.stationarySource==next.stationarySource&&old.homeRequestSource==next.homeRequestSource&&old.slot==next.slot&&old.generation==next.generation;
 const bool motion=same&&sameNativeMotionDraft(old,next,true),gates=sameNativeMotionGates(s,old,next,true);
 const bool absolute=motion&&!gates&&sameAbsoluteHomeOpening(old,next);
 next.timeTranslation={absolute?3.:2.,ticket,double(p.ticket),old.header[10],old.header[11],next.header[10],next.header[11],
  same&&sameNativeMotionDraft(old,next)?1.:0.,sameNativeMotionGates(s,old,next)?1.:0.,motion?1.:0.,gates?1.:0.};return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_home_route_proposal_time_translation_ptr(double session,double ticket){const auto& p=state().barrierProposal;return p.pending&&p.kind==18&&p.home&&session==double(p.session)&&ticket==double(p.ticket)&&p.home->timeTranslation[0]!=0?p.home->timeTranslation.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_proposal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){
 auto& s=state();const auto& p=s.barrierProposal;if(!p.pending||p.kind!=18||!p.home||!integer(preparedTicket))return -1;
 const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,18);if(valid!=1)return valid;
 const auto& d=*p.home;if(!homeRouteSourceCurrent(s,d)||d.slot>s.routeSlots.size()||d.slot<s.routeSlots.size()&&(s.routeSlots[d.slot].active||s.routeSlots[d.slot].generation!=d.generation)){clearWorldMutationProposal(s.barrierProposal);return -2;}
 const bool coldRecovered=d.homeRequestSource&&coldRecoveredFlightHome(*d.homeRequestSource);
 const auto& birth=s.farmBirthContact;
 const bool birthFlight=birth&&birth->flightHome&&birth->flightHome==d.homeRequestSource;
 const auto* recoveryPeer=d.homeRequestSource&&d.homeRequestSource->flightRecoveryHit&&!coldRecovered&&!birthFlight?
   recoveredFlightHomePeer(s,*d.homeRequestSource):nullptr;
 if(d.homeRequestSource&&d.homeRequestSource->flightRecoveryHit&&!coldRecovered&&!birthFlight&&
    (!recoveryPeer||d.centerFlight.animal!=recoveryPeer->animalRouteBinding->source||d.centerFlight.readyAt!=s.effectiveTime||
     (d.slot<s.routeSlots.size()&&recoveryPeer==&s.routeSlots[d.slot]))){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 if(birthFlight){
  const auto* strike=farmBirthFlightStrike(s,d.homeRequestSource.get());
  if(birth->restoredRetreat?(!coldRetreatHomeCurrent(s,d)||d.centerFlight.animal!=birth->retreat||d.centerFlight.readyAt!=s.effectiveTime):
     !strike||d.centerFlight.animal!=strike->source()||d.centerFlight.readyAt!=s.effectiveTime||
     !farmBirthFlightRouteClear(s,d.route,d.homeRequestSource.get(),birth->animalBody)){
   clearWorldMutationProposal(s.barrierProposal);return -2;
  }
 }
 const bool carryFlight=d.homeRequestSource&&
   (d.homeRequestSource->stoppedDeliveryCrate||(spatial_world_biome()==1&&d.homeRequestSource->restoredRaidFlight));
 const auto gatePeer=d.homeRequestSource?std::find_if(s.activeIntents.begin(),s.activeIntents.end(),[&](const auto& entry){
  const auto& q=entry.second.animalRouteRequest;
  return q&&q->gateFlightHome==d.homeRequestSource;
 }):s.activeIntents.end();
 if(gatePeer!=s.activeIntents.end()&&(spatial_body_count()!=2||
    d.centerFlight.animal!=gatePeer->second.animalRouteRequest||
    d.centerFlight.readyAt<s.effectiveTime)){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 if(d.homeRequestSource&&!d.homeRequestSource->independentFlight&&(coldRecovered||(spatial_body_count()>1&&
    (carryFlight||(separatedCenterFlightBiome(spatial_world_biome())&&movingHomeFlightSource(*d.homeRequestSource)))))){
  const auto& peer=d.centerFlight.animal;
  // The stopped Carry worker may move while the animal waits at its birth pose.
  const bool delayed=!coldRecovered&&carryFlight&&peer&&
    (peer->attackCenter||peer->carryFlightHome==d.homeRequestSource);
  if(!peer||spatial_body_count()!=2||(!delayed&&d.centerFlight.readyAt!=s.effectiveTime)){
   clearWorldMutationProposal(s.barrierProposal);return -2;
  }
  const auto animal=s.activeIntents.find(peer->actor);
  if(animal==s.activeIntents.end()||(animal->second.animalRouteRequest!=peer&&
     (!animal->second.restoredAnimalStrike||animal->second.restoredAnimalStrike->source!=peer))){clearWorldMutationProposal(s.barrierProposal);return -2;}
 }
 auto binding=std::make_shared<NativeHomeRouteBinding>();binding->actual={d.header,uint64_t(ticket)};binding->source=d.stationarySource;binding->requestSource=d.homeRequestSource;
 binding->centerFlight=d.centerFlight;
 if(preparedTicket==ticket)binding->prepared=binding->actual;
 else if(d.previousHome&&preparedTicket==double(d.previousHome->ticket)&&d.timeTranslation[9]==1&&
         (d.timeTranslation[10]==1||d.timeTranslation[0]==3)){
  binding->prepared=*d.previousHome;binding->absoluteGateClock=d.timeTranslation[0]==3;
 }
 else return -9;
 auto draft=std::move(*s.barrierProposal.home);clearWorldMutationProposal(s.barrierProposal);auto& intent=s.activeIntents.at(draft.route.actor);
 const auto owners=s.byTarget.find(intent.target);if(owners!=s.byTarget.end()){owners->second.erase(intent.actor);if(owners->second.empty())s.byTarget.erase(owners);}intent.target=0;
 if(recoveryPeer)s.routeSlots[recoveryPeer-s.routeSlots.data()].centerEncounter.reset();
 if(draft.slot==s.routeSlots.size())s.routeSlots.emplace_back();
 publishGateRouteAdmission(s,intent,draft.slot,draft.route,draft.body,draft.gates,draft.boundaries);
 intent.homeRequest.reset();
 binding->assignmentSequence=intent.assignmentSequence;s.routeSlots[intent.slot].homeBinding=std::move(binding);s.entityRevision++;
 spatialRecordMotionResourceBoundary(session,ticket,time,18);return 1;
}
static const NativeHomeRouteBinding* currentHomeRouteBinding(double actor){const auto& s=state();if(!integer(actor))return nullptr;const auto found=s.activeIntents.find(uint64_t(actor));return found!=s.activeIntents.end()&&nativeHomeBodyCurrent(s,found->second)?s.routeSlots[found->second.slot].homeBinding.get():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_home_route_binding_snapshot(double actor){auto& s=state();auto& out=s.homeBindingResult;out.clear();const auto b=currentHomeRouteBinding(actor);if(!b)return 0;out={b->absoluteGateClock?2.:1.,double(b->assignmentSequence),double(b->prepared.ticket),double(b->actual.ticket)};out.insert(out.end(),b->prepared.header.begin(),b->prepared.header.end());out.insert(out.end(),b->actual.header.begin(),b->actual.header.end());return 1;}
EMSCRIPTEN_KEEPALIVE const double* nav_home_route_binding_ptr(){return state().homeBindingResult.data();}
EMSCRIPTEN_KEEPALIVE int nav_home_route_binding_actors(){auto& s=state();auto& out=s.homeBindingResult;out.clear();std::vector<uint64_t> actors;for(const auto& [actor,intent]:s.activeIntents)if(intent.home&&intent.state==PlanningState::RouteActive&&intent.slot<s.routeSlots.size()&&s.routeSlots[intent.slot].homeBinding){if(!nativeHomeBodyCurrent(s,intent))return -1;actors.push_back(actor);}std::sort(actors.begin(),actors.end());for(auto id:actors)out.push_back(double(id));return int(actors.size());}
EMSCRIPTEN_KEEPALIVE int nav_home_route_binding_gates(double actor){auto& s=state();s.gateResult.clear();if(!currentHomeRouteBinding(actor))return -1;for(auto id:s.routeSlots[s.activeIntents.at(uint64_t(actor)).slot].gateReservations)s.gateResult.push_back(double(id));return int(s.gateResult.size());}
EMSCRIPTEN_KEEPALIVE int nav_home_route_source_snapshot(double actor,double ticket){
 auto& s=state();const NativeTaskSettlementBinding* b=nullptr;
 if(ticket){const auto& p=s.barrierProposal;if(p.pending&&p.kind==18&&p.home&&ticket==double(p.ticket)&&actor==p.home->header[1])b=p.home->stationarySource.get();}
 else if(const auto home=currentHomeRouteBinding(actor);home)b=home->source.get();
 auto& out=s.taskSettlementBindingResult;out.clear();if(!b)return 0;out={1,double(b->settlementSequence),double(b->prepared.ticket),double(b->actual.ticket)};out.insert(out.end(),b->prepared.header.begin(),b->prepared.header.end());out.insert(out.end(),b->actual.header.begin(),b->actual.header.end());return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_home_execution(double actor){
 auto& s=state();s.homeExecutionResult.fill(0);const auto b=currentHomeRouteBinding(actor);if(!b)return 0;
 const auto& intent=s.activeIntents.at(uint64_t(actor));const auto& route=s.routeSlots[intent.slot];const auto h=homeRouteSourceView(b->source.get(),b->requestSource.get());
 const std::array<double,12> header={1,actor,double(route.reservationBody),double(h.village),double(s.session),double(intent.slot),double(intent.generation),double(intent.assignmentSequence),s.effectiveTime,h.homeX,h.homeZ,double(h.sequence)};
 std::copy(header.begin(),header.end(),s.homeExecutionResult.begin());std::copy(route.executionPose.begin(),route.executionPose.end(),s.homeExecutionResult.begin()+12);return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_home_execution_ptr(){return state().homeExecutionResult.data();}
