#pragma once
#include "observed-impact-drive.h"
#include "animal-motion.h"
#include "exit-blend.h"
#include "live-animal.h"
#include "../animation/motion-file.h"
#include "../animation/recovery.h"
#include "../physics/collider-asset.h"
#include "../world-frame.h"
#include <array>
#include <cmath>
#include <filesystem>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::motion {
// Immutable species resources can be shared by independent actor workspaces.
struct ImpactAssets {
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
    ImpactAssets(const std::filesystem::path &packs, std::shared_ptr<const AnimalMotion> source)
        : motion(std::move(source)), colliders(loadCollider(packs, checked(motion).asset.species)),
          clip(loadClip(packs, checked(motion).asset)),
          recovery(animation::loadSupportFile(packs / (checked(motion).asset.species + ".recovery.wgs1"))) {
        const auto &name = motion->asset.species;
        if (colliders.species != name || clip.species != name || recovery.species != name)
            throw std::invalid_argument("Impact asset species mismatch");
    }
};
// One stable workspace per actor. Assets outlive all borrowed solver state.
class ImpactPlayer {
    static std::shared_ptr<const ImpactAssets> checkedAssets(std::shared_ptr<const ImpactAssets> assets) {
        if (!assets || !assets->motion)
            throw std::invalid_argument("Missing impact assets");
        return assets;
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
    std::shared_ptr<const ImpactAssets> assets_;
    AnimalSampler sampler_;
    ConfirmedImpact owner_;
    std::array<ImpactSlot, 1> slots_;
    ImpactSession session_;
    ObservedImpactDrive drive_;
    ExitBlend exit_;
    std::vector<JointMatrix> scratch_;
    bool valid_ = false;

  public:
    const auto &sharedAssets() const noexcept { return assets_; }
    explicit ImpactPlayer(std::shared_ptr<const ImpactAssets> assets)
        : assets_(checkedAssets(std::move(assets))),
          sampler_(assets_->motion->asset, assets_->motion->support),
          owner_(assets_->motion->asset, assets_->colliders, assets_->clip, assets_->recovery),
          slots_{{{assets_->motion->asset.species, &owner_}}}, session_(slots_.data(), slots_.size()),
          drive_(session_, sampler_), exit_(assets_->motion->asset),
          scratch_(assets_->motion->asset.rig.jointCount()) {
        if (scratch_.empty())
            throw std::invalid_argument("ImpactPlayer empty rig");
    }
    ImpactPlayer(const ImpactPlayer &) = delete;
    ImpactPlayer &operator=(const ImpactPlayer &) = delete;
    ImpactPlayer(ImpactPlayer &&) = delete;
    ImpactPlayer &operator=(ImpactPlayer &&) = delete;
    // Capture before the authority's release event invalidates the owner.
    bool beginExit(std::uint64_t id, double elapsed) noexcept {
        if (!id || !std::isfinite(elapsed) || elapsed < 0 || !ready() || !recovering())
            return false;
        const auto row = drive_.palette();
        const auto pose = owner_.sequence().recoveryPose();
        if (row.id != id || !pose.bones || !pose.count)
            return false;
        return exit_.start(id, pose, elapsed, .3);
    }
    // Samples the current ordinary pose even on repeated presentation times.
    // The returned palette is borrowed until the next sample or destruction.
    ActorPalette exitSample(const WorldActor &row, double elapsed, const WorldFrame &frame) noexcept {
        if (!row.sampleId || row.model != assets_->motion->asset.species || !row.bones.empty() ||
            row.motionId || !std::isfinite(elapsed) || elapsed < exit_.elapsed())
            return {};
        const auto prior = exit_.actorPalette();
        if (!prior.id || prior.id != row.sampleId)
            return {};
        if (exit_.complete())
            return elapsed == exit_.elapsed() ? prior : ActorPalette{};
        if (!sampler_.sampleAction(row.sampleId, actionName(row.clip), row.time, row.x, row.z, row.yaw,
                                   surface, const_cast<WorldFrame *>(&frame)))
            return {};
        const auto target = sampler_.launchPose();
        if (!target.bones || !exit_.sample(row.sampleId, target, elapsed))
            return {};
        return exit_.actorPalette();
    }
    bool exitComplete() const noexcept { return exit_.complete(); }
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
