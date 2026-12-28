#pragma once
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace wild::simtime {
using Tick=std::int64_t;
inline constexpr Tick second=1'000'000;
// Stay inside the range where adjacent timestamps can be represented
// individually by the spatial API and the seconds-based wire format.
inline constexpr Tick limit=Tick{1}<<52;
constexpr double seconds(Tick t) { return double(t)/second; }
inline Tick ticks(double value) {
    if (!(value>=0 && value<=seconds(limit))) throw std::invalid_argument("Invalid simulation time");
    // Multiplying the entire timestamp can round a valid tick onto a
    // half-tick at the upper end of the wire format. Keep the integer
    // seconds separate so ticks(seconds(t)) still returns t there.
    const Tick whole=static_cast<Tick>(value);
    return whole*second+std::llround((value-double(whole))*second);
}
inline Tick plus(Tick now,Tick delta) {
    if (delta<0 || now<0 || now>limit-delta) throw std::overflow_error("Simulation clock overflow");
    return now+delta;
}
inline double after(double now,double delta) {
    return seconds(plus(ticks(now),ticks(delta)));
}
} // namespace wild::simtime
