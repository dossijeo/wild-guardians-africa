#pragma once
#include "animal-motion.h"
#include "../animation/recovery.h"
#include "../physics/collider-asset.h"
#include <memory>

namespace wild::motion {
// Immutable species resources can be shared by independent actor workspaces.
struct ImpactAssets {
    struct Bytes { const std::uint8_t *data; std::size_t size; };
    const std::shared_ptr<const AnimalMotion> motion;
    const physics::ColliderAsset colliders;
    const animation::RecoveryClip clip;
    const animation::SupportAsset recovery;

  private:
    static const AnimalMotion &checked(const std::shared_ptr<const AnimalMotion> &value) {
        if (!value || value->asset.species.empty() || value->support.species != value->asset.species)
            throw std::invalid_argument("Missing or inconsistent animal motion");
        return *value;
    }
    static physics::ColliderAsset loadCollider(const std::filesystem::path &dir, const std::string &name) {
        const auto bytes =
            animation::motion_file_detail::readBounded(dir / (name + ".wgc1"), 72 + 32 + 4096 * 36);
        return physics::readColliders(bytes.data(), bytes.size());
    }
    static animation::RecoveryClip loadClip(const std::filesystem::path &dir,
                                            const animation::MotionAsset &asset) {
        const auto manifest = animation::motion_file_detail::readBounded(dir / "recovery.json", 1u << 20);
        const auto bytes = animation::motion_file_detail::readBounded(dir / "recovery.bin", 8u << 20);
        return animation::readRecovery(std::string(manifest.begin(), manifest.end()), bytes.data(),
                                       bytes.size(), asset.species, asset.boneNames);
    }

  public:
    ImpactAssets(std::shared_ptr<const AnimalMotion> source, Bytes collider, Bytes support, Bytes manifest,
                 Bytes clips)
        : motion(std::move(source)), colliders(physics::readColliders(collider.data, collider.size)),
          clip(animation::readRecovery(std::string(reinterpret_cast<const char *>(manifest.data), manifest.size),
                                       clips.data, clips.size, checked(motion).asset.species, checked(motion).asset.boneNames)),
          recovery(AnimalMotion::supportFromMemory(support.data, support.size)) {
        const auto &name = motion->asset.species;
        if (colliders.species != name || clip.species != name || recovery.species != name)
            throw std::invalid_argument("Impact asset species mismatch");
    }
    ImpactAssets(const std::filesystem::path &packs, std::shared_ptr<const AnimalMotion> source)
        : motion(std::move(source)), colliders(loadCollider(packs, checked(motion).asset.species)),
          clip(loadClip(packs, checked(motion).asset)),
          recovery(animation::loadSupportFile(packs / (checked(motion).asset.species + ".recovery.wgs1"))) {
        const auto &name = motion->asset.species;
        if (colliders.species != name || clip.species != name || recovery.species != name)
            throw std::invalid_argument("Impact asset species mismatch");
    }
};
} // namespace wild::motion
