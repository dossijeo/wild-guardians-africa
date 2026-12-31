#pragma once
#include "world-scene.h"
#include <array>
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace wild::render {
struct IndexSpan {
    std::uint32_t offset, count;
};
struct ActorDetail {
    struct Cut { IndexSpan span; float error; };
    std::array<Cut, 3> cuts{};
    unsigned size = 0;
};
// Shared by both encoders. World-space error is estimated, not a pixel bound
// for arbitrary skeletal deformations. Preserve close shots and all portraits.
struct ActorProjection {
    float depth[4]{}, focal = 0;
    void update(const WorldScene &scene, unsigned height) {
        focal = .5f * height / std::tan(worldHalfFov);
        depth[3] = 0;
        for (unsigned k = 0; k < 3; ++k) {
            depth[k] = scene.viewForward[k];
            depth[3] -= depth[k] * scene.eyeNight[k];
        }
    }
    IndexSpan select(IndexSpan base, const ActorDetail &levels, const float *placement, bool portrait) const {
        if (!levels.size || portrait || !(focal > 0)) return base;
        const float scale = std::abs(placement[3]);
        const float z = depth[3] + placement[0]*depth[0] + placement[1]*depth[1] + placement[2]*depth[2];
        if (!(scale > 0 && z > 0 && std::isfinite(z))) return base;
        const float reach = z / scale - 2.5f;
        if (!(reach > 0 && std::isfinite(reach))) return base;
        // Limit transitions even for near-planar surfaces with tiny quadric costs.
        // Preserve the near range and ramp from half to 1.0 pixels over
        // 20 actor-space metres. The same view always gets the same cut.
        if (reach <= 5.f) return base;
        const float pixels = .5f + 0.025f * std::min(reach - 5.f,20.f);
        const float budget = pixels * reach / focal;
        for (unsigned i = 0; i < levels.size; ++i) {
            constexpr float floor[] = {.006f, .012f, .022f};
            if (budget < floor[i] || budget < levels.cuts[i].error) break;
            base = levels.cuts[i].span;
        }
        return base;
    }
};
} // namespace wild::render
