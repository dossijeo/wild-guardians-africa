#pragma once
#include "impulse-reference.h"
#include "articulation-reference.h"
#include "plane-reference.h"
#include "terrain-reference.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
namespace wild::physics {
inline void checkMass(const FittedLaunch &launch, const nlohmann::json &launchRef,
                      const std::size_t &newCalls) {
    const auto &ref = launchRef.at("masses");
    ImpulseComparison impulses;
    std::array<BodyMass, 14> masses{};
    if (!ref.is_array() || ref.size() != launch.volumes.size())
        throw std::runtime_error("Missing mass references");
    double maxTraceError = 0;
    double maxGeometryCom = 0, maxGeometryRel = 0;
    std::size_t divergent = 0, worstPart = 0;
    double maxCom = 0, maxInertia = 0, maxRelative = 0;
    for (std::size_t i = 0; i < ref.size(); ++i) {
        BodyMass props{};
        const auto mark = newCalls;
        if (!bodyMass(launch.launch.parts[i], launch.volumes[i], props)) {
            std::cerr << "mass failed at body " << i << '\n';
            throw std::runtime_error("Fitted mass rejected");
        }
        if (newCalls != mark)
            throw std::runtime_error("Body mass allocated");
        masses[i] = props;
        impulses.check(launch.launch, i, props, launchRef, newCalls);
        const auto &expected = ref.at(i);
        if (!(std::abs(props.mass - expected.at("mass").get<double>()) <= 1e-5 * props.mass))
            throw std::runtime_error("Body mass mismatch");
        auto difference = [&](const nlohmann::json &target) {
            const auto &center = target.at("center"), &tensor = target.at("inertia");
            if (center.size() != 3 || tensor.size() != 9)
                throw std::runtime_error("Invalid mass reference");
            double com = 0, diff = 0, scale = 0;
            for (int k = 0; k < 3; k++) {
                const double d = props.center[k] - center.at(k).get<double>();
                com += d * d;
            }
            for (int k = 0; k < 9; k++) {
                const double v = tensor.at(k).get<double>(), d = props.inertia[k] - v;
                diff += d * d;
                scale += v * v;
            }
            if (!(scale > 0 && std::isfinite(scale) && std::isfinite(diff) && std::isfinite(com)))
                throw std::runtime_error("Invalid inertia reference");
            return Point{std::sqrt(com), std::sqrt(diff), std::sqrt(diff / scale)};
        };
        // Track the backend's effective principal-frame reconstruction separately
        // from the uniform-solid tensor integrated over its actual triangles.
        const auto [com, diff, rel] = difference(expected);
        // Trace is independent of the principal axes chosen by the backend.
        double trace = 0, expectedTrace = 0;
        for (int k : {0, 4, 8}) {
            trace += props.inertia[k];
            expectedTrace += expected.at("inertia").at(k).get<double>();
        }
        const double traceError = std::abs(trace - expectedTrace) / expectedTrace;
        if (!(expectedTrace > 0 && traceError <= .005 && com <= .00025))
            throw std::runtime_error("Rapier mass distribution mismatch");
        maxTraceError = std::max(maxTraceError, traceError);
        if (com > 1e-5 || rel > 1e-4)
            ++divergent;
        if (!expected.at("geometry").is_null()) {
            const auto e = difference(expected.at("geometry"));
            maxGeometryCom = std::max(maxGeometryCom, e[0]);
            maxGeometryRel = std::max(maxGeometryRel, e[2]);
            if (!(e[0] <= 1e-7 && e[2] <= 1e-6)) {
                std::cerr << "body " << i << " center " << e[0] << " tensor " << e[2] << '\n';
                throw std::runtime_error("Mass disagrees with integration over Rapier geometry");
            }
        } else if (launch.volumes[i].samples || com > 1e-5 || rel > 1e-4)
            throw std::runtime_error("Missing or unexpected capsule properties");
        maxCom = std::max(maxCom, com);
        maxInertia = std::max(maxInertia, diff);
        if (rel > maxRelative)
            worstPart = i;
        maxRelative = std::max(maxRelative, rel);
    }
    checkArticulation(launch, masses, newCalls);
    checkPlane(launch, masses, newCalls);
    checkTerrainDrop(launch, masses, newCalls);
    impulses.report();
    std::cout << "geometryCOM=" << maxGeometryCom << " geometryRel=" << maxGeometryRel
              << " maxTraceError=" << maxTraceError << " rapierOutsideTolerance=" << divergent
              << " worstPart=" << worstPart << " bodies=" << ref.size() << " maxCom=" << maxCom
              << " tensorAbs=" << maxInertia << " tensorRel=" << maxRelative << " massNewCalls=0 ";
}
} // namespace wild::physics
