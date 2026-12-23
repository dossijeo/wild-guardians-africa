#pragma once
#include "../motion-asset.h"
#include "../../world-frame.h"
#include "../../motion/playback.h"
#include "../../motion/palette-upload.h"
#include "../../motion/animal-sampler.h"
#include "actions-data.h"
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace wild::animation {
inline WorldActor fromMotionBatch(const motion::PaletteBatch &batch, const std::string &species,
                                  const char *clip) {
    WorldActor result;
    result.id = species;
    result.model = species;
    result.clip = clip;
    result.yaw = 0;
    result.scale = 1;
    const auto origin = batch.origin(0);
    result.x = float(origin[0]);
    result.y = float(origin[1]);
    result.z = float(origin[2]);
    result.bones.resize(batch.used() * 16);
    std::uint32_t offset = ~std::uint32_t(0);
    if (!motion::copyPalette(batch, result.bones.data(), result.bones.size() * sizeof(float), &offset, 1) ||
        offset != 0)
        throw std::runtime_error("Palette copy failed");
    return result;
}
inline WorldActor makeMotionActor(const MotionAsset &asset, double phase, float x, float y, float z,
                                  float yaw) {
    if (!std::isfinite(phase) || phase < 0 || !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z) ||
        !std::isfinite(yaw))
        throw std::runtime_error("Invalid motion pose");
    std::size_t clip = asset.clipNames.size(), found = 0;
    for (std::size_t i = 0; i < asset.clipNames.size(); i++)
        if (asset.clipNames[i] == "Running") {
            clip = i;
            ++found;
        }
    if (found != 1 || clip >= asset.clips.size() || !asset.rig.jointCount() || !asset.rig.boneCount() ||
        asset.rest.size() != asset.rig.boneCount())
        throw std::runtime_error("Invalid Running clip");
    const double time = phase * asset.clips[clip].duration();
    if (!std::isfinite(time))
        throw std::runtime_error("Invalid Running time");
    motion::Playback playback{};
    playback.id = 1;
    playback.asset = &asset;
    playback.clip = clip;
    playback.time = time;
    playback.root.v[0] = x;
    playback.root.v[1] = y;
    playback.root.v[2] = z;
    playback.root.v[4] = std::sin(double(yaw) / 2);
    playback.root.v[6] = std::cos(double(yaw) / 2);
    motion::PoseArena arena(1, asset.rig.boneCount());
    motion::PaletteBatch batch(1, asset.rig.jointCount(), asset.rig.nodeCount());
    if (!motion::samplePlayback(&playback, 1, arena, batch) || batch.size() != 1)
        throw std::runtime_error("Motion sampling failed");
    return fromMotionBatch(batch, asset.species, "Running");
}
// Validation-only bridge; the surface is the real WorldFrame height function.
inline WorldActor makeGroundedActor(motion::AnimalSampler &sampler, const std::string &species,
                                    const WorldFrame &frame, double phase, float x, float z, float yaw,
                                    bool walking) {
    if (species.empty() || !std::isfinite(phase) || phase < 0 || phase > 1 || !std::isfinite(x) ||
        !std::isfinite(z) || !std::isfinite(yaw))
        throw std::runtime_error("Invalid grounded actor");
    const char *clip = walking ? "Walking" : "Running";
    const double duration = actionDuration(species, clip);
    if (!std::isfinite(duration) || duration <= 0)
        throw std::runtime_error("Missing logical action duration");
    motion::AnimalState animal{};
    animal.id = 1;
    animal.status = walking ? "walking" : "entering";
    animal.x = x;
    animal.z = z;
    animal.heading = yaw;
    animal.motionPhase = phase * duration;
    const auto *view = &frame;
    auto surface = [](void *context, double px, double pz) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(px), static_cast<float>(pz));
    };
    if (!sampler.sample(animal, 0, surface, &view))
        throw std::runtime_error("Grounded motion sampling failed");
    const auto &batch = sampler.batch();
    if (batch.size() != 1 || !batch.used())
        throw std::runtime_error("Missing grounded palette");
    return fromMotionBatch(batch, species, clip);
}
} // namespace wild::animation
