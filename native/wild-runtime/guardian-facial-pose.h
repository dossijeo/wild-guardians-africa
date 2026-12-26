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
inline GuardianFacialPose guardianFacialPose(const GuardianFaceBank &bank, const std::string &meshName,
                                             const wild::acting::CastExpression &cast,
                                             const GuardianFaceFrame *speech) {
    GuardianFacialPose face{};
    for (const auto &part : bank.meshes) {
        if (part.name != meshName)
            continue;
        for (const auto &target : part.targets) {
            const float w = cast     ? cast.weight(target.name)
                            : speech ? float(GuardianFaceBank::weight(*speech, part, target.name))
                                     : 0.f;
            if (w > 0 && face.count < 16)
                face.targets[face.count++] = {uint32_t(target.offset), w, {}};
        }
        break;
    }
    return face;
}
