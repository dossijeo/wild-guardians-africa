#include "terrain-detail.h"
namespace wild::physics {
bool terrainPlane(TerrainView view, double x, double z, GroundPlane &out) noexcept {
    double h, dx, dz;
    if (!terrain_detail::Sampler(view).sample(x, z, h, dx, dz))
        return false;
    // Differences of finite float samples fit in double even when squared.
    const double inv = 1 / std::sqrt(dx * dx + dz * dz + 1);
    GroundPlane face{};
    face.normal = {-dx * inv, inv, -dz * inv};
    face.height = face.normal[0] * x + face.normal[1] * h + face.normal[2] * z;
    if (!std::isfinite(face.height) || !(inv > 0))
        return false;
    out = face;
    return true;
}
} // namespace wild::physics
