#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace wild::spatial {
// Ambient motion has its own stream. Sampling it cannot change world events.
inline double idleCycleRandom(std::uint32_t &rng) {
    rng^=rng<<13; rng^=rng>>17; rng^=rng<<5;
    return double(rng)/4294967296.;
}
inline int watchCycles(std::uint32_t &rng) { return 1+int(idleCycleRandom(rng)*2); }
inline int restCycles(std::uint32_t &rng) { return 2+int(idleCycleRandom(rng)*3); }
inline bool wantsStroll(std::uint32_t &rng) { return idleCycleRandom(rng)<1./3.; }
struct StrollPoint { double x,z; };
inline StrollPoint strollPoint(std::uint32_t &rng,double x,double z,double limit) {
    const double angle=idleCycleRandom(rng)*(std::acos(-1.)*2);
    const double radius=std::min(2.,limit)+idleCycleRandom(rng)*std::max(0.,limit-2.);
    return {x+std::sin(angle)*radius,z+std::cos(angle)*radius};
}
} // namespace wild::spatial
