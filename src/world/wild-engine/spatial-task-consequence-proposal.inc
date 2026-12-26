// A completed action keeps its body until the same native proposal admits the
// consequence and its complete delivery route. No Home or dummy task is used.
EMSCRIPTEN_KEEPALIVE int nav_intent_restore_delivery(double actor,double crate,double plant,double center,int workerProfile,
    double yaw,double run,double walk,double carry,double remaining,double destinationX,double destinationZ){
 auto& s=state();
 if(!integer(actor)||!integer(crate)||!integer(plant,true)||!integer(center)||workerProfile<0||workerProfile>3||lazy_selected_context()!=1||
    !coordinate(destinationX)||!coordinate(destinationZ))return -1;
 for(double value:{yaw,run,walk,carry,remaining})if(!std::isfinite(value)||!std::isfinite(float(value)))return -1;
 if(run<0||walk<0||carry<0||remaining<0||remaining>1e9)return -1;
 if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen||s.causalClock||s.executionEnabled||s.activeIntents.count(uint64_t(actor)))return -4;
 const auto worker=s.workers.find(uint64_t(actor));SpatialBodyView body;
 if(worker==s.workers.end()||!worker->second.bodyBound||!spatialReadBody(worker->second.body,body)||body.kind!=0||!(body.flags&1)||(body.flags&2))return -3;
 auto source=std::make_shared<RestoredDeliveryRequest>();
 source->actor=uint64_t(actor);source->session=s.session;source->body=worker->second.body;source->at=s.effectiveTime;
 source->x=body.x;source->z=body.z;source->yaw=yaw;source->radius=body.r;source->bodyFlags=body.flags;source->profile=lazy_selected_context();source->workerProfile=workerProfile;
 source->runPhase=run;source->walkPhase=walk;source->carryPhase=carry;source->runRemaining=remaining;
 source->plant=uint64_t(plant);source->crate=uint64_t(crate);source->center=uint64_t(center);source->destinationX=destinationX;source->destinationZ=destinationZ;
 if(!restoredDeliveryOwnersCurrent(s,*source))return -2;
 for(const auto& [id,other]:s.activeIntents)if(other.restoredDelivery&&other.restoredDelivery->crate==source->crate)return -2;
 ActiveIntent intent;intent.actor=source->actor;intent.target=source->center;intent.profile=source->profile;intent.lease=false;
 intent.requiresResources=true;intent.delivery=true;intent.carriedTarget=source->crate;intent.state=PlanningState::AwaitingResources;
 intent.approachKnown=true;intent.approachX=float(destinationX);intent.approachZ=float(destinationZ);intent.restoredDelivery=source;
 auto& added=s.activeIntents.emplace(intent.actor,std::move(intent)).first->second;
 s.byTarget[source->center].insert(source->actor);source->sequence=emitIntentChange(s,added);s.entityRevision++;return 1;
}
// A stationary Idle owner occupying the authored endpoint prevents every
// delivery timetable. Moving bodies still use the full reservation proof.
static uint64_t taskDeliveryEndpointBlocker(const IntentState& s,uint64_t carrier,
    const SpatialBodyView& physical,double x,double z){
 uint64_t blocker=0;
 for(const auto& [actor,intent]:s.activeIntents){
  if(actor==carrier||intent.state!=PlanningState::StationaryActive||
     (!intent.idleCycle&&!intent.initialIdleBodyBinding))continue;
  const auto peer=s.workers.find(actor);
  if(peer==s.workers.end()||!peer->second.bodyBound)continue;
  SpatialBodyView body;
  if(!spatialReadBody(peer->second.body,body)||!overlapsTaskDeliveryEndpoint(physical,body,x,z))continue;
  if((!blocker||peer->second.body<blocker)&&
     (intent.idleCycle?nativeIdleCycleCurrent(s,intent):nativeInitialIdleBodyCurrent(s,intent)))blocker=peer->second.body;
 }
 return blocker;
}
static int stageDeliveryMotion(IntentState& s,ActiveIntent& intent,PendingTaskConsequenceDraft draft,const std::array<double,24>& pose){
 const double actorId=double(intent.actor),x=draft.effect[5],z=draft.effect[6],sourceSequence=draft.effect[7];
 auto& motion=draft.motion;motion.body=uint64_t(pose[4]);
 SpatialBodyView body;if(!spatialReadBody(motion.body,body))return -3;
 s.reservationResult.fill(0);
 intent.deliveryEndpointWait.reset();
 if(const auto blocker=taskDeliveryEndpointBlocker(s,intent.actor,body,x,z)){
  if(draft.source)intent.deliveryEndpointWait=DeliveryEndpointWait{blocker,draft.effect};
  return -8;
 }
 motion.slot=uint32_t(s.routeSlots.size());
 for(uint32_t i=0;i<s.routeSlots.size();i++)if(!s.routeSlots[i].active){motion.slot=i;break;}
 motion.generation=motion.slot<s.routeSlots.size()?s.routeSlots[motion.slot].generation:0;
 int result=prepareTaskDeliveryTiming(motion.route,intent.actor,pose,x,z,s.effectiveTime,motion.topology);
 if(result!=1)return result;
 if(draft.restored){motion.route.originYaw=draft.restored->yaw;motion.route.preserveOriginYaw=true;}
 motion.gates=s.gates;result=proveGateRouteAdmission(s,intent,motion.route,motion.body,body,motion.gates,motion.boundaries,false,draft.source.get());if(result!=1)return result;
 result=stageWorldMutationBoundary(nullptr,0);if(result!=1)return result;
 auto& p=s.barrierProposal;p.kind=16;captureNativeMotionRows(motion);const auto& route=motion.route;
 motion.header={1,actorId,double(motion.body),double(motion.generation),double(nextGateRouteGeneration(motion.generation)),double(route.profile),double(route.motionFlags),route.radius,
  route.originX,route.originZ,route.startTime,routeTimeAtDistance(route,route.distances.back()),route.distances.back(),route.speed,route.runDistance,route.runSpeed,route.runBudget,double(route.timingMode),
  double(route.points.size()/2),double(motion.rows.size()/16),double(motion.slot),sourceSequence,pose[16],double(p.intents)};
 p.consequence=std::move(draft);return 1;
}
static int stageTaskConsequence(double actorId,double session,double actionSequence,double crateId,double centerId,double x,double z){
 auto& s=state();if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(!integer(actorId)||session!=double(s.session)||!integer(actionSequence)||!integer(crateId)||!integer(centerId)||!coordinate(x)||!coordinate(z))return -1;
 const auto found=s.activeIntents.find(uint64_t(actorId));if(found==s.activeIntents.end()||!found->second.actionBinding)return -1;
 PendingTaskConsequenceDraft draft;draft.source=found->second.actionBinding;const auto& h=draft.source->actual;
 draft.motion.route.actor=uint64_t(actorId);draft.effect={1,h[2],h[3],crateId,centerId,x,z,actionSequence};
 if(h[9]==3){
  const auto crate=s.targets.find(uint64_t(crateId));
  if(crate==s.targets.end()||!crate->second.crateKnown)return -2;
  draft.effect[0]=3;draft.effect[2]=double(crate->second.crateSourcePlant);
 }
 if(!taskConsequenceSourceCurrent(s,draft))return -2;
 return stageDeliveryMotion(s,found->second,std::move(draft),h);
}

EMSCRIPTEN_KEEPALIVE int nav_task_consequence_stage_restored(double actor,double session,double requestSequence){
 auto& s=state();if(s.barrierProposal.pending||s.worldMutationPreview||s.proposalOpen)return -4;
 if(!integer(actor)||session!=double(s.session)||!integer(requestSequence))return -1;
 const auto found=s.activeIntents.find(uint64_t(actor));
 if(found==s.activeIntents.end()||!restoredDeliveryBodyCurrent(s,found->second)||double(found->second.restoredDelivery->sequence)!=requestSequence)return -2;
 const auto& r=*found->second.restoredDelivery;
 PendingTaskConsequenceDraft draft;draft.restored=found->second.restoredDelivery;draft.motion.route.actor=r.actor;
 draft.effect={2,0,double(r.plant),double(r.crate),double(r.center),r.destinationX,r.destinationZ,requestSequence};
 std::array<double,24> pose{};pose[4]=double(r.body);pose[12]=r.x;pose[13]=r.z;pose[14]=r.radius;pose[16]=r.at;
 pose[17]=r.runPhase;pose[18]=r.walkPhase;pose[19]=r.carryPhase;pose[20]=r.runRemaining;pose[22]=double(r.profile);
 return stageDeliveryMotion(s,found->second,std::move(draft),pose);
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_version(){return 1;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_stage(double actor,double session,double actionSequence,double crate,double center,double x,double z){return stageTaskConsequence(actor,session,actionSequence,crate,center,x,z);}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_snapshot(double session,double ticket){
 auto& s=state();if(!s.barrierProposal.consequence||s.barrierProposal.kind!=16)return -1;
 return takeWorldMutationBoundary(session,ticket,double(s.barrierProposal.intents),s.barrierProposal.at,double(s.barrierProposal.clock),16);
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_proposal_header_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==16&&p.consequence?p.consequence->motion.header.data():nullptr;}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_proposal_effect_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==16&&p.consequence?p.consequence->effect.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_points(double session,double ticket){const int valid=nav_task_consequence_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.consequence->motion.route.points.size()/2):valid;}
EMSCRIPTEN_KEEPALIVE const float* nav_task_consequence_proposal_points_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==16&&p.consequence?p.consequence->motion.route.points.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_rows(double session,double ticket){const int valid=nav_task_consequence_proposal_snapshot(session,ticket);return valid==1?int(state().barrierProposal.consequence->motion.rows.size()/16):valid;}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_proposal_rows_ptr(){const auto& p=state().barrierProposal;return p.pending&&p.kind==16&&p.consequence?p.consequence->motion.rows.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_gates(double session,double ticket){const int valid=nav_task_consequence_proposal_snapshot(session,ticket);if(valid!=1)return valid;auto& s=state();s.gateResult.clear();for(uint64_t id:s.barrierProposal.consequence->motion.route.gateReservations)s.gateResult.push_back(double(id));return int(s.gateResult.size());}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_gate(double session,double ticket,double gateId){
 const int valid=nav_task_consequence_proposal_snapshot(session,ticket);if(valid!=1)return valid;auto& s=state();const auto& d=s.barrierProposal.consequence->motion;
 if(!integer(gateId)||std::find(d.route.gateReservations.begin(),d.route.gateReservations.end(),uint64_t(gateId))==d.route.gateReservations.end())return -1;
 const auto found=d.gates.find(uint64_t(gateId));if(found==d.gates.end()||!found->second.mesh)return -2;
 s.gateResult.clear();return captureNativeGateRouteCurve(s,d.route,found->second);
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_cancel(double session,double ticket){auto& p=state().barrierProposal;if(!p.pending||p.kind!=16||session!=double(p.session)||ticket!=double(p.ticket))return 0;clearWorldMutationProposal(p);return 1;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_revalidate(double session,double ticket){
 auto& s=state();auto& p=s.barrierProposal;if(!p.pending||p.kind!=16||!p.consequence||session!=double(p.session)||ticket!=double(p.ticket))return -1;
 auto old=std::move(*p.consequence);clearWorldMutationProposal(p);const auto& e=old.effect;
 const int result=old.restored?nav_task_consequence_stage_restored(old.motion.header[1],session,e[7]):
  stageTaskConsequence(old.motion.header[1],session,e[7],e[3],e[4],e[5],e[6]);if(result!=1)return result;
 auto& next=*p.consequence;next.previous=NativeTaskConsequenceOrigin{old.motion.header,old.effect,old.source,uint64_t(ticket),old.restored};
 const bool source=old.source==next.source&&old.restored==next.restored&&old.effect==next.effect;
 next.motion.timeTranslation={2,ticket,double(p.ticket),old.motion.header[10],old.motion.header[11],next.motion.header[10],next.motion.header[11],
  source&&sameNativeMotionDraft(old.motion,next.motion)?1.:0.,sameNativeMotionGates(s,old.motion,next.motion)?1.:0.,
  source&&old.motion.slot==next.motion.slot&&old.motion.generation==next.motion.generation&&sameNativeMotionDraft(old.motion,next.motion,true)?1.:0.,sameNativeMotionGates(s,old.motion,next.motion,true)?1.:0.};return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_proposal_time_translation_ptr(double session,double ticket){const auto& p=state().barrierProposal;return p.pending&&p.kind==16&&p.consequence&&session==double(p.session)&&ticket==double(p.ticket)&&p.consequence->motion.timeTranslation[0]==2?p.consequence->motion.timeTranslation.data():nullptr;}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_proposal_commit_bound(double session,double ticket,double sequence,double time,double clockSequence,double preparedTicket){
 auto& s=state();const auto& p=s.barrierProposal;if(!p.pending||p.kind!=16||!p.consequence||!integer(preparedTicket))return -1;
 const int valid=takeWorldMutationBoundary(session,ticket,sequence,time,clockSequence,16);if(valid!=1)return valid;
 const auto& d=*p.consequence;const auto& m=d.motion;
 if(!taskConsequenceSourceCurrent(s,d)||m.slot>s.routeSlots.size()||m.slot<s.routeSlots.size()&&(s.routeSlots[m.slot].active||s.routeSlots[m.slot].generation!=m.generation)){clearWorldMutationProposal(s.barrierProposal);return -2;}
 auto binding=std::make_shared<NativeTaskConsequenceBinding>();binding->actual={m.header,d.effect,d.source,uint64_t(ticket),d.restored};
 if(preparedTicket==ticket)binding->prepared=binding->actual;
 else if(d.previous&&preparedTicket==double(d.previous->ticket)&&m.timeTranslation[9]==1&&m.timeTranslation[10]==1)binding->prepared=*d.previous;
 else return -9;
 auto draft=std::move(*s.barrierProposal.consequence);clearWorldMutationProposal(s.barrierProposal);
 const uint64_t actor=uint64_t(draft.motion.header[1]),task=uint64_t(draft.effect[1]),target=uint64_t(draft.effect[2]),crate=uint64_t(draft.effect[3]),center=uint64_t(draft.effect[4]);
 // From here every read set has passed; publish the semantic result and the
 // next physical owner synchronously, without a taskless/unreserved gap.
 releaseIntent(s,actor,PlanningState::Cancelled,false);
 if(!draft.restored){
  s.tasks.erase(task);
  if(draft.effect[0]==3){
   auto& cargo=s.targets.at(crate);cargo.active=false;
   cargo.x=draft.motion.route.originX;cargo.z=draft.motion.route.originZ;
  }else{
   auto& crop=s.targets.at(target);removeCropCell(s,crop);crop.active=false;s.cropProtection.erase(target);s.cropRevision++;s.cropGroupsDirty=true;
   auto& cargo=s.targets.emplace(crate,Target{crate,draft.motion.route.originX,draft.motion.route.originZ,false,0,0,0}).first->second;
   cargo.crateKnown=true;cargo.crateSourcePlant=target;
  }
 }
 auto& worker=s.workers.at(actor);worker.eligible=worker.actionActive=false;
 ActiveIntent delivery;delivery.actor=actor;delivery.target=center;delivery.profile=draft.motion.route.profile;delivery.lease=false;delivery.requiresResources=true;delivery.delivery=true;delivery.carriedTarget=crate;
 delivery.approachKnown=true;delivery.approachX=float(draft.effect[5]);delivery.approachZ=float(draft.effect[6]);s.activeIntents.insert_or_assign(actor,delivery);s.byTarget[center].insert(actor);
 if(draft.motion.slot==s.routeSlots.size())s.routeSlots.emplace_back();
 if(!s.executionEnabled){s.executionWorldStamp=executionWorldStamp();s.executionEnabled=s.bodyDomainActive=true;s.residencyPinRevision++;}
 auto& intent=s.activeIntents.at(actor);publishGateRouteAdmission(s,intent,draft.motion.slot,draft.motion.route,draft.motion.body,draft.motion.gates,draft.motion.boundaries);
 binding->assignmentSequence=intent.assignmentSequence;s.routeSlots[intent.slot].consequenceBinding=std::move(binding);s.entityRevision++;
 spatialRecordMotionResourceBoundary(session,ticket,time,16);return 1;
}
static const NativeTaskConsequenceBinding* currentTaskConsequenceBinding(double actor){
 auto& s=state();if(!integer(actor))return nullptr;const auto found=s.activeIntents.find(uint64_t(actor));
 if(found==s.activeIntents.end()||!nativeDeliveryBodyCurrent(s,found->second))return nullptr;
 const auto& intent=found->second;const auto& route=s.routeSlots[intent.slot];const auto& binding=route.consequenceBinding;
 return route.active&&route.reserved&&route.hasExecution&&binding&&executionBindingCoherent(s,route.reservationBody,intent.slot)&&
  route.generation==uint32_t(binding->actual.header[4])&&route.reservationBody==uint64_t(binding->actual.header[2])&&
  intent.carriedTarget==uint64_t(binding->actual.effect[3])&&intent.target==uint64_t(binding->actual.effect[4])&&intent.assignmentSequence==binding->assignmentSequence?binding.get():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_binding_snapshot(double actor){
 auto& s=state();s.taskConsequenceBindingResult.clear();const auto b=currentTaskConsequenceBinding(actor);if(!b)return 0;
 auto& out=s.taskConsequenceBindingResult;out={1,double(b->assignmentSequence),double(b->prepared.ticket),double(b->actual.ticket)};
 out.insert(out.end(),b->prepared.header.begin(),b->prepared.header.end());out.insert(out.end(),b->actual.header.begin(),b->actual.header.end());out.insert(out.end(),b->actual.effect.begin(),b->actual.effect.end());
 const auto& route=s.routeSlots[s.activeIntents.at(uint64_t(actor)).slot];out.push_back(double(route.gateReservations.size()));for(uint64_t gate:route.gateReservations)out.push_back(double(gate));return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_binding_ptr(){return state().taskConsequenceBindingResult.data();}
static bool captureRestoredDeliverySource(IntentState& s,const RestoredDeliveryRequest* source){
 if(!source)return false;
 const auto& r=*source;
 s.restoredDeliveryResult={1,double(r.actor),double(r.session),double(r.sequence),double(r.body),r.at,double(r.plant),double(r.crate),double(r.center),
  r.x,r.z,r.yaw,r.radius,r.runPhase,r.walkPhase,r.carryPhase,r.runRemaining,double(r.bodyFlags),double(r.profile),r.destinationX,r.destinationZ,double(r.workerProfile)};
 return true;
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_restored_source(double actor,double ticket){
 auto& s=state();if(!integer(actor)||!integer(ticket,true))return 0;
 if(ticket){const auto& p=s.barrierProposal;
  return p.pending&&p.kind==16&&p.consequence&&double(p.ticket)==ticket&&p.consequence->motion.header[1]==actor&&captureRestoredDeliverySource(s,p.consequence->restored.get());}
 const auto found=s.activeIntents.find(uint64_t(actor));if(found==s.activeIntents.end())return 0;
 if(restoredDeliveryBodyCurrent(s,found->second))return captureRestoredDeliverySource(s,found->second.restoredDelivery.get());
 const auto binding=currentTaskConsequenceBinding(actor);return binding&&captureRestoredDeliverySource(s,binding->actual.restored.get());
}
EMSCRIPTEN_KEEPALIVE const double* nav_task_consequence_restored_source_ptr(){return state().restoredDeliveryResult.data();}
static const NativeTaskActionBinding* taskConsequenceSource(double actor,double ticket){
 auto& s=state();if(!integer(actor)||!integer(ticket,true))return nullptr;
 if(ticket){const auto& p=s.barrierProposal;return p.pending&&p.kind==16&&p.consequence&&ticket==double(p.ticket)&&actor==p.consequence->motion.header[1]?p.consequence->source.get():nullptr;}
 const auto binding=currentTaskConsequenceBinding(actor);return binding?binding->actual.source.get():nullptr;
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_source_snapshot(double actor,double ticket){
 auto& s=state();s.taskActionBindingResult.clear();const auto source=taskConsequenceSource(actor,ticket);if(!source)return 0;appendTaskActionBindingData(s,*source);return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_task_consequence_source_restore(double actor,double ticket){
 auto& s=state();s.taskActionRestoreSourceResult.fill(0);const auto source=taskConsequenceSource(actor,ticket);if(!source||!source->restoredSource)return 0;
 const auto& h=source->actual;const auto& r=*source->restoredSource;s.taskActionRestoreSourceResult={1,h[1],h[2],h[3],double(s.session),double(r.requestSequence),h[8],r.initialElapsed};return 1;
}
EMSCRIPTEN_KEEPALIVE int nav_intent_delivery_execution(double actor){
 auto& s=state();s.deliveryExecutionResult.fill(0);const auto b=currentTaskConsequenceBinding(actor);if(!b)return 0;
 const auto& intent=s.activeIntents.at(uint64_t(actor));const auto& route=s.routeSlots[intent.slot];
 const auto crate=s.targets.find(intent.carriedTarget),center=s.targets.find(intent.target);
 if(crate==s.targets.end()||center==s.targets.end()||!center->second.active||center->second.status!=0||crate->second.x!=route.executionPose[0]||crate->second.z!=route.executionPose[1])return -1;
 const auto& effect=b->actual.effect;
 const std::array<double,12> header={1,actor,double(route.reservationBody),double(intent.carriedTarget),double(intent.target),double(s.session),double(intent.slot),double(intent.generation),double(intent.assignmentSequence),s.effectiveTime,effect[1],effect[0]==3?effect[3]:effect[2]};
 std::copy(header.begin(),header.end(),s.deliveryExecutionResult.begin());std::copy(route.executionPose.begin(),route.executionPose.end(),s.deliveryExecutionResult.begin()+12);return 1;
}
EMSCRIPTEN_KEEPALIVE const double* nav_intent_delivery_execution_ptr(){return state().deliveryExecutionResult.data();}
