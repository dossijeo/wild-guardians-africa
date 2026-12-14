// An animal's prepared approach uses the existing route slot, reservation and mutation ticket.
// Preparation cannot move the body or publish an execution assignment.
static bool committedWaveStrikeLostCenter(const IntentState& s,const ActiveIntent& intent,const NativeAnimalRouteRequest& q){
 if(!q.attackCenter||q.target!=q.center||q.target!=intent.target||q.actor!=intent.actor||
    intent.lease||!intent.tacticalPending||intent.state!=PlanningState::ActionActive||
    !intent.animalStrike||intent.animalStrike->source().get()!=&q||!liveAnimalWaveBody(s,q.actor,q.body))return false;
 const auto center=s.targets.find(q.center);
 return center!=s.targets.end()&&center->second.kind==4&&center->second.damageKnown&&
   (center->second.status==1||center->second.status==2)&&center->second.x==q.targetX&&center->second.z==q.targetZ&&
   q.targetX==q.centerX&&q.targetZ==q.centerZ;
}
static bool committedWaveStrikeLostCrop(const IntentState& s,const ActiveIntent& intent,const NativeAnimalRouteRequest& q){
 if(q.attackCenter||q.shieldPolygon||!q.target||q.target==q.center||q.target!=intent.target||q.actor!=intent.actor||
    intent.lease||!intent.tacticalPending||intent.state!=PlanningState::ActionActive||
    !intent.animalStrike||intent.animalStrike->source().get()!=&q||!liveAnimalWaveBody(s,q.actor,q.body)||
    s.targets.count(q.target))return false;
 const auto center=s.targets.find(q.center);
 return center!=s.targets.end()&&wavePaceSite(s,q.actor,q.body,center->second)&&
   center->second.x==q.centerX&&center->second.z==q.centerZ;
}
static bool animalRouteRequestCurrent(const IntentState& s,const ActiveIntent& intent,bool requireShield=true){
 const auto& q=intent.animalRouteRequest;SpatialBodyView body;
 if(!q||!intent.animal||intent.home||intent.task||!intent.requiresResources||intent.state!=PlanningState::AwaitingResources||intent.slot>=s.routeSlots.size())return false;
 const auto& route=s.routeSlots[intent.slot];
 return route.active&&route.pendingResources&&!route.reserved&&!route.suspended&&route.actor==intent.actor&&route.generation==intent.generation&&
  q->actor==intent.actor&&q->target==intent.target&&q->sequence==intent.resourceRequestSequence&&q->at==intent.resourceRequestedAt&&
  animalRouteDestinationCurrent(s,intent,*q)&&
  (!requireShield||!q->shieldPolygon||spatialShieldFootprintCurrent(q->shieldPolygon,q->shieldX,q->shieldZ,q->shieldRadius))&&
  spatialReadBody(q->body,body)&&body.kind==1&&body.flags==1&&body.x==q->x&&body.z==q->z&&body.r==q->radius&&
  !s.reservedBodies.count(q->body)&&!s.suspendedBodies.count(q->body);
}
// A successor inherits the acquired Home identity from the strike that
// finished on this body. Its new corridor needs its own clearance proof.
static bool finishedCenterFlightSource(const IntentState& s,const NativeAnimalRouteRequest& q,
    const NativeHomeRouteBinding* home){
 const auto* h=finishedAnimalStrikeFor(s,q.actor);
 const int biome=spatial_world_biome();
 const bool flightCrop=biome==5&&h&&q.target&&q.center==h->center&&!q.shieldPolygon;
 const bool gateSuccessor=h&&h->gateSource&&q.gateFlightHome&&q.gateFlightHome==h->gateSource->gateFlightHome&&
   q.attackGate==h->target&&q.attackGateMechanism==h->gateSource->attackGateMechanism&&
   ((q.target==h->target&&q.center==h->center)||(!q.target&&!q.center));
 const bool flightRetreat=separatedCenterFlightBiome(biome)&&!q.target&&!q.center&&h&&h->target&&h->target==h->center;
 return home&&h&&h->flightHome.get()==home&&h->session==s.session&&h->actor==q.actor&&h->body==q.body&&
   h->at<=q.at&&h->x==q.x&&h->z==q.z&&h->radius==q.radius&&h->yaw==q.heading&&h->phase==q.phase&&
   (q.attackCenter||flightCrop||flightRetreat||gateSuccessor)&&!q.entering;
}
static bool finishedGateFlightHomeCurrent(const IntentState& s,const FinishedAnimalStrike& strike,
    const NativeAnimalRouteRequest& gate){
 if(spatial_body_count()!=2||!strike.flightHome||
    !gate.attackGateMechanism||strike.gateSource.get()!=&gate||strike.target!=gate.attackGate||
    !gate.gateFlightHome||strike.flightHome->requestSource!=gate.gateFlightHome||
    strike.actor!=gate.actor||strike.body!=gate.body||gate.gateFlightHome->body==strike.body||
    strike.session!=s.session||strike.at>s.clockThrough)return false;
 const auto worker=s.activeIntents.find(gate.gateFlightHome->actor);
 return worker!=s.activeIntents.end()&&nativeHomeBodyCurrent(s,worker->second)&&
    s.routeSlots[worker->second.slot].homeBinding==strike.flightHome;
}
static std::shared_ptr<const NativeHomeResourceRequest> restoredCarryFlightHome(const IntentState& s,uint64_t actor,uint64_t body){
 if(s.causalClock||spatial_world_biome()!=1||s.activeIntents.size()!=2||spatial_body_count()!=2)return nullptr;
 for(const auto& [key,peer]:s.activeIntents){
  if(key==actor)continue;
  const auto& home=peer.homeRequest;
  if(home&&home->restoredRaidFlight&&!home->independentFlight&&home->body!=body&&nativeHomeRequestBodyCurrent(s,peer))return home;
 }
 return nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_version(){return 2;}
struct SavedCropShield {int polygon;double x,z,radius,approachX,approachZ;bool expired=false;};
static bool retiredCropShield(int polygon){
 return polygon<spatial_next_polygon_id()&&spatialShieldPolygonAbsent(polygon);
}
static bool savedCropShieldMatches(const SavedCropShield& shield,const ActiveIntent& intent,const Target& target,double radius){
 return intent.approachKnown&&target.kind<3&&spatial_body_count()==1&&
   (shield.expired?retiredCropShield(shield.polygon):spatialShieldFootprintCurrent(shield.polygon,shield.x,shield.z,shield.radius))&&
   std::hypot(target.x-shield.x,target.z-shield.z)<=shield.radius&&
   std::abs(std::hypot(shield.approachX-shield.x,shield.approachZ-shield.z)-(shield.radius+radius+.1))<=1e-8&&
   intent.approachX==float(shield.approachX)&&intent.approachZ==float(shield.approachZ);
}
static void restoreCropShieldSource(NativeAnimalRouteRequest& request,const SavedCropShield& shield){
 request.shieldPolygon=shield.polygon;
 request.shieldX=shield.x;request.shieldZ=shield.z;request.shieldRadius=shield.radius;
}
static int requestAnimalRoute(double actor,double bodyId,double centerId,double entering,double heading,double phase,bool deferRequest,
    uint64_t attackGateMechanism=0,std::shared_ptr<const NativeHomeResourceRequest> gateFlightHome=nullptr,uint64_t restoredGateWorker=0,
    const SavedCropShield* shield=nullptr,int wallBarrier=0){
 auto& s=state();if(!integer(actor)||!integer(bodyId)||!integer(centerId)||(entering!=0&&entering!=1)||!std::isfinite(heading)||!std::isfinite(phase)||phase<0)return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(deferRequest!=(!s.animalBirthBodies.empty()||s.animalWaveWaits.count(uint64_t(actor))!=0))return -2;
 if(!s.coldAnimalBodies.empty()&&!coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId)))return -2;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
 auto& intent=found->second;const auto center=s.targets.find(uint64_t(centerId)),target=s.targets.find(intent.target);SpatialBodyView body;
 if(intent.animalRouteRequest){
  const auto& request=*intent.animalRouteRequest;
  return animalRouteRequestCurrent(s,intent)&&bodyId==double(request.body)&&centerId==double(request.center)&&
    (entering==1)==request.entering&&heading==request.heading&&phase==request.phase&&
    wallBarrier==request.wallBarrier&&attackGateMechanism==request.attackGateMechanism&&gateFlightHome==request.gateFlightHome&&restoredGateWorker==request.restoredGateWorker&&
    (shield?request.shieldPolygon==shield->polygon&&request.shieldX==shield->x&&request.shieldZ==shield->z&&
      request.shieldRadius==shield->radius&&intent.approachX==float(shield->approachX)&&intent.approachZ==float(shield->approachZ):
      !request.shieldPolygon)?1:-2;
 }
 const bool attackCenter=target!=s.targets.end()&&target->first==uint64_t(centerId)&&intactAttackCenter(target->second);
 const bool savedCrop=!s.causalClock&&!s.executionEnabled&&!shield&&target!=s.targets.end()&&target->second.kind<3&&
    center!=s.targets.end()&&wavePaceSite(s,uint64_t(actor),uint64_t(bodyId),center->second);
 if(!intent.animal||intent.retreat||intent.home||intent.requiresResources||!intent.lease||intent.state!=PlanningState::RouteActive||intent.slot>=s.routeSlots.size()||
    target==s.targets.end()||!target->second.active||
    (attackGateMechanism?!intactAttackGate(s,target->second,attackGateMechanism):wallBarrier?!intactAttackSolidWall(s,target->second,wallBarrier):!attackCenter&&target->second.kind>=3)||
    !savedCrop&&(center==s.targets.end()||!center->second.active||
     !(center->second.kind==4&&center->second.status==0||center->first==intent.target))||
    !spatialReadBody(uint64_t(bodyId),body)||body.kind!=1||body.flags!=1||!std::isfinite(body.r)||body.r<=0||body.r>2)return -2;
 if(const auto* h=finishedAnimalStrikeFor(s,uint64_t(actor));h&&
    (h->session!=s.session||h->body!=bodyId||body.x!=h->x||body.z!=h->z||body.r!=h->radius||
     heading!=h->yaw||phase!=h->phase||entering!=0))return -2;
 auto& route=s.routeSlots[intent.slot];
 if(!route.active||route.pendingResources||route.reserved||route.suspended||route.actor!=intent.actor||route.generation!=intent.generation||route.originX!=body.x||route.originZ!=body.z||s.reservedBodies.count(uint64_t(bodyId))||s.suspendedBodies.count(uint64_t(bodyId)))return -3;
 if(shield&&(attackCenter||attackGateMechanism||wallBarrier||!savedCropShieldMatches(*shield,intent,target->second,body.r)))return -2;
 auto request=std::make_shared<NativeAnimalRouteRequest>();
 *request={intent.actor,intent.target,uint64_t(bodyId),uint64_t(centerId),0,s.effectiveTime,body.x,body.z,heading,body.r,phase,center->second.x,center->second.z,entering==1,target->second.x,target->second.z,attackCenter};
 request->wallBarrier=wallBarrier;
 request->attackGateMechanism=attackGateMechanism;
 request->attackGate=attackGateMechanism?request->target:0;
 request->gateFlightHome=std::move(gateFlightHome);
 request->restoredGateWorker=restoredGateWorker;
 if(shield)restoreCropShieldSource(*request,*shield);
 if(!attackCenter)request->carryFlightHome=restoredCarryFlightHome(s,intent.actor,request->body);
 intent.animalRouteRequest=request;intent.requiresResources=true;intent.state=PlanningState::AwaitingResources;route.pendingResources=true;intent.resourceRequestedAt=s.effectiveTime;
 if(!deferRequest){
  request->sequence=emitIntentChange(s,intent);intent.resourceRequestSequence=request->sequence;s.entityRevision++;
 }
 return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_request(double actor,double bodyId,double centerId,double entering,double heading,double phase,int barrier=0){
 const auto& s=state();
 if(!integer(actor)||!integer(bodyId)||!integer(centerId))return -1;
 const auto intent=s.activeIntents.find(uint64_t(actor));
 const auto mechanism=intent==s.activeIntents.end()?0:waveGateMechanism(s,intent->second.target);
 if(barrier||mechanism){
   if(barrier<0||(barrier&&mechanism)||s.causalClock||s.executionEnabled||
      !coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(bodyId))||!allWorkersSheltered(s))return -2;
 }
 return requestAnimalRoute(actor,bodyId,centerId,entering,heading,phase,false,mechanism,nullptr,0,nullptr,barrier);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_restore_protected_crop(double session,double actor,double bodyId,double centerId,
    double entering,double heading,double phase,int polygon,double x,double z,double radius,double approachX,double approachZ){
 const auto& s=state();
 if(session!=s.session||s.causalClock||s.executionEnabled||
    polygon<=0||!coordinate(approachX)||!coordinate(approachZ))return -1;
 const SavedCropShield shield{polygon,x,z,radius,approachX,approachZ};
 return requestAnimalRoute(actor,bodyId,centerId,entering,heading,phase,false,0,nullptr,0,&shield);
}

// A save can read only the pending corridor for that actor and purpose.
static const RouteSlot* pendingAnimalCorridor(double actor,double session,double requestSequence,bool retreat,bool center,bool gate=false){
 const auto& s=state();
 if(!integer(actor)||!integer(session)||!integer(requestSequence)||session!=double(s.session))return nullptr;
 const auto found=s.activeIntents.find(uint64_t(actor));
 if(found==s.activeIntents.end())return nullptr;
 const auto& intent=found->second;
 const auto& q=intent.animalRouteRequest;
 if(!q||intent.retreat!=retreat||q->attackCenter!=center||
    (!retreat&&bool(q->attackGateMechanism)!=gate)||q->sequence!=requestSequence||
    !animalRouteRequestCurrent(s,intent))return nullptr;
 const auto& route=s.routeSlots[intent.slot];
 if(route.points.empty()&&(q->x!=intent.approachX||q->z!=intent.approachZ))return nullptr;
 return &route;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_pending_center_approach_points(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,true);
 return route?int(route->points.size()/2):-1;
}
EMSCRIPTEN_KEEPALIVE const float* nav_animal_pending_center_approach_points_ptr(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,true);
 return route?route->points.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_pending_retreat_points(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,true,false);
 return route?int(route->points.size()/2):-1;
}
EMSCRIPTEN_KEEPALIVE const float* nav_animal_pending_retreat_points_ptr(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,true,false);
 return route?route->points.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_pending_crop_points(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,false);
 return route?int(route->points.size()/2):-1;
}
EMSCRIPTEN_KEEPALIVE const float* nav_animal_pending_crop_points_ptr(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,false);
 return route?route->points.data():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_pending_gate_points(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,false,true);
 return route?int(route->points.size()/2):-1;
}
EMSCRIPTEN_KEEPALIVE const float* nav_animal_pending_gate_points_ptr(double actor,double session,double requestSequence){
 const auto* route=pendingAnimalCorridor(actor,session,requestSequence,false,false,true);
 return route?route->points.data():nullptr;
}
// The last acquired source is captured only by a scoped Shield commit.
// No route is assigned while its replacement is being planned or prepared.
extern "C++" bool spatialIntentCaptureShieldCropStops(const std::vector<SpatialShieldCropStop>& stops){
 auto& s=state();if(!s.pendingShieldCropStops.empty())return false;
 std::vector<StoppedShieldCrop> captured;
 for(const auto& stop:stops){
  const auto& c=stop.source;const auto i=s.activeIntents.find(uint64_t(c.actor));
  if(i==s.activeIntents.end()||c.slot>=s.routeSlots.size()||s.effectiveTime!=stop.time)return false;
  auto& intent=i->second;const auto& route=s.routeSlots[size_t(c.slot)];
  if(intent.slot!=c.slot||intent.generation!=c.generation||intent.assignmentSequence!=c.assignment)return false;
  if(stop.request){
    const auto& q=intent.animalRouteRequest;
    if(!q||q->sequence!=stop.request||q->body!=c.body||!animalRouteRequestCurrent(s,intent))return false;
    captured.push_back({stop,0,q});
  }else{
    const auto& b=route.animalRouteBinding;
    if(!b||b->actual.ticket!=c.ticket||b->assignmentSequence!=c.assignment||
       !executionBindingCoherent(s,uint64_t(c.body),intent.slot)||!route.hasExecution||
       route.executionPose[0]!=stop.x||route.executionPose[1]!=stop.z||
       route.executionPose[4]!=stop.yaw||route.executionPose[3]!=stop.phase||
       (route.executionPose[15]==1)!=stop.running)return false;
    captured.push_back({stop,0,b->source});
  }
 }
 s.pendingShieldCropStops=std::move(captured);return true;
}
static bool stoppedShieldCropCurrent(const IntentState& s,const ActiveIntent& intent,const StoppedShieldCrop& hold){
 const auto& p=hold.stop;const auto& q=*hold.routeSource;SpatialBodyView b;
 return hold.polygon>0&&intent.animal&&intent.lease&&!intent.retreat&&!intent.animalStrike&&
   intent.actor==q.actor&&intent.target==q.target&&intent.assignmentSequence==p.source.assignment&&
   intent.approachKnown&&intent.state==PlanningState::NeedsPlan&&!intent.animalRouteRequest&&
   s.effectiveTime>=p.time&&animalRouteDestinationCurrent(s,intent,q)&&
   !s.reservedBodies.count(q.body)&&!s.suspendedBodies.count(q.body)&&spatialReadBody(q.body,b)&&
   b.kind==1&&b.flags==1&&b.r==q.radius&&b.x==p.x&&b.z==p.z;
}
static int replanStoppedShieldCrop(double actor,double session,double polygon,const std::array<double,5>* contact,
                                   const std::array<double,2>* direct=nullptr){
 // The JS owner selects the ordinary Game service point. This owner verifies
 // the exact installed footprint, radial reach, and swept path of this body.
 auto& s=state();if(!integer(actor)||session!=s.session||!integer(polygon))return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 const auto i=s.activeIntents.find(uint64_t(actor));if(i==s.activeIntents.end())return -2;
 auto& intent=i->second;auto& hold=intent.stoppedShieldCrop;
 if(!hold||hold->polygon!=polygon||!stoppedShieldCropCurrent(s,intent,*hold))return -2;
 const auto& p=hold->stop;
 float goalX=intent.approachX,goalZ=intent.approachZ;
 if(direct){
  const auto [x,z]=*direct;
  const auto& source=*hold->routeSource;
  if(!hold->stop.source.protection)return -2;
  const auto [sx,sz,r]=*hold->stop.source.protection;
  // The target may be outside a living shield while its old service
  // point lies inside. Only a direct point on that target is legal.
  const bool exterior=!source.shieldPolygon&&(source.attackCenter||std::hypot(source.targetX-sx,source.targetZ-sz)>r)&&
    spatialShieldFootprintCurrent(hold->polygon,sx,sz,r);
  if((!exterior&&!spatialShieldPolygonAbsent(hold->polygon))||!coordinate(x)||!coordinate(z)||
     (source.attackCenter?!spatialCenterApproachPoint(source.target,source.targetX,source.targetZ,x,z,source.radius+.5):
      std::abs(std::hypot(x-source.targetX,z-source.targetZ)-(source.radius+.6))>1e-8))return -2;
  goalX=float(x);goalZ=float(z);
 }
 if(contact){
  const auto [x,z,r,px,pz]=*contact;
  const auto& source=*hold->routeSource;
  if(!std::isfinite(px)||!std::isfinite(pz)||!spatialShieldFootprintCurrent(hold->polygon,x,z,r)||
     std::hypot(source.targetX-x,source.targetZ-z)>r||
     std::abs(std::hypot(px-x,pz-z)-(r+source.radius+.1))>1e-8)return -2;
  goalX=float(px);goalZ=float(pz);
 }
 const int previous=lazy_selected_context();
 if(previous!=intent.profile)spatial_select_nav_profile_index(intent.profile);
 const auto w=executionWorldStamp();
 const std::array<uint64_t,4> revision{w[0],w[1],w[2],lazy_route_revision()};
 if(!contact&&!direct&&hold->lastAttempt&&*hold->lastAttempt==revision){
  if(previous!=intent.profile)spatial_select_nav_profile_index(previous);
  return hold->lastResult;
 }
 if(!contact&&!direct)hold->lastAttempt=revision;
 const int count=spatial_world_route_cached(float(p.x),float(p.z),goalX,goalZ);
 s.planningCallsByActor[intent.actor]++;
 std::vector<float> points;int clear=0;
 if(count>0){
  const auto* xy=spatial_world_route_ptr();
  points.assign(xy,xy+count*2);
  if(xy[count*2-2]==goalX&&xy[count*2-1]==goalZ){
   double x=p.x,z=p.z;clear=1;
   for(int k=0;k<count&&clear==1;k++){
    const double nx=xy[k*2],nz=xy[k*2+1];
    clear=spatial_animal_attack_segment_clear(x,z,nx,nz,hold->routeSource->radius);
    x=nx;z=nz;
   }
  }
 }
 if(previous!=intent.profile)spatial_select_nav_profile_index(previous);
 if(count<0||clear==-1)return hold->lastResult=3;
 if(clear!=1)return hold->lastResult=0;
 // The old handle was revoked. A different actor may have acquired its
 // slot while this one waited for an unobstructed approach.
 auto slot=uint32_t(p.source.slot);
 if(slot>=s.routeSlots.size())return -2;
 if(s.routeSlots[slot].active){
  slot=0;
  while(slot<s.routeSlots.size()&&s.routeSlots[slot].active)++slot;
  if(slot==s.routeSlots.size())s.routeSlots.emplace_back();
 }
 auto request=std::make_shared<NativeAnimalRouteRequest>(*hold->routeSource);
 request->at=s.effectiveTime;request->x=p.x;request->z=p.z;request->heading=p.yaw;request->phase=p.phase;
 request->entering=p.running;
 if(contact){
  request->shieldPolygon=hold->polygon;
  request->shieldX=(*contact)[0];request->shieldZ=(*contact)[1];request->shieldRadius=(*contact)[2];
  intent.approachX=goalX;intent.approachZ=goalZ;
 }
 if(direct){
  request->shieldPolygon=0;request->shieldX=0;request->shieldZ=0;request->shieldRadius=0;
  intent.approachX=goalX;intent.approachZ=goalZ;
 }
 auto& route=s.routeSlots[slot];
 route.points=std::move(points);route.actor=intent.actor;route.originX=p.x;route.originZ=p.z;
 route.active=true;route.pendingResources=true;route.generation=nextGateRouteGeneration(route.generation);
 intent.slot=slot;intent.generation=route.generation;intent.topology=lazy_route_revision();
 intent.routeStartX=float(p.x);intent.routeStartZ=float(p.z);intent.routeCursor=0;
 intent.state=PlanningState::AwaitingResources;intent.animalRouteRequest=request;
 request->sequence=emitIntentChange(s,intent);s.entityRevision++;return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_replan_shield_crop(double actor,double session,double polygon){
 return replanStoppedShieldCrop(actor,session,polygon,nullptr);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_replan_protected_crop(double actor,double session,double polygon,
 double shieldX,double shieldZ,double radius,double approachX,double approachZ){
 const std::array<double,5> contact{shieldX,shieldZ,radius,approachX,approachZ};
 return replanStoppedShieldCrop(actor,session,polygon,&contact);
}
EMSCRIPTEN_KEEPALIVE int nav_animal_replan_expired_shield_crop(double actor,double session,double polygon,
 double approachX,double approachZ){
 const std::array<double,2> direct{approachX,approachZ};
 return replanStoppedShieldCrop(actor,session,polygon,nullptr,&direct);
}
// The expired pending program has no acquired route to revoke. Preserve its
// original stop or completed strike and discard only the uncommitted request.
EMSCRIPTEN_KEEPALIVE int nav_animal_retire_expired_shield_request(double actor,double session,double polygon,double sequence){
 auto& s=state();
 if(!integer(actor)||session!=s.session||!integer(polygon)||polygon>std::numeric_limits<int>::max()||!integer(sequence)||
    s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||!spatialShieldPolygonAbsent(int(polygon)))return -2;
 const auto i=s.activeIntents.find(uint64_t(actor));
 if(i==s.activeIntents.end())return -2;
 auto& intent=i->second;
 const auto& q=intent.animalRouteRequest;
 if(!q||q->shieldPolygon!=polygon||q->sequence!=sequence||!animalRouteRequestCurrent(s,intent,false))return -2;
 if(!intent.stoppedShieldCrop){
  const auto* h=finishedAnimalStrikeFor(s,uint64_t(actor));
  if(!h||h->session!=s.session||h->actor!=uint64_t(actor)||h->body!=q->body||h->target!=q->target||h->center!=q->center||
     h->at>q->at||!h->covered||h->covered->shieldPolygon!=polygon||h->covered->shieldX!=q->shieldX||
     h->covered->shieldZ!=q->shieldZ||h->covered->shieldRadius!=q->shieldRadius||q->entering||
     h->x!=q->x||h->z!=q->z||h->yaw!=q->heading||h->phase!=q->phase||h->radius!=q->radius)return -2;
  releaseIntent(s,intent.actor,PlanningState::Cancelled);
  s.activeIntents.erase(i);
  s.entityRevision++;
  return 1;
 }
 if(intent.stoppedShieldCrop->polygon!=polygon)return -2;
 auto hold=std::move(*intent.stoppedShieldCrop);
 releaseRoute(s,intent);
 intent.state=PlanningState::NeedsPlan;
 intent.stoppedShieldCrop=std::move(hold);
 if(!stoppedShieldCropCurrent(s,intent,*intent.stoppedShieldCrop))return -2;
 s.entityRevision++;
 return 1;
}
extern "C++" void spatialIntentCompleteShieldCropStops(int polygon){
 auto& s=state();
 auto captured=std::exchange(s.pendingShieldCropStops,{});
 if(polygon<=0)return;
 for(auto& hold:captured){
   auto& intent=s.activeIntents.at(uint64_t(hold.stop.source.actor));
   if(hold.stop.request){
     releaseRoute(s,intent);
     intent.state=PlanningState::NeedsPlan;
   }
   hold.polygon=polygon;
   if(stoppedShieldCropCurrent(s,intent,hold))intent.stoppedShieldCrop=std::move(hold);
 }
}
EMSCRIPTEN_KEEPALIVE int nav_animal_stopped_shield_crop(double actor){
 auto& s=state();if(!integer(actor))return 0;const auto i=s.activeIntents.find(uint64_t(actor));
 if(i==s.activeIntents.end()||!i->second.stoppedShieldCrop)return 0;
 const auto& stopped=*i->second.stoppedShieldCrop;const auto& p=stopped.stop;
 const auto& intent=i->second;const auto& q=intent.animalRouteRequest;
 const bool request=q&&animalRouteRequestCurrent(s,intent)&&q->body==p.source.body&&q->target==stopped.routeSource->target&&
   q->x==p.x&&q->z==p.z&&q->heading==p.yaw&&q->phase==p.phase;
 if(!request&&!stoppedShieldCropCurrent(s,intent,stopped))return -2;
 s.stoppedShieldCropResult={actor,double(stopped.routeSource->body),double(stopped.routeSource->target),
   double(stopped.polygon),p.time,p.x,p.z,p.yaw,p.phase,p.source.generation,p.source.assignment,p.source.ticket};
 return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_stopped_shield_crop_ptr(){return state().stoppedShieldCropResult.data();}
// The strict 25m rule belongs to the animal's semantic declaration. Gate
// activation is closed and conservative, so use its finite range only after
// proving a non-tangent open intersection. No per-frame geometry queries.
static int animalRunDistance(const RouteSlot& route,const NativeAnimalRouteRequest& q,double& distance){
 distance=0;if(!q.entering||std::hypot(q.x-q.centerX,q.z-q.centerZ)<25)return 1;
 double x=q.x,z=q.z,travelled=0;
 for(size_t i=0;i<route.points.size();i+=2){const double nx=route.points[i],nz=route.points[i+1],dx=nx-x,dz=nz-z,length=std::hypot(dx,dz);
  if(length>0){
   const long double vx=dx,vz=dz,rx=(long double)q.centerX-x,rz=(long double)q.centerZ-z;
   const long double cross=rx*vz-rz*vx,quadratic=(vx*vx+vz*vz)*625-cross*cross;
   if(quadratic>0){double range[2];const int hit=spatialNativeGateCircleRange(x,z,nx,nz,q.centerX,q.centerZ,25,range);
    if(hit<0)return -6;
    if(hit&&range[0]<range[1]){distance=travelled+length*range[0];return 1;}
   }
  }
  travelled+=length;x=nx;z=nz;
 }
 distance=travelled;return 1;
}

static const RouteSlot* centerEncounterHome(const IntentState& s,const ActiveIntent& animal,
    const NativeAnimalRouteRequest& request,uint64_t worker,uint64_t assignment,uint64_t event){
 if(spatial_world_biome()!=1||spatial_body_count()!=2||!request.attackCenter||animal.retreat||!worker||
    worker==animal.actor||!event||!assignment||request.shieldPolygon||!animalRouteRequestCurrent(s,animal))return nullptr;
 const auto found=s.activeIntents.find(worker);
 if(found==s.activeIntents.end()||found->second.assignmentSequence!=assignment||!nativeHomeBodyCurrent(s,found->second))return nullptr;
 const auto& route=s.routeSlots[found->second.slot];const auto& binding=route.homeBinding;
 if(!binding||!binding->requestSource||binding->requestSource->raidSpawnSequence!=event||
    binding->centerFlight.animal.get()!=&request||route.reservationBody==request.body||
    !route.hasExecution||route.executionPose[6]||route.executionPose[7]!=s.effectiveTime||
    (route.gateReservations.empty()?!s.gates.empty():!settledCenterEncounterGate(s,route,found->second.slot)))return nullptr;
 return &route;
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_center_encounter_home(double worker,double animal,double assignment,double sequence,double event){
 auto& s=state();
 if(!integer(worker)||!integer(animal)||!integer(assignment)||!integer(sequence)||!integer(event))return -1;
 const auto found=s.activeIntents.find(uint64_t(animal));
 if(found==s.activeIntents.end()||!found->second.animalRouteRequest||found->second.animalRouteRequest->sequence!=uint64_t(sequence))return -2;
 return centerEncounterHome(s,found->second,*found->second.animalRouteRequest,uint64_t(worker),uint64_t(assignment),uint64_t(event))?1:0;
}
static int proveColdRetreatProgram(const IntentState&,const NativeAnimalRouteRequest&,const FarmBirthSavedRetreatProgram&,RouteSlot&);
static bool coldRetreatRouteCurrent(const IntentState&,const PendingNativeMotionDraft&,const RouteSlot*);
static int prepareAnimalRouteDraft(IntentState& s,const ActiveIntent& intent,
    const std::shared_ptr<const NativeAnimalRouteRequest>& q,PendingNativeMotionDraft& d,double at){
 d.animalRouteSource=q;d.body=q->body;d.slot=intent.slot;d.generation=intent.generation;
 const auto& birth=s.farmBirthContact;
 if(birth&&birth->retreat==q&&birth->restoredRetreat){
  const int result=proveColdRetreatProgram(s,*q,*birth->restoredRetreat,d.route);
  d.topology=lazy_route_revision();return result;
 }
 const auto& gate=q->collapsingGateSource;
 if(gate){
   const auto& predecessor=s.finishedAnimalStrikes;
   const auto strike=predecessor.find(q->actor);
   const auto wall=s.targets.find(gate->attackGate);
   const auto mechanism=s.gates.find(gate->attackGate);
   const bool source=q->restoredCollapsingGate?
     mechanism!=s.gates.end()&&mechanism->second.status==0&&mechanism->second.mechanism==gate->attackGateMechanism:
     strike!=predecessor.end()&&strike->second.gateSource==gate&&strike->second.body==q->body;
   const auto home=q->restoredCollapsingGate?gate->gateFlightHome:nullptr;
   const auto worker=home?s.activeIntents.find(home->actor):s.activeIntents.end();
   const bool restoredPair=worker!=s.activeIntents.end()&&spatial_body_count()==2&&nativeHomeBodyCurrent(s,worker->second)&&
     s.routeSlots[worker->second.slot].homeBinding->requestSource==home&&
     s.routeSlots[worker->second.slot].homeBinding->centerFlight.animal==q;
   const auto target=s.targets.find(q->target);
   const bool palisadeWall=q->wallBarrier&&shelteredAttackPalisade(s,gate->attackGate,gate->attackGateMechanism)&&
     target!=s.targets.end()&&intactAttackSolidWall(s,target->second,q->wallBarrier);
   if((!q->attackCenter&&!palisadeWall)||intent.retreat||!source||wall==s.targets.end()||wall->second.status!=1||
      wall->second.kind!=3||(!restoredPair&&!gateFlightHomeRetired(s,*gate)&&
        (strike==predecessor.end()||!finishedGateFlightHomeCurrent(s,strike->second,*gate))))return -2;
 }
 d.route.attackGate=gate?gate->attackGate:q->attackGate;
 d.route.attackGateMechanism=gate?gate->attackGateMechanism:q->attackGateMechanism;
 const int previous=lazy_selected_context();if(previous!=intent.profile)spatial_select_nav_profile_index(intent.profile);
 int result=prepareRouteTiming(d.route,intent.actor,q->x,q->z,at,q->radius,1,0,0,false,true);d.topology=lazy_route_revision();
 if(previous!=intent.profile)spatial_select_nav_profile_index(previous);recordTimingResult(s,result);if(result!=1)return -7;
 d.route.originYaw=q->heading;d.route.motionOffset[1]=q->phase;
 if(intent.retreat)d.route.runDistance=d.route.distances.empty()?0:d.route.distances.back();
 else{result=animalRunDistance(d.route,*q,d.route.runDistance);if(result!=1)return result;}
 d.route.runSpeed=d.route.runDistance>0?3.8:0;result=routeTimingRepresentable(d.route);if(result!=1){recordTimingResult(s,result);return -7;}
 return 1;
}
// At a disk cut, a moving peer may occupy a bend of another acquired route.
// Validate their residual programs together, before serial GPU admission.
// The clock cannot advance until the exact requests have all committed.
EMSCRIPTEN_KEEPALIVE int nav_animal_cold_routes(double session,int count){
 auto& s=state();
 if(session!=double(s.session)||count<1||size_t(count)>s.coldAnimalBodies.size())return -1;
 if(s.causalClock||s.executionEnabled||s.proposalOpen||s.barrierProposal.pending||s.worldMutationPreview||
    !s.restoringRoutes.empty()||!coldAnimalCohortReady(s))return -2;
 decltype(s.restoringRoutes) owners;
 std::vector<RouteSlot> routes;routes.reserve(count);
 for(int i=0;i<count;i++){
  const double actor=s.coldAnimalBodyInput[2*i],body=s.coldAnimalBodyInput[2*i+1];
  if(!integer(actor)||!integer(body)||!coldAnimalBodyMatches(s,uint64_t(actor),uint64_t(body)))return -2;
  const auto found=s.activeIntents.find(uint64_t(actor));
  if(found==s.activeIntents.end()||!animalRouteRequestCurrent(s,found->second))return -2;
  const auto& intent=found->second;const auto& q=intent.animalRouteRequest;
  if(q->body!=uint64_t(body)||!owners.emplace(q->body,q).second)return -2;
  PendingNativeMotionDraft d;d.route.points=s.routeSlots[intent.slot].points;
  if(prepareAnimalRouteDraft(s,intent,q,d,s.effectiveTime)!=1)return -3;
  for(const auto& other:routes){
   double at;s.reservationPairs++;
   if(reservationConflict({&d.route},{&other},d.route.radius+other.radius,s.effectiveTime,at))return -4;
  }
  routes.push_back(std::move(d.route));
 }
 s.restoringRoutes=std::move(owners);return 1;
}
static bool prepareAnimalPeerDetour(IntentState& s,const ActiveIntent& intent,
    const std::shared_ptr<const NativeAnimalRouteRequest>& source,const SpatialBodyView& body,PendingNativeMotionDraft& draft){
 const auto conflict=s.reservationResult;
 const bool waveBody=liveAnimalWaveBody(s,source->actor,source->body);
 if(conflict[0]!=1||source->shieldPolygon||draft.route.points.empty()||
    (!waveBody&&(source->attackCenter||!intent.retreat&&!finishedAnimalStrikeFor(s,source->actor))))return false;
 // Waiting crop and retreat owners may block each other's original path.
 // Retain the exact leased endpoint; forecast crossings still wait.
 const auto peer=std::find_if(s.activeIntents.begin(),s.activeIntents.end(),[&](const auto& item){
  const auto& other=item.second;
  const auto& request=other.animalRouteRequest;
  return request&&request->body==uint64_t(conflict[1])&&!request->attackCenter&&
    !request->shieldPolygon&&animalRouteRequestCurrent(s,other);
 });
 if(waveBody?!std::any_of(s.liveAnimalWaveBodies.begin(),s.liveAnimalWaveBodies.end(),
    [&](const auto& owner){return owner.second==uint64_t(conflict[1]);}):peer==s.activeIntents.end())return false;
 const int previous=lazy_selected_context();
 if(previous!=intent.profile)spatial_select_nav_profile_index(intent.profile);
 const auto& original=draft.route.points;
 const int count=spatialBodyDetourFrom(source->body,source->x,source->z,original[original.size()-2],original.back(),-1,
   waveBody?original.data():nullptr,waveBody?original.size()/2:0);
 bool admitted=false;
 if(count>0&&count<=4096){
  const auto* points=spatial_bodies_result_ptr();
  PendingNativeMotionDraft candidate;
  candidate.route.points.assign(points,points+size_t(count)*2);
  if(prepareAnimalRouteDraft(s,intent,source,candidate,s.effectiveTime)==1){
   s.reservationChecks++;s.reservationResult.fill(0);
   if(reserveRouteClear(s,intent,candidate.route,source->body,body,true)){
    draft=std::move(candidate);admitted=true;
   }
  }
 }
 if(previous!=intent.profile)spatial_select_nav_profile_index(previous);
 if(!admitted){s.timingRejection=0;s.reservationResult=conflict;}
 return admitted;
}

static void captureAnimalRouteDraft(PendingNativeMotionDraft& d,uint64_t intents){
 const auto& birth=state().farmBirthContact;
 const bool cold=birth&&birth->restoredRetreat&&birth->retreat==d.animalRouteSource;
 captureNativeMotionRows(d,cold?std::optional<double>{d.animalRouteSource->at}:std::nullopt);const auto& r=d.route;
 if(cold)for(size_t row=0;row<d.rows.size();row+=16)d.rows[row+4]=sampleRouteTiming(r,d.rows[row])[3];
 const auto& q=*d.animalRouteSource;
 const double length=r.distances.empty()?0:r.distances.back();
 const auto cut=cold?sampleRouteTiming(r,q.at):std::array<double,18>{};
 d.header={1,double(r.actor),double(d.body),double(d.generation),double(nextGateRouteGeneration(d.generation)),double(r.profile),0,r.radius,cold?q.x:r.originX,cold?q.z:r.originZ,cold?q.at:r.startTime,routeTimeAtDistance(r,length),length-cut[2],r.speed,r.runDistance-cut[12],r.runSpeed,0,1,double(r.points.size()/2),double(d.rows.size()/16),double(d.slot),double(q.sequence),q.at,double(intents)};
}
static std::shared_ptr<const NativeHomeResourceRequest> currentCarryFlightHome(const IntentState& s,uint64_t worker,uint64_t sequence){
 const auto found=s.activeIntents.find(worker);
 if(found==s.activeIntents.end())return nullptr;
 const auto& intent=found->second;const auto& request=intent.homeRequest;
 return request&&request->sequence==sequence&&request->raidSpawnSequence&&request->stoppedDeliveryCrate&&
   request->stoppedTaskSourceSequence&&request->stoppedTaskSourceGeneration&&nativeHomeRequestBodyCurrent(s,intent)?request:nullptr;
}
static bool carryFlightHomeRetired(const IntentState& s,const NativeAnimalRouteRequest& q){
 const auto& home=q.carryFlightHome;
 if(!home||home!=s.retiredCarryFlightHome||spatial_body_count()!=1||s.activeIntents.count(home->actor))return false;
 const auto worker=s.workers.find(home->actor);
 return worker!=s.workers.end()&&worker->second.inactiveSequence&&!worker->second.body&&!worker->second.bodyBound;
}
static bool gateFlightHomeRetired(const IntentState& s,const NativeAnimalRouteRequest& q){
 if(!q.gateFlightHome&&!q.restoredGateWorker)return waveGateOwner(s,q);
 if(q.restoredGateWorker){
   return restoredGateHomeCurrent(s,q.restoredGateWorker,q.center?q.center:q.restoredGateCenter);
 }
 const auto& home=q.gateFlightHome;
 const auto& retired=s.retiredGateFlightHome;
 const auto original=retired?retired->centerFlight.animal:nullptr;
 if(!home||!retired||retired->requestSource!=home||!original||
    original->body!=q.body||original->actor!=q.actor||
    (original->collapsingGateSource.get()!=&q&&(original->attackGate!=q.attackGate||
      original->attackGateMechanism!=q.attackGateMechanism))||
    spatial_body_count()!=1||s.activeIntents.count(home->actor))return false;
 const auto worker=s.workers.find(home->actor);
 return worker!=s.workers.end()&&worker->second.inactiveSequence&&!worker->second.body&&!worker->second.bodyBound;
}
static int stageAnimalRoute(double actor,double session,double requestSequence,
    uint64_t encounterWorker=0,uint64_t homeAssignment=0,uint64_t raidEvent=0){
 auto& s=state();if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 s.reservationResult.fill(0);
 if(!integer(actor)||session!=double(s.session)||!integer(requestSequence))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end()||!animalRouteRequestCurrent(s,found->second))return -2;
 const auto& intent=found->second;const auto q=intent.animalRouteRequest;
 if(q->sequence!=uint64_t(requestSequence)||s.restoredEncounterWorker&&
    s.restoredEncounterWorker->approach==q&&!restoredEncounterApproachCurrent(s,*q))return -2;
 const auto& birth=s.farmBirthContact;
 if(birth&&birth->restoredRetreat&&birth->retreat==q&&!farmBirthRetreatHome(s,*birth))return -2;
 PendingNativeMotionDraft d;d.route.points=s.routeSlots[intent.slot].points;
 const auto cold=s.restoringRoutes.find(q->body);
 const bool restoring=cold!=s.restoringRoutes.end();
 if(restoring&&(cold->second!=q||q->at!=s.effectiveTime||encounterWorker))return -2;
 int result=prepareAnimalRouteDraft(s,intent,q,d,s.effectiveTime);
 bool alternatePath=false;
 // A reserved approach may contain coarse graph edges that fail the body sweep.
 // Search with that sweep enabled while preserving the reserved endpoint.
 if(!restoring&&result==-7&&s.timingRejection==1&&!intent.retreat&&!q->shieldPolygon&&
    !d.route.points.empty()&&liveAnimalWaveBody(s,q->actor,q->body)){
  const int previous=lazy_selected_context();if(previous!=intent.profile)spatial_select_nav_profile_index(intent.profile);
  const int count=spatial_world_animal_retreat_route(float(q->x),float(q->z),d.route.points[d.route.points.size()-2],d.route.points.back(),q->radius);
  if(count>0&&count<=4096){
   const auto* points=spatial_world_route_ptr();
   d.route.points.assign(points,points+size_t(count)*2);
   result=prepareAnimalRouteDraft(s,intent,q,d,s.effectiveTime);
   alternatePath=true;
  }
  if(previous!=intent.profile)spatial_select_nav_profile_index(previous);
 }
 if(result!=1)return result;
 SpatialBodyView body;if(!spatialReadBody(q->body,body))return -3;

 if(!encounterWorker&&spatial_body_count()>1&&homeReturnCensus(s,0,q->actor)){
  // Mixed independent routes require more than collision clearance.
  // Never run straight through a legal worker contact.
  for(const auto& [actor,peer]:s.activeIntents)if(peer.home){
   if(peer.homeRequest)return 0;
   const auto& route=s.routeSlots[peer.slot];double at;
   if(reservationConflict({&route},{&d.route},q->radius+1.1,s.effectiveTime,at))return 0;
  }
 }
 if(encounterWorker){
  const auto* home=centerEncounterHome(s,intent,*q,encounterWorker,homeAssignment,raidEvent);
  if(!home)return -2;
  if(home->distances.empty()||d.route.distances.empty())return 0;
  const auto& peer=s.activeIntents.at(encounterWorker);
  double reachAt=0,collisionAt=0;
  if(!reservationConflict({home},{&d.route},q->radius+1.1,s.effectiveTime,reachAt)||reachAt<=s.effectiveTime||
     reachAt>=std::min(routeTimeAtDistance(*home,home->distances.back()),routeTimeAtDistance(d.route,d.route.distances.back())))return 0;
  const auto encounterPose=reservationPosition({home},reachAt);
  if(!centerEncounterAfterGate(s,*home,peer.slot,reachAt,encounterPose.first,encounterPose.second,encounterPose.first,encounterPose.second))return 0;
  const bool collision=reservationConflict({home},{&d.route},q->radius+home->radius,s.effectiveTime,collisionAt);
  d.route.centerEncounter=CenterEncounterPermit{encounterWorker,home->reservationBody,homeAssignment,
    intent.actor,q->body,q->sequence,raidEvent,peer.slot,peer.generation,reachAt,collision?std::optional<double>{collisionAt}:std::nullopt};
 }
 s.reservationChecks++;
 if(!reserveRouteClear(s,intent,d.route,q->body,body,alternatePath)){
  if(restoring)return -2;
  if(!prepareAnimalPeerDetour(s,intent,q,body,d))return 0;
 }
 // A new route can enter a sweep that the stationary body cleared.
 // Include the actual detour, after the peer reservation check.
 if(liveAnimalWaveBody(s,q->actor,q->body))for(const auto& [id,gate]:s.gates){
  if(gateMotionPending(gate,s.effectiveTime)&&
     !gateSweepPair(s,gate,{&d.route},d.route.radius,s.effectiveTime,gateMotionEnd(gate)).clear)return 0;
 }
 result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;p.kind=26;captureAnimalRouteDraft(d,p.intents);
 p.animalRoute=std::move(d);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_stage(double actor,double session,double sequence){return stageAnimalRoute(actor,session,sequence);}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_center_encounter_stage(double actor,double session,double sequence,double worker,double assignment,double event){
 if(!integer(worker)||!integer(assignment)||!integer(event))return -1;
 return stageAnimalRoute(actor,session,sequence,uint64_t(worker),uint64_t(assignment),uint64_t(event));
}
extern "C" EMSCRIPTEN_KEEPALIVE int nav_center_encounter_witness(double session,double ticket){
 auto& s=state();const auto& p=s.barrierProposal;
 if(!p.pending||p.kind!=26||session!=double(p.session)||ticket!=double(p.ticket)||!p.animalRoute||!p.animalRoute->route.centerEncounter)return 0;
 const auto& c=*p.animalRoute->route.centerEncounter;
 s.centerEncounterWitness={double(c.worker),double(c.workerBody),double(c.homeAssignment),double(c.homeSlot),double(c.homeGeneration),
    double(c.animal),double(c.animalBody),double(c.request),double(c.spawn),p.at,c.reachAt,c.collisionAt.value_or(0),double(p.ticket),double(s.session)};
 return 1;
}
extern "C" EMSCRIPTEN_KEEPALIVE const double* nav_center_encounter_witness_ptr(){return state().centerEncounterWitness.data();}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_snapshot(double session,double ticket){const auto& p=state().barrierProposal;return p.animalRoute&&p.kind==26?takeWorldMutationBoundary(session,ticket,double(p.intents),p.at,double(p.clock),26):-1;}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_route_proposal_header_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==26&&p.animalRoute?p.animalRoute->header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_rows(double session,double ticket){const int v=nav_animal_route_proposal_snapshot(session,ticket);return v==1?int(state().barrierProposal.animalRoute->rows.size()/16):v;}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_route_proposal_rows_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==26&&p.animalRoute?p.animalRoute->rows.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_points(double session,double ticket){const int v=nav_animal_route_proposal_snapshot(session,ticket);return v==1?int(state().barrierProposal.animalRoute->route.points.size()/2):v;}
EMSCRIPTEN_KEEPALIVE const float* nav_animal_route_proposal_points_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==26&&p.animalRoute?p.animalRoute->route.points.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_cancel(double session,double ticket){const auto& p=state().barrierProposal;return p.kind==26&&p.animalRoute?nav_intent_barrier_proposal_cancel(session,ticket):0;}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_revalidate(double session,double ticket){
 auto& s=state();auto& p=s.barrierProposal;if(!p.pending||p.kind!=26||!p.animalRoute||session!=double(p.session)||ticket!=double(p.ticket))return -1;
 auto old=std::move(*p.animalRoute);clearWorldMutationProposal(p);const auto& e=old.route.centerEncounter;
 const int result=stageAnimalRoute(double(old.route.actor),session,double(old.animalRouteSource->sequence),e?e->worker:0,e?e->homeAssignment:0,e?e->spawn:0);
 if(result!=1)return result;
 auto& next=*p.animalRoute;if(next.animalRouteSource!=old.animalRouteSource){clearWorldMutationProposal(p);return -2;}
 next.previousAnimal=NativeAnimalRouteOrigin{old.header,uint64_t(ticket)};
 const auto& birth=s.farmBirthContact;
 const bool cold=birth&&birth->restoredRetreat&&birth->retreat==next.animalRouteSource;
 const bool exact=sameNativeMotionDraft(old,next);
 const bool projection=cold?exact&&old.header[10]==next.header[10]&&old.header[11]==next.header[11]:sameNativeMotionDraft(old,next,true);
 next.timeTranslation={2,ticket,double(p.ticket),old.header[10],old.header[11],next.header[10],next.header[11],exact?1.:0.,1,projection?1.:0.,1};return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_route_proposal_time_translation_ptr(double session,double ticket){const auto& p=state().barrierProposal;return p.pending&&p.kind==26&&p.animalRoute&&session==double(p.session)&&ticket==double(p.ticket)&&p.animalRoute->timeTranslation[0]==2?p.animalRoute->timeTranslation.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_animal_route_proposal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){
 auto& s=state();if(!integer(preparedTicket)||!s.barrierProposal.animalRoute)return -1;
 const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,26);if(valid!=1)return valid;
 auto& pending=*s.barrierProposal.animalRoute;const auto found=s.activeIntents.find(pending.route.actor);
 if(found==s.activeIntents.end()||found->second.animalRouteRequest!=pending.animalRouteSource||
    !animalRouteRequestCurrent(s,found->second)||s.restoredEncounterWorker&&
    s.restoredEncounterWorker->approach==pending.animalRouteSource&&!restoredEncounterApproachCurrent(s,*pending.animalRouteSource)){
   clearWorldMutationProposal(s.barrierProposal);return -2;
 }

 if(const auto& encounter=pending.route.centerEncounter;encounter){
  const auto& c=*encounter;
  if(!centerEncounterHome(s,found->second,*pending.animalRouteSource,c.worker,c.homeAssignment,c.spawn)){
    clearWorldMutationProposal(s.barrierProposal);return -2;
  }
 }
 const auto& source=*pending.animalRouteSource;
 if(const auto& birth=s.farmBirthContact;birth&&
    ((birth->approach==pending.animalRouteSource&&farmBirthApproachFallDeadline(s,pending.route,birth->home->body)<=s.effectiveTime)||
     (birth->stationary==pending.animalRouteSource&&
      farmBirthStationaryDeadline(s,pending.route,birth->home->body)<=s.effectiveTime))){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 const auto& home=pending.animalFlightHome;
 if(source.attackGateMechanism&&(home?home->requestSource!=source.gateFlightHome:!gateFlightHomeRetired(s,source))){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 const auto* finished=finishedAnimalStrikeFor(s,source.actor);
 if(const auto& birth=s.farmBirthContact;birth&&birth->retreat==pending.animalRouteSource){
  const auto* worker=farmBirthRetreatHome(s,*birth);
  const auto [attack,ticket]=farmBirthHomeStrikeIdentity(*birth);
  double overlap;
  if(birth->restoredRetreat?!coldRetreatRouteCurrent(s,pending,worker):
     !worker||!attack||!found->second.retreat||source.body!=birth->animalBody||
     !finished||finished->attack!=attack||finished->ticket!=ticket||finished->at!=source.at||
     source.x!=finished->x||source.z!=finished->z||source.heading!=finished->yaw||source.phase!=finished->phase||
     reservationConflict({worker},{&pending.route},worker->radius+source.radius,s.effectiveTime,overlap)){
   clearWorldMutationProposal(s.barrierProposal);return -2;
  }
 }
 if(source.carryFlightHome&&(home?home->requestSource!=source.carryFlightHome:!carryFlightHomeRetired(s,source))){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 const int biome=spatial_world_biome();
 // Route and strike must agree on who occupies the other physical slots.
 // A complete animal census excludes a concurrent Home. Mixed bodies
 // still require the exact acquired worker program.
 if(!home&&spatial_body_count()>1&&!liveAnimalWaveBody(s,source.actor,source.body)&&!homeReturnCensus(s,0,source.actor)&&
    separatedCenterFlightBiome(biome)&&(biome==5||source.attackCenter||source.restoredFlightHome)){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 if(home){
  const auto w=s.activeIntents.find(home->requestSource->actor);
  if(spatial_body_count()!=2||w==s.activeIntents.end()||!nativeHomeBodyCurrent(s,w->second)||
     s.routeSlots[w->second.slot].homeBinding!=home||
     (home->centerFlight.animal!=pending.animalRouteSource&&!finishedCenterFlightSource(s,source,home.get()))){
   clearWorldMutationProposal(s.barrierProposal);return -2;
  }
 }else if(spatial_body_count()>1&&finished&&finishedCenterFlightSource(s,source,finished->flightHome.get())){
  clearWorldMutationProposal(s.barrierProposal);return -2;
 }
 auto binding=std::make_shared<NativeAnimalRouteBinding>();binding->actual={pending.header,uint64_t(ticket)};binding->source=pending.animalRouteSource;
 binding->flightHome=home;
 if(preparedTicket==ticket)binding->prepared=binding->actual;
 else if(pending.previousAnimal&&preparedTicket==double(pending.previousAnimal->ticket)&&pending.timeTranslation[9]==1)binding->prepared=*pending.previousAnimal;
 else return -9;
 if(auto& birth=s.farmBirthContact;birth&&birth->restoredRetreat&&birth->retreat==pending.animalRouteSource)
  birth->retreatHome=farmBirthRetreatHome(s,*birth)->homeBinding;
 auto d=std::move(pending);clearWorldMutationProposal(s.barrierProposal);auto& intent=found->second;
 d.route.active=true;d.route.generation=nextGateRouteGeneration(d.generation);d.route.reserved=true;d.route.reservationBody=d.body;
 releaseRoute(s,intent);s.routeSlots[d.slot]=std::move(d.route);s.reservedBodies.emplace(d.body,d.slot);s.residencyPinRevision++;
 auto& route=s.routeSlots[d.slot];intent.slot=d.slot;intent.generation=route.generation;intent.state=PlanningState::RouteActive;intent.topology=d.topology;intent.timingMode=1;intent.timingRadius=route.radius;intent.routeCursor=0;intent.routeStartX=float(route.originX);intent.routeStartZ=float(route.originZ);
 if(s.executionEnabled){s.executionEvaluations++;projectExecutedPose(s,route,sampleRouteTiming(route,s.effectiveTime));}
 // Keep the struck wall identity after the finished action is retired.
 if(intent.retreat&&finished&&finished->wallBarrier){
  binding->collapseWall=finished->target;
  binding->collapseBarrier=finished->wallBarrier;
 }else if(source.sourceCollapseWall){
  binding->collapseWall=source.sourceCollapseWall;
  binding->collapseBarrier=source.sourceCollapseBarrier;
 }
 s.finishedAnimalStrikes.erase(intent.actor);
 s.restoringRoutes.erase(d.body);
 binding->assignmentSequence=emitIntentChange(s,intent);route.animalRouteBinding=std::move(binding);intent.animalRouteRequest.reset();spatialRecordMotionResourceBoundary(session,ticket,time,26);return 1;
}

// Return the acquired source only through its current route generation. A
// prepared ticket or a freed/reassigned slot must never identify a live body.
EMSCRIPTEN_KEEPALIVE int nav_animal_route_binding(double session,double slot,double generation){
 auto& s=state();
 if(session!=double(s.session)||!integer(slot,true)||slot>=s.routeSlots.size()||!integer(generation))return 0;
 const auto& route=s.routeSlots[size_t(slot)];
 const auto& binding=route.animalRouteBinding;
 if(!binding||route.generation!=generation||!executionBindingCoherent(s,route.reservationBody,uint32_t(slot)))return 0;
 const auto& q=*binding->source;
 if(q.actor!=route.actor||q.body!=route.reservationBody||q.target!=s.activeIntents.at(q.actor).target)return 0;
 const auto& actual=binding->actual;
 const auto& ready=binding->prepared;
 s.animalRouteResult={1,session,slot,generation,double(q.actor),double(q.body),double(q.target),double(q.center),
   double(q.sequence),q.at,double(binding->assignmentSequence),double(actual.ticket),actual.header[10],actual.header[11],
   double(ready.ticket),ready.header[10],ready.header[11],q.centerX,q.centerZ,q.radius,q.x,q.z,q.phase,q.heading,
   animalAttackPurpose(q)};
 return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_route_binding_ptr(){return state().animalRouteResult.data();}

// The physical registry owns the subject across request, travel and strike.
// Zero denotes a different protocol. A broken acquired source is an error.
EMSCRIPTEN_KEEPALIVE int nav_animal_crop_state(double actor){
 auto& s=state();if(!integer(actor))return 0;
 const auto it=s.activeIntents.find(uint64_t(actor));if(it==s.activeIntents.end())return 0;
 const auto& intent=it->second;
 if(const auto& restored=intent.restoredAnimalStrike){
  const auto& q=*restored->source;
  const int mode=intent.animalStrike?3:5;
  if(!restoredAnimalStrikeCurrent(s,intent,mode==3))return -1;
  s.animalCropState={1,double(mode),actor,double(q.body),double(q.target),double(q.center),q.centerX,q.centerZ,
   q.radius,q.x,q.z,q.heading,q.phase,double(mode==3),0,0,s.effectiveTime,q.targetX,q.targetZ,double(q.sequence),
   0,0,animalAttackPurpose(q),double(q.shieldPolygon),double(restored->attackId),double(restored->clip),restored->duration,restored->remaining,q.at};
  return mode;
 }
 if(intent.stoppedShieldCrop&&intent.state==PlanningState::NeedsPlan){
  const auto& h=*intent.stoppedShieldCrop;const auto& p=h.stop;const auto& q=*h.routeSource;
  if(!stoppedShieldCropCurrent(s,intent,h))return -1;
  s.animalCropState={1,4,actor,double(q.body),double(q.target),double(q.center),q.centerX,q.centerZ,
   q.radius,p.x,p.z,p.yaw,p.phase,0,double(p.running),0,s.effectiveTime,q.targetX,q.targetZ,double(q.sequence),0,0,animalAttackPurpose(q)};
  return 4;
 }
 if(!intent.animal||intent.slot>=s.routeSlots.size())return 0;
 const auto& route=s.routeSlots[intent.slot];
 const auto binding=route.animalRouteBinding;
 const auto source=intent.animalRouteRequest?intent.animalRouteRequest:binding?binding->source:nullptr;
 if(!source)return 0;
 if((!animalRouteDestinationCurrent(s,intent,*source)&&!committedWaveStrikeLostCenter(s,intent,*source)&&
     !committedWaveStrikeLostCrop(s,intent,*source))||
    source->actor!=intent.actor||source->target!=intent.target||
    !route.active||route.actor!=intent.actor||route.generation!=intent.generation)return -1;
 const int mode=intent.animalRouteRequest?1:intent.animalStrike?3:2;
 SpatialBodyView body;if(!spatialReadBody(source->body,body)||body.kind!=1||body.flags!=1||body.r!=source->radius)return -1;
 if(mode==1){if(!animalRouteRequestCurrent(s,intent))return -1;}
 else if(!binding||!route.hasExecution||!executionBindingCoherent(s,source->body,intent.slot)||
         body.x!=route.executionPose[0]||body.z!=route.executionPose[1])return -1;
 const auto& pose=route.executionPose;
 s.animalCropState={1,double(mode),actor,double(source->body),double(source->target),double(source->center),
   source->centerX,source->centerZ,body.r,body.x,body.z,mode==1?source->heading:pose[4],
   mode==1?source->phase:pose[3],mode==1?0:pose[6],mode==1?0:pose[15],mode==1?0:pose[16],
   s.effectiveTime,source->targetX,source->targetZ,double(source->sequence)};
 if(mode==1){
   if(const auto* finished=finishedAnimalStrikeFor(s,intent.actor)){
     s.animalCropState[20]=double(finished->attack);
     s.animalCropState[21]=double(finished->ticket);
   }
 }
 s.animalCropState[22]=animalAttackPurpose(*source);
 s.animalCropState[23]=double(source->shieldPolygon);
 return mode;
}
EMSCRIPTEN_KEEPALIVE const double* nav_animal_crop_state_ptr(){return state().animalCropState.data();}

// Only a current 18 or 26 candidate can request the mixed encounter proof.
// Both other intervals and an arbitrary stop must be safe. Disjoint swept
// boxes are a conservative certificate for the latter, including delayed GO.
static std::array<double,4> encounterBounds(const ReservationPath& path){
 const auto* route=path.route;
 const double x=route?route->originX:path.x,z=route?route->originZ:path.z;
 std::array<double,4> b{x,z,x,z};
 if(route)for(size_t i=0;i<route->points.size();i+=2){
  const double nx=route->points[i],nz=route->points[i+1];
  b[0]=std::min(b[0],nx);b[1]=std::min(b[1],nz);
  b[2]=std::max(b[2],nx);b[3]=std::max(b[3],nz);
 }
 return b;
}
static bool separatedFlightRoutes(const ReservationPath& home,const ReservationPath& crop,double reach){
 const auto h=encounterBounds(home),a=encounterBounds(crop);
 const double x=std::max({0.,a[0]-h[2],h[0]-a[2]}),z=std::max({0.,a[1]-h[3],h[1]-a[3]});
 const double scale=std::max({1.,std::abs(h[0]),std::abs(h[1]),std::abs(h[2]),std::abs(h[3]),
                              std::abs(a[0]),std::abs(a[1]),std::abs(a[2]),std::abs(a[3])});
 return std::hypot(x,z)>reach+1e-7+64*std::numeric_limits<double>::epsilon()*scale;
}
using FlightPoint=std::pair<double,double>;
static FlightPoint flightVertex(const RouteSlot& route,size_t i){
 return {route.points[i*2],route.points[i*2+1]};
}
static double pointFlightSegmentDistance(FlightPoint p,FlightPoint a,FlightPoint b){
 const double x=b.first-a.first,z=b.second-a.second,length=std::hypot(x,z);
 if(length==0)return std::hypot(p.first-a.first,p.second-a.second);
 const double ux=x/length,uz=z/length;
 const double t=std::clamp((p.first-a.first)*ux+(p.second-a.second)*uz,0.0,length);
 return std::hypot(p.first-a.first-t*ux,p.second-a.second-t*uz);
}
static int flightOrientation(FlightPoint a,FlightPoint b,FlightPoint c){
 const double x=(b.first-a.first)*(c.second-a.second),z=(b.second-a.second)*(c.first-a.first);
 const double error=8*std::numeric_limits<double>::epsilon()*(std::abs(x)+std::abs(z)+1);
 return x-z>error?1:z-x>error?-1:0;
}
static bool flightSegmentsMeet(FlightPoint a,FlightPoint b,FlightPoint c,FlightPoint d,double reach){
 const double x=std::max({0.,std::min(c.first,d.first)-std::max(a.first,b.first),std::min(a.first,b.first)-std::max(c.first,d.first)}),
   z=std::max({0.,std::min(c.second,d.second)-std::max(a.second,b.second),std::min(a.second,b.second)-std::max(c.second,d.second)});
 if(std::hypot(x,z)>reach)return false;
 if(x==0&&z==0&&flightOrientation(a,b,c)*flightOrientation(a,b,d)<=0&&flightOrientation(c,d,a)*flightOrientation(c,d,b)<=0)return true;
 return pointFlightSegmentDistance(a,c,d)<=reach||pointFlightSegmentDistance(b,c,d)<=reach||
   pointFlightSegmentDistance(c,a,b)<=reach||pointFlightSegmentDistance(d,a,b)<=reach;
}
static bool homeSegmentMeetsAnimal(FlightPoint a,FlightPoint b,FlightPoint origin,const RouteSlot& animal,double reach){
 if(animal.points.empty())return flightSegmentsMeet(a,b,origin,origin,reach);
 for(size_t i=0;i<animal.points.size()/2;i++){
  const auto next=flightVertex(animal,i);
  if(flightSegmentsMeet(a,b,origin,next,reach))return true;
  origin=next;
 }
 return false;
}
// Walk the Home suffix backwards to its last unsafe edge. Every possible
// stop after the next knot is separated from the animal's entire trajectory.
// The knot comes from the admitted Home timetable, including gate holds.
static double centerFlightClearAt(const RouteSlot& home,const RouteSlot& animal,FlightPoint animalOrigin,double reach,double now){
 const auto hb=encounterBounds({&home}),ab=encounterBounds({&animal});
 const double scale=std::max({1.,std::abs(animalOrigin.first),std::abs(animalOrigin.second),
   std::abs(hb[0]),std::abs(hb[1]),std::abs(hb[2]),std::abs(hb[3]),std::abs(ab[0]),std::abs(ab[1]),std::abs(ab[2]),std::abs(ab[3])});
 const double required=reach+1e-7+64*std::numeric_limits<double>::epsilon()*scale;
 const FlightPoint end=home.points.empty()?FlightPoint{home.originX,home.originZ}:flightVertex(home,home.points.size()/2-1);
 if(homeSegmentMeetsAnimal(end,end,animalOrigin,animal,required))return std::numeric_limits<double>::infinity();
 const auto sample=reservationPosition({&home},now);
 for(size_t i=home.distances.size();i-->0;){
  const double endAt=routeTimeAtDistance(home,home.distances[i]);if(endAt<=now)break;
  const double startAt=i?routeTimeAtDistance(home,home.distances[i-1]):home.startTime;
  const auto start=startAt<=now?sample:i?flightVertex(home,i-1):FlightPoint{home.originX,home.originZ};
  if(homeSegmentMeetsAnimal(start,flightVertex(home,i),animalOrigin,animal,required))return endAt;
 }
 return now;
}
EMSCRIPTEN_KEEPALIVE int nav_center_flight_animal_ready(double worker,double animal,double request,double event){
 const auto& s=state();
 if(!integer(worker)||!integer(animal)||!integer(request)||!integer(event))return -1;
 const auto w=s.activeIntents.find(uint64_t(worker)),a=s.activeIntents.find(uint64_t(animal));
 if(a!=s.activeIntents.end()&&animalRouteRequestCurrent(s,a->second)){
  const auto& q=*a->second.animalRouteRequest;
  if(q.gateFlightHome&&q.sequence==uint64_t(request)&&q.gateFlightHome->actor==uint64_t(worker)&&
     q.gateFlightHome->raidSpawnSequence==uint64_t(event)&&gateFlightHomeRetired(s,q))return 1;
 }
 if(w==s.activeIntents.end()||a==s.activeIntents.end()||!nativeHomeBodyCurrent(s,w->second)||!animalRouteRequestCurrent(s,a->second))return -1;
 const auto& homeRoute=s.routeSlots[w->second.slot];const auto& home=*homeRoute.homeBinding;
 const auto& clearance=home.centerFlight;const auto& q=a->second.animalRouteRequest;
 if(!home.requestSource||home.requestSource->raidSpawnSequence!=uint64_t(event)||q->sequence!=uint64_t(request))return -1;
 if(clearance.animal==q){
  if(q->carryFlightHome){
   if(q->carryFlightHome!=home.requestSource||spatial_body_count()!=2)return -1;
   const auto& crop=s.routeSlots[a->second.slot];
   return centerFlightClearAt(homeRoute,crop,{q->x,q->z},
     q->radius+std::max(1.1,homeRoute.radius),s.effectiveTime)<=s.effectiveTime?1:0;
  }
  return s.effectiveTime>=clearance.readyAt?1:0;
 }
 if(spatial_body_count()!=2||!finishedCenterFlightSource(s,*q,&home))return -1;
 const auto& crop=s.routeSlots[a->second.slot];const double reach=q->radius+std::max(1.1,homeRoute.radius);
 return centerFlightClearAt(homeRoute,crop,{q->x,q->z},reach,s.effectiveTime)<=s.effectiveTime?1:0;
}
EMSCRIPTEN_KEEPALIVE double nav_qa_wall_ready_at(double worker,double animal){
 const auto& s=state();const auto w=s.activeIntents.find(uint64_t(worker)),a=s.activeIntents.find(uint64_t(animal));
 if(w==s.activeIntents.end()||a==s.activeIntents.end()||!nativeHomeBodyCurrent(s,w->second))return -1;
 const auto& binding=s.routeSlots[w->second.slot].homeBinding;
 const auto& q=a->second.animalRouteRequest;
 if(!q||!q->attackGateMechanism||binding->centerFlight.animal!=q)return -1;
 return binding->centerFlight.readyAt;
}
// Check the execution envelope here. The selected navigation profile and
// the registered animal body certify the exact radius when declaring a route.
static bool flightAnimalRadius(double radius){
 return std::isfinite(radius)&&radius>0&&radius<=2;
}

EMSCRIPTEN_KEEPALIVE int nav_flight_crop_proposal_clear(double session,double ticket,double worker,double animal,double event){
 auto& s=state();auto& p=s.barrierProposal;
 const int biome=spatial_world_biome();
 const bool separated=separatedCenterFlightBiome(biome);
 if(!integer(worker)||!integer(animal)||worker==animal||!integer(event)||event<=0||(biome!=0&&biome!=1&&!separated)||
    !p.pending||session!=double(s.session)||session!=double(p.session)||ticket!=double(p.ticket)||
    (p.kind!=18&&p.kind!=26)||spatial_body_count()!=2)return -2;
 const auto w=s.activeIntents.find(uint64_t(worker)),a=s.activeIntents.find(uint64_t(animal));
 if(w==s.activeIntents.end()||a==s.activeIntents.end()||!w->second.home||w->second.animal||!a->second.animal)return -2;
 const auto& wi=w->second;const auto& ai=a->second;
 if(const auto& birth=s.farmBirthContact;birth&&birth->restoredRetreat){
  if(birth->animal!=uint64_t(animal)||!birth->flightHome||birth->flightHome->actor!=uint64_t(worker)||
     birth->flightHome->raidSpawnSequence!=uint64_t(event))return -2;
  if(p.kind==18)return p.home&&coldRetreatHomeCurrent(s,*p.home)?1:0;
  return p.animalRoute&&p.animalRoute->animalRouteSource==birth->retreat&&
    coldRetreatRouteCurrent(s,*p.animalRoute,farmBirthRetreatHome(s,*birth))?1:0;
 }
 if(const auto& birth=s.farmBirthContact;birth&&birth->restoredHome&&p.kind==18&&
    birth->animal==uint64_t(animal)&&wi.homeRequest&&birth->flightHome==wi.homeRequest&&p.home&&
    p.home->homeRequestSource==wi.homeRequest&&event==double(wi.homeRequest->raidSpawnSequence))
  return farmBirthFlightRouteClear(s,p.home->route,wi.homeRequest.get(),birth->animalBody)?1:0;
 const auto& routeRequest=ai.animalRouteRequest;
 const auto restoredRetreat=routeRequest?routeRequest->restoredFlightHome:nullptr;
 const bool retreat=separated&&ai.retreat&&(p.kind==26||restoredRetreat);
 if(ai.retreat&&!retreat)return -2;
 const int mode=nav_animal_crop_state(animal);
 const auto& restored=ai.restoredAnimalStrike;
 if((mode<1||mode>3)&&!(p.kind==18&&mode==5&&restored)||(!retreat&&s.animalCropState[4]<=0)||!flightAnimalRadius(s.animalCropState[8]))return -2;
 const bool center=s.animalCropState[22]==1;
 const bool scopedGateFlight=mode==1&&routeRequest&&routeRequest->gateFlightHome&&routeRequest->attackGateMechanism;
 const auto& carryHome=restored?restored->source->carryFlightHome:routeRequest?routeRequest->carryFlightHome:nullptr;
 const bool carryCrop=bool(carryHome);
 if((biome==1||separated&&biome!=5)&&!center&&!retreat&&!carryCrop&&!scopedGateFlight)return -2;
 const auto* ar=restored?nullptr:&s.routeSlots[ai.slot];
 ReservationPath crop{mode==1&&!center&&!restoredRetreat&&!carryCrop&&!scopedGateFlight&&biome!=5?nullptr:ar,s.animalCropState[9],s.animalCropState[10]};
 const RouteSlot* hr=nullptr;auto source=std::shared_ptr<const NativeHomeResourceRequest>(wi.homeRequest);
 if(source){if(!nativeHomeRequestBodyCurrent(s,wi))return -2;}
 else{
  if(!nativeHomeBodyCurrent(s,wi)||wi.slot>=s.routeSlots.size())return -2;
  hr=&s.routeSlots[wi.slot];source=hr->homeBinding->requestSource;
 }
 if(!source||source->actor!=uint64_t(worker)||source->raidSpawnSequence!=uint64_t(event)||double(source->body)==s.animalCropState[3])return -2;
 if(scopedGateFlight&&source!=routeRequest->gateFlightHome)return -2;
 if((restoredRetreat&&source!=restoredRetreat)||(carryCrop&&source!=carryHome))return -2;
 if(separated&&!movingHomeFlightSource(*source))return -2;
 ReservationPath home{hr,source->x,source->z};
 // Game.updateWorkerEncounters includes the frontal-attack radius as well as collision.
 const double reach=s.animalCropState[8]+std::max(1.1,source->radius);
 if(p.kind==18){
  if(!p.home||p.home->homeRequestSource!=source||p.home->route.actor!=wi.actor||p.home->body!=source->body)return -2;
  home.route=&p.home->route;
  if(separated&&!scopedGateFlight){
   if(mode==5?restored->flightHome!=source:mode!=1||!animalRouteRequestCurrent(s,ai))return -2;
   if(!separatedFlightRoutes(home,crop,reach))return 0;
   p.home->centerFlight={mode==5?restored->source:ai.animalRouteRequest,s.effectiveTime};
   return 1;
  }
  if(source->flightRecoveryHit){
   if(!coldRecoveredFlightHome(*source))return mode==2&&p.home->centerFlight.animal&&p.home->centerFlight.readyAt==s.effectiveTime?1:0;
   if(mode!=1||!center||!ar||!animalRouteRequestCurrent(s,ai)||!p.home->route.gateReservations.empty())return -2;
   if(!separatedFlightRoutes(home,crop,reach))return 0;
   p.home->centerFlight={ai.animalRouteRequest,s.effectiveTime};
   return 1;
  }
  if(mode==5){
   if((!center&&!carryCrop)||restored->flightHome!=source)return -2;
   double contact;
   if(reservationConflict(home,crop,reach,s.effectiveTime,contact))return 0;
   p.home->centerFlight={restored->source,s.effectiveTime};
   return 1;
  }
  if((center||carryCrop||scopedGateFlight)&&mode==1){
   if(!ai.animalRouteRequest||!animalRouteRequestCurrent(s,ai))return -2;
   // Only Home can acquire now. The animal is stationary until its own GO.
   double contact;
   if(reservationConflict(home,{nullptr,crop.x,crop.z},reach,s.effectiveTime,contact))return 0;
   const double readyAt=centerFlightClearAt(*home.route,*ar,{crop.x,crop.z},reach,s.effectiveTime);
   p.home->centerFlight={ai.animalRouteRequest,readyAt};
   return 1;
  }
 }else{
  if(!p.animalRoute||p.animalRoute->animalRouteSource!=ai.animalRouteRequest||p.animalRoute->route.actor!=ai.actor||mode!=1)return -2;
  if((separated||carryCrop||scopedGateFlight)&&!hr)return -2;
  crop.route=&p.animalRoute->route;
  if(retreat){
   if(!routeRequest||(restoredRetreat?hr->homeBinding->centerFlight.animal!=routeRequest:
       !finishedCenterFlightSource(s,*routeRequest,hr->homeBinding.get())))return -2;
   if(!separatedFlightRoutes(home,crop,reach))return 0;
   p.animalRoute->animalFlightHome=hr->homeBinding;
   return 1;
  }
  if(const auto& encounter=crop.route->centerEncounter;encounter){
   const auto& c=*encounter;
   return hr&&c.worker==wi.actor&&c.animal==ai.actor&&c.homeAssignment==wi.assignmentSequence&&c.spawn==uint64_t(event)&&
     centerEncounterHome(s,ai,*ai.animalRouteRequest,c.worker,c.homeAssignment,c.spawn)==hr?1:-2;
  }
  if((center||separated||carryCrop||scopedGateFlight)&&hr){
   if(nav_center_flight_animal_ready(worker,animal,double(ai.animalRouteRequest->sequence),event)!=1)return 0;
   if(separated&&!scopedGateFlight?!separatedFlightRoutes(home,crop,reach):
      centerFlightClearAt(*hr,*crop.route,{crop.route->originX,crop.route->originZ},reach,s.effectiveTime)>s.effectiveTime)return 0;
   p.animalRoute->animalFlightHome=hr->homeBinding;
   return 1;
  }
 }
 return separatedFlightRoutes(home,crop,reach)?1:0;
}

// The spawn must be clear even if the acquired worker finishes its entire
// corridor before the prepared stop arrives. A pending body remains a point.
static int flightCropOriginClear(double session,double worker,double sequence,double x,double z,double radius,int bodies,int biome=0){
 auto& s=state();
 const bool separated=separatedCenterFlightBiome(biome);
 if(session!=double(s.session)||!integer(worker)||!integer(sequence)||!std::isfinite(x)||!std::isfinite(z)||
    !flightAnimalRadius(radius)||spatial_world_biome()!=biome||spatial_body_count()!=bodies)return -2;
 const auto it=s.activeIntents.find(uint64_t(worker));if(it==s.activeIntents.end())return -2;
 const auto& intent=it->second;ReservationPath path;double wr;
 if((separated||biome==1)&&bodies==1&&nativeHomeBodyCurrent(s,intent)){
  const auto& route=s.routeSlots[intent.slot];
  if(intent.assignmentSequence!=uint64_t(sequence)||route.motionFlags||route.executionPose[7]!=s.effectiveTime||
     route.executionPose[6]||!gatedHomeFlightGateCut(s,route,intent.slot))return -2;
  path={nullptr,route.executionPose[0],route.executionPose[1]};wr=route.radius;
 }else if(!separated&&nativeFarmArrivalBodyCurrent(s,intent)){
  const auto& route=s.routeSlots[intent.slot];
  if((biome==0&&!route.workerDrySweep)||intent.assignmentSequence!=uint64_t(sequence))return -2;
  path.route=&route;wr=route.radius;
 }else if(biome==1&&currentIdleStroll(worker)){
  if(intent.assignmentSequence!=uint64_t(sequence))return -2;
  const auto& route=s.routeSlots[intent.slot];
  path.route=&route;wr=route.radius;
 }else if(const auto* task=biome==1?executedTaskRoute(s,uint64_t(worker)):nullptr){
  if(!task->startBinding||intent.assignmentSequence!=uint64_t(sequence)||intent.actionBinding)return -2;
  path.route=task;wr=task->radius;
 }else{
  const auto& h=intent.homeRequest;
  if(!h||!h->raidSpawnSequence||h->sequence!=uint64_t(sequence)||!nativeHomeRequestBodyCurrent(s,intent)||
     (separated&&!movingHomeFlightSource(*h)))return -2;
  path={nullptr,h->x,h->z};wr=h->radius;
 }
 const ReservationPath origin{nullptr,x,z};
 const double reach=radius+std::max(wr,1.1);
 if(separatedFlightRoutes(path,origin,reach))return 1;
 // The Desert animal is held at its birth pose while the worker keeps the
 // issued route through Stop. Earlier nodes cannot come back into execution.
 if(biome!=1||!path.route)return 0;
 double contact;
 return reservationConflict(path,origin,reach,s.effectiveTime,contact)?0:1;
}

EMSCRIPTEN_KEEPALIVE int nav_flight_crop_origin_clear(double session,double worker,double sequence,double x,double z,double radius){
 return flightCropOriginClear(session,worker,sequence,x,z,radius,1);
}
EMSCRIPTEN_KEEPALIVE int nav_flight_center_origin_clear(double session,double worker,double sequence,double x,double z,double radius){
 const int biome=spatial_world_biome();
 if(biome!=1&&!separatedCenterFlightBiome(biome)&&
    (!integer(worker)||!integer(sequence)||!currentCarryFlightHome(state(),uint64_t(worker),uint64_t(sequence))))return -2;
 return flightCropOriginClear(session,worker,sequence,x,z,radius,1,biome);
}

// Select the Desert birth before revoking Home. Use the same profile, exact
// origin and destination as the replacement Home proposal, without issuing it.
EMSCRIPTEN_KEEPALIVE int nav_desert_home_spawn_clear(double session,double worker,double sequence,double x,double z,double radius){
 const int origin=flightCropOriginClear(session,worker,sequence,x,z,radius,1,1);
 if(origin!=1)return origin;
 const auto& s=state();const auto& intent=s.activeIntents.at(uint64_t(worker));
 if(!nativeHomeBodyCurrent(s,intent))return -2;
 const auto& route=s.routeSlots[intent.slot];const auto& pose=route.executionPose;
 const auto source=homeRouteSourceView(route.homeBinding->source.get(),route.homeBinding->requestSource.get());
 const int previous=lazy_selected_context();if(previous!=source.profile)spatial_select_nav_profile_index(source.profile);
 const int count=spatial_world_route_cached(float(pose[0]),float(pose[1]),float(source.homeX),float(source.homeZ));
 int result=count<0?-6:0;
 if(count>0){
  const float* points=spatial_world_route_ptr();
  const double reach=radius+std::max(1.1,source.radius)+1e-7;
  FlightPoint from{pose[0],pose[1]};
  result=points[count*2-2]==float(source.homeX)&&points[count*2-1]==float(source.homeZ)?1:0;
  for(int i=0;result==1&&i<count;i++){
   const FlightPoint to{points[i*2],points[i*2+1]};
   if(pointFlightSegmentDistance({x,z},from,to)<=reach)result=0;
   from=to;
  }
 }
 if(previous!=source.profile)spatial_select_nav_profile_index(previous);
 return result;
}
