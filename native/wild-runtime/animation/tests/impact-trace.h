#pragma once
#include "../motion-asset.h"
#include "impact-delta.h"
#include "../../motion/confirmed-impact.h"
#include "../../motion/live-hit.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <iostream>
#include <map>
#include <memory>
#include <string_view>
#include "../../motion/rise-ground.h"
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
struct ImpactObservation {
    double elapsed;
    std::string phase;
    std::array<double, 3> origin;
    std::vector<float> matrices;
};
struct ImpactTrace {
    double since = 0, releasedAt = 0;
    std::vector<ImpactObservation> rows;
};
inline void checkImpactTrace(const ImpactTrace &trace, const MotionAsset &asset,
                             const physics::ColliderAsset &colliders, const RecoveryClip &recovery,
                             const SupportAsset &samples, const motion::PoseView &pose,
                             const motion::LiveHit &hit, double heading, physics::TerrainView terrain,
                             Surface surface, void *context) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(surface && hit.id && !trace.rows.empty() && std::isfinite(trace.since) && trace.since >= 0 &&
                std::isfinite(trace.releasedAt),
            "Invalid impact trace");
    std::size_t hip = asset.jointNames.size();
    for (std::size_t i = 0; i < asset.jointNames.size(); ++i) {
        std::string_view name = asset.jointNames[i];
        if (name.rfind("mixamorig", 0) == 0) {
            name.remove_prefix(9);
            if (!name.empty() && (name[0] == ':' || name[0] == '_'))
                name.remove_prefix(1);
        }
        if (name == "Hips") {
            require(hip == asset.jointNames.size(), "Duplicate hip joint");
            hip = i;
        }
    }
    require(hip < asset.rig.jointCount() && asset.jointNames.size() == asset.rig.jointCount(),
            "Missing hip joint");
    // Skin = jointWorld * inverseBind. Recover the bind-space joint origin
    // before comparing positions, including each actor's separate translation.
    const auto &ib = asset.rig.joints()[hip].inverseBind;
    motion::Transform pivot{};
    require(motion::shiftRise(pivot, ib, {-ib.v[12], -ib.v[13], -ib.v[14]}), "Singular hip bind");
    for (int k = 0; k < 3; ++k) {
        double residual = ib.v[12 + k];
        for (int j = 0; j < 3; ++j)
            residual += ib.v[4 * j + k] * pivot.v[j];
        require(std::abs(residual) < 1e-8, "Invalid hip pivot");
    }
    auto denseStorage = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    auto sparseStorage = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    auto &dense = *denseStorage;
    auto &sparse = *sparseStorage;
    require(dense.start(hit.id, pose, hit.hit, heading, trace.since) &&
                sparse.start(hit.id, pose, hit.hit, heading, trace.since),
            "Impact launch failed");
    auto update = [&](motion::ConfirmedImpact &impact, double elapsed, unsigned budget) {
        require(impact.update(elapsed, budget, terrain, surface, context), "Impact update failed");
        std::size_t attempts = 0;
        while (impact.sequence().pending()) {
            require(++attempts < 100000, "Impact budget drain stalled");
            require(impact.update(elapsed, budget, terrain, surface, context), "Impact drain failed");
        }
    };
    struct Stats {
        std::size_t count = 0;
        std::size_t mismatches = 0;
        double hip = 0, matrix = 0, first = 0, last = 0, peakAt = 0;
    };
    std::map<std::string, Stats> phases;
    ImpactDeltaReader deltaReader(asset);
    struct DeltaPeak {
        ImpactDelta value{};
        double age = 0;
        std::uint64_t ticks = 0;
        const char *native = "";
        bool set = false;
    };
    std::map<std::string, DeltaPeak> deltaPeaks;
    bool firstDivergence = false;
    double previous = trace.since;
    for (std::size_t i = 0; i < trace.rows.size(); ++i) {
        const auto &row = trace.rows[i];
        require(std::isfinite(row.elapsed) && row.elapsed >= previous && row.elapsed <= trace.releasedAt &&
                    !row.phase.empty() && row.matrices.size() == asset.rig.jointCount() * 16,
                "Invalid legacy observation");
        previous = row.elapsed;
        for (double v : row.origin)
            require(std::isfinite(v), "Invalid legacy origin");
        for (float v : row.matrices)
            require(std::isfinite(v), "Invalid legacy palette");
        update(dense, row.elapsed, 2);
        const auto native = dense.sequence().actorPalette();
        require(native.data && native.id == hit.id && native.count == asset.rig.jointCount(),
                "Native palette unavailable");
        for (double v : native.origin)
            require(std::isfinite(v), "Invalid native origin");
        auto &stats = phases[row.phase];
        using Phase = motion::ImpactPhase;
        const auto phase = dense.sequence().phase();
        const char *nativePhase = phase == Phase::falling                               ? "falling"
                                  : phase == Phase::rolling                             ? "rolling"
                                  : (phase == Phase::rising || phase == Phase::generic) ? "recovering"
                                                                                        : "complete";
        stats.mismatches += row.phase != nativePhase;
        ++stats.count;
        for (std::size_t j = 0; j < native.count; ++j)
            for (std::size_t k = 0; k < 16; ++k) {
                const double value = native.data[j].v[k];
                require(std::isfinite(value), "Invalid native palette");
                const double offset = k >= 12 && k < 15 ? native.origin[k - 12] - row.origin[k - 12] : 0.;
                stats.matrix = std::max(stats.matrix, std::abs(offset + value - row.matrices[j * 16 + k]));
            }
        double d2 = 0;
        for (int k = 0; k < 3; ++k) {
            double d = native.origin[k] + native.data[hip].v[12 + k] -
                       (row.origin[k] + row.matrices[hip * 16 + 12 + k]);
            for (int j = 0; j < 3; ++j)
                d +=
                    pivot.v[j] * (double(native.data[hip].v[4 * j + k]) - row.matrices[16 * hip + 4 * j + k]);
            d2 += d * d;
        }
        require(std::isfinite(d2), "Invalid hip distance");
        stats.last = std::sqrt(d2);
        ImpactDelta delta{};
        require(deltaReader.compare(native, row.origin, row.matrices.data(), row.matrices.size(), delta),
                "Impact delta calculation failed");
        require(std::isfinite(delta.hip) && std::abs(delta.hip - stats.last) <= 1e-8 &&
                    delta.worst < asset.jointNames.size(),
                "Impact delta hip differs from original calculation");
        const char *nativeDetail = phase == Phase::falling    ? "falling"
                                   : phase == Phase::rolling  ? "rolling"
                                   : phase == Phase::rising   ? "rising"
                                   : phase == Phase::generic  ? "generic"
                                   : phase == Phase::complete ? "complete"
                                                              : "other";
        const auto printDelta = [&](const char *kind, const ImpactDelta &value, double age,
                                    std::uint64_t ticks, const char *nativeName) {
            std::cout << "IMPACT_DELTA kind=" << kind << " age=" << age << " ticks=" << ticks
                      << " web=" << row.phase << " native=" << nativeName
                      << " joint=" << asset.jointNames[value.worst] << " hip=" << value.hip
                      << " horizontal=" << value.horizontal << " vertical=" << value.vertical
                      << " maxJoint=" << value.maxJoint << " maxRelative=" << value.maxRelative << '\n';
        };
        if (i < 6)
            printDelta("first", delta, row.elapsed - trace.since, dense.sequence().ticks(), nativeDetail);
        if (!firstDivergence && delta.hip > .01) {
            printDelta("first-over-001", delta, row.elapsed - trace.since, dense.sequence().ticks(),
                       nativeDetail);
            firstDivergence = true;
        }
        auto &peak = deltaPeaks[row.phase];
        if (!peak.set || delta.maxJoint > peak.value.maxJoint)
            peak = {delta, row.elapsed - trace.since, dense.sequence().ticks(), nativeDetail, true};
        if (i == 0) {
            require(dense.sequence().ticks() == 0 && row.phase == "falling" && phase == Phase::falling,
                    "Expected the first observation before the first physics tick");
            require(stats.last < 2e-5 && stats.matrix < 2e-5, "Initial impact pose differs");
        }
        if (stats.count == 1)
            stats.first = stats.last;
        if (stats.last > stats.hip) {
            stats.hip = stats.last;
            stats.peakAt = row.elapsed - trace.since;
        }
        if ((i + 1) % 3 == 0 || i + 1 == trace.rows.size()) {
            update(sparse, row.elapsed, 1);
            const auto other = sparse.sequence().actorPalette();
            require(dense.sequence().ticks() == sparse.sequence().ticks() &&
                        dense.sequence().pending() == sparse.sequence().pending() &&
                        dense.sequence().phase() == sparse.sequence().phase(),
                    "Sparse impact clock differs");
            require(other.data && other.id == native.id && other.count == native.count &&
                        other.origin == native.origin &&
                        std::memcmp(other.data, native.data, native.count * sizeof(motion::JointMatrix)) == 0,
                    "Sparse impact palette differs");
            std::cout << "IMPACT_TRACE web=" << row.phase << " native=" << int(dense.sequence().phase())
                      << " elapsed=" << row.elapsed << " ticks=" << dense.sequence().ticks() << '\n';
        }
    }
    require(trace.releasedAt >= previous, "Invalid observed release time");
    for (const auto &item : deltaPeaks) {
        const auto &peak = item.second;
        std::cout << "IMPACT_DELTA kind=phase-peak age=" << peak.age << " ticks=" << peak.ticks
                  << " web=" << item.first << " native=" << peak.native
                  << " joint=" << asset.jointNames[peak.value.worst] << " hip=" << peak.value.hip
                  << " horizontal=" << peak.value.horizontal << " vertical=" << peak.value.vertical
                  << " maxJoint=" << peak.value.maxJoint << " maxRelative=" << peak.value.maxRelative << '\n';
    }
    for (const auto &item : phases)
        std::cout << "IMPACT_PHASE " << item.first << " observations=" << item.second.count
                  << " phaseMismatch=" << item.second.mismatches << " firstHip=" << item.second.first
                  << " lastHip=" << item.second.last << " peakAt=" << item.second.peakAt
                  << " maxHipDistance=" << item.second.hip << " maxMatrixError=" << item.second.matrix
                  << '\n';
    dense.release();
    sparse.release();
    require(!dense.active() && !sparse.active() && !dense.sequence().actorPalette().data &&
                !sparse.sequence().actorPalette().data,
            "Impact release retained pose");
}
} // namespace wild::animation
