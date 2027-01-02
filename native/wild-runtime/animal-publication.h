#pragma once
#include "motion/live-animal.h"
#include "motion/live-hit.h"

namespace wild::render {
inline bool animalActing(bool enabled, bool raid, int speed) {
    return enabled && raid && speed < 5;
}

inline bool animalRow(const nlohmann::json &row, double elapsed, WorldActor &actor,
                      std::vector<motion::LiveHit> &hits, bool animate) {
    if (!motion::decodeLiveAnimal(row, elapsed, actor)) return false;
    if (row.contains("magicImpact")) {
        motion::LiveHit hit{};
        if (!motion::readLiveHit(row, actor.sampleId, hit) ||
            std::any_of(hits.begin(), hits.end(), [&](const auto &prior) { return prior.id == hit.id; }))
            return false;
        actor.water.physical=row.value("magicStunUntil",0.)>elapsed;
        hits.push_back(hit);
    } else if (animate) {
        const auto &status = row.at("status").get_ref<const std::string &>();
        if (status == "entering") actor.stance = WorldActor::Stance::enter;
        else if (status == "waiting") actor.stance = WorldActor::Stance::pause;
        else if (status == "retreating") actor.stance = WorldActor::Stance::leave;
    }
    return true;
}
} // namespace wild::render
