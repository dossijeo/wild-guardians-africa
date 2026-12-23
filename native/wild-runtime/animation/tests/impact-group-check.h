#pragma once
#include "../motion-asset.h"
#include "../recovery.h"
#include "../support.h"
#include "../../motion/impact-group.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <memory>
#include <limits>
#include <stdexcept>

namespace wild::animation {
inline void checkImpactGroup(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                             const RecoveryClip &recovery, const SupportAsset &samples,
                             const motion::PoseView &pose, const physics::Hit &hit,
                             physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto surface = [](void *ctx, double x, double z) -> double {
        physics::GroundPlane p{};
        if (!physics::terrainPlane(*static_cast<physics::TerrainView *>(ctx), x, z, p) || !(p.normal[1] > 0))
            return std::numeric_limits<double>::quiet_NaN();
        return (p.height - p.normal[0] * x - p.normal[2] * z) / p.normal[1];
    };
    std::array<std::unique_ptr<motion::ConfirmedImpact>, 4> owners, controls;
    for (std::size_t i = 0; i < 4; ++i) {
        owners[i] = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
        controls[i] = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
        require(owners[i]->start(i + 1, pose, hit, 0, hit.at) &&
                    controls[i]->start(i + 1, pose, hit, 0, hit.at),
                "Impact group fixture start failed");
    }
    auto duplicate = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    require(duplicate->start(1, pose, hit, 0, hit.at), "Duplicate fixture start failed");
    motion::ImpactGroup group;
    const auto mark = allocation_test::calls;
    require(group.ready() && group.size() == 0, "Empty group unavailable");
    require(group.attach(*owners[0]) && !group.attach(*owners[0]) && !group.attach(*duplicate),
            "Duplicate allowed below capacity");
    for (int i = 1; i < 3; ++i)
        require(group.attach(*owners[i]), "Impact attach failed");
    require(group.size() == 3 && group.at(0) == owners[0].get() && group.at(1) == owners[1].get() &&
                group.at(2) == owners[2].get() && !group.at(3),
            "Impact ordering");
    require(!group.attach(*owners[0]) && !group.attach(*duplicate) && !group.attach(*owners[3]),
            "Duplicate or capacity accepted");
    const double end = hit.at + .1;
    for (int i = 0; i < 3; ++i)
        require(controls[i]->update(end, 64, terrain, surface, &terrain), "Control update failed");
    std::array<bool, 3> progressed{};
    std::array<std::uint64_t, 3> before{};
    for (unsigned attempt = 0; attempt < 128; ++attempt) {
        for (int i = 0; i < 3; ++i)
            before[i] = owners[i]->sequence().ticks();
        require(group.update(end, 1, terrain, surface, &terrain), "Budget update failed");
        unsigned total = 0;
        for (int i = 0; i < 3; ++i) {
            const auto now = owners[i]->sequence().ticks();
            require(now >= before[i] && now - before[i] <= 1, "Invalid per-owner budget");
            total += static_cast<unsigned>(now - before[i]);
            if (now > before[i])
                progressed[i] = true;
        }
        require(total == 1, "Incorrect global budget");
        require(owners[attempt % 3]->sequence().ticks() == before[attempt % 3] + 1, "Unequal turns");
        if (group.ready())
            break;
    }
    require(group.ready() && progressed[0] && progressed[1] && progressed[2], "Round robin debt stalled");
    for (int i = 0; i < 3; ++i) {
        const auto &a = owners[i]->sequence(), &b = controls[i]->sequence();
        require(a.ticks() == b.ticks() && a.pending() == 0 && a.phase() == b.phase(),
                "Drain differs from control");
        const auto ap = a.actorPalette(), bp = b.actorPalette();
        require(ap.data && bp.data && ap.count == bp.count && ap.origin == bp.origin,
                "Drain palette missing");
        for (std::size_t j = 0; j < ap.count; ++j)
            for (int k = 0; k < 16; ++k)
                require(ap.data[j].v[k] == bp.data[j].v[k], "Drain palette differs");
    }
    for (int i = 0; i < 3; ++i)
        before[i] = owners[i]->sequence().ticks();
    require(group.update(end, 1, terrain, surface, &terrain), "Paused update failed");
    for (int i = 0; i < 3; ++i)
        require(before[i] == owners[i]->sequence().ticks(), "Pause advanced owner");
    require(group.detach(2) && group.size() == 2 && owners[1]->active() && !group.detach(2), "Detach failed");
    require(group.attach(*owners[3]) && group.size() == 3 && group.at(2) == owners[3].get(),
            "Replacement failed");
    require(!group.ready() && !group.update(hit.at, 1, terrain, surface, &terrain), "Mixed simulation times");
    require(owners[0]->active() && owners[2]->active() && group.update(end, 6, terrain, surface, &terrain) &&
                group.ready(),
            "Replacement clock not aligned");
    owners[0]->release();
    const auto b = owners[2]->sequence().ticks(), c = owners[3]->sequence().ticks();
    require(!group.ready() && !group.update(end + .01, 1, terrain, surface, &terrain),
            "Invalid owner accepted");
    require(owners[2]->sequence().ticks() == b && owners[3]->sequence().ticks() == c,
            "Invalid owner changed others");
    require(group.detach(1) && group.size() == 2, "Invalid owner detach failed");
    require(allocation_test::calls == mark, "Impact group allocated after construction");
}
} // namespace wild::animation
