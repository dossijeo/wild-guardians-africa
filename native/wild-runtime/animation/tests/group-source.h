#pragma once
#include "recovery-launch.h"
#include "recovery-file.h"
#include "../../motion/confirmed-impact.h"
#include "../../physics/collider-asset.h"
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <memory>
#include <stdexcept>

namespace wild::animation {
namespace group_source_detail {
inline const char *species(unsigned index) {
    switch (index) {
    case 0:
        return "warthog";
    case 1:
        return "lion";
    case 2:
        return "hyena";
    }
    throw std::invalid_argument("Invalid group species index");
}
inline physics::ColliderAsset collider(const std::filesystem::path &packs, const std::string &name) {
    const auto data = motion_file_detail::readBounded(packs / (name + ".wgc1"), 72 + 32 + 4096 * 36);
    return physics::readColliders(data.data(), data.size());
}
} // namespace group_source_detail
// All resources are owned and remain stable for the borrowed owner lifetime.
struct GroupSource {
    std::uint64_t id;
    MotionAsset asset;
    physics::ColliderAsset colliders;
    RecoveryClip recovery;
    SupportAsset samples;
    motion::ConfirmedImpact owner;
    GroupSource(const std::filesystem::path &packs, const WorldFrame &frame, float x, float z, unsigned index)
        : id(71u + index),
          asset(loadMotionFile(packs / (std::string(group_source_detail::species(index)) + ".wgm2"))),
          colliders(group_source_detail::collider(packs, asset.species)),
          recovery(loadRecovery(asset, packs)),
          samples(loadSupportFile(packs / (asset.species + ".recovery.wgs1"))),
          owner(asset, colliders, recovery, samples) {
        if (asset.species != group_source_detail::species(index))
            throw std::runtime_error("Mismatched species in group");
        const double ground = frame.heightAt(x, z);
        if (!std::isfinite(ground))
            throw std::runtime_error("Missing group source terrain");
        auto launch = std::make_unique<RecoveryLaunch>(recoveryLaunch(asset, packs, frame, x, z, 1));
        const physics::Hit hit{
            10.1, {double(x) + .38, ground + .5, double(z) + .24}, {.9682458366, -.25, 0}, ground, 2.};
        if (!owner.start(id, launch->standing(), hit, 1., 10.1))
            throw std::runtime_error("Group impact start failed");
    }
    GroupSource(const GroupSource &) = delete;
    GroupSource &operator=(const GroupSource &) = delete;
    GroupSource(GroupSource &&) = delete;
    GroupSource &operator=(GroupSource &&) = delete;
};
} // namespace wild::animation
