#pragma once
#include "animal-root.h"
#include "playback.h"
#include <cmath>
#include <cstddef>
#include <string_view>

namespace wild::motion {
// Ordinary, non-physical animal presentation. On rejection outputs are untouched.
inline bool resolveAnimal(const AnimalState &animal, double elapsed, double surfaceY,
                          const animation::MotionAsset &asset, const double *durations,
                          std::size_t durationCount, Playback &out, AnimalPose &pose) noexcept {
    if (!animal.id || animal.down || !std::isfinite(elapsed) || elapsed < 0 || !std::isfinite(surfaceY) ||
        !durations || asset.clips.empty() || asset.clipNames.size() != asset.clips.size() ||
        durationCount != asset.clips.size() || asset.rest.size() != asset.rig.boneCount())
        return false;
    const std::string_view name = animalClipName(animal);
    if (name.empty())
        return false;
    std::size_t index = asset.clipNames.size(), matches = 0;
    for (std::size_t i = 0; i < asset.clipNames.size(); i++)
        if (std::string_view(asset.clipNames[i]) == name) {
            index = i;
            ++matches;
        }
    if (matches != 1 || index >= durationCount || !std::isfinite(durations[index]) || durations[index] <= 0)
        return false;
    AnimalPose candidate{};
    Transform root{};
    if (!selectAnimalPose(animal, elapsed, durations[index], candidate) || candidate.name != name ||
        !std::isfinite(candidate.time) || candidate.time < 0 || !placeAnimal(animal, surfaceY, root))
        return false;
    Playback next{};
    next.id = animal.id;
    next.asset = &asset;
    next.clip = index;
    next.time = candidate.time;
    next.root = root;
    next.model = Transform{};
    out = next;
    pose = candidate;
    return true;
}
} // namespace wild::motion
