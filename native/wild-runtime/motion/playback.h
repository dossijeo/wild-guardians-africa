#pragma once
#include "pose-arena.h"
#include "../animation/walk.h"
#include "palette-batch.h"
#include "../animation/motion-asset.h"
#include <cstddef>
#include <cstdint>

namespace wild::motion {
struct Playback {
    std::uint64_t id;
    const animation::MotionAsset *asset;
    std::size_t clip;
    double time;
    Transform root, model;
    const animation::WalkCorrection* walk = nullptr;
};

// Exclusive writer only: neither arena nor batch may be read until success.
inline bool samplePlayback(const Playback *actors, std::size_t count, PoseArena &arena,
                           PaletteBatch &output) noexcept {
    arena.reset();
    output.reset();
    auto fail = [&]() noexcept {
        arena.reset();
        output.reset();
        return false;
    };
    if (count && !actors)
        return fail();
    for (std::size_t i = 0; i < count; ++i) {
        const auto &a = actors[i];
        if (!a.id || !a.asset || a.clip >= a.asset->clips.size() ||
            a.asset->rest.size() != a.asset->rig.boneCount())
            return fail();
        const auto* walk = a.walk;
        if (walk) {
            if (a.clip >= a.asset->clipNames.size()) return fail();
            if (a.asset->clipNames[a.clip] != "Walking") walk = nullptr;
            else if (a.asset->species != (walk->feet ? "warthog" : "lion")) return fail();
        }
        auto *bones = arena.reserve(a.id, a.asset->rest.size());
        if (!bones ||
            !a.asset->clips[a.clip].sample(a.time, a.asset->rest.data(), bones, a.asset->rest.size()) ||
            !arena.setPlacement(a.id, a.root, a.model) ||
            !output.append(a.id, a.asset->rig, arena.view(a.id), walk))
            return fail();
    }
    return true;
}
} // namespace wild::motion
