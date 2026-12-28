#include "spatial-animal-session.h"
#include <stdexcept>
#include <string>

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
void acquireAnimalRoute(uint64_t actor) {
    auto &s=state();
    const auto seq=s.activeIntents.at(actor).resourceRequestSequence;
    requireAnimalStep(nav_animal_route_proposal_stage(actor,s.session,seq),"Animal route");
    const auto &p=s.barrierProposal;
    requireAnimalStep(nav_animal_route_proposal_commit_bound(p.session,p.ticket,p.intents,p.at,p.clock,p.ticket),
                      "Animal route commit");
    requireAnimalStep(nav_intent_execution_begin(),"Animal execution");
    publishAnimalClock();
}
}

void beginAnimalRoutes(uint64_t event,const StructureGoal &goal,const std::vector<AnimalStart> &animals) {
    auto &s=state();
    if (animals.empty() || animals.size()>s.coldAnimalBodyInput.size()/2)
        throw std::invalid_argument("Invalid incoming group size");
    // Install both logical and damage facts before requesting an attack site.
    const std::array<double,20> facts{
        1,2,double(goal.id),4,goal.x,goal.z,1,0,goal.yaw,goal.radius,
        1,4,double(goal.id),4,goal.hp,goal.maxHp,0,0,0,0};
    static_assert(changeWidth==10);
    auto changes=nav_intent_changes_ptr(2);
    if (!changes) throw std::runtime_error("Missing structure batch");
    std::copy(facts.begin(),facts.end(),changes);
    requireAnimalStep(nav_intent_apply_changes(nav_intent_last_sequence()+1,2),"Structure registration");
    publishAnimalClock();
    auto input=nav_animal_cold_cohort_input();
    for (const auto &a:animals) {
        *input++=double(a.actor);
        *input++=double(a.body);
    }
    const auto session=double(s.session);
    requireAnimalStep(nav_animal_begin_wave_birth(session,event,int(animals.size())),"Wave");
    const auto prior=lazy_selected_context();
    try {
        for (const auto &a:animals) {
            if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
            s.attackRouteInput={float(a.x),float(a.z)};
            requireAnimalStep(nav_animal_plan_wave_structure(session,event,a.actor,a.body,goal.id,goal.id,
                0,1,a.x,a.z,a.yaw,a.phase),"Attack approach");
        }
        requireAnimalStep(nav_animal_finish_wave_birth(session,event,1),"Wave ownership");
    } catch (...) {
        nav_animal_finish_wave_birth(session,event,0);
        spatial_select_nav_profile_index(prior);
        throw;
    }
    spatial_select_nav_profile_index(prior);
    publishAnimalClock();
    for (const auto &a:animals) acquireAnimalRoute(a.actor);
}

AnimalPose animalPose(uint64_t actor) {
    const auto &s=state();
    const auto &intent=s.activeIntents.at(actor);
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

void advanceAnimals(double at) {
    const auto result=nav_intent_execution_advance(at);
    if (result<0) requireAnimalStep(result,"Animal step");
    publishAnimalClock();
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
void updateStructureHealth(std::uint64_t id,double hp,double maxHp,bool collapsing) {
    const std::array<double,10> fact{1,4,double(id),4,hp,maxHp,collapsing?1.:0.,0,0,0};
    auto changes=nav_intent_changes_ptr(1);
    if (!changes) throw std::runtime_error("Missing damage batch");
    std::copy(fact.begin(),fact.end(),changes);
    requireAnimalStep(nav_intent_apply_changes(nav_intent_last_sequence()+1,1),"Structure damage");
    publishAnimalClock();
}

void continueAnimal(const AnimalStart &a,std::uint64_t attack,bool retreat) {
    const auto actor=a.actor;
    auto &s=state();
    if (nav_animal_finished_strike_snapshot(actor)!=1) throw std::logic_error("Lost finished strike");
    const auto source=s.finishedAnimalStrikes.at(actor);
    if (source.body!=a.body || source.attack!=attack) throw std::logic_error("Changed strike owner");
    const auto prior=lazy_selected_context();
    if (spatial_select_nav_profile_index(a.profile)<=0) throw std::runtime_error("Missing animal profile");
    const int result=retreat ? nav_animal_plan_finished_retreat(actor,attack,a.exitX,a.exitZ)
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
