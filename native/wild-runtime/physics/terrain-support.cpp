#include "terrain-detail.h"
#include "terrain-hull.h"
#include <cmath>
#include <limits>

namespace wild::physics {
namespace {
bool supportImpl(TerrainView terrain, const RigidBody &body, const PartSetup &part,
                 const CollisionVolume &volume, const terrain_detail::TerrainHull *hull, GroundPlane &plane,
                 Point &support, double &verticalGap) noexcept {
    Quaternion q = body.pose.orientation;
    if (!impact_rotation_detail::normalize(q))
        return false;
    for (double v : body.pose.center)
        if (!std::isfinite(v))
            return false;
    double best = std::numeric_limits<double>::infinity();
    Point chosen{};
    terrain_detail::Sampler sampler(terrain);
    auto consider = [&](const Point &p) -> bool {
        double height, dx, dz;
        if (!sampler.sample(p[0], p[2], height, dx, dz))
            return false;
        const double gap = p[1] - height;
        if (!std::isfinite(gap))
            return false;
        if (gap < best) {
            best = gap;
            chosen = p;
        }
        return true;
    };
    auto world = [&](const Point &local) -> Point {
        Point p = rotateVector(q, local);
        for (int k = 0; k < 3; k++)
            p[k] += body.pose.center[k];
        return p;
    };
    if (volume.samples) {
        if (volume.samples < 8)
            return false;
        if (hull) {
            if (!hull->count || hull->count > volume.hull.size())
                return false;
            for (std::size_t i = 0; i < hull->count; ++i) {
                const auto index = static_cast<std::size_t>(hull->indices[i]);
                if (index >= volume.hull.size() || (i && index <= hull->indices[i - 1]) ||
                    !consider(world(volume.hull[index])))
                    return false;
            }
        } else {
            for (const auto &v : volume.hull)
                if (!consider(world(v)))
                    return false;
        }
    } else {
        if (!std::isfinite(part.radius) || part.radius <= 0 || !std::isfinite(part.halfHeight) ||
            part.halfHeight < 0)
            return false;
        for (int sign : {-1, 1}) {
            const Point endpoint = world({0, sign * part.halfHeight, 0});
            GroundPlane base;
            if (!terrainPlane(terrain, endpoint[0], endpoint[2], base))
                return false;
            for (double v : base.normal)
                if (!std::isfinite(v))
                    return false;
            const double n = std::hypot(base.normal[0], base.normal[1], base.normal[2]);
            if (!(n > 0) || !std::isfinite(n))
                return false;
            Point p{};
            for (int k = 0; k < 3; k++)
                p[k] = endpoint[k] - part.radius * base.normal[k] / n;
            if (!consider(p))
                return false;
        }
    }
    if (!std::isfinite(best))
        return false;
    // Only the deepest point needs a unit normal and a full contact plane.
    if (!terrainPlane(terrain, chosen[0], chosen[2], plane))
        return false;
    support = chosen;
    verticalGap = best;
    return true;
}
} // namespace
bool terrainSupport(TerrainView terrain, const RigidBody &body, const PartSetup &part,
                    const CollisionVolume &volume, GroundPlane &plane, Point &support,
                    double &verticalGap) noexcept {
    return supportImpl(terrain, body, part, volume, nullptr, plane, support, verticalGap);
}
bool terrainSupportDistinct(TerrainView terrain, const RigidBody &body, const PartSetup &part,
                            const CollisionVolume &volume, const terrain_detail::TerrainHull &hull,
                            GroundPlane &plane, Point &support, double &verticalGap) noexcept {
    return supportImpl(terrain, body, part, volume, &hull, plane, support, verticalGap);
}
} // namespace wild::physics
