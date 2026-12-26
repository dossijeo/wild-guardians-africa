#pragma once
#include "beast-acting.h"
#include "../animation/support.h"
#include <algorithm>
#include <array>
#include <cmath>

namespace wild::motion {
// Reused serially by the draw owner, never retained in the sampler.
struct ArrivalScratch {
    std::array<Transform, 96> local;
    std::array<Matrix, 96> world;
};

struct ArrivalStop {
    double last = -1, start = -1, age = 0;
    float phase = 0;
    bool running = false;

    void observe(WorldActor::Stance stance, std::string_view clip, float time, double now,
                 double since) noexcept {
        using State = WorldActor::Stance;
        const bool recent = last >= 0 && now >= last && now - last <= .12;
        if (stance == State::enter && clip == "run") {
            age = running && now >= since ? now - since : 0.;
            phase = time;
            start = -1;
            running = true;
        } else {
            if (stance != State::pause || clip != "walk" || now < last || (running && !recent))
                start = -1;
            else if (running)
                start = now;
            running = false;
        }
        last = now;
    }
    bool active(double now) const noexcept { return start >= 0 && now >= start && now < start + .18; }

    // Reconstruct only the last run phase. Blend local rotations along
    // the short arc before skinning, using the current heading and ground.
    bool render(const animation::MotionAsset &asset, const animation::SupportAsset &support, PoseView target,
                const ActorPalette &row, double now, animation::Surface surface, void *context,
                ArrivalScratch &scratch, JointMatrix *out, acting::Inclination &head) const noexcept {
        if (!active(now) || !target.bones || target.count != asset.rest.size() ||
            target.count > scratch.local.size() || asset.rig.nodeCount() > scratch.world.size() ||
            asset.rig.jointCount() != row.count || support.jointCount != row.count)
            return false;
        const auto it = std::find(asset.clipNames.begin(), asset.clipNames.end(), "Running");
        const auto index = size_t(it - asset.clipNames.begin());
        if (it == asset.clipNames.end() || index >= asset.clips.size())
            return false;
        const auto &run = asset.clips[index];
        auto *bones = scratch.local.data();
        if (!run.sample(std::min(double(phase), run.duration()), asset.rest.data(), bones, target.count))
            return false;
        const double u = (now - start) / .18, w = u * u * (3 - 2 * u);
        for (size_t j = 0; j < target.count; ++j) {
            auto &a = bones[j].v;
            const auto &b = target.bones[j].v;
            const double dot = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6];
            double norm = 0;
            for (int k = 0; k < 10; ++k) {
                const bool rotation = k >= 3 && k <= 6;
                a[k] += (rotation && dot < 0 ? -b[k] - a[k] : b[k] - a[k]) * w;
                if (rotation)
                    norm += a[k] * a[k];
            }
            if (!(norm > 1e-12))
                return false;
            const double scale = 1 / std::sqrt(norm);
            for (int k = 3; k <= 6; ++k)
                a[k] *= scale;
        }
        // The borrowed target already contains its ground lift. Recompute
        // clearance for this intermediate pose instead of applying it twice.
        const PoseView pose{target.root, Transform{}, bones, target.count};
        if (!asset.rig.evaluate(pose, scratch.world.data(), scratch.world.size(), out, row.count))
            return false;
        animation::Lift lift{};
        if (!animation::measureLift(support, out, row.count, row.origin, surface, context, lift))
            return false;
        for (size_t j = 0; j < row.count; ++j) {
            out[j].v[13] = float(out[j].v[13] + lift.ground + lift.terrain);
            if (!std::isfinite(out[j].v[13]))
                return false;
        }
        const auto from = acting::reaction(WorldActor::Stance::enter, asset.species, row.id, age);
        const float t = float(w);
        head = {from.pitch + (head.pitch - from.pitch) * t, from.yaw + (head.yaw - from.yaw) * t,
                from.roll + (head.roll - from.roll) * t};
        return true;
    }
};
} // namespace wild::motion
