#pragma once
#include <array>
namespace wild::physics {
struct ImpactProfile {
    double mass, reaction;
};
struct Hit {
    double at;
    std::array<double, 3> point, direction;
    double ground, intensity;
};
struct Response {
    double pitch, roll, yaw, blend;
};
enum class ImpactResult { Invalid, Inactive, Active };
ImpactResult impactResponse(const Hit &, const ImpactProfile &, double elapsed, double x, double z,
                            double heading, double radius, Response &out) noexcept;
} // namespace wild::physics
