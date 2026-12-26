#pragma once
#include "world-frame.h"
#include <json.hpp>
#include <cmath>
#include <limits>
#include <algorithm>
#include <vector>

// The worker publishes rows [kind,x,z,radius,age,duration]. Invalid input
// leaves out unchanged; missing terrain and elapsed effects are omitted.
template <class Height>
bool readDefenseEffects(const nlohmann::json &effects, Height heightAt, std::vector<WorldEffect> &out) {
    if (!effects.is_array())
        return false;
    // Validate before touching the destination or sampling terrain.
    for (const auto &row : effects) {
        if (!row.is_array() || row.size() != 6 || !row[0].is_string())
            return false;
        const auto &kind = row[0].get_ref<const std::string &>();
        if (kind != "shield" && kind != "growth" && kind != "multiply" && kind != "attack" &&
            kind != "blessing")
            return false;
        float values[5];
        for (int i = 0; i < 5; ++i) {
            if (!row[i + 1].is_number())
                return false;
            const double n = row[i + 1].get<double>();
            if (!std::isfinite(n) || std::abs(n) > double(std::numeric_limits<float>::max()))
                return false;
            values[i] = static_cast<float>(n);
            if (!std::isfinite(values[i]))
                return false;
        }
        if (values[2] <= 0 || values[2] > 100 || values[3] < 0 || values[4] <= 0)
            return false;
    }
    // Same visible limit as WorldRenderer. Keep the allocation across updates.
    constexpr size_t limit = 128;
    out.reserve(std::min(limit, effects.size()));
    out.clear();
    for (const auto &row : effects) {
        const float age = row[4].get<float>(), duration = row[5].get<float>();
        if (age >= duration)
            continue;
        const float x = row[1].get<float>(), z = row[2].get<float>(), y = heightAt(x, z);
        if (!std::isfinite(y))
            continue;
        out.push_back({row[0].get_ref<const std::string &>(), x, y, z, row[3].get<float>(), age, duration});
        if (out.size() == limit)
            break;
    }
    return true;
}
