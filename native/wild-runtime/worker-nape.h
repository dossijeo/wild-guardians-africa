#pragma once
#include "actor-assets.h"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace wild::acting {
// Work on the body copy already owned by the boot pass, before joint packing.
// The back collar switches from both clavicles to mostly head in one edge.
inline unsigned prepareNape(const ActorPackage &asset, const ActorUpload &upload, std::vector<uint8_t> &body) {
    if (asset.clips.empty() || body.size() != 14689 * 60) return 0;
    const auto &bones = asset.clips.front().bones;
    if (bones.size() != 28 || bones[3] != "mixamorigSpine2" || bones[4] != "mixamorigNeck" ||
        bones[5] != "mixamorigHead") return 0;
    for (size_t i = 0; i < asset.meshes.size() && i < upload.vertices.slices.size(); ++i) {
        const auto &mesh = asset.meshes[i];
        const auto &slice = upload.vertices.slices[i];
        if (!mesh.rigged || mesh.name != "Mesh0_1" || mesh.vertices != 14689 ||
            slice.data != body.data() || slice.length != body.size()) continue;
        const auto &m = mesh.bind;
        unsigned count = 0;
        for (size_t k = 0; k < body.size(); k += 60) {
            auto *v = body.data() + k;
            float p[3];
            std::memcpy(p, v, sizeof p);
            const auto axis = [&](int a){ return m[a]*p[0]+m[a+4]*p[1]+m[a+8]*p[2]+m[a+12]; };
            const float y = axis(1);
            if (!(y > .925f && y < 1.079f)) continue;
            const float x = std::abs(axis(0)), z = axis(2);
            if (!(x < .09f && z > -.05f && z < .068f)) continue;
            const auto unit = [](float t){ return std::clamp(t, 0.f, 1.f); };
            const float fade = unit((.09f-x)/.06f)*unit((.068f-z)/.043f)*unit((y-.925f)/.066f)*
                               unit((1.079f-y)/.025f)*unit((z+.05f)/.03f);
            const float t = unit((y-.954f)/.1f), u = 1-t;
            uint16_t ids[4];
            float weights[4], mix[28]{};
            std::memcpy(ids, v+32, sizeof ids);
            std::memcpy(weights, v+40, sizeof weights);
            if (*std::max_element(ids, ids+4) >= 28) continue;
            for (int j=0; j<4; ++j) mix[ids[j]] += (1-fade)*weights[j];
            mix[3] += fade*u*u;
            mix[4] += fade*2*u*t;
            mix[5] += fade*t*t;
            float total = 0;
            for (int j=0; j<4; ++j) {
                auto *best = std::max_element(mix, mix+28);
                ids[j] = uint16_t(best-mix);
                total += weights[j] = *best;
                *best = 0;
            }
            if (!(total > 0)) continue;
            for (auto &w : weights) w /= total;
            std::memcpy(v+32, ids, sizeof ids);
            std::memcpy(v+40, weights, sizeof weights);
            ++count;
        }
        return count;
    }
    return 0;
}
} // namespace wild::acting
