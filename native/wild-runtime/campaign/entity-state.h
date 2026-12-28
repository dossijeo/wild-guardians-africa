#pragma once
#include "worker-view.h"
#include "../simulation-time.h"
#include "../../../src/world/wild-engine/entity-life.h"

namespace wild::campaign::lifetime {
using simulation::Durability;
using simulation::Remaining;
using Phase=Durability::Phase;
using Json=nlohmann::json;

// Only the balance data depends on the archetype. The world owns the
// phase and remaining time, never an animation or a spatial reservation.
struct Profile { double fraction; Remaining::Tick duration; };
inline Profile profile(const Json &row) {
    namespace rules=workforce::model::pressure;
    if (row.at("kind")=="wall") return {rules::wallThreshold,simtime::ticks(rules::wallSeconds)};
    if (row.at("kind")=="center") return {rules::centerThreshold,simtime::ticks(rules::collapseSeconds)};
    throw std::invalid_argument("Unknown damage profile");
}
inline Durability read(const Json &row) {
    const auto &s=row.at("status");
    if (row.contains("transitionMicros") && !row.at("transitionMicros").is_number_integer())
        throw std::invalid_argument("Invalid transition clock");
    const auto phase=s=="intact"?Phase::active:s=="collapsing"?Phase::failing:s=="ruined"?Phase::destroyed:
        throw std::invalid_argument("Unknown lifetime phase");
    Durability state{row.at("hp"),row.at("maxHp"),phase,Remaining(row.value("transitionMicros",Remaining::Tick{}))};
    const auto spec=profile(row);
    state.validate(spec.duration);
    if (phase==Phase::failing && state.health>state.maximum*spec.fraction+1e-9)
        throw std::invalid_argument("Invalid transition health");
    return state;
}
inline void write(Json &row,const Durability &state) {
    row["hp"]=state.health;
    row["status"]=state.phase==Phase::active?"intact":state.phase==Phase::failing?"collapsing":"ruined";
    row["transitionMicros"]=state.transition.micros;
}

// Seconds remain the public presentation unit. Expiry is delivered once
// at the same integer boundary used by the rest of the simulation.
inline bool elapse(Json &seconds,simtime::Tick elapsed) {
    Remaining timer(simtime::ticks(seconds));
    const bool finished=timer.advance(elapsed);
    seconds=simtime::seconds(timer.micros);
    return finished;
}
} // namespace wild::campaign::lifetime
