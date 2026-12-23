#pragma once
#include "mass-reference.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
namespace wild::physics {
inline FittedLaunch checkLaunch(const BodyFrame &frame, const Links &links, const LinkSpecs &specs,
                                const nlohmann::json &ref, const std::size_t &newCalls,
                                const CollisionVolumes *volumes = nullptr) {
    const LaunchInput input{{.6, .2, -.8}, {-1.4, .5, .4}, 1.3, 2.25, 1.15, .7};
    FittedLaunch fitted{};
    auto &data = fitted.launch;
    const auto before = newCalls;
    if (volumes ? !prepareFittedLaunch(frame, links, specs, input, *volumes, fitted)
                : !prepareLaunch(frame, links, specs, input, data))
        throw std::runtime_error("Rejected launch");
    if (before != newCalls)
        throw std::runtime_error("Launch allocated");
    if (volumes)
        checkMass(fitted, ref, newCalls);
    const auto &parts = ref.at("parts"), &hinges = ref.at("hinges");
    if (parts.size() != data.parts.size() || hinges.size() != data.hinges.size())
        throw std::runtime_error("Incomplete reference");
    double worst = 0;
    auto compare = [&](double v, double want, const char *label) {
        double diff = std::abs(v - want);
        if (!(diff <= 1e-8)) {
            std::cerr << label << " got " << v << " expected " << want << '\n';
            throw std::runtime_error("Launch mismatch");
        }
        worst = std::max(worst, diff);
    };
    auto compareArray = [&](const auto &v, const nlohmann::json &row, const char *label) {
        const auto &a = row.at(label);
        if (a.size() != v.size())
            throw std::runtime_error("Invalid vector length");
        double dot = 0;
        if (v.size() == 4)
            for (std::size_t k = 0; k < v.size(); ++k)
                dot += v[k] * a.at(k).get<double>();
        for (std::size_t k = 0; k < v.size(); ++k)
            compare(v[k], (dot < 0 ? -1 : 1) * a.at(k).get<double>(), label);
    };
    for (std::size_t i = 0; i < parts.size(); ++i) {
        const auto &p = data.parts[i];
        const auto &row = parts.at(i);
        compareArray(p.body.center, row, "center");
        compareArray(p.body.orientation, row, "orientation");
        compare(p.radius, row.at("radius").get<double>(), "radius");
        if (volumes && !row.at("hull").is_null()) {
            const auto &hull = row.at("hull");
            const auto &v = fitted.volumes[i];
            if (v.samples < 8 || v.samples != (*volumes)[i].samples || hull.size() != v.hull.size() * 3)
                throw std::runtime_error("Missing fitted hull");
            compare(p.halfHeight, (*volumes)[i].halfHeight, "fallback height");
            for (int k = 0; k < 3; ++k)
                compare(v.offset[k], (*volumes)[i].offset[k], "fallback offset");
            const auto &q = p.body.orientation;
            const Point y{2 * (q[0] * q[1] + q[2] * q[3]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]),
                          2 * (q[1] * q[2] - q[0] * q[3])};
            double lowest = std::numeric_limits<double>::infinity();
            for (std::size_t j = 0; j < v.hull.size(); j++) {
                double h = p.body.center[1];
                for (int k = 0; k < 3; ++k) {
                    compare(static_cast<float>(v.hull[j][k]), hull.at(3 * j + k).get<double>(),
                            "hull float32");
                    h += y[k] * v.hull[j][k];
                }
                lowest = std::min(lowest, h);
            }
            Point contact{};
            const auto mark = newCalls;
            if (!supportPoint(p, v, {0, -1, 0}, contact) || mark != newCalls)
                throw std::runtime_error("Ground support failed or allocated");
            compare(contact[1], lowest, "ground support");
        } else
            compare(p.halfHeight, row.at("halfHeight").get<double>(), "halfHeight");
        compare(p.mass, row.at("mass").get<double>(), "mass");
        compare(p.angularDamping, row.at("angularDamping").get<double>(), "angularDamping");
    }
    for (std::size_t i = 0; i < hinges.size(); ++i) {
        const auto &h = data.hinges[i];
        const auto &row = hinges.at(i);
        compare(h.parent, row.at("parent").get<int>(), "parent");
        compareArray(h.a1, row, "a1");
        compareArray(h.a2, row, "a2");
        compareArray(h.f1, row, "f1");
        compareArray(h.f2, row, "f2");
        compare(h.low, row.at("low").get<double>(), "low");
        compare(h.high, row.at("high").get<double>(), "high");
    }
    compareArray(data.velocity, ref, "velocity");
    compareArray(data.torque, ref, "torque");
    std::cout << "parts=" << parts.size() << " hinges=" << hinges.size() << " maxLaunchError=" << worst
              << " launchNewCalls=0\n";
    return fitted;
}
} // namespace wild::physics
