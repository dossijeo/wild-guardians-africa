// A prepared strike can borrow only the terminal pose of its own acquired
// crop route. The body remains in the original reservation until Game finishes
// this attack. Preparation reads the source and never consumes RNG or a hit.
static const RouteSlot* animalStrikeRoute(const IntentState& s,uint64_t actor,uint64_t assignment){
 const auto found=s.activeIntents.find(actor);
 if(found==s.activeIntents.end())return nullptr;
 const auto& intent=found->second;
 if(!intent.animal||!intent.lease||intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size())return nullptr;
 const auto& route=s.routeSlots[intent.slot];const auto& binding=route.animalRouteBinding;
 if(!binding||binding->assignmentSequence!=assignment||!executionBindingCoherent(s,route.reservationBody,intent.slot)||
    !route.hasExecution||route.executionPose[6]!=1||!s.executionEnabled||binding->source->target!=intent.target)return nullptr;
 if(!animalRouteDestinationCurrent(s,intent,*binding->source))return nullptr;
 SpatialBodyView body;
 if(!spatialReadBody(route.reservationBody,body)||body.kind!=1||body.flags!=1||body.x!=route.executionPose[0]||
    body.z!=route.executionPose[1]||body.r!=route.radius)return nullptr;
 return &route;
}
static bool farmBirthStrikeSource(const IntentState& s,const RouteSlot& route){
 const auto& birth=s.farmBirthContact;
 return birth&&route.animalRouteBinding&&birth->approach==route.animalRouteBinding->source;
}

static bool farmBirthRepeatStrikeSource(const IntentState& s,const RouteSlot& route){
 const auto& birth=s.farmBirthContact;
 return birth&&route.animalRouteBinding&&
   birth->stationary==route.animalRouteBinding->source;
}

// A stationary strike must leave time for another request before the
// worker exits, or still be live when the exit is certified by both clocks.
static bool stationaryStrikeWindow(double start,double end,double getUpEnd){
 return start<getUpEnd&&(end+.021<getUpEnd||(end>getUpEnd&&end-start<=5));
}
static bool farmBirthStrikeFits(const IntentState& s,const RouteSlot& route,double end){
 if(farmBirthStrikeSource(s,route))
  return end<farmBirthApproachFallDeadline(s,route,s.farmBirthContact->home->body);
 if(farmBirthRepeatStrikeSource(s,route)){
  const auto& birth=*s.farmBirthContact;
  if(s.effectiveTime>=farmBirthStationaryDeadline(s,route,birth.home->body))return false;
  return end==s.effectiveTime||stationaryStrikeWindow(s.effectiveTime,end,birth.getUpEnd);
 }
 return true;
}

// A shared strike retains the Home route that admitted its approach during
// the same raid. The held strike pose must stay
// clear for the Home suffix, including its endpoint and gate waits.
static bool centerStrikeCohort(const IntentState& s,const RouteSlot& crop,
    std::shared_ptr<const NativeHomeRouteBinding>& home){
 const auto& animal=crop.animalRouteBinding->source;
 const int biome=spatial_world_biome();
 if(farmBirthStrikeSource(s,crop)||farmBirthRepeatStrikeSource(s,crop))
  return farmBirthStrikeFits(s,crop,s.effectiveTime);
 if(animal->attackGate&&spatial_body_count()==1)return gateFlightHomeRetired(s,*animal);
 if(animal->carryFlightHome&&spatial_body_count()==1)return carryFlightHomeRetired(s,*animal);
 if((!animal->attackCenter&&!animal->carryFlightHome&&!animal->gateFlightHome&&biome!=5)||spatial_body_count()==1)return true;
 if(liveAnimalWaveBody(s,crop.actor,animal->body))return true;
 if((!animal->carryFlightHome&&biome!=1&&!separatedCenterFlightBiome(biome))||spatial_body_count()!=2||s.activeIntents.size()!=2||crop.centerEncounter)return false;
 for(const auto& [actor,intent]:s.activeIntents){
  if(actor==crop.actor)continue;
  if(!nativeHomeBodyCurrent(s,intent))return false;
  const auto& route=s.routeSlots[intent.slot];
  const auto& binding=route.homeBinding;
  const auto& source=binding->requestSource;
  if((animal->gateFlightHome&&source!=animal->gateFlightHome)||(animal->carryFlightHome&&source!=animal->carryFlightHome))return false;
  if(!source||!source->raidSpawnSequence||(separatedCenterFlightBiome(biome)&&!movingHomeFlightSource(*source))||source->body==animal->body||
     (binding->centerFlight.animal!=animal&&crop.animalRouteBinding->flightHome!=binding))return false;
  double contact;
  if(reservationConflict({&route},{nullptr,crop.executionPose[0],crop.executionPose[1]},
      animal->radius+std::max(1.1,route.radius),s.effectiveTime,contact))return false;
  home=binding;
  return true;
 }
 return false;
}
EMSCRIPTEN_KEEPALIVE int nav_center_flight_strike_ready(double actor,double session,double assignment){
 const auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(assignment))return -1;
 const auto* route=animalStrikeRoute(s,uint64_t(actor),uint64_t(assignment));
 if(!route||(!route->animalRouteBinding->source->attackCenter&&!route->animalRouteBinding->source->carryFlightHome&&
    !route->animalRouteBinding->source->gateFlightHome&&spatial_world_biome()!=5))return 0;
 std::shared_ptr<const NativeHomeRouteBinding> home;
 return centerStrikeCohort(s,*route,home)&&(home||farmBirthStrikeSource(s,*route)||farmBirthRepeatStrikeSource(s,*route))?1:0;
}
static bool farmBirthSavedStrikeWindow(bool repeat,bool home,double at,double duration,double remaining,double fallEnd,double getUpEnd){
 const double end=at+remaining;
 const double start=end-duration;
 if(!repeat)return !home&&end<fallEnd;
 return stationaryStrikeWindow(start,end,getUpEnd)&&(home?at>=getUpEnd&&end>at:at<getUpEnd);
}
static bool restoredAnimalStrikeCurrent(const IntentState& s,const ActiveIntent& intent,bool acquired){
 const auto& restored=intent.restoredAnimalStrike;
 if(!restored||!intent.animal||intent.generation||
    intent.state!=(acquired?PlanningState::ActionActive:PlanningState::AwaitingResources))return false;
 const auto& q=*restored->source;
 const auto& birth=s.farmBirthContact;
 if(!acquired&&birth&&(birth->approach==restored->source||birth->stationary==restored->source)&&
    (s.effectiveTime!=q.at||!farmBirthSavedStrikeWindow(birth->stationary==restored->source,
      bool(birth->restoredHome),s.effectiveTime,
      restored->duration,restored->remaining,birth->fallEnd,birth->getUpEnd)||
     executionWorldStamp()!=birth->world||spatial_body_count()!=2||
     nav_farm_birth_contact_current(double(birth->home->actor),double(birth->home->body),double(birth->hit))!=1))return false;
 const bool lostCrop=acquired&&committedWaveStrikeLostCrop(s,intent,q);
 if(!intent.lease&&!lostCrop&&(!acquired||!committedWaveStrikeLostCenter(s,intent,q)))return false;
 const auto target=s.targets.find(q.target),center=s.targets.find(q.center);
 SpatialBodyView body;
 return q.actor==intent.actor&&q.target==intent.target&&q.sequence==intent.resourceRequestSequence&&
   q.at==intent.resourceRequestedAt&&(lostCrop||(target!=s.targets.end()&&
   (q.attackGate?(q.target==q.attackGate&&intactAttackGate(s,target->second,q.attackGateMechanism)&&
     (q.restoredGateWorker?restoredGateHomeCurrent(s,q.restoredGateWorker,q.center):waveGateOwner(s,q))):
    q.wallBarrier?intactAttackSolidWall(s,target->second,q.wallBarrier)&&shelteredWallOwner(s,q.actor,q.body,q.center):q.attackCenter?(q.target==q.center&&target->second.kind==4&&(acquired||intactAttackCenter(target->second))):
    (target->second.kind<3&&(acquired||target->second.active)))&&target->second.x==q.targetX&&target->second.z==q.targetZ))&&
   center!=s.targets.end()&&(acquired||center->second.active||
     (target->second.kind<3&&!q.shieldPolygon&&wavePaceSite(s,q.actor,q.body,center->second)))&&center->second.x==q.centerX&&center->second.z==q.centerZ&&
   (acquired||!q.shieldPolygon||(restored->shieldExpired?retiredCropShield(q.shieldPolygon):
     spatialShieldFootprintCurrent(q.shieldPolygon,q.shieldX,q.shieldZ,q.shieldRadius)))&&
   spatialReadBody(q.body,body)&&body.kind==1&&body.flags==1&&body.r==q.radius&&body.x==q.x&&body.z==q.z&&
   !s.reservedBodies.count(q.body)&&!s.suspendedBodies.count(q.body);
}
// Declare a saved action on this session's stationary body. A restored
// attack has no route ticket, and declaration cannot issue its effect.
static int requestRestoredAnimalStrike(double actor,double session,double bodyId,double centerId,
 double attackId,double clip,double duration,double remaining,double phase,double yaw,uint64_t gateWorker,
 const SavedCropShield* shield=nullptr,bool farmBirth=false,int wallBarrier=0){
 auto& s=state();
 if(session!=double(s.session)||!integer(actor)||!integer(bodyId)||!integer(centerId)||!integer(attackId)||
    !integer(clip,true)||clip>=4||!std::isfinite(duration)||duration<=0||duration>120||
    !std::isfinite(remaining)||remaining<=0||remaining>duration||!std::isfinite(phase)||phase<0||!std::isfinite(yaw))
  return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto found=s.activeIntents.find(uint64_t(actor)),end=s.activeIntents.end();
 if(found==end)return -2;
 auto& intent=found->second;
 const auto center=s.targets.find(uint64_t(centerId)),target=s.targets.find(intent.target);
 const auto gate=s.gates.find(intent.target);
 const bool attackGate=target!=s.targets.end()&&gate!=s.gates.end()&&
   !wallBarrier&&!s.executionEnabled&&!s.causalClock&&
   (gateWorker?restoredGateHomeCurrent(s,gateWorker,uint64_t(centerId)):
    coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId))&&allWorkersSheltered(s)&&
    waveGateMechanism(s,intent.target))&&
   intactAttackGate(s,target->second,gate->second.mechanism);
 if(gateWorker&&!attackGate)return -2;
 const bool attackWall=wallBarrier>0&&!gateWorker&&!s.executionEnabled&&!s.causalClock&&
   target!=s.targets.end()&&intactAttackSolidWall(s,target->second,wallBarrier)&&
   shelteredWallOwner(s,uint64_t(actor),uint64_t(bodyId),uint64_t(centerId));
 if(wallBarrier&&!attackWall)return -2;
 const bool attackCenter=target!=s.targets.end()&&target->first==uint64_t(centerId)&&intactAttackCenter(target->second);
 std::shared_ptr<const NativeHomeResourceRequest> flightHome;
 const int biome=spatial_world_biome();
 const bool independentReturns=spatial_body_count()>1&&homeReturnCensus(s,0,uint64_t(actor));
 const auto carryHome=attackCenter?nullptr:restoredCarryFlightHome(s,uint64_t(actor),uint64_t(bodyId));
 if(farmBirth){
  if(!attackCenter||gateWorker||shield||biome!=1||s.executionEnabled||s.causalClock||
     s.activeIntents.size()!=1||spatial_body_count()!=2||!s.restoredEncounterWorker)return -2;
 }else if(carryHome)flightHome=carryHome;
 else if(!independentReturns&&!coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId))&&
         s.activeIntents.size()==2&&spatial_body_count()==2&&(attackCenter||biome==5)&&(biome==1||separatedCenterFlightBiome(biome))){
  for(const auto& [key,peer]:s.activeIntents){
   if(key==uint64_t(actor))continue;
   if(!nativeHomeRequestBodyCurrent(s,peer)||!peer.homeRequest->raidSpawnSequence||peer.homeRequest->body==uint64_t(bodyId)||
      (separatedCenterFlightBiome(biome)&&!movingHomeFlightSource(*peer.homeRequest)))return -2;
   flightHome=peer.homeRequest;
  }
 }else if(!independentReturns&&(s.activeIntents.size()!=1||spatial_body_count()!=1)&&
          !coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId)))return -2;
 SpatialBodyView body;
 if(!intent.animal||!intent.lease||!intent.approachKnown||intent.state!=PlanningState::ActionActive||
    intent.generation||intent.requiresResources||intent.restoredAnimalStrike||intent.animalStrike||
    target==s.targets.end()||!target->second.active||(!attackCenter&&!attackGate&&!attackWall&&target->second.kind>=3)||center==s.targets.end()||
    (!center->second.active&&!(target->second.kind<3&&!shield&&wavePaceSite(s,uint64_t(actor),uint64_t(bodyId),center->second)))||
    !spatialReadBody(uint64_t(bodyId),body)||body.kind!=1||body.flags!=1||!(body.r>0&&body.r<=2)||
    body.x!=intent.approachX||body.z!=intent.approachZ||float(body.r)!=intent.approachRadius||
    !s.reservedBodies.empty()||!s.suspendedBodies.empty())return -2;
 if(shield&&(attackCenter||attackGate||attackWall||!savedCropShieldMatches(*shield,intent,target->second,body.r)))return -2;
 const auto q=std::make_shared<NativeAnimalRouteRequest>(NativeAnimalRouteRequest{
  intent.actor,intent.target,uint64_t(bodyId),uint64_t(centerId),0,s.effectiveTime,body.x,body.z,yaw,body.r,phase,
  center->second.x,center->second.z,false,target->second.x,target->second.z,attackCenter});
 q->carryFlightHome=carryHome;
 if(shield)restoreCropShieldSource(*q,*shield);
 q->wallBarrier=wallBarrier;
 if(attackGate){
   q->attackGate=intent.target;
   q->attackGateMechanism=gate->second.mechanism;
   q->restoredGateWorker=gateWorker;
 }
 intent.restoredAnimalStrike=std::make_shared<RestoredAnimalStrike>(RestoredAnimalStrike{
  q,uint64_t(attackId),int(clip),duration,remaining,flightHome,shield&&shield->expired});
 intent.state=PlanningState::AwaitingResources;intent.requiresResources=true;
 q->sequence=emitIntentChange(s,intent);
 s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_restore_request(double actor,double session,double bodyId,double centerId,
 double attackId,double clip,double duration,double remaining,double phase,double yaw){
 return requestRestoredAnimalStrike(actor,session,bodyId,centerId,attackId,clip,duration,remaining,phase,yaw,0);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_protected_strike(double actor,double session,double bodyId,double centerId,
 double attackId,double clip,double duration,double remaining,double phase,double yaw,
 int polygon,double x,double z,double radius,double approachX,double approachZ){
 const auto& s=state();
 if(s.causalClock||s.executionEnabled||
    polygon<=0||!coordinate(approachX)||!coordinate(approachZ))return -1;
 const SavedCropShield shield{polygon,x,z,radius,approachX,approachZ};
 return requestRestoredAnimalStrike(actor,session,bodyId,centerId,attackId,clip,duration,remaining,phase,yaw,0,&shield);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_expired_shield_strike(double actor,double session,double bodyId,double centerId,
 double attackId,double clip,double duration,double remaining,double phase,double yaw,
 int polygon,double x,double z,double radius,double approachX,double approachZ,double strikeStartedAt,double expiredAt){
 const auto& s=state();
 if(s.causalClock||s.executionEnabled||!retiredCropShield(polygon)||
    !coordinate(x)||!coordinate(z)||!std::isfinite(radius)||radius<=0||!coordinate(approachX)||!coordinate(approachZ)||
    !std::isfinite(strikeStartedAt)||strikeStartedAt<0||strikeStartedAt>s.effectiveTime-(duration-remaining)+1e-8||
    !std::isfinite(expiredAt)||expiredAt<strikeStartedAt||expiredAt>=strikeStartedAt+duration||expiredAt>s.effectiveTime)return -1;
 const SavedCropShield shield{polygon,x,z,radius,approachX,approachZ,true};
 return requestRestoredAnimalStrike(actor,session,bodyId,centerId,attackId,clip,duration,remaining,phase,yaw,0,&shield);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_gate_strike_restore_request(double actor,double session,double bodyId,double centerId,
 double attackId,double clip,double duration,double remaining,double phase,double yaw,double worker){
 if(!integer(worker))return -1;
 return requestRestoredAnimalStrike(actor,session,bodyId,centerId,attackId,clip,duration,remaining,phase,yaw,uint64_t(worker));
}
static bool restoredStrikeFlightHome(const IntentState& s,const RestoredAnimalStrike& strike,
    std::shared_ptr<const NativeHomeRouteBinding>& home){
 const auto& request=strike.flightHome;
 if(!request)return true;
 if(strike.source->carryFlightHome&&carryFlightHomeRetired(s,*strike.source))return true;
 const auto peer=s.activeIntents.find(request->actor);
 if(s.activeIntents.size()!=2||spatial_body_count()!=2||peer==s.activeIntents.end()||!nativeHomeBodyCurrent(s,peer->second))return false;
 const auto& route=s.routeSlots[peer->second.slot];
 const auto& binding=route.homeBinding;const auto& q=*strike.source;
 double contact;
 if(binding->requestSource!=request||binding->centerFlight.animal!=strike.source||
    reservationConflict({&route},{nullptr,q.x,q.z},q.radius+std::max(1.1,route.radius),s.effectiveTime,contact))return false;
 home=binding;
 return true;
}
static int stageRestoredAnimalStrike(IntentState& s,uint64_t actor,double clip,double duration){
 const auto found=s.activeIntents.find(actor);
 if(found==s.activeIntents.end()||!restoredAnimalStrikeCurrent(s,found->second,false))return -2;
 const auto& r=found->second.restoredAnimalStrike;
 const auto& q=*r->source;
 std::shared_ptr<const NativeHomeRouteBinding> home;
 if(clip!=r->clip||duration!=r->duration||!(s.effectiveTime+r->remaining>s.effectiveTime)||!restoredStrikeFlightHome(s,*r,home))return -2;
 const int previous=lazy_selected_context(),profile=found->second.profile;
 if(previous!=profile)spatial_select_nav_profile_index(profile);
 const int clear=q.attackGate?attackGateSegmentClear(q.attackGate,q.attackGateMechanism,q.x,q.z,q.x,q.z,q.radius):
   spatial_animal_attack_segment_clear(q.x,q.z,q.x,q.z,q.radius);
 if(previous!=profile)spatial_select_nav_profile_index(previous);
 if(clear!=1)return -7;
 const int result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;p.kind=27;
 NativeAnimalStrike draft;draft.restored=r;draft.flightHome=home;
 draft.header={1,double(actor),double(q.body),double(q.target),0,0,0,
  clip,duration,q.targetX,q.targetZ,q.x,q.z,q.phase,q.heading,p.at,p.at+r->remaining,double(p.ticket),double(p.session)};
 p.animalStrike=std::move(draft);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_proposal_stage(double actor,double session,double assignment,double clip,double duration){
 auto& s=state();
 if(!integer(actor)||!integer(assignment,true)||session!=double(s.session)||!integer(clip,true)||clip>=4||!std::isfinite(duration)||duration<=0||duration>120)return -1;
 if(assignment==0)return stageRestoredAnimalStrike(s,uint64_t(actor),clip,duration);
 const auto* route=animalStrikeRoute(s,uint64_t(actor),uint64_t(assignment));
 if(!route)return -2;
 const auto& body=route->executionPose;const auto& binding=route->animalRouteBinding;
 const auto& target=s.targets.at(binding->source->target);
 const double dx=target.x-body[0],dz=target.z-body[1];
 if(!std::isfinite(dx)||!std::isfinite(dz)||(dx==0&&dz==0)||!(s.effectiveTime+duration>s.effectiveTime))return -2;
 if(!farmBirthStrikeFits(s,*route,s.effectiveTime+duration))return -2;
 NativeAnimalStrike draft;draft.route=binding;
 if(!centerStrikeCohort(s,*route,draft.flightHome))return -2;
 const int result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;p.kind=27;
 draft.header={1,actor,double(binding->source->body),double(target.id),assignment,double(binding->actual.ticket),double(route->generation),
               clip,duration,target.x,target.z,body[0],body[1],body[3],std::atan2(dx,dz),p.at,p.at+duration,double(p.ticket),double(p.session)};
 p.animalStrike=std::move(draft);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_proposal_snapshot(double session,double ticket){
 const auto& p=state().barrierProposal;return p.animalStrike&&p.kind==27?takeWorldMutationBoundary(session,ticket,double(p.intents),p.at,double(p.clock),27):-1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_strike_proposal_header_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==27&&p.animalStrike?p.animalStrike->header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_proposal_cancel(double session,double ticket){const auto& p=state().barrierProposal;return p.kind==27&&p.animalStrike?nav_intent_barrier_proposal_cancel(session,ticket):0;}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_proposal_revalidate(double session,double ticket){
 auto& s=state();auto& p=s.barrierProposal;
 if(!p.pending||!p.animalStrike||p.kind!=27||session!=double(p.session)||ticket!=double(p.ticket))return -1;
 const auto old=*p.animalStrike;const auto& h=old.header;clearWorldMutationProposal(p);
 const int result=nav_animal_strike_proposal_stage(h[1],session,h[4],h[7],h[8]);if(result!=1)return result;
 auto& next=*p.animalStrike;
 if(next.route!=old.route||next.restored!=old.restored||next.flightHome!=old.flightHome||
    !std::equal(h.begin(),h.begin()+15,next.header.begin())){clearWorldMutationProposal(p);return -2;}
 next.prepared=old.header;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_proposal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket,double attackId){
 auto& s=state();auto& p=s.barrierProposal;if(!integer(attackId)||!integer(preparedTicket)||!p.animalStrike)return -1;
 const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,27);if(valid!=1)return valid;
 auto draft=*p.animalStrike;const auto& h=draft.header;
 if(preparedTicket!=ticket&&(!draft.prepared||(*draft.prepared)[17]!=preparedTicket))return -9;
 auto& intent=s.activeIntents.at(uint64_t(h[1]));
 if(draft.restored){
  std::shared_ptr<const NativeHomeRouteBinding> home;
  if(draft.restored!=intent.restoredAnimalStrike||draft.restored->attackId!=attackId||!restoredAnimalStrikeCurrent(s,intent,false)||
     !restoredStrikeFlightHome(s,*draft.restored,home)||draft.flightHome!=home)return -2;
 }else{
  const auto* route=animalStrikeRoute(s,uint64_t(h[1]),uint64_t(h[4]));
  std::shared_ptr<const NativeHomeRouteBinding> home;
  if(!route||route->animalRouteBinding!=draft.route||!centerStrikeCohort(s,*route,home)||home!=draft.flightHome)return -2;
  if(!farmBirthStrikeFits(s,*route,h[16]))return -2;
 }
 const auto& target=s.targets.at(uint64_t(h[3]));if(target.x!=h[9]||target.z!=h[10])return -2;
 if(preparedTicket==ticket)draft.prepared=h;
 draft.attackId=uint64_t(attackId);
 if(auto& birth=s.farmBirthContact;birth&&draft.source()&&
    (draft.source()==birth->approach||draft.source()==birth->stationary)){
  birth->acquiredAttack=draft.attackId;birth->acquiredTicket=uint64_t(ticket);
 }
 clearWorldMutationProposal(p);intent.animalStrike=std::make_shared<NativeAnimalStrike>(std::move(draft));
 intent.state=PlanningState::ActionActive;emitIntentChange(s,intent);
 spatialRecordMotionResourceBoundary(session,ticket,time,27);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_strike_snapshot(double actor){
 auto& s=state();if(!integer(actor))return 0;const auto it=s.activeIntents.find(uint64_t(actor));
 if(it==s.activeIntents.end()||!it->second.animalStrike||it->second.state!=PlanningState::ActionActive)return 0;
 const auto& intent=it->second;const auto& strike=*intent.animalStrike;
 if(strike.restored?!restoredAnimalStrikeCurrent(s,intent,true):
    intent.slot>=s.routeSlots.size()||s.routeSlots[intent.slot].animalRouteBinding!=strike.route)return 0;
 const auto& h=strike.header;std::copy(h.begin(),h.end(),s.animalStrikeResult.begin());
 const double initial=strike.restored?h[8]-strike.restored->remaining:0;
 s.animalStrikeResult[19]=double(strike.attackId);s.animalStrikeResult[20]=std::clamp(initial+(s.effectiveTime-h[15]),initial,h[8]);
 s.animalStrikeResult[21]=s.effectiveTime;s.animalStrikeResult[22]=(*strike.prepared)[17];s.animalStrikeResult[23]=(*strike.prepared)[15];
 s.animalStrikeResult[24]=animalAttackPurpose(*strike.source());return 1;
}
// Standstill only. This receipt authorizes no route, clock or further damage.
EMSCRIPTEN_KEEPALIVE int nav_animal_finished_strike_snapshot(double actor){
 auto& s=state();
 if(!integer(actor)||s.activeIntents.count(uint64_t(actor)))return 0;
 const auto* found=finishedAnimalStrikeFor(s,uint64_t(actor));
 if(!found)return 0;
 const auto& h=*found;SpatialBodyView body;
 if(h.actor!=uint64_t(actor)||h.session!=s.session||s.effectiveTime<h.at||
    !spatialReadBody(h.body,body)||body.kind!=1||body.flags!=1||
    body.x!=h.x||body.z!=h.z||body.r!=h.radius)return 0;
 s.animalStrikeResult={1.,double(h.session),actor,double(h.body),double(h.attack),
   h.x,h.z,h.radius,h.phase,h.yaw,h.at,double(h.covered?h.covered->shieldPolygon:0),double(h.target)};
 if(h.flightHome){
  const auto& home=*h.flightHome;const auto& source=*home.requestSource;
  s.animalStrikeResult[13]=double(home.assignmentSequence);
  s.animalStrikeResult[14]=double(home.actual.ticket);
  s.animalStrikeResult[15]=double(source.actor);
  s.animalStrikeResult[16]=double(source.body);
  s.animalStrikeResult[17]=double(source.raidSpawnSequence);
 }
 return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_strike_snapshot_ptr(){return state().animalStrikeResult.data();}
