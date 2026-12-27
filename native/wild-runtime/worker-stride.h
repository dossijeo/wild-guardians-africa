#pragma once
#include <algorithm>
#include <array>
#include "worker-grip.h"

namespace wild::acting::stride {
// Retain the skip and its foot timing. The upper arm checks its swing first,
// with a softer, delayed follow-through in the forearm.
inline bool prepare(std::string_view model, const ActorPackage &asset, ActorUpload &upload,
                    std::vector<float> &scratch) {
    const grip::Fit *fit = nullptr;
    for (const auto &candidate : grip::fits)
        if (candidate.model == model)
            fit = &candidate;
    if (!fit)
        return false;
    constexpr unsigned frames = 88, stride = 28 * 16;
    size_t i = 0;
    while (i < asset.clips.size() && asset.clips[i].name != "Walk_Skip")
        ++i;
    if (i == asset.clips.size() || i >= upload.matrices.slices.size())
        return false;
    const auto &clip = asset.clips[i];
    auto &slice = upload.matrices.slices[i];
    if (clip.frames != frames || clip.layers != 5 || clip.bones.size() != 28 || clip.times.size() != frames ||
        clip.bones[9] != "mixamorigLeftArm" || clip.bones[10] != "mixamorigLeftForeArm" ||
        clip.bones[11] != "mixamorigLeftHand" || clip.bones[12] != "mixamorigLeftHandMiddle4" ||
        clip.bones[14] != "mixamorigRightArm" || clip.bones[15] != "mixamorigRightForeArm" ||
        clip.bones[16] != "mixamorigRightHand" || clip.bones[17] != "mixamorigRightHandMiddle4" ||
        !clip.attachments.empty() || !slice.data || slice.length != frames * 5 * stride * sizeof(float))
        return false;
    const float last = float((clip.times.back() - clip.times[frames - 2]) * 30);
    if (!(last > 0 && last <= 1.001f))
        return false;
    scratch.resize(frames * 5 * stride);
    std::memcpy(scratch.data(), slice.data, slice.length);
    const float carry = model == "youngMale"     ? .615f
                        : model == "youngFemale" ? .58f
                        : model == "olderMale"   ? .535f
                                                 : .50f;
    for (unsigned arm : {9u, 14u}) {
        const auto &a = arm == 9 ? fit->left : fit->right;
        std::array<float, frames> angle{}, bend{};
        for (unsigned j = 0; j < frames; j++) {
            auto *m = scratch.data() + stride * j + arm * 16;
            auto upper = point(m, a.elbow) - point(m, a.shoulder);
            auto lower = point(m + 16, a.wrist) - point(m + 16, a.elbow);
            angle[j] = std::atan2(upper.z, -upper.y);
            bend[j] = std::remainder(std::atan2(lower.z, -lower.y) - angle[j], 6.2831853f);
        }
        for (unsigned j = 0; j < frames; j++) {
            const float swing = angle[j];
            // The last sample spans only 1/120 s. Compare equal time
            // distances on either side of the wrap, including the duplicate.
            const float prev = (j == 0 || j == frames - 1)
                                   ? angle[frames - 3] * (1 - last) + angle[frames - 2] * last
                                   : angle[j - 1];
            const float next =
                j == frames - 2 ? angle[0] * last + angle[1] * (1 - last) : angle[(j + 1) % (frames - 1)];
            const float speed = .5f * (next - prev);
            const float lead = std::clamp(.5f + swing * .32f, 0.f, 1.f);

            // Angle is measured forward from -Y. Positive X rotation
            // brakes that forward movement. Fade out at the authored rest layer.
            const float brake = (1 - carry) * swing + .13f;
            const float flex = .27f + .21f * lead + .22f * bend[j] - .57f * speed;
            for (unsigned layer = 0; layer < 4; layer++) {
                auto *m = scratch.data() + stride * (j + layer * frames) + arm * 16;
                const float weight = 1 - layer * .25f;
                const auto shoulder = point(m, a.shoulder), elbow = point(m, a.elbow);
                const auto rotate = [](float pitch) {
                    const float c = std::cos(pitch), s = std::sin(pitch);
                    return [=](grip::V v) { return grip::V{v.x, c * v.y - s * v.z, s * v.y + c * v.z}; };
                };
                transform(m, shoulder, shoulder, rotate(weight * brake));
                auto follow = rotate(weight * (brake + bend[j] - flex));
                auto next = point(m, a.elbow);
                for (unsigned k = 1; k <= 3; k++)
                    transform(m + 16 * k, elbow, next, follow);
                // Walk_Skip carries separate translations on the palm and forearm.
                // Keep wrist rotation, but place both hand bones on the same joint.
                auto pin = point(m + 16, a.wrist) - point(m + 32, a.wrist);
                for (unsigned k : {32u, 48u}) {
                    m[k + 12] += pin.x;
                    m[k + 13] += pin.y;
                    m[k + 14] += pin.z;
                }
                grip::followPalm(m + 32);
            }
        }
    }
    slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
    return true;
}
} // namespace wild::acting::stride
