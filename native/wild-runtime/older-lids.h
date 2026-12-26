#pragma once
#include "actor-assets.h"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <vector>

namespace wild::acting {
// The older man's eyelids are spherical caps with a horizontal crease.
// Keep the socket and the underside intact. Ease the upper edge over the
// painted rim and bend the fold toward the cheeks as the eyes shut.
inline bool olderLids(const ActorPackage &asset, ActorUpload &source, std::vector<float> &scratch) {
    const auto &eye = asset.eyeCentre;
    if (std::abs(eye[0] - .09438f) > .0001f || std::abs(eye[1] - 1.22437f) > .0001f ||
        std::abs(eye[2] - .16066f) > .0001f)
        return false;
    for (size_t i = 0; i < asset.meshes.size(); i++) {
        const auto &m = asset.meshes[i];
        if (m.name != "ActorFacialLids" || m.vertices != 3234 || !m.blinkOffset ||
            i >= source.vertices.slices.size() || !source.vertices.slices[i].data ||
            source.vertices.slices[i].length != m.vertices * 60)
            continue;
        size_t start = 0;
        for (auto &slice : source.matrices.slices) {
            if (start == m.blinkOffset && slice.data && slice.length == m.vertices * 96) {
                scratch.resize(m.vertices * 24);
                std::memcpy(scratch.data(), slice.data, slice.length);
                auto smooth = [](float x) {
                    x = std::clamp(x, 0.f, 1.f);
                    return x * x * (3 - 2 * x);
                };
                for (size_t j = 0; j < m.vertices; ++j) {
                    float base[6];
                    std::memcpy(base, source.vertices.slices[i].data + 60 * j, 24);
                    for (int s = 0; s < 4; ++s) {
                        auto *d = scratch.data() + 24 * j + 6 * s;
                        const float x = std::abs(base[0] + d[0]) - eye[0];
                        const float y = base[1] + d[1] - eye[1], z = base[2] + d[2] - eye[2];
                        const float front = smooth((z - .012f) / .044f);
                        const float upper = smooth((y - .018f) / .035f);
                        const float center = 1 - smooth(std::abs(x) / .074f);
                        d[1] += front *
                                (.005f * upper - .006f * center * (1 - upper) * smooth((y + .052f) / .036f));
                        d[2] += .004f * front * upper;
                        // Soften the cap's specular contour without moving the eyeball.
                        float nx = base[3] + d[3], ny = base[4] + d[4], nz = base[5] + d[5] + .52f * front;
                        const float len = std::sqrt(nx * nx + ny * ny + nz * nz);
                        if (len > .001f) {
                            d[3] = nx / len - base[3];
                            d[4] = ny / len - base[4];
                            d[5] = nz / len - base[5];
                        }
                    }
                }
                slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
                return true;
            }
            start += slice.length;
        }
    }
    return false;
}
} // namespace wild::acting
