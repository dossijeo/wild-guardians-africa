#include "spatial-animal-session.h"
#include <stdexcept>
#include <string>

extern "C" int spatial_remove_barrier(int);
extern "C" int spatial_remove_work_center(int,double,int);
extern "C" int spatial_center_ruin_consume(double,double,double);

namespace wild::spatial {
namespace {
void requireAnimalStep(int result,const char *step) {
    if (result!=1) throw std::runtime_error(std::string(step)+" rejected: "+std::to_string(result));
}
void publishAnimalClock() {
    const auto clock=nav_intent_clock_commit(1.,0);
    if (clock<0) requireAnimalStep(clock,"Animal clock");
    nav_intent_clear_changes();
}
bool acquireAnimalRoute(uint64_t actor) {
    auto &s=state();
    const auto seq=s.activeIntents.at(actor).resourceRequestSequence;
    const auto staged=nav_animal_route_proposal_stage(actor,s.session,seq);
    // A competing sweep can clear later. Keep the existing request and its
    // stationary body until the spatial owner grants the route.
    if (!staged) return false;
    requireAnimalStep(staged,"Animal route");
    const auto &p=s.barrierProposal;
    requireAnimalStep(nav_animal_route_proposal_commit_bound(p.session,p.ticket,p.intents,p.at,p.clock,p.ticket),
                      "Animal route commit");
    requireAnimalStep(nav_intent_execution_begin(),"Animal execution");
    publishAnimalClock();
    return true;
}
}

static void registerCohort(uint64_t event,const StructureGoal &goal,const std::vector<AnimalStart> &animals) {
    auto &s=state();
    if (animals.size()>s.coldAnimalBodyInput.size()/2)
        throw std::invalid_argument("Invalid incoming group size");
    // Install both logical and damage facts before requesting an attack site.
    WorkerPlan plan;
    plan.center(goal);
    std::set<std::uint64_t> installed;
    for (const auto &a:animals) if (a.wall.id && installed.insert(a.wall.id).second) plan.solid(a.wall);
    if (!plan.apply()) throw std::runtime_error("Structure registration failed");
    publishAnimalClock();
    if (animals.empty()) return;
    auto input=nav_animal_cold_cohort_input();
    for (const auto &a:animals) {
        *input++=double(a.actor);
        *input++=double(a.body);
    }
    const auto session=double(s.session);
    requireAnimalStep(nav_animal_begin_wave_birth(session,event,int(animals.size())),"Wave");
}

void restoreAnimalBodies(uint64_t event,const StructureGoal &goal,const std::vector<AnimalStart> &animals) {
    // Rebind the current discs as stationary owners. A fresh route or strike
    // must pass the same checks as a resumption after an interruption.
    registerCohort(event,goal,animals);
    if (animals.empty()) return;
    auto &s=state();
    for (const auto &a:animals) {
        SpatialBodyView body;
        if (!spatialReadBody(a.body,body) || s.guardianSource(a.actor)) throw std::invalid_argument("Invalid body owner");
        holdAnimalBody(s,a.actor,a.body,a.phase,body.r,true,std::nullopt);
    }
    s.liveAnimalWaveBodies=std::move(s.animalBirthBodies);
    s.liveAnimalWaveEvent=s.animalBirthEvent;
    s.animalBirthEvent=0;
    s.entityRevision++;
    publishAnimalClock();
}

// The same crop groups, approach leases and body sweep are used at wave
// admission and on a new decision made from a stopped body.
static bool selectCrop(AnimalStart &a,uint64_t center,double yaw,uint64_t event,const std::vector<AnimalStart> &peers) {
    auto &s=state();
    SpatialBodyView origin;
    if (!spatialReadBody(a.body,origin)) throw std::logic_error("Lost crop approach body");
    s.attackBlockers.clear();
    // At admission the formation already assigned one fallback per body.
    // A field lease must not steal a neighbour's only way to the farm
    // while that neighbour is still waiting for its own route grant.
    if (event) for (const auto &other:peers) if (other.actor!=a.actor) {
        SpatialBodyView body;
        if (!spatialReadBody(other.body,body)) throw std::logic_error("Lost formation body");
        const auto radius=body.r+attackSiteMargin;
        if (radius>2.) return false; // Outside the planner's transient blocker range.
        s.attackBlockers.insert(s.attackBlockers.end(),{other.wall.id?other.x:other.centerX,
            other.wall.id?other.z:other.centerZ,radius});
    }
    // A stunned owner has no moving spatial intent, but its committed
    // order still holds the target while recovering.
    s.attackReservedTargets.clear();
    for (const auto &other:peers) if (other.actor!=a.actor && other.crop)
        s.attackReservedTargets.push_back(double(other.crop));
    const auto leases=int(s.attackReservedTargets.size());
    int result;
    if (event) {
        result=nav_animal_plan_wave_birth_crop(a.actor,origin.x,origin.z,origin.r,1,int(s.attackBlockers.size()/3),leases,0,
                                              s.session,event,a.body,center,yaw,a.phase);
    } else {
        const auto &held=s.guardianInterrupts.at(a.actor);
        result=nav_animal_plan_guardian_crop(a.actor,origin.x,origin.z,origin.r,1,0,leases,0,
                                             center,s.session,a.body,held.revocation,yaw,held.phase);
    }
    if (result<0) throw std::logic_error("Invalid crop approach: "+std::to_string(result));
    if (result!=1) return false;
    a.crop=std::uint64_t(s.attackResult[1]);
    a.x=s.attackResult[2];
    a.z=s.attackResult[3];
    return true;
}

bool approachCrop(AnimalStart &a,double yaw,uint64_t center,const std::vector<AnimalStart> &peers) {
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
    const auto found=selectCrop(a,center,yaw,0,peers);
    spatial_select_nav_profile_index(prior);
    if (!found) return false;
    publishAnimalClock();
    acquireAnimalRoute(a.actor);
    return true;
}

void beginAnimalRoutes(uint64_t event,const StructureGoal &goal,std::vector<AnimalStart> &animals,bool crops) {
    if (animals.empty()) throw std::invalid_argument("Empty incoming group");
    registerCohort(event,goal,animals);
    const auto session=double(state().session);
    auto &s=state();
    const auto prior=lazy_selected_context();
    try {
        for (auto &a:animals) {
            if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
            if (crops && !a.wall.id && selectCrop(a,goal.id,a.yaw,event,animals)) continue;
            s.attackRouteInput={float(a.x),float(a.z)};
            requireAnimalStep(nav_animal_plan_wave_structure(session,event,a.actor,a.body,goal.id,a.wall.id?a.wall.id:goal.id,
                a.wall.barrier,1,a.x,a.z,a.yaw,a.phase),"Attack approach");
        }
        requireAnimalStep(nav_animal_finish_wave_birth(session,event,1),"Wave ownership");
    } catch (...) {
        nav_animal_finish_wave_birth(session,event,0);
        spatial_select_nav_profile_index(prior);
        throw;
    }
    spatial_select_nav_profile_index(prior);
    publishAnimalClock();
    for (auto &a:animals) {
        if (acquireAnimalRoute(a.actor) || !a.crop) continue;
        // A selected field may be occupied by the fleeing crew. The
        // formation already swept a separate approach to the structure.
        interruptAnimal(a,false);
        a.crop=0;
        a.x=a.centerX;
        a.z=a.centerZ;
        resumeAnimal(a,a.yaw,goal.id);
    }
}

AnimalPose animalPose(uint64_t actor) {
    const auto &s=state();
    const auto &intent=s.activeIntents.at(actor);
    if (intent.requiresResources && animalRouteRequestCurrent(s,intent)) {
        const auto &q=*intent.animalRouteRequest;
        return {q.x,q.z,q.heading,q.phase,s.effectiveTime,false,false,true};
    }
    const auto &route=s.routeSlots.at(intent.slot);
    if (!intent.animal || !route.animalRouteBinding || !route.hasExecution ||
        !executionBindingCoherent(s,route.reservationBody,intent.slot))
        throw std::runtime_error("Lost animal execution");
    const auto &pose=route.executionPose;
    if (intent.animalStrike) {
        const auto &strike=intent.animalStrike->header;
        return {pose[0],pose[1],strike[14],pose[3],strike[16],false,true};
    }
    const double end=routeTimeAtDistance(route,route.distances.empty()?0.:route.distances.back());
    return {pose[0],pose[1],pose[4],pose[3],end,pose[15]==1,pose[6]==1};
}

void advanceAnimals(double at,std::uint64_t ruinedCenter) {
    auto &s=state();
    // The last animal can exit before the center finishes falling. Any
    // civilians still running need the same occupied-world transition.
    const bool wave=ruinedCenter && (!s.liveAnimalWaveBodies.empty() || !s.coordinatedFlights.empty());
    // The last substep is reserved against the still-live routes. Remove
    // the footprint at the committed pose, before publishing that clock.
    if (wave) requireAnimalStep(spatial_remove_work_center(int(ruinedCenter),at,1),"Reserve center ruin");
    const auto session=s.session;
    const auto ticket=s.barrierProposal.ticket;
    const auto result=nav_intent_execution_advance(at);
    if (result<0) requireAnimalStep(result,"Animal step");
    if (wave) requireAnimalStep(spatial_center_ruin_consume(session,ticket,at),"Commit center ruin");
    else if (ruinedCenter) {
        if (spatial_body_count()) throw std::logic_error("Unexpected occupant at center ruin");
        requireAnimalStep(spatial_remove_work_center(int(ruinedCenter),at,0),"Remove empty center");
    }
    publishAnimalClock();
    for (const auto &[actor,body]:s.liveAnimalWaveBodies) {
        const auto it=s.activeIntents.find(actor);
        if (it!=s.activeIntents.end() && it->second.requiresResources && it->second.animalRouteRequest)
            acquireAnimalRoute(actor);
    }
}

void interruptAnimal(const AnimalStart &a,bool retreat) {
    auto &s=state();
    if (const auto *held=s.guardianSource(a.actor)) {
        if (held->body!=a.body) throw std::logic_error("Changed stationary body");
        return;
    }
    double revoked=0;
    const auto found=s.activeIntents.find(a.actor);
    if (found!=s.activeIntents.end() && found->second.requiresResources && found->second.animalRouteRequest) {
        revoked=nav_animal_guardian_interrupt_request(s.session,a.actor,a.body,found->second.resourceRequestSequence,
                                                       retreat,a.exitX,a.exitZ,0,0);
    } else if (const auto *end=finishedAnimalStrikeFor(s,a.actor)) {
        revoked=nav_animal_guardian_interrupt_strike(s.session,a.actor,a.body,end->ticket,end->attack,
                                                     retreat,a.exitX,a.exitZ);
    } else {
        const auto pose=animalPose(a.actor);
        const auto &intent=s.activeIntents.at(a.actor);
        const auto &strike=intent.animalStrike;
        revoked=strike?
            nav_animal_guardian_interrupt_strike(s.session,a.actor,a.body,strike->header[17],strike->attackId,
                                                retreat,a.exitX,a.exitZ):
            nav_animal_guardian_interrupt(s.session,a.actor,a.body,intent.slot,intent.generation,
                                          intent.assignmentSequence,pose.running,retreat,a.exitX,a.exitZ);
    }
    if (!(revoked>0)) throw std::runtime_error("Lost interrupted approach");
    publishAnimalClock();
}

// Restore from the current body and the committed site. Only a live intent
// owns a corridor, including one still waiting for a motion reservation.
static void cropCorridor(const AnimalStart &a,const SpatialBodyView &origin,std::vector<float> &path) {
    if (std::hypot(origin.x-a.x,origin.z-a.z)<=.01) {
        path={float(a.x),float(a.z)};
        return;
    }
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
    const int count=state().gates.empty()?
        spatial_world_route_cached(float(origin.x),float(origin.z),float(a.x),float(a.z)):
        spatial_world_animal_retreat_route(float(origin.x),float(origin.z),float(a.x),float(a.z),origin.r);
    if (count>0) {
        const auto *points=spatial_world_route_ptr();
        path.assign(points,points+size_t(count)*2);
    }
    spatial_select_nav_profile_index(prior);
    if (count<=0) throw std::logic_error("Lost crop corridor");
}

// The chord to a crop can run straight through a building. Sweep the
// untraveled part of the actual route before releasing its reservation.
static bool clipAnimalPath(const AnimalStart &a,Point center,double radius,std::vector<float> &path) {
    SpatialBodyView body;
    if (!spatialReadBody(a.body,body)) throw std::logic_error("Lost approach body");
    Point from{body.x,body.z};
    path.clear();
    if (!a.crop) {
        Point end{a.x,a.z};
        if (!stopAtDisc(from,center,radius,end)) return false;
        path={float(end[0]),float(end[1])};
        return true;
    }
    const auto &s=state();
    const auto found=s.activeIntents.find(a.actor);
    const auto *points=&path;
    size_t first=0;
    if (found!=s.activeIntents.end()) {
        const auto &intent=found->second;
        const auto &route=s.routeSlots.at(intent.slot);
        if (!route.active || route.generation!=intent.generation || route.actor!=a.actor)
            throw std::logic_error("Stale animal corridor");
        points=&route.points;
        if (!route.pendingResources && route.hasExecution) first=size_t(route.executionPose[5])*2;
    } else cropCorridor(a,body,path);
    for (size_t i=first;i<points->size();i+=2) {
        Point end{(*points)[i],(*points)[i+1]};
        if (stopAtDisc(from,center,radius,end)) {
            if (points==&path) path.resize(i);
            else path.assign(points->begin()+first,points->begin()+i);
            path.push_back(float(end[0]));
            path.push_back(float(end[1]));
            return true;
        }
        from=end;
    }
    return false;
}

// During the stun the engine keeps the physical disc and gait but has no
// active route. Resume at the live clock, never at the old strike deadline.
static bool resumeOnPath(const AnimalStart &a,double yaw,uint64_t center,std::vector<float> path,Point disc={},double radius=0) {
    auto &s=state();
    auto &held=s.guardianInterrupts.at(a.actor);
    if (!nav_animal_guardian_interrupt_current(s.session,a.actor,a.body,held.revocation))
        throw std::logic_error("Lost stunned body");
    // The target may have fallen while a different animal was stunned.
    if (!center && !held.exit) held.exit=std::array<double,2>{a.exitX,a.exitZ};
    const double x=path.empty()?a.x:path[path.size()-2],z=path.empty()?a.z:path.back();
    if (center) {
        if (!path.empty()) s.attackRouteInput=std::move(path);
        else if (a.crop) {
            SpatialBodyView origin;
            if (!spatialReadBody(a.body,origin)) throw std::logic_error("Lost crop owner");
            cropCorridor(a,origin,s.attackRouteInput);
        } else s.attackRouteInput={float(a.x),float(a.z)};
    }
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
    const auto count=int(s.attackRouteInput.size()/2);
    const auto target=a.crop?a.crop:a.wall.id?a.wall.id:center;
    auto reserve=[&](double px,double pz) {
        return nav_animal_plan_guardian_approach(s.session,a.actor,a.body,held.revocation,target,center,count,
                                                 px,pz,yaw,held.phase,a.wall.barrier);
    };
    int result=center?reserve(x,z):nav_animal_plan_guardian_retreat(s.session,a.actor,a.body,held.revocation,
                                                                    a.exitX,a.exitZ,yaw,held.phase);
    // Two approaches that had distinct targets may meet at the same
    // obstacle. Try nearby contacts on its visible arc, retaining the
    // prefix. The ordinary lease checks still own the final decision.
    auto occupied=[&]{return result==-6 || (radius>0 && result==-5);};
    if (center && radius>0 && occupied()) {
        SpatialBodyView origin;
        if (!spatialReadBody(a.body,origin)) throw std::logic_error("Lost approach owner");
        auto &line=s.attackRouteInput;
        const double ax=count>1?line[line.size()-4]:origin.x,az=count>1?line[line.size()-3]:origin.z;
        const auto angle=std::atan2(z-disc[1],x-disc[0]);
        constexpr double step=3.14159265358979323846/12;
        for (int i=1;i<=12 && occupied();++i) {
            const double turn=angle+step*(i%2?(i+1)/2:-i/2);
            const double dx=std::cos(turn),dz=std::sin(turn);
            const float px=float(disc[0]+radius*dx),pz=float(disc[1]+radius*dz);
            if ((ax-px)*dx+(az-pz)*dz<0 || spatial_animal_attack_segment_clear(ax,az,px,pz,origin.r)!=1) continue;
            line[line.size()-2]=px;
            line.back()=pz;
            result=reserve(px,pz);
        }
    }
    spatial_select_nav_profile_index(prior);
    if (center && occupied()) return false;
    requireAnimalStep(result,"Interrupted route");
    publishAnimalClock();
    acquireAnimalRoute(a.actor);
    return true;
}

void resumeAnimal(const AnimalStart &a,double yaw,uint64_t center) {
    if (!resumeOnPath(a,yaw,center,{})) throw std::logic_error("Occupied fixed approach");
}

DiscApproach approachAnimal(const AnimalStart &a,double yaw,uint64_t center,Point obstacle,double radius,bool live) {
    std::vector<float> path;
    const bool clipped=radius>0 && clipAnimalPath(a,obstacle,radius,path);
    if (live) {
        if (radius>0 && !clipped) return DiscApproach::Clear;
        interruptAnimal(a,false);
    }
    if (!resumeOnPath(a,yaw,center,std::move(path),obstacle,clipped?radius:0.)) return DiscApproach::Blocked;
    return clipped?DiscApproach::Contact:DiscApproach::Clear;
}

// A breach can expose terrain or another obstacle that was never swept
// at birth. Test both the additional distance and the way home, using
// this species' navigation context, before consuming the stationary body.
bool clearAnimalPassage(const AnimalStart &next,double x,double z,double radius) {
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(next.profile)<=0) return false;
    const bool clear=spatial_animal_attack_segment_clear(x,z,next.x,next.z,radius)==1 &&
        (spatial_animal_attack_segment_clear(next.x,next.z,next.exitX,next.exitZ,radius)==1 ||
         spatial_world_animal_retreat_route(float(next.x),float(next.z),float(next.exitX),float(next.exitZ),radius)>0);
    spatial_select_nav_profile_index(prior);
    return clear;
}

void withdrawAnimal(const AnimalStart &a) {
    const auto yaw=animalPose(a.actor).yaw;
    interruptAnimal(a,true);
    resumeAnimal(a,yaw,0);
}

double beginAnimalStrike(uint64_t actor,uint64_t attack,int clip,double duration) {
    auto &s=state();
    const auto assignment=s.activeIntents.at(actor).assignmentSequence;
    requireAnimalStep(nav_animal_strike_proposal_stage(actor,s.session,assignment,clip,duration),"Strike start");
    const auto &p=s.barrierProposal;
    requireAnimalStep(nav_animal_strike_proposal_commit_bound(p.session,p.ticket,p.intents,p.at,p.clock,p.ticket,attack),
                      "Strike commit");
    publishAnimalClock();
    return animalPose(actor).until;
}

void finishAnimalStrike(uint64_t actor,uint64_t attack) {
    auto &s=state();
    const auto &strike=s.activeIntents.at(actor).animalStrike;
    if (!strike || strike->attackId!=attack || s.effectiveTime!=strike->header[16] ||
        nav_intent_attack_finished(double(actor))<0) throw std::runtime_error("Invalid strike completion");
    publishAnimalClock();
}
void updateStructureHealth(std::uint64_t id,double hp,double maxHp,bool collapsing,int material) {
    const std::array<double,10> fact{1,4,double(id),material?3.:4.,hp,maxHp,collapsing?1.:0.,double(material),0,0};
    auto changes=nav_intent_changes_ptr(1);
    if (!changes) throw std::runtime_error("Missing damage batch");
    std::copy(fact.begin(),fact.end(),changes);
    requireAnimalStep(nav_intent_apply_changes(nav_intent_last_sequence()+1,1),"Structure damage");
    publishAnimalClock();
}

void exposeSolid(const SolidGoal &wall) {
    WorkerPlan plan;
    plan.solid(wall);
    if (!plan.apply()) throw std::runtime_error("Lost exposed defense");
    publishAnimalClock();
}

void retireSolid(const SolidGoal &wall) {
    auto &s=state();
    const auto &target=s.targets.at(wall.id);
    // Removal only opens space. Use the ordinary overlay mutation so
    // unrelated live reservations keep their verified terrain stamp.
    if (target.kind!=3 || !target.damageKnown || target.status!=1 ||
        target.material!=wall.material || target.x!=wall.x || target.z!=wall.z ||
        !spatialDefenseBarrierMatches(wall.barrier,target.x,target.z,target.shape*1.09,.22*target.wallDepthScale,target.yaw))
        throw std::logic_error("Changed solid barrier at collapse");
    requireAnimalStep(removeDefense(wall.barrier),"Remove solid defense");
    const std::array<double,10> fact{1,4,double(wall.id),3,0,wall.maxHp,2,double(wall.material),0,0};
    auto changes=nav_intent_changes_ptr(1);
    if (!changes) throw std::runtime_error("Missing ruin batch");
    std::copy(fact.begin(),fact.end(),changes);
    requireAnimalStep(nav_intent_apply_changes(nav_intent_last_sequence()+1,1),"Defense ruin");
    publishAnimalClock();
}

void continueAnimal(const AnimalStart &a,std::uint64_t attack,bool retreat,uint64_t focus) {
    const auto actor=a.actor;
    auto &s=state();
    if (s.guardianSource(actor)) {
        // A settled action retained its owner, but has no historical
        // route lease. Use the same replan as any stationary actor.
        SpatialBodyView body;
        if (!spatialReadBody(a.body,body)) throw std::logic_error("Lost contact body");
        auto next=a;
        next.x=body.x;
        next.z=body.z;
        resumeAnimal(next,a.yaw,retreat?0:focus);
        return;
    }
    if (nav_animal_finished_strike_snapshot(actor)!=1) throw std::logic_error("Lost finished strike");
    const auto source=s.finishedAnimalStrikes.at(actor);
    if (source.body!=a.body || source.attack!=attack) throw std::logic_error("Changed strike owner");
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
    const int result=retreat ? nav_animal_plan_finished_retreat(actor,attack,a.exitX,a.exitZ)
        :source.wallBarrier ? nav_animal_plan_finished_wall(actor,attack,source.target)
        :nav_animal_plan_finished_center(actor,attack,source.target,source.x,source.z);
    spatial_select_nav_profile_index(prior);
    requireAnimalStep(result,retreat?"Animal retreat":"Repeat attack");
    publishAnimalClock();
    acquireAnimalRoute(actor);
}

void retireAnimal(const AnimalStart &a) {
    auto &s=state();
    if (!liveAnimalWaveBody(s,a.actor,a.body)) throw std::logic_error("Changed retreat owner");
    requireAnimalStep(nav_animal_finish_retreat(a.actor,s.activeIntents.at(a.actor).assignmentSequence),"Exit");
    requireAnimalStep(spatial_body_remove(a.body),"Animal removal");
    publishAnimalClock();
}

} // namespace wild::spatial
