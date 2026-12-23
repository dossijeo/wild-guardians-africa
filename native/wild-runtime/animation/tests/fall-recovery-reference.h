#pragma once
#include "../../motion/fall-recovery.h"
#include "../../motion/rise-grounding.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <vector>

namespace wild::physics {
inline void checkFallRecovery(const animation::MotionAsset &asset, const animation::RecoveryClip &clip,
                              const animation::SupportAsset &support, const animation::SupportAsset &skin,
                              const Links &links, const BodyFrame &frame, const FittedLaunch &fitted,
                              const motion::PoseView &standing, const std::size_t &newCalls) {
    motion::FallRecovery player(asset, links, clip);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount()), fallen(palette.size()),
        atZero(palette.size()), upright(palette.size());
    motion::RiseGrounding ground(asset, clip, support);
    const auto &cloth = ground.cloth();
    const std::size_t expected = asset.species == "lion" ? 12 : asset.species == "rhino" ? 15 : 0;
    if (cloth.groups.size() != expected || cloth.body.empty() ||
        (expected > 0) == (cloth.body.size() == support.ground.size()))
        throw std::runtime_error("Recovery cloth binding mismatch");
    std::vector<unsigned char> covered(support.ground.size(), 0);
    for (const auto &g : cloth.groups)
        for (auto i : g.samples)
            covered.at(i) = 1;
    for (auto i : cloth.body)
        if (covered.at(i)++)
            throw std::runtime_error("Body and cloth samples overlap");
    if (std::find(covered.begin(), covered.end(), 0) != covered.end())
        throw std::runtime_error("Missing recovery samples");
    unsigned bends = 0;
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
    double groundingError = 0;
    for (double slope : {0., 1.}) {
        ground.reset();
        struct Terrain {
            double base, slope;
        } terrain{plane.height, slope};
        auto surface = [](void *ctx, double x, double z) {
            const auto &t = *static_cast<Terrain *>(ctx);
            return t.base + t.slope * (.12 * (x - 3) - .08 * (z + 4));
        };
        auto invalid = [](void *, double, double) { return std::numeric_limits<double>::quiet_NaN(); };
        if (ground.sample(player.view(), .1, surface, &terrain) ||
            ground.sample(player.view(), 0, invalid, nullptr) || ground.palette())
            throw std::runtime_error("Invalid ground binding accepted");
        double entry = 0;
        for (int tick = 0; tick <= 243; tick++) {
            const double age = tick / 60.;
            if (!player.sampleRise(age))
                throw std::runtime_error("Rise resample failed");
            const auto raw = player.view();
            const auto hip = raw.bones[clip.hip].v;
            if (tick == 30 &&
                (ground.sample(raw, age, invalid, nullptr) || ground.view().bones || ground.palette()))
                throw std::runtime_error("Stale output after terrain failure");
            if (!ground.sample(raw, age, surface, &terrain) || !ground.palette() ||
                raw.bones[clip.hip].v != hip)
                throw std::runtime_error("Grounded rise failed or mutated input");
            for (const auto &g : cloth.groups)
                if (ground.view().bones[g.bone].v != raw.bones[g.bone].v)
                    ++bends;
            eval(ground.view(), palette);
            if (delta(palette, ground.palette()) != 0 || (!tick && delta(atZero, palette) != 0))
                throw std::runtime_error("Grounded palette mismatch");
            double actual;
            if (!motion::riseClearance(support, palette.data(), palette.size(),
                                       {raw.root.v[0], raw.root.v[1], raw.root.v[2]}, surface, &terrain,
                                       actual))
                throw std::runtime_error("Invalid final clearance");
            if (!tick)
                entry = actual;
            const auto error = std::abs(actual - motion::riseTarget(entry, age));
            if (error > 1e-4)
                throw std::runtime_error("Grounded clearance error " + std::to_string(error));
            groundingError = std::max(groundingError, error);
        }
        // At the last frame the raw standing pose has no tilt or cloth blend.
        // Overlap its right edge with a tall wall, then an animal. Moving
        // horizontally must not break vertical support on the slope.
        const auto raw = player.view();
        const motion::ClothPoint origin{raw.root.v[0], raw.root.v[1], raw.root.v[2]};
        auto envelope = [&](const animation::SupportAsset *extra) {
            ContactBox box;
            if (!motion::riseEnvelope(support, extra, ground.palette(), palette.size(), origin, box))
                throw std::runtime_error("Recovery envelope failed");
            return box;
        };
        auto barrier = [](double edge) { return ContactBox{{edge - .1, -100, -100}, {edge + 2, 100, 100}}; };
        auto wall = barrier(envelope(&skin).max[0]);
        motion::RiseContacts c{{wall.min[0] - 2, 0, 0}, {&wall, 1}, nullptr, nullptr};
        if (ground.sample(raw, 4.05, surface, &terrain, &c) || ground.palette() || ground.contacts())
            throw std::runtime_error("Missing contact skin accepted");
        c.skin = &skin;
        auto verify = [&] {
            double gap;
            if (!ground.sample(raw, 4.05, surface, &terrain, &c) || !ground.contacts() ||
                ground.contacts()->unresolved || std::abs(ground.contacts()->shift.x + .11501) > 1e-4 ||
                ground.contacts()->shift.z != 0 ||
                !motion::riseClearance(support, ground.palette(), palette.size(), origin, surface, &terrain,
                                       gap) ||
                std::abs(gap - .01) > 1e-4)
                throw std::runtime_error("Recovery shift lost clearance or separation");
        };
        verify();
        if (envelope(&skin).max[0] >= wall.min[0])
            throw std::runtime_error("Skin still overlaps wall");
        if (!ground.sample(raw, 4.05, surface, &terrain))
            throw std::runtime_error("Cannot restore pose");
        auto peer = barrier(envelope(nullptr).max[0]);
        ContactList neighbors{&peer, 1}, none{};
        c = {{peer.min[0] - 2, 0, 0}, {}, &neighbors, nullptr};
        struct Probe {
            std::size_t remaining;
            animation::Surface sample;
            void *ctx;
        };
        Probe probe{support.ground.size(), surface, &terrain};
        auto failAfterPrediction = [](void *ctx, double x, double z) {
            auto &p = *static_cast<Probe *>(ctx);
            if (!p.remaining)
                return std::numeric_limits<double>::quiet_NaN();
            --p.remaining;
            return p.sample(p.ctx, x, z);
        };
        if (ground.sample(raw, 4.05, failAfterPrediction, &probe, &c) || probe.remaining ||
            ground.contacts() || ground.view().bones)
            throw std::runtime_error("Stale contact result");
        c.peers = &none;
        if (!ground.sample(raw, 4.05, surface, &terrain, &c) || !ground.contacts() ||
            ground.contacts()->shift.x != 0)
            throw std::runtime_error("Failed contact changed peer history");
        c.peers = &neighbors;
        verify();
        if (envelope(nullptr).max[0] >= peer.min[0])
            throw std::runtime_error("Peer overlap after correction");
        c.peers = &none;
        verify();
    }
    if (expected && !bends)
        throw std::runtime_error("No cloth bends on either surface");
    player.reset();
    if (player.view().bones || player.follow(bodies) || player.sampleRise(0))
        throw std::runtime_error("Stale pose after reset");
    if (!player.bind(standing, frame) || !player.beginRise(bodies))
        throw std::runtime_error("Player reuse failed");
    if (newCalls != mark)
        throw std::runtime_error("Fall recovery allocated");
    std::cout << "fallRecovery continuity=" << continuity << " standing=" << finalError
              << " clothSamples=" << support.ground.size() - cloth.body.size() << " bentJoints=" << bends
              << " contactPoints=" << skin.ground.size() << " groundingError=" << groundingError
              << " timeJump=" << jumpError << " newCalls=0\n";
}
} // namespace wild::physics
