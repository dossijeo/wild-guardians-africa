#pragma once
#include <algorithm>
#include <array>
#include "worker-grip.h"

namespace wild::acting::stride {
// Rotate the full chain around the shoulder so that elbow and wrist
// keep their authored angles as the hand passes outside the waist.
inline void passOutside(float *arm, grip::V pivot, float a) {
    const float c = std::cos(a), s = std::sin(a);
    for (unsigned j = 0; j < 4; ++j)
        transform(arm + j * 16, pivot, pivot, [=](grip::V v) {
            // Tilt the swing plane forward by 0.56 radians.
            constexpr float up = .8472551f, forward = .5311862f;
            const float y = up * v.y - forward * v.z;
            const float dy = s * v.x + (c - 1) * y;
            return grip::V{c * v.x - s * y, v.y + up * dy, v.z - forward * dy};
        });
}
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
                // The skip brushes the hem only at specific passing steps.
                const bool left = arm == 9;
                const auto peak = [j](float centre) {
                    const float t = std::max(0.f, 1.f - std::abs(float(j) - centre) / 4.f);
                    return t * t * (3.f - 2.f * t);
                };
                float arc = 0;
                if (model == "olderFemale")
                    arc = left ? .064f * (peak(19) + peak(44)) : -.05f * (peak(21) + peak(43) + peak(65));
                else if (model == "youngFemale" && !left)
                    arc = -.031f * peak(42.5f);
                else if (model == "youngMale" && left)
                    arc = .039f * peak(19);
                if (arc)
                    passOutside(m, shoulder, arc * weight);
            }
        }
    }
    slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
    return true;
}
// Four supports per 2.875 s skip. Let the body catch up as the planted
// boot rolls back, then ease it back over the next support. Translate the
// crate and its contents with the hands. Leave the packed rest rows alone.
inline bool transfer(const ActorPackage &asset, std::vector<float> &walk, std::vector<float> &carry,
                     float &crateFootZ) {
    constexpr unsigned frames = 88, body = 28, loaded = 37;
    if (walk.size() != frames * 5 * body * 16 || carry.size() != frames * loaded * 16) return false;
    const auto find = [&](std::string_view name) {
        return std::find_if(asset.clips.begin(), asset.clips.end(), [&](const auto &c){ return c.name == name; });
    };
    const auto w = find("Walk_Skip"), c = find("Carry_Crate");
    if (w == asset.clips.end() || c == asset.clips.end() || !w->loop || !c->loop ||
        w->duration != 2.875 || c->duration != w->duration || w->times.size() != frames ||
        c->times != w->times || w->bones.size() != body || w->bones != c->bones ||
        w->bones[20] != "mixamorigLeftFoot" || w->bones[25] != "mixamorigRightFoot" ||
        !(std::abs(w->times.back() - w->duration) < .00001)) return false;
    for (unsigned k = 0; k < frames - 1; ++k)
        if (!(std::abs(w->times[k] - double(k)/30) < .00001)) return false;
    for (unsigned k = 0; k < frames; ++k) {
        const double a = k == frames-1 ? 0. : w->times[k] * (8. * 3.141592653589793 / 2.875);
        // Fit the roll and return to the sole motion at .72 m per clip
        // second. Limit travel under load to keep the crate steady.
        const double s = std::sin(a), c = std::cos(a);
        const float dz = float(.006*s + .013*c - .004*s*c - .008*(c*c - s*s));
        for (unsigned l = 0; l < 4; ++l)
            for (unsigned j = 0; j < body; ++j)
                walk[((l * frames + k) * body + j) * 16 + 14] += dz * (1.f - .25f*l);
        // Loose crates reuse the first loaded row. Their anchor was measured before this pass.
        const float shift = .5f * dz;
        if (k == 0) crateFootZ += shift;
        for (unsigned j = 0; j < loaded; ++j)
            carry[(k * loaded + j) * 16 + 14] += shift;
    }
    return true;
}
// The lifted heels fold through the older woman's skirt. Ease the knee
// during flight only. The weaker recovery layers already clear the hem.
// Reuse the writable Run copy after the last layer has been prepared.
inline bool hemClearance(std::string_view model, const ActorPackage &asset, std::vector<float> &rows) {
    constexpr unsigned stride = 28 * 16;
    if (rows.size() != 105 * stride)
        return false;
    const auto it = std::find_if(asset.clips.begin(), asset.clips.end(), [](const auto &c) { return c.name == "Run"; });
    if (it == asset.clips.end() || it->frames != 21 || it->layers != 5 || it->times.size() != 21 ||
        it->bones.size() != 28 || !it->loop)
        return false;
    constexpr const char *names[] = {"mixamorigLeftLeg", "mixamorigLeftFoot", "mixamorigLeftToeBase",
                                    "mixamorigLeftToe_End", "mixamorigRightUpLeg", "mixamorigRightLeg",
                                    "mixamorigRightFoot", "mixamorigRightToeBase", "mixamorigRightToe_End"};
    for (unsigned i = 0; i < 9; ++i)
        if (it->bones[19 + i] != names[i])
            return false;
    for (unsigned k = 0; k <= 20; ++k)
        if (!(std::abs(it->times[k] - k / 30.f) < .0001f))
            return false;
    constexpr const char *arms[] = {"mixamorigLeftArm", "mixamorigLeftForeArm", "mixamorigLeftHand",
                                    "mixamorigLeftHandMiddle4", "mixamorigRightShoulder", "mixamorigRightArm",
                                    "mixamorigRightForeArm", "mixamorigRightHand", "mixamorigRightHandMiddle4"};
    const auto fit = std::find_if(std::begin(grip::fits), std::end(grip::fits),
                                  [=](const auto &f) { return f.model == model; });
    if (fit == std::end(grip::fits))
        return false;
    for (unsigned i = 0; i < 9; ++i)
        if (it->bones[9 + i] != arms[i])
            return false;
    // Degrees by authored frame. Key 20 repeats key zero.
    constexpr int lift[2][20] = {{35,29,12,0,0,0,0,0,0,0,0,0,0,6,17,29,39,45,47,41},
                                 {0,0,0,0,6,16,31,44,52,47,35,20,0,0,0,0,0,0,0,0}};
    constexpr grip::V knee[] = {{.146691f,.353717f,.118644f}, {-.143068f,.353717f,.118644f}};
    for (unsigned layer = 0; layer < (model == "olderFemale" ? 2u : 0u); ++layer)
        for (unsigned k = 0; k <= 20; ++k)
            for (unsigned side = 0; side < 2; ++side) {
                const int degrees = lift[side][k % 20];
                if (!degrees)
                    continue;
                auto *leg = rows.data() + (layer * 21 + k) * stride + (19 + side * 5) * 16;
                const auto pivot = point(leg, knee[side]);
                const float a = -.017453293f * degrees * (layer ? .68f : 1.f);
                const float c = std::cos(a), s = std::sin(a);
                for (unsigned j = 0; j < 4; ++j)
                    transform(leg + j * 16, pivot, pivot, [=](grip::V v) {
                        return grip::V{v.x, c * v.y - s * v.z, s * v.y + c * v.z};
                    });
            }
    // Round the passing arc outside the sash. Rotate the whole arm
    // around its shoulder, preserving the elbow and wrist articulation.
    constexpr int olderWoman[2][20] = {{0,0,0,0,1,4,10,16,13,7,3,1,1,4,12,21,24,23,14,5},
                                {0,0,1,4,9,14,16,16,14,9,4,1,0,0,0,1,3,4,3,1}};
    constexpr int youngWoman[2][20] = {{0,0,0,0,1,4,9,13,11,6,2,0,0,3,9,15,20,20,14,5},
                                      {0,0,0,1,3,5,8,11,12,8,4,1,0,0,0,0,1,2,1,0}};
    constexpr int olderMan[2][20] = {{0,0,0,0,2,6,10,14,11,9,11,15,18,18,18,20,23,21,11,4},
                                  {0,0,2,7,13,18,22,20,14,7,3,0,0,0,1,3,6,6,3,1}};
    constexpr int youngMan[2][20] = {{0,0,0,0,0,0,1,2,1,0,0,0,0,0,1,4,9,10,6,2}, {}};
    const auto &arc = model == "olderFemale" ? olderWoman : model == "youngFemale" ? youngWoman :
                      model == "olderMale" ? olderMan : youngMan;
    constexpr float strength[] = {1.f, .86f, .54f, .24f};
    for (unsigned layer = 0; layer < 4; ++layer)
        for (unsigned k = 0; k <= 20; ++k)
            for (unsigned side = 0; side < 2; ++side) {
                const int degrees = arc[side][k % 20];
                if (!degrees)
                    continue;
                auto *arm = rows.data() + (layer * 21 + k) * stride + (9 + side * 5) * 16;
                const auto pivot = point(arm, side ? fit->right.shoulder : fit->left.shoulder);
                const float a = (side ? -.017453293f : .017453293f) * degrees * strength[layer];
                passOutside(arm, pivot, a);
            }
    return true;
}
} // namespace wild::acting::stride
