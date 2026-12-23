#pragma once
#include "../../physics/collider-shape.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::physics {
inline void checkColliders(const std::string &name, const nlohmann::json &groups,
                           const std::size_t &newCalls) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(groups.is_array() && groups.size() == 14, "Collider group count");
    double worst = 0;
    auto compare = [&](double v, double want) {
        const double delta = std::abs(v - want);
        require(delta <= 1e-8, "Collider geometry mismatch");
        worst = std::max(worst, delta);
    };
    std::size_t fitted = 0, points = 0, peak = 0;
    for (const auto &row : groups) {
        const auto &xyz = row.at("xyz"), &ref = row.at("fit");
        require(xyz.is_array() && xyz.size() % 3 == 0, "Collider points");
        const auto count = xyz.size() / 3;
        std::vector<Point> local(count);
        for (std::size_t i = 0; i < count; ++i)
            for (int c = 0; c < 3; c++)
                local[i][c] = xyz.at(i * 3 + c).get<double>();
        points += count;
        peak = std::max(peak, count);
        std::vector<double> scratch(count);
        ColliderShape shape{};
        const auto before = newCalls;
        require(fitCollider(local.data(), count, scratch.data(), scratch.size(), shape),
                "Collider fit failed");
        require(before == newCalls, "Allocation during collider fit");
        if (ref.is_null()) {
            require(count < 8 && !shape.samples, "Missing expected fallback");
            continue;
        }
        ++fitted;
        require(shape.samples == count && count >= 8, "Unexpected collider sample count");
        compare(shape.radius, ref.at("radius").get<double>());
        compare(shape.halfHeight, ref.at("halfHeight").get<double>());
        for (int k = 0; k < 3; ++k)
            compare(shape.offset[k], ref.at("offset").at(k).get<double>());
        const auto &hull = ref.at("hull");
        require(hull.size() == 3 * shape.hull.size(), "Hull size");
        for (std::size_t i = 0; i < shape.hull.size(); i++) {
            require(shape.hull[i] < count, "Hull point outside group");
            for (int k = 0; k < 3; ++k)
                compare(local[shape.hull[i]][k], hull.at(3 * i + k).get<double>());
        }
    }
    require(fitted > 0, "No collider fits");
    std::cout << name << " fitted=" << fitted << " points=" << points
              << " peakScratchBytes=" << peak * sizeof(double) << " maxFitError=" << worst
              << " fitNewCalls=0\n";
}
} // namespace wild::physics
