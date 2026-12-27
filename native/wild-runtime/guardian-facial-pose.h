#pragma once
#include "guardian-face-bank.h"
#include "cast-expression.h"
#include <cstdint>
#include <string>

struct GuardianFacialPose {
    uint32_t count = 0, pad[3]{};
    struct Target {
        uint32_t offset;
        float weight;
        uint32_t pad[2];
    };
    Target targets[16]{};
};
static_assert(sizeof(GuardianFacialPose) == 272, "GPU facial pose layout");
// Keep a hint of the blink while the guide directs the viewer's attention.
// Fade the active shapes together so the number of shader inputs stays fixed.
inline double guideLidScale(float radians) {
    const double t = std::clamp(double(radians) / .20, 0., 1.);
    return 1. - .82 * t * t * (3. - 2. * t);
}
inline GuardianFacialPose guardianFacialPose(const GuardianFaceBank &bank, const std::string &meshName,
                                             const wild::acting::CastExpression &cast,
                                             const GuardianFaceFrame *speech, double lidScale = 1.) {
    GuardianFacialPose face{};
    for (const auto &part : bank.meshes) {
        if (part.name != meshName)
            continue;
        for (const auto &target : part.targets) {
            float w = cast     ? cast.weight(target.name)
                      : speech ? float(GuardianFaceBank::weight(*speech, part, target.name))
                               : 0.f;
            if (lidScale < 1. && !cast && w > 0 && target.name.compare(0, 6, "blink_") == 0)
                w *= float(lidScale);
            if (w > 0 && face.count < 16)
                face.targets[face.count++] = {uint32_t(target.offset), w, {}};
        }
        break;
    }
    return face;
}
