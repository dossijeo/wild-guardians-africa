#pragma once
#include "impact-assets.h"
#include "impact-cycle.h"
#include "animal-sampler.h"
#include "live-hit.h"
#include "../world-frame.h"
#include <array>
#include <memory>
#include <type_traits>

namespace wild::motion {
// One workspace per confirmed hit. The campaign keeps the navigation
// reservation at the launch point. The joint palette contains the fall
// displacement and the authored exit returns to that same footprint.
class GuardianFall {
    std::shared_ptr<const ImpactAssets> assets_;
    ImpactCycle cycle_;
    std::array<std::array<float, 49 * 49>, 4> heights_;
    std::array<physics::TerrainTile, 4> tiles_{};
    size_t count_ = 0;
    std::int64_t age_ = 0;
    bool valid_ = false;

    template<class Frame>
    bool start(const LiveHit &hit, AnimalSampler &sampler, double heading,
               animation::Surface surface, void *context, const Frame &frame) {
        const auto x = hit.hit.point[0], z = hit.hit.point[2];
        if (std::abs(x) > 1e7 || std::abs(z) > 1e7 ||
            !sampler.sampleAction(hit.id, "Walking", 0., x, z, heading, surface, context) ||
            !cycle_.start(hit.id, sampler.launchPose(), hit.hit, heading)) return false;
        // A 24 m square intersects at most four 48 m terrain tiles.
        auto tile = [](double position) { return int(std::floor(position / 48 + .5)); };
        count_ = 0;
        for (int cz = tile(z - 12); cz <= tile(z + 12); ++cz)
            for (int cx = tile(x - 12); cx <= tile(x + 12); ++cx) {
                auto &samples = heights_[count_];
                tiles_[count_++] = {cx, cz, samples.data(), samples.size()};
                // SDL already owns these grids. Keep a local snapshot across
                // terrain revisions without thousands of surface lookups.
                if constexpr (std::is_same_v<Frame, WorldFrame>) {
                    const auto grid = std::find_if(frame.chunks.begin(), frame.chunks.end(), [&](const auto &t) {
                        return t.cx == cx && t.cz == cz && t.heights.size() == samples.size();
                    });
                    if (grid != frame.chunks.end()) {
                        std::copy_n(grid->heights.data(), samples.size(), samples.data());
                        continue;
                    }
                }
                for (int j = 0; j < 49; ++j)
                    for (int i = 0; i < 49; ++i) {
                        const double y = surface(context, cx * 48 - 24 + i, cz * 48 - 24 + j);
                        samples[j * 49 + i] = float(std::isfinite(y) ? y : hit.hit.ground);
                    }
            }
        age_ = 0;
        return true;
    }

  public:
    const double key;
    template<class Frame>
    GuardianFall(std::shared_ptr<const ImpactAssets> assets, const LiveHit &hit, AnimalSampler &sampler,
                 double heading, animation::Surface surface, void *context, const Frame &frame)
        : assets_(std::move(assets)),
          cycle_(assets_->motion->asset, assets_->colliders, assets_->clip, assets_->recovery),
          key(hit.key) {
        valid_ = start(hit, sampler, heading, surface, context, frame);
    }
    auto contactShift() const noexcept { return cycle_.contactShift(); }
    ActorPalette sample(double seconds, animation::Surface surface, void *context) {
        if (!valid_) return {};
        // The input is simulation time, never frame count or wall time. A
        // restored snapshot starts from the same hit and catches up once.
        const auto now = std::llround(std::clamp(seconds, 0., knockdown::seconds) * 1e6);
        if (now > age_) {
            valid_ = cycle_.advance(std::chrono::microseconds(now - age_), knockdown::ticks,
                                    {tiles_.data(), count_}, surface, context);
            age_ = now;
        }
        return valid_ ? cycle_.actorPalette() : ActorPalette{};
    }
};
} // namespace wild::motion
