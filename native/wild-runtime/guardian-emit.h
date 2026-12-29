#pragma once
#include "defense-effects.h"
#include "cast-source.h"
#include "actor-sample.h"
#include "guardian-ritual.h"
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
    const bool awakening=actor.clip=="Spell_Awakening";
    const bool legacy=awakening && clip && clip->name=="Tutorial_Idle";
    if (!clip || !clip->frames || (!legacy && clip->emit.size() < clip->frames) ||
        !std::isfinite(clip->rate) || clip->rate <= 0 || !std::isfinite(actor.time) || actor.time < 0 ||
        !std::isfinite(actor.scale) || !std::isfinite(actor.yaw) || !std::isfinite(actor.x) ||
        !std::isfinite(actor.y) || !std::isfinite(actor.z) || !std::isfinite(cameraDistance))
        return;
    const float frame = std::min(float(clip->frames - 1), actor.time * float(clip->rate));
    const size_t a = size_t(frame), b = std::min(a + 1, size_t(clip->frames) - 1);
    auto value = [&](size_t k) {
        return actor.scale * (clip->emit[a][k] + (clip->emit[b][k] - clip->emit[a][k]) * (frame - a));
    };
    const float sn = std::sin(actor.yaw), cs = std::cos(actor.yaw);
    if (awakening) {
        std::array<wild::guardian::RitualPoint,2> hands{};
        for (int i=0;i<2;++i) {
            // Pre-ritual WGA: use the measured idle palm offsets.
            const float x=legacy?(i?.65f:-.64f):value(3*i);
            const float y=legacy?-.24f:value(3*i+1),z=legacy?.14f:value(3*i+2);
            hands[i]={actor.x+cs*x+sn*z,actor.y+y,actor.z-sn*x+cs*z};
        }
        for (const auto &e:effects) if (e.kind=="cast-awakening")
            wild::guardian::ritualLeaves(verts,actor,e,hands);
        return;
    }
    for (const auto &e : effects)
        if (e.kind.rfind("cast-", 0) == 0) {
            for (int hand : {0, 3}) {
                const float x = value(hand), z = value(hand + 2);
                guardianBeams(verts, e, hand == 3, actor.x + cs * x + sn * z, actor.y + value(hand + 1),
                              actor.z - sn * x + cs * z, cameraDistance);
            }
        }
}
