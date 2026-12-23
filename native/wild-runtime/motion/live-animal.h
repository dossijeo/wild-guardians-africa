#pragma once
#include "campaign-animal.h"
#include "actions-data.h"
#include "../world-frame.h"
#include <cmath>
#include <limits>
#include <string>
#include <string_view>
#include <utility>

namespace wild::motion {
inline std::string_view actionName(std::string_view clip) noexcept {
    return clip == "walk" ? "Walking" : clip == "run" ? "Running" : clip;
}
inline bool decodeLiveAnimal(const nlohmann::json &row, double elapsed, WorldActor &out) noexcept {
    try {
        CampaignAnimal animal{};
        if (readCampaignAnimal(row, animal) != AnimalRead::ready)
            return false;
        const auto name = animalClipName(animal.state);
        const double duration = animation::actionDuration(animal.species, name);
        AnimalPose pose{};
        if (!selectAnimalPose(animal.state, elapsed, duration, pose))
            return false;
        auto fits = [](double value) noexcept {
            return std::isfinite(value) && std::abs(value) <= std::numeric_limits<float>::max();
        };
        if (!fits(animal.state.x) || !fits(animal.state.z) || !fits(animal.state.heading) || !fits(pose.time))
            return false;
        WorldActor result{};
        result.id = row.at("id").get_ref<const std::string &>();
        result.model.assign(animal.species.data(), animal.species.size());
        const auto clip = pose.name == "Walking"   ? std::string_view("walk")
                          : pose.name == "Running" ? std::string_view("run")
                                                   : pose.name;
        result.clip.assign(clip.data(), clip.size());
        result.x = static_cast<float>(animal.state.x);
        result.z = static_cast<float>(animal.state.z);
        result.yaw = static_cast<float>(animal.state.heading);
        result.time = static_cast<float>(pose.time);
        result.sampleId = animal.state.id;
        out = std::move(result);
        return true;
    } catch (...) {
        return false;
    }
}
} // namespace wild::motion
