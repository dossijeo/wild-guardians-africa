#pragma once
#include "defense-effects.h"
#include "cast-source.h"
#include "actor-sample.h"
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

// Emits geometry only; no simulation state, renderer, or asset ownership changes.
inline void appendGuardianBeams(std::vector<DefenseVertex> &verts, const WorldActor &actor,
                                const ActorPackage &package, const std::vector<WorldEffect> &effects,
                                float cameraDistance) {
    if (!wild::render::CastSource::eligible(actor))
        return;
    const auto *clip = wild::actors::actorClip(package, actor.model, actor.clip);
    if (!clip || clip->emit.empty() || !clip->frames || clip->emit.size() < clip->frames ||
        !std::isfinite(clip->rate) || clip->rate <= 0 || !std::isfinite(actor.time) || actor.time < 0 ||
        !std::isfinite(actor.scale) || !std::isfinite(actor.yaw) || !std::isfinite(actor.x) ||
        !std::isfinite(actor.y) || !std::isfinite(actor.z) || !std::isfinite(cameraDistance))
        return;
    const float frame = std::min(float(clip->frames - 1), actor.time * float(clip->rate));
    const size_t a = size_t(frame), b = std::min(a + 1, clip->emit.size() - 1);
    auto value = [&](size_t k) {
        return actor.scale * (clip->emit[a][k] + (clip->emit[b][k] - clip->emit[a][k]) * (frame - a));
    };
    const float sn = std::sin(actor.yaw), cs = std::cos(actor.yaw);
    for (const auto &e : effects)
        if (e.kind.rfind("cast-", 0) == 0) {
            for (int hand : {0, 3}) {
                const float x = value(hand), z = value(hand + 2);
                guardianBeams(verts, e, hand == 3, actor.x + cs * x + sn * z, actor.y + value(hand + 1),
                              actor.z - sn * x + cs * z, cameraDistance);
            }
        }
}
