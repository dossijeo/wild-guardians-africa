#pragma once
#include "observed-impact-drive.h"
#include "../animation/motion-file.h"
#include "../animation/recovery.h"
#include "../physics/collider-asset.h"
#include "../world-frame.h"
#include <array>
#include <cmath>
#include <filesystem>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::motion {
// Single-owner workspace. Construct off the render thread; calls borrow the
// supplied frame only for their duration. Palette expires at the next call.
class ImpactPlayer {
    static physics::ColliderAsset readCollidersFile(const std::filesystem::path &dir,
                                                    const std::string &name) {
        const auto bytes =
            animation::motion_file_detail::readBounded(dir / (name + ".wgc1"), 72 + 32 + 4096 * 36);
        return physics::readColliders(bytes.data(), bytes.size());
    }
    static animation::RecoveryClip readClip(const std::filesystem::path &dir,
                                            const animation::MotionAsset &asset) {
        const auto manifest = animation::motion_file_detail::readBounded(dir / "recovery.json", 1u << 20);
        const auto bytes = animation::motion_file_detail::readBounded(dir / "recovery.bin", 8u << 20);
        return animation::readRecovery(std::string(manifest.begin(), manifest.end()), bytes.data(),
                                       bytes.size(), asset.species, asset.boneNames);
    }
    static double surface(void *context, double x, double z) noexcept {
        if (!std::isfinite(x) || !std::isfinite(z) || std::abs(x) > std::numeric_limits<float>::max() ||
            std::abs(z) > std::numeric_limits<float>::max())
            return std::numeric_limits<double>::quiet_NaN();
        return static_cast<const WorldFrame *>(context)->heightAt(static_cast<float>(x),
                                                                  static_cast<float>(z));
    }
    static bool tiles(const WorldFrame &frame, std::array<physics::TerrainTile, 256> &out,
                      physics::TerrainView &view) noexcept {
        if (frame.chunks.empty() || frame.chunks.size() > out.size())
            return false;
        for (std::size_t i = 0; i < frame.chunks.size(); ++i) {
            const auto &c = frame.chunks[i];
            if (c.heights.size() != 49u * 49u)
                return false;
            out[i] = {c.cx, c.cz, c.heights.data(), c.heights.size()};
        }
        view = {out.data(), frame.chunks.size()};
        return true;
    }
    animation::MotionAsset asset_;
    physics::ColliderAsset colliders_;
    animation::RecoveryClip clip_;
    animation::SupportAsset recovery_, support_;
    AnimalSampler sampler_;
    ConfirmedImpact owner_;
    std::array<ImpactSlot, 1> slots_;
    ImpactSession session_;
    ObservedImpactDrive drive_;
    std::vector<JointMatrix> scratch_;
    bool valid_ = false;

  public:
    ImpactPlayer(const std::filesystem::path &packs, const std::string &species)
        : asset_(animation::loadMotionFile(packs / (species + ".wgm2"))),
          colliders_(readCollidersFile(packs, species)), clip_(readClip(packs, asset_)),
          recovery_(animation::loadSupportFile(packs / (species + ".recovery.wgs1"))),
          support_(animation::loadSupportFile(packs / (species + ".wgs1"))), sampler_(asset_, support_),
          owner_(asset_, colliders_, clip_, recovery_), slots_{{{asset_.species, &owner_}}},
          session_(slots_.data(), slots_.size()), drive_(session_, sampler_),
          scratch_(asset_.rig.jointCount()) {
        if (species.empty() || asset_.species != species || colliders_.species != species ||
            recovery_.species != species || support_.species != species || scratch_.empty())
            throw std::invalid_argument("ImpactPlayer asset mismatch");
    }
    ImpactPlayer(const ImpactPlayer &) = delete;
    ImpactPlayer &operator=(const ImpactPlayer &) = delete;
    ImpactPlayer(ImpactPlayer &&) = delete;
    ImpactPlayer &operator=(ImpactPlayer &&) = delete;
    bool observe(OwnerEvent event, const ImpactTracker &tracker, std::uint64_t id, double elapsed,
                 unsigned budget, const WorldFrame &frame) noexcept {
        valid_ = false;
        std::array<physics::TerrainTile, 256> storage{};
        physics::TerrainView view{};
        if (event != OwnerEvent::released && !tiles(frame, storage, view))
            return false;
        const bool ok = drive_.observe(event, tracker, id, elapsed, budget, view, surface,
                                       const_cast<WorldFrame *>(&frame));
        valid_ = ok && drive_.palette().data;
        return ok;
    }
    bool drain(double elapsed, unsigned budget, const WorldFrame &frame) noexcept {
        std::array<physics::TerrainTile, 256> storage{};
        physics::TerrainView view{};
        valid_ = false;
        const bool ok = tiles(frame, storage, view) &&
                        drive_.drain(elapsed, budget, view, surface, const_cast<WorldFrame *>(&frame));
        valid_ = ok && drive_.palette().data;
        return ok;
    }
    ActorPalette palette(const WorldFrame &frame) noexcept {
        if (!valid_ || !drive_.palette().data || !owner_.active())
            return {};
        return owner_.sequence().project(surface, const_cast<WorldFrame *>(&frame), scratch_.data(),
                                         scratch_.size());
    }
    bool ready() const noexcept { return valid_ && drive_.palette().data != nullptr; }
    bool recovering() const noexcept {
        if (!owner_.active())
            return false;
        const auto p = owner_.sequence().phase();
        return p == ImpactPhase::rising || p == ImpactPhase::generic || p == ImpactPhase::complete;
    }
};
} // namespace wild::motion
