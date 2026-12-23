#pragma once
#include "../../physics/body-launch.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
namespace wild::physics {
inline void checkLaunch(const BodyFrame &frame, const Links &links, const LinkSpecs &specs,
                        const nlohmann::json &ref, const std::size_t &newCalls) {
    const LaunchInput input{{.6, .2, -.8}, {-1.4, .5, .4}, 1.3, 2.25, 1.15, .7};
    Launch data{};
    const auto before = newCalls;
    if (!prepareLaunch(frame, links, specs, input, data))
        throw std::runtime_error("Rejected launch");
    if (before != newCalls)
        throw std::runtime_error("Launch allocated");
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
}
} // namespace wild::physics
