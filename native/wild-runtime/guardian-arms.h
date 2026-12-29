#pragma once
#include "actor-assets.h"
#include "guardian-eyes.h"

namespace wild::acting {
// The wooden elbow socket overlaps the cloak in bind space. On the original
// rig some of its rim follows the torso even while the forearm points up.
inline bool guardianElbow(uint8_t *vertex) noexcept {
    float p[3], weights[4];
    uint16_t ids[4];
    std::memcpy(p, vertex, sizeof p);
    const float x = std::abs(p[0]), y = p[1], z = p[2];
    if (!(x > .070f && x < .226f && y > -.105f && y < .055f && z > -.008f && z < .090f))
        return false;
    const uint16_t upper = p[0] < 0 ? 14 : 18;
    std::memcpy(ids, vertex + 32, sizeof ids);
    std::memcpy(weights, vertex + 40, sizeof weights);
    float arm = 0, hand = 0;
    for (int k = 0; k < 4; k++) {
        if (ids[k] == upper || ids[k] == upper + 1)
            arm += weights[k];
        if (ids[k] == upper + 2)
            hand += weights[k];
    }
    if (arm <= .02f || (arm + hand >= .999999f && x > .164f))
        return false;
    auto ramp = [](float v) {
        v = std::clamp(v, 0.f, 1.f);
        return v * v * (3 - 2 * v);
    };
    // Fade back into the original shoulder at the edge of the sleeve.
    const float mix = ramp((x - .070f) / .025f) * ramp((x - .25f * y - .072f) / .053f) *
                      ramp((.055f - y) / .033f) * ramp((z + .008f) / .016f);
    if (mix <= 0)
        return false;
    const float bend = ramp((x - y - .122f) / .070f);
    // Keep hand weights intact. Put the remaining volume on a smooth
    // diagonal cross section of the upper arm and forearm.
    uint16_t joints[4] = {upper, uint16_t(upper + 1), uint16_t(upper + 2), 0};
    float result[4] = {(1 - hand) * mix * (1 - bend), (1 - hand) * mix * bend, hand, 0};
    int used = hand > 0 ? 3 : 2;
    for (int k = 0; k < 4; k++) {
        if (ids[k] == upper + 2)
            continue;
        const float amount = weights[k] * (1 - mix);
        if (amount <= 0)
            continue;
        if (ids[k] == upper || ids[k] == upper + 1)
            result[ids[k] - upper] += amount;
        else if (used < 4) {
            joints[used] = ids[k];
            result[used++] = amount;
        } else {
            int least = hand > 0 ? 3 : (result[2] < result[3] ? 2 : 3);
            if (result[least] < amount) {
                result[0] += result[least];
                joints[least] = ids[k];
                result[least] = amount;
            } else
                result[0] += amount;
        }
    }
    std::memcpy(vertex + 32, joints, sizeof joints);
    std::memcpy(vertex + 40, result, sizeof result);
    return true;
}
inline size_t prepareGuardianBody(const ActorPackage &asset, ActorUpload &upload, std::vector<uint8_t> &copy) {
    if (!asset.pointing || asset.clips.empty() || asset.meshes.empty() || upload.vertices.slices.empty())
        return 0;
    const auto &m = asset.meshes.front();
    auto &slice = upload.vertices.slices.front();
    if (m.channel != "Guardian" || m.vertices != 11963 || m.indices != 46083 || !slice.data ||
        slice.length != 60u * m.vertices)
        return 0;
    for (const auto &clip : asset.clips) {
        const auto &b = clip.bones;
        if (b.size() != 37 || b[2] != "Head" || b[3] != "EyeL" || b[4] != "EyeR" ||
            b[14] != "ArmL" || b[15] != "ForearmL" || b[16] != "HandL" || b[18] != "ArmR" ||
            b[19] != "ForearmR" || b[20] != "HandR")
            return 0;
    }
    copy.assign(slice.data, slice.data + slice.length);
    size_t count = 0;
    for (size_t i = 0; i < m.vertices; i++) {
        auto *vertex = copy.data() + 60 * i;
        if (guardianElbow(vertex) || guardianIris(vertex)) ++count;
    }
    slice.data = copy.data();
    return count;
}
} // namespace wild::acting
