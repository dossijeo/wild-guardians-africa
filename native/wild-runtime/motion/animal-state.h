#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>
#include <string_view>

namespace wild::motion {
// Text views borrow campaign storage. Keep it alive while using the selected pose.
struct AnimalState {
    std::uint64_t id = 0;
    std::string_view status, animation, attackId;
    double x = 0, z = 0, heading = 0, attackRemaining = 0;
    std::optional<double> motionPhase, attackDuration, downHeading;
    bool hasPath = false, hasWaypoint = false, down = false;
    double nextX = 0, nextZ = 0;
};
struct CampaignAnimal {
    std::string_view species;
    AnimalState state;
};
struct AnimalPose {
    std::string_view name, key;
    double time = 0;
    bool loop = false;
};

inline std::string_view animalClipName(const AnimalState &animal) noexcept {
    if (animal.status == "attacking")
        return animal.animation;
    return animal.status == "entering" || animal.status == "retreating" ? "Running" : "Walking";
}
inline bool selectAnimalPose(const AnimalState &animal, double elapsed, double actionDuration,
                             AnimalPose &out) noexcept {
    if (!animal.id || animal.status.empty() || animal.status == "gone" || animal.down ||
        !std::isfinite(elapsed) || elapsed < 0 || !std::isfinite(actionDuration) || actionDuration <= 0 ||
        !std::isfinite(animal.x) || !std::isfinite(animal.z) || !std::isfinite(animal.heading) ||
        !std::isfinite(animal.attackRemaining) ||
        (animal.motionPhase && (!std::isfinite(*animal.motionPhase) || *animal.motionPhase < 0)) ||
        (animal.attackDuration && (!std::isfinite(*animal.attackDuration) || *animal.attackDuration <= 0)) ||
        (animal.downHeading && !std::isfinite(*animal.downHeading)) ||
        (animal.hasWaypoint &&
         (!animal.hasPath || !std::isfinite(animal.nextX) || !std::isfinite(animal.nextZ))))
        return false;
    AnimalPose pose;
    pose.name = animalClipName(animal);
    if (animal.status == "attacking") {
        if (pose.name.empty() || animal.attackId.empty())
            return false;
        pose.time =
            std::min(std::max(0.0, animal.attackDuration.value_or(actionDuration) - animal.attackRemaining),
                     actionDuration);
        pose.loop = false;
        pose.key = animal.attackId;
    } else {
        const double phase =
            animal.status == "waiting" && !animal.hasPath ? 0 : animal.motionPhase.value_or(elapsed);
        pose.time = std::fmod(phase, actionDuration);
        pose.loop = true;
        pose.key = pose.name;
    }
    out = pose;
    return true;
}
} // namespace wild::motion
