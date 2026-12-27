#pragma once
#include "actor-assets.h"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace wild::acting {
// The inner edges of the young farmer's boots share weights with the
// opposite shin and foot. Work before any hand joint packing.
inline bool bootWeight(uint8_t *v, const ActorMesh &mesh) noexcept {
    uint16_t ids[4];
    float weight[4], p[3];
    std::memcpy(ids, v + 32, sizeof ids);
    std::memcpy(weight, v + 40, sizeof weight);
    float side[2]{};
    for (int k = 0; k < 4; k++) {
        if (weight[k] == 0)
            continue;
        if (ids[k] < 18 || ids[k] >= 28)
            return false;
        side[ids[k] >= 23] += weight[k];
    }
    if (!side[0] || !side[1])
        return false;
    std::memcpy(p, v, sizeof p);
    const auto &m = mesh.bind;
    const float y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    if (y >= .27f)
        return false;
    const float x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    const bool right = x < 0;
    const float own = side[right], other = side[!right];
    if (other >= .49f || own <= .5f)
        return false;
    float target = other;
    if (y < .23f && std::abs(x) >= .025f && other < .32f && own > .67f) {
        const float t = std::clamp((y - .16f) / .07f, 0.f, 1.f);
        const float faded = other * t * t * (3 - 2 * t);
        target = faded / (own + faded);
    }
    // The light trim bridges two calf rings. Limit the pull of the
    // opposite shin inside each boot, easing off before the skirt.
    const float cap = std::max(0.f, (y - .177f) / .366f);
    if (target > cap) {
        const float z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
        const float dx = std::abs(x) - .08f, dz = z - .047f;
        const float radius = std::sqrt(dx * dx + dz * dz);
        const float blend = std::clamp((.092f - radius) / .03f, 0.f, 1.f) *
                            std::clamp((std::abs(x) - .01f) / .02f, 0.f, 1.f) *
                            std::clamp((.27f - y) / .022f, 0.f, 1.f);
        // Taper into the upper ring to avoid shifting the crease upward.
        const float strength = .6f - .2f * std::clamp((y - .21f) / .03f, 0.f, 1.f);
        target += (cap - target) * blend * strength;
    }
    if (target == other)
        return false;
    for (int k = 0; k < 4; k++)
        weight[k] *= (ids[k] >= 23) == right ? (1.f - target) / own : target / other;
    std::memcpy(v + 40, weight, sizeof weight);
    return true;
}
inline size_t prepareBoots(const ActorPackage &asset, ActorUpload &upload, std::vector<uint8_t> &scratch) {
    if (asset.clips.empty())
        return 0;
    const auto &bones = asset.clips.front().bones;
    if (bones.size() != 28 || bones[19] != "mixamorigLeftLeg" || bones[20] != "mixamorigLeftFoot" ||
        bones[24] != "mixamorigRightLeg" || bones[25] != "mixamorigRightFoot")
        return 0;
    for (size_t i = 0; i < asset.meshes.size() && i < upload.vertices.slices.size(); ++i) {
        const auto &mesh = asset.meshes[i];
        if (!mesh.rigged || mesh.name != "Mesh0_1" || mesh.vertices != 14689)
            continue;
        auto &slice = upload.vertices.slices[i];
        if (!slice.data || slice.length != 60ull * mesh.vertices)
            return 0;
        scratch.assign(slice.data, slice.data + slice.length);
        size_t count = 0;
        for (size_t k = 0; k < scratch.size(); k += 60)
            count += bootWeight(scratch.data() + k, mesh);
        if (count)
            slice.data = scratch.data();
        return count;
    }
    return 0;
}
} // namespace wild::acting
