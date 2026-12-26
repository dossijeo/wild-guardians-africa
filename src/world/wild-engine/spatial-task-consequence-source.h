static bool taskConsequenceSourceCurrent(const IntentState& s,const PendingTaskConsequenceDraft& draft){
 const auto found=s.activeIntents.find(draft.motion.route.actor);
 if(draft.restored)return found!=s.activeIntents.end()&&found->second.restoredDelivery==draft.restored&&restoredDeliveryBodyCurrent(s,found->second);
 if(found==s.activeIntents.end()||!nativeTaskActionBodyCurrent(s,found->second)||found->second.actionBinding!=draft.source)return false;
 const auto& h=draft.source->actual;const auto& e=draft.effect;
 const bool picking=e[0]==3;
 const auto target=s.targets.find(uint64_t(h[3])),center=s.targets.find(uint64_t(e[4]));
 const auto worker=s.workers.find(found->first);
 if(h[9]!=(picking?3:0)||s.effectiveTime<h[16]||h[2]!=e[1]||double(draft.source->actionSequence)!=e[7]||
    target==s.targets.end()||!target->second.active||
    center==s.targets.end()||center->second.kind!=4||!center->second.active||center->second.status!=0||
    worker==s.workers.end()||double(worker->second.center)!=e[4])return false;
 if(picking){
  const auto& crate=target->second;
  if(e[3]!=h[3]||!crate.crateKnown||crate.kind!=0||double(crate.crateSourcePlant)!=e[2]||
     h[12]!=float(crate.x)||h[13]!=float(crate.z))return false;
 }else if(e[0]!=1||h[3]!=e[2]||(target->second.kind!=1&&target->second.kind!=2)||
    s.targets.count(uint64_t(e[3]))||s.tasks.count(uint64_t(e[3]))||s.workers.count(uint64_t(e[3])))return false;
 // Until a prepared stop participates in this mutation, retain other leases.
 const auto owners=s.byTarget.find(uint64_t(h[3]));
 if(owners!=s.byTarget.end())for(uint64_t actor:owners->second)if(actor!=found->first)return false;
 return true;
}
static int prepareTaskDeliveryTiming(RouteSlot& route,uint64_t actor,const std::array<double,24>& h,double x,double z,double at,uint32_t& topology){
 const int previous=lazy_selected_context();if(previous!=int(h[22]))spatial_select_nav_profile_index(int(h[22]));
 const int count=spatial_world_route_cached(float(h[12]),float(h[13]),float(x),float(z));
 int result=count<0?-6:count==0?0:1;
 if(result==1){const auto points=spatial_world_route_ptr();route.points.assign(points,points+size_t(count)*2);
  if(std::hypot(double(route.points[count*2-2])-x,double(route.points[count*2-1])-z)>.00001)result=0;
 }
 if(result==1){result=prepareRouteTiming(route,actor,h[12],h[13],at,h[14],2,8,h[20],true,false,usesInlandWorkerProof());
  if(result==1){route.motionOffset[2]=h[17];route.motionOffset[3]=h[18];route.motionOffset[4]=h[19];}
 }
 topology=lazy_route_revision();if(previous!=int(h[22]))spatial_select_nav_profile_index(previous);
 return result;
}
static bool overlapsTaskDeliveryEndpoint(const SpatialBodyView& carrier,const SpatialBodyView& peer,double x,double z){
 // The accepted final point may differ from the authored endpoint by 1e-5.
 return reservationParticipates(carrier,peer)&&std::hypot(x-peer.x,z-peer.z)+.00001<carrier.r+peer.r;
}
