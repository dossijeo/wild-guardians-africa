#pragma once
#include "actor-assets.h"
#include <cmath>
#include <cstring>
#include <string_view>

namespace wild::acting::grip {
struct V {
    float x, y, z;
    V operator+(V v) const { return {x + v.x, y + v.y, z + v.z}; }
    V operator-(V v) const { return {x - v.x, y - v.y, z - v.z}; }
    V operator*(float s) const { return {x * s, y * s, z * s}; }
};
inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline V col(const float *m) { return {m[0], m[1], m[2]}; }
inline V axis(const float *m, V p) { return col(m) * p.x + col(m + 4) * p.y + col(m + 8) * p.z; }
inline V point(const float *m, V p) { return axis(m, p) + col(m + 12); }
template <class Map> inline void transform(float *m, V from, V to, Map rotate) {
    for (int i = 0; i < 16; i += 4) {
        V v = i == 12 ? rotate(col(m + i) - from) + to : rotate(col(m + i));
        m[i] = v.x;
        m[i + 1] = v.y;
        m[i + 2] = v.z;
    }
}
inline bool swing(float *m, V from, V to, V a, V b) {
    float len = std::sqrt(dot(a, a) * dot(b, b));
    if (!(len > 1e-7f))
        return false;
    V k = cross(a, b) * (1.f / len);
    float d = 1.f + dot(a, b) / len;
    if (!(d > .001f))
        return false;
    transform(m, from, to, [&](V v) {
        V t = cross(k, v);
        return v + t + cross(k, t) * (1.f / d);
    });
    return true;
}
// Bind-space skin seams, then wrist in crate space and local hand yaw/roll.
// Each side has different finger lengths and a different authored grasp.
struct Arm {
    V shoulder, elbow, wrist, target;
    float yaw, roll;
};
struct Fit {
    std::string_view model;
    float signature;
    Arm left, right;
    float pitch = .94f, upperTwist = .55f, foreTwist = 1.30f;
};
inline constexpr Fit fits[] = {
    {"olderMale",
     -0.48155f,
     {{0.14600f, 0.89090f, -0.02880f},
      {0.28660f, 0.73410f, -0.03110f},
      {0.36090f, 0.59490f, -0.00920f},
      {0.2980923f, -0.0162303f, -0.0497980f},
      0.45000f,
      -0.56000f},
     {{-0.14690f, 0.89410f, -0.03290f},
      {-0.28360f, 0.73950f, -0.03950f},
      {-0.35600f, 0.61120f, -0.02090f},
      {-0.3042136f, -0.0165150f, -0.0718149f},
      -0.65000f,
      0.48000f}},
    {"olderFemale",
     -0.49699f,
     {{0.14170f, 0.96710f, 0.01330f},
      {0.29890f, 0.81190f, -0.00120f},
      {0.35030f, 0.65040f, 0.02300f},
      {0.2959025f, -0.0096651f, -0.0579038f},
      0.45000f,
      -0.56000f},
     {{-0.13680f, 0.96410f, 0.01520f},
      {-0.28260f, 0.82440f, -0.00770f},
      {-0.35290f, 0.66650f, 0.01930f},
      {-0.3026587f, -0.0436713f, -0.0727596f},
      -0.35000f,
      0.56000f}},
    {"youngFemale",
     -0.41659f,
     {{0.07740f, 0.99700f, 0.04920f},
      {0.24000f, 0.82050f, 0.05260f},
      {0.27450f, 0.66470f, 0.07890f},
      {0.3161352f, -0.0178596f, -0.0513154f},
      0.35000f,
      -0.72000f},
     {{-0.10440f, 0.97580f, 0.04610f},
      {-0.22580f, 0.83050f, 0.05670f},
      {-0.27950f, 0.66180f, 0.07640f},
      {-0.3111120f, 0.0078061f, -0.0587425f},
      -0.55000f,
      0.56000f}},
    {"youngMale",
     -0.20523f,
     {{0.13410f, 1.07650f, -0.02310f},
      {0.24180f, 0.84230f, -0.04910f},
      {0.28900f, 0.68880f, -0.01780f},
      {0.2701917f, 0.0089006f, -0.0731870f},
      0.35000f,
      -0.16000f},
     {{-0.14330f, 1.07250f, -0.03120f},
      {-0.24260f, 0.83630f, -0.04890f},
      {-0.29320f, 0.69030f, -0.02670f},
      {-0.2801778f, 0.0124009f, -0.0857590f},
      -0.55000f,
      0.16000f},
     .69f,
     .25f,
     .65f},
};
// Some unladen rows translate Middle4 independently while the two
// rotations match. Do not remove actual finger flexion on a different rig.
inline void followPalm(float *palm) noexcept {
    for (unsigned j = 0; j < 12; ++j)
        if (std::abs(palm[j] - palm[j + 16]) >= .00001f)
            return;
    std::memcpy(palm + 28, palm + 12, 3 * sizeof(float));
}
// Low forward working poses only. Swing the elbow on the circle about
// the reach axis, preserving lengths, seam offsets and wrist contact.
inline bool workElbow(float *m, const Arm &arm, bool right) {
    const auto shoulder = point(m, arm.shoulder), wrist = point(m + 16, arm.wrist);
    const auto a = point(m, arm.elbow) - shoulder, b = wrist - point(m + 16, arm.elbow);
    const auto path = a + b;
    const float d2 = dot(path, path), yz2 = path.y * path.y + path.z * path.z;
    if (!(yz2 > .0001f))
        return false;
    const auto along = path * (dot(a, path) / d2);
    const auto radial = a - along;
    const float r2 = dot(radial, radial);
    if (r2 < 1.e-8f)
        return true;
    const auto back = V{0, -path.z, path.y} * (1.f / std::sqrt(yz2));
    const auto outside = cross(path, back) * ((right ? -1.f : 1.f) / std::sqrt(d2));
    const float radius = std::sqrt(r2);
    const float bias = .24f + .18f * std::clamp((.045f - radius) / .021f, 0.f, 1.f);
    if (dot(radial, back) >= bias * radius)
        return true;
    const auto x = along + (back * bias + outside * std::sqrt(1.f - bias * bias)) * radius;
    float upper[16];
    std::memcpy(upper, m, sizeof upper);
    if (!swing(upper, shoulder, shoulder, a, x) || !swing(m + 16, wrist, wrist, b, path - x))
        return false;
    std::memcpy(m, upper, sizeof upper);
    return true;
}
// The right palm braces the rise. Guide the free arm outside the bent knee
// as one rigid chain. The young man also touches down on the left at 28.
inline void balanceRise(float *row, const Fit &fit, unsigned k) {
    const unsigned start = fit.model == "youngMale" ? 28 : 21;
    if (k <= start || k >= 96)
        return;
    auto ease = [k](float a, float b) {
        float t = std::clamp((float(k) - a) / (b - a), 0.f, 1.f);
        return t * t * (3.f - 2.f * t);
    };
    auto steer = [](float *m, int count, V pivot, V from, V to) {
        for (int j = 0; j < count; ++j)
            if (!swing(m + 16 * j, pivot, pivot, from, to))
                return;
    };
    auto m = row + 9 * 16;
    const V pivot = point(m, fit.left.shoulder);
    V direction = point(m + 32, fit.left.wrist) - pivot;
    const float span = std::sqrt(dot(direction, direction));
    if (!(span > .01f))
        return;
    direction = direction * (1.f / span);
    V goal{.91f, .16f, .37f};
    goal = goal + (V{.82f, -.37f, .35f} - goal) * ease(31, 45);
    goal = goal + (V{.89f, .01f, .5f} - goal) * ease(45, 59);
    goal = goal + (V{.5f, -.51f, .79f} - goal) * ease(58, 66);
    goal = goal + (V{.50f, -.88f, .04f} - goal) * ease(65, 79);
    const float reach = ease(float(start), 32) * ease(96, 89);
    steer(m, 4, pivot, direction, direction + (goal - direction) * reach);

    // Uncurl the wrists only after the load has left that hand.
    for (int side : {0, 1}) {
        const float amount = .82f * ease(side ? 65 : 60, 76) * ease(96, 87);
        if (!amount)
            continue;
        const auto &arm = side ? fit.right : fit.left;
        auto palm = row + (side ? 16 : 11) * 16;
        const V along = arm.wrist - arm.elbow;
        const V a = axis(palm, along), b = axis(palm - 16, along);
        steer(palm, 2, point(palm, arm.wrist), a, a + (b - a) * amount);
    }
}
// Three clips need a finger correction. Plant uses the same upload scratch.
// Only replace the upload view. The authored data and any dynamic pose
// stay intact, and no new rows are sent to the renderer.
// Swing the chain rigidly around the shoulder while passing the clothing.
// Keep the sowing hand fixed during the drop and match both clip endpoints.
inline bool plantClearance(float *m, const Arm &arm, bool right, unsigned frame, std::string_view model) {
    const auto ramp = [](float t) {
        t = std::clamp(t, 0.f, 1.f);
        return t * t * (3.f - 2.f * t);
    };
    const float k = float(frame);
    const auto pass = [&](float in, float peak, float out, float end) {
        return ramp((k - in) / (peak - in)) * ramp((end - k) / (end - out));
    };
    float amount = 0.f;
    if (model == "olderFemale") {
        const float edge = float(std::min(frame, 114u - frame));
        const float reach = right ? .067f * (1.f - ramp((edge - 11.f) / 6.f))
                                  : .041f + .029f * (1.f - ramp((edge - 13.f) / 7.f));
        amount = reach * ramp(edge / 10.f);
        if (!right) amount += .022f * pass(97, 102, 104, 110);
    } else if (model == "youngFemale") {
        amount = right ? .018f * pass(5, 11, 12, 18) : .014f * pass(20, 29, 48, 62);
    } else if (model == "olderMale" && right) {
        amount = .080f * pass(84, 94, 98, 107);
    }
    if (!amount) return true;
    const auto shoulder = point(m, arm.shoulder);
    const auto path = point(m + 32, arm.wrist) - shoulder;
    const auto target = path + V{right ? -amount : amount, 0.f, .7f * amount};
    for (unsigned j = 0; j < 4; ++j)
        if (!swing(m + 16 * j, shoulder, shoulder, path, target)) return false;
    return true;
}
inline void freeHands(std::string_view model, const ActorPackage &data, ActorUpload &source,
                      std::vector<float> &scratch) {
    if (model != "olderMale" && model != "olderFemale" && model != "youngMale" && model != "youngFemale")
        return;
    if (data.clips.size() > source.matrices.slices.size() || !scratch.empty())
        return;
    constexpr size_t stride = 28 * 16;
    const auto fit = std::find_if(std::begin(fits), std::end(fits), [&](const auto &f) { return f.model == model; });
    if (fit == std::end(fits))
        return;
    size_t slots[4]{}, count = 0, floats = 0;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        const auto &c = data.clips[i];
        const auto &slice = source.matrices.slices[i];
        const unsigned expected = c.name == "Alert" ? 123 : c.name == "Fall" ? 108 :
                                  c.name == "Worker_GetUp" ? 97 : c.name == "Plant" ? 115 : 0;
        if (!expected || c.frames != expected || c.layers != 1 || !c.attachments.empty() ||
            c.bones.size() != 28 || c.bones[11] != "mixamorigLeftHand" ||
            c.bones[12] != "mixamorigLeftHandMiddle4" || c.bones[16] != "mixamorigRightHand" ||
            c.bones[17] != "mixamorigRightHandMiddle4" || !slice.data ||
            slice.length != c.frames * stride * sizeof(float))
            continue;
        if ((c.name == "Plant" || c.name == "Worker_GetUp") &&
            (c.bones[9] != "mixamorigLeftArm" || c.bones[10] != "mixamorigLeftForeArm" ||
             c.bones[14] != "mixamorigRightArm" || c.bones[15] != "mixamorigRightForeArm"))
            continue;
        if (count == 4)
            return;
        slots[count++] = i;
        floats += c.frames * stride;
    }
    scratch.resize(floats);
    float *out = scratch.data();
    for (size_t i = 0; i < count; ++i) {
        auto &slice = source.matrices.slices[slots[i]];
        auto *row = out;
        out += slice.length / sizeof(float);
        std::memcpy(row, slice.data, slice.length);
        const auto &clip = data.clips[slots[i]];
        bool valid = true;
        for (unsigned k = 0; k < clip.frames; ++k) {
            auto *pose = row + k * stride;
            if (clip.name == "Plant") {
                if (!workElbow(pose + 9 * 16, fit->left, false) ||
                    !workElbow(pose + 14 * 16, fit->right, true) ||
                    !plantClearance(pose + 9 * 16, fit->left, false, k, model) ||
                    !plantClearance(pose + 14 * 16, fit->right, true, k, model)) {
                    valid = false;
                    break;
                }
                continue;
            }
            followPalm(pose + 11 * 16);
            followPalm(pose + 16 * 16);
            if (clip.name == "Worker_GetUp")
                balanceRise(pose, *fit, k);
        }
        // Publish only after both arms pass every frame. Later clips own independent ranges.
        if (valid)
            slice.data = reinterpret_cast<const uint8_t *>(row);
    }
}
// Distribute the twist between the sleeve and cuff without moving either joint.
inline void twist(float *arm, V origin, V segment, float angle) {
    V axis = segment * (1.f / std::sqrt(dot(segment, segment)));
    float c = std::cos(angle), s = std::sin(angle);
    transform(arm, origin, origin,
              [&](V v) { return v * c + cross(axis, v) * s + axis * (dot(axis, v) * (1.f - c)); });
}
// Use gravity and a little outward clearance for the elbow. Projecting
// the authored elbow instead can put it ABOVE the shoulder when the
// wrist changes from the top of the crate to the underside.
inline bool reach(float *arm, const Arm &fit, const float *box, const Fit &profile) {
    V s = point(arm, fit.shoulder), e = point(arm, fit.elbow), f = point(arm + 16, fit.elbow);
    V x = e - s, y = point(arm + 16, fit.wrist) - f, d = point(box, fit.target) - s;
    float length = std::sqrt(dot(d, d));
    if (!(length > .001f))
        return false;
    float side = fit.target.x > 0 ? 1.f : -1.f;
    V down = V{0, -1, 0} + col(box) * (.62f * side) - col(box + 8) * .38f;
    V n = d * (1.f / length), pole = down - n * dot(n, down);
    float axial = (dot(x, x) - dot(y, y) + dot(d, d)) / (2 * length);
    float h2 = dot(x, x) - axial * axial;
    if (!(h2 > 0 && dot(pole, pole) > 1e-8f))
        return false;
    V u = n * axial + pole * std::sqrt(h2 / dot(pole, pole));
    V forearm = d - u;
    if (!(u.y < -.10f && forearm.z > .075f && u.z * forearm.y - u.y * forearm.z > .01f))
        return false;
    if (!swing(arm, s, s, x, u) || !swing(arm + 16, f, s + u, y, forearm))
        return false;
    twist(arm, s, u, -profile.upperTwist * side);
    twist(arm + 16, s + u, forearm, -profile.foreTwist * side);
    return true;
}
// Cache the hand and finger in the rigid crate frame. Both follow the
// existing nine prop matrices exactly, including their linear interpolation.
inline bool prepare(std::string_view model, const ActorPackage &data, ActorUpload &source,
                    std::vector<float> &scratch) {
    const Fit *fit = nullptr;
    for (auto &candidate : fits)
        if (model == candidate.model)
            fit = &candidate;
    if (!fit || data.clips.size() > source.matrices.slices.size())
        return false;
    for (size_t i = 0; i < data.clips.size(); ++i) {
        auto &clip = data.clips[i];
        if (clip.name != "Carry_Crate")
            continue;
        auto &slice = source.matrices.slices[i];
        constexpr size_t stride = 37 * 16;
        if (clip.frames != 88 || clip.layers != 1 || clip.bones.size() != 28 ||
            clip.attachments.size() != 9 || clip.attachments[0] != "Prop_FruitCrate_geometry_10" ||
            clip.bones[11] != "mixamorigLeftHand" || clip.bones[12] != "mixamorigLeftHandMiddle4" ||
            clip.bones[16] != "mixamorigRightHand" || clip.bones[17] != "mixamorigRightHandMiddle4" || !slice.data ||
            slice.length != 88 * stride * sizeof(float))
            return false;
        float signature;
        std::memcpy(&signature, slice.data + (11 * 16 + 12) * sizeof(float), sizeof(float));
        if (!(std::abs(signature - fit->signature) < .00001f))
            return false;
        scratch.resize(88 * stride);
        std::memcpy(scratch.data(), slice.data, slice.length);
        for (int side = 0; side < 2; ++side) {
            auto &a = side ? fit->right : fit->left;
            float *first = scratch.data() + (side ? 14 : 9) * 16;
            const float *ref = scratch.data() + 28 * 16;
            // The target is the actual palm pivot in box space. The original
            // forearm has a translation offset which must not enter this frame.
            V wrist = point(first + 32, a.wrist);
            float c = std::cos(a.yaw), s = std::sin(a.yaw), p = std::cos(a.roll), q = std::sin(a.roll);
            float cp = std::cos(fit->pitch), sp = std::sin(fit->pitch);
            float local[32];
            std::memcpy(local, first + 32, sizeof local);
            followPalm(local);
            for (int j : {0, 16})
                transform(local + j, wrist, a.target, [&](V v) {
                    float x = dot(v, col(ref)), y = dot(v, col(ref + 4)), z = dot(v, col(ref + 8));
                    float lateral = c * x + s * z;
                    // Fingers extend forward and curl under the bottom rail.
                    float up = q * lateral + p * y, forward = c * z - s * x;

                    return V{p * lateral - q * y, cp * up + sp * forward, cp * forward - sp * up};
                });
            for (size_t k = 0; k < clip.frames; ++k) {
                auto arm = first + k * stride;
                auto box = ref + k * stride;
                if (!reach(arm, a, box, *fit))
                    return false;
                std::memcpy(arm + 32, local, sizeof local);
                for (int j : {32, 48})
                    transform(arm + j, {}, col(box + 12), [&](V v) { return axis(box, v); });
            }
        }
        slice.data = reinterpret_cast<const uint8_t *>(scratch.data());
        return true;
    }
    return false;
}
} // namespace wild::acting::grip
