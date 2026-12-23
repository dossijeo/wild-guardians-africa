#pragma once
#include "../../motion/fall-recovery.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <vector>

namespace wild::physics {
inline void checkFallRecovery(const animation::MotionAsset &asset, const animation::RecoveryClip &clip,
                              const Links &links, const BodyFrame &frame, const FittedLaunch &fitted,
                              const motion::PoseView &standing, const std::size_t &newCalls) {
    motion::FallRecovery player(asset, links, clip);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount()), fallen(palette.size()),
        atZero(palette.size()), upright(palette.size());
    const auto mark = newCalls;
    if (player.sampleRise(0) || player.view().bones)
        throw std::runtime_error("Unbound recovery accepted");
    auto eval = [&](const motion::PoseView &pose, std::vector<motion::JointMatrix> &out) {
        if (!asset.rig.evaluate(pose, scratch.data(), scratch.size(), out.data(), out.size()))
            throw std::runtime_error("Fall recovery rig evaluation failed");
        for (const auto &m : out)
            for (float v : m.v)
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite recovery palette");
    };
    auto delta = [](const auto &a, const auto &b) {
        double worst = 0;
        for (std::size_t i = 0; i < a.size(); ++i)
            for (int k = 0; k < 16; ++k)
                worst = std::max(worst, std::abs(static_cast<double>(a[i].v[k]) - b[i].v[k]));
        return worst;
    };
    eval(standing, upright);
    if (!player.bind(standing, frame))
        throw std::runtime_error("Recovery bind failed");
    Bodies bodies{};
    if (!startFall(fitted, bodies))
        throw std::runtime_error("Fall start failed");
    double minimum = std::numeric_limits<double>::infinity();
    for (std::size_t i = 0; i < bodies.size(); ++i) {
        auto part = fitted.launch.parts[i];
        part.body = bodies[i].pose;
        Point p{};
        if (!supportPoint(part, fitted.volumes[i], Point{0, -1, 0}, p) || !std::isfinite(p[1]))
            throw std::runtime_error("Fall support failed");
        minimum = std::min(minimum, p[1]);
    }
    GroundPlane plane{};
    plane.height = minimum - .5;
    for (int i = 0; i < 150; ++i) {
        if (!planeStep(bodies, fitted, plane, Point{0, -9.81, 0}) || !player.follow(bodies))
            throw std::runtime_error("Fall follow failed");
        eval(player.view(), palette);
    }
    eval(player.view(), fallen);
    if (delta(fallen, upright) < .01)
        throw std::runtime_error("Fall did not change palette");
    if (!player.beginRise(bodies))
        throw std::runtime_error("Begin rise failed");
    eval(player.view(), palette);
    if (delta(fallen, palette) > 1e-4)
        throw std::runtime_error("Initial rise pose mismatch");
    if (player.follow(bodies) || player.view().bones)
        throw std::runtime_error("Fall resumed after rise");
    if (player.sampleRise(-1) || player.view().bones)
        throw std::runtime_error("Stale output after failure");
    // Mutate the caller's bodies: the captured fall must be owned by the player.
    for (auto &body : bodies)
        body.pose.center[0] += 17;
    if (!player.sampleRise(0))
        throw std::runtime_error("Rise zero failed");
    eval(player.view(), atZero);
    const double continuity = delta(fallen, atZero);
    if (continuity > 1e-4)
        throw std::runtime_error("Rise start discontinuity");
    for (int tick = 1; tick <= 243; ++tick) {
        if (!player.sampleRise(tick / 60.0))
            throw std::runtime_error("Rise sample failed");
        eval(player.view(), palette);
    }
    const double finalError = delta(palette, upright);
    if (finalError > 1e-4)
        throw std::runtime_error("Standing recovery mismatch");
    if (!player.sampleRise(5) || !player.sampleRise(0))
        throw std::runtime_error("Rise time jump failed");
    eval(player.view(), palette);
    const double jumpError = delta(palette, atZero);
    if (jumpError > 1e-4)
        throw std::runtime_error("Rise capture changed after time jump");
    player.reset();
    if (player.view().bones || player.follow(bodies) || player.sampleRise(0))
        throw std::runtime_error("Stale pose after reset");
    if (!player.bind(standing, frame) || !player.beginRise(bodies))
        throw std::runtime_error("Player reuse failed");
    if (newCalls != mark)
        throw std::runtime_error("Fall recovery allocated");
    std::cout << "fallRecovery continuity=" << continuity << " standing=" << finalError
              << " timeJump=" << jumpError << " newCalls=0\n";
}
} // namespace wild::physics
