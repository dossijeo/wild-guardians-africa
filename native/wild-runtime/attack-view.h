#pragma once
#include <json.hpp>
#include <cmath>

namespace wild::campaign {
// A snapshot of the orbit at selection time, never a proposed position,
// collision result or clip matrix. Replays without a camera remain valid.
inline bool validAttackView(const nlohmann::json &v) {
    if (!v.is_array() || v.size()!=8) return false;
    for (const auto &n:v)
        if (!n.is_number() || !std::isfinite(n.get<double>()) || std::abs(n.get<double>())>1e6)
            return false;
    return v[4]>=-1.51 && v[4]<=1.5 && v[5]>=2 && v[5]<=300 &&
           v[6].is_number_integer() && v[6]>0 && v[6]<=65536 &&
           v[7].is_number_integer() && v[7]>0 && v[7]<=65536;
}
} // namespace wild::campaign
