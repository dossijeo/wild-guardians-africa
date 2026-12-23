#pragma once
#include "../../physics/impact-rotation.h"
#include "impact-data.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
#include <string>

namespace wild::physics {
inline void checkImpact(const std::string &species, const nlohmann::json &cases,
                        const std::size_t &allocations) {
    const auto profile = impactProfile(species);
    if (cases.size() != 30 || profile.mass <= 0)
        throw std::runtime_error("Incomplete impact samples");
    double worst = 0;
    auto compare = [&](double value, double expected) {
        const auto error = std::abs(value - expected);
        if (!std::isfinite(error))
            throw std::runtime_error("Nonfinite impact");
        worst = std::max(worst, error);
    };
    auto transform = [](const nlohmann::json &q) {
        motion::Transform t;
        const auto values = q.get<Quaternion>();
        std::copy(values.begin(), values.end(), t.v.begin() + 3);
        return t;
    };
    auto rotation = [&](const motion::Transform &t, const nlohmann::json &ref) {
        auto q = ref.get<Quaternion>();
        double dot = 0;
        for (int i = 0; i < 4; i++)
            dot += t.v[3 + i] * q[i];
        for (int i = 0; i < 4; i++)
            compare(t.v[3 + i], dot < 0 ? -q[i] : q[i]);
    };
    for (const auto &row : cases) {
        auto num = [&](const char *key) { return row.at(key).get<double>(); };
        const Hit hit{num("at"), row.at("point").get<std::array<double, 3>>(),
                      row.at("direction").get<std::array<double, 3>>(), num("ground"), num("intensity")};
        auto joint = transform(row.at("base")), passive = joint, model = transform(row.at("root"));
        const auto captured = row.at("captured").get<Quaternion>();
        Response response{};
        const double elapsed = num("elapsed"), x = num("x"), z = num("z"), heading = num("heading"),
                     radius = num("radius");
        const auto start = allocations;
        if (impactResponse(hit, profile, elapsed, x, z, heading, radius, response) != ImpactResult::Active ||
            !blendImpact(joint, captured, true, response) ||
            !blendImpact(passive, captured, false, response) || !rotateImpactModel(model, response) ||
            start != allocations)
            throw std::runtime_error("Native impact failed or allocated");
        const auto &expected = row.at("response");
        compare(response.pitch, expected.at("pitch").get<double>());
        compare(response.roll, expected.at("roll").get<double>());
        compare(response.yaw, expected.at("yaw").get<double>());
        rotation(joint, row.at("joint"));
        rotation(passive, row.at("passive"));
        rotation(model, row.at("model"));
    }
    std::cout << species << " impact=" << cases.size() << " impactNewCalls=0 maxImpactError=" << worst
              << '\n';
    if (worst > 1e-10)
        throw std::runtime_error("Impact differs from reference");
}
} // namespace wild::physics
