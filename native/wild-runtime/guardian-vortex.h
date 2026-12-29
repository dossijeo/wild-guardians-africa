#pragma once
#include "world-frame.h"
#include "guardian-gesture-clock.h"
#include <algorithm>
namespace wild::defense {
struct GuardianVortex {
    float matrix[16], origin[4], tint[4], dimensions[4], pixel[4];
};
static_assert(sizeof(GuardianVortex) == 128);
inline constexpr unsigned vortexVertices = (3 * 48 + 96) * 6;
inline GuardianVortex guardianVortex(const WorldActor &a, const float *vp, bool portrait, float width,
                                     float height) {
    const bool continuous = a.clip == "Tutorial_Idle";
    const float span = portrait ? .96f : .95166f * a.scale;
    const float radius = portrait ? .32f : continuous ? a.scale / 4.08f : 1.f;
    // Limit screen-sized motes on the small guide during takeoff. Large
    // motes at close range can otherwise cover the entire face.
    const float moteScale = portrait ? std::min(1.f, width / 235.f) : std::min(1.f, radius);
    GuardianVortex u{{},
                     {a.x, a.y, a.z, a.time},
                     {.479f, .847f, .617f, continuous ? .7f : a.time},
                     {span, -span * .5f, radius, portrait ? 1.f : 0.f},
                     {1.f / width, 1.f / height, moteScale, 0}};
    if (a.clip == "Spell_Awakening") {
        u.origin[3] = u.tint[3] = a.time * guardian::gestureDuration / guardian::ritualDuration;
        u.tint[0] = .13843f; u.tint[1] = 1.f; u.tint[2] = .70110f;
    } else if (!continuous) {
        struct Tint {
            float x, y, z;
        };
        Tint tint = a.clip == "Spell_Attack"   ? Tint{1, .624f, .191f}
                    : a.clip == "Spell_Shield" ? Tint{.258f, .807f, .839f}
                    : a.clip == "Spell_Grow"   ? Tint{.392f, .847f, .258f}
                                               : Tint{.784f, .456f, 1};
        u.tint[0] = tint.x;
        u.tint[1] = tint.y;
        u.tint[2] = tint.z;
    }
    std::copy_n(vp, 16, u.matrix);
    return u;
}
} // namespace wild::defense
