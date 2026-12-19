static int proveColdRetreatProgram(const IntentState& s,const NativeAnimalRouteRequest& q,
    const FarmBirthSavedRetreatProgram& saved,RouteSlot& route){
 if(!std::isfinite(saved.start)||!std::isfinite(saved.end)||!std::isfinite(saved.yaw)||
    !std::isfinite(saved.phase)||saved.phase<0||!coordinate(saved.x)||!coordinate(saved.z)||
    saved.start>s.effectiveTime||s.effectiveTime>=saved.end||q.at!=s.effectiveTime||
    !coordinate(q.targetX)||!coordinate(q.targetZ))return -1;
 SpatialBodyView body;
 if(!spatialReadBody(q.body,body)||body.kind!=1||body.flags!=1||body.r!=q.radius||
    body.x!=q.x||body.z!=q.z)return -2;
 const int previous=lazy_selected_context();
 if(previous!=0)spatial_select_nav_profile_index(0);
 const std::vector<float> direct{float(q.targetX),float(q.targetZ)};
 int result=0;
 if(route.points.empty()||route.points==direct){
   route.points=direct;
   result=prepareRouteTiming(route,q.actor,saved.x,saved.z,saved.start,q.radius,1,0,0,false,true);
 }
 if(previous!=0)spatial_select_nav_profile_index(previous);
 if(result!=1||route.distances.size()!=1||!route.holds.empty())return -3;
 route.originYaw=saved.yaw;route.motionOffset[1]=saved.phase;
 route.runDistance=route.distances.back();route.runSpeed=3.8;
 if(routeTimingRepresentable(route)!=1)return -3;
 const auto cut=sampleRouteTiming(route,s.effectiveTime);
 if(cut[0]!=q.x||cut[1]!=q.z||cut[3]!=q.phase||cut[6]||
    q.heading!=(saved.start==q.at?saved.yaw:cut[4])||
    routeTimeAtDistance(route,route.distances.back())!=saved.end)return -4;
 return 1;
}

static bool coldRetreatHomeCurrent(const IntentState& s,const PendingNativeMotionDraft& draft){
 const auto& birth=s.farmBirthContact;
 if(!birth||!birth->restoredRetreat||!birth->retreat||
    birth->flightHome!=draft.homeRequestSource||executionWorldStamp()!=birth->world||
    !s.causalClock||!s.clockPaused||s.effectiveTime!=s.clockThrough||!draft.route.gateReservations.empty())return false;
 const auto found=s.activeIntents.find(birth->animal);
 if(found==s.activeIntents.end()||found->second.animalRouteRequest!=birth->retreat||
    !animalRouteRequestCurrent(s,found->second))return false;
 RouteSlot retreat;
 const auto& request=*birth->retreat;
 double contact;
 return proveColdRetreatProgram(s,request,*birth->restoredRetreat,retreat)==1&&
    !reservationConflict({&draft.route},{&retreat},draft.route.radius+request.radius,s.effectiveTime,contact);
}

static bool proveColdRetreatHome(const IntentState& s,PendingNativeMotionDraft& draft){
 if(!coldRetreatHomeCurrent(s,draft))return false;
 draft.centerFlight={s.farmBirthContact->retreat,s.effectiveTime};
 return true;
}

static bool coldRetreatRouteCurrent(const IntentState& s,const PendingNativeMotionDraft& draft,const RouteSlot* worker){
 const auto& birth=*s.farmBirthContact;
 double contact;
 return worker&&worker->homeBinding->centerFlight.animal==birth.retreat&&
   worker->homeBinding->centerFlight.readyAt==s.effectiveTime&&
   s.causalClock&&s.clockPaused&&s.effectiveTime==s.clockThrough&&
   !reservationConflict({worker},{&draft.route},worker->radius+draft.route.radius,s.effectiveTime,contact);
}

extern "C" EMSCRIPTEN_KEEPALIVE double* nav_farm_birth_retreat_input(int count){
 if(count<21||count>8211||count%2!=1)return nullptr;
 auto& input=state().gateInput;
 input.resize(size_t(count));
 return input.data();
}

extern "C" EMSCRIPTEN_KEEPALIVE int nav_restore_farm_birth_retreat(double session,double actor,double bodyId,double x,double z,double yaw,double phase,
    double worker,double hit,double spawn,double village,double getUpEnd,double exitRemaining){
 auto& s=state();const auto& source=s.restoredEncounterWorker;
 const auto& data=s.gateInput;
 if(session!=double(s.session)||!integer(actor)||!integer(bodyId)||!integer(worker)||actor==worker||
    !integer(hit)||!integer(spawn)||hit!=spawn+1||!integer(village)||!std::isfinite(getUpEnd)||
    !std::isfinite(exitRemaining)||exitRemaining<0||exitRemaining>.24||!std::isfinite(yaw)||!std::isfinite(phase)||phase<0||
    data.size()<21||data.size()>8211||data.size()%2!=1)return -1;
 if(!source||source->actor!=worker||source->body==bodyId||source->hit!=hit||source->recovered||source->approach||
    nav_restored_encounter_worker_current(worker,hit)!=1||s.executionEnabled||s.causalClock||s.farmBirthContact||
    !s.activeIntents.empty()||!s.finishedAnimalStrikes.empty()||s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||
    !s.gates.empty()||spatial_body_count()!=2||spatial_world_biome()!=1||spatial_execution_profile_kind()!=1)return -2;
 if(!std::all_of(data.begin()+19,data.end(),[](double n){return coordinate(n)&&n==double(float(n));}))return -1;
 FarmBirthSavedHomeProgram home{data[0],data[1],data[2],data[3],data[4],data[5],data[6],data[7],data[8],{}};
 home.points.assign(data.begin()+19,data.end());
 const double homeX=data[9],homeZ=data[10];
 const FarmBirthSavedRetreatProgram saved{data[11],data[12],data[13],data[14],data[15],data[16]};
 SpatialBodyView animal;
 if(!spatialReadBody(uint64_t(bodyId),animal)||animal.kind!=1||animal.flags!=1||animal.x!=x||animal.z!=z)return -2;
 auto request=std::make_shared<NativeAnimalRouteRequest>();
 request->actor=uint64_t(actor);request->body=uint64_t(bodyId);request->at=s.effectiveTime;
 request->x=x;request->z=z;request->heading=yaw;request->phase=phase;request->radius=animal.r;
 request->targetX=data[17];request->targetZ=data[18];
 RouteSlot homeRoute,retreat;
 const int workerResult=proveFarmBirthHomeProgram(s,*source,request->body,homeX,homeZ,getUpEnd,s.effectiveTime,home,homeRoute);
 if(workerResult!=1)return workerResult;
 const int retreatResult=proveColdRetreatProgram(s,*request,saved,retreat);
 if(retreatResult!=1)return retreatResult-10;
 double contact;
 const double radius=homeRoute.radius+retreat.radius;
 if(reservationConflict({&homeRoute},{&retreat},radius,s.effectiveTime,contact))return -6;
 const auto retainedWorker=*source;
 const int declared=declareEncounterHome(s,retainedWorker,uint64_t(village),homeX,homeZ,1,exitRemaining,{},uint64_t(spawn));
 if(declared!=1)return declared;
 const int previous=lazy_selected_context();
 if(previous!=0)spatial_select_nav_profile_index(0);
 installAnimalRetreat(s,request,request->actor,x,z,request->targetX,request->targetZ,std::move(retreat.points));
 if(previous!=0)spatial_select_nav_profile_index(previous);
 FarmBirthContact birth{};
 birth.flightHome=s.activeIntents.at(retainedWorker.actor).homeRequest;
 birth.home=birth.flightHome;
 birth.animal=request->actor;birth.animalBody=request->body;birth.hit=uint64_t(hit);
 birth.animalRadius=animal.r;birth.world=executionWorldStamp();birth.getUpEnd=getUpEnd;
 birth.restoredHome=std::move(home);birth.restoredRetreat=saved;birth.retreat=request;
 s.farmBirthContact=std::move(birth);
 s.restoredEncounterWorker.reset();
 return 1;
}
