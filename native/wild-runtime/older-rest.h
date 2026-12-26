#pragma once
#include "actor-assets.h"
#include <array>
#include <cmath>
#include <cstring>

namespace wild::acting {
using RestPoint = std::array<float, 3>;
struct ArmArc {
    float c, s, p, q;
    ArmArc(float turn, float pitch)
        : c(std::cos(turn)), s(std::sin(turn)), p(std::cos(pitch)), q(std::sin(pitch)) {}
    RestPoint rotate(RestPoint a) const {
        const float y = p * a[1] - q * a[2];
        return {c * a[0] - s * y, s * a[0] + c * y, q * a[1] + p * a[2]};
    }
    void apply(float *matrix, RestPoint from, RestPoint to) const {
        for (int i = 0; i < 16; i += 4) {
            RestPoint v{matrix[i], matrix[i + 1], matrix[i + 2]};
            if (i == 12)
                for (int j = 0; j < 3; j++)
                    v[j] -= from[j];
            v = rotate(v);
            for (int j = 0; j < 3; j++)
                matrix[i + j] = v[j] + (i == 12 ? to[j] : 0.f);
        }
    }
};
inline RestPoint restPivot(const float *m, RestPoint a) {
    RestPoint p{};
    for (int j = 0; j < 3; j++)
        p[j] = m[j] * a[0] + m[4 + j] * a[1] + m[8 + j] * a[2] + m[12 + j];
    return p;
}
// Bind points fitted to the common pivots of consecutive Idle skin matrices.
// In the original pose both upper arms point sideways. Rotate around the live
// shoulder, carry the elbow with it, then re-anchor the hand at the new wrist.
inline void relaxArm(float *arm, bool left, float amount = 1.f) noexcept {
    const RestPoint shoulderBind = left ? RestPoint{.15035628f, .89446937f, -.01811741f}
                                        : RestPoint{-.15406161f, .90183792f, -.01814633f};
    const RestPoint elbowBind = left ? RestPoint{.26404444f, .74413327f, -.02551432f}
                                     : RestPoint{-.25675509f, .75146258f, -.02637426f};
    const RestPoint wristBind = left ? RestPoint{.36307432f, .61574461f, -.02161138f}
                                     : RestPoint{-.35211954f, .62307564f, -.02176351f};
    const auto shoulder = restPivot(arm, shoulderBind);
    const auto elbow = restPivot(arm, elbowBind);
    const auto wrist = restPivot(arm + 16, wristBind);
    const float sign = left ? amount : -amount;
    const ArmArc upper(-sign * .725f, -.18f * amount), lower(sign * .405f, .34f * amount),
                 hand(sign * .015f, .05f * amount);
    upper.apply(arm, shoulder, shoulder);
    lower.apply(arm + 16, elbow, restPivot(arm, elbowBind));
    const auto next = restPivot(arm + 16, wristBind);
    hand.apply(arm + 32, wrist, next);
    hand.apply(arm + 48, wrist, next);
}

inline constexpr size_t restExitRows = 109 + 97 + (88 + 21) * 5;
// Worker_GetUp ends at the original Idle pose plus the authored root offset.
// Walk and Run also store that pose in their last recovery layer. Follow
// those baked blends without touching the actual walk/run cycles (layer 0).
inline void olderRestExits(const ActorPackage &asset, ActorUpload &upload,
                           const ActorClip &idle, std::vector<float> &scratch) {
    constexpr size_t stride = 28 * 16;

    const size_t first = scratch.size();
    scratch.resize(first + restExitRows * stride);
    size_t cursor = first;
    for (size_t i = 0; i < asset.clips.size() && i < upload.matrices.slices.size(); ++i) {
        const auto &clip = asset.clips[i];
        const bool rise = clip.name == "Worker_GetUp";
        const bool harvest = clip.name == "Harvest";
        if (!rise && !harvest && clip.name != "Walk_Skip" && clip.name != "Run")
            continue;
        const size_t frames = harvest ? 109 : rise ? 97 : clip.name == "Run" ? 21 : 88;
        const size_t layers = (rise || harvest) ? 1 : 5, count = frames * layers * stride;
        auto &slice = upload.matrices.slices[i];
        if (clip.frames != frames || clip.layers != layers || clip.bones != idle.bones ||
            !clip.attachments.empty() || !slice.data || slice.length != count * sizeof(float) ||
            cursor + count > scratch.size())
            continue;
        auto *dst = scratch.data() + cursor;
        std::memcpy(dst, slice.data, slice.length);
        const auto *last = dst + count - stride;
        if (harvest) {
            // Harvest wraps through the old rest pose. Ease out before
            // the reach and leave both hands untouched during the pick.
            if (std::abs(dst[9*16+1]-.44139f)>.0001f || std::abs(dst[14*16+1]+.44371f)>.0001f ||
                std::abs(last[9*16+1]-.44758f)>.0001f || std::abs(last[14*16+1]+.45048f)>.0001f)
                continue;
            for (size_t j=0; j<18; ++j) {
                const float u=1.f-float(j)/18.f;
                const float amount=u*u*(3.f-2.f*u);
                for (size_t index : {j,frames-1-j}) {
                    auto *row=dst+index*stride;
                    relaxArm(row+9*16,true,amount);
                    relaxArm(row+14*16,false,amount);
                }
            }
            slice.data=reinterpret_cast<const uint8_t *>(dst);
            cursor+=count;
            continue;
        }
        if (std::abs(last[9 * 16 + 1] - .42235f) > .0001f ||
            std::abs(last[14 * 16 + 1] + .46123f) > .0001f)
            continue;
        // Only the final seven intervals of the rise converge on rest.
        for (size_t j = rise ? 90 : frames; j < frames * layers; ++j) {
            const float u = rise ? float(j - 89) / 7.f : float(j / frames) * .25f;
            const float amount = rise ? u * u * (3.f - 2.f * u) : u;
            auto *row = dst + j * stride;
            relaxArm(row + 9 * 16, true, amount);
            relaxArm(row + 14 * 16, false, amount);
        }
        slice.data = reinterpret_cast<const uint8_t *>(dst);
        cursor += count;
    }
}

// Reader-only scratch lives through upload.stream. Leave the file, bind pose,
// other clips, physical palettes and GPU layout alone. Fail closed on a re-rig.
inline bool olderRest(const ActorPackage &asset, ActorUpload &upload, std::vector<float> &scratch,
                      bool water) {
    for (size_t i = 0; i < asset.clips.size(); ++i) {
        const auto &clip = asset.clips[i];
        if (clip.name != (water ? "Water" : "Idle"))
            continue;
        if (clip.frames != (water ? 104u : 115u) || clip.layers != 1 ||
            clip.attachments.size() != (water ? 6u : 0u) || clip.bones.size() != 28 ||
            i >= upload.matrices.slices.size())
            return false;
        constexpr const char *names[]{
            "mixamorigLeftArm",         "mixamorigLeftForeArm",   "mixamorigLeftHand",
            "mixamorigLeftHandMiddle4", "mixamorigRightShoulder", "mixamorigRightArm",
            "mixamorigRightForeArm",    "mixamorigRightHand",     "mixamorigRightHandMiddle4"};
        for (size_t j = 0; j < 9; ++j)
            if (clip.bones[9 + j] != names[j])
                return false;
        auto &slice = upload.matrices.slices[i];
        const size_t stride = 16 * (clip.bones.size() + clip.attachments.size());
        if (!slice.data || slice.length != clip.frames * stride * sizeof(float))
            return false;
        // Match the specific opening pose, so a corrected source takes precedence.
        float left[16], right[16];
        std::memcpy(left, slice.data + 9 * 64, 64);
        std::memcpy(right, slice.data + 14 * 64, 64);
        if (water) {
            if (std::abs(left[1] - .40371f) > .0001f || std::abs(left[12] - .36921f) > .0001f ||
                std::abs(right[1] + .80838f) > .0001f || std::abs(right[12] + .77645f) > .0001f)
                return false;
        } else if (std::abs(left[1] - .42235f) > .0001f || std::abs(right[1] + .46123f) > .0001f ||
                   std::abs(left[12] - .38442f) > .0001f || std::abs(right[12] + .42469f) > .0001f)
            return false;
        if (!water)
            scratch.reserve((clip.frames + restExitRows) * stride);
        scratch.resize(clip.frames * stride);
        std::memcpy(scratch.data(), slice.data, slice.length);
        for (size_t j = 0; j < clip.frames; ++j) {
            float *row = scratch.data() + j * stride;
            relaxArm(row + 9 * 16, true);
            if (!water)
                relaxArm(row + 14 * 16, false); // The right hand grips the can.
        }
        if (!water)
            olderRestExits(asset, upload, clip, scratch);
        slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
        return true;
    }
    return false;
}

// The four worker Idle banks drift at the wrap. Preserve the exact entry
// used by recovery, and close the upper body over the last 1.2 seconds.
// Only the upload view changes. The WGA and the palette size stay fixed.
inline bool closeWorkerIdle(const ActorPackage &asset, ActorUpload &upload,
                            std::vector<float> &scratch) {
    constexpr size_t stride = 28 * 16, last = 114, span = 36;
    for (size_t i = 0; i < asset.clips.size(); ++i) {
        const auto &c = asset.clips[i];
        if (c.name != "Idle") continue;
        if (!asset.neckPivot[3] || !c.loop || c.frames != last + 1 || c.layers != 1 || c.bones.size() != 28 ||
            !c.attachments.empty() || std::abs(c.duration - 3.8) > .0001 ||
            c.bones[2] != "mixamorigSpine1" || c.bones[17] != "mixamorigRightHandMiddle4" ||
            c.bones[18] != "mixamorigLeftUpLeg" || i >= upload.matrices.slices.size())
            return false;
        auto &slice = upload.matrices.slices[i];
        if (!slice.data || slice.length != (last + 1) * stride * sizeof(float)) return false;
        scratch.resize((last + 1) * stride);
        std::memcpy(scratch.data(), slice.data, slice.length);
        const float *first = scratch.data(), *end = first + last * stride;
        float drift = 0;
        for (size_t k = 2 * 16; k < 18 * 16; ++k)
            drift = std::max(drift, std::abs(end[k] - first[k]));
        if (drift < .001f || drift > .09f) return false;
        // Hermite residual matches the outgoing velocity to the first step.
        // Leave the hips, feet and all other clips untouched.
        for (size_t k = 2 * 16; k < 18 * 16; ++k) {
            const float delta = first[k] - end[k];
            const float slope = (first[stride+k] - first[k]) -
                                (end[k] - first[(last-1)*stride+k]);
            for (size_t j = 1; j < span; ++j) {
                const float t = float(j) / span;
                scratch[(last-span+j)*stride+k] += t*t*((3-2*t)*delta + (t-1)*span*slope);
            }
            scratch[last*stride+k] = first[k];
        }
        // One polar iteration removes the small shear of the Hermite blend.
        // Keep the blended position at the bind-space neck fixed.
        for (size_t j = last-span+1; j < last; ++j) {
            for (size_t bone = 2; bone < 18; ++bone) {
                auto *m = scratch.data() + j*stride + bone*16;
                float fix[3][3]{};
                for (int u = 0; u < 3; ++u) {
                    for (int v = 0; v < 3; ++v) {
                        float error = u == v ? 1.f : 0.f;
                        for (int k = 0; k < 3; ++k)
                            error -= m[4*u+k]*m[4*v+k];
                        if (std::abs(error) > .005f) return false;
                        for (int k = 0; k < 3; ++k)
                            fix[u][k] += .5f*error*m[4*v+k];
                    }
                }
                for (int u = 0; u < 3; ++u)
                    for (int k = 0; k < 3; ++k) {
                        m[4*u+k] += fix[u][k];
                        m[12+k] -= fix[u][k]*asset.neckPivot[u];
                    }
            }
        }
        slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
        return true;
    }
    return false;
}
} // namespace wild::acting
