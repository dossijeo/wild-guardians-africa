// Loading a moving Home declares a current, task-free request. It restores
// semantic pose and destination, never an old corridor or settlement history.
EMSCRIPTEN_KEEPALIVE int nav_home_request_version(){return 1;}
static int restoreNativeHomeRequest(double actor,double village,double homeX,double homeZ,double yaw,
    double runPhase,double walkPhase,double carryPhase,double runRemaining,uint64_t raidSpawnSequence=0,
    std::vector<float> path={},uint64_t flightRecoveryHit=0,double recoveryExit=0){
 auto& s=state();if(!integer(actor)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 for(double v:{yaw,runPhase,walkPhase,carryPhase,runRemaining})if(!std::isfinite(v)||!std::isfinite(float(v)))return -1;
 if(runPhase<0||walkPhase<0||carryPhase<0||runRemaining<0)return -1;
 const auto worker=s.workers.find(uint64_t(actor));if(worker==s.workers.end())return 0;
 if(s.causalClock||s.executionEnabled||s.bodyDomainActive||spatial_body_count()!=0||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(worker->second.eligible||worker->second.actionActive||worker->second.bodyBound||worker->second.body||worker->second.inactiveSequence||s.activeIntents.count(uint64_t(actor)))return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 auto request=std::make_shared<NativeHomeResourceRequest>();request->actor=uint64_t(actor);request->session=s.session;request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;
 request->raidSpawnSequence=raidSpawnSequence;request->restoredHomePath=std::move(path);
 request->restoredRaidFlight=raidSpawnSequence!=0;
 request->flightRecoveryHit=flightRecoveryHit;request->recoveryExit=recoveryExit;
 request->at=s.effectiveTime;request->x=worker->second.x;request->z=worker->second.z;request->yaw=yaw;request->runPhase=runPhase;request->walkPhase=walkPhase;request->carryPhase=carryPhase;request->runRemaining=runRemaining;request->profile=lazy_selected_context();
 ActiveIntent intent;intent.actor=request->actor;intent.home=true;intent.requiresResources=true;intent.lease=false;intent.state=PlanningState::AwaitingResources;intent.profile=request->profile;
 intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);intent.homeRequest=std::move(request);
 auto& stored=s.activeIntents.emplace(intent.actor,std::move(intent)).first->second;stored.homeRequest->sequence=emitIntentChange(s,stored);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_restore_home_request(double actor,double village,double homeX,double homeZ,double yaw,
    double runPhase,double walkPhase,double carryPhase,double runRemaining){
 return restoreNativeHomeRequest(actor,village,homeX,homeZ,yaw,runPhase,walkPhase,carryPhase,runRemaining);
}
int nav_intent_worker_inactive(double actor);
// Restore the intent to seek refuge. Its body and a safe corridor are
// admitted by the same transaction used for a live interrupted return.
EMSCRIPTEN_KEEPALIVE int nav_intent_restore_return_flight(double actor,double event,double village,double homeX,double homeZ,
    double yaw,double run,double walk,double carry,double remaining,int incapacitated){
 if(!integer(event))return -1;
 const int result=restoreNativeHomeRequest(actor,village,homeX,homeZ,yaw,run,walk,carry,remaining,uint64_t(event));
 if(result==1){
  auto& request=state().activeIntents.at(uint64_t(actor)).homeRequest;
  request->independentFlight=true;request->incapacitated=incapacitated!=0;
 }
 return result;
}
static bool homeFlightRoster(const IntentState& s,uint64_t actor){
 return s.workers.count(actor)&&
    std::all_of(s.workers.begin(),s.workers.end(),[actor](const auto& peer){
      return peer.first==actor||nav_intent_worker_inactive(double(peer.first))==1;
    });
}
static int restoreRaidFlightHome(double actor,double event,double village,double homeX,double homeZ,
    double yaw,double run,double walk,double carry,double budget,int count,uint64_t hit=0,double exitRemaining=0){
 auto& s=state();
 if(!integer(actor)||!integer(event)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ)||
    count<0||count>4096||(count&&s.attackRouteInput.size()!=size_t(count)*2))return -1;
 const int biome=spatial_world_biome();
 if((biome!=0&&biome!=1&&!(separatedCenterFlightBiome(biome)&&count))||spatial_execution_profile_kind()!=0||!homeFlightRoster(s,uint64_t(actor))||!s.gates.empty()||
    s.causalClock||s.executionEnabled||s.bodyDomainActive||spatial_body_count()!=0||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto worker=s.workers.find(uint64_t(actor));
 if(worker==s.workers.end())return -2;
 // A stopped worker restored before Home acquisition requests an ordinary
 // new route. The earlier world's prepared route is not part of the save.
 if(!count)return restoreNativeHomeRequest(actor,village,homeX,homeZ,yaw,run,walk,carry,budget,uint64_t(event),{},hit,exitRemaining);
 if(s.attackRouteInput[s.attackRouteInput.size()-2]!=float(homeX)||
    s.attackRouteInput.back()!=float(homeZ))return -2;
 double x=worker->second.x,z=worker->second.z;
 for(size_t i=0;i<s.attackRouteInput.size();i+=2){
  const float nx=s.attackRouteInput[i],nz=s.attackRouteInput[i+1];
  // Desert Home compiles the gate sweep after the saved gate mechanism has
  // been installed. Its candidate timing certifies each segment and gate.
  if(!coordinate(nx)||!coordinate(nz)||(usesInlandWorkerProof()&&spatialWorkerFlightSegmentClear(x,z,nx,nz,.28)!=1)||
     (biome==5&&spatial_worker_wading_segment_clear(x,z,nx,nz,.28)!=1))return -3;
  x=nx;z=nz;
 }
 return restoreNativeHomeRequest(actor,village,homeX,homeZ,yaw,run,walk,carry,budget,uint64_t(event),s.attackRouteInput,hit,exitRemaining);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_restore_raid_flight_home(double actor,double event,double village,double homeX,double homeZ,
    double yaw,double run,double walk,double carry,double budget,int count){
 return restoreRaidFlightHome(actor,event,village,homeX,homeZ,yaw,run,walk,carry,budget,count);
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_restore_recovered_flight_home(double actor,double event,double hit,
    double village,double homeX,double homeZ,double yaw,double run,double walk,double carry,double budget,int count,double exitRemaining){
 if(!integer(event)||!integer(hit)||hit<=event||!std::isfinite(exitRemaining)||exitRemaining<0||exitRemaining>.24||
    count<0||(count==0&&exitRemaining!=.24))return -1;
 return restoreRaidFlightHome(actor,event,village,homeX,homeZ,yaw,run,walk,carry,budget,count,uint64_t(hit),exitRemaining);
}
static bool snapshotHomeRequest(IntentState& s,const NativeHomeResourceRequest* r){
 s.homeRequestResult.fill(0);if(!r||!r->body||r->session!=s.session)return false;
 s.homeRequestResult={r->recoveryHit?3.:r->raidSpawnSequence?2.:1.,double(r->actor),double(r->session),double(r->sequence),r->at,double(r->village),r->homeX,r->homeZ,r->x,r->z,r->yaw,r->runPhase,r->walkPhase,r->carryPhase,r->runRemaining,double(r->profile),double(r->body),r->radius,double(r->bodyFlags),double(r->independentFlight&&r->incapacitated)};return true;
}
static int declareEncounterHome(IntentState& s,const RestoredEncounterWorker& source,
    uint64_t village,double homeX,double homeZ,int profile,double exitRemaining,std::vector<float> path={},uint64_t spawn=0,bool incapacitated=false){
 const auto w=s.workers.find(source.actor);
 if(w==s.workers.end()||w->second.actionActive||w->second.inactiveSequence)return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==source.actor)return -2;
 SpatialBodyView pose;
 if(!spatialReadBody(source.body,pose)||pose.kind!=0||pose.flags!=1||
    pose.x!=source.x||pose.z!=source.z||pose.x!=w->second.x||pose.z!=w->second.z)return -2;
 if(nav_gate_bind_worker(double(source.actor),double(source.body))!=1)return -2;
 auto request=std::make_shared<NativeHomeResourceRequest>();
 request->actor=source.actor;request->session=s.session;request->village=village;
 request->homeX=homeX;request->homeZ=homeZ;request->raidSpawnSequence=spawn;
 request->incapacitated=incapacitated;
 if(spawn)request->flightRecoveryHit=source.hit;else request->recoveryHit=source.hit;
 request->recoveryExit=exitRemaining;request->restoredHomePath=std::move(path);
 request->at=s.effectiveTime;request->x=pose.x;request->z=pose.z;request->yaw=source.yaw;
 request->runPhase=source.runPhase;request->walkPhase=source.walkPhase;
 request->carryPhase=source.carryPhase;request->runRemaining=source.runRemaining;
 request->profile=profile;request->radius=pose.r;request->body=source.body;request->bodyFlags=pose.flags;
 ActiveIntent intent;intent.actor=source.actor;intent.home=true;intent.requiresResources=true;intent.lease=false;
 intent.state=PlanningState::AwaitingResources;intent.profile=profile;
 intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);
 intent.homeRequest=request;
 w->second.eligible=false;
 auto& stored=s.activeIntents.insert_or_assign(source.actor,std::move(intent)).first->second;
 request->sequence=emitIntentChange(s,stored);s.entityRevision++;
 return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_encounter_home_request(double session,double actor,double hit,double village,
    double homeX,double homeZ,double yaw,double run,double walk,double carry,double budget){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(hit)||!integer(village)||
    !coordinate(homeX)||!coordinate(homeZ))return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||!s.causalClock||
    !(s.clockThrough<s.effectiveTime)||s.effectiveTime-s.clockThrough>.021||
    s.workers.size()!=1||spatial_body_count()!=1)return -4;
 const auto& live=s.homeEncounterImpact;
 const auto& cut=s.encounterRetreat;
 const auto& cold=s.restoredEncounterWorker;
 if(live&&cut&&live->recovered&&cut->departed&&actor==double(live->worker)&&hit==double(cut->hit)&&
    cut->worker==live->worker&&cut->workerBody==live->workerBody&&cut->spawn==live->spawn&&
    nav_home_encounter_impact_current(actor,double(live->animal),double(live->spawn))==1&&
    yaw==live->pose[4]&&run==live->pose[9]&&walk==live->pose[10]&&carry==live->pose[11]&&budget==live->pose[14]){
  if(!s.gates.empty()&&(s.gates.size()!=1||!live->priorHome||
     live->priorHome->homeX!=homeX||live->priorHome->homeZ!=homeZ||live->priorHome->village!=uint64_t(village)))return -2;
  const RestoredEncounterWorker source{live->worker,live->workerBody,cut->hit,live->resultX,live->resultZ,
    yaw,run,walk,carry,budget,true};
  return declareEncounterHome(s,source,uint64_t(village),homeX,homeZ,live->priorHome->profile,.24);
 }
 if(s.gates.empty()&&cold&&cold->recovered&&nav_restored_encounter_worker_current(actor,double(cold->hit))==1&&
    yaw==cold->yaw&&run==cold->runPhase&&walk==cold->walkPhase&&carry==cold->carryPhase&&budget==cold->runRemaining){
  if(cold->approach?(!cut||!cut->departed||!cut->hit||hit!=double(cut->hit)||
    cut->worker!=cold->actor||cut->workerBody!=cold->body||cut->spawn!=cold->spawn):hit!=double(cold->hit))return -2;
  RestoredEncounterWorker source=*cold;source.hit=uint64_t(hit);
  return declareEncounterHome(s,source,uint64_t(village),homeX,homeZ,lazy_selected_context(),.24);
 }
 return -2;
}
static const RouteSlot* recoveredFlightApproach(const IntentState& s,const HomeEncounterImpact& q){
 const auto animal=s.activeIntents.find(q.animal);
 if(animal==s.activeIntents.end()||animal->second.slot!=q.animalSlot||animal->second.generation!=q.animalGeneration||
    animal->second.assignmentSequence!=q.animalAssignment||animal->second.retreat||
    !executionBindingCoherent(s,q.animalBody,q.animalSlot))return nullptr;
 const auto& route=s.routeSlots[q.animalSlot];const auto& permit=route.centerEncounter;
 if(!route.animalRouteBinding||!route.animalRouteBinding->source->attackCenter||!permit||permit->spawn!=q.spawn||
    permit->homeAssignment!=q.workerAssignment||permit->workerBody!=q.workerBody)return nullptr;
 return &route;
}
static const RestoredEncounterWorker* restoredFlightMember(const IntentState& s,const NativeHomeResourceRequest& source){
 const auto& worker=s.restoredEncounterWorker;
 if(!worker||!worker->flightHome||!worker->recovered||worker->actor!=source.actor||worker->body!=source.body||
    worker->spawn!=source.raidSpawnSequence||worker->hit!=source.flightRecoveryHit||worker->x!=source.x||worker->z!=source.z||
    worker->flightHome->village!=source.village||worker->flightHome->homeX!=source.homeX||worker->flightHome->homeZ!=source.homeZ)return nullptr;
 return &*worker;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_intent_recovered_flight_home(double session,double actor,double spawn,double hit,double yaw,double incapacitated){
 if(incapacitated!=0&&incapacitated!=1)return -1;
 auto& s=state();const auto& q=s.homeEncounterImpact;
 if(session!=double(s.session)||!integer(actor)||!integer(spawn)||!integer(hit)||hit<=spawn)return -1;
 if(spatial_world_biome()!=1||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||!s.causalClock||
    !(s.clockThrough<s.effectiveTime)||s.effectiveTime-s.clockThrough>.021)return -2;
 if(!q){
  const auto& source=s.restoredEncounterWorker;
  if(!source||!source->flightHome||!source->recovered||source->spawn!=uint64_t(spawn)||source->yaw!=yaw||s.encounterRetreat||
     nav_restored_encounter_worker_current(actor,hit)!=1)return -2;
  if(!restoredFlightApproachRoute(s,*source))return -2;
  const auto& gate=*source->flightHome;
  return declareEncounterHome(s,*source,gate.village,gate.homeX,gate.homeZ,lazy_selected_context(),.24,{},source->spawn,incapacitated==1);
 }
 if(!q->consumed||!q->recovered||!q->priorHome||
    q->worker!=uint64_t(actor)||q->spawn!=uint64_t(spawn)||q->hit!=uint64_t(hit)||yaw!=q->pose[4]||
    nav_home_encounter_impact_current(actor,double(q->animal),spawn)!=1||!recoveredFlightApproach(s,*q))return -2;
 const auto& old=*q->priorHome;
 const RestoredEncounterWorker source{q->worker,q->workerBody,uint64_t(hit),q->resultX,q->resultZ,
    yaw,q->pose[9],q->pose[10],q->pose[11],q->pose[14],true};
 return declareEncounterHome(s,source,old.village,old.homeX,old.homeZ,old.profile,.24,{},q->spawn,incapacitated==1);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_restore_encounter_home(double session,double actor,double hit,double village,
    double homeX,double homeZ,double exitRemaining,int count){
 auto& s=state();
 if(session!=double(s.session)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ)||
    !std::isfinite(exitRemaining)||exitRemaining<0||exitRemaining>.24||count<1||count>4096||
    s.attackRouteInput.size()!=size_t(count)*2)return -1;
 if(s.causalClock||s.executionEnabled||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    s.workers.size()!=1||spatial_body_count()!=1||!s.gates.empty()||spatial_execution_profile_kind()!=0)return -4;
 const auto& source=s.restoredEncounterWorker;
 if(!source||source->recovered||nav_restored_encounter_worker_current(actor,hit)!=1||
    s.attackRouteInput[s.attackRouteInput.size()-2]!=float(homeX)||s.attackRouteInput.back()!=float(homeZ))return -2;
 SpatialBodyView body;
 if(!spatialReadBody(source->body,body))return -2;
 double x=source->x,z=source->z;
 for(size_t i=0;i<s.attackRouteInput.size();i+=2){
  const float nx=s.attackRouteInput[i],nz=s.attackRouteInput[i+1];
  if(!coordinate(nx)||!coordinate(nz)||spatialWorkerFlightSegmentClear(x,z,nx,nz,body.r)!=1)return -3;
  x=nx;z=nz;
 }
 return declareEncounterHome(s,*source,uint64_t(village),homeX,homeZ,lazy_selected_context(),exitRemaining,s.attackRouteInput);
}
// Retarget a genuine live Idle. The immutable preceding settlement keeps its
// body association while the new semantic request awaits prepared resources.
// Its historical home flag is never rewritten and no body/route is recreated.
static std::shared_ptr<NativeHomeResourceRequest> homeFromSettlement(const IntentState& s,const ActiveIntent& intent){
 const auto& h=intent.settlementBinding->actual.header;
 auto request=std::make_shared<NativeHomeResourceRequest>();request->actor=intent.actor;request->session=s.session;
 request->body=s.workers.at(intent.actor).body;request->radius=h[12];request->bodyFlags=int(h[19]);request->profile=int(h[18]);request->at=s.effectiveTime;
 request->x=h[9];request->z=h[10];request->yaw=h[11];request->runPhase=h[13];request->walkPhase=h[14];request->carryPhase=h[15];request->runRemaining=h[16];
 return request;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_idle_home_request(double actor,double session,double settlementSequence,double village,double homeX,double homeZ){
 auto& s=state();if(!integer(actor)||session!=double(s.session)||!integer(settlementSequence)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;auto& intent=found->second;
 if(!intent.settlementBinding||intent.settlementBinding->settlementSequence!=uint64_t(settlementSequence)||!nativeSettlementBodyCurrent(s,intent))return -2;
 const auto& h=intent.settlementBinding->actual.header;
 if(h[21]||intent.task||intent.generation||intent.animal||intent.retreat||intent.delivery)return -2;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;return nativeHomeRequestBodyCurrent(s,intent)&&r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;}
 if(intent.home||intent.state!=PlanningState::StationaryActive)return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 auto& worker=s.workers.at(uint64_t(actor));if(worker.actionActive)return -2;
 auto request=homeFromSettlement(s,intent);request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;
 const auto owners=s.byTarget.find(intent.target);if(owners!=s.byTarget.end()){owners->second.erase(intent.actor);if(owners->second.empty())s.byTarget.erase(owners);}
 intent.target=0;intent.home=true;intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);intent.homeRequest=std::move(request);worker.eligible=false;
 intent.homeRequest->sequence=emitIntentChange(s,intent);s.entityRevision++;return 1;
}
// Retarget the actual finite stationary cycle, including a body moved by Idle.
// This replaces only the semantic goal. The same body and current cycle remain
// retained until the existing prepared Home route acquires its real boundary.
static int requestIdleCycleHome(double actor,double session,double cycleSequence,double village,double homeX,double homeZ,uint64_t raidSpawnSequence){
 auto& s=state();if(!integer(actor)||session!=double(s.session)||!integer(cycleSequence)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 // Retarget only the retained actor, as settlement17 Home already does.
 // The pending proposal keeps its ticket; an Idle successor becomes stale
 // through nativeIdleCycleCurrent, without revoking a foreign proposal.
 if(s.worldMutationPreview||s.proposalOpen)return -4;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;auto& intent=found->second;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;if(r.idleCycleSourceSequence!=uint64_t(cycleSequence)||r.raidSpawnSequence!=raidSpawnSequence||!nativeHomeRequestBodyCurrent(s,intent))return -2;return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;}
 if(!nativeIdleCycleCurrent(s,intent)||intent.idleCycle->binding->cycleSequence!=uint64_t(cycleSequence))return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 const auto& cycle=*intent.idleCycle->binding;auto request=std::make_shared<NativeHomeResourceRequest>();static_cast<NativeWorkerPoseResourceRequest&>(*request)=cycle.source;
 request->idleCycleSourceSequence=cycle.cycleSequence;request->initialIdleSourceSequence=cycle.body?cycle.body->bodySequence:0;
 request->raidSpawnSequence=raidSpawnSequence;
 request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
 intent.homeRequest=std::move(request);intent.home=true;intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);s.workers.at(intent.actor).eligible=false;
 intent.homeRequest->sequence=emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_idle_cycle_home_request(double actor,double session,double cycleSequence,double village,double homeX,double homeZ){
 return requestIdleCycleHome(actor,session,cycleSequence,village,homeX,homeZ,0);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_idle_cycle_flight_request(double actor,double session,double cycleSequence,double village,double homeX,double homeZ,double raidSpawnSequence){
 if(!integer(raidSpawnSequence))return -1;
 return requestIdleCycleHome(actor,session,cycleSequence,village,homeX,homeZ,uint64_t(raidSpawnSequence));
}
// The existing prepared suspension has already revoked moving22/23. Retarget
// its held native pose without creating a rest cycle or releasing its slot.
static int requestHeldWorkerHome(double actor,double session,double assignmentSequence,double generation,double village,double homeX,double homeZ,bool farm,uint64_t raidSpawnSequence=0){
 auto& s=state();if(!integer(actor)||session!=double(s.session)||!integer(assignmentSequence)||!integer(generation)||generation>double(UINT32_MAX)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 const auto& pending=s.barrierProposal;
 const bool farmContinuation=farm&&pending.pending&&pending.kind==23&&pending.farmArrivalRoute&&pending.farmArrivalRoute->header[1]==actor&&pending.farmArrivalRoute->farmArrivalHeldBinding;
 const auto* farmIdle=raidSpawnSequence&&farm&&pending.pending&&pending.kind==21&&pending.idleCycle&&pending.idleCycle->farmSource?&*pending.idleCycle:nullptr;
 if(pending.pending&&!farmContinuation&&!farmIdle||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;auto& intent=found->second;
 if(intent.homeRequest&&intent.homeRequest->raidSpawnSequence!=raidSpawnSequence)return -2;
 if(raidSpawnSequence&&intent.homeRequest){
  const auto& r=*intent.homeRequest;
  if((farm?r.farmArrivalSourceSequence:r.idleStrollSourceSequence)!=uint64_t(assignmentSequence)||
     (farm?r.farmArrivalSourceGeneration:r.idleStrollSourceGeneration)!=uint32_t(generation))return -2;
 }
 // A completed route owns a final pose, not a synthetic suspension. Its same
 // request remains idempotent after the executable corridor has been released.
 if(intent.homeRequest&&(farm?intent.homeRequest->completedFarmArrival:intent.homeRequest->completedIdleStroll)){const auto& r=*intent.homeRequest;if((farm?r.farmArrivalSourceSequence:r.idleStrollSourceSequence)!=uint64_t(assignmentSequence)||(farm?r.farmArrivalSourceGeneration:r.idleStrollSourceGeneration)!=uint32_t(generation)||!nativeHomeRequestBodyCurrent(s,intent))return -2;return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;}
 const bool completed=farm?nativeCompletedFarmArrivalBodyCurrent(s,intent):nativeCompletedIdleStrollBodyCurrent(s,intent);
 if(intent.assignmentSequence!=uint64_t(assignmentSequence)||intent.generation!=uint32_t(generation)||!(farm?nativeHeldFarmArrivalBodyCurrent(s,intent):nativeHeldIdleStrollBodyCurrent(s,intent,uint64_t(assignmentSequence),uint32_t(generation)))&&!completed)return -2;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;if(!nativeHomeRequestBodyCurrent(s,intent))return -2;return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;}
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 const auto& route=s.routeSlots[intent.slot];
 if(completed&&!farm&&!idleStrollCycleReleaseClear(s,route.reservationBody))return 0;
 // Only the exact retained Farm source can obsolete its own prepared successor.
 // Keep every other proposal and all source/body checks unchanged.
 if(farmContinuation){if(pending.farmArrivalRoute->farmArrivalHeldBinding!=route.farmArrivalBinding)return -4;clearWorldMutationProposal(s.barrierProposal);}
 const auto& pose=route.executionPose;SpatialBodyView body;if(!spatialReadBody(route.reservationBody,body))return -2;
 // A raid may take the completed Farm pose while its first Idle is pending.
 // Only the draft owned by this exact Farm binding can lose its ticket.
 if(farmIdle){
  const auto& source=farmIdle->source;
  if(!completed||farmIdle->farmSource!=route.farmArrivalBinding||source.kind!=23||source.actor!=intent.actor||
     source.session!=s.session||source.sequence!=intent.assignmentSequence||source.body!=route.reservationBody)return -4;
  clearWorldMutationProposal(s.barrierProposal);
 }
 auto request=std::make_shared<NativeHomeResourceRequest>();request->actor=intent.actor;request->session=s.session;request->body=route.reservationBody;request->profile=intent.profile;request->bodyFlags=body.flags;request->radius=route.radius;request->at=s.effectiveTime;
 request->x=pose[0];request->z=pose[1];request->yaw=pose[4];request->runPhase=pose[9];request->walkPhase=pose[10];request->carryPhase=pose[11];request->runRemaining=pose[14];request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;
 if(farm){request->farmArrivalSourceSequence=uint64_t(assignmentSequence);request->farmArrivalSourceGeneration=uint32_t(generation);}else{request->idleStrollSourceSequence=uint64_t(assignmentSequence);request->idleStrollSourceGeneration=uint32_t(generation);}
 request->raidSpawnSequence=raidSpawnSequence;
 request->completedFarmArrival=completed&&farm;request->completedIdleStroll=completed&&!farm;
 if(completed)releaseIntent(s,intent.actor,PlanningState::Cancelled,false);
 intent.homeRequest=std::move(request);intent.home=true;intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);
 // publish has no intervening intent event. The copied pose must already be
 // current when emit drains the old motor's stopped reservation.
 s.workers.at(intent.actor).eligible=false;intent.homeRequest->sequence=s.intentSequence+1;emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_idle_stroll_home_request(double actor,double session,double assignmentSequence,double generation,double village,double homeX,double homeZ){return requestHeldWorkerHome(actor,session,assignmentSequence,generation,village,homeX,homeZ,false);}
EMSCRIPTEN_KEEPALIVE int nav_intent_idle_stroll_flight_request(double actor,double session,double assignmentSequence,double generation,double village,double homeX,double homeZ,double event){
 if(!integer(event))return -1;
 return requestHeldWorkerHome(actor,session,assignmentSequence,generation,village,homeX,homeZ,false,uint64_t(event));
}
EMSCRIPTEN_KEEPALIVE int nav_intent_farm_arrival_home_request(double actor,double session,double assignmentSequence,double generation,double village,double homeX,double homeZ){return requestHeldWorkerHome(actor,session,assignmentSequence,generation,village,homeX,homeZ,true);}
// A genuinely completed Task can transfer its final native pose to the same
// Home request used by completed Farm/Idle. It is never a fabricated stop25.
static int requestCompletedTaskHome(double actor,double session,double assignment,
    double generation,double village,double homeX,double homeZ,uint64_t raidSpawnSequence){
  auto& s=state();
  if(!integer(actor)||session!=double(s.session)||!integer(assignment)||!integer(generation)||
     generation>double(UINT32_MAX)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
  const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
  auto& intent=found->second;
  if(intent.homeRequest){
    const auto& r=*intent.homeRequest;
    if(r.completedTaskSourceSequence!=uint64_t(assignment)||r.completedTaskSourceGeneration!=uint32_t(generation)||r.raidSpawnSequence!=raidSpawnSequence||!nativeHomeRequestBodyCurrent(s,intent))return -2;
    return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;
  }
  // The existing producer cancels an obsolete prepared25. Do not steal its
  // proposal slot or retarget while a late resource response still owns it.
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  const auto* route=executedTaskRoute(s,uint64_t(actor));
  if(!route||intent.assignmentSequence!=uint64_t(assignment)||intent.generation!=uint32_t(generation)||
     !intent.lease||intent.delivery||intent.actionBinding||intent.restoredActionSource||
     route->suspended||!route->reserved||route->pendingResources||!route->startBinding||
     route->executionPose[6]!=1||route->executionPose[15]!=0||route->executionPose[16]!=0)return -2;
  const auto worker=s.workers.find(intent.actor);const auto task=s.tasks.find(intent.task);
  SpatialBodyView body;
  if(worker==s.workers.end()||task==s.tasks.end()||task->second.assigned!=intent.actor||
     task->second.target!=intent.target||task->second.center!=worker->second.center||
     !worker->second.bodyBound||worker->second.body!=route->reservationBody||worker->second.actionActive||worker->second.inactiveSequence||
     !spatialReadBody(route->reservationBody,body)||body.kind!=0||body.r!=route->radius||
     worker->second.x!=body.x||worker->second.z!=body.z)return -2;
  if(!idleStrollCycleReleaseClear(s,route->reservationBody))return 0;
  const auto& pose=route->executionPose;
  auto request=std::make_shared<NativeHomeResourceRequest>();
  request->actor=intent.actor;request->session=s.session;request->village=uint64_t(village);
  request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
  request->body=route->reservationBody;request->radius=route->radius;request->profile=route->profile;request->bodyFlags=body.flags;
  request->x=pose[0];request->z=pose[1];request->yaw=pose[4];request->runPhase=pose[9];
  request->walkPhase=pose[10];request->carryPhase=pose[11];request->runRemaining=pose[14];
  request->completedTaskSourceSequence=uint64_t(assignment);request->completedTaskSourceGeneration=uint32_t(generation);
  request->raidSpawnSequence=raidSpawnSequence;
  task->second.assigned=0;
  releaseIntent(s,intent.actor,PlanningState::Cancelled,false);
  worker->second.eligible=false;
  intent.lease=false;intent.home=true;intent.state=PlanningState::AwaitingResources;
  intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);intent.approachRadius=0;
  intent.homeRequest=std::move(request);intent.homeRequest->sequence=s.intentSequence+1;
  emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_completed_task_home_request(double actor,double session,double assignment,
    double generation,double village,double homeX,double homeZ){
  return requestCompletedTaskHome(actor,session,assignment,generation,village,homeX,homeZ,0);
}

// Both sources retain the physical owner from their prepared Stop25.
static int requestStoppedTaskHome(double actor,double session,double assignment,
    double generation,double village,double homeX,double homeZ,uint64_t raidSpawnSequence,uint64_t carriedTarget=0){
  auto& s=state();
  if(!integer(actor)||session!=double(s.session)||!integer(assignment)||!integer(generation)||
     generation>double(UINT32_MAX)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end())return 0;
  auto& intent=found->second;
  if(intent.homeRequest){
    const auto& request=*intent.homeRequest;
    if(request.stoppedTaskSourceSequence!=uint64_t(assignment)||
       request.stoppedTaskSourceGeneration!=uint32_t(generation)||request.raidSpawnSequence!=raidSpawnSequence||
       !nativeHomeRequestBodyCurrent(s,intent)||s.routeSlots[intent.slot].stoppedDeliveryCrate!=carriedTarget)return -2;
    return request.village==uint64_t(village)&&request.homeX==homeX&&request.homeZ==homeZ?1:-3;
  }
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  if(intent.home||intent.state!=PlanningState::WaitingBlocked||!intent.target)return -2;
  SpatialBodyView body;
  const auto* route=carriedTarget?
    stoppedDeliveryHomeSource(s,intent,uint64_t(assignment),uint32_t(generation),carriedTarget,raidSpawnSequence,body):
    stoppedTaskHomeSource(s,intent,uint64_t(assignment),uint32_t(generation),body);
  if(!route)return -2;
  const auto task=s.tasks.find(intent.task);
  const auto worker=s.workers.find(intent.actor);
  if(!carriedTarget&&(!intent.task||!intent.lease||task==s.tasks.end()||task->second.assigned!=intent.actor||
     task->second.target!=intent.target||task->second.center!=worker->second.center))return -2;
  const auto& pose=route->executionPose;
  auto request=std::make_shared<NativeHomeResourceRequest>();
  request->actor=intent.actor;request->session=s.session;request->village=uint64_t(village);
  request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
  request->body=route->reservationBody;request->radius=route->radius;request->profile=route->profile;request->bodyFlags=body.flags;
  request->x=pose[0];request->z=pose[1];request->yaw=pose[4];request->runPhase=pose[9];
  request->walkPhase=pose[10];request->carryPhase=pose[11];request->runRemaining=pose[14];
  request->stoppedTaskSourceSequence=uint64_t(assignment);request->stoppedTaskSourceGeneration=uint32_t(generation);
  request->raidSpawnSequence=raidSpawnSequence;
  request->stoppedDeliveryCrate=carriedTarget;

  const auto taskOwners=s.byTask.find(intent.task);
  if(taskOwners!=s.byTask.end()){taskOwners->second.erase(intent.actor);if(taskOwners->second.empty())s.byTask.erase(taskOwners);}
  const auto targetOwners=s.byTarget.find(intent.target);
  if(targetOwners!=s.byTarget.end()){targetOwners->second.erase(intent.actor);if(targetOwners->second.empty())s.byTarget.erase(targetOwners);}
  if(carriedTarget){
    s.workers.at(intent.actor).eligible=false;
   intent.delivery=false;intent.carriedTarget=0;intent.restoredDelivery.reset();
  }else task->second.assigned=0;
  worker->second.eligible=false;
  intent.task=0;intent.target=0;intent.lease=false;intent.home=true;
  intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;
  intent.approachX=float(homeX);intent.approachZ=float(homeZ);intent.approachRadius=0;
  intent.homeRequest=std::move(request);
  intent.homeRequest->sequence=s.intentSequence+1;
  emitIntentChange(s,intent);s.entityRevision++;
  return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_stopped_task_home_request(double actor,double session,double assignment,
    double generation,double village,double homeX,double homeZ){
  return requestStoppedTaskHome(actor,session,assignment,generation,village,homeX,homeZ,0);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_stopped_delivery_flight_request(double actor,double session,double assignment,
    double generation,double crate,double village,double homeX,double homeZ,double event){
  if(!integer(event)||!integer(crate))return -1;
  return requestStoppedTaskHome(actor,session,assignment,generation,village,homeX,homeZ,uint64_t(event),uint64_t(crate));
}
// A restored waiting assignment never acquired a route in this session. Its
// bound, unreserved disc can declare Home without an invented Stop25.
EMSCRIPTEN_KEEPALIVE int nav_intent_restored_waiting_task_home(double actor,double session,double taskId,double targetId,
    double x,double z,double yaw,double run,double walk,double carry,double remaining,
    double village,double homeX,double homeZ,int declare){
  auto& s=state();
  if(!integer(actor)||session!=double(s.session)||!integer(taskId)||!integer(targetId)||
     !integer(village)||!coordinate(homeX)||!coordinate(homeZ)||(declare!=0&&declare!=1))return -1;
  const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
  auto& intent=found->second;
  // A provisional assignment has not moved the worker. Validate the pose
  // against its actual owner, whether that pose survived a reload or the
  // previous delivery. Do not infer ownership from a free route slot.
  std::array<double,5> motion;
  if(intent.settlementBinding){
    if(!nativeSettlementBodyCurrent(s,intent))return -2;
    const auto& h=intent.settlementBinding->actual.header;
    motion={h[11],h[13],h[14],h[15],h[16]};
  }else if(intent.heldIdleTaskSource){
    if(!nativeHeldIdleTaskBodyCurrent(s,intent))return -2;
    const auto& pose=*intent.heldIdleTaskSource;
    motion={pose.yaw,pose.runPhase,pose.walkPhase,pose.carryPhase,pose.runRemaining};
  }else if(intent.restoredWaitingTaskMotion)motion=*intent.restoredWaitingTaskMotion;
  else return 0;
  if(motion!=std::array<double,5>{yaw,run,walk,carry,remaining}||
     intent.task!=uint64_t(taskId)||intent.target!=uint64_t(targetId)||!intent.requiresResources||!intent.lease||
     intent.animal||intent.home||intent.delivery||intent.actionBinding||intent.restoredActionSource)return -2;
  const bool waiting=!intent.generation&&(intent.state==PlanningState::WaitingBlocked||intent.state==PlanningState::WaitingUnknown);
  const bool pending=intent.state==PlanningState::AwaitingResources&&
    pendingTaskRoute(session,intent.slot,intent.generation,double(intent.resourceRequestSequence));
  if(!waiting&&!pending)return -2;
  const auto worker=s.workers.find(intent.actor);const auto task=s.tasks.find(intent.task);SpatialBodyView body;
  if(worker==s.workers.end()||task==s.tasks.end()||task->second.assigned!=intent.actor||task->second.target!=intent.target||
     task->second.center!=worker->second.center||worker->second.eligible||worker->second.actionActive||worker->second.inactiveSequence||
     worker->second.x!=x||worker->second.z!=z)return -2;
  // Only an unbound Farm entrance can lend a bodyless pose to a Task.
  // Its lease and pending route were validated above. Preserve the original
  // request until physical admission, never an executable body with id zero.
  const auto* entrance=intent.heldIdleTaskSource&&!intent.heldIdleTaskSource->body?intent.heldIdleTaskSource.get():nullptr;
  if(!entrance&&(!worker->second.bodyBound||!worker->second.body||!spatialReadBody(worker->second.body,body)||body.kind!=0||
     !(body.flags&1)||(body.flags&2)||body.x!=x||body.z!=z||
     s.reservedBodies.count(worker->second.body)||s.suspendedBodies.count(worker->second.body)))return -2;
  if(!declare)return 1;
  if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
  auto request=std::make_shared<NativeHomeResourceRequest>();
  request->actor=intent.actor;request->session=s.session;request->village=uint64_t(village);
  request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
  request->profile=intent.profile;
  if(entrance)request->farmRequestSourceSequence=entrance->sequence;
  else {request->body=worker->second.body;request->radius=body.r;request->bodyFlags=body.flags;}
  request->x=x;request->z=z;request->yaw=yaw;request->runPhase=run;request->walkPhase=walk;
  request->carryPhase=carry;request->runRemaining=remaining;
  task->second.assigned=0;
  releaseIntent(s,intent.actor,PlanningState::Cancelled,false);
  intent.lease=false;intent.home=true;intent.state=PlanningState::AwaitingResources;
  intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);intent.approachRadius=0;
  intent.homeRequest=std::move(request);intent.homeRequest->sequence=s.intentSequence+1;
  emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_task_flight_request(double actor,double session,double assignment,
    double generation,double village,double homeX,double homeZ,double event,int stopped){
  if(!integer(event)||spatial_world_biome()!=1||(stopped!=0&&stopped!=1))return -1;
  if(stopped)return requestStoppedTaskHome(actor,session,assignment,generation,village,homeX,homeZ,uint64_t(event));
  return requestCompletedTaskHome(actor,session,assignment,generation,village,homeX,homeZ,uint64_t(event));
}
static std::shared_ptr<NativeHomeResourceRequest> flightFromAction(IntentState& s,const ActiveIntent& intent,
    const NativeTaskCancellationSource& source,double village,double homeX,double homeZ,double event,double actionSequence){
 const auto& row=source.values;const uint64_t body=uint64_t(row[9]);
 auto request=std::make_shared<NativeHomeResourceRequest>();
 request->actor=intent.actor;request->session=s.session;request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;
 request->at=s.effectiveTime;request->body=body;request->profile=int(intent.actionBinding->actual[22]);request->bodyFlags=int(row[19]);
 request->x=row[11];request->z=row[12];request->yaw=row[13];request->radius=row[14];
 request->runPhase=row[15];request->walkPhase=row[16];request->carryPhase=row[17];request->runRemaining=row[18];
 request->raidSpawnSequence=uint64_t(event);request->actionSourceSequence=uint64_t(actionSequence);

 return request;
}
static void replaceActionAtBirth(IntentState& s,ActiveIntent& intent,std::shared_ptr<NativeHomeResourceRequest> request){
 s.tasks.at(intent.task).assigned=0;
 releaseIntent(s,intent.actor,PlanningState::Cancelled,false);
 auto& worker=s.workers.at(intent.actor);worker.eligible=worker.actionActive=false;
 intent.lease=false;intent.home=true;intent.state=PlanningState::AwaitingResources;
 intent.approachKnown=true;intent.approachX=float(request->homeX);intent.approachZ=float(request->homeZ);
 intent.homeRequest=std::move(request);intent.homeRequest->sequence=emitIntentChange(s,intent);s.entityRevision++;
}
// A committed Repair action owns a stationary body, independently of the
// proposed wall restoration. A pending kind2 may be retired only by its owner.
EMSCRIPTEN_KEEPALIVE int nav_intent_repair_flight_request(double actor,double session,double actionSequence,
    double village,double homeX,double homeZ,double event,double repairTicket){
 auto& s=state();
 if(spatial_world_biome()!=1||!integer(actor)||session!=double(s.session)||!integer(actionSequence)||
    !integer(village)||!coordinate(homeX)||!coordinate(homeZ)||!integer(event)||!integer(repairTicket,true))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
 auto& intent=found->second;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;
  if(r.actionSourceSequence!=uint64_t(actionSequence)||r.raidSpawnSequence!=uint64_t(event)||!nativeHomeRequestBodyCurrent(s,intent))return -2;
  return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;
 }
 NativeTaskCancellationSource source;
 if(!captureTaskCancellationSource(s,intent,source)||source.values[1]!=15||source.values[6]!=actionSequence||
    intent.actionBinding->actual[9]!=4||s.effectiveTime<intent.actionBinding->actual[16])return -2;
 const auto& row=source.values;const uint64_t body=uint64_t(row[9]);
 if(s.reservedBodies.count(body)||s.suspendedBodies.count(body)||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto& p=s.barrierProposal;
 if(p.pending&&(p.kind!=2||double(p.session)!=session||double(p.ticket)!=repairTicket))return -4;

 auto request=flightFromAction(s,intent,source,village,homeX,homeZ,event,actionSequence);
 if(p.pending)clearWorldMutationProposal(s.barrierProposal);
 replaceActionAtBirth(s,intent,std::move(request));
 return 1;
}
// A pending13 owns an intent and possibly its first body, not a Farm corridor.
// Retarget that exact source as for a restored WALK, without inventing Idle.
static int requestPendingFarmHome(double actor,double session,double sourceSequence,double village,double homeX,double homeZ,uint64_t raidSpawnSequence){
 auto& s=state();if(!integer(actor)||session!=double(s.session)||!integer(sourceSequence)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;auto& intent=found->second;const auto worker=s.workers.find(uint64_t(actor));if(worker==s.workers.end())return -2;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;
  const bool current=r.body?nativeHomeRequestBodyCurrent(s,intent):intent.home&&intent.state==PlanningState::AwaitingResources&&!intent.task&&!intent.target&&!intent.generation&&intent.requiresResources&&!intent.lease&&r.actor==intent.actor&&r.session==s.session&&r.sequence==intent.resourceRequestSequence&&!worker->second.bodyBound&&!worker->second.body&&!worker->second.eligible&&!worker->second.actionActive&&!worker->second.inactiveSequence&&worker->second.x==r.x&&worker->second.z==r.z;
  if(!current||r.raidSpawnSequence!=raidSpawnSequence||r.farmRequestSourceSequence!=uint64_t(sourceSequence))return -2;return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;
 }
 if(!nativeFarmArrivalRequestCurrent(s,intent)||intent.farmArrivalRequest->sequence!=uint64_t(sourceSequence))return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 if(s.worldMutationPreview||s.proposalOpen)return -4;
 if(s.barrierProposal.pending){const auto& p=s.barrierProposal;
  if(p.kind!=23||!p.farmArrivalRoute||p.farmArrivalRoute->farmArrivalHeldSource||p.farmArrivalRoute->farmArrivalRequestSource!=intent.farmArrivalRequest)return -4;
  clearWorldMutationProposal(s.barrierProposal);
 }
 auto request=std::make_shared<NativeHomeResourceRequest>();static_cast<NativeWorkerPoseResourceRequest&>(*request)=*intent.farmArrivalRequest;
 request->raidSpawnSequence=raidSpawnSequence;request->farmRequestSourceSequence=uint64_t(sourceSequence);request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
 intent.farmArrivalRequest.reset();intent.homeRequest=std::move(request);intent.home=true;intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);worker->second.eligible=false;
 intent.homeRequest->sequence=emitIntentChange(s,intent);s.entityRevision++;return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_intent_pending_farm_home_request(double actor,double session,double sequence,double village,double x,double z){
 return requestPendingFarmHome(actor,session,sequence,village,x,z,0);
}
// Game supplies the confirmed RaidSpawned event. Only the named pending Farm
// or its acquired stationary endpoint may lend this request its actual body.
EMSCRIPTEN_KEEPALIVE int nav_intent_farm_flight_request(double actor,double session,double sequence,double generation,double village,double x,double z,double raidSpawnSequence){
 if(!integer(raidSpawnSequence)||!integer(generation,true)||generation>double(UINT32_MAX))return -1;
 if(!generation)return requestPendingFarmHome(actor,session,sequence,village,x,z,uint64_t(raidSpawnSequence));
 return requestHeldWorkerHome(actor,session,sequence,generation,village,x,z,true,uint64_t(raidSpawnSequence));
}
// A genuine initial Idle may expire before graphics, or even its first body,
// have been admitted. Retarget that semantic source on the same intent owner.
static int requestInitialIdleHome(double actor,double session,double sourceSequence,double village,double homeX,double homeZ,uint64_t raidSpawnSequence){
 auto& s=state();if(!integer(actor)||session!=double(s.session)||!integer(sourceSequence)||!integer(village)||!coordinate(homeX)||!coordinate(homeZ))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;auto& intent=found->second;
 const auto worker=s.workers.find(uint64_t(actor));if(worker==s.workers.end())return -2;
 if(intent.homeRequest){const auto& r=*intent.homeRequest;
  const bool current=r.body?nativeHomeRequestBodyCurrent(s,intent):intent.home&&intent.state==PlanningState::AwaitingResources&&!intent.task&&!intent.target&&!intent.generation&&intent.requiresResources&&!intent.lease&&r.actor==intent.actor&&r.session==s.session&&r.sequence==intent.resourceRequestSequence&&!worker->second.bodyBound&&!worker->second.body&&!worker->second.eligible&&!worker->second.actionActive&&!worker->second.inactiveSequence&&worker->second.x==r.x&&worker->second.z==r.z;
  if(!current||r.initialIdleSourceSequence!=uint64_t(sourceSequence)||r.raidSpawnSequence!=raidSpawnSequence)return -2;
  return r.village==uint64_t(village)&&r.homeX==homeX&&r.homeZ==homeZ?1:-3;
 }
 const NativeWorkerPoseResourceRequest* held=nullptr;
 if(nativeInitialIdleRequestCurrent(s,intent)&&intent.initialIdleRequest->sequence==uint64_t(sourceSequence))held=intent.initialIdleRequest.get();
 else if(nativeInitialIdleBodyCurrent(s,intent)&&intent.state==PlanningState::StationaryActive&&intent.initialIdleBodyBinding->bodySequence==uint64_t(sourceSequence))held=intent.initialIdleBodyBinding->source.get();
 if(!held)return -2;
 for(const auto& [id,task]:s.tasks)if(task.assigned==uint64_t(actor))return -2;
 if(raidSpawnSequence){
  if(!held->body)return -2;
  if(s.worldMutationPreview||s.proposalOpen)return -4;
  auto& p=s.barrierProposal;
  if(p.pending){
   const bool pendingBody=intent.initialIdleRequest&&p.kind==20&&p.initialIdleBody&&
     p.initialIdleBody->source==intent.initialIdleRequest&&!p.initialIdleBody->cancellationSource;
   const bool firstCycle=intent.initialIdleBodyBinding&&p.kind==21&&p.idleCycle&&
     p.idleCycle->body==intent.initialIdleBodyBinding&&!p.idleCycle->previousCycle&&
     p.idleCycle->source.kind==20&&p.idleCycle->source.sequence==uint64_t(sourceSequence);
   if(!pendingBody&&!firstCycle)return -4;
   clearWorldMutationProposal(p);
  }
 }
 auto request=std::make_shared<NativeHomeResourceRequest>();static_cast<NativeWorkerPoseResourceRequest&>(*request)=*held;
 request->initialIdleSourceSequence=uint64_t(sourceSequence);request->raidSpawnSequence=raidSpawnSequence;request->village=uint64_t(village);request->homeX=homeX;request->homeZ=homeZ;request->at=s.effectiveTime;
 intent.initialIdleRequest.reset();intent.homeRequest=std::move(request);intent.home=true;intent.state=PlanningState::AwaitingResources;intent.approachKnown=true;intent.approachX=float(homeX);intent.approachZ=float(homeZ);worker->second.eligible=false;
 intent.homeRequest->sequence=emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_initial_idle_home_request(double actor,double session,double sourceSequence,double village,double homeX,double homeZ){
 return requestInitialIdleHome(actor,session,sourceSequence,village,homeX,homeZ,0);
}
EMSCRIPTEN_KEEPALIVE int nav_intent_initial_idle_flight_request(double actor,double session,double sourceSequence,double village,double homeX,double homeZ,double event){
 if(!integer(event))return -1;
 return requestInitialIdleHome(actor,session,sourceSequence,village,homeX,homeZ,uint64_t(event));
}
EMSCRIPTEN_KEEPALIVE int nav_home_request_snapshot(double actor,double ticket){
 auto& s=state();s.homeRequestResult.fill(0);if(!integer(actor)||!integer(ticket,true))return 0;
 if(ticket){const auto& p=s.barrierProposal;return p.pending&&p.kind==18&&p.home&&actor==p.home->header[1]&&ticket==double(p.ticket)&&snapshotHomeRequest(s,p.home->homeRequestSource.get())?1:0;}
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
 const auto& intent=found->second;if(intent.homeRequest)return nativeHomeRequestBodyCurrent(s,intent)&&snapshotHomeRequest(s,intent.homeRequest.get())?1:0;
 return nativeHomeBodyCurrent(s,intent)&&snapshotHomeRequest(s,s.routeSlots[intent.slot].homeBinding->requestSource.get())?1:0;
}
EMSCRIPTEN_KEEPALIVE const double* nav_home_request_ptr(){return state().homeRequestResult.data();}
// Bodyless Farm-origin Home is observable but is never an executable request.
EMSCRIPTEN_KEEPALIVE int nav_home_declaration_snapshot(double actor){
 auto& s=state();s.homeRequestResult.fill(0);if(!integer(actor))return 0;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end()||!nativeUnboundFarmHomeCurrent(s,found->second))return 0;
 const auto& r=*found->second.homeRequest;
 s.homeRequestResult={r.raidSpawnSequence?2.:1.,double(r.actor),double(r.session),double(r.sequence),r.at,double(r.village),r.homeX,r.homeZ,r.x,r.z,r.yaw,r.runPhase,r.walkPhase,r.carryPhase,r.runRemaining,double(r.profile),0,0,0};return 1;
}
// Same ownership checks as the associated 19-field pose snapshot. Legacy
// requests keep their original wire format. A zero return grants no flight.
EMSCRIPTEN_KEEPALIVE double nav_home_flight_event(double actor,double ticket){
 if(nav_home_request_snapshot(actor,ticket)!=1&&(ticket||nav_home_declaration_snapshot(actor)!=1))return 0;
 const auto& s=state();
 if(ticket)return double(s.barrierProposal.home->homeRequestSource->raidSpawnSequence);
 const auto& intent=s.activeIntents.at(uint64_t(actor));
 const auto& request=intent.homeRequest?intent.homeRequest:s.routeSlots[intent.slot].homeBinding->requestSource;
 return request?double(request->raidSpawnSequence):0;
}
EMSCRIPTEN_KEEPALIVE double nav_home_recovery_event(double actor,double ticket){
 if(nav_home_request_snapshot(actor,ticket)!=1)return 0;
 const auto& s=state();
 if(ticket)return double(s.barrierProposal.home->homeRequestSource->recoveryHit);
 const auto& intent=s.activeIntents.at(uint64_t(actor));
 const auto& request=intent.homeRequest?intent.homeRequest:s.routeSlots[intent.slot].homeBinding->requestSource;
 return request?double(request->recoveryHit):0;
}
extern "C" EMSCRIPTEN_KEEPALIVE double nav_home_flight_recovery_event(double actor,double ticket){
 if(nav_home_request_snapshot(actor,ticket)!=1)return 0;
 const auto& s=state();
 if(ticket)return double(s.barrierProposal.home->homeRequestSource->flightRecoveryHit);
 const auto& intent=s.activeIntents.at(uint64_t(actor));
 const auto& request=intent.homeRequest?intent.homeRequest:s.routeSlots[intent.slot].homeBinding->requestSource;
 return request?double(request->flightRecoveryHit):0;
}
EMSCRIPTEN_KEEPALIVE double nav_home_recovery_exit(double actor,double ticket){
 if(nav_home_request_snapshot(actor,ticket)!=1)return -1;
 const auto& s=state();
 if(ticket)return s.barrierProposal.home->homeRequestSource->recoveryExit;
 const auto& intent=s.activeIntents.at(uint64_t(actor));
 const auto& request=intent.homeRequest?intent.homeRequest:s.routeSlots[intent.slot].homeBinding->requestSource;
 return request&&(request->recoveryHit||request->flightRecoveryHit)?request->recoveryExit:-1;
}
static const NativeHomeResourceRequest* currentHomeFlightSource(double actor,double sequence,double event){
 const auto& s=state();
 if(!integer(actor)||!integer(sequence)||!integer(event))return nullptr;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return nullptr;
 const auto& request=found->second.homeRequest;
 return request&&double(request->sequence)==sequence&&double(request->raidSpawnSequence)==event&&
   nativeHomeRequestBodyCurrent(s,found->second)?request.get():nullptr;
}

static bool farmBirthContactSources(const IntentState& s,const FarmBirthContact& proof){
 const auto worker=s.activeIntents.find(proof.home->actor);
 if(worker==s.activeIntents.end()||worker->second.homeRequest!=proof.home||
    !nativeHomeRequestBodyCurrent(s,worker->second)||s.activeIntents.count(proof.animal)||
    spatial_body_count()!=2||executionWorldStamp()!=proof.world)return false;
 SpatialBodyView animal;
 return spatialReadBody(proof.animalBody,animal)&&animal.kind==1&&animal.flags==1&&
    animal.x==proof.animalX&&animal.z==proof.animalZ&&animal.r==proof.animalRadius&&
    std::hypot(proof.home->x-animal.x,proof.home->z-animal.z)<proof.home->radius+animal.r;
}

// Stop24 already holds the Farm body. Bind the overlapping birth and its push
// to the upcoming substep while that Home request still owns the worker.
EMSCRIPTEN_KEEPALIVE int nav_farm_birth_contact_prepare(double session,double worker,double request,double spawn,double animal,double body,
    double at,double x,double z,double resultX,double resultZ){
 auto& s=state();
 if(session!=double(s.session)||!integer(worker)||!integer(request)||!integer(spawn)||!integer(animal)||animal==worker||!integer(body)||
    !std::isfinite(at)||at<=s.effectiveTime||at-s.effectiveTime>.021||!coordinate(resultX)||!coordinate(resultZ))return -1;
 if(s.farmBirthContact||s.homeEncounterImpact||s.restoredEncounterWorker||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(spatial_world_biome()!=1||!s.gates.empty()||s.workers.size()!=1||s.activeIntents.size()!=1||!s.causalClock||s.clockPaused||
    s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence)return -2;
 const auto* home=currentHomeFlightSource(worker,request,spawn);
 if(!home||!home->farmArrivalSourceSequence||home->completedFarmArrival||home->at!=s.effectiveTime||
    home->x!=x||home->z!=z||home->body==uint64_t(body))return -2;
 SpatialBodyView peer;
 if(!spatialReadBody(uint64_t(body),peer)||peer.r!=1.1)return -2;
 const FarmBirthContact proof{s.activeIntents.at(uint64_t(worker)).homeRequest,uint64_t(animal),uint64_t(body),
   s.intentSequence,s.clockSequence,s.effectiveTime,at,peer.x,peer.z,peer.r,resultX,resultZ,executionWorldStamp()};
 if(!farmBirthContactSources(s,proof))return -2;
 if(spatial_execution_segment_clear(x,z,resultX,resultZ,home->radius)!=1)return -3;
 s.farmBirthContact=proof;
 return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_contact_consume(double session,double worker,double request,double spawn,double animal,double body,
    double at,double x,double z,double resultX,double resultZ,double hit){
 auto& s=state();auto& proof=s.farmBirthContact;
 if(!proof||proof->hit||!integer(hit)||hit<=spawn||session!=double(s.session)||worker!=double(proof->home->actor)||
    request!=double(proof->home->sequence)||spawn!=double(proof->home->raidSpawnSequence)||animal!=double(proof->animal)||
    body!=double(proof->animalBody)||at!=proof->at||x!=proof->home->x||z!=proof->home->z||resultX!=proof->resultX||resultZ!=proof->resultZ||
    s.effectiveTime!=at||s.clockThrough!=proof->from||s.clockSequence!=proof->clockSequence||s.intentSequence!=proof->intentSequence||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||!farmBirthContactSources(s,*proof))return -2;
 SpatialBodyView before;
 if(!spatialReadBody(proof->home->body,before)||spatial_execution_segment_clear(x,z,resultX,resultZ,before.r)!=1)return -3;
 if(!spatialMoveBodyFromIntent(proof->home->body,resultX,resultZ))return -2;
 auto after=before;after.x=resultX;after.z=resultZ;
 updateResidencyPinRevision(s,&before,&after);
 auto& nativeWorker=s.workers.at(proof->home->actor);nativeWorker.x=resultX;nativeWorker.z=resultZ;
 auto& intent=s.activeIntents.at(proof->home->actor);
 releaseRoute(s,intent);intent.homeRequest.reset();intent.state=PlanningState::NeedsPlan;
 proof->hit=uint64_t(hit);emitIntentChange(s,intent);s.entityRevision++;
 return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_contact_current(double worker,double body,double hit){
 const auto& s=state();const auto& proof=s.farmBirthContact;
 if(!proof||!proof->hit||worker!=double(proof->home->actor)||body!=double(proof->home->body)||hit!=double(proof->hit))return 0;
 const auto found=s.activeIntents.find(proof->home->actor);
 SpatialBodyView physical;
 return found!=s.activeIntents.end()&&found->second.state==PlanningState::NeedsPlan&&!found->second.generation&&!found->second.homeRequest&&
    !s.reservedBodies.count(proof->home->body)&&!s.suspendedBodies.count(proof->home->body)&&
    spatialReadBody(proof->home->body,physical)&&physical.kind==0&&physical.x==proof->resultX&&physical.z==proof->resultZ?1:-2;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_get_up_prepare(double session,double worker,double hit,double attack,
    double ticket,double at,double x,double z,double yaw){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(!birth||birth->rootExit||session!=double(s.session)||worker!=double(birth->home->actor)||
    hit!=double(birth->hit)||!integer(attack)||!integer(ticket)||!std::isfinite(at)||!coordinate(x)||!coordinate(z)||yaw!=birth->home->yaw||
    !farmBirthGetUpStrike(s,*birth,uint64_t(attack),uint64_t(ticket),at))return -2;
 if(s.effectiveTime>=birth->getUpEnd||at<birth->getUpEnd||at<=s.effectiveTime||at-s.effectiveTime>.021||
    s.clockThrough!=s.effectiveTime||s.clockIntentSequence!=s.intentSequence||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 SpatialBodyView body;
 if(!spatialReadBody(birth->home->body,body)||std::hypot(x-body.x,z-body.z)>.7||
    spatial_execution_segment_clear(body.x,body.z,x,z,body.r)!=1)return -3;
 const auto& animal=s.activeIntents.at(birth->animal);
 birth->rootExit=FarmBirthContact::RootExit{uint64_t(attack),uint64_t(ticket),animal.assignmentSequence,
    s.clockSequence,s.intentSequence,at,x,z,yaw};
 return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_get_up_commit(double session,double worker,double hit,double attack,
    double ticket,double at,double x,double z,double yaw){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(!birth||!birth->rootExit||session!=double(s.session)||worker!=double(birth->home->actor)||hit!=double(birth->hit))return -2;
 auto& root=*birth->rootExit;
 if(root.consumed||attack!=double(root.attack)||ticket!=double(root.ticket)||at!=root.at||at!=s.effectiveTime||
    s.clockThrough>=at||s.clockSequence!=root.clock||s.intentSequence!=root.intents||x!=root.x||z!=root.z||yaw!=root.yaw||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    !farmBirthGetUpStrike(s,*birth,root.attack,root.ticket,at)||s.activeIntents.at(birth->animal).assignmentSequence!=root.assignment)return -2;
 SpatialBodyView before;
 if(!spatialReadBody(birth->home->body,before)||spatial_execution_segment_clear(before.x,before.z,x,z,before.r)!=1)return -3;
 if(!spatialMoveBodyFromIntent(birth->home->body,x,z))return -2;
 SpatialBodyView after=before;after.x=x;after.z=z;updateResidencyPinRevision(s,&before,&after);
 auto& person=s.workers.at(birth->home->actor);person.x=x;person.z=z;
 birth->resultX=x;birth->resultZ=z;root.consumed=true;s.entityRevision++;
 return 1;
}

EMSCRIPTEN_KEEPALIVE int nav_farm_birth_get_up_home(double session,double worker,double hit,double at){
 auto& s=state();auto& birth=s.farmBirthContact;
 if(!birth||!birth->rootExit||!birth->rootExit->consumed||birth->flightHome||
    session!=double(s.session)||worker!=double(birth->home->actor)||hit!=double(birth->hit))return -2;
 const auto& root=*birth->rootExit;const auto& home=*birth->home;
 if(at!=root.at||at!=s.effectiveTime||s.clockThrough>=at||
    nav_farm_birth_contact_current(worker,double(home.body),hit)!=1||
    !farmBirthGetUpStrike(s,*birth,root.attack,root.ticket,at))return -2;
 const RestoredEncounterWorker source{home.actor,home.body,birth->hit,root.x,root.z,root.yaw,
   home.runPhase,home.walkPhase,home.carryPhase,home.runRemaining,true};
 const int status=declareEncounterHome(s,source,home.village,home.homeX,home.homeZ,home.profile,.24,{},home.raidSpawnSequence);
 if(status==1)birth->flightHome=s.activeIntents.at(home.actor).homeRequest;
 return status;
}

// Freeze the body at the executed pose while the next Home is prepared. This
// proves the existing motor against the stationary body before releasing the
// crossing reservation. Releasing it must preserve that exact motor program.
static bool gatedHomeFlightGateCut(IntentState& s,const RouteSlot& route,uint32_t slot){
 if(s.gates.empty())return !route.gateAdmitted&&route.gateReservations.empty();
 // A restored route past its last crossing has no gate lease. Still check
 // every resident motor against the executed pose before releasing the slot.
 if(route.gateReservations.empty()?route.gateAdmitted:!gateRouteBindingsCoherent(s,route,slot))return false;
 SpatialBodyView body;if(!spatialReadBody(route.reservationBody,body))return false;
 const auto& pose=route.executionPose;const double at=s.effectiveTime;
 for(const auto& [id,gate]:s.gates){
  if(!gate.mesh||gate.status!=0)return false;
  const bool moving=gateMotionPending(gate,at)||gateOpening(gate,at)!=gate.target;
  const auto lease=gate.crossings.find(route.actor);
  if(!moving&&clearOfGateEnvelope(gate,pose[0],pose[1],route.radius)&&
     (lease==gate.crossings.end()||lease->second.until<=at))continue;
  int mask;
  // An open leaf can keep its motor ahead of a certified crossing while
  // Home is stopped. The successor will prove and acquire its own crossing.
  if(gate.target!=1||lease==gate.crossings.end()||
     std::find(route.gateReservations.begin(),route.gateReservations.end(),id)==route.gateReservations.end()||
     at>lease->second.until||
     !gateStaticProofCurrent(s)||gateMechanismSegment(gate,body,pose[0],pose[1],pose[0],pose[1],mask,7)!=1)return false;
  if(gateOpening(gate,at)!=1&&spatialNativePolygonDistance(gate.closed.data(),int(gate.closed.size()/2),
       pose[0],pose[1],pose[0],pose[1])<=route.radius)return false;
 }
 return true;
}
static std::shared_ptr<NativeHomeResourceRequest> movingHomeAtBirth(IntentState& s,const ActiveIntent& intent,uint64_t event,bool repeatFlight=false){
 if(!nativeHomeBodyCurrent(s,intent))return {};
 const auto& route=s.routeSlots[intent.slot];
 const auto& pose=route.executionPose;
 if((repeatFlight?route.motionFlags!=2:route.motionFlags!=0)||pose[6]||pose!=sampleRouteTiming(route,s.effectiveTime)||
    !gatedHomeFlightGateCut(s,route,intent.slot))return {};
 const auto source=homeRouteSourceView(route.homeBinding->source.get(),route.homeBinding->requestSource.get());
 auto request=std::make_shared<NativeHomeResourceRequest>();
 request->actor=intent.actor;request->session=s.session;request->village=source.village;
 request->homeX=source.homeX;request->homeZ=source.homeZ;request->at=s.effectiveTime;
 request->body=route.reservationBody;request->radius=route.radius;request->profile=route.profile;
 request->bodyFlags=source.bodyFlags;
 request->x=pose[0];request->z=pose[1];request->yaw=pose[4];request->runPhase=pose[9];
 request->walkPhase=pose[10];request->carryPhase=pose[11];request->runRemaining=pose[14];
 request->raidSpawnSequence=uint64_t(event);request->homeFlightSourceSequence=intent.assignmentSequence;
 request->homeFlightSourceGeneration=intent.generation;
 return request;
}
static void replaceCivilReturn(IntentState& s,ActiveIntent& intent,std::shared_ptr<NativeHomeResourceRequest> request){
 releaseIntent(s,intent.actor,PlanningState::AwaitingResources,false,!s.gates.empty());
 request->sequence=s.intentSequence+1;intent.homeRequest=std::move(request);
 emitIntentChange(s,intent);s.entityRevision++;
}
// Only a live independent, uninjured raid return is handled here.
// Capture the original owner before releaseIntent discards the route.
bool replaceConflictedFlightHome(IntentState& s,ActiveIntent& intent){
 if(!intent.home||intent.slot>=s.routeSlots.size())return false;
 const auto& route=s.routeSlots[intent.slot];
 if(!route.homeBinding)return false;
 const auto source=route.homeBinding->requestSource;
 if(!source||!source->raidSpawnSequence||!source->independentFlight||source->incapacitated||
    source->recoveryHit||source->flightRecoveryHit||source->stoppedDeliveryCrate||
    source->restoredRaidFlight||!source->restoredHomePath.empty())return false;
 auto request=movingHomeAtBirth(s,intent,source->raidSpawnSequence,true);
 if(!request)return false;
 request->independentFlight=source->independentFlight;
 replaceCivilReturn(s,intent,std::move(request));
 return true;
}
static std::shared_ptr<NativeHomeResourceRequest> flightFromCivil(IntentState& s,const ActiveIntent& intent,
    const double* row,double event){
 if(row[6]!=double(intent.carriedTarget)||bool(row[6])!=intent.delivery)return {};
 auto request=std::make_shared<NativeHomeResourceRequest>();
 if(intent.homeRequest){
  const auto& home=*intent.homeRequest;
  if(!nativeHomeRequestBodyCurrent(s,intent)||home.raidSpawnSequence||home.recoveryHit||home.flightRecoveryHit||
     row[1]!=double(home.body)||row[2]!=double(home.sequence)||row[3]!=double(home.village)||
     row[4]!=home.homeX||row[5]!=home.homeZ||row[6])return {};
  static_cast<NativeWorkerPoseResourceRequest&>(*request)=home;
 }else if(intent.idleCycle){
  if(!nativeIdleCycleCurrent(s,intent))return {};
  const auto& cycle=*intent.idleCycle->binding;
  if(row[2]!=double(cycle.cycleSequence)||row[1]!=double(cycle.source.body))return {};
  static_cast<NativeWorkerPoseResourceRequest&>(*request)=cycle.source;
 }else if(intent.settlementBinding){
  const auto& binding=*intent.settlementBinding;
  const auto& h=binding.actual.header;
  if(intent.state!=PlanningState::StationaryActive||!nativeSettlementBodyCurrent(s,intent)||
     row[1]!=h[2]||row[2]!=double(binding.settlementSequence)||
     (h[21]&&(row[3]!=h[21]||row[4]!=h[22]||row[5]!=h[23])))return {};
  request=homeFromSettlement(s,intent);
 }else if(restoredDeliveryBodyCurrent(s,intent)){
  const auto& r=*intent.restoredDelivery;
  if(row[2]!=double(r.sequence)||row[1]!=double(r.body))return {};
  static_cast<NativeWorkerPoseResourceRequest&>(*request)=r;
 }else{
  if(row[2]!=double(intent.assignmentSequence))return {};
  if(intent.delivery ? !nativeDeliveryBodyCurrent(s,intent) :
     !nativeFarmArrivalBodyCurrent(s,intent)&&!currentIdleStroll(double(intent.actor)))return {};
  const auto& route=s.routeSlots[intent.slot];const auto& pose=route.executionPose;SpatialBodyView body;
  if(row[1]!=double(route.reservationBody)||pose!=sampleRouteTiming(route,s.effectiveTime)||
     !gatedHomeFlightGateCut(s,route,intent.slot)||!spatialReadBody(route.reservationBody,body))return {};
  request->actor=intent.actor;request->session=s.session;request->body=route.reservationBody;
  request->radius=route.radius;request->profile=route.profile;request->bodyFlags=body.flags;
  request->x=pose[0];request->z=pose[1];request->yaw=pose[4];request->runPhase=pose[9];
  request->walkPhase=pose[10];request->carryPhase=pose[11];request->runRemaining=pose[14];
 }
 request->at=s.effectiveTime;request->village=uint64_t(row[3]);request->homeX=row[4];request->homeZ=row[5];
 request->raidSpawnSequence=uint64_t(event);request->civilSourceSequence=uint64_t(row[2]);
 return request;
}
// Each row identifies a civil program and its actual refuge. Positions,
// body, clock and eligibility are read back from the native owner.
EMSCRIPTEN_KEEPALIVE double* nav_intent_home_flight_sources(int count){
 auto& s=state();s.flightSourceInput.clear();
 if(count<=0||size_t(count)>s.activeIntents.size())return nullptr;
 s.flightSourceInput.resize(size_t(count)*7);
 return s.flightSourceInput.data();
}
// At raid birth nobody is left stationary on a civil route. Validate the
// complete cut before revoking any slot, then evaluate stopped reservations.
EMSCRIPTEN_KEEPALIVE int nav_intent_home_flight_group(double session,double event,int count){
 auto& s=state();std::vector<double> actions;actions.swap(s.flightSourceInput);
 if(session!=double(s.session)||!integer(event)||count<1||size_t(count)!=s.activeIntents.size())return -1;
 // Route execution may be off when every acquired body is stationary.
 if(s.drainingStops||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    spatial_body_count()!=count)return -4;
 std::map<uint64_t,std::shared_ptr<NativeHomeResourceRequest>> stationary;
 for(size_t i=0;i<actions.size();i+=7){
  const auto* row=actions.data()+i;
  if(!integer(row[0])||!integer(row[1])||!integer(row[2])||!integer(row[3])||!coordinate(row[4])||!coordinate(row[5]))return -1;
  auto it=s.activeIntents.find(uint64_t(row[0]));NativeTaskCancellationSource source;
  if(it==s.activeIntents.end()||stationary.count(it->first)||!integer(row[6],true))return -2;
  if(!it->second.actionBinding||row[6]){
   const auto source=flightFromCivil(s,it->second,row,event);if(!source)return -2;
   stationary.emplace(it->first,source);continue;
  }
  if(!captureTaskCancellationSource(s,it->second,source)||source.values[1]!=15||source.values[6]!=row[2]||source.values[9]!=row[1]||
     s.reservedBodies.count(uint64_t(row[1]))||s.suspendedBodies.count(uint64_t(row[1])))return -2;
  stationary.emplace(it->first,flightFromAction(s,it->second,source,row[3],row[4],row[5],event,row[2]));
 }
 std::vector<std::shared_ptr<NativeHomeResourceRequest>> requests;
 for(const auto& [id,intent]:s.activeIntents){
  auto it=stationary.find(id);
  auto request=it==stationary.end()?movingHomeAtBirth(s,intent,uint64_t(event)):it->second;
  if(!request||!s.workers.count(id)||(it==stationary.end()&&s.routeSlots[intent.slot].homeBinding->requestSource&&
    s.routeSlots[intent.slot].homeBinding->requestSource->raidSpawnSequence))return -2;
  request->independentFlight=true;requests.push_back(std::move(request));
 }
 s.drainingStops=true;
 for(auto& request:requests){
  auto& intent=s.activeIntents.at(request->actor);
  if(request->actionSourceSequence)replaceActionAtBirth(s,intent,std::move(request));
  else if(request->civilSourceSequence){
   releaseIntent(s,intent.actor,PlanningState::AwaitingResources,false,!s.gates.empty());
   s.workers.at(intent.actor).eligible=false;
   intent.delivery=false;intent.carriedTarget=0;intent.restoredDelivery.reset();
   intent.lease=false;intent.home=true;intent.approachKnown=true;
   intent.approachX=float(request->homeX);intent.approachZ=float(request->homeZ);intent.approachRadius=0;
   request->sequence=s.intentSequence+1;intent.homeRequest=std::move(request);
   emitIntentChange(s,intent);s.entityRevision++;
  }else replaceCivilReturn(s,intent,std::move(request));
 }
 s.drainingStops=false;drainStoppedReservations(s);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_home_flight_request(double actor,double session,double assignment,
    double generation,double event){
 auto& s=state();
 if(!integer(actor)||session!=double(s.session)||!integer(assignment)||!integer(generation)||
    generation>double(UINT32_MAX)||!integer(event))return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    !homeFlightRoster(s,uint64_t(actor))||spatial_body_count()!=1)return -4;
 const auto found=s.activeIntents.find(uint64_t(actor));
 if(found==s.activeIntents.end())return 0;
 auto& intent=found->second;
 if(intent.homeRequest){
  const auto& r=*intent.homeRequest;
  return r.homeFlightSourceSequence==uint64_t(assignment)&&r.homeFlightSourceGeneration==uint32_t(generation)&&
    r.raidSpawnSequence==uint64_t(event)&&r.at==s.effectiveTime&&nativeHomeRequestBodyCurrent(s,intent)?1:-2;
 }
 if(!s.executionEnabled||intent.assignmentSequence!=uint64_t(assignment)||intent.generation!=uint32_t(generation))return -2;
 auto request=movingHomeAtBirth(s,intent,uint64_t(event));if(!request)return -2;
 replaceCivilReturn(s,intent,std::move(request));return 1;
}
EMSCRIPTEN_KEEPALIVE double nav_home_flight_from_home(double actor,double ticket){
 if(nav_home_request_snapshot(actor,ticket)!=1)return 0;
 const auto& s=state();
 if(ticket)return double(s.barrierProposal.home->homeRequestSource->homeFlightSourceSequence);
 const auto& intent=s.activeIntents.at(uint64_t(actor));
 const auto& r=intent.homeRequest?intent.homeRequest:s.routeSlots[intent.slot].homeBinding->requestSource;
 return double(r->homeFlightSourceSequence);
}
EMSCRIPTEN_KEEPALIVE int nav_home_flight_from_completed_farm(double actor,double sequence,double event){
 const auto* request=currentHomeFlightSource(actor,sequence,event);
 return request&&request->completedFarmArrival?1:0;
}
EMSCRIPTEN_KEEPALIVE int nav_home_flight_from_acquired_idle(double actor,double sequence,double event){
 const auto* request=currentHomeFlightSource(actor,sequence,event);
 return request&&request->idleCycleSourceSequence?1:0;
}
EMSCRIPTEN_KEEPALIVE double nav_home_pending_idle_stroll_flight_source(double actor,double sequence,double event){
 const auto* request=currentHomeFlightSource(actor,sequence,event);
 return request?double(request->strollRequestSourceSequence):0;
}
EMSCRIPTEN_KEEPALIVE double nav_home_initial_idle_flight_source(double actor,double sequence,double event){
 const auto* request=currentHomeFlightSource(actor,sequence,event);
 return request&&!request->idleCycleSourceSequence?double(request->initialIdleSourceSequence):0;
}
EMSCRIPTEN_KEEPALIVE double nav_home_repair_flight_source(double actor,double sequence,double event){
 const auto* request=currentHomeFlightSource(actor,sequence,event);
 return request?double(request->actionSourceSequence):0;
}
EMSCRIPTEN_KEEPALIVE int nav_home_requests_snapshot(){
 auto& s=state();auto& out=s.homeRequestsResult;out.clear();std::vector<uint64_t> actors;
 // Subscriptions may precede physical initialization. Unbound declarations
 // provide no executable source; first binding emits the request's new event.
 for(const auto& [actor,intent]:s.activeIntents)if(intent.homeRequest&&intent.homeRequest->body)actors.push_back(actor);
 std::sort(actors.begin(),actors.end());for(auto actor:actors){if(nav_home_request_snapshot(double(actor),0)!=1){out.clear();return -1;}out.insert(out.end(),s.homeRequestResult.begin(),s.homeRequestResult.end());}return int(actors.size());
}
EMSCRIPTEN_KEEPALIVE const double* nav_home_requests_ptr(){return state().homeRequestsResult.data();}
